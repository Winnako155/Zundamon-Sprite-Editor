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
     zseSpriteRemote.resolvePreviewUrl(entry, id) 解析清单里的预览图地址
     zseSpriteRemote.fetchPreview(entry, id) 懒加载一张预览图（不下载整个包）
   ========================================================= */
(function () {
    "use strict";

    var MANIFEST_FORMAT = "zundamon-sprite-editor-pack-manifest";
    var MANIFEST_VERSION = 1;

    // 词条取词：非中文界面命中词表，拿不到就原样返回
    function T(text) {
        return (typeof window.lipT === "function") ? window.lipT(text) : text;
    }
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
            rawBase: "https://gitee.com/styisme/zundamon-sprite-packs/raw/master/",
            branch: "master"
        },
        {
            id: "github",
            label: "GitHub",
            kind: "github-raw",
            prefix: "https://raw.githubusercontent.com/styisme/zundamon-sprite-packs/main/",
            rawBase: "https://raw.githubusercontent.com/styisme/zundamon-sprite-packs/main/"
        }
    ];
    var MANIFEST_PATH = "manifest.json";
    // 预览图字段候选：清单条目里任意一个非空字符串都可以直接当封面/缩略图用
    var PREVIEW_FIELDS = ["preview", "previewUrl", "thumb", "thumbnail", "cover", "icon", "image"];
    // 从包里抠一张图时的最大读取范围：按块递增，拿到一张完整图层图就停，绝不整包下载
    var PREVIEW_RANGE_SIZES = [65536, 131072, 262144];

    // 带超时的 fetch：新版 WebView 用 AbortController 真取消，老环境靠定时器兜底，
    // 到点一定给调用方一个结果（和 checkUpdate.js 的写法保持一致）。
    function fetchResponse(url, timeoutMs, extraInit) {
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
            var init = extraInit ? Object.assign({}, extraInit) : {};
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
                var err = new Error(T("打包文件校验值不一致，可能已损坏或被篡改。"));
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

    // 拼原始文件直链：预览图走 <img> 或 Range 请求时用，不经过 contents API 的 base64 包装
    function rawUrl(src, rel) {
        var base = (src && src.rawBase) ? src.rawBase : "";
        if (!base) { return ""; }
        return base + String(rel || "").replace(/^(?:\.\/|\/)+/, "");
    }

    function sourceById(id) {
        for (var i = 0; i < SOURCES.length; i++) {
            if (SOURCES[i].id === id) { return SOURCES[i]; }
        }
        return null;
    }

    // 从响应里读出文本：github-raw 直接取正文；gitee-api 解 base64
    function responseToText(src, res) {
        if (src.kind === "gitee-api") {
            return res.json().then(function (data) {
                if (!data || typeof data.content !== "string") {
                    throw new Error(T("远程文件内容为空。"));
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

    // 清单里如果带了现成的缩略图 / 封面字段就直接拿来用；没带返回空串，交给包内兜底
    function pickPreviewField(entry) {
        for (var i = 0; i < PREVIEW_FIELDS.length; i++) {
            var v = entry[PREVIEW_FIELDS[i]];
            if (typeof v === "string" && v.trim()) { return v.trim(); }
        }
        return "";
    }

    // 校验并归一化清单：返回兜底后的立绘条目数组；格式不符直接抛错
    function normalizeManifest(data) {
        if (!data || typeof data !== "object") {
            throw new Error(T("清单不是有效对象。"));
        }
        if (data.format !== MANIFEST_FORMAT) {
            throw new Error(T("清单格式无法识别。"));
        }
        var v = Number(data.version || 0);
        if (!(v >= 1)) { throw new Error(T("清单版本无法识别。")); }
        if (v > MANIFEST_VERSION) { throw new Error(T("清单版本过新，请升级编辑器。")); }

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
                preview: pickPreviewField(e),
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
                var agg = new Error(T("两个远程源都拉取失败，请检查网络后重试。"));
                agg.errors = errors;
                return Promise.reject(agg);
            }
            var src = SOURCES[i];
            return fetchSourceText(src, MANIFEST_PATH).then(function (text) {
                var data;
                try {
                    data = JSON.parse(text);
                } catch (e) {
                    throw new Error(T("清单解析失败。"));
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
                var agg = new Error(T("打包文件下载失败，请检查网络后重试。"));
                agg.errors = errors;
                return Promise.reject(agg);
            }
            var src = order[i];
            return fetchSourceText(src, entry.file).then(function (text) {
                var data;
                try {
                    data = JSON.parse(text);
                } catch (e) {
                    var parseErr = new Error(T("打包文件解析失败。"));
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

    // 解析清单里的预览图地址：完整 URL / data URL 直接用，相对路径按当前源的 raw 地址拼
    function resolvePreviewUrl(entry, sourceId) {
        var preview = String((entry && entry.preview) || "").trim();
        if (!preview) { return ""; }
        if (/^(?:https?:|data:|blob:)/i.test(preview)) { return preview; }
        var src = sourceById(sourceId) || SOURCES[0];
        return rawUrl(src, preview);
    }

    // 从包开头的分片文本里挑一张能代表整体的图：
    // 1) 包自己带 preview 字段时优先用；2) 否则挑已完整返回的可见图层里面积最大的一张
    function extractPreviewFromPartial(text) {
        if (!text) { return ""; }
        var pm = /"preview"\s*:\s*"(data:image\/[^"]+)"/.exec(text);
        if (pm) { return pm[1]; }
        var re = /\{[^{}]*"img"\s*:\s*"(data:image\/[^"]+)"[^{}]*\}/g;
        var m, best = "", bestArea = -1;
        while ((m = re.exec(text))) {
            var block = m[0];
            if (/"hidden"\s*:\s*true/.test(block)) { continue; }
            if (/"visible"\s*:\s*false/.test(block)) { continue; }
            var wm = /"width"\s*:\s*(\d+)/.exec(block);
            var hm = /"height"\s*:\s*(\d+)/.exec(block);
            var area = (wm ? Number(wm[1]) : 0) * (hm ? Number(hm[1]) : 0);
            if (area > bestArea) { bestArea = area; best = m[1]; }
        }
        return best;
    }

    // 只按 Range 读包开头一段；服务器不支持分段（返回 200）就中止，不把整个包拉下来
    function fetchRangeText(url, bytes) {
        return fetchResponse(url, FETCH_TIMEOUT, {
            headers: { Range: "bytes=0-" + (bytes - 1) }
        }).then(function (res) {
            if (res.status !== 206) {
                try {
                    if (res.body && typeof res.body.cancel === "function") { res.body.cancel(); }
                } catch (e) { }
                throw new Error("远程源不支持分段读取。");
            }
            return res.text();
        });
    }

    function fetchPreviewFromPack(entry, preferSourceId) {
        var order = SOURCES.slice();
        if (preferSourceId) {
            order.sort(function (a, b) {
                return (b.id === preferSourceId) - (a.id === preferSourceId);
            });
        }
        var errors = [];
        function tryNextSource(i) {
            if (i >= order.length) {
                var agg = new Error("远程预览图获取失败。");
                agg.errors = errors;
                return Promise.reject(agg);
            }
            var src = order[i];
            var url = rawUrl(src, entry.file);
            if (!url) { return tryNextSource(i + 1); }
            function trySize(si) {
                if (si >= PREVIEW_RANGE_SIZES.length) { return tryNextSource(i + 1); }
                return fetchRangeText(url, PREVIEW_RANGE_SIZES[si]).then(function (text) {
                    var img = extractPreviewFromPartial(text);
                    if (img) { return { url: img, source: src }; }
                    return trySize(si + 1);
                }).catch(function (e) {
                    errors.push({ source: src.id, message: (e && e.message) || String(e) });
                    return tryNextSource(i + 1);
                });
            }
            return trySize(0);
        }
        return tryNextSource(0);
    }

    // 懒加载预览图：清单有预览字段就直接给地址；没有才从包里按范围取一张图，不下载整包
    function fetchPreview(entry, preferSourceId) {
        if (entry && entry.preview) {
            return Promise.resolve({
                url: resolvePreviewUrl(entry, preferSourceId),
                source: sourceById(preferSourceId) || SOURCES[0]
            });
        }
        return fetchPreviewFromPack(entry, preferSourceId);
    }

    window.zseSpriteRemote = {
        MANIFEST_FORMAT: MANIFEST_FORMAT,
        MANIFEST_VERSION: MANIFEST_VERSION,
        SOURCES: SOURCES,
        getManifest: getManifest,
        fetchPack: fetchPack,
        normalizeManifest: normalizeManifest,
        resolvePreviewUrl: resolvePreviewUrl,
        fetchPreview: fetchPreview,
        extractPreviewFromPartial: extractPreviewFromPartial
    };
})();
