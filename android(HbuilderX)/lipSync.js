// ============================================================
// 朗读对口型模式（lipSync.js）
// 2026/12/12:自己尝试写了写写了一堆BUG，气死了让AI干去吧。。。。
// 思路：
// 1. 用 WebAudio 解码用户上传的朗读音频
// 2. 每 20ms 统计一次能量(RMS)和音高(自相关)，合成 0~1 的“张嘴程度”包络
// 3. 播放时按 audio.currentTime 查包络，从当前立绘的嘴部图层里挑开口最接近的素材，画到预览画布
// 4. 导出：逐帧绘制并编码 GIF89a（透明背景）；蓝底 MP4 走离线编码（WebCodecs，见 lipMp4.js），
//    环境不支持时退回 MediaRecorder 实时录制
//
// 说明：本文件只负责“朗读对口型”模式，其它模式（完整立绘 / 表情包）的逻辑仍在 scrpit.js，
//       这里尽量复用 rowList 里已经选中的图层数据，不修改原有模式的任何行为。
// ============================================================

// 模式内部状态（全部集中在这里，方便调试）
var lipState = {
    audioBuffer: null,      // 解码后的音频数据（AudioBuffer）
    envelope: null,         // 口型包络，每帧 0~1，采样率 envRate
    envRate: 50,            // 包络采样率：每秒 50 帧（20ms 一帧）
    duration: 0,            // 音频总时长（秒）
    file: null,             // 用户选择的音频文件
    objectUrl: "",          // 音频 Blob URL
    loadReq: 0,             // 音频加载请求代号，避免连续选文件时旧结果覆盖新结果
    sensitivity: 1,         // 口型灵敏度（滑条）
    smoothLevel: 0.4,       // 口型平滑程度（滑条）
    smooth: 0,              // 当前平滑后的张嘴程度
    bobEnabled: true,       // 动画：说话时人物整体上下浮动
    bobAmp: 50,             // 浮动幅度（0~100，100 约为画布高度的 3%）
    bobFreq: 3,             // 浮动频率（Hz）
    blinkEnabled: false,    // 动画：自动眨眼（BETA，默认关闭，避免改变老工程原有的导出结果）
    blinkSpeed: 1,          // 眨眼速度倍率（0.5~2.0，同时缩放间隔与合眼时长）
    blinkWindows: [],       // 眨眼时刻表：[{at, dur}]，由固定种子生成，预览与导出一致
    blinkCursor: 0,         // 时刻表游标，避免每帧从头扫
    blinkSeed: 0,           // 当前种子（重建时刻表时复位）
    eyeSwaps: [],           // 当前立绘可用的眨眼素材组（左右眼分开时可能有多个）：[{list, open, half, closed}]
    eyeSwap: null,          // 第一组眨眼素材的引用，提示文案和旧逻辑兜底用
    // 片段衔接参数不放在全局：每个区间各自保存开头回弹 / 末尾挤压（见 lipRegionTrans）
    mouthList: null,        // 当前参与驱动的嘴部 rowList
    mouthFrames: [],        // 参与口型的嘴部素材，按高度（近似开口大小）从小到大排序
    ustTrack: null,          // UST 乐谱跟踪表（LipUst.buildTrack 的结果）
    ustName: "",             // 导入的 ust 文件名
    ustNoteCount: 0,         // 音符数量（状态栏显示）
    ustTempo: 0,             // 速度（状态栏显示）
    ustOffset: 0,            // 音频相对乐谱的偏移（毫秒，自动对齐得出）
    ustEnabled: false,       // 用户开关：默认关着，开了才按乐谱定口型
    ustMouthMap: {},         // 元音 → 嘴部素材（当前生效那一套嘴的映射）
    ustMouthPicks: {},       // 手动指定：立绘 id → 嘴分组 key → 元音 → 素材 key（老数据可能还是扁平的）
    actorMouthFrames: {},    // 每个立绘当前生效那套嘴的帧，跨区间换立绘时按区间的 actorKey 取
    actorMouthGroupKeys: {}, // 每个立绘当前生效的是哪个嘴分组（按当前显示 / 勾选状态二选一）
    actorMouthMaps: {},      // 每个立绘对应的元音映射缓存（跟上面那套帧、分组配套）
    ustError: "",            // 最近一次导入失败的原因（清掉旧乐谱后仍要告诉用户为什么）
    ustImportTick: 0,        // 每次导入（成功 / 失败）自增，CLI 靠它判断「这次导入有结果了」
    spriteName: "",         // 上一次刷新时对应的立绘名，用于识别“播放中换立绘”
    regions: [],            // 区间样式：[{id,start,end,actor,ops}]，首尾相接铺满整条播放轨道
    regionSeed: 0,          // 区间 id 自增
    regionHint: "",         // 上一次写入的“当前区间”提示，避免每帧重复改 DOM
    zoom: 1,                // 时间轴缩放倍数（1 = 整条轨道铺满，放大后可横向滚动）
    selectedRegionId: null, // 当前编辑目标的区间（列表项联动高亮）
    uiRegionId: null,       // 素材面板当前回填的是哪个片段的样式（避免重复回填）
    selectionSig: "",       // 上一次的图层勾选签名，用来判断用户是否改了立绘样式
    ops: [],                // 绘制指令：静态图层 + 一个“嘴部槽位”，保留原有图层顺序
    staticReady: false,     // 静态图层图片是否已加载完
    staticVersion: 0,       // 静态图层刷新代号
    changeTimer: 0,         // 立绘变化后的防抖定时器
    playing: false,         // 是否正在播放
    rafId: 0,               // 预览动画帧 id
    lastTick: 0,            // 上一帧时间（用于平滑）
    lastFrameAt: 0,         // 动画循环最近一次实际绘制的时间（判断 rAF 是否被节流）
    exporting: false,       // 是否正在导出
    recording: false,       // 是否正在录制视频
    recorder: null,         // MediaRecorder 实例
    exportCanvas: null,     // 导出用的离屏画布
    exportCtx: null,
    exportW: 0,
    exportH: 0,
    exportBg: "#0000FF",    // 蓝底颜色
    exportFps: 60,          // 导出帧率（GIF / MP4 共用，来自导出区设置，默认 60）
    exportLastDrawAt: 0,    // 录制时上一帧导出画面绘制的时间，用于按帧率节流
    mediaDest: null,        // 音频 MediaStreamDestination（录视频时抓音轨）
    mediaSource: null,      // <audio> 的 MediaElementAudioSourceNode
    audioCtx: null,         // 共用的 AudioContext
    cancelRecording: false, // 录制中途离开模式时用于取消
    recordResolve: null     // 录制流程的等待回调
};

// 图片缓存：素材路径 -> Image，避免每帧重复 new Image
var lipImgCache = {};

// 手动录屏（全屏演示）状态：倒计时 → 从头播放 → 结束卡 → 自动退出
var lipManual = {
    active: false,      // 是否处于全屏演示中
    ended: false,       // 播放是否已经结束（避免 ended 事件重复收尾）
    stage: null,        // 全屏遮罩
    canvas: null,       // 只画立绘的画布（背景由遮罩显示）
    ctx: null,
    countdownEl: null,  // 倒计时数字
    endCardEl: null,    // 左上角结束卡
    countdownTimer: 0,  // 倒计时 interval
    endTimer: 0,        // 结束卡停留计时
    wait: 0,            // 开始等待秒数
    bg: "#0000FF"       // 全屏底色
};

// ---------- 一些通用小工具 ----------
function lipClamp(v, min, max) {
    return v < min ? min : (v > max ? max : v);
}
function lipYield() {
    // 让出主线程，让进度文字有机会刷新
    return new Promise(function (resolve) { setTimeout(resolve, 0); });
}
function lipGetAudioEl() {
    return document.getElementById("lipAudio");
}
function lipGetAudioCtx() {
    if (!lipState.audioCtx) {
        var Ctx = window.AudioContext || window.webkitAudioContext;
        lipState.audioCtx = new Ctx();
    }
    return lipState.audioCtx;
}
// 状态栏文字是拼出来的（"已就绪：" + 文件名），精确查表匹配不到，
// 统一过一遍 lipT：前缀词条走前缀表，整句命中的走词表/RULES
function lipTd(text) {
    return (typeof window.lipT === "function") ? window.lipT(text) : text;
}
function lipSetStatus(text) {
    var el = document.getElementById("text_lipStatus");
    if (el) { el.innerHTML = lipTd(text); }
}
function lipSetExportStatus(text) {
    var el = document.getElementById("text_lipExportStatus");
    if (el) { el.innerHTML = lipTd(text); }
}

// ============================================================
// 导出/保存进度面板：当前进度（这一小步）+ 整体进度（整次导出） + 右侧 loading 动图
// 生成阶段（编码 / 录制 / GIF）统一占整体进度前 80%，保存阶段占后 20%；
// 权重只在这里算，各条流程只管报自己当前阶段的进度，省得散落一地算糊涂了捏~
// ============================================================
var LIP_EXPORT_GEN_SPAN = 80; // 生成阶段在整体进度里占的百分比
var lipExportProgressStage = "";
var lipExportProgressHideTimer = 0;

function lipClampPct(pct) {
    var v = Number(pct);
    if (!isFinite(v)) { v = 0; }
    return Math.max(0, Math.min(100, v));
}
function lipPaintProgressBar(barId, pct, pctId) {
    var bar = document.getElementById(barId);
    if (!bar) { return; }
    var v = lipClampPct(pct);
    var round = Math.round(v);
    bar.style.width = v + "%";
    var track = bar.parentNode;
    if (track && track.setAttribute) {
        track.setAttribute("aria-valuenow", String(round));
    }
    // 进度条右边的百分比文字跟着实时更新
    var pctEl = pctId ? document.getElementById(pctId) : null;
    if (pctEl) { pctEl.textContent = round + "%"; }
}
// 显示进度面板并复位到起点；stageText 是进度条下面那行「XXXX中」
function lipShowExportProgress(stageText) {
    var box = document.getElementById("lipExportProgress");
    if (!box) { return; }
    if (lipExportProgressHideTimer) {
        clearTimeout(lipExportProgressHideTimer);
        lipExportProgressHideTimer = 0;
    }
    box.classList.add("lipExportProgressOpen");
    box.setAttribute("aria-hidden", "false");
    lipSetExportStatus(""); // 新一次导出先把上次的完成/报错文字收掉
    lipExportProgressStage = "";
    lipSetExportProgress(stageText || "准备中", 0, 0);
}
// 更新进度：curPct 是当前阶段自己的进度，allPct 是整次导出的进度
function lipSetExportProgress(stageText, curPct, allPct) {
    if (stageText) {
        lipExportProgressStage = stageText;
        var stageEl = document.getElementById("text_lipExportStage");
        if (stageEl) { stageEl.textContent = lipTd(stageText); }
    }
    lipPaintProgressBar("lipExportProgressCurBar", curPct, "text_lipExportCurPct");
    lipPaintProgressBar("lipExportProgressAllBar", allPct, "text_lipExportAllPct");
}
// 生成阶段：当前阶段进度自动折算到整体进度的前 80%
function lipSetExportGenProgress(stageText, stagePct) {
    var v = lipClampPct(stagePct);
    lipSetExportProgress(stageText, v, v * LIP_EXPORT_GEN_SPAN / 100);
}
// 保存阶段统一走这两个：整体进度固定接在生成阶段后面的 80%~100%
function lipShowSaveProgress(stageText) {
    lipShowExportProgress(stageText || "保存中");
}
function lipSetSaveProgress(pct, stageText) {
    var v = lipClampPct(pct);
    var base = LIP_EXPORT_GEN_SPAN;
    lipSetExportProgress(stageText || lipExportProgressStage || "保存中",
        v, base + v * (100 - base) / 100);
}
function lipHideExportProgress() {
    if (lipExportProgressHideTimer) {
        clearTimeout(lipExportProgressHideTimer);
        lipExportProgressHideTimer = 0;
    }
    var box = document.getElementById("lipExportProgress");
    if (box) {
        box.classList.remove("lipExportProgressOpen");
        box.setAttribute("aria-hidden", "true");
    }
}
// 兼容旧名字：保存结束收起进度面板
function lipHideSaveProgress() {
    lipHideExportProgress();
}
// 完成后晚一点再收面板：让进度条走到头给人看一眼，又不会一直杵在那里
function lipHideExportProgressLater(ms) {
    if (lipExportProgressHideTimer) { clearTimeout(lipExportProgressHideTimer); }
    lipExportProgressHideTimer = setTimeout(function () {
        lipExportProgressHideTimer = 0;
        lipHideExportProgress();
    }, ms);
}
function lipSafeFileName() {
    // 立绘名字里可能有空格/符号，简单清理一下再拼文件名
    var name = nowActor || "zundamon";
    return String(name).replace(/[\\/:*?"<>|\s]/g, "_");
}

// ============================================================
// 一、模式进入 / 离开
// ============================================================

// 进入朗读模式：嘴巴列表改为可多选，收集嘴部素材、准备静态图层、画第一帧
function lipEnterMode() {
    document.body.classList.add("lipMode"); // 供样式判断：面板导航条的图标随模式切换
    lipEnableMouthMultiSelect(); // 记下原状态，再把嘴巴列表切成可多选
    lipRefreshMouthLists();
    lipAutoSelectMouthFrames();  // 兜底勾选最小/最大两帧，保证一进来就能看到口型变化
    lipState.spriteName = nowActor; // 记录当前立绘，换立绘时用来识别
    lipRefreshStatic();
    // 已有音频但没有区间（例如刚换完立绘）时，补一个铺满整条轨道的默认区间
    lipEnsureFullRegion(true);
    lipRenderRegions(); // 同步已有的区间
    lipState.selectionSig = lipSelectionSignature(); // 记下当前勾选，避免进模式时误覆盖片段
    lipState.smooth = 0;
    lipState.playing = false;
    document.getElementById("button_lipPlay").innerHTML = "播放";
    if (!lipState.mouthFrames.length) {
        // 个别立绘（例如只提供整图素材的）没有嘴部图层
        tip("当前立绘没有可驱动的嘴部图层，换个立绘试试", 3000, "#ff6b6b");
    }
    var audio = lipGetAudioEl();
    lipUpdateProgress(audio.currentTime || 0);
    if (!lipState.file) {
        lipSetStatus("未选择音频");
    }
    else if (!lipState.envelope) {
        lipSetStatus("音频还没分析完成");
    }
    else {
        lipSetStatus("已就绪：" + lipState.duration.toFixed(1) + " 秒");
    }
    lipSyncMouthGroupLock();
    lipDrawPreviewNow(true);
}

// 嘴部集合的提示：每次启动后第一次点击「嘴巴」集合时弹一次，本次运行内不再弹
// 只用内存标记，不做持久化：重开软件后会重新弹一次
var lipMouthTipShown = false;

// rowList.js 里点击列表项后回调过来：只在朗读模式、且点的是嘴部集合时处理
function lipOnMouthListClicked(list) {
    if (nowMode !== "lip" || !list) { return; }
    if (lipGetMouthLists().indexOf(list) < 0) { return; }
    if (lipMouthTipShown) { return; }
    lipMouthTipShown = true;
    showDialog("UP的一些小提示",
        "最好不要选取太多嘴的说，因为该对口型的实现时根据响度来判断嘴型的，像 o a 这种特殊的音声是无法特定嘴来表示的，这也是这个模式的弊端，到时候我会和尽力攻克的(挖巨坑的来了)反正就是建议直选一个闭嘴和一个张嘴的图层，这样个人感觉效果最佳的说。",
        null,
        "我知道了~");
}

// 离开朗读模式：停止播放和录制，并把嘴巴列表恢复成原来的单选状态
// （不清空已选音频，方便再切回来）
function lipLeaveMode() {
    document.body.classList.remove("lipMode");
    lipHideExportView(); // 导出弹框只在朗读模式使用
    lipManualExit(); // 全屏演示还没结束就离开模式时，直接收掉
    lipRestoreMouthMultiSelect();
    if (lipState.recording) {
        lipState.cancelRecording = true;
        if (lipState.recordResolve) { lipState.recordResolve(); }
        try { lipGetAudioEl().pause(); } catch (e) { }
    }
    lipPause();
    lipSyncMouthGroupLock(true);
    if (lipState.changeTimer) {
        clearTimeout(lipState.changeTimer);
        lipState.changeTimer = 0;
    }
}

// 立绘（选中项）变化时由 scrpit.js 的 render() 通知过来，做一下防抖再刷新
function lipOnSpriteChanged() {
    if (lipState.changeTimer) { clearTimeout(lipState.changeTimer); }
    // 记下刷新前的嘴部列表：立绘被重新加载时，旧列表对象会从 allRowLists 里消失
    var prevMouthList = lipState.mouthList;
    lipState.changeTimer = setTimeout(function () {
        lipState.changeTimer = 0;
        var rebuilt = !prevMouthList || lipGetMouthLists().indexOf(prevMouthList) < 0;
        var switched = nowActor !== lipState.spriteName || rebuilt;
        // 朗读模式下换立绘时，新立绘的嘴巴列表会重新创建（默认单选），这里补上多选
        lipEnableMouthMultiSelect();
        lipRefreshMouthLists();
        // 播放中换了立绘 / 切了抬头状态（生效的嘴分组换了）：新那套嘴可能只勾了一个口型甚至没勾，
        // 直接驱动会“定住不动”。这里按立绘名 / 列表是否重建 / 生效分组是否切换来判断，
        // 是的话重新兜底勾选最小/最大两帧；只是用户自己增删勾选时不干预，保留用户的选择。
        var activeMouthChanged = !!(lipState.mouthList && prevMouthList && prevMouthList !== lipState.mouthList);
        if ((switched || activeMouthChanged) && lipState.mouthList) {
            lipAutoSelectMouthFrames();
            lipState.spriteName = nowActor;
        }
        lipSyncMouthGroupLock();
        lipRefreshStatic();
        // 自动保存：用户正在编辑某条片段时，改动图层/表情/嘴部勾选会直接写回该片段。
        // 刚换立绘的那一次只更新签名，避免把新立绘的默认勾选覆盖到旧片段上。
        if (nowMode === "lip") {
            var sig = lipSelectionSignature();
            if (switched) {
                lipState.selectionSig = sig;
            }
            else if (sig !== lipState.selectionSig) {
                lipState.selectionSig = sig;
                lipSaveCurrentRegion();
            }
        }
    }, 80);
}

// ============================================================
// 二、嘴部素材收集
// ============================================================

// 找出所有“嘴部”rowList：优先认调整页标记的嘴部分组（可以标记多组，比如抬头 / 不抬头两套嘴），
// 老立绘 / 旧记录没有标记信息时再退回原来的 id 前缀匹配（嘴巴 / 嘴巴(抬头) / 嘴 / 口）~
function lipGetMouthLists() {
    var marked = [];
    var fallback = [];
    var hasMarkInfo = false;
    for (var i = 0; i < allRowLists.length; i++) {
        var list = allRowLists[i];
        if (!list || !list.id) { continue; }
        if (list.mouthMarked === true) { marked.push(list); }
        if (typeof list.mouthMarked === "boolean") { hasMarkInfo = true; }
        if (typeof rowList_isMouthId === "function" ? rowList_isMouthId(list.id) : false) {
            fallback.push(list);
        }
    }
    if (marked.length) { return marked; }
    // 结构里已经有明确标记（全部为 false）说明用户在调整页取消了嘴部标记，不再按名字硬认~
    if (hasMarkInfo) { return []; }
    return fallback;
}

// 找出所有“眼睛”rowList：优先认调整页标记的眼睛分组（可以标记多组，左右眼分开也能各眨各的），
// 老立绘 / 旧记录没有标记信息时再退回原来的列表名推断（眼睛 / Eye 开头，排除眼框和特效）~
function lipGetEyeLists() {
    var marked = [];
    var explicitMarked = [];
    var fallback = [];
    var hasMarkInfo = false;
    for (var i = 0; i < allRowLists.length; i++) {
        var list = allRowLists[i];
        if (!list || !list.id) { continue; }
        if (list.eyeMarked === true) { marked.push(list); }
        if (typeof list.eyeMarked === "boolean") { hasMarkInfo = true; }
        // 元素上带着显式闭眼标记的列表也收进来：哪怕旧结构缺 eyeMarked 元数据，用户选过的闭眼帧也不能丢~
        var hasClosedMark = false;
        var its = list.items || [];
        for (var ii = 0; ii < its.length; ii++) {
            if (its[ii] && its[ii].closedEyeMarked) { hasClosedMark = true; break; }
        }
        if (hasClosedMark) { explicitMarked.push(list); }
        var isDefaultEye = (typeof rowList_isEyeId === "function") ? rowList_isEyeId(list.id) : lipIsEyeList(list);
        if (isDefaultEye) { fallback.push(list); }
    }
    if (marked.length) { return marked; }
    if (explicitMarked.length) { return explicitMarked; }
    // 结构里已经有明确标记（全部为 false）说明用户在调整页取消了眼睛标记，不再按名字硬认~
    if (hasMarkInfo) { return []; }
    return fallback;
}

// 把嘴巴 rowList 切成可多选；第一次进入时记下原来的多选状态和勾选项，离开时还原，
// 这样不会影响完整立绘 / 表情包模式里嘴巴只能单选的行为
function lipEnableMouthMultiSelect() {
    var lists = lipGetMouthLists();
    for (var i = 0; i < lists.length; i++) {
        var list = lists[i];
        if (!list._lipOrig) {
            list._lipOrig = {
                multi: !!list.isAbleToSelectMulti,
                selected: list.items.map(function (it) { return !!it.isSelected; })
            };
        }
        list.isAbleToSelectMulti = true;
    }
}

// 离开朗读模式时还原嘴巴列表：回到原来的多选开关 + 原来的勾选项
function lipRestoreMouthMultiSelect() {
    var lists = lipGetMouthLists();
    for (var i = 0; i < lists.length; i++) {
        var list = lists[i];
        var saved = list._lipOrig;
        if (!saved) { continue; }
        list.isAbleToSelectMulti = saved.multi;
        for (var j = 0; j < list.items.length; j++) {
            list.items[j].isSelected = !!saved.selected[j];
            lipPaintMouthItem(list.items[j]);
        }
        delete list._lipOrig;
    }
}

// 同步嘴巴素材的选中样式（和 rowList_update 里的高亮保持一致）
function lipPaintMouthItem(item) {
    if (!item) { return; }
    if (item.isSelected) {
        item.style.setProperty("background-color", "var(--color-primary)");
        item.style.color = "#fff";
    }
    else {
        item.style.backgroundColor = "";
        item.style.color = "";
    }
}

// 兜底勾选：第一次进模式时通常只有单选的一个口型，直接驱动几乎不动；
// 这里自动补上“最闭合”和“最张开”两帧（按高度取最小/最大），先保证口型能明显动起来。
// 用户之后可以自己增删勾选，驱动只会在勾选的这组里切换。
function lipAutoSelectMouthFrames() {
    var list = lipState.mouthList;
    if (!list || !list.items.length) { return; }
    var count = 0;
    for (var i = 0; i < list.items.length; i++) {
        if (list.items[i].isSelected) { count++; }
    }
    if (count >= 2) { return; } // 用户已经勾了多个，尊重用户的选择

    var sorted = list.items.slice().sort(function (a, b) {
        return (a.height || 0) - (b.height || 0);
    });
    sorted[0].isSelected = true;
    sorted[sorted.length - 1].isSelected = true;
    lipPaintMouthItem(sorted[0]);
    lipPaintMouthItem(sorted[sorted.length - 1]);
    lipRefreshMouthLists();
}

// 更新“参与口型”的提示文字
function lipUpdateMouthHint() {
    var el = document.getElementById("text_lipMouthHint");
    if (!el) { return; }
    var n = lipState.mouthFrames.length;
    if (!n) {
        el.innerHTML = "没有找到嘴部图层";
    }
    else {
        el.innerHTML = "参与口型：" + n + " 个（在下方「嘴巴」列表里勾选要用的口型）";
    }
}

// 刷新嘴部列表：优先选“当前显示着且有选中项”的那套嘴（有的立绘有站立 / 前倾 / 抬头几套），
// 两套都标了嘴时只让当前状态对应的那一套生效，渲染二选一、不会叠着画；
// 口型只在用户勾选的素材里切换；一个都没勾时兜底用整套嘴
function lipRefreshMouthLists() {
    var lists = lipGetMouthLists();
    var visible = lists.filter(function (l) {
        return l.style.display !== "none" && l.items && l.items.length > 0;
    });
    var target = null;
    for (var i = 0; i < visible.length; i++) {
        for (var j = 0; j < visible[i].items.length; j++) {
            if (visible[i].items[j].isSelected) { target = visible[i]; break; }
        }
        if (target) { break; }
    }
    if (!target) { target = visible[0] || null; }
    lipState.mouthList = target;

    if (!target) {
        lipState.mouthFrames = [];
        lipUstCacheActorFrames();
        lipUstResolveMouthMap();
        lipUpdateMouthHint();
        lipUstUpdateStatus();
        return;
    }
    // 只取用户勾选的口型；没勾选时用整套兜底
    var chosen = target.items.filter(function (it) { return it.isSelected; });
    if (!chosen.length) { chosen = target.items.slice(); }
    // 按素材高度从小到大排序，近似从“闭口”到“张大”的开口程度
    // （立绘素材的嘴部图层高度基本能反映张嘴大小，够用了）
    lipState.mouthFrames = chosen.sort(function (a, b) {
        return (a.height || 0) - (b.height || 0);
    });
    lipUstCacheActorFrames();
    lipUstResolveMouthMap();
    lipUpdateMouthHint();
    // 换立绘 / 改嘴部勾选之后，「对上 N 个元音素材」要跟着变，别停在旧结果~
    lipUstUpdateStatus();
}

// ============================================================
// 三、静态图层缓存与绘制
// ============================================================

// 加载一张图片（带缓存）
function lipLoadImage(src) {
    if (!src) { return Promise.resolve(null); }
    if (lipImgCache[src]) { return Promise.resolve(lipImgCache[src]); }
    return new Promise(function (resolve) {
        var img = new Image();
        img.crossOrigin = "anonymous";
        img.onload = function () { lipImgCache[src] = img; resolve(img); };
        img.onerror = function () { resolve(null); };
        img.src = src;
    });
}

// 收集当前已选图层，生成绘制指令。
// 顺序与 scrpit.js 的 render() 一致：倒序遍历 rowList（越后面的列表越先画）。
// 嘴部列表不再画“选中项”，而是留一个 mouth 槽位，由口型驱动决定画哪张。
function lipRefreshStatic() {
    var version = ++lipState.staticVersion;
    var mouthSet = lipGetMouthLists();
    // 换立绘 / 改选眼睛后重新找眨眼素材；左右眼分开的立绘可能同时有好几组~
    var eyeSwaps = lipFindEyeSwaps();
    lipState.eyeSwaps = eyeSwaps;
    lipState.eyeSwap = eyeSwaps[0] || null;
    // 多眼睛分组（眼眶 + 眼珠之类）走互斥计划：闭眼帧可以跨组，播放时靠互斥把其它组的睁眼元素藏起来~
    var eyePlan = lipBuildMultiEyePlan();
    lipState.eyePlan = eyePlan;
    var planGroupByList = [];
    if (eyePlan) {
        for (var pg = 0; pg < eyePlan.groups.length; pg++) { planGroupByList.push(eyePlan.groups[pg].list); }
    }
    var ops = [];
    for (var li = allRowLists.length - 1; li >= 0; li--) {
        var list = allRowLists[li];
        if (!list || !list.items) { continue; }
        var isMouthList = mouthSet.indexOf(list) >= 0;
        if (isMouthList) {
            // 嘴部列表在朗读模式里只当作“口型素材库”，不再直接画选中项：
            // 驱动用的那套嘴留一个槽位（保持它原本的图层顺序），其余嘴部列表直接跳过
            if (list === lipState.mouthList) { ops.push({ type: "mouth" }); }
            continue;
        }
        // 多组互斥方案里的眼睛分组：整组素材打包进一个槽位，播放时只画计划里点名的那些~
        var planGroupIdx = planGroupByList.indexOf(list);
        if (planGroupIdx >= 0) {
            var planOp = lipMultiEyeOp(eyePlan, planGroupIdx);
            if (planOp) { ops.push(planOp); }
            continue;
        }
        // 单组眨眼的那套眼睛留槽位：位置照旧，画哪张由时间决定
        var eyeSwapForList = null;
        for (var es = 0; es < eyeSwaps.length; es++) {
            if (eyeSwaps[es].list === list && !eyeSwaps[es].multi) { eyeSwapForList = eyeSwaps[es]; break; }
        }
        if (eyeSwapForList) {
            var eyeOp = lipEyeSlotOp(eyeSwapForList);
            if (eyeOp) { ops.push(eyeOp); }
            continue;
        }
        for (var j = 0; j < list.items.length; j++) {
            var item = list.items[j];
            if (!item.isSelected) { continue; }
            ops.push({
                type: "img",
                img: item.img,
                x: item.x,
                y: item.y,
                width: item.width,
                height: item.height,
                opacity: item.opacity,
                rotation: item.rotation,
                flipX: item.flipX
            });
        }
    }
    lipState.ops = ops;
    lipState.staticReady = false;
    lipSyncBlinkUI();

    // 预加载静态图层 + 所有嘴部素材 + 眨眼的三张眼睛素材
    var jobs = ops.filter(function (op) { return op.type === "img"; })
        .map(function (op) { return lipLoadImage(op.img); });
    lipState.mouthFrames.forEach(function (fr) { jobs.push(lipLoadImage(fr.img)); });
    lipPreloadEyeOps(ops, jobs);

    Promise.all(jobs).then(function () {
        if (version !== lipState.staticVersion) { return; } // 期间又刷新过，丢弃旧结果
        lipState.staticReady = true;
        lipDrawPreviewNow(true);
    });

    lipDrawPreviewNow(true);
}

// 根据张嘴程度挑一帧嘴部素材；vowel 由乐谱给出时优先按元音挑
// region：当前时间命中的区间（可选）；区间带的 actorKey 和当前立绘不一样时，
// 用那套立绘上次缓存下来的嘴部帧和映射，跨区间换立绘不会继续拿旧映射凑合~
function lipPickMouthFrame(openness, vowel, region) {
    var frames = lipState.mouthFrames;
    var map = lipState.ustMouthMap || {};
    var regionKey = (region && region.actorKey) ? String(region.actorKey) : "";
    var currentKey = lipUstActorKey();
    if (regionKey && regionKey !== currentKey) {
        var cachedFrames = lipState.actorMouthFrames && lipState.actorMouthFrames[regionKey];
        if (cachedFrames && cachedFrames.length) {
            frames = cachedFrames;
            var cachedMap = lipState.actorMouthMaps && lipState.actorMouthMaps[regionKey];
            if (!cachedMap && window.LipUst && window.LipUst.resolveMouthMap) {
                var cachedGroupKey = (lipState.actorMouthGroupKeys && lipState.actorMouthGroupKeys[regionKey]) || "";
                cachedMap = window.LipUst.resolveMouthMap(regionKey, cachedFrames,
                    lipUstPicksForGroup(regionKey, cachedGroupKey, false)) || {};
                if (lipState.actorMouthMaps) { lipState.actorMouthMaps[regionKey] = cachedMap; }
            }
            map = cachedMap || {};
        }
    }
    if (!frames.length) { return null; }
    if (vowel && lipState.ustEnabled && window.LipUst) {
        if (vowel === "rest" || vowel === "closed" || openness < 0.05) {
            if (map.closed) { return map.closed; }
        }
        else if (map[vowel]) {
            return map[vowel];
        }
    }
    var idx = Math.round(lipClamp(openness, 0, 1) * (frames.length - 1));
    return frames[lipClamp(idx, 0, frames.length - 1)];
}

// ============================================================
// 二·五、自动眨眼（BETA）
// 思路：
// 1. 立绘的「眼睛」列表里通常同时有睁眼和闭眼（有的还有半闭眼），
//    所以眨眼不需要 AI，也不用改素材：按时间在睁眼 / 半闭 / 闭合三张之间切换即可。
// 2. 时刻表用固定种子的线性同余随机数生成，与播放进度无关：
//    预览、GIF 导出、MP4 录制、手动录屏拿到的都是同一串眨眼时刻，逐帧可复现。
// 3. 一次眨眼分三段：睁→半闭（0~30%）、半闭→闭合（30~70%）、闭合→半闭→睁（70~100%），
//    没有半闭素材时直接闭/开两段。约 18% 的几率紧接一次短眨（真人会连眨两下）。
// 4. 速度倍率同时缩放“眨眼间隔”和“合眼时长”，所以快档是又勤又快，不是只变勤。
// ============================================================

// 眼睛列表的命名在不同立绘里不完全一样：眼睛 / 眼睛(抬头) / Eye ...
// 只认「眼睛」本身的列表：「眼框」「眼睛特效」「自定义眼睛配件」都排除，
// 「眼睛（闭合）」（平鱼那套把睁眼/闭眼拆成两条列表的立绘）也排除，原因见文件末尾的取舍说明
function lipIsEyeList(list) {
    var id = String((list && list.id) || "");
    if (!id) { return false; }
    if (id.indexOf("眼睛") !== 0 && id.indexOf("Eye") !== 0) { return false; }
    if (id.indexOf("眶") >= 0 || id.indexOf("特效") >= 0 || id.indexOf("配件") >= 0 || id.indexOf("闭合") >= 0) { return false; }
    return true;
}

// 真闭眼：闭眼 / 一字眼 / 竖线眼 这类把眼睛画成一条线的素材
var lipEyeShutPats = [/闭眼/, /閉眼/, /closed/i, /shut/i, /一字眼/, /lineeyes/i, /竖线眼/, /平线眼/];
// 半闭 / 眯眼：只当「合眼过程」的中间帧。眯一下不是眨眼，所以这类素材不会被当成闭合帧，
// 一套立绘只有眯眼、没有真闭眼时不启用自动眨眼（例如俊达萌 2.3）
var lipEyeSquintPats = [/半闭/, /半閉/, /half/i, /眯眼/, /squint/i];
// 带情绪装饰的变体不参与：爱心眼 / 泪眼 / 星星眼这些是表情，不是眨眼
var lipEyeBadPats = [/爱心/, /heart/i, /泪/, /tear/i, /星/, /sparkle/i, /血/, /傷/, /伤/];

function lipMatchAny(text, pats) {
    for (var i = 0; i < pats.length; i++) {
        if (pats[i].test(text)) { return true; }
    }
    return false;
}

// 元素名 + id 拼一起判断类别（有的立绘 name 是中文、id 是英文，两边都要看）
function lipItemText(item) {
    return String(item && item.name || "") + " " + String(item && item.id || "");
}

// 在候选里挑“和当前睁眼素材位置最接近”的一张：闭眼图通常画在同一条眼睛坐标上，
// 用中心点距离比，跨立绘（左右分体眼、抬头版）也能兜住
function lipPickEyeByPattern(list, ref, pats, excludePats) {
    var best = null;
    var bestD = Infinity;
    var ocx = ref ? ref.x + ref.width / 2 : null;
    var ocy = ref ? ref.y + ref.height / 2 : null;
    for (var i = 0; i < list.items.length; i++) {
        var it = list.items[i];
        if (!it || it === ref || !it.img) { continue; }
        var text = lipItemText(it);
        if (lipMatchAny(text, lipEyeBadPats)) { continue; }
        if (!lipMatchAny(text, pats)) { continue; }
        if (excludePats && lipMatchAny(text, excludePats)) { continue; }
        // 有参照帧就按位置接近程度挑（左右分体眼 / 抬头版也能对上），
        // 没有参照（眼睛图层本来就没勾，睁眼是画在脸上的）就按名字长短挑，名字越短越像“基础闭眼”
        var d = ref ? ((it.x + it.width / 2 - ocx) * (it.x + it.width / 2 - ocx)
                       + (it.y + it.height / 2 - ocy) * (it.y + it.height / 2 - ocy))
                    : (it.name || it.id || "").length * 1000 + i;
        if (d < bestD) { bestD = d; best = it; }
    }
    return best;
}

// 调整页给这组指定的闭眼元素：按 closedEyeOrder 从小到大排好，旧结构没有顺序号就按素材顺序~
// 返回的是播放顺序的数组，第一个是最先出现的过渡帧，最后一个是完全闭上的帧~
function lipPickMarkedClosedEyes(list) {
    var items = (list && list.items) || [];
    var marked = [];
    for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it || !it.closedEyeMarked || !it.img) { continue; }
        marked.push({ item: it, order: (typeof it.closedEyeOrder === "number" && isFinite(it.closedEyeOrder)) ? it.closedEyeOrder : Infinity, index: i });
    }
    marked.sort(function (a, b) {
        if (a.order !== b.order) { return a.order - b.order; }
        return a.index - b.index;
    });
    var out = [];
    for (var k = 0; k < marked.length; k++) {
        if (out.indexOf(marked[k].item) < 0) { out.push(marked[k].item); }
    }
    return out;
}

