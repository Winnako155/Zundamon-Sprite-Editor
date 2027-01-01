/* =========================================================
   立绘互斥逻辑的本机存储（独立模块）
   - 和立绘调整、自定义立绘共用 zundamonSpriteEditor 数据库的同一张表，
     单独用一个键 __zseMutexRules 存所有立绘的规则：
       { [actorKey]: { source: "规则文本", updatedAt: 时间戳,
                      blueprint: 蓝图节点图(可选), blueprintSource: 蓝图对应的源码(可选) } }
   - 只写本机 IndexedDB，绝不回写仓库里的立绘 js 的说~
   - 启动时预读进内存并缓存，引擎安装钩子时就能直接同步取到规则；
     切换立绘、重开软件后都会按这里保存的规则生效
   - source 是空字符串表示“这个立绘明确不执行互斥规则”；
     没有这个 actorKey 的记录才表示“使用立绘原本的 actorHooks”~
   ========================================================= */
(function (root) {
    "use strict";

    // 存在同一个 object store 里的键名，避免和其他模块的键撞车
    var RULES_KEY = "__zseMutexRules";

    var ruleCache = {}; // actorKey -> { source, updatedAt }
    var cacheLoaded = false;
    var cacheLoading = false;
    var loadWaiters = [];

    function openDb(callback) {
        if (typeof root.openExternalSpriteDB === "function") {
            root.openExternalSpriteDB(callback);
        } else {
            callback(null);
        }
    }

    function readRuleMap(callback) {
        if (typeof root.openExternalSpriteDB !== "function") { callback({}); return; }
        openDb(function (db) {
            if (!db) { callback({}); return; }
            try {
                var req = db.transaction(root.externalSpriteStoreName, "readonly")
                    .objectStore(root.externalSpriteStoreName).get(RULES_KEY);
                req.onsuccess = function () {
                    var map = req.result;
                    callback(map && typeof map === "object" ? map : {});
                };
                req.onerror = function () { callback({}); };
            } catch (e) {
                callback({});
            }
        });
    }

    function writeRuleMap(map, callback) {
        if (typeof root.openExternalSpriteDB !== "function") {
            if (callback) { callback(false); }
            return;
        }
        openDb(function (db) {
            if (!db) { if (callback) { callback(false); } return; }
            var called = false;
            function done(ok) {
                if (called) { return; }
                called = true;
                if (callback) { callback(ok); }
            }
            // 规则文本很小，但还是给足写入时间，超时后也要给界面一个结果
            var timer = setTimeout(function () { done(false); }, 20000);
            try {
                var tx = db.transaction(root.externalSpriteStoreName, "readwrite");
                tx.objectStore(root.externalSpriteStoreName).put(map, RULES_KEY);
                tx.oncomplete = function () { clearTimeout(timer); done(true); };
                tx.onerror = function () { clearTimeout(timer); done(false); };
                tx.onabort = function () { clearTimeout(timer); done(false); };
            } catch (e) {
                clearTimeout(timer);
                done(false);
            }
        });
    }

    // 启动时预读：读完通知所有排队等的人；引擎那边会再检查一次当前立绘要不要补装规则~
    function preload(callback) {
        if (cacheLoaded) {
            if (callback) { callback(); }
            return;
        }
        if (callback) { loadWaiters.push(callback); }
        if (cacheLoading) { return; }
        cacheLoading = true;
        readRuleMap(function (map) {
            ruleCache = {};
            if (map && typeof map === "object") {
                for (var key in map) {
                    if (!Object.prototype.hasOwnProperty.call(map, key)) { continue; }
                    var entry = map[key];
                    if (!entry || typeof entry.source !== "string") { continue; }
                    var cached = {
                        source: entry.source,
                        updatedAt: Number(entry.updatedAt) || 0
                    };
                    // 蓝图节点图是可选附带信息：引擎只看 source，编辑器切蓝图时用来还原布局和注释
                    if (entry.blueprint && typeof entry.blueprint === "object") {
                        cached.blueprint = entry.blueprint;
                        cached.blueprintSource = typeof entry.blueprintSource === "string"
                            ? entry.blueprintSource : entry.source;
                    }
                    ruleCache[key] = cached;
                }
            }
            cacheLoaded = true;
            cacheLoading = false;
            var waiters = loadWaiters.splice(0);
            for (var i = 0; i < waiters.length; i++) {
                try { waiters[i](); } catch (e) { console.error(e); }
            }
        });
    }

    function isLoaded() {
        return cacheLoaded;
    }

    // 同步读取某个立绘的本机规则；没保存过返回 null（注意：返回 null 和保存了空字符串是两回事）
    function getRule(actorKey) {
        if (!actorKey) { return null; }
        var entry = ruleCache[actorKey];
        if (!entry || typeof entry.source !== "string") { return null; }
        return entry;
    }

    function hasLocalRule(actorKey) {
        return getRule(actorKey) != null;
    }

    // 保存规则（空字符串也照存，表示明确让这个立绘不执行互斥规则）
    // extra 可选：{ blueprint: 节点图, blueprintSource: 蓝图生成的源码 }
    // 兼容老调用方式 saveRule(actorKey, source, callback)~
    function saveRule(actorKey, source, extra, callback) {
        if (typeof extra === "function") {
            callback = extra;
            extra = null;
        }
        if (!actorKey) { if (callback) { callback(false); } return; }
        preload(function () {
            var entry = {
                source: String(source == null ? "" : source),
                updatedAt: Date.now()
            };
            if (extra && extra.blueprint && typeof extra.blueprint === "object") {
                entry.blueprint = extra.blueprint;
                entry.blueprintSource = typeof extra.blueprintSource === "string"
                    ? extra.blueprintSource : entry.source;
            }
            ruleCache[actorKey] = entry;
            writeRuleMap(ruleCache, function (ok) {
                if (callback) { callback(ok); }
            });
        });
    }

    // 删除本机规则：删掉后这个立绘回到使用立绘脚本自带 actorHooks 的状态
    function removeRule(actorKey, callback) {
        if (!actorKey) { if (callback) { callback(true); } return; }
        preload(function () {
            if (Object.prototype.hasOwnProperty.call(ruleCache, actorKey)) {
                delete ruleCache[actorKey];
            }
            writeRuleMap(ruleCache, function (ok) {
                if (callback) { callback(ok); }
            });
        });
    }

    // 清空所有本机规则：设置页「恢复全部立绘至默认值」用，
    // 内存缓存和 IndexedDB 里的 __zseMutexRules 一起清掉，之后内置默认规则重新生效~
    function clearAllRules(callback) {
        var done = (typeof callback === "function") ? callback : function () { };
        preload(function () {
            ruleCache = {};
            if (typeof root.openExternalSpriteDB !== "function") { done(true); return; }
            openDb(function (db) {
                if (!db) { done(true); return; }
                var called = false;
                function finish(ok) {
                    if (called) { return; }
                    called = true;
                    done(ok);
                }
                var timer = setTimeout(function () { finish(false); }, 15000);
                try {
                    var tx = db.transaction(root.externalSpriteStoreName, "readwrite");
                    tx.objectStore(root.externalSpriteStoreName).delete(RULES_KEY);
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

    root.zseMutexStore = {
        RULES_KEY: RULES_KEY,
        preload: preload,
        isLoaded: isLoaded,
        getRule: getRule,
        hasLocalRule: hasLocalRule,
        saveRule: saveRule,
        removeRule: removeRule,
        clearAllRules: clearAllRules
    };

    // 模块加载完就先把本机规则读进内存，立绘加载时能立刻用上
    preload();
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
