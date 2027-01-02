/*
 * 俊达萌立绘编辑器 · 项目文件（.zseproj）与自动保存
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 设计取舍：
 * 1) 格式就是一份 UTF-8 JSON 文本，扩展名 .zseproj。不打包、不压缩、不做二进制头，
 *    用文本编辑器打开能直接读懂，改两个数字再打开就能试——比自定义二进制好排查得多。
 * 2) 存的是「用户能改的东西」：立绘 id + 图层勾选、朗读面板各项参数、区间样式快照、导出设置。
 *    运行时缓存（解码后的音频、口型包络、图片对象）不存，读回来再算。
 * 3) 音频默认不打包，只在 `audio` 里记文件名 / 大小 / 时长；勾了「连音频一起打包」时
 *    以 data URL（base64）内嵌，项目文件就变成自包含的单文件，代价是体积约 4/3。
 * 4) 自动保存复用同一份格式，写进 localStorage（键 zse-auto-project），永远不带音频字节，
 *    免得几 MB 的 base64 把本地存储塞爆；但区间快照是带的（区间就是用户排的活）。
 * 5) 区间是按时间轴存的绝对秒数，所以只有在音频就绪时才落得下去：音频还在解的时候先挂起，
 *    等页面把新音频的默认区间铺好、派发 zse:lip-audio-ready 之后再一次性套上去
 *    （不能靠轮询 lipState.envelope——包络比默认区间早一步就绪，早套会被随后的
 *    lipResetRegions 冲掉，这正是评审里点出来的那个竞态）。
 * 6) 自动保存的比较基准里不含 savedAt：时间戳每次都变，带进比较等于每轮都判定「变了」，
 *    于是每 4 秒无条件重写一遍本地存储、还一直刷新「上次自动保存」。时间戳只在真要
 *    写盘的那一刻生成。
 *
 * 对外接口（页面里直接 onclick 调的就是这些）：
 *   zseProjSave(embedAudio)      保存项目（下载 .zseproj）
 *   zseProjPickFile()            打开「打开项目」的文件选择框
 *   zseProjOpenFile(file)        读入并应用一个 .zseproj
 *   zseProjApplyData(data, opt)  把一份项目数据套到当前界面（CLI 也走这个入口）
 *   zseProjRestoreSaved()        恢复自动保存的那份
 *   zseProjSetAutoSave(enabled)  开关自动保存
 *   zseProjHelp()                打开「项目文件」说明弹窗
 *   zseProjShowPanel()           弹出项目文件面板（对口型标题右侧的入口）
 *   zseProjHidePanel()           收起项目文件面板
 *   zseProjReady()               没有挂起未落的区间（CLI 等它再导出）
 */
