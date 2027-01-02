/* =========================================================
   远程立绘包双源模块
   - 编辑器内直接从远程素材仓拉取可导入的 .zsepsd 打包清单与包文件，
     走「Gitee 主源 → GitHub 回退」双源：主源超时 / 非 200 / 限流 / 解析失败，
     就自动试另一源，两个都失败才把错误抛给界面。
   - 两个源的取件方式不同（浏览器跨域限制）：
     * GitHub raw 带 Access-Control-Allow-Origin: *，可直接读文本；
     * Gitee 的 raw 文件不带 CORS 头，前端读不到，因此 Gitee 走 contents API
       （同样带 ACAO: *），文件内容以 base64 返回，解码后再解析。
   - 素材仓与代码仓分开：.zsepsd 内嵌图层图，属于素材，不随 GPL 代码仓分发；
     素材仓必须公开（前端匿名读，不带任何私人令牌）。
   - 当前 SOURCES 里的 styisme/zundamon-sprite-packs 是开发期临时素材源，
     正式发布前要替换成官方素材仓地址，不是最终定稿地址。
   - 本模块只负责「拉清单 / 拉包文本并归一化」，登记到本机复用 zse-sprite-pack
     的 validate + importRecord，不另造登记通道。
   - 对外接口：
     zseSpriteRemote.getManifest()      拉清单，返回 { source, sprites }
     zseSpriteRemote.fetchPack(entry, id) 拉一个打包文件，返回 { source, pack }
   ========================================================= */