// 兼容老调用：只取第一个显式闭眼元素~
function lipPickMarkedClosedEye(list) {
    var listOut = lipPickMarkedClosedEyes(list);
    return listOut.length ? listOut[0] : null;
}

// 把所有已标记眼睛分组里的显式闭眼元素收成一条全局顺序：
// closedEyeOrder 现在是跨组统一递增的，闭眼帧来自不同分组时也能按用户排好的先后播~
function lipCollectMarkedClosedFrames(lists) {
    var picked = [];
    var srcLists = Array.isArray(lists) ? lists : [];
    for (var li = 0; li < srcLists.length; li++) {
        var list = srcLists[li];
        if (!list || !list.items) { continue; }
        var marked = lipPickMarkedClosedEyes(list);
        for (var i = 0; i < marked.length; i++) {
            var it = marked[i];
            picked.push({
                item: it,
                order: (typeof it.closedEyeOrder === "number" && isFinite(it.closedEyeOrder)) ? it.closedEyeOrder : Infinity,
                listIndex: li,
                index: list.items.indexOf(it)
            });
        }
    }
    picked.sort(function (a, b) {
        if (a.order !== b.order) { return a.order - b.order; }
        if (a.listIndex !== b.listIndex) { return a.listIndex - b.listIndex; }
        return a.index - b.index;
    });
    var out = [];
    for (var k = 0; k < picked.length; k++) {
        if (out.indexOf(picked[k].item) < 0) { out.push(picked[k].item); }
    }
    return out;
}

// 按素材名 / 画面特征推断一组眼睛素材里能当闭眼帧的元素：
// 先找半闭当过渡帧，再找全闭当最后一帧；调整页的「自动推断」和运行时没显式指定时的回退共用这一套~
// 返回 { frames, half, closed, open, byPixel, busy }，busy 表示像素还在统计，等加载完要再调一次的说~
function lipInferEyeFramesForList(list) {
    var items = (list && list.items) || [];
    var selected = [];
    for (var si = 0; si < items.length; si++) {
        if (items[si] && items[si].isSelected) { selected.push(items[si]); }
    }
    var empty = { frames: [], half: null, closed: null, open: null, byPixel: false, busy: false };
    if (selected.length > 1) { return empty; }
    var open = selected.length === 1 ? selected[0] : null;
    if (open && !open.img) { return empty; }
    empty.open = open;
    // 用户本来选的就是闭眼/半闭眼，没有“睁眼”可以换回来，直接不眨~
    if (open && lipMatchAny(lipItemText(open), lipEyeShutPats)) { return empty; }
    if (open && lipMatchAny(lipItemText(open), lipEyeSquintPats)) { return empty; }
    // 先找真闭眼（「半闭」这类不算：眯一下不是眨眼，那几个在下面当中间帧）
    var shut = lipPickEyeByPattern(list, open, lipEyeShutPats, lipEyeSquintPats);
    var byPixel = false;
    if (!shut) {
        // 素材没有语义命名（比如向日葵俊达萌的「眼睛1~25」）时，按像素特征兜底找一条闭合线
        shut = lipPickEyeByPixel(list, open);
        byPixel = !!shut;
        if (!shut && lipEyePixelBusy(list)) {
            return { frames: [], half: null, closed: null, open: open, byPixel: false, busy: true };
        }
    }
    if (!shut) { return empty; }
    // 中间那帧（合眼过程）：优先半闭/半睁，和闭眼 / 睁眼是同一张就不要了~
    var half = lipPickEyeByPattern(list, open, [/半闭/, /半閉/, /half/i, /半睁/, /half.?open/i], lipEyeBadPats);
    if (half === shut || half === open) { half = null; }
    var frames = [];
    if (half) { frames.push(half); }
    if (frames.indexOf(shut) < 0) { frames.push(shut); }
    return { frames: frames, half: half, closed: shut, open: open, byPixel: byPixel, busy: false };
}

// 在一组眼睛素材里找眨眼方案：调整页显式指定的闭眼元素绝对优先（可以按顺序多个），
// 只有完全没指定时才按素材名 / 画面特征 / 半闭帧推断~
function lipFindEyeSwapInList(list, useUserMark) {
    var selected = list.items.filter(function (it) { return it && it.isSelected; });
    // 两种起点都可以眨眼：
    // - 勾了一张睁眼素材：眨眼时换成闭眼，回来再换回这张；
    // - 一张都没勾（不少立绘的睁眼是画在脸上的，眼睛列表只放表情覆盖层）：眨眼时叠一张闭眼上去，结束就撤掉。
    if (selected.length > 1) { return null; }
    var open = selected.length === 1 ? selected[0] : null;
    if (open && !open.img) { return null; }

    // 1) 用户显式指定的闭眼元素优先：不管有没有 eyeMarked 元数据、也不管素材叫什么名字，都直接按顺序播~
    var markedList = lipPickMarkedClosedEyes(list);
    if (markedList.length) {
        var frames = markedList.filter(function (it) { return it !== open; });
        // 指定的闭眼元素和当前睁眼是同一张就没办法换，直接不眨~
        if (!frames.length) { return null; }
        return {
            list: list,
            open: open,
            frames: frames,              // 有序闭眼帧列表，眨眼时正放到底再倒放回来
            half: frames.length > 1 ? frames[0] : null,   // 兼容旧字段：多帧时第一帧当过渡帧
            closed: frames[frames.length - 1],            // 兼容旧字段：最后一帧当完全闭眼帧
            approx: false,
            byPixel: false,
            byMark: true
        };
    }

    // 2) 没有显式指定才走老推断：同样按名称 / 画面特征找帧~
    var inferred = lipInferEyeFramesForList(list);
    if (inferred.busy) { lipEyeFindBusy = true; return null; }  // 还在统计像素，统计完会重新调一次
    if (!inferred.frames.length) { return null; }
    return {
        list: list,
        open: inferred.open,
        half: inferred.half,
        closed: inferred.closed,
        approx: false,
        byPixel: !!inferred.byPixel,
        byMark: false
    };
}

// 当前立绘能不能眨眼：返回所有可用的眼睛方案。优先认调整页标记的眼睛分组（可多组，左右眼各标各的），
// 没标记过就延续原来的做法：只挑一组，优先「眼睛」开头的列表~
var lipEyeFindBusy = false;
function lipFindEyeSwaps() {
    lipEyeFindBusy = false;
    var mouthSet = lipGetMouthLists();
    var eyeLists = lipGetEyeLists();
    var hasMarkInfo = false;
    for (var mi = 0; mi < allRowLists.length; mi++) {
        var ml = allRowLists[mi];
        if (ml && typeof ml.eyeMarked === "boolean") { hasMarkInfo = true; break; }
    }
    var swaps = [];
    if (hasMarkInfo) {
        // 明确标记的眼睛分组先收出来，闭眼元素现在跨组共用一条顺序（可以跨组挑）~
        var markedLists = [];
        for (var i = 0; i < eyeLists.length; i++) {
            var markedList = eyeLists[i];
            if (!markedList || !markedList.items || !markedList.items.length) { continue; }
            if (mouthSet.indexOf(markedList) >= 0) { continue; }
            markedLists.push(markedList);
        }
        var allMarkedFrames = lipCollectMarkedClosedFrames(markedLists);
        if (allMarkedFrames.length) {
            // 当前正勾选着的那张不能当闭眼帧（换不了自己，也不能点了变成取消）~
            var frames = allMarkedFrames.filter(function (it) { return !it.isSelected; });
            if (!frames.length) { return []; }
            // 参与这次眨眼的组：显示着睁眼元素的组 + 拥有任意闭眼帧的组
            var participants = [];
            for (var pi = 0; pi < markedLists.length; pi++) {
                var pl = markedLists[pi];
                var plSel = pl.items.filter(function (it) { return it && it.isSelected; });
                var ownsFrame = false;
                for (var fi = 0; fi < frames.length; fi++) {
                    if (pl.items.indexOf(frames[fi]) >= 0) { ownsFrame = true; break; }
                }
                if (plSel.length || ownsFrame) { participants.push(pl); }
            }
            if (!participants.length) { return []; }
            if (participants.length === 1) {
                // 只有一组参与：还是原来的单组眨眼方案，行为和老版本完全一致~
                var onlyList = participants[0];
                var onlySel = onlyList.items.filter(function (it) { return it && it.isSelected; });
                if (onlySel.length > 1) { return []; }
                var openOnly = onlySel.length === 1 ? onlySel[0] : null;
                if (openOnly && !openOnly.img) { return []; }
                var framesOnly = frames.filter(function (it) { return it !== openOnly; });
                if (!framesOnly.length) { return []; }
                return [{
                    list: onlyList,
                    open: openOnly,
                    frames: framesOnly,
                    half: framesOnly.length > 1 ? framesOnly[0] : null,
                    closed: framesOnly[framesOnly.length - 1],
                    approx: false,
                    byPixel: false,
                    byMark: true
                }];
            }
            // 多组参与：真正绘制交给 lipBuildMultiEyePlan 的互斥方案，
            // 这里返回每组一个占位方案给界面判断“有没有可用眨眼素材”~
            for (var mi2 = 0; mi2 < participants.length; mi2++) {
                var mList = participants[mi2];
                var mSel = mList.items.filter(function (it) { return it && it.isSelected; });
                var mOpen = mSel.length === 1 ? mSel[0] : null;
                var ownFrames = frames.filter(function (it) { return mList.items.indexOf(it) >= 0 && it !== mOpen; });
                swaps.push({
                    list: mList,
                    open: mOpen,
                    frames: ownFrames,
                    allFrames: frames,
                    half: ownFrames.length > 1 ? ownFrames[0] : null,
                    closed: ownFrames.length ? ownFrames[ownFrames.length - 1] : frames[frames.length - 1],
                    approx: false,
                    byPixel: false,
                    byMark: true,
                    multi: true
                });
            }
            return swaps;
        }
        // 完全没有显式闭眼标记：照旧按组走名称 / 像素推断~
        for (var ai = 0; ai < markedLists.length; ai++) {
            var markedCand = lipFindEyeSwapInList(markedLists[ai], true);
            if (markedCand) { swaps.push(markedCand); }
        }
        return swaps;
    }
    // 老逻辑兜底：没标记信息时按列表名找，优先「眼睛」开头的列表，其余取第一个能用的
    var fallback = null;
    for (var j = 0; j < eyeLists.length; j++) {
        var list = eyeLists[j];
        if (!list || !list.items || !list.items.length) { continue; }
        if (mouthSet.indexOf(list) >= 0) { continue; }
        // 带着显式闭眼标记的列表即使名字不像眼睛列表也要算进来~
        var hasExplicitMark = false;
        for (var ei = 0; ei < list.items.length; ei++) {
            if (list.items[ei] && list.items[ei].closedEyeMarked) { hasExplicitMark = true; break; }
        }
        if (!lipIsEyeList(list) && !hasExplicitMark) { continue; }
        var cand = lipFindEyeSwapInList(list, true);
        if (lipEyeFindBusy) { return []; }  // 还在统计像素，统计完会重新调一次
        if (!cand) { continue; }
        if (String(list.id).indexOf("眼睛") === 0) { return [cand]; }
        if (!fallback) { fallback = cand; }
    }
    return fallback ? [fallback] : [];
}

// —— 像素兜底：素材名全是「眼睛1」「Eyes 12」这种，名字里没有任何可判断的语义时，
//    直接看图：闭眼素材不带虹膜颜色、笔画很细，但仍留有深色线条。
//    张数少、只在名字全都认不出来时才会走到这里，代价可以忽略。
var lipEyePixelCache = {};    // img -> { opaque, dark, colored } 或 { err: true }
var lipEyePixelLoading = {};  // img -> true（正在加载/统计）
var lipEyePixelRepaint = 0;   // 统计完重绘一次，避免循环

// 把素材缩到 128 宽统计类别像素：opaque = 不透明像素，dark = 深色笔画，colored = 带颜色的（虹膜 / 高光）
function lipEyePixelLoad(img) {
    if (lipEyePixelCache[img] || lipEyePixelLoading[img]) { return; }
    lipEyePixelLoading[img] = true;
    var el = new Image();
    el.onload = function () {
        try {
            var w = 128;
            var h = Math.max(1, Math.round(128 * el.height / el.width));
            var cv = document.createElement("canvas");
            cv.width = w; cv.height = h;
            var ctx = cv.getContext("2d");
            ctx.drawImage(el, 0, 0, w, h);
            var d = ctx.getImageData(0, 0, w, h).data;   // file:// 直接打开网页时这里会抛安全错误
            var opaque = 0, dark = 0, colored = 0;
            for (var i = 0; i < d.length; i += 4) {
                if (d[i + 3] < 128) { continue; }
                opaque++;
                var r = d[i], g = d[i + 1], b = d[i + 2];
                if (0.299 * r + 0.587 * g + 0.114 * b < 110) { dark++; }
                var mx = Math.max(r, g, b), mn = Math.min(r, g, b);
                if (mx > 60 && (mx - mn) / mx > 0.3) { colored++; }
            }
            lipEyePixelCache[img] = { opaque: opaque, dark: dark, colored: colored };
        } catch (e) {
            lipEyePixelCache[img] = { err: true };   // 拿不到像素就当作不支持，别反复重试
        }
        lipEyePixelLoading[img] = false;
        lipEyePixelKickRepaint();
    };
    el.onerror = function () {
        lipEyePixelCache[img] = { err: true };
        lipEyePixelLoading[img] = false;
        lipEyePixelKickRepaint();
    };
    el.src = img;
}

// 有新的统计结果就重绘一次；同时最多只排一次，防止刷屏
function lipEyePixelKickRepaint() {
    if (lipEyePixelRepaint) { return; }
    lipEyePixelRepaint = setTimeout(function () {
        lipEyePixelRepaint = 0;
        if (document.body.classList.contains("lipMode") && typeof lipRefreshStatic === "function") {
            lipRefreshStatic();
        }
    }, 60);
}

function lipEyePixelBusy(list) {
    for (var i = 0; i < list.items.length; i++) {
        var it = list.items[i];
        if (it && it.img && lipEyePixelLoading[it.img]) { return true; }
    }
    return false;
}

// 返回这一组素材里可以当“闭眼”的那张：没有虹膜颜色、比正常睁眼小很多、但还有深色笔画
function lipPickEyeByPixel(list, open) {
    var items = list.items || [];
    if (items.length < 4) { return null; }   // 张数太少的多半不是整套表情素材，不乱猜
    // 只在「名字纯编号」的列表上用：眼睛1 / 眼睛12 / Eyes 7。名字里带任何描述（怒、白眼、笑眼）
    // 都说明作者有命名，宁可不用像素猜，免得把 ＞＜ 这种表情眼当闭眼
    var numbered = /^(眼睛|眼睛[\s]*|eye[\s]*|eyes[\s]*)\d+$/i;
    for (var i = 0; i < items.length; i++) {
        var it = items[i];
        if (!it) { continue; }
        var nm = String(it.name || it.id || "").trim();
        if (!numbered.test(nm)) { return null; }
    }
    var best = null, bestOpaque = Infinity, maxOpaque = 0, allReady = true;
    for (var k = 0; k < items.length; k++) {
        var it2 = items[k];
        if (!it2 || !it2.img) { continue; }
        var st = lipEyePixelCache[it2.img];
        if (!st) { lipEyePixelLoad(it2.img); allReady = false; continue; }
        if (st.err) { return null; }
        if (st.opaque > maxOpaque) { maxOpaque = st.opaque; }
    }
    if (!allReady || maxOpaque <= 0) { return null; }
    for (var j = 0; j < items.length; j++) {
        var it3 = items[j];
        if (!it3 || !it3.img || it3 === open) { continue; }
        var s = lipEyePixelCache[it3.img];
        if (!s || s.err) { continue; }
        // 三条判据：不带颜色（真闭眼不会画虹膜）、笔画面积不到最丰满那张的 35%、还有深色线条
        if (s.colored > 0 || s.dark <= 0 || s.opaque > maxOpaque * 0.35) { continue; }
        if (s.opaque < bestOpaque) { bestOpaque = s.opaque; best = it3; }   // 取最细的那条：闭眼线
    }
    return best;
}

// ============================================================
// 二·六、多眼睛分组的闭眼计划（走立绘互斥那套）
// ------------------------------------------------------------
// 眼眶 / 眼珠分开的立绘：闭眼帧可能来自另一个分组。播放闭眼帧时，相当于替用户点了一下闭眼元素，
// 让现有互斥规则把其它眼睛分组当前显示的睁眼元素清掉；睁眼时再按原来的勾选画回来。
// 这里用一份「虚拟素材列表」把点击和互斥规则同步跑一遍，只记录每个闭眼帧最终该显示哪些元素，
// 真正播放时只查表绘制，不反复改真实列表，不会闪也不会残留的说~
// ============================================================

// 当前能用的眨眼底层互斥规则：本机规则优先（空源码就是明确关闭），否则用立绘自带 actorHooks~
function lipGetBlinkMutexInfo() {
    var actorKey = (typeof nowActorKey === "string") ? nowActorKey : "";
    var store = (typeof window !== "undefined") ? window.zseMutexStore : null;
    var rule = null;
    if (store && typeof store.getRule === "function" && actorKey) {
        try { rule = store.getRule(actorKey); } catch (e) { rule = null; }
    }
    if (rule && typeof rule.source === "string") {
        if (!rule.source.trim()) { return { kind: "empty", source: "", available: false }; }
        return { kind: "rule", source: rule.source, available: true };
    }
    var rt = (typeof window !== "undefined") ? window.zseMutexRuntime : null;
    if (rt && typeof rt.getBuiltinSource === "function" && actorKey) {
        var bs = "";
        try { bs = rt.getBuiltinSource(actorKey) || ""; } catch (e) { bs = ""; }
        if (String(bs).trim()) { return { kind: "builtin", source: String(bs), available: true }; }
    }
    // 极端加载顺序的兜底：直接拿全局 actorHooks 的源码~
    if (typeof actorHooks !== "undefined" && actorHooks && typeof nowActor === "string"
        && typeof actorHooks[nowActor] === "function") {
        var fnSrc = "";
        try { fnSrc = Function.prototype.toString.call(actorHooks[nowActor]) || ""; } catch (e2) { fnSrc = ""; }
        if (fnSrc.trim()) { return { kind: "builtin", source: fnSrc, available: true }; }
    }
    return { kind: "none", source: "", available: false };
}

// 照着真实列表克隆一份虚拟列表，规则只改这份克隆，真实界面一点都不会抖~
function lipCreateVirtualMutexHost() {
    var originals = (typeof allRowLists !== "undefined" && allRowLists) ? allRowLists : [];
    var vLists = [];
    var pairs = [];
    for (var li = 0; li < originals.length; li++) {
        var list = originals[li];
        if (!list) { continue; }
        var vList = {
            id: list.id,
            addLocation: list.addLocation,
            multiSelectDefault: !!list.multiSelectDefault,
            isAbleToSelectMulti: !!list.isAbleToSelectMulti,
            _orig: list,
            _visible: !(list.style && list.style.display === "none"),
            _tempState: [],
            items: [],
            theTitle: {
                innerText: (list.theTitle && list.theTitle.innerText != null) ? String(list.theTitle.innerText) : String(list.id || ""),
                style: { display: (list.theTitle && list.theTitle.style) ? list.theTitle.style.display : "" }
            }
        };
        var liveItems = list.items || [];
        for (var ji = 0; ji < liveItems.length; ji++) {
            var it = liveItems[ji];
            if (!it) { continue; }
            var vItem = {
                id: it.id,
                name: it.name,
                img: it.img,
                isSelected: !!it.isSelected,
                multiSelectDefault: !!it.multiSelectDefault,
                addTarget: vList,
                _orig: it,
                _list: vList
            };
            vList.items.push(vItem);
            pairs.push({ orig: it, clone: vItem });
        }
        // 隐藏列表里原先暂存的勾选也映射成虚拟项，规则恢复显示时能像真实逻辑一样还原~
        if (Array.isArray(list._tempState)) {
            for (var ti = 0; ti < list._tempState.length; ti++) {
                var tOrig = list._tempState[ti];
                for (var oi = 0; oi < pairs.length; oi++) {
                    if (pairs[oi].orig === tOrig && pairs[oi].clone._list === vList) {
                        vList._tempState.push(pairs[oi].clone);
                        break;
                    }
                }
            }
        }
        vLists.push(vList);
    }
    function findLists(title) {
        var out = [];
        var key = String(title == null ? "" : title);
        for (var i = 0; i < vLists.length; i++) {
            if (String(vLists[i].id) === key) { out.push(vLists[i]); }
        }
        return out;
    }
    var host = {
        getSelectedItem: function (title) {
            var ls = findLists(title);
            for (var i = 0; i < ls.length; i++) {
                for (var j = 0; j < ls[i].items.length; j++) {
                    if (ls[i].items[j].isSelected) { return ls[i].items[j]; }
                }
            }
            return null;
        },
        getItemState: function (id) {
            for (var i = 0; i < vLists.length; i++) {
                for (var j = 0; j < vLists[i].items.length; j++) {
                    if (vLists[i].items[j].id == id) { return !!vLists[i].items[j].isSelected; }
                }
            }
            return false;
        },
        clearList: function (title) {
            var ls = findLists(title);
            for (var i = 0; i < ls.length; i++) {
                for (var j = 0; j < ls[i].items.length; j++) { ls[i].items[j].isSelected = false; }
            }
        },
        changeListVisibility: function (title, cause, show) {
            var ls = findLists(title);
            var causeText = (cause == null) ? "" : String(cause);
            var suffix = "（" + causeText + "后使用）";
            for (var i = 0; i < ls.length; i++) {
                var l = ls[i];
                if (causeText) {
                    var cur = String(l.theTitle.innerText || "");
                    var stripped = cur.split(suffix).join("");
                    l.theTitle.innerText = show ? stripped : (stripped + suffix);
                } else {
                    l.theTitle.style.display = show ? "" : "none";
                }
                if (!show) {
                    if (l._visible) {
                        l._tempState = [];
                        for (var j = 0; j < l.items.length; j++) {
                            if (l.items[j].isSelected) { l._tempState.push(l.items[j]); }
                            l.items[j].isSelected = false;
                        }
                    }
                    l._visible = false;
                } else {
                    l._visible = true;
                    var cached = l._tempState || [];
                    for (var k = 0; k < cached.length; k++) { cached[k].isSelected = true; }
                    l._tempState = [];
                }
            }
        },
        selectItem: function (id, selected) {
            for (var i = 0; i < vLists.length; i++) {
                for (var j = 0; j < vLists[i].items.length; j++) {
                    if (vLists[i].items[j].id == id) { vLists[i].items[j].isSelected = selected !== false; }
                }
            }
        },
        tip: function () {},
        getLists: function () { return vLists; }
    };
    return { lists: vLists, pairs: pairs, host: host };
}

// 模拟用户点了一下闭眼元素：先按多选设置勾上它，再跑现有互斥规则，最后收集每个列表的勾选结果~
// 整个过程都发生在虚拟克隆上，返回 null 表示引擎不可用 / 规则没编译出来~
function lipSimulateEyeMutexClick(frameItem, mutexInfo) {
    if (!frameItem || !mutexInfo || !mutexInfo.available) { return null; }
    var engine = (typeof window !== "undefined") ? window.zseMutexEngine : null;
    if (!engine || typeof engine.createHook !== "function") { return null; }
    var vscene = lipCreateVirtualMutexHost();
    var frameClone = null;
    for (var i = 0; i < vscene.pairs.length; i++) {
        if (vscene.pairs[i].orig === frameItem) { frameClone = vscene.pairs[i].clone; break; }
    }
    if (!frameClone || !frameClone._list) { return null; }
    var vList = frameClone._list;
    var allowMulti = (typeof zsePreviewMode !== "undefined" && zsePreviewMode)
        ? !!vList.multiSelectDefault
        : !!vList.isAbleToSelectMulti;
    if (!allowMulti) {
        for (var j = 0; j < vList.items.length; j++) {
            if (vList.items[j] !== frameClone) { vList.items[j].isSelected = false; }
        }
    }
    frameClone.isSelected = true;
    var hook = null;
    try { hook = engine.createHook(mutexInfo.source, vscene.host); } catch (e) { hook = null; }
    if (typeof hook !== "function") { return null; }
    try { hook(frameClone); } catch (e2) { return null; }
    var out = [];
    for (var li = 0; li < vscene.lists.length; li++) {
        var vl = vscene.lists[li];
        var selected = [];
        for (var k = 0; k < vl.items.length; k++) {
            if (vl.items[k].isSelected && vl.items[k]._orig) { selected.push(vl.items[k]._orig); }
        }
        out.push({ list: vl._orig, selected: selected, visible: vl._visible });
    }
    return out;
}

// 什么时候算“需要互斥”：闭眼帧所在的组之外，还有别的眼睛分组显示着睁眼元素~
function lipMultiEyePlanNeedsMutex(groups, frames) {
    for (var fi = 0; fi < frames.length; fi++) {
        var frame = frames[fi];
        var owner = null;
        for (var gi = 0; gi < groups.length; gi++) {
            if (groups[gi].list && groups[gi].list.items
                && groups[gi].list.items.indexOf(frame) >= 0) { owner = groups[gi]; break; }
        }
        for (var gj = 0; gj < groups.length; gj++) {
            if (groups[gj] === owner) { continue; }
            if (groups[gj].openItems && groups[gj].openItems.length) { return true; }
        }
    }
    return false;
}

// 看当前的互斥状态，返回置灰原因（空字符串表示能用）~
function lipPlanBlockedReason(plan) {
    if (!plan || plan.mode !== "multi") { return ""; }
    if (!plan.needsMutex) { return ""; }
    if (typeof actorHooksEnabled !== "undefined" && !actorHooksEnabled) { return "mutexOff"; }
    if (plan.mutexKind === "empty") { return "mutexOff"; }
    if (plan.mutexKind !== "rule" && plan.mutexKind !== "builtin") { return "noMutex"; }
    return "";
}

// 构造多眼睛分组的闭眼计划；只有多组参与且有可用闭眼帧时才返回，单组仍旧走原来的眼槽方案~
function lipBuildMultiEyePlan() {
    var mouthSet = lipGetMouthLists();
    var rawEyeLists = lipGetEyeLists();
    var eyeLists = [];
    for (var ei = 0; ei < rawEyeLists.length; ei++) {
        var el = rawEyeLists[ei];
        if (!el || !el.items || !el.items.length) { continue; }
        if (mouthSet.indexOf(el) >= 0) { continue; }
        eyeLists.push(el);
    }
    if (eyeLists.length < 2) { return null; }
    var allFrames = lipCollectMarkedClosedFrames(eyeLists);
    if (!allFrames.length) { return null; }
    var frames = allFrames.filter(function (it) { return !it.isSelected; });
    if (!frames.length) { return null; }
    var groups = [];
    for (var gi = 0; gi < eyeLists.length; gi++) {
        var list = eyeLists[gi];
        var openItems = list.items.filter(function (it) { return it && it.isSelected; });
        var ownsFrame = false;
        for (var fi = 0; fi < frames.length; fi++) {
            if (list.items.indexOf(frames[fi]) >= 0) { ownsFrame = true; break; }
        }
        if (!openItems.length && !ownsFrame) { continue; }
        groups.push({ list: list, openItems: openItems, ownsFrame: ownsFrame });
    }
    if (groups.length < 2) { return null; }

    var needsMutex = lipMultiEyePlanNeedsMutex(groups, frames);
    var mutexInfo = lipGetBlinkMutexInfo();
    var plan = {
        mode: "multi",
        frames: frames,
        groups: [],
        states: [],
        needsMutex: needsMutex,
        mutexKind: mutexInfo.kind
    };
    // 每个组睁眼时显示的元素下标（list.items 里的下标）~
    var openState = [];
    var neededIdxs = [];
    for (var g0 = 0; g0 < groups.length; g0++) {
        var gl = groups[g0].list;
        var oi = [];
        for (var ooi = 0; ooi < groups[g0].openItems.length; ooi++) {
            var idx0 = gl.items.indexOf(groups[g0].openItems[ooi]);
            if (idx0 >= 0 && oi.indexOf(idx0) < 0) { oi.push(idx0); }
        }
        openState.push(oi);
        neededIdxs.push(oi.slice());
    }
    // 把闭眼帧所在下标也补进“需要画”的清单~
    for (var g1 = 0; g1 < groups.length; g1++) {
        var fl = groups[g1].list;
        for (var f1 = 0; f1 < frames.length; f1++) {
            var fidx = fl.items.indexOf(frames[f1]);
            if (fidx >= 0 && neededIdxs[g1].indexOf(fidx) < 0) { neededIdxs[g1].push(fidx); }
        }
    }
    for (var f2 = 0; f2 < frames.length; f2++) {
        var frame = frames[f2];
        var ownerIndex = -1;
        var frameIdxInOwner = -1;
        for (var g2 = 0; g2 < groups.length; g2++) {
            var idx2 = groups[g2].list.items.indexOf(frame);
            if (idx2 >= 0) { ownerIndex = g2; frameIdxInOwner = idx2; break; }
        }
        var state = [];
        for (var g3 = 0; g3 < groups.length; g3++) { state.push(openState[g3].slice()); }
        if (needsMutex && mutexInfo.available) {
            var sim = lipSimulateEyeMutexClick(frame, mutexInfo);
            if (sim) {
                for (var g4 = 0; g4 < groups.length; g4++) {
                    var targetList = groups[g4].list;
                    var simEntry = null;
                    for (var si = 0; si < sim.length; si++) {
                        if (sim[si].list === targetList) { simEntry = sim[si]; break; }
                    }
                    if (!simEntry) { continue; }
                    var idxs = [];
                    for (var sj = 0; sj < simEntry.selected.length; sj++) {
                        var selIdx = targetList.items.indexOf(simEntry.selected[sj]);
                        if (selIdx >= 0 && idxs.indexOf(selIdx) < 0) { idxs.push(selIdx); }
                    }
                    // 闭眼帧所在的组无论如何都要把这张闭眼帧画出来（规则万一清掉自己也兜住）~
                    if (g4 === ownerIndex && frameIdxInOwner >= 0 && idxs.indexOf(frameIdxInOwner) < 0) {
                        idxs.push(frameIdxInOwner);
                    }
                    state[g4] = idxs;
                }
            } else if (ownerIndex >= 0) {
                // 规则没跑起来就退化成只换当前组~
                state[ownerIndex] = [frameIdxInOwner];
            }
        } else if (ownerIndex >= 0) {
            // 没有互斥（会被置灰，不会真的播到）时按“只点闭眼元素”的朴素勾选结果保留一份数据~
            var allowM = !!groups[ownerIndex].list.isAbleToSelectMulti;
            if (!allowM) { state[ownerIndex] = [frameIdxInOwner]; }
            else if (state[ownerIndex].indexOf(frameIdxInOwner) < 0) { state[ownerIndex].push(frameIdxInOwner); }
        }
        plan.states.push(state);
        for (var g5 = 0; g5 < groups.length; g5++) {
            for (var s5 = 0; s5 < state[g5].length; s5++) {
                if (neededIdxs[g5].indexOf(state[g5][s5]) < 0) { neededIdxs[g5].push(state[g5][s5]); }
            }
        }
    }
    // 把需要的元素复制成绘制用的素材快照（带 _idx 方便查表）~
    for (var gp = 0; gp < groups.length; gp++) {
        var gpList = groups[gp].list;
        var idxList = neededIdxs[gp].slice().sort(function (a, b) { return a - b; });
        var copies = [];
        for (var ci = 0; ci < idxList.length; ci++) {
            var srcIt = gpList.items[idxList[ci]];
            if (!srcIt || !srcIt.img) { continue; }
            copies.push({
                img: srcIt.img, x: srcIt.x, y: srcIt.y, width: srcIt.width, height: srcIt.height,
                opacity: srcIt.opacity, rotation: srcIt.rotation, flipX: srcIt.flipX,
                _idx: idxList[ci]
            });
        }
        plan.groups.push({
            list: gpList,
            listId: gpList.id,
            openIdxs: openState[gp],
            items: copies
        });
    }
    return plan;
}

// 多眼睛分组的绘制指令：把这一组需要的睁眼 / 闭眼素材塞进一个槽位里，播放时按计划查表画~
function lipMultiEyeOp(plan, groupIndex) {
    if (!plan || !plan.groups || !plan.groups[groupIndex]) { return null; }
    var g = plan.groups[groupIndex];
    return {
        type: "eyeMulti",
        group: groupIndex,
        _plan: plan,
        items: g.items
    };
}

// 眨眼用的绘制槽位：和嘴部槽位一样，把用到的素材塞进绘制指令里，
// 这样区间快照（每个片段各自的立绘样式）也能带着自己那套眨眼素材
function lipEyeSlotOp(swap) {
    if (!swap) { return null; }
    var copy = function (it) {
        if (!it) { return null; }
        return {
            img: it.img, x: it.x, y: it.y, width: it.width, height: it.height,
            opacity: it.opacity, rotation: it.rotation, flipX: it.flipX
        };
    };
    var frames = null;
    if (swap.byMark && Array.isArray(swap.frames) && swap.frames.length) {
        frames = [];
        for (var fi = 0; fi < swap.frames.length; fi++) {
            var frameCopy = copy(swap.frames[fi]);
            if (frameCopy) { frames.push(frameCopy); }
        }
    }
    return {
        type: "eye",
        open: copy(swap.open),
        half: copy(swap.half),
        closed: copy(swap.closed),
        frames: frames
    };
}

// 把绘制指令里眼睛槽位的图加进待加载列表（区间快照也走这里）
function lipPreloadEyeOps(ops, jobs) {
    for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (!op) { continue; }
        if (op.type === "eyeMulti") {
            var mItems = op.items || [];
            for (var mi = 0; mi < mItems.length; mi++) {
                if (mItems[mi] && mItems[mi].img) { jobs.push(lipLoadImage(mItems[mi].img)); }
            }
            continue;
        }
        if (op.type !== "eye") { continue; }
        var parts = [op.open, op.half, op.closed];
        if (Array.isArray(op.frames)) {
            for (var fi = 0; fi < op.frames.length; fi++) { parts.push(op.frames[fi]); }
        }
        for (var k = 0; k < parts.length; k++) {
            var it = parts[k];
            if (it && it.img) { jobs.push(lipLoadImage(it.img)); }
        }
    }
    return jobs;
}

// 固定种子的线性同余随机数：同一份音频、同一个速度，任何时候重建都得到同一串时刻
function lipBlinkRandom() {
    if (!lipState.blinkSeed) { lipState.blinkSeed = 20270101; }
    lipState.blinkSeed = (lipState.blinkSeed * 1103515245 + 12345) % 2147483648;
    return lipState.blinkSeed / 2147483648;
}

// 重建整条音频上的眨眼时刻表
function lipBuildBlinkWindows() {
    lipState.blinkSeed = 20270101;
    lipState.blinkCursor = 0;
    var list = [];
    var speed = lipClamp(lipState.blinkSpeed || 1, 0.25, 4);
    var dur = lipState.duration || 0;
    var limit = dur > 0 ? dur + 0.5 : 600;   // 还没加载音频时先铺 10 分钟，够预览用
    var t = (0.8 + 0.9 * lipBlinkRandom()) / speed;   // 开头别一上来就眨
    var guard = 0;
    while (t < limit && guard++ < 4000) {
        var closeDur = lipClamp((0.16 + 0.06 * lipBlinkRandom()) / speed, 0.06, 0.7);
        list.push({ at: t, dur: closeDur });
        // 连眨：真人会“眨两下”，这里约 18% 的几率补一次短眨
        if (lipBlinkRandom() < 0.18) {
            var gap = (0.14 + 0.1 * lipBlinkRandom()) / speed;
            list.push({ at: t + closeDur + gap, dur: closeDur * 0.85 });
        }
        t += (2.4 + 2.4 * lipBlinkRandom()) / speed;  // 2.4~4.8 秒眨一次（1.0× 时）
    }
    lipState.blinkWindows = list;
}

