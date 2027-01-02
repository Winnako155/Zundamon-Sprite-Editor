// 关闭回调：showDialog 第三个参数传入函数时，在关闭动画结束后执行一次
var dialogViewOnClose = null;
var dialogViewHideTimer = 0;
// 切换立绘期间由 decideView.js 置为 true：人物 js 自带的“提示”改为全屏介绍界面展示
var actorIntroSuppressDialog = false;

// 共享遮罩（#dialogView_backGround）统一由这里决定显隐：
// 只要还有弹框在用这块遮罩就保持显示，全部收起后再隐藏，避免收尾定时器把新弹框的遮罩一起关掉
function updateDialogBackdrop() {
    var bg = document.getElementById("dialogView_backGround");
    if (!bg) { return; }
    var ids = ["dialogView", "dialogView_mode"];
    for (var i = 0; i < ids.length; i++) {
        var el = document.getElementById(ids[i]);
        if (el && el.style.display === "flex") {
            bg.style.display = "flex";
            return;
        }
    }
    bg.style.display = "none";
}

function showDialog(title, content, onClose, okText) {
    //切换立绘时人物 js 会调用 showDialog("提示", readMe)，这里直接拦截
    if (actorIntroSuppressDialog) { return; }
    // 新弹框替换旧内容前先取消未完成的关闭定时器，避免它把新弹框一起隐藏
    if (dialogViewHideTimer) {
        clearTimeout(dialogViewHideTimer);
        dialogViewHideTimer = 0;
    }
    // 注意：不要取消 dialogViewModeHideTimer，它还要负责把模式选择窗设成 display:none。
    // 遮罩是否保持显示由 updateDialogBackdrop 判断，避免留下看不见却挡点击的遮罩层。
    dialogViewOnClose = (typeof onClose === "function") ? onClose : null;
    //上一次多选弹窗留下的选项按钮先清掉，避免普通提示框里还带着旧选项~
    var oldChoices = document.getElementById("dialogView_choices");
    if (oldChoices && oldChoices.parentNode) { oldChoices.parentNode.removeChild(oldChoices); }
    document.getElementById("dialogView_title").innerHTML = title;
    document.getElementById("dialogView_content").innerHTML = content.replace(/\n/g, "<br>");
    //按钮文字默认“确定”；个别提示（例如对口型的嘴部提示）可以传自定义文案
    document.getElementById("dialogView_ok").textContent = okText || "确定";
    //层级统一交给 dialog.css（说明弹窗 10010 已高于导出/预设/选立绘等界面），
    //不再写内联 z-index，避免残留值盖住复用同一遮罩的模式选择弹窗~
    document.getElementById("dialogView").style.display = "flex";
    document.getElementById("dialogView_backGround").style.display = "flex";
    document.getElementById("dialogView").style.animation = "showDialog 0.3s forwards ease";
    document.getElementById("dialogView_backGround").style.animation = "showDialog_BackGround 0.3s forwards ease";
}
function hideDialogView() {
    document.getElementById("dialogView").style.animation = "hideDialog 0.3s forwards ease";
    document.getElementById("dialogView_backGround").style.animation = "hideDialog_BackGround 0.3s forwards ease";
    if (dialogViewHideTimer) {
        clearTimeout(dialogViewHideTimer);
    }
    dialogViewHideTimer = setTimeout(() => {
        dialogViewHideTimer = 0;
        document.getElementById("dialogView").style.display = "none";
        updateDialogBackdrop(); // 还有别的弹框在用这块遮罩时保持显示
        //收起动画结束后再执行关闭回调：下一个弹框复用同一个遮罩，提前弹会被动画收掉
        var cb = dialogViewOnClose;
        dialogViewOnClose = null;
        if (cb) { cb(); }
    }, 300);
}

