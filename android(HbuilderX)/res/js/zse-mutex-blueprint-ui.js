/* =========================================================
   立绘互斥逻辑 · 蓝图画布界面（独立模块）
   - 负责「蓝图模式」那块的界面：左边节点栏、右边画布、节点卡片、拖拽、连线、注释、属性选择
   - 节点图的数据规则、代码生成和反向解析都在 zse-mutex-blueprint.js 里，
     这里只做界面和交互，改完节点图通过 onCommit 通知编辑器重新生成代码的说~
   - 风格跟着立绘调整页走：白底圆角卡片 + 全局主题变量，颜色不写死~
   ========================================================= */
(function (root) {
    "use strict";

    var BP = root.zseMutexBlueprint;
    var state = null;
    var globalListener = null;
    var propPicker = null; // 当前打开的元素选择弹窗（同一时间只留一个）
    var bpSheet = null; // 竖屏 / 全屏时弹出的「可用节点」或「参考资料」弹层（同样只留一个）
    // 百分比按钮、滚轮缩放和双指捏合共用同一套缩放范围；
    // 下限放低一点，横屏容器很矮、节点很多时自动适配也能把整张蓝图收进去~
    var ZOOM_MIN = 0.05;
    var ZOOM_MAX = 1.8;
    var PROP_PICKER_HIDE_DURATION = 300; // 和项目通用弹窗的收回动画时长保持一致

    function tr(text) {
        try {
            return (typeof root.lipT === "function") ? root.lipT(text) : text;
        } catch (e) {
            return text;
        }
    }

    function safeTip(message, duration) {
        if (typeof root.tip === "function") {
            try { root.tip(message, duration || 2000); } catch (e) { /* 提示失败不影响操作 */ }
        }
    }

    function makeEl(tag, className, text) {
        var el = document.createElement(tag);
        if (className) { el.className = className; }
        if (text !== undefined && text !== null) { el.textContent = text; }
        return el;
    }

    // ---------- 建立蓝图界面 DOM（只在第一次打开时建一次） ----------
    function ensureMounted(container, options) {
        if (container._zseBpUi) { return container._zseBpUi; }
        if (!BP) { return null; }
        container.innerHTML = "";

        var palette = makeEl("div", "zseMutexPalette");
        palette.setAttribute("aria-label", "可用节点");
        palette.appendChild(makeEl("p", "zseMutexPaletteTitle", "可用节点"));
        var paletteList = makeEl("div", "zseMutexPaletteList");
        palette.appendChild(paletteList);

        var canvasArea = makeEl("div", "zseMutexCanvasArea");
        var canvasBar = makeEl("div", "zseMutexCanvasBar");
        // 竖屏 / 全屏时才出现的两个入口：可用节点和参考资料默认都收起来，点按钮再弹层查看~
        var paletteBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexPaletteToggle");
        paletteBtn.type = "button";
        paletteBtn.title = "可用节点";
        paletteBtn.setAttribute("aria-label", "可用节点");
        paletteBtn.setAttribute("aria-expanded", "false");
        paletteBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true">'
            + '<rect x="3" y="3" width="5.5" height="5.5" rx="1.2"></rect>'
            + '<rect x="11.5" y="3" width="5.5" height="5.5" rx="1.2"></rect>'
            + '<rect x="3" y="11.5" width="5.5" height="5.5" rx="1.2"></rect>'
            + '<rect x="11.5" y="11.5" width="5.5" height="5.5" rx="1.2"></rect>'
            + '</svg><span class="zseMutexCanvasBtnText">可用节点</span>';
        var refBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexRefToggle");
        refBtn.type = "button";
        refBtn.title = "参考资料";
        refBtn.setAttribute("aria-label", "参考资料");
        refBtn.setAttribute("aria-expanded", "false");
        refBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true">'
            + '<rect x="4" y="3" width="12" height="14" rx="1.8"></rect>'
            + '<path d="M7 7h6M7 10h6M7 13h4"></path>'
            + '</svg><span class="zseMutexCanvasBtnText">参考资料</span>';
        // 窄屏时的横竖屏切换按钮：图标是一个带旋转箭头的小手机 + 文字提示，宽屏由 CSS 藏起来~
        var orientBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexOrientBtn");
        orientBtn.type = "button";
        orientBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true">'
            + '<rect x="6" y="2.4" width="8" height="15.2" rx="1.7"></rect>'
            + '<path d="M2.6 8.3a7.6 7.6 0 0 1 2.3-4.3"></path>'
            + '<path d="M2.4 4.6l2.5.1-.4 2.5"></path>'
            + '<path d="M17.4 11.7a7.6 7.6 0 0 1-2.3 4.3"></path>'
            + '<path d="M17.6 15.4l-2.5-.1.4-2.5"></path>'
            + '</svg><span class="zseMutexOrientText zseMutexCanvasBtnText"></span>';
        var orientText = orientBtn.querySelector(".zseMutexOrientText");
        // 缩放按钮平时显示原来的符号文字，全屏精简工具条里换成同风格的 SVG 图标~
        var zoomOutBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexZoomBtn");
        zoomOutBtn.type = "button";
        zoomOutBtn.title = "缩小画布";
        zoomOutBtn.setAttribute("aria-label", "缩小画布");
        zoomOutBtn.innerHTML = '<svg class="zseMutexZoomIcon" viewBox="0 0 20 20" aria-hidden="true">'
            + '<path d="M5 10h10"></path>'
            + '</svg><span class="zseMutexZoomBtnText">－</span>';
        var zoomLabel = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexZoomLabel", "100%");
        zoomLabel.type = "button";
        zoomLabel.title = "点一下恢复 100%";
        var zoomInBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexZoomBtn");
        zoomInBtn.type = "button";
        zoomInBtn.title = "放大画布";
        zoomInBtn.setAttribute("aria-label", "放大画布");
        zoomInBtn.innerHTML = '<svg class="zseMutexZoomIcon" viewBox="0 0 20 20" aria-hidden="true">'
            + '<path d="M5 10h10M10 5v10"></path>'
            + '</svg><span class="zseMutexZoomBtnText">＋</span>';
        var tidyBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn");
        tidyBtn.type = "button";
        tidyBtn.title = "按连线层级自动排一下节点位置";
        tidyBtn.innerHTML = '<svg class="zseMutexTidyIcon" viewBox="0 0 20 20" aria-hidden="true">'
            + '<path d="M4 6h12M4 10h12M4 14h12"></path>'
            + '<circle cx="8" cy="6" r="1.5"></circle>'
            + '<circle cx="12.5" cy="10" r="1.5"></circle>'
            + '<circle cx="7" cy="14" r="1.5"></circle>'
            + '</svg><span class="zseMutexCanvasBtnText">整理布局</span>';
        // 全屏画布按钮：进入后铺满整个视口，再点一下退出还原~
        var fullscreenBtn = makeEl("button", "zseAdjustBtn zseMutexCanvasBtn zseMutexFullscreenBtn");
        fullscreenBtn.type = "button";
        fullscreenBtn.setAttribute("aria-pressed", "false");
        fullscreenBtn.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true">'
            + '<path d="M3.5 7.5v-4h4"></path>'
            + '<path d="M16.5 12.5v4h-4"></path>'
            + '<path d="M3.5 3.5L8 8"></path>'
            + '<path d="M16.5 16.5L12 12"></path>'
            + '</svg><span class="zseMutexCanvasBtnText">全屏</span>';
        var fullscreenText = fullscreenBtn.querySelector(".zseMutexCanvasBtnText");
        // 缩放三连打包成一组，窄屏换行时不会把 ＋ 单独甩到下一行~
        var zoomGroup = makeEl("div", "zseMutexZoomGroup");
        zoomGroup.appendChild(zoomOutBtn);
        zoomGroup.appendChild(zoomLabel);
        zoomGroup.appendChild(zoomInBtn);
        canvasBar.appendChild(paletteBtn);
        canvasBar.appendChild(refBtn);
        canvasBar.appendChild(orientBtn);
        canvasBar.appendChild(zoomGroup);
        canvasBar.appendChild(tidyBtn);
        canvasBar.appendChild(fullscreenBtn);
        canvasArea.appendChild(canvasBar);

        var canvasWrap = makeEl("div", "zseMutexCanvasWrap");
        canvasWrap.tabIndex = 0;
        // 场景层负责撑开滚动区域，缩放时把画布整体 transform:scale，不重新排节点~
        var scene = makeEl("div", "zseMutexScene");
        var canvas = makeEl("div", "zseMutexCanvas");
        var svgNS = "http://www.w3.org/2000/svg";
        var wires = document.createElementNS(svgNS, "svg");
        wires.setAttribute("class", "zseMutexWires");
        wires.setAttribute("aria-hidden", "true");
        var nodesLayer = makeEl("div", "zseMutexNodes");
        canvas.appendChild(wires);
        canvas.appendChild(nodesLayer);
        scene.appendChild(canvas);
        canvasWrap.appendChild(scene);
        canvasArea.appendChild(canvasWrap);

        var diagnostics = makeEl("div", "zseMutexBpDiagnostics");
        diagnostics.setAttribute("role", "list");
        diagnostics.setAttribute("aria-live", "polite");
        canvasArea.appendChild(diagnostics);

        container.appendChild(palette);
        container.appendChild(canvasArea);

        var ui = {
            container: container,
            palette: palette,
            paletteList: paletteList,
            canvasArea: canvasArea,
            canvasBar: canvasBar,
            paletteBtn: paletteBtn,
            refBtn: refBtn,
            fullscreenBtn: fullscreenBtn,
            fullscreenText: fullscreenText,
            orientBtn: orientBtn,
            orientText: orientText,
            zoomOutBtn: zoomOutBtn,
            zoomLabel: zoomLabel,
            zoomInBtn: zoomInBtn,
            tidyBtn: tidyBtn,
            canvasWrap: canvasWrap,
            scene: scene,
            canvas: canvas,
            wires: wires,
            nodesLayer: nodesLayer,
            diagnostics: diagnostics,
            options: options || {},
            graph: null,
            reference: { groups: [] },
            selectedNodeId: "",
            editingCommentId: "",
            wireDrag: null,
            nodeDrag: null,
            zoom: 1,
            panDrag: null,
            // 手机端双指捏合：记录按在画布上的触点
            touchPoints: {},
            pinch: null,
            pinchCancelled: false,
            pinchClickBlockUntil: 0,
            // 全屏状态和「窄屏弹层模式」标记：竖屏或全屏时节点栏 / 参考栏默认收进弹层~
            bpFullscreen: false,
            bpCompact: false
        };

        bindEvents(ui);
        container._zseBpUi = ui;
        return ui;
    }

    function renderPalette(ui) {
        if (!BP) { return; }
        ui.paletteList.innerHTML = "";
        var defs = BP.defList();
        var order = BP.CATEGORY_ORDER || [];
        for (var c = 0; c < order.length; c++) {
            var category = order[c];
            var items = [];
            for (var i = 0; i < defs.length; i++) {
                if (defs[i].category === category && defs[i].type !== "event") {
                    items.push(defs[i]);
                }
            }
            if (!items.length) { continue; }
            ui.paletteList.appendChild(makeEl("p", "zseMutexPaletteCat", category));
            for (var j = 0; j < items.length; j++) {
                (function (def) {
                    var btn = makeEl("button", "zseMutexPaletteItem");
                    btn.type = "button";
                    btn.setAttribute("data-node-type", def.type);
                    btn.title = def.help || def.title;
                    btn.appendChild(makeEl("span", "zseMutexPaletteItemName", def.title));
                    if (def.subtitle) {
                        btn.appendChild(makeEl("span", "zseMutexPaletteItemSub", def.subtitle));
                    }
                    btn.addEventListener("click", function () {
                        addNodeFromPalette(ui, def.type);
                        // 弹层里点一下就顺手收起来，让人马上看到刚摆到画布上的节点~
                        if (isBpSheetOpen(ui, "palette")) { closeBpSheet(ui); }
                    });
                    ui.paletteList.appendChild(btn);
                })(items[j]);
            }
        }
    }

    // ---------- 打开画布 ----------
    // options = { graph, reference, onCommit(graph, meta), onRequestHelp? }
    function open(container, options) {
        if (!BP) { return null; }
        closePropPicker(true);
        options = options || {};
        var ui = ensureMounted(container, options);
        if (!ui) { return null; }
        ui.options = options;
        ui.graph = BP.normalizeGraph(options.graph || BP.createEmptyGraph());
        ui.reference = options.reference || { groups: [] };
        if (!BP.findNode(ui.graph, "n1") || !ui.graph.nodes.length) {
            ui.graph = BP.createEmptyGraph();
        }
        ui.selectedNodeId = "";
        ui.editingCommentId = "";
        ui.wireDrag = null;
        ui.nodeDrag = null;
        ui.touchPoints = {};
        ui.pinch = null;
        ui.pinchCancelled = false;
        ui.plusLockTarget = "";
        if (typeof ui.zoom !== "number" || !isFinite(ui.zoom)) { ui.zoom = 1; }
        renderPalette(ui);
        updateZoomLabel(ui);
        renderAll(ui);
        updateOrientButton(ui);
        // 每次重新进蓝图都从非全屏开始，并按当前屏幕方向决定节点栏 / 参考栏要不要收进弹层~
        ui.bpFullscreen = false;
        applyBlueprintChrome(ui);
        return ui;
    }

    function close() {
        closePropPicker(true);
        if (state) {
            closeBpSheet(state, true);
            clearBlueprintChrome(state);
            state.touchPoints = {};
            state.pinch = null;
            state.pinchCancelled = false;
            state.plusLockTarget = "";
        }
        if (globalListener) {
            try { document.removeEventListener("keydown", globalListener); } catch (e) { /* 忽略 */ }
            globalListener = null;
        }
        state = null;
    }

    function getGraph() {
        return state ? state.graph : null;
    }

    function setGraph(graph) {
        if (!state) { return; }
        closePropPicker(true);
        state.graph = BP.normalizeGraph(graph || BP.createEmptyGraph());
        state.selectedNodeId = "";
        state.editingCommentId = "";
        renderAll(state);
    }

    function setReference(reference) {
        if (!state) { return; }
        state.reference = reference || { groups: [] };
        renderNodes(state);
        renderWires(state);
    }

    // ---------- 画布尺寸、缩放与连线 ----------
    function measureCanvasLogicalSize(ui) {
        var maxX = 900;
        var maxY = 560;
        var nodes = (ui.graph && ui.graph.nodes) || [];
        for (var i = 0; i < nodes.length; i++) {
            var n = nodes[i];
            if (n.x + 320 > maxX) { maxX = n.x + 320; }
            if (n.y + 300 > maxY) { maxY = n.y + 300; }
        }
        return { width: maxX, height: maxY };
    }

    function updateCanvasSize(ui) {
        var extent = measureCanvasLogicalSize(ui);
        var maxX = extent.width;
        var maxY = extent.height;
        var zoom = ui.zoom || 1;
        ui.canvas.style.width = maxX + "px";
        ui.canvas.style.height = maxY + "px";
        ui.canvas.style.transform = "scale(" + zoom + ")";
        ui.scene.style.width = Math.round(maxX * zoom) + "px";
        ui.scene.style.height = Math.round(maxY * zoom) + "px";
        ui.canvasWrap.style.backgroundSize = (22 * zoom) + "px " + (22 * zoom) + "px";
        ui.wires.setAttribute("width", String(maxX));
        ui.wires.setAttribute("height", String(maxY));
        ui.wires.setAttribute("viewBox", "0 0 " + maxX + " " + maxY);
    }

    function updateZoomLabel(ui) {
        if (ui.zoomLabel) {
            ui.zoomLabel.textContent = Math.round((ui.zoom || 1) * 100) + "%";
        }
    }

    // 缩放画布：围绕指定屏幕位置缩放（不传就围绕画布可见区域中心）
    function applyZoom(ui, nextZoom, anchorClientX, anchorClientY) {
        var oldZoom = ui.zoom || 1;
        var next = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, nextZoom));
        if (Math.abs(next - oldZoom) < 0.001) { return; }
        var wrap = ui.canvasWrap;
        var wrapRect = wrap.getBoundingClientRect();
        var ax = (typeof anchorClientX === "number") ? anchorClientX : wrapRect.left + wrap.clientWidth / 2;
        var ay = (typeof anchorClientY === "number") ? anchorClientY : wrapRect.top + wrap.clientHeight / 2;
        var canvasRect = ui.canvas.getBoundingClientRect();
        // 鼠标下面是画布里的哪个逻辑坐标（缩放前）
        var logicalX = (ax - canvasRect.left) / oldZoom;
        var logicalY = (ay - canvasRect.top) / oldZoom;
        ui.zoom = next;
        updateCanvasSize(ui);
        updateZoomLabel(ui);
        renderWires(ui);
        // 调整滚动位置，让刚才鼠标下的那个点缩放后还留在原地~
        wrap.scrollLeft = Math.max(0, logicalX * next - (ax - wrapRect.left));
        wrap.scrollTop = Math.max(0, logicalY * next - (ay - wrapRect.top));
    }

    // 当前横竖屏判断：按可视区方向（matchMedia / 宽高）来，和画布容器实际布局保持一致；
    // 桌面 WebView 的 screen.orientation 经常固定报 landscape，不能直接拿来信的说~
    function currentOrientationKind() {
        try {
            if (typeof root.matchMedia === "function") {
                return root.matchMedia("(orientation: landscape)").matches ? "landscape" : "portrait";
            }
        } catch (e) { /* 忽略 */ }
        return (root.innerWidth > root.innerHeight) ? "landscape" : "portrait";
    }

    function isLandscapeNow() {
        return currentOrientationKind() === "landscape";
    }

    function updateOrientButton(ui) {
        if (!ui || !ui.orientBtn) { return; }
        var landscape = isLandscapeNow();
        if (ui.orientText) {
            ui.orientText.textContent = tr(landscape ? "竖屏" : "横屏");
        }
        var tipText = tr(landscape ? "切换为竖屏显示" : "切换为横屏显示");
        ui.orientBtn.title = tipText;
        ui.orientBtn.setAttribute("aria-label", tipText);
        ui.orientBtn.classList.toggle("isLandscape", landscape);
        ui.orientBtn.setAttribute("aria-pressed", landscape ? "true" : "false");
    }

    function promptManualRotate(target) {
        var message = target === "landscape"
            ? "当前浏览器无法自动锁定屏幕方向，请手动把设备转成横屏，画布会自动适配的说~"
            : "当前浏览器无法自动锁定屏幕方向，请手动把设备转回竖屏，画布会自动适配的说~";
        safeTip(tr(message), 3600);
    }

    // 浏览器里有的 lock() 会 resolve 却因为没进全屏之类的没真转过去，稍等一下确认一眼，没转就提示手动旋转~
    function verifyOrientationLater(ui, target, delay) {
        var token = (ui.orientRequestToken || 0) + 1;
        ui.orientRequestToken = token;
        setTimeout(function () {
            if (state !== ui || ui.orientRequestToken !== token) { return; }
            var reached = (target === "landscape") === isLandscapeNow();
            if (!reached) { promptManualRotate(target); }
        }, delay || 550);
    }

    function handleOrientClick(ui) {
        if (!ui) { return; }
        var currentKind = isLandscapeNow() ? "landscape" : "portrait";
        var target = currentKind === "landscape" ? "portrait" : "landscape";
        // 原生锁屏在转屏完成前再点一次时，按上一次的目标反过来切，保证连点也是横竖来回切~
        if (ui.plusLockTarget && ui.plusLockTarget !== currentKind) {
            target = ui.plusLockTarget === "landscape" ? "portrait" : "landscape";
        }
        // 手机原生环境（HBuilderX 的 plus）直接走 plus.screen.lockOrientation，点一下锁横屏、再点锁回竖屏~
        var plusObj = null;
        try { plusObj = root.plus; } catch (e) { plusObj = null; }
        if (plusObj && plusObj.screen && typeof plusObj.screen.lockOrientation === "function") {
            try {
                plusObj.screen.lockOrientation(target);
                ui.plusLockTarget = target;
                // 原生环境真的会转屏，后面的缩放适配交给 resize / orientationchange 监听就行~
                return;
            } catch (e2) { /* 原生锁定失败就继续试浏览器标准 API */ }
        }
        // 浏览器标准 Screen Orientation API；大多数浏览器要全屏才允许锁，失败就降级提示手动旋转~
        var so = null;
        try { so = root.screen && root.screen.orientation; } catch (e3) { so = null; }
        if (so && typeof so.lock === "function") {
            try {
                var ret = so.lock(target);
                if (ret && typeof ret.then === "function") {
                    ret.then(function () {
                        verifyOrientationLater(ui, target);
                    }, function () {
                        promptManualRotate(target);
                    });
                    return;
                }
                verifyOrientationLater(ui, target);
                return;
            } catch (e4) {
                promptManualRotate(target);
                return;
            }
        }
        promptManualRotate(target);
    }

    // 按容器当前实际尺寸自动适配一次缩放，让整张蓝图画布落进可视区里；
    // 之后用户用滚轮 / 双指捏合 / 百分比按钮微调时还是原来的 applyZoom，不会被这里的适配抢走~
    function fitCanvasToView(ui) {
        if (!ui || !ui.canvasWrap) { return; }
        var viewW = ui.canvasWrap.clientWidth;
        var viewH = ui.canvasWrap.clientHeight;
        if (viewW <= 0 || viewH <= 0) { return; }
        var extent = measureCanvasLogicalSize(ui);
        var pad = 16;
        var fit = Math.min((viewW - pad * 2) / extent.width, (viewH - pad * 2) / extent.height);
        if (!isFinite(fit) || fit <= 0) { return; }
        // 自动适配不放大超过 100%，避免只有一两个节点时画面糊得太大；
        // 取两位小数时向下取整，宁可少 1% 也不要因为四舍五入刚好溢出容器~
        var next = Math.max(ZOOM_MIN, Math.min(1, fit));
        next = Math.max(ZOOM_MIN, Math.floor(next * 100) / 100);
        // 蓝图画布是 DOM 节点 + transform 缩放，不存在位图 canvas 的 DPI 缩放问题；
        // 但旋转后容器尺寸变了，这里按最新的 clientWidth / clientHeight 重算缩放并重画连线，
        // 不沿用竖屏时那一套缩放值，免得画面过小或溢出~
        ui.zoom = next;
        updateCanvasSize(ui);
        updateZoomLabel(ui);
        renderWires(ui);
        ui.canvasWrap.scrollLeft = 0;
        ui.canvasWrap.scrollTop = 0;
    }

    // 只有横竖屏真的换了才重新适配一次缩放；同方向下的 resize 只重算画布外框和连线，保留用户手动调好的缩放~
    function syncBlueprintOrientation(ui, forceFit) {
        if (!ui) { return; }
        var kind = currentOrientationKind();
        if (ui.plusLockTarget && ui.plusLockTarget === kind) {
            // 原生锁定的目标方向已经转到位了，清掉待切换标记~
            ui.plusLockTarget = "";
        }
        updateOrientButton(ui);
        var compactChanged = applyBlueprintChrome(ui);
        if (forceFit || compactChanged || ui.fitOrientation !== kind) {
            ui.fitOrientation = kind;
            fitCanvasToView(ui);
        } else {
            updateCanvasSize(ui);
            renderWires(ui);
        }
    }

    function scheduleBlueprintOrientationSync(ui) {
        if (!ui) { return; }
        updateOrientButton(ui);
        if (ui.orientationTimer) { clearTimeout(ui.orientationTimer); }
        ui.orientationTimer = setTimeout(function () {
            ui.orientationTimer = 0;
            if (state !== ui) { return; }
            syncBlueprintOrientation(ui, false);
        }, 180);
    }

    // ---------- 竖屏 / 全屏弹层与全屏画布 ----------
    // 竖屏手机的高度金贵：节点栏、函数提示、ID 对照表默认都收起来，
    // 点工具条上的入口再以弹层形式展开，画布始终独占剩余的全部高度~
    function isPortraitCompact() {
        try {
            if (typeof root.matchMedia === "function") {
                return root.matchMedia("(max-width: 768px) and (orientation: portrait)").matches;
            }
        } catch (e) { /* 忽略 */ }
        return root.innerWidth <= 768 && root.innerHeight > root.innerWidth;
    }

    function findMutexPanel(ui) {
        var el = ui && ui.container;
        while (el && el.nodeType === 1) {
            if (el.classList && el.classList.contains("zseMutexPanel")) { return el; }
            el = el.parentNode;
        }
        return null;
    }

    function getSideEl(ui) {
        var direct = document.getElementById("zseMutexSide");
        if (direct) { return direct; }
        var bodyEl = ui && ui.container && ui.container.parentNode;
        return (bodyEl && bodyEl.querySelector) ? bodyEl.querySelector(".zseMutexSide") : null;
    }

    function isBpSheetOpen(ui, kind) {
        return !!(bpSheet && bpSheet.ui === ui && !bpSheet.closing && (!kind || bpSheet.kind === kind));
    }

    function restoreBpSheetNode(sheet) {
        if (!sheet || !sheet.movedNode) { return; }
        if (sheet.parent) { sheet.parent.appendChild(sheet.movedNode); }
        sheet.movedNode = null;
    }

    function finalizeBpSheet(sheet) {
        if (!sheet) { return; }
        if (sheet.onKeyDown) {
            try { document.removeEventListener("keydown", sheet.onKeyDown); } catch (e) { /* 忽略 */ }
        }
        restoreBpSheetNode(sheet);
        if (sheet.backdrop && sheet.backdrop.parentNode) {
            sheet.backdrop.parentNode.removeChild(sheet.backdrop);
        }
        if (bpSheet === sheet) { bpSheet = null; }
        if (sheet.ui) { updateSheetButtons(sheet.ui); }
    }

    function closeBpSheet(ui, immediate) {
        if (!bpSheet) { return; }
        if (ui && bpSheet.ui !== ui) { return; }
        var sheet = bpSheet;
        if (immediate) {
            finalizeBpSheet(sheet);
            return;
        }
        if (sheet.closing) { return; }
        sheet.closing = true;
        if (sheet.modal) { sheet.modal.style.animation = "hideDialog 0.3s forwards ease"; }
        if (sheet.backdrop) { sheet.backdrop.style.animation = "hideDialog_BackGround 0.3s forwards ease"; }
        if (sheet.ui) { updateSheetButtons(sheet.ui); }
        sheet.timer = setTimeout(function () {
            sheet.timer = 0;
            finalizeBpSheet(sheet);
            // 取消高亮等按钮状态跟着弹层真正收完再刷新一次
        }, PROP_PICKER_HIDE_DURATION);
    }

    function updateSheetButtons(ui) {
        if (!ui) { return; }
        var paletteOpen = isBpSheetOpen(ui, "palette");
        var sideOpen = isBpSheetOpen(ui, "side");
        if (ui.paletteBtn) {
            ui.paletteBtn.classList.toggle("isActive", paletteOpen);
            ui.paletteBtn.setAttribute("aria-expanded", paletteOpen ? "true" : "false");
        }
        if (ui.refBtn) {
            ui.refBtn.classList.toggle("isActive", sideOpen);
            ui.refBtn.setAttribute("aria-expanded", sideOpen ? "true" : "false");
        }
    }

    function openBpSheet(ui, kind) {
        if (!ui) { return; }
        if (bpSheet) { closeBpSheet(null, true); }
        closePropPicker(true);
        var titleText = kind === "palette" ? "可用节点" : "参考资料";
        var backdrop = makeEl("div", "zseMutexPickBackdrop");
        var modal = makeEl("div", "zseMutexPickModal zseMutexBpSheetModal");
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.setAttribute("aria-label", titleText);
        modal.appendChild(makeEl("h2", "zseMutexPickTitle", titleText));

        var body = makeEl("div", "zseMutexBpSheetBody");
        var movedNode = null;
        var parent = null;
        if (kind === "palette") {
            movedNode = ui.paletteList;
            parent = ui.palette;
        } else {
            movedNode = getSideEl(ui);
            parent = movedNode ? movedNode.parentNode : null;
        }
        if (movedNode && parent) { body.appendChild(movedNode); }
        modal.appendChild(body);

        var footer = makeEl("div", "zseMutexPickFooter");
        var closeBtn = makeEl("button", "zseMutexPickBtn", "关闭");
        closeBtn.type = "button";
        closeBtn.addEventListener("click", function () { closeBpSheet(ui); });
        footer.appendChild(closeBtn);
        modal.appendChild(footer);

        backdrop.appendChild(modal);
        backdrop.addEventListener("click", function (ev) {
            if (ev && ev.target === backdrop) { closeBpSheet(ui); }
        });
        var onKeyDown = function (ev) {
            if (ev && (ev.key === "Escape" || ev.key === "Esc")) {
                if (ev.preventDefault) { ev.preventDefault(); }
                closeBpSheet(ui);
            }
        };
        document.addEventListener("keydown", onKeyDown);
        document.body.appendChild(backdrop);
        backdrop.style.animation = "showDialog_BackGround 0.3s forwards ease";
        modal.style.animation = "showDialog 0.3s forwards ease";
        bpSheet = {
            ui: ui,
            kind: kind,
            backdrop: backdrop,
            modal: modal,
            movedNode: movedNode,
            parent: parent,
            onKeyDown: onKeyDown,
            closing: false,
            timer: 0
        };
        updateSheetButtons(ui);
    }

    function toggleBpSheet(ui, kind) {
        if (isBpSheetOpen(ui, kind)) {
            closeBpSheet(ui);
            return;
        }
        openBpSheet(ui, kind);
    }

    function updateFullscreenButton(ui) {
        if (!ui || !ui.fullscreenBtn) { return; }
        var on = !!ui.bpFullscreen;
        var label = tr(on ? "退出全屏" : "全屏");
        if (ui.fullscreenText) {
            ui.fullscreenText.textContent = label;
        } else {
            ui.fullscreenBtn.textContent = label;
        }
        var tipText = tr(on ? "退出全屏" : "全屏");
        ui.fullscreenBtn.title = tipText;
        ui.fullscreenBtn.setAttribute("aria-label", tipText);
        ui.fullscreenBtn.setAttribute("aria-pressed", on ? "true" : "false");
        ui.fullscreenBtn.classList.toggle("isActive", on);
    }

    // 把当前是否处于「窄屏弹层模式」同步到面板 class 上：
    // 竖屏或全屏时节点栏 / 参考栏让位给画布，其余形态保持原来的左右排布~
    function applyBlueprintChrome(ui) {
        if (!ui) { return false; }
        var compact = !!(ui.bpFullscreen || isPortraitCompact());
        var changed = (ui.bpCompact !== compact);
        ui.bpCompact = compact;
        var panel = findMutexPanel(ui);
        if (panel) {
            panel.classList.toggle("isBpCompact", compact);
            panel.classList.toggle("isBpFullscreen", !!ui.bpFullscreen);
        }
        if (ui.container) {
            ui.container.classList.toggle("isBpCompact", compact);
        }
        var sheetEl = document.getElementById("zseSpriteAdjust");
        if (sheetEl) { sheetEl.classList.toggle("isBpFullscreen", !!ui.bpFullscreen); }
        updateFullscreenButton(ui);
        updateSheetButtons(ui);
        if (!compact && bpSheet && bpSheet.ui === ui) {
            // 转回横屏 / 退出全屏后侧栏回到原来的位置，弹层直接收掉免得悬在半空~
            closeBpSheet(ui, true);
        }
        return changed;
    }

    function clearBlueprintChrome(ui) {
        if (!ui) { return; }
        ui.bpFullscreen = false;
        ui.bpCompact = false;
        var panel = findMutexPanel(ui);
        if (panel) {
            panel.classList.remove("isBpCompact");
            panel.classList.remove("isBpFullscreen");
        }
        if (ui.container) { ui.container.classList.remove("isBpCompact"); }
        var sheetEl = document.getElementById("zseSpriteAdjust");
        if (sheetEl) { sheetEl.classList.remove("isBpFullscreen"); }
        updateFullscreenButton(ui);
        updateSheetButtons(ui);
    }

    function setBlueprintFullscreen(ui, on) {
        if (!ui) { return; }
        var next = !!on;
        if (!!ui.bpFullscreen === next) { return; }
        closePropPicker(true);
        closeBpSheet(ui, true);
        ui.bpFullscreen = next;
        applyBlueprintChrome(ui);
        // 进入和退出全屏都会换一次容器尺寸，等布局稳定后按新尺寸重新适配一遍缩放，
        // 免得全屏后画面还按旧的小容器缩着，或者退了全屏却放大过头~
        var refit = function () {
            if (state !== ui) { return; }
            syncBlueprintOrientation(ui, true);
        };
        if (typeof root.requestAnimationFrame === "function") {
            root.requestAnimationFrame(function () {
                root.requestAnimationFrame(refit);
            });
        }
        setTimeout(refit, 80);
    }

    function portElement(ui, nodeId, portId, dir) {
        var selector = '.zseMutexPortDot[data-node-id="' + cssEscape(nodeId) + '"][data-port="' + cssEscape(portId) + '"][data-dir="' + dir + '"]';
        try {
            return ui.nodesLayer.querySelector(selector);
        } catch (e) {
            return null;
        }
    }

    function cssEscape(value) {
        return String(value == null ? "" : value).replace(/["\\]/g, "\\$&");
    }

    function portPoint(ui, nodeId, portId, dir) {
        var el = portElement(ui, nodeId, portId, dir);
        if (!el) { return null; }
        var zoom = ui.zoom || 1;
        var cRect = ui.canvas.getBoundingClientRect();
        var r = el.getBoundingClientRect();
        // 画布可能被 transform:scale 缩放过，换算回画布内部坐标
        return {
            x: (r.left + r.width / 2 - cRect.left) / zoom,
            y: (r.top + r.height / 2 - cRect.top) / zoom
        };
    }

    function wirePath(p1, p2) {
        var dx = Math.abs(p2.x - p1.x);
        var curve = Math.max(40, Math.min(150, dx * 0.55));
        return "M " + p1.x.toFixed(1) + " " + p1.y.toFixed(1)
            + " C " + (p1.x + curve).toFixed(1) + " " + p1.y.toFixed(1)
            + ", " + (p2.x - curve).toFixed(1) + " " + p2.y.toFixed(1)
            + ", " + p2.x.toFixed(1) + " " + p2.y.toFixed(1);
    }

    function renderWires(ui) {
        var svg = ui.wires;
        while (svg.firstChild) { svg.removeChild(svg.firstChild); }
        var svgNS = "http://www.w3.org/2000/svg";
        var edges = (ui.graph && ui.graph.edges) || [];
        for (var i = 0; i < edges.length; i++) {
            var e = edges[i];
            var fromNode = BP.findNode(ui.graph, e.from.node);
            var toNode = BP.findNode(ui.graph, e.to.node);
            if (!fromNode || !toNode) { continue; }
            var outInfo = BP.getPortInfo(BP.nodeDef(fromNode.type), e.from.port, "out");
            var inInfo = BP.getPortInfo(BP.nodeDef(toNode.type), e.to.port, "in");
            if (!outInfo || !inInfo) { continue; }
            var p1 = portPoint(ui, e.from.node, e.from.port, "out");
            var p2 = portPoint(ui, e.to.node, e.to.port, "in");
            if (!p1 || !p2) { continue; }
            var d = wirePath(p1, p2);
            var kindClass = outInfo.kind === "exec" ? "isExec" : "isBool";

            var hit = document.createElementNS(svgNS, "path");
            hit.setAttribute("d", d);
            hit.setAttribute("class", "zseMutexWireHit " + kindClass);
            hit.style.pointerEvents = "stroke";
            var title = document.createElementNS(svgNS, "title");
            title.textContent = "点一下断开这条线";
            hit.appendChild(title);
            (function (edge, nodeId) {
                hit.addEventListener("click", function (ev) {
                    if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                    removeEdge(ui, edge);
                });
            })(e, e.from.node);
            svg.appendChild(hit);

            var line = document.createElementNS(svgNS, "path");
            line.setAttribute("d", d);
            line.setAttribute("class", "zseMutexWire " + kindClass);
            svg.appendChild(line);
        }
        if (ui.wireDrag && ui.wireDrag.tempPath) {
            svg.appendChild(ui.wireDrag.tempPath);
        }
    }

    // ---------- 节点卡片渲染 ----------
    function renderAll(ui) {
        updateCanvasSize(ui);
        renderNodes(ui);
        renderWires(ui);
    }

    function renderNodes(ui) {
        var layer = ui.nodesLayer;
        layer.innerHTML = "";
        var nodes = (ui.graph && ui.graph.nodes) || [];
        for (var i = 0; i < nodes.length; i++) {
            layer.appendChild(renderNodeCard(ui, nodes[i]));
        }
    }

    function renderNodeCard(ui, node) {
        var def = BP.nodeDef(node.type);
        if (!def) { return makeEl("div"); }
        var card = makeEl("div", "zseMutexNode zseMutexNode--" + node.type);
        card.setAttribute("data-node-id", node.id);
        card.style.left = Math.round(node.x) + "px";
        card.style.top = Math.round(node.y) + "px";
        if (ui.selectedNodeId === node.id) { card.classList.add("isSelected"); }
        if (ui.nodeHasError && ui.nodeHasError[node.id]) { card.classList.add("hasError"); }

        // 标题栏（也是拖动把手）
        var head = makeEl("div", "zseMutexNodeHead");
        var headText = makeEl("div", "zseMutexNodeHeadText");
        headText.appendChild(makeEl("span", "zseMutexNodeTitle", def.title));
        if (def.subtitle) {
            headText.appendChild(makeEl("span", "zseMutexNodeSub", def.subtitle));
        }
        head.appendChild(headText);
        if (node.type !== "event") {
            var delBtn = makeEl("button", "zseMutexNodeDelete", "×");
            delBtn.type = "button";
            delBtn.title = "删除这个节点";
            delBtn.setAttribute("aria-label", "删除节点");
            delBtn.addEventListener("click", function (ev) {
                if (ev && ev.stopPropagation) { ev.stopPropagation(); }
                deleteNode(ui, node.id);
            });
            head.appendChild(delBtn);
        }
        // 标题旁的小问号：点开看这个节点的说明（说明文字收进圆形问号里~）
        var helpBtn = makeEl("button", "zseMutexNodeHelp", "?");
        helpBtn.type = "button";
        helpBtn.title = "节点说明";
        helpBtn.setAttribute("aria-label", "节点说明");
        helpBtn.addEventListener("click", function (ev) {
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            if (typeof root.showDialog === "function") {
                root.showDialog(def.title, (def.help || "") + "\n\n对应代码：" + (def.subtitle || def.title));
            } else {
                safeTip(def.help || def.title);
            }
        });
        head.appendChild(helpBtn);
        card.appendChild(head);

        // 属性区：节点要选具体分组 / 元素（用第一阶段引擎认的 id）
        if (def.props && def.props.length) {
            var propsBox = makeEl("div", "zseMutexNodeProps");
            for (var p = 0; p < def.props.length; p++) {
                propsBox.appendChild(renderPropRow(ui, node, def.props[p]));
            }
            card.appendChild(propsBox);
        }

        // 输入 / 输出口
        var ioBox = makeEl("div", "zseMutexNodeIo");
        var ins = [];
        if (def.execIn) { ins.push({ id: "exec", label: "执行", kind: "exec" }); }
        for (var bi = 0; bi < (def.boolIns || []).length; bi++) {
            ins.push({ id: def.boolIns[bi].id, label: def.boolIns[bi].label, kind: "bool" });
        }
        var outs = [];
        for (var eo = 0; eo < (def.execOuts || []).length; eo++) {
            outs.push({ id: def.execOuts[eo].id, label: def.execOuts[eo].label, kind: "exec" });
        }
        for (var bo = 0; bo < (def.boolOuts || []).length; bo++) {
            outs.push({ id: def.boolOuts[bo].id, label: def.boolOuts[bo].label, kind: "bool" });
        }
        if (ins.length) {
            var inCol = makeEl("div", "zseMutexNodeIoCol isIn");
            for (var ii = 0; ii < ins.length; ii++) {
                inCol.appendChild(renderPortRow(ui, node, ins[ii], "in"));
            }
            ioBox.appendChild(inCol);
        }
        if (outs.length) {
            var outCol = makeEl("div", "zseMutexNodeIoCol isOut");
            for (var oi = 0; oi < outs.length; oi++) {
                outCol.appendChild(renderPortRow(ui, node, outs[oi], "out"));
            }
            ioBox.appendChild(outCol);
        }
        if (ioBox.childNodes.length) { card.appendChild(ioBox); }

        // 注释区：平时直接显示在节点卡片上，点一下就能编辑
        card.appendChild(renderCommentArea(ui, node));

        // 整张卡片可拖动 / 选中（避开按钮、输入框、端口、注释编辑框）
        card.addEventListener("pointerdown", function (ev) {
            var t = ev.target;
            if (t && t.closest) {
                if (t.closest("button, select, input, textarea, .zseMutexNodeProps, .zseMutexPortDot, .zseMutexNodeCommentArea")) { return; }
            }
            startNodeDrag(ui, node, card, ev);
        });
        card.addEventListener("click", function (ev) {
            if (ui.nodeDrag && ui.nodeDrag.moved) { return; }
            if (ui.pinchClickBlockUntil && Date.now() < ui.pinchClickBlockUntil) { return; }
            var t = ev.target;
            if (t && t.closest && t.closest("button, select, input, textarea")) { return; }
            selectNode(ui, node.id);
        });
        return card;
    }

    function renderPropRow(ui, node, prop) {
        // 选元素的属性用按钮 + 弹窗选；按钮不能嵌在 label 里，不然点一下会触发两次~
        var row = makeEl(prop.kind === "item" ? "div" : "label", "zseMutexPropRow");
        row.appendChild(makeEl("span", "zseMutexPropLabel", prop.label));
        var current = node.props[prop.key] == null ? "" : String(node.props[prop.key]);
        var control;
        if (prop.kind === "item") {
            var itemChoices = buildChoices(ui, "item");
            if (itemChoices.length) {
                var found = findItemChoice(itemChoices, current);
                control = document.createElement("button");
                control.type = "button";
                control.className = "zseMutexPropPicker" + (!found ? " isPlaceholder" : "");
                control.setAttribute("data-item-pick", prop.key);
                // 选好元素后，属性按钮上也带个小缩略图，和弹窗里看到的一致~
                if (found && found.img) {
                    var pickerThumb = document.createElement("img");
                    pickerThumb.className = "zseMutexPropPickerThumb";
                    pickerThumb.src = found.img;
                    pickerThumb.alt = "";
                    pickerThumb.setAttribute("draggable", "false");
                    control.appendChild(pickerThumb);
                }
                var pickerText = makeEl("span", "zseMutexPropPickerText",
                    found ? (found.name + "（" + found.id + "）")
                        : (current ? ("（对照表里没找到）" + current) : "点这里选元素…"));
                control.appendChild(pickerText);
                control.addEventListener("click", function (ev) {
                    if (ev) {
                        if (ev.preventDefault) { ev.preventDefault(); }
                        if (ev.stopPropagation) { ev.stopPropagation(); }
                    }
                    openItemPicker(ui, node, prop);
                });
                control.title = current
                    ? ("当前 id：" + current + "，点击打开元素选择弹窗")
                    : "点击打开元素选择弹窗";
                row.appendChild(control);
                return row;
            }
            // 当前立绘还没有可选元素：退回手填 id，至少能继续编辑~
            control = document.createElement("input");
            control.type = "text";
            control.className = "zseMutexPropInput";
            control.value = current;
            control.placeholder = "手填 id";
            control.spellcheck = false;
            control.addEventListener("change", function () {
                node.props[prop.key] = control.value;
                commit(ui, { semantic: true, reason: "prop" });
            });
            control.title = current ? ("当前 id：" + current) : "手填元素 id";
            row.appendChild(control);
            return row;
        }
        if (prop.kind === "group") {
            var choices = buildChoices(ui, "group");
            if (choices.length) {
                control = document.createElement("select");
                control.className = "zseMutexPropSelect";
                var placeholder = document.createElement("option");
                placeholder.value = "";
                placeholder.textContent = "（请选择…）";
                control.appendChild(placeholder);
                var foundGroup = false;
                for (var i = 0; i < choices.length; i++) {
                    var gopt = document.createElement("option");
                    gopt.value = choices[i].value;
                    gopt.textContent = choices[i].label;
                    if (choices[i].value === current) { gopt.selected = true; foundGroup = true; }
                    control.appendChild(gopt);
                }
                if (current && !foundGroup) {
                    var missing = document.createElement("option");
                    missing.value = current;
                    missing.textContent = "（对照表里没找到）" + current;
                    missing.selected = true;
                    control.appendChild(missing);
                }
                control.addEventListener("change", function () {
                    node.props[prop.key] = control.value;
                    commit(ui, { semantic: true, reason: "prop" });
                    renderWires(ui);
                });
                row.title = current ? ("当前 id：" + current) : "从当前立绘的分组里选一个";
            } else {
                control = document.createElement("input");
                control.type = "text";
                control.className = "zseMutexPropInput";
                control.value = current;
                control.placeholder = "手填 id";
                control.spellcheck = false;
                control.addEventListener("change", function () {
                    node.props[prop.key] = control.value;
                    commit(ui, { semantic: true, reason: "prop" });
                });
            }
        } else {
            control = document.createElement("input");
            control.type = prop.kind === "number" ? "number" : "text";
            control.className = "zseMutexPropInput";
            control.value = current;
            if (prop.placeholder) { control.placeholder = prop.placeholder; }
            control.spellcheck = false;
            control.addEventListener("change", function () {
                node.props[prop.key] = control.value;
                commit(ui, { semantic: true, reason: "prop" });
            });
        }
        control.title = "当前 id：" + current;
        row.appendChild(control);
        return row;
    }

    function findItemChoice(choices, itemId) {
        if (!itemId) { return null; }
        for (var i = 0; i < choices.length; i++) {
            var opts = (choices[i] && choices[i].options) || [];
            for (var j = 0; j < opts.length; j++) {
                if (opts[j].value === itemId) { return opts[j]; }
            }
        }
        return null;
    }

    function buildChoices(ui, kind) {
        var groups = (ui.reference && ui.reference.groups) || [];
        var out = [];
        var i, j;
        if (kind === "group") {
            for (i = 0; i < groups.length; i++) {
                var g = groups[i] || {};
                var gid = g.id == null ? "" : String(g.id);
                if (!gid) { continue; }
                var gname = g.name == null ? gid : String(g.name);
                out.push({
                    value: gid,
                    label: gid === gname ? gid : (gname + "（id：" + gid + "）")
                });
            }
            return out;
        }
        for (i = 0; i < groups.length; i++) {
            var group = groups[i] || {};
            var items = group.items || [];
            var opts = [];
            for (j = 0; j < items.length; j++) {
                var item = items[j] || {};
                var iid = item.id == null ? "" : String(item.id);
                if (!iid) { continue; }
                var iname = item.name == null ? iid : String(item.name);
                opts.push({
                    value: iid,
                    label: iname + "（" + iid + "）",
                    id: iid,
                    name: iname,
                    // 从立绘调整页传过来的对照表带缩略图；旧数据没有就显示占位块~
                    img: item.img ? String(item.img) : ""
                });
            }
            if (opts.length) {
                out.push({
                    label: group.name || group.id || "分组",
                    groupName: group.name || group.id || "分组",
                    groupId: group.id == null ? "" : String(group.id),
                    options: opts
                });
            }
        }
        return out;
    }

    // ---------- 元素选择弹窗 ----------
    // 选元素的节点（「元素是否选择」等）点属性按钮后弹出来：
    // 白色圆角卡片 + 半透明遮罩，风格和项目里的通用弹窗一致；
    // 里面按分组一块一块排，每组元素横向排列，卡片上直接看得到图片、名字和第一阶段用的 id~
    // immediate 为 true 时立即移除节点（切换/关闭编辑器用），否则播放和项目其它弹窗一致的收回动画后再移除~
    function closePropPicker(immediate) {
        if (!propPicker) { return; }
        var picker = propPicker;
        propPicker = null;
        if (picker.onKeyDown) {
            try { document.removeEventListener("keydown", picker.onKeyDown); } catch (e) { /* 忽略 */ }
        }
        if (!picker.backdrop) { return; }
        if (immediate) {
            if (picker.backdrop.parentNode) {
                picker.backdrop.parentNode.removeChild(picker.backdrop);
            }
            return;
        }
        // 收回动画复用 dialog.css 里的 hideDialog / hideDialog_BackGround 关键帧~
        if (picker.modal) { picker.modal.style.animation = "hideDialog 0.3s forwards ease"; }
        picker.backdrop.style.animation = "hideDialog_BackGround 0.3s forwards ease";
        var backdrop = picker.backdrop;
        setTimeout(function () {
            if (backdrop.parentNode) { backdrop.parentNode.removeChild(backdrop); }
        }, PROP_PICKER_HIDE_DURATION);
    }

    function openItemPicker(ui, node, prop) {
        if (!ui || !node || !prop) { return; }
        closePropPicker(true);
        var def = BP.nodeDef(node.type);
        var current = node.props[prop.key] == null ? "" : String(node.props[prop.key]);
        var choices = buildChoices(ui, "item");

        var backdrop = makeEl("div", "zseMutexPickBackdrop");
        var modal = makeEl("div", "zseMutexPickModal");
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-modal", "true");
        modal.setAttribute("aria-label", "选择元素");

        modal.appendChild(makeEl("h2", "zseMutexPickTitle", "选择元素"));
        if (def && def.title) {
            modal.appendChild(makeEl("p", "zseMutexPickSub", "给「" + def.title + "」挑一个元素，点卡片就直接选中~"));
        }

        var groupsBox = makeEl("div", "zseMutexPickGroups");
        if (!choices.length) {
            groupsBox.appendChild(makeEl("p", "zseMutexPickEmpty", "当前立绘没有可选元素，先去「分组与图层」里配好分组和元素吧~"));
        } else {
            for (var gi = 0; gi < choices.length; gi++) {
                (function (grp) {
                    var groupBox = makeEl("section", "zseMutexPickGroup");
                    var groupHead = makeEl("div", "zseMutexPickGroupHead");
                    groupHead.appendChild(makeEl("span", "zseMutexPickGroupName", grp.groupName || grp.label || "分组"));
                    if (grp.groupId) {
                        groupHead.appendChild(makeEl("span", "zseMutexPickGroupId", "id：" + grp.groupId));
                    }
                    groupBox.appendChild(groupHead);

                    var strip = makeEl("div", "zseMutexPickItems");
                    for (var ii = 0; ii < grp.options.length; ii++) {
                        (function (choice) {
                            var card = document.createElement("button");
                            card.type = "button";
                            card.className = "zseMutexPickItem" + (choice.value === current ? " isSelected" : "");
                            card.setAttribute("data-item-id", choice.value);
                            card.title = choice.name + "（" + choice.id + "）";
                            if (choice.img) {
                                var img = document.createElement("img");
                                img.className = "zseMutexPickThumb";
                                img.src = choice.img;
                                img.alt = "";
                                img.setAttribute("draggable", "false");
                                card.appendChild(img);
                            } else {
                                card.appendChild(makeEl("div", "zseMutexPickThumb isPlaceholder", "无图"));
                            }
                            card.appendChild(makeEl("span", "zseMutexPickItemName", choice.name));
                            card.appendChild(makeEl("span", "zseMutexPickItemId", choice.id));
                            card.addEventListener("click", function () {
                                closePropPicker();
                                node.props[prop.key] = choice.value;
                                commit(ui, { semantic: true, reason: "prop" });
                            });
                            strip.appendChild(card);
                        })(grp.options[ii]);
                    }
                    groupBox.appendChild(strip);
                    groupsBox.appendChild(groupBox);
                })(choices[gi]);
            }
        }
        modal.appendChild(groupsBox);

        var footer = makeEl("div", "zseMutexPickFooter");
        var cancelBtn = makeEl("button", "zseMutexPickBtn", "取消");
        cancelBtn.type = "button";
        cancelBtn.addEventListener("click", function () { closePropPicker(); });
        footer.appendChild(cancelBtn);
        modal.appendChild(footer);

        backdrop.appendChild(modal);
        backdrop.addEventListener("click", function (ev) {
            if (ev && ev.target === backdrop) { closePropPicker(); }
        });
        var onKeyDown = function (ev) {
            if (ev && (ev.key === "Escape" || ev.key === "Esc")) {
                if (ev.preventDefault) { ev.preventDefault(); }
                closePropPicker();
            }
        };
        document.addEventListener("keydown", onKeyDown);
        document.body.appendChild(backdrop);
        // 弹出动画复用 dialog.css 里的 showDialog / showDialog_BackGround 关键帧，和项目其它弹窗一致~
        backdrop.style.animation = "showDialog_BackGround 0.3s forwards ease";
        modal.style.animation = "showDialog 0.3s forwards ease";
        propPicker = { backdrop: backdrop, modal: modal, onKeyDown: onKeyDown };
    }

    function renderPortRow(ui, node, port, dir) {
        var row = makeEl("div", "zseMutexPortRow " + (dir === "in" ? "isIn" : "isOut") + " is" + (port.kind === "exec" ? "Exec" : "Bool"));
        var dot = makeEl("span", "zseMutexPortDot is" + (port.kind === "exec" ? "Exec" : "Bool"));
        dot.setAttribute("data-node-id", node.id);
        dot.setAttribute("data-port", port.id);
        dot.setAttribute("data-dir", dir);
        dot.setAttribute("data-kind", port.kind);
        dot.title = (dir === "in" ? "输入口" : "输出口") + "：" + (port.label || port.id)
            + "（按住拖到对面的圆点上连线）";
        dot.addEventListener("pointerdown", function (ev) {
            if (ev && ev.preventDefault) { ev.preventDefault(); }
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            startWireDrag(ui, node, port, dir, ev);
        });
        var label = makeEl("span", "zseMutexPortLabel", port.label || "");
        if (dir === "in") {
            row.appendChild(dot);
            row.appendChild(label);
        } else {
            row.appendChild(label);
            row.appendChild(dot);
        }
        return row;
    }

    function renderCommentArea(ui, node) {
        var area = makeEl("div", "zseMutexNodeCommentArea");
        if (ui.editingCommentId === node.id) {
            var ta = document.createElement("textarea");
            ta.className = "zseMutexNodeCommentInput";
            ta.value = node.comment || "";
            ta.rows = 2;
            ta.placeholder = "写点注释吧，会直接显示在节点上的说~";
            ta.spellcheck = false;
            ta.addEventListener("pointerdown", function (ev) {
                if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            });
            ta.addEventListener("input", function () {
                node.comment = ta.value;
                commit(ui, { semantic: true, reason: "comment", silent: true });
            });
            ta.addEventListener("blur", function () {
                if (ui.editingCommentId === node.id) {
                    ui.editingCommentId = "";
                    var card = ta.closest ? ta.closest(".zseMutexNode") : null;
                    if (card) {
                        var parent = card.parentNode;
                        if (parent) {
                            var fresh = renderNodeCard(ui, node);
                            parent.replaceChild(fresh, card);
                            renderWires(ui);
                        }
                    }
                }
            });
            area.appendChild(ta);
            setTimeout(function () {
                try { ta.focus(); } catch (e) { /* 忽略 */ }
            }, 0);
            return area;
        }
        var display = makeEl("div", "zseMutexNodeCommentDisplay" + (node.comment && node.comment.trim() ? "" : " isEmpty"));
        var text = (node.comment && node.comment.trim()) ? node.comment : "＋ 添加注释";
        display.textContent = text;
        display.title = "点一下编辑这个节点的注释";
        display.addEventListener("pointerdown", function (ev) {
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        });
        display.addEventListener("click", function (ev) {
            if (ev && ev.stopPropagation) { ev.stopPropagation(); }
            ui.editingCommentId = node.id;
            var card = display.closest ? display.closest(".zseMutexNode") : null;
            if (card && card.parentNode) {
                card.parentNode.replaceChild(renderNodeCard(ui, node), card);
            }
        });
        area.appendChild(display);
        return area;
    }

    // ---------- 状态变更统一出口 ----------
    function commit(ui, meta) {
        meta = meta || {};
        if (meta.semantic) {
            // 保留节点对象引用给正在编辑的输入框？统一重渲染更稳，注释编辑时 silent 跳过重渲染
            if (!meta.silent) {
                renderNodes(ui);
            }
            renderWires(ui);
        } else {
            renderWires(ui);
        }
        if (ui.options && typeof ui.options.onCommit === "function") {
            ui.options.onCommit(ui.graph, meta);
        }
    }

    function selectNode(ui, nodeId) {
        if (ui.selectedNodeId === nodeId) { return; }
        ui.selectedNodeId = nodeId;
        var cards = ui.nodesLayer.querySelectorAll(".zseMutexNode");
        for (var i = 0; i < cards.length; i++) {
            cards[i].classList.toggle("isSelected", cards[i].getAttribute("data-node-id") === nodeId);
        }
    }

    // ---------- 节点拖动 ----------
    function startNodeDrag(ui, node, card, ev) {
        if (ui.pinch) { return; }
        if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === "mouse") { return; }
        if (ev && ev.preventDefault) { ev.preventDefault(); }
        selectNode(ui, node.id);
        var startX = ev.clientX;
        var startY = ev.clientY;
        var originX = node.x;
        var originY = node.y;
        var moved = false;
        var zoom = ui.zoom || 1;
        ui.nodeDrag = { node: node, card: card, moved: false, originX: originX, originY: originY };

        function onMove(e) {
            if (ui.pinch || ui.pinchCancelled) { return; }
            var dx = (e.clientX - startX) / zoom;
            var dy = (e.clientY - startY) / zoom;
            if (!moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) { moved = true; ui.nodeDrag.moved = true; }
            if (!moved) { return; }
            node.x = Math.max(8, originX + dx);
            node.y = Math.max(8, originY + dy);
            card.style.left = Math.round(node.x) + "px";
            card.style.top = Math.round(node.y) + "px";
            updateCanvasSize(ui);
            renderWires(ui);
        }
        function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            if (ui.pinchCancelled) {
                ui.nodeDrag = null;
                return;
            }
            if (moved) {
                commit(ui, { semantic: false, reason: "move" });
                // 拖动结束后保留“刚才拖过”的标记一小会儿，避免触发 click 取消选中
                setTimeout(function () {
                    if (ui.nodeDrag && ui.nodeDrag.node === node) { ui.nodeDrag = null; }
                }, 0);
            } else {
                ui.nodeDrag = null;
            }
        }
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    // ---------- 连线拖动 ----------
    function startWireDrag(ui, node, port, dir, ev) {
        if (ui.pinch) { return; }
        var target = ui.wireDrag;
        if (target) { endWireDrag(ui, false); }
        var svgNS = "http://www.w3.org/2000/svg";
        var temp = document.createElementNS(svgNS, "path");
        temp.setAttribute("class", "zseMutexWireTemp " + (port.kind === "exec" ? "isExec" : "isBool"));
        ui.wires.appendChild(temp);
        var cRect = ui.canvas.getBoundingClientRect();
        var startPoint = { x: ev.clientX - cRect.left, y: ev.clientY - cRect.top };
        var p = portPoint(ui, node.id, port.id, dir);
        if (p) { startPoint = p; }
        ui.wireDrag = {
            nodeId: node.id,
            port: port.id,
            dir: dir,
            kind: port.kind,
            tempPath: temp,
            start: startPoint
        };

        function onMove(e) {
            if (!ui.wireDrag) { return; }
            var rect = ui.canvas.getBoundingClientRect();
            var zoom = ui.zoom || 1;
            var endPoint = { x: (e.clientX - rect.left) / zoom, y: (e.clientY - rect.top) / zoom };
            var p1 = dir === "out" ? startPoint : endPoint;
            var p2 = dir === "out" ? endPoint : startPoint;
            temp.setAttribute("d", wirePath(p1, p2));
        }
        function onUp(e) {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            // 连线途中如果开始了双指捏合，这次连线直接作废，不要误连~
            if (ui.pinchCancelled) {
                endWireDrag(ui, false);
                return;
            }
            var el = null;
            try { el = document.elementFromPoint(e.clientX, e.clientY); } catch (err) { el = null; }
            var dot = (el && el.closest) ? el.closest(".zseMutexPortDot") : null;
            var handled = false;
            if (dot) {
                var otherNodeId = dot.getAttribute("data-node-id");
                var otherPort = dot.getAttribute("data-port");
                var otherDir = dot.getAttribute("data-dir");
                var otherKind = dot.getAttribute("data-kind");
                if (otherDir !== dir && otherKind === port.kind && otherNodeId !== node.id) {
                    var outNodeId = dir === "out" ? node.id : otherNodeId;
                    var outPort = dir === "out" ? port.id : otherPort;
                    var inNodeId = dir === "out" ? otherNodeId : node.id;
                    var inPort = dir === "out" ? otherPort : port.id;
                    handled = connectPorts(ui, outNodeId, outPort, inNodeId, inPort, port.kind);
                } else if (otherNodeId === node.id) {
                    safeTip("节点不能自己连自己哦~");
                } else if (otherDir === dir) {
                    safeTip("要连到对面方向的口上，执行口连执行口、条件口连条件口~");
                } else if (otherKind !== port.kind) {
                    safeTip("执行线和条件线不能接在一起，请看清线的颜色再连的说~");
                }
            }
            endWireDrag(ui, handled);
        }
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    function endWireDrag(ui, handled) {
        if (ui.wireDrag && ui.wireDrag.tempPath && ui.wireDrag.tempPath.parentNode) {
            ui.wireDrag.tempPath.parentNode.removeChild(ui.wireDrag.tempPath);
        }
        ui.wireDrag = null;
        renderWires(ui);
        if (!handled) { /* 拖到空白处就取消，不提示 */ }
    }

    // 同类型的线会不会绕成圈：新边 out -> in，如果 in 已经能走到 out 就成环了
    function wouldCreateCycle(ui, outNodeId, inNodeId, kind) {
        var edges = ui.graph.edges || [];
        var adj = {};
        for (var i = 0; i < edges.length; i++) {
            var e = edges[i];
            var fromNode = BP.findNode(ui.graph, e.from.node);
            if (!fromNode) { continue; }
            var info = BP.getPortInfo(BP.nodeDef(fromNode.type), e.from.port, "out");
            if (!info || info.kind !== kind) { continue; }
            if (!adj[e.from.node]) { adj[e.from.node] = []; }
            adj[e.from.node].push(e.to.node);
        }
        if (!adj[outNodeId]) { adj[outNodeId] = []; }
        adj[outNodeId].push(inNodeId);
        var seen = {};
        var stack = [inNodeId];
        while (stack.length) {
            var cur = stack.pop();
            if (cur === outNodeId) { return true; }
            if (seen[cur]) { continue; }
            seen[cur] = true;
            var nexts = adj[cur] || [];
            for (var j = 0; j < nexts.length; j++) { stack.push(nexts[j]); }
        }
        return false;
    }

    function connectPorts(ui, outNodeId, outPort, inNodeId, inPort, kind) {
        if (wouldCreateCycle(ui, outNodeId, inNodeId, kind)) {
            safeTip(kind === "exec" ? "这样连执行线会绕成圈圈啦~" : "这样连条件线会绕成圈圈啦~");
            return false;
        }
        var edges = ui.graph.edges || [];
        var next = [];
        for (var i = 0; i < edges.length; i++) {
            var e = edges[i];
            var sameOut = kind === "exec" && e.from.node === outNodeId && e.from.port === outPort;
            var sameIn = e.to.node === inNodeId && e.to.port === inPort;
            if (sameOut || sameIn) { continue; }
            next.push(e);
        }
        next.push({
            from: { node: outNodeId, port: outPort },
            to: { node: inNodeId, port: inPort }
        });
        ui.graph.edges = next;
        commit(ui, { semantic: true, reason: "connect" });
        return true;
    }

    function removeEdge(ui, edge) {
        var edges = ui.graph.edges || [];
        var next = [];
        for (var i = 0; i < edges.length; i++) {
            var e = edges[i];
            if (e.from.node === edge.from.node && e.from.port === edge.from.port
                && e.to.node === edge.to.node && e.to.port === edge.to.port) {
                continue;
            }
            next.push(e);
        }
        ui.graph.edges = next;
        commit(ui, { semantic: true, reason: "disconnect" });
        safeTip("已断开这条线的说~");
    }

    // ---------- 增删节点 ----------
    function addNodeFromPalette(ui, type) {
        var def = BP.nodeDef(type);
        if (!def) { return; }
        var wrap = ui.canvasWrap;
        var x = wrap.scrollLeft + Math.max(20, wrap.clientWidth / 2 - 140) + (ui.graph.nodes.length % 4) * 18;
        var y = wrap.scrollTop + Math.max(20, wrap.clientHeight / 3 - 60) + (ui.graph.nodes.length % 4) * 18;
        x = Math.max(12, Math.round(x / 10) * 10);
        y = Math.max(12, Math.round(y / 10) * 10);
        var node = BP.normalizeGraph({ nodes: [{
            id: BP.nextNodeId(ui.graph),
            type: type,
            x: x,
            y: y,
            comment: "",
            props: {}
        }], edges: [] }).nodes[0];
        ui.graph.nodes.push(node);
        ui.selectedNodeId = node.id;
        commit(ui, { semantic: true, reason: "add" });
        safeTip("已添加「" + def.title + "」节点，拖到合适的位置吧~");
    }

    function deleteNode(ui, nodeId) {
        var node = BP.findNode(ui.graph, nodeId);
        if (!node) { return; }
        if (node.type === "event") {
            safeTip("事件入口节点是整张蓝图的起点，不能删除的说~");
            return;
        }
        var nodes = [];
        for (var i = 0; i < ui.graph.nodes.length; i++) {
            if (ui.graph.nodes[i].id !== nodeId) { nodes.push(ui.graph.nodes[i]); }
        }
        var edges = [];
        for (var j = 0; j < ui.graph.edges.length; j++) {
            var e = ui.graph.edges[j];
            if (e.from.node === nodeId || e.to.node === nodeId) { continue; }
            edges.push(e);
        }
        ui.graph.nodes = nodes;
        ui.graph.edges = edges;
        if (ui.selectedNodeId === nodeId) { ui.selectedNodeId = ""; }
        if (ui.editingCommentId === nodeId) { ui.editingCommentId = ""; }
        commit(ui, { semantic: true, reason: "delete" });
    }

    // ---------- 校验结果展示 ----------
    function setDiagnostics(check) {
        if (!state) { return; }
        var ui = state;
        var box = ui.diagnostics;
        box.innerHTML = "";
        ui.nodeHasError = {};
        var errors = (check && check.errors) || [];
        var warnings = (check && check.warnings) || [];
        var i;
        for (i = 0; i < errors.length; i++) {
            if (errors[i].nodeId) { ui.nodeHasError[errors[i].nodeId] = true; }
        }
        // 节点卡片的错误红边需要刷新
        var cards = ui.nodesLayer.querySelectorAll(".zseMutexNode");
        for (i = 0; i < cards.length; i++) {
            var id = cards[i].getAttribute("data-node-id");
            cards[i].classList.toggle("hasError", !!ui.nodeHasError[id]);
        }
        function appendItem(item, isWarning) {
            var btn = makeEl("button", "zseMutexDiagnostic" + (isWarning ? " isRuntime" : ""), item.message || "");
            btn.type = "button";
            if (item.nodeId && BP.findNode(ui.graph, item.nodeId)) {
                btn.title = "点一下定位到这个节点";
                btn.addEventListener("click", function () {
                    var node = BP.findNode(ui.graph, item.nodeId);
                    if (!node) { return; }
                    selectNode(ui, item.nodeId);
                    // 把节点滚进视野中间（位置要乘上当前缩放）
                    var zoom = ui.zoom || 1;
                    var targetLeft = Math.max(0, node.x * zoom - 80);
                    var targetTop = Math.max(0, node.y * zoom - 80);
                    ui.canvasWrap.scrollLeft = targetLeft;
                    ui.canvasWrap.scrollTop = targetTop;
                });
            }
            box.appendChild(btn);
        }
        for (i = 0; i < errors.length; i++) { appendItem(errors[i], false); }
        for (i = 0; i < warnings.length; i++) { appendItem(warnings[i], true); }
    }

    // 按住空白处拖动整个画布场景（滚动画布容器）
    function startCanvasPan(ui, ev) {
        if (ui.pinch) { return; }
        if (ev.button !== undefined && ev.button !== 0 && ev.pointerType === "mouse") { return; }
        if (ev && ev.preventDefault) { ev.preventDefault(); }
        var wrap = ui.canvasWrap;
        var startX = ev.clientX;
        var startY = ev.clientY;
        var startLeft = wrap.scrollLeft;
        var startTop = wrap.scrollTop;
        var moved = false;
        ui.panDrag = { moved: false };
        wrap.classList.add("isPanning");

        function onMove(e) {
            if (ui.pinch || ui.pinchCancelled) { return; }
            var dx = e.clientX - startX;
            var dy = e.clientY - startY;
            if (!moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
                moved = true;
                ui.panDrag.moved = true;
            }
            if (!moved) { return; }
            wrap.scrollLeft = startLeft - dx;
            wrap.scrollTop = startTop - dy;
        }
        function onUp() {
            window.removeEventListener("pointermove", onMove);
            window.removeEventListener("pointerup", onUp);
            window.removeEventListener("pointercancel", onUp);
            wrap.classList.remove("isPanning");
            ui.panDrag = null;
            if (!moved && !ui.pinchCancelled) {
                // 没拖动就当成点了空白处：取消选中节点
                ui.selectedNodeId = "";
                var cards = ui.nodesLayer.querySelectorAll(".zseMutexNode");
                for (var i = 0; i < cards.length; i++) { cards[i].classList.remove("isSelected"); }
            }
        }
        window.addEventListener("pointermove", onMove);
        window.addEventListener("pointerup", onUp);
        window.addEventListener("pointercancel", onUp);
    }

    // ---------- 手机端双指捏合缩放 ----------
    function touchList(ui) {
        var pts = [];
        for (var id in ui.touchPoints) {
            if (Object.prototype.hasOwnProperty.call(ui.touchPoints, id)) {
                pts.push(ui.touchPoints[id]);
            }
        }
        return pts;
    }

    function startPinch(ui) {
        var pts = touchList(ui);
        if (pts.length < 2) { return; }
        var p1 = pts[0];
        var p2 = pts[1];
        var dx = p2.x - p1.x;
        var dy = p2.y - p1.y;
        var startDist = Math.sqrt(dx * dx + dy * dy);
        var centerX = (p1.x + p2.x) / 2;
        var centerY = (p1.y + p2.y) / 2;
        var zoom = ui.zoom || 1;
        var canvasRect = ui.canvas.getBoundingClientRect();
        // 捏合开始时双指中心下面是画布里的哪个逻辑坐标
        var logicalX = (centerX - canvasRect.left) / zoom;
        var logicalY = (centerY - canvasRect.top) / zoom;
        ui.pinchCancelled = true;
        ui.pinchClickBlockUntil = Date.now() + 400;
        ui.pinch = {
            startDist: Math.max(1, startDist),
            startZoom: zoom,
            logicalX: logicalX,
            logicalY: logicalY
        };
        // 双指落下就取消单指正在做的事，避免边拖节点边缩放~
        ui.canvasWrap.classList.remove("isPanning");
        if (ui.wireDrag) { endWireDrag(ui, false); }
        if (ui.nodeDrag && ui.nodeDrag.node && typeof ui.nodeDrag.originX === "number") {
            var nd = ui.nodeDrag;
            nd.node.x = nd.originX;
            nd.node.y = nd.originY;
            if (nd.card) {
                nd.card.style.left = Math.round(nd.node.x) + "px";
                nd.card.style.top = Math.round(nd.node.y) + "px";
            }
            updateCanvasSize(ui);
            renderWires(ui);
        }
    }

    function updatePinch(ui) {
        if (!ui.pinch) { return; }
        var pts = touchList(ui);
        if (pts.length < 2) { return; }
        var p1 = pts[0];
        var p2 = pts[1];
        var dx = p2.x - p1.x;
        var dy = p2.y - p1.y;
        var dist = Math.sqrt(dx * dx + dy * dy);
        if (dist < 1) { return; }
        var centerX = (p1.x + p2.x) / 2;
        var centerY = (p1.y + p2.y) / 2;
        var nextZoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, ui.pinch.startZoom * (dist / ui.pinch.startDist)));
        if (Math.abs(nextZoom - (ui.zoom || 1)) > 0.0005) {
            ui.zoom = nextZoom;
            updateCanvasSize(ui);
            updateZoomLabel(ui);
            renderWires(ui);
        }
        // 围绕双指中心缩放：开始捏合时中心下的内容，缩放后仍然跟着双指中心走~
        var wrap = ui.canvasWrap;
        var wrapRect = wrap.getBoundingClientRect();
        wrap.scrollLeft = Math.max(0, ui.pinch.logicalX * ui.zoom - (centerX - wrapRect.left));
        wrap.scrollTop = Math.max(0, ui.pinch.logicalY * ui.zoom - (centerY - wrapRect.top));
    }

    function endTouchPoint(ui, pointerId) {
        if (!Object.prototype.hasOwnProperty.call(ui.touchPoints, pointerId)) { return; }
        delete ui.touchPoints[pointerId];
        var remaining = touchList(ui).length;
        if (remaining < 2 && ui.pinch) { ui.pinch = null; }
        if (remaining === 0) { ui.pinchCancelled = false; }
    }

    function bindEvents(ui) {
        ui.tidyBtn.addEventListener("click", function () {
            if (!ui.graph) { return; }
            BP.autoLayout(ui.graph);
            commit(ui, { semantic: false, reason: "tidy" });
            ui.canvasWrap.scrollLeft = 0;
            ui.canvasWrap.scrollTop = 0;
            safeTip("已经按连线层级整理好布局啦~");
        });
        ui.zoomOutBtn.addEventListener("click", function () {
            applyZoom(ui, (ui.zoom || 1) / 1.15);
        });
        ui.zoomInBtn.addEventListener("click", function () {
            applyZoom(ui, (ui.zoom || 1) * 1.15);
        });
        ui.zoomLabel.addEventListener("click", function () {
            applyZoom(ui, 1);
        });
        ui.orientBtn.addEventListener("click", function () {
            handleOrientClick(ui);
        });
        ui.paletteBtn.addEventListener("click", function () {
            toggleBpSheet(ui, "palette");
        });
        ui.refBtn.addEventListener("click", function () {
            toggleBpSheet(ui, "side");
        });
        ui.fullscreenBtn.addEventListener("click", function () {
            setBlueprintFullscreen(ui, !ui.bpFullscreen);
        });
        // 鼠标滚轮直接缩放画布：围绕鼠标位置缩放，范围和百分比按钮保持一致~
        ui.canvasWrap.addEventListener("wheel", function (ev) {
            if (!ev) { return; }
            // 节点注释输入框里滚轮还是留给文字滚动，别误缩放画布~
            var wt = ev.target;
            if (wt && wt.closest && wt.closest("textarea, input, select")) { return; }
            if (ev.preventDefault) { ev.preventDefault(); }
            if (!ev.deltaY) { return; }
            var factor = ev.deltaY < 0 ? 1.12 : (1 / 1.12);
            applyZoom(ui, (ui.zoom || 1) * factor, ev.clientX, ev.clientY);
        }, { passive: false });
        // 按住画布空白处拖动：平移整个场景；没拖动就只是取消选中~
        ui.canvasWrap.addEventListener("pointerdown", function (ev) {
            var t = ev.target;
            if (t === ui.canvas || t === ui.canvasWrap || t === ui.scene || t === ui.wires || t === ui.nodesLayer) {
                startCanvasPan(ui, ev);
            }
        });
        // 手机端双指捏合缩放：捕获阶段先收集画布上的触点，凑够两指就围绕双指中心缩放~
        ui.canvasWrap.addEventListener("pointerdown", function (ev) {
            if (!ev || ev.pointerType !== "touch") { return; }
            var t = ev.target;
            if (t && t.closest && t.closest("input, textarea, select, button, .zseMutexPickBackdrop")) { return; }
            ui.touchPoints[ev.pointerId] = { x: ev.clientX, y: ev.clientY };
            if (touchList(ui).length >= 2) { startPinch(ui); }
        }, true);
        window.addEventListener("pointermove", function (ev) {
            if (!ev || ev.pointerType !== "touch") { return; }
            var point = ui.touchPoints[ev.pointerId];
            if (!point) { return; }
            point.x = ev.clientX;
            point.y = ev.clientY;
            if (ui.pinch) { updatePinch(ui); }
        }, true);
        window.addEventListener("pointerup", function (ev) {
            if (!ev || ev.pointerType !== "touch") { return; }
            endTouchPoint(ui, ev.pointerId);
        }, true);
        window.addEventListener("pointercancel", function (ev) {
            if (!ev || ev.pointerType !== "touch") { return; }
            endTouchPoint(ui, ev.pointerId);
        }, true);
        // 画布聚焦时按 Delete / Backspace 删除选中的节点
        ui.canvasWrap.addEventListener("keydown", function (ev) {
            if (!ev || (ev.key !== "Delete" && ev.key !== "Backspace")) { return; }
            var active = document.activeElement;
            if (active && active.closest && active.closest("input, textarea, select")) { return; }
            if (!ui.selectedNodeId) { return; }
            if (ev.preventDefault) { ev.preventDefault(); }
            deleteNode(ui, ui.selectedNodeId);
        });
        // 窗口尺寸变化时重算连线坐标（文字折行会让端口位置变化）
        if (!globalListener) {
            globalListener = function () { /* 保留给多实例时清理用 */ };
        }
        if (typeof root.addEventListener === "function") {
            root.addEventListener("resize", function () {
                if (state && state === ui) { scheduleBlueprintOrientationSync(ui); }
            });
            root.addEventListener("orientationchange", function () {
                if (state && state === ui) { scheduleBlueprintOrientationSync(ui); }
            });
        }
    }

    // 暴露给编辑器：打开 / 关闭 / 取图 / 设图 / 刷新参考 / 显示校验结果
    root.zseMutexBlueprintUi = {
        open: function (container, options) {
            state = open(container, options);
            // 刚切到蓝图模式时布局可能还没稳定，下一帧再画一次连线，避免第一次进来看不到线~
            if (state) {
                var ui = state;
                if (typeof root.requestAnimationFrame === "function") {
                    root.requestAnimationFrame(function () {
                        if (state === ui) { syncBlueprintOrientation(ui, false); }
                    });
                } else {
                    syncBlueprintOrientation(ui, false);
                }
            }
            return state;
        },
        close: close,
        getGraph: getGraph,
        setGraph: setGraph,
        setReference: setReference,
        setDiagnostics: setDiagnostics
    };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