// 当前时刻处于某次眨眼的第几段：返回 -1 表示睁眼，0~1 表示眨眼进度
function lipBlinkPhaseAt(timeSec) {
    if (!lipState.blinkEnabled) { return -1; }
    if (lipState.blinkBlocked) { return -1; }
    var livePlan = lipState.eyePlan;
    if (livePlan && lipPlanBlockedReason(livePlan)) { return -1; }
    var hasPlanFrames = !!(livePlan && livePlan.frames && livePlan.frames.length);
    if (!hasPlanFrames && (!lipState.eyeSwaps || !lipState.eyeSwaps.length)) { return -1; }
    var ws = lipState.blinkWindows;
    if (!ws || !ws.length) {
        lipBuildBlinkWindows();
        ws = lipState.blinkWindows;
        if (!ws || !ws.length) { return -1; }
    }
    var t = timeSec || 0;
    var c = lipClamp(lipState.blinkCursor || 0, 0, ws.length - 1);
    while (c > 0 && ws[c].at > t) { c--; }
    while (c + 1 < ws.length && ws[c + 1].at <= t) { c++; }
    lipState.blinkCursor = c;
    var w = ws[c];
    var u = (t - w.at) / w.dur;
    return (u >= 0 && u < 1) ? u : -1;
}

// 多帧闭眼时，按眨眼进度 u（0~1）算当前该播第几帧：
// 整段眨眼先正放一遍（第 0 帧→完全闭眼），再倒着播回来（完全闭眼→第 0 帧），最后才睁眼；
// 正放倒放平分时长，完全闭眼那帧跨在中间、前后各占一半，所以单帧时长和以前一致。
// 单帧序列没有倒放意义，整段直接返回第 0 帧，行为和老版本完全一样~
function lipEyeFrameIndexForPhase(u, n) {
    if (!(n > 0)) { return 0; }
    if (n === 1) { return 0; }
    var total = n * 2;   // 正放 n 段 + 倒放 n 段，全闭帧在交界处连着占两段~
    var seg = Math.floor(lipClamp(u, 0, 1) * total);
    if (seg < 0) { seg = 0; }
    if (seg >= total) { seg = total - 1; }
    // 前 n 段正放到全闭，后 n 段按相反顺序回到第 0 帧~
    return seg < n ? seg : (total - 1 - seg);
}

// 按眨眼进度取素材：
// - 有显式指定的闭眼帧序列时，整段眨眼先正放再倒放（单帧时整段都是它，不重复播）；
// - 老推断方案没有 frames，就沿用 睁 → 半闭 → 闭 → 半闭 → 睁 的三段节奏~
function lipEyeItemForPhase(op, u) {
    if (u < 0) { return op.open; }
    var frames = op.frames;
    if (Array.isArray(frames) && frames.length) {
        // 多帧按 正放→倒放 的节奏播，第一帧和最后一帧之间来回过渡，全闭帧落在整段的正中间~
        var idx = lipEyeFrameIndexForPhase(u, frames.length);
        return frames[idx];
    }
    if (u < 0.30) { return op.half || op.closed; }
    if (u < 0.70) { return op.closed; }
    return op.half || op.closed;
}

// 计算“说话浮动”的竖直偏移（画布像素，负值向上）
// 幅度随张嘴程度变化：没有音量时不浮动，有音量时按正弦上下起伏
function lipBobOffsetPx(timeSec, openness) {
    if (!lipState.bobEnabled) { return 0; }
    var v = lipClamp(openness, 0, 1);
    if (v <= 0.01) { return 0; }
    var amp = lipState.bobAmp / 100 * canvasSizeY * 0.03; // 100% 约为画布高度的 3%
    var phase = (timeSec || 0) * lipState.bobFreq * Math.PI * 2;
    return -Math.sin(phase) * amp * (0.35 + 0.65 * v);
}

// ---------- 片段衔接：挤压—回弹 ----------
// 只在前一段结尾和后一段开头首尾相接的地方生效：
// 交接前逐渐竖直压扁（挤压），交接后按阻尼弹簧恢复，略微过冲再稳住
// 返回“竖直压扁比例”（0=不压，正数=压扁，负数=回弹时拉长），不在过渡中就返回 null
function lipJunctionSquash(timeSec) {
    // 内部交接点和整段音频的首尾各算一次，取绝对值更大的那个，避免两段效果叠加
    var inner = lipInnerJunctionSquash(timeSec);
    var edge = lipTrackEdgeSquash(timeSec);
    if (inner === null || edge === null) { return inner === null ? edge : inner; }
    return Math.abs(edge) > Math.abs(inner) ? edge : inner;
}

// 整段音频的首尾衔接：开头回弹 / 末尾挤压
// 参数分别取第一个区间的开头、最后一个区间的末尾，导出多段视频拼接时接缝能对上
function lipTrackEdgeSquash(timeSec) {
    var dur = lipState.duration || 0;
    if (!(dur > 0)) { return null; }
    var res = null;
    var first = lipFirstRegion();
    var last = lipLastRegion();
    // 开头回弹：和“交接后回弹”用同一条阻尼余弦曲线
    if (first) {
        var s = lipRegionTrans(first, "start");
        var Dr = s.dur;
        var ampR = s.amp / 100 * 0.22;
        if (s.on && Dr > 0 && ampR > 0 && timeSec >= 0 && timeSec <= Dr) {
            var u = timeSec / Dr;
            var decayR = 5.4 - 3.0 * (s.amp / 100);
            res = ampR * Math.exp(-decayR * u) * Math.cos(Math.PI * 2 * u);
        }
    }
    // 末尾挤压：和“交接前挤压”用同一条二次曲线
    if (last) {
        var e = lipRegionTrans(last, "end");
        var Ds = e.dur;
        var ampS = e.amp / 100 * 0.22;
        if (e.on && Ds > 0 && ampS > 0 && timeSec >= dur - Ds && timeSec <= dur) {
            var x = lipClamp((timeSec - (dur - Ds)) / Ds, 0, 1);
            var v = ampS * x * x;
            if (res === null || Math.abs(v) > Math.abs(res)) { res = v; }
        }
    }
    return res;
}

// 相邻区间交接处的挤压—回弹：左侧区间的末尾挤压 + 右侧区间的开头回弹
// 两侧参数分别取各自区间里保存的值，互不影响
function lipInnerJunctionSquash(timeSec) {
    var rs = lipState.regions;
    if (rs.length < 2) { return null; }
    var T = null;
    var hit = null;
    for (var i = 1; i < rs.length; i++) {
        var a = rs[i - 1];
        var b = rs[i];
        var joint = b.start;
        var e = lipRegionTrans(a, "end");
        var s = lipRegionTrans(b, "start");
        var Ds = e.on ? e.dur : 0;
        var Dr = s.on ? s.dur : 0;
        if (!(Ds > 0) && !(Dr > 0)) { continue; }
        if (timeSec < joint - Ds || timeSec > joint + Dr) { continue; }
        if (T === null || Math.abs(timeSec - joint) < Math.abs(timeSec - T)) {
            T = joint;
            hit = { e: e, s: s, Ds: Ds, Dr: Dr };
        }
    }
    if (!hit) { return null; }
    var ampS = hit.e.on ? (hit.e.amp / 100 * 0.22) : 0;
    if (timeSec < T) {
        // 挤压段：越接近交接点压得越明显（二次曲线，起手轻、收尾重）
        if (!(hit.Ds > 0) || !(ampS > 0)) { return 0; }
        var x = lipClamp((timeSec - (T - hit.Ds)) / hit.Ds, 0, 1);
        return ampS * x * x;
    }
    // 回弹段：阻尼余弦，先回到原样再略微过冲，最后稳住
    var ampR = hit.s.amp / 100 * 0.22;
    if (!(hit.Dr > 0) || !(ampR > 0)) { return 0; }
    var u = (timeSec - T) / hit.Dr;
    var decay = 5.4 - 3.0 * (hit.s.amp / 100); // 回弹幅度越大，衰减越慢、过冲越明显
    // 两侧幅度可能不同：补一条同样衰减的差值，保证交接点处不跳变
    return ampR * Math.exp(-decay * u) * Math.cos(Math.PI * 2 * u)
        + (ampS - ampR) * Math.exp(-decay * u);
}

// 人物整体的缩放锚点（脚底中心）：各图层一起缩放，相对位置不变
// 用当前立绘的图层算一个稳定包围盒，避免不同片段姿势不同导致过渡中锚点跳动
function lipCharacterAnchor(drawOps) {
    var ops = (lipState.ops && lipState.ops.length) ? lipState.ops : (drawOps || []);
    var minX = Infinity, maxX = -Infinity, bottom = -Infinity;
    for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (op.type === "mouth") {
            for (var k = 0; k < lipState.mouthFrames.length; k++) {
                var f = lipState.mouthFrames[k];
                if (f.x < minX) { minX = f.x; }
                if (f.x + f.width > maxX) { maxX = f.x + f.width; }
                if (f.y + f.height > bottom) { bottom = f.y + f.height; }
            }
            continue;
        }
        if (op.type === "eye") {
            // 眨眼槽位按“睁眼（没有就取第一张闭眼帧）”的坐标算，几张素材坐标基本一致
            var eRef = op.open || (Array.isArray(op.frames) && op.frames.length ? op.frames[0] : op.closed);
            if (eRef) {
                if (eRef.x < minX) { minX = eRef.x; }
                if (eRef.x + eRef.width > maxX) { maxX = eRef.x + eRef.width; }
                if (eRef.y + eRef.height > bottom) { bottom = eRef.y + eRef.height; }
            }
            continue;
        }
        if (op.type === "eyeMulti") {
            // 多组眼睛槽位：按睁眼那张的坐标算（没有睁眼就取槽位里第一张闭眼帧）~
            var mPlan = op._plan;
            var mGroup = mPlan && mPlan.groups ? mPlan.groups[op.group] : null;
            var mOpenIdxs = mGroup ? (mGroup.openIdxs || []) : [];
            var mItems = op.items || [];
            var mRef = null;
            for (var mr = 0; mr < mItems.length; mr++) {
                if (mOpenIdxs.indexOf(mItems[mr]._idx) >= 0) { mRef = mItems[mr]; break; }
            }
            if (!mRef && mItems.length) { mRef = mItems[0]; }
            if (mRef) {
                if (mRef.x < minX) { minX = mRef.x; }
                if (mRef.x + mRef.width > maxX) { maxX = mRef.x + mRef.width; }
                if (mRef.y + mRef.height > bottom) { bottom = mRef.y + mRef.height; }
            }
            continue;
        }
        if (op.x < minX) { minX = op.x; }
        if (op.x + op.width > maxX) { maxX = op.x + op.width; }
        if (op.y + op.height > bottom) { bottom = op.y + op.height; }
    }
    if (!isFinite(minX) || !isFinite(bottom)) {
        return { cx: canvasSizeX / 2, bottom: canvasSizeY };
    }
    return { cx: (minX + maxX) / 2, bottom: bottom };
}

// 把当前立绘画到指定画布上（预览、GIF、录像共用）
// openness: 0~1 张嘴程度；bgColor: 为 null 时保持透明背景；timeSec: 音频时间（用于浮动动画）
function lipDrawScene(ctx, w, h, openness, bgColor, timeSec) {
    if (!ctx) { return; }
    var sx = w / canvasSizeX;
    var sy = h / canvasSizeY;
    // 整体上下浮动：所有图层一起偏移，保持人物内部相对位置不变
    // （区间样式里也保留浮动，只把立绘姿势/嘴型固定住）
    var bobY = lipBobOffsetPx(timeSec, openness) * sy;
    // 播放位置落在区间内就画区间快照；区间还没抓取样式（默认空区间）时沿用当前勾选
    var region = lipFindRegion(timeSec || 0);
    var ops = (region && region.ops && region.ops.length) ? region.ops : lipState.ops;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (bgColor) {
        ctx.fillStyle = bgColor;
        ctx.fillRect(0, 0, w, h);
    }
    // 片段衔接的挤压—回弹：以脚底中心为锚点整体缩放，
    // 和上下浮动叠加（浮动只提供竖直位移，不参与缩放）
    var squash = lipJunctionSquash(timeSec || 0);
    ctx.save();
    if (squash) {
        var anchor = lipCharacterAnchor(ops);
        var scaleY = 1 - squash;
        var scaleX = 1 + squash * 0.5; // 轻微横向补偿，看起来像“挤压”而不是单纯缩放
        ctx.translate(anchor.cx * sx, anchor.bottom * sy + bobY);
        ctx.scale(scaleX, scaleY);
        ctx.translate(-anchor.cx * sx, -anchor.bottom * sy);
    }
    else {
        ctx.translate(0, bobY);
    }
    for (var i = 0; i < ops.length; i++) {
        var op = ops[i];
        if (op.type === "mouth") {
            var frame = lipPickMouthFrame(openness, lipVowelAt(timeSec || 0), region);
            if (!frame) { continue; }
            var mImg = lipImgCache[frame.img];
            if (!mImg) { continue; }
            ctx.drawImage(mImg, frame.x * sx, frame.y * sy, frame.width * sx, frame.height * sy);
        }
        else if (op.type === "eye") {
            // 眨眼：同一时刻只画一张（睁 / 半闭 / 闭合），位置与变换沿用素材自己的参数
            var eyeIt = lipEyeItemForPhase(op, lipBlinkPhaseAt(timeSec || 0));
            if (!eyeIt || !eyeIt.img) { continue; }
            var eImg = lipImgCache[eyeIt.img];
            if (!eImg) { continue; }
            lipDrawOpImage(ctx, eyeIt, eImg, sx, sy);
        }
        else if (op.type === "eyeMulti") {
            // 多眼睛分组：睁眼画原来的勾选，闭眼按互斥计划查表画（其它组的睁眼元素自动消失）~
            var mp = op._plan;
            if (!mp || !mp.frames || !mp.frames.length) { continue; }
            var mpPhase = lipBlinkPhaseAt(timeSec || 0);
            var mpState = null;
            if (mpPhase >= 0 && !lipPlanBlockedReason(mp)) {
                var mpIdx = lipEyeFrameIndexForPhase(mpPhase, mp.frames.length);
                mpState = mp.states[mpIdx] || null;
            }
            var mpGroup = mp.groups[op.group] || { openIdxs: [] };
            var showIdxs = mpState ? (mpState[op.group] || []) : (mpGroup.openIdxs || []);
            if (!showIdxs.length) { continue; }
            var mpItems = op.items || [];
            for (var mpi = 0; mpi < mpItems.length; mpi++) {
                var mpIt = mpItems[mpi];
                if (!mpIt || !mpIt.img) { continue; }
                if (showIdxs.indexOf(mpIt._idx) < 0) { continue; }
                var mpImg = lipImgCache[mpIt.img];
                if (!mpImg) { continue; }
                lipDrawOpImage(ctx, mpIt, mpImg, sx, sy);
            }
        }
        else {
            var img = lipImgCache[op.img];
            if (!img) { continue; }
            lipDrawOpImage(ctx, op, img, sx, sy);
        }
    }
    ctx.restore();
}

// 按图层参数画一张图：透明度 / 旋转 / 水平翻转都跟着素材走
// （立绘调整、自定义 PSD 里给眼睛做过翻转或透明度时，眨眼不能跳回未变换状态）
function lipDrawOpImage(ctx, it, img, sx, sy) {
    // 元素透明度：旧片段快照里没有 opacity 字段，按完全不透明处理~
    var alpha = (typeof it.opacity === "number" && isFinite(it.opacity))
        ? Math.max(0, Math.min(1, it.opacity)) : 1;
    // 旋转和水平翻转：旧片段快照里没有这两个字段，按原样画~
    var rot = (typeof it.rotation === "number" && isFinite(it.rotation)) ? it.rotation : 0;
    var flipX = !!it.flipX;
    if (rot || flipX) {
        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate((it.x + it.width / 2) * sx, (it.y + it.height / 2) * sy);
        if (rot) { ctx.rotate(rot * Math.PI / 180); }
        if (flipX) { ctx.scale(-1, 1); }
        ctx.drawImage(img, -it.width * sx / 2, -it.height * sy / 2, it.width * sx, it.height * sy);
        ctx.restore();
    } else {
        ctx.globalAlpha = alpha;
        ctx.drawImage(img, it.x * sx, it.y * sy, it.width * sx, it.height * sy);
        ctx.globalAlpha = 1;
    }
}


// 预览画布：内部按比例缩小（最长边约 540），逐帧重绘不卡
function lipDrawPreviewNow(instant) {
    var cv = document.getElementById("lipPreviewCanvas");
    if (!cv || !canvasSizeX) { return; }
    var scale = Math.min(1, 540 / canvasSizeX);
    var w = Math.max(2, Math.round(canvasSizeX * scale));
    var h = Math.max(2, Math.round(canvasSizeY * scale));
    if (cv.width !== w || cv.height !== h) {
        cv.width = w;
        cv.height = h;
    }
    var audio = lipGetAudioEl();
    var t = (audio && audio.currentTime) || 0;
    if (instant && lipState.envelope) {
        lipState.smooth = lipOpennessAt(t);
    }
    lipDrawScene(cv.getContext("2d"), w, h, lipState.smooth, null, t);
}

// ============================================================
// 三·五、区间样式
// 区间是一段“除嘴部以外的立绘样式”：进入区间时按这份样式显示，嘴部仍跟音频自动切换。
// 默认只有一个区间，直接铺满整条播放轨道；用「裁切」在播放指针处一分为二。
// 区间始终首尾相接铺满整条轨道，不重叠也不留空；播放进入某条区间会自动选中它，
// 之后用户直接改立绘勾选就会自动保存到这条区间上。
// ============================================================

// 当前时间落在第几个区间（分区铺满整条轨道，找不到时退回最后一个）
function lipFindRegionIndex(t) {
    for (var i = 0; i < lipState.regions.length; i++) {
        var r = lipState.regions[i];
        if (t >= r.start && t < r.end) { return i; }
    }
    return lipState.regions.length ? lipState.regions.length - 1 : -1;
}

// 当前时间命中的区间
function lipFindRegion(t) {
    var idx = lipFindRegionIndex(t);
    return idx >= 0 ? lipState.regions[idx] : null;
}

// 片段衔接参数：每个区间各存一份，分别作用在该区间的开头和末尾
// start = 开头回弹，end = 末尾挤压；dur 单位秒，amp 为 0~100
function lipDefaultTrans(kind) {
    return (kind === "start")
        ? { on: false, dur: 0.40, amp: 50 }
        : { on: false, dur: 0.15, amp: 50 };
}

// 取区间的衔接参数（旧数据没有这个字段时补一份默认值）
function lipRegionTrans(region, kind) {
    if (!region) { return lipDefaultTrans(kind); }
    var key = (kind === "start") ? "transStart" : "transEnd";
    if (!region[key]) { region[key] = lipDefaultTrans(kind); }
    return region[key];
}

// 复制一份衔接参数（裁切出新区间时用，避免两个区间共用同一个对象）
function lipCopyTrans(t) {
    return { on: !!t.on, dur: t.dur, amp: t.amp };
}

// 第一个 / 最后一个区间：主面板的“开头回弹”“末尾挤压”绑定在它们身上
function lipFirstRegion() {
    return lipState.regions.length ? lipState.regions[0] : null;
}

function lipLastRegion() {
    return lipState.regions.length ? lipState.regions[lipState.regions.length - 1] : null;
}

function lipFindRegionById(id) {
    for (var i = 0; i < lipState.regions.length; i++) {
        if (lipState.regions[i].id === id) { return lipState.regions[i]; }
    }
    return null;
}

// 抓取当前立绘样式：按 render() 的图层顺序把选中项固化成图片指令。
// 嘴部不固化：只留一个“嘴部槽位”，区间内继续用当前勾选的口型跟音频自动切换。
function lipCaptureRegionOps() {
    var mouthSet = lipGetMouthLists();
    // 眨眼素材按“抓取这一刻的勾选”算，所以每个区间带着自己那几套睁眼/半闭/闭眼
    var eyeSwaps = lipFindEyeSwaps();
    var eyePlan = lipBuildMultiEyePlan();
    var planGroupByList = [];
    if (eyePlan) {
        for (var pg = 0; pg < eyePlan.groups.length; pg++) { planGroupByList.push(eyePlan.groups[pg].list); }
    }
    var ops = [];
    for (var li = allRowLists.length - 1; li >= 0; li--) {
        var list = allRowLists[li];
        if (!list || !list.items) { continue; }
        if (mouthSet.indexOf(list) >= 0) {
            if (list === lipState.mouthList) { ops.push({ type: "mouth" }); }
            continue;
        }
        var planGroupIdx = planGroupByList.indexOf(list);
        if (planGroupIdx >= 0) {
            var planOp = lipMultiEyeOp(eyePlan, planGroupIdx);
            if (planOp) { ops.push(planOp); }
            continue;
        }
        var eyeSwapForList = null;
        for (var es = 0; es < eyeSwaps.length; es++) {
            if (eyeSwaps[es].list === list && !eyeSwaps[es].multi) { eyeSwapForList = eyeSwaps[es]; break; }
        }
        if (eyeSwapForList) {
            var eyeOp = lipEyeSlotOp(eyeSwapForList);
            if (eyeOp) { ops.push(eyeOp); }
            continue;
        }
        for (var j = 0; j < list.items.length; j++) {
            var item = list.items[j];
            if (!item.isSelected) { continue; }
            ops.push({
                type: "img",
                img: item.img,
                x: item.x,
                y: item.y,
                width: item.width,
                height: item.height,
                opacity: item.opacity,
                rotation: item.rotation,
                flipX: item.flipX
            });
        }
    }
    return ops;
}

// 预加载区间快照里的图片，加载完重画预览（嘴部槽位不是图片，跳过）
function lipPreloadRegion(region) {
    var jobs = [];
    for (var i = 0; i < region.ops.length; i++) {
        var op = region.ops[i];
        if (op.type === "img" && op.img) { jobs.push(lipLoadImage(op.img)); }
    }
    lipPreloadEyeOps(region.ops, jobs);
    Promise.all(jobs).then(function () {
        lipDrawPreviewNow(true);
    });
}

// 所有区间快照的图片是否都已加载（导出前检查，避免缺图层）
function lipRegionsReady() {
    for (var i = 0; i < lipState.regions.length; i++) {
        var ops = lipState.regions[i].ops;
        for (var j = 0; j < ops.length; j++) {
            var op = ops[j];
            if (op.type === "eye") {
                // 眨眼槽位用到的几张（含显式多帧序列）也要加载完，否则导出中途会闪
                var parts = [op.open, op.half, op.closed];
                if (Array.isArray(op.frames)) {
                    for (var fi = 0; fi < op.frames.length; fi++) { parts.push(op.frames[fi]); }
                }
                for (var k = 0; k < parts.length; k++) {
                    if (parts[k] && parts[k].img && !lipImgCache[parts[k].img]) { return false; }
                }
                continue;
            }
            if (op.type === "eyeMulti") {
                // 多组互斥槽位里所有可能画到的睁眼 / 闭眼帧都加载好再导出~
                var mItems = op.items || [];
                for (var mk = 0; mk < mItems.length; mk++) {
                    if (mItems[mk] && mItems[mk].img && !lipImgCache[mItems[mk].img]) { return false; }
                }
                continue;
            }
            if (op.type !== "img" || !op.img) { continue; }
            if (!lipImgCache[op.img]) { return false; }
        }
    }
    return true;
}

// 当前音频时间（秒）
function lipCurrentTime() {
    var audio = lipGetAudioEl();
    return (audio && audio.currentTime) || 0;
}

// 时间轴色块上显示的编号和时长
function lipRegionLabel(region) {
    var idx = lipState.regions.indexOf(region) + 1;
    return lipTd("区间 " + idx + " · " + (region.end - region.start).toFixed(1) + "s");
}

// 建立默认区间：从 0 铺满整个播放轨道。
// capture 为 true 时顺手抓一份当前立绘样式；false 时先留空，画面沿用当前勾选（换立绘用）
function lipEnsureFullRegion(capture) {
    var dur = lipState.duration || 0;
    if (!(dur > 0)) { return null; }
    if (lipState.regions.length) { return lipState.regions[0]; }
    var region = {
        id: ++lipState.regionSeed,
        start: 0,
        end: dur,
        actor: nowActor,
        actorKey: nowActorKey, //预设码用的人物 id
        mouthPicks: presetMouthPicksFromSelection(), //预设码里额外记录嘴部 index
        ops: (capture === true) ? lipCaptureRegionOps() : [],
        transStart: lipDefaultTrans("start"), // 开头回弹（回弹时长/幅度）
        transEnd: lipDefaultTrans("end")      // 末尾挤压（挤压时长/幅度）
    };
    lipState.regions.push(region);
    lipState.selectedRegionId = region.id;
    lipPreloadRegion(region);
    return region;
}

// 「裁切」：以播放指针为界，把当前区间一分为二；右侧区间沿用当前区间的样式
function lipCutRegion() {
    var dur = lipState.duration || 0;
    if (!(dur > 0)) { tip("请先选择音频"); return; }
    // 正在等待确认分界位置时先放弃那次调整，避免状态互相干扰
    if (lipRegionMove) {
        lipRegionMove = null;
        lipSetRegionMoveUi(false);
    }
    var t = lipCurrentTime();
    var idx = lipFindRegionIndex(t);
    if (idx < 0) { tip("请先选择音频"); return; }
    var region = lipState.regions[idx];
    // 裁切点四舍五入到 0.1 秒；太靠近两端会切出几乎为 0 的区间，这里直接拦下
    var cut = Math.round(t * 10) / 10;
    if (cut - region.start < 0.1 || region.end - cut < 0.1) {
        tip("播放指针太靠近区间边缘，换个位置再裁切", 2000, "#ff6b6b");
        return;
    }
    var right = {
        id: ++lipState.regionSeed,
        start: cut,
        end: region.end,
        actor: region.actor,
        actorKey: region.actorKey,
        mouthPicks: (region.mouthPicks || []).slice(),
        ops: (region.ops || []).slice(),
        // 新区间沿用原区间的衔接参数，但各存一份，后续改动互不影响
        transStart: lipCopyTrans(lipRegionTrans(region, "start")),
        transEnd: lipCopyTrans(lipRegionTrans(region, "end"))
    };
    region.end = cut;
    lipState.regions.splice(idx + 1, 0, right);
    lipState.selectedRegionId = right.id;
    lipState.uiRegionId = null; // 允许把素材勾选切到右侧区间
    lipPreloadRegion(right);
    lipRenderRegions();
    lipUpdateRegionHint(t, true);
    lipDrawPreviewNow(true);
    tip("已在 " + cut.toFixed(1) + " 秒处裁切");
}

// ---------- 区间分界面板：只管裁切位置，不管区间本体 ----------
// 分界按钮位于两个区间中间，点它才弹面板：删除一侧区间 / 更改分界位置
var lipJointPanelIndex = -1;     // 面板对应的分界：右侧区间在 regions 里的下标
var lipRegionPanelOpen = false;  // 面板是否打开（避免关闭动画重复触发）
var lipRegionPanelHideTimer = 0; // 关闭动画定时器
var lipRegionMove = null;        // 待确认的分界调整：{leftId, rightId}

// ---------- 播放进度条（兼区间时间轴） & 区间选中 ----------
// 播放进度条和区间时间轴合并成一个控件：区间色块直接画在拖动条上，
// 红色播放头就是拖动位置；轻点/拖动色块都会把播放指针定位到该位置，并自动选中命中的区间。
// 区间用「裁切」按钮分隔，删除区间和更改分界位置都在分界面板里完成。

// 定位播放头：跳音频、刷新平滑值和进度
function lipSeekTo(t) {
    var dur = lipState.duration || 0;
    if (!dur) { return; }
    t = lipClamp(t, 0, dur);
    var audio = lipGetAudioEl();
    if (audio) { try { audio.currentTime = t; } catch (e) { } }
    lipState.smooth = lipState.envelope ? lipOpennessAt(t) : 0;
    lipDrawPreviewNow(true);
    lipUpdateProgress(t);
}

// ---------- 播放时间文本：点击变输入框，回车跳转 ----------
// 编辑时隐藏文本、显示输入框；播放中的实时刷新只写被隐藏的文本，不会打断输入
var lipTimeEditing = false;

// 宽容解析时间：支持秒数 "12.5"、分:秒 "0:12.5"（也接受全角冒号），解析失败返回 NaN
function lipParseTimeInput(raw) {
    var s = String(raw == null ? "" : raw).trim().replace(/：/g, ":");
    if (!s) { return NaN; }
    var parts = s.split(":");
    if (parts.length > 2) { return NaN; } // 最多认到 分:秒
    var total = 0;
    for (var i = 0; i < parts.length; i++) {
        var p = parts[i].trim();
        if (!/^(\d+(\.\d*)?|\.\d+)$/.test(p)) { return NaN; }
        total = total * 60 + parseFloat(p);
    }
    return total;
}

// 点击时间文本：进入编辑，预填当前播放时间（秒），方便直接改数字
function lipBeginTimeEdit() {
    if (lipTimeEditing) { return; }
    if (!(lipState.duration || lipGetAudioEl().duration || 0)) { return; } // 没音频就没有可跳的位置
    var text = document.getElementById("text_lipTime");
    var input = document.getElementById("input_lipTimeJump");
    if (!text || !input) { return; }
    lipTimeEditing = true;
    input.value = lipCurrentTime().toFixed(1);
    text.style.display = "none";
    input.style.display = "inline-block";
    // 手机上键盘弹起时把输入框挪进可视区，避免被挡住
    try { input.scrollIntoView({ block: "nearest" }); } catch (e) { }
    try { input.focus(); input.select(); } catch (e) { }
}

// 退出编辑：恢复实时文本显示（不改变播放位置）
function lipEndTimeEdit() {
    if (!lipTimeEditing) { return; }
    lipTimeEditing = false;
    var text = document.getElementById("text_lipTime");
    var input = document.getElementById("input_lipTimeJump");
    if (input) { input.style.display = "none"; input.blur(); }
    if (text) { text.style.display = ""; }
    lipUpdateProgress(lipCurrentTime()); // 立刻刷新成当前时间，和拖动条/播放头一致
}

// 回车提交：合法就跳转；格式不对或超出范围就回到原值（保持原播放位置）
function lipCommitTimeEdit() {
    if (!lipTimeEditing) { return; }
    var input = document.getElementById("input_lipTimeJump");
    var dur = lipState.duration || lipGetAudioEl().duration || 0;
    var t = lipParseTimeInput(input ? input.value : "");
    var ok = dur > 0 && isFinite(t) && t >= 0 && t <= dur;
    lipEndTimeEdit(); // 先恢复文本显示
    if (ok) { lipSeekTo(t); }
}

// 只同步选中态，不重建 DOM（播放中每帧也能放心调用）
function lipApplySelection() {
    var sel = lipState.selectedRegionId;
    var bar = document.getElementById("lipRegionTimeline");
    if (bar) {
        var blocks = bar.querySelectorAll(".lipRegionBlock");
        for (var i = 0; i < blocks.length; i++) {
            if (Number(blocks[i].getAttribute("data-region-id")) === sel) { blocks[i].classList.add("selected"); }
            else { blocks[i].classList.remove("selected"); }
        }
    }
    lipSyncPanelToRegion(sel); // 选中/切换区间时，素材面板的勾选回填成该区间的样式
}

// 把选中片段的样式回填到素材面板勾选状态（点色块/播放进入片段都走这里）。
// 只回填一次：同一片段重复刷新时不覆盖用户正在做的修改。
// 回填改变了勾选签名，这里顺手同步 selectionSig，避免紧接着的 render()
// 把这次回填当成“用户改了素材”而触发自动保存、污染片段样式。
function lipSyncPanelToRegion(id) {
    if (id === lipState.uiRegionId) { return; }
    lipState.uiRegionId = id;
    var region = lipFindRegionById(id);
    if (!region) { return; }
    lipApplyRegionToSelection(region);
    lipState.selectionSig = lipSelectionSignature();
    lipRefreshStatic(); // 让静态绘制指令、预览和面板勾选保持一致
}

// 打开分界面板（点时间轴上两个区间中间的按钮）
function lipOpenJointPanel(index) {
    if (index <= 0 || index >= lipState.regions.length) { return; }
    if (lipRegionPanelHideTimer) {
        clearTimeout(lipRegionPanelHideTimer);
        lipRegionPanelHideTimer = 0;
    }
    lipJointPanelIndex = index;
    lipRegionPanelOpen = true;
    lipShowRegionChoiceStage(); // 每次都从“选择操作”这一步开始
    var box = document.getElementById("dialogView_region");
    var bg = document.getElementById("dialogView_region_backGround");
    if (!box || !bg) { return; }
    box.style.display = "flex";
    bg.style.display = "block";
    box.style.animation = "showDialog 0.3s forwards ease";
    bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
}

// 关闭分界面板（点遮罩、取消或操作完成后）
function lipHideRegionPanel() {
    lipJointPanelIndex = -1;
    if (!lipRegionPanelOpen) { return; }
    lipRegionPanelOpen = false;
    var box = document.getElementById("dialogView_region");
    var bg = document.getElementById("dialogView_region_backGround");
    if (!box || !bg) { return; }
    box.style.animation = "hideDialog 0.3s forwards ease";
    bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
    if (lipRegionPanelHideTimer) { clearTimeout(lipRegionPanelHideTimer); }
    lipRegionPanelHideTimer = setTimeout(function () {
        lipRegionPanelHideTimer = 0;
        box.style.display = "none";
        bg.style.display = "none";
    }, 300);
}

// 第一阶段：选择「删除区间」还是「更改区间位置」
function lipShowRegionChoiceStage() {
    var idx = lipJointPanelIndex;
    if (idx <= 0 || idx >= lipState.regions.length) { return; }
    var right = lipState.regions[idx];
    var title = document.getElementById("dialogView_region_title");
    if (title) { title.innerHTML = lipTd("区间分界"); }
    var timeEl = document.getElementById("dialogView_region_time");
    if (timeEl) {
        timeEl.innerHTML = lipTd("分界位置 " + right.start.toFixed(1) + "s（区间 "
            + idx + " / 区间 " + (idx + 1) + "）");
    }
    var choice = document.getElementById("lipRegionPanelChoice");
    var keep = document.getElementById("lipRegionPanelKeep");
    if (choice) { choice.style.display = ""; }
    if (keep) { keep.style.display = "none"; }
    lipSyncJointTransUi(); // 面板里的衔接参数来自两侧区间，打开时同步一次
}

// 第二阶段：选择要保留的区间，列出分界两侧区间的立绘样式缩略图，让用户点选保留哪一侧
function lipShowRegionDeleteStage() {
    var idx = lipJointPanelIndex;
    if (idx <= 0 || idx >= lipState.regions.length) { return; }
    if (lipState.regions.length <= 1) {
        tip("至少要保留一个区间", 2000, "#ff6b6b");
        return;
    }
    var left = lipState.regions[idx - 1];
    var right = lipState.regions[idx];
    var title = document.getElementById("dialogView_region_title");
    if (title) { title.innerHTML = "选择要保留的区间"; }
    var timeEl = document.getElementById("dialogView_region_time");
    if (timeEl) { timeEl.innerHTML = "点选要保留的那一侧，另一侧的时间会合并进来"; }
    var lt = document.getElementById("text_lipRegionKeepLeft");
    var rt = document.getElementById("text_lipRegionKeepRight");
    if (lt) { lt.innerHTML = lipTd("区间 " + idx + " · " + (left.end - left.start).toFixed(1) + "s"); }
    if (rt) { rt.innerHTML = lipTd("区间 " + (idx + 1) + " · " + (right.end - right.start).toFixed(1) + "s"); }
    var choice = document.getElementById("lipRegionPanelChoice");
    var keep = document.getElementById("lipRegionPanelKeep");
    if (choice) { choice.style.display = "none"; }
    if (keep) { keep.style.display = ""; }
    // 画两侧区间的样式缩略图
    var canvases = document.querySelectorAll("#lipRegionPanelKeep .lipRegionKeepCanvas");
    lipDrawRegionThumb(canvases[0], left);
    lipDrawRegionThumb(canvases[1], right);
}