(function () {
    "use strict";

    var PROJ_FORMAT = "zundamon-sprite-editor-project";
    var PROJ_VERSION = 1;
    var PROJ_EXT = ".zseproj";
    var AUTO_KEY = "zse-auto-project";      // 自动保存的载荷
    var AUTO_ON_KEY = "zse-auto-save-on";   // 自动保存开关（默认关，用户自己开）
    var AUTO_ASK_KEY = "zse-auto-ask-off";  // 恢复提示被取消后就记住，不再追着问
    var AUTO_TICK = 4000;                   // 变化检测间隔（毫秒）
    // 音频与默认区间都就绪的信号：由 lipSync.js 在 lipResetRegions 之后派发
    var AUDIO_READY_EVENT = "zse:lip-audio-ready";
    var ASK_POLL = 400;                     // 等别的弹窗收起时的轮询间隔
    var ASK_MAX_WAIT = 180000;              // 最多等这么久（等用户挑完立绘），还没空就不问了

    var autoTimer = 0;
    var autoLastJson = "";                  // 上一份真正写进本地存储的内容（不含时间戳）
    var pendingRegions = null;              // 音频还没就绪时挂起的区间
    var askTimer = 0;
    var askWaited = 0;

    // ---------------- 小工具 ----------------

    function projT(text) {
        if (typeof window.lipTd === "function") { return window.lipTd(text); }
        if (typeof window.lipT === "function") { return window.lipT(text); }
        return text;
    }
    function projId(id) { return document.getElementById(id); }
    function projValue(id) {
        var el = projId(id);
        return el ? el.value : "";
    }
    function projChecked(id) {
        var el = projId(id);
        return !!(el && el.checked);
    }
    // 立绘名之类会拼进 innerHTML 的内容一律转义，名字里带 < & 也不能把弹窗弄坏
    function projEscape(text) {
        return String(text == null ? "" : text).replace(/[&<>"']/g, function (c) {
            if (c === "&") { return "&amp;"; }
            if (c === "<") { return "&lt;"; }
            if (c === ">") { return "&gt;"; }
            if (c === '"') { return "&quot;"; }
            return "&#39;";
        });
    }
    // 改控件 + 派发事件：这些控件靠 oninput / onchange 把值写回 lipState，
    // 只改 value 不会生效，走和真人拖滑块同一条路径
    function projSetRange(id, v) {
        if (v === null || v === undefined || v === "") { return; }
        var el = projId(id);
        if (!el) { return; }
        el.value = String(v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
    }
    function projSetCheck(id, on) {
        if (on === null || on === undefined) { return; }
        var el = projId(id);
        if (!el) { return; }
        el.checked = !!on;
        el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function projSetSelect(id, v) {
        if (v === null || v === undefined || v === "") { return; }
        var el = projId(id);
        if (!el) { return; }
        var want = String(v);
        var ok = false;
        for (var i = 0; i < el.options.length; i++) {
            if (el.options[i].value === want) { ok = true; break; }
        }
        // 选项里没有这一档就别硬改（比如 1080 只在 MP4 页签下才有）
        if (!ok) { return; }
        el.value = want;
        el.dispatchEvent(new Event("change", { bubbles: true }));
    }
    function projPad(n, w) {
        var s = String(n);
        while (s.length < w) { s = "0" + s; }
        return s;
    }
    function projStamp(d) {
        d = d || new Date();
        return d.getFullYear() + projPad(d.getMonth() + 1, 2) + projPad(d.getDate(), 2)
            + "-" + projPad(d.getHours(), 2) + projPad(d.getMinutes(), 2);
    }
    function projIso(d) {
        d = d || new Date();
        var off = -d.getTimezoneOffset();
        var sign = off >= 0 ? "+" : "-";
        var a = Math.abs(off);
        return d.getFullYear() + "-" + projPad(d.getMonth() + 1, 2) + "-" + projPad(d.getDate(), 2)
            + "T" + projPad(d.getHours(), 2) + ":" + projPad(d.getMinutes(), 2) + ":" + projPad(d.getSeconds(), 2)
            + sign + projPad(Math.floor(a / 60), 2) + ":" + projPad(a % 60, 2);
    }
    // 状态行文字：text_ 前缀的元素不在词表替换范围内，所以这里自己过一遍 lipT
    function projStatus(text) {
        var el = projId("text_zseProjStatus");
        if (el) { el.textContent = text || ""; }
    }
    function projTip(text, ms, color) {
        if (typeof window.tip === "function") { window.tip(text, ms || 2000, color); }
    }
    function projMode() {
        return (typeof window.nowMode === "string") ? window.nowMode : "";
    }
    function projShowTime(iso) {
        return String(iso || "").replace("T", " ").slice(0, 16);
    }

    // ---------------- 采集 ----------------

    // 图层勾选：存成 [列表序号, 素材序号] 的紧凑数组，和预设码的语义一致
    function projCollectPicks() {
        var out = [];
        if (typeof window.presetPicksFromSelection !== "function") { return out; }
        var picks = window.presetPicksFromSelection() || [];
        for (var i = 0; i < picks.length; i++) { out.push([picks[i].list, picks[i].item]); }
        return out;
    }
    // 区间：只留数据字段，id 由读回时重新分配
    function projCollectRegions() {
        var out = [];
        var st = window.lipState;
        if (!st || !st.regions || !st.regions.length) { return out; }
        for (var i = 0; i < st.regions.length; i++) {
            var r = st.regions[i];
            out.push({
                start: r.start,
                end: r.end,
                actor: r.actor || "",
                actorKey: r.actorKey || "",
                mouthPicks: r.mouthPicks || [],
                ops: r.ops || [],
                transStart: r.transStart || null,
                transEnd: r.transEnd || null
            });
        }
        return out;
    }
    // 手动指定的元音嘴部帧：按立绘 id → 嘴分组 key 两级分桶存，只留非空字符串；
    // 老项目里是扁平的「立绘 → 元音 → 素材」，这里也照原样带着，读回时按通用老数据兜底~
    function projCollectUstMouthPicks() {
        var out = {};
        var st = window.lipState;
        var src = (st && st.ustMouthPicks) || {};
        if (typeof src !== "object") { return out; }
        for (var actorKey in src) {
            if (!Object.prototype.hasOwnProperty.call(src, actorKey)) { continue; }
            var actorPicks = src[actorKey];
            if (!actorPicks || typeof actorPicks !== "object") { continue; }
            var oneActor = {};
            for (var bucketKey in actorPicks) {
                if (!Object.prototype.hasOwnProperty.call(actorPicks, bucketKey)) { continue; }
                var bucket = actorPicks[bucketKey];
                if (typeof bucket === "string" && bucket) {
                    // 兼容还没迁移的旧扁平结构
                    oneActor[bucketKey] = bucket;
                    continue;
                }
                if (!bucket || typeof bucket !== "object") { continue; }
                var oneGroup = {};
                for (var vowel in bucket) {
                    if (!Object.prototype.hasOwnProperty.call(bucket, vowel)) { continue; }
                    if (typeof bucket[vowel] === "string" && bucket[vowel]) { oneGroup[vowel] = bucket[vowel]; }
                }
                if (Object.keys(oneGroup).length) { oneActor[bucketKey] = oneGroup; }
            }
            if (Object.keys(oneActor).length) { out[actorKey] = oneActor; }
        }
        return out;
    }
    // 完整快照（存文件用）：带 savedAt、带（可选的）音频 data
    function projCollect() {
        var st = window.lipState || {};
        return {
            format: PROJ_FORMAT,
            version: PROJ_VERSION,
            savedAt: projIso(),
            app: "zundamon-sprite-editor",
            mode: projMode(),
            sprite: {
                actorKey: window.nowActorKey || "",
                actor: window.nowActor || "",
                picks: projCollectPicks(),
                actorHooks: (typeof window.actorHooksEnabled === "boolean") ? window.actorHooksEnabled : true
            },
            lip: {
                sensitivity: projValue("input_lipSensitivity"),
                smooth: projValue("input_lipSmooth"),
                bob: {
                    enabled: projChecked("input_lipBob"),
                    amp: projValue("input_lipBobAmp"),
                    freq: projValue("input_lipBobFreq")
                },
                blink: {
                    enabled: projChecked("input_lipBlink"),
                    speed: projValue("input_lipBlinkSpeed")
                },
                ust: {
                    enabled: projChecked("input_lipUstEnabled"),
                    name: st.ustName || "",
                    offset: st.ustOffset || 0,
                    // 手动指定的「元音 → 嘴部素材」跟着项目一起存，重新打开还能接着用
                    mouthPicks: projCollectUstMouthPicks()
                },
                zoom: projValue("input_lipZoom"),
                regions: projCollectRegions()
            },
            export: {
                kind: (typeof window.lipExportKind === "string") ? window.lipExportKind : "",
                size: projValue("input_lipExportSize"),
                fps: projValue("input_lipExportFps"),
                bg: projValue("input_lipMp4Bg"),
                manualWait: projValue("input_lipManualWait"),
                mp4Mode: projValue("input_lipMp4Mode")
            },
            audio: {
                name: (st.file && st.file.name) || "",
                size: (st.file && st.file.size) || 0,
                duration: st.duration || 0,
                data: null
            }
        };
    }
    // 自动保存的比较用快照：去掉 savedAt（每次都变，留着会每轮都判定为「有变化」），
    // 也去掉音频字节（本地存储放不下几 MB 的 base64）
    function projSnapshotJson() {
        var data = projCollect();
        delete data.savedAt;
        data.auto = true;
        if (data.audio) { data.audio.data = null; }
        return JSON.stringify(data);
    }

    // ---------------- 应用 ----------------

    function projValidate(data) {
        if (!data || typeof data !== "object") { return projT("这看起来不是项目文件"); }
        if (data.format !== PROJ_FORMAT) { return projT("这看起来不是项目文件"); }
        var v = Number(data.version || 0);
        if (!(v >= 1)) { return projT("这看起来不是项目文件"); }
        if (v > PROJ_VERSION) { return projT("项目文件版本过新"); }
        return "";
    }

    // 把区间挂回 lipState：id 重新分配，避免和现有区间撞号。
    // 返回值：>0 落好的区间数；0 一个都没落；-1 音频还没就绪（调用方挂起等信号）
    function projApplyRegions(list) {
        var st = window.lipState;
        if (!st) { return 0; }
        if (!(st.duration > 0)) { return -1; }
        var regions = [];
        for (var i = 0; i < list.length; i++) {
            var r = list[i];
            var start = Math.max(0, Math.min(st.duration, Number(r.start) || 0));
            var end = Math.max(start, Math.min(st.duration, Number(r.end) || 0));
            // 音频比项目里短：裁到音频末尾；完全落在外面就丢掉
            if (!(end - start > 0)) { continue; }
            regions.push({
                id: ++st.regionSeed,
                start: start,
                end: end,
                actor: r.actor || "",
                actorKey: r.actorKey || "",
                mouthPicks: r.mouthPicks || [],
                ops: r.ops || [],
                transStart: r.transStart || null,
                transEnd: r.transEnd || null
            });
        }
        if (!regions.length) { return 0; }
        st.regions = regions;
        st.selectedRegionId = regions[0].id;
        st.uiRegionId = null;
        for (var j = 0; j < regions.length; j++) {
            if (typeof window.lipPreloadRegion === "function") { window.lipPreloadRegion(regions[j]); }
        }
        if (typeof window.lipRenderRegions === "function") { window.lipRenderRegions(); }
        if (typeof window.lipRefreshStatic === "function") { window.lipRefreshStatic(); }
        if (typeof window.lipDrawPreviewNow === "function") { window.lipDrawPreviewNow(true); }
        return regions.length;
    }

    // 打开项目前先把上一份的音频与区间清干净：
    // 不清的话，项目里没内嵌音频时旧音频的包络还在驱口型和导出，新项目的区间也会叠在旧区间上
    function projClearLip() {
        pendingRegions = null;
        var st = window.lipState;
        if (typeof window.lipPause === "function") { window.lipPause(); }
        if (st) {
            // 加载序号 +1：还在跑的那次解码回来后自己作废，别把旧的包络写回来
            st.loadReq = (st.loadReq || 0) + 1;
            st.file = null;
            st.envelope = null;
            st.duration = 0;
            st.audioBuffer = null;
            st.smooth = 0;
            // 乐谱状态统一走 lipSync 的清空入口：track / 名字 / 偏移 / 音符数 / 速度
            // 还有界面上那几行状态一起复位，免得旧乐谱的残影留在界面上~
            if (typeof window.lipUstClearTrack === "function") {
                window.lipUstClearTrack();
            }
            st.ustName = "";
            st.ustOffset = 0;
            st.ustTrack = null;
            st.ustNoteCount = 0;
            st.ustTempo = 0;
            st.ustError = "";
            // 手动指定的元音嘴部帧和 UST 开关也回到默认，等新项目的 lip.ust 再装回来
            if (typeof window.lipApplyProjectUst === "function") {
                window.lipApplyProjectUst({ enabled: false, mouthPicks: {} });
            } else {
                st.ustMouthPicks = {};
                st.ustMouthMap = {};
                st.ustEnabled = false;
            }
        }
        var audio = projId("lipAudio");
        if (audio) {
            try { audio.pause(); } catch (e) { }
            audio.removeAttribute("src");
            try { audio.load(); } catch (e2) { }
        }
        if (st && st.objectUrl) {
            try { URL.revokeObjectURL(st.objectUrl); } catch (e3) { }
            st.objectUrl = "";
        }
        var nameEl = projId("text_lipAudioName");
        if (nameEl) { nameEl.textContent = projT("未选择"); nameEl.title = ""; }
        if (typeof window.lipSetStatus === "function") { window.lipSetStatus(projT("未选择音频")); }
        if (typeof window.lipResetRegions === "function") { window.lipResetRegions(false); }
    }

    // 套用音频：内嵌过就直接喂给页面（等价于点「选择音频」），否则只提示文件名
    function projApplyAudio(audio) {
        if (!audio) { return false; }
        if (audio.data && typeof audio.data === "string" && audio.data.indexOf("data:") === 0) {
            try {
                var parts = audio.data.split(",");
                var meta = parts[0];
                var mime = (/data:([^;]+)/.exec(meta) || [])[1] || "audio/wav";
                var bin = atob(parts[1] || "");
                var bytes = new Uint8Array(bin.length);
                for (var i = 0; i < bin.length; i++) { bytes[i] = bin.charCodeAt(i); }
                var name = audio.name || ("project" + PROJ_EXT + ".wav");
                if (typeof window.lipLoadFile === "function") {
                    window.lipLoadFile(new File([bytes], name, { type: mime }));
                    return true;
                }
            } catch (e) {
                console.error("项目里的音频读不出来", e);
            }
        }
        if (audio.name) {
            projStatus(projT("项目里的音频没有打包，请重新选择：") + audio.name);
        }
        return false;
    }

    function projApplyParams(data) {
        var lip = data.lip || {};
        var ex = data.export || {};
        // 导出类型要先还原：尺寸下拉是按导出类型重建的，先选尺寸再切类型会被冲掉
        if (ex.kind && typeof window.lipSelectExportKind === "function") {
            window.lipSelectExportKind(String(ex.kind));
        }
        projSetRange("input_lipSensitivity", lip.sensitivity);
        projSetRange("input_lipSmooth", lip.smooth);
        if (lip.bob) {
            projSetCheck("input_lipBob", lip.bob.enabled);
            projSetRange("input_lipBobAmp", lip.bob.amp);
            projSetRange("input_lipBobFreq", lip.bob.freq);
        }
        if (lip.blink) {
            projSetCheck("input_lipBlink", lip.blink.enabled);
            projSetRange("input_lipBlinkSpeed", lip.blink.speed);
        }
        if (lip.ust) {
            if (typeof window.lipApplyProjectUst === "function") {
                // 开关、偏移和手动指定的嘴部帧一起还原；乐谱本体不在项目里，导入后照常匹配
                window.lipApplyProjectUst(lip.ust);
            } else {
                projSetCheck("input_lipUstEnabled", lip.ust.enabled);
            }
        }
        projSetRange("input_lipZoom", lip.zoom);
        projSetSelect("input_lipMp4Mode", ex.mp4Mode);
        projSetSelect("input_lipExportSize", ex.size);
        projSetRange("input_lipExportFps", ex.fps);
        var bgEl = projId("input_lipMp4Bg");
        if (bgEl && ex.bg) {
            bgEl.value = String(ex.bg);
            bgEl.dispatchEvent(new Event("change", { bubbles: true }));
        }
        projSetRange("input_lipManualWait", ex.manualWait);
    }

    // 套用整份项目。opt.skipAudio：CLI 自己喂音频时跳过内嵌音频的处理
    function projApplyData(data, opt) {
        opt = opt || {};
        var err = projValidate(data);
        if (err) { return Promise.reject(new Error(err)); }

        var sprite = data.sprite || {};
        var key = String(sprite.actorKey || "");
        var actor = key ? ((window.decideViewActorByKey || {})[key] || null) : null;
        // 项目里的立绘不在本机：直接拒绝，别把它的勾选套到当前这只立绘上装作成功
        if (key && !actor) {
            var missing = projT("项目里的立绘不在本机：") + key;
            projTip(missing, 3000, "#ff6b6b");
            projStatus(missing);
            var e = new Error(missing);
            e.code = "SPRITE_MISSING";
            e.actorKey = key;
            return Promise.reject(e);
        }

        // 1) 先切模式：项目里记的是朗读模式就切过去，参数才有地方落
        if (data.mode === "lip" && projMode() !== "lip" && typeof window.switchMode === "function") {
            window.switchMode("lip");
        }
        // 2) 清掉上一份的音频 / 区间 / 乐谱，再从项目里重新装
        projClearLip();
        // 3) 音频（内嵌时）。解码是异步的，区间由 zse:lip-audio-ready 那个信号确定性地补上
        if (!opt.skipAudio) { projApplyAudio(data.audio || {}); }

        // 朗读模式下嘴部由音频驱动，项目里的嘴部勾选不覆盖（和预设码导入同一套规则）；
        // 这里按项目记下的模式判断，不看当前界面停在哪个模式上
        var skipMouth = (data.mode === "lip");

        var applyRest = function () {
            var picks = [];
            var raw = sprite.picks || [];
            for (var i = 0; i < raw.length; i++) {
                if (!raw[i]) { continue; }
                picks.push({ list: raw[i][0], item: raw[i][1] });
            }
            if (picks.length && typeof window.applyPresetPicks === "function") {
                window.applyPresetPicks(picks, true, skipMouth);
            }
            if (typeof window.setActorHooksEnabled === "function" && sprite.actorHooks !== undefined) {
                window.setActorHooksEnabled(!!sprite.actorHooks);
            }
            // 参数必须在立绘就绪之后再套：有些控件（尺寸档位、眨眼里程碑）随立绘重建
            projApplyParams(data);
            if (typeof window.lipRefreshStatic === "function") { window.lipRefreshStatic(); }
            if (typeof window.lipRenderRegions === "function") { window.lipRenderRegions(); }
            if (typeof window.lipDrawPreviewNow === "function") { window.lipDrawPreviewNow(true); }

            // 4) 区间：音频时长已知就直接落，否则挂起，等音频就绪信号来补
            var regions = (data.lip && data.lip.regions) || [];
            if (regions.length) {
                var n = projApplyRegions(regions);
                if (n < 0) { pendingRegions = regions; }
                else if (n > 0) { projStatus(projT("项目里还原了") + " " + n + " " + projT("个区间")); }
            }
            return true;
        };

        // 5) 换立绘：同一个立绘不用重载脚本，直接套勾选
        if (!key || (window.nowActorKey === key && window.allRowLists && window.allRowLists.length)) {
            applyRest();
            return Promise.resolve(data);
        }
        return new Promise(function (resolve) {
            window.switchActor(actor.name, actor.jsPath, key, function () {
                applyRest();
                resolve(data);
            });
        });
    }

    // 音频就绪信号：页面把新音频的默认区间铺好之后才派发，这时套项目区间才不会被冲掉
    document.addEventListener(AUDIO_READY_EVENT, function () {
        if (!pendingRegions) { return; }
        var list = pendingRegions;
        pendingRegions = null;
        var n = projApplyRegions(list);
        if (n > 0) { projStatus(projT("项目里还原了") + " " + n + " " + projT("个区间")); }
    });

    // ---------------- 保存 / 打开 ----------------

    function projFileName(data) {
        var who = (data.sprite && (data.sprite.actor || data.sprite.actorKey)) || "project";
        // 文件名里塞不了路径分隔符，顺手把空白也压掉
        who = String(who).replace(/[\\/:*?"<>|\s]+/g, "_");
        return who + "-" + projStamp() + PROJ_EXT;
    }

    function projDownload(text, name) {
        var blob = new Blob([text], { type: "application/json;charset=utf-8" });
        var url = URL.createObjectURL(blob);
        var a = document.createElement("a");
        a.href = url;
        a.download = name;
        a.style.display = "none";
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
            document.body.removeChild(a);
            URL.revokeObjectURL(url);
        }, 1000);
    }

    // 读文件里的音频成 data URL；失败就退化成「不打包」，不阻塞保存
    function projEmbedAudio(data) {
        return new Promise(function (resolve) {
            var st = window.lipState;
            var file = st && st.file;
            if (!file || !file.size) { resolve(data); return; }
            var reader = new FileReader();
            reader.onload = function () {
                data.audio = data.audio || {};
                data.audio.data = String(reader.result || "");
                resolve(data);
            };
            reader.onerror = function () {
                projTip(projT("音频读取失败，项目里不打包音频"), 3000, "#ff6b6b");
                resolve(data);
            };
            reader.readAsDataURL(file);
        });
    }

    function zseProjSave(embedAudio) {
        var data = projCollect();
        if (!data.sprite.actorKey && !data.lip.regions.length) {
            projTip(projT("先选个立绘再保存项目"), 2000, "#ff6b6b");
            return Promise.resolve(null);
        }
        var go = function () {
            var name = projFileName(data);
            data.savedAt = projIso();
            projDownload(JSON.stringify(data, null, 2), name);
            projStatus(projT("已保存项目") + "：" + name);
            projTip(projT("项目已保存"), 2000);
            return data;
        };
        if (!embedAudio) { return Promise.resolve(go()); }
        projStatus(projT("正在打包音频…"));
        return projEmbedAudio(data).then(go);
    }

    function zseProjPickFile() {
        var input = projId("input_zseProjOpen");
        if (input) { input.click(); }
    }

    function zseProjOpenFile(file) {
        if (!file) { return Promise.resolve(null); }
        projStatus(projT("正在读取项目…"));
        return new Promise(function (resolve, reject) {
            var reader = new FileReader();
            reader.onload = function () {
                var data;
                try {
                    data = JSON.parse(String(reader.result || ""));
                } catch (e) {
                    projStatus("");
                    projTip(projT("项目文件读取失败"), 3000, "#ff6b6b");
                    reject(new Error("parse"));
                    return;
                }
                var err = projValidate(data);
                if (err) {
                    projStatus("");
                    projTip(err, 3000, "#ff6b6b");
                    reject(new Error(err));
                    return;
                }
                zseProjApplyData(data).then(function (d) {
                    var who = (d.sprite && (d.sprite.actor || d.sprite.actorKey)) || "";
                    projStatus(projT("已打开项目") + "：" + (file.name || "") + (who ? "（" + who + "）" : ""));
                    projTip(projT("项目已打开"), 2000);
                    resolve(d);
                }).catch(function (e2) {
                    if (!(e2 && e2.code === "SPRITE_MISSING")) {
                        projStatus("");
                        projTip(projT("项目打开失败"), 3000, "#ff6b6b");
                    }
                    reject(e2);
                });
            };
            reader.onerror = function () {
                projStatus("");
                projTip(projT("项目文件读取失败"), 3000, "#ff6b6b");
                reject(new Error("read"));
            };
            reader.readAsText(file, "utf-8");
        });
    }

    // ---------------- 自动保存 ----------------

    function projAutoEnabled() {
        try {
            var v = localStorage.getItem(AUTO_ON_KEY);
            return v === null ? false : v === "1";   // 默认关：想要的人自己开，别默认往本地写东西
        } catch (e) { return false; }
    }

    function projAskMuted() {
        try { return localStorage.getItem(AUTO_ASK_KEY) === "1"; } catch (e) { return false; }
    }
    function projMuteAsk() {
        try { localStorage.setItem(AUTO_ASK_KEY, "1"); } catch (e) { }
    }

    // 真正写盘；比较基准里没有时间戳，所以没有变化时这里一行都不会写
    function projAutoWriteSpeak() {
        var body = projSnapshotJson();
        if (body === autoLastJson) { return false; }
        var data = JSON.parse(body);
        data.savedAt = projIso();          // 时间戳只在真要写的那一刻生成
        try {
            localStorage.setItem(AUTO_KEY, JSON.stringify({ savedAt: data.savedAt, data: data }));
        } catch (e) {
            // 超额（比如区间快照特别大）就先放弃这一轮，不打扰用户
            console.warn("自动保存失败", e);
            return false;
        }
        autoLastJson = body;               // 写成功才更新基准
        var el = projId("text_zseProjAutoTime");
        if (el) { el.textContent = projShowTime(data.savedAt); }
        return true;
    }

    function zseProjAutoTick() {
        if (!projAutoEnabled()) { return; }
        if (typeof window.zsePreviewMode !== "undefined" && window.zsePreviewMode) { return; }
        if (!window.nowActorKey) { return; }
        projAutoWriteSpeak();
    }

    function zseProjSetAutoSave(enabled) {
        try { localStorage.setItem(AUTO_ON_KEY, enabled ? "1" : "0"); } catch (e) { }
        projStatus(projT(enabled ? "自动保存已开启" : "自动保存已关闭"));
        var el = projId("text_zseProjAutoTime");
        if (!enabled) {
            try { localStorage.removeItem(AUTO_KEY); } catch (e2) { }
            autoLastJson = "";
            if (el) { el.textContent = projT("尚未保存过"); }
            return;
        }
        // 刚打开就把当前状态立个基准，免得第一轮就把「上次保存」的时间顶掉
        autoLastJson = projSnapshotJson();
        if (window.nowActorKey) {
            var data = JSON.parse(autoLastJson);
            data.savedAt = projIso();
            try { localStorage.setItem(AUTO_KEY, JSON.stringify({ savedAt: data.savedAt, data: data })); } catch (e3) { }
            if (el) { el.textContent = projShowTime(data.savedAt); }
        }
    }

    function projReadSaved() {
        try {
            var raw = localStorage.getItem(AUTO_KEY);
            if (!raw) { return null; }
            var box = JSON.parse(raw);
            if (!box || !box.data) { return null; }
            return box;
        } catch (e) { return null; }
    }

    function zseProjRestoreSaved() {
        var box = projReadSaved();
        if (!box) {
            projTip(projT("没有可恢复的设置"), 2000, "#ff6b6b");
            return Promise.resolve(null);
        }
        return zseProjApplyData(box.data).then(function (d) {
            projStatus(projT("已恢复上次设置") + "（" + projShowTime(box.savedAt) + "）");
            projTip(projT("已恢复上次设置"), 2000);
            return d;
        });
    }

    // 还轮不到问的时候：立绘选择还没定（project 里记的就是某只立绘，没立绘也没法套），
    // 或者模式选择 / 说明弹窗还开着，别让两层遮罩叠在一起
    function projDialogsBusy() {
        if (!window.nowActorKey) { return true; }
        var ids = ["dialogView_mode", "dialogView"];
        for (var i = 0; i < ids.length; i++) {
            var el = projId(ids[i]);
            if (el && el.style.display && el.style.display !== "none") { return true; }
        }
        return false;
    }

    // 启动时：有存档就问一句要不要恢复。等模式选择等弹窗都收起来再问，且同一份存档只问一次
    function projAskRestore() {
        if (typeof window.zsePreviewMode !== "undefined" && window.zsePreviewMode) { return; }
        if (!projAutoEnabled()) { return; }
        if (projAskMuted()) { return; }
        var box = projReadSaved();
        if (!box) { return; }
        var tick = function () {
            askTimer = 0;
            askWaited += ASK_POLL;
            if (projDialogsBusy()) {
                if (askWaited < ASK_MAX_WAIT) { askTimer = setTimeout(tick, ASK_POLL); }
                return;
            }
            if (typeof window.showConfirmView !== "function") {
                projStatus(projT("上次保存于") + " " + projShowTime(box.savedAt));
                return;
            }
            var who = (box.data.sprite && (box.data.sprite.actor || box.data.sprite.actorKey)) || "";
            // 立绘名是用户数据，塞进 innerHTML 前必须转义（弹窗内容走 innerHTML）
            var what = projT("上次保存于") + " " + projShowTime(box.savedAt)
                + (who ? "，" + projT("立绘") + "：" + projEscape(who) : "");
            window.showConfirmView(
                projT("恢复上次设置"),
                what + "\n" + projT("自动保存不含音频，恢复后请重新选择音频。"),
                function () { zseProjRestoreSaved(); },
                function () {
                    // 取消就记住：这份存档以后不再主动问，需要时去「项目文件」面板里点「恢复上次」
                    projMuteAsk();
                    projStatus(projT("这次先不恢复，之后可在「项目文件」里点「恢复上次」"));
                }
            );
        };
        askTimer = setTimeout(tick, ASK_POLL);
    }

    // ---------------- 说明弹窗 ----------------

    function zseProjHelp() {
        if (typeof window.showDialog !== "function") { return; }
        var lines = [
            projT("项目文件会把立绘、图层勾选、朗读参数、区间样式和导出设置存成一个 .zseproj 文件，下次打开就能接着改。"),
            projT("项目里默认不含音频；勾「连音频一起打包」可以把音频一起塞进文件。"),
            projT("自动保存走浏览器本地存储，永远不含音频；关掉页面再打开，会问一次要不要恢复。"),
            projT("命令行也能用：zse anim --project 项目.zseproj --audio 音频.wav -o 输出.gif")
        ];
        window.showDialog(projT("项目文件"), lines.join("\n"));
    }

    // ---------------- 项目文件面板 ----------------
    // 入口原来在设置页里，后来搬到朗读对口型标题右侧了；面板本身只是把那几行原样
    // 装进底部弹层，遮罩和上滑动效继续借 decideView 那一套（跟设置页同一个手感）~
    var panelHideTimer = 0;

    function zseProjShowPanel() {
        var bg = projId("projectPanel_backGround");
        var view = projId("projectPanel");
        if (!bg || !view) { return; }
        if (panelHideTimer) { clearTimeout(panelHideTimer); panelHideTimer = 0; }
        bg.style.display = "block";
        view.style.display = "flex";
        // 先清旧动画再强制回流，连续开关也能重新播一遍进场动效~
        view.style.animation = "none";
        bg.style.animation = "none";
        void view.offsetWidth;
        var motion = window.zseSheetMotion;
        if (motion && typeof motion.playShow === "function") {
            motion.playShow(view, bg);
        } else {
            view.style.animation = "decideView_show 620ms forwards cubic-bezier(0.22, 1, 0.36, 1)";
            bg.style.animation = "backGround_show 620ms forwards cubic-bezier(0.22, 1, 0.36, 1)";
        }
        // 面板平时藏着，打开时顺手把上次自动保存时间同步成最新的，免得看到旧值~
        var saved = projReadSaved();
        var el = projId("text_zseProjAutoTime");
        if (el) {
            el.textContent = saved && saved.savedAt ? projShowTime(saved.savedAt) : projT("尚未保存过");
        }
    }

    function zseProjHidePanel() {
        var bg = projId("projectPanel_backGround");
        var view = projId("projectPanel");
        if (!bg || !view) { return; }
        if (view.style.display === "none" || panelHideTimer) { return; }
        var motion = window.zseSheetMotion;
        var hideMs = (motion && motion.HIDE_MS) ? motion.HIDE_MS : 420;
        if (motion && typeof motion.playHide === "function") {
            motion.playHide(view, bg);
        } else {
            view.style.animation = "decideView_hide 420ms forwards cubic-bezier(0.4, 0, 0.2, 1)";
            bg.style.animation = "backGround_hide 420ms forwards cubic-bezier(0.4, 0, 0.2, 1)";
        }
        panelHideTimer = setTimeout(function () {
            panelHideTimer = 0;
            bg.style.display = "none";
            view.style.display = "none";
            bg.style.animation = "";
            view.style.animation = "";
        }, hideMs);
    }

    // ---------------- 初始化 ----------------

    function projBindSwitch(boxId, inputId, onChange) {
        var box = projId(boxId);
        var input = projId(inputId);
        if (!input) { return; }
        box.classList.toggle("isOn", !!input.checked);
        if (!input._zseProjSwitch) {
            input._zseProjSwitch = true;
            input.addEventListener("change", function () {
                if (box) { box.classList.toggle("isOn", this.checked); }
                if (onChange) { onChange(this.checked); }
            });
        }
    }

    function projInitUi() {
        var autoBox = projId("input_zseProjAuto");
        if (autoBox) { autoBox.checked = projAutoEnabled(); }
        projBindSwitch("switchBox_zseProjAuto", "input_zseProjAuto", zseProjSetAutoSave);
        projBindSwitch("switchBox_zseProjEmbed", "input_zseProjEmbed", null);

        var saved = projReadSaved();
        var el = projId("text_zseProjAutoTime");
        if (el) {
            el.textContent = saved && saved.savedAt ? projShowTime(saved.savedAt) : projT("尚未保存过");
        }
        var input = projId("input_zseProjOpen");
        if (input && !input._zseProjBound) {
            input._zseProjBound = true;
            input.addEventListener("change", function () {
                var file = input.files && input.files[0];
                input.value = "";
                if (file) { zseProjOpenFile(file); }
            });
        }
        // 存档里那份内容先当作「已保存」的基准：这样起来第一轮只比对、不会立刻把存档覆盖成空状态
        if (saved && saved.data) {
            var base = saved.data;
            var clone = JSON.parse(JSON.stringify(base));
            delete clone.savedAt;
            clone.auto = true;
            if (clone.audio) { clone.audio.data = null; }
            autoLastJson = JSON.stringify(clone);
        }
    }

    function projStartTimers() {
        if (autoTimer) { return; }
        autoTimer = setInterval(zseProjAutoTick, AUTO_TICK);
        // 关页面前再补一次，免得最后几秒的改动丢在内存里
        window.addEventListener("pagehide", function () {
            if (projAutoEnabled() && window.nowActorKey) { projAutoWriteSpeak(); }
        });
    }

    window.zseProjSave = zseProjSave;
    window.zseProjPickFile = zseProjPickFile;
    window.zseProjOpenFile = zseProjOpenFile;
    window.zseProjApplyData = projApplyData;
    window.zseProjRestoreSaved = zseProjRestoreSaved;
    window.zseProjSetAutoSave = zseProjSetAutoSave;
    window.zseProjCollect = projCollect;
    window.zseProjAutoTick = zseProjAutoTick;
    window.zseProjHelp = zseProjHelp;
    window.zseProjShowPanel = zseProjShowPanel;
    window.zseProjHidePanel = zseProjHidePanel;
    window.zseProjReady = function () { return !pendingRegions; };
    window.zseProjFormat = PROJ_FORMAT;
    window.zseProjVersion = PROJ_VERSION;

    function projBoot() {
        projInitUi();
        projStartTimers();
        // 等模式选择弹窗和立绘加载稳定后再问，避免两个遮罩同时出现
        setTimeout(projAskRestore, 1200);
    }
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", projBoot);
    }
    else {
        projBoot();
    }
})();
