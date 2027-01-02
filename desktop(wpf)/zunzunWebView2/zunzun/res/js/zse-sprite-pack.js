/* =========================================================
   自定义立绘打包文件（.zsepsd）模块
   - 把一个已经调好的自定义立绘（图层图 + 软件私有配置）打包成单个 .zsepsd 文件，
     方便在不同机器之间分享；对方导入后无需再经过 PSD 解析和调整页确认。
   - 格式取舍与 .zseproj 一致：
     1) 就是一份 UTF-8 JSON 文本，扩展名 .zsepsd；不打包、不压缩、不做二进制头，
        用文本编辑器能直接读懂，排查问题比自定义二进制方便。
     2) 包里是「解析后的图层图 + 软件私有部分」：分组/单选/偏移/缩放/透明度/翻转/
        旋转/闭眼顺序/嘴眼标记，以及立绘名、画师、画布尺寸等元信息。
     3) 不内嵌原始 PSD 二进制：包内只带解析后的图层位图，不保存、不搬运画师原始 PSD
        源文件；图层渲染用解析后的位图，不需要 ag-psd 二次解析。
     4) 素材版权仍归各画师所有，能否二次配布以作者许可为准；
        本格式只负责搬运，不随仓库内置任何第三方素材。
   - 对外接口：
     zseSpritePack.build(record)        由立绘记录生成可序列化的打包对象
     zseSpritePack.download(record)     打包并下载 .zsepsd 文件
     zseSpritePack.parseFile(file)      读取并校验一个 .zsepsd，归一化成立绘记录
     zseSpritePack.importFile(file)     解析后走现有自定义立绘通道登记到本机
   ========================================================= */
