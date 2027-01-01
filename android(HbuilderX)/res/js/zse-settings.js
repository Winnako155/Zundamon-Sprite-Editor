/* =========================================================
   设置页（独立模块）
   - 把原来散在关于条和顶栏的五项收拢到一页：立绘管理 / 检测更新 /
     立绘请愿 / 深浅色模式 / 界面语言~
   - 遮罩与上下滑动画直接复用 decideView 那一套（.decideViewBackdrop /
     .decideViewSheet + decideView_show / decideView_hide），不另造皮肤
   - 各入口还是走原来的方法（openLocalSpriteView / checkUpdate /
     openZundamonLink / zseTheme / lipShowLanguagePicker），这里只负责
     开关页面和同步开关状态，不另开第二套弹窗的说~
   ========================================================= */
(function () {
    "use strict";

    var HIDE_DURATION = 500; // 和 decideView_hide 的 0.5s 保持一致
    var hideTimer = 0;
    var media = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;

    function byId(id) {
        return document.getElementById(id);
    }

    function tr(text) {
        return typeof window.lipT === "function" ? window.lipT(text) : text;
    }

    function isOpen() {
        var view = byId("settingsView");
        return !!(view && view.style.display === "flex");
    }

    // 打开设置页：和立绘调整页一样从下往上滑出，收尾定时器先清掉，避免上一条收起动画把新页面关掉
    function openSettingsView(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        var bg = byId("settingsView_backGround");
        var view = byId("settingsView");
        if (!bg || !view) { return; }
        if (hideTimer) { clearTimeout(hideTimer); hideTimer = 0; }
        bg.style.display = "block";
        view.style.display = "flex";
        // 先清动画再强制回流，连续开关也能重新播一遍
        view.style.animation = "none";
        bg.style.animation = "none";
        void view.offsetWidth;
        view.style.animation = "decideView_show 0.5s forwards cubic-bezier(0.00, 0.74, 0.01, 1.00)";
        bg.style.animation = "backGround_show 0.5s forwards cubic-bezier(0.00, 0.74, 0.01, 1.00)";
        settingsRefresh();
    }

    // 关闭设置页：播完收起动画再隐藏，回到下面的选立绘界面
    function hideSettingsView() {
        var bg = byId("settingsView_backGround");
        var view = byId("settingsView");
        if (!bg || !view) { return; }
        if (view.style.display === "none" || hideTimer) { return; }
        view.style.animation = "decideView_hide 0.5s forwards cubic-bezier(0.25, 0.10, 0.25, 1.00)";
        bg.style.animation = "backGround_hide 0.5s forwards cubic-bezier(0.25, 0.10, 0.25, 1.00)";
        hideTimer = setTimeout(function () {
            hideTimer = 0;
            bg.style.display = "none";
            view.style.display = "none";
            bg.style.animation = "";
            view.style.animation = "";
        }, HIDE_DURATION);
    }

    // 刷新设置页上的动态状态：两个主题开关 + 当前语言 + 鸣谢里的 Star 名单
    function settingsRefresh() {
        refreshThemeSwitches();
        refreshLanguageValue();
        loadStarList(false);
    }

    function refreshThemeSwitches() {
        var mode = "auto";
        try {
            if (window.zseTheme && typeof window.zseTheme.get === "function") {
                mode = window.zseTheme.get();
            }
        } catch (e) { mode = "auto"; }
        var dark = document.documentElement.getAttribute("data-theme") === "dark";
        var autoBox = byId("input_settingsThemeAuto");
        var darkBox = byId("input_settingsDark");
        if (autoBox) { autoBox.checked = mode === "auto"; }
        if (darkBox) { darkBox.checked = dark; }
    }

    function refreshLanguageValue() {
        var el = byId("text_settingsLangValue");
        if (!el) { return; }
        if (typeof window.lipLanguageLabel === "function") {
            el.textContent = window.lipLanguageLabel();
        } else {
            el.textContent = tr("跟随系统");
        }
    }

    // 跟随系统开关：关掉时把当前实际模式落成手动的浅色 / 深色，免得一下子跳回另一种
    function settingsSetThemeAuto(checked) {
        if (!window.zseTheme || typeof window.zseTheme.set !== "function") {
            refreshThemeSwitches();
            return;
        }
        if (checked) {
            window.zseTheme.set("auto", true);
        } else {
            var dark = document.documentElement.getAttribute("data-theme") === "dark";
            window.zseTheme.set(dark ? "dark" : "light", true);
        }
        refreshThemeSwitches();
    }

    // 深色模式开关：手动设为深色 / 浅色；原来开着跟随系统的话会自动切成手动模式
    function settingsSetDark(checked) {
        if (!window.zseTheme || typeof window.zseTheme.set !== "function") {
            refreshThemeSwitches();
            return;
        }
        window.zseTheme.set(checked ? "dark" : "light", true);
        refreshThemeSwitches();
    }

    // 立绘管理：直接开原来的面板，面板关掉后设置页还在下面等着
    function settingsOpenSpriteManager(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        if (typeof window.openLocalSpriteView === "function") {
            window.openLocalSpriteView();
        }
    }

    // 检测更新：复用原来的 checkUpdate，这里传 true 表示手动触发，要出加载窗和结果提示
    function settingsCheckUpdate(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        if (typeof window.checkUpdate === "function") {
            window.checkUpdate(true);
        }
    }

    // 立绘请愿：还是走统一的 openZundamonLink，手机端用系统浏览器、电脑端新标签打开
    function settingsOpenRequest(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        if (typeof window.openZundamonLink === "function") {
            window.openZundamonLink("https://wj.qq.com/s2/28078491/ruwi/");
        }
    }

    // 原来关于条上的作者链接，也收进设置页底部
    function settingsOpenAuthor(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        if (typeof window.openZundamonLink === "function") {
            window.openZundamonLink("https://space.bilibili.com/696501979");
        }
    }

    // 界面语言：打开原来的语言选择面板，选完会整页重载，取消就回到设置页
    function settingsOpenLanguage(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        if (typeof window.lipShowLanguagePicker === "function") {
            window.lipShowLanguagePicker();
        }
    }

    // ---------- 恢复全部立绘至默认值 ----------
    var resetAllBusy = false;

    // 点这一行先弹警告确认，确认后才真的去清数据~
    function settingsResetAll(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        if (resetAllBusy) { return; }
        if (typeof window.showConfirmView !== "function") { return; }
        window.showConfirmView(
            tr("恢复全部立绘至默认值"),
            tr("这会把所有在立绘设置里改过的立绘重置为软件默认值，同时清掉本机自定义的互斥规则、回到程序内置的那套规则。\n"
                + "操作不可撤销，确定要恢复吗？\n"
                + "自己导入的自定义立绘和它们的配置不会被动到，会原样保留的说~"),
            settingsResetAllRun
        );
    }

    // 确认后的实际恢复流程：清本机立绘调整 → 清本机互斥规则 → 刷新当前立绘~
    // 全程走带 GIF 的 loading 窗口，成功 / 失败 / 超时 / 模块缺失每个分支都会 hideLoading
    function settingsResetAllRun() {
        if (resetAllBusy) { return; }
        resetAllBusy = true;
        var finished = false;
        var guardTimer = setTimeout(function () { finish(false, tr("操作超时")); }, 30000);

        function finish(ok, reason) {
            if (finished) { return; }
            finished = true;
            clearTimeout(guardTimer);
            resetAllBusy = false;
            if (typeof window.hideLoading === "function") { window.hideLoading(); }
            if (ok) {
                tip(tr("已恢复全部立绘至默认值"), 2600);
            } else {
                tip(tr("恢复默认值失败：") + (reason || tr("未知错误")), 4000, "#ff6b6b");
            }
        }

        var adjustApi = window.zseSpriteAdjust;
        var mutexApi = window.zseMutexStore;
        if (!adjustApi || typeof adjustApi.clearAll !== "function"
            || !mutexApi || typeof mutexApi.clearAllRules !== "function") {
            finish(false, tr("相关模块没有加载"));
            return;
        }
        if (typeof window.showLoading === "function") {
            window.showLoading(tr("正在恢复默认值..."));
        }

        var refreshCurrentSprite = function () {
            if (typeof window.zseReloadCurrentActorQuietly !== "function") {
                finish(true);
                return;
            }
            try {
                window.zseReloadCurrentActorQuietly(function (ok) {
                    if (ok === false) {
                        finish(false, tr("当前立绘刷新失败"));
                    } else {
                        finish(true);
                    }
                });
            } catch (e) {
                console.error(e);
                finish(false, tr("当前立绘刷新失败"));
            }
        };

        try {
            adjustApi.clearAll(function (adjustOk) {
                if (!adjustOk) {
                    finish(false, tr("立绘调整清除失败"));
                    return;
                }
                mutexApi.clearAllRules(function (rulesOk) {
                    if (!rulesOk) {
                        finish(false, tr("互斥规则清除失败"));
                        return;
                    }
                    // 规则清空后先让当前立绘的内置默认互斥规则重新生效，再刷新立绘显示~
                    try {
                        var actorKey = (typeof window.nowActorKey === "string") ? window.nowActorKey : "";
                        if (actorKey && window.zseMutexRuntime
                            && typeof window.zseMutexRuntime.applyForActor === "function") {
                            window.zseMutexRuntime.applyForActor(actorKey, { refresh: false });
                        }
                    } catch (e) {
                        console.error(e);
                    }
                    refreshCurrentSprite();
                });
            });
        } catch (e) {
            console.error(e);
            finish(false, tr("未知错误"));
        }
    }

    // ---------- 鸣谢：开发者 / CLI 贡献者 / Star 名单 / 所用技术与协议 ----------

    var DEVELOPER_URL = "https://github.com/Winnako155";
    // CLI 贡献者：PR #1 的提交者 styisme，GitHub 账号从上游 PR 页核实过
    var CONTRIBUTOR_URL = "https://github.com/styisme";
    var STAR_LIST_API = "https://api.github.com/repos/Winnako155/Zundamon-Sprite-Editor/stargazers?per_page=100";
    // Star 头像万一加载不出来就退回本地这枚，至少不会留一个裂图~
    var STAR_FALLBACK_AVATAR = "res/img/credits/avatar-fallback.svg";
    var STAR_LOAD_TIMEOUT = 15000; // 最长等 15 秒，超时也算加载失败，别让 loading 窗一直挂着
    var starState = "idle"; // idle / loading / loaded / failed
    var starUsers = [];

    // 统一的外链打开方式：HBuilder 打包的手机端走系统浏览器，其它环境新标签打开
    function openExternalUrl(url) {
        if (!url) { return; }
        if (typeof window.openZundamonLink === "function") {
            window.openZundamonLink(url);
            return;
        }
        window.open(url, "_blank");
    }

    // 开发者卡片：点整行（头像或名字）都进 GitHub 主页
    function creditsOpenDeveloper(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        openExternalUrl(DEVELOPER_URL);
    }

    // CLI 贡献者卡片：和开发者卡片一样整行点开 GitHub 主页
    function creditsOpenContributor(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        openExternalUrl(CONTRIBUTOR_URL);
    }

    // 技术协议入口：默认收起，点一下展开 / 收起，箭头由 CSS 跟着 isOpen 旋转
    function toggleCreditsTech(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        var card = byId("settings_creditsTechCard");
        var list = byId("settings_creditsTechList");
        var btn = byId("button_creditsTechToggle");
        if (!card || !list || !btn) { return; }
        var open = list.hasAttribute("hidden");
        if (open) {
            list.removeAttribute("hidden");
            card.classList.add("isOpen");
        } else {
            list.setAttribute("hidden", "hidden");
            card.classList.remove("isOpen");
        }
        btn.setAttribute("aria-expanded", open ? "true" : "false");
    }

    // 往 Star 列表框里塞一条状态（加载中 / 空名单 / 加载失败）
    function appendStarState(kind, text, showRetry) {
        var list = byId("settings_creditsStarList");
        if (!list) { return; }
        var box = document.createElement("div");
        box.className = "creditsStarsState" + (kind === "error" ? " isError" : "");
        if (kind === "error") {
            var icon = document.createElement("img");
            icon.className = "creditsStarsStateIcon";
            icon.src = "res/img/credits/warning.svg";
            icon.alt = "";
            icon.draggable = false;
            box.appendChild(icon);
        }
        var label = document.createElement("span");
        label.className = "creditsStarsStateText";
        label.textContent = text;
        box.appendChild(label);
        if (showRetry) {
            var retry = document.createElement("button");
            retry.type = "button";
            retry.className = "zseAdjustBtn creditsRetryButton";
            retry.textContent = tr("重试");
            retry.onclick = function (e) {
                if (e && e.stopPropagation) { e.stopPropagation(); }
                loadStarList(true);
            };
            box.appendChild(retry);
        }
        list.appendChild(box);
    }

    // 按 starState 画 Star 名单：加载中 / 加载失败 / 空名单 / 头像加用户名小胶囊
    // 名单文字属于数据区，动态文案都走 tr()，不受外层 data-i18n-skip 影响~
    function renderStarList() {
        var list = byId("settings_creditsStarList");
        if (!list) { return; }
        list.innerHTML = "";
        if (starState === "loading" || starState === "idle") {
            appendStarState("loading", tr("加载中..."), false);
            return;
        }
        if (starState === "failed") {
            appendStarState("error", tr("加载失败"), true);
            return;
        }
        if (!starUsers.length) {
            appendStarState("empty", tr("暂时还没有 Star"), false);
            return;
        }
        for (var i = 0; i < starUsers.length; i++) {
            (function (user) {
                var item = document.createElement("button");
                item.type = "button";
                item.className = "creditsStarItem";
                item.title = user.login;
                var avatar = document.createElement("img");
                avatar.className = "creditsStarAvatar";
                avatar.alt = "";
                avatar.draggable = false;
                avatar.src = user.avatarUrl;
                avatar.onerror = function () {
                    this.onerror = null;
                    this.src = STAR_FALLBACK_AVATAR;
                };
                var name = document.createElement("span");
                name.className = "creditsStarName";
                name.textContent = user.login;
                item.appendChild(avatar);
                item.appendChild(name);
                item.onclick = function (ev) {
                    if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                    openExternalUrl(user.htmlUrl);
                };
                list.appendChild(item);
            })(starUsers[i]);
        }
    }

    // 拉取 GitHub Star 名单：成功后整页只拉一次，失败保留「加载失败 + 重试」；
    // 全程用 loading.js 的 GIF 加载窗口，成功 / 失败 / 超时 / fetch 不可用四个分支都会 hideLoading~
    function loadStarList(force) {
        var list = byId("settings_creditsStarList");
        if (!list) { return; }
        if (!force && (starState === "loaded" || starState === "failed")) {
            renderStarList();
            return;
        }
        if (starState === "loading") { return; }
        starState = "loading";
        renderStarList();
        if (typeof window.showLoading === "function") {
            window.showLoading(tr("正在加载 Star 名单..."));
        }

        var settled = false; // 保证每次 loading 只收一次尾，不管哪条分支先回来
        var timer = setTimeout(function () { finish(false, []); }, STAR_LOAD_TIMEOUT);

        function finish(ok, users) {
            if (settled) { return; }
            settled = true;
            clearTimeout(timer);
            starUsers = ok ? users : [];
            starState = ok ? "loaded" : "failed";
            renderStarList();
            if (typeof window.hideLoading === "function") { window.hideLoading(); }
        }

        try {
            if (typeof fetch !== "function") {
                finish(false, []);
                return;
            }
            fetch(STAR_LIST_API, {
                headers: { Accept: "application/vnd.github+json" },
                cache: "no-store"
            }).then(function (res) {
                if (!res || !res.ok) { throw new Error("stargazers request failed"); }
                return res.json();
            }).then(function (data) {
                if (!Array.isArray(data)) { throw new Error("stargazers payload invalid"); }
                var users = [];
                for (var i = 0; i < data.length; i++) {
                    var row = data[i];
                    if (!row || typeof row.login !== "string" || !row.login) { continue; }
                    var avatarUrl = (typeof row.avatar_url === "string" && /^https:\/\//.test(row.avatar_url))
                        ? row.avatar_url
                        : STAR_FALLBACK_AVATAR;
                    var htmlUrl = (typeof row.html_url === "string" && /^https:\/\/github\.com\//.test(row.html_url))
                        ? row.html_url
                        : ("https://github.com/" + encodeURIComponent(row.login));
                    users.push({ login: row.login, avatarUrl: avatarUrl, htmlUrl: htmlUrl });
                }
                finish(true, users);
            }).catch(function () {
                finish(false, []);
            });
        } catch (e) {
            finish(false, []);
        }
    }

    // 鸣谢标题旁的圆形问号：把说明集中放这里，不在标题下面铺提示文字的说~
    function showCreditsHelp() {
        if (typeof window.showDialog !== "function") { return; }
        window.showDialog(tr("鸣谢"),
            tr("鸣谢板块列了开发者、CLI 贡献者、给项目点过 Star 的小伙伴，以及项目实际用到的技术和许可证~") + "\n"
            + "· " + tr("点开发者或 CLI 贡献者的头像或名字，会打开对应贡献者的 GitHub 主页；") + "\n"
            + "· " + tr("Star 名单是运行时从 GitHub API 读取的，需要联网；没网、请求失败或触发 GitHub 限流时会显示「加载失败」，可以点「重试」再试一次；") + "\n"
            + "· " + tr("点「所用技术与协议」可展开或收起技术清单，许可证按仓库内的 LICENSE 和依赖自带的许可文件核对整理，图标都随软件放在本地。")
        );
    }

    // 标题旁的圆形问号：说明文字统一放说明弹窗里，不堆在标题下面
    function showSettingsHelp() {
        if (typeof window.showDialog !== "function") { return; }
        window.showDialog(tr("设置"), tr(
            "设置页把常用入口都收在这里啦~\n"
            + "· 立绘管理：查看内置立绘和本地导入的立绘，卸载本地立绘，也能导入自定义 PSD 立绘；\n"
            + "· 检测更新：检查有没有新版本；\n"
            + "· 立绘请愿：打开立绘请愿问卷；\n"
            + "· 跟随系统 / 深色模式：控制深浅色外观；开着「跟随系统」时跟着系统走，手动拨「深色模式」会自动切成手动模式；\n"
            + "· 界面语言：打开语言选择面板，切换语言会重新载入页面。\n"
            + "点右上角「关闭」或点空白处就回到选立绘界面~"
        ) + "\n" + tr(
            "· 恢复全部立绘至默认值：会先弹出警告确认，确认后清掉本机所有立绘调整和自定义互斥规则、回到软件默认值，操作不可撤销；自己导入的自定义立绘和它们的配置不受影响的说~"
        ));
    }

    // 页面开着的时候系统主题变了（自动模式），把深色开关跟着同步一下
    if (media) {
        var onSystemThemeChange = function () {
            if (isOpen()) { refreshThemeSwitches(); }
        };
        if (media.addEventListener) { media.addEventListener("change", onSystemThemeChange); }
        else if (media.addListener) { media.addListener(onSystemThemeChange); }
    }

    window.openSettingsView = openSettingsView;
    window.hideSettingsView = hideSettingsView;
    window.settingsRefresh = settingsRefresh;
    window.showSettingsHelp = showSettingsHelp;
    window.settingsSetThemeAuto = settingsSetThemeAuto;
    window.settingsSetDark = settingsSetDark;
    window.settingsOpenSpriteManager = settingsOpenSpriteManager;
    window.settingsCheckUpdate = settingsCheckUpdate;
    window.settingsOpenRequest = settingsOpenRequest;
    window.settingsOpenAuthor = settingsOpenAuthor;
    window.settingsOpenLanguage = settingsOpenLanguage;
    window.settingsResetAll = settingsResetAll;
    window.creditsOpenDeveloper = creditsOpenDeveloper;
    window.creditsOpenContributor = creditsOpenContributor;
    window.toggleCreditsTech = toggleCreditsTech;
    window.showCreditsHelp = showCreditsHelp;
    window.zseSettings = {
        open: openSettingsView,
        close: hideSettingsView,
        refresh: settingsRefresh,
        showHelp: showSettingsHelp,
        loadStars: loadStarList,
        resetAll: settingsResetAll
    };
})();