// 把某个区间的立绘样式画到小画布上（图层加载完后再补画一次）
function lipDrawRegionThumb(canvas, region) {
    if (!canvas || !region) { return; }
    var jobs = [];
    for (var i = 0; i < (region.ops || []).length; i++) {
        if (region.ops[i].type === "img" && region.ops[i].img) {
            jobs.push(lipLoadImage(region.ops[i].img));
        }
    }
    // 眼睛槽位的素材也要加载，否则缩略图上没有眼睛
    lipPreloadEyeOps(region.ops || [], jobs);
    lipPaintRegionThumb(canvas, region);
    if (jobs.length) {
        Promise.all(jobs).then(function () { lipPaintRegionThumb(canvas, region); });
    }
}

// 缩略图按立绘比例绘制，避免被拉伸
function lipPaintRegionThumb(canvas, region) {
    if (!canvas || !region || !canvasSizeX) { return; }
    var w = canvas.clientWidth || 96;
    var h = Math.max(2, Math.round(w * canvasSizeY / canvasSizeX));
    if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
    }
    var mid = (region.start + region.end) / 2; // 取区间中点，避开分界处的衔接动画
    lipDrawScene(canvas.getContext("2d"), w, h, 0, null, mid);
}

// 删除区间：保留用户选中的那一侧样式，另一侧区间的时间合并过来
function lipDeleteRegionKeep(side) {
    var idx = lipJointPanelIndex;
    if (idx <= 0 || idx >= lipState.regions.length) { return; }
    var left = lipState.regions[idx - 1];
    var right = lipState.regions[idx];
    var keep = (side === "right") ? right : left;
    var drop = (side === "right") ? left : right;
    // 合并后的时间范围交给保留的区间
    keep.start = Math.min(left.start, right.start);
    keep.end = Math.max(left.end, right.end);
    lipState.regions.splice(lipState.regions.indexOf(drop), 1);
    lipState.selectedRegionId = keep.id;
    lipState.uiRegionId = null; // 允许把素材勾选回填成保留区间的样式
    lipSortRegions(); // 按先后重新编号
    lipHideRegionPanel();
    lipRenderRegions();
    lipUpdateRegionHint(lipCurrentTime(), true);
    lipDrawPreviewNow(true);
    tip("已删除区间，保留所选样式");
}

// 更改区间位置：关掉面板，等用户把播放指针移到新位置后点「确定」
function lipStartRegionMove() {
    var idx = lipJointPanelIndex;
    if (idx <= 0 || idx >= lipState.regions.length) { return; }
    lipRegionMove = {
        leftId: lipState.regions[idx - 1].id,
        rightId: lipState.regions[idx].id
    };
    lipHideRegionPanel();
    lipSetRegionMoveUi(true);
    lipUpdateRegionHint(lipCurrentTime(), true);
    tip("请把播放指针移到新的分界位置，再点「确定」", 3000);
}

// 显隐「确定 / 取消」按钮（更改区间位置时用）
function lipSetRegionMoveUi(show) {
    var ok = document.getElementById("button_lipRegionMoveOk");
    var cancel = document.getElementById("button_lipRegionMoveCancel");
    if (ok) { ok.style.display = show ? "" : "none"; }
    if (cancel) { cancel.style.display = show ? "" : "none"; }
}

// 应用分界位置：把两个区间的分界移到当前播放指针处
function lipApplyRegionMove() {
    if (!lipRegionMove) { return; }
    var left = lipFindRegionById(lipRegionMove.leftId);
    var right = lipFindRegionById(lipRegionMove.rightId);
    var idx = left ? lipState.regions.indexOf(left) : -1;
    // 区间被删掉或被改过，就放弃这次调整
    if (!left || !right || lipState.regions[idx + 1] !== right) {
        lipCancelRegionMove();
        return;
    }
    var minT = left.start + 0.1;
    var maxT = right.end - 0.1;
    if (!((lipState.duration || 0) > 0) || maxT <= minT) {
        lipCancelRegionMove();
        return;
    }
    var raw = lipCurrentTime();
    var t = Math.round(lipClamp(raw, minT, maxT) * 10) / 10;
    t = lipClamp(t, minT, maxT);
    left.end = t;
    right.start = t;
    lipRegionMove = null;
    lipSetRegionMoveUi(false);
    lipSortRegions(); // 按先后重新编号
    lipRenderRegions();
    lipUpdateRegionHint(lipCurrentTime(), true);
    lipDrawPreviewNow(true);
    // 指针跑到相邻区间之外时会被夹回来，这里提示一下实际生效的位置
    if (Math.abs(raw - t) > 0.05) {
        tip("分界已移到 " + t.toFixed(1) + " 秒（限制在相邻区间范围内）");
    }
    else {
        tip("分界已移到 " + t.toFixed(1) + " 秒");
    }
}

// 取消更改区间位置
function lipCancelRegionMove() {
    if (!lipRegionMove) { return; }
    lipRegionMove = null;
    lipSetRegionMoveUi(false);
    lipUpdateRegionHint(lipCurrentTime(), true);
    tip("已取消调整分界位置");
}

// 按开始时间重新排序：区间编号跟随数组顺序，相当于按先后重新编号
function lipSortRegions() {
    lipState.regions.sort(function (a, b) { return a.start - b.start; });
}

// 主面板首尾衔接控件同步：开头回弹→第一个区间开头，末尾挤压→最后一个区间末尾
function lipSyncEdgeTransUi() {
    lipSyncEdgeTransRow(lipFirstRegion(), "start", "HeadRebound");
    lipSyncEdgeTransRow(lipLastRegion(), "end", "TailSqueeze");
}

function lipSyncEdgeTransRow(region, kind, key) {
    var t = region ? lipRegionTrans(region, kind) : lipDefaultTrans(kind);
    var cb = document.getElementById("input_lip" + key);
    if (cb) { cb.checked = !!t.on; }
    lipSyncSwitchStyle("lip" + key, !!t.on);
    lipSyncTransSlider("input_lip" + key + "Dur", "text_lip" + key + "Dur", t.dur, true);
    lipSyncTransSlider("input_lip" + key + "Amp", "text_lip" + key + "Amp", t.amp, false);
}

// 分界面板的衔接控件同步：左侧区间末尾挤压 + 右侧区间开头回弹
function lipSyncJointTransUi() {
    var idx = lipJointPanelIndex;
    if (idx <= 0 || idx >= lipState.regions.length) { return; }
    var e = lipRegionTrans(lipState.regions[idx - 1], "end");
    var s = lipRegionTrans(lipState.regions[idx], "start");
    var on = !!(e.on && s.on);
    var cb = document.getElementById("input_lipTransition");
    if (cb) { cb.checked = on; }
    lipSyncSwitchStyle("lipTransition", on);
    lipSyncTransSlider("input_lipTransitionSqueezeDur", "text_lipTransitionSqueezeDur", e.dur, true);
    lipSyncTransSlider("input_lipTransitionSquash", "text_lipTransitionSquash", e.amp, false);
    lipSyncTransSlider("input_lipTransitionReboundDur", "text_lipTransitionReboundDur", s.dur, true);
    lipSyncTransSlider("input_lipTransitionRebound", "text_lipTransitionRebound", s.amp, false);
}

// 把当前分界的衔接参数套用到所有区间分界（首尾边缘的开头回弹 / 末尾挤压不受影响）
function lipApplyJointTransToAll() {
    var idx = lipJointPanelIndex;
    if (idx <= 0 || idx >= lipState.regions.length) { return; }
    var e = lipCopyTrans(lipRegionTrans(lipState.regions[idx - 1], "end"));
    var s = lipCopyTrans(lipRegionTrans(lipState.regions[idx], "start"));
    for (var i = 1; i < lipState.regions.length; i++) {
        lipState.regions[i - 1].transEnd = lipCopyTrans(e);
        lipState.regions[i].transStart = lipCopyTrans(s);
    }
    lipDrawPreviewNow(true);
    tip("已套用到全部 " + (lipState.regions.length - 1) + " 个区间分界");
}

// 滑条与右侧数值文本的通用同步（isDur 为 true 时按 0.01 秒换算）
function lipSyncTransSlider(inputId, textId, value, isDur) {
    var input = document.getElementById(inputId);
    if (input) { input.value = String(isDur ? Math.round(value * 100) : value); }
    var text = document.getElementById(textId);
    if (text) { text.innerHTML = isDur ? (value.toFixed(2) + "s") : (value + "%"); }
}

// 自动保存：把当前勾选的立绘样式写回当前播放位置所在的区间。
// 播放进入某条区间后直接改图层/表情/嘴部勾选即可，不需要再点“抓取当前样式”。
function lipSaveCurrentRegion() {
    if (nowMode !== "lip") { return; }
    var region = lipFindRegionById(lipState.selectedRegionId);
    if (!region) { return; }
    var ops = lipCaptureRegionOps();
    if (!ops.length) { return; }
    region.ops = ops;
    region.actor = nowActor;
    region.actorKey = nowActorKey;
    region.mouthPicks = presetMouthPicksFromSelection(); //嘴部只用于预设码，不参与绘制
    lipPreloadRegion(region); // 内部会重新加载图片并重画预览
}

// ---------- 片段预设码：每个片段单独复制 / 导入 ----------
// 把片段快照里的图片反查成图层索引，再拼成和全局预设一致的格式；
// 嘴部单独记录在 mouthPicks 里（片段绘制本身不固化嘴部）
function lipRegionPresetCode(region) {
    if (!region) { return ""; }
    var imgs = [];
    for (var i = 0; i < region.ops.length; i++) {
        var op = region.ops[i];
        if (op.type === "img" && op.img) { imgs.push(op.img); }
        // 眨眼槽位：预设码里只回填「睁眼」那一张（闭合/半闭是运行时换的，不该被固化进预设）
        else if (op.type === "eye" && op.open && op.open.img) { imgs.push(op.open.img); }
        else if (op.type === "eyeMulti" && op._plan && op._plan.groups && op._plan.groups[op.group]) {
            var preGroup = op._plan.groups[op.group];
            var preOpen = preGroup.openIdxs || [];
            var preItems = op.items || [];
            for (var pi = 0; pi < preItems.length; pi++) {
                if (preOpen.indexOf(preItems[pi]._idx) >= 0 && preItems[pi].img) { imgs.push(preItems[pi].img); }
            }
        }
    }
    var picks = presetPicksFromImages(imgs, true); //快照里不含嘴部图片
    var mouthPicks = (region.mouthPicks && region.mouthPicks.length)
        ? region.mouthPicks
        : presetMouthPicksFromSelection();
    for (var j = 0; j < mouthPicks.length; j++) { picks.push(mouthPicks[j]); }
    return buildPresetCode(region.actorKey || nowActorKey, picks);
}

// 复制当前选中区间的预设码
function lipCopySelectedRegionPreset() {
    var region = lipFindRegionById(lipState.selectedRegionId);
    if (!region) {
        tip("请先选中一个区间", 2000, "#ff6b6b");
        return;
    }
    var code = lipRegionPresetCode(region);
    var ok = copyText(code);
    tip(ok === false ? "复制失败，请手动选中预设码复制" : "本区间预设码已复制", 2000);
}

// 打开导入弹窗（目标固定为当前区间）
function lipShowRegionPresetImport() {
    var region = lipFindRegionById(lipState.selectedRegionId);
    if (!region) {
        tip("请先选中一个区间", 2000, "#ff6b6b");
        return;
    }
    showPresetImportView("region");
}

// 导入到当前选中区间：先套用勾选，再按当前素材抓取快照，覆盖该区间的样式
// 改成回调式：导入前要先查本机数据（命中会弹选项 / 互斥规则弹窗），结果用 onDone(ok) 告诉调用方去关弹窗~
function lipImportRegionPreset(code, onDone) {
    var finish = (typeof onDone === "function") ? onDone : function () { };
    var parsed = parsePresetCode(code);
    if (!parsed) {
        tip("预设码格式不正确", 3000, "#ff6b6b");
        finish(false);
        return;
    }
    if (parsed.actorKey !== nowActorKey) {
        tip("这个预设码属于「" + parsed.actorKey + "」，请先切换到同一立绘", 3000, "#ff6b6b");
        finish(false);
        return;
    }
    var region = lipFindRegionById(lipState.selectedRegionId);
    if (!region) {
        tip("请先选中一个区间", 2000, "#ff6b6b");
        finish(false);
        return;
    }
    var applyRegionPreset = function () {
        // 等本机数据预读 / 弹窗的这段时间里区间可能被删掉，回来再确认一次~
        if (!lipFindRegionById(lipState.selectedRegionId)) {
            tip("请先选中一个区间", 2000, "#ff6b6b");
            finish(false);
            return;
        }
        //对口型模式导入舍弃嘴部，嘴由音频驱动，不能被预设覆盖
        var applied = applyPresetPicks(parsed.picks, true, true); // 不触发 render，避免自动保存抢先覆盖
        if (!applied) {
            tip("预设码里没有可用的图层", 3000, "#ff6b6b");
            finish(false);
            return;
        }
        lipRefreshStatic();          // 让静态绘制指令与面板勾选一致
        lipSaveCurrentRegion();      // 抓取快照写回当前区间
        lipState.selectionSig = lipSelectionSignature();
        lipRenderRegions();
        lipDrawPreviewNow(true);
        tip("已导入区间预设");
        finish(true);
    };
    var actorInfo = (typeof decideViewActorByKey !== "undefined" && decideViewActorByKey[parsed.actorKey]) || {};
    var actorName = actorInfo.name || nowActor || parsed.actorKey;
    // 本机调整 / 自定义立绘 / 互斥规则都不在预设码里，导入前先提醒；跳过嘴部的逻辑保持不变~
    runPresetLocalGuard(parsed.actorKey, actorName, applyRegionPreset);
}


// 当前所有 rowList 的勾选签名，用来判断用户是否改了立绘样式
function lipSelectionSignature() {
    var parts = [];
    for (var i = 0; i < allRowLists.length; i++) {
        var list = allRowLists[i];
        if (!list || !list.items) { continue; }
        for (var j = 0; j < list.items.length; j++) {
            if (list.items[j].isSelected) { parts.push(list.id + ":" + list.items[j].img); }
        }
    }
    return parts.join("|");
}

// 把区间记录的图层样式同步到素材列表的勾选状态。
// 嘴部不在同步范围内：区间内嘴型仍由音频和当前勾选自动驱动。
function lipApplyRegionToSelection(region) {
    var mouthSet = lipGetMouthLists();
    var imgs = [];
    for (var i = 0; i < region.ops.length; i++) {
        var op = region.ops[i];
        if (op.type === "img" && op.img) { imgs.push(op.img); }
        // 眼睛也是素材图层：只回填「睁眼」那张，否则回片段时眼睛层会被取消勾选
        else if (op.type === "eye" && op.open && op.open.img) { imgs.push(op.open.img); }
        else if (op.type === "eyeMulti" && op._plan && op._plan.groups && op._plan.groups[op.group]) {
            var applyGroup = op._plan.groups[op.group];
            var applyOpen = applyGroup.openIdxs || [];
            var applyItems = op.items || [];
            for (var ai = 0; ai < applyItems.length; ai++) {
                if (applyOpen.indexOf(applyItems[ai]._idx) >= 0 && applyItems[ai].img) { imgs.push(applyItems[ai].img); }
            }
        }
    }
    // 区间还没抓取过样式（默认空区间）时不改素材勾选，直接沿用当前选择
    if (!imgs.length) { return; }
    for (var li = 0; li < allRowLists.length; li++) {
        var list = allRowLists[li];
        if (!list || !list.items || mouthSet.indexOf(list) >= 0) { continue; }
        for (var j = 0; j < list.items.length; j++) {
            var item = list.items[j];
            item.isSelected = imgs.indexOf(item.img) >= 0;
            lipPaintMouthItem(item); // 该函数只是按 isSelected 刷高亮，非嘴部素材同样适用
        }
    }
}

// 重画拖动条上的区间色块与区间按钮，并同步选中态和区间面板
function lipRenderRegions() {
    var bar = document.getElementById("lipRegionTimeline");
    if (!bar) { return; }
    var dur = lipState.duration || 0;

    // 时间轴：清掉旧色块和区间按钮（播放头保留在 HTML 里）
    var oldNodes = bar.querySelectorAll(".lipRegionBlock, .lipRegionJoint");
    for (var b = 0; b < oldNodes.length; b++) { oldNodes[b].parentNode.removeChild(oldNodes[b]); }

    // 选中的区间被删掉后，清掉选中状态
    if (lipState.selectedRegionId && !lipFindRegionById(lipState.selectedRegionId)) {
        lipState.selectedRegionId = null;
    }

    if (dur > 0) {
        for (var i = 0; i < lipState.regions.length; i++) {
            var r = lipState.regions[i];
            var block = document.createElement("div");
            block.className = "lipRegionBlock" + (r.id === lipState.selectedRegionId ? " selected" : "");
            block.setAttribute("data-region-id", r.id);
            block.style.left = lipClamp(r.start / dur, 0, 1) * 100 + "%";
            block.style.width = Math.max(0.4, lipClamp((r.end - r.start) / dur, 0, 1) * 100) + "%";
            block.title = lipTd("区间 " + (i + 1) + "：" + r.start.toFixed(1) + " ~ " + r.end.toFixed(1) + "s");

            // 区间本体只做展示：轻点这里会把播放指针定位到所点位置（由拖动条处理）
            var label = document.createElement("span");
            label.className = "lipRegionBlockLabel";
            label.innerHTML = lipRegionLabel(r);
            block.appendChild(label);
            bar.appendChild(block);

            // 两个区间中间的按钮：只调分界位置，点开分界面板
            if (i > 0) {
                var joint = document.createElement("button");
                joint.type = "button";
                joint.className = "lipRegionJoint";
                joint.style.left = lipClamp(r.start / dur, 0, 1) * 100 + "%";
                joint.title = "区间分界设置（第 " + i + " / " + (i + 1) + " 个区间之间）";
                joint.innerHTML = "⋮";
                joint.onclick = (function (index) {
                    return function (ev) {
                        if (ev) { ev.stopPropagation(); }
                        lipOpenJointPanel(index);
                    };
                })(i);
                bar.appendChild(joint);
            }
        }
    }

    lipMarkActiveRegion(lipCurrentTime());
    lipApplySelection(); // 顺带刷新选中态
    lipSyncEdgeTransUi(); // 首尾衔接控件跟着第一个 / 最后一个区间走
}

// 重置区间：清空后重新建立一个铺满轨道的默认区间。
// capture 为 true 时抓取当前样式；换立绘时传 false，先留空、画面沿用当前勾选
function lipResetRegions(capture) {
    lipState.regions = [];
    lipState.selectedRegionId = null;
    lipState.uiRegionId = null;
    lipState.regionSeed = 0;
    lipState.regionHint = "";
    lipState.selectionSig = "";
    lipJointPanelIndex = -1;
    lipRegionMove = null;
    lipSetRegionMoveUi(false);
    lipHideRegionPanel();
    lipEnsureFullRegion(capture === true);
    lipRenderRegions();
    lipState.selectionSig = lipSelectionSignature();
    lipRefreshStatic();
}

// 高亮当前播放位置命中的色块（只做展示，自动选中在 lipUpdateProgress 里处理）
function lipMarkActiveRegion(t) {
    var active = lipFindRegion(t);
    var bar = document.getElementById("lipRegionTimeline");
    if (bar) {
        var blocks = bar.querySelectorAll(".lipRegionBlock");
        for (var i = 0; i < blocks.length; i++) {
            var id = Number(blocks[i].getAttribute("data-region-id"));
            if (active && active.id === id) { blocks[i].classList.add("active"); }
            else { blocks[i].classList.remove("active"); }
        }
    }
    lipUpdateRegionHint(t, false);
}

// 更新“当前区间”提示文字（每帧调用，内容不变就不写 DOM）
function lipUpdateRegionHint(t, force) {
    var el = document.getElementById("text_lipRegionHint");
    if (!el) { return; }
    var txt;
    var active = lipFindRegion(t);
    if (lipRegionMove) {
        // 等待用户把指针移到新的分界位置
        txt = "新分界：" + (t || 0).toFixed(1) + "s，点「确定」生效";
    }
    else if (!lipState.duration) {
        txt = "请先选择音频";
    }
    else if (active) {
        txt = "当前：区间 " + (lipState.regions.indexOf(active) + 1);
    }
    else {
        txt = "当前：自动口型";
    }
    if (force || txt !== lipState.regionHint) {
        el.innerHTML = txt;
        lipState.regionHint = txt;
    }
}

// ============================================================
// 四、音频分析
// ============================================================

// 读取文件二进制（老 WebView 没有 file.arrayBuffer，退回 FileReader）
function lipReadFileArrayBuffer(file) {
    if (file.arrayBuffer) { return file.arrayBuffer(); }
    return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsArrayBuffer(file);
    });
}

// 解码音频文件（兼容老 WebView 的回调式写法）
function lipDecodeAudio(file) {
    var ctx = lipGetAudioCtx();
    return lipReadFileArrayBuffer(file).then(function (data) {
        return new Promise(function (resolve, reject) {
            var ret = ctx.decodeAudioData(data, resolve, reject);
            if (ret && typeof ret.then === "function") {
                ret.then(resolve, function (err) { reject(err); });
            }
        });
    });
}

// 从 AudioBuffer 计算口型包络
function lipBuildEnvelope(buffer) {
    var sr = buffer.sampleRate;
    var len = buffer.length;
    var ch0 = buffer.getChannelData(0);
    var ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : null;
    var hop = Math.max(1, Math.round(sr / 50)); // 20ms 一帧
    var frames = Math.max(1, Math.floor(len / hop));
    var rms = new Float32Array(frames);

    // 1. 每帧能量（双声道取平均）
    for (var f = 0; f < frames; f++) {
        var start = f * hop;
        var sum = 0;
        for (var i = 0; i < hop; i++) {
            var idx = start + i;
            var s = ch0[idx] || 0;
            if (ch1) { s = (s + (ch1[idx] || 0)) * 0.5; }
            sum += s * s;
        }
        rms[f] = Math.sqrt(sum / hop);
    }

    // 2. 用分位数归一化，尽量不受整体录音音量影响
    var sorted = Array.prototype.slice.call(rms).sort(function (a, b) { return a - b; });
    var p05 = sorted[Math.floor(sorted.length * 0.05)] || 0;
    var p95 = sorted[Math.floor(sorted.length * 0.95)] || 0;
    var gate = Math.max(p05 * 1.5, p95 * 0.04, 0.0005); // 噪声门限，静音时闭嘴
    var top = Math.max(p95, gate + 0.0001);
    var energy = new Float32Array(frames);
    for (var f2 = 0; f2 < frames; f2++) {
        var v = (rms[f2] - gate) / (top - gate);
        v = lipClamp(v, 0, 1);
        energy[f2] = Math.pow(v, 0.75); // 提升一点小音量，嘴型更跟得上
    }

    // 3. 轻量音高估计（降采样到 8kHz 提速），音高偏高时稍微再张大一点
    var pitch = lipPitchTrack(ch0, ch1, sr, frames, hop, len);

    var env = new Float32Array(frames);
    for (var f3 = 0; f3 < frames; f3++) {
        // 音高只作为辅助：乘上能量，保证静音时仍然闭嘴
        env[f3] = lipClamp(energy[f3] * 0.78 + pitch[f3] * energy[f3] * 0.22, 0, 1);
    }

    // 4. 包络平滑：起音快、收尾慢，更接近说话口型
    for (var f4 = 1; f4 < frames; f4++) {
        var target = env[f4];
        var prev = env[f4 - 1];
        var k = target > prev ? 0.6 : 0.25;
        env[f4] = prev + (target - prev) * k;
    }
    return env;
}

// 音高跟踪：归一化自相关，返回每帧 0~1 的音高活跃度
function lipPitchTrack(ch0, ch1, sr, frames, hop, len) {
    var out = new Float32Array(frames);
    var dsSr = 8000;
    var ratio = sr / dsSr;
    var dsLen = Math.max(1, Math.floor(len / ratio));
    var ds = new Float32Array(dsLen);

    // 简单平均降采样（顺便当低通滤波）
    var acc = 0;
    var cnt = 0;
    var di = 0;
    for (var i = 0; i < len && di < dsLen; i++) {
        var s = ch0[i] || 0;
        if (ch1) { s = (s + (ch1[i] || 0)) * 0.5; }
        acc += s;
        cnt++;
        if (cnt >= ratio) {
            ds[di++] = acc / cnt;
            acc = 0;
            cnt = 0;
        }
    }

    var dsHop = Math.max(1, Math.round(dsSr / 50));
    var win = 512;
    var minLag = Math.floor(dsSr / 500); // 500Hz
    var maxLag = Math.floor(dsSr / 80);  // 80Hz
    var frameCount = Math.min(frames, Math.floor(dsLen / dsHop));

    for (var f = 0; f < frameCount; f++) {
        var start = f * dsHop;
        if (start + win + maxLag >= dsLen) { break; }
        // 先看这一帧能量，静音就不做自相关（省时间）
        var e = 0;
        for (var k = 0; k < win; k += 4) {
            var v = ds[start + k] || 0;
            e += v * v;
        }
        if (e < 1e-5) { continue; }

        var bestR = 0;
        var bestLag = 0;
        for (var lag = minLag; lag <= maxLag; lag++) {
            var corr = 0;
            var e1 = 0;
            var e2 = 0;
            for (var n = 0; n < win; n++) {
                var a = ds[start + n] || 0;
                var b = ds[start + n + lag] || 0;
                corr += a * b;
                e1 += a * a;
                e2 += b * b;
            }
            var r = corr / Math.sqrt(e1 * e2 + 1e-9);
            if (r > bestR) { bestR = r; bestLag = lag; }
        }
        if (bestLag > 0 && bestR > 0.35) {
            var f0 = dsSr / bestLag;
            out[f] = lipClamp((f0 - 80) / (500 - 80), 0, 1);
        }
    }

    // 音高曲线也稍微平滑一下，避免单帧抖动
    for (var f2 = 1; f2 < frameCount; f2++) {
        out[f2] = out[f2 - 1] * 0.5 + out[f2] * 0.5;
    }
    return out;
}

// 查询某个时间点的张嘴程度（0~1）
function lipOpennessAt(t) {
    var env = lipState.envelope;
    if (!env || !env.length) { return 0; }
    var pos = Math.max(0, t) * lipState.envRate;
    var i = Math.floor(pos);
    var frac = pos - i;
    var a = env[Math.min(i, env.length - 1)] || 0;
    var b = env[Math.min(i + 1, env.length - 1)] || 0;
    return lipClamp((a + (b - a) * frac) * lipState.sensitivity, 0, 1);
}

// ============================================================
// 四·补、UST 乐谱驱动口型（BETA）
// ============================================================
// 按响度只能知道「张多大」，不知道是「哦」还是「啊」。导入 .ust 之后，
// 由音符的时值和歌词决定用哪个元音，响度只负责「有没有在唱」。
// 算法都在 lipUst.js 里（纯计算、两端共用），这里只管接界面。

// 导入入口统一成一个按钮：点开再选导入声音还是 UST 乐谱，别让两个按钮并排挤在一起~
function lipShowImportMenu() {
    showChoiceDialog("导入", "请选择要导入的内容：", [
        { label: "导入声音", onPick: lipPickAudio },
        { label: "导入 UST 乐谱", onPick: lipPickUst }
    ], null);
}

function lipPickUst() {
    var el = document.getElementById("input_lipUst");
    if (el) { el.click(); }
}

// UST 开着时，对口型模式里的嘴巴分组要压灰锁住不能改；关掉或离开模式就恢复~
function lipSyncMouthGroupLock(forceUnlock) {
    var locked = !forceUnlock && (typeof nowMode !== "undefined") && nowMode === "lip" && !!lipState.ustEnabled;
    for (var i = 0; i < allRowLists.length; i++) {
        var list = allRowLists[i];
        if (!list) { continue; }
        if (list.classList) { list.classList.remove("lipUstMouthLocked"); }
        if (list.theTitle && list.theTitle.classList) { list.theTitle.classList.remove("lipUstMouthLocked"); }
        if (list.setAttribute) { list.removeAttribute("aria-disabled"); }
    }
    if (!locked) { return; }
    var mouths = lipGetMouthLists();
    for (var j = 0; j < mouths.length; j++) {
        var m = mouths[j];
        if (!m) { continue; }
        if (m.classList) { m.classList.add("lipUstMouthLocked"); }
        if (m.theTitle && m.theTitle.classList) { m.theTitle.classList.add("lipUstMouthLocked"); }
        if (m.setAttribute) { m.setAttribute("aria-disabled", "true"); }
    }
}

function lipToggleUst(on) {
    lipState.ustEnabled = !!on;
    lipSyncSwitchStyle("lipUstEnabled", !!on);
    lipSyncMouthGroupLock();
    lipUstUpdateStatus();
    lipDrawPreviewNow(true);
}

// 清掉上一份乐谱的状态：导入失败后再不能拿旧 track 静默继续用~
function lipUstClearTrack() {
    lipState.ustTrack = null;
    lipState.ustMouthMap = {};
    lipState.ustName = "";
    lipState.ustNoteCount = 0;
    lipState.ustTempo = 0;
    lipState.ustOffset = 0;
    var nameEl = document.getElementById("text_lipUstName");
    if (nameEl) {
        nameEl.textContent = "未导入";
        nameEl.title = "";
    }
    lipUstSyncOffsetInput();
}

// 导入失败：先清状态，再把原因写到乐谱状态行（不是音频那行），最后刷新一次画面
function lipUstFail(msg) {
    lipUstClearTrack();
    lipState.ustError = msg;
    lipState.ustImportTick = (lipState.ustImportTick || 0) + 1;
    lipSetStatus(msg);
    lipUstUpdateStatus();
    lipDrawPreviewNow(true);
}

// 读 ust：老工程多是 Shift-JIS，解码交给 lipUst.js 自己判断
// 不管成功还是失败都会把 lipState.ustImportTick 加一，CLI 靠它判断「这次导入已经有结果了」
function lipLoadUstFile(file) {
    if (!window.LipUst) {
        lipUstFail("UST 模块没加载（缺少 lipUst.js）");
        return;
    }
    var reader = new FileReader();
    reader.onload = function () {
        try {
            var parsed = window.LipUst.parse(window.LipUst.decode(reader.result));
            if (!parsed.notes.length) {
                lipUstFail("这个 ust 里没读到音符，确认是第一轨吧");
                return;
            }
            lipState.ustTrack = window.LipUst.buildTrack(parsed);
            lipState.ustError = "";
            lipState.ustNoteCount = parsed.notes.length;
            lipState.ustTempo = Math.round(parsed.tempo || 0);
            lipState.ustName = file.name || "未命名.ust";
            lipState.ustOffset = 0;
            lipState.ustEnabled = true;
            var cb = document.getElementById("input_lipUstEnabled");
            if (cb) { cb.checked = true; }
            lipSyncSwitchStyle("lipUstEnabled", true);
            lipSyncMouthGroupLock();
            var nameEl = document.getElementById("text_lipUstName");
            if (nameEl) {
                nameEl.textContent = lipState.ustName;
                nameEl.title = lipState.ustName;
            }
            lipUstAutoAlign();
            lipUstResolveMouthMap();
            lipUstUpdateStatus();
            lipState.ustImportTick = (lipState.ustImportTick || 0) + 1;
            lipDrawPreviewNow(true);
        }
        catch (e) {
            lipUstFail("UST 解析失败：" + (e && e.message ? e.message : e));
        }
    };
    reader.onerror = function () {
        lipUstFail("UST 解析失败：读取文件失败");
    };
    reader.readAsArrayBuffer(file);
}

// 音频和乐谱都齐了才谈得上对齐；有一头没齐就先按 0 偏移
function lipUstAutoAlign() {
    if (!lipState.ustTrack || !lipState.envelope) {
        lipState.ustOffset = 0;
        lipUstSyncOffsetInput();
        return;
    }
    if (!window.LipUst || !window.LipUst.estimateOffset) { return; }
    lipState.ustOffset = window.LipUst.estimateOffset(
        lipState.ustTrack, lipState.envelope, lipState.envRate, lipState.duration);
    lipUstSyncOffsetInput();
}

// ============================================================
// 四·补·二、手动指定元音嘴部帧
// ============================================================
// 写死的对照表总有对不上的立绘（比如自己导入的 PSD），这里让用户直接把
// 五个元音和闭嘴/静音指到具体某张嘴部素材上。
// 立绘可能标了多个嘴分组（比如抬头 / 不抬头两套嘴），所以手动指定按
// 「立绘 id → 嘴分组 key → 元音 → 素材 key」两级分桶存，每个分组各配一套；
// 老项目里的扁平数据迁进兜底桶，换立绘、切换抬头状态、保存项目再打开都能接着用的说~

var LIP_MOUTH_MAP_VOWELS = [
    { key: "a", label: "a · 啊" },
    { key: "i", label: "i · 衣" },
    { key: "u", label: "u · 呜" },
    { key: "e", label: "e · 诶" },
    { key: "o", label: "o · 哦" },
    { key: "closed", label: "闭嘴 / 静音" }
];

// 旧版本手动指定是扁平的「立绘 → 元音 → 素材」，迁移后统一放进这个兜底桶~
var LIP_MOUTH_PICKS_LEGACY = "*";

function lipUstActorKey() {
    return (typeof window.nowActorKey === "string") ? window.nowActorKey : "";
}

// 嘴分组的稳定 key：优先用调整页 / 结构脚本打在运行时 rowList 上的 _zseGroupKey，
// 老列表没有这个标记时退回 rowList 的 id；项目文件里也按这个 key 分桶~
function lipMouthGroupKey(list) {
    if (!list) { return ""; }
    if (list._zseGroupKey != null && String(list._zseGroupKey) !== "") { return String(list._zseGroupKey); }
    return String(list.id || "");
}

// 老格式判断：某个立绘桶里直接是「元音 → 字符串」就说明是旧扁平数据~
function lipUstPicksAreFlat(bucket) {
    if (!bucket || typeof bucket !== "object") { return false; }
    for (var k in bucket) {
        if (Object.prototype.hasOwnProperty.call(bucket, k) && typeof bucket[k] === "string") { return true; }
    }
    return false;
}

// 取某个立绘的嘴部指定总表；碰到旧扁平结构就原地迁成「分组 key → 元音 → 素材」~
function lipUstActorPicks(actorKey, create) {
    var key = actorKey || lipUstActorKey();
    if (!lipState.ustMouthPicks || typeof lipState.ustMouthPicks !== "object") {
        lipState.ustMouthPicks = {};
    }
    var map = lipState.ustMouthPicks[key];
    if ((!map || typeof map !== "object") && create) {
        map = {};
        lipState.ustMouthPicks[key] = map;
    }
    if (!map || typeof map !== "object") { return null; }
    if (lipUstPicksAreFlat(map)) {
        var flat = {};
        for (var k in map) {
            if (Object.prototype.hasOwnProperty.call(map, k) && typeof map[k] === "string" && map[k]) {
                flat[k] = map[k];
            }
        }
        map = {};
        map[LIP_MOUTH_PICKS_LEGACY] = flat;
        lipState.ustMouthPicks[key] = map;
    }
    return map;
}

