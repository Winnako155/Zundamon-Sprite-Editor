/* =========================================================
   自定义立绘打包文件（.zsepsd）模块
   - 把一个已经调好的自定义立绘（图层图 + 软件私有配置）打包成单个 .zsepsd 文件，
     方便在不同机器之间分享；对方导入后无需再经过 PSD 解析和调整页确认。
   - 格式取舍与 .zseproj 一致：
     1) 就是一份 UTF-8 JSON 文本，扩展名 .zsepsd；不打包、不压缩、不做二进制头，
        用文本编辑器能直接读懂，排查问题比自定义二进制方便。
     2) 包里是「解析后的图层图 + 软件私有部分」：分组/单选/偏移/缩放/透明度/翻转/
        旋转/闭眼顺序/嘴眼标记，以及立绘名、画师、画布尺寸等元信息。
     3) 原始 PSD 二进制作为可选的 psd 字段随包内嵌（base64）：导入 PSD 时留存了源文件
        就一并带走；没有留存则不带该字段，旧版本读取会自动忽略。图层渲染仍用解析后
        的位图，不需要 ag-psd 二次解析。
     4) 素材版权仍归各画师所有，能否二次配布（含原始 PSD 工程文件）以作者许可为准；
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

    // 从一条立绘记录抽出可随包分发的字段；运行时缓存（stats、临时状态）不打包
    function build(record) {
        record = record || {};
        var layers = Array.isArray(record.layers) ? record.layers : [];
        if (!layers.length) {
            throw new Error("这条立绘里没有可用的图层，无法打包。");
        }
        var sprite = {
            name: String(record.name || "自定义立绘"),
            character: String(record.character || "自定义立绘"),
            painter: String(record.painter || "自定义"),
            canvasWidth: Number(record.canvasWidth) || 1000,
            canvasHeight: Number(record.canvasHeight) || 1000,
            // 图层只保留渲染与对位需要的字段，去掉运行时才有的临时状态
            layers: layers.map(function (L) {
                return {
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
            }),
            // 软件私有配置：分组结构、单选互斥、元素变换、闭眼与嘴眼标记
            config: record.config || null
        };
        // 可选：包内携带的 UST 口型数据（嘴集帧位图 + 元音映射）；旧版本读取会自动忽略该字段
        var lip = sanitizeLip(record.lip);
        if (lip) { sprite.lip = lip; }
        // 可选：随包内嵌原始 PSD 二进制（base64）。导入时留存了源文件就一并带走，
        // 没有（旧包 / 内置立绘 / 未留存源的记录）则不带该字段，旧版本读取也会自动忽略。
        if (record.psd && record.psd.base64) {
            sprite.psd = {
                fileName: String(record.psd.fileName || "source.psd"),
                mime: String(record.psd.mime || "image/vnd.adobe.photoshop"),
                bytes: Number(record.psd.bytes) || 0,
                base64: String(record.psd.base64)
            };
        }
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

    // 把记录里留存的原始 PSD 二进制单独导出成 .psd 文件；没有留存则抛错
    function downloadPsd(record) {
        var psd = record && record.psd;
        if (!psd || typeof psd.base64 !== "string" || !psd.base64) {
            throw new Error("这条立绘没有留存原始 PSD 文件。");
        }
        var bin = atob(psd.base64);
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) { bytes[i] = bin.charCodeAt(i); }
        var blob = new Blob([bytes], { type: psd.mime || "image/vnd.adobe.photoshop" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = String(psd.fileName || "source.psd");
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
    }

    // ---------------- 解析（文件 -> 归一化 record） ----------------

    // 校验并归一化打包对象；返回 { record, warnings }，校验失败抛错
    function validate(data) {
        if (!data || typeof data !== "object") {
            throw new Error("这看起来不是立绘打包文件。");
        }
        if (data.format !== PACK_FORMAT) {
            throw new Error("这看起来不是立绘打包文件。");
        }
        var v = Number(data.version || 0);
        if (!(v >= 1)) { throw new Error("立绘打包文件版本无法识别。"); }
        if (v > PACK_VERSION) { throw new Error("立绘打包文件版本过新，请升级编辑器。"); }

        var sprite = data.sprite || {};
        var layers = Array.isArray(sprite.layers) ? sprite.layers : [];
        if (!layers.length) {
            throw new Error("打包文件里没有可用的图层。");
        }
        var cleanedLayers = [];
        for (var i = 0; i < layers.length; i++) {
            var L = layers[i] || {};
            if (!L.img || String(L.img).length < 32) { continue; }
            cleanedLayers.push({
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
            });
        }
        if (!cleanedLayers.length) {
            throw new Error("打包文件里的图层都缺少图片。");
        }

        var record = {
            actorKey: freshActorKey(),
            name: String(sprite.name || "自定义立绘"),
            character: String(sprite.character || "自定义立绘"),
            painter: String(sprite.painter || "自定义"),
            savedAt: Date.now(),
            canvasWidth: Number(sprite.canvasWidth) || 1000,
            canvasHeight: Number(sprite.canvasHeight) || 1000,
            layers: cleanedLayers,
            config: sprite.config || null,
            // 互斥规则原样带回，导入登记后再写回本机存储
            mutex: sprite.mutex || null
        };
        // UST 口型数据（可选）：包里带了就归一化带回，没带则为空，不影响旧包导入
        var lip = sanitizeLip(sprite.lip);
        if (lip) { record.lip = lip; }

        // 原始 PSD 源（可选）：包里带了就归一化带回，没带则置空，不影响旧包导入
        var psd = sprite.psd || null;
        if (psd && typeof psd.base64 === "string" && psd.base64) {
            record.psd = {
                fileName: String(psd.fileName || "source.psd"),
                mime: String(psd.mime || "image/vnd.adobe.photoshop"),
                bytes: Number(psd.bytes) || 0,
                base64: psd.base64
            };
        } else {
            record.psd = null;
        }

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

    // 读文件文本 -> 校验 -> 归一化 record（异步，不直接登记）
    function parseFile(file) {
        return new Promise(function (resolve, reject) {
            if (!file) { reject(new Error("未选择文件。")); return; }
            var reader = new FileReader();
            reader.onload = function () {
                var data;
                try {
                    data = JSON.parse(String(reader.result || ""));
                } catch (e) {
                    reject(new Error("打包文件读取失败，不是有效的 JSON。"));
                    return;
                }
                try {
                    var out = validate(data);
                    resolve(out.record);
                } catch (e2) {
                    reject(e2);
                }
            };
            reader.onerror = function () { reject(new Error("打包文件读取失败。")); };
            reader.readAsText(file, "utf-8");
        });
    }

    // 把一条已校验、归一化的立绘记录登记到本机（本地文件导入 / 远程拉取共用）。
    // 等价于导入 PSD 后点应用；打包里带的互斥规则一并写回本机存储，没有就不动现有规则。
    function importRecord(record) {
        var api = customApi();
        if (!api || typeof api.commitNew !== "function") {
            throw new Error("自定义立绘模块没有加载，无法登记打包立绘。");
        }
        api.commitNew(record);
        var mutex = mutexApi();
        if (record.mutex && mutex && typeof mutex.saveRule === "function") {
            return new Promise(function (resolve) {
                mutex.saveRule(record.actorKey, record.mutex.source, {
                    blueprint: record.mutex.blueprint || null,
                    blueprintSource: record.mutex.blueprintSource
                }, function () { resolve(record); });
            });
        }
        return record;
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
                importFile(file).then(function () {
                    if (typeof tip === "function") { tip("打包立绘已导入"); }
                }).catch(function (e) {
                    if (typeof showDialog === "function") {
                        showDialog("导入失败", (e && e.message) || "打包文件无法识别，请重试。");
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
        downloadPsd: downloadPsd,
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