(function () {
    "use strict";

    var PACK_FORMAT = "zundamon-sprite-editor-sprite-pack";
    var PACK_VERSION = 1;
    var PACK_EXT = ".zsepsd";
    var PACK_KIND = "custom-sprite";

    // 复用自定义立绘模块的配置归一化（分组/元素字段兜底、闭眼/嘴眼标记整理）
    function customApi() {
        return (window.zseCustomSprite && typeof window.zseCustomSprite === "object")
            ? window.zseCustomSprite : null;
    }

    // 互斥规则存在独立的本机存储里（按 actorKey），分享打包时要一并带走
    function mutexApi() {
        return (window.zseMutexStore && typeof window.zseMutexStore === "object")
            ? window.zseMutexStore : null;
    }

    // 词条取词：非中文界面命中词表，拿不到就原样返回
    function T(text) {
        return (typeof window.lipT === "function") ? window.lipT(text) : text;
    }

    function packNow() {
        var d = new Date();
        var off = -d.getTimezoneOffset();
        var sign = off >= 0 ? "+" : "-";
        var a = Math.abs(off);
        function pad(n) { return String(n).length < 2 ? "0" + n : String(n); }
        return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate())
            + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds())
            + sign + pad(Math.floor(a / 60)) + ":" + pad(a % 60);
    }

    // 生成新的本地立绘 id：与现有 custom_ 前缀保持一致，避免导入时和本机已有立绘撞号
    function freshActorKey() {
        return "custom_" + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
    }

    // 校验包内携带的互斥规则：形状不对、或语法 / 蓝图校验不通过就拒绝导入，不把坏规则写进本机
    function validateMutex(raw) {
        if (raw == null) { return null; }
        if (typeof raw !== "object" || Array.isArray(raw)) {
            throw new Error(T("打包文件里的互斥规则校验没通过。"));
        }
        if (typeof raw.source !== "string") {
            throw new Error(T("打包文件里的互斥规则校验没通过。"));
        }
        var out = { source: raw.source };
        if (raw.blueprint && typeof raw.blueprint === "object" && !Array.isArray(raw.blueprint)) {
            out.blueprint = raw.blueprint;
            out.blueprintSource = typeof raw.blueprintSource === "string" ? raw.blueprintSource : raw.source;
        } else if (raw.blueprintSource != null) {
            if (typeof raw.blueprintSource !== "string") {
                throw new Error(T("打包文件里的互斥规则校验没通过。"));
            }
            out.blueprintSource = raw.blueprintSource;
        }
        var engine = (window.zseMutexEngine && typeof window.zseMutexEngine.check === "function")
            ? window.zseMutexEngine : null;
        if (engine) {
            var checked = engine.check(out.source);
            if (!checked || !checked.ok) {
                throw new Error(T("打包文件里的互斥规则校验没通过。"));
            }
        }
        if (out.blueprint) {
            var blueprint = (window.zseMutexBlueprint && typeof window.zseMutexBlueprint.validate === "function")
                ? window.zseMutexBlueprint : null;
            if (blueprint) {
                var graphCheck = blueprint.validate(out.blueprint);
                if (!graphCheck || !graphCheck.ok) {
                    throw new Error(T("打包文件里的互斥规则校验没通过。"));
                }
            }
        }
        return out;
    }

    // 归一化包内携带的 UST 口型数据（嘴集帧位图 + 元音映射）；非法或缺省时返回 null
    function sanitizeLip(lip) {
        if (!lip || typeof lip !== "object") { return null; }
        var frames = [];
        if (Array.isArray(lip.frames)) {
            for (var i = 0; i < lip.frames.length; i++) {
                var fr = lip.frames[i] || {};
                var img = String(fr.img || "");
                if (!img || img.length < 32) { continue; }
                frames.push({
                    id: String(fr.id || ("mouth_" + (i + 1))),
                    name: String(fr.name || ""),
                    x: Number(fr.x) || 0,
                    y: Number(fr.y) || 0,
                    w: Number(fr.w != null ? fr.w : fr.width) || 0,
                    h: Number(fr.h != null ? fr.h : fr.height) || 0,
                    img: img
                });
            }
        }
        var map = null;
        if (lip.map && typeof lip.map === "object") {
            map = {};
            Object.keys(lip.map).forEach(function (v) {
                var cands = lip.map[v];
                if (Array.isArray(cands)) {
                    var cleaned = cands.map(function (c) { return String(c); }).filter(Boolean);
                    if (cleaned.length) { map[v] = cleaned; }
                }
            });
            if (!Object.keys(map).length) { map = null; }
        }
        if (!frames.length && !map) { return null; }
        var out = { version: 1, mouthSet: String(lip.mouthSet || "zun1.1") };
        if (frames.length) { out.frames = frames; }
        if (map) { out.map = map; }
        return out;
    }

    // ---------------- 打包（record -> 打包对象） ----------------

    // 从当前嘴组（config.groups 里 mouth 组）按 layerIndex 收集嘴帧位图，补进 lip.frames。
    // 运行时嘴帧已经落进 layers，导出打包时据此重建，避免编辑器里新导入再导出丢掉嘴集。
    function rebuildLipFrames(record, layers) {
        var lip = record.lip && typeof record.lip === "object" ? record.lip : null;
        if (lip && Array.isArray(lip.frames) && lip.frames.length) { return lip; }
        var config = record.config || {};
        var groups = Array.isArray(config.groups) ? config.groups : [];
        var frames = [];
        groups.forEach(function (g) {
            if (!g || g.mouth !== true) { return; }
            var items = Array.isArray(g.items) ? g.items : [];
            items.forEach(function (it) {
                var li = it && Number(it.layerIndex);
                if (isNaN(li) || li < 0 || li >= layers.length) { return; }
                var L = layers[li];
                if (!L || !L.img) { return; }
                frames.push({
                    id: String(L.lipId || it.name || ("mouth_" + (frames.length + 1))),
                    name: String(L.name || it.name || ""),
                    x: Number(L.x) || 0,
                    y: Number(L.y) || 0,
                    w: Number(L.width) || 0,
                    h: Number(L.height) || 0,
                    img: String(L.img)
                });
            });
        });
        if (!frames.length) { return lip; }
        var out = { version: 1, mouthSet: String((lip && lip.mouthSet) || "zun1.1"), frames: frames };
        if (lip && lip.map && typeof lip.map === "object") { out.map = lip.map; }
        return out;
    }

    // 从一条立绘记录抽出可随包分发的字段；运行时缓存（stats、临时状态）不打包
    function build(record) {
        record = record || {};
        var layers = Array.isArray(record.layers) ? record.layers : [];
        if (!layers.length) {
            throw new Error(T("这条立绘里没有可用的图层，无法打包。"));
        }
        var sprite = {
            name: String(record.name || "自定义立绘"),
            character: String(record.character || "自定义立绘"),
            painter: String(record.painter || "自定义"),
            sourceKey: String(record.sourceKey || ""),
            // 改変标注：该打包由编辑器内调整 / 组合而成，再配布时须标明为改変后的立绘并遵守画师规章
            derived: true,
            sourceNotice: "改変した立ち絵です。再配布の際は元画师の規約・ガイドラインに従ってください。",
            canvasWidth: Number(record.canvasWidth) || 1000,
            canvasHeight: Number(record.canvasHeight) || 1000,
            // 图层只保留渲染与对位需要的字段，去掉运行时才有的临时状态
            layers: layers.map(function (L) {
                var out = {
                    uid: L.uid || "",
                    name: L.name || "",
                    path: L.path || "",
                    folderPath: L.folderPath || "",
                    folderName: L.folderName || "",
                    x: Number(L.x) || 0,
                    y: Number(L.y) || 0,
                    width: Number(L.width) || 0,
                    height: Number(L.height) || 0,
                    hidden: !!L.hidden,
                    visible: L.visible !== undefined ? !!L.visible : !L.hidden,
                    img: L.img || "",
                    lipId: L.lipId || undefined
                };
                // 旧版扁平记录靠这些字段识别与还原层级 / 混合模式，打包往返要原样保留
                if (L._idx !== undefined) { out._idx = Number(L._idx) || 0; }
                if (L.blendMode !== undefined) { out.blendMode = String(L.blendMode || "normal"); }
                if (L.opacity !== undefined) {
                    var op = Number(L.opacity);
                    out.opacity = isFinite(op) ? op : 1;
                }
                if (L._flip) { out._flip = true; }
                return out;
            }),
            // 软件私有配置：分组结构、单选互斥、元素变换、闭眼与嘴眼标记
            config: record.config || null
        };
        // 可选：包内携带的 UST 口型数据（嘴集帧位图 + 元音映射）；旧版本读取会自动忽略该字段。
        // 记录里没现成帧时，从当前嘴组把已落盘的嘴帧收集回来再打包。
        var lip = sanitizeLip(rebuildLipFrames(record, layers));
        if (lip) { sprite.lip = lip; }
        // 互斥规则（用户在调整页写的联动逻辑）也属于软件私有部分，有就一并带走
        var mutex = mutexApi();
        var rule = (mutex && record.actorKey) ? mutex.getRule(record.actorKey) : null;
        if (rule && typeof rule.source === "string") {
            sprite.mutex = {
                source: rule.source,
                blueprint: rule.blueprint || null,
                blueprintSource: rule.blueprintSource != null ? rule.blueprintSource : rule.source
            };
        }
        return {
            format: PACK_FORMAT,
            version: PACK_VERSION,
            kind: PACK_KIND,
            savedAt: packNow(),
            app: "zundamon-sprite-editor",
            sprite: sprite
        };
    }

    function packFileName(record) {
        var who = String((record && record.name) || "sprite").replace(/[\\/:*?"<>|\s]+/g, "_");
        return who + PACK_EXT;
    }

    function download(record) {
        var data = build(record);
        var text = JSON.stringify(data, null, 2);
        var blob = new Blob([text], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = packFileName(record);
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
        return data;
    }


    // ---------------- 解析（文件 -> 归一化 record） ----------------

    // 校验并归一化打包对象；返回 { record, warnings }，校验失败抛错
    function validate(data) {
        if (!data || typeof data !== "object") {
            throw new Error(T("这看起来不是立绘打包文件。"));
        }
        if (data.format !== PACK_FORMAT) {
            throw new Error(T("这看起来不是立绘打包文件。"));
        }
        var v = Number(data.version || 0);
        if (!(v >= 1)) { throw new Error(T("打包文件版本无法识别。")); }
        if (v > PACK_VERSION) { throw new Error(T("打包文件版本过新，请升级编辑器。")); }

        var sprite = data.sprite || {};
        var layers = Array.isArray(sprite.layers) ? sprite.layers : [];
        if (!layers.length) {
            throw new Error(T("打包文件里没有可用的图层。"));
        }
        var cleanedLayers = [];
        var indexMap = {};
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i] || {};
            if (!L.img || String(L.img).length < 32) { continue; }
            var layer = {
                uid: L.uid || ("zseLayer_" + (i + 1)),
                name: String(L.name || ("图层" + (i + 1))),
                path: String(L.path || L.name || ""),
                folderPath: String(L.folderPath || ""),
                folderName: String(L.folderName || ""),
                x: Number(L.x) || 0,
                y: Number(L.y) || 0,
                width: Number(L.width) || 0,
                height: Number(L.height) || 0,
                hidden: !!L.hidden,
                visible: L.visible !== undefined ? !!L.visible : !L.hidden,
                img: String(L.img),
                lipId: L.lipId || ""
            };
            if (L._idx !== undefined) { layer._idx = Number(L._idx) || 0; }
            if (L.blendMode !== undefined) { layer.blendMode = String(L.blendMode || "normal"); }
            if (L.opacity !== undefined) {
                var op = Number(L.opacity);
                layer.opacity = isFinite(op) ? op : 1;
            }
            if (L._flip) { layer._flip = true; }
            indexMap[i] = cleanedLayers.length;
            cleanedLayers.push(layer);
        }
        if (!cleanedLayers.length) {
            throw new Error(T("打包文件里的图层都缺少图片。"));
        }

        var record = {
            actorKey: freshActorKey(),
            name: String(sprite.name || "自定义立绘"),
            character: String(sprite.character || "自定义立绘"),
            painter: String(sprite.painter || "自定义"),
            sourceKey: String(sprite.sourceKey || ""),
            derived: sprite.derived === true,
            sourceNotice: String(sprite.sourceNotice || ""),
            savedAt: Date.now(),
            canvasWidth: Number(sprite.canvasWidth) || 1000,
            canvasHeight: Number(sprite.canvasHeight) || 1000,
            layers: cleanedLayers,
            // 缺图图层被过滤后，配置里的图层序号要跟着重排，免得指错图层
            config: remapConfigIndexes(sprite.config || null, indexMap)
        };
        // 互斥规则先校验再带回，导入登记时再写回本机存储
        var mutex = validateMutex(sprite.mutex);
        if (mutex) { record.mutex = mutex; }
        // UST 口型数据（可选）：包里带了就归一化带回，没带则为空，不影响旧包导入
        var lip = sanitizeLip(sprite.lip);
        if (lip) { record.lip = lip; }

        // 配置交给自定义立绘模块做字段兜底；拿不到模块就原样保留，交给结构脚本兜底
        var api = customApi();
        if (api && typeof api.sanitizeConfig === "function" && record.config) {
            try {
                record.config = api.sanitizeConfig(record, record.config, true);
            } catch (e) {
                console.warn("立绘打包配置归一化失败，按原样保留：", e);
            }
        }
        return { record: record };
    }

    // 过滤缺图图层后重排配置里的 layerIndex（分组条目、闭眼顺序），被丢弃图层的条目一并移除
    function remapConfigIndexes(raw, indexMap) {
        if (!raw || typeof raw !== "object") { return raw; }
        function cloneObj(obj) {
            var out = {};
            Object.keys(obj).forEach(function (k) { out[k] = obj[k]; });
            return out;
        }
        function mapKey(k) {
            var old = Number(k);
            if (!isFinite(old)) { return undefined; }
            return indexMap[old];
        }
        var out = cloneObj(raw);
        if (Array.isArray(raw.groups)) {
            out.groups = raw.groups.map(function (rg) {
                if (!rg || typeof rg !== "object") { return rg; }
                var g = cloneObj(rg);
                var items = Array.isArray(rg.items) ? rg.items : [];
                g.items = [];
                items.forEach(function (ri) {
                    if (!ri || typeof ri !== "object") { return; }
                    var ni = mapKey(ri.layerIndex);
                    if (ni === undefined) { return; }
                    var copy = cloneObj(ri);
                    copy.layerIndex = ni;
                    g.items.push(copy);
                });
                if (Array.isArray(rg.closedEyes)) {
                    g.closedEyes = rg.closedEyes.map(mapKey).filter(function (v) { return v !== undefined; });
                }
                return g;
            });
        }
        if (Array.isArray(raw.closedEyes)) {
            out.closedEyes = raw.closedEyes.map(mapKey).filter(function (v) { return v !== undefined; });
        }
        return out;
    }

    // 读文件文本 -> 校验 -> 归一化 record（异步，不直接登记）
    function parseFile(file) {
        return new Promise(function (resolve, reject) {
            if (!file) { reject(new Error(T("未选择文件。"))); return; }
            var reader = new FileReader();
            reader.onload = function () {
                var data;
                try {
                    data = JSON.parse(String(reader.result || ""));
                } catch (e) {
                    reject(new Error(T("打包文件读取失败，不是有效的 JSON。")));
                    return;
                }
                try {
                    var out = validate(data);
                    resolve(out.record);
                } catch (e2) {
                    reject(e2);
                }
            };
            reader.onerror = function () { reject(new Error(T("打包文件读取失败。"))); };
            reader.readAsText(file, "utf-8");
        });
    }

    // 把一条已校验、归一化的立绘记录登记到本机（本地文件导入 / 远程拉取共用）。
    // 等价于导入 PSD 后点应用；打包里带的互斥规则会先向用户确认，再写回本机存储，没有就不动现有规则。
    function importRecord(record) {
        var api = customApi();
        if (!api || typeof api.commitNew !== "function") {
            throw new Error(T("自定义立绘模块没有加载，无法登记打包立绘。"));
        }
        var mutex = mutexApi();
        var hasRule = record.mutex && mutex && typeof mutex.saveRule === "function"
            && typeof record.mutex.source === "string" && record.mutex.source.trim();

        function register() {
            if (!hasRule) {
                api.commitNew(record);
                return record;
            }
            // 先把规则写进本机，写成功再登记立绘；写失败就整个放弃，避免只导入一半
            return new Promise(function (resolve, reject) {
                mutex.saveRule(record.actorKey, record.mutex.source, {
                    blueprint: record.mutex.blueprint || null,
                    blueprintSource: record.mutex.blueprintSource
                }, function (ok) {
                    if (ok === false) {
                        reject(new Error(T("互斥规则保存失败，请重试。")));
                        return;
                    }
                    try {
                        api.commitNew(record);
                        resolve(record);
                    } catch (e) { reject(e); }
                });
            });
        }

        // 包内带可执行互斥脚本：先弹确认，用户同意才登记；无弹窗环境（测试等）退化为直接导入
        if (hasRule && typeof showConfirmView === "function") {
            return new Promise(function (resolve, reject) {
                showConfirmView(
                    T("导入确认"),
                    T("这个立绘打包文件附带了互斥规则（脚本），导入后会在本工具内执行。请确认来源可信，是否继续导入？"),
                    function () { resolve(register()); },
                    function () {
                        var err = new Error(T("已取消导入。"));
                        err.isCancelled = true;
                        reject(err);
                    }
                );
            });
        }
        return register();
    }

    // 解析后走现有自定义立绘通道登记到本机
    function importFile(file) {
        return parseFile(file).then(importRecord);
    }

    // 绑定隐藏的文件选择框；脚本在 body 末尾执行，DOM 一般已就绪，否则等 DOMContentLoaded
    function bind() {
        var input = document.getElementById("input_customSpritePack");
        if (input && !input._zsePackBound) {
            input._zsePackBound = true;
            input.addEventListener("change", function () {
                var file = input.files && input.files[0];
                input.value = "";
                if (!file) { return; }
                if (typeof showLoading === "function") { showLoading(T("正在导入立绘打包...")); }
                importFile(file).then(function () {
                    if (typeof hideLoading === "function") { hideLoading(); }
                    if (typeof tip === "function") { tip(T("打包立绘已导入")); }
                }).catch(function (e) {
                    if (typeof hideLoading === "function") { hideLoading(); }
                    if (e && e.isCancelled) {
                        if (typeof tip === "function") { tip(T("已取消导入。")); }
                        return;
                    }
                    if (typeof showDialog === "function") {
                        showDialog(T("导入失败"), (e && e.message) || T("打包文件无法识别，请重试。"));
                    }
                });
            });
        }
    }

    window.zseSpritePack = {
        FORMAT: PACK_FORMAT,
        VERSION: PACK_VERSION,
        EXT: PACK_EXT,
        build: build,
        download: download,
        validate: validate,
        parseFile: parseFile,
        importRecord: importRecord,
        importFile: importFile
    };

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bind);
    } else {
        bind();
    }
})();
