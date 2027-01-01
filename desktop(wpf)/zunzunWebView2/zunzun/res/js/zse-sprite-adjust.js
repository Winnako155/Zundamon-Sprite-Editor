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
        trash: '<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true"><path d="M3 4.5h10"/><path d="M6 4.5V3h4v1.5"/><path d="M4.5 4.5l.6 8a1 1 0 0 0 1 .9h3.8a1 1 0 0 0 1-.9l.6-8"/><path d="M6.7 7v4M9.3 7v4"/></svg>'
    };

    var adjustState = null; // 当前调整页状态
    var adjustActiveTab = "groups"; // 当前标签页：groups = 分组与图层，mutex = 互斥逻辑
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
        for (var gi = 0; gi < list.length; gi++) {
            var src = list[gi] || {};
            var group = {
                key: "custom:" + gi,
                srcIndex: null,
                name: src.name || "未命名分组",
                //旧配置没有 multiSelect 字段时按可多选处理~
                multiSelect: src.multiSelect !== false,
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
                    _simPicked: layerPicked
                });
            }
            groups.push(group);
        }
        return groups;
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

        function makeEntry(rawEntry, savedItem) {
            var rawItem = rawEntry.item;
            return {
                ref: rawItem.ref,
                itemId: rawItem.itemId,
                name: (savedItem && String(savedItem.name == null ? "" : savedItem.name).trim())
                    ? String(savedItem.name) : rawItem.name,
                dx: savedItem ? (Number(savedItem.dx) || 0) : 0,
                dy: savedItem ? (Number(savedItem.dy) || 0) : 0,
                scale: normalizeItemScale(savedItem && savedItem.scale),
                opacity: normalizeItemOpacity(savedItem && savedItem.opacity),
                flipX: normalizeItemFlipX(savedItem && savedItem.flipX),
                rotation: normalizeItemRotation(savedItem && savedItem.rotation),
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
                name: sg.name ? String(sg.name) : (rawGroup ? rawGroup.title : "未命名分组"),
                multiSelect: sg.multiSelect !== undefined ? !!sg.multiSelect : (rawGroup ? rawGroup.multiSelect : true),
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
                        name: rg.title || "未命名分组",
                        multiSelect: !!rg.multiSelect,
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
                    name: rawG.title || "未命名分组",
                    multiSelect: !!rawG.multiSelect,
                    items: []
                };
                for (var j = 0; j < rawG.items.length; j++) {
                    if (removedRefs[rawG.items[j].ref]) { continue; }
                    fallback.items.push(makeEntry(rawMap[rawG.items[j].ref], null));
                }
                groups.push(fallback);
            }
        }
        return groups;
    }

    function pickInitialSelection(groups) {
        for (var gi = 0; gi < groups.length; gi++) {
            if (groups[gi].items && groups[gi].items.length) {
                return { group: groups[gi], item: groups[gi].items[0] };
            }
        }
        return null;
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
            '</div>';
        document.body.appendChild(bg);
        document.body.appendChild(view);

        byId("zseAdjustTabGroups").addEventListener("click", function () { setAdjustTab("groups"); });
        byId("zseAdjustTabMutex").addEventListener("click", function () { setAdjustTab("mutex"); });
        byId("zseAdjustHelpMain").addEventListener("click", function () { showAdjustHelp("main"); });
        byId("zseAdjustHelpOffset").addEventListener("click", function () { showAdjustHelp("offset"); });
        byId("zseAdjustHelpInsert").addEventListener("click", function () { showAdjustHelp("insert"); });
        byId("zseAdjustCancel").addEventListener("click", function () { cancelAdjustPage(); });
        byId("zseAdjustApply").addEventListener("click", function () { applyAdjustPage(); });
        byId("zseAdjustNewGroup").addEventListener("click", function () { addNewGroup(); });
        byId("zseAdjustInsertAssets").addEventListener("click", function () { openInsertAssetPicker(); });
        var previewCanvasEl = byId("zseSpriteAdjustPreview");
        if (previewCanvasEl) {
            previewCanvasEl.addEventListener("click", function (ev) { handlePreviewCanvasClick(ev); });
        }
        ensureInsertAssetInput();
        byId("zseAdjustOffsetReset").addEventListener("click", function () {
            var sel = adjustState && adjustState.selected;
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
        byId("zseAdjustOffsetX").addEventListener("input", function () {
            var sel = adjustState && adjustState.selected;
            if (!sel || !sel.item) { return; }
            sel.item.dx = Number(this.value) || 0;
            byId("zseAdjustOffsetXText").textContent = formatOffset(sel.item.dx);
            schedulePreviewDraw();
        });
        byId("zseAdjustOffsetY").addEventListener("input", function () {
            var sel = adjustState && adjustState.selected;
            if (!sel || !sel.item) { return; }
            sel.item.dy = Number(this.value) || 0;
            byId("zseAdjustOffsetYText").textContent = formatOffset(sel.item.dy);
            schedulePreviewDraw();
        });
        byId("zseAdjustScale").addEventListener("input", function () {
            var sel = adjustState && adjustState.selected;
            if (!sel || !sel.item) { return; }
            sel.item.scale = normalizeItemScale(Number(this.value) / 100);
            byId("zseAdjustScaleText").textContent = formatPercent(sel.item.scale);
            schedulePreviewDraw();
        });
        byId("zseAdjustOpacity").addEventListener("input", function () {
            var sel = adjustState && adjustState.selected;
            if (!sel || !sel.item) { return; }
            sel.item.opacity = normalizeItemOpacity(Number(this.value) / 100);
            byId("zseAdjustOpacityText").textContent = formatPercent(sel.item.opacity);
            schedulePreviewDraw();
        });
        byId("zseAdjustRotation").addEventListener("input", function () {
            var sel = adjustState && adjustState.selected;
            if (!sel || !sel.item) { return; }
            sel.item.rotation = normalizeItemRotation(Number(this.value) || 0);
            byId("zseAdjustRotationText").textContent = formatRotation(sel.item.rotation);
            schedulePreviewDraw();
        });
        byId("zseAdjustFlipX").addEventListener("click", function () {
            var sel = adjustState && adjustState.selected;
            if (!sel || !sel.item) { return; }
            sel.item.flipX = !normalizeItemFlipX(sel.item.flipX);
            syncInspector();
            schedulePreviewDraw();
        });
    }

    function formatOffset(value) {
        return (Number(value) || 0) + "px";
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
                "拖动 X / Y 滑条可以调整当前选中元素相对原始位置的偏移量，预览会同步更新~\n"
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
            + "分组名和元素名都可以直接输入修改；需要新分组时点「新建分组」，想加自己的图片就点旁边的「插入素材」，分组右侧的垃圾桶图标可以删除分组（至少保留一个分组，删除前会先让你确认，分组里还有元素时会再让你选择要移到哪个分组）。\n"
            + "分组开了「多选」才能同时选中多个元素；没开多选的分组严格单选，点新元素时同组其它元素会自动取消，谁和谁不能共存仍然交给「互斥逻辑」里的规则来清~\n"
            + "点击元素卡片除了选中它、在面板下方调整 X / Y 偏移、缩放、透明度、旋转和水平翻转，还会按当前生效的互斥规则和多选设置演练一遍勾选~\n"
            + "直接点画板预览里的图层也能切换勾选，和点列表卡片走同一套多选设置和互斥规则，画板会跟着实时重绘~\n"
            + "被规则取消 / 选中的元素会直接用主题色标在卡片上，方便在这里测试自己写的互斥逻辑；演练只是预览，不会改掉元素本身的设置~\n"
            + builtinNote
            + "点「应用」后配置会保存到本地，下次打开这个立绘仍然生效的说~");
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
    // · 内置 / 外部 PSD 立绘：结构读取时捕获的 actorHooks 源码（没有就是空）
    // · 自定义 PSD 立绘：从空白开始
    function getMutexEditorContext() {
        if (!adjustState) { return null; }
        var isBuiltin = adjustState.kind === "builtin";
        var defaultSource = "";
        if (isBuiltin) {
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
            reference: buildMutexReference()
        };
    }

    // 切换标签页：只改显隐，不碰调整页里的未保存分组编辑（点「应用」才保存分组）~
    function setAdjustTab(tab) {
        ensureAdjustPage();
        var nextTab = (tab === "mutex") ? "mutex" : "groups";
        var wasTab = adjustActiveTab;
        adjustActiveTab = nextTab;
        var groupsPanel = byId("zseAdjustPanel");
        var mutexPanel = byId("zseMutexPanel");
        var previewPane = byId("zseAdjustPreviewPane");
        var groupsTab = byId("zseAdjustTabGroups");
        var mutexTab = byId("zseAdjustTabMutex");
        if (groupsPanel) { groupsPanel.style.display = adjustActiveTab === "mutex" ? "none" : ""; }
        if (mutexPanel) { mutexPanel.style.display = adjustActiveTab === "mutex" ? "flex" : "none"; }
        // 互斥逻辑标签只写代码，上面先不显示立绘预览，把空间都让给编辑区~
        if (previewPane) { previewPane.style.display = adjustActiveTab === "mutex" ? "none" : ""; }
        if (groupsTab) {
            groupsTab.classList.toggle("isActive", adjustActiveTab === "groups");
            groupsTab.setAttribute("aria-selected", adjustActiveTab === "groups" ? "true" : "false");
        }
        if (mutexTab) {
            mutexTab.classList.toggle("isActive", adjustActiveTab === "mutex");
            mutexTab.setAttribute("aria-selected", adjustActiveTab === "mutex" ? "true" : "false");
        }
        if (adjustActiveTab !== "mutex") {
            // 切回「分组与图层」时把预览重新画出来
            if (previewPane) { schedulePreviewDraw(); }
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

    function showAdjustPage() {
        ensureAdjustPage();
        if (adjustHideTimer) { clearTimeout(adjustHideTimer); adjustHideTimer = 0; }
        var nameEl = byId("zseAdjustSpriteName");
        if (nameEl) { nameEl.textContent = (adjustState && adjustState.name) || ""; }
        var groupsBox = byId("zseAdjustGroups");
        if (groupsBox) { groupsBox.scrollTop = 0; }
        previewImages = {};
        renderGroups();
        syncInspector();
        // 每次打开都从「分组与图层」开始，互斥逻辑编辑器按需加载
        setAdjustTab("groups");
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
        view.style.animation = "decideView_show 0.5s forwards cubic-bezier(0.00, 0.74, 0.01, 1.00)";
        bg.style.animation = "backGround_show 0.5s forwards cubic-bezier(0.00, 0.74, 0.01, 1.00)";
        schedulePreviewDraw();
    }

    function closeAdjustPage() {
        var bg = byId("zseSpriteAdjust_backGround");
        var view = byId("zseSpriteAdjust");
        if (!bg || !view) { return; }
        if (adjustHideTimer) { return; }
        // 收起时才清掉互斥编辑器的防抖定时器，不影响里面已经保存到本机的规则~
        if (window.zseMutexEditor && typeof window.zseMutexEditor.close === "function") {
            window.zseMutexEditor.close();
        }
        view.style.animation = "decideView_hide 0.5s forwards cubic-bezier(0.25, 0.10, 0.25, 1.00)";
        bg.style.animation = "backGround_hide 0.5s forwards cubic-bezier(0.25, 0.10, 0.25, 1.00)";
        adjustHideTimer = setTimeout(function () {
            adjustHideTimer = 0;
            bg.style.display = "none";
            view.style.display = "none";
            bg.style.animation = "";
            view.style.animation = "";
        }, 500);
    }

    function cancelAdjustPage() {
        if (adjustHideTimer) { return; }
        // 自定义 PSD 插入素材是直接往图层数组里加的，取消时把多出来的图层收回去，免得残留在内存里~
        if (adjustState && adjustState.kind === "custom" && adjustState.record
            && typeof adjustState.customBaseLayerCount === "number" && adjustState.record.layers
            && adjustState.record.layers.length > adjustState.customBaseLayerCount) {
            adjustState.record.layers.length = adjustState.customBaseLayerCount;
        }
        releaseRuleSandbox(adjustState);
        closeAdjustPage();
        adjustState = null;
    }

    // ---------- 打开调整页的入口 ----------
    function openCustomDraft(record) {
        if (!record) { return; }
        if (adjustState) { releaseRuleSandbox(adjustState); }
        ensureAdjustPage();
        var groups = buildCustomGroups(record);
        adjustState = {
            kind: "custom",
            mode: "new",
            actorKey: record.actorKey,
            name: record.name || "自定义立绘",
            record: record,
            actorConfig: null,
            groups: groups,
            // 记下打开时原本的图层数，取消时可以把插入素材多出来的图层收掉~
            customBaseLayerCount: (record.layers || []).length,
            selected: pickInitialSelection(groups),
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
        preloadAdjustMap(function () {
            var start = function (raw, errText, model) {
                if (!raw || !raw.groups || !raw.groups.length) {
                    showDialog("提示", "立绘结构读取失败：" + (errText || "没有读到可用的分组"));
                    return;
                }
                if (model) { patchRawImagesFromModel(raw, model); }
                patchRawFromActiveLists(raw, actorKey);
                var savedCfg = adjustCache[actorKey] || null;
                var groups = buildBuiltinGroups(raw, savedCfg);
                // 接着上次删过的原始图层继续记，保存时一起写回本机调整记录~
                var removedRefs = {};
                if (savedCfg && savedCfg.removedRefs) {
                    for (var rr = 0; rr < savedCfg.removedRefs.length; rr++) {
                        removedRefs[String(savedCfg.removedRefs[rr])] = true;
                    }
                }
                ensureAdjustPage();
                adjustState = {
                    kind: "builtin",
                    mode: "edit",
                    actorKey: actorKey,
                    name: info.name || raw.actorName || actorKey,
                    record: model || null,
                    actorConfig: cfg || null,
                    raw: raw,
                    rawItemMap: indexRawItems(raw),
                    removedRefs: removedRefs,
                    groups: groups,
                    selected: pickInitialSelection(groups)
                };
                adjustState.__sig = adjustSignature(adjustState);
                showAdjustPage();
            };
            var loadRaw = function (model) {
                tip("正在读取立绘结构...");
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
                loadExternalSpriteModel(actorKey, function (model) {
                    if (!model || !model.layers || !model.layers.length) {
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
                var groups = buildCustomGroups(model);
                adjustState = {
                    kind: "custom",
                    mode: "edit",
                    actorKey: actorKey,
                    name: cfg.name || model.name || "自定义立绘",
                    record: model,
                    actorConfig: cfg,
                    groups: groups,
                    // 记下打开时原本的图层数，取消时可以把插入素材多出来的图层收掉~
                    customBaseLayerCount: (model.layers || []).length,
                    selected: pickInitialSelection(groups),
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
                var head = document.createElement("div");
                head.className = "zseAdjustGroupHeader";
                var indexEl = document.createElement("span");
                indexEl.className = "zseAdjustGroupIndex";
                indexEl.textContent = (gi + 1) + ".";
                var nameInput = document.createElement("input");
                nameInput.type = "text";
                nameInput.className = "zseAdjustNameInput zseAdjustGroupName";
                nameInput.value = group.name || "";
                nameInput.setAttribute("aria-label", "分组名称");
                nameInput.addEventListener("input", function () {
                    group.name = this.value;
                    // 演练里规则改过的标题跟着改名换一下，隐藏时留下的「（xxx后使用）」后缀尽量保留~
                    if (group._simTitleText != null) {
                        var suffixMatch = String(group._simTitleText).match(/（[^（）]*后使用）$/);
                        group._simTitleText = (String(this.value).trim() || groupDisplayName(group))
                            + (suffixMatch ? suffixMatch[0] : "");
                    }
                    if (adjustState.selected && adjustState.selected.group === group) { syncInspector(); }
                });
                nameInput.addEventListener("click", function (e) { if (e.stopPropagation) { e.stopPropagation(); } });
                head.appendChild(indexEl);
                head.appendChild(nameInput);
                // 分组是否多选：和 rowList_init 的多选参数对应，开关样式沿用项目通用的 .switchRow 那一套~
                var multiOn = group.multiSelect !== false;
                var multiRow = document.createElement("div");
                multiRow.className = "switchRow";
                var multiLabel = document.createElement("label");
                multiLabel.className = "switchLabel";
                var switchBox = document.createElement("span");
                switchBox.className = "switchBox" + (multiOn ? " isOn" : "");
                var multiInput = document.createElement("input");
                multiInput.type = "checkbox";
                multiInput.checked = multiOn;
                multiInput.setAttribute("aria-label", "此分组允许同时选择多个元素");
                var switchTrack = document.createElement("span");
                switchTrack.className = "switchTrack";
                switchBox.appendChild(multiInput);
                switchBox.appendChild(switchTrack);
                var multiText = document.createElement("p");
                multiText.textContent = "多选";
                multiLabel.appendChild(switchBox);
                multiLabel.appendChild(multiText);
                multiRow.appendChild(multiLabel);
                multiInput.addEventListener("change", function () {
                    group.multiSelect = !!this.checked;
                    // 用类名同步开关配色，和项目里其它开关保持一致
                    switchBox.classList.toggle("isOn", !!this.checked);
                });
                head.appendChild(multiRow);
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
    }

    function createItemCard(group, index) {
        var item = group.items[index];
        var source = getItemSource(item);
        var card = document.createElement("div");
        // 卡片外观只跟互斥演练的勾选状态走，取消勾选后完全恢复未选中样式~
        card.className = "zseAdjustItem" + (item._simPicked ? " isPicked" : "");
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
            if (adjustState.selected && adjustState.selected.item === item) { syncInspector(); }
        });
        nameInput.addEventListener("click", function (e) {
            if (e.stopPropagation) { e.stopPropagation(); }
            selectAdjustItem(group, item);
        });
        card.appendChild(nameInput);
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
        card.addEventListener("click", function () { clickAdjustItem(group, item); });
        return card;
    }

    function selectAdjustItem(group, item) {
        if (!adjustState) { return; }
        adjustState.selected = { group: group, item: item };
        syncInspector();
        schedulePreviewDraw();
    }

    // ---------- 「分组与图层」里的互斥演练 ----------
    // 点元素卡片时，按真实生效的互斥规则（内置 actorHooks 或本机保存的规则）和多选设置演一遍，
    // 把被清掉 / 被选中的元素状态直接标到卡片上，方便在这里测试自己写的互斥逻辑~
    // 演练状态记在元素的 _simPicked 上，不参与「应用」保存；下次点击继续沿用，和真实面板累计勾选一个道理~
    function clickAdjustItem(group, item) {
        if (!adjustState) { return; }
        selectAdjustItem(group, item);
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
        var sandbox = state.raw && state.raw._ruleSandbox;
        if (sandbox && runAdjustBuiltinHook(sandbox, context, clickVItem)) { return; }
        // 沙盒不在时退回用引擎编译捕获到的源码，保证还能演一遍~
        var fallbackSource = (state.raw && state.raw.hookSource) || "";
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
        tip("正在读取素材...");
        var results = [];
        var skipped = 0;
        var index = 0;
        function next() {
            if (index >= files.length) {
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
        if (adjustState.selected && adjustState.selected.item === item) {
            adjustState.selected.group = targetGroup;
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
                // 内置 / 外部 PSD 立绘：把删掉的原始图层记下来，免得下次打开被当成新增图层补回来~
                if (adjustState.kind === "builtin" && item.ref && !item.inserted) {
                    if (!adjustState.removedRefs) { adjustState.removedRefs = {}; }
                    adjustState.removedRefs[String(item.ref)] = true;
                }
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
    }

    function absorbAndRemoveGroup(sourceGroup, targetGroup) {
        if (!adjustState || !sourceGroup || !targetGroup || sourceGroup === targetGroup) { return; }
        var moved = sourceGroup.items.slice();
        for (var i = 0; i < moved.length; i++) {
            var item = moved[i];
            targetGroup.items.push(item);
            if (adjustState.selected && adjustState.selected.item === item) {
                adjustState.selected.group = targetGroup;
            }
        }
        sourceGroup.items = [];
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
        var sel = adjustState && adjustState.selected && adjustState.selected.item
            ? adjustState.selected : null;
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
        if (x) { x.disabled = false; x.value = sel.item.dx || 0; }
        if (y) { y.disabled = false; y.value = sel.item.dy || 0; }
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

    // 找画布上点到的元素：从最上层往下找，只认当前已经勾选的可见图层~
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
        var canvasEl = byId("zseSpriteAdjustPreview");
        if (!canvasEl) { return; }
        var rect = canvasEl.getBoundingClientRect();
        if (!(rect.width > 0) || !(rect.height > 0)) { return; }
        var x = (ev.clientX - rect.left) * (canvasEl.width / rect.width);
        var y = (ev.clientY - rect.top) * (canvasEl.height / rect.height);
        var hit = findPreviewHitItem(x, y);
        if (!hit) { return; }
        clickAdjustItem(hit.group, hit.item);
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
                var multi = group.multiSelect !== false;
                list.multiSelectDefault = multi;
                list.isAbleToSelectMulti = multi
                    || (typeof actorHooksEnabled === "undefined" || !actorHooksEnabled);
                var newItems = [];
                var entries = group.items || [];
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

    // ---------- 应用 / 取消 ----------
    // 结构签名：只取会影响结果的部分（分组顺序、名字、元素名、偏移），
    // 用来判断「打开之后有没有改过还没应用」。
    function adjustSignature(st) {
        if (!st) { return ""; }
        var parts = [st.kind, st.mode, st.actorKey, st.name];
        var groups = st.groups || [];
        for (var i = 0; i < groups.length; i++) {
            var g = groups[i];
            parts.push("G" + (g.id || "") + "|" + (g.name || "") + "|" + (g.multiSelect ? 1 : 0));
            var items = g.items || [];
            for (var j = 0; j < items.length; j++) {
                var it = items[j];
                parts.push("I" + (it.layerIndex == null ? "" : it.layerIndex) + "|" + (it.name || "") +
                    "|" + (it.dx || 0) + "|" + (it.dy || 0));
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
            var layers = record.layers || [];
            var cGroups = [];
            var totalItems = 0;
            for (var gi = 0; gi < state.groups.length; gi++) {
                var g = state.groups[gi];
                var items = [];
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
                        rotation: normalizeItemRotation(it.rotation)
                    });
                    totalItems++;
                }
                cGroups.push({
                    name: String(g.name == null ? "" : g.name).trim() || "未命名分组",
                    multiSelect: g.multiSelect !== false,
                    items: items
                });
            }
            if (totalItems <= 0 || cGroups.length <= 0) {
                showDialog("提示", "至少需要保留一个分组和元素。");
                return;
            }
            record.config = { version: 1, groups: cGroups };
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
        var bGroups = [];
        for (var bgi = 0; bgi < state.groups.length; bgi++) {
            var bg = state.groups[bgi];
            var bItems = [];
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
                    rotation: normalizeItemRotation(bi.rotation)
                });
            }
            bGroups.push({
                key: bg.key,
                srcIndex: typeof bg.srcIndex === "number" ? bg.srcIndex : null,
                name: String(bg.name == null ? "" : bg.name).trim() || "未命名分组",
                multiSelect: bg.multiSelect !== false,
                items: bItems
            });
        }
        var saved = { version: 1, groups: bGroups };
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
        adjustCache[state.actorKey] = saved;
        preloadAdjustMap(function () {
            adjustCache[state.actorKey] = saved;
            writeAdjustMap(adjustCache, function (ok) {
                if (!ok) { tip("本机调整保存失败，重启后可能会丢失", 4000); }
            });
        });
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
        // 切换语言要整页重载，靠这个先问一句「还有没保存的修改」
        hasUnsavedChanges: hasUnsavedChanges
    };
})();