//多选一对话框：复用现有 #dialogView 的标题、正文和按钮样式，在中间插入若干选项按钮~
//choices: [{ label: "显示文字", onPick: function(){ ... } }, ...]；点现有“取消”按钮只关闭
//第五个参数 cancelLabel 可选：自定义“取消”按钮上的文字（默认仍是“取消”）
function showChoiceDialog(title, content, choices, onCancel, cancelLabel) {
    showDialog(title, content, onCancel, cancelLabel || "取消");
    var box = document.getElementById("dialogView");
    if (!box) { return; }
    var list = document.createElement("div");
    list.id = "dialogView_choices";
    list.className = "dialogView_confirm_buttons";
    var listChoices = choices || [];
    for (var i = 0; i < listChoices.length; i++) {
        (function (choice) {
            var btn = document.createElement("button");
            btn.type = "button";
            btn.textContent = choice.label;
            //主按钮（比如「继续导入」）用主题色强调一下，让人一眼知道推荐点哪个~
            if (choice.primary) { btn.className = "isPrimary"; }
            btn.onclick = function () {
                //已经选好了选项，收起弹窗时不要再触发“取消”回调的说~
                dialogViewOnClose = null;
                hideDialogView();
                if (typeof choice.onPick === "function") { choice.onPick(); }
            };
            list.appendChild(btn);
        })(listChoices[i]);
    }
    var okBtn = document.getElementById("dialogView_ok");
    box.insertBefore(list, okBtn || null);
}

//确认对话框：点“确定”执行回调，点“取消”只关闭
//用于切换立绘这类会丢失已有数据（片段）的操作
//第四个参数 onCancel：点取消/背景关掉时才会执行（自动保存的恢复提示靠它记住「别再问了」）
var confirmViewCallback = null;
var confirmViewCancelCallback = null;
var confirmViewSettled = false;   // true = 这次弹窗已经按「确定」收尾，别再触发取消回调
function showConfirmView(title, content, onOk, onCancel) {
    confirmViewCallback = onOk || null;
    confirmViewCancelCallback = (typeof onCancel === "function") ? onCancel : null;
    confirmViewSettled = false;
    document.getElementById("dialogView_confirm_title").innerHTML = title;
    document.getElementById("dialogView_confirm_content").innerHTML = content.replace(/\n/g, "<br>");
    var box = document.getElementById("dialogView_confirm");
    var bg = document.getElementById("dialogView_confirm_backGround");
    box.style.display = "flex";
    bg.style.display = "block";
    box.style.animation = "showDialog 0.3s forwards ease";
    bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
}
function hideConfirmView() {
    var cancelCb = confirmViewSettled ? null : confirmViewCancelCallback;
    confirmViewCallback = null;
    confirmViewCancelCallback = null;
    confirmViewSettled = true;
    var box = document.getElementById("dialogView_confirm");
    var bg = document.getElementById("dialogView_confirm_backGround");
    box.style.animation = "hideDialog 0.3s forwards ease";
    bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
    setTimeout(() => {
        box.style.display = "none";
        bg.style.display = "none";
    }, 300);
    if (cancelCb) { cancelCb(); }
}
function confirmViewOk() {
    var cb = confirmViewCallback;
    confirmViewCallback = null; //先清掉，避免重复触发
    confirmViewSettled = true;
    hideConfirmView();
    if (cb) { cb(); }
}

//更新弹窗里按平台渲染下载按钮：项目线下打包的其实就 Windows 桌面端和 Android 端两种，
//所以只认这两类关键字，其它链接一律不猜，留给 release 页面兜底~
var updateDownloadPlatforms = [
    {
        id: "windows",
        label: "下载 Windows 版",
        // Windows / Win64 / Win32 / win-x64 / 电脑版这些写法都认；前面限定非字母，免得把 darwin-x64 认成 Windows 的说~
        pattern: /(?:^|[^a-z])(?:windows|win(?:32|64|10|11)|win[_\-\s]?(?:x64|x86|amd64|arm64))|\.exe(?:\b|$)|电脑版|桌面版/i
    },
    {
        id: "android",
        label: "下载 Android 版",
        pattern: /android|安卓|\bapk\b|\.apk(?:\b|$)/i
    }
];

function updateDialogTr(text) {
    return (typeof window.lipT === "function") ? window.lipT(text) : text;
}

