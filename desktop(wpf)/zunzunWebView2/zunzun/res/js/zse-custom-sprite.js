/* =========================================================
   自定义立绘导入
   - 允许导入任意分层 PSD，按 PSD 的组/图层现场生成左侧勾选列表
   - 默认勾选与 PSD 里可见图层一致，成图即 PSD 的样子
   - 导入结果沿用自带的 IndexedDB 存储，重启后立绘列表里还在
   - 不改动 decideView.js：结构走 config.structureScript 扩展点，
     卸载走一层薄包装，只在 config.custom 为真时接管
   ========================================================= */
(function () {
    "use strict";

    var CFG_KEY = "__zseCustomConfigs"; // 与已导入的立绘数据同库同表，单独一个键存登记信息
    var STRUCTURE_SCRIPT = "res/js/zse-custom-structure.js";
    var UNGROUPED = "未分组图层";
    var pendingRecord = null; //交给结构脚本的 PSD 图层数据
    var idSeed = 0;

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

    // ---------- 结构生成：PSD 图层树 -> 左侧分组列表 ----------
    function buildStructure(record) {
        var layers = record.layers || [];
        canvasSizeX = record.canvasWidth || 1000;
        canvasSizeY = record.canvasHeight || 1000;
        nowActor = record.name || "自定义立绘";
        var painterName = record.painter || "自定义";
        window.painter = painterName;
        window.readMe = "自定义导入的立绘：" + (record.name || "") + "\n共 " + layers.length
            + " 个图层，按 PSD 的图层组自动分组。\n素材版权与使用范围由你自行确认。";
        document.body.dataset.actor = nowActor;

        // 按 PSD 的第一层组名分组，保持 PSD 里的先后顺序
        var order = [], groups = {};
        for (var i = 0; i < layers.length; i++) {
            var segs = String(layers[i].path || layers[i].name || "").split("/").filter(Boolean);
            var gname = segs.length > 1 ? segs[0] : UNGROUPED;
            if (!groups[gname]) { groups[gname] = []; order.push(gname); }
            groups[gname].push(layers[i]);
        }

        // render() 会逆序遍历 allRowLists 绘制（后 init 的在底下），
        // 所以这里按 PSD 的组倒序初始化，再把 DOM 顺序翻回来，保证面板顺序和成图层次都对
        var setView = document.querySelector("#setView");
        for (var g = order.length - 1; g >= 0; g--) {
            var name = order[g];
            var members = groups[name];
            var bin = [];
            for (var k = 0; k < members.length; k++) {
                var L = members[k];
                bin.push({
                    img: L.img,
                    name: L.name || ("图层" + (k + 1)),
                    id: "zseCustomItem_" + (++idSeed),
                    x: L.x, y: L.y, width: L.width, height: L.height,
                    psdName: L.path
                });
            }
            // 全部按多选处理：任意组合，不会被同组互斥吃掉
            rowList_init(name, true, bin);
            var list = allRowLists[allRowLists.length - 1];
            if (setView && list) { //面板上按 PSD 从上到下的顺序排回去
                if (list.theTitle && list.theTitle.parentNode === setView) {
                    setView.insertBefore(list.theTitle, setView.firstChild);
                    setView.insertBefore(list, list.theTitle.nextSibling);
                }
            }
            // 预选状态跟 PSD 一致：PSD 里可见的图层默认勾上
            for (var m = 0; m < members.length; m++) {
                var item = list.items[m];
                if (item && !members[m].hidden) { item.isSelected = true; }
            }
        }
        if (typeof syncAllRowListStyles === "function") { syncAllRowListStyles(); }
        return { groups: order.length, items: layers.length };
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
    function registerEntry(config, icon) {
        if (!config || !config.actorKey || decideViewActorByKey[config.actorKey]) { return; }
        externalSpriteConfigs[config.actorKey] = config;
        if (typeof addItem === "function") {
            addItem(icon || config.ico || "", config.name, "", config.actorKey,
                config.character || "自定义立绘", config.painter || "自定义");
        }
        if (typeof renderDecideViewItemList === "function") { renderDecideViewItemList(); }
    }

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

    // ---------- 导入入口 ----------
    window.zseOpenCustomPsdPicker = function () {
        var input = document.getElementById("input_customSpritePsd");
        if (!input) { return; }
        input.value = "";
        input.click();
    };

    function importFile(file) {
        if (!file) { return; }
        if (typeof agPsd === "undefined") { showDialog("导入失败", "PSD 解析库没有加载，无法导入。"); return; }
        tip("正在解析 PSD，图层多的话要等几秒...", 4000);
        agPsd.initializeCanvas(function (width, height) {
            var c = document.createElement("canvas");
            c.width = width;
            c.height = height;
            return c;
        });
        var reader = new FileReader();
        reader.onload = function () {
            var psd = null;
            try {
                psd = agPsd.readPsd(reader.result, { skipCompositeImageData: true, skipThumbnail: true });
            } catch (e) {
                showDialog("导入失败", "PSD 解析失败：" + (e && e.message ? e.message : "未知错误"));
                return;
            }
            var layers = externalSpriteLayersFromPsd(psd);
            if (!layers.length) {
                showDialog("导入失败", "这个 PSD 里没有可用的图层。\n" +
                    "如果导出时勾了「合并图层副本」或只保存了拼合图像，请保留分层再导出一次。");
                return;
            }
            var name = String(file.name || "自定义立绘").replace(/\.[^.]+$/, "");
            var key = "custom_" + Date.now().toString(36);
            var meta = {
                actorKey: key, name: name, character: "自定义立绘", painter: "自定义",
                ico: layers[0].img
            };
            var record = {
                actorKey: key, name: name, painter: "自定义", savedAt: Date.now(),
                canvasWidth: psd.width || 1000, canvasHeight: psd.height || 1000, layers: layers
            };
            var config = makeConfig(meta);
            readConfigList(function (list) {
                list.push({
                    actorKey: key, name: name, painter: "自定义",
                    canvasWidth: record.canvasWidth, canvasHeight: record.canvasHeight
                });
                writeConfigList(list, function (ok) {
                    if (!ok) { tip("自定义立绘登记失败，关掉软件后需要重新导入", 5000); }
                    registerEntry(config, meta.ico);
                    externalSpriteModels[key] = record;
                    openExternalSpriteWithLayers(config, record);
                });
            });
        };
        reader.onerror = function () { showDialog("导入失败", "读取 PSD 文件失败。"); };
        reader.readAsArrayBuffer(file);
    }

    // ---------- 卸载：自定义项连登记一起清，列表里不留占位 ----------
    var origUninstallExternalSprite = window.uninstallExternalSprite;
    window.uninstallExternalSprite = function (config) {
        if (!(config && config.custom)) { return origUninstallExternalSprite.apply(window, arguments); }
        showConfirmView("卸载立绘",
            "卸载会删除本地保存的自定义立绘「" + config.name + "」数据，并从立绘列表里移除。\n确定卸载吗？",
            function () {
                deleteExternalSpriteModel(config.actorKey, function (result) {
                    if (result === "error") {
                        showDialog("卸载失败", "本地数据删除失败，请重试。");
                        return;
                    }
                    externalSpriteModels[config.actorKey] = null;
                    forgetCustomSprite(config.actorKey, function () {
                        renderLocalSpriteList();
                        tip(config.name + "已卸载");
                    });
                });
            });
    };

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
                loadExternalSpriteModel(meta.actorKey, function (model) {
                    if (model && model.layers && model.layers.length) {
                        externalSpriteModels[meta.actorKey] = model;
                        registerEntry(makeConfig({
                            actorKey: meta.actorKey, name: meta.name, painter: meta.painter || "自定义",
                            ico: (model.layers[0] && model.layers[0].img) || ""
                        }), (model.layers[0] && model.layers[0].img) || "");
                    }
                    next();
                });
            })();
        });
    }

    // ---------- 绑定文件选择 ----------
    function bind() {
        var input = document.getElementById("input_customSpritePsd");
        if (!input) { return; }
        input.addEventListener("change", function () {
            importFile(input.files && input.files[0]);
            input.value = "";
        });
        restore();
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", bind);
    } else {
        bind();
    }
})();