// 取某个立绘 + 某个嘴分组的手动指定：读的时候没有分组数据就退回旧扁平兜底桶，
// 写的时候（create=true）一定写到指定分组里，免得把两套嘴的手动指定串在一起~
function lipUstPicksForGroup(actorKey, groupKey, create) {
    var map = lipUstActorPicks(actorKey, create);
    if (!map) { return null; }
    var gk = String(groupKey == null ? "" : groupKey);
    if (create) {
        var targetKey = gk || LIP_MOUTH_PICKS_LEGACY;
        if (!map[targetKey] || typeof map[targetKey] !== "object") { map[targetKey] = {}; }
        return map[targetKey];
    }
    if (gk && map[gk] && typeof map[gk] === "object") { return map[gk]; }
    if (map[LIP_MOUTH_PICKS_LEGACY] && typeof map[LIP_MOUTH_PICKS_LEGACY] === "object") {
        return map[LIP_MOUTH_PICKS_LEGACY];
    }
    if (!gk) {
        // 还没选出生效分组时（比如刚进页面），只有一组就直接用它，别让手动指定看起来丢了~
        var onlyKey = null;
        var count = 0;
        for (var k in map) {
            if (Object.prototype.hasOwnProperty.call(map, k) && map[k] && typeof map[k] === "object") {
                count++;
                onlyKey = k;
            }
        }
        if (count === 1) { return map[onlyKey]; }
    }
    return null;
}

// 清掉空桶：某组元音全被删了就把分组桶摘掉，整只立绘都没指定了就摘掉立绘桶~
function lipUstPruneActorPicks(actorKey) {
    if (!lipState.ustMouthPicks || typeof lipState.ustMouthPicks !== "object") { return; }
    var map = lipState.ustMouthPicks[actorKey];
    if (!map || typeof map !== "object") {
        delete lipState.ustMouthPicks[actorKey];
        return;
    }
    for (var gk in map) {
        if (!Object.prototype.hasOwnProperty.call(map, gk)) { continue; }
        var bucket = map[gk];
        if (!bucket || typeof bucket !== "object" || !Object.keys(bucket).length) { delete map[gk]; }
    }
    if (!Object.keys(map).length) { delete lipState.ustMouthPicks[actorKey]; }
}

// 清洗项目文件里读回来的手动指定：兼容旧扁平格式和新分组格式，只留非空字符串，脏数据别带进映射~
function lipSanitizeUstMouthPicks(raw) {
    var out = {};
    if (!raw || typeof raw !== "object") { return out; }
    Object.keys(raw).forEach(function (actorKey) {
        var src = raw[actorKey];
        if (!src || typeof src !== "object") { return; }
        if (lipUstPicksAreFlat(src)) {
            var flat = {};
            Object.keys(src).forEach(function (vowel) {
                if (typeof src[vowel] === "string" && src[vowel]) { flat[vowel] = src[vowel]; }
            });
            if (Object.keys(flat).length) {
                var legacy = {};
                legacy[LIP_MOUTH_PICKS_LEGACY] = flat;
                out[actorKey] = legacy;
            }
            return;
        }
        var oneActor = {};
        Object.keys(src).forEach(function (groupKey) {
            var bucket = src[groupKey];
            if (!bucket || typeof bucket !== "object") { return; }
            var oneGroup = {};
            Object.keys(bucket).forEach(function (vowel) {
                if (typeof bucket[vowel] === "string" && bucket[vowel]) { oneGroup[vowel] = bucket[vowel]; }
            });
            if (Object.keys(oneGroup).length) { oneActor[groupKey] = oneGroup; }
        });
        if (Object.keys(oneActor).length) { out[actorKey] = oneActor; }
    });
    return out;
}

// 当前参与口型的素材 key：优先用 id，没有 id 就拿图片文件名顶一下~
function lipMouthItemKey(item) {
    if (!item) { return ""; }
    if (item.id) { return String(item.id); }
    var img = String(item.img || "");
    return img.slice(img.lastIndexOf("/") + 1).replace(/\.png$/i, "");
}

// 当前这套嘴巴列表里的全部素材（不一定都勾选了）——手动指定时可以选没勾的，
// 选中后会自动把它勾上，不然它进不了 mouthFrames 也就画不出来~
function lipMouthMapAllItems() {
    var list = lipState.mouthList;
    if (!list || !list.items || !list.items.length) { return []; }
    return list.items;
}

// 按 key 在当前嘴巴列表里找素材（给界面回显 / 自动勾选用）
function lipMouthMapFindItem(key) {
    if (!key) { return null; }
    var items = lipMouthMapAllItems();
    if (window.LipUst && typeof window.LipUst.matchMouthItem === "function") {
        return window.LipUst.matchMouthItem(items, key);
    }
    for (var i = 0; i < items.length; i++) {
        if (lipMouthItemKey(items[i]) === key) { return items[i]; }
    }
    return null;
}

function lipMouthMapItemLabel(item) {
    if (!item) { return ""; }
    var name = item.name || item.id || "";
    var key = lipMouthItemKey(item);
    return (name && key && name !== key) ? (name + "（" + key + "）") : (name || key);
}

// 把当前立绘生效那套嘴的帧和分组 key 记到缓存里，跨区间换立绘时按区间的 actorKey 还能取到~
function lipUstCacheActorFrames() {
    var key = lipUstActorKey();
    if (!lipState.actorMouthFrames || typeof lipState.actorMouthFrames !== "object") {
        lipState.actorMouthFrames = {};
    }
    if (!lipState.actorMouthMaps || typeof lipState.actorMouthMaps !== "object") {
        lipState.actorMouthMaps = {};
    }
    if (!lipState.actorMouthGroupKeys || typeof lipState.actorMouthGroupKeys !== "object") {
        lipState.actorMouthGroupKeys = {};
    }
    lipState.actorMouthFrames[key] = lipState.mouthFrames || [];
    lipState.actorMouthGroupKeys[key] = lipMouthGroupKey(lipState.mouthList);
    delete lipState.actorMouthMaps[key]; // 帧或分组变了，旧映射作废，等下面 resolve 重建
}

// 把「元音 → 嘴部素材」建好（换立绘、切抬头状态、改嘴部勾选、改手动指定时都会重来一遍）
// 只用 lipState.mouthFrames：那是当前生效那套嘴里用户勾选、真正参与口型、也已经贴好图的几帧。
// 拿整套素材建映射的话，用户取消勾选的素材照样会被乐谱选中，没贴图时嘴部直接不画~
// 手动指定按当前生效的嘴分组取，抬头 / 不抬头两套嘴各用各的映射~
function lipUstResolveMouthMap() {
    lipState.ustMouthMap = {};
    var actor = lipUstActorKey();
    var groupKey = lipMouthGroupKey(lipState.mouthList);
    if (window.LipUst && window.LipUst.resolveMouthMap) {
        var items = lipState.mouthFrames || [];
        if (items.length) {
            var picks = lipUstPicksForGroup(actor, groupKey, false);
            lipState.ustMouthMap = window.LipUst.resolveMouthMap(actor, items, picks) || {};
        }
    }
    if (!lipState.actorMouthMaps || typeof lipState.actorMouthMaps !== "object") {
        lipState.actorMouthMaps = {};
    }
    if (!lipState.actorMouthGroupKeys || typeof lipState.actorMouthGroupKeys !== "object") {
        lipState.actorMouthGroupKeys = {};
    }
    lipState.actorMouthGroupKeys[actor] = groupKey;
    lipState.actorMouthMaps[actor] = lipState.ustMouthMap;
    lipMouthMapSyncUi();
}

// 弹窗里的上下文：当前在配哪个立绘、每个嘴分组有哪些素材、每行渲染好的节点~
var lipMouthMapDialog = null;

// 按 key 在给定素材表里找一帧（先走 lipUst.js 的宽松匹配，找不到再按 id 比）
function lipMouthMapFindIn(items, key) {
    if (!key || !items || !items.length) { return null; }
    if (window.LipUst && typeof window.LipUst.matchMouthItem === "function") {
        var hit = window.LipUst.matchMouthItem(items, key);
        if (hit) { return hit; }
    }
    for (var i = 0; i < items.length; i++) {
        if (lipMouthItemKey(items[i]) === String(key)) { return items[i]; }
    }
    return null;
}

// 弹窗里每个分组每行的「当前生效」和卡片选中态：按该组自己的 picks 解析一遍，
// 没手动指定时解析出来的就是内置对照表那一帧，直接把它预选上给用户看~
function lipMouthMapRenderDialog() {
    var d = lipMouthMapDialog;
    if (!d) { return; }
    if (!d.listEl || !d.listEl.parentNode) { lipMouthMapDialog = null; return; }
    if (!d.maps || typeof d.maps !== "object") { d.maps = {}; }
    var groups = d.groups || [];
    for (var gi = 0; gi < groups.length; gi++) {
        (function (group) {
            var picks = lipUstPicksForGroup(d.actorKey, group.key, false) || {};
            var map = {};
            if (window.LipUst && typeof window.LipUst.resolveMouthMap === "function" && group.items.length) {
                map = window.LipUst.resolveMouthMap(d.actorKey, group.items, picks) || {};
            }
            d.maps[group.key] = map;
            LIP_MOUTH_MAP_VOWELS.forEach(function (v) {
                var row = group.rows[v.key];
                if (!row) { return; }
                var eff = map[v.key] || null;
                var effKey = eff ? lipMouthItemKey(eff) : "";
                var pickKey = picks[v.key] || "";
                var pickItem = pickKey ? lipMouthMapFindIn(group.items, pickKey) : null;
                var isManual = !!(pickItem && eff && lipMouthItemKey(pickItem) === effKey);
                Object.keys(row.cards).forEach(function (key) {
                    var card = row.cards[key];
                    var on = key === effKey;
                    if (on) {
                        card.style.setProperty("background-color", "var(--color-primary)");
                        card.style.color = "#fff";
                    } else {
                        card.style.backgroundColor = "";
                        card.style.color = "";
                    }
                    card.classList.toggle("isSelected", on);
                    card.setAttribute("aria-pressed", on ? "true" : "false");
                });
                if (eff) {
                    row.nowEl.textContent = lipTd("当前生效：") + lipMouthMapItemLabel(eff)
                        + lipTd(isManual ? "（手动）" : "（自动）");
                } else if (pickKey) {
                    row.nowEl.textContent = lipTd("当前生效：无（指定的帧未生效）");
                } else {
                    row.nowEl.textContent = lipTd("当前生效：无");
                }
            });
        })(groups[gi]);
    }
}

// 主界面刷新（换立绘 / 改嘴部勾选 / 改手动指定）时顺手同步弹窗~
function lipMouthMapSyncUi() {
    if (lipMouthMapDialog) { lipMouthMapRenderDialog(); }
}

// 弹窗标题：标题右边挂项目统一的圆形问号按钮，说明点开还是用项目弹窗~
function lipBuildMouthMapDialogTitle() {
    var titleEl = document.getElementById("dialogView_title");
    if (!titleEl) { return; }
    titleEl.innerHTML = "";
    var row = document.createElement("span");
    row.className = "zseAdjustEyeDialogTitleRow";
    var text = document.createElement("span");
    text.textContent = lipTd("元音嘴部帧");
    var helpBtn = document.createElement("button");
    helpBtn.type = "button";
    helpBtn.className = "lipHelpButton";
    helpBtn.textContent = "?";
    helpBtn.title = lipTd("元音嘴部帧说明");
    helpBtn.setAttribute("aria-label", lipTd("元音嘴部帧说明"));
    helpBtn.addEventListener("click", function (e) {
        if (e && e.stopPropagation) { e.stopPropagation(); }
        lipMouthMapDialog = null;
        lipShowHelp("mouthMap");
    });
    row.appendChild(text);
    row.appendChild(helpBtn);
    titleEl.appendChild(row);
}

// 把一组素材整理成弹窗能用的清单：id 为空或重复的卡片顺手剔掉~
function lipMouthMapItemList(list) {
    var items = (list && list.items) ? list.items : [];
    return items.map(function (it) {
        return {
            id: lipMouthItemKey(it),
            name: it.name || it.id || "",
            img: String(it.img || ""),
            height: Number(it.height) || 0
        };
    }).filter(function (it) { return !!it.id; });
}

// 只拿当前立绘嘴巴列表时的兜底清单：从立绘调整页点进来时优先用调整页给的那份，
// 这里按运行时已标记的嘴分组分别整理，保证每个分组都有自己的一块~
function lipMouthMapLiveContext() {
    var groups = [];
    var lists = lipGetMouthLists();
    for (var i = 0; i < lists.length; i++) {
        var list = lists[i];
        if (!list || !list.items || !list.items.length) { continue; }
        var items = lipMouthMapItemList(list);
        if (!items.length) { continue; }
        var name = (list.theTitle && list.theTitle.innerText) ? String(list.theTitle.innerText) : String(list.id || "");
        groups.push({ key: lipMouthGroupKey(list), name: name, items: items });
    }
    return { actorKey: lipUstActorKey(), groups: groups };
}

// 整理弹窗的上下文：新格式按分组来；老调用只给了 items 的话也包成单组~
function lipMouthMapDialogGroups(ctx) {
    var rawGroups = null;
    if (ctx && Array.isArray(ctx.groups)) {
        rawGroups = ctx.groups;
    } else if (ctx && Array.isArray(ctx.items)) {
        rawGroups = [{ key: "", name: "", items: ctx.items }];
    } else {
        rawGroups = lipMouthMapLiveContext().groups;
    }
    var groups = [];
    for (var gi = 0; gi < rawGroups.length; gi++) {
        var src = rawGroups[gi] || {};
        var key = src.key != null ? String(src.key) : "";
        var name = src.name != null ? String(src.name) : "";
        var rawItems = Array.isArray(src.items) ? src.items : [];
        // 素材清单去重，别让同一个 key 出现两张卡片~
        var seen = {};
        var items = rawItems.filter(function (it) {
            var k = it ? String(it.id || "") : "";
            if (!k || seen[k]) { return false; }
            seen[k] = true;
            return true;
        });
        groups.push({
            key: key,
            name: name || key || lipTd("嘴部"),
            items: items,
            rows: {}
        });
    }
    return groups;
}

// 打开「元音嘴部帧」弹窗：复用 #dialogView 外壳和 rowList 素材卡片，
// 按嘴分组分块，每个分组各自给 a / i / u / e / o 和闭嘴 / 静音各配一行~
function lipOpenMouthMapDialog(ctx) {
    var actorKey = (ctx && ctx.actorKey) ? String(ctx.actorKey) : lipUstActorKey();
    var groups = lipMouthMapDialogGroups(ctx);
    lipMouthMapDialog = {
        actorKey: actorKey,
        groups: groups,
        maps: {},
        listEl: null
    };
    showDialog("元音嘴部帧", "", function () { lipMouthMapDialog = null; }, "关闭");
    var box = document.getElementById("dialogView");
    if (!box) { lipMouthMapDialog = null; return; }
    lipBuildMouthMapDialogTitle();
    var list = document.createElement("div");
    list.id = "dialogView_choices";
    list.className = "dialogView_confirm_buttons lipMouthMapDialogList";
    lipMouthMapDialog.listEl = list;
    var head = document.createElement("div");
    head.className = "lipMouthMapHead";
    var clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.id = "button_lipMouthMapClear";
    clearBtn.textContent = lipTd("恢复自动");
    clearBtn.addEventListener("click", function () { lipClearMouthMapPicks(); });
    head.appendChild(clearBtn);
    list.appendChild(head);
    if (!groups.length) {
        var emptyEl = document.createElement("div");
        emptyEl.className = "zseAdjustEyeEmpty";
        emptyEl.textContent = lipTd("没有嘴部素材");
        list.appendChild(emptyEl);
    }
    groups.forEach(function (group) {
        var groupEl = document.createElement("div");
        groupEl.className = "lipMouthMapGroup";
        var groupHead = document.createElement("div");
        groupHead.className = "lipMouthMapGroupHead";
        var groupNameEl = document.createElement("span");
        groupNameEl.className = "lipMouthMapGroupName";
        groupNameEl.setAttribute("data-i18n-skip", "1");
        groupNameEl.textContent = group.name;
        groupHead.appendChild(groupNameEl);
        groupEl.appendChild(groupHead);
        if (!group.items.length) {
            var emptyGroupEl = document.createElement("div");
            emptyGroupEl.className = "zseAdjustEyeEmpty";
            emptyGroupEl.textContent = lipTd("没有嘴部素材");
            groupEl.appendChild(emptyGroupEl);
        }
        LIP_MOUTH_MAP_VOWELS.forEach(function (v) {
            var section = document.createElement("section");
            section.className = "lipMouthMapSection";
            var secHead = document.createElement("div");
            secHead.className = "lipMouthMapSectionHead";
            var vowelEl = document.createElement("span");
            vowelEl.className = "lipMouthMapVowel";
            vowelEl.textContent = lipTd(v.label);
            var nowEl = document.createElement("span");
            nowEl.className = "lipMouthMapNow";
            secHead.appendChild(vowelEl);
            secHead.appendChild(nowEl);
            section.appendChild(secHead);
            var rowList = document.createElement("div");
            rowList.className = "rowList";
            rowList.setAttribute("role", "listbox");
            var cards = {};
            group.items.forEach(function (it) {
                var key = String(it.id || "");
                if (!key) { return; }
                var card = document.createElement("div");
                card.className = "rowList_Item";
                card.setAttribute("role", "button");
                card.setAttribute("tabindex", "0");
                card.setAttribute("aria-pressed", "false");
                card.title = it.name || key;
                if (it.img) {
                    var img = document.createElement("img");
                    img.src = it.img;
                    img.alt = "";
                    img.setAttribute("draggable", "false");
                    card.appendChild(img);
                }
                var nameEl = document.createElement("p");
                nameEl.setAttribute("data-i18n-skip", "1");
                nameEl.textContent = it.name || key;
                card.appendChild(nameEl);
                var pick = function () { lipOnMouthMapPick(group.key, v.key, key); };
                card.addEventListener("click", pick);
                card.addEventListener("keydown", function (e) {
                    if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(); }
                });
                cards[key] = card;
                rowList.appendChild(card);
            });
            section.appendChild(rowList);
            groupEl.appendChild(section);
            group.rows[v.key] = { nowEl: nowEl, cards: cards };
        });
        list.appendChild(groupEl);
    });
    var okBtn = document.getElementById("dialogView_ok");
    box.insertBefore(list, okBtn || null);
    lipMouthMapRenderDialog();
}

// 把某一帧在对应嘴分组的实时列表里勾上（没勾的话就勾上，不然它进不了 mouthFrames 也画不出来）~
function lipMouthMapEnsureLiveChecked(groupKey, key) {
    var lists = lipGetMouthLists();
    var targetList = null;
    var gk = String(groupKey == null ? "" : groupKey);
    for (var i = 0; i < lists.length; i++) {
        if (lipMouthGroupKey(lists[i]) === gk) { targetList = lists[i]; break; }
    }
    if (!targetList && !gk) { targetList = lipState.mouthList; }
    if (!targetList || !targetList.items) { return false; }
    var item = lipMouthMapFindIn(targetList.items, key);
    if (!item || item.isSelected) { return false; }
    item.isSelected = true;
    lipPaintMouthItem(item);
    return true;
}

// 不是当前生效的分组时，有缓存帧就顺手把缓存映射也更新掉，切过去就能直接用；
// 改的是另一套嘴（和当前生效分组不同）就先不动缓存，等切过去再按新分组的指定重建~
function lipMouthMapRefreshActorCache(actorKey, groupKey) {
    var activeGroup = (actorKey === lipUstActorKey())
        ? lipMouthGroupKey(lipState.mouthList)
        : ((lipState.actorMouthGroupKeys && lipState.actorMouthGroupKeys[actorKey]) || "");
    if (groupKey != null && String(groupKey) !== "" && activeGroup && String(groupKey) !== activeGroup) { return; }
    var frames = lipState.actorMouthFrames && lipState.actorMouthFrames[actorKey];
    if (!frames || !frames.length || !window.LipUst || typeof window.LipUst.resolveMouthMap !== "function") { return; }
    if (!lipState.actorMouthMaps || typeof lipState.actorMouthMaps !== "object") {
        lipState.actorMouthMaps = {};
    }
    lipState.actorMouthMaps[actorKey] = window.LipUst.resolveMouthMap(actorKey, frames,
        lipUstPicksForGroup(actorKey, activeGroup, false)) || {};
}

// 点素材卡片：指定给这个分组的这一行元音；再点一次已经手动指定的卡片就退回内置对照表~
function lipOnMouthMapPick(groupKey, vowel, key) {
    var d = lipMouthMapDialog;
    var actorKey = d ? d.actorKey : lipUstActorKey();
    var gk = String(groupKey == null ? "" : groupKey);
    var group = null;
    if (d && d.groups) {
        for (var gi = 0; gi < d.groups.length; gi++) {
            if (String(d.groups[gi].key) === gk) { group = d.groups[gi]; break; }
        }
    }
    var items = group ? group.items : lipMouthMapAllItems();
    var picks = lipUstPicksForGroup(actorKey, gk, true);
    var curMap = (d && d.maps && d.maps[gk]) ? d.maps[gk] : {};
    var eff = curMap[vowel] || null;
    var pickItem = picks[vowel] ? lipMouthMapFindIn(items, picks[vowel]) : null;
    var isManual = !!(pickItem && eff && lipMouthItemKey(pickItem) === lipMouthItemKey(eff));
    var manualKey = "";
    if (isManual && lipMouthItemKey(pickItem) === String(key)) {
        delete picks[vowel];
    } else if (!isManual && eff && lipMouthItemKey(eff) === String(key)) {
        // 点的就是内置对照表预选的那一帧：保持自动，不额外锁成手动指定~
        lipUstPruneActorPicks(actorKey);
        lipMouthMapRenderDialog();
        return;
    } else {
        picks[vowel] = String(key);
        manualKey = String(key);
    }
    lipUstPruneActorPicks(actorKey);
    var current = actorKey === lipUstActorKey();
    if (current) {
        var activeGroup = lipMouthGroupKey(lipState.mouthList);
        var isActive = (gk === activeGroup) || (!activeGroup && !gk);
        var needStatic = false;
        if (manualKey) {
            needStatic = lipMouthMapEnsureLiveChecked(gk, manualKey);
        }
        if (isActive) {
            if (needStatic) {
                lipRefreshMouthLists(); // 会把刚勾上的帧收进 mouthFrames，顺手重建映射
            } else {
                lipUstResolveMouthMap();
            }
            lipUstUpdateStatus();
            if (needStatic) { lipRefreshStatic(); }
            lipDrawPreviewNow(true);
        }
    } else {
        lipMouthMapRefreshActorCache(actorKey, gk);
    }
    lipMouthMapRenderDialog();
    // 开了自动保存的话，改完立刻触发一轮比对，别等四秒~
    if (typeof window.zseProjAutoTick === "function") { window.zseProjAutoTick(); }
}

// 把当前立绘的手动指定全部清掉，回到内置对照表（弹窗里每行会重新预选对照表那一帧）~
function lipClearMouthMapPicks() {
    var actorKey = (lipMouthMapDialog && lipMouthMapDialog.actorKey) ? lipMouthMapDialog.actorKey : lipUstActorKey();
    if (lipState.ustMouthPicks) { delete lipState.ustMouthPicks[actorKey]; }
    if (actorKey === lipUstActorKey()) {
        lipUstResolveMouthMap();
        lipUstUpdateStatus();
        lipDrawPreviewNow(true);
    } else {
        lipMouthMapRefreshActorCache(actorKey, null);
    }
    lipMouthMapRenderDialog();
    if (typeof window.zseProjAutoTick === "function") { window.zseProjAutoTick(); }
    tip("已恢复自动匹配");
}

// 项目文件里读回来的 UST 设置：手动指定整份换上，开关 / 偏移也同步。
// 乐谱本体不在项目里（只记了文件名和偏移），所以这里不碰 ustTrack~
function lipApplyProjectUst(ust) {
    ust = ust || {};
    lipState.ustMouthPicks = lipSanitizeUstMouthPicks(ust.mouthPicks);
    if (typeof ust.enabled === "boolean") {
        lipState.ustEnabled = ust.enabled;
        var cb = document.getElementById("input_lipUstEnabled");
        if (cb) { cb.checked = ust.enabled; }
        lipSyncSwitchStyle("lipUstEnabled", ust.enabled);
    }
    lipSyncMouthGroupLock();
    if (ust.offset !== undefined && ust.offset !== null && ust.offset !== ""
        && isFinite(Number(ust.offset))) {
        lipState.ustOffset = Math.round(Number(ust.offset));
    }
    // 每个立绘的映射缓存都作废，免得旧手动指定留在缓存里
    lipState.actorMouthMaps = {};
    lipUstResolveMouthMap();
    lipUstUpdateStatus();
    lipDrawPreviewNow(true);
}

// 查询某一时刻该用哪个元音；没导入 ust 或用户关掉时返回 null，回落到按响度
function lipVowelAt(t) {
    if (!lipState.ustEnabled || !lipState.ustTrack || !window.LipUst) { return null; }
    return window.LipUst.vowelAt(lipState.ustTrack, t || 0, lipState.ustOffset);
}

// 把当前偏移写回输入框：没导入乐谱时压灰禁用；正在输入时先别抢用户打的字~
function lipUstSyncOffsetInput() {
    var input = document.getElementById("input_lipUstOffset");
    if (!input) { return; }
    var hasTrack = !!lipState.ustTrack;
    input.disabled = !hasTrack;
    if (document.activeElement === input) { return; }
    input.value = String(hasTrack ? Math.round(lipState.ustOffset || 0) : 0);
}

// 输入框改一下就立刻按新偏移重算口型；空串 / 只敲了个负号先不动，等失焦再规整
function lipOnUstOffsetInput(input) {
    if (!input || !lipState.ustTrack) { return; }
    var raw = String(input.value).trim();
    if (!raw || raw === "-" || raw === "+") { return; }
    var v = Number(raw);
    if (!isFinite(v)) { return; }
    lipState.ustOffset = Math.round(v);
    lipUstUpdateStatus();
    lipDrawPreviewNow(true);
}

// 回车 / 失焦时收尾：非法输入退回当前偏移，合法输入规整成整数写回
function lipCommitUstOffset(input) {
    if (!input) { return; }
    if (!lipState.ustTrack) {
        input.value = "0";
        input.disabled = true;
        return;
    }
    var raw = String(input.value).trim();
    var v = raw ? Number(raw) : NaN;
    if (!isFinite(v)) { v = lipState.ustOffset || 0; }
    lipState.ustOffset = Math.round(v);
    input.value = String(lipState.ustOffset);
    lipUstUpdateStatus();
    lipDrawPreviewNow(true);
}

function lipUstUpdateStatus() {
    lipUstSyncOffsetInput();
    var el = document.getElementById("text_lipUstStatus");
    if (!el) { lipMouthMapSyncUi(); return; }
    var say = (typeof lipT === "function") ? lipT : function (s) { return s; };
    if (!lipState.ustTrack) {
        // 导入失败时把原因留在这一行，别悄悄退回响度判断让用户以为导入成功了~
        el.textContent = say(lipState.ustError || "未导入乐谱：现在按响度判断口型");
        lipMouthMapSyncUi();
        return;
    }
    var mapped = Object.keys(lipState.ustMouthMap || {}).length;
    el.textContent = say("乐谱 " + (lipState.ustNoteCount || 0) + " 个音符 / "
        + (lipState.ustTempo || "-") + " BPM，偏移 " + Math.round(lipState.ustOffset || 0)
        + " ms，对上 " + mapped + " 个元音素材" + (lipState.ustEnabled ? "" : "（已关闭）"));
    lipMouthMapSyncUi();
}
// ============================================================
// 五、选择音频 / 播放控制
// ============================================================

function lipPickAudio() {
    document.getElementById("input_lipAudio").click();
}

// 读取并分析音频
function lipLoadFile(file) {
    lipPause();
    var reqId = ++lipState.loadReq;
    lipState.file = file;
    lipState.envelope = null;
    lipState.duration = 0;
    lipState.audioBuffer = null;
    document.getElementById("text_lipAudioName").textContent = file.name;
    document.getElementById("text_lipAudioName").title = file.name;
    lipSetStatus("正在读取音频...");
    showLoading("正在读取音频...");

    var audio = lipGetAudioEl();
    if (lipState.objectUrl) {
        URL.revokeObjectURL(lipState.objectUrl);
        lipState.objectUrl = "";
    }
    lipState.objectUrl = URL.createObjectURL(file);
    audio.src = lipState.objectUrl;
    audio.load();

    lipDecodeAudio(file).then(function (buffer) {
        if (reqId !== lipState.loadReq) { return; } // 用户又换了文件
        lipState.audioBuffer = buffer;
        lipState.duration = buffer.duration;
        lipSetStatus("正在分析口型...（" + buffer.duration.toFixed(1) + " 秒）");
        setLoadingText("正在分析口型...（" + buffer.duration.toFixed(1) + " 秒）");
        // 分析是同步计算，先让界面刷新一下提示文字
        return lipYield().then(function () {
            if (reqId !== lipState.loadReq) { return; }
            lipState.envelope = lipBuildEnvelope(buffer);
            lipUstAutoAlign();
            lipUstUpdateStatus();
            if (reqId !== lipState.loadReq) { return; }
            lipState.smooth = 0;
            lipBuildBlinkWindows();   // 时长定了，重排眨眼时刻表
            lipDrawPreviewNow(true);
            lipUpdateProgress(0);
            lipResetRegions(true); // 新音频：区间重置成一个铺满轨道的默认区间
            // 默认区间铺好之后再发信号：项目文件（zseProj.js）要靠它把项目里的区间确定性地补上，
            // 光等 envelope 会早一步，套上去的区间又被这里的 lipResetRegions 冲掉
            document.dispatchEvent(new CustomEvent("zse:lip-audio-ready"));
            lipSetStatus("分析完成：" + buffer.duration.toFixed(1) + " 秒，可以播放预览了的说~");
            hideLoading();
            tip("音频分析完成");
        });
    }).catch(function (err) {
        console.error("音频解析失败", err);
        if (reqId !== lipState.loadReq) { return; }
        lipSetStatus("音频解析失败，请换成 mp3 / wav / m4a 试试");
        hideLoading();
        tip("音频解析失败", 3000, "#ff6b6b");
    });
}

// 让 <audio> 走 AudioContext，这样录视频时才能抓到音轨（只创建一次）
function lipEnsureMediaSource() {
    var audio = lipGetAudioEl();
    if (lipState.mediaSource) { return lipState.mediaSource; }
    var ctx = lipGetAudioCtx();
    lipState.mediaSource = ctx.createMediaElementSource(audio);
    lipState.mediaSource.connect(ctx.destination); // 仍然从扬声器播放
    return lipState.mediaSource;
}

function lipTogglePlay() {
    if (lipState.playing) { lipPause(); }
    else { lipPlay(); }
}

function lipPlay() {
    var audio = lipGetAudioEl();
    if (!audio.src) { tip("请先选择一段音频"); return; }
    if (!lipState.envelope) { tip("音频还在分析中，请稍等"); return; }
    try {
        var ctx = lipGetAudioCtx();
        if (ctx.state === "suspended") { ctx.resume(); }
        lipEnsureMediaSource();
    } catch (e) {
        console.warn("音频路由失败", e);
    }
    var dur = lipState.duration || audio.duration || 0;
    if (dur > 0 && audio.currentTime >= dur - 0.03) { audio.currentTime = 0; }

    lipState.playing = true;
    lipBuildBlinkWindows();   // 从头播时重排一次，预览和导出的眨眼时刻始终一致
    lipState.smooth = lipOpennessAt(audio.currentTime || 0);
    document.getElementById("button_lipPlay").innerHTML = "暂停";
    // 先启动动画循环，再开始播放：避免个别 WebView 里 play() 的 Promise 迟迟不 resolve
    // 导致预览不刷新（导出不依赖这个循环，但预览需要）
    lipStartLoop();
    audio.play().catch(function (err) {
        lipState.playing = false;
        if (lipState.rafId) {
            cancelAnimationFrame(lipState.rafId);
            lipState.rafId = 0;
        }
        document.getElementById("button_lipPlay").innerHTML = "播放";
        tip("播放失败：" + (err && err.message ? err.message : err));
    });
}

// 暂停（保留当前画面）
function lipPause() {
    var audio = lipGetAudioEl();
    lipState.playing = false;
    if (audio) { try { audio.pause(); } catch (e) { } }
    if (lipState.rafId) {
        cancelAnimationFrame(lipState.rafId);
        lipState.rafId = 0;
    }
    var btn = document.getElementById("button_lipPlay");
    if (btn) { btn.innerHTML = "播放"; }
    lipDrawPreviewNow(true);
}

// 停止（回到开头）
function lipStopPlayback() {
    var audio = lipGetAudioEl();
    lipState.playing = false;
    if (audio) {
        try { audio.pause(); audio.currentTime = 0; } catch (e) { }
    }
    if (lipState.rafId) {
        cancelAnimationFrame(lipState.rafId);
        lipState.rafId = 0;
    }
    var btn = document.getElementById("button_lipPlay");
    if (btn) { btn.innerHTML = "播放"; }
    lipState.smooth = 0;
    lipDrawPreviewNow(true);
    lipUpdateProgress(0);
}

// 播放时的动画循环：更新预览、进度，录制时顺便画导出帧
function lipStartLoop() {
    if (lipState.rafId) { return; }
    lipState.lastTick = performance.now();
    function step(now) {
        if (!lipState.playing) { lipState.rafId = 0; return; }
        var dt = (now - lipState.lastTick) / 1000;
        lipState.lastTick = now;
        if (!(dt > 0)) { dt = 0.016; }
        if (dt > 0.1) { dt = 0.1; }

        var audio = lipGetAudioEl();
        var t = audio.currentTime || 0;
        var target = lipOpennessAt(t);
        // 平滑参数越大，嘴型变化越柔和
        var tau = 0.02 + lipState.smoothLevel * 0.18;
        var k = 1 - Math.exp(-dt / tau);
        lipState.smooth += (target - lipState.smooth) * k;

        lipDrawPreviewNow(false);
        // 手动录屏：全屏舞台同步绘制当前口型（背景色由遮罩负责）
        if (lipManual.active) { lipDrawManualFrame(t); }
        lipState.lastFrameAt = now;
        if (lipState.recording) {
            // 按设置的导出帧率更新录像画布：rAF 通常有 60Hz，不能每帧都画，
            // 否则低帧率设置会被实际绘制带偏；这里按帧间隔节流。
            var frameGap = 1000 / (lipState.exportFps || 60);
            if (!lipState.exportLastDrawAt || now - lipState.exportLastDrawAt >= frameGap - 1) {
                lipDrawExportFrame(t);
                lipState.exportLastDrawAt = now;
            }
            lipSetExportGenProgress("录制中", lipState.duration > 0 ? t / lipState.duration * 100 : 0);
        }
        lipUpdateProgress(t);
        lipState.rafId = requestAnimationFrame(step);
    }
    lipState.rafId = requestAnimationFrame(step);
}

function lipUpdateProgress(t) {
    var dur = lipState.duration || (lipGetAudioEl().duration || 0);
    var slider = document.getElementById("input_lipProgress");
    if (slider && dur > 0) {
        slider.value = Math.round(lipClamp(t / dur, 0, 1) * 1000);
    }
    var text = document.getElementById("text_lipTime");
    if (text) {
        text.innerHTML = (t || 0).toFixed(1) + " / " + (dur || 0).toFixed(1) + "s";
    }
    // 拖动条：已播放部分的填充 + 播放头（片段色块叠在同一条拖动条上）
    var fill = document.getElementById("lipTimelineFill");
    if (fill) {
        fill.style.width = (dur > 0 ? lipClamp(t / dur, 0, 1) * 100 : 0) + "%";
    }
    var head = document.getElementById("lipRegionPlayhead");
    if (head) {
        head.style.left = (dur > 0 ? lipClamp(t / dur, 0, 1) * 100 : 0) + "%";
    }
    // 播放/定位进入某条区间：自动把这条区间设为当前编辑目标（拖动条上的色块变成选中态）
    var active = lipFindRegion(t);
    if (active && active.id !== lipState.selectedRegionId) {
        lipState.selectedRegionId = active.id;
        lipApplySelection();
    }
    lipMarkActiveRegion(t);
    // 时间轴放大后让播放头保持在可视范围内（未放大时不需要处理）
    if (lipState.zoom > 1.001) { lipKeepPlayheadVisible(); }
}

// ---------- 时间轴缩放 ----------
// 放大后轨道内容整体变宽，放进横向滚动容器里；播放/定位时自动跟随播放头
var LIP_ZOOM_MIN = 1;
var LIP_ZOOM_MAX = 8;

