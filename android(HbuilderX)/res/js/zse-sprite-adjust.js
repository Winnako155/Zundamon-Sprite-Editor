/* =========================================================
   立绘调整模式（独立模块）
   - 给任意立绘（内置 / 导入了 PSD 的外部立绘 / 自定义 PSD 立绘）调整分组和分组里的元素
   - 可以调整分组顺序、分组内元素顺序、重命名、新建分组、插入本机图片素材、删除分组、把元素移到别的分组、设置是否多选、调整位置偏移
   - 内置立绘的调整只保存在本机 IndexedDB，不回写仓库里的立绘 js，也不能删除立绘本身的说~
   - 页面是整屏上拉的：画板预览固定在上方（横屏时固定在左侧），下方配置面板独立滚动~
   - 说明类文字统一收进标题旁的圆形问号按钮，全部说明都用通用弹窗展示~
   ========================================================= */
(function () {
    "use strict";

    var ADJUST_KEY = "__zseSpriteAdjustments"; // IndexedDB 里存内置立绘的本机调整（按 actorKey 分开）
    var DEFAULT_GROUP_NAME = "新建分组";
    // 统一使用带中日文兜底的字体栈，PSD / 日文图层名不会变成方块或空白
    var PSD_TEXT_FONT_FAMILY = "'xs', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans', 'Yu Gothic', 'Meiryo', 'MS Gothic', 'Noto Sans CJK JP', 'Noto Sans CJK SC', sans-serif";

    var ICO = {
        up: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 10.5 8 5.5l5 5"/></svg>',
        down: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 5.5 8 10.5l5-5"/></svg>',
        left: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M10 12.5 5.5 8 10 3.5"/></svg>',
        right: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5"/></svg>',
        // 移动元素到其他分组：文件夹 + 向右箭头
        moveTo: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2 4.5A1.5 1.5 0 0 1 3.5 3h2.4l1.3 1.5h5.3A1.5 1.5 0 0 1 14 6v5.5A1.5 1.5 0 0 1 12.5 13h-9A1.5 1.5 0 0 1 2 11.5z"/><path d="M7 8h4M9.2 6 11.2 8 9.2 10"/></svg>',
        plus: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M8 3v10M3 8h10"/></svg>',
        // 插入素材：图片相框 + 小太阳 + 山形
        image: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><rect x="2.5" y="3" width="11" height="10" rx="1.5"/><circle cx="6" cy="6.5" r="1"/><path d="M3.5 11.5l3-3 2.5 2.5 1.5-1.5 2 2"/></svg>',
        // 闭眼元素入口：一只眼睛的轮廓
        eye: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M1.8 8S4.3 4 8 4s6.2 4 6.2 4-2.5 4-6.2 4S1.8 8 1.8 8z"/><circle cx="8" cy="8" r="1.8"/></svg>',
        // 元音嘴部帧入口：一张张开的嘴，和闭眼元素按钮排在一起~
        mouth: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M2.5 7.2C4.2 5.1 6.1 4.2 8 4.2s3.8.9 5.5 3c-1.7 2.1-3.6 3-5.5 3s-3.8-.9-5.5-3z"/><path d="M4.6 8.1c1.2.7 2.3 1 3.4 1s2.2-.3 3.4-1"/></svg>',
        // 元素调节：三条滑杆，提示这个按钮是调位置参数的~
        adjust: '<svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11"/><circle cx="5.5" cy="4" r="1.4"/><circle cx="10.5" cy="8" r="1.4"/><circle cx="6.5" cy="12" r="1.4"/></svg>',
        trash: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 4.5h10"/><path d="M6 4.5V3h4v1.5"/><path d="M4.5 4.5l.6 8a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8"/><path d="M6.7 7v4M9.3 7v4"/></svg>'
    };

    var adjustState = null; // 当前调整页状态
    var adjustActiveTab = "groups"; // 当前标签页：groups = 分组与图层，mutex = 互斥逻辑，preview = 预览
    var adjustMutexDraftRule = null; // 离开互斥逻辑时暂存的未保存源码，供预览页签带进去执行
    var adjustHideTimer = 0;
    var adjustPreviewTimer = 0;
    var previewImages = {}; // 预览图缓存：source.key -> Image
    var newGroupSeed = 0; // 新建 rowList 的 key 自增，避免同名分组撞 key
    var insertAssetSeed = 0; // 插入素材的 ref / id 自增，避免同一毫秒插入多张时撞号
    var origRowListInit = null; // 打标记前的 rowList_init，内置调整要新建分组时还会用到

    // 内置 / 外部立绘的本机调整缓存：actorKey -> config
    var adjustCache = {};
    var adjustCacheLoaded = false;
    var adjustCacheLoading = false;
    var adjustCacheWaiters = [];

    // ---------- IndexedDB 小工具（和外部立绘共用同一个库和表） ----------
    function readAdjustMap(callback) {
        if (typeof openExternalSpriteDB !== "function") { callback({}); return; }
        openExternalSpriteDB(function (db) {
            if (!db) { callback({}); return; }
            try {
                var req = db.transaction(externalSpriteStoreName, "readonly")
                    .objectStore(externalSpriteStoreName).get(ADJUST_KEY);
                req.onsuccess = function () {
                    var map = req.result;
                    callback(map && typeof map === "object" ? map : {});
                };
                req.onerror = function () { callback({}); };
            } catch (e) { callback({}); }
        });
    }

    function writeAdjustMap(map, callback) {
        if (typeof openExternalSpriteDB !== "function") { if (callback) { callback(false); } return; }
        openExternalSpriteDB(function (db) {
            if (!db) { if (callback) { callback(false); } return; }
            var called = false;
            function done(ok) { if (called) { return; } called = true; if (callback) { callback(ok); } }
            // 调整记录里可能带着插入素材的图片数据，给足写入时间~
            var timer = setTimeout(function () { done(false); }, 60000);
            try {
                var tx = db.transaction(externalSpriteStoreName, "readwrite");
                tx.objectStore(externalSpriteStoreName).put(map, ADJUST_KEY);
                tx.oncomplete = function () { clearTimeout(timer); done(true); };
                tx.onerror = function () { clearTimeout(timer); done(false); };
                tx.onabort = function () { clearTimeout(timer); done(false); };
            } catch (e) { clearTimeout(timer); done(false); }
        });
    }

    // 把本机调整记录里的改名套到选择立绘列表 / 管理面板 / 顶栏按钮上（不载入立绘本身也能显示）
    function applyStoredDisplayNames(map) {
        if (!map || typeof window.setActorDisplayName !== "function") { return; }
        for (var key in map) {
            if (!Object.prototype.hasOwnProperty.call(map, key)) { continue; }
            var saved = map[key];
            if (saved && typeof saved.name === "string" && saved.name.trim()) {
                window.setActorDisplayName(key, saved.name);
            }
        }
    }

    // 启动时先把本机调整读进内存，等真正打开或加载立绘时就能同步套用
    function preloadAdjustMap(callback) {
        if (adjustCacheLoaded) { if (callback) { callback(); } return; }
        if (callback) { adjustCacheWaiters.push(callback); }
        if (adjustCacheLoading) { return; }
        adjustCacheLoading = true;
        readAdjustMap(function (map) {
            adjustCache = map || {};
            adjustCacheLoaded = true;
            adjustCacheLoading = false;
            try { applyStoredDisplayNames(adjustCache); } catch (e) { console.error(e); }
            var waiters = adjustCacheWaiters.splice(0);
            for (var i = 0; i < waiters.length; i++) {
                try { waiters[i](); } catch (e) { console.error(e); }
            }
            // 如果用户在缓存读完前就已经打开了立绘，这里补套一次（套用是幂等的，不会乱的说~）
            try {
                if (typeof nowActorKey !== "undefined" && nowActorKey && adjustCache[nowActorKey]
                    && typeof allRowLists !== "undefined" && allRowLists && allRowLists.length) {
                    applyLocalAdjustToActive(nowActorKey, adjustCache[nowActorKey]);
                }
            } catch (e) { console.error(e); }
        });
    }

    // 清空全部本机立绘调整：设置页「恢复全部立绘至默认值」用~
    // 先等预读结束再清内存缓存，最后删掉 IndexedDB 里的 __zseSpriteAdjustments 键，
    // 免得预读的旧结果回来又把刚清掉的调整塞回内存里
    function clearAllAdjustments(callback) {
        var done = (typeof callback === "function") ? callback : function () { };
        preloadAdjustMap(function () {
            var renamedKeys = [];
            for (var k in adjustCache) {
                if (Object.prototype.hasOwnProperty.call(adjustCache, k) && adjustCache[k]
                    && typeof adjustCache[k].name === "string" && adjustCache[k].name.trim()) {
                    renamedKeys.push(k);
                }
            }
            adjustCache = {};
            // 清掉本机调整后，之前改过的显示名也恢复成原始内置名~
            if (typeof window.setActorDisplayName === "function") {
                for (var rk = 0; rk < renamedKeys.length; rk++) {
                    window.setActorDisplayName(renamedKeys[rk], null);
                }
            }
            if (typeof openExternalSpriteDB !== "function") { done(true); return; }
            openExternalSpriteDB(function (db) {
                // 当前环境没有 IndexedDB 时本来就没存过东西，按清空成功处理~
                if (!db) { done(true); return; }
                var called = false;
                function finish(ok) {
                    if (called) { return; }
                    called = true;
                    done(ok);
                }
                var timer = setTimeout(function () { finish(false); }, 15000);
                try {
                    var tx = db.transaction(externalSpriteStoreName, "readwrite");
                    tx.objectStore(externalSpriteStoreName).delete(ADJUST_KEY);
                    tx.oncomplete = function () { clearTimeout(timer); finish(true); };
                    tx.onerror = function () { clearTimeout(timer); finish(false); };
                    tx.onabort = function () { clearTimeout(timer); finish(false); };
                } catch (e) {
                    clearTimeout(timer);
                    finish(false);
                }
            });
        });
    }

    // ---------- 给 rowList_init 建出来的列表和图层项打上稳定标记 ----------
    // 内置立绘的调整靠这些标记把“保存的配置”对回运行时真正的 DOM 项，
    // 这样重复套用、移动 item、新建分组都不会对错位~
    function wrapRowListInit() {
        if (typeof window.rowList_init !== "function") { return; }
        if (window.rowList_init._zseAdjustWrapped) { return; }
        var orig = window.rowList_init;
        origRowListInit = orig;
        function wrappedRowListInit(titleText, isAbleToSelectMulti, bin, addLocation) {
            var beforeLen = (typeof allRowLists !== "undefined" && allRowLists) ? allRowLists.length : 0;
            var ret = orig.apply(this, arguments);
            var list = (typeof allRowLists !== "undefined" && allRowLists)
                ? allRowLists[allRowLists.length - 1] : null;
            if (list && allRowLists.length > beforeLen) {
                list._zseSrcIndex = beforeLen;
                list._zseGroupKey = "src:" + beforeLen;
                list._zseOrigTitle = (list.theTitle && list.theTitle.innerText)
                    ? String(list.theTitle.innerText) : String(titleText == null ? "" : titleText);
                var items = list.items || [];
                for (var i = 0; i < items.length; i++) {
                    var item = items[i];
                    item._zseRef = "src" + beforeLen + "i" + i;
                    item._zseOrigId = item.id;
                    item._zseOrigName = item.name;
                    item._zseOrigX = item.x;
                    item._zseOrigY = item.y;
                    item._zseOrigW = item.width;
                    item._zseOrigH = item.height;
                }
            }
            return ret;
        }
        wrappedRowListInit._zseAdjustWrapped = true;
        window.rowList_init = wrappedRowListInit;
    }

    // ---------- 读取内置立绘的原始结构 ----------
    // 用一个隐藏 iframe 跑立绘 js：把 rowList_init / 选中相关函数换成只记录不画图的桩，
    // 这样既能拿到分组和图层顺序，又不会改动仓库里的立绘 js，也不会干扰当前编辑器~
    function loadBuiltinStructure(actorConfig, actorKey, callback) {
        var info = (typeof decideViewActorByKey !== "undefined" && decideViewActorByKey[actorKey]) || {};
        var scriptPath = "";
        if (actorConfig && actorConfig.structureScript) { scriptPath = actorConfig.structureScript; }
        else if (info.jsPath) { scriptPath = info.jsPath; }
        if (!scriptPath) { callback(null, "找不到这个立绘的结构脚本"); return; }

        var frame = document.createElement("iframe");
        frame.style.cssText = "position:absolute;left:-9999px;top:0;width:0;height:0;border:0;visibility:hidden;";
        frame.setAttribute("aria-hidden", "true");
        frame.setAttribute("tabindex", "-1");
        document.body.appendChild(frame);

        var doc = frame.contentDocument || (frame.contentWindow && frame.contentWindow.document);
        if (!doc) {
            if (frame.parentNode) { frame.parentNode.removeChild(frame); }
            callback(null, "无法创建结构读取环境");
            return;
        }
        doc.open();
        doc.write('<!DOCTYPE html><html><head><meta charset="utf-8"></head><body></body></html>');
        doc.close();
        var win = frame.contentWindow;
        var capturedLists = [];
        var dummyStyle = function () {
            return {
                setProperty: function () { },
                removeProperty: function () { },
                backgroundColor: "",
                color: ""
            };
        };
        function makeDummy() {
            return {
                click: function () { },
                style: dummyStyle(),
                classList: { add: function () { }, remove: function () { }, toggle: function () { } },
                addEventListener: function () { },
                setAttribute: function () { },
                appendChild: function () { },
                querySelector: function () { return null; },
                innerText: "",
                innerHTML: ""
            };
        }
        win.allRowLists = [];
        win.actorHooks = {};
        win.showDialog = function () { };
        win.tip = function () { };
        win.render = function () { };
        win.preloadItem = function () { return Promise.resolve(null); };
        win.isAbleToUse = function () { };
        win.getItemStateByID = function (id) {
            for (var i = 0; i < win.allRowLists.length; i++) {
                var items = win.allRowLists[i].items || [];
                for (var j = 0; j < items.length; j++) {
                    if (items[j].id == id) { return !!items[j].isSelected; }
                }
            }
            return false;
        };
        win.getListSelectStateByID = function (title) {
            for (var i = 0; i < win.allRowLists.length; i++) {
                var list = win.allRowLists[i];
                if (list.id != title) { continue; }
                for (var j = 0; j < list.items.length; j++) {
                    if (list.items[j].isSelected) { return list.items[j]; }
                }
            }
            return null;
        };
        win.selectItemByID = function (id, isSelect) {
            var select = isSelect !== false;
            for (var i = 0; i < win.allRowLists.length; i++) {
                var items = win.allRowLists[i].items || [];
                for (var j = 0; j < items.length; j++) {
                    if (items[j].id == id) { items[j].isSelected = select; }
                }
            }
        };
        win.changeTheRowListState = function () { };
        win.clearTheRowListState = function (title) {
            for (var i = 0; i < win.allRowLists.length; i++) {
                var list = win.allRowLists[i];
                if (list.id != title) { continue; }
                for (var j = 0; j < list.items.length; j++) { list.items[j].isSelected = false; }
            }
        };
        win.rowList_init = function (titleText, isAbleToSelectMulti, bin, addLocation) {
            var title = String(titleText == null ? "" : titleText);
            var items = [];
            var arr = Array.isArray(bin) ? bin : [];
            for (var i = 0; i < arr.length; i++) {
                var src = arr[i] || {};
                var item = {
                    img: src.img || "",
                    name: String(src.name == null ? "" : src.name),
                    id: src.id == null ? ("zseItem_" + (items.length + 1)) : String(src.id),
                    psdName: src.psdName || "",
                    x: Number(src.x) || 0,
                    y: Number(src.y) || 0,
                    width: Number(src.width) || 0,
                    height: Number(src.height) || 0,
                    isSelected: false,
                    style: dummyStyle(),
                    querySelector: function () { return null; }
                };
                items.push(item);
            }
            var list = {
                id: title,
                theTitle: { innerText: title, style: {} },
                items: items,
                isAbleToSelectMulti: !!isAbleToSelectMulti,
                multiSelectDefault: !!isAbleToSelectMulti,
                addLocation: addLocation || "#setView",
                style: {},
                _zseOrigTitle: title
            };
            for (var k = 0; k < items.length; k++) { items[k].addTarget = list; }
            win.allRowLists.push(list);
            capturedLists.push(list);
        };
        // 立绘 js 结尾经常有 document.getElementById("xxx").click() 做默认勾选，这里也接住
        var realGetElementById = doc.getElementById ? doc.getElementById.bind(doc) : null;
        doc.getElementById = function (id) {
            for (var i = 0; i < capturedLists.length; i++) {
                var items = capturedLists[i].items || [];
                for (var j = 0; j < items.length; j++) {
                    if (items[j].id == id) {
                        var hit = makeDummy();
                        hit.click = function () { win.selectItemByID(id, true); };
                        return hit;
                    }
                }
            }
            if (realGetElementById) {
                var real = realGetElementById(id);
                if (real) { return real; }
            }
            return makeDummy();
        };
        win.onerror = function () { return true; };

        var finished = false;
        var timer = 0;
        function removeFrame() {
            if (frame.parentNode) { frame.parentNode.removeChild(frame); }
        }
        function finish(errText) {
            if (finished) { return; }
            finished = true;
            if (timer) { clearTimeout(timer); timer = 0; }
            var raw = {
                canvasWidth: Number(win.canvasSizeX) || 0,
                canvasHeight: Number(win.canvasSizeY) || 0,
                actorName: String(win.nowActor || ""),
                painter: String(win.painter || ""),
                groups: [],
                // 立绘脚本自己注册的 actorHooks 源码：互斥逻辑编辑器预填内置规则用~
                hookSource: ""
            };
            var capturedHook = null;
            try {
                if (win.actorHooks) {
                    if (win.nowActor && typeof win.actorHooks[win.nowActor] === "function") {
                        capturedHook = win.actorHooks[win.nowActor];
                    } else {
                        for (var hookKey in win.actorHooks) {
                            if (Object.prototype.hasOwnProperty.call(win.actorHooks, hookKey)
                                && typeof win.actorHooks[hookKey] === "function") {
                                capturedHook = win.actorHooks[hookKey];
                                break;
                            }
                        }
                    }
                }
                if (capturedHook) {
                    raw.hookSource = Function.prototype.toString.call(capturedHook) || "";
                }
            } catch (hookErr) {
                raw.hookSource = "";
            }
            for (var gi = 0; gi < capturedLists.length; gi++) {
                var l = capturedLists[gi];
                var group = {
                    srcIndex: gi,
                    // 运行时的分组 id 和标题是两回事：id 参与所有按 id 查找（互斥规则也用 id），
                    // 标题只负责显示，改名后 id 不会跟着变，所以这里要单独留底~
                    id: String(l.id != null ? l.id : (l._zseOrigTitle || ("分组" + (gi + 1)))),
                    title: l._zseOrigTitle || l.id || ("分组" + (gi + 1)),
                    multiSelect: !!l.multiSelectDefault,
                    items: []
                };
                var srcItems = l.items || [];
                for (var ii = 0; ii < srcItems.length; ii++) {
                    var it = srcItems[ii];
                    group.items.push({
                        ref: "src" + gi + "i" + ii,
                        itemId: it.id,
                        name: it.name,
                        img: it.img,
                        psdName: it.psdName || "",
                        x: it.x, y: it.y,
                        width: it.width, height: it.height,
                        selected: !!it.isSelected
                    });
                }
                raw.groups.push(group);
            }
            if (!raw.groups.length) {
                removeFrame();
                callback(null, errText || "没有读到可用的分组");
                return;
            }
            // 没有自带 actorHooks 的内置立绘（例如向日葵俊达萌）不生成任何默认规则，
            // 互斥逻辑页只放一行说明注释，点选行为交给分组自身的多选设置~
            raw.hasBuiltinHook = !!capturedHook;
            if (!raw.hasBuiltinHook) {
                raw.hookSource = buildBuiltinNoHookComment();
            }
            if (!(raw.canvasWidth > 0)) { raw.canvasWidth = 1082; }
            if (!(raw.canvasHeight > 0)) { raw.canvasHeight = 1650; }
            // 立绘脚本原本的 actorHooks 可能还依赖脚本里的其它小函数，
            // 保留这个隐藏 iframe 当演练沙盒，点元素卡片时直接在沙盒里跑原版规则~
            if (capturedHook) {
                raw._ruleSandbox = { frame: frame, win: win, actorName: raw.actorName };
            } else {
                removeFrame();
            }
            callback(raw, null);
        }

        var script = doc.createElement("script");
        try {
            script.src = new URL(scriptPath, document.baseURI).href;
        } catch (e) {
            script.src = scriptPath;
        }
        script.onload = function () { finish(null); };
        script.onerror = function () { finish("结构脚本加载失败"); };
        timer = setTimeout(function () { finish("结构脚本加载超时"); }, 10000);
        (doc.body || doc.head || doc.documentElement).appendChild(script);
    }

    // 没有自带 actorHooks 的内置立绘：代码区只显示这一行中文注释，不自动生成规则~
    function buildBuiltinNoHookComment() {
        return "// 这个立绘本身没有写互斥规则，点选元素时按分组自身的多选设置处理~";
    }

    // 关掉调整页 / 换一个立绘时，把演练用的隐藏 iframe 一起收掉，别让它在后台占着内存~
    function releaseRuleSandbox(state) {
        if (!state || !state.raw || !state.raw._ruleSandbox) { return; }
        var frame = state.raw._ruleSandbox.frame;
        if (frame && frame.parentNode) { frame.parentNode.removeChild(frame); }
        state.raw._ruleSandbox = null;
    }

    // 外部立绘（平鱼绘等）的图层图片要靠用户导入的 PSD 记录回填，按路径/名称/位置对位
    function normalizeName(text) {
        return String(text || "").replace(/\s+/g, "").toLowerCase();
    }

    function geomKey(obj) {
        return Math.round(Number(obj.x) || 0) + "," + Math.round(Number(obj.y) || 0) + ","
            + Math.round(Number(obj.width) || 0) + "," + Math.round(Number(obj.height) || 0);
    }

    function patchRawImagesFromModel(raw, model) {
        var layers = (model && model.layers) || [];
        if (!layers.length) { return; }
        var byPath = {}, byName = {}, byGeom = {};
        var used = [];
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i] || {};
            used.push(false);
            var pk = normalizeName(L.path);
            if (pk) {
                if (!byPath[pk]) { byPath[pk] = []; }
                byPath[pk].push(i);
            }
            var nk = normalizeName(L.name);
            if (nk) {
                if (!byName[nk]) { byName[nk] = []; }
                byName[nk].push(i);
            }
            var gk = geomKey(L);
            if (!byGeom[gk]) { byGeom[gk] = []; }
            byGeom[gk].push(i);
        }
        function take(pool) {
            if (!pool) { return -1; }
            for (var p = 0; p < pool.length; p++) {
                if (!used[pool[p]]) { return pool[p]; }
            }
            return -1;
        }
        var groups = raw.groups || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var items = groups[gi].items || [];
            for (var ii = 0; ii < items.length; ii++) {
                var item = items[ii];
                var idx = take(byPath[normalizeName(item.psdName)]);
                if (idx < 0) { idx = take(byName[normalizeName(item.name)]); }
                if (idx < 0) { idx = take(byName[normalizeName(item.itemId)]); }
                if (idx < 0) { idx = take(byGeom[geomKey(item)]); }
                if (idx < 0) { continue; }
                used[idx] = true;
                item.img = layers[idx].img || item.img;
            }
        }
    }

    // 当前正在编辑这个立绘时，直接用运行时列表里的图片和实际勾选状态，预览才跟屏幕一致~
    function patchRawFromActiveLists(raw, actorKey) {
        if (typeof nowActorKey === "undefined" || nowActorKey !== actorKey) { return; }
        if (typeof allRowLists === "undefined" || !allRowLists || !allRowLists.length) { return; }
        var byRef = {};
        var groups = raw.groups || [];
        for (var gi = 0; gi < groups.length; gi++) {
            for (var ii = 0; ii < groups[gi].items.length; ii++) {
                byRef[groups[gi].items[ii].ref] = groups[gi].items[ii];
            }
        }
        for (var li = 0; li < allRowLists.length; li++) {
            var list = allRowLists[li];
            var items = (list && list.items) || [];
            for (var j = 0; j < items.length; j++) {
                var live = items[j];
                var ref = live && live._zseRef;
                var rawItem = ref && byRef[ref];
                if (!rawItem) { continue; }
                if (live.img) { rawItem.img = live.img; }
                if (typeof live._zseOrigX === "number") { rawItem.x = live._zseOrigX; }
                if (typeof live._zseOrigY === "number") { rawItem.y = live._zseOrigY; }
                // 预览要用没缩放过的原始尺寸，缩放交给调整页自己按条目里的 scale 算~
                if (typeof live._zseOrigW === "number") { rawItem.width = live._zseOrigW; }
                else if (live.width) { rawItem.width = live.width; }
                if (typeof live._zseOrigH === "number") { rawItem.height = live._zseOrigH; }
                else if (live.height) { rawItem.height = live.height; }
                if (live._zseOrigName) { rawItem.name = live._zseOrigName; }
                if (live._zseOrigId) { rawItem.itemId = live._zseOrigId; }
                rawItem.selected = !!live.isSelected;
            }
        }
    }

    // ---------- 调整页状态转换 ----------
    // 老规则：分组 id 以「嘴巴 / 嘴 / 口」开头就当成嘴部分组，用于默认点亮嘴部标记~
    function isDefaultMouthGroupId(id) {
        var text = String(id == null ? "" : id);
        return text.indexOf("嘴巴") === 0 || text.indexOf("嘴") === 0 || text.indexOf("口") === 0;
    }

    // 老规则和 rowList.js 里的 rowList_isEyeId 保持一致：眼睛 / Eye 开头的分组默认当成眼睛分组~
    function isDefaultEyeGroupId(id) {
        var text = String(id == null ? "" : id);
        if (!text) { return false; }
        if (text.indexOf("眼睛") !== 0 && text.indexOf("Eye") !== 0) { return false; }
        if (text.indexOf("眶") >= 0 || text.indexOf("特效") >= 0 || text.indexOf("配件") >= 0 || text.indexOf("闭合") >= 0) { return false; }
        return true;
    }

    function getGroupMarkId(group) {
        if (!group) { return ""; }
        if (group.id != null && String(group.id) !== "") { return String(group.id); }
        return String(group.name == null ? "" : group.name);
    }

    // 嘴部分组可以标记多组（同一立绘有抬头 / 不抬头两套嘴时各标一组，渲染时按当前状态二选一）：
    // 已保存过标记就按保存值；没保存过（老记录 / 首次打开）就按老 id 前缀推断所有匹配的分组，
    // 和眼睛分组的兜底规则保持一致的说~
    function finalizeMouthMarks(groups, hasSavedMouth) {
        for (var i = 0; i < groups.length; i++) {
            var g = groups[i];
            if (!g) { continue; }
            g.mouth = hasSavedMouth ? !!g.mouth : isDefaultMouthGroupId(getGroupMarkId(g));
        }
    }

    // 眼睛分组可以标记多组（左右眼分开的立绘各标一组），闭眼元素放在所有眼睛分组的公共列表里，可以跨组挑；
    // 没保存过眼睛标记的老记录就按老规则自动点亮所有匹配的分组，顺手保住旧的闭眼列表和单值标记~
    function finalizeEyeMarks(groups, hasSavedEye) {
        var gi, g, items, ii;
        for (gi = 0; gi < groups.length; gi++) {
            g = groups[gi];
            if (!g) { continue; }
            g.eye = hasSavedEye ? !!g.eye : isDefaultEyeGroupId(getGroupMarkId(g));
        }
        for (gi = 0; gi < groups.length; gi++) {
            g = groups[gi];
            if (!g) { continue; }
            items = g.items || [];
            if (!g.eye) {
                // 取消眼睛标记时把整组闭眼列表一起清掉，免得下次点亮还留着旧选择~
                g.closedEyes = [];
                rowList_syncClosedEyeFlags(items, []);
                continue;
            }
            // 只留还在这组里的元素并去重，顺序保持用户选定的顺序（搬元素后残留的顺手清掉）~
            var valid = [];
            var ordered = Array.isArray(g.closedEyes) ? g.closedEyes : [];
            for (ii = 0; ii < ordered.length; ii++) {
                var it = ordered[ii];
                if (it && items.indexOf(it) >= 0 && valid.indexOf(it) < 0) { valid.push(it); }
            }
            g.closedEyes = valid;
            rowList_syncClosedEyeFlags(items, valid);
        }
    }

    function indexRawItems(raw) {
        var map = {};
        var groups = (raw && raw.groups) || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var items = groups[gi].items || [];
            for (var ii = 0; ii < items.length; ii++) {
                map[items[ii].ref] = { item: items[ii], groupIndex: gi, groupTitle: groups[gi].title };
            }
        }
        return map;
    }

    function buildCustomGroups(record) {
        var cfg = window.zseCustomSprite.getRecordConfig(record, true);
        var groups = [];
        var list = (cfg && cfg.groups) || [];
        var hasSavedMouth = false;
        var hasSavedEye = false;
        for (var mi = 0; mi < list.length; mi++) {
            if (list[mi] && typeof list[mi].mouth === "boolean") { hasSavedMouth = true; }
            if (list[mi] && typeof list[mi].eye === "boolean") { hasSavedEye = true; }
            if (hasSavedMouth && hasSavedEye) { break; }
        }
        for (var gi = 0; gi < list.length; gi++) {
            var src = list[gi] || {};
            var group = {
                // 和运行时 rowList_init 包装器打的 _zseGroupKey 对齐，嘴部映射按这个 key 分桶~
                key: "src:" + gi,
                srcIndex: null,
                id: src.name || "未命名分组",
                name: src.name || "未命名分组",
                //旧配置没有 multiSelect 字段时按可多选处理~
                multiSelect: src.multiSelect !== false,
                mouth: hasSavedMouth ? !!src.mouth : false,
                eye: hasSavedEye ? !!src.eye : false,
                closedEyes: [],
                items: []
            };
            var items = src.items || [];
            for (var ii = 0; ii < items.length; ii++) {
                var it = items[ii] || {};
                var idx = Number(it.layerIndex);
                if (!isFinite(idx)) { continue; }
                // 演练勾选状态按 PSD 里图层默认可见性起步，和自定义立绘加载时一致~
                var layer = (record && record.layers) ? record.layers[idx] : null;
                var layerPicked = layer ? (layer.visible !== undefined ? !!layer.visible : !layer.hidden) : false;
                group.items.push({
                    layerIndex: idx,
                    name: String(it.name == null ? "" : it.name),
                    dx: Number(it.dx) || 0,
                    dy: Number(it.dy) || 0,
                    scale: normalizeItemScale(it.scale),
                    opacity: normalizeItemOpacity(it.opacity),
                    flipX: normalizeItemFlipX(it.flipX),
                    rotation: normalizeItemRotation(it.rotation),
                    closedEye: hasSavedEye ? !!it.closedEye : false,
                    _simPicked: layerPicked
                });
            }
            // 闭眼元素按配置里的顺序还原；旧配置只有元素上的 closedEye 布尔，按元素顺序当成一项~
            group.closedEyes = rowList_readClosedEyes(group.items, src.closedEyes);
            rowList_syncClosedEyeFlags(group.items, group.closedEyes);
            groups.push(group);
        }
        finalizeMouthMarks(groups, hasSavedMouth);
        finalizeEyeMarks(groups, hasSavedEye);
        return {
            groups: groups,
            rootClosedEyes: (cfg && Array.isArray(cfg.closedEyes)) ? cfg.closedEyes : undefined
        };
    }

    function savedSrcIndexOfGroup(sg) {
        if (typeof sg.srcIndex === "number" && isFinite(sg.srcIndex)) { return sg.srcIndex; }
        var key = String(sg.key || "");
        var m = /^src:(\d+)$/.exec(key);
        return m ? Number(m[1]) : null;
    }

    function buildBuiltinGroups(raw, saved) {
        var rawMap = indexRawItems(raw);
        var groups = [];
        var usedRefs = {};
        var savedGroups = (saved && saved.groups) ? saved.groups : [];
        // 用户删掉过的原始图层记在 removedRefs 里，补回新增图层时要把它们跳过，不然删了又冒出来~
        var removedRefs = {};
        if (saved && saved.removedRefs && saved.removedRefs.length) {
            for (var rr = 0; rr < saved.removedRefs.length; rr++) {
                removedRefs[String(saved.removedRefs[rr])] = true;
            }
        }
        var hasSavedMouth = false;
        var hasSavedEye = false;
        for (var mg = 0; mg < savedGroups.length; mg++) {
            if (savedGroups[mg] && typeof savedGroups[mg].mouth === "boolean") { hasSavedMouth = true; }
            if (savedGroups[mg] && typeof savedGroups[mg].eye === "boolean") { hasSavedEye = true; }
            if (hasSavedMouth && hasSavedEye) { break; }
        }

        function makeEntry(rawEntry, savedItem) {
            var rawItem = rawEntry.item;
            return {
                ref: rawItem.ref,
                itemId: rawItem.itemId,
                name: (savedItem && String(savedItem.name == null ? "" : savedItem.name).trim())
                    ? String(savedItem.name) : rawItem.name,
                dx: savedItem ? (Number(savedItem.dx) || 0) : 0,
                dy: savedItem ? (Number(savedItem.dy) || 0) : 0,
                // 没有本机调整记录时要把 undefined 传给归一化函数，不能传 null（Number(null) 会变成 0，透明度就全透明了）~
                scale: normalizeItemScale(savedItem ? savedItem.scale : undefined),
                opacity: normalizeItemOpacity(savedItem ? savedItem.opacity : undefined),
                flipX: normalizeItemFlipX(savedItem ? savedItem.flipX : undefined),
                rotation: normalizeItemRotation(savedItem ? savedItem.rotation : undefined),
                closedEye: hasSavedEye ? !!(savedItem && savedItem.closedEye) : false,
                // 演练勾选：内置立绘按结构脚本里默认勾选的状态起步~
                _simPicked: !!rawItem.selected
            };
        }

        for (var gi = 0; gi < savedGroups.length; gi++) {
            var sg = savedGroups[gi] || {};
            var srcIndex = savedSrcIndexOfGroup(sg);
            var rawGroup = (srcIndex != null && raw.groups[srcIndex]) ? raw.groups[srcIndex] : null;
            var group = {
                key: sg.key ? String(sg.key) : (srcIndex != null ? ("src:" + srcIndex) : ("new:legacy:" + gi)),
                srcIndex: srcIndex,
                id: rawGroup ? String(rawGroup.id != null ? rawGroup.id : (rawGroup.title || "")) : "",
                name: sg.name ? String(sg.name) : (rawGroup ? rawGroup.title : "未命名分组"),
                multiSelect: sg.multiSelect !== undefined ? !!sg.multiSelect : (rawGroup ? rawGroup.multiSelect : true),
                mouth: hasSavedMouth ? !!sg.mouth : false,
                eye: hasSavedEye ? !!sg.eye : false,
                closedEyes: [],
                items: []
            };
            var savedItems = sg.items || [];
            for (var ii = 0; ii < savedItems.length; ii++) {
                var si = savedItems[ii] || {};
                // 插入的本机素材不在原始结构里，按保存时的数据现场还原成元素~
                if (si.inserted && si.img) {
                    var insRef = si.ref ? String(si.ref) : ("ins:legacy:" + gi + ":" + ii);
                    if (usedRefs[insRef]) { continue; }
                    usedRefs[insRef] = true;
                    group.items.push({
                        ref: insRef,
                        itemId: si.itemId || insRef,
                        name: String(si.name == null ? "" : si.name) || "素材",
                        dx: Number(si.dx) || 0,
                        dy: Number(si.dy) || 0,
                        scale: normalizeItemScale(si.scale),
                        opacity: normalizeItemOpacity(si.opacity),
                        flipX: normalizeItemFlipX(si.flipX),
                        rotation: normalizeItemRotation(si.rotation),
                        closedEye: hasSavedEye ? !!si.closedEye : false,
                        inserted: true,
                        img: String(si.img),
                        x: Number(si.x) || 0,
                        y: Number(si.y) || 0,
                        width: Number(si.width) || 0,
                        height: Number(si.height) || 0,
                        // 插入素材在运行时默认不选中，演练也从没勾选开始~
                        _simPicked: false
                    });
                    continue;
                }
                var entry = rawMap[si.ref];
                if (!entry || usedRefs[si.ref]) { continue; }
                usedRefs[si.ref] = true;
                group.items.push(makeEntry(entry, si));
            }
            // 闭眼元素按保存的顺序还原；老记录没有 closedEyes 字段时退回元素上的 closedEye 单值标记~
            group.closedEyes = rowList_readClosedEyes(group.items, sg.closedEyes);
            rowList_syncClosedEyeFlags(group.items, group.closedEyes);
            groups.push(group);
        }

        // js 后来新增了图层的话，旧配置里没有的图层补回它原来的分组，不丢项~
        var rawGroups = raw.groups || [];
        for (var rgi = 0; rgi < rawGroups.length; rgi++) {
            var rg = rawGroups[rgi];
            var target = null;
            for (var g = 0; g < groups.length; g++) {
                if (groups[g].srcIndex === rgi) { target = groups[g]; break; }
            }
            var rItems = rg.items || [];
            for (var ri = 0; ri < rItems.length; ri++) {
                var ref = rItems[ri].ref;
                if (usedRefs[ref] || removedRefs[ref]) { continue; }
                if (!target) {
                    target = {
                        key: "src:" + rgi,
                        srcIndex: rgi,
                        id: String(rg.id != null ? rg.id : (rg.title || "")),
                        name: rg.title || "未命名分组",
                        multiSelect: !!rg.multiSelect,
                        mouth: false,
                        eye: false,
                        closedEyes: [],
                        items: []
                    };
                    groups.push(target);
                }
                usedRefs[ref] = true;
                target.items.push(makeEntry(rawMap[ref], null));
            }
        }
        if (!groups.length) {
            for (var i = 0; i < rawGroups.length; i++) {
                var rawG = rawGroups[i];
                var fallback = {
                    key: "src:" + i,
                    srcIndex: i,
                    id: String(rawG.id != null ? rawG.id : (rawG.title || "")),
                    name: rawG.title || "未命名分组",
                    multiSelect: !!rawG.multiSelect,
                    mouth: false,
                    eye: false,
                    closedEyes: [],
                    items: []
                };
                for (var j = 0; j < rawG.items.length; j++) {
                    if (removedRefs[rawG.items[j].ref]) { continue; }
                    fallback.items.push(makeEntry(rawMap[rawG.items[j].ref], null));
                }
                groups.push(fallback);
            }
        }
        finalizeMouthMarks(groups, hasSavedMouth);
        finalizeEyeMarks(groups, hasSavedEye);
        return {
            groups: groups,
            rootClosedEyes: (saved && Array.isArray(saved.closedEyes)) ? saved.closedEyes : undefined
        };
    }

    function pickInitialSelection(groups) {
        for (var gi = 0; gi < groups.length; gi++) {
            if (groups[gi].items && groups[gi].items.length) {
                return { group: groups[gi], item: groups[gi].items[0] };
            }
        }
        return null;
    }

    // 把所有已标记眼睛分组里的元素汇总成一份：闭眼元素现在跨组共用一条顺序，不再限制在本分组里~
    function getAllEyeGroupItems() {
        var out = [];
        var groups = (adjustState && adjustState.groups) || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            if (!g || !g.eye) { continue; }
            var items = g.items || [];
            for (var ii = 0; ii < items.length; ii++) {
                if (items[ii] && out.indexOf(items[ii]) < 0) { out.push(items[ii]); }
            }
        }
        return out;
    }

    // 调整页里的闭眼元素统一列表：过滤掉已经不在眼睛分组里的元素，并把每组的 group.closedEyes 和
    // 元素上的 closedEye 单值字段同步好（老版本 / 旧记录也还能认出来）~
    function syncClosedEyesState() {
        if (!adjustState) { return []; }
        if (!Array.isArray(adjustState.closedEyes)) { adjustState.closedEyes = []; }
        var eyeItems = getAllEyeGroupItems();
        var valid = [];
        for (var i = 0; i < adjustState.closedEyes.length; i++) {
            var it = adjustState.closedEyes[i];
            if (it && eyeItems.indexOf(it) >= 0 && valid.indexOf(it) < 0) { valid.push(it); }
        }
        adjustState.closedEyes = valid;
        var groups = adjustState.groups || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            if (!g) { continue; }
            var items = g.items || [];
            if (!g.eye) {
                g.closedEyes = [];
                rowList_syncClosedEyeFlags(items, []);
                continue;
            }
            g.closedEyes = valid.filter(function (eyeIt) { return items.indexOf(eyeIt) >= 0; });
            rowList_syncClosedEyeFlags(items, g.closedEyes);
        }
        return valid;
    }

    // 打开调整页时还原闭眼顺序：新记录优先认根部的统一 closedEyes 顺序，
    // 老记录没有根部字段就把各眼睛分组自己的闭眼列表按分组顺序拼起来~
    function collectInitialClosedEyes(groups, rootOrder) {
        var eyeItems = [];
        var gi, ii;
        for (gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            if (!g || !g.eye) { continue; }
            var items = g.items || [];
            for (ii = 0; ii < items.length; ii++) {
                if (items[ii] && eyeItems.indexOf(items[ii]) < 0) { eyeItems.push(items[ii]); }
            }
        }
        var result = [];
        if (Array.isArray(rootOrder)) {
            result = rowList_readClosedEyes(eyeItems, rootOrder);
        } else {
            for (gi = 0; gi < groups.length; gi++) {
                var og = groups[gi];
                if (!og || !og.eye) { continue; }
                var local = Array.isArray(og.closedEyes) ? og.closedEyes : [];
                for (ii = 0; ii < local.length; ii++) {
                    var it = local[ii];
                    if (it && eyeItems.indexOf(it) >= 0 && result.indexOf(it) < 0) { result.push(it); }
                }
            }
        }
        return result;
    }

    function makeNewGroupKey() {
        newGroupSeed++;
        return "new:" + Date.now().toString(36) + ":" + newGroupSeed;
    }

    // ---------- 调整页 DOM ----------
    function byId(id) {
        return document.getElementById(id);
    }

    function ensureAdjustPage() {
        if (byId("zseSpriteAdjust")) { return; }
        var bg = document.createElement("div");
        bg.id = "zseSpriteAdjust_backGround";
        bg.className = "decideViewBackdrop";
        var view = document.createElement("div");
        view.id = "zseSpriteAdjust";
        view.className = "decideViewSheet";
        view.setAttribute("role", "dialog");
        view.setAttribute("aria-modal", "true");
        view.innerHTML =
            '<div class="zseAdjustHeader">' +
                '<div class="zseAdjustTitleRow">' +
                    '<p class="zseAdjustTitle">立绘调整</p>' +
                    '<button type="button" class="lipHelpButton" id="zseAdjustHelpMain" aria-label="立绘调整说明">?</button>' +
                    '<span class="zseAdjustSpriteName" id="zseAdjustSpriteName"></span>' +
                '</div>' +
                '<div class="zseAdjustHeaderActions">' +
                    '<button type="button" class="zseAdjustBtn" id="zseAdjustCancel">取消</button>' +
                    '<button type="button" class="zseAdjustBtn isPrimary" id="zseAdjustApply">应用</button>' +
                '</div>' +
            '</div>' +
            // 标签栏：分组与图层（原立绘调整）/ 互斥逻辑（用户自己写互斥规则）~
            '<div class="zseAdjustTabs" id="zseAdjustTabs" role="tablist">' +
                '<button type="button" class="zseAdjustTab isActive" id="zseAdjustTabGroups" role="tab" aria-selected="true">分组与图层</button>' +
                '<button type="button" class="zseAdjustTab" id="zseAdjustTabMutex" role="tab" aria-selected="false">互斥逻辑</button>' +
                '<button type="button" class="zseAdjustTab" id="zseAdjustTabPreview" role="tab" aria-selected="false">预览</button>' +
            '</div>' +
            '<div class="zseAdjustMain">' +
                '<div class="zseAdjustPreviewPane" id="zseAdjustPreviewPane">' +
                    '<canvas id="zseSpriteAdjustPreview" class="zseAdjustPreviewCanvas"></canvas>' +
                '</div>' +
                '<div class="zseAdjustPanel" id="zseAdjustPanel">' +
                    '<div class="zseAdjustToolbar">' +
                        '<button type="button" class="zseAdjustNewGroupBtn" id="zseAdjustNewGroup">' +
                            ICO.plus + '<span>新建分组</span>' +
                        '</button>' +
                        '<button type="button" class="zseAdjustNewGroupBtn" id="zseAdjustInsertAssets">' +
                            ICO.image + '<span>插入素材</span>' +
                        '</button>' +
                        '<button type="button" class="lipHelpButton" id="zseAdjustHelpInsert" aria-label="插入素材说明">?</button>' +
                        // 闭眼元素入口整页只留这一个，放在「插入素材」右边，有眼睛分组时才显示~
                        '<button type="button" class="zseAdjustNewGroupBtn" id="zseAdjustClosedEyes" style="display:none;" title="选择闭眼元素" aria-label="选择闭眼元素">' +
                            ICO.eye + '<span>闭眼元素</span>' +
                        '</button>' +
                        // 元音嘴部帧入口紧跟在闭眼元素后面，点开是 rowList 风格的选嘴弹窗~
                        '<button type="button" class="zseAdjustNewGroupBtn" id="zseAdjustMouthMap" title="元音嘴部帧" aria-label="元音嘴部帧">' +
                            ICO.mouth + '<span>元音嘴部帧</span>' +
                        '</button>' +
                    '</div>' +
                    '<div class="zseAdjustGroups" id="zseAdjustGroups"></div>' +
                    '<div class="zseAdjustInspector" id="zseAdjustInspector">' +
                        '<div class="zseAdjustInspectorHead">' +
                            '<div class="zseAdjustInspectorTitle">' +
                                '<p>元素调节</p>' +
                                '<button type="button" class="lipHelpButton" id="zseAdjustHelpOffset" aria-label="元素调节说明">?</button>' +
                            '</div>' +
                            '<p class="zseAdjustSelectedName" id="zseAdjustSelectedName">未选择元素</p>' +
                            '<button type="button" class="zseAdjustBtn" id="zseAdjustOffsetReset">重置</button>' +
                            '<button type="button" class="zseAdjustBtn" id="zseAdjustInspectorClose" aria-label="关闭元素调节">关闭</button>' +
                        '</div>' +
                        '<div class="zseAdjustOffsetRow">' +
                            '<span class="zseAdjustOffsetLabel">X</span>' +
                            '<input type="range" id="zseAdjustOffsetX" min="-1000" max="1000" step="1" value="0" />' +
                            '<span class="zseAdjustOffsetValue" id="zseAdjustOffsetXText">0px</span>' +
                        '</div>' +
                        '<div class="zseAdjustOffsetRow">' +
                            '<span class="zseAdjustOffsetLabel">Y</span>' +
                            '<input type="range" id="zseAdjustOffsetY" min="-1000" max="1000" step="1" value="0" />' +
                            '<span class="zseAdjustOffsetValue" id="zseAdjustOffsetYText">0px</span>' +
                        '</div>' +
                        '<div class="zseAdjustOffsetRow">' +
                            '<span class="zseAdjustOffsetLabel">缩放</span>' +
                            '<input type="range" id="zseAdjustScale" min="10" max="300" step="1" value="100" />' +
                            '<span class="zseAdjustOffsetValue" id="zseAdjustScaleText">100%</span>' +
                        '</div>' +
                        '<div class="zseAdjustOffsetRow">' +
                            '<span class="zseAdjustOffsetLabel">透明度</span>' +
                            '<input type="range" id="zseAdjustOpacity" min="0" max="100" step="1" value="100" />' +
                            '<span class="zseAdjustOffsetValue" id="zseAdjustOpacityText">100%</span>' +
                        '</div>' +
                        '<div class="zseAdjustOffsetRow">' +
                            '<span class="zseAdjustOffsetLabel">旋转</span>' +
                            '<input type="range" id="zseAdjustRotation" min="-180" max="180" step="1" value="0" />' +
                            '<span class="zseAdjustOffsetValue" id="zseAdjustRotationText">0°</span>' +
                        '</div>' +
                        '<div class="zseAdjustOffsetRow zseAdjustFlipRow">' +
                            '<span class="zseAdjustOffsetLabel">翻转</span>' +
                            '<button type="button" class="zseAdjustBtn zseAdjustFlipBtn" id="zseAdjustFlipX" aria-pressed="false">水平翻转</button>' +
                            '<span class="zseAdjustOffsetValue" id="zseAdjustFlipXText">未翻转</span>' +
                        '</div>' +
                    '</div>' +
                '</div>' +
                // 互斥逻辑面板：具体界面由 zse-mutex-editor.js 负责填进来，这里只留个容器~
                '<div id="zseMutexPanel" style="display:none;"></div>' +
                // 预览面板：直接嵌入主界面的立绘编辑页（独立 iframe 避免全局 id / 单例状态冲突）
                '<div id="zsePreviewPanel" class="zsePreviewPanel" style="display:none;">' +
                    '<iframe id="zsePreviewFrame" class="zsePreviewFrame" title="立绘预览"></iframe>' +
                '</div>' +
            '</div>';
        document.body.appendChild(bg);
        document.body.appendChild(view);

        byId("zseAdjustTabGroups").addEventListener("click", function () { setAdjustTab("groups"); });
        byId("zseAdjustTabPreview").addEventListener("click", function () { setAdjustTab("preview"); });
        byId("zseAdjustTabMutex").addEventListener("click", function () { setAdjustTab("mutex"); });
        byId("zseAdjustHelpMain").addEventListener("click", function () { showAdjustHelp("main"); });
        byId("zseAdjustHelpOffset").addEventListener("click", function () { showAdjustHelp("offset"); });
        byId("zseAdjustHelpInsert").addEventListener("click", function () { showAdjustHelp("insert"); });
        byId("zseAdjustCancel").addEventListener("click", function () { cancelAdjustPage(); });
        byId("zseAdjustApply").addEventListener("click", function () { applyAdjustPage(); });
        byId("zseAdjustNewGroup").addEventListener("click", function () { addNewGroup(); });
        byId("zseAdjustInsertAssets").addEventListener("click", function () { openInsertAssetPicker(); });
        byId("zseAdjustClosedEyes").addEventListener("click", function () { openClosedEyeDialog(null); });
        byId("zseAdjustMouthMap").addEventListener("click", function () {
            if (typeof window.lipOpenMouthMapDialog !== "function") {
                showDialog("提示", "元音嘴部帧功能没有加载，请检查 lipSync.js 是否存在的说~");
                return;
            }
            window.lipOpenMouthMapDialog(getMouthMapContext());
        });
        var previewCanvasEl = byId("zseSpriteAdjustPreview");
        if (previewCanvasEl) {
            bindPreviewCanvasInteractions(previewCanvasEl);
        }
        ensureInsertAssetInput();
        byId("zseAdjustOffsetReset").addEventListener("click", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            sel.item.dx = 0;
            sel.item.dy = 0;
            sel.item.scale = 1;
            sel.item.opacity = 1;
            sel.item.flipX = false;
            sel.item.rotation = 0;
            syncInspector();
            schedulePreviewDraw();
        });
        // 关闭调节面板：和再点一次「调节」一样，收起面板并取消当前那套选中项的聚焦高亮~
        byId("zseAdjustInspectorClose").addEventListener("click", function () {
            if (!adjustState) { return; }
            if (adjustState.activeSelection === "preview") {
                adjustState.previewSelected = null;
            } else {
                adjustState.selected = null;
            }
            adjustState.inspectorOpen = false;
            syncInspector();
            schedulePreviewDraw();
        });
        byId("zseAdjustOffsetX").addEventListener("input", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            var limits = getAdjustOffsetLimits();
            sel.item.dx = clampOffsetValue(this.value, limits.x);
            this.value = sel.item.dx;
            byId("zseAdjustOffsetXText").textContent = formatOffset(sel.item.dx);
            schedulePreviewDraw();
        });
        byId("zseAdjustOffsetY").addEventListener("input", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            var limits = getAdjustOffsetLimits();
            sel.item.dy = clampOffsetValue(this.value, limits.y);
            this.value = sel.item.dy;
            byId("zseAdjustOffsetYText").textContent = formatOffset(sel.item.dy);
            schedulePreviewDraw();
        });
        byId("zseAdjustScale").addEventListener("input", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            sel.item.scale = normalizeItemScale(Number(this.value) / 100);
            byId("zseAdjustScaleText").textContent = formatPercent(sel.item.scale);
            schedulePreviewDraw();
        });
        byId("zseAdjustOpacity").addEventListener("input", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            sel.item.opacity = normalizeItemOpacity(Number(this.value) / 100);
            byId("zseAdjustOpacityText").textContent = formatPercent(sel.item.opacity);
            schedulePreviewDraw();
        });
        byId("zseAdjustRotation").addEventListener("input", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            sel.item.rotation = normalizeItemRotation(Number(this.value) || 0);
            byId("zseAdjustRotationText").textContent = formatRotation(sel.item.rotation);
            schedulePreviewDraw();
        });
        byId("zseAdjustFlipX").addEventListener("click", function () {
            var sel = getActiveAdjustSelection();
            if (!sel || !sel.item) { return; }
            sel.item.flipX = !normalizeItemFlipX(sel.item.flipX);
            syncInspector();
            schedulePreviewDraw();
        });
        // 分组头部工具条是平铺三个开关还是收进「更多」按钮，不写死断点数字，
        // 每次容器尺寸或文案长度变了都按真实布局重新量一遍的说~
        var groupsBox = byId("zseAdjustGroups");
        if (groupsBox && typeof MutationObserver !== "undefined") {
            var groupHeaderObserver = new MutationObserver(function () { scheduleGroupHeaderLayout(); });
            groupHeaderObserver.observe(groupsBox, { childList: true, subtree: true, characterData: true });
        }
        if (groupsBox && typeof ResizeObserver !== "undefined") {
            var groupHeaderResizeObserver = new ResizeObserver(function () { scheduleGroupHeaderLayout(); });
            groupHeaderResizeObserver.observe(groupsBox);
        }
        window.addEventListener("resize", scheduleGroupHeaderLayout);
        window.addEventListener("orientationchange", scheduleGroupHeaderLayout);
    }

    // X / Y 偏移上限按当前画布宽高动态放宽：各轴取对应边长的 3 倍，
    // 同时至少保留原来 ±1000px 的余量，大分辨率立绘也能把元素拖出画板~
    function getAdjustOffsetLimits() {
        var size = getAdjustCanvasSize();
        var width = Math.max(0, Number(size && size.width) || 0);
        var height = Math.max(0, Number(size && size.height) || 0);
        return {
            x: Math.max(1000, Math.ceil(width * 3)),
            y: Math.max(1000, Math.ceil(height * 3))
        };
    }

    function clampOffsetValue(value, limit) {
        var n = Number(value);
        if (!isFinite(n)) { return 0; }
        n = Math.round(n);
        if (n < -limit) { return -limit; }
        if (n > limit) { return limit; }
        return n;
    }

    function applyOffsetLimitsToInputs(x, y) {
        var limits = getAdjustOffsetLimits();
        if (x) { x.min = String(-limits.x); x.max = String(limits.x); }
        if (y) { y.min = String(-limits.y); y.max = String(limits.y); }
        return limits;
    }

    function formatOffset(value) {
        var n = Number(value);
        if (!isFinite(n)) { n = 0; }
        n = Math.round(n);
        if (n === 0) { n = 0; }
        return n + "px";
    }

    // 拖动画板时只刷新 X / Y 两个控件的数值，不用整块面板都重排一遍~
    function updateInspectorOffsetFields(item) {
        var x = byId("zseAdjustOffsetX");
        var y = byId("zseAdjustOffsetY");
        var xText = byId("zseAdjustOffsetXText");
        var yText = byId("zseAdjustOffsetYText");
        if (!item) { return; }
        var limits = applyOffsetLimitsToInputs(x, y);
        item.dx = clampOffsetValue(item.dx, limits.x);
        item.dy = clampOffsetValue(item.dy, limits.y);
        if (x) { x.value = item.dx; }
        if (y) { y.value = item.dy; }
        if (xText) { xText.textContent = formatOffset(item.dx); }
        if (yText) { yText.textContent = formatOffset(item.dy); }
    }

    function formatPercent(value) {
        return Math.round((Number(value) || 0) * 100) + "%";
    }

    // 缩放限制在 10% ~ 300%，没填或非法值按 100% 处理~
    function normalizeItemScale(value) {
        var n = Number(value);
        if (!isFinite(n) || n <= 0) { return 1; }
        if (n < 0.1) { return 0.1; }
        if (n > 3) { return 3; }
        return n;
    }

    // 透明度用 0 ~ 1 存，默认完全不透明~
    function normalizeItemOpacity(value) {
        var n = Number(value);
        if (!isFinite(n)) { return 1; }
        if (n < 0) { return 0; }
        if (n > 1) { return 1; }
        return n;
    }

    // 水平翻转存成布尔值，老配置没有这个字段就按没翻转算~
    function normalizeItemFlipX(value) {
        return value === true || value === 1 || value === "1" || value === "true";
    }

    // 旋转角度统一到 -180 ~ 180 度~
    function normalizeItemRotation(value) {
        var n = Number(value);
        if (!isFinite(n)) { return 0; }
        n = n % 360;
        if (n > 180) { n -= 360; }
        if (n < -180) { n += 360; }
        return n;
    }

    function formatRotation(value) {
        return Math.round(normalizeItemRotation(value)) + "°";
    }

    function showAdjustHelp(kind) {
        if (kind === "offset") {
            showDialog("元素调节",
                "点元素卡片是切换这个元素的显示 / 隐藏：开了「多选」的分组可以同时显示多个，没开多选的分组点另一个元素时会先关掉同组原来的显示，只留一个；画板上只绘制显示着的元素~\n"
                + "点卡片上的「调节」按钮才会单选聚焦到该元素，下方显示它的位置调节面板，画板用主题色虚线框标出聚焦元素；调节一个当前未显示的元素时会顺手把它显示出来；再点一次同一个「调节」按钮或点面板右上角的「关闭」按钮会取消聚焦并收起面板~\n"
                + "拖动 X / Y 滑条可以调整当前元素相对原始位置的偏移量，允许把元素移出画板，范围会按当前画布尺寸自动放宽；也可以直接在画板上按住显示着的元素拖动，X / Y 会实时同步到面板里，松手后修改照常跟着「应用」保存~\n"
                + "点画板里显示着的元素只会聚焦它，不会把元素隐藏掉；显示 / 隐藏请在下面的元素卡片上切换~\n"
                + "「缩放」滑条可以在 10% ~ 300% 之间放大缩小当前元素，「透明度」滑条可以控制元素的透明程度。\n"
                + "「旋转」滑条可以在 -180° ~ 180° 之间旋转当前元素，点「水平翻转」可以把元素左右镜像过来。\n"
                + "点「重置」可以把偏移、缩放、透明度、旋转和翻转都恢复成默认值。\n"
                + "这些调节只影响显示效果，不会改动元素图片本身的说。");
            return;
        }
        if (kind === "insert") {
            showDialog("插入素材",
                "点「插入素材」可以从本机选图片（支持一次多选常见图片格式），选完后再挑一个目标分组，图片就作为新元素加进那个分组里~\n"
                + "新元素的名字先用文件名，没有文件名时就自动编号，之后直接改卡片上的名字就行。\n"
                + "插入的素材会按原图尺寸摆在画布中间，位置、大小和透明度都能用下方的元素调节继续改~\n"
                + (adjustState && adjustState.kind === "builtin"
                    ? "内置立绘插入的素材只保存在本机，不会写回仓库里的立绘 js~\n" : "")
                + "点「应用」后素材会和调整一起保存在本机，重启软件也还在的说~");
            return;
        }
        var builtinNote = adjustState && adjustState.kind === "builtin"
            ? "内置立绘的调整只保存在本机，不会改动仓库里的立绘 js，也不能删除立绘本身的说~\n"
            : "";
        showDialog("立绘调整",
            "PSD 里的图层文件夹会变成一个分组，文件夹里的图层就是分组里的元素；嵌套文件夹会各自展开成分组~\n"
            + "画板预览固定在页面上方（横屏时在左侧），会跟着每次调整实时更新。\n"
            + "分组从上到下对应元素的上下层次，用分组右侧的 ↑ / ↓ 图标调整顺序。\n"
            + "分组里的元素用卡片上的 ← / → 图标调整顺序；点文件夹箭头图标可以把元素移动到别的分组里，卡片下方的垃圾桶图标可以删除元素（会先让你确认）。\n"
            + "分组名和元素名都可以直接输入修改；顶部淡绿色的立绘名也可以点一下直接改，改名只改显示用的名字，不会改动内置立绘的原始数据，点「应用」后列表和立绘管理面板都会跟着改名~ 需要新分组时点「新建分组」，想加自己的图片就点旁边的「插入素材」，分组右侧的垃圾桶图标可以删除分组（至少保留一个分组，删除前会先让你确认，分组里还有元素时会再让你选择要移到哪个分组）。\n"
            + "「分组与图层」页只负责编辑草稿：点元素卡片是切换这个元素的显示 / 隐藏，初始显示状态和结构加载时的默认选中项一致；开了「多选」的分组可以同时显示多个，没开多选的分组点另一个元素时会先关掉同组原来的显示，只留一个；画板只绘制显示着的元素，显示 / 隐藏只在下面的卡片上切换~\n"
            + "点卡片上的「调节」按钮或画板里显示着的元素是单选聚焦，聚焦元素用于下方面板，调节未显示的元素时会顺手把它显示出来；画板给聚焦元素加主题色虚线框，只有显示着的元素能被拖动改偏移，点画板不会把元素隐藏掉；在画板上点选元素时下面列表会平滑滚到它所在的卡片~\n"
            + "分组上的「多选」开关同时管这页的显示 / 隐藏和保存到真实立绘的配置；「嘴部」开关用来指定对口型模式使用的嘴部分组，可以同时标记多组（比如抬头 / 不抬头各一套嘴），渲染时按当前显示 / 勾选的那一套二选一，不会两套叠着画；没标记过的老立绘会按「嘴巴 / 嘴 / 口」开头的分组自动推断并点亮~\n"
            + "「眼睛」开关用来指定自动眨眼模式使用的眼睛分组，可以同时标记多组（左右眼分开的立绘各标一组），取消勾选就会取消标记并清掉这组的闭眼元素；点亮后工具条上会出现「闭眼元素」按钮，点它可以从所有已标记的眼睛分组里跨组挑一张或多张当闭眼帧，多选时按已选顺序逐帧切换，还能调整先后和删除；眨眼时其他眼睛分组里显示着的睁眼元素会按本机互斥规则暂时消失，睁眼后再换回原来的元素，所以要在对口型里开着互斥（自动适配人物图层）；选「自动推断」就交回按素材名 / 画面特征兜底；没标记过的老立绘会按「眼睛 / Eye」开头的分组自动推断并点亮~\n"
            + "这页点击不会执行互斥规则，拖动、偏移、缩放等修改仍然写回当前显示状态下的草稿，点「应用」才保存~\n"
            + "想试看多选和互斥效果请切到「预览」页：里面直接复用主界面的立绘编辑模式，操作的是当前草稿结构，点选元素会按真实互斥规则联动，只用于试看、不写入配置~\n"
            + "「互斥逻辑」页用来编写和保存本机互斥规则；所有修改都要点「应用」才会保存，下次打开这个立绘仍然生效的说~\n"
            + builtinNote);
    }

    // ---------- 标签切换：分组与图层 / 互斥逻辑 ----------
    // 给互斥逻辑编辑器准备「ID 对照表」的数据：分组名 -> 分组 id，元素名 -> 元素 id。
    // 这里按运行时实际会用到的 id 来算（不是显示名！）：
    // · 内置 / 外部 PSD：老分组沿用 raw 的分组 id（改名也不会变 id）；新建分组按 makeUniqueRowListId 规则推出来
    // · 自定义 PSD：分组 id 就是保存后的分组名；元素 id 由 zse-custom-sprite.js 按 layerIndex 生成
    function buildMutexReference() {
        var result = [];
        if (!adjustState) { return { groups: result }; }
        var groups = adjustState.groups || [];
        var gi, g, item, items;
        if (adjustState.kind !== "builtin") {
            for (gi = 0; gi < groups.length; gi++) {
                g = groups[gi] || {};
                var customName = String(g.name == null ? "" : g.name).trim() || "未命名分组";
                items = [];
                var cItems = g.items || [];
                for (var ci = 0; ci < cItems.length; ci++) {
                    item = cItems[ci] || {};
                    var layerIndex = Number(item.layerIndex);
                    if (!isFinite(layerIndex)) { layerIndex = 0; }
                    var customSource = getItemSource(item);
                    items.push({
                        name: String(item.name == null ? "" : item.name).trim() || ("元素" + (layerIndex + 1)),
                        id: "zseCustomItem_" + (layerIndex + 1),
                        // 带上当前实际显示的图片，蓝图里的元素选择弹窗才能显示缩略图~
                        img: customSource && customSource.img ? String(customSource.img) : ""
                    });
                }
                result.push({ name: customName, id: customName, items: items });
            }
            return { groups: result };
        }
        var rawGroups = (adjustState.raw && adjustState.raw.groups) || [];
        var usedIds = {};
        var rgi;
        for (rgi = 0; rgi < rawGroups.length; rgi++) {
            var rid = String(rawGroups[rgi].id != null ? rawGroups[rgi].id : (rawGroups[rgi].title || ("分组" + (rgi + 1))));
            usedIds[rid] = true;
        }
        for (gi = 0; gi < groups.length; gi++) {
            g = groups[gi] || {};
            var name = String(g.name == null ? "" : g.name).trim() || "未命名分组";
            var listId = "";
            if (typeof g.srcIndex === "number" && rawGroups[g.srcIndex]) {
                // 老分组：运行时 list.id 保持原样，改标题不会改 id
                listId = String(rawGroups[g.srcIndex].id != null
                    ? rawGroups[g.srcIndex].id : (rawGroups[g.srcIndex].title || rawGroups[g.srcIndex].id || name));
            } else {
                // 新建分组：和 applyLocalAdjustToActive 里的 makeUniqueRowListId 保持同样规则
                var base = name || "新建分组";
                if (!usedIds[base]) {
                    listId = base;
                } else {
                    var no = 2;
                    while (usedIds[base + " (" + no + ")"]) { no++; }
                    listId = base + " (" + no + ")";
                }
                usedIds[listId] = true;
            }
            items = [];
            var bItems = g.items || [];
            for (var bi = 0; bi < bItems.length; bi++) {
                item = bItems[bi] || {};
                var rawEntry = (adjustState.rawItemMap && item.ref) ? adjustState.rawItemMap[item.ref] : null;
                var rawItem = rawEntry ? rawEntry.item : null;
                var builtinSource = getItemSource(item);
                items.push({
                    name: String(item.name == null ? "" : item.name).trim()
                        || (rawItem ? (rawItem.name || "") : ""),
                    id: rawItem ? String(rawItem.itemId != null ? rawItem.itemId : "") : String(item.itemId || ""),
                    // 带上当前实际显示的图片，蓝图里的元素选择弹窗才能显示缩略图~
                    img: builtinSource && builtinSource.img ? String(builtinSource.img) : ""
                });
            }
            result.push({ name: name, id: listId, items: items });
        }
        return { groups: result };
    }

    // 互斥逻辑编辑器需要知道当前立绘的本机规则默认值：
    // · 内置 / 外部 PSD 立绘：结构读取时捕获的 actorHooks 源码；没有自带 actorHooks 时只放一行说明注释
    // · 自定义 PSD 立绘：从空白开始
    function getMutexEditorContext() {
        if (!adjustState) { return null; }
        var isBuiltin = adjustState.kind === "builtin";
        var defaultSource = "";
        var hasBuiltinHook = false;
        if (isBuiltin) {
            hasBuiltinHook = !!(adjustState.raw && adjustState.raw.hasBuiltinHook);
            if (adjustState.raw && typeof adjustState.raw.hookSource === "string" && adjustState.raw.hookSource) {
                defaultSource = adjustState.raw.hookSource;
            } else if (window.zseMutexRuntime && typeof window.zseMutexRuntime.getBuiltinSource === "function") {
                defaultSource = window.zseMutexRuntime.getBuiltinSource(adjustState.actorKey) || "";
            }
        }
        return {
            actorKey: adjustState.actorKey,
            name: adjustState.name || "",
            kind: isBuiltin ? "builtin" : "custom",
            defaultSource: defaultSource,
            hasBuiltinHook: hasBuiltinHook,
            reference: buildMutexReference()
        };
    }

    // 离开互斥逻辑编辑器前，如果里面有没保存的改动（代码 / 蓝图都算），
    // 先用项目统一的多选弹窗问一下：先保存再走、不保存直接走，或者留下来继续编辑~
    function confirmLeaveMutex(proceed) {
        var ed = window.zseMutexEditor;
        if (!ed || typeof ed.hasUnsavedChanges !== "function" || !ed.hasUnsavedChanges()) {
            proceed();
            return;
        }
        if (typeof showChoiceDialog !== "function") {
            proceed();
            return;
        }
        function leaveNow() {
            // 已经保存或明确丢弃：清掉带给预览的临时草稿，关掉编辑器后再继续切走~
            adjustMutexDraftRule = null;
            if (typeof ed.close === "function") { ed.close(); }
            proceed();
        }
        showChoiceDialog(
            uiText("互斥逻辑"),
            uiText("互斥逻辑的代码 / 蓝图里还有没保存的修改，要先保存再离开吗？"),
            [
                {
                    label: uiText("先保存并离开"),
                    primary: true,
                    onPick: function () {
                        if (typeof ed.save !== "function") { leaveNow(); return; }
                        // 保存失败（比如语法 / 蓝图检查没过）就留在原地，编辑器里会提示原因~
                        ed.save(function (ok) { if (ok) { leaveNow(); } });
                    }
                },
                {
                    label: uiText("不保存，直接离开"),
                    onPick: leaveNow
                }
            ],
            null,
            uiText("留下继续编辑")
        );
    }

    // 切换标签页：只改显隐，不碰调整页里的未保存分组编辑（点「应用」才保存分组）~
    // 离开互斥逻辑标签时先走 confirmLeaveMutex 问一句，有没保存的改动别直接丢掉~
    function setAdjustTab(tab) {
        ensureAdjustPage();
        var nextTab = tab === "mutex" ? "mutex" : (tab === "preview" ? "preview" : "groups");
        if (adjustActiveTab === "mutex" && nextTab !== "mutex") {
            confirmLeaveMutex(function () { applyAdjustTab(nextTab); });
            return;
        }
        applyAdjustTab(nextTab);
    }

    function applyAdjustTab(nextTab) {
        var wasTab = adjustActiveTab;
        adjustActiveTab = nextTab;
        var groupsPanel = byId("zseAdjustPanel");
        var mutexPanel = byId("zseMutexPanel");
        var previewPanel = byId("zsePreviewPanel");
        var previewPane = byId("zseAdjustPreviewPane");
        var groupsTab = byId("zseAdjustTabGroups");
        var previewTab = byId("zseAdjustTabPreview");
        var mutexTab = byId("zseAdjustTabMutex");
        if (groupsPanel) { groupsPanel.style.display = adjustActiveTab === "groups" ? "" : "none"; }
        if (mutexPanel) { mutexPanel.style.display = adjustActiveTab === "mutex" ? "flex" : "none"; }
        if (previewPanel) { previewPanel.style.display = adjustActiveTab === "preview" ? "flex" : "none"; }
        // 互斥逻辑 / 预览标签用整块空间，上面的小画板先收起来~
        if (previewPane) { previewPane.style.display = adjustActiveTab === "groups" ? "" : "none"; }
        if (groupsTab) {
            groupsTab.classList.toggle("isActive", adjustActiveTab === "groups");
            groupsTab.setAttribute("aria-selected", adjustActiveTab === "groups" ? "true" : "false");
        }
        if (previewTab) {
            previewTab.classList.toggle("isActive", adjustActiveTab === "preview");
            previewTab.setAttribute("aria-selected", adjustActiveTab === "preview" ? "true" : "false");
        }
        if (mutexTab) {
            mutexTab.classList.toggle("isActive", adjustActiveTab === "mutex");
            mutexTab.setAttribute("aria-selected", adjustActiveTab === "mutex" ? "true" : "false");
        }
        // 离开互斥逻辑时先把还没保存的源码记下来（切到预览要带着这份源码去跑），再关编辑器~
        if (adjustActiveTab !== "mutex" && wasTab === "mutex") {
            captureMutexDraftRule();
            if (window.zseMutexEditor && typeof window.zseMutexEditor.close === "function") {
                window.zseMutexEditor.close();
            }
        }
        // 预览还没加载完就切走了，先把父页面的预览加载弹窗收起来~
        if (adjustActiveTab !== "preview" && wasTab === "preview") {
            finishAdjustPreviewLoading();
        }
        if (adjustActiveTab === "groups") {
            schedulePreviewDraw();
            return;
        }
        if (adjustActiveTab === "preview") {
            ensureAdjustPreviewFrame();
            return;
        }
        if (!mutexPanel) { return; }
        if (!window.zseMutexEditor || typeof window.zseMutexEditor.open !== "function") {
            mutexPanel.innerHTML = '<p class="zseMutexHint">互斥逻辑编辑器没有加载，请检查 res/js/zse-mutex-editor.js 是否存在的说~</p>';
            return;
        }
        var context = getMutexEditorContext();
        if (!context) { return; }
        // 已经在这个立绘的互斥逻辑页里时不要重新 open，免得把没保存的编辑内容冲掉~
        if (wasTab === "mutex" && typeof window.zseMutexEditor.getActiveActorKey === "function"
            && window.zseMutexEditor.getActiveActorKey() === context.actorKey) {
            return;
        }
        window.zseMutexEditor.open(mutexPanel, context);
    }

    // ---------- 「预览」页：直接嵌入主界面的立绘编辑页 ----------
    // 用独立 iframe 加载 index.html，主界面的全局 id / 单例状态都在 iframe 自己那份文档里，
    // 不和调整页冲突；画板、图层列表、分组布局、缩放平移和互斥效果全部复用原版代码~
    var adjustPreviewFrameReady = false;
    var adjustPreviewSignature = "";
    var adjustPreviewReloadToken = 0;
    var adjustPreviewLoadTimer = 0;

    // 预览 iframe 首次启动时页面还是空的，用统一加载弹窗盖住这段等待；
    // 加载完或超时兜底都要收起，别让遮罩卡住调整页~
    function startAdjustPreviewLoading() {
        if (adjustPreviewLoadTimer) { clearTimeout(adjustPreviewLoadTimer); }
        if (typeof showLoading === "function") { showLoading("正在加载预览…"); }
        adjustPreviewLoadTimer = setTimeout(function () {
            adjustPreviewLoadTimer = 0;
            if (typeof hideLoading === "function") { hideLoading(); }
        }, 15000);
    }

    function finishAdjustPreviewLoading() {
        if (adjustPreviewLoadTimer) { clearTimeout(adjustPreviewLoadTimer); adjustPreviewLoadTimer = 0; }
        if (typeof hideLoading === "function") { hideLoading(); }
    }

    // 离开互斥逻辑前把编辑器里正在编辑的源码记下来（没保存也算），切到预览时带进去执行~
    function captureMutexDraftRule() {
        if (!adjustState) { return; }
        var ed = window.zseMutexEditor;
        if (!ed || typeof ed.getActiveSource !== "function") { return; }
        var actorKey = adjustState.actorKey;
        var dirty = typeof ed.hasUnsavedChanges === "function" ? !!ed.hasUnsavedChanges() : false;
        if (!dirty) {
            if (adjustMutexDraftRule && adjustMutexDraftRule.actorKey === actorKey) { adjustMutexDraftRule = null; }
            return;
        }
        var src = ed.getActiveSource(actorKey);
        if (src == null) { return; }
        adjustMutexDraftRule = { actorKey: actorKey, source: String(src) };
    }

    function getPreviewRuleOverride(actorKey) {
        if (adjustMutexDraftRule && adjustMutexDraftRule.actorKey === actorKey) {
            return String(adjustMutexDraftRule.source == null ? "" : adjustMutexDraftRule.source);
        }
        return null;
    }

    function applyPreviewMutexRule(win, actorKey) {
        if (!win || typeof win.zseApplyMutexRule !== "function") { return; }
        var options = { refresh: false };
        var overrideSource = getPreviewRuleOverride(actorKey);
        if (overrideSource !== null) {
            options.source = overrideSource;
        } else {
            // 预览页 iframe 有自己独立的规则缓存，父窗口保存/删除互斥规则后它可能还留着旧值，
            // 这里直接把父窗口当前生效的规则带进去，没保存过就明确要求用立绘自带规则~
            var store = window.zseMutexStore;
            var rule = (store && typeof store.getRule === "function") ? store.getRule(actorKey) : null;
            if (rule && typeof rule.source === "string") {
                options.source = rule.source;
            } else {
                options.useBuiltin = true;
            }
        }
        win.zseApplyMutexRule(actorKey, options);
    }

    function injectAdjustPreviewFrameStyle(frame) {
        var doc = frame && frame.contentDocument;
        if (!doc || doc.getElementById("zsePreviewModeStyle")) { return; }
        var style = doc.createElement("style");
        style.id = "zsePreviewModeStyle";
        style.textContent =
            "html,body{height:100%;margin:0;overflow:hidden;background:#fff;}" +
            "#mainView{margin-top:0 !important;height:100% !important;box-sizing:border-box;}" +
            "#topBar,#panelNav,#bqbView,#lipView,#decideView,#decideView_backGround,#theStartView,#actorIntro,#dialogView_mode,#dialogView_update,#dialogView_update_backGround,#actorHookSettingRow{display:none !important;}" +
            "/* 预览 iframe 内独立分层：整体比主页面同层 +10000（遮罩 20009 / 说明弹窗 20010 / 确认框 20013、20014 / tip 20020），保证压在 iframe 内全部编辑区上面~ */" +
            "#dialogView_backGround{z-index:20009 !important;}" +
            "#dialogView{z-index:20010 !important;}" +
            "#dialogView_confirm_backGround{z-index:20013 !important;}" +
            "#dialogView_confirm{z-index:20014 !important;}" +
            ".tipList{z-index:20020 !important;}";
        (doc.head || doc.documentElement).appendChild(style);
    }

    function ensureAdjustPreviewFrame() {
        var frame = byId("zsePreviewFrame");
        if (!frame) { return; }
        if (!frame._zseBound) {
            frame._zseBound = true;
            frame.addEventListener("load", function () {
                adjustPreviewFrameReady = true;
                try { injectAdjustPreviewFrameStyle(frame); } catch (e) { }
                adjustPreviewSignature = "";
                try { loadAdjustPreviewDraft(); } catch (err) {
                    console.error("预览页加载草稿失败", err);
                }
                finishAdjustPreviewLoading();
            });
            startAdjustPreviewLoading();
            frame.src = "index.html#zsePreview=1";
            return;
        }
        if (adjustPreviewFrameReady) {
            loadAdjustPreviewDraft();
        } else {
            startAdjustPreviewLoading();
        }
    }

    function getPreviewRuleSource(actorKey) {
        var store = window.zseMutexStore;
        var rule = (store && typeof store.getRule === "function") ? store.getRule(actorKey) : null;
        return (rule && typeof rule.source === "string") ? rule.source : "";
    }

    function buildAdjustPreviewSignature(state) {
        var hooksOn = (typeof actorHooksEnabled === "undefined") ? true : !!actorHooksEnabled;
        var overrideSource = getPreviewRuleOverride(state.actorKey);
        var ruleSig = overrideSource !== null
            ? ("draft:" + overrideSource) : ("saved:" + getPreviewRuleSource(state.actorKey));
        var sig = state.kind + "|" + state.actorKey + "|" + (hooksOn ? "1" : "0") + "|"
            + ruleSig + "|" + (state.name || "") + "|";
        sig += JSON.stringify(state.kind === "custom"
            ? buildCustomDraftConfig(state) : buildBuiltinDraftConfig(state));
        var flags = [];
        var groups = state.groups || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var items = groups[gi].items || [];
            for (var ii = 0; ii < items.length; ii++) { flags.push(items[ii]._simPicked ? "1" : "0"); }
        }
        return sig + "|" + flags.join("");
    }

    function makeCustomPreviewRecord(state) {
        var src = state.record || {};
        var built = buildCustomDraftConfig(state);
        var record = {};
        for (var k in src) {
            if (Object.prototype.hasOwnProperty.call(src, k)) { record[k] = src[k]; }
        }
        var layers = [];
        var srcLayers = src.layers || [];
        for (var i = 0; i < srcLayers.length; i++) {
            var L = srcLayers[i] || {};
            var copy = {};
            for (var lk in L) {
                if (Object.prototype.hasOwnProperty.call(L, lk)) { copy[lk] = L[lk]; }
            }
            layers.push(copy);
        }
        record.layers = layers;
        record.config = { version: 1, groups: built.groups, closedEyes: built.closedEyes };
        record.actorKey = state.actorKey;
        record.name = state.name || record.name || "自定义立绘";
        return record;
    }

    function getDraftRuntimeItemId(state, item) {
        if (state.kind === "custom") {
            return "zseCustomItem_" + (Number(item.layerIndex) + 1);
        }
        return String(item.itemId || item.ref || "");
    }

    function applyDraftPreviewSelection(win, state) {
        var lists = (win && win.allRowLists) || [];
        var groups = state.groups || [];
        for (var gi = 0; gi < groups.length && gi < lists.length; gi++) {
            var frameItems = lists[gi].items || [];
            var draftItems = groups[gi].items || [];
            for (var fi = 0; fi < frameItems.length; fi++) { frameItems[fi].isSelected = false; }
            for (var di = 0; di < draftItems.length; di++) {
                var id = getDraftRuntimeItemId(state, draftItems[di]);
                var picked = !!draftItems[di]._simPicked;
                for (var j = 0; j < frameItems.length; j++) {
                    if (String(frameItems[j].id) === id) {
                        frameItems[j].isSelected = picked;
                        break;
                    }
                }
            }
        }
        // 按草稿的多选设置重新同步一遍运行时列表，再刷新样式和画板~
        if (typeof win.refreshRowListMultiSelect === "function") { win.refreshRowListMultiSelect(); }
        if (typeof win.syncAllRowListStyles === "function") { win.syncAllRowListStyles(); }
        if (typeof win.render === "function") { win.render(); }
    }

    function loadAdjustPreviewDraft() {
        if (!adjustState) { return; }
        var frame = byId("zsePreviewFrame");
        if (!frame || !adjustPreviewFrameReady) { return; }
        var win = frame.contentWindow;
        if (!win) { return; }
        var state = adjustState;
        // 预览页签始终打开自动适配人物图层：草稿的多选设置和互斥规则都要按真实立绘执行~
        if (typeof win.setActorHooksEnabled === "function") { win.setActorHooksEnabled(true); }
        var sig = buildAdjustPreviewSignature(state);
        if (sig === adjustPreviewSignature) { return; }
        adjustPreviewSignature = sig;
        var token = ++adjustPreviewReloadToken;
        try {
            injectAdjustPreviewFrameStyle(frame);
            win.zsePreviewMode = true;
            if (state.kind === "custom") {
                if (typeof win.openExternalSpriteWithLayers !== "function") { return; }
                frame._zsePreviewActorKey = "";
                frame._zsePreviewKind = "";
                var record = makeCustomPreviewRecord(state);
                var cfg = {
                    actorKey: state.actorKey,
                    name: state.name || record.name || "自定义立绘",
                    custom: true,
                    structureScript: "res/js/zse-custom-structure.js"
                };
                win.openExternalSpriteWithLayers(cfg, record, function () {
                    if (token !== adjustPreviewReloadToken || !adjustState) { return; }
                    applyPreviewMutexRule(win, state.actorKey);
                    applyDraftPreviewSelection(win, state);
                });
                return;
            }
            // 外部 PSD 立绘（平鱼绘等）的结构脚本是 structureScript，不能拿列表页的提示脚本当结构用~
            var extCfg = state.actorConfig || null;
            if (state.kind === "builtin" && extCfg && !extCfg.custom && extCfg.structureScript
                && state.record && state.record.layers && state.record.layers.length
                && typeof win.openExternalSpriteWithLayers === "function") {
                if (frame._zsePreviewActorKey === state.actorKey && frame._zsePreviewKind === state.kind) {
                    var extDraftCfg = buildBuiltinDraftConfig(state);
                    if (typeof win.zseApplySpriteAdjustConfig === "function") {
                        win.zseApplySpriteAdjustConfig(state.actorKey, extDraftCfg);
                    }
                    applyPreviewMutexRule(win, state.actorKey);
                    applyDraftPreviewSelection(win, state);
                    return;
                }
                frame._zsePreviewActorKey = state.actorKey;
                frame._zsePreviewKind = state.kind;
                var extPreviewCfg = {
                    actorKey: state.actorKey,
                    name: state.name || extCfg.name || "外部立绘",
                    custom: false,
                    structureScript: extCfg.structureScript
                };
                win.openExternalSpriteWithLayers(extPreviewCfg, state.record, function () {
                    if (token !== adjustPreviewReloadToken || !adjustState) { return; }
                    var cfg = buildBuiltinDraftConfig(state);
                    if (typeof win.zseApplySpriteAdjustConfig === "function") {
                        win.zseApplySpriteAdjustConfig(state.actorKey, cfg);
                    }
                    applyPreviewMutexRule(win, state.actorKey);
                    applyDraftPreviewSelection(win, state);
                });
                return;
            }
            var info = (window.decideViewActorByKey && window.decideViewActorByKey[state.actorKey]) || {};
            var jsPath = info.jsPath || (state.actorConfig && state.actorConfig.structureScript)
                || ("res/js/" + state.actorKey + ".js");
            var actorName = state.name || info.name || (state.raw && state.raw.actorName) || state.actorKey;
            if (frame._zsePreviewActorKey === state.actorKey && frame._zsePreviewKind === state.kind) {
                // 同一个立绘只是草稿变了：直接套新草稿配置，不用重复插入结构脚本~
                var cfg = buildBuiltinDraftConfig(state);
                if (typeof win.zseApplySpriteAdjustConfig === "function") {
                    win.zseApplySpriteAdjustConfig(state.actorKey, cfg);
                }
                applyPreviewMutexRule(win, state.actorKey);
                applyDraftPreviewSelection(win, state);
                return;
            }
            if (typeof win.switchActor !== "function") { return; }
            frame._zsePreviewActorKey = state.actorKey;
            frame._zsePreviewKind = state.kind;
            win.switchActor(actorName, jsPath, state.actorKey, function () {
                if (token !== adjustPreviewReloadToken || !adjustState) { return; }
                var cfg = buildBuiltinDraftConfig(state);
                if (typeof win.zseApplySpriteAdjustConfig === "function") {
                    win.zseApplySpriteAdjustConfig(state.actorKey, cfg);
                }
                applyPreviewMutexRule(win, state.actorKey);
                applyDraftPreviewSelection(win, state);
            });
        } catch (err) {
            console.error("预览页加载草稿失败", err);
        }
    }

    // 标题旁的淡绿色立绘名：点一下就地变成输入框，回车 / 失焦确认，Esc 放弃~
    // 确认后只改 adjustState.name，和其他调整一样点「应用」才落盘的说~
    function beginSpriteNameEdit() {
        if (!adjustState) { return; }
        if (byId("zseAdjustSpriteNameInput")) { return; }
        var nameEl = byId("zseAdjustSpriteName");
        if (!nameEl) { return; }
        var input = document.createElement("input");
        input.type = "text";
        input.id = "zseAdjustSpriteNameInput";
        input.className = "zseAdjustNameInput zseAdjustSpriteNameInput";
        input.value = (adjustState && adjustState.name) || "";
        input.setAttribute("aria-label", (typeof window.lipT === "function") ? window.lipT("立绘名称") : "立绘名称");
        input.setAttribute("placeholder", (typeof window.lipT === "function") ? window.lipT("立绘名称") : "立绘名称");
        nameEl.style.display = "none";
        nameEl.parentNode.insertBefore(input, nameEl.nextSibling);
        try { input.focus(); input.select(); } catch (e) { }
        var finished = false;
        function finish(save) {
            if (finished) { return; }
            finished = true;
            if (save && adjustState) {
                var value = String(input.value == null ? "" : input.value).trim();
                // 清空就当作恢复打开时的原名，不让立绘变成无名氏~
                adjustState.name = value || adjustState.baseName || adjustState.name || "";
            }
            if (input.parentNode) { input.parentNode.removeChild(input); }
            nameEl.style.display = "";
            nameEl.textContent = (adjustState && adjustState.name) || "";
            // 改名可能影响预览里的介绍名，顺手刷新一下预览~
            if (save && typeof schedulePreviewDraw === "function") { schedulePreviewDraw(); }
        }
        input.addEventListener("keydown", function (e) {
            if (e.isComposing || e.keyCode === 229) { return; } // 输入法选字时的回车别抢~
            if (e.key === "Enter") { e.preventDefault(); finish(true); }
            else if (e.key === "Escape") { e.preventDefault(); finish(false); }
        });
        input.addEventListener("blur", function () { finish(true); });
    }

    function showAdjustPage() {
        ensureAdjustPage();
        finishAdjustPreviewLoading();
        if (adjustHideTimer) { clearTimeout(adjustHideTimer); adjustHideTimer = 0; }
        var nameEl = byId("zseAdjustSpriteName");
        if (nameEl) {
            nameEl.textContent = (adjustState && adjustState.name) || "";
            nameEl.title = (typeof window.lipT === "function") ? window.lipT("点击修改立绘名称") : "点击修改立绘名称";
            nameEl.setAttribute("role", "button");
            nameEl.setAttribute("tabindex", "0");
            nameEl.setAttribute("aria-label", (typeof window.lipT === "function") ? window.lipT("点击修改立绘名称") : "点击修改立绘名称");
            nameEl.onclick = function (e) {
                if (e && e.stopPropagation) { e.stopPropagation(); }
                beginSpriteNameEdit();
            };
            nameEl.onkeydown = function (e) {
                if (e.key === "Enter" || e.key === " ") { e.preventDefault(); beginSpriteNameEdit(); }
            };
        }
        var groupsBox = byId("zseAdjustGroups");
        if (groupsBox) { groupsBox.scrollTop = 0; }
        previewImages = {};
        previewDragState = null;
        suppressPreviewClick = false;
        // 重新打开调整页时预览 iframe 也要按最新草稿重新载入，旧编辑页签的临时源码清掉~
        adjustPreviewSignature = "";
        adjustMutexDraftRule = null;
        renderGroups();
        syncInspector();
        // 每次打开都从「分组与图层」开始，互斥逻辑编辑器按需加载
        applyAdjustTab("groups");
        if (window.zseMutexEditor && typeof window.zseMutexEditor.close === "function") {
            window.zseMutexEditor.close();
        }
        var bg = byId("zseSpriteAdjust_backGround");
        var view = byId("zseSpriteAdjust");
        bg.style.display = "block";
        view.style.display = "flex";
        view.style.animation = "none";
        bg.style.animation = "none";
        void view.offsetWidth;
        if (typeof window.zseSheetMotion === "object" && window.zseSheetMotion) {
            window.zseSheetMotion.playShow(view, bg);
        } else {
            view.style.animation = "decideView_show 620ms forwards cubic-bezier(0.22, 1, 0.36, 1)";
            bg.style.animation = "backGround_show 620ms forwards cubic-bezier(0.22, 1, 0.36, 1)";
        }
        schedulePreviewDraw();
    }

    function closeAdjustPage() {
        var bg = byId("zseSpriteAdjust_backGround");
        var view = byId("zseSpriteAdjust");
        if (!bg || !view) { return; }
        finishAdjustPreviewLoading();
        if (adjustHideTimer) { return; }
        // 收起时才清掉互斥编辑器的防抖定时器，不影响里面已经保存到本机的规则~
        if (window.zseMutexEditor && typeof window.zseMutexEditor.close === "function") {
            window.zseMutexEditor.close();
        }
        if (typeof window.zseSheetMotion === "object" && window.zseSheetMotion) {
            window.zseSheetMotion.playHide(view, bg);
        } else {
            view.style.animation = "decideView_hide 420ms forwards cubic-bezier(0.4, 0, 0.2, 1)";
            bg.style.animation = "backGround_hide 420ms forwards cubic-bezier(0.4, 0, 0.2, 1)";
        }
        var hideMs = (window.zseSheetMotion && window.zseSheetMotion.HIDE_MS) || 420;
        adjustHideTimer = setTimeout(function () {
            adjustHideTimer = 0;
            bg.style.display = "none";
            view.style.display = "none";
            bg.style.animation = "";
            view.style.animation = "";
        }, hideMs);
    }

    function cancelAdjustPage() {
        if (adjustHideTimer) { return; }
        confirmLeaveMutex(function () {
            // 自定义 PSD 插入素材是直接往图层数组里加的，取消时把多出来的图层收回去，免得残留在内存里~
            if (adjustState && adjustState.kind === "custom" && adjustState.record
                && typeof adjustState.customBaseLayerCount === "number" && adjustState.record.layers
                && adjustState.record.layers.length > adjustState.customBaseLayerCount) {
                adjustState.record.layers.length = adjustState.customBaseLayerCount;
            }
            releaseRuleSandbox(adjustState);
            closeAdjustPage();
            adjustState = null;
        });
    }

    // ---------- 打开调整页的入口 ----------
    function openCustomDraft(record) {
        if (!record) { return; }
        if (adjustState) { releaseRuleSandbox(adjustState); }
        ensureAdjustPage();
        var builtCustom = buildCustomGroups(record);
        var groups = builtCustom.groups;
        var draftName = record.name || "自定义立绘";
        adjustState = {
            kind: "custom",
            mode: "new",
            actorKey: record.actorKey,
            name: draftName,
            baseName: draftName,
            record: record,
            actorConfig: null,
            groups: groups,
            closedEyes: collectInitialClosedEyes(groups, builtCustom.rootClosedEyes),
            // 记下打开时原本的图层数，取消时可以把插入素材多出来的图层收掉~
            customBaseLayerCount: (record.layers || []).length,
            // 分组与图层列表和预览区各用一套选中项，互相同步就拆开的说~
            selected: null,
            previewSelected: pickInitialSelection(groups),
            activeSelection: "list",
            inspectorOpen: false,
            raw: null,
            rawItemMap: null
        };
        adjustState.__sig = adjustSignature(adjustState);
        showAdjustPage();
    }

    function openBuiltinSprite(actorKey) {
        var cfg = externalSpriteConfigs[actorKey];
        var info = decideViewActorByKey[actorKey];
        if (!info) {
            showDialog("提示", "找不到这个立绘的数据。");
            return;
        }
        showLoading("正在读取立绘结构…");
        preloadAdjustMap(function () {
            var start = function (raw, errText, model) {
                hideLoading();
                if (!raw || !raw.groups || !raw.groups.length) {
                    showDialog("提示", "立绘结构读取失败：" + (errText || "没有读到可用的分组"));
                    return;
                }
                if (model) { patchRawImagesFromModel(raw, model); }
                patchRawFromActiveLists(raw, actorKey);
                var savedCfg = adjustCache[actorKey] || null;
                var builtBuiltin = buildBuiltinGroups(raw, savedCfg);
                var groups = builtBuiltin.groups;
                // 接着上次删过的原始图层继续记，保存时一起写回本机调整记录~
                var removedRefs = {};
                if (savedCfg && savedCfg.removedRefs) {
                    for (var rr = 0; rr < savedCfg.removedRefs.length; rr++) {
                        removedRefs[String(savedCfg.removedRefs[rr])] = true;
                    }
                }
                ensureAdjustPage();
                var baseName = info._zseBaseName || info.name || raw.actorName || actorKey;
                var savedName = (savedCfg && typeof savedCfg.name === "string" && savedCfg.name.trim())
                    ? savedCfg.name.trim() : "";
                adjustState = {
                    kind: "builtin",
                    mode: "edit",
                    actorKey: actorKey,
                    // 本机调整里存过改名就优先显示改后的名字，原来的内置名留在 baseName 里~
                    name: savedName || baseName,
                    baseName: baseName,
                    record: model || null,
                    actorConfig: cfg || null,
                    raw: raw,
                    rawItemMap: indexRawItems(raw),
                    removedRefs: removedRefs,
                    groups: groups,
                    closedEyes: collectInitialClosedEyes(groups, builtBuiltin.rootClosedEyes),
                    // 分组与图层列表和预览区各用一套选中项，互相同步就拆开的说~
                    selected: null,
                    previewSelected: pickInitialSelection(groups),
                    activeSelection: "list",
                    inspectorOpen: false
                };
                adjustState.__sig = adjustSignature(adjustState);
                showAdjustPage();
            };
            var loadRaw = function (model) {
                setLoadingText("正在读取立绘结构…");
                loadBuiltinStructure(cfg || null, actorKey, function (raw, errText) {
                    start(raw, errText, model);
                });
            };
            if (cfg && !cfg.custom) {
                var cached = externalSpriteModels[actorKey];
                if (cached && cached.layers && cached.layers.length) {
                    loadRaw(cached);
                    return;
                }
                setLoadingText("正在读取立绘数据…");
                loadExternalSpriteModel(actorKey, function (model) {
                    if (!model || !model.layers || !model.layers.length) {
                        hideLoading();
                        showDialog("提示", "这个立绘还没有导入 PSD，请先在立绘列表里点它导入 PSD 的说~");
                        return;
                    }
                    externalSpriteModels[actorKey] = model;
                    loadRaw(model);
                });
                return;
            }
            loadRaw(null);
        });
    }

    function openSprite(actorKey) {
        if (!actorKey) { return; }
        if (adjustState) { releaseRuleSandbox(adjustState); }
        var cfg = externalSpriteConfigs[actorKey];
        if (cfg && cfg.custom) {
            if (typeof window.zseCustomSprite === "undefined") {
                showDialog("提示", "自定义立绘模块没有加载，无法打开调整页。");
                return;
            }
            window.zseCustomSprite.loadCustomRecord(actorKey, function (model) {
                if (!model || !model.layers || !model.layers.length) {
                    showDialog("提示", "没有找到这个自定义立绘的本地数据，请重新导入 PSD。");
                    return;
                }
                externalSpriteModels[actorKey] = model;
                ensureAdjustPage();
                var builtCustomEdit = buildCustomGroups(model);
                var groups = builtCustomEdit.groups;
                var customName = model.name || cfg.name || "自定义立绘";
                adjustState = {
                    kind: "custom",
                    mode: "edit",
                    actorKey: actorKey,
                    name: customName,
                    baseName: customName,
                    record: model,
                    actorConfig: cfg,
                    groups: groups,
                    closedEyes: collectInitialClosedEyes(groups, builtCustomEdit.rootClosedEyes),
                    // 记下打开时原本的图层数，取消时可以把插入素材多出来的图层收掉~
                    customBaseLayerCount: (model.layers || []).length,
                    // 分组与图层列表和预览区各用一套选中项，互相同步就拆开的说~
                    selected: null,
                    previewSelected: pickInitialSelection(groups),
                    activeSelection: "list",
                    // 元素调节面板默认收起，点卡片上的「调节」按钮或拖动画板元素时才展开~
                    inspectorOpen: false,
                    raw: null,
                    rawItemMap: null
                };
                adjustState.__sig = adjustSignature(adjustState);
                showAdjustPage();
            });
            return;
        }
        openBuiltinSprite(actorKey);
    }

    // ---------- 分组 / 图层的增删改排 ----------
    function makeIconButton(iconKey, label, disabled, handler) {
        var btn = document.createElement("button");
        btn.type = "button";
        btn.className = "zseAdjustIconBtn";
        btn.innerHTML = ICO[iconKey] || "";
        btn.title = label;
        btn.setAttribute("aria-label", label);
        btn.disabled = !!disabled;
        btn.addEventListener("click", function (e) {
            if (e && e.stopPropagation) { e.stopPropagation(); }
            handler();
        });
        return btn;
    }

    // 拿当前所有已标记眼睛分组共用的闭眼元素有序列表；顺带过滤掉已经不在眼睛分组里的残留项~
    function getClosedEyeItems(group) {
        if (adjustState) { return syncClosedEyesState(); }
        // 极端情况下（还没建好 adjustState）退回老的单组数据，避免调用方拿到 undefined~
        if (!group) { return []; }
        if (!Array.isArray(group.closedEyes)) { group.closedEyes = []; }
        var items = group.items || [];
        var valid = [];
        for (var i = 0; i < group.closedEyes.length; i++) {
            var it = group.closedEyes[i];
            if (it && items.indexOf(it) >= 0 && valid.indexOf(it) < 0) { valid.push(it); }
        }
        group.closedEyes = valid;
        rowList_syncClosedEyeFlags(items, valid);
        return valid;
    }

    // 元素现在归在哪个已标记的眼睛分组里（跨组挑闭眼元素时用来在弹窗里标出来源）~
    function findEyeGroupOfItem(item) {
        var groups = (adjustState && adjustState.groups) || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            if (g && g.eye && (g.items || []).indexOf(item) >= 0) { return g; }
        }
        return null;
    }

    // 弹窗里给闭眼元素加个分组后缀，两个分组恰好有同名元素时也能分清~
    function closedEyeItemLabel(item) {
        var g = findEyeGroupOfItem(item);
        var multiEye = 0;
        var groups = (adjustState && adjustState.groups) || [];
        for (var i = 0; i < groups.length; i++) { if (groups[i] && groups[i].eye) { multiEye++; } }
        var base = itemDisplayName(item);
        if (multiEye > 1 && g) { return base + "（" + groupDisplayName(g) + "）"; }
        return base;
    }

    // 点选 / 取消一个闭眼元素：加入就排到队尾，取消就从队列里拿走~
    function toggleClosedEye(group, item) {
        if (!adjustState || !item) { return; }
        var list = getClosedEyeItems();
        var idx = list.indexOf(item);
        if (idx >= 0) { list.splice(idx, 1); }
        else { list.push(item); }
        // 手动动过列表以后「自动推断」再覆盖就得先问一句了~
        adjustState.closedEyesAutoFilled = false;
        syncClosedEyesState();
    }

    function moveClosedEye(group, index, delta) {
        var list = getClosedEyeItems();
        var target = index + delta;
        if (index < 0 || index >= list.length || target < 0 || target >= list.length) { return; }
        var tmp = list[index];
        list[index] = list[target];
        list[target] = tmp;
        adjustState.closedEyesAutoFilled = false;
        syncClosedEyesState();
    }

    function removeClosedEye(group, index) {
        var list = getClosedEyeItems();
        if (index < 0 || index >= list.length) { return; }
        list.splice(index, 1);
        adjustState.closedEyesAutoFilled = false;
        syncClosedEyesState();
    }

    // 给「自动推断」拼一份和 lipSync 推断函数兼容的眼睛列表：
    // 调整页元素本身只有名字和来源，这里借 getItemSource 补上图片地址和位置，推断规则才能直接用~
    function buildAdjustInferEyeList(group) {
        var fakeItems = [];
        var srcItems = (group && group.items) || [];
        for (var i = 0; i < srcItems.length; i++) {
            var it = srcItems[i];
            if (!it) { continue; }
            var src = getItemSource(it) || {};
            fakeItems.push({
                _adjustItem: it,
                id: String(it.itemId || it.ref || ""),
                name: itemDisplayName(it),
                img: src.img ? String(src.img) : "",
                x: Number(src.x) || 0,
                y: Number(src.y) || 0,
                width: Number(src.width) || 0,
                height: Number(src.height) || 0,
                isSelected: !!it._simPicked
            });
        }
        return { id: getGroupMarkId(group), items: fakeItems };
    }

    // 真正跑一遍自动推断：复用 lipSync 里那套「素材名优先、像素特征兜底、半闭在前全闭在后」的规则，
    // 按眼睛分组的顺序收集成「已选顺序」能直接用的元素数组；pixelBusy 表示像素还在统计，调用方稍后重试~
    function inferClosedEyeItems() {
        var result = { items: [], pixelBusy: false };
        var infer = (typeof window.lipInferEyeFramesForList === "function") ? window.lipInferEyeFramesForList : null;
        if (!infer) { return result; }
        var groups = (adjustState && adjustState.groups) || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            if (!g || !g.eye) { continue; }
            var fakeList = buildAdjustInferEyeList(g);
            if (!fakeList.items.length) { continue; }
            var res = null;
            try { res = infer(fakeList); } catch (e) { res = null; }
            if (!res) { continue; }
            if (res.busy) { result.pixelBusy = true; }
            var frames = res.frames || [];
            for (var fi = 0; fi < frames.length; fi++) {
                var adjustItem = frames[fi] && frames[fi]._adjustItem;
                if (adjustItem && result.items.indexOf(adjustItem) < 0) { result.items.push(adjustItem); }
            }
        }
        return result;
    }

    // 工具条上的「闭眼元素」入口只在有眼睛分组时露出来，没标记过眼睛的立绘整页都不显示这个按钮~
    function syncClosedEyesEntry() {
        var btn = byId("zseAdjustClosedEyes");
        if (!btn) { return; }
        var groups = (adjustState && adjustState.groups) || [];
        var visible = false;
        for (var i = 0; i < groups.length; i++) {
            if (groups[i] && groups[i].eye) { visible = true; break; }
        }
        btn.style.display = visible ? "" : "none";
    }

    // 元音嘴部帧弹窗要用的嘴部素材清单：按当前调整页标了「嘴」的分组逐组收集，
    // 每个分组带自己的 key / 名字 / 素材，弹窗里按组分块，同一元音在不同组可以指不同帧；
    // 这样在立绘管理里打开别的立绘调整时也能配，不会被当前预览的立绘串掉~
    function getMouthMapContext() {
        if (!adjustState) { return null; }
        var groups = adjustState.groups || [];
        var outGroups = [];
        for (var gi = 0; gi < groups.length; gi++) {
            var g = groups[gi];
            if (!g || !g.mouth) { continue; }
            var items = [];
            var list = g.items || [];
            for (var ii = 0; ii < list.length; ii++) {
                var it = list[ii];
                if (!it) { continue; }
                var source = getItemSource(it);
                var key = getDraftRuntimeItemId(adjustState, it);
                if (!key) { continue; }
                items.push({
                    id: String(key),
                    name: itemDisplayName(it),
                    img: (source && source.img) ? String(source.img) : "",
                    height: (source && source.height) ? Number(source.height) : 0
                });
            }
            outGroups.push({
                // 分组 key 和运行时 rowList 的 _zseGroupKey 是同一套，项目文件也按它分桶~
                key: g.key != null ? String(g.key) : String(g.id || g.name || ""),
                name: groupDisplayName(g),
                items: items
            });
        }
        return { actorKey: String(adjustState.actorKey || ""), groups: outGroups };
    }

    // 闭眼弹窗里的元素缩略图：和图层卡片一样走 getItemSource 取图，坏图 / 没图时换虚线占位，
    // 图片多的弹窗里用懒加载和异步解码，不一口气全解出来卡住主线程的说~
    function createClosedEyeThumb(item, className) {
        var wrap = document.createElement("span");
        wrap.className = className || "zseAdjustEyeThumb";
        var source = getItemSource(item);
        var src = (source && source.img) ? String(source.img) : "";
        function showPlaceholder() {
            wrap.classList.add("isPlaceholder");
            wrap.textContent = "无图";
        }
        if (!src) {
            showPlaceholder();
            return wrap;
        }
        var img = document.createElement("img");
        img.alt = "";
        img.setAttribute("draggable", "false");
        img.loading = "lazy";
        img.decoding = "async";
        img.onerror = function () {
            img.onerror = null; // 先摘掉回调，免得坏图反复触发自己
            if (img.parentNode) { img.parentNode.removeChild(img); }
            showPlaceholder();
        };
        img.src = src;
        wrap.appendChild(img);
        return wrap;
    }

    // 弹窗标题行：标题右边挂一个圆形问号按钮，说明统一弹出来看，不在标题下面堆一长串字~
    function buildClosedEyeDialogTitle() {
        var titleEl = document.getElementById("dialogView_title");
        if (!titleEl) { return; }
        titleEl.innerHTML = "";
        var row = document.createElement("span");
        row.className = "zseAdjustEyeDialogTitleRow";
        var text = document.createElement("span");
        text.textContent = "闭眼元素";
        var helpBtn = document.createElement("button");
        helpBtn.type = "button";
        helpBtn.className = "lipHelpButton";
        helpBtn.textContent = "?";
        helpBtn.title = uiText("闭眼元素说明");
        helpBtn.setAttribute("aria-label", uiText("闭眼元素说明"));
        helpBtn.addEventListener("click", function (e) {
            if (e && e.stopPropagation) { e.stopPropagation(); }
            showDialog("闭眼元素说明",
                "从当前所有已标记的眼睛分组里挑闭眼元素（可以跨组挑）：\n"
                + "可以多选，眨眼时会按下面的顺序逐帧切换；播放闭眼帧时，其他眼睛分组里显示着的睁眼元素会按立绘互斥规则暂时消失，睁眼后再换回原来的元素~\n"
                + "多帧序列会先按顺序正放到底，再倒着播回来，最后才睁眼；只选一帧时保持原来的单帧时长不变~\n"
                + "点「自动推断」会把推断结果填进「已选顺序」里，可以继续调整或删除，点「应用」才算保存；列表里已有手动选择时会先确认再覆盖~\n"
                + "点元素加入或移出，右侧按钮调整先后和删除的说~");
        });
        row.appendChild(text);
        row.appendChild(helpBtn);
        titleEl.appendChild(row);
    }

    // 闭眼元素弹窗：候选按已标记的眼睛分组分块、网格自动换行，点一下加入、再点一下移出；
    // 上面是跨组共用的已选顺序，带缩略图也能一眼看清先后，弹窗外壳还是复用 #dialogView 那一套~
    function openClosedEyeDialog(group) {
        if (!adjustState) { return; }
        showDialog("闭眼元素", "", null, "关闭");
        var box = document.getElementById("dialogView");
        if (!box) { return; }
        buildClosedEyeDialogTitle();
        var list = document.createElement("div");
        list.id = "dialogView_choices";
        list.className = "dialogView_confirm_buttons zseAdjustEyeDialogChoices";
        var okBtn = document.getElementById("dialogView_ok");

        function afterChange() {
            // 每点一下都重绘整个分组面板太废了，这里只保留画板刷新，调整页等关掉弹窗照常~
            schedulePreviewDraw();
        }

        var selectedWrap = document.createElement("div");
        selectedWrap.className = "zseAdjustEyeSelected";
        var selectedHead = document.createElement("div");
        selectedHead.className = "zseAdjustEyeSelectedHead";
        var selectedTitle = document.createElement("div");
        selectedTitle.className = "zseAdjustEyeSelectedTitle";
        selectedTitle.textContent = "已选顺序：";
        var autoBtn = document.createElement("button");
        autoBtn.type = "button";
        autoBtn.className = "zseAdjustBtn zseAdjustEyePickBtn";
        autoBtn.textContent = "自动推断";
        autoBtn.title = uiText("自动推断");
        autoBtn.setAttribute("aria-label", uiText("自动推断"));
        var autoBusy = false; // 像素推断在等图片加载时防连点~
        function applyAutoInfer(inferred) {
            if (!adjustState) { return; }
            adjustState.closedEyes = inferred.slice();
            adjustState.closedEyesAutoFilled = true;
            syncClosedEyesState();
            refreshSelectionUI();
            afterChange();
        }
        // 推断可能要等图片像素统计完，这时候用现成的 GIF loading 窗口盖着，别让界面看着像没反应~
        function runAutoInfer(done) {
            function finish(items) {
                autoBusy = false;
                if (typeof window.hideLoading === "function") { window.hideLoading(); }
                done(items);
            }
            function attempt(startedAt) {
                if (!adjustState) { autoBusy = false; return; }
                var res = inferClosedEyeItems();
                if (res.pixelBusy) {
                    autoBusy = true;
                    if (!startedAt) {
                        startedAt = Date.now();
                        if (typeof window.showLoading === "function") { window.showLoading(uiText("正在推断闭眼元素...")); }
                    }
                    if (Date.now() - startedAt > 4000) {
                        // 等太久就先拿现在已经能靠名字推出来的结果，别一直卡着 loading~
                        finish(res.items);
                        return;
                    }
                    setTimeout(function () { attempt(startedAt); }, 60);
                    return;
                }
                finish(res.items);
            }
            attempt(0);
        }
        autoBtn.addEventListener("click", function () {
            if (!adjustState || autoBusy) { return; }
            runAutoInfer(function (inferred) {
                if (!adjustState) { return; }
                if (!inferred.length) {
                    // 没推到就明确说一声，原有列表保持不动~
                    tip(uiText("没有推断到闭眼元素：可以看看元素名称里有没有「闭眼」「半闭」这类关键词，或者直接在下面手动点选的说~"), 3200);
                    return;
                }
                var current = getClosedEyeItems();
                // 用户手动选过就先确认；刚自动填的结果再点一次直接覆盖成新结果~
                if (current.length && adjustState.closedEyesAutoFilled !== true) {
                    showConfirmView(uiText("自动推断"),
                        uiText("「已选顺序」里已经有手动选的闭眼元素，确定用自动推断的结果覆盖吗？\n覆盖后还能继续调整顺序或删除，点「应用」才算真正保存的说~"),
                        function () { applyAutoInfer(inferred); });
                    return;
                }
                applyAutoInfer(inferred);
            });
        });
        selectedHead.appendChild(selectedTitle);
        selectedHead.appendChild(autoBtn);
        var emptyEl = document.createElement("div");
        emptyEl.className = "zseAdjustEyeEmpty";
        emptyEl.textContent = "还没有已选闭眼元素：在下面点一下元素加入，再点一下移出；用右侧按钮调整先后顺序，眨眼时会按顺序逐帧切换。也可以点「自动推断」把推断结果填进来，不选就交回按名称自动推断~";
        var rowsBox = document.createElement("div");
        rowsBox.className = "zseAdjustEyeSelectedRows";
        selectedWrap.appendChild(selectedHead);
        selectedWrap.appendChild(emptyEl);
        selectedWrap.appendChild(rowsBox);
        list.appendChild(selectedWrap);

        var cardByItem = new Map(); // 候选卡片按元素缓存，后面点选只改状态不重建网格~
        var rowByItem = new Map(); // 已选行也一样缓存着，重排时挪位置就行，缩略图不用重新加载~
        var shownSelected = [];

        function applyCardState(entry, orderIdx) {
            if (!entry || entry.order === orderIdx) { return; }
            entry.order = orderIdx;
            var selected = orderIdx >= 0;
            entry.card.classList.toggle("isSelected", selected);
            entry.card.setAttribute("aria-pressed", selected ? "true" : "false");
            entry.card.title = uiText(selected ? "移出闭眼顺序" : "加入闭眼顺序");
            entry.badge.textContent = selected ? ("#" + (orderIdx + 1)) : "";
        }

        function createSelectedRow(item) {
            var row = document.createElement("div");
            row.className = "zseAdjustEyeSelectedRow";
            row._eyeItem = item;
            var orderEl = document.createElement("span");
            orderEl.className = "zseAdjustEyeOrder";
            var nameEl = document.createElement("span");
            nameEl.className = "zseAdjustEyeSelectedName";
            // 元素名 / 分组名是数据，挂上跳过钩子，切语言时不能被翻掉~
            nameEl.setAttribute("data-i18n-skip", "");
            var upBtn = makeIconButton("up", "上移", false, function () {
                var cur = getClosedEyeItems();
                var idx = cur.indexOf(item);
                if (idx < 0) { return; }
                moveClosedEye(group, idx, -1);
                refreshSelectionUI();
                afterChange();
            });
            var downBtn = makeIconButton("down", "下移", false, function () {
                var cur = getClosedEyeItems();
                var idx = cur.indexOf(item);
                if (idx < 0) { return; }
                moveClosedEye(group, idx, 1);
                refreshSelectionUI();
                afterChange();
            });
            var delBtn = makeIconButton("trash", "删除", false, function () {
                var cur = getClosedEyeItems();
                var idx = cur.indexOf(item);
                if (idx < 0) { return; }
                removeClosedEye(group, idx);
                refreshSelectionUI();
                afterChange();
            });
            row._eyeOrder = orderEl;
            row._eyeName = nameEl;
            row._eyeUp = upBtn;
            row._eyeDown = downBtn;
            row.appendChild(orderEl);
            row.appendChild(createClosedEyeThumb(item, "zseAdjustEyeThumb zseAdjustEyeSelectedThumb"));
            row.appendChild(nameEl);
            row.appendChild(upBtn);
            row.appendChild(downBtn);
            row.appendChild(delBtn);
            return row;
        }

        function refreshSelectionUI() {
            var closed = getClosedEyeItems();
            emptyEl.style.display = closed.length ? "none" : "";
            rowsBox.style.display = closed.length ? "" : "none";
            autoBtn.classList.toggle("isPrimary", closed.length === 0);

            // 候选网格只同步选中态和序号：新建的 Map 记录当前顺序，没变过的卡片直接跳过~
            var orderByItem = new Map();
            for (var i = 0; i < closed.length; i++) {
                orderByItem.set(closed[i], i);
                applyCardState(cardByItem.get(closed[i]), i);
            }
            for (var s = 0; s < shownSelected.length; s++) {
                var oldItem = shownSelected[s];
                if (!orderByItem.has(oldItem)) {
                    applyCardState(cardByItem.get(oldItem), -1);
                }
            }
            shownSelected = closed.slice();

            // 已选顺序按当前顺序把缓存行摆好，删掉的再把残留行收走~
            for (var r = 0; r < closed.length; r++) {
                var it = closed[r];
                var row = rowByItem.get(it);
                if (!row) {
                    row = createSelectedRow(it);
                    rowByItem.set(it, row);
                }
                var orderText = (r + 1) + ".";
                if (row._eyeOrder.textContent !== orderText) { row._eyeOrder.textContent = orderText; }
                var nameText = closedEyeItemLabel(it);
                if (row._eyeName.textContent !== nameText) { row._eyeName.textContent = nameText; }
                row._eyeUp.disabled = (r === 0);
                row._eyeDown.disabled = (r === closed.length - 1);
                var atPos = rowsBox.children[r];
                if (atPos !== row) { rowsBox.insertBefore(row, atPos || null); }
            }
            for (var rr = rowsBox.children.length - 1; rr >= 0; rr--) {
                var child = rowsBox.children[rr];
                if (!orderByItem.has(child._eyeItem)) { rowsBox.removeChild(child); }
            }
        }

        // 候选按已标记的眼睛分组一块块摆出来，一组一网格，换行全靠 CSS Grid~
        var eyeGroups = (adjustState.groups || []).filter(function (g) { return g && g.eye; });
        var groupsFrag = document.createDocumentFragment();
        for (var ggi = 0; ggi < eyeGroups.length; ggi++) {
            var eg = eyeGroups[ggi];
            var gItems = eg.items || [];
            if (!gItems.length) { continue; }
            var groupBox = document.createElement("section");
            groupBox.className = "zseAdjustEyeGroup";
            var groupHead = document.createElement("div");
            groupHead.className = "zseAdjustEyeGroupHead";
            var headPrefix = document.createElement("span");
            headPrefix.textContent = "分组「";
            var headName = document.createElement("span");
            headName.className = "zseAdjustEyeGroupName";
            headName.setAttribute("data-i18n-skip", "");
            headName.textContent = groupDisplayName(eg);
            var headSuffix = document.createElement("span");
            headSuffix.textContent = "」";
            groupHead.appendChild(headPrefix);
            groupHead.appendChild(headName);
            groupHead.appendChild(headSuffix);
            groupBox.appendChild(groupHead);
            var grid = document.createElement("div");
            grid.className = "zseAdjustEyeGrid";
            var gridFrag = document.createDocumentFragment();
            for (var ii = 0; ii < gItems.length; ii++) {
                (function (item) {
                    if (!item) { return; }
                    var btn = document.createElement("button");
                    btn.type = "button";
                    btn.className = "zseAdjustEyeCandidate";
                    btn.setAttribute("aria-pressed", "false");
                    btn.title = uiText("加入闭眼顺序");
                    btn.appendChild(createClosedEyeThumb(item, "zseAdjustEyeThumb"));
                    var itemName = document.createElement("span");
                    itemName.className = "zseAdjustEyeCandidateName";
                    itemName.setAttribute("data-i18n-skip", "");
                    itemName.textContent = itemDisplayName(item);
                    btn.appendChild(itemName);
                    var badge = document.createElement("span");
                    badge.className = "zseAdjustEyeOrderBadge";
                    btn.appendChild(badge);
                    btn.addEventListener("click", function () {
                        toggleClosedEye(group, item);
                        refreshSelectionUI();
                        afterChange();
                    });
                    cardByItem.set(item, { card: btn, badge: badge, order: -1 });
                    gridFrag.appendChild(btn);
                })(gItems[ii]);
            }
            grid.appendChild(gridFrag);
            groupBox.appendChild(grid);
            groupsFrag.appendChild(groupBox);
        }
        list.appendChild(groupsFrag);

        refreshSelectionUI();
        box.insertBefore(list, okBtn || null);
    }

    function uiText(text) {
        return (typeof window.lipT === "function") ? window.lipT(text) : text;
    }

    // 分组头部那三个开关（多选 / 嘴部 / 眼睛）的共同结构：平铺在头部和收进「更多」弹窗时都复用它~
    function buildGroupSwitch(opts) {
        var row = document.createElement("div");
        row.className = "switchRow";
        var label = document.createElement("label");
        label.className = "switchLabel";
        var box = document.createElement("span");
        box.className = "switchBox" + (opts.checked ? " isOn" : "");
        var input = document.createElement("input");
        input.type = "checkbox";
        input.className = opts.inputClass || "";
        input.checked = !!opts.checked;
        input.setAttribute("aria-label", uiText(opts.ariaLabel || opts.label));
        var track = document.createElement("span");
        track.className = "switchTrack";
        box.appendChild(input);
        box.appendChild(track);
        var text = document.createElement(opts.textTag || "p");
        text.className = "zseAdjustFlagText";
        text.textContent = uiText(opts.label);
        label.appendChild(box);
        label.appendChild(text);
        row.appendChild(label);
        if (typeof opts.onChange === "function") {
            input.addEventListener("change", function () {
                if (box) { box.classList.toggle("isOn", !!this.checked); }
                opts.onChange(!!this.checked, input, box);
            });
        }
        return { row: row, input: input, box: box, text: text };
    }

    // 嘴部分组现在可以同时标记多组，改完一个（尤其是窄屏弹窗里改的）要把所有分组头部里的嘴部开关都同步一遍~
    function syncAllMouthInputs() {
        var box = byId("zseAdjustGroups");
        if (!box || !adjustState) { return; }
        var groupCards = box.querySelectorAll(".zseAdjustGroup");
        for (var i = 0; i < groupCards.length; i++) {
            var cg = groupCards[i]._adjustGroup;
            var mInput = groupCards[i].querySelector(".zseAdjustMouthInput");
            if (!cg || !mInput) { continue; }
            mInput.checked = !!cg.mouth;
            if (mInput.parentNode) { mInput.parentNode.classList.toggle("isOn", !!cg.mouth); }
        }
    }

    // 弹窗里改了开关后，把对应分组头部（可能处于紧凑模式被藏起来）的控件状态也同步回去~
    function syncGroupHeaderSwitches(group) {
        var box = byId("zseAdjustGroups");
        if (!box || !group) { return; }
        var cards = box.querySelectorAll(".zseAdjustGroup");
        for (var i = 0; i < cards.length; i++) {
            if (cards[i]._adjustGroup !== group) { continue; }
            var multiInput = cards[i].querySelector(".zseAdjustMultiInput");
            if (multiInput) {
                multiInput.checked = group.multiSelect !== false;
                if (multiInput.parentNode) { multiInput.parentNode.classList.toggle("isOn", group.multiSelect !== false); }
            }
            var mouthInput = cards[i].querySelector(".zseAdjustMouthInput");
            if (mouthInput) {
                mouthInput.checked = !!group.mouth;
                if (mouthInput.parentNode) { mouthInput.parentNode.classList.toggle("isOn", !!group.mouth); }
            }
            var eyeInput = cards[i].querySelector(".zseAdjustEyeInput");
            if (eyeInput) {
                eyeInput.checked = !!group.eye;
                if (eyeInput.parentNode) { eyeInput.parentNode.classList.toggle("isOn", !!group.eye); }
            }
        }
    }

    // 窄屏时三个开关收进「更多」弹窗里调，弹窗和遮罩直接复用项目现有的 showDialog 动效与背景~
    function openGroupFlagsDialog(group) {
        if (!adjustState || !group) { return; }
        showDialog(uiText("分组设置"), "", null, uiText("确定"));
        var content = byId("dialogView_content");
        if (!content) { return; }
        content.innerHTML = "";
        var wrap = document.createElement("div");
        wrap.className = "zseAdjustFlagsDialog";
        var multiSwitch = buildGroupSwitch({
            label: "多选",
            ariaLabel: "此分组允许同时选择多个元素",
            checked: group.multiSelect !== false,
            inputClass: "zseAdjustMultiInput",
            textTag: "span",
            onChange: function (checked) {
                group.multiSelect = checked;
                syncGroupHeaderSwitches(group);
            }
        });
        var mouthSwitch = buildGroupSwitch({
            label: "嘴部",
            ariaLabel: "此分组是嘴部分组（用于对口型）",
            checked: !!group.mouth,
            inputClass: "zseAdjustMouthInput",
            textTag: "span",
            onChange: function (checked) {
                group.mouth = checked;
                syncAllMouthInputs();
            }
        });
        var eyeSwitch = buildGroupSwitch({
            label: "眼睛",
            ariaLabel: "此分组是眼睛分组（用于自动眨眼）",
            checked: !!group.eye,
            inputClass: "zseAdjustEyeInput",
            textTag: "span",
            onChange: function (checked) {
                group.eye = checked;
                if (!group.eye && adjustState && Array.isArray(adjustState.closedEyes)) {
                    // 取消标记时把整组元素从公共闭眼顺序里一起摘掉，和嘴部取消标记一样干脆~
                    adjustState.closedEyes = adjustState.closedEyes.filter(function (it) {
                        return (group.items || []).indexOf(it) < 0;
                    });
                }
                syncClosedEyesState();
                renderGroups();
            }
        });
        wrap.appendChild(multiSwitch.row);
        wrap.appendChild(mouthSwitch.row);
        wrap.appendChild(eyeSwitch.row);
        content.appendChild(wrap);
    }

    // 实测分组头部平铺一排时会不会顶出容器：会挤就把三个开关收进「更多」，
    // 实在连紧凑模式都放不下时由 CSS 的 overflow-x 兜底横向滚动，绝不挤出屏幕或压扁输入框~
    function applyGroupHeaderLayout() {
        var box = byId("zseAdjustGroups");
        if (!box) { return; }
        var headers = box.querySelectorAll(".zseAdjustGroupHeader");
        for (var i = 0; i < headers.length; i++) {
            var header = headers[i];
            header.classList.remove("isCompact");
            if (header.scrollWidth > header.clientWidth + 1) {
                header.classList.add("isCompact");
            }
        }
    }

    var groupHeaderLayoutRaf = 0;
    function scheduleGroupHeaderLayout() {
        if (groupHeaderLayoutRaf) { return; }
        var raf = window.requestAnimationFrame || function (cb) { return setTimeout(cb, 16); };
        groupHeaderLayoutRaf = raf(function () {
            groupHeaderLayoutRaf = 0;
            applyGroupHeaderLayout();
        });
    }

    function renderGroups() {
        var box = byId("zseAdjustGroups");
        if (!box || !adjustState) { return; }
        var scrollTop = box.scrollTop;
        box.innerHTML = "";
        var groups = adjustState.groups || [];
        for (var gi = 0; gi < groups.length; gi++) {
            (function (gi) {
                var group = groups[gi];
                var card = document.createElement("div");
                card.className = "zseAdjustGroup";
                card._adjustGroup = group;
                var head = document.createElement("div");
                head.className = "zseAdjustGroupHeader";
                var indexEl = document.createElement("span");
                indexEl.className = "zseAdjustGroupIndex";
                indexEl.textContent = (gi + 1) + ".";
                var nameInput = document.createElement("input");
                nameInput.type = "text";
                nameInput.className = "zseAdjustNameInput zseAdjustGroupName";
                nameInput.value = group.name || "";
                nameInput.setAttribute("aria-label", uiText("分组名称"));
                nameInput.addEventListener("input", function () {
                    group.name = this.value;
                    // 两套选中项都可能挂着这个分组，改分组名时都要跟着刷新面板里的显示名~
                    if (adjustState.selected && adjustState.selected.group === group) { syncInspector(); }
                    if (adjustState.previewSelected && adjustState.previewSelected.group === group) { syncInspector(); }
                });
                nameInput.addEventListener("click", function (e) { if (e.stopPropagation) { e.stopPropagation(); } });
                head.appendChild(indexEl);
                head.appendChild(nameInput);
                // 分组是否多选：和 rowList_init 的多选参数对应，开关样式沿用项目通用的 .switchRow 那一套~
                var multiSwitch = buildGroupSwitch({
                    label: "多选",
                    ariaLabel: "此分组允许同时选择多个元素",
                    checked: group.multiSelect !== false,
                    inputClass: "zseAdjustMultiInput",
                    onChange: function (checked) {
                        group.multiSelect = checked;
                    }
                });
                // 嘴部分组标记：可以同时标记多组（抬头 / 不抬头两套嘴各标一组），
                // 对口型渲染时按当前显示 / 勾选的那一套二选一，不会两套叠着画~
                var mouthSwitch = buildGroupSwitch({
                    label: "嘴部",
                    ariaLabel: "此分组是嘴部分组（用于对口型）",
                    checked: !!group.mouth,
                    inputClass: "zseAdjustMouthInput",
                    onChange: function (checked) {
                        group.mouth = checked;
                        syncAllMouthInputs();
                    }
                });
                // 眼睛分组标记：和嘴部同一套开关样式，但可以同时标记多组（左右眼分开的立绘各标一组）~
                var eyeSwitch = buildGroupSwitch({
                    label: "眼睛",
                    ariaLabel: "此分组是眼睛分组（用于自动眨眼）",
                    checked: !!group.eye,
                    inputClass: "zseAdjustEyeInput",
                    onChange: function (checked) {
                        group.eye = checked;
                        if (!group.eye && adjustState && Array.isArray(adjustState.closedEyes)) {
                            // 取消标记时把整组元素从公共闭眼顺序里一起摘掉，和嘴部取消标记一样干脆~
                            adjustState.closedEyes = adjustState.closedEyes.filter(function (it) {
                                return (group.items || []).indexOf(it) < 0;
                            });
                        }
                        syncClosedEyesState();
                        renderGroups();
                    }
                });
                var flags = document.createElement("div");
                flags.className = "zseAdjustGroupFlags";
                flags.appendChild(multiSwitch.row);
                flags.appendChild(mouthSwitch.row);
                flags.appendChild(eyeSwitch.row);
                head.appendChild(flags);
                var moreBtn = document.createElement("button");
                moreBtn.type = "button";
                moreBtn.className = "zseAdjustBtn zseAdjustGroupMoreBtn";
                moreBtn.textContent = uiText("更多");
                moreBtn.title = uiText("分组设置");
                moreBtn.setAttribute("aria-label", uiText("分组设置"));
                moreBtn.setAttribute("aria-haspopup", "dialog");
                moreBtn.addEventListener("click", function (e) {
                    if (e.stopPropagation) { e.stopPropagation(); }
                    openGroupFlagsDialog(group);
                });
                head.appendChild(moreBtn);
                head.appendChild(makeIconButton("up", "上移分组", gi === 0, function () { moveGroup(gi, -1); }));
                head.appendChild(makeIconButton("down", "下移分组", gi === groups.length - 1, function () { moveGroup(gi, 1); }));
                //至少保留一个分组，只剩一个时删除按钮置灰
                head.appendChild(makeIconButton("trash", "删除分组", groups.length <= 1, function () { deleteGroup(gi); }));
                var strip = document.createElement("div");
                strip.className = "zseAdjustGroupItems";
                for (var ii = 0; ii < group.items.length; ii++) {
                    strip.appendChild(createItemCard(group, ii));
                }
                card.appendChild(head);
                card.appendChild(strip);
                box.appendChild(card);
            })(gi);
        }
        box.scrollTop = scrollTop;
        syncInspector();
        syncClosedEyesEntry();
        // 先同步量一次，中文界面下首帧就不会闪一下挤爆的平铺行；翻译 / 换行 / 尺寸变化后再由观察器补量~
        applyGroupHeaderLayout();
        scheduleGroupHeaderLayout();
    }

    function createItemCard(group, index) {
        var item = group.items[index];
        var source = getItemSource(item);
        var card = document.createElement("div");
        // 「分组与图层」页只做编辑：卡片只标当前聚焦元素，不做互斥勾选态~
        card.className = "zseAdjustItem";
        card._adjustItem = item;
        var thumb = document.createElement("img");
        thumb.className = "zseAdjustItemThumb";
        thumb.alt = "";
        thumb.src = (source && source.img) || "";
        thumb.setAttribute("draggable", "false");
        card.appendChild(thumb);
        var nameInput = document.createElement("input");
        nameInput.type = "text";
        nameInput.className = "zseAdjustNameInput zseAdjustItemName";
        nameInput.value = item.name || "";
        nameInput.setAttribute("aria-label", "元素名称");
        nameInput.addEventListener("input", function () {
            item.name = this.value;
            // 列表选中项或预览选中项是同一个元素时，都要把新名字同步到调节面板~
            if (adjustState.selected && adjustState.selected.item === item) { syncInspector(); }
            if (adjustState.previewSelected && adjustState.previewSelected.item === item) { syncInspector(); }
        });
        nameInput.addEventListener("click", function (e) {
            if (e.stopPropagation) { e.stopPropagation(); }
        });
        card.appendChild(nameInput);
        // 位置调节按钮：点它才聚焦这个元素并展开下方的元素调节面板，和卡片点击的互斥演练分开~
        var adjustBtn = document.createElement("button");
        adjustBtn.type = "button";
        adjustBtn.className = "zseAdjustBtn zseAdjustItemAdjustBtn";
        adjustBtn.innerHTML = ICO.adjust + "<span>调节</span>";
        adjustBtn.title = "调节元素位置";
        adjustBtn.setAttribute("aria-label", "调节元素位置");
        adjustBtn.setAttribute("aria-pressed", "false");
        adjustBtn.addEventListener("click", function (e) {
            if (e && e.stopPropagation) { e.stopPropagation(); }
            // 「调节」是开关：再点一次当前聚焦的元素就取消聚焦，点别的元素照常切过去~
            toggleAdjustItemFocus(group, item);
        });
        card._adjustBtn = adjustBtn;
        card.appendChild(adjustBtn);
        var moves = document.createElement("div");
        moves.className = "zseAdjustItemMoves";
        moves.appendChild(makeIconButton("left", "前移元素", index === 0, function () { moveItem(group, index, -1); }));
        moves.appendChild(makeIconButton("right", "后移元素", index === group.items.length - 1, function () { moveItem(group, index, 1); }));
        moves.appendChild(makeIconButton("moveTo", "移动到其他分组", adjustState.groups.length < 2, function () {
            selectAdjustItem(group, item);
            openMoveElementDialog(group, item);
        }));
        moves.appendChild(makeIconButton("trash", "删除元素", false, function () {
            confirmDeleteItem(group, item);
        }));
        card.appendChild(moves);
        // 卡片点击 = 切换这个元素的显示 / 隐藏，和调节聚焦分开，多个元素可以同时显示~
        card.addEventListener("click", function () { toggleAdjustItemVisibility(group, item); });
        return card;
    }

    // ---------- 两套独立选中项：分组与图层列表 vs 预览画布 ----------
    // 列表这套（adjustState.selected）给卡片聚焦、排序 / 重命名 / 增删等列表操作和列表侧的调节入口用；
    // 预览这套（adjustState.previewSelected）给画布虚线框、点选和拖动用，两边互不覆盖~
    // 调节面板同一时间只展示当前操作的那一套，靠 activeSelection 记着来源；
    // 这样依赖「当前选中元素」的滑条 / 重置 / 关闭按钮都能拿到对应那一套选中项~
    function getAdjustListSelection() {
        if (!adjustState || !adjustState.selected || !adjustState.selected.item) { return null; }
        return adjustState.selected;
    }

    function getAdjustPreviewSelection() {
        if (!adjustState || !adjustState.previewSelected || !adjustState.previewSelected.item) { return null; }
        return adjustState.previewSelected;
    }

    function getActiveAdjustSelection() {
        if (!adjustState) { return null; }
        if (adjustState.activeSelection === "preview") { return getAdjustPreviewSelection(); }
        return getAdjustListSelection();
    }

    // 列表侧选中（卡片上的「调节」等）：只动列表这套选中项，预览区选中的元素保持原样~
    function selectAdjustItem(group, item) {
        if (!adjustState) { return; }
        // 调节一个当前没显示的元素时，顺手把它显示出来，画板和虚框才看得到~
        if (item && !item._simPicked) { item._simPicked = true; }
        adjustState.selected = { group: group, item: item };
        adjustState.activeSelection = "list";
        adjustState.inspectorOpen = true;
        syncInspector();
        schedulePreviewDraw();
    }

    // 预览侧选中（画布点选 / 拖动）：只动预览这套选中项，分组列表里的选中项保持原样~
    // 不碰 _simPicked，也不改 adjustState.selected，两边互不串台~
    function selectPreviewItem(group, item) {
        if (!adjustState || !item) { return; }
        adjustState.previewSelected = { group: group, item: item };
        adjustState.activeSelection = "preview";
        adjustState.inspectorOpen = true;
        syncInspector();
        schedulePreviewDraw();
    }

    // 列表侧聚焦开关：同一元素再点一次就取消列表选中并收起调节面板，点别的元素切过去~
    function toggleAdjustItemFocus(group, item) {
        if (!adjustState) { return; }
        if (adjustState.inspectorOpen && adjustState.activeSelection !== "preview"
            && adjustState.selected && adjustState.selected.item === item) {
            adjustState.selected = null;
            adjustState.inspectorOpen = false;
            syncInspector();
            schedulePreviewDraw();
            return;
        }
        selectAdjustItem(group, item);
    }

    // 预览侧聚焦开关：只切换预览选中项，列表侧的选中卡片保持不动~
    function togglePreviewItemFocus(group, item) {
        if (!adjustState || !group || !item) { return; }
        if (adjustState.inspectorOpen && adjustState.activeSelection === "preview"
            && adjustState.previewSelected && adjustState.previewSelected.item === item) {
            adjustState.previewSelected = null;
            adjustState.inspectorOpen = false;
            syncInspector();
            schedulePreviewDraw();
            return;
        }
        selectPreviewItem(group, item);
    }

    // 显示 / 隐藏开关：尊重分组「多选」设置——没开多选的分组点另一个元素时先关掉同组原来的显示，只留一个~
    function toggleAdjustItemVisibility(group, item) {
        if (!adjustState || !item) { return; }
        var nextShown = !item._simPicked;
        if (nextShown && group && group.multiSelect === false) {
            var items = group.items || [];
            for (var i = 0; i < items.length; i++) {
                if (items[i] !== item) { items[i]._simPicked = false; }
            }
        }
        item._simPicked = nextShown;
        refreshAdjustFocusCards();
        schedulePreviewDraw();
    }

    function smoothScrollAdjustBox(el, top, left) {
        if (!el) { return; }
        if (typeof el.scrollTo === "function") {
            try {
                var opts = { behavior: "smooth" };
                if (typeof top === "number") { opts.top = top; }
                if (typeof left === "number") { opts.left = left; }
                el.scrollTo(opts);
                return;
            } catch (e) { }
        }
        if (typeof top === "number") { el.scrollTop = top; }
        if (typeof left === "number") { el.scrollLeft = left; }
    }

    // 画板点了某个元素后，把下面列表平滑滚到它所在分组和卡片；只滚列表和横排容器，不动整页~
    function scrollAdjustItemIntoView(group, item) {
        if (!adjustState || !group || !item) { return; }
        var box = byId("zseAdjustGroups");
        if (!box) { return; }
        var groupCards = box.children || [];
        var groupCard = null;
        var itemCard = null;
        for (var gi = 0; gi < groupCards.length; gi++) {
            var gc = groupCards[gi];
            if (!gc || gc._adjustGroup !== group) { continue; }
            groupCard = gc;
            var cards = gc.querySelectorAll(".zseAdjustItem");
            for (var ii = 0; ii < cards.length; ii++) {
                if (cards[ii]._adjustItem === item) { itemCard = cards[ii]; break; }
            }
            break;
        }
        if (!groupCard || !itemCard) { return; }
        var boxRect = box.getBoundingClientRect();
        var gcRect = groupCard.getBoundingClientRect();
        var groupTop = gcRect.top - boxRect.top + box.scrollTop;
        var groupHeight = gcRect.height;
        var pad = 10;
        var viewH = box.clientHeight;
        var targetTop = box.scrollTop;
        var groupBottom = groupTop + groupHeight;
        var fullyVisible = groupTop >= box.scrollTop + pad && groupBottom <= box.scrollTop + viewH - pad;
        if (!fullyVisible) {
            if (groupHeight <= viewH - pad * 2) {
                // 分组能完整放下时尽量居中，省得只露个边角~
                targetTop = groupTop - (viewH - groupHeight) / 2;
            } else {
                // 分组太高时优先把分组头和元素卡片露出来~
                var itemRectNow = itemCard.getBoundingClientRect();
                var itemTop = itemRectNow.top - boxRect.top + box.scrollTop;
                targetTop = itemTop - pad;
            }
            if (targetTop < 0) { targetTop = 0; }
            var maxTop = Math.max(0, box.scrollHeight - box.clientHeight);
            if (targetTop > maxTop) { targetTop = maxTop; }
            smoothScrollAdjustBox(box, targetTop, null);
        }
        // 组内横排太长时，把卡片本身也横向平滑滚到可视区中间~
        var strip = groupCard.querySelector(".zseAdjustGroupItems");
        if (strip) {
            var stripRect = strip.getBoundingClientRect();
            var itemRect = itemCard.getBoundingClientRect();
            var targetLeft = strip.scrollLeft + (itemRect.left - stripRect.left)
                - (strip.clientWidth - itemCard.offsetWidth) / 2;
            var maxLeft = Math.max(0, strip.scrollWidth - strip.clientWidth);
            if (targetLeft < 0) { targetLeft = 0; }
            if (targetLeft > maxLeft) { targetLeft = maxLeft; }
            if (Math.abs(targetLeft - strip.scrollLeft) > 1) {
                smoothScrollAdjustBox(strip, null, targetLeft);
            }
        }
    }

    // 标记卡片显示态和列表侧当前选中的元素：显示态可以多个，列表选中一次只亮一个，
    // 只看列表自己的选中项，预览区的选中不会影响这里~
    function refreshAdjustFocusCards() {
        var cards = document.querySelectorAll("#zseAdjustGroups .zseAdjustItem");
        var listSel = getAdjustListSelection();
        var target = listSel ? listSel.item : null;
        for (var i = 0; i < cards.length; i++) {
            var cardItem = cards[i]._adjustItem;
            cards[i].classList.toggle("isShown", !!(cardItem && cardItem._simPicked));
            var active = !!target && cardItem === target;
            cards[i].classList.toggle("isFocused", active);
            var btn = cards[i]._adjustBtn;
            if (!btn) { continue; }
            btn.classList.toggle("isPrimary", active);
            btn.setAttribute("aria-pressed", active ? "true" : "false");
        }
    }

    // ---------- 「分组与图层」里的互斥演练 ----------
    // 点元素卡片时，按真实生效的互斥规则（内置 actorHooks 或本机保存的规则）和多选设置演一遍，
    // 把被清掉 / 被选中的元素状态直接标到卡片上，方便在这里测试自己写的互斥逻辑~
    // 演练状态记在元素的 _simPicked 上，不参与「应用」保存；下次点击继续沿用，和真实面板累计勾选一个道理~
    function clickAdjustItem(group, item) {
        if (!adjustState) { return; }
        simulateAdjustItemPick(group, item);
    }

    function makeSimItemStyle() {
        return {
            backgroundColor: "",
            color: "",
            setProperty: function (name, value) { this[name] = value; },
            removeProperty: function (name) { this[name] = ""; }
        };
    }

    // 把调整页当前的分组 / 元素包成一份虚拟列表，字段和真实 allRowLists 一致，
    // 规则里的 getListSelectStateByID / clearTheRowListState 等就都能直接跑~
    function buildAdjustSimContext() {
        var reference = buildMutexReference();
        var refGroups = reference.groups || [];
        var groups = (adjustState && adjustState.groups) || [];
        var lists = [];
        for (var gi = 0; gi < groups.length; gi++) {
            var group = groups[gi] || {};
            var refGroup = refGroups[gi] || {
                id: groupDisplayName(group),
                name: groupDisplayName(group),
                items: []
            };
            var multiDefault = group.multiSelect !== false;
            var list = {
                id: String(refGroup.id != null ? refGroup.id : ""),
                theTitle: {
                    innerText: (group._simTitleText != null)
                        ? String(group._simTitleText)
                        : String(refGroup.name || groupDisplayName(group)),
                    style: { display: "" }
                },
                items: [],
                multiSelectDefault: multiDefault,
                // 演练严格按分组自己的「多选」开关走：没开多选的分组只能单选~
                isAbleToSelectMulti: multiDefault,
                addLocation: "#setView",
                style: { display: group._simHidden ? "none" : "" },
                _tempState: [],
                _adjustGroup: group
            };
            var adjustItems = group.items || [];
            var refItems = refGroup.items || [];
            for (var ii = 0; ii < adjustItems.length; ii++) {
                var adjustItem = adjustItems[ii];
                var refItem = refItems[ii] || {};
                var vItem = {
                    id: String(refItem.id != null ? refItem.id : (adjustItem.itemId || adjustItem.ref || "")),
                    name: String(refItem.name != null ? refItem.name : itemDisplayName(adjustItem)),
                    img: refItem.img || "",
                    isSelected: !!adjustItem._simPicked,
                    addTarget: list,
                    style: makeSimItemStyle(),
                    _adjustItem: adjustItem
                };
                list.items.push(vItem);
            }
            lists.push(list);
        }
        return { lists: lists, host: null, state: adjustState };
    }

    // 规则宿主：只负责在虚拟列表上做勾选 / 清空 / 显隐，规则编译执行全部交给 zseMutexEngine~
    function makeAdjustSimHost(context) {
        var lists = context.lists;

        function findList(title) {
            for (var i = 0; i < lists.length; i++) {
                if (lists[i].id == title) { return lists[i]; }
            }
            return null;
        }

        function eachMatchingItem(id, fn) {
            for (var li = 0; li < lists.length; li++) {
                var items = lists[li].items || [];
                for (var ii = 0; ii < items.length; ii++) {
                    if (items[ii].id == id) { fn(items[ii], lists[li]); }
                }
            }
        }

        function paintItem(item, on) {
            if (on) {
                item.style.setProperty("background-color", "var(--color-primary)");
                item.style.color = "#fff";
            } else {
                item.style.backgroundColor = "";
                item.style.color = "";
            }
        }

        return {
            getSelectedItem: function (title) {
                var list = findList(title);
                if (!list) { return null; }
                for (var i = 0; i < list.items.length; i++) {
                    if (list.items[i].isSelected) { return list.items[i]; }
                }
                return null;
            },
            getItemState: function (id) {
                var found = false;
                eachMatchingItem(id, function (item) {
                    if (item.isSelected) { found = true; }
                });
                return found;
            },
            clearList: function (title) {
                var list = findList(title);
                if (!list) { return; }
                for (var i = 0; i < list.items.length; i++) {
                    list.items[i].isSelected = false;
                    paintItem(list.items[i], false);
                }
            },
            changeListVisibility: function (title, causeTarget, show) {
                var list = findList(title);
                if (!list) { return; }
                var group = list._adjustGroup;
                if (causeTarget) {
                    var suffix = "（" + causeTarget + "后使用）";
                    var titleText = String(list.theTitle.innerText || "");
                    list.theTitle.innerText = show
                        ? titleText.replace(suffix, "")
                        : titleText.replace(suffix, "") + suffix;
                    if (group) { group._simTitleText = list.theTitle.innerText; }
                } else {
                    list.theTitle.style.display = show ? "" : "none";
                }
                if (!show) {
                    if (list.style.display !== "none") {
                        var cachedVirtual = [];
                        var cachedAdjust = [];
                        for (var i = 0; i < list.items.length; i++) {
                            var item = list.items[i];
                            if (item.isSelected) {
                                cachedVirtual.push(item);
                                if (item._adjustItem) { cachedAdjust.push(item._adjustItem); }
                            }
                            item.isSelected = false;
                            paintItem(item, false);
                        }
                        list._tempState = cachedVirtual;
                        if (group) { group._simTemp = cachedAdjust; }
                    }
                    list.style.display = "none";
                    if (group) { group._simHidden = true; }
                } else {
                    list.style.display = "flex";
                    if (group) {
                        // 上一次隐藏时缓存的勾选在虚拟列表重建后靠调整项对象对回来~
                        var cached = group._simTemp || [];
                        for (var c = 0; c < cached.length; c++) {
                            for (var j = 0; j < list.items.length; j++) {
                                if (list.items[j]._adjustItem === cached[c]) {
                                    list.items[j].isSelected = true;
                                    paintItem(list.items[j], true);
                                }
                            }
                        }
                        group._simTemp = [];
                        group._simHidden = false;
                    }
                    for (var t = 0; t < list._tempState.length; t++) {
                        list._tempState[t].isSelected = true;
                        paintItem(list._tempState[t], true);
                    }
                    list._tempState = [];
                }
            },
            selectItem: function (id, selected) {
                eachMatchingItem(id, function (item) {
                    item.isSelected = !!selected;
                    paintItem(item, item.isSelected);
                });
            },
            tip: function (msg, dur, color) {
                if (typeof window.tip === "function") { window.tip(msg, dur, color); }
            },
            getLists: function () { return lists; }
        };
    }

    function reportAdjustRuleError(info) {
        var message = (info && info.message) ? String(info.message) : "规则运行出错";
        if (info && info.line) { message += "（第 " + info.line + " 行）"; }
        if (typeof window.tip === "function") {
            window.tip("互斥规则：" + message, 3600, "#ff6b6b");
        }
        if (typeof console !== "undefined" && console.error) {
            console.error("[互斥逻辑演练] " + message);
        }
    }

    // 手写 / 蓝图规则统一走现有执行引擎，这里只换一份指向调整页虚拟列表的宿主~
    function runAdjustEngineRule(source, context, clickVItem) {
        var engine = window.zseMutexEngine;
        if (!engine || typeof engine.createHook !== "function") {
            if (typeof window.tip === "function") {
                window.tip("互斥执行引擎没有加载，没法演练规则的说~", 3000, "#ff6b6b");
            }
            return false;
        }
        var reported = false;
        var hook = engine.createHook(source, context.host, {
            onError: function (info) {
                if (reported) { return; }
                reported = true;
                reportAdjustRuleError(info);
            }
        });
        if (typeof hook !== "function") { return false; }
        hook(clickVItem);
        return true;
    }

    // 内置立绘原本的 actorHooks：直接跑结构读取时保留的沙盒 iframe 里的原版函数，
    // 这样脚本里额外定义的小工具函数也能一起用，不用重新抄一份~
    function runAdjustBuiltinHook(sandbox, context, clickVItem) {
        var win = sandbox && sandbox.win;
        var hooks = win && win.actorHooks;
        if (!hooks) { return false; }
        var hook = sandbox.actorName ? hooks[sandbox.actorName] : null;
        if (typeof hook !== "function") {
            for (var key in hooks) {
                if (Object.prototype.hasOwnProperty.call(hooks, key) && typeof hooks[key] === "function") {
                    hook = hooks[key];
                    break;
                }
            }
        }
        if (typeof hook !== "function") { return false; }
        var host = context.host;
        win.allRowLists = context.lists;
        // 把 iframe 里的同名辅助函数临时接到演练宿主上，脚本自带的小函数就跟着虚拟列表跑~
        win.getListSelectStateByID = function (title) { return host.getSelectedItem(String(title)); };
        win.getItemStateByID = function (id) { return host.getItemState(id); };
        win.clearTheRowListState = function (title) { host.clearList(String(title)); };
        win.changeTheRowListState = function (title, causeTarget, isShow) {
            host.changeListVisibility(String(title), causeTarget == null ? "" : String(causeTarget),
                isShow === undefined ? true : !!isShow);
        };
        win.selectItemByID = function (id, isSelect) { host.selectItem(id, isSelect !== false); };
        win.tip = function (msg, dur, color) { host.tip(msg, dur, color); };
        win.render = function () { };
        win.syncAllRowListStyles = function () { };
        win.isAbleToUse = function () { };
        win.actorHooksEnabled = true;
        try {
            hook(clickVItem);
        } catch (err) {
            reportAdjustRuleError({ message: "运行出错：" + (err && err.message ? err.message : String(err)) });
        }
        return true;
    }

    // 判断当前生效的是哪条规则：本机保存过就只看本机规则（空字符串表示故意不跑），
    // 没保存过才回到内置立绘原本的 actorHooks~
    function runAdjustSimRule(context, clickVItem) {
        var state = context && context.state;
        if (!state) { return; }
        var hooksEnabled = (typeof actorHooksEnabled === "undefined") ? true : !!actorHooksEnabled;
        // 关掉「自动适配人物图层」后真实面板也不跑演员规则，这里跟着跳过~
        if (!hooksEnabled) { return; }
        var store = window.zseMutexStore;
        var rule = (store && typeof store.getRule === "function") ? store.getRule(state.actorKey) : null;
        if (rule && typeof rule.source === "string") {
            if (!rule.source.trim()) { return; }
            runAdjustEngineRule(rule.source, context, clickVItem);
            return;
        }
        if (state.kind !== "builtin") { return; }
        // 没有自带 actorHooks 的内置立绘不跑任何自动规则，直接按分组多选设置处理~
        if (!state.raw || !state.raw.hasBuiltinHook) { return; }
        var sandbox = state.raw._ruleSandbox;
        if (sandbox && runAdjustBuiltinHook(sandbox, context, clickVItem)) { return; }
        // 沙盒不在时退回用引擎编译捕获到的源码，保证还能演一遍~
        var fallbackSource = state.raw.hookSource || "";
        if (!fallbackSource && window.zseMutexRuntime && typeof window.zseMutexRuntime.getBuiltinSource === "function") {
            fallbackSource = window.zseMutexRuntime.getBuiltinSource(state.actorKey) || "";
        }
        if (fallbackSource && fallbackSource.trim()) {
            runAdjustEngineRule(fallbackSource, context, clickVItem);
        }
    }

    function refreshAdjustPickedCards() {
        var cards = document.querySelectorAll("#zseAdjustGroups .zseAdjustItem");
        for (var i = 0; i < cards.length; i++) {
            var cardItem = cards[i]._adjustItem;
            cards[i].classList.toggle("isPicked", !!(cardItem && cardItem._simPicked));
        }
    }

    function simulateAdjustItemPick(group, item) {
        if (!adjustState || !group || !item) { return; }
        var context = buildAdjustSimContext();
        var vList = null;
        var vItem = null;
        for (var li = 0; li < context.lists.length; li++) {
            if (context.lists[li]._adjustGroup === group) { vList = context.lists[li]; break; }
        }
        if (!vList) { return; }
        for (var ii = 0; ii < vList.items.length; ii++) {
            if (vList.items[ii]._adjustItem === item) { vItem = vList.items[ii]; break; }
        }
        if (!vItem) { return; }
        context.host = makeAdjustSimHost(context);

        // 严格按分组的多选开关：开了多选就在原状态上切换；
        // 没开多选的分组先把同组其它元素的勾选清掉，再切换被点的这一项~
        var allowMulti = !!vList.isAbleToSelectMulti;
        if (!allowMulti) {
            for (var ci = 0; ci < vList.items.length; ci++) {
                if (vList.items[ci] !== vItem) { vList.items[ci].isSelected = false; }
            }
        }
        vItem.isSelected = !vItem.isSelected;

        runAdjustSimRule(context, vItem);

        // 规则跑完，把虚拟列表里的勾选结果同步回调整页的元素上~
        for (var lj = 0; lj < context.lists.length; lj++) {
            var listItems = context.lists[lj].items || [];
            for (var ij = 0; ij < listItems.length; ij++) {
                if (listItems[ij]._adjustItem) {
                    listItems[ij]._adjustItem._simPicked = !!listItems[ij].isSelected;
                }
            }
        }
        refreshAdjustPickedCards();
        // 画板预览也按演练后的勾选状态重绘，多选 / 被规则取消的图层立刻能看出来~
        schedulePreviewDraw();
    }

    function moveGroup(index, delta) {
        if (!adjustState) { return; }
        var arr = adjustState.groups;
        var target = index + delta;
        if (target < 0 || target >= arr.length) { return; }
        var tmp = arr[index];
        arr[index] = arr[target];
        arr[target] = tmp;
        renderGroups();
        schedulePreviewDraw();
    }

    function moveItem(group, index, delta) {
        if (!adjustState) { return; }
        var arr = group.items;
        var target = index + delta;
        if (target < 0 || target >= arr.length) { return; }
        var tmp = arr[index];
        arr[index] = arr[target];
        arr[target] = tmp;
        renderGroups();
        schedulePreviewDraw();
    }

    function addNewGroup() {
        if (!adjustState) { return; }
        var groups = adjustState.groups;
        var baseName = DEFAULT_GROUP_NAME;
        var name = baseName;
        var no = 2;
        var exists = true;
        while (exists) {
            exists = false;
            for (var i = 0; i < groups.length; i++) {
                if (groups[i].name === name) { exists = true; break; }
            }
            if (exists) { name = baseName + no; no++; }
        }
        groups.push({
            key: makeNewGroupKey(),
            srcIndex: null,
            name: name,
            multiSelect: true,
            mouth: false,
            eye: false,
            items: []
        });
        renderGroups();
        var box = byId("zseAdjustGroups");
        if (box) { box.scrollTop = box.scrollHeight; }
        schedulePreviewDraw();
    }

    // ---------- 插入素材：从本机选图片，再挑一个目标分组加进去 ----------
    function ensureInsertAssetInput() {
        var input = byId("zseAdjustInsertInput");
        if (input) { return input; }
        input = document.createElement("input");
        input.type = "file";
        input.id = "zseAdjustInsertInput";
        // 常见图片格式都交给系统选择器过滤，支持一次多选~
        input.accept = "image/*";
        input.multiple = true;
        input.setAttribute("multiple", "multiple");
        input.style.display = "none";
        input.addEventListener("change", function () {
            var files = [];
            var picked = input.files || [];
            for (var i = 0; i < picked.length; i++) { files.push(picked[i]); }
            input.value = "";
            if (files.length) { startInsertAssets(files); }
        });
        document.body.appendChild(input);
        return input;
    }

    function openInsertAssetPicker() {
        if (!adjustState) { return; }
        var input = ensureInsertAssetInput();
        input.value = "";
        input.click();
    }

    function isImageFile(file) {
        if (!file) { return false; }
        var type = String(file.type || "").toLowerCase();
        if (type.indexOf("image/") === 0) { return true; }
        // 个别安卓文件选择器给不出 MIME，按扩展名兜底判断~
        var name = String(file.name || "").toLowerCase();
        return /\.(png|jpe?g|webp|gif|bmp|svg|avif|ico)$/.test(name);
    }

    function readInsertImageFile(file, callback) {
        var reader = new FileReader();
        reader.onload = function () {
            var dataUrl = String(reader.result || "");
            if (!dataUrl) { callback(null); return; }
            var img = new Image();
            img.onload = function () {
                var w = Number(img.naturalWidth) || Number(img.width) || 0;
                var h = Number(img.naturalHeight) || Number(img.height) || 0;
                if (!(w > 0)) { w = 100; }
                if (!(h > 0)) { h = 100; }
                callback({
                    dataUrl: dataUrl,
                    width: w,
                    height: h,
                    fileName: String(file.name || "")
                });
            };
            img.onerror = function () { callback(null); };
            img.src = dataUrl;
        };
        reader.onerror = function () { callback(null); };
        reader.readAsDataURL(file);
    }

    function startInsertAssets(files) {
        if (!adjustState || !files || !files.length) { return; }
        showLoading("正在读取素材…");
        var results = [];
        var skipped = 0;
        var index = 0;
        function next() {
            if (index >= files.length) {
                hideLoading();
                if (!adjustState) { return; }
                if (!results.length) {
                    showDialog("插入素材", "这些文件里没有读到可用的图片素材，换几张常见格式的图片再试试的说~");
                    return;
                }
                if (skipped > 0) {
                    tip("有 " + skipped + " 个文件不是支持的图片，已经跳过了", 2500);
                }
                promptInsertTargetGroup(results);
                return;
            }
            var file = files[index++];
            if (!isImageFile(file)) {
                skipped++;
                next();
                return;
            }
            readInsertImageFile(file, function (photo) {
                if (photo) { results.push(photo); }
                else { skipped++; }
                next();
            });
        }
        next();
    }

    function promptInsertTargetGroup(incoming) {
        if (!adjustState) { return; }
        var groups = adjustState.groups || [];
        var choices = [];
        for (var gi = 0; gi < groups.length; gi++) {
            (function (group) {
                choices.push({
                    label: (gi + 1) + ". " + groupDisplayName(group),
                    onPick: function () { insertAssetsIntoGroup(group, incoming); }
                });
            })(groups[gi]);
        }
        showChoiceDialog("插入素材",
            "已选择 " + incoming.length + " 张图片，请选择要插入到哪个分组：",
            choices, null);
    }

    function getAdjustCanvasSize() {
        if (!adjustState) { return { width: 1082, height: 1650 }; }
        var src = adjustState.kind === "custom" ? (adjustState.record || {}) : (adjustState.raw || {});
        return {
            width: Number(src.canvasWidth) || 1082,
            height: Number(src.canvasHeight) || 1650
        };
    }

    function makeInsertedToken() {
        insertAssetSeed++;
        return Date.now().toString(36) + "_" + insertAssetSeed.toString(36);
    }

    function fileBaseName(fileName) {
        return String(fileName || "").replace(/^.*[\\/]/, "").replace(/\.[^.]+$/, "").trim();
    }

    function makeUniqueAssetName(fileName) {
        var used = {};
        var groups = (adjustState && adjustState.groups) || [];
        for (var gi = 0; gi < groups.length; gi++) {
            var items = groups[gi].items || [];
            for (var ii = 0; ii < items.length; ii++) {
                used[itemDisplayName(items[ii])] = true;
            }
        }
        var base = fileBaseName(fileName);
        if (!base) {
            var autoNo = 1;
            while (used["素材" + autoNo]) { autoNo++; }
            return "素材" + autoNo;
        }
        if (!used[base]) { return base; }
        var no = 2;
        while (used[base + " (" + no + ")"]) { no++; }
        return base + " (" + no + ")";
    }

    function insertAssetsIntoGroup(group, incoming) {
        if (!adjustState || !group || !incoming || !incoming.length) { return; }
        var canvasSize = getAdjustCanvasSize();
        var layers = null;
        if (adjustState.kind === "custom") {
            if (!adjustState.record) { adjustState.record = { layers: [] }; }
            if (!adjustState.record.layers) { adjustState.record.layers = []; }
            layers = adjustState.record.layers;
        }
        var firstAdded = null;
        var added = 0;
        for (var i = 0; i < incoming.length; i++) {
            var photo = incoming[i];
            var name = makeUniqueAssetName(photo.fileName);
            // 插入的素材先按原图尺寸居中摆放，想挪位置就用下方的 X / Y 偏移~
            var x = Math.round((canvasSize.width - photo.width) / 2);
            var y = Math.round((canvasSize.height - photo.height) / 2);
            var item = null;
            if (adjustState.kind === "custom") {
                // 自定义 PSD：追加成一个新的图层，配置里用 layerIndex 指过去~
                var layerIndex = layers.length;
                layers.push({
                    uid: "zseInsertedLayer_" + makeInsertedToken(),
                    name: name,
                    path: name,
                    folderPath: "",
                    folderName: "",
                    x: x,
                    y: y,
                    width: photo.width,
                    height: photo.height,
                    hidden: false,
                    // 导入的素材默认不选中，等用户自己点选后再显示~
                    visible: false,
                    img: photo.dataUrl
                });
                item = {
                    layerIndex: layerIndex,
                    name: name,
                    dx: 0,
                    dy: 0,
                    scale: 1,
                    opacity: 1,
                    flipX: false,
                    rotation: 0,
                    _simPicked: false
                };
            } else {
                // 内置 / 外部 PSD 立绘：素材直接跟着本机调整记录走，不碰仓库里的 js~
                var token = makeInsertedToken();
                item = {
                    ref: "ins:" + token,
                    itemId: "zseInsertedItem_" + token,
                    name: name,
                    dx: 0,
                    dy: 0,
                    scale: 1,
                    opacity: 1,
                    flipX: false,
                    rotation: 0,
                    inserted: true,
                    img: photo.dataUrl,
                    x: x,
                    y: y,
                    width: photo.width,
                    height: photo.height,
                    _simPicked: false
                };
            }
            group.items.push(item);
            added++;
            if (!firstAdded) { firstAdded = item; }
        }
        if (firstAdded) {
            // 只在列表这套选中项里聚焦新插入的素材，不碰预览区自己的选中项~
            adjustState.selected = { group: group, item: firstAdded };
        }
        renderGroups();
        schedulePreviewDraw();
        if (added > 0) {
            tip("已插入 " + added + " 个素材，点「应用」保存到本机的说~", 2500);
        }
    }

    // ---------- 移动元素 / 删除分组（统一使用项目现有的 showChoiceDialog 弹窗） ----------
    function escapeHtmlText(text) {
        return String(text == null ? "" : text)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#39;");
    }

    function groupDisplayName(group) {
        return String(group && group.name != null ? group.name : "").trim() || "未命名分组";
    }

    function itemDisplayName(item) {
        return String(item && item.name != null ? item.name : "").trim() || "未命名元素";
    }

    function buildOtherGroupChoices(excludedGroup) {
        var choices = [];
        var groups = adjustState ? adjustState.groups : [];
        for (var gi = 0; gi < groups.length; gi++) {
            if (groups[gi] === excludedGroup) { continue; }
            choices.push({ label: (gi + 1) + ". " + groupDisplayName(groups[gi]), group: groups[gi] });
        }
        return choices;
    }

    function openMoveElementDialog(sourceGroup, item) {
        if (!adjustState) { return; }
        var others = buildOtherGroupChoices(sourceGroup);
        if (!others.length) { return; }
        var choices = [];
        for (var i = 0; i < others.length; i++) {
            (function (other) {
                choices.push({
                    label: other.label,
                    onPick: function () { moveItemToGroup(sourceGroup, item, other.group); }
                });
            })(others[i]);
        }
        showChoiceDialog("移动元素",
            "把元素「" + escapeHtmlText(itemDisplayName(item)) + "」移动到：",
            choices, null);
    }

    function moveItemToGroup(sourceGroup, item, targetGroup) {
        if (!adjustState || !sourceGroup || !targetGroup || sourceGroup === targetGroup) { return; }
        var idx = sourceGroup.items.indexOf(item);
        if (idx < 0) { return; }
        sourceGroup.items.splice(idx, 1);
        targetGroup.items.push(item);
        // 搬到另一个眼睛分组还能继续当闭眼元素；搬到不是眼睛的分组就从公共闭眼顺序里摘掉~
        if (!targetGroup.eye && adjustState && Array.isArray(adjustState.closedEyes)) {
            var cIdx = adjustState.closedEyes.indexOf(item);
            if (cIdx >= 0) { adjustState.closedEyes.splice(cIdx, 1); }
        }
        item.closedEye = false;
        syncClosedEyesState();
        // 搬到别的分组只是换归属分组，两套选中项里挂着这个元素的话一起把分组指针更新，元素本身不换~
        if (adjustState.selected && adjustState.selected.item === item) {
            adjustState.selected.group = targetGroup;
        }
        if (adjustState.previewSelected && adjustState.previewSelected.item === item) {
            adjustState.previewSelected.group = targetGroup;
        }
        renderGroups();
        schedulePreviewDraw();
    }

    // ---------- 删除元素：统一走现有确认弹窗，确认后才真的从分组里移除 ----------
    function confirmDeleteItem(group, item) {
        if (!adjustState || !group || !item) { return; }
        showConfirmView("删除元素",
            "确定要删除元素「" + escapeHtmlText(itemDisplayName(item)) + "」吗？\n"
            + "删除后会从当前分组里移除，点「应用」后就不能恢复的说~",
            function () {
                if (!adjustState) { return; }
                var idx = group.items.indexOf(item);
                if (idx < 0) { return; }
                group.items.splice(idx, 1);
                if (adjustState && Array.isArray(adjustState.closedEyes)) {
                    var cIdx = adjustState.closedEyes.indexOf(item);
                    if (cIdx >= 0) { adjustState.closedEyes.splice(cIdx, 1); }
                }
                syncClosedEyesState();
                // 内置 / 外部 PSD 立绘：把删掉的原始图层记下来，免得下次打开被当成新增图层补回来~
                if (adjustState.kind === "builtin" && item.ref && !item.inserted) {
                    if (!adjustState.removedRefs) { adjustState.removedRefs = {}; }
                    adjustState.removedRefs[String(item.ref)] = true;
                }
                // 删除后各自那套选中项如果挂的是被删元素，就各自换成同组相邻项或初始项~
                if (adjustState.selected && adjustState.selected.item === item) {
                    if (group.items.length) {
                        adjustState.selected = {
                            group: group,
                            item: group.items[Math.min(idx, group.items.length - 1)]
                        };
                    } else {
                        adjustState.selected = pickInitialSelection(adjustState.groups);
                    }
                }
                if (adjustState.previewSelected && adjustState.previewSelected.item === item) {
                    if (group.items.length) {
                        adjustState.previewSelected = {
                            group: group,
                            item: group.items[Math.min(idx, group.items.length - 1)]
                        };
                    } else {
                        adjustState.previewSelected = pickInitialSelection(adjustState.groups);
                    }
                }
                renderGroups();
                schedulePreviewDraw();
            });
    }

    function removeGroup(group) {
        if (!adjustState) { return; }
        var groups = adjustState.groups;
        var idx = groups.indexOf(group);
        if (idx < 0) { return; }
        groups.splice(idx, 1);
        if (adjustState.selected && adjustState.selected.group === group) {
            adjustState.selected = pickInitialSelection(groups);
        }
        if (adjustState.previewSelected && adjustState.previewSelected.group === group) {
            adjustState.previewSelected = pickInitialSelection(groups);
        }
    }

    function absorbAndRemoveGroup(sourceGroup, targetGroup) {
        if (!adjustState || !sourceGroup || !targetGroup || sourceGroup === targetGroup) { return; }
        var moved = sourceGroup.items.slice();
        for (var i = 0; i < moved.length; i++) {
            var item = moved[i];
            targetGroup.items.push(item);
            // 并到眼睛分组里可以继续当闭眼元素；并到非眼睛分组就摘掉，免得闭眼顺序里留着看不见的项~
            if (!targetGroup.eye && adjustState && Array.isArray(adjustState.closedEyes)) {
                var cIdx = adjustState.closedEyes.indexOf(item);
                if (cIdx >= 0) { adjustState.closedEyes.splice(cIdx, 1); }
            }
            if (adjustState.selected && adjustState.selected.item === item) {
                adjustState.selected.group = targetGroup;
            }
            if (adjustState.previewSelected && adjustState.previewSelected.item === item) {
                adjustState.previewSelected.group = targetGroup;
            }
        }
        sourceGroup.items = [];
        syncClosedEyesState();
        removeGroup(sourceGroup);
        renderGroups();
        schedulePreviewDraw();
    }

    function deleteGroup(index) {
        if (!adjustState) { return; }
        var groups = adjustState.groups;
        if (groups.length <= 1) {
            tip("至少要保留一个分组");
            return;
        }
        var group = groups[index];
        if (!group) { return; }
        // 删除分组前先弹确认警告，确认后才继续；里面有元素时再让用户选要把元素挪去哪个分组~
        var warnText = "确定要删除分组「" + escapeHtmlText(groupDisplayName(group)) + "」吗？\n"
            + (group.items.length
                ? "这个分组里还有 " + group.items.length + " 个元素，确认后要选择把它们移到哪个分组，删掉的分组点「应用」后就不能恢复的说~"
                : "删掉的分组点「应用」后就不能恢复的说~");
        showConfirmView("删除分组", warnText, function () {
            if (!adjustState || adjustState.groups.indexOf(group) < 0) { return; }
            if (!group.items.length) {
                removeGroup(group);
                renderGroups();
                schedulePreviewDraw();
                return;
            }
            var others = buildOtherGroupChoices(group);
            var choices = [];
            for (var i = 0; i < others.length; i++) {
                (function (other) {
                    choices.push({
                        label: other.label,
                        onPick: function () { absorbAndRemoveGroup(group, other.group); }
                    });
                })(others[i]);
            }
            showChoiceDialog("删除分组",
                "分组「" + escapeHtmlText(groupDisplayName(group)) + "」里还有 " + group.items.length
                + " 个元素，请选择要把这些元素移到哪个分组：",
                choices, null);
        });
    }

    // ---------- 位置偏移面板 ----------
    function syncInspector() {
        var x = byId("zseAdjustOffsetX");
        var y = byId("zseAdjustOffsetY");
        var scaleEl = byId("zseAdjustScale");
        var opacityEl = byId("zseAdjustOpacity");
        var rotationEl = byId("zseAdjustRotation");
        var flipBtn = byId("zseAdjustFlipX");
        var selectedName = byId("zseAdjustSelectedName");
        var xText = byId("zseAdjustOffsetXText");
        var yText = byId("zseAdjustOffsetYText");
        var scaleText = byId("zseAdjustScaleText");
        var opacityText = byId("zseAdjustOpacityText");
        var rotationText = byId("zseAdjustRotationText");
        var flipText = byId("zseAdjustFlipXText");
        var resetBtn = byId("zseAdjustOffsetReset");
        var inspector = byId("zseAdjustInspector");
        // 调节面板跟着当前操作的那套选中项走：从列表点「调节」就用列表选中项，
        // 从预览画布点选 / 拖动就用预览选中项，两边互不串~
        var sel = getActiveAdjustSelection();
        // 元素调节面板只在点了卡片「调节」按钮（或直接拖画板元素）后显示，收起时给列表多留点空间~
        if (inspector) { inspector.style.display = (sel && adjustState.inspectorOpen) ? "" : "none"; }
        refreshAdjustFocusCards();
        // 滑条边界每次同步面板时都按当前画布尺寸刷新，保证拖动和滑条用同一套上限~
        var offsetLimits = applyOffsetLimitsToInputs(x, y);
        if (!sel) {
            if (x) { x.disabled = true; x.value = 0; }
            if (y) { y.disabled = true; y.value = 0; }
            if (scaleEl) { scaleEl.disabled = true; scaleEl.value = 100; }
            if (opacityEl) { opacityEl.disabled = true; opacityEl.value = 100; }
            if (rotationEl) { rotationEl.disabled = true; rotationEl.value = 0; }
            if (flipBtn) { flipBtn.disabled = true; flipBtn.classList.remove("isPrimary"); flipBtn.setAttribute("aria-pressed", "false"); }
            if (xText) { xText.textContent = "0px"; }
            if (yText) { yText.textContent = "0px"; }
            if (scaleText) { scaleText.textContent = "100%"; }
            if (opacityText) { opacityText.textContent = "100%"; }
            if (rotationText) { rotationText.textContent = "0°"; }
            if (flipText) { flipText.textContent = "未翻转"; }
            if (resetBtn) { resetBtn.disabled = true; }
            if (selectedName) { selectedName.textContent = "未选择元素"; }
            return;
        }
        var itemScale = normalizeItemScale(sel.item.scale);
        var itemOpacity = normalizeItemOpacity(sel.item.opacity);
        var itemRotation = normalizeItemRotation(sel.item.rotation);
        var itemFlipX = normalizeItemFlipX(sel.item.flipX);
        sel.item.dx = clampOffsetValue(sel.item.dx, offsetLimits.x);
        sel.item.dy = clampOffsetValue(sel.item.dy, offsetLimits.y);
        if (x) { x.disabled = false; x.value = sel.item.dx; }
        if (y) { y.disabled = false; y.value = sel.item.dy; }
        if (scaleEl) { scaleEl.disabled = false; scaleEl.value = Math.round(itemScale * 100); }
        if (opacityEl) { opacityEl.disabled = false; opacityEl.value = Math.round(itemOpacity * 100); }
        if (rotationEl) { rotationEl.disabled = false; rotationEl.value = Math.round(itemRotation); }
        if (flipBtn) {
            flipBtn.disabled = false;
            // 翻转打开时按钮高亮主题色，一眼能看出当前状态~
            if (itemFlipX) { flipBtn.classList.add("isPrimary"); } else { flipBtn.classList.remove("isPrimary"); }
            flipBtn.setAttribute("aria-pressed", itemFlipX ? "true" : "false");
        }
        if (xText) { xText.textContent = formatOffset(sel.item.dx); }
        if (yText) { yText.textContent = formatOffset(sel.item.dy); }
        if (scaleText) { scaleText.textContent = formatPercent(itemScale); }
        if (opacityText) { opacityText.textContent = formatPercent(itemOpacity); }
        if (rotationText) { rotationText.textContent = formatRotation(itemRotation); }
        if (flipText) { flipText.textContent = itemFlipX ? "已翻转" : "未翻转"; }
        if (resetBtn) { resetBtn.disabled = false; }
        if (selectedName) {
            selectedName.textContent = itemDisplayName(sel.item) + " · " + groupDisplayName(sel.group);
        }
    }

    // ---------- 实时画板预览 ----------
    function getItemSource(item) {
        if (!adjustState || !item) { return null; }
        if (adjustState.kind === "custom") {
            var layers = (adjustState.record && adjustState.record.layers) || [];
            var layer = layers[item.layerIndex];
            if (!layer) { return null; }
            return {
                key: "layer:" + item.layerIndex,
                img: layer.img,
                x: Number(layer.x) || 0,
                y: Number(layer.y) || 0,
                width: Number(layer.width) || 0,
                height: Number(layer.height) || 0,
                visible: layer.visible !== undefined ? !!layer.visible : !layer.hidden
            };
        }
        if (item.inserted) {
            return {
                key: item.ref,
                img: item.img,
                x: Number(item.x) || 0,
                y: Number(item.y) || 0,
                width: Number(item.width) || 0,
                height: Number(item.height) || 0,
                // 导入的素材默认不选中，预览里也要等用户点选卡片才画出来~
                visible: false
            };
        }
        var rawEntry = (adjustState.rawItemMap || {})[item.ref];
        if (!rawEntry) { return null; }
        var rawItem = rawEntry.item;
        return {
            key: rawItem.ref,
            img: rawItem.img,
            x: Number(rawItem.x) || 0,
            y: Number(rawItem.y) || 0,
            width: Number(rawItem.width) || 0,
            height: Number(rawItem.height) || 0,
            visible: !!rawItem.selected
        };
    }

    function getPreviewImage(source) {
        if (previewImages.hasOwnProperty(source.key)) { return previewImages[source.key]; }
        if (!source.img) {
            previewImages[source.key] = null;
            return null;
        }
        var img = new Image();
        img.onload = function () { schedulePreviewDraw(); };
        img.onerror = function () { };
        img.src = source.img;
        previewImages[source.key] = img;
        return img;
    }

    function schedulePreviewDraw() {
        if (adjustPreviewTimer) { return; }
        adjustPreviewTimer = setTimeout(function () {
            adjustPreviewTimer = 0;
            drawAdjustPreview();
        }, 16);
    }

    // 预览画布的内部缩放：最长边 800 像素封顶，CSS 再按预览区大小自适应缩放
    function getAdjustPreviewMetrics() {
        var psdW = 1, psdH = 1;
        if (adjustState && adjustState.kind === "custom") {
            psdW = Number(adjustState.record && adjustState.record.canvasWidth) || 1;
            psdH = Number(adjustState.record && adjustState.record.canvasHeight) || 1;
        } else if (adjustState) {
            psdW = Number(adjustState.raw && adjustState.raw.canvasWidth) || 1;
            psdH = Number(adjustState.raw && adjustState.raw.canvasHeight) || 1;
        }
        var scale = Math.min(1, 800 / Math.max(psdW, psdH));
        if (!(scale > 0) || !isFinite(scale)) { scale = 0.2; }
        return {
            width: psdW,
            height: psdH,
            scale: scale,
            canvasWidth: Math.max(1, Math.round(psdW * scale)),
            canvasHeight: Math.max(1, Math.round(psdH * scale))
        };
    }

    // 按真实绘制顺序排出元素：后画的在上面，点击命中也从后往前找最上层~
    function collectPreviewDrawOrder(groups) {
        var order = [];
        var gi, ii, items;
        if (adjustState.kind === "custom") {
            // 自定义立绘配置里是“从上到下”，绘制时反过来先画底层
            for (gi = groups.length - 1; gi >= 0; gi--) {
                items = groups[gi].items || [];
                for (ii = items.length - 1; ii >= 0; ii--) {
                    order.push({ group: groups[gi], item: items[ii] });
                }
            }
        } else {
            // 内置立绘的 render() 是分组倒序、组内正序绘制，预览保持完全一致
            for (gi = groups.length - 1; gi >= 0; gi--) {
                items = groups[gi].items || [];
                for (ii = 0; ii < items.length; ii++) {
                    order.push({ group: groups[gi], item: items[ii] });
                }
            }
        }
        return order;
    }

    // 预览显隐直接跟互斥演练的勾选状态走：列表里多选 / 被规则取消的元素都会立刻反映到画板上~
    function isAdjustItemPicked(item) {
        return !!(item && item._simPicked);
    }

    // 取元素图片上某一点的透明度，用来避免点到图层透明空白处也算命中（读不到像素就按命中算）~
    var previewHitCanvas = null;
    var previewHitCtx = null;
    function samplePreviewAlpha(img, imageX, imageY) {
        if (!previewHitCanvas) {
            previewHitCanvas = document.createElement("canvas");
            previewHitCanvas.width = 1;
            previewHitCanvas.height = 1;
            previewHitCtx = previewHitCanvas.getContext("2d");
        }
        if (!previewHitCtx) { return null; }
        var sx = Math.max(0, Math.min(img.naturalWidth - 1, Math.floor(imageX)));
        var sy = Math.max(0, Math.min(img.naturalHeight - 1, Math.floor(imageY)));
        try {
            previewHitCtx.clearRect(0, 0, 1, 1);
            previewHitCtx.drawImage(img, sx, sy, 1, 1, 0, 0, 1, 1);
            return previewHitCtx.getImageData(0, 0, 1, 1).data[3];
        } catch (e) {
            return null;
        }
    }

    // 判断预览画布内部坐标 (x, y) 有没有点到某个元素（已经处理过缩放、旋转、翻转和水平偏移）~
    function isPreviewPointOnItem(entry, x, y, scale) {
        if (!isAdjustItemPicked(entry)) { return false; }
        var source = getItemSource(entry);
        if (!source) { return false; }
        var img = getPreviewImage(source);
        if (!img || !img.complete || !img.naturalWidth) { return false; }
        var itemScale = normalizeItemScale(entry.scale);
        var itemOpacity = normalizeItemOpacity(entry.opacity);
        if (!(itemOpacity > 0)) { return false; }
        var drawW = source.width * itemScale;
        var drawH = source.height * itemScale;
        var drawWCanvas = drawW * scale;
        var drawHCanvas = drawH * scale;
        if (!(drawWCanvas > 0) || !(drawHCanvas > 0)) { return false; }
        var dx = Number(entry.dx) || 0;
        var dy = Number(entry.dy) || 0;
        var itemRotation = normalizeItemRotation(entry.rotation);
        var itemFlipX = normalizeItemFlipX(entry.flipX);
        var centerX = (source.x + dx + source.width / 2) * scale;
        var centerY = (source.y + dy + source.height / 2) * scale;
        var px = x - centerX;
        var py = y - centerY;
        var rad = itemRotation * Math.PI / 180;
        var cos = Math.cos(rad);
        var sin = Math.sin(rad);
        // 反向转回元素的本地坐标，翻转再反过来一下~
        var u = px * cos + py * sin;
        var v = -px * sin + py * cos;
        if (itemFlipX) { u = -u; }
        if (Math.abs(u) > drawWCanvas / 2 || Math.abs(v) > drawHCanvas / 2) { return false; }
        var imageX = (u / drawWCanvas + 0.5) * img.naturalWidth;
        var imageY = (v / drawHCanvas + 0.5) * img.naturalHeight;
        var alpha = samplePreviewAlpha(img, imageX, imageY);
        if (alpha !== null && alpha < 8) { return false; }
        return true;
    }

    // 找画布上点到的元素：从最上层往下找，只认当前处于「显示」状态、真画出来的元素~
    function findPreviewHitItem(x, y) {
        if (!adjustState) { return null; }
        var groups = adjustState.groups || [];
        var metrics = getAdjustPreviewMetrics();
        var order = collectPreviewDrawOrder(groups);
        for (var i = order.length - 1; i >= 0; i--) {
            if (isPreviewPointOnItem(order[i].item, x, y, metrics.scale)) { return order[i]; }
        }
        return null;
    }

    // 点预览画板：命中的元素和点列表卡片走同一个入口，多选设置和互斥规则完全一致~
    function handlePreviewCanvasClick(ev) {
        if (!adjustState || adjustActiveTab === "mutex") { return; }
        // 刚拖完元素时浏览器还会补发一次 click，这里吞掉，别把刚拖过的元素又切换掉~
        if (suppressPreviewClick) {
            suppressPreviewClick = false;
            return;
        }
        var canvasEl = byId("zseSpriteAdjustPreview");
        if (!canvasEl) { return; }
        var point = getPreviewCanvasClientPoint(canvasEl, ev.clientX, ev.clientY);
        if (!point) { return; }
        var hit = findPreviewHitItem(point.x, point.y);
        if (!hit) { return; }
        // 画板里点击只切换预览区自己的选中项，分组与图层列表里的选中项保持原样~
        togglePreviewItemFocus(hit.group, hit.item);
        // 真正聚焦到预览里的这个元素时，把下面列表滚过来方便找，但不改列表的选中卡片~
        if (adjustState && adjustState.inspectorOpen && adjustState.previewSelected
            && adjustState.previewSelected.item === hit.item) {
            scrollAdjustItemIntoView(hit.group, hit.item);
        }
    }

    // ---------- 画板拖动元素位置 ----------
    // 拖动只认当前已勾选、画板上真实显示出来的元素；被规则取消勾选或隐藏的图层点不中也就拖不动~
    // 手指 / 鼠标移动超过 4 个屏幕像素才算拖动，没超过就还是按普通点击走互斥勾选~
    var PREVIEW_DRAG_THRESHOLD = 4;
    var previewDragState = null;
    var suppressPreviewClick = false;

    function getPreviewCanvasClientPoint(canvasEl, clientX, clientY) {
        if (!canvasEl) { return null; }
        var rect = canvasEl.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) { return null; }
        return {
            x: (clientX - rect.left) * (canvasEl.width / rect.width),
            y: (clientY - rect.top) * (canvasEl.height / rect.height)
        };
    }

    function startPreviewDrag(clientX, clientY, dragKey) {
        if (!adjustState || adjustActiveTab === "mutex") { return; }
        var canvasEl = byId("zseSpriteAdjustPreview");
        if (!canvasEl) { return; }
        var point = getPreviewCanvasClientPoint(canvasEl, clientX, clientY);
        if (!point) { return; }
        var hit = findPreviewHitItem(point.x, point.y);
        if (!hit) { return; }
        var metrics = getAdjustPreviewMetrics();
        previewDragState = {
            dragKey: dragKey,
            group: hit.group,
            item: hit.item,
            startClientX: clientX,
            startClientY: clientY,
            startCanvasX: point.x,
            startCanvasY: point.y,
            startDx: Number(hit.item.dx) || 0,
            startDy: Number(hit.item.dy) || 0,
            // 画布内部像素换算成原始 PSD 像素，画布做过取整所以按实际宽度算比例~
            imagePerCanvas: canvasEl.width > 0 ? metrics.width / canvasEl.width : 1,
            dragging: false,
            pointerId: typeof dragKey === "number" ? dragKey : null
        };
        if (typeof dragKey === "number" && canvasEl.setPointerCapture) {
            try { canvasEl.setPointerCapture(dragKey); } catch (e) { }
        }
    }

    function movePreviewDrag(clientX, clientY, dragKey, ev) {
        var st = previewDragState;
        if (!st || st.dragKey !== dragKey) { return; }
        var moveX = clientX - st.startClientX;
        var moveY = clientY - st.startClientY;
        if (!st.dragging) {
            if (Math.sqrt(moveX * moveX + moveY * moveY) < PREVIEW_DRAG_THRESHOLD) { return; }
            st.dragging = true;
            // 开始拖动时只选中预览区这套，列表里的选中项不动~
            selectPreviewItem(st.group, st.item);
            var canvasEl = byId("zseSpriteAdjustPreview");
            if (canvasEl) { canvasEl.classList.add("isDragging"); }
        }
        if (ev && ev.cancelable) { ev.preventDefault(); }
        var canvasElNow = byId("zseSpriteAdjustPreview");
        if (!canvasElNow) { return; }
        var point = getPreviewCanvasClientPoint(canvasElNow, clientX, clientY);
        if (!point) { return; }
        var deltaX = (point.x - st.startCanvasX) * st.imagePerCanvas;
        var deltaY = (point.y - st.startCanvasY) * st.imagePerCanvas;
        // 拖动范围和滑条共用按画布尺寸算出来的动态上限，避免滑块和拖动数值对不上~
        var offsetLimits = getAdjustOffsetLimits();
        st.item.dx = clampOffsetValue(st.startDx + deltaX, offsetLimits.x);
        st.item.dy = clampOffsetValue(st.startDy + deltaY, offsetLimits.y);
        updateInspectorOffsetFields(st.item);
        schedulePreviewDraw();
    }

    function endPreviewDrag(dragKey, ev) {
        var st = previewDragState;
        if (!st || st.dragKey !== dragKey) { return; }
        previewDragState = null;
        var canvasEl = byId("zseSpriteAdjustPreview");
        if (canvasEl) {
            canvasEl.classList.remove("isDragging");
            if (st.pointerId !== null && canvasEl.releasePointerCapture) {
                try { canvasEl.releasePointerCapture(st.pointerId); } catch (e) { }
            }
        }
        if (!st.dragging) { return; }
        // 拖动松手后修改已经写进 item.dx / item.dy，后面照常走「应用」保存流程~
        suppressPreviewClick = true;
        setTimeout(function () { suppressPreviewClick = false; }, 0);
        if (ev && ev.cancelable && ev.type === "touchend") { ev.preventDefault(); }
        syncInspector();
        schedulePreviewDraw();
    }

    function bindPreviewCanvasInteractions(canvasEl) {
        canvasEl.addEventListener("click", function (ev) { handlePreviewCanvasClick(ev); });
        if (window.PointerEvent) {
            canvasEl.addEventListener("pointerdown", function (ev) {
                if (ev.pointerType === "mouse" && ev.button !== 0) { return; }
                startPreviewDrag(ev.clientX, ev.clientY, ev.pointerId);
            });
            window.addEventListener("pointermove", function (ev) {
                if (!previewDragState || previewDragState.dragKey !== ev.pointerId) { return; }
                movePreviewDrag(ev.clientX, ev.clientY, ev.pointerId, ev);
            });
            window.addEventListener("pointerup", function (ev) {
                if (!previewDragState || previewDragState.dragKey !== ev.pointerId) { return; }
                endPreviewDrag(ev.pointerId, ev);
            });
            window.addEventListener("pointercancel", function (ev) {
                if (!previewDragState || previewDragState.dragKey !== ev.pointerId) { return; }
                endPreviewDrag(ev.pointerId, ev);
            });
            return;
        }
        // 老 WebView 没有 PointerEvent 时退回鼠标 + 触摸~
        canvasEl.addEventListener("mousedown", function (ev) {
            if (ev.button !== 0) { return; }
            startPreviewDrag(ev.clientX, ev.clientY, "mouse");
        });
        window.addEventListener("mousemove", function (ev) { movePreviewDrag(ev.clientX, ev.clientY, "mouse", ev); });
        window.addEventListener("mouseup", function (ev) { endPreviewDrag("mouse", ev); });
        canvasEl.addEventListener("touchstart", function (ev) {
            if (ev.touches.length !== 1) { return; }
            var t = ev.touches[0];
            startPreviewDrag(t.clientX, t.clientY, "touch");
        }, { passive: true });
        window.addEventListener("touchmove", function (ev) {
            if (!previewDragState || previewDragState.dragKey !== "touch") { return; }
            var t = ev.touches[0];
            if (!t) { return; }
            movePreviewDrag(t.clientX, t.clientY, "touch", ev);
        }, { passive: false });
        window.addEventListener("touchend", function (ev) { endPreviewDrag("touch", ev); });
        window.addEventListener("touchcancel", function (ev) { endPreviewDrag("touch", ev); });
    }

    function drawAdjustPreview() {
        if (!adjustState) { return; }
        var canvasEl = byId("zseSpriteAdjustPreview");
        if (!canvasEl) { return; }
        var metrics = getAdjustPreviewMetrics();
        var scale = metrics.scale;
        var cw = metrics.canvasWidth;
        var ch = metrics.canvasHeight;
        if (canvasEl.width !== cw) { canvasEl.width = cw; }
        if (canvasEl.height !== ch) { canvasEl.height = ch; }
        var ctx = canvasEl.getContext("2d");
        if (!ctx) { return; }
        ctx.clearRect(0, 0, cw, ch);
        var groups = adjustState.groups || [];

        function drawEntry(entry) {
            if (!isAdjustItemPicked(entry)) { return; }
            var source = getItemSource(entry);
            if (!source) { return; }
            var img = getPreviewImage(source);
            if (!img || !img.complete || !img.naturalWidth) { return; }
            var dx = Number(entry.dx) || 0;
            var dy = Number(entry.dy) || 0;
            var itemScale = normalizeItemScale(entry.scale);
            var itemOpacity = normalizeItemOpacity(entry.opacity);
            var itemRotation = normalizeItemRotation(entry.rotation);
            var itemFlipX = normalizeItemFlipX(entry.flipX);
            var drawW = source.width * itemScale;
            var drawH = source.height * itemScale;
            // 缩放、旋转、翻转都围绕元素中心进行，和运行时的算法保持一致~
            var centerX = source.x + dx + source.width / 2;
            var centerY = source.y + dy + source.height / 2;
            ctx.save();
            ctx.globalAlpha = itemOpacity;
            ctx.translate(centerX * scale, centerY * scale);
            if (itemRotation) { ctx.rotate(itemRotation * Math.PI / 180); }
            if (itemFlipX) { ctx.scale(-1, 1); }
            ctx.drawImage(img,
                -drawW * scale / 2,
                -drawH * scale / 2,
                drawW * scale,
                drawH * scale);
            ctx.restore();
        }

        var order = collectPreviewDrawOrder(groups);
        for (var i = 0; i < order.length; i++) {
            drawEntry(order[i].item);
        }
        // 给预览区选中的元素描一圈主题色虚线框，只看预览区自己这套选中项~
        var previewSel = getAdjustPreviewSelection();
        var sel = previewSel ? previewSel.item : null;
        if (sel && isAdjustItemPicked(sel)) {
            var selSource = getItemSource(sel);
            if (selSource) {
                var selScale = normalizeItemScale(sel.scale);
                var drawW = selSource.width * selScale;
                var drawH = selSource.height * selScale;
                var centerX = selSource.x + (Number(sel.dx) || 0) + selSource.width / 2;
                var centerY = selSource.y + (Number(sel.dy) || 0) + selSource.height / 2;
                var rot = normalizeItemRotation(sel.rotation);
                var flipX = normalizeItemFlipX(sel.flipX);
                ctx.save();
                ctx.globalAlpha = 1;
                ctx.translate(centerX * scale, centerY * scale);
                if (rot) { ctx.rotate(rot * Math.PI / 180); }
                if (flipX) { ctx.scale(-1, 1); }
                ctx.strokeStyle = getAdjustThemePrimaryColor();
                ctx.lineWidth = 3;
                ctx.setLineDash([8, 5]);
                ctx.strokeRect(-drawW * scale / 2, -drawH * scale / 2, drawW * scale, drawH * scale);
                ctx.restore();
            }
        }
    }

    function getAdjustThemePrimaryColor() {
        try {
            var color = getComputedStyle(document.documentElement).getPropertyValue("--color-primary");
            if (color && color.trim()) { return color.trim(); }
        } catch (e) { }
        return "#4caf50";
    }

    // ---------- 把内置立绘的本机调整套到当前已经加载的列表上 ----------
    function makeUniqueRowListId(desired, skipList) {
        var base = String(desired == null ? "" : desired).trim() || "新建分组";
        var exists = function (id) {
            if (typeof allRowLists === "undefined" || !allRowLists) { return false; }
            for (var i = 0; i < allRowLists.length; i++) {
                if (skipList && allRowLists[i] === skipList) { continue; }
                if (allRowLists[i] && allRowLists[i].id === id) { return true; }
            }
            return false;
        };
        if (!exists(base)) { return base; }
        var no = 2;
        while (exists(base + " (" + no + ")")) { no++; }
        return base + " (" + no + ")";
    }

    function applyLocalAdjustToActive(actorKey, config) {
        if (!config || !config.groups) { return false; }
        if (typeof nowActorKey !== "undefined" && nowActorKey !== actorKey) { return false; }
        if (typeof allRowLists === "undefined" || !allRowLists || !allRowLists.length) { return false; }
        // 本机改名跟着调整记录一起套用（没存 name 就恢复原始内置名）~
        if (typeof window.setActorDisplayName === "function") {
            window.setActorDisplayName(actorKey, config.name || null);
        }
        var saving = true;
        try {
            var listByKey = {};
            var itemByRef = {};
            var lists = [];
            var oldInserted = [];
            var oldOriginalItems = [];
            for (var li = 0; li < allRowLists.length; li++) {
                var l = allRowLists[li];
                if (!l) { continue; }
                if (!l._zseGroupKey) { l._zseGroupKey = "src:" + li; }
                listByKey[l._zseGroupKey] = l;
                lists.push(l);
                var lItems = l.items || [];
                for (var ii = 0; ii < lItems.length; ii++) {
                    // 上一次套用创建出来的插入素材先收走，按这次配置重新建，避免残留或重复~
                    if (lItems[ii] && lItems[ii]._zseInserted) {
                        oldInserted.push(lItems[ii]);
                        continue;
                    }
                    if (lItems[ii] && lItems[ii]._zseRef) {
                        itemByRef[lItems[ii]._zseRef] = lItems[ii];
                        oldOriginalItems.push(lItems[ii]);
                    }
                }
            }
            for (var oi2 = 0; oi2 < oldInserted.length; oi2++) {
                var oldEl = oldInserted[oi2];
                if (oldEl && oldEl.parentNode) { oldEl.parentNode.removeChild(oldEl); }
            }
            var orderedLists = [];
            var cfgGroups = config.groups || [];
            // 新版本机记录 / 自定义配置会带 mouth / eye 标记；旧记录没有这些字段时保持列表原样，交给老的规则兜底~
            var hasMouthInfo = false;
            var hasEyeInfo = false;
            for (var mhi = 0; mhi < cfgGroups.length; mhi++) {
                if (cfgGroups[mhi] && typeof cfgGroups[mhi].mouth === "boolean") { hasMouthInfo = true; }
                if (cfgGroups[mhi] && typeof cfgGroups[mhi].eye === "boolean") { hasEyeInfo = true; }
                if (hasMouthInfo && hasEyeInfo) { break; }
            }
            // 新版本机记录把跨组闭眼顺序放在根部 closedEyes；老记录没有就按每组自己的顺序算~
            var rootClosedOrders = null;
            if (Array.isArray(config.closedEyes)) {
                rootClosedOrders = {};
                for (var rco = 0; rco < config.closedEyes.length; rco++) {
                    var rcoKey = String(config.closedEyes[rco]);
                    if (rootClosedOrders[rcoKey] === undefined) { rootClosedOrders[rcoKey] = rco; }
                }
            }
            for (var gi = 0; gi < cfgGroups.length; gi++) {
                var group = cfgGroups[gi];
                var key = group.key ? String(group.key) : "";
                var srcIndex = (typeof group.srcIndex === "number") ? group.srcIndex : savedSrcIndexOfGroup(group);
                if (!key && srcIndex != null) { key = "src:" + srcIndex; }
                var list = key ? listByKey[key] : null;
                if (!list && srcIndex != null) {
                    for (var f = 0; f < lists.length; f++) {
                        if (lists[f]._zseSrcIndex === srcIndex) { list = lists[f]; break; }
                    }
                }
                if (!list && srcIndex == null && typeof origRowListInit === "function") {
                    // 新建的分组现场建出来，再改成唯一的 id，避免和已有分组撞 id~
                    var newName = group.name || "未命名分组";
                    origRowListInit(newName, group.multiSelect !== false, []);
                    list = allRowLists[allRowLists.length - 1];
                    if (list) {
                        var uniqueId = makeUniqueRowListId(newName, list);
                        list.id = uniqueId;
                        if (list.theTitle) {
                            list.theTitle.id = "text_" + uniqueId;
                            list.theTitle.innerText = newName;
                        }
                        list._zseGroupKey = key || makeNewGroupKey();
                        list._zseSrcIndex = null;
                        list._zseOrigTitle = newName;
                        listByKey[list._zseGroupKey] = list;
                        lists.push(list);
                    }
                }
                if (!list) { continue; }
                if (group.name) {
                    var desiredTitle = String(group.name);
                    var currentTitle = list.theTitle ? String(list.theTitle.innerText || "") : "";
                    if (currentTitle !== desiredTitle) {
                        // 人物逻辑可能在标题后面追加「（xxx后使用）」，改回原名时把这个后缀保留住~
                        var suffixMatch = currentTitle.match(/（[^（）]*后使用）$/);
                        var keepSuffix = !!(suffixMatch && currentTitle.slice(0, suffixMatch.index) === desiredTitle);
                        if (!keepSuffix) { list.theTitle.innerText = desiredTitle; }
                    }
                }
                // 多选设置同步到运行时列表：自动适配人物图层关闭时仍强制多选，和 rowList.js 的逻辑保持一致~
                // 旧版本本机调整记录里的分组可能没存 multiSelect 字段，这时保留脚本 rowList_init 读到的原始设置，不能默认成可多选把脚本的单选盖掉~
                var multi;
                if (group.multiSelect === undefined || group.multiSelect === null) {
                    multi = (typeof list.multiSelectDefault === "boolean") ? list.multiSelectDefault : true;
                } else {
                    multi = !!group.multiSelect;
                }
                list.multiSelectDefault = multi;
                list.isAbleToSelectMulti = multi
                    || (typeof actorHooksEnabled === "undefined" || !actorHooksEnabled);
                // 把调整页标记的嘴部分组写进运行时结构，重启 / 预览 / 主界面都认这份标记~
                if (hasMouthInfo) {
                    list.mouthMarked = !!group.mouth;
                } else if (list.mouthMarked !== undefined) {
                    delete list.mouthMarked;
                }
                // 眼睛分组标记也写进运行时结构：自动眨眼那边优先认这个标记，没标记字段才退回老的列表名推断~
                if (hasEyeInfo) {
                    list.eyeMarked = !!group.eye;
                } else if (list.eyeMarked !== undefined) {
                    delete list.eyeMarked;
                }
                var newItems = [];
                var entries = group.items || [];
                // 闭眼元素的有序列表：新配置用 group.closedEyes，旧配置只有元素上的 closedEye 单值标记~
                var orderedClosedEntries = rowList_readClosedEyes(entries, group.closedEyes);
                for (var ei = 0; ei < entries.length; ei++) {
                    var entry = entries[ei];
                    var item = null;
                    if (entry && entry.inserted && entry.img && typeof rowList_addItem === "function") {
                        // 插入素材没有对应的原始结构项，用 rowList_addItem 现场造一个真正的图层项~
                        var insName = entry.name == null ? "" : String(entry.name);
                        var insX = Number(entry.x) || 0;
                        var insY = Number(entry.y) || 0;
                        var insW = Number(entry.width) || 0;
                        var insH = Number(entry.height) || 0;
                        var insId = entry.itemId || entry.ref || ("zseInsertedItem_" + ei);
                        rowList_addItem(entry.img, insName || "素材", insId, insX, insY, insW, insH, list);
                        item = list.items[list.items.length - 1] || null;
                        if (item) {
                            item._zseRef = entry.ref || insId;
                            item._zseInserted = true;
                            item._zseOrigId = insId;
                            item._zseOrigName = insName || "素材";
                            item._zseOrigX = insX;
                            item._zseOrigY = insY;
                            item._zseOrigW = insW;
                            item._zseOrigH = insH;
                            // 导入的素材默认不选中，等用户自己在立绘里点选后再显示~
                            item.isSelected = false;
                        }
                    } else if (entry && entry.ref) {
                        item = itemByRef[entry.ref] || null;
                    }
                    if (!item) { continue; }
                    var newName = entry.name == null ? "" : String(entry.name);
                    if (!newName) { newName = item._zseOrigName || item.name || "元素"; }
                    item.name = newName;
                    var pEl = item.querySelector ? item.querySelector("p") : null;
                    if (pEl) { pEl.textContent = newName; }
                    var baseX = (typeof item._zseOrigX === "number") ? item._zseOrigX : item.x;
                    var baseY = (typeof item._zseOrigY === "number") ? item._zseOrigY : item.y;
                    var baseW = (typeof item._zseOrigW === "number") ? item._zseOrigW : item.width;
                    var baseH = (typeof item._zseOrigH === "number") ? item._zseOrigH : item.height;
                    var itemScale = normalizeItemScale(entry.scale);
                    var newW = (Number(baseW) || 0) * itemScale;
                    var newH = (Number(baseH) || 0) * itemScale;
                    // x / y 的偏移先加上，缩放再围绕原图中心向四周展开~
                    item.x = (Number(baseX) || 0) + (Number(entry.dx) || 0) + ((Number(baseW) || 0) - newW) / 2;
                    item.y = (Number(baseY) || 0) + (Number(entry.dy) || 0) + ((Number(baseH) || 0) - newH) / 2;
                    item.width = newW;
                    item.height = newH;
                    item.opacity = normalizeItemOpacity(entry.opacity);
                    item.rotation = normalizeItemRotation(entry.rotation);
                    item.flipX = normalizeItemFlipX(entry.flipX);
                    // 闭眼元素标记跟着元素走：只有眼睛分组里才认，其它分组一律清掉防误用；
                    // closedEyeMarked 保持布尔方便老逻辑认，closedEyeOrder 记播放顺序的说~
                    var closedOrder = -1;
                    if (rootClosedOrders) {
                        var closedRefKey = entry.ref != null ? String(entry.ref) : "";
                        if (closedRefKey && rootClosedOrders[closedRefKey] !== undefined) {
                            closedOrder = rootClosedOrders[closedRefKey];
                        }
                    } else {
                        closedOrder = orderedClosedEntries.indexOf(entry);
                    }
                    // 老记录没有 eye 标记字段时，按分组名兜底判断是不是眼睛分组~
                    var eyeGroupAllowed = hasEyeInfo
                        ? !!group.eye
                        : (typeof rowList_isEyeId === "function" && rowList_isEyeId(group.id || group.name || ""));
                    if (eyeGroupAllowed && closedOrder >= 0) {
                        item.closedEyeMarked = true;
                        item.closedEyeOrder = closedOrder;
                    } else {
                        if (item.closedEyeMarked !== undefined) { delete item.closedEyeMarked; }
                        if (item.closedEyeOrder !== undefined) { delete item.closedEyeOrder; }
                    }
                    list.appendChild(item);
                    item.addTarget = list;
                    newItems.push(item);
                }
                list.items = newItems;
                orderedLists.push(list);
            }
            // 配置里已经没有的原始元素说明在调整页删掉了，把运行时对应的 DOM 项也收走~
            var keptItems = {};
            for (var ki = 0; ki < orderedLists.length; ki++) {
                var kItems = orderedLists[ki].items || [];
                for (var kj = 0; kj < kItems.length; kj++) { keptItems[kItems[kj]] = true; }
            }
            for (var od = 0; od < oldOriginalItems.length; od++) {
                var oldOrig = oldOriginalItems[od];
                if (oldOrig && !keptItems[oldOrig] && oldOrig.parentNode) {
                    oldOrig.parentNode.removeChild(oldOrig);
                }
            }
            // 配置里没有的分组说明用户在调整页删掉了，运行时对应的标题和列表也一起移除~
            for (var lx = 0; lx < lists.length; lx++) {
                var leftover = lists[lx];
                if (orderedLists.indexOf(leftover) >= 0) { continue; }
                if (leftover.theTitle && leftover.theTitle.parentNode) {
                    leftover.theTitle.parentNode.removeChild(leftover.theTitle);
                }
                if (leftover.parentNode) { leftover.parentNode.removeChild(leftover); }
                delete listByKey[leftover._zseGroupKey];
            }
            // 按配置顺序把标题和列表重新排到 #setView 里
            var box = document.getElementById("setView");
            if (box) {
                for (var oi = 0; oi < orderedLists.length; oi++) {
                    var ol = orderedLists[oi];
                    if (ol.theTitle) { box.appendChild(ol.theTitle); }
                    box.appendChild(ol);
                }
            }
            // allRowLists 的顺序同步改掉，render() 会按这个顺序画上下层~
            allRowLists.length = 0;
            for (var ai = 0; ai < orderedLists.length; ai++) { allRowLists.push(orderedLists[ai]); }
            if (typeof syncAllRowListStyles === "function") { syncAllRowListStyles(); }
            if (typeof render === "function") { render(); }
        } catch (e) {
            saving = false;
            console.error(e);
        }
        return saving;
    }

    // 供 decideView.js 在加载完内置 / 外部立绘脚本后调用
    window.zseApplyLocalSpriteAdjust = function (actorKey) {
        if (!actorKey) { return false; }
        if (!adjustCacheLoaded) {
            // 缓存还没读完时先不硬等，读完会补套一次
            preloadAdjustMap(function () {
                if (adjustCache[actorKey] && typeof nowActorKey !== "undefined" && nowActorKey === actorKey) {
                    applyLocalAdjustToActive(actorKey, adjustCache[actorKey]);
                }
            });
            return false;
        }
        if (!adjustCache[actorKey]) { return false; }
        return applyLocalAdjustToActive(actorKey, adjustCache[actorKey]);
    };

    // 给「预览」页和「应用」共用的草稿配置生成：保证两边用的是同一份草稿结构~
    function buildCustomDraftConfig(state) {
        var record = state.record || {};
        var layers = record.layers || [];
        var cGroups = [];
        var totalItems = 0;
        // 闭眼元素跨所有眼睛分组共用一条播放顺序，根部 closedEyes 存全量顺序；
        // 每组自己的 closedEyes 只存本组里的那部分，兼容还只认分组字段的老版本~
        var allClosed = getClosedEyeItems();
        var rootClosedKeys = rowList_closedEyeKeys(allClosed);
        for (var gi = 0; gi < state.groups.length; gi++) {
            var g = state.groups[gi];
            var items = [];
            var closedList = allClosed;
            rowList_syncClosedEyeFlags(g.items || [], closedList);
            for (var ii = 0; ii < g.items.length; ii++) {
                var it = g.items[ii];
                var L = layers[it.layerIndex];
                if (!L) { continue; }
                items.push({
                    layerIndex: it.layerIndex,
                    name: String(it.name == null ? "" : it.name).trim() || L.name || ("元素" + (it.layerIndex + 1)),
                    dx: Math.round(Number(it.dx) || 0),
                    dy: Math.round(Number(it.dy) || 0),
                    scale: Math.round(normalizeItemScale(it.scale) * 1000) / 1000,
                    opacity: Math.round(normalizeItemOpacity(it.opacity) * 1000) / 1000,
                    flipX: normalizeItemFlipX(it.flipX),
                    rotation: normalizeItemRotation(it.rotation),
                    closedEye: closedList.indexOf(it) >= 0
                });
                totalItems++;
            }
            var localClosed = g.eye ? closedList.filter(function (ci) { return (g.items || []).indexOf(ci) >= 0; }) : [];
            cGroups.push({
                name: String(g.name == null ? "" : g.name).trim() || "未命名分组",
                multiSelect: g.multiSelect !== false,
                mouth: !!g.mouth,
                eye: !!g.eye,
                // 新字段：按顺序存 layerIndex 列表；单个 closeEye 布尔也照写，老版本也能认出来~
                closedEyes: rowList_closedEyeKeys(localClosed),
                items: items
            });
        }
        return { groups: cGroups, totalItems: totalItems, closedEyes: rootClosedKeys };
    }

    function buildBuiltinDraftConfig(state) {
        var bGroups = [];
        var allClosed = getClosedEyeItems();
        var rootClosedKeys = rowList_closedEyeKeys(allClosed);
        for (var bgi = 0; bgi < state.groups.length; bgi++) {
            var bg = state.groups[bgi];
            var bItems = [];
            var closedList = allClosed;
            rowList_syncClosedEyeFlags(bg.items || [], closedList);
            for (var bii = 0; bii < bg.items.length; bii++) {
                var bi = bg.items[bii];
                var rawEntry = state.rawItemMap[bi.ref];
                if (bi.inserted) {
                    // 插入的素材连同图片和基础位置一起存进本机调整记录，重开后还能还原~
                    bItems.push({
                        ref: bi.ref,
                        itemId: bi.itemId,
                        name: String(bi.name == null ? "" : bi.name).trim() || "素材",
                        dx: Math.round(Number(bi.dx) || 0),
                        dy: Math.round(Number(bi.dy) || 0),
                        scale: Math.round(normalizeItemScale(bi.scale) * 1000) / 1000,
                        opacity: Math.round(normalizeItemOpacity(bi.opacity) * 1000) / 1000,
                        flipX: normalizeItemFlipX(bi.flipX),
                        rotation: normalizeItemRotation(bi.rotation),
                        closedEye: closedList.indexOf(bi) >= 0,
                        inserted: true,
                        img: bi.img,
                        x: Number(bi.x) || 0,
                        y: Number(bi.y) || 0,
                        width: Number(bi.width) || 0,
                        height: Number(bi.height) || 0
                    });
                    continue;
                }
                bItems.push({
                    ref: bi.ref,
                    itemId: bi.itemId,
                    name: String(bi.name == null ? "" : bi.name).trim()
                        || (rawEntry && rawEntry.item.name) || "元素",
                    dx: Math.round(Number(bi.dx) || 0),
                    dy: Math.round(Number(bi.dy) || 0),
                    scale: Math.round(normalizeItemScale(bi.scale) * 1000) / 1000,
                    opacity: Math.round(normalizeItemOpacity(bi.opacity) * 1000) / 1000,
                    flipX: normalizeItemFlipX(bi.flipX),
                    rotation: normalizeItemRotation(bi.rotation),
                    closedEye: closedList.indexOf(bi) >= 0
                });
            }
            var localClosed = bg.eye ? closedList.filter(function (ci) { return (bg.items || []).indexOf(ci) >= 0; }) : [];
            bGroups.push({
                key: bg.key,
                srcIndex: typeof bg.srcIndex === "number" ? bg.srcIndex : null,
                name: String(bg.name == null ? "" : bg.name).trim() || "未命名分组",
                multiSelect: bg.multiSelect !== false,
                mouth: !!bg.mouth,
                eye: !!bg.eye,
                // 新字段：按播放顺序存元素 ref 列表；元素上的 closedEye 也照写，老版本还能认~
                closedEyes: rowList_closedEyeKeys(localClosed),
                items: bItems
            });
        }
        var saved = { version: 1, groups: bGroups, closedEyes: rootClosedKeys };
        // 改过名字就单独存一份显示名；原始内置名永远不动，清空本机调整时自然恢复~
        var trimmedName = String(state.name == null ? "" : state.name).trim();
        var baseName = String(state.baseName == null ? "" : state.baseName).trim();
        if (trimmedName && trimmedName !== baseName) { saved.name = trimmedName; }
        // 记录删掉过的原始图层，重新打开调整页时不会再把这些图层补回来~
        if (state.removedRefs) {
            var removedList = [];
            for (var rk in state.removedRefs) {
                if (Object.prototype.hasOwnProperty.call(state.removedRefs, rk) && state.removedRefs[rk]) {
                    removedList.push(String(rk));
                }
            }
            if (removedList.length) { saved.removedRefs = removedList; }
        }
        return saved;
    }

    // 供「预览」页的编辑界面二次套草稿结构用（只改预览 iframe 里的列表，不写配置）~
    window.zseApplySpriteAdjustConfig = function (actorKey, config) {
        return applyLocalAdjustToActive(actorKey, config);
    };

    // ---------- 应用 / 取消 ----------
    // 结构签名：只取会影响结果的部分（分组顺序、名字、元素名、偏移），
    // 用来判断「打开之后有没有改过还没应用」。
    function adjustSignature(st) {
        if (!st) { return ""; }
        var parts = [st.kind, st.mode, st.actorKey, st.name];
        var groups = st.groups || [];
        for (var i = 0; i < groups.length; i++) {
            var g = groups[i];
            parts.push("G" + (g.id || "") + "|" + (g.name || "") + "|" + (g.multiSelect ? 1 : 0)
                + "|" + (g.mouth ? 1 : 0) + "|" + (g.eye ? 1 : 0)
                + "|" + rowList_closedEyeKeys(getClosedEyeItems(g)).join(","));
            var items = g.items || [];
            for (var j = 0; j < items.length; j++) {
                var it = items[j];
                parts.push("I" + (it.layerIndex == null ? "" : it.layerIndex) + "|" + (it.name || "") +
                    "|" + (it.dx || 0) + "|" + (it.dy || 0) + "|" + (it.closedEye ? 1 : 0));
            }
        }
        return parts.join("\n");
    }

    function hasUnsavedChanges() {
        if (!adjustState || adjustState.__sig == null) { return false; }
        return adjustSignature(adjustState) !== adjustState.__sig;
    }

    function applyAdjustPage() {
        if (!adjustState) { return; }
        // 互斥逻辑有没保存的修改时先拦一下，别让点「应用」把代码悄悄弄丢了~
        if (window.zseMutexEditor && typeof window.zseMutexEditor.hasUnsavedChanges === "function"
            && window.zseMutexEditor.hasUnsavedChanges()) {
            showDialog("提示", "「互斥逻辑」里还有没保存的修改，请先切到「互斥逻辑」标签点「保存并生效」，改好或清空后再点「应用」的说~");
            setAdjustTab("mutex");
            return;
        }
        var state = adjustState;
        if (state.kind === "custom") {
            var record = state.record;
            var built = buildCustomDraftConfig(state);
            if (built.totalItems <= 0 || built.groups.length <= 0) {
                showDialog("提示", "至少需要保留一个分组和元素。");
                return;
            }
            // 自定义立绘的名字跟着记录一起写进本地保存，提交后列表 / 管理面板 / 顶栏都会同步~
            var newName = String(state.name == null ? "" : state.name).trim();
            if (newName) { record.name = newName; }
            record.config = { version: 1, groups: built.groups, closedEyes: built.closedEyes };
            record.savedAt = Date.now();
            releaseRuleSandbox(adjustState);
            closeAdjustPage();
            adjustState = null;
            if (state.mode === "new") {
                window.zseCustomSprite.commitNew(record);
            } else {
                window.zseCustomSprite.commitEdited(record, state.actorKey, state.actorConfig);
            }
            return;
        }

        // 内置 / 外部立绘：只写本机的调整记录，不动仓库里的立绘 js
        var saved = buildBuiltinDraftConfig(state);
        adjustCache[state.actorKey] = saved;
        preloadAdjustMap(function () {
            adjustCache[state.actorKey] = saved;
            writeAdjustMap(adjustCache, function (ok) {
                if (!ok) { tip("本机调整保存失败，重启后可能会丢失", 4000); }
            });
        });
        // 就算改的是别的立绘，也先把列表 / 管理面板里的显示名同步掉~
        if (typeof window.setActorDisplayName === "function") {
            window.setActorDisplayName(state.actorKey, saved.name || null);
        }
        if (typeof nowActorKey !== "undefined" && nowActorKey === state.actorKey) {
            applyLocalAdjustToActive(state.actorKey, saved);
        }
        releaseRuleSandbox(adjustState);
        closeAdjustPage();
        adjustState = null;
        tip("已保存本机调整");
    }

    // ---------- 初始化 ----------
    wrapRowListInit();
    preloadAdjustMap();

    window.zseSpriteAdjust = {
        open: openSprite,
        openSprite: openSprite,
        openCustomDraft: openCustomDraft,
        hasLocalAdjust: function (actorKey) {
            return !!(adjustCache && adjustCache[actorKey]);
        },
        // 本机调整是启动后异步预读的，导入预设码前要等它读完再查 hasLocalAdjust，
        // 不然刚打开软件就导入会漏判的说~（反正就是给外面一个等预读完的入口）
        whenReady: function (callback) {
            preloadAdjustMap(typeof callback === "function" ? callback : function () { });
        },
        // 切换语言要整页重载，靠这个先问一句「还有没保存的修改」
        hasUnsavedChanges: hasUnsavedChanges,
        // 元音嘴部帧弹窗取当前调整页的嘴部素材清单
        getMouthMapContext: getMouthMapContext,
        // 设置页恢复全部立绘默认值用：清掉本机所有立绘调整
        clearAll: clearAllAdjustments
    };
})();
