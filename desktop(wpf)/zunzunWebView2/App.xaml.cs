using System;
using System.Collections.Generic;
using System.Configuration;
using System.Data;
using System.Linq;
using System.Threading.Tasks;
using System.Windows;

namespace zunzunWebView2
{
    /// <summary>
    /// App.xaml 的交互逻辑
    /// </summary>
    public partial class App : Application
    {
        public bool isDebugMode = false;
        protected override async void OnStartup(StartupEventArgs e)
        {
            base.OnStartup(e);

            // 0. 内测模式：先显示 debug_WelcomePage，由它检查/替换网页资源，再预加载主界面
            if (isDebugMode)
            {
                await RunDebugStartupAsync();
                return;
            }

            // 1. 先显示加载窗口，并等它真正渲染出来再做重活，避免启动时迟迟看不到加载窗口
            welcomePage loading = new welcomePage();
            TaskCompletionSource<bool> rendered = new TaskCompletionSource<bool>();
            loading.ContentRendered += delegate { rendered.TrySetResult(true); };
            loading.Show();
            await rendered.Task;

            // 2. 加载窗口已显示，再异步创建主窗口并初始化 WebView2
            //    Opacity=0 + 屏幕外：WebView2 在后台真实加载，用户看不到空窗口
            MainWindow main = new MainWindow();
            main.Show();
            bool ok = await main.LoadWebViewAsync();

            // 3. 真实加载结束：进度条冲到 100%，加载窗口淡出、主窗口同时淡入
            await loading.CompleteProgressAsync();
            loading.Activate(); // 让加载窗口压在正在淡入的主窗口上方，形成淡出淡入的过渡
            main.FinishLoading();
            await loading.FadeOutAsync();
            loading.Close();
            main.Activate();

            //加载失败或超时：不要一直卡在 Loading，给出重试入口
            await RetryLoadAsync(main, ok);
        }

        // 内测（debug）模式启动：启动页负责检查/替换网页资源，主界面预加载与动画交接和正式流程一致
        private async Task RunDebugStartupAsync()
        {
            debug_WelcomePage debugPage = new debug_WelcomePage();
            debugPage.Show();
            await debugPage.ContentRenderedAsync();

            // 1. 检查远端资源：有更新就下载并替换本地 zunzun 文件夹；失败时由启动页弹窗让用户选择
            await debugPage.PrepareAsync();

            // 2. 资源就绪后再异步创建主窗口并初始化 WebView2（同样在屏幕外加载）
            MainWindow main = new MainWindow();
            main.Show();
            debugPage.StartEnteringProgress(); // 文字改为「进入软件中」，进度条继续推进
            bool ok = await main.LoadWebViewAsync();

            // 3. 真实加载结束：进度条冲到 100%，启动页淡出、主窗口同时淡入
            await debugPage.CompleteProgressAsync();
            debugPage.Activate(); // 让启动页压在正在淡入的主窗口上方，形成淡出淡入的过渡
            main.FinishLoading();
            await debugPage.FadeOutAsync();
            debugPage.Close();
            main.Activate();

            await RetryLoadAsync(main, ok);
        }

        // 加载失败或超时：不要一直卡在 Loading，给出重试入口
        private static async Task RetryLoadAsync(MainWindow main, bool ok)
        {
            while (!ok)
            {
                MessageBoxResult result = MessageBox.Show(
                    main,
                    "网页加载失败或超时。\n请确认程序目录下的 zunzun 文件夹完整，或点击“是”重新加载。",
                    "加载失败",
                    MessageBoxButton.YesNo,
                    MessageBoxImage.Warning);
                if (result != MessageBoxResult.Yes) { break; }
                ok = await main.LoadWebViewAsync();
            }
        }
    }
}
