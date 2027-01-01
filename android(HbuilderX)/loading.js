/* ============================================================
   通用加载弹窗（loading.js）
   用于分析音频、读取 PSD 等耗时操作期间的全屏遮罩提示。
   用法：
     showLoading("正在分析音频...");    // 弹出并设置加载文字
     setLoadingText("正在解析口型..."); // 更新当前正在加载的内容
     hideLoading();                     // 播放收回动画后隐藏
   也可以使用 window.zseLoading.show / setText / hide。
   弹出、收回动画复用 dialog.css 中的 showDialog / hideDialog 关键帧，
   配色直接读取全局主题变量（--color-primary*），与现有弹窗保持一致。
   ============================================================ */
(function () {
    var HIDE_DURATION = 300; // 与现有弹窗收回动画时长一致
    var styleInjected = false;
    var domCreated = false;
    var visible = false;
    var hideTimer = 0;
    var backGround = null;
    var loadingView = null;
    var loadingText = null;

    // 首次使用时注入样式，页面只需要引入 loading.js 一个文件
    function injectStyle() {
        if (styleInjected) { return; }
        styleInjected = true;
        var css = [
            "#loadingView_backGround{",
            "    position: fixed;",
            "    top: 0;",
            "    left: 0;",
            "    width: 100%;",
            "    height: 100%;",
            "    background-color: rgba(0, 0, 0, 0.5);",
            "    z-index: 12000;",
            "    display: none;",
            "}",
            "#loadingView{",
            "    position: fixed;",
            "    top: 50%;",
            "    left: 50%;",
            "    transform: translate(-50%, -50%);",
            "    width: 80%;",
            "    max-width: 320px;",
            "    box-sizing: border-box;",
            "    background-color: var(--ui-surface, #fff);",
            "    border-radius: 10px;",
            "    padding: 22px 20px 18px;",
            "    z-index: 12001;",
            "    display: none;",
            "    flex-direction: column;",
            "    align-items: center;",
            "    justify-content: center;",
            "}",
            "#loadingView_gif{",
            "    display: block;",
            "    margin: 0 auto;",
            "    width: 120px;",
            "    max-width: 45vw;",
            "    height: auto;",
            "    pointer-events: none;",
            "    -webkit-user-drag: none;",
            "    user-select: none;",
            "}",
            "#loadingView_text{",
            "    margin: 12px 0 0;",
            "    width: 100%;",
            "    font-size: 15px;",
            "    line-height: 1.5;",
            "    /* 文字跟随当前立绘的主题深色，与项目其他弹窗统一 */",
            "    color: var(--color-primary-dark);",
            "    text-align: center;",
            "    word-break: break-all;",
            "}"
        ].join("\n");
        var style = document.createElement("style");
        style.id = "loadingView_style";
        style.type = "text/css";
        style.appendChild(document.createTextNode(css));
        (document.head || document.documentElement).appendChild(style);
    }

    // 懒创建弹窗节点，避免页面一启动就加载 GIF
    function ensureDom() {
        if (domCreated && loadingView) { return; }
        injectStyle();
        backGround = document.createElement("div");
        backGround.id = "loadingView_backGround";

        loadingView = document.createElement("div");
        loadingView.id = "loadingView";
        loadingView.setAttribute("role", "status");
        loadingView.setAttribute("aria-live", "polite");

        var gif = document.createElement("img");
        gif.id = "loadingView_gif";
        gif.src = "res/img/loading.gif";
        gif.alt = "";
        gif.draggable = false;

        loadingText = document.createElement("p");
        loadingText.id = "loadingView_text";
        loadingText.textContent = "加载中...";

        loadingView.appendChild(gif);
        loadingView.appendChild(loadingText);
        document.body.appendChild(backGround);
        document.body.appendChild(loadingView);
        domCreated = true;
    }

    // 播放弹出动画：先清掉旧动画并强制重排，避免连续显示时动画不重播
    function playShowAnimation() {
        backGround.style.display = "block";
        loadingView.style.display = "flex";
        backGround.style.animation = "none";
        loadingView.style.animation = "none";
        void loadingView.offsetHeight;
        loadingView.style.animation = "showDialog 0.3s forwards ease";
        backGround.style.animation = "showDialog_BackGround 0.3s forwards ease";
    }

    // 显示加载弹窗；已显示时只更新文字，不重播动画
    function showLoading(text) {
        ensureDom();
        if (hideTimer) {
            clearTimeout(hideTimer);
            hideTimer = 0;
        }
        var content = (text === undefined || text === null || text === "") ? "加载中..." : String(text);
        loadingText.textContent = content;
        if (visible) { return; }
        visible = true;
        playShowAnimation();
    }

    // 更新加载文字（弹窗未创建或未显示时安全忽略）
    function setLoadingText(text) {
        if (!domCreated || !loadingText) { return; }
        if (text === undefined || text === null) { return; }
        loadingText.textContent = String(text);
    }

    // 收回加载弹窗：播完收回动画后再隐藏，与现有弹窗一致
    function hideLoading() {
        if (!domCreated || !visible) { return; }
        visible = false;
        loadingView.style.animation = "hideDialog 0.3s forwards ease";
        backGround.style.animation = "hideDialog_BackGround 0.3s forwards ease";
        if (hideTimer) { clearTimeout(hideTimer); }
        hideTimer = setTimeout(function () {
            hideTimer = 0;
            loadingView.style.display = "none";
            backGround.style.display = "none";
            loadingView.style.animation = "";
            backGround.style.animation = "";
        }, HIDE_DURATION);
    }

    window.showLoading = showLoading;
    window.hideLoading = hideLoading;
    window.setLoadingText = setLoadingText;
    window.zseLoading = {
        show: showLoading,
        hide: hideLoading,
        setText: setLoadingText
    };
})();
