/* =========================================================
   自定义立绘（PSD 导入）模块
   - 允许导入任意分层 PSD：PSD 里的图层文件夹对应 rowList，文件夹里的图层对应每个 item
   - 导入解析完先交给独立的「立绘调整」页面确认分组/顺序/名称/偏移，再登记到立绘列表
   - 结构脚本 zse-custom-structure.js 加载后会回调这里，按保存的配置现场生成勾选列表
   - 修改后的结构保存在本地 IndexedDB 里，重启后仍按保存的配置生成的说~
   - 旧版 PSD 的图层名按 Shift-JIS / GBK 解码，渲染时带中日文兜底字体
   ========================================================= */
(function () {
    "use strict";

    var CFG_KEY = "__zseCustomConfigs"; // 与已导入的立绘数据同库同表，单独一个键存登记信息
    var STRUCTURE_SCRIPT = "res/js/zse-custom-structure.js";
    var DEFAULT_GROUP_NAME = "未分组图层";
    // 浏览器里渲染 PSD 文字（图层名、文字图层兜底绘制）时统一使用的中日文兜底字体栈
    var PSD_TEXT_FONT_FAMILY = "'xs', 'Microsoft YaHei', 'PingFang SC', 'Hiragino Sans', 'Yu Gothic', 'Meiryo', 'MS Gothic', 'Noto Sans CJK JP', 'Noto Sans CJK SC', sans-serif";
    var pendingRecord = null; // 交给结构脚本的 PSD 图层数据

    // ---------- IndexedDB 小工具 ----------
    function withStore(mode, fn, callback) {
        openExternalSpriteDB(function (db) {
            if (!db) { callback(false); return; }
            var done = false;
            function finish(ok) { if (done) { return; } done = true; callback(ok); }
            var timer = setTimeout(function () { finish(false); }, 20000);
            try {
                var tx = db.transaction(externalSpriteStoreName, mode);
                fn(tx.objectStore(externalSpriteStoreName), tx);
                tx.oncomplete = function () { clearTimeout(timer); finish(true); };
                tx.onerror = function () { clearTimeout(timer); finish(false); };
                tx.onabort = function () { clearTimeout(timer); finish(false); };
            } catch (e) {
                clearTimeout(timer);
                finish(false);
            }
        });
    }

    function readConfigList(callback) {
        openExternalSpriteDB(function (db) {
            if (!db) { callback([]); return; }
            try {
                var req = db.transaction(externalSpriteStoreName, "readonly")
                    .objectStore(externalSpriteStoreName).get(CFG_KEY);
                req.onsuccess = function () { callback(req.result || []); };
                req.onerror = function () { callback([]); };
            } catch (e) { callback([]); }
        });
    }

    function writeConfigList(list, callback) {
        withStore("readwrite", function (store) { store.put(list, CFG_KEY); }, callback);
    }

    // ---------- PSD 图层名解码 ----------
    function tryDecodeBytes(bytes, encoding) {
        try {
            if (typeof TextDecoder === "function") {
                return new TextDecoder(encoding).decode(bytes);
            }
        } catch (e) { }
        return "";
    }

    // 旧版 PSD 的图层名按系统编码（日文 Shift-JIS / 中文 GBK）存成单字节串，
    // ag-psd 会把每个字节当成一个字符返回；这里还原成正确的日文/中文，避免显示成方块或乱码
    function decodePsdText(text) {
        var str = String(text == null ? "" : text);
        if (!str) { return ""; }
        var hasHighByte = false;
        var hasWideChar = false;
        for (var i = 0; i < str.length; i++) {
            var code = str.charCodeAt(i);
            if (code > 0xFF) { hasWideChar = true; break; }
            if (code >= 0x80) { hasHighByte = true; }
        }
        if (hasWideChar || !hasHighByte) { return str; }
        var bytes = new Uint8Array(str.length);
        for (var j = 0; j < str.length; j++) { bytes[j] = str.charCodeAt(j) & 0xFF; }
        var candidates = ["shift_jis", "gbk", "utf-8"];
        var fallback = "";
        for (var k = 0; k < candidates.length; k++) {
            var decoded = tryDecodeBytes(bytes, candidates[k]);
            if (!decoded) { continue; }
            if (!fallback) { fallback = decoded; }
            if (decoded.indexOf("\uFFFD") === -1) { return decoded; }
        }
        return fallback || str;
    }

    // 元素缩放（10% ~ 300%）和透明度（0 ~ 1）的兜底归一化，和立绘调整页保持一致~
    function normalizeItemScale(value) {
        var n = Number(value);
        if (!isFinite(n) || n <= 0) { return 1; }
        if (n < 0.1) { return 0.1; }
        if (n > 3) { return 3; }
        return n;
    }

    function normalizeItemOpacity(value) {
        var n = Number(value);
        if (!isFinite(n)) { return 1; }
        if (n < 0) { return 0; }
        if (n > 1) { return 1; }
        return n;
    }

    function normalizeItemFlipX(value) {
        return value === true || value === 1 || value === "1" || value === "true";
    }

    function normalizeItemRotation(value) {
        var n = Number(value);
        if (!isFinite(n)) { return 0; }
        n = n % 360;
        if (n > 180) { n -= 360; }
        if (n < -180) { n += 360; }
        return n;
    }

    // ---------- PSD 解析 ----------
    function canvasToImageUrl(canvas) {
        var img = "";
        try { img = canvas.toDataURL("image/webp", 0.92); } catch (e) { img = ""; }
        if (!img || img.indexOf("data:image/webp") !== 0) {
            try { img = canvas.toDataURL("image/png"); } catch (e) { return ""; }
        }
        if (!img || img.length < 32) { return ""; }
        return img;
    }

    // 把 PSD 原始 ArrayBuffer 转成纯 base64（分块拼接，避免大文件一次性 btoa 爆栈）
    function arrayBufferToBase64(buffer) {
        if (!buffer || !buffer.byteLength) { return ""; }
        var bytes = new Uint8Array(buffer);
        var CHUNK = 0x8000;
        var parts = [];
        for (var i = 0; i < bytes.length; i += CHUNK) {
            var slice = bytes.subarray(i, i + CHUNK);
            var bin = "";
            for (var j = 0; j < slice.length; j++) { bin += String.fromCharCode(slice[j]); }
            parts.push(btoa(bin));
        }
        return parts.join("");
    }

    // PSD 文字图层没有栅格像素时，用浏览器画布兜底渲染文字；
    // ctx.font 里指定中日文兜底字体，避免日文显示成方块或空白
    function renderPsdTextLayerCanvas(node) {
        try {
            var t = node && node.text;
            if (!t || !t.text) { return null; }
            var text = String(t.text);
            var left = Number(node.left) || 0;
            var top = Number(node.top) || 0;
            var right = Number(node.right) || 0;
            var bottom = Number(node.bottom) || 0;
            var w = Math.ceil(right - left);
            var h = Math.ceil(bottom - top);
            if (!(w > 0) || !(h > 0)) {
                var bounds = t.bounds || t.boundingBox;
                if (bounds) {
                    w = Math.ceil((bounds.right || 0) - (bounds.left || 0));
                    h = Math.ceil((bounds.bottom || 0) - (bounds.top || 0));
                }
            }
            if (!(w > 0)) { w = 256; }
            if (!(h > 0)) { h = 64; }
            var c = document.createElement("canvas");
            c.width = Math.max(1, w);
            c.height = Math.max(1, h);
            var ctx = c.getContext("2d");
            if (!ctx) { return null; }
            var style = t.style || {};
            if ((!style.fontSize && !style.font) && t.styleRuns && t.styleRuns.length) {
                style = t.styleRuns[0].style || style;
            }
            var fontSize = Number(style.fontSize) || Math.max(12, Math.round(c.height * 0.7));
            var weight = style.fauxBold ? "bold " : "";
            var italic = style.fauxItalic ? "italic " : "";
            ctx.font = italic + weight + fontSize + "px " + PSD_TEXT_FONT_FAMILY;
            ctx.fillStyle = "#000000";
            ctx.textBaseline = "top";
            var lines = text.replace(/\r\n?/g, "\n").split("\n");
            var lineHeight = fontSize * 1.25;
            var startY = Math.max(0, (c.height - lines.length * lineHeight) / 2);
            for (var i = 0; i < lines.length; i++) {
                ctx.fillText(lines[i], 0, startY + i * lineHeight);
            }
            return c;
        } catch (e) {
            return null;
        }
    }

    // 解析 PSD 图层树：
    // - 图层文件夹 -> 分组（rowList）；文件夹里的直接图层 -> 分组的图层项（item）
    // - 嵌套文件夹各自继续展开成分组；同一文件夹里被文件夹隔开的直接图层按连续段拆组，
    //   保证每个图层在绘制顺序里的位置和 PSD 一致
    // - 返回的 config.groups / group.items 都是“从上到下”的顺序（与面板和图层层次一致）
    function parseCustomPsd(psd) {
        var layers = [];
        var groupsBottomUp = [];
        var uidSeed = 0;

        function makeLayer(node, parentHidden, folderPath, folderName) {
            var canvas = node && node.canvas;
            if ((!canvas || !canvas.width || !canvas.height) && node && node.text) {
                canvas = renderPsdTextLayerCanvas(node);
            }
            if (!canvas || !canvas.width || !canvas.height) { return null; }
            var img = canvasToImageUrl(canvas);
            if (!img) { return null; }
            var name = decodePsdText(node.name) || ("图层" + (layers.length + 1));
            var layerHidden = !!node.hidden;
            var layer = {
                uid: "zseLayer_" + (++uidSeed),
                name: name,
                path: folderPath ? (folderPath + "/" + name) : name,
                folderPath: folderPath || "",
                folderName: folderName || "",
                x: Number(node.left) || 0,
                y: Number(node.top) || 0,
                width: canvas.width,
                height: canvas.height,
                hidden: layerHidden,
                visible: !(parentHidden || layerHidden),
                img: img
            };
            layers.push(layer);
            layer.index = layers.length - 1;
            return layer;
        }

        function emitFolderRuns(folderName, segments) {
            var runs = [];
            for (var i = 0; i < segments.length; i++) {
                if (segments[i].kind === "layers") { runs.push(segments[i]); }
            }
            var runNo = 0;
            for (var s = 0; s < segments.length; s++) {
                var seg = segments[s];
                if (seg.kind === "layers") {
                    runNo++;
                    var gname = folderName || DEFAULT_GROUP_NAME;
                    if (runs.length > 1) { gname += " (" + runNo + ")"; }
                    groupsBottomUp.push({ name: gname, layers: seg.layers });
                } else {
                    walkFolder(seg.node, seg.parentHidden, seg.folderPath);
                }
            }
        }

        function walkFolder(node, parentHidden, parentPath) {
            var folderHidden = parentHidden || !!node.hidden;
            var folderName = decodePsdText(node.name) || "未命名分组";
            var folderPath = parentPath ? (parentPath + "/" + folderName) : folderName;
            var segments = [];
            var pending = [];
            var children = node.children || [];
            function flush() {
                if (pending.length) {
                    segments.push({ kind: "layers", layers: pending });
                    pending = [];
                }
            }
            for (var i = 0; i < children.length; i++) {
                var child = children[i];
                if (!child) { continue; }
                if (child.children) {
                    flush();
                    segments.push({ kind: "folder", node: child, parentHidden: folderHidden, folderPath: folderPath });
                } else {
                    var layer = makeLayer(child, folderHidden, folderPath, folderName);
                    if (layer) { pending.push(layer); }
                }
            }
            flush();
            emitFolderRuns(folderName, segments);
        }

        var roots = psd.children || [];
        var rootSegments = [];
        var rootPending = [];
        function flushRoot() {
            if (rootPending.length) {
                rootSegments.push({ kind: "layers", layers: rootPending });
                rootPending = [];
            }
        }
        for (var r = 0; r < roots.length; r++) {
            var root = roots[r];
            if (!root) { continue; }
            if (root.children) {
                flushRoot();
                rootSegments.push({ kind: "folder", node: root, parentHidden: false, folderPath: "" });
            } else {
                var loose = makeLayer(root, false, "", "");
                if (loose) { rootPending.push(loose); }
            }
        }
        flushRoot();
        emitFolderRuns(DEFAULT_GROUP_NAME, rootSegments);

        // 输出是从下到上，翻成配置页使用的从上到下顺序
        var groups = [];
        for (var g = groupsBottomUp.length - 1; g >= 0; g--) {
            var gb = groupsBottomUp[g];
            var gItems = [];
            for (var j = gb.layers.length - 1; j >= 0; j--) {
                var L = gb.layers[j];
                gItems.push({ layerIndex: L.index, name: L.name, dx: 0, dy: 0 });
            }
            if (gItems.length) {
                groups.push({ name: gb.name, multiSelect: true, items: gItems });
            }
        }
        return {
            layers: layers,
            config: { version: 1, groups: groups }
        };
    }

    // ---------- 配置整理与旧数据兜底 ----------
    // 旧版自定义立绘只存了扁平的 layers（带 path），按层级路径还原分组
    function buildConfigFromFlatLayers(record) {
        var layers = record.layers || [];
        var bottomUp = [];
        var current = null;
        var lastFolder = null;
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i] || {};
            var p = String(L.path || L.name || "");
            var segs = p.split("/").filter(function (s) { return !!s; });
            var folderPath = segs.length > 1 ? segs.slice(0, segs.length - 1).join("/") : "";
            var folderName = folderPath ? folderPath.split("/").pop() : DEFAULT_GROUP_NAME;
            if (!current || folderPath !== lastFolder) {
                current = { name: folderName, items: [] };
                bottomUp.push(current);
                lastFolder = folderPath;
            }
            current.items.push({
                layerIndex: i,
                name: L.name || segs[segs.length - 1] || ("图层" + (i + 1)),
                dx: 0,
                dy: 0
            });
        }
        var groups = [];
        for (var g = bottomUp.length - 1; g >= 0; g--) {
            groups.push({ name: bottomUp[g].name, items: bottomUp[g].items.slice().reverse() });
        }
        return { version: 1, groups: groups };
    }

    // 把任意配置整理成合法结构；keepEmpty=true 时保留空分组（调整页新建了还没放图层的 rowList 的说~）
    function sanitizeConfig(record, raw, keepEmpty) {
        var layers = record.layers || [];
        var groups = [];
        var rawGroups = raw && raw.groups ? raw.groups : [];
        var seenLayer = {};
        for (var i = 0; i < rawGroups.length; i++) {
            var rg = rawGroups[i] || {};
            var items = [];
            var rawItems = rg.items || [];
            for (var j = 0; j < rawItems.length; j++) {
                var ri = rawItems[j] || {};
                var idx = Number(ri.layerIndex);
                if (!isFinite(idx) || idx < 0 || idx >= layers.length) { continue; }
                if (seenLayer[idx]) { continue; } // 同一个 PSD 图层只允许出现在一个分组里
                seenLayer[idx] = true;
                var L = layers[idx] || {};
                items.push({
                    layerIndex: idx,
                    name: String(ri.name == null ? "" : ri.name).trim() || L.name || ("图层" + (idx + 1)),
                    dx: Number(ri.dx) || 0,
                    dy: Number(ri.dy) || 0,
                    scale: normalizeItemScale(ri.scale),
                    opacity: normalizeItemOpacity(ri.opacity),
                    flipX: normalizeItemFlipX(ri.flipX),
                    rotation: normalizeItemRotation(ri.rotation),
                    //调整页指定过的闭眼元素随元素一起留底，旧配置没有就按未指定处理~
                    closedEye: !!ri.closedEye
                });
            }
            if (items.length || keepEmpty) {
                // 闭眼元素按新记录的有序列表还原；旧记录只有元素上的 closedEye 单值标记，当成只有那一项~
                var orderedClosed = rowList_readClosedEyes(items, rg.closedEyes, function (it) {
                    return it ? it.layerIndex : null;
                });
                rowList_syncClosedEyeFlags(items, orderedClosed);
                var outGroup = {
                    name: String(rg.name == null ? "" : rg.name).trim() || "未命名分组",
                    //旧配置没有 multiSelect 字段时按可多选处理，和以前的行为保持一致~
                    multiSelect: rg.multiSelect !== false,
                    items: items,
                    //闭眼元素的有序列表（layerIndex），数组顺序就是眨眼时的播放顺序~
                    closedEyes: rowList_closedEyeKeys(orderedClosed, function (it) {
                        return it ? it.layerIndex : null;
                    })
                };
                //调整页标记的嘴部 / 眼睛分组随配置保存；旧配置没有这些字段就留空，交给调整页默认推断 / 运行时老规则匹配~
                if (typeof rg.mouth === "boolean") { outGroup.mouth = rg.mouth; }
                if (typeof rg.eye === "boolean") { outGroup.eye = rg.eye; }
                groups.push(outGroup);
            }
        }
        // 闭眼元素跨所有眼睛分组共用一条播放顺序：新配置根部有 closedEyes 就按它还原（映射成 layerIndex，过滤不存在的），
        // 老配置没有根部字段就把各分组自己的闭眼列表按分组顺序拼起来~
        var allItems = [];
        for (var ag = 0; ag < groups.length; ag++) {
            var gItems = groups[ag].items || [];
            for (var ai = 0; ai < gItems.length; ai++) { allItems.push(gItems[ai]); }
        }
        var layerKeyOf = function (it) { return it ? it.layerIndex : null; };
        var rootClosedKeys = [];
        if (raw && Array.isArray(raw.closedEyes)) {
            var orderedRoot = rowList_readClosedEyes(allItems, raw.closedEyes, layerKeyOf);
            rootClosedKeys = rowList_closedEyeKeys(orderedRoot, layerKeyOf);
        } else {
            var seenClosed = {};
            for (var gc = 0; gc < groups.length; gc++) {
                var gClosed = groups[gc].closedEyes || [];
                for (var gci = 0; gci < gClosed.length; gci++) {
                    var ck = String(gClosed[gci]);
                    if (!seenClosed[ck]) { seenClosed[ck] = true; rootClosedKeys.push(gClosed[gci]); }
                }
            }
        }
        return { version: 1, groups: groups, closedEyes: rootClosedKeys };
    }

    // 读取某个自定义立绘记录对应的配置；显式传了 keepEmpty 就按调用方要求决定要不要保留空分组
    function getRecordConfig(record, keepEmpty) {
        var keep = keepEmpty !== false;
        if (record && record.config && record.config.groups && record.config.groups.length) {
            var cfg = sanitizeConfig(record, record.config, keep);
            if (cfg.groups.length) { return cfg; }
        }
        return buildConfigFromFlatLayers(record);
    }

    // ---------- 结构生成：PSD 图层文件夹 -> 左侧分组列表 ----------
    function buildStructure(record) {
        var layers = record.layers || [];
        var cfg = getRecordConfig(record, true);
        canvasSizeX = record.canvasWidth || 1000;
        canvasSizeY = record.canvasHeight || 1000;
        nowActor = record.name || "自定义立绘";
        window.painter = record.painter || "自定义";
        window.readMe = "自定义导入的立绘：" + (record.name || "") + "\n共 " + layers.length
            + " 个元素，按 PSD 的图层文件夹自动分组，可在「立绘管理 - 设置」里调整的说~";
        document.body.dataset.actor = nowActor;

        // 跨组闭眼顺序：新配置读根部 closedEyes，老配置把各组自己的 closedEyes 按分组顺序拼起来~
        var rootClosedKeys = Array.isArray(cfg.closedEyes) ? cfg.closedEyes.slice() : [];
        if (!Array.isArray(cfg.closedEyes)) {
            var seenRootClosed = {};
            for (var cg = 0; cg < cfg.groups.length; cg++) {
                var cKeys = cfg.groups[cg].closedEyes || [];
                for (var cki = 0; cki < cKeys.length; cki++) {
                    var ckStr = String(cKeys[cki]);
                    if (!seenRootClosed[ckStr]) { seenRootClosed[ckStr] = true; rootClosedKeys.push(cKeys[cki]); }
                }
            }
        }
        var built = 0;
        for (var gi = 0; gi < cfg.groups.length; gi++) {
            var group = cfg.groups[gi];
            var items = group.items || [];
            var bin = [];
            var flags = [];
            var opacities = [];
            var rotations = [];
            var flips = [];
            var layerIndexes = [];
            // 配置里是“从上到下”，render() 按数组顺序从下往上绘制，所以这里反过来传
            for (var ii = items.length - 1; ii >= 0; ii--) {
                var entry = items[ii];
                var L = layers[entry.layerIndex];
                if (!L) { continue; }
                var dx = Number(entry.dx) || 0;
                var dy = Number(entry.dy) || 0;
                var itemScale = normalizeItemScale(entry.scale);
                var itemOpacity = normalizeItemOpacity(entry.opacity);
                var itemRotation = normalizeItemRotation(entry.rotation);
                var itemFlipX = normalizeItemFlipX(entry.flipX);
                var baseW = Number(L.width) || 0;
                var baseH = Number(L.height) || 0;
                var newW = baseW * itemScale;
                var newH = baseH * itemScale;
                bin.push({
                    img: L.img,
                    name: entry.name || L.name || ("图层" + (entry.layerIndex + 1)),
                    // 元素 id 用 PSD 图层序号生成（而不是按分组/顺序递增计数）：
                    // 这样在「分组与图层」里调顺序、挪分组、改名字/翻译名字，id 都不会变，
                    // 用户写好的互斥规则就能一直对上同一个元素的说~
                    id: "zseCustomItem_" + (Number(entry.layerIndex) + 1),
                    // 缩放围绕原图中心展开，偏移量加完后把多出来的位移补回去~
                    x: (Number(L.x) || 0) + dx + (baseW - newW) / 2,
                    y: (Number(L.y) || 0) + dy + (baseH - newH) / 2,
                    width: newW,
                    height: newH,
                    psdName: L.path || ""
                });
                flags.push(L.visible !== undefined ? !!L.visible : !L.hidden);
                opacities.push(itemOpacity);
                rotations.push(itemRotation);
                flips.push(itemFlipX);
                layerIndexes.push(Number(entry.layerIndex));
            }
            // 老配置没有 eye 标记字段时按分组名兜底判断是不是眼睛分组（和历史行为保持一致）~
            var eyeGroupAllowed = (typeof group.eye === "boolean")
                ? !!group.eye
                : (typeof rowList_isEyeId === "function" && rowList_isEyeId(group.name || ""));
            // 新建的空分组也照样建出来，保证调整页里的分组和编辑器里一致；多选参数和配置页里的勾选一致~
            rowList_init(group.name || "未命名分组", group.multiSelect !== false, bin);
            var list = allRowLists[allRowLists.length - 1];
            if (list) {
                // 嘴部 / 眼睛分组标记：调整页标记过就按标记写入结构，旧配置没有标记字段就交给老的规则兜底~
                if (typeof group.mouth === "boolean") { list.mouthMarked = !!group.mouth; }
                else { delete list.mouthMarked; }
                if (typeof group.eye === "boolean") { list.eyeMarked = !!group.eye; }
                else { delete list.eyeMarked; }
                // 默认勾选与 PSD 里实际可见的图层一致（父文件夹隐藏时子图层也视为隐藏）
                for (var k = 0; k < list.items.length; k++) {
                    if (flags[k]) { list.items[k].isSelected = true; }
                    list.items[k].opacity = opacities[k] !== undefined ? opacities[k] : 1;
                    list.items[k].rotation = rotations[k] !== undefined ? rotations[k] : 0;
                    list.items[k].flipX = flips[k] !== undefined ? flips[k] : false;
                    // 闭眼元素标记只有眼睛分组里才认，其它分组一律清掉防误用；
                    // closedEyeMarked 保持布尔，closedEyeOrder 记播放顺序（注意 list.items 顺序是反过来的）~
                    var closedPos = -1;
                    if (layerIndexes[k] !== undefined) {
                        for (var ci = 0; ci < rootClosedKeys.length; ci++) {
                            if (String(rootClosedKeys[ci]) === String(layerIndexes[k])) { closedPos = ci; break; }
                        }
                    }
                    if (eyeGroupAllowed && closedPos >= 0) {
                        list.items[k].closedEyeMarked = true;
                        list.items[k].closedEyeOrder = closedPos;
                    } else {
                        delete list.items[k].closedEyeMarked;
                        delete list.items[k].closedEyeOrder;
                    }
                }
            }
            built++;
        }
        if (typeof syncAllRowListStyles === "function") { syncAllRowListStyles(); }
        return { groups: built, items: layers.length };
    }

    // 结构脚本（res/js/zse-custom-structure.js）被加载后回调这里
    window.zseBuildCustomStructure = function () {
        var record = pendingRecord;
        pendingRecord = null;
        if (!record || !record.layers || !record.layers.length) {
            showDialog("导入失败", "没有拿到 PSD 图层数据，请重新导入。");
            return;
        }
        try {
            buildStructure(record);
        } catch (e) {
            console.error(e);
            showDialog("导入失败", "自定义立绘结构生成失败：" + (e && e.message ? e.message : "未知错误"));
        }
    };

    // 薄包装：自定义立绘没有固定结构，加载结构脚本前先把图层数据递过去
    var origOpenExternalSprite = window.openExternalSpriteWithLayers;
    window.openExternalSpriteWithLayers = function (config) {
        if (config && config.custom) { pendingRecord = arguments[1] || null; }
        return origOpenExternalSprite.apply(window, arguments);
    };

    // ---------- 登记到选立绘列表 ----------
    function makeConfig(meta) {
        return {
            actorKey: meta.actorKey,
            name: meta.name,
            character: meta.character || "自定义立绘",
            painter: meta.painter || "自定义",
            ico: meta.ico || "",
            custom: true,
            structureScript: STRUCTURE_SCRIPT
        };
    }

    function pickSpriteIcon(record) {
        var layers = record.layers || [];
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i];
            if (L && L.visible && L.img) { return L.img; }
        }
        return (layers[0] && layers[0].img) || "";
    }

    function registerEntry(config, icon) {
        if (!config || !config.actorKey || decideViewActorByKey[config.actorKey]) { return; }
        externalSpriteConfigs[config.actorKey] = config;
        if (typeof addItem === "function") {
            addItem(icon || config.ico || "", config.name, "", config.actorKey,
                config.character || "自定义立绘", config.painter || "自定义");
        }
        if (typeof renderDecideViewItemList === "function") { renderDecideViewItemList(); }
    }

    // 删除自定义立绘登记信息，并把选立绘列表里的占位项一起收走
    function forgetCustomSprite(actorKey, callback) {
        readConfigList(function (list) {
            var rest = [];
            for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i].actorKey !== actorKey) { rest.push(list[i]); }
            }
            writeConfigList(rest, function () {
                delete externalSpriteConfigs[actorKey];
                delete decideViewActorByKey[actorKey];
                delete externalSpriteModels[actorKey];
                for (var j = decideViewItemEntries.length - 1; j >= 0; j--) {
                    if (decideViewItemEntries[j].actorKey === actorKey) {
                        var node = decideViewItemEntries[j].item;
                        if (node && node.parentNode) { node.parentNode.removeChild(node); }
                        decideViewItemEntries.splice(j, 1);
                    }
                }
                if (typeof renderDecideViewItemList === "function") { renderDecideViewItemList(); }
                if (callback) { callback(); }
            });
        });
    }

    // 读取已导入立绘的完整记录：内存有缓存就直接用，没有再去 IndexedDB 里翻
    function loadCustomRecord(actorKey, callback) {
        if (externalSpriteModels[actorKey]) {
            callback(externalSpriteModels[actorKey]);
            return;
        }
        showLoading("正在读取立绘数据…");
        loadExternalSpriteModel(actorKey, function (model) {
            hideLoading();
            callback(model);
        });
    }

    // ---------- 提交保存后的自定义立绘 ----------
    function commitNewCustomSprite(record) {
        var key = record.actorKey;
        var name = record.name || "自定义立绘";
        var icon = pickSpriteIcon(record);
        var config = makeConfig({
            actorKey: key, name: name, character: "自定义立绘",
            painter: record.painter || "自定义", ico: icon
        });
        readConfigList(function (list) {
            list = Array.isArray(list) ? list : [];
            var found = false;
            for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i].actorKey === key) {
                    found = true;
                    list[i].name = name;
                    list[i].canvasWidth = record.canvasWidth;
                    list[i].canvasHeight = record.canvasHeight;
                }
            }
            if (!found) {
                list.push({
                    actorKey: key, name: name, painter: record.painter || "自定义",
                    canvasWidth: record.canvasWidth, canvasHeight: record.canvasHeight
                });
            }
            writeConfigList(list, function (ok) {
                if (!ok) { tip("自定义立绘登记失败，关掉软件后需要重新导入", 5000); }
                registerEntry(config, icon);
                externalSpriteModels[key] = record;
                if (typeof hideLocalSpriteView === "function") { hideLocalSpriteView(); }
                openExternalSpriteWithLayers(config, record);
            });
        });
    }

    function commitEditedCustomSprite(record, actorKey, existingConfig) {
        record.actorKey = actorKey;
        var name = record.name || "自定义立绘";
        var icon = pickSpriteIcon(record);
        var config = existingConfig || externalSpriteConfigs[actorKey] || makeConfig({
            actorKey: actorKey, name: name, character: "自定义立绘",
            painter: record.painter || "自定义", ico: icon
        });
        config.actorKey = actorKey;
        config.name = name;
        config.custom = true;
        config.structureScript = STRUCTURE_SCRIPT;
        config.ico = icon;
        externalSpriteConfigs[actorKey] = config;
        var info = decideViewActorByKey[actorKey];
        if (info) {
            info.name = name;
            info.icon = icon;
            info.painter = config.painter || info.painter;
        }
        for (var i = 0; i < decideViewItemEntries.length; i++) {
            if (decideViewItemEntries[i].actorKey === actorKey) {
                var entry = decideViewItemEntries[i];
                var imgEl = entry.item.querySelector("img");
                if (imgEl) { imgEl.src = icon || ""; }
                var pEl = entry.item.querySelector(".item p");
                if (pEl) { pEl.textContent = name; }
                break;
            }
        }
        readConfigList(function (list) {
            list = Array.isArray(list) ? list : [];
            for (var k = 0; k < list.length; k++) {
                if (list[k] && list[k].actorKey === actorKey) {
                    list[k].name = name;
                    list[k].painter = record.painter || "自定义";
                    list[k].canvasWidth = record.canvasWidth;
                    list[k].canvasHeight = record.canvasHeight;
                }
            }
            writeConfigList(list, function () {
                externalSpriteModels[actorKey] = record;
                if (typeof hideLocalSpriteView === "function") { hideLocalSpriteView(); }
                openExternalSpriteWithLayers(config, record);
            });
        });
    }

    // ---------- 对外接口：立绘调整页 / 立绘管理器用 ----------
    window.zseCustomSprite = {
        CFG_KEY: CFG_KEY,
        getRecordConfig: getRecordConfig,
        sanitizeConfig: sanitizeConfig,
        readConfigList: readConfigList,
        writeConfigList: writeConfigList,
        loadCustomRecord: loadCustomRecord,
        commitNew: commitNewCustomSprite,
        commitEdited: commitEditedCustomSprite,
        forget: forgetCustomSprite,
        pickIcon: pickSpriteIcon
    };

    // ---------- 导入入口 ----------
    function openCustomPsdPicker() {
        var input = document.getElementById("input_customSpritePsd");
        if (!input) { return; }
        input.setAttribute("accept", "*/*");
        input.removeAttribute("capture");
        input.value = "";
        input.click();
    }
    window.zseOpenCustomPsdPicker = openCustomPsdPicker;

    function importFile(file) {
        if (!file) { return; }
        if (typeof agPsd === "undefined") { showDialog("导入失败", "PSD 解析库没有加载，无法导入。"); return; }
        showLoading("正在解析 PSD...");
        agPsd.initializeCanvas(function (width, height) {
            var c = document.createElement("canvas");
            c.width = width;
            c.height = height;
            return c;
        });
        var reader = new FileReader();
        reader.onload = function () {
            var buffer = reader.result;
            var psd = null;
            var psdBase64 = "";
            var psdBytes = buffer && buffer.byteLength ? buffer.byteLength : 0;
            // 先把原始 PSD 二进制转 base64 留存，避免解析后再取不到源文件
            try { psdBase64 = arrayBufferToBase64(buffer); } catch (e) { psdBase64 = ""; }
            try {
                psd = agPsd.readPsd(buffer, { skipCompositeImageData: true, skipThumbnail: true });
            } catch (e) {
                hideLoading();
                showDialog("导入失败", "PSD 解析失败：" + (e && e.message ? e.message : "未知错误"));
                return;
            }
            var parsed = parseCustomPsd(psd);
            if (!parsed.layers.length) {
                hideLoading();
                showDialog("导入失败", "这个 PSD 里没有可用的图层。\n" +
                    "如果导出时勾了「合并图层副本」或只保存了拼合图像，请保留分层再导出一次。");
                return;
            }
            hideLoading();
            var name = String(file.name || "自定义立绘").replace(/\.[^.]+$/, "") || "自定义立绘";
            var key = "custom_" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
            var psdSource = null;
            if (psdBase64 && psdBytes) {
                psdSource = {
                    fileName: String(file.name || "source.psd"),
                    mime: String(file.type || "image/vnd.adobe.photoshop"),
                    bytes: psdBytes,
                    base64: psdBase64
                };
            }
            var record = {
                actorKey: key,
                name: name,
                painter: "自定义",
                savedAt: Date.now(),
                canvasWidth: psd.width || 1000,
                canvasHeight: psd.height || 1000,
                layers: parsed.layers,
                config: parsed.config,
                psd: psdSource
            };
            // 导入后交给独立的「立绘调整」页面确认结构，点应用才真正登记成自定义立绘的说~
            if (window.zseSpriteAdjust && typeof window.zseSpriteAdjust.openCustomDraft === "function") {
                window.zseSpriteAdjust.openCustomDraft(record);
            } else {
                showDialog("导入失败", "立绘调整模块没有加载，请检查 res/js/zse-sprite-adjust.js 是否存在。");
            }
        };
        reader.onerror = function () {
            hideLoading();
            showDialog("导入失败", "读取 PSD 文件失败。");
        };
        reader.readAsArrayBuffer(file);
    }

    // ---------- 启动时恢复已导入的自定义立绘 ----------
    function restore() {
        if (typeof openExternalSpriteDB !== "function" || typeof addItem !== "function") { return; }
        readConfigList(function (list) {
            if (!list || !list.length) { return; }
            var i = 0;
            (function next() {
                if (i >= list.length) {
                    if (typeof renderDecideViewItemList === "function") { renderDecideViewItemList(); }
                    return;
                }
                var meta = list[i++];
                if (!meta || !meta.actorKey) { next(); return; }
                loadExternalSpriteModel(meta.actorKey, function (model) {
                    if (model && model.layers && model.layers.length) {
                        externalSpriteModels[meta.actorKey] = model;
                        var icon = pickSpriteIcon(model);
                        registerEntry(makeConfig({
                            actorKey: meta.actorKey,
                            name: meta.name || model.name || "自定义立绘",
                            painter: meta.painter || model.painter || "自定义",
                            ico: icon
                        }), icon);
                    }
                    next();
                });
            })();
        });
    }

    // ---------- 绑定文件选择 ----------
    function bind() {
        var input = document.getElementById("input_customSpritePsd");
        if (input && !input._zseCustomBound) {
            input._zseCustomBound = true;
            input.addEventListener("change", function () {
                var file = input.files && input.files[0];
                input.value = "";
                if (file) { importFile(file); }
            });
        }
        restore();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bind);
    } else {
        bind();
    }
})();
