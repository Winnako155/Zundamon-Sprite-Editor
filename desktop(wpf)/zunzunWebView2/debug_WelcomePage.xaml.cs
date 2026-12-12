using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using System.Windows.Media.Animation;
using System.Windows.Threading;

namespace zunzunWebView2
{
    /// <summary>
    /// 内测（debug）模式的启动页：
    /// 检查远端仓库里 zunzun 资源目录是否有更新 → 有更新就下载整包并替换本地文件夹 → 交给 App 预加载主界面
    /// </summary>
    public partial class debug_WelcomePage : Window
    {
        // ---------- 仓库配置 ----------
        // 每个仓库一组地址；按顺序尝试，国内 Gitee 优先，失败再换 GitHub
        private class RemoteHost
        {
            public string Name;       // gitee / github，也用于记录版本标记
            public string ApiBase;
            public string ArchiveUrl;
            public bool Github;       // GitHub 需要不同的 Accept 头
        }

        private static readonly RemoteHost[] Hosts =
        {
            new RemoteHost
            {
                Name = "gitee",
                ApiBase = "https://gitee.com/api/v5/repos/winnako/Zundamon-Sprite-Editor",
                ArchiveUrl = "https://gitee.com/winnako/Zundamon-Sprite-Editor/repository/archive/main.zip"
            },
            new RemoteHost
            {
                Name = "github",
                ApiBase = "https://api.github.com/repos/Winnako155/Zundamon-Sprite-Editor",
                ArchiveUrl = "https://codeload.github.com/Winnako155/Zundamon-Sprite-Editor/zip/refs/heads/main",
                Github = true
            }
        };

        // 网页资源在仓库里的目录。注意 zip 内路径分隔符固定是 /，末尾带 / 便于截出相对路径
        private const string RepoAssetFolder = "desktop(wpf)/zunzunWebView2/zunzun/";
        // 版本标记文件：记录“本机资源来自哪个提交”，随 zunzun 文件夹一起被替换
        private const string VersionFileName = ".update_sha";

        // 本地 zunzun 资源目录（WebView2 就加载这里）
        private readonly string localAssetDir;
        // 下载/解压出来的新资源先放在程序目录下，保证和 zunzun 同盘，替换时能直接 Move
        private readonly string stagingDir;
        private readonly string tempZipDir;

        // 进度条：没有真实进度时自动缓慢爬升，避免看起来像卡住
        private readonly DispatcherTimer creepTimer;
        private double progress;
        private double creepLimit;

        // 弹窗点击结果
        private TaskCompletionSource<int> dialogTcs;

        public debug_WelcomePage()
        {
            InitializeComponent();

            localAssetDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "zunzun");
            stagingDir = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "zunzun_new");
            tempZipDir = Path.Combine(Path.GetTempPath(), "ZundamonSpriteEditor");

