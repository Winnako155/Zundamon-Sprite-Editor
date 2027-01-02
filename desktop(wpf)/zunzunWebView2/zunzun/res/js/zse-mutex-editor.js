/* =========================================================
   立绘互斥逻辑编辑器（界面模块）
   - 负责立绘调整页里那块「互斥逻辑」编辑区：代码输入、语法检查提示、
     载入示例 / 恢复默认 / 保存并生效按钮、运行时错误展示
   - 规则语法检查和执行交给 zse-mutex-engine.js，本机保存交给 zse-mutex-store.js，
     这里只管界面和交互，三块互相分开的说~
   - 说明类文字全部收进标题旁的圆形问号按钮，用通用弹窗展示~
   ========================================================= */
(function (root) {
    "use strict";

    var active = null; // 当前打开的编辑器状态
    var ui = null; // 编辑区常用节点引用
    var checkTimer = 0; // 输入时语法检查的防抖定时器
    var openToken = 0; // 每次打开递增，异步读取本机规则回来时据此跳过过期打开
    var preferredFnLang = "cn"; // 用户上次选的中文 / 英文函数名习惯

    function byId(id) {
        return document.getElementById(id);
    }

    // ---------- 手机端蓝图页允许横屏 / 退出恢复原方向 ----------
    // 只在蓝图模式期间放开方向；切回代码、离开调整页、切换标签页都会恢复进入前的方向，
    // 不会把其它页面的方向锁带跑的说~
    var blueprintOrientationGuard = null;

    function isMobileClient() {
        try {
            if (root.plus && root.plus.os && root.plus.os.name) {
                return root.plus.os.name !== "PC";
            }
            if (root.plus) { return true; }
        } catch (e) { /* 继续看 UA */ }
        var ua = (root.navigator && root.navigator.userAgent) ? String(root.navigator.userAgent) : "";
        return /Android|iPhone|iPad|iPod|Mobile|HBuilder|Html5Plus|Windows Phone/i.test(ua);
    }

    function getScreenOrientationName() {
        try {
            if (root.screen && root.screen.orientation && root.screen.orientation.type) {
                return String(root.screen.orientation.type);
            }
            var angle = (typeof root.orientation === "number") ? root.orientation : 0;
            if (angle === 90) { return "landscape-primary"; }
            if (angle === -90 || angle === 270) { return "landscape-secondary"; }
            if (angle === 180) { return "portrait-secondary"; }
        } catch (e) { /* 忽略 */ }
        return "portrait-primary";
    }

    // Android 上直接用 Native.js 设当前 Activity 的 requestedOrientation：
    // free = SCREEN_ORIENTATION_FULL_SENSOR（允许重力感应转到横屏），
    // 退出时按进入前记下的方向锁回去，别影响别的页面~
    function setAndroidOrientation(mode) {
        try {
            var p = root.plus;
            if (!p || !p.android || typeof p.android.runtimeMainActivity !== "function") { return false; }
            var activity = p.android.runtimeMainActivity();
            if (!activity) { return false; }
            try { p.android.importClass(activity); } catch (e1) { /* 忽略 */ }
            if (typeof activity.setRequestedOrientation !== "function") { return false; }
            var info = null;
            try { info = p.android.importClass("android.content.pm.ActivityInfo"); } catch (e2) { /* 用数字兜底 */ }
            var value;
            if (mode === "free") {
                value = info && info.SCREEN_ORIENTATION_FULL_SENSOR;
                if (value === undefined || value === null) { value = info && info.SCREEN_ORIENTATION_SENSOR; }
                if (value === undefined || value === null) { value = 10; }
            } else {
                var map = {
                    "portrait-primary": [info && info.SCREEN_ORIENTATION_PORTRAIT, 1],
                    "portrait-secondary": [info && info.SCREEN_ORIENTATION_REVERSE_PORTRAIT, 9],
                    "landscape-primary": [info && info.SCREEN_ORIENTATION_LANDSCAPE, 0],
                    "landscape-secondary": [info && info.SCREEN_ORIENTATION_REVERSE_LANDSCAPE, 8]
                };
                var pair = map[mode] || map["portrait-primary"];
                value = (pair && pair[0] !== undefined && pair[0] !== null) ? pair[0] : pair[1];
            }
            activity.setRequestedOrientation(value);
            return true;
        } catch (e) {
            return false;
        }
    }

    function enterBlueprintScreenOrientation() {
        if (blueprintOrientationGuard) { return; }
        if (!isMobileClient()) { return; }
        var previous = getScreenOrientationName();
        var guard = { previous: previous, channel: "" };
        blueprintOrientationGuard = guard;
        if (setAndroidOrientation("free")) {
            guard.channel = "android";
            return;
        }
        try {
            var p = root.plus;
            if (p && p.screen && typeof p.screen.lockOrientation === "function") {
                p.screen.lockOrientation("all");
                guard.channel = "plus";
                return;
            }
        } catch (e1) { /* 继续试标准 API */ }
        try {
            var so = root.screen && root.screen.orientation;
            if (so) {
                if (typeof so.lock === "function") {
                    var res = so.lock("any");
                    if (res && typeof res.then === "function") {
                        res.then(null, function () {
                            try { if (typeof so.unlock === "function") { so.unlock(); } } catch (e2) { /* 忽略 */ }
                        });
                    }
                    guard.channel = "web";
                } else if (typeof so.unlock === "function") {
                    so.unlock();
                    guard.channel = "web";
                }
            }
        } catch (e3) { /* 不支持就保持原样，不影响编辑 */ }
    }

    function restoreBlueprintScreenOrientation() {
        var guard = blueprintOrientationGuard;
        if (!guard) { return; }
        blueprintOrientationGuard = null;
        if (guard.channel === "android") {
            if (!setAndroidOrientation(guard.previous)) {
                try {
                    var p = root.plus;
                    if (p && p.screen && typeof p.screen.lockOrientation === "function") {
                        p.screen.lockOrientation(guard.previous || "portrait-primary");
                    }
                } catch (e1) { /* 忽略 */ }
            }
            return;
        }
        if (guard.channel === "plus") {
            try { root.plus.screen.lockOrientation(guard.previous || "portrait-primary"); } catch (e2) { /* 忽略 */ }
            return;
        }
        if (guard.channel === "web") {
            try {
                var so = root.screen && root.screen.orientation;
                if (!so) { return; }
                if (typeof so.lock === "function") {
                    var res = so.lock(guard.previous || "portrait-primary");
                    if (res && typeof res.then === "function") {
                        res.then(null, function () {
                            try { if (typeof so.unlock === "function") { so.unlock(); } } catch (e3) { /* 忽略 */ }
                        });
                    }
                } else if (typeof so.unlock === "function") {
                    so.unlock();
                }
            } catch (e4) { /* 忽略 */ }
        }
    }

    // ---------- 建立编辑区 DOM（只在第一次打开时建一次） ----------
    function ensureUi(container) {
        if (container._zseMutexUi) {
            ui = container._zseMutexUi;
            return ui;
        }
        container.classList.add("zseMutexPanel");
        container.innerHTML =
            '<div class="zseMutexToolbar">' +
                '<div class="zseMutexTitleRow">' +
                    '<p class="zseMutexTitle">互斥逻辑</p>' +
                    '<button type="button" class="lipHelpButton" id="zseMutexHelp" aria-label="互斥逻辑说明">?</button>' +
                    // 代码 / 蓝图两种模式：同一份规则，随时可以互相切换~
                    '<div class="zseMutexModeSwitch" id="zseMutexModeSwitch" role="tablist" aria-label="编辑模式">' +
                        '<button type="button" class="zseMutexModeBtn isActive" id="zseMutexModeCode" role="tab" aria-selected="true">代码</button>' +
                        '<button type="button" class="zseMutexModeBtn" id="zseMutexModeBlueprint" role="tab" aria-selected="false">蓝图</button>' +
                    '</div>' +
                '</div>' +
                '<div class="zseMutexActions">' +
                    '<button type="button" class="zseAdjustBtn" id="zseMutexExample">载入示例</button>' +
                    '<button type="button" class="zseAdjustBtn" id="zseMutexRestore">恢复内置规则</button>' +
                    '<button type="button" class="zseAdjustBtn isPrimary" id="zseMutexSave">保存并生效</button>' +
                '</div>' +
            '</div>' +
            '<p class="zseMutexHint" id="zseMutexHint" role="status"></p>' +
            // 编辑区旁边放参考资料：上面是当前立绘的 ID 对照表，下面是可折叠的函数提示集~
            '<div class="zseMutexBody">' +
                '<div class="zseMutexCodeWorkspace" id="zseMutexCodeWorkspace">' +
                    '<div class="zseMutexEditorCol">' +
                        // 函数名中英文切换：中文别名和原版英文函数名之间一键互转，蓝图生成的代码也跟着走~
                        '<div class="zseMutexCodeBar">' +
                            '<span class="zseMutexCodeBarLabel">函数名</span>' +
                            '<div class="zseMutexLangSwitch" role="group" aria-label="函数名语言">' +
                                '<button type="button" class="zseMutexLangBtn isActive" id="zseMutexLangCn">中文</button>' +
                                '<button type="button" class="zseMutexLangBtn" id="zseMutexLangEn">英文</button>' +
                            '</div>' +
                        '</div>' +
                        '<div class="zseMutexEditorWrap" id="zseMutexEditorWrap">' +
                            '<pre class="zseMutexGutter" id="zseMutexGutter" aria-hidden="true">1</pre>' +
                            '<textarea class="zseMutexCode" id="zseMutexCode" spellcheck="false" autocomplete="off" ' +
                                'autocapitalize="off" autocorrect="off" wrap="off" aria-label="互斥逻辑代码"></textarea>' +
                        '</div>' +
                        '<div class="zseMutexDiagnostics" id="zseMutexDiagnostics" role="list" aria-live="polite"></div>' +
                    '</div>' +
                '</div>' +
                // 蓝图工作区：具体画布和节点栏由 zse-mutex-blueprint-ui.js 负责填进来~
                '<div class="zseMutexBlueprintWorkspace" id="zseMutexBlueprintWorkspace" style="display:none;"></div>' +
                '<aside class="zseMutexSide" id="zseMutexSide" aria-label="互斥逻辑参考资料">' +
                    // 函数提示放上面一点：折叠着也一眼能看到入口，展开后随时查；ID 对照表紧跟在下面~
                    '<details class="zseMutexSideSection" id="zseMutexApiSection">' +
                        '<summary>函数提示</summary>' +
                        '<div class="zseMutexApiList" id="zseMutexApiList"></div>' +
                    '</details>' +
                    '<details class="zseMutexSideSection" id="zseMutexIdSection" open>' +
                        '<summary>ID 对照表</summary>' +
                        '<div class="zseMutexIdList" id="zseMutexIdList"></div>' +
                    '</details>' +
                '</aside>' +
            '</div>';

        ui = {
            panel: container,
            code: byId("zseMutexCode"),
            gutter: byId("zseMutexGutter"),
            editorWrap: byId("zseMutexEditorWrap"),
            hint: byId("zseMutexHint"),
            diagnostics: byId("zseMutexDiagnostics"),
            idList: byId("zseMutexIdList"),
            apiList: byId("zseMutexApiList"),
            saveBtn: byId("zseMutexSave"),
            exampleBtn: byId("zseMutexExample"),
            restoreBtn: byId("zseMutexRestore"),
            helpBtn: byId("zseMutexHelp"),
            modeCodeBtn: byId("zseMutexModeCode"),
            modeBlueprintBtn: byId("zseMutexModeBlueprint"),
            codeWorkspace: byId("zseMutexCodeWorkspace"),
            blueprintWorkspace: byId("zseMutexBlueprintWorkspace"),
            langCnBtn: byId("zseMutexLangCn"),
            langEnBtn: byId("zseMutexLangEn")
        };
        container._zseMutexUi = ui;
        renderApiList();

        ui.code.addEventListener("input", function () {
            if (!active) { return; }
            active.statusNote = "";
            // 改了代码以后旧的运行错误可能已经不适用了，先不展示，保存时会清掉
            active.runtimeError = null;
            updateGutter();
            scheduleCheck();
        });
        ui.code.addEventListener("scroll", function () {
            if (ui && ui.gutter) { ui.gutter.scrollTop = ui.code.scrollTop; }
        });
        ui.code.addEventListener("keydown", function (ev) {
            if (ev && ev.key === "Tab" && !ev.shiftKey) {
                if (ev.preventDefault) { ev.preventDefault(); }
                insertIndent();
            }
        });
        ui.saveBtn.addEventListener("click", function () { saveCurrent(); });
        ui.exampleBtn.addEventListener("click", function () {
            if (!active) { return; }
            if (active.mode === "blueprint") {
                loadBlueprintExample();
                return;
            }
            if (!root.zseMutexEngine) { return; }
            replaceWithConfirm(root.zseMutexEngine.EXAMPLE_SOURCE, "已载入示例（还没保存）");
        });
        ui.restoreBtn.addEventListener("click", function () {
            if (!active) { return; }
            var target = restoreTargetText();
            var note = active.context.kind === "builtin"
                ? "已填入内置立绘自带的规则（还没保存）"
                : "已清空编辑区（还没保存）";
            if (active.mode === "blueprint") {
                restoreInBlueprint(target, note);
                return;
            }
            replaceWithConfirm(target, note);
        });
        ui.helpBtn.addEventListener("click", function () { showHelp(); });
        ui.modeCodeBtn.addEventListener("click", function () { switchMode("code"); });
        ui.modeBlueprintBtn.addEventListener("click", function () { switchMode("blueprint"); });
        ui.langCnBtn.addEventListener("click", function () { setFnLang("cn"); });
        ui.langEnBtn.addEventListener("click", function () { setFnLang("en"); });
        return ui;
    }

    // ---------- 打开 / 关闭 ----------
    // context = { actorKey, name, kind: "builtin" | "custom", defaultSource }
    function open(container, context) {
        if (!container || !context) { return; }
        restoreBlueprintScreenOrientation();
        clearTimeout(checkTimer);
        checkTimer = 0;
        ensureUi(container);

        var token = ++openToken;
        active = {
            container: container,
            context: context,
            baseline: "",
            savedEntry: null,
            loaded: false,
            saving: false,
            saveWaiters: [],
            lastCheck: null,
            runtimeError: null,
            statusNote: "",
            token: token,
            // 蓝图模式相关状态：图、生成出来的源码、进入蓝图时的原始代码~
            mode: "code",
            graph: null,
            graphSource: "",
            blueprintEntrySource: "",
            graphHasSemanticChange: false,
            blueprintCheck: null,
            fnLang: preferredFnLang
        };
        if (root.zseMutexBlueprintUi && typeof root.zseMutexBlueprintUi.close === "function") {
            root.zseMutexBlueprintUi.close();
        }
        updateModeUi();
        updateLangUi();

        ui.restoreBtn.textContent = context.kind === "builtin" ? "恢复内置规则" : "清空规则";
        ui.code.value = "";
        ui.code.disabled = true;
        ui.code.placeholder = "";
        ui.code.scrollTop = 0;
        ui.code.scrollLeft = 0;
        ui.gutter.textContent = "1";
        ui.gutter.scrollTop = 0;
        ui.diagnostics.innerHTML = "";
        ui.idList.innerHTML = "";
        var sideEl = byId("zseMutexSide");
        if (sideEl) { sideEl.scrollTop = 0; }
        ui.editorWrap.classList.remove("hasError");
        ui.saveBtn.disabled = true;
        ui.exampleBtn.disabled = true;
        ui.restoreBtn.disabled = true;
        ui.hint.textContent = "正在读取本机规则...";

        if (!root.zseMutexEngine || !root.zseMutexStore) {
            ui.hint.textContent = "互斥逻辑模块没有加载完全，请检查 res/js/zse-mutex-*.js 是否存在的说~";
            return;
        }
        // 本机规则可能还在预读，读完再填充编辑区，避免先闪一下空白
        root.zseMutexStore.preload(function () {
            if (!active || active.token !== token) { return; }
            finishOpen();
        });
    }

    function finishOpen() {
        if (!active) { return; }
        var ctx = active.context;
        var engine = root.zseMutexEngine;
        var store = root.zseMutexStore;
        var runtime = root.zseMutexRuntime;
        var defaultSource = ctx.defaultSource || "";
        var saved = store.getRule(ctx.actorKey);
        active.savedEntry = saved || null;
        // textarea 的 value 会把 \r\n 统一成 \n，这里先统一换行，
        // 否则从立绘 js 里取出来的源码带 \r 会一打开就被判定成“未保存修改”~
        var effective = engine.normalizeSource(saved ? saved.source : defaultSource);
        active.baseline = effective;
        active.loaded = true;
        active.fnLang = detectFnLang(effective);
        preferredFnLang = active.fnLang;
        updateLangUi();

        ui.code.disabled = false;
        ui.exampleBtn.disabled = false;
        ui.restoreBtn.disabled = false;
        ui.code.value = effective;
        if (!effective && !defaultSource) {
            ui.code.placeholder = ctx.kind === "builtin"
                ? "这个立绘原本没有互斥规则，可以点「载入示例」参考着写~"
                : "自定义立绘默认没有互斥规则，可以点「载入示例」参考着写~";
        } else {
            ui.code.placeholder = "";
        }
        active.runtimeError = (runtime && typeof runtime.getLastError === "function")
            ? runtime.getLastError(ctx.actorKey) : null;

        updateGutter();
        active.lastCheck = engine.check(effective);
        renderDiagnostics();
        renderApiList();
        renderIdReference();
        updateStatus();
        updateSaveState();
    }

    // 调整页收起时调用：清掉防抖定时器，避免关掉以后还动界面
    function close() {
        restoreBlueprintScreenOrientation();
        clearTimeout(checkTimer);
        checkTimer = 0;
        if (root.zseMutexBlueprintUi && typeof root.zseMutexBlueprintUi.close === "function") {
            root.zseMutexBlueprintUi.close();
        }
        active = null;
    }

    // ---------- 状态与提示 ----------
    function isDirty() {
        if (!active || !ui) { return false; }
        if (active.mode === "blueprint") {
            // 蓝图还没动过结构时，比较进入蓝图前的原始代码；动过结构以后比较生成的代码~
            if (active.graphHasSemanticChange) { return active.graphSource !== active.baseline; }
            return active.blueprintEntrySource !== active.baseline;
        }
        return ui.code.value !== active.baseline;
    }

    // 当前模式对应的规则源码（蓝图模式取生成的代码）
    function currentSource() {
        if (!active) { return ""; }
        return active.mode === "blueprint" ? active.graphSource : ui.code.value;
    }

    // 按当前代码里中英文函数出现的多少猜一下习惯；空代码就沿用上次选择~
    function detectFnLang(source) {
        var text = String(source == null ? "" : source);
        var cnNames = ["当前列表", "列表中已选", "列表选中项", "已选中", "清空列表", "显示列表", "隐藏列表", "选中项", "提示"];
        var enNames = ["getListSelectStateByID", "getItemStateByID", "clearTheRowListState", "changeTheRowListState", "selectItemByID", "tip"];
        var cnCount = 0;
        var enCount = 0;
        var i;
        for (i = 0; i < cnNames.length; i++) {
            if (new RegExp(cnNames[i] + "\\s*\\(").test(text)) { cnCount++; }
        }
        for (i = 0; i < enNames.length; i++) {
            if (new RegExp(enNames[i] + "\\s*\\(").test(text)) { enCount++; }
        }
        if (enCount > cnCount) { return "en"; }
        if (cnCount > enCount) { return "cn"; }
        return preferredFnLang;
    }

    function updateLangUi() {
        if (!ui) { return; }
        var lang = (active && active.fnLang) ? active.fnLang : preferredFnLang;
        if (ui.langCnBtn) {
            ui.langCnBtn.classList.toggle("isActive", lang !== "en");
            ui.langCnBtn.setAttribute("aria-pressed", lang !== "en" ? "true" : "false");
        }
        if (ui.langEnBtn) {
            ui.langEnBtn.classList.toggle("isActive", lang === "en");
            ui.langEnBtn.setAttribute("aria-pressed", lang === "en" ? "true" : "false");
        }
    }

    // 生成蓝图代码时按当前函数名语言再翻一遍（蓝图内部始终用中文别名生成，好维护）~
    function generateSourceForMode(graph) {
        if (!root.zseMutexBlueprint) { return ""; }
        var src = root.zseMutexBlueprint.generate(graph);
        if (active && active.fnLang === "en" && typeof root.zseMutexBlueprint.translateSource === "function") {
            src = root.zseMutexBlueprint.translateSource(src, "cn2en");
        }
        return src;
    }

    // 中英文函数名切换：当前编辑内容原地互转，规则意思不变~
    function setFnLang(lang) {
        if (!active || !active.loaded) { return; }
        lang = lang === "en" ? "en" : "cn";
        if (active.fnLang === lang) { return; }
        active.fnLang = lang;
        preferredFnLang = lang;
        if (!root.zseMutexBlueprint || typeof root.zseMutexBlueprint.translateSource !== "function") {
            updateLangUi();
            return;
        }
        var note = lang === "en" ? "函数名已切换为英文（还没保存）" : "函数名已切换为中文（还没保存）";
        if (active.mode === "blueprint") {
            active.graphSource = generateSourceForMode(active.graph);
            active.graphHasSemanticChange = true;
            active.statusNote = note;
            active.runtimeError = null;
            updateLangUi();
            renderApiList();
            runBlueprintCheck();
            updateStatus();
            updateSaveState();
            return;
        }
        var before = ui.code.value;
        var after = root.zseMutexBlueprint.translateSource(before, lang === "en" ? "cn2en" : "en2cn");
        if (after !== before) {
            ui.code.value = after;
            active.statusNote = note;
            active.runtimeError = null;
            updateGutter();
        }
        updateLangUi();
        renderApiList();
        runCheckNow();
        updateStatus();
        updateSaveState();
        if (typeof root.tip === "function" && after !== before) {
            root.tip(lang === "en" ? "已切换为原版英文函数名" : "已切换为中文函数名", 1800);
        }
    }

    function defaultSource() {
        return (active && active.context && active.context.defaultSource) ? active.context.defaultSource : "";
    }

    // 「恢复内置规则 / 清空规则」要把编辑区换成的内容
    function restoreTargetText() {
        if (!active) { return ""; }
        return active.context.kind === "builtin" ? defaultSource() : "";
    }

    function updateGutter() {
        if (!ui) { return; }
        var lines = String(ui.code.value || "").split("\n");
        var total = Math.max(1, lines.length);
        var out = [];
        for (var i = 1; i <= total; i++) { out.push(String(i)); }
        ui.gutter.textContent = out.join("\n");
        ui.gutter.scrollTop = ui.code.scrollTop;
    }

    function updateStatus(overrideText) {
        if (!active) { return; }
        var dirty = isDirty();
        var check = active.mode === "blueprint" ? active.blueprintCheck : active.lastCheck;
        var mainText = "";
        if (overrideText) {
            mainText = overrideText;
        } else if (dirty) {
            mainText = active.statusNote || "● 有未保存的修改";
        } else if (active.context.kind === "builtin") {
            if (active.savedEntry) {
                mainText = String(active.savedEntry.source).trim() === ""
                    ? "本机规则为空：这个立绘不执行互斥规则"
                    : "使用本机保存的规则（立即生效）";
            } else {
                var hasBuiltinRule = active.context.hasBuiltinHook !== undefined
                    ? !!active.context.hasBuiltinHook : !!defaultSource();
                mainText = hasBuiltinRule
                    ? "当前使用内置立绘自带的互斥规则"
                    : "这个立绘本身没有写互斥规则，按分组自身的多选设置执行";
            }
        } else {
            mainText = active.savedEntry ? "使用本机保存的规则（立即生效）" : "自定义立绘默认没有互斥规则";
        }
        var parts = [mainText];
        if (check && !check.ok) {
            parts.push((active.mode === "blueprint" ? "蓝图检查未通过" : "语法检查未通过") + "（" + check.errors.length + " 处）");
        } else if (dirty) {
            parts.push(active.mode === "blueprint"
                ? "蓝图检查通过，点「保存并生效」后生效的说~"
                : "语法检查通过，点「保存并生效」后生效的说~");
        }
        ui.hint.textContent = parts.join(" · ");
    }

    function updateSaveState() {
        if (!active || !ui) { return; }
        var checkOk = active.mode === "blueprint"
            ? !!(active.blueprintCheck && active.blueprintCheck.ok)
            : !!(active.lastCheck && active.lastCheck.ok);
        ui.saveBtn.disabled = !active.loaded || active.saving || !isDirty() || !checkOk;
    }

    // ---------- 代码 / 蓝图模式切换 ----------
    function updateModeUi() {
        if (!ui) { return; }
        var isBp = !!(active && active.mode === "blueprint");
        if (ui.modeCodeBtn) {
            ui.modeCodeBtn.classList.toggle("isActive", !isBp);
            ui.modeCodeBtn.setAttribute("aria-selected", isBp ? "false" : "true");
        }
        if (ui.modeBlueprintBtn) {
            ui.modeBlueprintBtn.classList.toggle("isActive", isBp);
            ui.modeBlueprintBtn.setAttribute("aria-selected", isBp ? "true" : "false");
        }
        if (ui.codeWorkspace) { ui.codeWorkspace.style.display = isBp ? "none" : "flex"; }
        if (ui.blueprintWorkspace) { ui.blueprintWorkspace.style.display = isBp ? "flex" : "none"; }
    }

    function switchMode(mode) {
        if (!active || !active.loaded || active.saving) { return; }
        if (mode === active.mode) { return; }
        if (mode === "blueprint") {
            enterBlueprintMode();
        } else {
            enterCodeMode();
        }
    }

    function normalizeText(text) {
        return root.zseMutexEngine ? root.zseMutexEngine.normalizeSource(text) : String(text == null ? "" : text);
    }

    function enterBlueprintMode() {
        if (!root.zseMutexBlueprint || !root.zseMutexBlueprintUi) {
            ui.hint.textContent = "蓝图模块没有加载，请检查 res/js/zse-mutex-blueprint*.js 是否存在的说~";
            return;
        }
        var engine = root.zseMutexEngine;
        var src = normalizeText(ui.code.value);
        var graph = null;
        // 1) 刚才在蓝图里改过、代码还没变：直接拿回原来的图，位置和注释都还在
        if (active.graph && (src === active.graphSource || src === active.blueprintEntrySource)) {
            graph = root.zseMutexBlueprint.clone(active.graph);
        }
        // 2) 本机保存时附带过蓝图：源码完全一致就还原那个图
        if (!graph && active.savedEntry && active.savedEntry.blueprint
            && typeof active.savedEntry.blueprintSource === "string"
            && normalizeText(active.savedEntry.blueprintSource) === src) {
            graph = root.zseMutexBlueprint.clone(active.savedEntry.blueprint);
        }
        // 3) 剩下的情况从代码反向解析成节点图
        if (!graph) {
            var parsed = root.zseMutexBlueprint.parse(src, { reference: active.context.reference });
            if (!parsed.ok) {
                var msg = (parsed.errors && parsed.errors[0] && parsed.errors[0].message) || "这段代码暂时转不成蓝图";
                if (typeof root.showDialog === "function") {
                    root.showDialog("蓝图模式", msg + "\n\n可以先在代码模式里继续编辑，或者点「载入示例」看看蓝图能认的写法~");
                } else if (typeof root.tip === "function") {
                    root.tip(msg, 3600);
                }
                return;
            }
            graph = parsed.graph;
        }
        active.mode = "blueprint";
        active.graph = root.zseMutexBlueprint.normalizeGraph(graph);
        active.graphSource = generateSourceForMode(active.graph);
        active.blueprintEntrySource = src;
        active.graphHasSemanticChange = false;
        active.runtimeError = null;
        // 手机端蓝图页允许横屏：退出时会恢复进入前的方向~
        enterBlueprintScreenOrientation();
        // 先把蓝图工作区显示出来再建画布，否则端口尺寸全是 0，第一次进来连线会画不出来~
        updateModeUi();
        root.zseMutexBlueprintUi.open(ui.blueprintWorkspace, {
            graph: active.graph,
            reference: active.context.reference,
            onCommit: onBlueprintCommit
        });
        active.graph = root.zseMutexBlueprintUi.getGraph();
        if (!active.graph) { active.graph = root.zseMutexBlueprint.createEmptyGraph(); }
        active.graphSource = generateSourceForMode(active.graph);
        runBlueprintCheck();
        updateStatus();
        updateSaveState();
    }

    function enterCodeMode() {
        if (!active || active.mode !== "blueprint") { return; }
        // 蓝图里动过结构就写回生成的新代码；只是挪了位置 / 整理布局就还原进入前的源码~
        if (active.graphHasSemanticChange) {
            ui.code.value = active.graphSource;
        } else {
            ui.code.value = active.blueprintEntrySource;
        }
        if (root.zseMutexBlueprintUi && typeof root.zseMutexBlueprintUi.close === "function") {
            root.zseMutexBlueprintUi.close();
        }
        restoreBlueprintScreenOrientation();
        active.mode = "code";
        active.graphHasSemanticChange = false;
        active.runtimeError = null;
        updateModeUi();
        updateGutter();
        active.lastCheck = root.zseMutexEngine.check(ui.code.value);
        renderDiagnostics();
        updateStatus();
        updateSaveState();
    }

    // 蓝图每次变动都会回调到这里：重新生成代码、跑校验、刷新状态
    function onBlueprintCommit(graph, meta) {
        if (!active || active.mode !== "blueprint" || !root.zseMutexBlueprint) { return; }
        active.graph = root.zseMutexBlueprint.normalizeGraph(graph);
        active.graphSource = generateSourceForMode(active.graph);
        if (meta && meta.semantic) { active.graphHasSemanticChange = true; }
        active.runtimeError = null;
        active.statusNote = "";
        runBlueprintCheck();
        updateStatus();
        updateSaveState();
    }

    function runBlueprintCheck() {
        if (!active || !root.zseMutexBlueprint || !root.zseMutexEngine) { return; }
        var graph = active.graph || root.zseMutexBlueprint.createEmptyGraph();
        var check = root.zseMutexBlueprint.validate(graph);
        var codeCheck = root.zseMutexEngine.check(active.graphSource);
        var errors = (check.errors || []).slice();
        if (!codeCheck.ok) {
            var codeErrors = codeCheck.errors || [];
            for (var i = 0; i < codeErrors.length; i++) {
                errors.push({
                    nodeId: "",
                    message: "生成的代码语法检查没通过（第 " + (codeErrors[i].line || 1) + " 行）：" + (codeErrors[i].message || "")
                });
            }
        }
        active.blueprintCheck = {
            ok: errors.length === 0,
            errors: errors,
            warnings: check.warnings || []
        };
        if (root.zseMutexBlueprintUi && typeof root.zseMutexBlueprintUi.setDiagnostics === "function") {
            root.zseMutexBlueprintUi.setDiagnostics(active.blueprintCheck);
        }
    }

    // ---------- 语法检查与错误列表 ----------
    function scheduleCheck() {
        clearTimeout(checkTimer);
        checkTimer = setTimeout(function () {
            checkTimer = 0;
            if (!active) { return; }
            runCheckNow();
            updateStatus();
        }, 160);
    }

    function runCheckNow() {
        if (!active || !root.zseMutexEngine) { return; }
        active.lastCheck = root.zseMutexEngine.check(ui.code.value);
        renderDiagnostics();
        updateSaveState();
    }

    function renderDiagnostics() {
        if (!ui) { return; }
        ui.diagnostics.innerHTML = "";
        var check = active ? active.lastCheck : null;
        var errors = (check && !check.ok && check.errors) ? check.errors : [];
        if (errors.length) {
            ui.editorWrap.classList.add("hasError");
        } else {
            ui.editorWrap.classList.remove("hasError");
        }
        var i;
        for (i = 0; i < errors.length; i++) {
            (function (err) {
                var line = Number(err.line) || 1;
                var item = document.createElement("button");
                item.type = "button";
                item.className = "zseMutexDiagnostic";
                item.textContent = "第 " + line + " 行：" + (err.message || "语法错误");
                item.addEventListener("click", function () { jumpToLine(line); });
                ui.diagnostics.appendChild(item);
            })(errors[i]);
        }
        // 运行时错误单独列出来：点它也能跳到出错行
        if (active && active.runtimeError) {
            (function (err) {
                var item = document.createElement("button");
                item.type = "button";
                item.className = "zseMutexDiagnostic isRuntime";
                var line = Number(err.line) || 0;
                item.textContent = (line ? "第 " + line + " 行：" : "") + (err.message || "规则运行出错");
                if (line) {
                    item.addEventListener("click", function () { jumpToLine(line); });
                }
                ui.diagnostics.appendChild(item);
            })(active.runtimeError);
        }
    }

    function jumpToLine(line) {
        if (!active || !ui) { return; }
        var el = ui.code;
        var lines = String(el.value || "").split("\n");
        var target = Math.max(1, Math.min(lines.length, Number(line) || 1));
        var offset = 0;
        for (var i = 0; i < target - 1; i++) { offset += lines[i].length + 1; }
        var end = offset + lines[target - 1].length;
        try {
            el.focus();
            el.setSelectionRange(offset, end);
        } catch (e) { /* 个别 WebView 不支持选区时忽略，滚动仍然有效 */ }
        var lineHeight = 19;
        try {
            var cs = root.getComputedStyle ? root.getComputedStyle(el) : null;
            if (cs && cs.lineHeight && cs.lineHeight !== "normal") {
                lineHeight = parseFloat(cs.lineHeight) || lineHeight;
            }
        } catch (e2) { /* 用默认行高 */ }
        el.scrollTop = Math.max(0, (target - 1) * lineHeight - el.clientHeight / 3);
        if (ui.gutter) { ui.gutter.scrollTop = el.scrollTop; }
    }

    // ---------- 按钮动作 ----------
    function insertIndent() {
        if (!active || !ui) { return; }
        var el = ui.code;
        var start = typeof el.selectionStart === "number" ? el.selectionStart : 0;
        var end = typeof el.selectionEnd === "number" ? el.selectionEnd : 0;
        var text = "    ";
        if (typeof el.setRangeText === "function") {
            el.setRangeText(text, start, end, "end");
        } else {
            el.value = el.value.slice(0, start) + text + el.value.slice(end);
            el.selectionStart = start + text.length;
            el.selectionEnd = start + text.length;
        }
        active.statusNote = "";
        active.runtimeError = null;
        updateGutter();
        runCheckNow();
        updateStatus();
    }

    // 载入示例 / 恢复默认前如果改了还没保存，先问一下再覆盖
    function replaceWithConfirm(text, note) {
        if (!active || !ui) { return; }
        function apply() {
            if (!active) { return; }
            text = root.zseMutexEngine.normalizeSource(text);
            ui.code.value = text;
            ui.code.scrollTop = 0;
            ui.code.scrollLeft = 0;
            ui.gutter.scrollTop = 0;
            active.statusNote = note;
            active.runtimeError = null;
            updateGutter();
            runCheckNow();
            updateStatus();
            try { ui.code.focus(); } catch (e) { /* 忽略 */ }
        }
        if (isDirty() && ui.code.value.trim() !== "" && typeof root.showConfirmView === "function") {
            root.showConfirmView("互斥逻辑",
                "当前编辑区里的内容还没保存到本机，替换后会覆盖它。\n确定要替换吗？",
                apply);
            return;
        }
        apply();
    }

    // 把一份节点图装进当前蓝图界面（载入示例、恢复内置规则时用）
    function applyBlueprintGraph(graph, note) {
        if (!active || active.mode !== "blueprint" || !root.zseMutexBlueprint) { return; }
        active.graph = root.zseMutexBlueprint.normalizeGraph(graph);
        active.graphSource = generateSourceForMode(active.graph);
        active.graphHasSemanticChange = true;
        active.statusNote = note || "";
        active.runtimeError = null;
        if (root.zseMutexBlueprintUi && typeof root.zseMutexBlueprintUi.setGraph === "function") {
            root.zseMutexBlueprintUi.setGraph(active.graph);
            active.graph = root.zseMutexBlueprintUi.getGraph();
            active.graphSource = generateSourceForMode(active.graph);
        }
        runBlueprintCheck();
        updateStatus();
        updateSaveState();
    }

    function loadBlueprintExample() {
        if (!active || !root.zseMutexBlueprint) { return; }
        function apply() {
            if (!active || active.mode !== "blueprint") { return; }
            applyBlueprintGraph(root.zseMutexBlueprint.createExampleGraph(), "已载入蓝图示例（还没保存）");
        }
        if (isDirty() && currentSource().trim() !== "" && typeof root.showConfirmView === "function") {
            root.showConfirmView("互斥逻辑",
                "当前蓝图里还有没保存到本机的改动，载入示例会覆盖它。\n确定要载入吗？",
                apply);
            return;
        }
        apply();
    }

    function restoreInBlueprint(target, note) {
        if (!active || !root.zseMutexBlueprint) { return; }
        function apply() {
            if (!active || active.mode !== "blueprint") { return; }
            if (!String(target || "").trim()) {
                applyBlueprintGraph(root.zseMutexBlueprint.createEmptyGraph(), note);
                return;
            }
            if (root.zseMutexEngine) { target = root.zseMutexEngine.normalizeSource(target); }
            var parsed = root.zseMutexBlueprint.parse(target, { reference: active.context.reference });
            if (parsed.ok) {
                applyBlueprintGraph(parsed.graph, note);
                return;
            }
            // 内置规则写法太花、拆不成节点：切回代码模式把它填进去，别让用户丢了内容~
            ui.code.value = target;
            restoreBlueprintScreenOrientation();
            active.graphHasSemanticChange = false;
            active.mode = "code";
            active.statusNote = note;
            updateModeUi();
            updateGutter();
            active.lastCheck = root.zseMutexEngine.check(target);
            renderDiagnostics();
            updateStatus(note + "（内置写法比较复杂，已切到代码模式）");
            updateSaveState();
            if (typeof root.tip === "function") {
                root.tip("内置规则拆不成蓝图节点，已经切回代码模式填好啦~", 2600);
            }
        }
        if (isDirty() && currentSource().trim() !== "" && typeof root.showConfirmView === "function") {
            root.showConfirmView("互斥逻辑",
                "当前编辑区里的内容还没保存到本机，替换后会覆盖它。\n确定要替换吗？",
                apply);
            return;
        }
        apply();
    }

    // done 可选：保存成功 / 失败（含校验没通过）后回调 done(ok)，给离开前的确认弹窗用~
    function saveCurrent(done) {
        var notify = (typeof done === "function") ? done : function () { };
        if (!active || !active.loaded) { notify(false); return; }
        if (active.saving) {
            active.saveWaiters.push(notify);
            return;
        }
        var ctx = active.context;
        var engine = root.zseMutexEngine;
        var store = root.zseMutexStore;
        var src = currentSource();

        if (active.mode === "blueprint") {
            runBlueprintCheck();
            if (!active.blueprintCheck || !active.blueprintCheck.ok) {
                updateStatus("蓝图检查未通过，补好节点 / 连线后再保存的说~");
                updateSaveState();
                notify(false);
                return;
            }
        }

        var checked = engine.check(src);
        active.lastCheck = checked;
        if (!checked.ok) {
            if (active.mode === "blueprint") {
                runBlueprintCheck();
                updateStatus("生成的代码语法检查没通过，看看蓝图里的设置吧~");
            } else {
                renderDiagnostics();
                updateStatus("语法检查未通过，改好后再保存的说~");
                var first = checked.errors[0];
                if (first && first.line) { jumpToLine(first.line); }
            }
            updateSaveState();
            notify(false);
            return;
        }
        if (active.mode !== "blueprint") {
            renderDiagnostics();
        }

        // 决定是“存本机规则”还是“删掉本机改写、回到默认”：
        // · 内置立绘：内容和内置默认一致 → 删掉本机记录；清空后保存 → 存空字符串（明确不执行互斥规则）
        // · 自定义立绘：空内容 → 删掉本机记录
        var shouldRemove = false;
        var builtinDefault = engine.normalizeSource(defaultSource());
        if (ctx.kind === "builtin") {
            if (src.trim() === builtinDefault.trim()) { shouldRemove = true; }
        } else if (src.trim() === "") {
            shouldRemove = true;
        }

        // 蓝图节点图跟着源码一起存到本机：引擎仍然只读 source，
        // 编辑器下次切蓝图时能直接还原节点位置和注释~
        var saveExtra = null;
        if (root.zseMutexBlueprint && active.graph) {
            var normSrc = engine.normalizeSource(src);
            if (active.mode === "blueprint" || active.graphSource === normSrc) {
                saveExtra = {
                    blueprint: root.zseMutexBlueprint.normalizeGraph(active.graph),
                    blueprintSource: normSrc
                };
            }
        }

        var saveState = active;
        saveState.saving = true;
        saveState.saveWaiters.push(notify);
        updateSaveState();

        function settleSaveWaiters(ok) {
            var waiters = saveState.saveWaiters.splice(0);
            for (var wi = 0; wi < waiters.length; wi++) {
                try { waiters[wi](ok); } catch (e) { /* 忽略回调异常 */ }
            }
        }

        function finish(ok) {
            if (!active || active.context !== ctx) {
                // 保存过程中调整页关掉或换了立绘：规则已经写入本机，界面就不用再改了
                settleSaveWaiters(ok);
                return;
            }
            active.saving = false;
            if (!ok) {
                updateSaveState();
                updateStatus("保存到本机失败，请再试一次的说~");
                if (typeof root.tip === "function") { root.tip("本机规则保存失败，重启后可能会丢失", 4000); }
                settleSaveWaiters(ok);
                return;
            }
            active.baseline = src;
            active.savedEntry = store.getRule(ctx.actorKey);
            active.runtimeError = null;
            active.statusNote = "";
            var runtime = root.zseMutexRuntime;
            if (runtime && typeof runtime.applyForActor === "function") {
                // 立刻安装新规则并做一次中性刷新；当前不是这个立绘时 runtime 会自动跳过安装
                runtime.applyForActor(ctx.actorKey, { refresh: true });
            }
            var activeActor = !runtime || typeof runtime.isActiveActor !== "function"
                || runtime.isActiveActor(ctx.actorKey);
            var successText;
            if (shouldRemove) {
                successText = ctx.kind === "builtin"
                    ? "已恢复为内置规则并生效"
                    : "已清空本机规则";
            } else if (String(src).trim() === "") {
                successText = "已保存：这个立绘不执行互斥规则";
            } else {
                successText = activeActor
                    ? "已保存并立即生效"
                    : "已保存到本机，切换到该立绘时立即生效";
            }
            active.lastCheck = engine.check(src);
            if (active.mode === "blueprint") {
                // 保存后生成代码固定下来，切回代码模式 / 再次保存时都按这份来~
                active.graphSource = src;
                active.blueprintEntrySource = src;
                active.graphHasSemanticChange = false;
                ui.code.value = src;
                updateGutter();
                runBlueprintCheck();
            } else {
                renderDiagnostics();
            }
            updateStatus(successText);
            updateSaveState();
            if (typeof root.tip === "function") { root.tip(successText, 2200); }
            settleSaveWaiters(ok);
        }

        if (shouldRemove) {
            store.removeRule(ctx.actorKey, finish);
        } else {
            store.saveRule(ctx.actorKey, src, saveExtra, finish);
        }
    }

    // ---------- ID 对照表 ----------
    // 把当前立绘的分组 id、元素 id 和名字列出来，点 ID 就能复制，写规则时不用猜~
    function makeIdChip(id, kindLabel) {
        var chip = document.createElement("button");
        chip.type = "button";
        chip.className = "zseMutexIdChip";
        // 按钮里直接带上「点击复制」小字，别让人猜这个 id 标签能不能点~
        var idText = document.createElement("span");
        idText.className = "zseMutexIdChipText";
        idText.textContent = (id == null || id === "") ? "（无 id）" : String(id);
        var hint = document.createElement("span");
        hint.className = "zseMutexCopyHint";
        hint.textContent = "点击复制";
        chip.appendChild(idText);
        chip.appendChild(hint);
        chip.title = "点击复制" + kindLabel + " id";
        chip.addEventListener("click", function (ev) {
            if (ev) {
                if (ev.stopPropagation) { ev.stopPropagation(); }
                if (ev.preventDefault) { ev.preventDefault(); }
            }
            copyText(id == null ? "" : String(id));
        });
        return chip;
    }

    function renderIdReference() {
        if (!ui || !ui.idList) { return; }
        ui.idList.innerHTML = "";
        var reference = (active && active.context && active.context.reference) || null;
        var groups = (reference && reference.groups) || [];
        if (!groups.length) {
            var empty = document.createElement("p");
            empty.className = "zseMutexIdEmpty";
            empty.textContent = "没有读到当前立绘的分组数据";
            ui.idList.appendChild(empty);
            return;
        }
        for (var gi = 0; gi < groups.length; gi++) {
            (function (group) {
                var box = document.createElement("details");
                box.className = "zseMutexIdGroup";
                box.open = true;
                var summary = document.createElement("summary");
                summary.className = "zseMutexIdGroupHead";
                var nameEl = document.createElement("span");
                nameEl.className = "zseMutexIdName";
                nameEl.textContent = group.name || "（未命名分组）";
                summary.appendChild(nameEl);
                summary.appendChild(makeIdChip(group.id, "分组"));
                box.appendChild(summary);

                var itemsBox = document.createElement("div");
                itemsBox.className = "zseMutexIdItems";
                var items = group.items || [];
                if (!items.length) {
                    var noItem = document.createElement("p");
                    noItem.className = "zseMutexIdEmpty";
                    noItem.textContent = "（空分组）";
                    itemsBox.appendChild(noItem);
                }
                for (var ii = 0; ii < items.length; ii++) {
                    var item = items[ii] || {};
                    var row = document.createElement("div");
                    row.className = "zseMutexIdItem";
                    var itemName = document.createElement("span");
                    itemName.className = "zseMutexIdItemName";
                    itemName.textContent = item.name || "（未命名元素）";
                    itemName.title = itemName.textContent;
                    row.appendChild(itemName);
                    row.appendChild(makeIdChip(item.id, "元素"));
                    itemsBox.appendChild(row);
                }
                box.appendChild(itemsBox);
                ui.idList.appendChild(box);
            })(groups[gi]);
        }
    }

    // ---------- 函数提示集 ----------
    // 数据来自引擎的 API_DOC：逐个列出签名、用途、参数、返回值，和说明弹窗共用同一份文档~
    function appendApiLine(parent, label, text) {
        var line = document.createElement("p");
        line.className = "zseMutexApiLine";
        var labelEl = document.createElement("span");
        labelEl.className = "zseMutexApiLabel";
        labelEl.textContent = label;
        var textEl = document.createElement("span");
        textEl.className = "zseMutexApiText";
        textEl.textContent = text;
        line.appendChild(labelEl);
        line.appendChild(textEl);
        parent.appendChild(line);
    }

    function renderApiList() {
        if (!ui || !ui.apiList || !root.zseMutexEngine) { return; }
        var doc = root.zseMutexEngine.API_DOC || [];
        var lang = (active && active.fnLang) ? active.fnLang : preferredFnLang;
        ui.apiList.innerHTML = "";
        var lastGroup = "";
        for (var i = 0; i < doc.length; i++) {
            var entry = doc[i] || {};
            // 函数提示跟着中英文切换：中文模式看中文别名，英文模式看原版英文函数~
            if (lang === "en" && entry.group === "推荐（中文）") { continue; }
            if (lang !== "en" && entry.group === "兼容旧写法（英文）") { continue; }
            if (entry.group !== lastGroup) {
                lastGroup = entry.group || "";
                var groupTitle = document.createElement("p");
                groupTitle.className = "zseMutexApiGroup";
                groupTitle.textContent = lastGroup;
                ui.apiList.appendChild(groupTitle);
            }
            var card = document.createElement("div");
            card.className = "zseMutexApiEntry";

            var head = document.createElement("div");
            head.className = "zseMutexApiHead";
            var sig = document.createElement("code");
            sig.className = "zseMutexApiSignature";
            var sigText = document.createElement("span");
            sigText.className = "zseMutexApiSignatureText";
            sigText.textContent = entry.signature || entry.name || "";
            var sigHint = document.createElement("span");
            sigHint.className = "zseMutexCopyHint";
            sigHint.textContent = "点击复制";
            sig.appendChild(sigText);
            sig.appendChild(sigHint);
            var copyName = String(entry.name || "");
            if (!copyName) {
                var fullSig = String(entry.signature || "");
                var parenAt = fullSig.indexOf("(");
                copyName = parenAt >= 0 ? fullSig.slice(0, parenAt) : fullSig;
            }
            sig.setAttribute("data-copy", copyName);
            sig.title = "点击复制函数名";
            sig.addEventListener("click", function (ev) {
                if (ev) {
                    if (ev.stopPropagation) { ev.stopPropagation(); }
                    if (ev.preventDefault) { ev.preventDefault(); }
                }
                copyText(this.getAttribute("data-copy") || "");
            });
            head.appendChild(sig);
            card.appendChild(head);

            appendApiLine(card, "用途", entry.purpose || "");
            var params = entry.params || [];
            if (!params.length) {
                appendApiLine(card, "参数", "无");
            } else {
                for (var p = 0; p < params.length; p++) {
                    var param = params[p] || {};
                    var paramText = param.name + (param.optional ? "（可选）" : "")
                        + "：" + (param.type || "any") + " — " + (param.desc || "");
                    appendApiLine(card, p === 0 ? "参数" : "", paramText);
                }
            }
            var returns = entry.returns || {};
            appendApiLine(card, "返回", ((returns.type ? returns.type + " — " : "") + (returns.desc || "无")));
            ui.apiList.appendChild(card);
        }
    }

    // 复制小工具：优先用系统剪贴板，失败时退回临时 textarea~
    function fallbackCopyText(text) {
        try {
            var ta = document.createElement("textarea");
            ta.value = text;
            ta.style.cssText = "position:fixed;left:-9999px;top:0;opacity:0;";
            document.body.appendChild(ta);
            ta.select();
            var ok = !!(document.execCommand && document.execCommand("copy"));
            document.body.removeChild(ta);
            return ok;
        } catch (e) {
            return false;
        }
    }

    function copyText(text) {
        var str = String(text == null ? "" : text);
        function notice(ok) {
            if (typeof root.tip !== "function") { return; }
            if (ok) {
                root.tip("已复制：" + str, 1600);
            } else {
                root.tip("复制失败，请手动选中复制", 2200);
            }
        }
        try {
            if (root.navigator && root.navigator.clipboard && typeof root.navigator.clipboard.writeText === "function") {
                root.navigator.clipboard.writeText(str).then(function () {
                    notice(true);
                }, function () {
                    notice(fallbackCopyText(str));
                });
                return;
            }
        } catch (e) { /* 退回旧办法 */ }
        notice(fallbackCopyText(str));
    }

    // ---------- 标题旁的圆形问号：所有说明文字都收在这里 ----------
    function showHelp() {
        if (typeof root.showDialog !== "function") { return; }
        var engine = root.zseMutexEngine || {};
        var lines = [
            "这里写的是当前立绘的互斥逻辑：每次点选素材时执行一次，应用预设码时也会执行一次；写好点「保存并生效」马上生效的说~",
            "内置立绘会把原本 actorHooks 里的规则预填进来，可以照着改；没有自带 actorHooks 的内置立绘不会自动生成规则，代码区只保留一行说明注释，蓝图也保持空白，点选元素时直接按分组自身的「多选」设置执行；自定义 PSD 立绘从空白开始，点「载入示例」能看到一份可以直接参考的示例。",
            "规则只保存在本机 IndexedDB，不会改仓库里的立绘 js；切换立绘、重开软件后仍然按你保存的规则执行。想恢复原样就点「恢复内置规则」（自定义立绘是「清空规则」）再保存~",
            "内置立绘把编辑器清空后保存，表示这个立绘不执行互斥规则；想回到内置规则，点「恢复内置规则」再保存就好。",
            "规则只有在「立绘设置」里的「自动适配人物图层」开关开着时才会执行；关掉以后所有素材都可以自由多选。",
            "语法错误会列在编辑器下方，点错误可以跳到对应行；规则运行出错时也会显示行号。",
            "编辑区旁边的「ID 对照表」列出了当前立绘的分组和元素 id，点 ID 就能复制；「函数提示」里可以收起/展开逐个查看每个函数的用途、参数和返回值，带「点击复制」小字的标签点一下就能把名字复制走。",
            "代码区上方的「函数名」可以在中文别名和原版英文函数名之间一键切换：切换时会自动把当前代码和蓝图生成代码里的函数名一起翻译过去，规则意思不变的说~",
            "",
            "【蓝图模式】顶部可以切换「代码 / 蓝图」两种模式：它们说的是同一条规则，随时可以互相切换的说~",
            "· 点左边节点栏里的可用节点，节点就会摆到画布上；按住节点卡片拖动位置，点「整理布局」可以按连线层级自动排好。",
            "· 画布交互：按住画布空白处拖动可以平移整个场景；鼠标滚轮直接缩放画布（围绕鼠标位置），手机端用双指捏合也能围绕双指中心缩放；缩放范围和工具栏百分比按钮一致，点百分比可以回到 100%。",
            "· 手机端进入蓝图模式时会允许屏幕旋转到横向（按现有横屏布局显示），切回代码模式或离开蓝图页时会恢复进入前的屏幕方向，不影响其它页面的说~",
            "· 从节点边缘的圆形端口按住拖到另一个节点的端口就能连线：绿灰色的执行线只能连执行口，主题色的条件线只能连条件口；点连线可以断开。",
            "· 每个节点的属性区可以直接选当前立绘的分组；要选元素的节点点一下属性按钮会弹出分组卡片，按分组横向排好，点一下带图片、名称和 id 的元素卡片就行；节点下方的注释区点一下就能写注释，注释会直接显示在节点卡片上。",
            "· 条件分支的「成立」「否则」分别走条件成立 / 不成立的路线，两条路线跑完后会继续走「然后」线。蓝图检查没通过的节点会标红，下面的错误点一下就定位过去~",
            "· 蓝图生成的代码同样交给原来的互斥逻辑引擎检查和执行，不会另跑一套逻辑；保存时节点图会跟着规则一起存在本机，下次切回来位置和注释都还在。",
            "· 手写的复杂代码如果蓝图暂时认不出来，会留在代码模式里继续编辑，不会改坏原来的代码；蓝图能认常见的手写写法，比如 已选中 / 列表中已选 / 当前列表 / 清空列表 / 选中项 / 显示列表 / 隐藏列表 / 提示 以及 if / else。",
            "",
            "分组和元素都是按 id 查找的：分组参数要填分组 id（内置立绘的分组 id 通常就是中文分组名，改名后以 ID 对照表为准），元素参数要填元素 id；中文 id 不影响使用，照抄 ID 对照表里的内容就好。",
            "规则写法：直接写语句（推荐），或者整段 function(clickItem){ ... } 贴进来，两种写法都能用下面的函数：",
            ""
        ];
        var doc = engine.API_DOC || [];
        var lastGroup = "";
        for (var i = 0; i < doc.length; i++) {
            var entry = doc[i] || {};
            if (entry.group !== lastGroup) {
                lastGroup = entry.group || "";
                lines.push("【" + lastGroup + "】");
            }
            lines.push("· " + (entry.signature || entry.name) + " — " + (entry.purpose || ""));
            var params = entry.params || [];
            var paramTexts = [];
            for (var p = 0; p < params.length; p++) {
                var param = params[p] || {};
                paramTexts.push(param.name + (param.optional ? "（可选）" : "")
                    + "：" + (param.type || "any") + "，" + (param.desc || ""));
            }
            lines.push("  参数：" + (paramTexts.length ? paramTexts.join("；") : "无"));
            var returns = entry.returns || {};
            lines.push("  返回：" + ((returns.type ? returns.type + "；" : "") + (returns.desc || "无")));
        }
        // 蓝图节点的用途也收进这个圆形问号里，界面上就不铺说明文字了~
        var bp = root.zseMutexBlueprint;
        if (bp && typeof bp.defList === "function") {
            lines.push("");
            lines.push("【蓝图节点说明】");
            var defs = bp.defList();
            var lastCat = "";
            for (var di = 0; di < defs.length; di++) {
                var def = defs[di] || {};
                if (def.category !== lastCat) {
                    lastCat = def.category || "";
                    lines.push("（" + lastCat + "）");
                }
                lines.push("· " + (def.title || def.type) + " — " + (def.help || ""));
            }
        }
        root.showDialog("互斥逻辑", lines.join("\n"));
    }

    root.zseMutexEditor = {
        open: open,
        close: close,
        // 给外部（比如测试）看当前是否打开了某个立绘的编辑器
        getActiveActorKey: function () {
            return (active && active.context) ? active.context.actorKey : "";
        },
        // 立绘调整页点「应用」前会问一下，有没保存的互斥逻辑修改就先拦下来
        hasUnsavedChanges: function () {
            return isDirty();
        },
        // 给离开前的确认弹窗用：按和「保存并生效」按钮同一套校验 / 保存流程存到本机，完成后回调 save(done)
        save: saveCurrent,
        // 给「预览」页签取当前编辑器里正在编辑的源码（代码模式 / 蓝图模式都算，没保存也能拿去试跑）
        getActiveSource: function (actorKey) {
            if (!active || !active.context) { return null; }
            if (actorKey && active.context.actorKey !== actorKey) { return null; }
            return currentSource();
        }
    };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