(function () {
    "use strict";

    var MANIFEST_FORMAT = "zundamon-sprite-editor-pack-manifest";
    var MANIFEST_VERSION = 1;
    // 单次拉取最多等这么久：超时就判这个源失败，回退另一源，别让界面一直挂着
    var FETCH_TIMEOUT = 12000;

    // 双源顺序：Gitee 优先，GitHub 兜底。素材仓与代码仓分仓，均为公开匿名可读。
    // gitee-api：走 contents API，content 是 base64；github-raw：直接读 raw 文本。
    // 注意：下面两个 styisme/zundamon-sprite-packs 地址是开发期临时素材源，
    // 正式合并发布前必须替换为官方素材仓地址，不能当成已经定稿的长期地址。
    // 若以后上游接管素材分发，只需改这里的地址、分支与取件方式。
    var SOURCES = [
        {
            id: "gitee",
            label: "Gitee",
            kind: "gitee-api",
            apiBase: "https://gitee.com/api/v5/repos/styisme/zundamon-sprite-packs/contents/",
            branch: "master"
        },
        {
            id: "github",
            label: "GitHub",
            kind: "github-raw",
            prefix: "https://raw.githubusercontent.com/styisme/zundamon-sprite-packs/main/"
        }
    ];
    var MANIFEST_PATH = "manifest.json";

    // 带超时的 fetch：新版 WebView 用 AbortController 真取消，老环境靠定时器兜底，
    // 到点一定给调用方一个结果（和 checkUpdate.js 的写法保持一致）。
    function fetchResponse(url, timeoutMs) {
        return new Promise(function (resolve, reject) {
            var settled = false;
            var controller = (typeof AbortController === "function") ? new AbortController() : null;
            var timer = setTimeout(function () {
                if (settled) { return; }
                settled = true;
                if (controller) { try { controller.abort(); } catch (e) { } }
                var err = new Error("timeout");
                err.isTimeout = true;
                reject(err);
            }, timeoutMs);
            var init = {};
            if (controller) { init = Object.assign({}, init, { signal: controller.signal }); }
            try {
                if (typeof fetch !== "function") { throw new Error("fetch unavailable"); }
                fetch(url, init).then(function (res) {
                    if (settled) { return; }
                    if (!res.ok) {
                        settled = true;
                        clearTimeout(timer);
                        var httpErr = new Error("HTTP " + res.status);
                        httpErr.status = res.status;
                        reject(httpErr);
                        return;
                    }
                    settled = true;
                    clearTimeout(timer);
                    resolve(res);
                }, function (err) {
                    if (settled) { return; }
                    settled = true;
                    clearTimeout(timer);
                    reject(err);
                });
            } catch (err) {
                if (settled) { return; }
                settled = true;
                clearTimeout(timer);
                reject(err);
            }
        });
    }

    // base64 解码为 UTF-8 文本（Gitee API 返回的 content）
    function decodeBase64Text(encoded) {
        // contents 接口返回的 base64 可能带换行，先去掉空白再解码
        var bin = atob(String(encoded || "").replace(/\s+/g, ""));
        var bytes = new Uint8Array(bin.length);
        for (var i = 0; i < bin.length; i++) { bytes[i] = bin.charCodeAt(i); }
        return new TextDecoder("utf-8").decode(bytes);
    }

    // 计算文本的 SHA-256 十六进制摘要；环境不提供 Web Crypto 时返回 null（调用方据此跳过校验）
    function sha256Hex(text) {
        if (typeof crypto === "undefined" || !crypto.subtle || typeof TextEncoder !== "function") {
            return Promise.resolve(null);
        }
        var data = new TextEncoder().encode(text);
        return crypto.subtle.digest("SHA-256", data).then(function (buf) {
            var bytes = new Uint8Array(buf);
            var hex = "";
            for (var i = 0; i < bytes.length; i++) {
                var b = bytes[i].toString(16);
                if (b.length < 2) { b = "0" + b; }
                hex += b;
            }
            return hex;
        });
    }

    // 清单给了 sha256 就比对打包原文摘要；环境算不了哈希则跳过，留空清单条目不校验
    function verifyPackHash(text, entry) {
        var expect = String((entry && entry.sha256) || "").trim().toLowerCase();
        if (!expect) { return Promise.resolve(); }
        return sha256Hex(text).then(function (actual) {
            if (actual === null) { return; } // 环境不支持校验，不阻断
            if (actual !== expect) {
                var err = new Error("打包文件校验值不一致，可能已损坏或被篡改。");
                err.isContentError = true;
                throw err;
            }
        });
    }

    // contents API 路径：逐段编码，保留段间的斜杠
    function apiPath(rel) {
        return String(rel || "").split("/").map(encodeURIComponent).join("/");
    }

    // 按源的取件方式拼出 URL
    function buildUrl(src, rel) {
        if (src.kind === "gitee-api") {
            return src.apiBase + apiPath(rel) + "?ref=" + encodeURIComponent(src.branch);
        }
        return src.prefix + String(rel || "").replace(/^\/+/, "");
    }

    // 从响应里读出文本：github-raw 直接取正文；gitee-api 解 base64
    function responseToText(src, res) {
        if (src.kind === "gitee-api") {
            return res.json().then(function (data) {
                if (!data || typeof data.content !== "string") {
                    throw new Error("远程文件内容为空。");
                }
                return decodeBase64Text(data.content);
            });
        }
        return res.text();
    }

    // 拉取一个相对路径的文本内容，按源类型解码
    function fetchSourceText(src, rel) {
        var url = buildUrl(src, rel);
        return fetchResponse(url, FETCH_TIMEOUT).then(function (res) {
            return responseToText(src, res);
        });
    }

    // 校验并归一化清单：返回兜底后的立绘条目数组；格式不符直接抛错
    function normalizeManifest(data) {
        if (!data || typeof data !== "object") {
            throw new Error("清单不是有效对象。");
        }
        if (data.format !== MANIFEST_FORMAT) {
            throw new Error("清单格式无法识别。");
        }
        var v = Number(data.version || 0);
        if (!(v >= 1)) { throw new Error("清单版本无法识别。"); }
        if (v > MANIFEST_VERSION) { throw new Error("清单版本过新，请升级编辑器。"); }

        var list = Array.isArray(data.sprites) ? data.sprites : [];
        var out = [];
        for (var i = 0; i < list.length; i++) {
            var e = list[i] || {};
            var file = String(e.file || "");
            // 没有包路径的条目无法导入，跳过而不是整份清单报错
            if (!file) { continue; }
            out.push({
                name: String(e.name || "自定义立绘"),
                character: String(e.character || ""),
                painter: String(e.painter || ""),
                note: String(e.note || ""),
                file: file,
                sha256: e.sha256 ? String(e.sha256) : ""
            });
        }
        return out;
    }

    // 依次尝试各源拉清单；返回 { source, sprites }。全部失败抛聚合错误
    function getManifest() {
        var errors = [];
        function tryNext(i) {
            if (i >= SOURCES.length) {
                var agg = new Error("两个远程源都拉取失败，请检查网络后重试。");
                agg.errors = errors;
                return Promise.reject(agg);
            }
            var src = SOURCES[i];
            return fetchSourceText(src, MANIFEST_PATH).then(function (text) {
                var data;
                try {
                    data = JSON.parse(text);
                } catch (e) {
                    throw new Error("清单解析失败。");
                }
                var sprites = normalizeManifest(data);
                return { source: src, sprites: sprites };
            }).catch(function (e) {
                errors.push({ source: src.id, message: (e && e.message) || String(e) });
                return tryNext(i + 1);
            });
        }
        return tryNext(0);
    }

    // 拉一个打包文件：优先 preferSourceId 指定的源，失败再试另一源；返回 { source, pack }
    function fetchPack(entry, preferSourceId) {
        var order = SOURCES.slice();
        if (preferSourceId) {
            order.sort(function (a, b) {
                return (b.id === preferSourceId) - (a.id === preferSourceId);
            });
        }
        var errors = [];
        function tryNext(i) {
            if (i >= order.length) {
                var agg = new Error("打包文件下载失败，请检查网络后重试。");
                agg.errors = errors;
                return Promise.reject(agg);
            }
            var src = order[i];
            return fetchSourceText(src, entry.file).then(function (text) {
                var data;
                try {
                    data = JSON.parse(text);
                } catch (e) {
                    var parseErr = new Error("打包文件解析失败。");
                    parseErr.isContentError = true;
                    throw parseErr;
                }
                return verifyPackHash(text, entry).then(function () {
                    return { source: src, pack: data };
                });
            }).catch(function (e) {
                // 包内容/校验问题在两个镜像间是一致的，回退另一源没有意义，直接抛出
                if (e && e.isContentError) { return Promise.reject(e); }
                errors.push({ source: src.id, message: (e && e.message) || String(e) });
                return tryNext(i + 1);
            });
        }
        return tryNext(0);
    }

    window.zseSpriteRemote = {
        MANIFEST_FORMAT: MANIFEST_FORMAT,
        MANIFEST_VERSION: MANIFEST_VERSION,
        SOURCES: SOURCES,
        getManifest: getManifest,
        fetchPack: fetchPack,
        normalizeManifest: normalizeManifest
    };
})();