            creepTimer = new DispatcherTimer { Interval = TimeSpan.FromMilliseconds(30) };
            creepTimer.Tick += CreepTimer_Tick;
            // 启动即进入“检查更新”阶段：进度条先小幅爬升
            StartCreep(0.15);
        }

        // ---------- 对外流程 ----------

        /// <summary>
        /// 等启动页真正渲染出来再开始联网，避免窗口还没显示就开始干重活
        /// </summary>
        public Task ContentRenderedAsync()
        {
            TaskCompletionSource<bool> rendered = new TaskCompletionSource<bool>();
            ContentRendered += delegate { rendered.TrySetResult(true); };
            // 兜底：事件已经错过时，空闲阶段直接放行，避免一直等下去
            Dispatcher.BeginInvoke(DispatcherPriority.ApplicationIdle, new Action(delegate { rendered.TrySetResult(true); }));
            return rendered.Task;
        }

        /// <summary>
        /// 检查并更新本地 zunzun 资源；失败时会弹窗让用户选择“跳过更新”或“重试”
        /// </summary>
        public async Task PrepareAsync()
        {
            // 先把上次的版本记录读出来，替换文件夹后要合并写回
            Dictionary<string, string> versions = ReadVersionFile();

            while (true)
            {
                string stage = "更新检测";
                List<string> errors = new List<string>();
                bool done = false;

                // Gitee 优先；检测或下载任意一步失败就整体换 GitHub 重来
                foreach (RemoteHost host in Hosts)
                {
                    try
                    {
                        stage = "更新检测";
                        SetStatus("正在检查更新…");
                        StartCreep(0.15);

                        RemoteAsset remote = await GetLatestCommitAsync(host);
                        if (!HasUpdate(remote, versions))
                        {
                            SetStatus("资源已是最新");
                            SetProgress(0.2);
                            return;
                        }

                        stage = "下载更新";
                        SetStatus("正在从 " + (host.Name == "github" ? "GitHub" : "Gitee") + " 下载更新…");
                        string zipPath = await DownloadArchiveAsync(remote);

                        stage = "解压更新";
                        string newAssetDir = await ExtractArchiveAsync(zipPath);

                        stage = "替换资源";
                        SetStatus("正在替换本地资源…");
                        SetProgress(0.97);
                        ReplaceLocalAssetDir(newAssetDir);
                        SaveVersion(versions, remote);
                        TryDeleteFile(zipPath);
                        SetProgress(0.99);
                        done = true;
                        break;
                    }
                    catch (Exception ex)
                    {
                        Debug.WriteLine(host.Name + " " + stage + "失败：" + ex);
                        errors.Add(host.Name + "：" + ShortError(ex));
                    }
                }

                if (done) { return; }

                StopCreep();
                int choice = await ShowDialogAsync(
                    stage + "失败",
                    "更新过程中出错，暂时无法获取最新资源。\n\n" + string.Join("\n", errors.ToArray()) +
                    "\n\n可以点「重试」重新走一遍检查更新，或点「跳过更新」直接用本机现有资源进入软件。",
                    "跳过更新",
                    "重试");
                if (choice != 1)
                {
                    SetStatus("已跳过更新");
                    SetProgress(0.2);
                    return;
                }
            }
        }

        /// <summary>
        /// 主界面开始预加载：文字改为「进入软件中」，进度条继续推进
        /// </summary>
        public void StartEnteringProgress()
        {
            SetStatus("进入软件中");
            StartCreep(0.9); // 真实加载完成后由 CompleteProgressAsync 冲满
        }

        /// <summary>
        /// 主界面加载完成：进度条快速冲到 100%
        /// </summary>
        public async Task CompleteProgressAsync()
        {
            StopCreep();
            progress = 1;

            TaskCompletionSource<bool> done = new TaskCompletionSource<bool>();
            DoubleAnimation fill = new DoubleAnimation(100, TimeSpan.FromMilliseconds(220))
            {
                EasingFunction = new CubicEase { EasingMode = EasingMode.EaseOut }
            };
            fill.Completed += delegate { done.TrySetResult(true); };
            progressBar.BeginAnimation(ProgressBar.ValueProperty, fill);
            await done.Task;
        }

        /// <summary>
        /// 启动页淡出，供主窗口同时淡入
        /// </summary>
        public Task FadeOutAsync()
        {
            StopCreep();
            TaskCompletionSource<bool> done = new TaskCompletionSource<bool>();
            DoubleAnimation fade = new DoubleAnimation(0, TimeSpan.FromMilliseconds(300))
            {
                EasingFunction = new QuadraticEase { EasingMode = EasingMode.EaseIn }
            };
            fade.Completed += delegate { done.TrySetResult(true); };
            BeginAnimation(OpacityProperty, fade);
            return done.Task;
        }

        // ---------- 进度条 ----------

        private void CreepTimer_Tick(object sender, EventArgs e)
        {
            if (progress >= creepLimit) { return; }
            // 越接近上限越慢，看起来更像真实进度
            progress = Math.Min(creepLimit, progress + (creepLimit - progress) * 0.03 + 0.0008);
            ApplyProgress();
        }

        private void StartCreep(double limit)
        {
            creepLimit = Math.Max(limit, progress);
            if (progress <= 0) { progress = 0.02; }
            creepTimer.Start();
        }

        private void StopCreep()
        {
            creepTimer.Stop();
        }

        private void SetProgress(double value)
        {
            StopCreep();
            progress = value;
            ApplyProgress();
        }

        private void ApplyProgress()
        {
            // 界面上是 ProgressBar，Value 取 0~100
            progressBar.Value = Math.Max(0, Math.Min(100, progress * 100));
        }

        private void SetStatus(string text)
        {
            statusText.Text = text;
        }

        // ---------- 更新检测 ----------

        // 资源版本 = 该目录最后一次提交的 sha：只要目录里任何文件变了，sha 就会变
        private class RemoteAsset
        {
            public string Host;       // gitee / github，下载时也用它选地址
            public string Sha;        // 最新提交
            public string ArchiveUrl; // 整包下载地址
        }

        private static async Task<RemoteAsset> GetLatestCommitAsync(RemoteHost host)
        {
            string sha = await FetchLatestShaAsync(host);
            return new RemoteAsset { Host = host.Name, Sha = sha, ArchiveUrl = host.ArchiveUrl };
        }

        // 用 commits 接口只取一条，够判断“有没有更新”，比逐个文件比对省得多
        private static async Task<string> FetchLatestShaAsync(RemoteHost host)
        {
            string url = host.ApiBase + "/commits?path=" + Uri.EscapeDataString(RepoAssetFolder.TrimEnd('/')) + "&per_page=1";
            using (HttpClient client = CreateClient(TimeSpan.FromSeconds(20), host.Github ? "application/vnd.github+json" : "application/json"))
            using (HttpResponseMessage response = await client.GetAsync(url))
            {
                if (!response.IsSuccessStatusCode)
                {
                    throw new InvalidOperationException("接口返回 " + (int)response.StatusCode + " " + response.ReasonPhrase);
                }
                string json = await response.Content.ReadAsStringAsync();
                // 只需要第一个 sha 字段，这里用正则避免额外引入 JSON 库
                Match match = Regex.Match(json, "\"sha\"\\s*:\\s*\"([0-9a-fA-F]{40})\"");
                if (!match.Success) { throw new InvalidOperationException("接口返回内容无法识别"); }
                return match.Groups[1].Value.ToLowerInvariant();
            }
        }

        // 仓库优先用国内 Gitee，不好用再用 GitHub
        private static HttpClient CreateClient(TimeSpan timeout, string accept)
        {
            HttpClient client = new HttpClient();
            client.Timeout = timeout;
            // Gitee 对 curl / wget 这类下载器 UA 才会直接把 zip 丢回来，
            // 普通 UA 只会拿到“正在打包”的网页，所以这里统一用 curl 的 UA
            client.DefaultRequestHeaders.Add("User-Agent", "curl/8.4.0");
            if (!string.IsNullOrEmpty(accept)) { client.DefaultRequestHeaders.Add("Accept", accept); }
            return client;
        }

        // 版本标记按仓库分别记录：两个仓库同一个提交的 sha 不一定相同，避免来回切换时反复整包下载
        private Dictionary<string, string> ReadVersionFile()
        {
            Dictionary<string, string> versions = new Dictionary<string, string>();
            try
            {
                string path = Path.Combine(localAssetDir, VersionFileName);
                if (!File.Exists(path)) { return versions; }
                foreach (string line in File.ReadAllLines(path, Encoding.UTF8))
                {
                    string[] parts = line.Split('=');
                    if (parts.Length == 2 && parts[0].Trim().Length > 0) { versions[parts[0].Trim()] = parts[1].Trim(); }
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("读取版本标记失败：" + ex);
            }
            return versions;
        }

        private bool HasUpdate(RemoteAsset remote, Dictionary<string, string> versions)
        {
            // 资源目录缺失或首页缺失：当作需要重新下载
            if (!Directory.Exists(localAssetDir)) { return true; }
            if (!File.Exists(Path.Combine(localAssetDir, "index.html"))) { return true; }

            string localSha;
            // 没有记录（首次使用内测模式）也更新一次，更新成功后就会写入标记
            if (!versions.TryGetValue(remote.Host, out localSha)) { return true; }
            return !string.Equals(localSha, remote.Sha, StringComparison.OrdinalIgnoreCase);
        }

        private void SaveVersion(Dictionary<string, string> versions, RemoteAsset remote)
        {
            versions[remote.Host] = remote.Sha;
            try
            {
                StringBuilder builder = new StringBuilder();
                foreach (KeyValuePair<string, string> pair in versions)
                {
                    builder.Append(pair.Key).Append('=').Append(pair.Value).Append("\r\n");
                }
                File.WriteAllText(Path.Combine(localAssetDir, VersionFileName), builder.ToString(), new UTF8Encoding(false));
            }
            catch (Exception ex)
            {
                // 写不进去只影响下次是否重复下载，不影响本次启动
                Debug.WriteLine("写入版本标记失败：" + ex);
            }
        }

        // ---------- 下载 / 解压 / 替换 ----------

        private async Task<string> DownloadArchiveAsync(RemoteAsset remote)
        {
            Directory.CreateDirectory(tempZipDir);
            string zipPath = Path.Combine(tempZipDir, "update-" + remote.Host + ".zip");
            TryDeleteFile(zipPath);

            // 整包有上百 MB，用响应流式读取并实时刷新进度条；超时放宽到 10 分钟兜底
            using (CancellationTokenSource cts = new CancellationTokenSource())
            {
                cts.CancelAfter(TimeSpan.FromMinutes(10));
                using (HttpClient client = CreateClient(Timeout.InfiniteTimeSpan, "*/*"))
                {
                    for (int attempt = 1; ; attempt++)
                    {
                        using (HttpResponseMessage response = await client.GetAsync(
                            remote.ArchiveUrl, HttpCompletionOption.ResponseHeadersRead, cts.Token))
                        {
                            if (!response.IsSuccessStatusCode)
                            {
                                throw new InvalidOperationException("下载返回 " + (int)response.StatusCode + " " + response.ReasonPhrase);
                            }

                            // Gitee 的 archive 地址在服务端还没打包好时，会先返回一个“正在打包”的网页，
                            // 等后台打包完成后同一个地址才会给 zip，所以这里识别到网页就稍等再取
                            if (IsHtmlResponse(response))
                            {
                                // 大仓库服务端打包可能要几分钟，这里最多等 5 分钟
                                if (attempt >= 60) { throw new InvalidOperationException("下载地址一直返回网页，服务器打包未完成"); }
                                SetStatus("服务器正在打包更新包，请稍候…（已等待 " + attempt * 5 + " 秒）");
                                await Task.Delay(TimeSpan.FromSeconds(5), cts.Token);
                                continue;
                            }

                            long total = response.Content.Headers.ContentLength ?? -1;
                            using (Stream source = await response.Content.ReadAsStreamAsync())
                            using (FileStream target = new FileStream(zipPath, FileMode.Create, FileAccess.Write, FileShare.None))
                            {
                                byte[] buffer = new byte[81920];
                                long received = 0;
                                int read;
                                string platform = remote.Host == "github" ? "GitHub" : "Gitee";
                                Stopwatch watch = Stopwatch.StartNew();
                                // 初值不能用 long.MinValue：ElapsedMilliseconds 减它会溢出成负数，
                                // 导致每次都被判定为“不到 200ms”而永远不刷新界面，这里用 -1000 保证首块就刷新
                                long lastRefreshMs = -1000;
                                while ((read = await source.ReadAsync(buffer, 0, buffer.Length, cts.Token)) > 0)
                                {
                                    await target.WriteAsync(buffer, 0, read, cts.Token);
                                    received += read;

                                    // 界面每 200ms 刷一次，避免每读一块就刷导致文字闪烁
                                    if (watch.ElapsedMilliseconds - lastRefreshMs < 200) { continue; }
                                    lastRefreshMs = watch.ElapsedMilliseconds;

                                    double seconds = Math.Max(watch.Elapsed.TotalSeconds, 0.001);
                                    string speed = FormatSpeed(received / seconds);
                                    // 下载占进度条 0.15 ~ 0.7，跟着已下载字节数走
                                    if (total > 0)
                                    {
                                        SetProgress(0.15 + 0.55 * received / total);
                                        SetStatus("正在从 " + platform + " 下载更新… " + received * 100 / total + "%  " + speed);
                                    }
                                    else
                                    {
                                        SetStatus("正在从 " + platform + " 下载更新… " + (received / 1048576.0).ToString("0.0") + " MB  " + speed);
                                    }
                                }
                            }
                            break;
                        }
                    }
                }
            }

            if (!IsZipFile(zipPath)) { throw new InvalidOperationException("下载到的内容不是有效的压缩包"); }
            return zipPath;
        }

        private static bool IsHtmlResponse(HttpResponseMessage response)
        {
            if (response.Content.Headers.ContentType == null) { return false; }
            string mediaType = response.Content.Headers.ContentType.MediaType ?? "";
            return mediaType.IndexOf("html", StringComparison.OrdinalIgnoreCase) >= 0;
        }

        // zip 文件头固定是 PK，用它兜底判断下载内容是否有效
        private static bool IsZipFile(string path)
        {
            try
            {
                using (FileStream stream = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.Read))
                {
                    return stream.ReadByte() == 'P' && stream.ReadByte() == 'K';
                }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("校验压缩包失败：" + ex);
                return false;
            }
        }

        // 速度显示：1 MB/s 以上按 MB，否则按 KB
        private static string FormatSpeed(double bytesPerSecond)
        {
            if (bytesPerSecond >= 1048576) { return (bytesPerSecond / 1048576).ToString("0.0") + " MB/s"; }
            return Math.Max(0, bytesPerSecond / 1024).ToString("0") + " KB/s";
        }

        // 解压进度：已完成条目 / 总条目
        private class ExtractProgress
        {
            public int Done;
            public int Total;
        }

        // 解压放到后台线程做，进度通过 IProgress 回到 UI 线程刷新
        private async Task<string> ExtractArchiveAsync(string zipPath)
        {
            IProgress<ExtractProgress> reporter = new Progress<ExtractProgress>(delegate(ExtractProgress p)
            {
                double ratio = p.Total <= 0 ? 0 : (double)p.Done / p.Total;
                // 解压占进度条 0.7 ~ 0.97，按条目数量推进
                SetProgress(0.7 + 0.27 * ratio);
                SetStatus("正在解压更新… " + p.Done + "/" + p.Total);
            });

            int count = await Task.Run(delegate { return ExtractAssetEntries(zipPath, stagingDir, reporter); });
            if (count == 0) { throw new InvalidOperationException("压缩包里没有找到网页资源目录"); }
            return stagingDir;
        }

        // 只抽取 zip 里 zunzun 目录下的文件，其余（安卓端、素材仓库等）全部忽略
        private static int ExtractAssetEntries(string zipPath, string targetDir, IProgress<ExtractProgress> reporter)
        {
            if (Directory.Exists(targetDir)) { Directory.Delete(targetDir, true); }
            Directory.CreateDirectory(targetDir);

            int total = 0;
            int done = 0;
            using (ZipArchive archive = ZipFile.OpenRead(zipPath))
            {
                List<ZipArchiveEntry> entries = new List<ZipArchiveEntry>();
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    string name = entry.FullName.Replace('\\', '/');
                    if (name.IndexOf(RepoAssetFolder, StringComparison.OrdinalIgnoreCase) >= 0) { entries.Add(entry); }
                }

                total = entries.Count;
                foreach (ZipArchiveEntry entry in entries)
                {
                    string name = entry.FullName.Replace('\\', '/');
                    int index = name.IndexOf(RepoAssetFolder, StringComparison.OrdinalIgnoreCase) + RepoAssetFolder.Length;
                    string relative = name.Substring(index);
                    // 目录项以 / 结尾，跳过；文件才真正落盘
                    if (relative.Length > 0 && !relative.EndsWith("/"))
                    {
                        string destPath = Path.Combine(targetDir, relative.Replace('/', Path.DirectorySeparatorChar));
                        Directory.CreateDirectory(Path.GetDirectoryName(destPath));
                        entry.ExtractToFile(destPath, true);
                    }
                    done++;
                    // 每 5 条报一次，减少 UI 线程压力；最后一条一定报
                    if (total > 0 && (done % 5 == 0 || done == total))
                    {
                        reporter.Report(new ExtractProgress { Done = done, Total = total });
                    }
                }
            }
            return total;
        }

        // 直接删掉旧的，再把新解压好的目录挪过去
        private void ReplaceLocalAssetDir(string newAssetDir)
        {
            if (Directory.Exists(localAssetDir)) { Directory.Delete(localAssetDir, true); }
            Directory.Move(newAssetDir, localAssetDir);
        }

        private static void TryDeleteFile(string path)
        {
            try
            {
                if (File.Exists(path)) { File.Delete(path); }
            }
            catch (Exception ex)
            {
                Debug.WriteLine("删除临时文件失败：" + ex);
            }
        }

        private static string ShortError(Exception ex)
        {
            if (ex == null) { return "未知错误"; }
            string message = string.IsNullOrEmpty(ex.Message) ? ex.GetType().Name : ex.Message;
            message = message.Replace("\r", " ").Replace("\n", " ").Trim();
            // 弹窗高度有限，错误信息只留前一小段
            return message.Length > 120 ? message.Substring(0, 120) + "…" : message;
        }

        // ---------- 自定义弹窗 ----------

        // 与网页端确认框一致：遮罩淡入、卡片从 0.5 放大到 1，左边灰按钮、右边主题绿按钮
        private async Task<int> ShowDialogAsync(string title, string message, string cancelText, string okText)
        {
            dialogTitle.Text = title;
            dialogMessage.Text = message;
            dialogButtons.Children.Clear();
            dialogTcs = new TaskCompletionSource<int>();

            AddDialogButton(cancelText, false, 0);
            AddDialogButton(okText, true, 1);

            dialogLayer.Visibility = Visibility.Visible;
            dialogLayer.Opacity = 0;
            dialogScale.ScaleX = 0.5;
            dialogScale.ScaleY = 0.5;
            dialogLayer.BeginAnimation(OpacityProperty, new DoubleAnimation(0, 1, TimeSpan.FromMilliseconds(180)));
            IEasingFunction ease = new CubicEase { EasingMode = EasingMode.EaseOut };
            dialogScale.BeginAnimation(ScaleTransform.ScaleXProperty, new DoubleAnimation(0.5, 1, TimeSpan.FromMilliseconds(180)) { EasingFunction = ease });
            dialogScale.BeginAnimation(ScaleTransform.ScaleYProperty, new DoubleAnimation(0.5, 1, TimeSpan.FromMilliseconds(180)) { EasingFunction = ease });

            int result = await dialogTcs.Task;

            // 收起弹窗：淡出后再隐藏，动画清掉避免下次显示时残留
            TaskCompletionSource<bool> hidden = new TaskCompletionSource<bool>();
            DoubleAnimation fade = new DoubleAnimation(0, TimeSpan.FromMilliseconds(150));
            fade.Completed += delegate { hidden.TrySetResult(true); };
            dialogLayer.BeginAnimation(OpacityProperty, fade);
            await hidden.Task;

            dialogLayer.Visibility = Visibility.Collapsed;
            dialogLayer.BeginAnimation(OpacityProperty, null);
            dialogLayer.Opacity = 0;
            dialogButtons.Children.Clear();
            return result;
        }

        private void AddDialogButton(string text, bool primary, int result)
        {
            Button button = new Button();
            button.Content = text;
            button.Style = (Style)FindResource(primary ? "DialogPrimaryButton" : "DialogCancelButton");
            button.Margin = new Thickness(5, 0, 5, 0);
            button.Click += delegate
            {
                TaskCompletionSource<int> tcs = dialogTcs;
                if (tcs != null) { tcs.TrySetResult(result); }
            };
            dialogButtons.Children.Add(button);
        }
    }
}