// 设置缩放倍数（1~8，1 表示整条轨道铺满）
function lipSetZoom(z) {
    z = lipClamp(Number(z) || 1, LIP_ZOOM_MIN, LIP_ZOOM_MAX);
    lipState.zoom = z;
    var bar = document.getElementById("lipTimelineBar");
    if (bar) { bar.style.width = (z * 100) + "%"; }
    var slider = document.getElementById("input_lipZoom");
    if (slider && Number(slider.value) !== Math.round(z * 100)) {
        slider.value = String(Math.round(z * 100));
    }
    lipKeepPlayheadVisible();
}

// 放大/缩小按钮：每次加减 0.5 倍
function lipZoomStep(dir) {
    lipSetZoom(lipState.zoom + (dir > 0 ? 0.5 : -0.5));
}

// 保证播放头在可视范围内（放大后轨道可能超出容器宽度）
function lipKeepPlayheadVisible() {
    var scroll = document.getElementById("lipTimelineScroll");
    var bar = document.getElementById("lipTimelineBar");
    if (!scroll || !bar) { return; }
    var dur = lipState.duration || 0;
    var contentW = bar.offsetWidth;
    if (!(dur > 0) || contentW <= scroll.clientWidth + 1) {
        scroll.scrollLeft = 0;
        return;
    }
    var px = lipClamp(lipCurrentTime() / dur, 0, 1) * contentW;
    var left = scroll.scrollLeft;
    var right = left + scroll.clientWidth;
    // 播放头超出可视区时才滚动，避免每帧来回抖动
    if (px < left + 10) {
        scroll.scrollLeft = Math.max(0, px - scroll.clientWidth * 0.5);
    }
    else if (px > right - 10) {
        scroll.scrollLeft = Math.min(contentW - scroll.clientWidth, px - scroll.clientWidth * 0.5);
    }
}

// 导出时把一帧画到录像画布（蓝底）
function lipDrawExportFrame(t) {
    if (!lipState.exportCtx) { return; }
    lipDrawScene(lipState.exportCtx, lipState.exportW, lipState.exportH, lipOpennessAt(t), lipState.exportBg, t);
}

// ============================================================
// 六、导出 GIF（GIF89a + LZW，透明背景）
// ============================================================

// 下载 Blob：HBuilder 打包环境走和立绘 PNG 一样的通道（写入文件后存相册）；
// 普通浏览器才用 <a download>，因为安卓 WebView 里它是无效的。
// onDone / onFail 是保存结果回调：真存好了才报完成，失败也要把原因带回去，
// 别让导出面板一直停在「保存中」或者提前亮出「完成」的说~
function lipDownloadBlob(blob, filename, onDone, onFail) {
    var hasPlus = typeof plus !== "undefined" && !!plus.io;
    console.log("[lipExport] 保存入口：filename=" + filename
        + "，大小=" + (blob ? blob.size : "?") + " 字节"
        + "，type=" + (blob ? blob.type : "?")
        + "，plus.io=" + hasPlus
        + "，plus.android=" + (typeof plus !== "undefined" && !!plus.android)
        + "，plus.gallery=" + (typeof plus !== "undefined" && !!plus.gallery));
    if (hasPlus) {
        lipSaveBlobToAlbum(blob, filename, onDone, onFail);
        return;
    }

    // 桌面浏览器下载拿不到真实写入进度，保存阶段先推到 20%，点下下载再补满
    lipShowSaveProgress("保存中");
    lipSetSaveProgress(20);
    var url = "";
    var a = null;
    try {
        url = URL.createObjectURL(blob);
        a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
    } catch (e) {
        // 连下载都没点起来就别装作成功，收拾干净后把原因交给调用方
        if (url) { try { URL.revokeObjectURL(url); } catch (e2) { } }
        if (a && a.remove) { try { a.remove(); } catch (e3) { } }
        lipHideSaveProgress();
        console.error("下载失败", e);
        if (typeof onFail === "function") { onFail(lipErrText(e)); }
        return;
    }
    lipSetSaveProgress(100);
    lipSetExportStatus("下载已开始：" + filename);
    lipHideExportProgressLater(800);
    setTimeout(function () {
        URL.revokeObjectURL(url);
        a.remove();
    }, 10000);
    if (typeof onDone === "function") { onDone(); }
}

// 策略 3：Java 端流式解码，不经过 JS 的 byte[]。
// 1) base64 文本按块写入临时 .b64 文件，每写完一块上报真实进度（15%→45%）；
// 2) 再用 Base64InputStream 逐块解码到目标文件，每块之间让出主线程并上报进度（45%→90%）。
function lipWriteBase64ByStream(base64, absPath, dir, tempName, expectedSize, callback) {
    var TEMP_CHUNK = 262144; // 256K 字符一块，减少 FileWriter 往返
    var IO_BUFFER = 262144; // 256KB Java 缓冲区，减少 read/write 往返
    console.log("[lipExport] 流式参数：临时块 " + TEMP_CHUNK + " 字符，解码缓冲 " + IO_BUFFER + " 字节");

    function finish(res, tmpEntry) {
        if (tmpEntry) {
            try { tmpEntry.remove(function () { }, function () { }); } catch (e) { }
        }
        if (callback) { callback(res); }
    }

    function verifyAndFinish(tmpEntry, copied, method) {
        var len = -1;
        try {
            var File = plus.android.importClass("java.io.File");
            len = Number(new File(absPath).length());
        } catch (e1) { }
        console.log("[lipExport] 流式解码完成：共写入 " + copied + " 字节，文件 " + len + " 字节");
        if (len <= 0) {
            finish({ ok: false, reason: "流式解码后文件大小为 " + len }, tmpEntry);
            return;
        }
        if (expectedSize > 0 && len !== expectedSize) {
            finish({ ok: false, reason: "流式解码长度不符：写入 " + len + "，预期 " + expectedSize }, tmpEntry);
            return;
        }
        lipSetSaveProgress(90);
        finish({ ok: true, len: len, method: method }, tmpEntry);
    }

    // 拿不到缓冲区时的后备：Files.copy 一次完成，期间无法上报细粒度进度
    function decodeByFilesCopy(tmpEntry, tmpPath) {
        var fin = null, bin = null, out = null;
        try {
            var FileInputStream = plus.android.importClass("java.io.FileInputStream");
            var FileOutputStream = plus.android.importClass("java.io.FileOutputStream");
            var Base64InputStream = plus.android.importClass("android.util.Base64InputStream");
            var Files = plus.android.importClass("java.nio.file.Files");
            fin = new FileInputStream(tmpPath);
            bin = new Base64InputStream(fin, 0);
            out = new FileOutputStream(absPath);
            var copied = Number(Files.copy(bin, out));
            out.close(); out = null;
            bin.close(); bin = null;
            fin.close(); fin = null;
            verifyAndFinish(tmpEntry, copied, "Java 流式解码（Files.copy）");
        } catch (e) {
            if (out) { try { out.close(); } catch (e3) { } }
            if (bin) { try { bin.close(); } catch (e4) { } }
            if (fin) { try { fin.close(); } catch (e5) { } }
            finish({ ok: false, reason: "流式解码异常：" + lipErrText(e) }, tmpEntry);
        }
    }

    function decodeByBuffer(tmpEntry, tmpPath) {
        var fin = null, bin = null, out = null;
        try {
            var FileInputStream = plus.android.importClass("java.io.FileInputStream");
            var FileOutputStream = plus.android.importClass("java.io.FileOutputStream");
            var Base64InputStream = plus.android.importClass("android.util.Base64InputStream");
            var buf = lipMakeJavaByteBuffer(IO_BUFFER);
            if (!buf) { throw new Error("无法创建 Java byte[] 缓冲区"); }
            fin = new FileInputStream(tmpPath);
            bin = new Base64InputStream(fin, 0);
            out = new FileOutputStream(absPath);

            var copied = 0;
            var lastPct = 45;
            function step() {
                var n = 0;
                try {
                    n = bin.read(buf);
                } catch (eRead) {
                    closeAll();
                    finish({ ok: false, reason: "读取解码数据失败：" + lipErrText(eRead) }, tmpEntry);
                    return;
                }
                if (n > 0) {
                    try {
                        out.write(buf, 0, n);
                    } catch (eWrite) {
                        closeAll();
                        finish({ ok: false, reason: "写入解码数据失败：" + lipErrText(eWrite) }, tmpEntry);
                        return;
                    }
                    copied += n;
                    var ratio = expectedSize > 0 ? Math.min(1, copied / expectedSize) : 0;
                    var pct = 45 + Math.round(ratio * 45);
                    if (pct > lastPct) {
                        lastPct = pct;
                        lipSetSaveProgress(pct, "解码写入中");
                    }
                    setTimeout(step, 0); // 让出主线程，进度条才能真正刷新
                    return;
                }
                if (n === 0) {
                    setTimeout(step, 0);
                    return;
                }
                closeAll();
                verifyAndFinish(tmpEntry, copied, "Java 流式解码（缓冲区逐块）");
            }
            function closeAll() {
                if (out) { try { out.flush(); out.close(); } catch (e6) { } out = null; }
                if (bin) { try { bin.close(); } catch (e7) { } bin = null; }
                if (fin) { try { fin.close(); } catch (e8) { } fin = null; }
            }
            step();
        } catch (e) {
            if (out) { try { out.close(); } catch (e3) { } }
            if (bin) { try { bin.close(); } catch (e4) { } }
            if (fin) { try { fin.close(); } catch (e5) { } }
            console.warn("[lipExport] 缓冲区解码不可用，退回 Files.copy：" + lipErrText(e));
            decodeByFilesCopy(tmpEntry, tmpPath);
        }
    }

    try {
        dir.getFile(tempName, { create: true }, function (tmpEntry) {
            tmpEntry.createWriter(function (writer) {
                var written = 0;
                function writeNext() {
                    if (written >= base64.length) {
                        var tmpPath = lipEntryAbsPath(tmpEntry);
                        if (!tmpPath) {
                            finish({ ok: false, reason: "无法推导临时 base64 文件路径" }, tmpEntry);
                            return;
                        }
                        console.log("[lipExport] 临时 base64 文件已写入：" + tmpPath
                            + "，共 " + base64.length + " 字符，分块 " + Math.ceil(base64.length / TEMP_CHUNK));
                        // 核对临时文件长度，确认分块写入没有互相覆盖
                        try {
                            var TmpFile = plus.android.importClass("java.io.File");
                            var tmpLen = Number(new TmpFile(tmpPath).length());
                            if (tmpLen !== base64.length) {
                                finish({ ok: false, reason: "临时 base64 文件长度不符：写入 " + tmpLen + "，预期 " + base64.length }, tmpEntry);
                                return;
                            }
                        } catch (eTmp) {
                            console.warn("[lipExport] 读取临时文件长度失败：" + lipErrText(eTmp));
                        }
                        lipSetSaveProgress(45, "解码写入中");
                        console.log("[lipExport] 开始 Java 解码：缓冲 " + IO_BUFFER + " 字节");
                        decodeByBuffer(tmpEntry, tmpPath);
                        return;
                    }
                    var take = Math.min(TEMP_CHUNK, base64.length - written);
                    take -= take % 4;
                    if (take <= 0) { take = base64.length - written; }
                    var chunk = base64.substring(written, written + take);
                    writer.onwrite = function () {
                        written += take;
                        var ratio = written / base64.length;
                        lipSetSaveProgress(15 + Math.round(ratio * 30), "写入临时文件中");
                        writeNext();
                    };
                    writer.onerror = function (err) {
                        finish({ ok: false, reason: "写入临时 base64 文件失败：" + lipErrText(err) }, tmpEntry);
                    };
                    try {
                        // 不主动 seek：plus.io FileWriter 每次写入后指针会自动后移，连续写即追加
                        writer.write(chunk);
                    } catch (eWrite2) {
                        finish({ ok: false, reason: "写入临时 base64 文件异常：" + lipErrText(eWrite2) }, tmpEntry);
                    }
                }
                writeNext();
            }, function (err) {
                finish({ ok: false, reason: "创建临时文件写入器失败：" + lipErrText(err) }, tmpEntry);
            });
        }, function (err) {
            finish({ ok: false, reason: "创建临时 base64 文件失败：" + lipErrText(err) }, null);
        });
    } catch (e) {
        finish({ ok: false, reason: "流式解码准备失败：" + lipErrText(e) }, null);
    }
}

// 生成不重名的文件名：加时间戳，避免覆盖上一次导出的说~
function lipUniqueFileName(filename) {
    var dot = filename.lastIndexOf(".");
    var base = dot > 0 ? filename.slice(0, dot) : filename;
    var ext = dot > 0 ? filename.slice(dot) : "";
    var d = new Date();
    function pad(n, len) {
        var s = String(n);
        while (s.length < (len || 2)) { s = "0" + s; }
        return s;
    }
    var stamp = d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate())
        + "_" + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds())
        + pad(d.getMilliseconds(), 3);
    return base + "_" + stamp + ext;
}

// 统一的错误文字，方便控制台和提示里看清原因
function lipErrText(err) {
    if (!err) { return "未知错误"; }
    if (typeof err === "string") { return err; }
    return err.message || err.msg || (err.code != null ? "code=" + err.code : "未知错误");
}

// Blob 转 base64（去掉 data:xxx;base64, 前缀和所有空白字符）
function lipBlobToBase64(blob) {
    return new Promise(function (resolve, reject) {
        var reader = new FileReader();
        reader.onload = function () {
            var s = String(reader.result || "");
            var comma = s.indexOf(",");
            if (comma >= 0) { s = s.slice(comma + 1); }
            s = s.replace(/\s+/g, "");
            resolve(s);
        };
        reader.onerror = function () {
            reject(reader.error || new Error("FileReader 读取失败"));
        };
        reader.readAsDataURL(blob);
    });
}

// 用指定的解码函数按 chunkSize 分段写入（按 4 字符对齐），返回 { ok, len, chunks, chunkSize, reason }
// 这正是当年真机导出成功的写法：android.util.Base64 / 分段 2048 / 分段校验，
// 别改回“先探测再只写一个分段”的做法——探测只写一小段，不能代表整份写入正确~
function lipWriteChunksWithDecoder(base64, absPath, chunkSize, decodeFn, expectedSize) {
    var out = null;
    try {
        var FileOutputStream = plus.android.importClass("java.io.FileOutputStream");
        out = new FileOutputStream(absPath); // 覆盖写：上一次失败留下的内容会被清掉
        var pos = 0;
        var chunks = 0;
        // 同一个 FileOutputStream 连续 write，不 seek：流自身游标会一直向后，等于追加
        while (pos < base64.length) {
            var take = Math.min(chunkSize - (chunkSize % 4), base64.length - pos);
            take -= take % 4; // 保证每段都是完整的 base64 4 字符组
            if (take <= 0) { take = base64.length - pos; } // 兜底：最后不足 4 字符
            var chunk = base64.substring(pos, pos + take);
            var bytes = decodeFn(chunk);
            if (!bytes) {
                try { out.close(); } catch (e1) { }
                return { ok: false, reason: "第 " + (chunks + 1) + " 段 decode 返回 null（分段 " + chunkSize + "）" };
            }
            out.write(bytes);
            chunks++;
            pos += take;
        }
        out.flush();
        out.close();
        out = null;

        var len = -1;
        try {
            var File = plus.android.importClass("java.io.File");
            len = new File(absPath).length();
            if (len !== -1) { len = Number(len); }
        } catch (e2) {
            console.warn("[lipExport] 读取写入后文件大小失败：" + lipErrText(e2));
        }
        if (len <= 0) {
            return { ok: false, reason: "写入后文件大小为 " + len + " 字节" };
        }
        if (expectedSize > 0 && len !== expectedSize) {
            return { ok: false, reason: "文件长度不符：写入 " + len + "，预期 " + expectedSize };
        }
        return { ok: true, len: len, chunks: chunks, chunkSize: chunkSize };
    } catch (e) {
        if (out) { try { out.close(); } catch (e3) { } }
        return { ok: false, reason: lipErrText(e) };
    }
}

// 用 android.util.Base64 解码写盘，分段从大到小试，哪档能过就用哪档
function lipWriteWithAndroidBase64(base64, absPath, expectedSize) {
    var errors = [];
    var B64 = plus.android.importClass("android.util.Base64");
    var sizes = [32768, 8192, 2048, 256];
    for (var i = 0; i < sizes.length; i++) {
        var size = sizes[i];
        var res = lipWriteChunksWithDecoder(base64, absPath, size, function (chunk) {
            return B64.decode(chunk, 0);
        }, expectedSize);
        if (res.ok) {
            res.method = "android.util.Base64";
            return res;
        }
        var line = "android.util.Base64 分段 " + size + " 失败：" + res.reason;
        console.warn("[lipExport] " + line);
        errors.push(line);
    }
    return { ok: false, errors: errors };
}

// 换成 java.util.Base64 再试一遍，万一这版 WebView 的 android.util.Base64 桥有问题
function lipWriteWithJavaBase64(base64, absPath, expectedSize) {
    var errors = [];
    var JB64 = plus.android.importClass("java.util.Base64");
    var decoder = JB64.getDecoder();
    var sizes = [8192, 2048, 256];
    for (var i = 0; i < sizes.length; i++) {
        var size = sizes[i];
        var res = lipWriteChunksWithDecoder(base64, absPath, size, function (chunk) {
            return decoder.decode(chunk);
        }, expectedSize);
        if (res.ok) {
            res.method = "java.util.Base64";
            return res;
        }
        var line = "java.util.Base64 分段 " + size + " 失败：" + res.reason;
        console.warn("[lipExport] " + line);
        errors.push(line);
    }
    return { ok: false, errors: errors };
}

// 把 base64 写进 absPath：先试 android.util.Base64，不行再换 java.util.Base64
function lipWriteBase64ToFile(base64, absPath, expectedSize) {
    if (typeof plus === "undefined" || !plus.android) {
        return { ok: false, errors: ["当前环境没有 plus.android"] };
    }
    if (!base64) {
        return { ok: false, errors: ["base64 内容为空"] };
    }

    var errors = [];
    try {
        var r1 = lipWriteWithAndroidBase64(base64, absPath, expectedSize);
        if (r1.ok) {
            console.log("[lipExport] 写入成功：" + r1.method + "，分段 " + r1.chunkSize
                + " 字符，共 " + r1.chunks + " 段，文件 " + r1.len + " 字节");
            return r1;
        }
        errors = errors.concat(r1.errors || []);
    } catch (e1) {
        var l1 = "android.util.Base64 异常：" + lipErrText(e1);
        console.error("[lipExport] " + l1);
        errors.push(l1);
    }

    try {
        var r2 = lipWriteWithJavaBase64(base64, absPath, expectedSize);
        if (r2.ok) {
            console.log("[lipExport] 写入成功：" + r2.method + "，分段 " + r2.chunkSize
                + " 字符，共 " + r2.chunks + " 段，文件 " + r2.len + " 字节");
            return r2;
        }
        errors = errors.concat(r2.errors || []);
    } catch (e2) {
        var l2 = "java.util.Base64 异常：" + lipErrText(e2);
        console.error("[lipExport] " + l2);
        errors.push(l2);
    }

    return { ok: false, errors: errors };
}

// 没有 Native.js 时的兜底：用 plus.io 的 FileWriter 写 Blob
function lipWriteBlobByWriter(blob, entry, callback) {
    entry.createWriter(function (writer) {
        writer.onwrite = function () {
            // 写回调成功不代表真的写进了内容，再查一次文件大小，0 字节按失败处理
            entry.file(function (file) {
                console.log("[lipExport] FileWriter 兜底写入后文件大小：" + file.size + " 字节");
                callback(file.size > 0);
            }, function (err) {
                console.warn("[lipExport] 兜底写入后读取文件大小失败：" + lipErrText(err));
                callback(true);
            });
        };
        writer.onerror = function (err) {
            console.error("[lipExport] FileWriter 兜底写入失败：" + lipErrText(err));
            callback(false);
        };
        try {
            writer.write(blob);
        } catch (e) {
            console.error("[lipExport] FileWriter.write 异常：" + lipErrText(e));
            callback(false);
        }
    }, function (err) {
        console.error("[lipExport] createWriter 失败：" + lipErrText(err));
        callback(false);
    });
}

// 建一块 Java byte[]，流式解码用（不同 WebView 的桥写法不太一样，两种都试一下）
function lipMakeJavaByteBuffer(size) {
    try {
        var ArrayCls = plus.android.importClass("java.lang.reflect.Array");
        var ByteCls = plus.android.importClass("java.lang.Byte");
        return ArrayCls.newInstance(ByteCls.TYPE, size);
    } catch (e1) {
        try {
            return plus.android.newObject("[B", size);
        } catch (e2) {
            return null;
        }
    }
}

// entry.fullPath 在真机上已经是 /storage/... 绝对路径；不是的话再从 toLocalURL 推导
function lipEntryAbsPath(entry) {
    var full = String(entry.fullPath || "");
    if (full.charAt(0) === "/") { return full; }
    var local = String(entry.toLocalURL() || "");
    if (local.indexOf("file://") === 0) { local = local.substring(7); }
    try { local = decodeURIComponent(local); } catch (e) { }
    if (local.charAt(0) === "/") { return local; }
    return "";
}

// requestFileSystem 的常量在真机上是数字（如 PUBLIC_DOWNLOADS = 4），日志里转成可读名字
function lipRootLabel(rootConst) {
    try {
        if (rootConst === plus.io.PUBLIC_DOWNLOADS) { return "PUBLIC_DOWNLOADS"; }
        if (rootConst === plus.io.PRIVATE_DOC) { return "PRIVATE_DOC"; }
        if (rootConst === plus.io.PUBLIC_DOCUMENTS) { return "PUBLIC_DOCUMENTS"; }
    } catch (e) { }
    return String(rootConst);
}

// 把 Blob 写进 _downloads，再交给相册保存（参考 scrpit.js 里立绘 PNG 的保存方式）
function lipSaveBlobToAlbum(blob, filename, onDone, onFail, nameReady) {
    var tStart = Date.now();
    var currentStep = "1/6 准备保存";
    // 看门狗：真机上某一步回调不触发时，控制台能直接看出卡在哪
    function armWatchdog() {
        return setTimeout(function () {
            console.error("[lipExport] 保存超时（60 秒），当前卡在 " + currentStep + "，后续回调没有触发");
            lipHideSaveProgress();
            tip("导出保存超时，请查看控制台 [lipExport] 日志", 5000);
            if (onFail) { onFail("保存超时（" + currentStep + "）"); }
        }, 60000);
    }
    var watchdog = armWatchdog();

    function fail(stage, err) {
        clearTimeout(watchdog);
        lipHideSaveProgress();
        var msg = stage + "：" + lipErrText(err);
        console.error("[lipExport] " + msg + "（当前步骤 " + currentStep + "）");
        tip(msg, 5000);
        if (onFail) { onFail(msg); }
    }
    function finish() {
        clearTimeout(watchdog);
        lipHideSaveProgress();
        console.log("[lipExport] 6/6 全部完成");
        if (onDone) { onDone(); }
    }

    console.log("[lipExport] 1/6 开始保存 " + filename);
    if (!blob || !blob.size) {
        fail("导出内容为空", null);
        return;
    }
    if (!plus.gallery) {
        fail("当前环境不支持保存到相册", null);
        return;
    }

    lipShowSaveProgress("准备保存中");
    lipSetSaveProgress(5);

    // Blob→base64 期间没有细粒度回调，用计时器缓慢推进到 14%，完成后再校正到 15%
    var base64Pct = 5;
    var base64Timer = setInterval(function () {
        if (base64Pct < 14) {
            base64Pct++;
            lipSetSaveProgress(base64Pct, "转换数据中");
        }
    }, 250);

    // nameReady：调用方已经用 lipUniqueFileName 排过名（快存失败兜底时沿用同一个名字）
    var name = nameReady ? filename : lipUniqueFileName(filename);

    lipBlobToBase64(blob).then(function (base64) {
        clearInterval(base64Timer);
        currentStep = "2/6 Blob 转 base64";
        console.log("[lipExport] 2/6 Blob 转 base64 完成，长度 " + base64.length
            + "，耗时 " + (Date.now() - tStart) + " ms");
        lipSetSaveProgress(15);

        function saveToGallery(entry, dir) {
            // Native.js 需要系统绝对路径（/storage/...）。
            // 不能拿 requestFileSystem 的常量拼路径（真机上是数字 4），要用 entry 自身的路径推导。
            var absPath = lipEntryAbsPath(entry);
            console.log("[lipExport] 4/6 entry.fullPath=" + entry.fullPath
                + "，toLocalURL=" + entry.toLocalURL()
                + "，推导绝对路径=" + absPath);
            if (!absPath) {
                fail("无法推导导出文件的绝对路径", null);
                return;
            }

            var writeStart = Date.now();

            function startGallery(writeRes) {
                var writeMs = Date.now() - writeStart;
                console.log("[lipExport] 4/6 写入结果：ok=" + writeRes.ok
                    + "，方式=" + (writeRes.method || "-")
                    + "，文件大小 " + writeRes.len + " 字节（预期 " + blob.size + "）"
                    + "，写入耗时 " + writeMs + " ms");
                if (!writeRes.ok) {
                    console.error("[lipExport] 写入尝试汇总：\n"
                        + (writeRes.errors || [writeRes.reason || "无详细原因"]).join("\n"));
                    fail("写入导出文件失败（详见上方 [lipExport] 日志）", null);
                    return;
                }

                currentStep = "6/6 保存到相册";
                var galleryStart = Date.now();
                lipSetSaveProgress(94, "存入相册中");
                // 相册保存期间没有进度回调，用计时器缓慢推进到 99%，成功后校正到 100%
                var galleryPct = 94;
                var galleryTimer = setInterval(function () {
                    if (galleryPct < 99) {
                        galleryPct++;
                        lipSetSaveProgress(galleryPct);
                    }
                }, 200);
                var localUrl = entry.toLocalURL();
                console.log("[lipExport] 5/6 写入完成，开始保存到相册：" + localUrl);

                function tryGallery(path, isRetry) {
                    plus.gallery.save(path, function () {
                        var galleryMs = Date.now() - galleryStart;
                        console.log("[lipExport] 相册保存成功：" + path + "，耗时 " + galleryMs + " ms");
                        console.log("[lipExport] 耗时汇总：总计 " + (Date.now() - tStart)
                            + " ms（写入 " + writeMs + " ms，相册 " + galleryMs + " ms）");
                        clearInterval(galleryTimer);
                        lipSetSaveProgress(100, "保存完成");
                        tip("已保存到相册", 3000);
                        setTimeout(function () {
                            lipHideSaveProgress();
                            finish();
                        }, 600);
                    }, function (err) {
                        console.error("[lipExport] gallery.save 失败：" + lipErrText(err) + "，path=" + path);
                        if (!isRetry && absPath && absPath !== path) {
                            console.warn("[lipExport] 改用绝对路径重试相册保存：" + absPath);
                            tryGallery(absPath, true);
                            return;
                        }
                        clearInterval(galleryTimer);
                        fail("相册保存失败（文件在 " + absPath + "）", err);
                    });
                }
                tryGallery(localUrl, false);
            }

            currentStep = "4/6 写入文件";
            if (!plus.android) {
                console.warn("[lipExport] 当前平台没有 Native.js，尝试 FileWriter 兜底");
                lipWriteBlobByWriter(blob, entry, function (ok) {
                    startGallery({ ok: ok, len: ok ? blob.size : -1, method: "FileWriter" });
                });
                return;
            }
            // 与 15:47 成功那次一致：先做“最终文件长度 == blob.size”校验的分段写入，
            // 只有所有分段都校验失败，才退回 Java 流式解码。
            lipSetSaveProgress(15, "写入文件中");
            // 同步写入期间主线程被占满，看门狗本来也触发不了；写完后重新计时，只用来守后续异步回调
            clearTimeout(watchdog);
            var writeRes = lipWriteBase64ToFile(base64, absPath, blob.size);
            watchdog = armWatchdog();
            if (writeRes.ok) {
                startGallery(writeRes);
                return;
            }
            console.error("[lipExport] 分段写入全部失败，尝试 Java 流式解码（Base64InputStream）");
            lipSetSaveProgress(20, "解码写入中");
            lipWriteBase64ByStream(base64, absPath, dir, name + ".b64", blob.size, function (streamRes) {
                if (!streamRes.ok) {
                    streamRes = {
                        ok: false,
                        len: -1,
                        reason: (writeRes.errors || []).concat("流式解码：" + streamRes.reason).join("；")
                    };
                }
                startGallery(streamRes);
            });
        }

        function openRoot(rootConst, fallbackConst) {
            currentStep = "3/6 打开文件系统（" + lipRootLabel(rootConst) + "）";
            plus.io.requestFileSystem(rootConst, function (fs) {
                console.log("[lipExport] 3/6 文件系统就绪：" + lipRootLabel(rootConst));
                currentStep = "4/6 创建文件";
                fs.root.getFile(name, { create: true }, function (entry) {
                    console.log("[lipExport] 4/6 已创建文件：" + entry.fullPath);
                    saveToGallery(entry, fs.root);
                }, function (err) {
                    fail("创建导出文件失败", err);
                });
            }, function (err) {
                console.error("[lipExport] 打开文件系统失败：" + lipErrText(err));
                if (fallbackConst) {
                    console.warn("[lipExport] 改用备用目录：" + lipRootLabel(fallbackConst));
                    openRoot(fallbackConst, null);
                } else {
                    fail("访问文件系统失败", err);
                }
            });
        }

        // 优先用和 PNG 导出相同的 _downloads 公共下载目录，失败再退回 _doc
        var rootConst = plus.io.PUBLIC_DOWNLOADS || plus.io.PRIVATE_DOC || "_downloads";
        var fallbackConst = null;
        if (plus.io.PRIVATE_DOC && rootConst !== plus.io.PRIVATE_DOC) {
            fallbackConst = plus.io.PRIVATE_DOC;
        }
        openRoot(rootConst, fallbackConst);
    }, function (err) {
        clearInterval(base64Timer);
        fail("Blob 转 base64 失败", err);
    }).catch(function (err) {
        clearInterval(base64Timer);
        fail("保存流程异常", err);
    });
}

// ===== 手机端快存通道（MP4 用）=====
// 上面那条老路：整个 Blob → 一个几 MB 的 base64 字符串 → 再按 2/8 KB 一段过桥解码。
// 两个坑：字符串本身就占内存（小内存机器上会反复 GC），而且一段 2KB 意味着几千次桥调用。
// 这里换法：编码结果本来就是几段 Uint8Array，那就一段 96KB 地转 base64、解码、写盘，
// 每次桥调用搬的东西大 48 倍，桥往返次数少两三个数量级；写盘边写边让出主线程，进度条也能动。
function lipBytesToBase64(bytes, start, end) {
    var s = "";
    var STEP = 8192; // fromCharCode 一次别塞太长的参数表，8000 左右稳
    for (var i = start; i < end; i += STEP) {
        var seg = bytes.subarray(i, Math.min(end, i + STEP));
        s += String.fromCharCode.apply(null, seg);
    }
    return btoa(s);
}

// parts: Uint8Array 数组；返回 true 表示已接管本次保存
function lipSaveMp4PartsFast(parts, filename, onDone, onFail, nameReady) {
    if (typeof plus === "undefined" || !plus.io || !plus.android) {
        return false;
    }
    var segs = [];
    var total = 0;
    for (var i = 0; i < parts.length; i++) {
        var p = parts[i];
        if (p && p.length) { segs.push({ buf: p, at: 0 }); total += p.length; }
    }
    if (!segs.length) { return false; }

    var tStart = Date.now();
    var CHUNK = 96 * 1024;   // 单次过桥的数据量，约 128K 个 base64 字符
    var MIN_CHUNK = 2 * 1024;
    var FileOutputStream = null;
    var B64 = null;
    var out = null;
    var written = 0;
    var attempts = 0;
    // 看门狗：真机上 requestFileSystem / gallery.save 的回调偶尔不触发，
    // 老路 lipSaveBlobToAlbum 一直有这道保险，快存不能少，否则界面永远停在「保存中」
    var watchdog = null;
    var lastAbsPath = "";
    var galleryTimer = null;

    function clearTimers() {
        if (watchdog) { clearTimeout(watchdog); watchdog = null; }
        if (galleryTimer) { clearTimeout(galleryTimer); galleryTimer = null; }
    }

    function armWatchdog() {
        if (watchdog) { clearTimeout(watchdog); }
        watchdog = setTimeout(function () {
            watchdog = null;
            console.error("[lipExport] 快存超时（60 秒没有进展），已写 " + written + " / " + total + " 字节");
            fail("保存超时（60 秒没有进展）", null);
        }, 60000);
    }

    // 失败时把半截文件删掉：不然兜底用老路会再多出一个同名开头的文件，相册里留垃圾
    function removePartial(absPath) {
        if (!absPath) { return; }
        try {
            var File = plus.android.importClass("java.io.File");
            var f = new File(absPath);
            if (f.exists()) { f.delete(); }
        } catch (e) { }
    }

    function fail(stage, err) {
        clearTimers();
        try { if (out) { out.close(); } } catch (e0) { }
        out = null;
        // 只有写入没完成才删半截文件；写完了只是相册失败的话，文件本身要留着
        if (written < total) { removePartial(lastAbsPath); }
        var msg = stage + (err ? "：" + lipErrText(err) : "");
        console.error("[lipExport] 快存失败：" + msg);
        lipHideSaveProgress();
        if (onFail) { onFail(msg); }
    }

    console.log("[lipExport] 快存开始：" + filename + "，" + total + " 字节，"
        + segs.length + " 段，单片 " + CHUNK + " 字节");

    lipShowSaveProgress("保存中");
    lipSetSaveProgress(8);
    armWatchdog();

    var rootConst = plus.io.PUBLIC_DOWNLOADS || plus.io.PRIVATE_DOC || "_downloads";
    var fallbackConst = (plus.io.PRIVATE_DOC && rootConst !== plus.io.PRIVATE_DOC) ? plus.io.PRIVATE_DOC : null;
    // nameReady：调用方已经排过名（兜底走老路时沿用同一个，不再另起时间戳）
    var name = nameReady ? filename : lipUniqueFileName(filename);

    function openRoot(rc, fb) {
        plus.io.requestFileSystem(rc, function (fs) {
            fs.root.getFile(name, { create: true }, function (entry) {
                var abs = lipEntryAbsPath(entry);
                if (!abs) { fail("无法推导绝对路径", null); return; }
                startWrite(entry, abs);
            }, function (err) { fail("创建文件失败", err); });
        }, function (err) {
            if (fb) { openRoot(fb, null); return; }
            fail("打开文件系统失败", err);
        });
    }

    function startWrite(entry, absPath) {
        lastAbsPath = absPath;
        try {
            FileOutputStream = plus.android.importClass("java.io.FileOutputStream");
            B64 = plus.android.importClass("android.util.Base64");
            out = new FileOutputStream(absPath);
        } catch (e1) {
            fail("打开写入流失败", e1);
            return;
        }
        writeNext(entry, absPath);
    }

    // 一次写一个 seg 的一段；写完换下一段，全部写完再校验长度
    function writeNext(entry, absPath) {
        if (written >= total) {
            finishWrite(entry, absPath);
            return;
        }
        var segIdx = 0;
        while (segIdx < segs.length && segs[segIdx].at >= segs[segIdx].buf.length) { segIdx++; }
        var seg = segs[segIdx];
        var segStart = seg.at;
        var end = Math.min(seg.buf.length, seg.at + CHUNK);
        var b64 = lipBytesToBase64(seg.buf, seg.at, end);
        var bytes;
        try {
            bytes = B64.decode(b64, 0); // flags=0：每段各自带自己的补齐，段之间不用对齐
            out.write(bytes);
        } catch (e) {
            // 桥扛不住这么大的字符串 / 内存不够：折半重来，同一位置，不丢数据
            if (CHUNK > MIN_CHUNK) {
                CHUNK = Math.max(MIN_CHUNK, Math.floor(CHUNK / 2) - (Math.floor(CHUNK / 2) % 3));
                attempts++;
                console.warn("[lipExport] 快存单片降到 " + CHUNK + " 字节后重试（" + lipErrText(e) + "）");
                writeNext(entry, absPath);
                return;
            }
            fail("写盘失败", e);
            return;
        }
        seg.at = end;
        written += end - segStart;
        armWatchdog();   // 每写一段都续命，卡住不动才会超时
        lipSetSaveProgress(8 + Math.round(written / total * 80), "保存中");
        setTimeout(function () { writeNext(entry, absPath); }, 0);
    }

    function finishWrite(entry, absPath) {
        try { out.flush(); out.close(); } catch (e1) { }
        out = null;
        var writeMs = Date.now() - tStart;
        var len = -1;
        try {
            var File = plus.android.importClass("java.io.File");
            len = Number(new File(absPath).length());
        } catch (e2) { }
        if (len >= 0 && Math.abs(len - total) > 8) {
            fail("文件长度不对（实际 " + len + "，应为 " + total + "）", null);
            return;
        }
        console.log("[lipExport] 快存写盘完成：" + len + " 字节，耗时 " + writeMs
            + " ms，单片 " + CHUNK + " 字节，降级次数 " + attempts);
        clearTimers();
        // 相册这一步单独计时：桥调 gallery.save 时回调不触发是最常见的卡点
        galleryTimer = setTimeout(function () {
            galleryTimer = null;
            fail("存相册超时（60 秒没有回调）", null);
        }, 60000);
        lipSetSaveProgress(90, "存入相册中");
        var galleryStart = Date.now();
        var localUrl = entry.toLocalURL();
        plus.gallery.save(localUrl, function () {
            clearTimers();
            console.log("[lipExport] 快存完成：写盘 " + writeMs + " ms，相册 "
                + (Date.now() - galleryStart) + " ms，总计 " + (Date.now() - tStart) + " ms");
            lipSetSaveProgress(100, "保存完成");
            setTimeout(function () { lipHideSaveProgress(); }, 500);
            tip("已保存到相册", 3000);
            if (onDone) { onDone(); }
        }, function (err) {
            if (absPath && absPath !== localUrl) {
                plus.gallery.save(absPath, function () {
                    clearTimers();
                    lipSetSaveProgress(100, "保存完成");
                    setTimeout(function () { lipHideSaveProgress(); }, 500);
                    tip("已保存到相册", 3000);
                    if (onDone) { onDone(); }
                }, function (err2) {
                    written = total;   // 文件是完整的，别在 fail 里删掉它
                    fail("相册保存失败（文件在 " + absPath + "）", err2);
                });
                return;
            }
            fail("相册保存失败（文件在 " + absPath + "）", err);
        });
    }

    openRoot(rootConst, fallbackConst);
    return true;
}