function updatePlatformIndex(id) {
    for (var i = 0; i < updateDownloadPlatforms.length; i++) {
        if (updateDownloadPlatforms[i].id === id) { return i; }
    }
    return updateDownloadPlatforms.length;
}

//从 Release 的 Markdown 正文里解析下载链接：
//只收标准 [文字](链接)，文字里允许换行、前后多余空格、列表符号和简单的 **粗体** 标记；
//链接允许被 <...> 包住或带可选 title，GitHub 的 releases/download、releases/latest/download 跳转链接都照收~
function parseReleaseDownloadLinks(releaseBody) {
    var text = String(releaseBody == null ? "" : releaseBody).replace(/\r\n?/g, "\n");
    var re = /\[\s*([^\]]*?)\s*\]\s*\(\s*(?:<([^>]+)>|((?:[^()\s]|\([^()]*\))+))(?:\s+(?:"[^"]*"|'[^']*'|\([^)]*\)))?\s*\)/g;
    var links = [];
    var seenUrls = {};
    var match;
    while ((match = re.exec(text))) {
        var label = String(match[1] || "").replace(/\s+/g, " ").replace(/[*_`~]/g, "").trim();
        var url = String(match[2] || match[3] || "").trim();
        if (!url) { continue; }
        if (/^\/\//.test(url)) { url = "https:" + url; }
        //只认 http(s) 链接，相对路径 / 锚点之类的不瞎猜~
        if (!/^https?:\/\//i.test(url)) { continue; }
        //Release 正文里偶尔会把 & 写成 &amp;，还原后再打开~
        url = url.replace(/&amp;/gi, "&");
        if (seenUrls[url]) { continue; }
        //先看文字再看链接，文字里明说平台最靠谱~
        var platform = null;
        for (var i = 0; i < updateDownloadPlatforms.length && !platform; i++) {
            if (updateDownloadPlatforms[i].pattern.test(label)) { platform = updateDownloadPlatforms[i]; }
        }
        for (var j = 0; j < updateDownloadPlatforms.length && !platform; j++) {
            if (updateDownloadPlatforms[j].pattern.test(url)) { platform = updateDownloadPlatforms[j]; }
        }
        if (!platform) { continue; }
        //文字里没点明平台（比如只写「点我下载」），就用平台默认文案，别让人猜是哪个系统的包~
        var buttonLabel = label;
        if (!buttonLabel || !platform.pattern.test(buttonLabel)) {
            buttonLabel = updateDialogTr(platform.label);
        }
        seenUrls[url] = true;
        links.push({ platform: platform.id, label: buttonLabel, url: url, order: links.length });
    }
    //按平台固定顺序排：Windows 在前、Android 在后，同平台里保留正文顺序~
    links.sort(function (a, b) {
        var ai = updatePlatformIndex(a.platform);
        var bi = updatePlatformIndex(b.platform);
        return ai === bi ? (a.order - b.order) : (ai - bi);
    });
    return links;
}

//在按钮区里塞一个下载按钮：样式直接复用 #dialogView_update button 那一套，不另造皮肤~
function addUpdateDownloadButton(box, label, url, platformId) {
    var btn = document.createElement("button");
    btn.type = "button";
    btn.textContent = label;
    btn.className = "dialogView_update_download";
    btn.setAttribute("data-platform", platformId);
    btn.onclick = function () { openDownload(url); };
    box.appendChild(btn);
}

//下载按钮全从 Release 正文里来；一个平台链接都匹配不到就保留「打开 release 页面」这个兜底入口~
function renderUpdateDownloadButtons(info) {
    var box = document.getElementById("dialogView_update_buttons");
    if (!box) { return; }
    box.innerHTML = "";
    var links = parseReleaseDownloadLinks(info && info.releaseBody);
    if (!links.length) {
        var releaseUrl = (info && info.releaseUrl) ? String(info.releaseUrl).trim() : "";
        if (!releaseUrl) {
            releaseUrl = "https://github.com/" + (typeof OWNER !== "undefined" ? OWNER : "Winnako155")
                + "/" + (typeof REPO !== "undefined" ? REPO : "Zundamon-Sprite-Editor") + "/releases";
        }
        addUpdateDownloadButton(box, updateDialogTr("打开 release 页面"), releaseUrl, "release");
        return;
    }
    for (var i = 0; i < links.length; i++) {
        addUpdateDownloadButton(box, links[i].label, links[i].url, links[i].platform);
    }
}

// 更新弹窗的收起定时器：重新打开时先取消，免得旧定时器把新弹窗连遮罩一起收掉的说~
var dialogViewUpdateHideTimer = 0;

//info: checkGitHubVersion 的返回结果，用于展示版本号与 Release 介绍
function showDialogUpdate(info) {
    // 预览 iframe 模式不显示更新弹窗，免得盖在立绘编辑区上~
    if (typeof zsePreviewMode !== "undefined" && zsePreviewMode) { return; }
    var box = document.getElementById("dialogView_update");
    var bg = document.getElementById("dialogView_update_backGround");
    if (!box || !bg) { return; }
    if (dialogViewUpdateHideTimer) {
        clearTimeout(dialogViewUpdateHideTimer);
        dialogViewUpdateHideTimer = 0;
    }
    info = info || {};
    var title = updateDialogTr("发现新版本");
    if (info.latestVersion) {
        title += " " + info.latestVersion;
    }
    document.getElementById("dialogView_update_title").textContent = title;
    //直接使用 Release 正文(含换行与图片标签)，靠 CSS 的 white-space:pre-wrap 保留换行
    document.getElementById("dialogView_update_content").innerHTML = info.releaseBody
        || updateDialogTr("检测到有新版本啦！请选择一个渠道前往下载：");
    renderUpdateDownloadButtons(info);
    box.style.display = "flex";
    bg.style.display = "flex";
    // 先清掉上一次收起留下的动画状态再重排，保证每次打开遮罩和弹窗都能正常播进入动效~
    box.style.animation = "none";
    bg.style.animation = "none";
    void box.offsetWidth;
    box.style.animation = "showDialog 0.3s forwards ease";
    bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
}
function hideDialogViewUpdate() {
    var box = document.getElementById("dialogView_update");
    var bg = document.getElementById("dialogView_update_backGround");
    if (!box || !bg) { return; }
    // 本来就没显示就不用排收起定时器，免得白白留下残留状态~
    if (window.getComputedStyle(box).display === "none") { return; }
    box.style.animation = "hideDialog 0.3s forwards ease";
    bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
    if (dialogViewUpdateHideTimer) { clearTimeout(dialogViewUpdateHideTimer); }
    dialogViewUpdateHideTimer = setTimeout(function(){
        dialogViewUpdateHideTimer = 0;
        box.style.display = "none";
        bg.style.display = "none";
        // 收起后把动画也清干净，下次打开不会卡在 opacity: 0 的关闭态~
        box.style.animation = "";
        bg.style.animation = "";
    }, 300);
}
//打开下载链接：手机端(HBuilderX/HTML5+)交给系统浏览器打开，电脑端直接新标签页跳转~
function openDownload(url) {
    var target = String(url == null ? "" : url).trim();
    if (!target) return;
    if (typeof plus !== "undefined" && plus.runtime && plus.runtime.openURL) {
        plus.runtime.openURL(target);
    }
    else {
        window.open(target, "_blank");
    }
}
//复制文本到剪贴板：返回 true 表示已发起复制，false 表示环境不支持
function copyText(text){
    var str = String(text == null ? "" : text);
    if (typeof plus !== "undefined" && plus.navigator && plus.navigator.setClipboard) {
        plus.navigator.setClipboard(str);
        return true;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(str).catch(function(){});
        return true;
    }
    //老 WebView / 非安全上下文：退回到临时文本框 + execCommand
    try {
        var area = document.createElement("textarea");
        area.value = str;
        area.style.position = "fixed";
        area.style.left = "-9999px";
        area.style.top = "0";
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, area.value.length);
        var ok = document.execCommand("copy");
        document.body.removeChild(area);
        return ok;
    }
    catch (e) {
        console.error(e);
        return false;
    }
}
