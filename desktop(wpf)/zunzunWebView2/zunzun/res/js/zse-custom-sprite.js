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

    // ---------- 已导入自定义立绘的署名 / 协议对照表 ----------
    // 以 actorKey 为键：name=列表显示名（萌娘简体译名 + 括号引擎/衣装），character=按人物分组用的主名，
    // painter=立绘素材画师，intro=该角色 readMe 开头的归属说明（日文原文），guideline=官方规章链接。
    // 业务规则（镜像 / 特判）仍按 DB 里保存的旧名匹配，这里只覆盖展示字段与协议，不改写图层数据。
    var CUSTOM_SPRITE_META = {
        "custom_myclrc78": {
            name: "健音帝(UTAU)", character: "健音帝", painter: "saretra05",
            intro: "この作品は2ch発祥のキャラクター『すこってい/健音テイ』の二次創作物です。キャラクターの規約・ガイドライン(https://www.usamimi.info/~scottei/guide_voicebank.html)もご確認ください。",
            guideline: { label: "健音テイ 公式規約", url: "https://www.usamimi.info/~scottei/guide_voicebank.html" }
        },
        "custom_myclrd0h": {
            name: "呗音Oto(UTAU)", character: "呗音Oto", painter: "saretra05",
            intro: "この作品は歌声合成ツールUTAUの音声イメージキャラクター「唄音オト（デフォ妹）」の二次創作物です。",
            guideline: null
        },
        "custom_myclre18": {
            name: "呗音Uta(UTAU)", character: "呗音Uta", painter: "saretra05",
            intro: "この作品は歌声合成ツールUTAUのデフォルト音声イメージキャラクター「唄音ウタ（デフォ子）」の二次創作物です。利用の際にはキャラクターガイドライン（https://utaneuta.utau-synth.com/please.html）もご確認ください。",
            guideline: { label: "唄音ウタ ガイドライン", url: "https://utaneuta.utau-synth.com/please.html" }
        },
        "custom_myclrevh": {
            name: "桃音Momo(momose制服)", character: "桃音Momo", painter: "saretra05",
            intro: "この作品はUTAUをはじめとする音声合成用女声音源＆キャラクター「桃音モモ」の二次創作物です。利用の際にはキャラクター二次創作規約（https://w.atwiki.jp/momonemomo/pages/40.html）もご確認ください。",
            guideline: { label: "桃音モモ 二次創作規約", url: "https://w.atwiki.jp/momonemomo/pages/40.html" }
        },
        "custom_myclrgv5": {
            name: "桃音Momo(momo制服)", character: "桃音Momo", painter: "saretra05",
            intro: "この作品はUTAUをはじめとする音声合成用女声音源＆キャラクター「桃音モモ」の二次創作物です。利用の際にはキャラクター二次創作規約（https://w.atwiki.jp/momonemomo/pages/40.html）もご確認ください。",
            guideline: { label: "桃音モモ 二次創作規約", url: "https://w.atwiki.jp/momonemomo/pages/40.html" }
        },
        "custom_myclrhs7": {
            name: "桃音Momo", character: "桃音Momo", painter: "saretra05",
            intro: "この作品はUTAUをはじめとする音声合成用女声音源＆キャラクター「桃音モモ」の二次創作物です。利用の際にはキャラクター二次創作規約（https://w.atwiki.jp/momonemomo/pages/40.html）もご確認ください。",
            guideline: { label: "桃音モモ 二次創作規約", url: "https://w.atwiki.jp/momonemomo/pages/40.html" }
        },
        "custom_myclrixg": {
            name: "结月缘(Voiceroid2)", character: "结月缘", painter: "saretra05",
            intro: "この作品はVOCALOMAKETSが管理するキャラクター『結月ゆかり』の二次創作物です。キャラクター使用ガイドライン(https://vocalomakets.com/guidelines)もご確認ください。",
            guideline: { label: "VOCALOMAKETS ガイドライン", url: "https://vocalomakets.com/guidelines" }
        },
        "custom_myclrk0p": {
            name: "足立零", character: "足立零", painter: "saretra05",
            intro: "この作品は合同会社メカニカルガールのキャラクター「足立レイ」の二次創作物です。利用の際にはキャラクターガイドライン（https://mechanicalgirl.jp/guidelines/）もご確認ください。",
            guideline: { label: "足立レイ ガイドライン", url: "https://mechanicalgirl.jp/guidelines/" }
        },
        "custom_myclrl5l": {
            name: "绁星灯(Voiceroid2)", character: "绁星灯", painter: "saretra05",
            intro: "この作品はVOCALOMAKETSが管理するキャラクター『紲星あかり』の二次創作物です。キャラクター使用ガイドライン(https://vocalomakets.com/guidelines)もご確認ください。",
            guideline: { label: "VOCALOMAKETS ガイドライン", url: "https://vocalomakets.com/guidelines" }
        },
        "custom_myclrlpm": {
            name: "油库里雾雨魔理沙", character: "雾雨魔理沙", painter: "saretra05",
            intro: "この作品は東方Projectのキャラクター『霧雨魔理沙』の二次創作物です。東方Projectの二次創作ガイドライン(https://touhou-project.news/guideline/)もご確認ください。",
            guideline: { label: "東方Project 二次創作ガイドライン", url: "https://touhou-project.news/guideline/" }
        },
        "custom_myclrm5g": {
            name: "油库里博丽灵梦", character: "博丽灵梦", painter: "saretra05",
            intro: "この作品は東方Projectのキャラクター『博麗霊夢』の二次創作物です。東方Projectの二次創作ガイドライン(https://touhou-project.news/guideline/)もご確認ください。",
            guideline: { label: "東方Project 二次創作ガイドライン", url: "https://touhou-project.news/guideline/" }
        },
        "custom_myclrn30": {
            name: "束音Loze(UTAU)", character: "束音Loze", painter: "saretra05",
            intro: "この作品は2ch発祥のキャラクター『束音ローゼンフェルド』の二次創作物です。",
            guideline: null
        },
        "custom_myclrnx9": {
            name: "亚北音留", character: "亚北音留", painter: "saretra05",
            intro: "この作品は、ピアプロ・キャラクター・ライセンス（PCL、http://piapro.jp/license/pcl）に基づいて、クリプトン・フューチャー・メディア株式会社のキャラクター「初音ミク」に依拠して制作されたキャラクター「亞北ネル」を描いたものです。",
            guideline: { label: "ピアプロ・キャラクター・ライセンス", url: "http://piapro.jp/license/pcl" }
        },
        "custom_myclrp4t": {
            name: "重音Teto(Synthesizer V)", character: "重音Teto", painter: "saretra05",
            intro: "この作品は『線』及び『小山乃舞世』が権利者であり、オフィシャルサークル『ツインドリル』が管理するキャラクター『重音テト』の二次創作物です。利用の際にはキャラクター利用規約（https://kasaneteto.jp/guideline/ctu.html）もご確認ください。",
            guideline: { label: "重音テト 利用規約", url: "https://kasaneteto.jp/guideline/ctu.html" }
        },
        "custom_myclrqa2": {
            name: "重音Teto(UTAU)", character: "重音Teto", painter: "saretra05",
            intro: "この作品は『線』及び『小山乃舞世』が権利者であり、オフィシャルサークル『ツインドリル』が管理するキャラクター『重音テト』の二次創作物です。利用の際にはキャラクター利用規約（https://kasaneteto.jp/guideline/ctu.html）もご確認ください。",
            guideline: { label: "重音テト 利用規約", url: "https://kasaneteto.jp/guideline/ctu.html" }
        },
        "custom_myclrrad": {
            name: "重音Teto(VOICEPEAK)", character: "重音Teto", painter: "saretra05",
            intro: "この作品は『線』及び『小山乃舞世』が権利者であり、オフィシャルサークル『ツインドリル』が管理するキャラクター『重音テト』の二次創作物です。利用の際にはキャラクター利用規約（https://kasaneteto.jp/guideline/ctu.html）もご確認ください。",
            guideline: { label: "重音テト 利用規約", url: "https://kasaneteto.jp/guideline/ctu.html" }
        },
        "custom_myclrs5t": {
            name: "雪歌Yufu(UTAU)", character: "雪歌Yufu", painter: "saretra05",
            intro: "この作品はSnowY projectのキャラクター「雪歌ユフ」の二次創作物です。キャラクター利用規約や公式ページ(http://sekkayufu.web.fc2.com/)もご確認ください。",
            guideline: { label: "雪歌ユフ 公式ページ", url: "http://sekkayufu.web.fc2.com/" }
        },
        "custom_myclrt7v": {
            name: "初音未来(V2)", character: "初音未来", painter: "saretra05",
            intro: "この作品はピアプロ・キャラクター・ライセンスに基づいてクリプトン・フューチャー・メディア株式会社のキャラクター「初音ミク」を描いたものです。クリプトン・フューチャー・メディアが定めるキャラクター利用のガイドライン(https://piapro.jp/license/character_guideline)をお守りいただくことをお願いします。",
            guideline: { label: "クリプトン キャラクターガイドライン", url: "https://piapro.jp/license/character_guideline" }
        },
        "custom_myclrubp": {
            name: "初音未来(NT)", character: "初音未来", painter: "saretra05",
            intro: "この作品はピアプロ・キャラクター・ライセンスに基づいてクリプトン・フューチャー・メディア株式会社のキャラクター「初音ミク」を描いたものです。クリプトン・フューチャー・メディアが定めるキャラクター利用のガイドライン(https://piapro.jp/license/character_guideline)をお守りいただくことをお願いします。",
            guideline: { label: "クリプトン キャラクターガイドライン", url: "https://piapro.jp/license/character_guideline" }
        },
        "custom_myclrvi2": {
            name: "爱莲娜·芙缇(Synthesizer V)", character: "爱莲娜·芙缇", painter: "saretra05",
            intro: "この作品はANIMEN/VOLORが管理するキャラクター『エレノア・フォルテ』の二次創作物です。",
            guideline: null
        }
    };

    // 协议公共条款（各素材 readMe 共通，日文原文）
    var README_COMMON = [
        "動画で使っている立ち絵素材です。Live2D無料版で使えます。",
        "psdファイル単体では立ち絵としての使用はできません。",
        "",
        "禁止事項",
        "・キャラクター権利元に迷惑をかける利用",
        "・立ち絵やキャラクターの制作者、権利者を偽る行為",
        "・公序良俗に反する利用",
        "・商用利用や金銭のやり取りが伴う利用",
        "\t例：LINEスタンプ化しての販売、立ち絵の有償配布",
        "\t許可：ニコニコ動画やYouTube、ブログなどでの広告収益化は問題ありません",
        "・その他、違法行為等の不適切と判断される利用方法",
        "",
        "許可されている利用",
        "・psdファイルを差し替えての利用（モデリングデータの再利用）",
        "・改変した立ち絵の無償での再配布",
        "\t再配布の際は「改変した立ち絵」である旨をご記載ください。ただし、一部パーツの流用程度であれば記載は不要です。",
        "・その他、禁止事項に該当しない利用",
        "",
        "その他",
        "・再モデリングなどして破綻を減らしたリ、衣装違いの作成、差分を多く追加するなどしていただけた場合は制作者にも共有していただけると非常にうれしいです。動かない立ち絵などを作った場合もぜひ共有してください。",
        "・Live2D側でのパーツの位置調整や変形のため、psdファイルでは各パーツが正確な形状ではない場合があります。改変や再モデリングを行う際はご注意ください。"
    ];

    // 立绘素材画师主页（全部素材共通）
    var AUTHOR_LINKS = [
        { label: "YouTube", url: "https://www.youtube.com/@saretra05" },
        { label: "X", url: "https://x.com/saretra05_" },
        { label: "Bluesky", url: "https://bsky.app/profile/saretra05.bsky.social" }
    ];

    // 按 record / meta 对象查找归属元信息：包内稳定 sourceKey 优先，其次列表名精确，
    // 再按人物主名兜底。导入后 actorKey 会重新生成，不能再只靠它命中。
    function getCustomMeta(ref) {
        if (!ref) { return null; }
        if (typeof ref === "string") { ref = { actorKey: ref }; }
        if (ref.sourceKey && CUSTOM_SPRITE_META[ref.sourceKey]) { return CUSTOM_SPRITE_META[ref.sourceKey]; }
        var keys = Object.keys(CUSTOM_SPRITE_META);
        if (ref.name) {
            for (var i = 0; i < keys.length; i++) {
                if (CUSTOM_SPRITE_META[keys[i]].name === ref.name) { return CUSTOM_SPRITE_META[keys[i]]; }
            }
        }
        if (ref.character) {
            for (var j = 0; j < keys.length; j++) {
                if (CUSTOM_SPRITE_META[keys[j]].character === ref.character) { return CUSTOM_SPRITE_META[keys[j]]; }
            }
        }
        return ref.actorKey ? (CUSTOM_SPRITE_META[ref.actorKey] || null) : null;
    }

    // 拼接日文协议正文（showDialog 纯文本展示）
    function buildCustomReadme(meta) {
        var lines = [meta.intro, "", README_COMMON.join("\n"), "========================================", "制作: " + meta.painter];
        AUTHOR_LINKS.forEach(function (l) { lines.push(l.url); });
        return lines.join("\n");
    }

    // 协议弹窗用的可点链接：官方规章在前，画师主页在后
    function buildCustomNoticeLinks(meta) {
        var links = [];
        if (meta.guideline) { links.push(meta.guideline); }
        AUTHOR_LINKS.forEach(function (l) { links.push({ label: "作者 " + l.label, url: l.url }); });
        return links;
    }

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
                    lipId: String(ri.lipId || L.lipId || ""),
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

    // ================= 旧版扁平记录的规则引擎（回迁自本地增强脚本） =================
    // 仅用于 isLegacyRecord 判定为旧记录的条目：按 PSD 图层路径分类归并单选/叠加桶，
    // 眼/眉/臂/腿/发型/嘴部按本地规则重建分组；新导入记录仍走上面的原生 config.groups 路径。
    var legacyIdSeed = 0;

    // 嘴部替换为俊子（zun1.1）嘴集单选整嘴帧，静态官方素材，按角色旧嘴中心锚点对齐
    var MOUTH_ASSET_DIR = "res/zun1.1/Head Front/Mouth/";
    var MOUTH_PRESETS = [
        { f: "Mufu.png", n: "姆呼", x: 465, y: 479, w: 66, h: 18 },
        { f: "Hou.png", n: "呼哦", x: 469, y: 464, w: 57, h: 52 },
        { f: "Hoa.png", n: "呼啊", x: 465, y: 467, w: 62, h: 46 },
        { f: "Hoa-.png", n: "呼啊—", x: 465, y: 463, w: 63, h: 53 },
        { f: "N.png", n: "嗯", x: 484, y: 489, w: 24, h: 12 },
        { f: "Triangle.png", n: "三角", x: 478, y: 479, w: 35, h: 27 },
        { f: "O.png", n: "哦", x: 476, y: 476, w: 37, h: 36 },
        { f: "Nn-.png", n: "嗯—", x: 468, y: 491, w: 62, h: 11 },
        { f: "N'e-.png", n: "嗯哎—", x: 461, y: 474, w: 73, h: 37 },
        { f: "Uwa-.png", n: "呜哇—", x: 459, y: 464, w: 77, h: 57 },
        { f: "Smirk.png", n: "窃笑", x: 462, y: 476, w: 75, h: 31 },
        { f: "Sullen.png", n: "闷—", x: 481, y: 484, w: 39, h: 20 },
        { f: "Uhee.png", n: "呜嘿诶", x: 464, y: 480, w: 69, h: 26 }
    ];
    var MOUTH_ANCHOR = { cx: 465 + 66 / 2, cy: 479 + 18 / 2 }; // Mufu 中心

    // 读取记录内嵌的 UST 口型数据（.zsepsd 包随包携带的嘴集帧位图 + 元音映射）。
    // 包内没带时返回 null，调用方回退到内置俊子嘴集 MOUTH_PRESETS + res 资源。
    function readRecordLip(record) {
        var lip = record && record.lip;
        if (!lip || typeof lip !== "object") { return null; }
        var frames = Array.isArray(lip.frames) ? lip.frames : [];
        var map = (lip.map && typeof lip.map === "object") ? lip.map : null;
        if (!frames.length && !map) { return null; }
        return { mouthSet: String(lip.mouthSet || "zun1.1"), frames: frames, map: map };
    }

    // 把包内 UST 元音映射登记到对照表；包内优先，主程序 lipUst.js 的内置硬编码作为兜底
    function registerRecordLip(record) {
        if (!window.LipUst || !LipUst.actorMouthTable || !record.actorKey) { return; }
        var lip = readRecordLip(record);
        if (lip && lip.map) {
            LipUst.actorMouthTable[record.actorKey] = lip.map;
            return;
        }
        // 这 20 款旧本地自定义立绘复用俊子（zun1.1）嘴集：包内没带映射时，把 zun1.1 表兜底挂到新 actorKey 下
        if (getCustomMeta(record) && LipUst.actorMouthTable["zun1.1"]) {
            LipUst.actorMouthTable[record.actorKey] = LipUst.actorMouthTable["zun1.1"];
        }
    }

    // 由图层路径判断是否嘴部层（与 classifyPart 的 mouth 判定一致）
    function isMouthLayerPath(p) {
        p = String(p || "");
        return p.split("/").indexOf("口") >= 0 || /唇|歯|キバ/.test(p);
    }

    // 推算嘴部锚点：可见嘴层包围盒中心；没有可见嘴层则退回脸盘中心默认值
    function mouthAnchorFromLayers(layers, W, H) {
        var cx = W / 2, cy = Math.round(H * 0.24);
        var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity, found = false;
        (layers || []).forEach(function (L) {
            if (L.hidden) { return; }
            if (!isMouthLayerPath(L.path || L.name)) { return; }
            found = true;
            minX = Math.min(minX, L.x); minY = Math.min(minY, L.y);
            maxX = Math.max(maxX, L.x + L.width); maxY = Math.max(maxY, L.y + L.height);
        });
        if (found) { cx = (minX + maxX) / 2; cy = (minY + maxY) / 2; }
        return { cx: cx, cy: cy };
    }

    // 把包内嘴集帧登记为记录图层成员，返回嘴组条目的 layerIndex 列表。
    // 原生透传分支复用现有 layerIndex 渲染 / 打包链路，不内嵌合成位图；帧位图随 layers 一并带走。
    function ensureMouthLayers(record, anchor) {
        var lip = readRecordLip(record);
        var frames = (lip && lip.frames) || [];
        if (!frames.length) { return null; }
        var layers = record.layers || (record.layers = []);
        var indexes = [];
        frames.forEach(function (fr, k) {
            var fid = String(fr.id || k);
            // 往返导入时嘴帧可能已随 layers 落盘，按 lipId 复用，避免重复追加
            var existing = -1;
            for (var li = 0; li < layers.length; li++) {
                if (layers[li] && layers[li].lipId === fid) { existing = li; break; }
            }
            if (existing >= 0) { indexes.push(existing); return; }
            var w = Number(fr.w != null ? fr.w : fr.width) || 0;
            var h = Number(fr.h != null ? fr.h : fr.height) || 0;
            var x = Math.round(anchor.cx + ((Number(fr.x) || 0) - MOUTH_ANCHOR.cx));
            var y = Math.round(anchor.cy + ((Number(fr.y) || 0) - MOUTH_ANCHOR.cy));
            layers.push({
                uid: "zseLip_" + fid,
                name: String(fr.name || fr.id || ("嘴帧" + (k + 1))),
                path: "嘴集/" + (fr.name || fr.id || k),
                folderPath: "嘴集", folderName: "嘴集",
                lipId: fid,
                x: x, y: y, width: w, height: h,
                hidden: false, visible: true, img: String(fr.img || "")
            });
            indexes.push(layers.length - 1);
        });
        return indexes;
    }

    function contentBox(canvas) {
        var w = canvas.width, h = canvas.height;
        var whole = { x: 0, y: 0, w: w, h: h };
        try {
            var data = canvas.getContext("2d").getImageData(0, 0, w, h).data;
            var minX = w, minY = h, maxX = -1, maxY = -1;
            for (var y = 0; y < h; y++) {
                var row = y * w * 4;
                for (var x = 0; x < w; x++) {
                    if (data[row + x * 4 + 3] > 8) {
                        if (x < minX) { minX = x; }
                        if (x > maxX) { maxX = x; }
                        if (y < minY) { minY = y; }
                        if (y > maxY) { maxY = y; }
                    }
                }
            }
            if (maxX < minX || maxY < minY) { return whole; }
            var pad = 2;
            minX = Math.max(0, minX - pad); minY = Math.max(0, minY - pad);
            maxX = Math.min(w - 1, maxX + pad); maxY = Math.min(h - 1, maxY + pad);
            return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
        } catch (e) { return whole; }
    }

    function classifyPart(path) {
        var p = String(path || "");
        var segs = p.split("/").filter(Boolean);
        if (segs.indexOf("口") >= 0 || /唇|歯|キバ/.test(p)) { return "mouth"; }
        if (segs.indexOf("右目") >= 0 || segs.indexOf("左目") >= 0) { return "eye"; }
        if (/まゆ/.test(p)) { return "brow"; }
        if (/ドリル/.test(p)) { return "drill"; }
        if (segs.indexOf("右腕") >= 0) { return "armR"; }
        if (segs.indexOf("左腕") >= 0) { return "armL"; }
        // 后发归到身体服装层（最底层），避免实色后发块盖在服装之上。
        if (/後ろ髪|後髪|後ろ/.test(p)) { return "body"; }
        var bodySegs = ["身体", "私服", "足", "上着", "ジャケット", "エプロン", "ネクタイ",
            "ベルト", "紐", "フード耳", "胸", "羽", "身体腕かくし", "身体後ろ"];
        for (var i = 0; i < bodySegs.length; i++) {
            if (segs.indexOf(bodySegs[i]) >= 0) { return "body"; }
        }
        return "base";
    }

    function isHairLayer(path) {
        var p = String(path || "");
        return /前髪|横髪|ツインテール|髪飾り|おさげ|髪ふち|前髪影|帽子なし/.test(p);
    }

    function isBackgroundLayer(L, W, H) {
        return (L.width || 0) >= W * 0.95 && (L.height || 0) >= H * 0.95;
    }

    // 个别角色遗留的底稿/辅助线稿层（normal 副本 + multiply 副本成对、或 multiply 裙轮廓）
    var EXTRA_DROP = {
        "モモ_momo制服": [/フォルダー 2 のコピー/, /私服\/レイヤー 9/, /私服\/レイヤー 1$/, /フォルダー 4\/レイヤー 3/, /フォルダー 4\/レイヤー 7/]
    };

    function isExtraDrop(roleName, path) {
        var rules = EXTRA_DROP[roleName];
        if (!rules) { return false; }
        for (var i = 0; i < rules.length; i++) { if (rules[i].test(path)) { return true; } }
        return false;
    }

    function eyeVariantLabel(seg) {
        var s = String(seg || "");
        var map = [
            ["目とじ", "闭眼"], ["にっこり", "笑眯眯"], ["なごみ", "温和眼"], ["く目", "细目"],
            ["バツ", "><"], ["しいたけ", "蘑菇眼"], ["真っ黒", "全黑眼"],
            ["ロボ目", "机器人眼"], ["ロボハイライト", "机器人高光"]
        ];
        for (var i = 0; i < map.length; i++) { if (s.indexOf(map[i][0]) >= 0) { return map[i][1]; } }
        if (/黒目 のコピー 3/.test(s)) { return "黑目变体3"; }
        if (/黒目 のコピー 2/.test(s)) { return "黑目变体2"; }
        if (/黒目 のコピー/.test(s)) { return "黑目变体1"; }
        if (/レイヤー 10/.test(s)) { return "黑目变体"; }
        if (/ハイライト/.test(s)) { return "高光"; }
        if (/瞼/.test(s)) { return "眼睑"; }
        return translateLabel(s);
    }

    function browVariantLabel(seg) {
        var s = String(seg || "");
        if (/怒り/.test(s)) { return "怒眉"; }
        return translateLabel(s);
    }

    var LABEL_I18N = {
        // 手臂手势
        "おにぎり": "饭团", "お願い": "祈祷", "ぐー": "握拳", "コップ": "拿杯子",
        "スマホ": "拿手机", "チョップ": "剪刀手", "フランスパン": "法棍",
        "上着手上げ右": "抬手·外套右", "上着手上げ左": "抬手·外套左",
        "手を横": "横伸手", "手を横上着右": "横伸·外套右", "手を横上着左": "横伸·外套左",
        "手上げ": "抬手", "手上げ数字": "抬手（数字臂）", "手前": "身前",
        "指": "指", "指さし": "指点", "指上着右": "指·外套右", "指上着左": "指·外套左",
        "胸に当てる": "扶胸", "銃持ち右": "持枪右", "銃持ち左": "持枪左",
        "銃構え": "持枪架势", "書類持ち": "拿文件",
        // 头部部件
        "おさげ": "侧马尾", "ほっぺ": "腮红", "ほっぺぼかし": "腮红晕染", "エクステ": "接发",
        "ツインテール": "双马尾", "ヘッドホン右": "右耳机", "マイク": "麦克风",
        "リボン": "蝴蝶结", "リボンひも": "蝴蝶结飘带", "リボン影": "蝴蝶结阴影",
        "前髪": "前发", "前髪ふち": "前发轮廓", "前髪帽子なし": "无前帽前发",
        "前髪帽子なしふち": "无前帽前发轮廓", "前髪影": "前发阴影", "前髪縁": "前发边缘",
        "右ヘッドホン": "右耳机", "左ヘッドホン": "左耳机",
        "帽子": "帽子", "帽子つば前": "帽檐前", "帽子つば後": "帽檐后",
        "帽子リボン": "帽饰蝴蝶结", "帽子影": "帽子阴影",
        "横髪": "侧发", "横髪とベース上": "侧发·顶发", "横髪とベース右": "侧发·右",
        "横髪とベース左": "侧发·左", "横髪右奥": "侧发后右", "横髪縁": "侧发边缘",
        "顔": "脸", "顔ふち": "脸部轮廓", "髪飾り": "发饰",
        // 身体服装
        "お団子長髪": "丸子长发", "ひも": "绳带", "エプロン": "围裙", "エプロン影": "围裙阴影",
        "ジャケット": "外套", "ネクタイ": "领带", "フード耳": "兜帽耳",
        "ベルト前": "腰带前", "ベルト後ろ": "腰带后", "リボン前": "蝴蝶结前", "リボン後": "蝴蝶结后",
        "上着": "上衣", "前": "前", "後ろ": "后", "後ろ髪": "后发", "後髪": "后发",
        "紐後ろ": "绑绳后", "胸": "胸部", "足": "腿", "身体": "身体",
        "身体腕かくし": "身体遮臂", "髪飾り後ろ": "后发饰", "帽子なし前髪ふち": "无前帽前发轮廓"
    };

    function translateLabel(input) {
        var t = String(input == null ? "" : input).replace(/\s+/g, " ").trim();
        if (!t) { return t; }
        var copy = / のコピー(?:\s*(\d+))?$/.exec(t);
        var base = t, suffix = "";
        if (copy) {
            base = t.slice(0, copy.index);
            suffix = copy[1] ? "（副本" + copy[1] + "）" : "（副本）";
        }
        var ly = /^レイヤー\s*(\d+)$/.exec(base);
        if (ly) { return "图层" + ly[1] + suffix; }
        if (LABEL_I18N[base] !== undefined) { return LABEL_I18N[base] + suffix; }
        return t;
    }

    function mirrorLayer(L, canvasW) {
        return {
            name: String(L.name || "").replace(/右/g, "左"),
            path: String(L.path || "").replace(/右/g, "左"),
            _idx: L._idx,
            x: canvasW - ((L.x || 0) + (L.width || 0)),
            y: L.y,
            width: L.width, height: L.height,
            hidden: false, opacity: L.opacity == null ? 1 : L.opacity,
            blendMode: L.blendMode || "normal", img: L.img, _flip: true
        };
    }

    function isArmBaseCopy(path) {
        var s = String(path || "").split("/").pop() || "";
        return /腕元|ふつう|番号|数字|文字|腕元数字|^レイヤー\s*\d+$/.test(s);
    }

    function isArmTagLayer(path) {
        var s = String(path || "").split("/").pop() || "";
        return /番号|数字|文字/.test(s);
    }

    function layerPath(L) { return (L && (L.path || L.name)) || ""; }

    function isEyeBasePlate(L) { return /白目|まつ毛|瞼/.test(layerPath(L)); }
    // 闭合缝类眼变体：整条眼型自带轮廓，独立成眼，不叠底盘
    function isEyeClosed(L) { return /目とじ|にっこり|なごみ|く目|バツ|閉/.test(layerPath(L)); }
    // 目玉/瞳孔类眼变体：替换瞳孔，需要白目+睫毛底盘垫底
    function isEyePupil(L) { return !isEyeClosed(L) && /目玉|黒目|しいたけ|真っ黒|コピー|ハイライト|レイヤー/.test(layerPath(L)); }
    // 眉基础副本：隐藏的普通眉（非怒眉等情绪变体），不单独成条目
    function isBrowBaseCopy(L) { var s = layerPath(L); return /まゆ/.test(s) && !/怒/.test(s); }

    function compositeEntry(layers, canvasW, canvasH, done) {
        var W = canvasW || 1000, H = canvasH || 1000;
        var c = document.createElement("canvas"); c.width = W; c.height = H;
        var ctx = c.getContext("2d");
        var idx = 0;
        function next() {
            if (idx >= layers.length) {
                var box = contentBox(c);
                var out = document.createElement("canvas");
                out.width = Math.max(1, box.w); out.height = Math.max(1, box.h);
                var o = out.getContext("2d");
                try { o.drawImage(c, box.x, box.y, box.w, box.h, 0, 0, out.width, out.height); } catch (e) { }
                var url = "";
                try { url = out.toDataURL("image/webp", 0.9); } catch (e) { }
                if (!url || url.indexOf("data:") !== 0) { try { url = out.toDataURL("image/png"); } catch (e) { url = ""; } }
                done({ img: url, x: box.x, y: box.y, width: box.w, height: box.h });
                return;
            }
            var L = layers[idx++];
            if (!L.img) { next(); return; }
            var im = new Image();
            im.onload = function () {
                try {
                    ctx.globalAlpha = L.opacity == null ? 1 : L.opacity;
                    ctx.globalCompositeOperation = L.blendMode === "multiply" ? "multiply" : "source-over";
                    if (L._flip) {
                        ctx.save();
                        ctx.translate((L.x || 0) + (L.width || W), L.y || 0);
                        ctx.scale(-1, 1);
                        ctx.drawImage(im, 0, 0, L.width || W, L.height || H);
                        ctx.restore();
                    } else {
                        ctx.drawImage(im, L.x || 0, L.y || 0, L.width || W, L.height || H);
                    }
                } catch (e) { }
                next();
            };
            im.onerror = next;
            im.src = L.img;
        }
        next();
    }

    var MIRROR_RULES = {
        "ウタ_UTAU":         { eye: 1, hand: 0 },
        "オト_UTAU":        { eye: 1, hand: 1 },
        "初音ミク_V2":       { eye: 1, hand: 1 },
        "初音ミク_NT":       { eye: 1, hand: 1 },
        "テイ_UTAU":        { eye: 1, hand: 1 },
        "ゆかり_voiro2":     { eye: 1, hand: 1 },
        "ロゼ_UTAU":        { eye: 1, hand: 0 },
        "モモ_momo":        { eye: 1, hand: 0, handMirror: 1 },
        "モモ_momose制服":   { eye: 1, hand: 0, handMirror: 1 },
        "モモ_momo制服":     { eye: 1, hand: 0, handMirror: 1 },
        "あかり_voiro2":     { eye: 1, hand: 0 },
        "ユフ_UTAU":        { eye: 1, hand: 1 },
        "ネル_neru":        { eye: 1, hand: 0 },
        "テト_SV衣装":       { eye: 1, hand: 0 },
        "テト_UTAU衣装":     { eye: 1, hand: 1 },
        "テト_ボイスピ衣装":  { eye: 1, hand: 1 },
        "レイ_rei":         { eye: 1, hand: 1 },
        "エレノア_SV":       { eye: 1, hand: 1 },
        "魔理沙_marisa":     { eye: 1, hand: 0 },
        "霊夢_reimu":       { eye: 1, hand: 0 }
    };

    function mirrorRuleFor(name) {
        if (MIRROR_RULES[name]) { return MIRROR_RULES[name]; }
        var n = String(name || "");
        if (/霊夢|魔理沙|ゆっくり/.test(n)) { return { eye: 0, hand: 0 }; }
        return { eye: 0, hand: 0 };
    }

    function hasSeg(path, segs) { return String(path || "").split("/").some(function (s) { return segs.indexOf(s) >= 0; }); }

    function flipImgURL(src, done) {
        var img = new Image();
        img.onload = function () {
            try {
                var c = document.createElement("canvas");
                c.width = img.width; c.height = img.height;
                var t = c.getContext("2d");
                t.translate(img.width, 0); t.scale(-1, 1);
                t.drawImage(img, 0, 0);
                var u = "";
                try { u = c.toDataURL("image/webp", 0.92); } catch (e) { }
                if (!u || u.indexOf("data:image/webp") !== 0) {
                    try { u = c.toDataURL("image/png"); } catch (e) { u = src; }
                }
                done(u);
            } catch (e) { done(src); }
        };
        img.onerror = function () { done(src); };
        img.src = src;
    }

    // ---------- 旧本地扁平记录识别（回迁规则引擎分流用） ----------
    // 上游新解析图层带 uid/folderPath/visible/index；旧本地记录图层带 _idx/blendMode/opacity、无 uid。
    function isLegacyRecord(record) {
        if (!record || !Array.isArray(record.layers) || !record.layers.length) { return false; }
        if (record.config && record.config.groups && record.config.groups.length) { return false; }
        var first = record.layers[0] || {};
        if ("_idx" in first) { return true; }
        return (!("uid" in first) && ("blendMode" in first || "opacity" in first));
    }

    // ---------- 结构生成：PSD 图层文件夹 -> 左侧分组列表 ----------
    function buildStructure(record) {
        // 先把包内携带的 UST 元音映射登记进对照表（包内优先，内置硬编码兜底）
        registerRecordLip(record);
        // 旧版扁平记录走本地规则引擎重建分组；新导入记录走上面的原生 config.groups 路径
        if (isLegacyRecord(record)) { return buildStructureLocal(record, null); }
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
                var lipId = String(entry.lipId || L.lipId || "");
                bin.push({
                    img: L.img,
                    name: entry.name || L.name || ("图层" + (entry.layerIndex + 1)),
                    // 元素 id 用 PSD 图层序号生成（而不是按分组/顺序递增计数）：
                    // 这样在「分组与图层」里调顺序、挪分组、改名字/翻译名字，id 都不会变，
                    // 用户写好的互斥规则就能一直对上同一个元素的说~
                    // 嘴帧条目保留 lipId 作为 id，持久化组重建后元音映射仍能按帧名命中
                    id: lipId || ("zseCustomItem_" + (Number(entry.layerIndex) + 1)),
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
        // 原生记录也补嘴集嘴组：包内携带 lip 帧时登记为图层并建「嘴巴」单选组，
        // 让 UST 对口型在原生透传记录上也能找到嘴部集合。
        var mouthAnchor = mouthAnchorFromLayers(layers, canvasSizeX, canvasSizeY);
        var mouthIdx = ensureMouthLayers(record, mouthAnchor);
        if (mouthIdx && mouthIdx.length) {
            var mouthBin = mouthIdx.map(function (li) {
                var M = layers[li];
                return {
                    img: M.img, name: M.name, id: M.lipId || ("zseCustomItem_" + (++legacyIdSeed)),
                    x: M.x, y: M.y, width: M.width, height: M.height,
                    blendMode: "source-over", opacity: 1, flipX: false, rotation: 0,
                    psdName: M.path, _lipFrame: true
                };
            });
            rowList_init("嘴巴", false, mouthBin);
            var mouthList = allRowLists[allRowLists.length - 1];
            if (mouthList) {
                mouthList.mouthMarked = true;
                if (mouthList.items[0]) { mouthList.items[0].isSelected = true; }
            }
            // 持久化进 config.groups，供打包导出随包带走（条目用 layerIndex 引用登记帧）。
            // 同一记录重复构建时复用已有嘴组，避免每次 buildStructure 都多压一个 mouth 组。
            if (!record.config) { record.config = { version: 1, groups: [] }; }
            var mouthGroup = null;
            for (var gi = 0; gi < record.config.groups.length; gi++) {
                if (record.config.groups[gi] && record.config.groups[gi].mouth === true) {
                    mouthGroup = record.config.groups[gi]; break;
                }
            }
            var mouthItems = mouthIdx.map(function (li) {
                var L = layers[li];
                return { layerIndex: li, name: L.name, lipId: L.lipId || "", dx: 0, dy: 0 };
            });
            if (mouthGroup) {
                mouthGroup.items = mouthItems;
            } else {
                record.config.groups.push({
                    name: "嘴巴", multiSelect: false, mouth: true,
                    items: mouthItems
                });
            }
            built++;
        }
        if (typeof syncAllRowListStyles === "function") { syncAllRowListStyles(); }
        return { groups: built, items: layers.length };
    }

    // NT 双马尾 / 发夹：右侧隐藏窄副本丢弃，改用左侧宽马尾的镜像
    function prepareNtTail(layers, canvasW, done) {
        for (var i = layers.length - 1; i >= 0; i--) {
            var p0 = layers[i].path || "";
            if (/ツインテール_镜像|髪飾り_镜像/.test(p0) || /横髪 のコピー/.test(p0)) { layers.splice(i, 1); }
        }
        var pending = 0, finished = false;
        function check() { if (!finished && --pending <= 0) { finished = true; done(); } }
        function mirrorOne(src, tag) {
            if (!src || !src.img) return;
            var M = mirrorLayer(src, canvasW);
            M.path = tag + "_镜像";
            M.name = (src.name || tag) + " 镜像";
            layers.push(M);
            pending++;
            flipImgURL(src.img, function (u) { M.img = u; check(); });
        }
        var tail = layers.find(function (l) { return /ツインテール/.test(l.path || l.name || ""); });
        mirrorOne(tail, "ツインテール");
        layers.filter(function (l) { return /髪飾り/.test(l.path || ""); }).forEach(function (c) { mirrorOne(c, "髪飾り"); });
        if (pending === 0) { done(); }
    }

    // 旧扁平记录的规则引擎：分类归并眼/眉/臂/腿/发型/身体，嘴部替换为俊子嘴集单选
    function buildStructureLocal(record, onDone) {
        var layers = record.layers || [];
        var canvasW = record.canvasWidth || 1000;
        var canvasH = record.canvasHeight || 1000;
        canvasSizeX = canvasW; canvasSizeY = canvasH;
        var cmLocal = getCustomMeta(record);
        nowActor = cmLocal ? cmLocal.name : (record.name || "自定义立绘");
        window.painter = cmLocal ? cmLocal.painter : (record.painter || "自定义");
        window.readMe = cmLocal ? buildCustomReadme(cmLocal)
            : ("自定义导入的立绘：" + (record.name || "") + "\n按部件自动分组：眼/眉/左右腕/嘴为单选，身体服装与基本部件叠加。\n素材版权与使用范围由你自行确认。");
        document.body.dataset.actor = nowActor;

        function runStructure() {
        var rule = mirrorRuleFor(record.name);

        // 分桶；单选桶内再按条目归并，叠加桶每层直接放
        var eyeEntries = [], browEntries = [], armREntries = [], armLEntries = [];
        var bodyBin = [], baseBin = [];
        var mouthSkipped = 0;
        var mouthVisible = []; // 旧嘴可见层，用于推算当前角色的嘴部锚点

        var visibleByBucket = { eye: [], brow: [], armR: [], armL: [], body: [], base: [], drill: [], hair: [] };
        var hiddenByBucket = { eye: [], brow: [], armR: [], armL: [], body: [], base: [], drill: [], hair: [] };

        function armSideOf(L) { var cx = (L.x || 0) + (L.width || 0) / 2; return cx < canvasW / 2 ? "armR" : "armL"; }

        for (var i = 0; i < layers.length; i++) {
            var L = layers[i];
            L._idx = i; // 保留 PSD 原始序号，叠加桶内据此还原前后层级
            var p = L.path || L.name;
            if (isBackgroundLayer(L, canvasW, canvasH) || isExtraDrop(record.name, p) || isArmTagLayer(p)) { continue; }
            var cls = classifyPart(p);
            if (cls === "mouth") { mouthSkipped++; if (!L.hidden) { mouthVisible.push(L); } continue; }
            // NT 右侧马尾在 PSD 里是隐藏窄副本，默认丢弃；右侧改用左侧宽马尾的镜像（见前置 prepareNtTail）
            if (record.name === "初音ミク_NT" && /横髪 のコピー/.test(p)) { continue; }
            else if (cls === "drill") { /* 钻头卷发包进钻头条目 */ }
            // 贴脸基础发（前发/侧发/发缘）常驻基础部件；后披发留身体底层；只有隐藏的贴脸发型变体进发型组与钻头互斥
            else if (L.hidden && isHairLayer(p)) { cls = "hair"; }
            if (L.hidden) { hiddenByBucket[cls].push(L); } else { visibleByBucket[cls].push(L); }
        }

        // 臂层按水平中线校正左右：PSD 副本常沿用父组名，单看「右腕/左腕」会把对侧大臂归错桶，以坐标为准。
        (function realignArms() {
            var all = visibleByBucket.armR.concat(visibleByBucket.armL, hiddenByBucket.armR, hiddenByBucket.armL);
            var vR = [], vL = [], hR = [], hL = [];
            all.forEach(function (L) {
                var side = armSideOf(L);
                if (L.hidden) { (side === "armR" ? hR : hL).push(L); } else { (side === "armR" ? vR : vL).push(L); }
            });
            visibleByBucket.armR = vR; visibleByBucket.armL = vL;
            hiddenByBucket.armR = hR; hiddenByBucket.armL = hL;
        })();

        // 单侧手臂：一侧基础臂为空时，把另一侧可见基础臂直接镜像补到对侧（油库里大头无臂不补；隐藏手势变体不补）。
        if (rule.eye !== 0) {
            if (!visibleByBucket.armL.length && visibleByBucket.armR.length) {
                visibleByBucket.armL = visibleByBucket.armR.map(function (L) { return mirrorLayer(L, canvasW); });
            } else if (!visibleByBucket.armR.length && visibleByBucket.armL.length) {
                visibleByBucket.armR = visibleByBucket.armL.map(function (L) { return mirrorLayer(L, canvasW); });
            }
        }

        // 腿（足）素材常只导出一条，按中线判断侧别，缺另一侧时镜像补全进身体叠加桶。
        (function mirrorLegs() {
            var legs = visibleByBucket.body.filter(function (L) { return /足/.test(layerPath(L)); });
            if (legs.length !== 1) { return; }
            var L = legs[0];
            visibleByBucket.body.push(mirrorLayer(L, canvasW));
        })();

        // 推算当前角色嘴部锚点：取旧可见嘴层包围盒中心；没有则退回脸盘中心默认值
        var roleCx = canvasW / 2, roleCy = Math.round(canvasH * 0.24);
        if (mouthVisible.length) {
            var minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            mouthVisible.forEach(function (L) {
                minX = Math.min(minX, L.x); minY = Math.min(minY, L.y);
                maxX = Math.max(maxX, L.x + L.width); maxY = Math.max(maxY, L.y + L.height);
            });
            roleCx = (minX + maxX) / 2; roleCy = (minY + maxY) / 2;
        }

        // ---- 单选条目收集 ----
        function groupHiddenVariants(hidden, labelFn) {
            var groups = {};
            var order = [];
            hidden.forEach(function (L) {
                var label = labelFn((L.path || "").split("/").pop());
                if (!groups[label]) { groups[label] = []; order.push(label); }
                groups[label].push(L);
            });
            return order.map(function (k) { return { label: k, layers: groups[k] }; });
        }

        // 眼：基础可见层合成一张；瞳孔类变体叠白目+睫毛底盘，闭合缝类独立
        var eyePlateLayers = visibleByBucket.eye.filter(isEyeBasePlate);
        eyeEntries.push({ label: "基本眼", layers: visibleByBucket.eye });
        groupHiddenVariants(hiddenByBucket.eye, eyeVariantLabel).forEach(function (e) {
            if (e.layers.some(isEyePupil)) {
                var v = e.layers;
                var hasR = v.some(function (L) { return /右/.test(layerPath(L)); });
                var hasL = v.some(function (L) { return /左/.test(layerPath(L)); });
                if (hasR && !hasL) { v = v.concat(v.map(function (L) { return mirrorLayer(L, canvasW); })); }
                e.layers = eyePlateLayers.concat(v);
            }
            eyeEntries.push(e);
        });

        browEntries.push({ label: "基本眉", layers: visibleByBucket.brow });
        groupHiddenVariants(hiddenByBucket.brow, browVariantLabel).forEach(function (e) {
            if (e.layers.every(isBrowBaseCopy)) { return; }
            browEntries.push(e);
        });

        // 臂：小臂手型变体（握拳/剪刀/指）以基础上臂段（腕元）打底补肩部；整臂姿势自带大臂，不再叠腕元。
        function isUpperArmLayer(L) {
            var p = layerPath(L);
            if (!/腕元/.test(p)) { return false; }
            return !/数字|文字|番号/.test((p.split("/").pop() || ""));
        }
        // 可见腕元优先；该侧没有可见腕元时，回退取用隐藏腕元层
        function pickUpper(visible, hidden) {
            var u = visible.filter(isUpperArmLayer);
            if (!u.length) { u = hidden.filter(isUpperArmLayer); }
            return u;
        }
        var armRUpper = pickUpper(visibleByBucket.armR, hiddenByBucket.armR);
        var armLUpper = pickUpper(visibleByBucket.armL, hiddenByBucket.armL);
        // 整臂姿势：整条手臂（含大臂袖）都在变体层里，不再叠腕元防双大臂。
        function isFullArmEntry(e) {
            return e.layers.some(function (L) {
                return /手上げ|手前|持ち|構え|コップ|おにぎり|パン|銃|スマホ|お願い/.test(layerPath(L));
            });
        }
        function buildArmEntries(visible, hidden, upper, baseLabel) {
            var entries = [{ label: baseLabel, layers: visible }];
            groupHiddenVariants(hidden, translateLabel).forEach(function (e) {
                if (e.layers.every(function (L) { return isArmBaseCopy(L.path || ""); })) { return; }
                if (!isFullArmEntry(e)) { e.layers = upper.concat(e.layers); }
                entries.push(e);
            });
            return entries;
        }
        armREntries = buildArmEntries(visibleByBucket.armR, hiddenByBucket.armR, armRUpper, "基础右臂");
        armLEntries = buildArmEntries(visibleByBucket.armL, hiddenByBucket.armL, armLUpper, "基础左臂");
        // 左臂手势变体逐姿势补缺：右臂有、左臂同名缺失的才水平镜像补上；原生左臂已有姿势保留不动。
        armREntries.slice(1).forEach(function (e) {
            var exists = armLEntries.some(function (x) { return x.label === e.label; });
            if (exists) { return; }
            var mirrored = e.layers.map(function (L) { return mirrorLayer(L, canvasW); });
            var upper = isFullArmEntry(e) ? [] : armLUpper;
            armLEntries.push({ label: e.label, layers: upper.concat(mirrored) });
        });

        // 发型组：钻头（左右卷发包绑定一条）与隐藏贴脸发型变体互斥，单选切换；后披发留身体底层。
        var hairEntries = [];
        if (visibleByBucket.drill.length) {
            hairEntries.push({ label: "双钻头", layers: visibleByBucket.drill });
            var houfa = hiddenByBucket.hair.slice();
            if (houfa.length) { hairEntries.push({ label: "后发", layers: houfa }); }
        }

        // 身体服装 / 基本部件：可见层叠加；隐藏层先不进面板。桶内按 PSD 原始序号还原前后层级（腿在衣服之下）。
        var byIdx = function (a, b) { return (a._idx || 0) - (b._idx || 0); };
        bodyBin = visibleByBucket.body.slice().sort(byIdx);
        baseBin = visibleByBucket.base.slice().sort(byIdx);

        // ---- 离屏合成单选条目，完成后初始化列表 ----
        var pending = 0;
        var finished = false;
        var LAYER_ORDER = ["眼睛", "眉毛", "嘴巴", "基本部件", "发型", "右手腕", "左手腕", "身体服装"];
        function finishOnce() {
            if (finished) { return; } finished = true;
            allRowLists.sort(function (a, b) {
                var ta = a.theTitle ? a.theTitle.innerText : "", tb = b.theTitle ? b.theTitle.innerText : "";
                var ia = LAYER_ORDER.indexOf(ta), ib = LAYER_ORDER.indexOf(tb);
                return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib);
            });
            if (typeof actorHooks !== "undefined" && typeof actorHooks[nowActor] === "function") {
                try { actorHooks[nowActor](); } catch (e) { }
            }
            if (typeof syncAllRowListStyles === "function") { syncAllRowListStyles(); }
            if (typeof render === "function") {
                render();
                [200, 500, 900, 1400].forEach(function (ms) {
                    setTimeout(function () { if (typeof render === "function") { render(); } }, ms);
                });
            }
            if (typeof onDone === "function") { onDone(); }
        }

        function makeItem(composed, label) {
            return {
                img: composed.img,
                name: label,
                id: "zseCustomItem_" + (++legacyIdSeed),
                x: composed.x, y: composed.y, width: composed.width, height: composed.height,
                blendMode: "source-over",
                opacity: 1,
                flipX: false, rotation: 0,
                psdName: "",
                _composite: true
            };
        }

        // 叠加桶：每层直接成 item，同步初始化
        function buildOverlayList(title, layersArr, multi) {
            var bin = layersArr.map(function (L, k) {
                return {
                    img: L.img, name: translateLabel(L.name || ("图层" + (k + 1))), id: "zseCustomItem_" + (++legacyIdSeed),
                    x: L.x, y: L.y, width: L.width, height: L.height,
                    blendMode: L.blendMode || "normal", opacity: L.opacity == null ? 1 : L.opacity,
                    flipX: !!L._flip, rotation: 0,
                    psdName: L.path
                };
            });
            if (!bin.length) { return; }
            rowList_init(title, multi, bin);
            var list = allRowLists[allRowLists.length - 1];
            list.items.forEach(function (it) { it.isSelected = true; });
        }

        // 嘴：俊子嘴集单选，静态官方素材，按角色旧嘴中心锚点对齐
        function buildMouthList() {
            var lip = readRecordLip(record);
            var bin;
            if (lip && lip.frames.length) {
                // 包内自带嘴集帧位图与坐标：直接用包内 dataURL，帧 id 用稳定英文名供 UST 对照表匹配
                bin = lip.frames.map(function (fr) {
                    var fid = String(fr.id || ("zseCustomItem_" + (++legacyIdSeed)));
                    return {
                        img: fr.img,
                        name: fr.name || "",
                        id: fid,
                        x: Math.round(roleCx + ((Number(fr.x) || 0) - MOUTH_ANCHOR.cx)),
                        y: Math.round(roleCy + ((Number(fr.y) || 0) - MOUTH_ANCHOR.cy)),
                        width: Number(fr.w || fr.width) || 0,
                        height: Number(fr.h || fr.height) || 0,
                        blendMode: "source-over", opacity: 1,
                        flipX: false, rotation: 0,
                        psdName: "", _composite: true
                    };
                });
            } else {
                // 兜底：未携带嘴集的记录走内置俊子 res 资源；id 取帧英文名便于对照表按 id 匹配
                bin = MOUTH_PRESETS.map(function (p) {
                    var fid = p.f.replace(/\.png$/i, "");
                    return {
                        img: MOUTH_ASSET_DIR + p.f,
                        name: p.n,
                        id: fid,
                        x: Math.round(roleCx + (p.x - MOUTH_ANCHOR.cx)),
                        y: Math.round(roleCy + (p.y - MOUTH_ANCHOR.cy)),
                        width: p.w, height: p.h,
                        blendMode: "source-over", opacity: 1,
                        flipX: false, rotation: 0,
                        psdName: "", _composite: true
                    };
                });
            }
            if (!bin.length) { return; }
            rowList_init("嘴巴", false, bin);
            var list = allRowLists[allRowLists.length - 1];
            if (list.items[0]) { list.items[0].isSelected = true; }
        }

        // 单选桶：先把各条目离屏合成完，再一次性初始化列表
        function buildSelectList(title, entries, needMirror) {
            var valid = entries.filter(function (e) { return e.layers && e.layers.length; });
            if (!valid.length) { return; }
            var bin = new Array(valid.length);
            var remain = valid.length;
            valid.forEach(function (entry, idx) {
                var src = entry.layers;
                if (needMirror) {
                    var hasRight = src.some(function (L) { return /右/.test(L.path || ""); });
                    var hasLeft = src.some(function (L) { return /左/.test(L.path || ""); });
                    if (hasRight && !hasLeft) {
                        src = src.concat(src.map(function (L) { return mirrorLayer(L, canvasW); }));
                    }
                }
                pending++;
                compositeEntry(src, canvasW, canvasH, function (composed) {
                    bin[idx] = makeItem(composed, entry.label);
                    remain--;
                    pending--;
                    if (remain === 0) {
                        rowList_init(title, false, bin);
                        var sel = allRowLists[allRowLists.length - 1];
                        if (sel.items[0]) { sel.items[0].isSelected = true; }
                    }
                    if (pending <= 0) { finishOnce(); }
                });
            });
        }

        // 按最上层 -> 最底层顺序建组：眼/眉压在脸盘之上，身体与手臂在底。
        buildSelectList("眼睛", eyeEntries, !!rule.eye);
        buildSelectList("眉毛", browEntries, !!rule.eye);
        buildMouthList();
        buildSelectList("发型", hairEntries, false);
        buildOverlayList("基本部件", baseBin, true);
        buildOverlayList("身体服装", bodyBin, true);

        // 钻头/后发互斥联动：后披发留在身体底层，选钻头时隐藏，选后发造型时随贴脸变体一起显示。
        if (visibleByBucket.drill.length) {
            actorHooks[nowActor] = function () {
                var hair = allRowLists.find(function (g) { return g.theTitle && g.theTitle.innerText === "发型"; });
                var body = allRowLists.find(function (g) { return g.theTitle && g.theTitle.innerText === "身体服装"; });
                if (!hair || !body) { return; }
                var drillOn = hair.items.some(function (i) { return i.name === "双钻头" && i.isSelected; });
                body.items.forEach(function (it) {
                    if (/後ろ髪|後髪/.test(it.psdName || "")) { it.isSelected = !drillOn; }
                });
            };
        }
        buildSelectList("右手腕", armREntries, false);
        buildSelectList("左手腕", armLEntries, false);

        if (pending <= 0) { finishOnce(); }
        return { groups: allRowLists.length, items: layers.length, mouthSkipped: mouthSkipped };
        }

        if (record.name === "初音ミク_NT") { prepareNtTail(layers, canvasW, runStructure); }
        else { runStructure(); }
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
        var cfg = {
            actorKey: meta.actorKey,
            name: meta.name,
            character: meta.character || "自定义立绘",
            painter: meta.painter || "自定义",
            ico: meta.ico || "",
            custom: true,
            structureScript: STRUCTURE_SCRIPT
        };
        if (meta.noticeText != null) { cfg.noticeText = meta.noticeText; }
        if (meta.noticeLinks) { cfg.noticeLinks = meta.noticeLinks; }
        return cfg;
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
        var character = record.character || "自定义立绘";
        var icon = pickSpriteIcon(record);
        var config = makeConfig({
            actorKey: key, name: name, character: character,
            painter: record.painter || "自定义", ico: icon
        });
        readConfigList(function (list) {
            list = Array.isArray(list) ? list : [];
            var found = false;
            for (var i = 0; i < list.length; i++) {
                if (list[i] && list[i].actorKey === key) {
                    found = true;
                    list[i].name = name;
                    list[i].character = character;
                    list[i].sourceKey = record.sourceKey || "";
                    list[i].canvasWidth = record.canvasWidth;
                    list[i].canvasHeight = record.canvasHeight;
                }
            }
            if (!found) {
                list.push({
                    actorKey: key, name: name, character: character,
                    sourceKey: record.sourceKey || "",
                    painter: record.painter || "自定义",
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
            var record = {
                actorKey: key,
                name: name,
                painter: "自定义",
                savedAt: Date.now(),
                canvasWidth: psd.width || 1000,
                canvasHeight: psd.height || 1000,
                layers: parsed.layers,
                config: parsed.config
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
                        var icon = model.ico || pickSpriteIcon(model);
                        var cm = getCustomMeta(meta);
                        registerEntry(makeConfig({
                            actorKey: meta.actorKey,
                            name: cm ? cm.name : (meta.name || model.name || "自定义立绘"),
                            character: cm ? cm.character : "自定义立绘",
                            painter: cm ? cm.painter : (meta.painter || model.painter || "自定义"),
                            ico: icon,
                            noticeText: cm ? buildCustomReadme(cm) : "",
                            noticeLinks: cm ? buildCustomNoticeLinks(cm) : []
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