// 找调色板里最接近的颜色
function lipNearestColor(palette, r, g, b) {
    var best = 0;
    var bestD = Infinity;
    for (var i = 0; i < palette.length; i++) {
        var p = palette[i];
        var dr = p[0] - r;
        var dg = p[1] - g;
        var db = p[2] - b;
        var d = dr * dr + dg * dg + db * db;
        if (d < bestD) {
            bestD = d;
            best = i;
            if (d === 0) { break; }
        }
    }
    return best;
}

// 统计若干帧的颜色，生成 255 色调色板（透明色单独占索引 255）
function lipBuildGifPalette(sampleTimes, octx, w, h) {
    var hist = new Int32Array(32768); // 每个通道取高 5 位：32*32*32
    for (var i = 0; i < sampleTimes.length; i++) {
        lipDrawScene(octx, w, h, lipOpennessAt(sampleTimes[i]), null, sampleTimes[i]);
        var data = octx.getImageData(0, 0, w, h).data;
        for (var p = 0; p < data.length; p += 8) { // 每 2 个像素采样一次
            if (data[p + 3] < 128) { continue; }
            var key = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3);
            hist[key]++;
        }
    }
    var keys = [];
    for (var k = 0; k < 32768; k++) {
        if (hist[k] > 0) { keys.push(k); }
    }
    keys.sort(function (a, b) { return hist[b] - hist[a]; });

    var palette = [];
    var paletteKeys = [];
    var count = Math.min(255, keys.length);
    for (var n = 0; n < count; n++) {
        var kk = keys[n];
        paletteKeys.push(kk);
        palette.push([
            ((kk >> 10) & 31) * 8 + 4,
            ((kk >> 5) & 31) * 8 + 4,
            (kk & 31) * 8 + 4
        ]);
    }
    while (palette.length < 255) { palette.push([0, 0, 0]); }
    return { palette: palette, paletteKeys: paletteKeys };
}

// GIF LZW 压缩：输入每像素索引，输出按子块打包好的字节
function lipGifLzwBlocks(indices, minCodeSize) {
    var clearCode = 1 << minCodeSize;
    var eoiCode = clearCode + 1;
    var maxBits = 12;
    var nBits = minCodeSize + 1;
    var maxCode = (1 << nBits) - 1;
    var freeEnt = clearCode + 2;
    var dict = new Map();
    var accum = 0;
    var accumBits = 0;
    var out = [];

    function emit(code) {
        accum |= code << accumBits;
        accumBits += nBits;
        while (accumBits >= 8) {
            out.push(accum & 0xFF);
            accum >>= 8;
            accumBits -= 8;
        }
        // 与解码端保持同步：字典条目数超出当前位宽可表示范围时加宽
        if (freeEnt > maxCode && nBits < maxBits) {
            nBits++;
            maxCode = (nBits === maxBits) ? 4095 : ((1 << nBits) - 1);
        }
    }

    emit(clearCode);
    var ent = indices[0];
    for (var i = 1; i < indices.length; i++) {
        var c = indices[i];
        var key = (ent << 8) | c;
        var found = dict.get(key);
        if (found !== undefined) {
            ent = found;
            continue;
        }
        emit(ent);
        if (freeEnt < 4096) {
            dict.set(key, freeEnt);
            freeEnt++;
        }
        else {
            // 字典满了：发清除码，重新开始
            emit(clearCode);
            dict = new Map();
            freeEnt = clearCode + 2;
            nBits = minCodeSize + 1;
            maxCode = (1 << nBits) - 1;
        }
        ent = c;
    }
    emit(ent);
    emit(eoiCode);
    if (accumBits > 0) { out.push(accum & 0xFF); }

    // 按 GIF 规范切成 ≤255 字节的子块，末尾补 0
    var blocks = [];
    for (var pos = 0; pos < out.length; pos += 255) {
        var len = Math.min(255, out.length - pos);
        blocks.push(len);
        for (var j = 0; j < len; j++) { blocks.push(out[pos + j]); }
    }
    blocks.push(0);
    return new Uint8Array(blocks);
}

// 读取导出帧率设置（GIF / MP4 共用）：合法值直接用，非法值退回上次的有效值
// MP4 最高支持 120fps；GIF 在导出时仍按 60fps 上限处理（体积与编码耗时限制）
function lipGetExportFps() {
    var el = document.getElementById("input_lipExportFps");
    var v = el ? Number(el.value) : NaN;
    if (!isFinite(v) || v < 1 || v > 120) { return lipState.exportFps; }
    return v;
}

// 校验帧数输入框：1~120 以外的输入回到上次的有效值（回车/失焦时生效）
function lipCommitExportFps() {
    var input = document.getElementById("input_lipExportFps");
    if (!input) { return; }
    var raw = String(input.value).trim();
    var v = Number(raw);
    if (raw === "" || !isFinite(v) || v < 1 || v > 120) {
        input.value = lipState.exportFps;
        return;
    }
    var rounded = Math.round(v * 10) / 10; // 保留一位小数，避免浮点尾巴
    lipState.exportFps = rounded;
    input.value = rounded;
}

// ---------- 导出弹框 ----------

// 手动录屏只在手机端（HTML5+ / plus 环境）可用；桌面端保留同一套 DOM、样式与逻辑，只是不启用
function lipManualSupported() {
    return typeof plus !== "undefined";
}

// 当前选择的导出格式：手机端默认手动录屏，桌面端默认 MP4输出
var lipExportKindChosen = false;   // 用户手动点过页签就不再被默认值覆盖
// 默认导出格式：能离线编码就默认 MP4（比手动录屏快、帧数准），
// 没有 WebCodecs 的老内核才退回手动录屏（仅手机端有这条）
function lipDefaultExportKind() {
    if (typeof window.lipMp4EncodeOffline === "function") { return "mp4"; }
    return lipManualSupported() ? "manual" : "mp4";
}
var lipExportKind = lipDefaultExportKind();

// 右上角「导出」：所有模式都先打开导出弹窗；
// 立绘/表情包模式在弹窗里命名导出 PNG，对口型模式仍走 GIF / MP4
function handleExportButton() {
    lipShowExportView();
}

// 关闭动画的延时句柄：300ms 内重新打开时要取消，否则刚打开又被关掉
var lipExportHideTimer = null;

// 打开/关闭弹框（只改显示，不改任何导出状态；关闭后设置与进度文字都保留）
// 显示与动画完全照搬确认框（showConfirmView / hideConfirmView），保证视觉一致
function lipShowExportView() {
    var box = document.getElementById("dialogView_export");
    var bg = document.getElementById("dialogView_export_backGround");
    if (!box || !bg) { return; }
    lipHideExportProgress(); // 每次打开导出面板都先收起上次留下的进度条
    var isLip = nowMode === "lip";
    // 口型模式显示 GIF/MP4 选项；其它模式显示文件名 + 预设码
    var lipOptions = document.getElementById("exportLipOptions");
    var spriteOptions = document.getElementById("exportSpriteOptions");
    var presetBox = document.getElementById("exportPresetBox");
    var status = document.getElementById("text_lipExportStatus");
    var okBtn = document.getElementById("dialogView_export_ok");
    if (lipOptions) { lipOptions.style.display = isLip ? "" : "none"; }
    if (spriteOptions) { spriteOptions.style.display = isLip ? "none" : ""; }
    if (presetBox) { presetBox.style.display = isLip ? "none" : ""; }
    if (status) { status.style.display = isLip ? "" : "none"; }
    if (okBtn) { okBtn.innerHTML = isLip ? "开始导出" : "导出 PNG"; }
    // 手动录屏是手机端专属：桌面端隐藏这个标签，DOM 与逻辑仍保留，保证三份代码一致
    var tabManual = document.getElementById("button_lipExportTabManual");
    if (tabManual) { tabManual.style.display = lipManualSupported() ? "" : "none"; }
    // 「不推荐 / 推荐」标注按路径分别判断，两个平台走同一套：
    // GIF 的「不推荐」得有手动录屏兜底才谈得上（手机端专属）；
    // MP4 的「推荐」只要这台机器真能离线编码就显示，桌面端也该看得到
    var offlineOk = typeof window.lipMp4EncodeOffline === "function";
    var tabManualOk = lipManualSupported();
    var tabNotes = document.querySelectorAll("#exportLipOptions .lipExportTabNote");
    for (var i = 0; i < tabNotes.length; i++) {
        var noteEl = tabNotes[i];
        var holder = noteEl.closest ? noteEl.closest(".lipExportTab") : (noteEl.parentNode || null);
        var onMp4Tab = !!(holder && holder.id === "button_lipExportTabMp4");
        noteEl.style.display = onMp4Tab ? (offlineOk ? "" : "none") : (tabManualOk ? "" : "none");
    }
    if (!isLip) {
        // 文件名默认用当前立绘名；换过立绘才覆盖，保留用户手打的名称
        var nameInput = document.getElementById("input_exportFileName");
        if (nameInput) {
            if (nameInput.dataset.actor !== nowActor) {
                nameInput.dataset.actor = nowActor;
                nameInput.value = nowActor || "";
            }
        }
        // 预设码文本框每次打开都按当前勾选重新生成
        var codeEl = document.getElementById("text_exportPresetCode");
        if (codeEl) {
            var code = buildCurrentPresetCode();
            codeEl.value = code || (window.lipT ? lipT("请先选择立绘") : "请先选择立绘");
        }
    }
    // 默认选中：手机端「手动录屏」，桌面端「MP4输出」
    // 打开面板时按当前内核能力重算默认值（脚本加载顺序里 lipMp4.js 在后，只能这时判断）
    if (!lipExportKindChosen) { lipExportKind = lipDefaultExportKind(); }
    lipSelectExportKind(isLip ? lipExportKind : lipExportKind);
    if (lipExportHideTimer) {
        clearTimeout(lipExportHideTimer);
        lipExportHideTimer = null;
    }
    box.style.display = "flex";
    bg.style.display = "block";
    box.style.animation = "showDialog 0.3s forwards ease";
    bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
}
function lipHideExportView() {
    var box = document.getElementById("dialogView_export");
    var bg = document.getElementById("dialogView_export_backGround");
    if (!box || !bg) { return; }
    lipHideExportProgress(); // 关闭面板时一并收起进度条
    if (box.style.display !== "flex") { return; } // 本来就没打开，不重复播放关闭动画
    box.style.animation = "hideDialog 0.3s forwards ease";
    bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
    if (lipExportHideTimer) { clearTimeout(lipExportHideTimer); }
    lipExportHideTimer = setTimeout(function () {
        lipExportHideTimer = null;
        box.style.display = "none";
        bg.style.display = "none";
    }, 300);
}

// 选择导出格式（透明 GIF / MP4输出 / 手动录屏）
// 背景色对 MP4 和手动录屏都有意义，只有 GIF 不使用
function lipSelectExportKind(kind) {
    lipExportKindChosen = true;
    // 桌面端不支持手动录屏：即使被程序调用也回落到 MP4输出
    if (kind === "manual" && !lipManualSupported()) { kind = "mp4"; }
    lipExportKind = kind === "mp4" ? "mp4" : (kind === "manual" ? "manual" : "gif");
    var isGif = lipExportKind === "gif";
    var isManual = lipExportKind === "manual";
    var tabGif = document.getElementById("button_lipExportTabGif");
    var tabMp4 = document.getElementById("button_lipExportTabMp4");
    var tabManual = document.getElementById("button_lipExportTabManual");
    if (tabGif) { tabGif.classList.toggle("lipExportTabActive", lipExportKind === "gif"); }
    if (tabMp4) { tabMp4.classList.toggle("lipExportTabActive", lipExportKind === "mp4"); }
    if (tabManual) { tabManual.classList.toggle("lipExportTabActive", isManual); }
    var bg = document.getElementById("input_lipMp4Bg");
    if (bg) { bg.disabled = isGif; }
    var bgHint = document.getElementById("text_lipExportBgHint");
    if (bgHint) {
        bgHint.innerHTML = isGif ? "GIF 不使用" : (isManual ? "录屏底色" : "仅 MP4 使用");
    }
    var manualRow = document.getElementById("lipExportManualRow");
    if (manualRow) { manualRow.style.display = isManual ? "" : "none"; }
    // 手动录屏只保留背景色和等待时间：尺寸、帧数对它没有意义，直接隐藏，不留空行
    var sizeRow = document.getElementById("lipExportSizeRow");
    if (sizeRow) { sizeRow.style.display = isManual ? "none" : ""; }
    var fpsRow = document.getElementById("lipExportFpsRow");
    if (fpsRow) { fpsRow.style.display = isManual ? "none" : ""; }
    // 编码方式只对 MP4 有意义：GIF 和手动录屏都不走编码器
    var modeRow = document.getElementById("lipExportModeRow");
    if (modeRow) { modeRow.style.display = lipExportKind === "mp4" ? "" : "none"; }
    // 手动录屏不生成文件，按钮文案改成“开始录屏”
    var okBtn = document.getElementById("dialogView_export_ok");
    if (okBtn && nowMode === "lip") {
        okBtn.innerHTML = isManual ? "开始录屏" : "开始导出";
    }
}

// 开始导出：GIF / MP4 沿用原有两条流程；手动录屏只做全屏演示，不生成文件
function lipStartExport() {
    lipCommitExportFps(); // 先让输入框里的帧数生效
    lipBuildBlinkWindows(); // 导出前重排一次眨眼时刻表，和从头播放时的序列完全一致
    if (lipExportKind === "manual") {
        lipStartManual();
        return;
    }
    if (lipExportKind === "mp4") {
        lipExportMp4();
    }
    else {
        lipExportGif();
    }
}

// ============================================================
// 手动录屏：全屏演示（不生成任何文件，也不走保存链路）
// 时间线：铺满背景色 → 倒计时 N 秒 → 从 0 播放一遍 → 左上角结束卡闪 2 秒 → 自动退出
// ============================================================

// 读取开始等待时间：默认 5 秒，限制在 0~60 秒
function lipGetManualWait() {
    var el = document.getElementById("input_lipManualWait");
    var v = el ? Number(el.value) : NaN;
    if (!isFinite(v)) { return 5; }
    v = Math.round(v);
    if (v < 0) { v = 0; }
    if (v > 60) { v = 60; }
    return v;
}
// 把输入框里的等待时间规整后再写回（回车 / 失焦时调用）
function lipCommitManualWait() {
    var el = document.getElementById("input_lipManualWait");
    if (!el) { return; }
    el.value = lipGetManualWait();
}

// 按立绘比例把画布铺进全屏遮罩：保证整张立绘完整显示，并居中
function lipResizeManualCanvas() {
    var stage = lipManual.stage || document.getElementById("lipManualStage");
    var cv = lipManual.canvas || document.getElementById("lipManualCanvas");
    if (!stage || !cv || !canvasSizeX || !canvasSizeY) { return; }
    var sw = stage.clientWidth || window.innerWidth || 1;
    var sh = stage.clientHeight || window.innerHeight || 1;
    var scale = Math.min(sw / canvasSizeX, sh / canvasSizeY);
    if (!(scale > 0)) { scale = 1; }
    var w = Math.max(1, Math.round(canvasSizeX * scale));
    var h = Math.max(1, Math.round(canvasSizeY * scale));
    var dpr = window.devicePixelRatio || 1;
    cv.width = Math.max(1, Math.round(w * dpr));
    cv.height = Math.max(1, Math.round(h * dpr));
    cv.style.width = w + "px";
    cv.style.height = h + "px";
    lipManual.ctx = cv.getContext("2d");
}

// 画一帧全屏画面：只画立绘，背景保持透明，露出遮罩铺的底色
function lipDrawManualFrame(t) {
    var cv = lipManual.canvas || document.getElementById("lipManualCanvas");
    if (!cv) { return; }
    var ctx = lipManual.ctx || cv.getContext("2d");
    if (!ctx) { return; }
    lipManual.ctx = ctx;
    lipDrawScene(ctx, cv.width || 1, cv.height || 1, lipState.smooth, null, t || 0);
}

// 窗口尺寸变化时重新铺画布（只在演示中生效）
function lipManualOnResize() {
    if (!lipManual.active) { return; }
    lipResizeManualCanvas();
    lipDrawManualFrame(lipState.playing ? (lipGetAudioEl().currentTime || 0) : 0);
}

// 开始手动录屏：检查素材 → 铺满背景 → 进入全屏遮罩 → 倒计时 → 播放
function lipStartManual() {
    // 桌面端没有 plus，手动录屏不启用（标签也已隐藏，这里再兜底一次）
    if (!lipManualSupported()) { tip("手动录屏仅支持手机端"); return; }
    lipCommitManualWait();
    if (lipState.exporting) { tip("正在导出中，请稍等"); return; }
    if (!lipState.file || !lipState.envelope) { tip("请先选择并等待音频分析完成"); return; }
    if (!lipState.staticReady) { tip("立绘还在加载，请稍等"); return; }
    if (lipManual.active) { return; }

    var stage = document.getElementById("lipManualStage");
    var cv = document.getElementById("lipManualCanvas");
    var cd = document.getElementById("lipManualCountdown");
    var card = document.getElementById("lipManualEndCard");
    if (!stage || !cv || !cd || !card) { tip("全屏演示界面缺少元素"); return; }

    var bgEl = document.getElementById("input_lipMp4Bg");
    lipManual.bg = (bgEl && bgEl.value) ? bgEl.value : "#0000FF";
    lipManual.wait = lipGetManualWait();
    lipManual.active = true;
    lipManual.ended = false;
    lipManual.stage = stage;
    lipManual.canvas = cv;
    lipManual.countdownEl = cd;
    lipManual.endCardEl = card;

    lipHideExportView();
    lipStopPlayback(); // 回到开头，停掉预览动画
    stage.style.background = lipManual.bg;
    stage.classList.add("lipManualOn");
    card.classList.remove("lipManualOn");
    cd.classList.remove("lipManualOn");
    lipResizeManualCanvas();
    lipDrawManualFrame(0);
    window.addEventListener("resize", lipManualOnResize);

    if (lipManual.wait <= 0) {
        lipManualBeginPlayback();
        return;
    }
    // 倒计时：每秒减 1，数字归零时立刻开始播放
    var left = lipManual.wait;
    cd.innerHTML = left;
    cd.classList.add("lipManualOn");
    lipManual.countdownTimer = setInterval(function () {
        left--;
        if (left <= 0) {
            clearInterval(lipManual.countdownTimer);
            lipManual.countdownTimer = 0;
            cd.classList.remove("lipManualOn");
            lipManualBeginPlayback();
            return;
        }
        cd.innerHTML = left;
    }, 1000);
}

// 倒计时结束：从头播放一遍对口型内容
function lipManualBeginPlayback() {
    if (!lipManual.active) { return; }
    var audio = lipGetAudioEl();
    try { audio.currentTime = 0; } catch (e) { }
    lipManual.ended = false;
    lipPlay();
}

// 播放结束：停住画面，左上角闪 2 秒结束卡，然后自动退出
function lipManualFinish() {
    if (!lipManual.active || lipManual.ended) { return; }
    lipManual.ended = true;
    var audio = lipGetAudioEl();
    try { audio.pause(); } catch (e) { }
    lipState.playing = false;
    if (lipState.rafId) {
        cancelAnimationFrame(lipState.rafId);
        lipState.rafId = 0;
    }
    lipDrawManualFrame(lipState.duration);
    if (lipManual.endCardEl) { lipManual.endCardEl.classList.add("lipManualOn"); }
    lipManual.endTimer = setTimeout(function () {
        lipManual.endTimer = 0;
        lipManualExit();
    }, 2000);
}

// 退出全屏演示：收掉遮罩 / 倒计时 / 结束卡，恢复主界面
function lipManualExit() {
    if (!lipManual.active) { return; }
    lipManual.active = false;
    lipManual.ended = false;
    if (lipManual.countdownTimer) { clearInterval(lipManual.countdownTimer); lipManual.countdownTimer = 0; }
    if (lipManual.endTimer) { clearTimeout(lipManual.endTimer); lipManual.endTimer = 0; }
    if (lipManual.countdownEl) { lipManual.countdownEl.classList.remove("lipManualOn"); }
    if (lipManual.endCardEl) { lipManual.endCardEl.classList.remove("lipManualOn"); }
    var stage = lipManual.stage || document.getElementById("lipManualStage");
    if (stage) { stage.classList.remove("lipManualOn"); }
    var cv = lipManual.canvas || document.getElementById("lipManualCanvas");
    if (cv && cv.getContext) {
        var ctx = cv.getContext("2d");
        if (ctx) { ctx.clearRect(0, 0, cv.width, cv.height); }
    }
    window.removeEventListener("resize", lipManualOnResize);
    lipStopPlayback(); // 回到开头，重画主界面预览
}

// 按累计时间取整计算每帧的 GIF 延时（单位 1/100 秒）。
// GIF 的延时精度只有 10ms，像 30fps 这种除不尽的帧率用固定延时会让总时长漂移，
// 这里逐帧取整，误差不会累积。
function lipGifFrameDelayCs(frameIndex, fps) {
    var next = Math.round(100 * (frameIndex + 1) / fps);
    var prev = Math.round(100 * frameIndex / fps);
    return Math.max(1, next - prev);
}

// 导出透明 GIF
function lipExportGif() {
    if (lipState.exporting) { tip("正在导出中，请稍等"); return; }
    if (!lipState.envelope) { tip("请先选择一段音频"); return; }
    if (!lipState.staticReady || !lipRegionsReady()) {
        // 图层 / 区间快照图片还没加载完，稍等一下再开始，避免导出缺图层
        lipShowExportProgress("准备图层中");
        setTimeout(lipExportGif, 200);
        return;
    }

    // GIF 体积与编码耗时限制：帧率最高 60、宽度最高 480；更高规格请用 MP4 导出
    var fps = Math.min(60, lipGetExportFps());
    var width = Math.min(480, Number(document.getElementById("input_lipExportSize").value) || 360);
    var height = Math.max(2, Math.round(width * canvasSizeY / canvasSizeX));
    lipState.exporting = true;
    lipShowExportProgress("GIF 生成中");

    // 导出前先暂停，避免和预览抢时间
    lipPause();

    var oc = document.createElement("canvas");
    oc.width = width;
    oc.height = height;
    var octx = oc.getContext("2d", { willReadFrequently: true });

    var total = Math.max(1, Math.round(lipState.duration * fps));

    // 1. 用少量采样帧生成调色板
    var samples = [];
    for (var s = 0; s < 8; s++) {
        samples.push(lipState.duration * (s + 0.5) / 8);
    }
    // 区间样式可能只占很短一段，额外采一下每个区间的开头，避免调色板缺色
    for (var sr = 0; sr < lipState.regions.length; sr++) {
        samples.push(Math.min(lipState.duration, lipState.regions[sr].start + 0.05));
    }
    var pal = lipBuildGifPalette(samples, octx, width, height);
    var palette = pal.palette;
    var bucketMap = new Int16Array(32768);
    bucketMap.fill(-1);
    for (var pk = 0; pk < pal.paletteKeys.length; pk++) {
        bucketMap[pal.paletteKeys[pk]] = pk;
    }

    // 2. GIF 文件头 + 全局调色板 + 循环扩展
    var header = new Uint8Array([
        0x47, 0x49, 0x46, 0x38, 0x39, 0x61, // GIF89a
        width & 0xFF, (width >> 8) & 0xFF,
        height & 0xFF, (height >> 8) & 0xFF,
        0xF7, // 有全局调色板，颜色深度 8，表大小 256
        0x00, // 背景色索引
        0x00  // 像素宽高比
    ]);
    var paletteBytes = new Uint8Array(256 * 3);
    for (var pi = 0; pi < 255; pi++) {
        paletteBytes[pi * 3] = palette[pi][0];
        paletteBytes[pi * 3 + 1] = palette[pi][1];
        paletteBytes[pi * 3 + 2] = palette[pi][2];
    }
    // 索引 255 作为透明色，颜色值随意
    var netscape = new Uint8Array([
        0x21, 0xFF, 0x0B,
        78, 69, 84, 83, 67, 65, 80, 69, 50, 46, 48, // NETSCAPE2.0
        0x03, 0x01, 0x00, 0x00, 0x00
    ]);

    var parts = [header, paletteBytes, netscape];

    function buildFrame(t, delayCs) {
        lipDrawScene(octx, width, height, lipOpennessAt(t), null, t);
        var data = octx.getImageData(0, 0, width, height).data;
        var indices = new Uint8Array(width * height);
        for (var p = 0, j = 0; j < indices.length; j++, p += 4) {
            if (data[p + 3] < 100) { // 半透明边缘也按透明处理，避免黑边
                indices[j] = 255;
                continue;
            }
            var key = ((data[p] >> 3) << 10) | ((data[p + 1] >> 3) << 5) | (data[p + 2] >> 3);
            var ci = bucketMap[key];
            if (ci < 0) {
                ci = lipNearestColor(palette, data[p], data[p + 1], data[p + 2]);
                bucketMap[key] = ci;
            }
            indices[j] = ci;
        }
        var gce = new Uint8Array([
            0x21, 0xF9, 0x04,
            0x09, // 处置方式=2（恢复背景），带透明色
            delayCs & 0xFF, (delayCs >> 8) & 0xFF,
            0xFF, // 透明色索引
            0x00
        ]);
        var desc = new Uint8Array([
            0x2C,
            0x00, 0x00, 0x00, 0x00,
            width & 0xFF, (width >> 8) & 0xFF,
            height & 0xFF, (height >> 8) & 0xFF,
            0x00 // 无局部调色板，不隔行
        ]);
        var lzw = lipGifLzwBlocks(indices, 8);
        var minSize = new Uint8Array([8]);
        return [gce, desc, minSize, lzw];
    }

    // 3. 逐帧编码（每帧之间让出主线程刷新进度）
    var frame = 0;
    function nextFrame() {
        if (frame >= total) {
            parts.push(new Uint8Array([0x3B])); // GIF 结束符
            var blob = new Blob(parts, { type: "image/gif" });
            lipState.exporting = false;
            // 保存是异步的：先提示「正在保存」，真正存好 / 存失败再回调
            lipSetExportStatus("GIF 已生成，正在保存...");
            lipDownloadBlob(blob, lipSafeFileName() + "_对口型.gif", function () {
                lipSetExportStatus("GIF 导出完成（" + total + " 帧）");
                tip("GIF 导出完成");
            }, function (msg) {
                lipHideSaveProgress();
                lipSetExportStatus("GIF 保存失败：" + msg);
            });
            return;
        }
        var t = frame / fps;
        var frameParts;
        try {
            frameParts = buildFrame(t, lipGifFrameDelayCs(frame, fps));
        } catch (e) {
            console.error("GIF 编码失败", e);
            lipHideExportProgress();
            lipSetExportStatus("GIF 编码失败");
            lipState.exporting = false;
            return;
        }
        for (var i = 0; i < frameParts.length; i++) { parts.push(frameParts[i]); }
        frame++;
        lipSetExportGenProgress("GIF 生成中", frame / total * 100);
        // 每两帧让出一次主线程
        if (frame % 2 === 0) { lipYield().then(nextFrame); }
        else { setTimeout(nextFrame, 0); }
    }
    nextFrame();
}

// ============================================================
// 七、导出蓝底视频（离线编码优先，MediaRecorder 录制兜底）
// ============================================================

// 挑选当前环境支持的录制格式，优先 MP4
function lipPickVideoMime() {
    if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) { return ""; }
    var list = [
        "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
        "video/mp4;codecs=avc1",
        "video/mp4",
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm"
    ];
    // CLI 可以钉死容器（--format webm / mp4）：钉了就不再按偏好挑，挑不到返回空由调用方报错
    var forced = window.__zseForceMime;
    if (forced) {
        if (MediaRecorder.isTypeSupported(forced)) { return forced; }
        for (var f = 0; f < list.length; f++) {
            if (list[f].indexOf(forced) === 0 && MediaRecorder.isTypeSupported(list[f])) { return list[f]; }
        }
        return "";
    }
    for (var i = 0; i < list.length; i++) {
        if (MediaRecorder.isTypeSupported(list[i])) { return list[i]; }
    }
    return "";
}

// MP4 编码方式：页面「编码方式」下拉与 CLI --encoder 同义。
//   auto（默认）：先探测 WebCodecs，能用就离线编码，不能用再退实时录制；
//   offline：只走离线编码，环境不支持直接报错，不再偷偷退；
//   record：直接实时录制，不先探测，长音频在低内存机器上更稳。
function lipGetMp4Mode() {
    var el = document.getElementById("input_lipMp4Mode");
    var v = el ? String(el.value || "").toLowerCase() : "";
    return (v === "offline" || v === "record") ? v : "auto";
}

// 下拉切换时同步提示：三种方式的说明各写成一个 span，按当前值显隐，
// 这样多语言走的是静态词表（动态 innerHTML 的字串观察器接不住）
function lipSelectMp4Mode() {
    var wrap = document.getElementById("hint_lipExportMode");
    if (!wrap) { return; }
    var m = lipGetMp4Mode();
    var spans = wrap.querySelectorAll("[data-mode-hint]");
    for (var i = 0; i < spans.length; i++) {
        spans[i].style.display = spans[i].getAttribute("data-mode-hint") === m ? "" : "none";
    }
}

// MP4 导出入口：优先走离线编码（WebCodecs），环境不支持时退回实时录制。
// 导出面板上的「MP4输出」和 CLI 都走这里，行为保持一致。
// force：不传 / "auto" 走页面下拉的「编码方式」；"record" 强制实时录制（CLI --encoder record 用）；
// "offline" 只走离线编码，失败直接报错，不再偷偷退回收录。
function lipExportMp4(force) {
    if (lipState.exporting) { tip("正在导出中，请稍等"); return; }
    if (!lipState.envelope) { tip("请先选择一段音频"); return; }
    // 命令行 force 优先（CLI --encoder），页面上没传 force 时读「编码方式」下拉
    var want = (force === "record" || force === "offline") ? force : lipGetMp4Mode();
    if (!lipState.staticReady || !lipRegionsReady()) {
        // 图层 / 区间快照图片还没加载完，稍等一下再开始，避免导出缺图层
        lipShowExportProgress("准备图层中");
        setTimeout(function () { lipExportMp4(want || undefined); }, 200);
        return;
    }
    if (want === "record") { lipExportMp4ByRecording(); return; }
    if (typeof window.lipMp4EncodeOffline === "function") {
        lipExportMp4Offline(want === "offline");
        return;
    }
    if (want === "offline") {
        lipHideExportProgress();
        tip("当前环境没有 WebCodecs，无法离线编码");
        return;
    }
    lipExportMp4ByRecording();
}

// 按当前导出设置拼一份离线编码参数（尺寸取偶数，H.264 要求）
function lipMp4ExportOptions() {
    var fps = Math.max(1, Math.min(120, lipGetExportFps()));
    var raw = Math.min(1080, Number(document.getElementById("input_lipExportSize").value) || 360);
    var width = Math.max(2, raw - (raw % 2));
    var rawH = Math.round(width * canvasSizeY / canvasSizeX);
    var height = Math.max(2, rawH - (rawH % 2));
    var ab = lipState.audioBuffer;
    return {
        fps: fps,
        width: width,
        height: height,
        bg: document.getElementById("input_lipMp4Bg").value || "#0000FF",
        channels: ab ? ab.numberOfChannels : 2,
        sampleRate: ab ? ab.sampleRate : 48000
    };
}

// 离线编码：逐帧渲染 + WebCodecs 编码，不再跟着音频实时播，速度只看 CPU。
// 环境不支持 H.264 或 AAC 时自动退回实时录制，避免导出无声片或直接失败。
function lipExportMp4Offline(onlyOffline) {
    var opt = lipMp4ExportOptions();
    var total = Math.max(1, Math.round(lipState.duration * opt.fps));
    lipPause();
    lipState.exporting = true;
    lipState.cancelRecording = false;
    lipShowExportProgress("准备中");

    window.lipMp4Probe(opt).then(function (cap) {
        if (!cap.video || !cap.audio) {
            lipState.exporting = false;
            if (onlyOffline) {
                lipHideExportProgress();
                lipSetExportStatus("离线编码不可用：" + (cap.reason || ""));
                tip("离线编码不可用：" + (cap.reason || ""), 5000);
                return null;
            }
            console.info("离线 MP4 不可用，改用实时录制：" + (cap.reason || ""));
            lipExportMp4ByRecording();
            return null;
        }
        return window.lipMp4EncodeOffline({
            width: opt.width,
            height: opt.height,
            fps: opt.fps,
            bg: opt.bg,
            codec: cap.codec,
            // 有 HTML5+ 时走分段直写盘，不要 Blob（1080p 长音频上省一份整片内存）
            partsOnly: (typeof plus !== "undefined" && !!plus.io),
            shouldCancel: function () { return !!lipState.cancelRecording; },
            onProgress: function (pct, text, stagePct) {
                // lipMp4 的 pct 是编码全程进度（渲染 0~85% / 音频 85~95% / 封装 95~100%），
                // stagePct 是当前这一小步的进度；老版本没传第三参时从文案里抠百分比兜底
                var stage = "离线编码中";
                var cur = 0;
                var label = String(text || "");
                if (label.indexOf("离线渲染") === 0) { stage = "离线渲染中"; }
                else if (label.indexOf("音频编码") === 0) { stage = "音频编码中"; }
                else if (label.indexOf("封装") >= 0) { stage = "封装中"; }
                else if (label.indexOf("MP4 已生成") === 0) { stage = "封装中"; }
                if (typeof stagePct === "number") {
                    cur = stagePct * 100;
                }
                else {
                    var m = /(\d+)%/.exec(label);
                    if (m) { cur = Number(m[1]); }
                    else if (stage === "封装中") { cur = 100; }
                }
                lipSetExportProgress(stage, cur, lipClampPct(pct * 100) * LIP_EXPORT_GEN_SPAN / 100);
            }
        }).then(function (res) {
            lipState.exporting = false;
            if (lipState.cancelRecording) {
                lipState.cancelRecording = false;
                lipHideExportProgress();
                lipSetExportStatus("");
                return;
            }
            var secs = (res.ms / 1000).toFixed(1);
            // 视频已经编好了，后面保存阶段接着用同一块进度面板走完
            // 名字只排一次：快存失败退回老路时沿用同一个，不会留下两个时间戳不同的文件
            var mp4Name = lipUniqueFileName(lipSafeFileName() + "_蓝底对口型.mp4");
            var okText = "MP4 导出完成（" + res.frames + " 帧 / " + secs + " 秒 / " + res.width + "x" + res.height + "）";
            function onSaved() {
                lipSetExportStatus(okText);
                tip("MP4 导出完成");
            }
            function onSaveFail(msg) {
                lipHideExportProgress();
                lipSetExportStatus("视频保存失败：" + msg);
            }
            function blobOf() {
                // partsOnly 模式没有现成 Blob（省一份整片内存），要用的时候再拼
                if (res.blob) { return res.blob; }
                res.blob = new Blob(res.parts || [], { type: "video/mp4" });
                return res.blob;
            }
            // 手机端优先走快存：分段流式写盘，不生成整包 base64；不支持或出错再退回老路
            if (res.parts && lipSaveMp4PartsFast(res.parts, mp4Name, onSaved, function (msg) {
                console.warn("[lipExport] 快存没成，退回整包保存：" + msg);
                lipSaveBlobToAlbum(blobOf(), mp4Name, onSaved, onSaveFail, true);
            }, true)) {
                return;
            }
            lipDownloadBlob(blobOf(), mp4Name, onSaved, onSaveFail);
        });
    }).catch(function (err) {
        lipState.exporting = false;
        // 用户自己中途退出（离开模式 / 关面板）不算失败，别又给他开一次录制
        if (lipState.cancelRecording) {
            lipState.cancelRecording = false;
            lipHideExportProgress();
            lipSetExportStatus("");
            return;
        }
        if (onlyOffline) {
            lipHideExportProgress();
            lipSetExportStatus("离线编码失败：" + ((err && err.message) || err));
            tip("离线编码失败：" + ((err && err.message) || err), 5000);
            return;
        }
        // 中途出错不让人白等：记一笔日志再退回实时录制
        console.error("离线编码失败", err);
        // 退回实时录制前不额外弹文字进度，录制流程自己会把进度面板复位
        tip("离线编码失败，改用实时录制");
        setTimeout(lipExportMp4ByRecording, 60);
    });
}

