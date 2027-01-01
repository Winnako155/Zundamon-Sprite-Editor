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
 * 4) 自动保存复用同一份格式，写进 localStorage（键 zse-auto-project），永远不带音频，
 *    免得几 MB 的 base64 把本地存储塞爆。下次打开时问一句要不要恢复。
 * 5) 区间是按时间轴存的绝对秒数，所以只有在音频时长已知时才能落到位：音频还没选时
 *    先把区间挂起，等 lipState.duration 出来（见 zseProjWaitAudio）再套上去。
 *
 * 对外接口（页面里直接 onclick 调的就是这些）：
 *   zseProjSave(embedAudio)      保存项目（下载 .zseproj）
 *   zseProjPickFile()            打开「打开项目」的文件选择框
 *   zseProjOpenFile(file)        读入并应用一个 .zseproj
 *   zseProjApplyData(data, opt)  把一份项目数据套到当前界面（CLI 也走这个入口）
 *   zseProjRestoreSaved()        恢复自动保存的那份
 *   zseProjSetAutoSave(enabled)  开关自动保存
 */
(function () {
    "use strict";

    var PROJ_FORMAT = "zundamon-sprite-editor-project";
    var PROJ_VERSION = 1;
    var PROJ_EXT = ".zseproj";
    var AUTO_KEY = "zse-auto-project";      // 自动保存的载荷
    var AUTO_ON_KEY = "zse-auto-save-on";   // 自动保存开关（默认开）
    var AUTO_TICK = 4000;                   // 变化检测间隔（毫秒）

    var autoTimer = 0;
    var autoLastJson = "";
    var pendingRegions = null;              // 音频还没就绪时挂起的区间
    var pendingTimer = 0;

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
    // 状态行文字：text_ 前缀的元素不在词表替换范围内，所以这里自己过一遍 lipTd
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
    // 自动保存用的轻量快照：不含音频 data，也不含区间（区间随项目一起存）
    function projCollect() {
        var st = window.lipState || {};
        var data = {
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
                    offset: st.ustOffset || 0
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
        return data;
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

    // 把区间挂回 lipState：id 重新分配，避免和现有区间撞号
    function projApplyRegions(list) {
        var st = window.lipState;
        if (!st) { return 0; }
        if (!(st.duration > 0)) { return -1; }   // 音频没就绪，交给调用方挂起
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
        if (typeof window.lipDrawPreviewNow === "function") { window.lipDrawPreviewNow(true); }
        return regions.length;
    }

    // 音频还没选 / 还没解码完时，等 lipState.duration 出来再把区间套上去（最多等 3 分钟）
    function projWaitAudio() {
        if (pendingTimer) { return; }
        var waited = 0;
        pendingTimer = setInterval(function () {
            waited += 500;
            var st = window.lipState;
            if (!st || !pendingRegions) { clearInterval(pendingTimer); pendingTimer = 0; return; }
            if (st.duration > 0) {
                var n = projApplyRegions(pendingRegions);
                pendingRegions = null;
                clearInterval(pendingTimer);
                pendingTimer = 0;
                if (n > 0) { projStatus(projT("项目里还原了") + " " + n + " " + projT("个区间")); }
                return;
            }
            if (waited >= 180000) {
                pendingRegions = null;
                clearInterval(pendingTimer);
                pendingTimer = 0;
            }
        }, 500);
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
        if (lip.ust) { projSetCheck("input_lipUstEnabled", lip.ust.enabled); }
        projSetRange("input_lipZoom", lip.zoom);
        var ex = data.export || {};
        projSetSelect("input_lipExportSize", ex.size);
        projSetRange("input_lipExportFps", ex.fps);
        projSetSelect("input_lipMp4Mode", ex.mp4Mode);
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

        // 1) 先切模式：项目里记的是朗读模式就切过去，参数才有地方落
        if (data.mode === "lip" && projMode() !== "lip" && typeof window.switchMode === "function") {
            window.switchMode("lip");
        }
        // 2) 音频（内嵌时）。音轨解码是异步的，区间会自己等（见 projWaitAudio）
        if (!opt.skipAudio) { projApplyAudio(data.audio || {}); }

        var sprite = data.sprite || {};
        var applySprite = function () {
            var picks = [];
            var raw = sprite.picks || [];
            for (var i = 0; i < raw.length; i++) {
                if (!raw[i]) { continue; }
                picks.push({ list: raw[i][0], item: raw[i][1] });
            }
            // 朗读模式下嘴部由音频驱动，项目里的嘴部勾选不覆盖（和预设码导入同一套规则）
            var skipMouth = (projMode() === "lip");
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

            // 3) 区间：音频时长已知就直接落，否则挂起等音频
            var regions = (data.lip && data.lip.regions) || [];
            if (regions.length) {
                if (projApplyRegions(regions) < 0) {
                    pendingRegions = regions;
                    projWaitAudio();
                }
            }
            return true;
        };

        // 4) 换立绘：同一个立绘不用重载脚本，直接套勾选
        var key = sprite.actorKey || "";
        var actor = (window.decideViewActorByKey || {})[key];
        if (!key || !actor) {
            if (key && !actor) {
                // 外部导入的立绘或版本不同的立绘：先把现有状态套上，再提示缺立绘
                applySprite();
                projTip(projT("找不到项目里的立绘（") + key + "）", 3000, "#ff6b6b");
                return Promise.resolve(data);
            }
            applySprite();
            return Promise.resolve(data);
        }
        if (window.nowActorKey === key && window.allRowLists && window.allRowLists.length) {
            applySprite();
            return Promise.resolve(data);
        }
        return new Promise(function (resolve) {
            window.switchActor(actor.name, actor.jsPath, key, function () {
                applySprite();
                resolve(data);
            });
        });
    }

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
            projDownload(JSON.stringify(data, null, 2), name);
            data.savedAt = projIso();
            projStatus(projT("已保存项目") + "：" + name);
            projTip(projT("项目已保存"), 2000);
            return data;
        };
        if (!embedAudio) { return Promise.resolve(go()); }
        var btnText = projT("正在打包音频…");
        projStatus(btnText);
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
                }).catch(function (e) {
                    projStatus("");
                    projTip(projT("项目打开失败"), 3000, "#ff6b6b");
                    reject(e);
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
            return v === null ? true : v === "1";   // 默认开
        } catch (e) { return true; }
    }

    function projAutoPayload() {
        // 自动保存不写音频 data，避免本地存储被几十 MB 的 base64 撑爆
        var data = projCollect();
        data.auto = true;
        data.audio.data = null;
        return data;
    }

    function projAutoWriteSpeak() {
        var body = JSON.stringify(projAutoPayload());
        if (body === autoLastJson) { return; }
        autoLastJson = body;
        try {
            localStorage.setItem(AUTO_KEY, JSON.stringify({ savedAt: projIso(), data: JSON.parse(body) }));
        } catch (e) {
            // 超额（比如区间快照特别大）就先放弃这一轮，不打扰用户
            console.warn("自动保存失败", e);
        }
        var el = projId("text_zseProjAutoTime");
        if (el) { el.textContent = projIso().replace("T", " ").slice(0, 16); }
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
        if (!enabled) {
            try { localStorage.removeItem(AUTO_KEY); } catch (e) { }
            var el = projId("text_zseProjAutoTime");
            if (el) { el.textContent = projT("尚未保存过"); }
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
            projStatus(projT("已恢复上次设置") + "（" + String(box.savedAt || "").replace("T", " ").slice(0, 16) + "）");
            projTip(projT("已恢复上次设置"), 2000);
            return d;
        });
    }

    // 启动时：有存档就问一句要不要恢复。刻意放在模式选择弹窗之后，避免两层遮罩打架
    function projAskRestore() {
        if (typeof window.zsePreviewMode !== "undefined" && window.zsePreviewMode) { return; }
        if (!projAutoEnabled()) { return; }
        var box = projReadSaved();
        if (!box) { return; }
        var when = String(box.savedAt || "").replace("T", " ").slice(0, 16);
        var who = (box.data.sprite && (box.data.sprite.actor || box.data.sprite.actorKey)) || "";
        var what = projT("上次保存于") + " " + when + (who ? "，" + projT("立绘") + "：" + who : "");
        if (typeof window.showConfirmView === "function") {
            window.showConfirmView(
                projT("恢复上次设置"),
                what + "\n" + projT("自动保存不含音频，恢复后请重新选择音频。"),
                function () { zseProjRestoreSaved(); }
            );
        }
        else {
            projStatus(what);
        }
    }

    // ---------------- 初始化 ----------------

    function projInitUi() {
        var box = projId("input_zseProjAuto");
        if (box) { box.checked = projAutoEnabled(); }
        var saved = projReadSaved();
        var el = projId("text_zseProjAutoTime");
        if (el) {
            el.textContent = saved && saved.savedAt
                ? String(saved.savedAt).replace("T", " ").slice(0, 16)
                : projT("尚未保存过");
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
    window.zseProjFormat = PROJ_FORMAT;
    window.zseProjVersion = PROJ_VERSION;

    function projBoot() {
        projInitUi();
        projStartTimers();
        // 等模式选择弹窗和立绘加载稳定后再问，避免两个遮罩同时出现
        setTimeout(projAskRestore, 1600);
    }
    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", projBoot);
    }
    else {
        projBoot();
    }
})();