// 老路子：开 MediaRecorder 实时录画布，音频多长就等多久。
// 保留它当兜底（老 WebView 没有 WebCodecs 时只能用这个）。
function lipExportMp4ByRecording() {
    if (lipState.exporting) { tip("正在导出中，请稍等"); return; }
    if (!lipState.envelope) { tip("请先选择一段音频"); return; }
    if (!lipState.staticReady || !lipRegionsReady()) {
        lipShowExportProgress("准备图层中");
        setTimeout(lipExportMp4ByRecording, 200);
        return;
    }
    if (typeof MediaRecorder === "undefined" || !HTMLCanvasElement.prototype.captureStream) {
        lipHideExportProgress();
        tip("当前环境不支持视频录制");
        return;
    }

    lipPause();
    lipState.exporting = true;
    lipState.cancelRecording = false;

    var fps = lipGetExportFps(); // 导出帧率（最高 120fps，与 GIF 共用设置）
    // MP4 分辨率上限 1080p：宽度取尺寸选项，高度按立绘比例推导
    var width = Math.min(1080, Number(document.getElementById("input_lipExportSize").value) || 360);
    var height = Math.max(2, Math.round(width * canvasSizeY / canvasSizeX));
    var cv = document.createElement("canvas");
    cv.width = width;
    cv.height = height;
    var ctx = cv.getContext("2d");
    lipState.exportCanvas = cv;
    lipState.exportCtx = ctx;
    lipState.exportW = width;
    lipState.exportH = height;
    lipState.exportBg = document.getElementById("input_lipMp4Bg").value || "#0000FF";
    lipDrawScene(ctx, width, height, 0, lipState.exportBg);

    var stream;
    try {
        stream = cv.captureStream(fps);
    } catch (e) {
        lipHideExportProgress();
        tip("无法录制画布：" + (e.message || e));
        lipState.exporting = false;
        return;
    }

    // 把音频轨塞进视频流里（浏览器不支持时也能继续录无声视频）
    try {
        var actx = lipGetAudioCtx();
        if (actx.state === "suspended") { actx.resume(); }
        var src = lipEnsureMediaSource();
        if (!lipState.mediaDest) {
            lipState.mediaDest = actx.createMediaStreamDestination();
            src.connect(lipState.mediaDest);
        }
        var tracks = lipState.mediaDest.stream.getAudioTracks();
        for (var i = 0; i < tracks.length; i++) { stream.addTrack(tracks[i]); }
    } catch (e) {
        console.warn("抓取音轨失败，将录制无声视频", e);
    }

    var mime = lipPickVideoMime();
    // 调用方钉死了容器（CLI --format webm）时，挑不到就直接报错，
    // 不能让它悄悄回落到默认容器，造成「要 webm 给 mp4」
    if (window.__zseForceMime && !mime) {
        lipState.exporting = false;
        lipHideExportProgress();
        lipSetExportStatus("当前内核不支持 " + window.__zseForceMime + " 录制");
        tip("当前内核不支持 " + window.__zseForceMime + " 录制，请换 --format 或换内核", 5000);
        return;
    }
    var rec;
    try {
        var recOpts = { videoBitsPerSecond: 4000000 };
        if (mime) { recOpts.mimeType = mime; }
        rec = new MediaRecorder(stream, recOpts);
    } catch (e) {
        lipHideExportProgress();
        tip("创建录制器失败：" + (e.message || e));
        lipState.exporting = false;
        return;
    }

    var chunks = [];
    rec.ondataavailable = function (e) {
        if (e.data && e.data.size > 0) { chunks.push(e.data); }
    };
    var stopped = new Promise(function (resolve) { rec.onstop = resolve; });
    lipState.recorder = rec;

    lipShowExportProgress("录制中");
    lipState.recording = true;
    lipState.exportFps = fps;
    lipState.exportLastDrawAt = 0;
    lipState.smooth = 0;
    lipState.playing = true;
    lipState.lastTick = performance.now();
    document.getElementById("button_lipPlay").innerHTML = "暂停";
    lipStartLoop();
    rec.start(250);

    var audio = lipGetAudioEl();
    try { audio.currentTime = 0; } catch (e) { }
    audio.play().catch(function (err) {
        console.error("播放失败", err);
        tip("播放失败：" + (err.message || err));
        if (lipState.recordResolve) { lipState.recordResolve(); }
    });

    // 等音频播完（用户中途暂停/离开模式时提前结束）
    var waitDone = new Promise(function (resolve) {
        var finished = false;
        var timer = null;
        var poll = null;
        function finish() {
            if (finished) { return; }
            finished = true;
            lipState.recordResolve = null;
            audio.removeEventListener("ended", finish);
            if (timer) { clearTimeout(timer); }
            if (poll) { clearInterval(poll); }
            lipState.playing = false;
            if (lipState.rafId) {
                cancelAnimationFrame(lipState.rafId);
                lipState.rafId = 0;
            }
            resolve();
        }
        lipState.recordResolve = finish;
        timer = setTimeout(finish, (lipState.duration + 5) * 1000);
        audio.addEventListener("ended", finish);
        // 轮询兜底：暂停或切换模式时也能结束
        poll = setInterval(function () {
            if (!lipState.playing || lipState.cancelRecording) { finish(); }
        }, 200);
    });

    waitDone.then(function () {
        lipState.recording = false;
        var btn = document.getElementById("button_lipPlay");
        if (btn) { btn.innerHTML = "播放"; }
        return new Promise(function (resolve) {
            // 再录 250ms 收尾，避免最后一帧丢失
            setTimeout(function () {
                try { rec.stop(); } catch (e) { console.warn(e); }
                resolve();
            }, 250);
        });
    }).then(function () {
        return stopped;
    }).then(function () {
        lipState.exporting = false;
        lipState.exportCanvas = null;
        lipState.exportCtx = null;
        if (lipState.cancelRecording) {
            lipState.cancelRecording = false;
            lipHideExportProgress();
            lipSetExportStatus("");
            return; // 中途离开模式，丢弃本次录制
        }
        var blob = new Blob(chunks, { type: (rec.mimeType || mime || "video/webm").split(";")[0] });
        var isMp4 = blob.type.indexOf("mp4") >= 0;
        var ext = isMp4 ? ".mp4" : ".webm";
        // 保存是异步的：先提示「正在保存」，真正存好 / 存失败再回调
        lipSetExportStatus("视频已录制，正在保存...");
        lipDownloadBlob(blob, lipSafeFileName() + "_蓝底对口型" + ext, function () {
            if (isMp4) {
                lipSetExportStatus("MP4 导出完成");
                tip("MP4 导出完成");
            }
            else {
                lipSetExportStatus("当前环境不支持 MP4，已导出 WebM");
                tip("当前环境不支持 MP4，已导出 WebM", 3000);
            }
        }, function (msg) {
            lipHideSaveProgress();
            lipSetExportStatus("视频保存失败：" + msg);
        });
    }).catch(function (err) {
        console.error("录制失败", err);
        lipState.recording = false;
        lipState.exporting = false;
        lipHideExportProgress();
        lipSetExportStatus("录制失败");
        tip("录制失败：" + (err && err.message ? err.message : err));
    });
}

// ============================================================
// 八、界面事件绑定
// ============================================================

document.getElementById("input_lipAudio").onchange = function () {
    var file = this.files && this.files[0];
    this.value = ""; // 清空，允许重复选择同一个文件
    if (!file) { return; }
    lipLoadFile(file);
};

document.getElementById("input_lipUst").onchange = function () {
    var file = this.files && this.files[0];
    this.value = ""; // 清空，允许重复选择同一个文件
    if (!file) { return; }
    lipLoadUstFile(file);
};

// UST 偏移输入：每敲一个合法数字就重绘，回车 / 失焦时再规整成整数
var lipUstOffsetInput = document.getElementById("input_lipUstOffset");
if (lipUstOffsetInput) {
    lipUstOffsetInput.oninput = function () { lipOnUstOffsetInput(this); };
    lipUstOffsetInput.onchange = function () { lipCommitUstOffset(this); };
    lipUstOffsetInput.onkeydown = function (e) {
        var key = e.key || "";
        if (key === "Enter" || key === "NumpadEnter" || e.keyCode === 13) {
            e.preventDefault();
            lipCommitUstOffset(this);
            this.blur();
        }
    };
    lipUstOffsetInput.onblur = function () { lipCommitUstOffset(this); };
}

document.getElementById("input_lipProgress").oninput = function () {
    var dur = lipState.duration || lipGetAudioEl().duration || 0;
    if (!dur) { return; }
    var audio = lipGetAudioEl();
    var t = dur * Number(this.value) / 1000;
    try { audio.currentTime = t; } catch (e) { }
    lipState.smooth = lipOpennessAt(t);
    lipDrawPreviewNow(true);
    lipUpdateProgress(t);
};

// 播放时间文本：点击进入编辑；回车跳转；Esc 或失焦恢复文本显示
document.getElementById("text_lipTime").onclick = lipBeginTimeEdit;
document.getElementById("input_lipTimeJump").onkeydown = function (e) {
    var key = e.key || "";
    if (key === "Enter" || key === "NumpadEnter" || e.keyCode === 13) {
        e.preventDefault();
        lipCommitTimeEdit();
    }
    else if (key === "Escape" || e.keyCode === 27) {
        e.preventDefault();
        lipEndTimeEdit();
    }
};
document.getElementById("input_lipTimeJump").onblur = function () {
    lipEndTimeEdit();
};

// 播放轨道：轻点/拖动都不拦截，交给原生拖动条直接定位，
// 播放指针会跳到所点位置；命中哪个区间由 lipUpdateProgress 自动选中。

// 时间轴缩放拖拽条
var lipZoomInput = document.getElementById("input_lipZoom");
if (lipZoomInput) {
    lipZoomInput.oninput = function () { lipSetZoom(Number(this.value) / 100); };
}
lipSetZoom(lipState.zoom); // 初始化一次，保证轨道宽度和滑条一致

document.getElementById("input_lipSensitivity").oninput = function () {
    lipState.sensitivity = Number(this.value) / 100;
    document.getElementById("text_lipSensitivity").innerHTML = this.value + "%";
    lipDrawPreviewNow(true);
};

document.getElementById("input_lipSmooth").oninput = function () {
    lipState.smoothLevel = Number(this.value) / 100;
    document.getElementById("text_lipSmooth").innerHTML = this.value + "%";
};

// 开关改成滑动样式后，统一同步轨道的开/关配色
function lipSyncSwitchStyle(id, checked) {
    var box = document.getElementById("switchBox_" + id);
    if (box) { box.classList.toggle("isOn", !!checked); }
}

// 动画：是否上下浮动
document.getElementById("input_lipBob").onchange = function () {
    lipState.bobEnabled = this.checked;
    lipSyncSwitchStyle("lipBob", this.checked);
    lipDrawPreviewNow(true);
};

// 动画：浮动幅度
document.getElementById("input_lipBobAmp").oninput = function () {
    lipState.bobAmp = Number(this.value);
    document.getElementById("text_lipBobAmp").innerHTML = this.value + "%";
    lipDrawPreviewNow(true);
};

// 动画：浮动频率（滑条 10~60 对应 1.0~6.0Hz）
document.getElementById("input_lipBobFreq").oninput = function () {
    lipState.bobFreq = Number(this.value) / 10;
    document.getElementById("text_lipBobFreq").innerHTML = lipState.bobFreq.toFixed(1) + "Hz";
    lipDrawPreviewNow(true);
};

// 当前立绘有没有闭眼素材 / 互斥能不能用：不能用就把开关和速度条一起压灰（不偷偷改用户的开关状态），
// 具体原因记到 lipState.blinkBlockedReason，点「动画」右侧的 ? 弹窗能看到说明~
function lipSyncBlinkUI() {
    var input = document.getElementById("input_lipBlink");
    var slider = document.getElementById("input_lipBlinkSpeed");
    if (!input) { return; }
    var swaps = lipState.eyeSwaps || [];
    if (!swaps.length && lipState.eyeSwap) { swaps = [lipState.eyeSwap]; }
    var plan = lipState.eyePlan;
    var hasPlanFrames = !!(plan && plan.frames && plan.frames.length);
    var ok = hasPlanFrames || swaps.length > 0;
    var reason = "";
    if (hasPlanFrames) {
        var blocked = lipPlanBlockedReason(plan);
        if (blocked) { ok = false; reason = blocked; }
    } else if (!swaps.length) {
        ok = false;
        reason = "noClosed";
    }
    lipState.blinkBlocked = !ok;
    lipState.blinkBlockedReason = ok ? "" : reason;
    input.disabled = !ok;
    if (slider) { slider.disabled = !ok; }
    // 肉眼可见的置灰态：开关盒子、整个开关行、速度文本都挂上同一个 isDisabled 类~
    var box = document.getElementById("switchBox_lipBlink");
    if (box) { box.classList.toggle("isDisabled", !ok); }
    var row = input.parentNode;
    while (row && row !== document.body && !(row.classList && row.classList.contains("switchRow"))) { row = row.parentNode; }
    if (row && row.classList) { row.classList.toggle("isDisabled", !ok); }
    var speedText = document.getElementById("text_lipBlinkSpeed");
    if (speedText && speedText.classList) { speedText.classList.toggle("isDisabled", !ok); }
    lipSyncSwitchStyle("lipBlink", ok && input.checked);
}

// 供「动画」右侧 ? 弹窗拼当前状态说明用：为什么压灰 / 按像素挑了哪张闭眼帧~
function lipBlinkHelpStatus() {
    var swaps = lipState.eyeSwaps || [];
    if (!swaps.length && lipState.eyeSwap) { swaps = [lipState.eyeSwap]; }
    var plan = lipState.eyePlan;
    var hasPlanFrames = !!(plan && plan.frames && plan.frames.length);
    var lines = [];
    if (hasPlanFrames) {
        var blocked = lipPlanBlockedReason(plan);
        if (blocked === "mutexOff") {
            lines.push("现在自动眨眼是压灰的：这个立绘用了多个眼睛分组，闭眼时需要靠立绘互斥让其它眼睛分组里显示着的睁眼元素暂时消失；你在对口型里关掉了「立绘互斥」（立绘设置里的「自动适配人物图层」）或者把互斥规则清空了，重新打开 / 补上规则后就能恢复~");
        } else if (blocked === "noMutex") {
            lines.push("现在自动眨眼是压灰的：这个立绘用了多个眼睛分组，闭眼时需要立绘互斥来隐藏其它眼睛分组的睁眼元素，但当前立绘没有可用的互斥规则；可以到立绘设置的「互斥逻辑」里写一条规则，或者只保留一个眼睛分组~");
        }
    } else if (!swaps.length) {
        lines.push("当前立绘的眼睛里没有闭眼素材，自动眨眼暂时用不了");
    }
    if (swaps.length) {
        // 素材名认不出闭眼，是按像素特征挑的：告诉用户用的是哪张，免得以为是乱挑
        var pixelNames = [];
        for (var i = 0; i < swaps.length; i++) {
            if (swaps[i] && swaps[i].byPixel && swaps[i].closed) { pixelNames.push(swaps[i].closed.name); }
        }
        if (pixelNames.length) {
            lines.push("素材名里没有闭眼关键词，按画面特征挑了「" + pixelNames.join("」「") + "」当闭合帧");
        }
    }
    return lines.join("\n");
}

// 动画：是否自动眨眼
document.getElementById("input_lipBlink").onchange = function () {
    lipState.blinkEnabled = this.checked;
    lipSyncSwitchStyle("lipBlink", this.checked);
    lipDrawPreviewNow(true);
};

// 动画：眨眼速度（滑条 50~200 对应 0.5×~2.0×）
document.getElementById("input_lipBlinkSpeed").oninput = function () {
    lipState.blinkSpeed = Number(this.value) / 100;
    document.getElementById("text_lipBlinkSpeed").textContent = lipState.blinkSpeed.toFixed(1) + "×";
    lipBuildBlinkWindows();   // 间隔和合眼时长都跟速度走，改完重排时刻表
    lipDrawPreviewNow(true);
};

// 片段衔接：是否启用交接处的“挤压—回弹”过渡（默认关闭）
document.getElementById("input_lipTransition").onchange = function () {
    var idx = lipJointPanelIndex;
    var on = this.checked;
    lipSyncSwitchStyle("lipTransition", on);
    if (idx > 0 && idx < lipState.regions.length) {
        lipRegionTrans(lipState.regions[idx - 1], "end").on = on;
        lipRegionTrans(lipState.regions[idx], "start").on = on;
        lipDrawPreviewNow(true);
    }
};

// 分界面板里的四个衔接滑块：挤压写左侧区间末尾，回弹写右侧区间开头
function lipBindJointTransSlider(inputId, textId, kind, isDur) {
    var input = document.getElementById(inputId);
    if (!input) { return; }
    input.oninput = function () {
        var idx = lipJointPanelIndex;
        if (idx <= 0 || idx >= lipState.regions.length) { return; }
        var region = (kind === "end") ? lipState.regions[idx - 1] : lipState.regions[idx];
        var t = lipRegionTrans(region, kind);
        if (isDur) { t.dur = Number(this.value) / 100; }
        else { t.amp = Number(this.value); }
        var text = document.getElementById(textId);
        if (text) { text.innerHTML = isDur ? (t.dur.toFixed(2) + "s") : (t.amp + "%"); }
        lipDrawPreviewNow(true);
    };
}
lipBindJointTransSlider("input_lipTransitionSqueezeDur", "text_lipTransitionSqueezeDur", "end", true);
lipBindJointTransSlider("input_lipTransitionSquash", "text_lipTransitionSquash", "end", false);
lipBindJointTransSlider("input_lipTransitionReboundDur", "text_lipTransitionReboundDur", "start", true);
lipBindJointTransSlider("input_lipTransitionRebound", "text_lipTransitionRebound", "start", false);

// 片段衔接：开头回弹写在第一个区间开头，末尾挤压写在最后一个区间末尾
function lipBindEdgeTransSwitch(inputId, key, kind, pickLast) {
    var input = document.getElementById(inputId);
    if (!input) { return; }
    input.onchange = function () {
        var region = pickLast ? lipLastRegion() : lipFirstRegion();
        if (!region) { return; }
        lipRegionTrans(region, kind).on = this.checked;
        lipSyncSwitchStyle("lip" + key, this.checked);
        lipDrawPreviewNow(true);
    };
}
lipBindEdgeTransSwitch("input_lipHeadRebound", "HeadRebound", "start", false);
lipBindEdgeTransSwitch("input_lipTailSqueeze", "TailSqueeze", "end", true);

// 主面板首尾衔接的时长/幅度滑条：同样写到第一个 / 最后一个区间
function lipBindEdgeTransSlider(inputId, textId, kind, pickLast, isDur) {
    var input = document.getElementById(inputId);
    if (!input) { return; }
    input.oninput = function () {
        var region = pickLast ? lipLastRegion() : lipFirstRegion();
        if (!region) { return; }
        var t = lipRegionTrans(region, kind);
        if (isDur) { t.dur = Number(this.value) / 100; }
        else { t.amp = Number(this.value); }
        var text = document.getElementById(textId);
        if (text) { text.innerHTML = isDur ? (t.dur.toFixed(2) + "s") : (t.amp + "%"); }
        lipDrawPreviewNow(true);
    };
}
lipBindEdgeTransSlider("input_lipHeadReboundDur", "text_lipHeadReboundDur", "start", false, true);
lipBindEdgeTransSlider("input_lipHeadReboundAmp", "text_lipHeadReboundAmp", "start", false, false);
lipBindEdgeTransSlider("input_lipTailSqueezeDur", "text_lipTailSqueezeDur", "end", true, true);
lipBindEdgeTransSlider("input_lipTailSqueezeAmp", "text_lipTailSqueezeAmp", "end", true, false);

// ---------- 数值直接编辑 ----------
// 滑条右侧的数值点一下变成输入框：直接输入数字，回车提交，Esc 或失焦取消。
// factor 把“显示的数值”换算成滑条内部值（秒 ×100、Hz ×10、百分比 ×1）
function lipBindEditableValue(textId, inputId, factor) {
    var text = document.getElementById(textId);
    var slider = document.getElementById(inputId);
    if (!text || !slider) { return; }
    text.title = "点击输入数值";
    text.style.cursor = "text";
    text.onclick = function () {
        if (text._lipEditBox) { return; }
        var box = document.createElement("input");
        box.type = "text";
        box.inputMode = "decimal";
        box.className = "lipValueEdit";
        // 去掉 % / s / Hz 等单位，只留数字方便直接改
        box.value = String(text.innerHTML).replace(/[^0-9.\-]/g, "");
        var finished = false;
        var finish = function (commit) {
            if (finished) { return; }
            finished = true;
            text._lipEditBox = null;
            if (commit) {
                var num = parseFloat(box.value);
                if (isFinite(num)) {
                    var raw = num * factor;
                    var min = parseFloat(slider.min);
                    var max = parseFloat(slider.max);
                    if (isFinite(min)) { raw = Math.max(min, raw); }
                    if (isFinite(max)) { raw = Math.min(max, raw); }
                    slider.value = String(Math.round(raw));
                    // 复用滑条自己的 oninput：数值文本、预览和状态都跟着刷新
                    if (typeof slider.oninput === "function") { slider.oninput.call(slider); }
                }
            }
            if (box.parentNode) { box.parentNode.removeChild(box); }
            text.style.display = "";
        };
        box.onkeydown = function (e) {
            var key = e.key || "";
            if (key === "Enter" || key === "NumpadEnter" || e.keyCode === 13) {
                e.preventDefault();
                finish(true);
            }
            else if (key === "Escape" || e.keyCode === 27) {
                e.preventDefault();
                finish(false);
            }
        };
        box.onblur = function () { finish(false); }; // 点到别处视为取消，避免误改
        text._lipEditBox = box;
        text.style.display = "none";
        text.parentNode.insertBefore(box, text.nextSibling);
        try { box.focus(); box.select(); } catch (e) { }
    };
}

// 主面板与区间分界面板里所有滑条的数值都支持点击编辑
lipBindEditableValue("text_lipSensitivity", "input_lipSensitivity", 1);
lipBindEditableValue("text_lipSmooth", "input_lipSmooth", 1);
lipBindEditableValue("text_lipBobAmp", "input_lipBobAmp", 1);
lipBindEditableValue("text_lipBobFreq", "input_lipBobFreq", 10);
lipBindEditableValue("text_lipHeadReboundDur", "input_lipHeadReboundDur", 100);
lipBindEditableValue("text_lipHeadReboundAmp", "input_lipHeadReboundAmp", 1);
lipBindEditableValue("text_lipTailSqueezeDur", "input_lipTailSqueezeDur", 100);
lipBindEditableValue("text_lipTailSqueezeAmp", "input_lipTailSqueezeAmp", 1);
lipBindEditableValue("text_lipTransitionSqueezeDur", "input_lipTransitionSqueezeDur", 100);
lipBindEditableValue("text_lipTransitionSquash", "input_lipTransitionSquash", 1);
lipBindEditableValue("text_lipTransitionReboundDur", "input_lipTransitionReboundDur", 100);
lipBindEditableValue("text_lipTransitionRebound", "input_lipTransitionRebound", 1);

// ---------- 说明弹框 ----------
// 朗读面板各标题右侧的问号统一走这里：内容按功能分开维护，弹框复用现有 showDialog 外壳与动画
var lipHelpTexts = {
    main: {
        title: "朗读对口型",
        content: "上传一段朗读音频，立绘会根据音量、音高大致张嘴。\n导出选项在右上角「导出」按钮里。"
    },
    audio: {
        title: "音频",
        content: "点「选择音频」上传一段朗读音频（mp3 / wav / m4a 等）。\n上传后会自动分析口型，进度和结果显示在下方。\n导入 .ust 乐谱（BETA）后，口型改由音符的时值和歌词里的元音决定，响度只负责「有没有在唱」：\n· 只看第一轨，多轨工程请先在 UTAU / OpenUtau 里合成一轨；\n· 导入后按音频自动对齐，可用「偏移」手动微调（正数表示音频晚）；\n· 取消勾选嘴部素材后，乐谱只会在勾选的那几帧里挑。"
    },
    ustOffset: {
        title: "偏移",
        content: "偏移是乐谱相对音频的整体平移，单位毫秒（ms），正数表示音频比乐谱晚。\n导入 .ust 后会先按音频自动对齐，这里可以直接改数字微调；改完立即按新偏移重绘口型。\n还没导入乐谱时不能改；先用「导入」按钮选「导入 UST 乐谱」，再回来调。"
    },
    preview: {
        title: "预览",
        content: "点「播放」试听音频并实时预览口型，点「停止」结束播放。\n下方进度条同时是区间时间轴：可以点击或拖动定位，上面的色块代表区间。\n再下面的缩放拖拽条可以放大/缩小时间轴，两端的加减按钮用来快速缩放。"
    },
    regions: {
        title: "立绘样式关键帧",
        content: "在不同时间段内显示立绘的不同样式。\n整个音频默认只有一个区间，直接铺满整条轨道；把播放指针移到想分开的位置，点轨道上方的「裁切」就会一分为二。\n轻点时间轴上的区间会把播放指针跳到该位置，并自动选中该区间；两个区间中间的按钮可以删除区间或更改分界位置。\n选中某个区间后，修改立绘样式会自动保存到该区间，区间内的嘴部仍会根据音频自动对口型。"
    },
    mouth: {
        title: "口型",
        content: "灵敏度越高，张嘴幅度越大；平滑越高，口型变化越柔和。\n具体嘴部素材会根据当前立绘自动匹配。"
    },
    mouthMap: {
        title: "元音嘴部帧",
        content: "导入 .ust 乐谱后，口型会按歌词的元音来挑嘴部素材。\n在立绘调整页的工具条里点「元音嘴部帧」，可以给 a / i / u / e / o 和闭嘴/静音各挑一张嘴部素材：点素材卡片就指定，再点一次已手动指定的卡片就退回内置对照表。\n如果立绘标了多个嘴部分组（比如抬头 / 不抬头两套嘴），弹窗会按分组分块，每个分组各自配一套；同一元音在不同分组可以指不同帧，渲染时按当前显示 / 勾选的那套嘴二选一，不会两套叠着画。\n每行默认按内置对照表把对应的那一帧选好，直接看得到当前用的是哪张嘴；对不上的立绘（比如自己导入的 PSD）再点别的卡片换掉就行。\n没勾选的嘴部素材也能点，选中后会自动帮你勾上；之后在「嘴巴」列表里取消勾选，指到它的那一行会暂时退回内置对照表。\n弹窗顶部的「恢复自动」会清掉当前立绘的手动指定；手动指定按立绘和分组分别保存，换立绘再换回来、切换抬头状态、保存或重新打开项目都会保留。\n「用乐谱定口型」打开时，对口型模式里立绘设置的嘴巴分组会压灰锁住，口型直接按勾选的嘴形来。"
    },
    bob: {
        title: "动画",
        content: function () {
            var base = "开启「说话时上下浮动」后，立绘会随声音轻微上下浮动。\n幅度控制浮动大小，频率控制浮动快慢。\n\n「自动眨眼（BETA）」会在说话过程中随机眨眼：从当前立绘的眼睛里找半闭眼 / 闭眼那张，按 睁→半闭→闭→半闭→睁 过渡，约 18% 的几率连眨两下。\n速度同时控制眨眼间隔和合眼时长（0.5× 又慢又稀少，2.0× 又勤又快）；导出 GIF / MP4 / 手动录屏里同样会眨，且每次导出的眨眼时刻一致。\n如果当前立绘的眼睛里没有闭眼素材，这个开关会压灰。\n"
                + "如果立绘把眼眶、眼珠拆成了两个眼睛分组，闭眼元素可以跨组挑；播放闭眼帧时会按立绘互斥让其它眼睛分组的睁眼元素暂时消失，睁眼再还原，所以「立绘互斥」（自动适配人物图层）关掉时自动眨眼会压灰。";
            var status = lipBlinkHelpStatus();
            return status ? (base + "\n\n" + status) : base;
        }
    },
    transition: {
        title: "片段衔接",
        content: "衔接参数按区间分别保存：每个区间都有自己的开头回弹和末尾挤压。\n「开头回弹」指的是整段音频第一个区间的开头，「末尾挤压」指的是最后一个区间的末尾，方便把多段视频拼接起来；开关旁的滑条可以调时长和幅度，右侧数值点一下能直接输入。\n两个区间之间的交接处挤压回弹，在中间按钮打开的面板里调整，默认关闭；面板里的「应用到全部区间分界」可以把当前分界的参数套用到所有分界。"
    },
    deleteRegion: {
        title: "选择要保留的区间",
        content: "点选要保留哪一侧：两个区间会合并成一个，保留所选那一侧的立绘样式，另一侧的时间会合并进来，剩下的区间会自动重新编号。\n不想合并可以点「返回」；如果只是想调整两个区间的分界位置，请用「更改区间位置」。"
    },
    preset: {
        title: "立绘预设码",
        content: "预设码只包含人物 id 和「列表序号.素材序号」，不包含立绘调整、自定义 PSD 和互斥规则。\n在选立绘界面粘贴后点「导入」，会切换到对应立绘并还原图层。\n如果本机存过这个人物的立绘调整、自定义立绘或互斥规则，导入前会先弹选项：继续导入、先导入互斥规则，或把本机互斥规则导出成分享码。\n本机立绘调整会让分组和图层顺序变化、序号错位，可能还原到错误图层，导入前请留意。\n互斥规则不跟着预设码走，要用 ZSEMUTEX1: 开头的分享码单独传递。\n对口型模式下嘴部由音频驱动，导入时会忽略预设里的嘴部。"
    },
    exportPreset: {
        title: "导出与预设码",
        // 说明文字按平台取值：手机端讲桥接写盘的代价，桌面端讲 GIF / MP4 本身的代价
        content: function () {
            var common = "立绘 / 表情包模式：填写文件名后导出 PNG，下方的预设码可以复制分享。\n"
                + "预设码只包含人物 id 和「列表序号.素材序号」，不含立绘调整、自定义 PSD 和互斥规则；"
                + "要分享互斥规则的话，在导入预设码的提醒里选「分享我的互斥规则」，把 ZSEMUTEX1: 分享码发给对方。\n"
                + "对方本机有立绘调整时序号会错位，导入前会弹提醒和选项。\n";
            if (typeof plus === "undefined") {
                return common
                    + "朗读对口型的透明 GIF 体积大、编码慢，通常不推荐。\n"
                    + "MP4 是逐帧离线编码，不用等音频播完，帧数也精确；"
                    + "桌面端一般比实时录制快，具体倍数看 CPU，建议先用一小段音频试速度。";
            }
            return common
                + "朗读对口型的 MP4 在页面内逐帧离线编码，不用等音频播完；保存分成分段直写，进度条会动。\n"
                + "耗时主要看这台机器的 CPU 和存储速度，内存小的老机型可能反而比实时录制更慢，建议先用一小段音频试试。";
        }
    },
    presetRegion: {
        title: "区间预设码",
        content: "复制当前区间的预设码，或粘贴别人的区间预设码导入。\n区间预设码同样只包含人物 id、图层序号和嘴部序号，不包含立绘调整、自定义 PSD 和互斥规则；本机立绘调整会让序号错位，导入前会先提醒，并可先导入互斥规则。\n互斥规则用 ZSEMUTEX1: 开头的分享码单独传递，导入时会校验人物一致并检查语法；对口型模式导入时嘴部仍跟随音频，不会被覆盖。"
    }
};
function lipShowHelp(key) {
    var item = lipHelpTexts[key];
    if (!item) { return; }
    // content 允许写成函数：需要按平台给不同说明时，在打开弹框时再取值
    var content = (typeof item.content === "function") ? item.content() : item.content;
    showDialog(item.title, content);
}

// 导出帧数输入：回车或失焦时校验，非法输入回到上次有效值
var lipExportFpsInput = document.getElementById("input_lipExportFps");
if (lipExportFpsInput) {
    lipExportFpsInput.onkeydown = function (e) {
        if (e.key === "Enter") { e.preventDefault(); lipCommitExportFps(); this.blur(); }
    };
    lipExportFpsInput.onblur = lipCommitExportFps;
}

// 手动录屏的开始等待时间：回车或失焦时夹到 0~60 秒
var lipManualWaitInput = document.getElementById("input_lipManualWait");
if (lipManualWaitInput) {
    lipManualWaitInput.onkeydown = function (e) {
        if (e.key === "Enter") { e.preventDefault(); lipCommitManualWait(); this.blur(); }
    };
    lipManualWaitInput.onblur = lipCommitManualWait;
}

// 音频自然播放结束
document.getElementById("lipAudio").addEventListener("ended", function () {
    // 手动录屏：播放一遍结束，进入结束卡流程
    if (lipManual.active) { lipManualFinish(); return; }
    if (lipState.recording) { return; } // 录制流程自己会收尾
    lipState.playing = false;
    if (lipState.rafId) {
        cancelAnimationFrame(lipState.rafId);
        lipState.rafId = 0;
    }
    var btn = document.getElementById("button_lipPlay");
    if (btn) { btn.innerHTML = "播放"; }
    lipState.smooth = 0;
    lipDrawPreviewNow(true);
    lipUpdateProgress(0);
});

// 兜底刷新：窗口最小化等情况下 rAF 会被节流，用 timeupdate 保证口型仍在推进
document.getElementById("lipAudio").addEventListener("timeupdate", function () {
    if (!lipState.playing) { return; }
    var now = performance.now();
    if (lipState.lastFrameAt && now - lipState.lastFrameAt < 300) { return; }
    var t = this.currentTime || 0;
    lipState.smooth = lipOpennessAt(t);
    lipDrawPreviewNow(true);
    lipUpdateProgress(t);
});

// 切换立绘时 decideView 会重新加载立绘 js；若正处于朗读模式，让预览跟着刷新
// （render() 里已经会调用 lipOnSpriteChanged，这里不需要额外监听）
