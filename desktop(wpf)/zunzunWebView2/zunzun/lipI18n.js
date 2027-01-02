/*
 * 俊达萌立绘编辑器 · 多语言（简体中文 / English / 日本語）
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 设计取舍：
 * 1) 词条用「中文原文」当 key，不另造 id。这样老代码里那些中文串不用全改，
 *    落盘时也不用维护一张 key→中文 的对照表；缺词条就原样显示中文，不会显示成 [missing]。
 * 2) 静态文案和动态弹出的 toast 走同一套查表：DOM 里过一遍 + MutationObserver 盯着后续插入的节点。
 *    只有插值句（"正在保存 36%"）处理不了精确匹配，用 RULES 里的正则兜。
 * 3) 切换语言直接 reload：已经替换过的文本没法可靠地换回中文再换另一种，宁可刷新一次。
 *
 * 加新文案时请注意：桌面端与安卓端各有一份本文件，两份必须逐字一致（CI 的 check-i18n 会比对），
 * 界面里新出现的中文串也要在这里补上中英日三条——`node tools/check-i18n.mjs` 会扫界面源码，
 * 把没进词表的中文串列出来（只提醒、不拦截）。
 */
(function () {
    "use strict";

    var STORAGE_KEY = "lipLanguage";   // "auto" 或具体语言代码
    var DEFAULT_LANG = "zh-CN";
    var SUPPORTED = ["zh-CN", "en", "ja"];

    // ---------------- 语言选择 ----------------

    // 语言标签归一：繁体回退简体中文（同一个中文界面），其余不认识的一律英文
    function normalize(tag) {
        var t = String(tag || "").toLowerCase().replace(/_/g, "-");
        if (!t) { return null; }
        if (t === "zh" || t.indexOf("zh-") === 0) {
            // zh-hant / zh-tw / zh-hk / zh-mo 都归到简体中文界面
            return "zh-CN";
        }
        if (t === "ja" || t.indexOf("ja-") === 0) { return "ja"; }
        if (t === "en" || t.indexOf("en-") === 0) { return "en"; }
        return null;
    }

    function detect() {
        var list = [];
        try {
            if (navigator.languages && navigator.languages.length) {
                list = list.concat(navigator.languages);
            }
        } catch (e1) { }
        if (!list.length) {
            try { list.push(navigator.language); } catch (e2) { }
            try { list.push(navigator.userLanguage); } catch (e3) { }
            try { list.push(navigator.browserLanguage); } catch (e4) { }
        }
        var sawTag = false;
        for (var i = 0; i < list.length; i++) {
            if (String(list[i] == null ? "" : list[i]).trim()) { sawTag = true; }
            var code = normalize(list[i]);
            if (code) { return code; }
        }
        // 系统给得出语言但一个都不支持 → 英文（国际默认）；
        // 语言列表整个拿不到（老 WebView 的 navigator 异常）→ 简体中文，别把中文老用户首启踢成英文界面
        return sawTag ? "en" : DEFAULT_LANG;
    }

    function readPref() {
        // 网址参数优先级最高（调试、CLI、分享链接用）：?lang=en / ?lang=zh-CN
        try {
            var m = /[?&]lang=([a-zA-Z\-]+)/.exec(location.search || "");
            if (m) {
                var code = normalize(m[1]);
                if (code) { return code; }
            }
        } catch (e0) { }
        try {
            var v = localStorage.getItem(STORAGE_KEY);
            if (v === "auto") { return "auto"; }
            if (v && SUPPORTED.indexOf(v) >= 0) { return v; }
        } catch (e) { }
        return "auto";
    }

    function currentLang() {
        var pref = readPref();
        return pref === "auto" ? detect() : pref;
    }

    var lang = currentLang();

    var DICT_EN = {
        "123云盘": "123 CloudDrive",
        "MP4输出": "MP4 output",
        "X偏移:": "X offset:",
        "Y偏移:": "Y offset:",
        "上移": "Move up",
        "下移": "Move down",
        "不推荐": "Not recommended",
        "中(360)": "Medium (360)",
        "交接处挤压回弹": "Squeeze & rebound at the seam",
        "仅 MP4 使用": "Only used by MP4",
        "位置(也可直接拖拽)": "Position (or drag directly)",
        "使用和编辑立绘请遵循「官方规章」": "Please follow the official rules when using or editing sprites",
        "俊达萌立绘编辑器": "Zundamon Sprite Editor",
        "保存中，请不要退出应用": "Saving - please do not close the app",
        "停止": "Stop",
        "关闭": "Close",
        "内容:": "Content:",
        "删除区间": "Delete section",
        "删除图层": "Delete layer",
        "删除文本图层": "Delete text layer",
        "动画": "Animation",
        "区间 1": "Section 1",
        "区间 2": "Section 2",
        "区间分界": "Section boundary",
        "发现新版本": "New version available",
        "取消": "Cancel",
        "口型": "Mouth",
        "启用": "Enable",
        "回弹": "Rebound",
        "回弹时长": "Rebound duration",
        "图层": "Layer",
        "复制区间预设码": "Copy section preset code",
        "大(480)": "Large (480)",
        "大小": "Size",
        "字体:": "Font:",
        "字号:": "Font size:",
        "宽度:": "Width:",
        "导入": "Import",
        "导入自定义立绘 PSD": "Import custom PSD sprite",
        "导入预设码": "Import preset code",
        "导出": "Export",
        "小(240)": "Small (240)",
        "尺寸:": "Resolution:",
        "编码方式:": "Encoder:",
        "自动（离线优先）": "Auto (offline first)",
        "离线编码": "Offline encode",
        "实时录制": "Live record",
        "先探测编码能力": "probe encoder support first",
        "只走离线编码，失败直接报错": "offline only; error out on failure",
        "实时录制：耗时≈音频时长，但不吃内存": "live record: as long as the audio, but low memory",
        "左右翻转": "Flip horizontally",
        "帧数:": "Frames:",
        "幅度:": "Amount:",
        "平滑:": "Smoothing:",
        "应用到全部区间分界": "Apply to every boundary",
        "开头回弹": "Rebound at start",
        "开始导出": "Start export",
        "当前立绘:???": "Sprite: ???",
        "手动录屏": "Manual screen record",
        "按立绘人物排列": "Group by character",
        "按立绘画师排列": "Group by artist",
        "挤压": "Squeeze",
        "挤压时长": "Squeeze duration",
        "排列方式": "Layout",
        "描边": "Outline",
        "提示": "Notice",
        "提示:": "Notice:",
        "播放": "Play",
        "文件名:": "File name:",
        "文本图层": "Text layer",
        "新建文本图层": "New text layer",
        "旋转": "Rotate",
        "无": "None",
        "时长:": "Duration:",
        "更改区间位置": "Change boundary position",
        "朗读对口型": "Read-aloud lip sync",
        "未选择": "Not selected",
        "未选择音频": "No audio selected",
        "末尾挤压": "Squeeze at end",
        "检测更新": "Check for updates",
        "模式": "Mode",
        "模糊:": "Blur:",
        "正在读取立绘列表...": "Loading sprite list...",
        "添加图层": "Add layer",
        "灵敏度:": "Sensitivity:",
        "点击点击空白处退出": "Tap outside to dismiss",
        "片段衔接": "Section transitions",
        "确定": "OK",
        "确认": "Confirm",
        "秒（0–60，先开始录屏再等待播放）": "seconds (0-60; start recording first, then wait)",
        "稍后再说": "Later",
        "立绘样式关键帧": "Style keyframes",
        "立绘款式": "Sprite style",
        "立绘管理": "Sprite library",
        "立绘设置": "Sprite settings",
        "立绘请愿": "Sprite request",
        "等待:": "Wait:",
        "粗细:": "Thickness:",
        "終": "End",
        "编辑器模式": "Editor mode",
        "翻转": "Flip",
        "背景色:": "Background:",
        "背景颜色": "Background color",
        "能够更直观的编辑俊达萌立绘的小工具。": "A small tool for editing Zundamon sprites more directly.",
        "自动适配人物图层": "Auto-fit character layers",
        "蓝奏云": "Lanzou Cloud",
        "蓝奏云提取码：": "Lanzou share code:",
        "表情包": "Sticker",
        "表情包设置": "Sticker settings",
        "裁切": "Cut",
        "说话时上下浮动": "Bob up and down while speaking",
        "请先选择音频": "Please select an audio file first",
        "软件作者 BiliBili": "Author on BiliBili",
        "返回": "Back",
        "选择要保留的区间": "Choose the section to keep",
        "选择音频": "Choose audio",
        "透明 GIF": "Transparent GIF",
        "透明度": "Opacity",
        "重置": "Reset",
        "阴影": "Shadow",
        "音频": "Audio",
        "预览": "Preview",
        "预设码": "Preset code",
        "频率:": "Frequency:",
        "自动眨眼": "Auto blink",
        "速度:": "Speed:",
        "当前立绘的眼睛里没有闭眼素材，自动眨眼暂时用不了": "This sprite has no closed-eye asset, so auto blink is unavailable for now",
        "颜色:": "Color:",
        "12.5 或 0:12.5": "12.5 or 0:12.5",
        "动画说明": "Animation help",
        "口型说明": "Mouth help",
        "复制预设码": "Copy preset code",
        "导出与预设码说明": "Export and preset help",
        "拖动预览": "Drag to preview",
        "放大": "Zoom in",
        "放大时间轴": "Zoom in timeline",
        "文本图层说明": "Text layer help",
        "时间轴缩放": "Timeline zoom",
        "朗读对口型说明": "Read-aloud help",
        "点击输入时间跳转": "Tap to enter time and jump",
        "片段衔接说明": "Section transitions help",
        "片段预设码说明": "Section preset code help",
        "立绘样式关键帧说明": "Style keyframes help",
        "立绘管理说明": "Sprite library help",
        "粘贴预设码，例如 zun2.3|1.2,3.1": "Paste a preset code, e.g. zun2.3|1.2,3.1",
        "缩小": "Zoom out",
        "缩小时间轴": "Zoom out timeline",
        "自动适配人物图层说明": "Auto-fit help",
        "输入图片名称": "Enter image name",
        "输入文字...": "Type something...",
        "选择要保留的区间说明": "Choose section help",
        "重置视图": "Reset view",
        "面板切换": "Panel switch",
        "音频说明": "Audio help",
        "预览说明": "Preview help",
        "预设码说明": "Preset code help",
        " / 区间 ": " / section ",
        " ms（写入 ": " ms (write ",
        " ms，相册 ": " ms, album ",
        " 个区间之间）": "sections)",
        " 个区间分界": "section boundaries",
        " 个（在下方「嘴巴」列表里勾选要用的口型）": " (pick the mouths you need in the Mouth list below)",
        " 失败：": " failed: ",
        " 秒": "s",
        " 秒处裁切": "s cut point",
        " 秒（限制在相邻区间范围内）": "s (limited to the neighbouring sections)",
        " 秒）": "s)",
        " 秒，可以播放预览了的说~": "s - you can play it to preview now~",
        "1/6 准备保存": "1/6 Preparing to save",
        "2/6 Blob 转 base64": "2/6 Converting data",
        "3/6 打开文件系统（": "3/6 Opening the file system (",
        "4/6 写入文件": "4/6 Writing the file",
        "4/6 创建文件": "4/6 Creating the file",
        "6/6 保存到相册": "6/6 Saving to album",
        "Blob 转 base64 失败": "Could not convert the data",
        "FileReader 读取失败": "Could not read the file",
        "GIF 不使用": "GIF not used",
        "GIF 保存失败：": "Saving the GIF failed: ",
        "GIF 导出完成（": "GIF exported (",
        "GIF 已生成，正在保存...": "GIF is ready, saving...",
        "GIF 编码失败": "GIF encoding failed",
        "MP4 导出完成": "MP4 exported",
        "UP的一些小提示": "A few tips",
        "_对口型.gif": "_lipsync.gif",
        "_蓝底对口型": "_bluescreen_lipsync",
        "base64 内容为空": "No data to write",
        "s，点「确定」生效": "s, tap OK to apply",
        "上传一段朗读音频，立绘会根据音量、音高大致张嘴。\n导出选项在右上角「导出」按钮里。": "Upload an audio clip of speaking and the sprite will roughly open its mouth to the volume and pitch.\nExport options are under the Export button at the top right.",
        "保存完成": "Saved",
        "保存流程异常": "Saving failed",
        "保存超时（": "Save timed out (",
        "全屏演示界面缺少元素": "The presentation view is missing some elements",
        "写入导出文件失败（详见上方 [lipExport] 日志）": "Could not write the export file (see the [lipExport] log above)",
        "写入期间界面会无响应，几 MB 就要几分钟。\n": "the UI freezes while writing, and a few MB takes minutes.\n",
        "写入解码数据失败：": "Could not write the decoded data: ",
        "准备导出 GIF...": "Preparing the GIF...",
        "分析完成：": "Analysis done: ",
        "分界位置 ": "Boundary at ",
        "分界已移到 ": "Boundary moved to ",
        "创建导出文件失败": "Could not create the export file",
        "区间 ": "Section ",
        "区间分界设置（第 ": "Boundary settings (no. ",
        "区间预设码": "Section preset code",
        "参与口型：": "Mouths used: ",
        "在不同时间段内显示立绘的不同样式。\n整个音频默认只有一个区间，直接铺满整条轨道；把播放指针移到想分开的位置，点轨道上方的「裁切」就会一分为二。\n轻点时间轴上的区间会把播放指针跳到该位置，并自动选中该区间；两个区间中间的按钮可以删除区间或更改分界位置。\n选中某个区间后，修改立绘样式会自动保存到该区间，区间内的嘴部仍会根据音频自动对口型。": "Show a different sprite style in each part of the audio.\nBy default the whole audio is one section covering the track; move the playhead where you want a split and tap Cut above the timeline.\nTap a section on the timeline to jump the playhead there and select it; the buttons between two sections delete a section or move the boundary.\nWhile a section is selected, any style change is saved to that section - the mouth still follows the audio.",
        "复制失败，请手动选中预设码复制": "Copy failed - select the code and copy it manually",
        "复制当前区间的预设码，或粘贴别人的区间预设码导入。\n预设码会记录图层和嘴部序号；对口型模式导入时嘴部仍跟随音频，不会被覆盖。": "Copy this section's preset code, or paste someone else's to import it.\nThe code stores the sprite id and every layer index; in lip-sync mode the mouth still follows the audio and the mouth part of the code is ignored.",
        "导出 PNG": "Export PNG",
        "导出与预设码": "Export and preset code",
        "导出保存超时，请查看控制台 [lipExport] 日志": "Export timed out - check the [lipExport] log in the console",
        "导出内容为空": "Nothing to export",
        "已保存到相册": "Saved to album",
        "已删除区间，保留所选样式": "Section deleted, kept the style you chose",
        "已取消调整分界位置": "Boundary change cancelled",
        "已在 ": "Saved to ",
        "已套用到全部 ": "Applied to all ",
        "已导入区间预设": "Section preset imported",
        "已就绪：": "Ready: ",
        "开启「说话时上下浮动」后，立绘会随声音轻微上下浮动。\n幅度控制浮动大小，频率控制浮动快慢。": "With \"Bob up and down while speaking\" on, the sprite moves slightly with the voice.\nAmount controls how far it moves, Frequency controls how fast.",
        "开始录制，请等待音频播放完...": "Recording - wait for the audio to finish...",
        "开始录屏": "Start recording",
        "当前环境不支持 MP4，已导出 WebM": "MP4 is not supported here, exported WebM instead",
        "当前环境不支持保存到相册": "Saving to the album is not supported here",
        "当前环境不支持视频录制": "Video recording is not supported here",
        "当前环境没有 plus.android": "plus.android is not available",
        "当前立绘没有可驱动的嘴部图层，换个立绘试试": "This sprite has no mouth layer to drive - try another sprite",
        "当前：区间 ": "Now: section ",
        "当前：自动口型": "Now: auto lip sync",
        "录制失败": "Recording failed",
        "录制失败：": "Recording failed: ",
        "录屏底色": "Recording background",
        "我知道了~": "Got it~",
        "手动录屏仅支持手机端": "Manual screen recording only works on phones",
        "推荐用「手动录屏」配合手机自带录屏：倒计时结束开始播放，播完停止录屏，瞬间完成。": "Manual screen recording with the system recorder is quicker: the countdown ends, it plays, you stop recording.",
        "播放失败：": "Playback failed: ",
        "播放指针太靠近区间边缘，换个位置再裁切": "The playhead is too close to a section edge - move it and cut again",
        "文件长度不符：写入 ": "File size mismatch: wrote ",
        "新分界：": "New boundary: ",
        "无法创建 Java byte[] 缓冲区": "Could not create a Java byte[] buffer",
        "无法录制画布：": "Could not record the canvas: ",
        "无法推导临时 base64 文件路径": "Could not resolve the temp file path",
        "无法推导导出文件的绝对路径": "Could not resolve the absolute path for the export file",
        "无详细原因": "No details",
        "暂停": "Pause",
        "最好不要选取太多嘴的说，因为该对口型的实现时根据响度来判断嘴型的，像 o a 这种特殊的音声是无法特定嘴来表示的，这也是这个模式的弊端，到时候我会和尽力攻克的(挖巨坑的来了)反正就是建议直选一个闭嘴和一个张嘴的图层，这样个人感觉效果最佳的说。": "Try not to pick too many mouths: this lip sync judges mouth shapes by loudness, so sounds like o or a cannot be told apart - that is the limit of this mode, and I will keep working on it. Pick one closed and one open mouth layer, that gives the best result in my opinion.",
        "朗读对口型的 GIF / MP4 不推荐：手机端要先把成品转成 base64，再经桥接写入文件，文件越大越慢，": "GIF / MP4 are not recommended on phones: the result has to be converted to base64 and written through the bridge, so bigger files take longer, ",
        "朗读对口型的透明 GIF 体积大、编码慢；MP4 需要实时录制，导出时间与音频等长。\n": "a transparent lip-sync GIF is bulky and slow to encode; MP4 needs real-time recording, so exporting takes as long as the audio.\n",
        "未知错误": "Unknown error",
        "本区间预设码已复制": "Section preset code copied",
        "正在保存到相册...": "Saving to the album...",
        "正在写入...": "Writing...",
        "正在写入临时文件 ": "Writing the temp file ",
        "正在准备保存...": "Preparing to save...",
        "正在准备图层...": "Preparing layers...",
        "正在分析口型...（": "Analysing mouth shapes... (",
        "正在导出中，请稍等": "Exporting - please wait",
        "正在尝试 Java 流式解码...": "Trying streaming decode...",
        "正在录制... ": "Recording... ",
        "正在生成 GIF... ": "Generating the GIF... ",
        "正在解码写入 ": "Decoding ",
        "正在解码写入...": "Decoding and writing...",
        "正在读取音频...": "Reading the audio...",
        "正在转换数据 ": "Converting data ",
        "没有找到嘴部图层": "No mouth layer found",
        "灵敏度越高，张嘴幅度越大；平滑越高，口型变化越柔和。\n具体嘴部素材会根据当前立绘自动匹配。": "Higher sensitivity opens the mouth wider; higher smoothing makes the changes softer.\nThe mouth images are matched to the current sprite automatically.",
        "点「播放」试听音频并实时预览口型，点「停止」结束播放。\n下方进度条同时是区间时间轴：可以点击或拖动定位，上面的色块代表区间。\n再下面的缩放拖拽条可以放大/缩小时间轴，两端的加减按钮用来快速缩放。": "Tap Play to listen and preview the lip sync live; tap Stop to end playback.\nThe bar below is also the section timeline: tap or drag to seek, and the coloured blocks are sections.\nThe bar under that zooms the timeline; the +/- buttons at its ends zoom quickly.",
        "点「选择音频」上传一段朗读音频（mp3 / wav / m4a 等）。\n上传后会自动分析口型，进度和结果显示在下方。": "Tap Choose audio to upload a clip (mp3 / wav / m4a and so on).\nIt is analysed automatically and the progress and result show below.",
        "点击输入数值": "Tap to enter a value",
        "点选要保留哪一侧：两个区间会合并成一个，保留所选那一侧的立绘样式，另一侧的时间会合并进来，剩下的区间会自动重新编号。\n不想合并可以点「返回」；如果只是想调整两个区间的分界位置，请用「更改区间位置」。": "Pick which side to keep: the two sections merge into one, keeping the sprite style of the side you pick, and the other side's time is merged in. The remaining sections are renumbered automatically.\nTap Back to cancel; if you only want to move the boundary, use Change boundary position instead.",
        "点选要保留的那一侧，另一侧的时间会合并进来": "Pick the side to keep; the other side's time is merged in",
        "电脑端推荐直接用「MP4输出」，文件小、兼容性好。": "On desktop, MP4 output is the best choice: smaller files, better compatibility.",
        "相册保存失败（文件在 ": "Saving to the album failed (file at ",
        "立绘 / 表情包模式：填写文件名后导出 PNG，下方的预设码可以复制分享。\n": "Sprite / sticker mode: enter a file name and export PNG; the preset code below can be copied and shared.\n",
        "立绘还在加载，请稍等": "The sprite is still loading - one moment",
        "立绘预设码": "Sprite preset code",
        "第 ": "No. ",
        "至少要保留一个区间": "Keep at least one section",
        "衔接参数按区间分别保存：每个区间都有自己的开头回弹和末尾挤压。\n「开头回弹」指的是整段音频第一个区间的开头，「末尾挤压」指的是最后一个区间的末尾，方便把多段视频拼接起来；开关旁的滑条可以调时长和幅度，右侧数值点一下能直接输入。\n两个区间之间的交接处挤压回弹，在中间按钮打开的面板里调整，默认关闭；面板里的「应用到全部区间分界」可以把当前分界的参数套用到所有分界。": "Transition settings are stored per section: each section has its own rebound at the start and squeeze at the end.\n\"Rebound at start\" applies to the beginning of the first section of the whole audio, \"Squeeze at end\" to the end of the last one - handy when you join several videos. The slider next to each switch sets duration and amount; tap the number on the right to type it in.\nThe squeeze and rebound at the seam between two sections is set in the panel opened by the middle button, off by default; Apply to every boundary copies the current seam's settings to all seams.",
        "视频保存失败：": "Saving the video failed: ",
        "视频已录制，正在保存...": "Video recorded, saving...",
        "访问文件系统失败": "Could not access the file system",
        "请先选中一个区间": "Select a section first",
        "请先选择一段音频": "Please choose an audio file first",
        "请先选择并等待音频分析完成": "Please choose an audio file and wait for the analysis to finish",
        "请先选择立绘": "Please choose a sprite first",
        "请把播放指针移到新的分界位置，再点「确定」": "Move the playhead to the new boundary first, then tap OK",
        "读取解码数据失败：": "Could not read the decoded data: ",
        "这个预设码属于「": "This preset code belongs to \"",
        "音频分析完成": "Audio analysis finished",
        "音频解析失败": "Could not decode the audio",
        "音频解析失败，请换成 mp3 / wav / m4a 试试": "Could not decode the audio - try mp3 / wav / m4a",
        "音频还在分析中，请稍等": "The audio is still being analysed - one moment",
        "音频还没分析完成": "The audio analysis has not finished yet",
        "预设码格式不正确": "The preset code is malformed",
        "预设码记录人物 id 和各个图层的序号，可以直接复制分享。\n在选立绘界面粘贴后点「导入」，会切换到对应立绘并还原图层。\n对口型模式下嘴部由音频驱动，导入时会忽略预设里的嘴部。": "The preset code stores the sprite id and the index of every layer, so it can be copied and shared.\nPaste it in the sprite picker and tap Import to switch to that sprite with the layers restored.\nIn lip-sync mode the mouth is driven by the audio, so the mouth part of the code is ignored on import.",
        "预设码里没有可用的图层": "The preset code has no usable layers",
        " · 不可卸载": " · cannot be removed",
        " · 画师：": " · Artist: ",
        " 个。": ".",
        " 个元素": " elements",
        " 个元素，按 PSD 的图层文件夹自动分组，可在「立绘管理 - 设置」里调整的说~": " elements, grouped automatically by the PSD layer folders; you can adjust this in Sprite library - Settings~",
        " 个），切换后只保留一个默认区间。\n确定要切换到「": "), switching resets the existing sections. Continue?",
        " 个，按位置匹配 ": ", position-matched ",
        " 个，按名称匹配 ": ", name-matched ",
        " 个：按图层路径匹配 ": ": layer-path matches ",
        " 是否存在。": ".",
        " 组 / ": " groups / ",
        "PSD 解析失败：": "Could not read the PSD: ",
        "PSD 解析库没有加载，无法导入。": "The PSD parser is not loaded, cannot import.",
        "PSD 里没有可用的图层。": "No usable layers in this PSD.",
        "[ERR] base64 加载失败：": "base64 load failed: ",
        "[ERR] bitmap 保存失败：": "bitmap save failed: ",
        "[ERR] gallery.save 失败：": "gallery.save failed: ",
        "[ERR] plus.gallery 不存在": "plus.gallery is missing",
        "\n\nPSD 中未使用的图层（": "\n\nLayers unused in the PSD (",
        "\n\n未对上的图层项（": "\n\nUnmatched layer entries (",
        "\n共 ": "\nTotal ",
        "」吗？": "\"?",
        "」并重置已有区间（当前 ": "\" and reset the existing sections (currently ",
        "」数据，并从立绘列表里移除。\n确定卸载吗？": "\" data and remove it from the sprite list.\nRemove it?",
        "下载已触发": "Download started",
        "人物图层不可删除": "Character layers cannot be deleted",
        "会保留为占位。\n之后点击它仍可重新导入 PSD，确定卸载吗？": " will stay as a placeholder.\nYou can tap it later to import the PSD again. Remove it?",
        "位置用上面的「位置」滑条调整，也可以直接在预览图上拖拽。": "Use the Position slider above, or drag directly on the preview.",
        "先点「新建文本图层」，再在图层列表里选中它，就能改下面的内容、字体、字号、粗细、颜色，以及描边和阴影。\n": "Tap New text layer first, then select it in the layer list to edit the content, font, size, weight, colour, outline and shadow below.\n",
        "关闭后不再自动适配，并且所有素材列表都会变成可多选，方便自由组合图层。": "When this is off, auto-fitting stops and every material list becomes multi-select so you can combine layers freely.",
        "内置立绘": "Built-in sprites",
        "内置立绘的调整只保存在本机，不会改动程序自带的立绘 js，也不能卸载的说。\n": "Adjustments to built-in sprites are stored on this device only; the bundled sprite js is never modified, and they cannot be removed~\n",
        "切换中...": "Switching...",
        "切换成功": "Switched",
        "切换立绘": "Switch sprite",
        "切换立绘会重置已有区间（当前 ": "Switching the sprite resets the existing sections (currently ",
        "加载中...": "Loading...",
        "卸载": "Remove",
        "卸载会删除本地保存的": "Removing deletes the locally saved",
        "卸载会删除本地保存的自定义立绘「": "Removing deletes the locally saved custom sprite \"",
        "卸载失败": "Remove failed",
        "卸载立绘": "Remove sprite",
        "后使用）": " for later)",
        "图片加载失败": "Could not load the image",
        "如果导出时勾了「合并图层副本」或只保存了拼合图像，请保留分层再导出一次。": "If Merge layer copies was ticked on export, or only the flattened image was saved, export it again keeping the layers.",
        "导入会切换到「": "Importing switches to \"",
        "导入失败": "Import failed",
        "导入成功": "Imported",
        "导入报告": "Import report",
        "导入预设": "Import preset",
        "已删除：": "Deleted: ",
        "已导入本地JJ式东北切蒲英，仅限个人使用，请遵守原作者规约。": "Imported the local JJ-style Tohoku Kiritan for personal use only - please follow the original artist's terms.",
        "已导入本地JJ式俊达萌，仅限个人使用，请遵守原作者规约。": "Imported the local JJ-style Zundamon for personal use only - please follow the original artist's terms.",
        "已导入本地平鱼切蒲英侧坐，仅限个人使用，请遵守原作者规约。": "Imported the local Hira-gyo Kiritan (side-sitting) for personal use only - please follow the original artist's terms.",
        "已导入本地平鱼绘，仅限个人使用，请遵守原作者规约。": "Imported the local Hira-gyo sprite for personal use only - please follow the original artist's terms.",
        "已导入预设": "Preset imported",
        "已导入；当前环境无法保存，下次需要重新导入": "Imported; this environment cannot save it, so you will need to import it again next time",
        "已新建：": "Created: ",
        "已添加：": "Added: ",
        "已确认是目标立绘 PSD，但当前版本还没有内置 PSD 解析模块，暂时无法自动导入。": "This is the right PSD, but this build has no PSD parser yet, so it cannot be imported automatically.",
        "开启时，点选素材会自动按当前人物的设定做适配，例如切换姿势对应的表情组、处理互斥图层等。\n": "When on, picking a material adapts to the current character setup, e.g. switching pose-specific expression groups and handling exclusive layers.\n",
        "当前功能为测试内容，可能有BUG和其他不稳定因素。欢迎大家来进行反馈的说~\n去github提问也或者电邮:ywang155@outlook.com": "This feature is still a test build - bugs and instability are possible. Feedback is welcome~\nOpen an issue on GitHub, or mail ywang155@outlook.com",
        "当前已是最新版本": "You already have the latest version",
        "当前环境无法读取文件内容": "This environment cannot read file contents",
        "当前立绘:": "Sprite:",
        "找不到预设对应的人物（": "No character found for the preset (",
        "拖动调整宽度": "Drag to change the width",
        "拖动调整高度": "Drag to change the height",
        "数据，立绘列表中的": " data, in the sprite list the",
        "文件内容校验不通过": "File content check failed",
        "文件大小不一致": "File size mismatch",
        "文本": "Text",
        "文本图层会显示在预览里，但不会出现在导出的表情包图片里，也不会写进预设码。\n": "Text layers show in the preview but are never in the exported sticker image and are not written to the preset code.\n",
        "暂无提示": "No tips yet",
        "暂无立绘。": "No sprites yet.",
        "朗读对口型模式": "Read-aloud lip-sync mode",
        "朗读模式请在设置区用「透明 GIF / 蓝底 MP4」导出": "In read-aloud mode, export with Transparent GIF / Blue-screen MP4 in the settings area",
        "未分组图层": "Ungrouped layers",
        "未命名分组": "Unnamed group",
        "未知": "Unknown",
        "未知画师": "Unknown artist",
        "本地数据删除失败，请重试。": "Could not delete the local data - please try again.",
        "本地立绘 · 画师：": "Local sprite · Artist: ",
        "检测到有新版本啦！请选择一个渠道前往下载：": "A new version is available! Pick a channel to download from:",
        "检测更新中...": "Checking for updates...",
        "正在分析音频...": "Analysing the audio...",
        "正在校验 PSD...": "Checking the PSD...",
        "正在解析 PSD...": "Parsing the PSD...",
        "正在解析口型...": "Analysing the mouth shapes...",
        "正在读取已安装的本地立绘...": "Reading the installed local sprites...",
        "正在读取立绘数据...": "Reading the sprite data...",
        "正在载入": "Loading",
        "每个立绘右侧的「设置」都能打开立绘调整，用来调整分组和元素的顺序、改名、新建分组、删除分组、移动元素、设置是否多选和位置偏移。\n": "The Settings button on each sprite opens the sprite adjuster, where you can reorder groups and elements, rename them, add or delete groups, move elements, toggle multi-select and set the position offset.\n",
        "没有拿到 PSD 图层数据，请重新导入。": "No PSD layer data came back - please import again.",
        "环境检测: plus=": "Environment: plus=",
        "由于JJ式绘禁止二次配布，所以小工具不会内置该立绘（JJ式东北切蒲英），请自行下载「JJ式_東北きりたん立ち絵_ver1.5_修正.zip」，解压后把其中的 psd 文件导入进来即可。": "The JJ-style artwork may not be redistributed, so it is not bundled. Download \"JJ式_東北きりたん立ち絵_ver1.5_修正.zip\" yourself, unzip it and import the psd inside.",
        "由于JJ式绘禁止二次配布，所以小工具不会内置该立绘，请自行下载「JJ式_ずんだもん立ち絵_ver1.2.zip」，解压后把其中的 psd 文件导入进来即可。": "The JJ-style artwork may not be redistributed, so it is not bundled. Download \"JJ式_ずんだもん立ち絵_ver1.2.zip\" yourself, unzip it and import the psd inside.",
        "由于平鱼绘禁止二次配布，所以小工具不会内置该立绘（平鱼切蒲英侧坐），请自行下载，下载完成后把其中的 psd 文件导入进来即可。(注意需要梯子)": "The Hira-gyo artwork may not be redistributed, so it is not bundled. Download it yourself (a VPN is needed), then unzip it and import the psd inside.",
        "由于平鱼绘禁止二次配布，所以小工具不会内置该立绘，请自行进行下载，下载完成后，请解压后把其中的 psd 文件导入进来即可。(注意需要梯子)": "The Hira-gyo artwork may not be redistributed, so it is not bundled. Download it yourself (a VPN is needed), unzip it and import the psd inside.",
        "画师主页（niconico静画）": "Artist page (niconico seiga)",
        "画师：": "Artist: ",
        "立绘调整模块没有加载，请检查 res/js/zse-sprite-adjust.js 是否存在。": "The sprite adjustment module is not loaded - check that res/js/zse-sprite-adjust.js exists.",
        "立绘调整模块没有加载，请检查 res/js/zse-sprite-adjust.js 是否存在的说~": "The sprite adjustment module is not loaded - check that res/js/zse-sprite-adjust.js exists~",
        "结构图层项 ": "Structure layer entry ",
        "结构脚本加载失败，请检查 ": "Could not load the structure script - check ",
        "自定义": "Custom",
        "自定义导入的立绘：": "Imported custom sprite: ",
        "自定义立绘": "Custom sprite",
        "自定义立绘 · 画师：": "Custom sprite · Artist: ",
        "自定义立绘登记失败，关掉软件后需要重新导入": "Could not register the custom sprite; it has to be imported again after restarting",
        "自定义立绘结构生成失败：": "Could not build the custom sprite structure: ",
        "自己导入的本地立绘和自定义 PSD 立绘可以点「卸载」删除本机数据；想加入自己的立绘就点下方「导入自定义立绘 PSD」~": "Local sprites you imported and custom PSD sprites can be removed with Remove to delete the local data; to add your own, use Import custom PSD sprite below~",
        "表情包模式": "Sticker mode",
        "设置": "Settings",
        "该项目尚未发布任何版本或标签": "This project has no releases or tags yet",
        "请先在图层列表里选中文本图层": "Select a text layer in the layer list first",
        "读取 PSD 文件失败。": "Could not read the PSD file.",
        "读取图片失败": "Could not read the image",
        "还没有选中图层": "No layer selected yet",
        "这个 PSD 里没有可用的图层": "This PSD has no usable layers",
        "这个 PSD 里没有可用的图层。\n": "This PSD has no usable layers.\n",
        "这里列出了程序自带的内置立绘，以及已经导入到本机的立绘~\n": "This lists the bundled sprites plus anything you have imported into this device~\n",
        "选中的 PSD 不是目标立绘素材（": "The PSD you picked is not for the target sprite (",
        "链接": "link",
        "预设码已复制": "Preset code copied",
        "），已取消导入。\n请使用提示里链接下载并解压出来的 ": "), import cancelled.\nUse the link in the notice to download and unzip the right ",
        " 个元素，确认后要选择把它们移到哪个分组，删掉的分组点「应用」后就不能恢复的说~": " elements - pick which group to move them into; a deleted group cannot be restored after Apply~",
        " 个元素，请选择要把这些元素移到哪个分组：": " elements - pick which group to move them into:",
        " 个文件不是支持的图片，已经跳过了": " of the files are not supported images and were skipped",
        " 个素材，点「应用」保存到本机的说~": " materials - tap Apply to save them on this device~",
        " 张图片，请选择要插入到哪个分组：": " images - pick which group to insert them into:",
        " 行）": " line)",
        "PSD 里的图层文件夹会变成一个分组，文件夹里的图层就是分组里的元素；嵌套文件夹会各自展开成分组~\n": "Each PSD layer folder becomes a group, and the layers inside become that group's elements; nested folders are each expanded into their own group~\n",
        "「互斥逻辑」里还有没保存的修改，请先切到「互斥逻辑」标签点「保存并生效」，改好或清空后再点「应用」的说~": "The Mutex logic tab has unsaved changes - switch to it, tap Save and apply, then do the rest before tapping Apply~",
        "「旋转」滑条可以在 -180° ~ 180° 之间旋转当前元素，点「水平翻转」可以把元素左右镜像过来。\n": "The Rotate slider turns the current element from -180 to 180 degrees; Flip horizontally mirrors it left to right.\n",
        "「缩放」滑条可以在 10% ~ 300% 之间放大缩小当前元素，「透明度」滑条可以控制元素的透明程度。\n": "The Scale slider resizes the current element between 10% and 300%, and Opacity controls how transparent it is.\n",
        "」吗？\n": "\"?\n",
        "」移动到：": "\" to: ",
        "」里还有 ": "\" still has ",
        "上移分组": "Move group up",
        "下移分组": "Move group down",
        "互斥执行引擎没有加载，没法演练规则的说~": "The mutex engine is not loaded, so the rules cannot be rehearsed~",
        "互斥规则：": "Mutex rules: ",
        "互斥逻辑": "Mutex logic",
        "互斥逻辑编辑器没有加载，请检查 res/js/zse-mutex-editor.js 是否存在的说~": "The mutex logic editor is not loaded - check that res/js/zse-mutex-editor.js exists~",
        "元素": "Element",
        "元素名称": "Element name",
        "元素调节": "Element tuning",
        "元素调节说明": "Element tuning help",
        "内置立绘插入的素材只保存在本机，不会写回仓库里的立绘 js~\n": "Materials inserted into a built-in sprite are stored on this device only and never written back to the sprite js in the repo~\n",
        "内置立绘的调整只保存在本机，不会改动仓库里的立绘 js，也不能删除立绘本身的说~\n": "Adjustments to built-in sprites live on this device only, never change the sprite js in the repo, and the sprite itself cannot be deleted~\n",
        "分组": "Group",
        "分组「": "Group \"",
        "分组与图层": "Groups and layers",
        "分组从上到下对应元素的上下层次，用分组右侧的 ↑ / ↓ 图标调整顺序。\n": "Groups run top to bottom and stand for the stacking order; reorder them with the up / down icons on the right of each group.\n",
        "分组名和元素名都可以直接输入修改；需要新分组时点「新建分组」，想加自己的图片就点旁边的「插入素材」，分组右侧的垃圾桶图标可以删除分组（至少保留一个分组，删除前会先让你确认，分组里还有元素时会再让你选择要移到哪个分组）。\n": "Group and element names can be edited in place; tap New group for another group, tap Insert material next to it to add your own image, and the bin icon on the right deletes a group (at least one group must stay - it asks first, and if the group still has elements it asks which group to move them to).\n",
        "分组名称": "Group name",
        "分组开了「多选」才能同时选中多个元素；没开多选的分组严格单选，点新元素时同组其它元素会自动取消，谁和谁不能共存仍然交给「互斥逻辑」里的规则来清~\n": "A group only allows picking several elements at once when Multi-select is on; otherwise it is strictly single-choice and picking a new element clears the others in that group - what may coexist is still decided by the rules in Mutex logic~\n",
        "分组里的元素用卡片上的 ← / → 图标调整顺序；点文件夹箭头图标可以把元素移动到别的分组里，卡片下方的垃圾桶图标可以删除元素（会先让你确认）。\n": "Elements inside a group are reordered with the left / right icons on the card; the folder arrow moves an element to another group, and the bin under the card deletes it (after asking).\n",
        "删掉的分组点「应用」后就不能恢复的说~": "A deleted group cannot be restored after Apply~",
        "删除元素": "Delete element",
        "删除分组": "Delete group",
        "删除后会从当前分组里移除，点「应用」后就不能恢复的说~": "Deleted elements leave the group and cannot be restored after Apply~",
        "前移元素": "Move element earlier",
        "后移元素": "Move element later",
        "多选": "Multi-select",
        "已保存本机调整": "Saved on this device",
        "已插入 ": "Inserted ",
        "已翻转": "Flipped",
        "已选择 ": "Selected ",
        "应用": "Apply",
        "找不到这个立绘的数据。": "The data for this sprite was not found.",
        "找不到这个立绘的结构脚本": "The structure script for this sprite was not found",
        "把元素「": "Move element \"",
        "拖动 X / Y 滑条可以调整当前选中元素相对原始位置的偏移量，预览会同步更新~\n": "The X / Y sliders move the selected element from its original position; the preview follows along~\n",
        "插入的素材会按原图尺寸摆在画布中间，位置、大小和透明度都能用下方的元素调节继续改~\n": "Inserted material lands in the middle of the canvas at its original size; position, scale and opacity can still be tuned below~\n",
        "插入素材": "Insert material",
        "插入素材说明": "Insert material help",
        "新元素的名字先用文件名，没有文件名时就自动编号，之后直接改卡片上的名字就行。\n": "A new element starts with the file name, or an automatic number when there is none; rename it on the card afterwards.\n",
        "新建分组": "New group",
        "无法创建结构读取环境": "Could not set up the structure reader",
        "有 ": "There are ",
        "未命名元素": "Unnamed element",
        "未翻转": "Not flipped",
        "未选择元素": "No element selected",
        "本机调整保存失败，重启后可能会丢失": "Could not save the local adjustment; it may be lost after a restart",
        "正在读取立绘结构...": "Reading the sprite structure...",
        "正在读取素材...": "Reading materials...",
        "此分组允许同时选择多个元素": "This group allows picking several elements at once",
        "水平翻转": "Flip horizontally",
        "没有找到这个自定义立绘的本地数据，请重新导入 PSD。": "No local data found for this custom sprite - import the PSD again.",
        "没有读到可用的分组": "No usable groups were read",
        "点「应用」后素材会和调整一起保存在本机，重启软件也还在的说~": "Apply saves the materials together with the adjustments on this device, and they survive a restart~",
        "点「应用」后配置会保存到本地，下次打开这个立绘仍然生效的说~": "Apply saves the configuration locally, and it still applies the next time you open this sprite~",
        "点「插入素材」可以从本机选图片（支持一次多选常见图片格式），选完后再挑一个目标分组，图片就作为新元素加进那个分组里~\n": "Insert material lets you pick images from this device (several at once, common formats), then pick a target group and they are added as new elements~\n",
        "点「重置」可以把偏移、缩放、透明度、旋转和翻转都恢复成默认值。\n": "Reset puts offset, scale, opacity, rotation and flip back to their defaults.\n",
        "点击元素卡片除了选中它、在面板下方调整 X / Y 偏移、缩放、透明度、旋转和水平翻转，还会按当前生效的互斥规则和多选设置演练一遍勾选~\n": "Tapping an element card selects it and tunes X / Y offset, scale, opacity, rotation and flip below, and also rehearses one picking pass through the active mutex rules and multi-select settings~\n",
        "画板预览固定在页面上方（横屏时在左侧），会跟着每次调整实时更新。\n": "The board preview is pinned above the panel (on the left in landscape) and updates with every change.\n",
        "直接点画板预览里的图层也能切换勾选，和点列表卡片走同一套多选设置和互斥规则，画板会跟着实时重绘~\n": "Tapping a layer in the board preview toggles it the same way as tapping a card - same multi-select settings, same mutex rules, and the board redraws live~\n",
        "确定要删除元素「": "Delete element \"",
        "确定要删除分组「": "Delete group \"",
        "移动元素": "Move element",
        "移动到其他分组": "Move to another group",
        "立绘结构读取失败：": "Could not read the sprite structure: ",
        "立绘调整": "Sprite adjustment",
        "立绘调整说明": "Sprite adjustment help",
        "点击修改立绘名称": "Click to rename this sprite",
        "立绘名称": "Sprite name",
        "分组名和元素名都可以直接输入修改；顶部淡绿色的立绘名也可以点一下直接改，改名只改显示用的名字，不会改动内置立绘的原始数据，点「应用」后列表和立绘管理面板都会跟着改名~ 需要新分组时点「新建分组」，想加自己的图片就点旁边的「插入素材」，分组右侧的垃圾桶图标可以删除分组（至少保留一个分组，删除前会先让你确认，分组里还有元素时会再让你选择要移到哪个分组）。": "Either the group name or item names can be edited directly; the pale green sprite name at the top is also click-to-edit. Renaming only changes the display name and never touches the built-in sprite's original data; after tapping Apply the sprite picker and sprite manager show the new name too~ Tap New group to add a group, Insert material next to it to add your own image, and the trash icon on a group deletes it (you must keep at least one group; it asks for confirmation first, and if the group still has items it asks which group to move them to).",
        "「眼睛」开关用来指定自动眨眼模式使用的眼睛分组，可以同时标记多组（左右眼分开的立绘各标一组），取消勾选就会取消标记并清掉这组的闭眼元素；点亮后工具条上会出现「闭眼元素」按钮，点它可以从所有已标记的眼睛分组里跨组挑一张或多张当闭眼帧，多选时按已选顺序逐帧切换，还能调整先后和删除；眨眼时其他眼睛分组里显示着的睁眼元素会按本机互斥规则暂时消失，睁眼后再换回原来的元素，所以要在对口型里开着互斥（自动适配人物图层）；选「自动推断」就交回按素材名 / 画面特征兜底；没标记过的老立绘会按「眼睛 / Eye」开头的分组自动推断并点亮~": "The Eye switch marks the eye groups used by auto blink; several groups can be marked (e.g. separate left/right eyes). Unticking removes the mark and clears that group's closed-eye items. Once marked, a Closed-eye element button appears in the toolbar; tap it to pick one or more closed-eye frames from all marked eye groups (cross-group picking is allowed). Multiple frames play in the chosen order, and you can reorder or remove them; while a closed frame plays, open-eye items shown in other eye groups briefly disappear via the sprite mutex rules, then come back when the eyes open—so mutex (Auto-fit character layers) must stay on in lip-sync mode. Choose Auto-detect to fall back to asset names / pixel features; old sprites without marks automatically infer and tick groups whose names start with 眼睛 / Eye~",
        "从当前所有已标记的眼睛分组里挑闭眼元素（可以跨组挑）：": "Pick closed-eye items from all currently marked eye groups (cross-group picking is allowed):",
        "可以多选，眨眼时会按下面的顺序逐帧切换；播放闭眼帧时，其他眼睛分组里显示着的睁眼元素会按立绘互斥规则暂时消失，睁眼后再换回原来的元素~": "You can pick several; during a blink they play frame by frame in the order below. While a closed frame plays, open-eye items shown in other eye groups temporarily disappear via the sprite mutex rules and come back when the eyes reopen~",
        "点元素加入或移出，右侧按钮调整先后和删除的说~": "Tap an item to add or remove it; use the buttons on the right to reorder or delete~",
        "如果立绘把眼眶、眼珠拆成了两个眼睛分组，闭眼元素可以跨组挑；播放闭眼帧时会按立绘互斥让其它眼睛分组的睁眼元素暂时消失，睁眼再还原，所以「立绘互斥」（自动适配人物图层）关掉时自动眨眼会压灰。": "If a sprite splits eye socket and pupil into two eye groups, closed-eye items can be picked across groups; while a closed frame plays, the sprite mutex temporarily hides open-eye items in other eye groups and restores them when the eyes reopen, so auto blink is greyed out when the sprite mutex (Auto-fit character layers) is turned off.",
        "现在自动眨眼是压灰的：这个立绘用了多个眼睛分组，闭眼时需要靠立绘互斥让其它眼睛分组里显示着的睁眼元素暂时消失；你在对口型里关掉了「立绘互斥」（立绘设置里的「自动适配人物图层」）或者把互斥规则清空了，重新打开 / 补上规则后就能恢复~": "Auto blink is greyed out right now: this sprite uses several eye groups, so closing the eyes relies on the sprite mutex to temporarily hide the open-eye items shown in other eye groups. You turned off the sprite mutex (Auto-fit character layers in sprite settings in lip-sync mode) or cleared the mutex rule; turn it back on / add the rule to recover~",
        "现在自动眨眼是压灰的：这个立绘用了多个眼睛分组，闭眼时需要立绘互斥来隐藏其它眼睛分组的睁眼元素，但当前立绘没有可用的互斥规则；可以到立绘设置的「互斥逻辑」里写一条规则，或者只保留一个眼睛分组~": "Auto blink is greyed out right now: this sprite uses several eye groups, so closing the eyes needs the sprite mutex to hide open-eye items in other eye groups, but this sprite has no usable mutex rule. Add a rule in Sprite settings -> Mutex logic, or keep only one eye group~",
        "素材": "Material",
        "结构脚本加载失败": "Could not load the structure script",
        "结构脚本加载超时": "Timed out loading the structure script",
        "缩放": "Scale",
        "自定义立绘模块没有加载，无法打开调整页。": "The custom sprite module is not loaded, so the adjuster cannot open.",
        "至少要保留一个分组": "Keep at least one group",
        "至少需要保留一个分组和元素。": "Keep at least one group and element.",
        "被规则取消 / 选中的元素会直接用主题色标在卡片上，方便在这里测试自己写的互斥逻辑；演练只是预览，不会改掉元素本身的设置~\n": "Elements cancelled or picked by the rules are marked with the theme colour right on the card, which makes testing your own mutex rules easy; the rehearsal is only a preview and never changes the element settings~\n",
        "规则运行出错": "A rule failed while running",
        "运行出错：": "Run error: ",
        "这个分组里还有 ": "This group still has ",
        "这个立绘还没有导入 PSD，请先在立绘列表里点它导入 PSD 的说~": "This sprite has no PSD yet - tap it in the sprite list and import the PSD first~",
        "这些文件里没有读到可用的图片素材，换几张常见格式的图片再试试的说~": "No usable images were read from those files - try a few common formats~",
        "这些调节只影响显示效果，不会改动元素图片本身的说。": "These adjustments only affect how it looks; the element images themselves are untouched.",
        "（第 ": "(no. ",
        "\n\n对应代码：": "\n\nMatching code: ",
        "」挑一个元素，点卡片就直接选中~": "\" - pick an element and tap a card to select it~",
        "」节点，拖到合适的位置吧~": "\" node and drag it where you want it~",
        "事件入口节点是整张蓝图的起点，不能删除的说~": "The event entry node is the start of the whole blueprint and cannot be deleted~",
        "从当前立绘的分组里选一个": "Pick one from the current sprite's groups",
        "写点注释吧，会直接显示在节点上的说~": "Write a note - it shows right on the node~",
        "删除节点": "Delete node",
        "删除这个节点": "Delete this node",
        "可用节点": "Available nodes",
        "已断开这条线的说~": "That line has been disconnected~",
        "已添加「": "Added \"",
        "已经按连线层级整理好布局啦~": "Layout tidied up by connection depth~",
        "当前 id：": "Current id: ",
        "当前立绘没有可选元素，先去「分组与图层」里配好分组和元素吧~": "The current sprite has no selectable elements - set up groups and elements in Groups and layers first~",
        "手填 id": "Type the id",
        "手填元素 id": "Type the element id",
        "执行": "Execute",
        "执行线和条件线不能接在一起，请看清线的颜色再连的说~": "An execute line and a condition line cannot be joined - check the line colour before connecting~",
        "按连线层级自动排一下节点位置": "Auto-arrange node positions by connection depth",
        "放大画布": "Zoom in",
        "整理布局": "Tidy layout",
        "无图": "No image",
        "点一下定位到这个节点": "Tap to jump to this node",
        "点一下恢复 100%": "Tap to go back to 100%",
        "点一下断开这条线": "Tap to cut this line",
        "点一下编辑这个节点的注释": "Tap to edit this node's note",
        "点击打开元素选择弹窗": "Tap to open the element picker",
        "点这里选元素…": "Tap to pick an element...",
        "给「": "Give \"",
        "缩小画布": "Zoom out",
        "节点不能自己连自己哦~": "A node cannot connect to itself~",
        "节点说明": "Node note",
        "要连到对面方向的口上，执行口连执行口、条件口连条件口~": "Connect to the port on the opposite side - execute port to execute port, condition port to condition port~",
        "输入口": "Input port",
        "输出口": "Output port",
        "这样连执行线会绕成圈圈啦~": "Connecting execute lines this way makes a loop~",
        "这样连条件线会绕成圈圈啦~": "Connecting condition lines this way makes a loop~",
        "选择元素": "Pick element",
        "（对照表里没找到）": "(not found in the id table)",
        "（按住拖到对面的圆点上连线）": "(drag onto the dot on the opposite side to connect)",
        "（请选择…）": "(pick one...)",
        "＋ 添加注释": "+ Add note",
        "，点击打开元素选择弹窗": ", tap to open the element picker",
        "  参数：": "  Parameters: ",
        "  返回：": "  Returns: ",
        " 处）": " places)",
        " 行）：": " lines): ",
        " 行：": " line: ",
        "ID 对照表": "ID reference table",
        "\n\n可以先在代码模式里继续编辑，或者点「载入示例」看看蓝图能认的写法~": "\n\nYou can keep editing in code mode, or tap Load example to see the syntax the blueprint understands~",
        "· 从节点边缘的圆形端口按住拖到另一个节点的端口就能连线：绿灰色的执行线只能连执行口，主题色的条件线只能连条件口；点连线可以断开。": "· Drag from a node's round port to another node's port to connect: green-grey execute lines only join execute ports, theme-coloured condition lines only join condition ports; tap a line to cut it.",
        "· 手写的复杂代码如果蓝图暂时认不出来，会留在代码模式里继续编辑，不会改坏原来的代码；蓝图能认常见的手写写法，比如 已选中 / 列表中已选 / 当前列表 / 清空列表 / 选中项 / 显示列表 / 隐藏列表 / 提示 以及 if / else。": "· Hand-written code the blueprint cannot parse yet stays in code mode and keeps being editable, so nothing gets broken; the blueprint does understand the common hand-written forms, such as is-selected / list-has-selection / current-list / clear-list / selected-item / show-list / hide-list / tip, plus if / else.",
        "· 条件分支的「成立」「否则」分别走条件成立 / 不成立的路线，两条路线跑完后会继续走「然后」线。蓝图检查没通过的节点会标红，下面的错误点一下就定位过去~": "· A condition branch routes through its true and false paths, and after both paths finish it continues along the then line. Nodes that fail the blueprint check are marked red - tap the error below to jump to them~",
        "· 每个节点的属性区可以直接选当前立绘的分组 / 元素（选的还是第一阶段引擎认的 id）；节点下方的注释区点一下就能写注释，注释会直接显示在节点卡片上。": "· Each node's property area picks groups / elements of the current sprite directly (still the ids the first-stage engine understands); tap the note area under a node to write a note, which shows on the node card.",
        "· 点左边节点栏里的可用节点，节点就会摆到画布上；按住节点卡片拖动位置，点「整理布局」可以按连线层级自动排好。": "· Tap an available node in the left bar to drop it on the canvas; drag node cards to move them, and Tidy layout arranges them by connection depth.",
        "· 蓝图生成的代码同样交给原来的互斥逻辑引擎检查和执行，不会另跑一套逻辑；保存时节点图会跟着规则一起存在本机，下次切回来位置和注释都还在。": "· The generated code is still checked and run by the original mutex engine, not a second implementation; saving stores the node graph on this device together with the rules, so positions and notes are still there when you come back.",
        "● 有未保存的修改": "● Unsaved changes",
        "【蓝图模式】顶部可以切换「代码 / 蓝图」两种模式：它们说的是同一条规则，随时可以互相切换的说~": "[Blueprint mode] The top switches between Code and Blueprint - they describe the same rule and you can switch back and forth at any time~",
        "【蓝图节点说明】": "[Blueprint node reference]",
        "中文": "Chinese",
        "互斥逻辑代码": "Mutex logic code",
        "互斥逻辑参考资料": "Mutex logic reference",
        "互斥逻辑模块没有加载完全，请检查 res/js/zse-mutex-*.js 是否存在的说~": "The mutex logic modules are not fully loaded - check that res/js/zse-mutex-*.js exist~",
        "互斥逻辑说明": "Mutex logic help",
        "代码": "Code",
        "代码区上方的「函数名」可以在中文别名和原版英文函数名之间一键切换：切换时会自动把当前代码和蓝图生成代码里的函数名一起翻译过去，规则意思不变的说~": "The function-name switch above the code area flips between the Chinese aliases and the original English function names, translating both the current code and the blueprint-generated code together without changing what the rule means~",
        "使用本机保存的规则（立即生效）": "Use the rule saved on this device (takes effect immediately)",
        "保存到本机失败，请再试一次的说~": "Could not save on this device - please try again~",
        "保存并生效": "Save and apply",
        "兼容旧写法（英文）": "Legacy syntax (English)",
        "内置立绘会把原本 actorHooks 里的规则预填进来，可以照着改；自定义 PSD 立绘从空白开始，点「载入示例」能看到一份可以直接参考的示例。": "Built-in sprites come with their actorHooks rules pre-filled, so you can edit from there; custom PSD sprites start empty, and Load example gives you a ready reference.",
        "内置立绘把编辑器清空后保存，表示这个立绘不执行互斥规则；想回到内置规则，点「恢复内置规则」再保存就好。": "Saving an emptied editor for a built-in sprite means that sprite runs no mutex rule; to go back to the built-in rule, tap Restore built-in rule and save.",
        "内置规则拆不成蓝图节点，已经切回代码模式填好啦~": "The built-in rule could not be split into blueprint nodes, so it has been put into code mode for you~",
        "函数名": "Function name",
        "函数名已切换为中文（还没保存）": "Function names switched to Chinese (not saved yet)",
        "函数名已切换为英文（还没保存）": "Function names switched to English (not saved yet)",
        "函数名语言": "Function-name language",
        "函数提示": "Function hints",
        "分组和元素都是按 id 查找的：分组参数要填分组 id（内置立绘的分组 id 通常就是中文分组名，改名后以 ID 对照表为准），元素参数要填元素 id；中文 id 不影响使用，照抄 ID 对照表里的内容就好。": "Groups and elements are looked up by id: group parameters take a group id (a built-in sprite's group id is usually the Chinese group name - after renaming, trust the ID reference table), and element parameters take an element id; Chinese ids are fine to use, just copy them from the ID reference table.",
        "列表中已选": "list has selection",
        "列表选中项": "list selected item",
        "参数": "Parameters",
        "复制失败，请手动选中复制": "Copy failed - please select and copy manually",
        "已保存到本机，切换到该立绘时立即生效": "Saved on this device; it applies as soon as you switch to this sprite",
        "已保存并立即生效": "Saved and applied immediately",
        "已保存：这个立绘不执行互斥规则": "Saved: this sprite runs no mutex rule",
        "已切换为中文函数名": "Switched to Chinese function names",
        "已切换为原版英文函数名": "Switched to the original English function names",
        "已填入内置立绘自带的规则（还没保存）": "Filled in the rule that ships with the built-in sprite (not saved yet)",
        "已复制：": "Copied: ",
        "已恢复为内置规则并生效": "Restored the built-in rule and applied it",
        "已清空本机规则": "Local rule cleared",
        "已清空编辑区（还没保存）": "Editor cleared (not saved yet)",
        "已载入示例（还没保存）": "Example loaded (not saved yet)",
        "已载入蓝图示例（还没保存）": "Blueprint example loaded (not saved yet)",
        "已选中": "is selected",
        "当前使用内置立绘自带的互斥规则": "Currently using the rule that ships with the built-in sprite",
        "当前列表": "current list",
        "当前编辑区里的内容还没保存到本机，替换后会覆盖它。\n确定要替换吗？": "The editor still holds content that is not saved on this device and would be overwritten.\nReplace it?",
        "当前蓝图里还有没保存到本机的改动，载入示例会覆盖它。\n确定要载入吗？": "The blueprint still has unsaved changes that loading the example would overwrite.\nLoad it?",
        "恢复内置规则": "Restore built-in rule",
        "推荐（中文）": "Recommended (Chinese)",
        "显示列表": "show list",
        "本机规则为空：这个立绘不执行互斥规则": "The local rule is empty: this sprite runs no mutex rule",
        "本机规则保存失败，重启后可能会丢失": "Could not save the local rule; it may be lost after a restart",
        "正在读取本机规则...": "Reading the local rule...",
        "没有读到当前立绘的分组数据": "Could not read the group data of the current sprite",
        "清空列表": "clear list",
        "清空规则": "Clear rule",
        "点击复制": "Tap to copy",
        "点击复制函数名": "Tap to copy the function name",
        "生成的代码语法检查没通过（第 ": "The generated code failed its syntax check (line ",
        "生成的代码语法检查没通过，看看蓝图里的设置吧~": "The generated code failed its syntax check - check the settings in the blueprint~",
        "用途": "Purpose",
        "编辑区旁边的「ID 对照表」列出了当前立绘的分组和元素 id，点 ID 就能复制；「函数提示」里可以收起/展开逐个查看每个函数的用途、参数和返回值，带「点击复制」小字的标签点一下就能把名字复制走。": "The ID reference table next to the editor lists the groups and element ids of the current sprite - tap an id to copy it; Function hints can be collapsed or expanded to read each function's purpose, parameters and return value, and any label with the small Tap to copy text copies its name on tap.",
        "编辑模式": "Edit mode",
        "自定义立绘默认没有互斥规则": "Custom sprites have no mutex rule by default",
        "自定义立绘默认没有互斥规则，可以点「载入示例」参考着写~": "Custom sprites have no mutex rule by default - tap Load example for something to work from~",
        "英文": "English",
        "蓝图": "Blueprint",
        "蓝图检查未通过": "Blueprint check failed",
        "蓝图检查未通过，补好节点 / 连线后再保存的说~": "The blueprint check failed - fill in the missing nodes / connections before saving~",
        "蓝图检查通过，点「保存并生效」后生效的说~": "The blueprint check passed - it takes effect after you tap Save and apply~",
        "蓝图模块没有加载，请检查 res/js/zse-mutex-blueprint*.js 是否存在的说~": "The blueprint modules are not loaded - check that res/js/zse-mutex-blueprint*.js exist~",
        "蓝图模式": "Blueprint mode",
        "规则写法：直接写语句（推荐），或者整段 function(clickItem){ ... } 贴进来，两种写法都能用下面的函数：": "Rule syntax: write plain statements (recommended), or paste a whole function(clickItem){ ... } block - both forms can use the functions below:",
        "规则只保存在本机 IndexedDB，不会改仓库里的立绘 js；切换立绘、重开软件后仍然按你保存的规则执行。想恢复原样就点「恢复内置规则」（自定义立绘是「清空规则」）再保存~": "Rules live only in this device's IndexedDB and never touch the sprite js in the repo; they keep applying after you switch sprites or restart the app. Tap Restore built-in rule (Clear rule for custom sprites) and save to go back~",
        "规则只有在「立绘设置」里的「自动适配人物图层」开关开着时才会执行；关掉以后所有素材都可以自由多选。": "A rule only runs while Auto-fit character layers is on in sprite settings; with it off every material can be selected freely.",
        "语法检查未通过": "Syntax check failed",
        "语法检查未通过，改好后再保存的说~": "The syntax check failed - fix it and save again~",
        "语法检查通过，点「保存并生效」后生效的说~": "The syntax check passed - it takes effect after you tap Save and apply~",
        "语法错误": "Syntax error",
        "语法错误会列在编辑器下方，点错误可以跳到对应行；规则运行出错时也会显示行号。": "Syntax errors are listed under the editor and tapping one jumps to the line; runtime errors show a line number too.",
        "载入示例": "Load example",
        "这个立绘原本没有互斥规则": "This sprite had no mutex rule to begin with",
        "这个立绘原本没有互斥规则，可以点「载入示例」参考着写~": "This sprite had no mutex rule to begin with - tap Load example for something to work from~",
        "这段代码暂时转不成蓝图": "This code cannot be turned into a blueprint yet",
        "这里写的是当前立绘的互斥逻辑：每次点选素材时执行一次，应用预设码时也会执行一次；写好点「保存并生效」马上生效的说~": "This is the mutex logic of the current sprite: it runs on every material tap, and once more when a preset code is applied; tap Save and apply to make it live~",
        "选中项": "selected item",
        "隐藏列表": "hide list",
        "（内置写法比较复杂，已切到代码模式）": "(the built-in form is fairly complex, so it switched to code mode)",
        "（可选）": "(optional)",
        "（无 id）": "(no id)",
        "（未命名元素）": "(unnamed element)",
        "（未命名分组）": "(unnamed group)",
        "（空分组）": "(empty group)",
        "上下文对象": "context object",
        "元素 id": "element id",
        "分组 id（和 list.id 比较，不是标题显示文字）": "group id (compared with list.id, not the displayed title)",
        "判断某个元素当前是否被勾选": "Check whether an element is currently ticked",
        "判断某个分组里现在有没有选中元素": "Check whether a group currently has any element selected",
        "原因": "reason",
        "取消某个分组里全部元素的勾选": "Untick every element in a group",
        "在屏幕上弹一条提示条": "Pop a hint bar on screen",
        "块注释没有闭合（少了结尾的 */）": "Block comment is not closed (missing the closing */)",
        "多了一个右括号 '": "There is an extra closing bracket '",
        "字符串没有闭合（少了结尾的 ": "String is not closed (missing the closing ",
        "属性：id（元素 id）、name（元素名）、addTarget（所属分组对象；addTarget.id 是分组 id，addTarget.theTitle.innerText 是分组显示标题）；应用预设时 id 为 __preset__": "Properties: id (element id), name (element name), addTarget (the owning group object; addTarget.id is the group id, addTarget.theTitle.innerText is the displayed group title); when applying a preset the id is __preset__",
        "左括号 '": "Opening bracket '",
        "已选中返回 true，否则返回 false": "Returns true when selected, otherwise false",
        "当前列表()": "The array of all group objects of the current sprite (a variable); the functions above are usually enough",
        "当前立绘的所有分组对象数组（变量），一般用上面的函数就够了": "The array of all group objects of the current sprite (a variable); the functions above are usually enough",
        "括号不匹配：第 ": "Bracket mismatch: no. ",
        "拿到某个分组当前选中的元素对象": "Gets the currently selected element object of a group",
        "拿到这次点选元素所在分组的 id": "Gets the group id of the group that owns the element tapped this time",
        "提示内容": "The hint text",
        "提示条颜色，例如 \"#ff6b6b\"，不传用默认主题色": "Hint bar colour, e.g. \"#ff6b6b\"; the theme colour is used when omitted",
        "提示条颜色，可选": "Hint bar colour, optional",
        "文字": "text",
        "时长": "duration",
        "是否显示": "show or hide",
        "是否选中": "select or not",
        "显示某个分组；带原因时标题会去掉「（原因后使用）」后缀": "Shows a group; with a reason the suffix after the title is dropped",
        "显示毫秒数，不传用提示默认值": "Duration in ms; the hint default is used when omitted",
        "显示毫秒数，可选": "Duration in ms, optional",
        "有选中元素返回 true，否则返回 false": "Returns true when something is selected, otherwise false",
        "本机保存的互斥规则无法编译": "The local mutex rule could not be compiled",
        "标题后面的说明文字，例如「选中白目后使用」；不传或传 \"\" 时只做显示，不改标题": "Note text appended after the title, e.g. \"used after selecting 白目\"; when omitted or empty the title is left alone",
        "标题后面的说明文字；传空值时不改标题、改为直接显隐标题": "Note text appended after the title; passing an empty value leaves the title and only shows or hides it",
        "标题后面附加的说明文字；不传或传 \"\" 时连分组标题一起隐藏": "Note appended after the title; when omitted or empty the group title is hidden along with it",
        "模板字符串没有闭合（少了结尾的 `）": "Template string is not closed (missing the closing `)",
        "正则表达式没有闭合": "Regular expression is not closed",
        "每个分组对象含 id、theTitle、items、isSelected 等字段": "Each group object has id, theTitle, items, isSelected and other fields",
        "没有返回值": "no return value",
        "直接设置某个元素的勾选状态": "Sets the tick state of an element directly",
        "立绘 js 原版函数：弹一条提示": "Original sprite-js function: pop a hint",
        "立绘 js 原版函数：显示或隐藏分组，可同时维护标题后缀和隐藏前的勾选缓存": "Original sprite-js function: show or hide a group, optionally maintaining the title suffix and the tick cache from before hiding",
        "立绘 js 原版函数：清空某个分组的全部勾选": "Original sprite-js function: clear every tick in a group",
        "立绘 js 原版函数：设置某个元素的选中状态并刷新画面": "Original sprite-js function: set an element's selected state and refresh the view",
        "立绘 js 原版函数：读取某个元素的选中状态": "Original sprite-js function: read an element's selected state",
        "立绘 js 原版函数：读取某个分组当前选中的元素": "Original sprite-js function: read the currently selected element of a group",
        "要判断的分组 id（看 ID 对照表）": "Group id to test (see the ID reference table)",
        "要操作的元素 id": "Element id to operate on",
        "要显示/隐藏的分组 id": "Group id to show / hide",
        "要显示的分组 id": "Group id to show",
        "要查询的元素 id（看 ID 对照表）": "Element id to look up (see the ID reference table)",
        "要查询的分组 id": "Group id to look up",
        "要清空的分组 id": "Group id to clear",
        "要隐藏的分组 id": "Group id to hide",
        "规则太长了（超过 ": "The rule is too long (over ",
        "规则没有编译成可执行的函数": "The rule did not compile into an executable function",
        "规则语法错误，无法运行": "The rule has a syntax error and cannot run",
        "语法错误：": "Syntax error: ",
        "语法错误：代码没有写完，可能少了右括号（} ) ]）": "Syntax error: the code looks unfinished, possibly a missing closing bracket (} ) ])",
        "这次点击的分组 id；应用预设或中性刷新时是占位 id（如 __preset__）": "Group id of the group tapped this time; applying a preset or a neutral refresh uses a placeholder id (such as __preset__)",
        "这次点选的元素对象（变量），兼容旧立绘规则时会用到它的字段": "The element object tapped this time (a variable); legacy sprite rules use its fields",
        "选中的元素对象（可读 .id / .name / .img 等），没选中返回 null": "The selected element object (read .id / .name / .img and so on); returns null when nothing is selected",
        "选中的元素对象，没有选中返回 null": "The selected element object, or null when nothing is selected",
        "选中返回 true，否则返回 false": "Returns true when selected, otherwise false",
        "隐藏某个分组并临时收起里面的勾选（显示时会恢复）": "Hides a group and temporarily collapses its ticks (restored when shown again)",
        "颜色": "colour",
        "」上没有输入口 ": "\" has no input port ",
        "」上没有输出口 ": "\" has no output port ",
        "」口只能接一条条件线~": "\" port takes only one condition line~",
        "」口只能连一条执行线~": "\" port takes only one execute line~",
        "」的「": "\" of \"",
        "」的参数要写成字符串 / 数字 / 布尔值这类固定值（第 ": "\" takes a fixed value - a string, number or boolean (no. ",
        "」的执行输入口只能接一条执行线~": "\" execute input port takes only one execute line~",
        "」第一个参数要填元素 id 字符串（第 ": "\" first parameter must be an element id string (no. ",
        "」要填分组 id 字符串（第 ": "\" takes a group id string (no. ",
        "」要填提示文字字符串（第 ": "\" takes a hint text string (no. ",
        "」输入口还没接条件线~": "\" input port has no condition line yet~",
        "」还没接到事件入口上，现在不会执行哦~": "\" is not connected to the event entry yet, so it will not run~",
        "」还没选好": "\" is not set up yet",
        "」（第 ": "\" (no. ",
        "不认识的节点类型：": "Unknown node type: ",
        "两个分组的快捷互斥：这次点的是 A 并且 A 里选中了元素就清空 B，反过来点 B 就清空 A~": "Quick mutex between two groups: if this tap is A and A has a selection, B is cleared, and the other way round for B~",
        "两个条件都成立才为真": "True only when both conditions are true",
        "事件": "Event",
        "事件入口 · 整张蓝图从这里开始": "Event entry · the whole blueprint starts here",
        "代码还没写完，少了表达式": "The code is unfinished - an expression is missing",
        "任意一个条件成立就为真": "True when either condition is true",
        "元素是否选择": "Element selected?",
        "分组 A": "Group A",
        "分组 B": "Group B",
        "分组互斥": "Group mutex",
        "分组内有选中项吗": "Has selection in group?",
        "列表选中项 / getListSelectStateByID 是否为空": "Whether list selected item / getListSelectStateByID is empty",
        "判断当前选择的元素所在分组，在点击生效之前原本有没有选中项；不用指定分组，跟着这次点击走~": "Checks whether the group of the element picked this time had a selection before the click took effect; no group needs to be given, it follows this click~",
        "判断某个元素当前是否处于选择状态（也就是有没有被勾选）；把结果连到条件分支的「条件」口上就能用~": "Checks whether an element is currently selected (ticked); connect the result to a condition branch's condition port to use it~",
        "判断某个分组内现在是否有选中项；分组里一个都没选时结果是「否」~": "Checks whether a group currently has a selection; when nothing in the group is selected the result is no~",
        "判断这次点击的是不是指定分组；一般和「分组内有选中项吗」一起用，确认真的选了东西~": "Checks whether this click was on the given group; usually paired with Has selection in group? to confirm something really got picked~",
        "判断这次点选的元素是不是指定元素（和「元素是否选择」不同，这个看的是刚刚点的是谁）~": "Checks whether the element tapped this time is the given element (unlike Element selected?, this looks at what was just tapped)~",
        "动作": "Action",
        "勾选元素": "Tick element",
        "取反（非）": "Not (invert)",
        "取消勾选元素": "Untick element",
        "可留空": "Can be left empty",
        "否则": "Otherwise",
        "在屏幕上弹一条提示条；时长不填就用默认值，颜色不填就用主题色~": "Pops a hint bar on screen; the default duration is used when empty, the theme colour when no colour is given~",
        "如 #ff6b6b，可留空": "e.g. #ff6b6b, can be left empty",
        "字符串": "string",
        "左边和右边的条件都为真时，结果才为真~": "True only when both the left and right conditions are true~",
        "左边或右边任意一个条件为真，结果就为真~": "True when either the left or the right condition is true~",
        "弹出提示": "Popped hint",
        "当前点击的元素是": "The element tapped now is",
        "当前点选的分组是": "The group tapped now is",
        "当前选择的元素的这个分组在点击之前有选中项吗": "Did this group of the element picked now have a selection before the click?",
        "成立": "True",
        "成立走一条线，否则走另一条线": "The true path goes one way, the false path the other",
        "或者（或）": "Or (any)",
        "执行线绕成圈啦，节点会一直转圈圈的说~": "The execute line loops back, so the node would spin forever~",
        "把指定元素勾上（和手动点它一下效果一样）~": "Ticks the given element (same as tapping it by hand)~",
        "把指定元素取消勾选~": "Unticks the given element~",
        "把指定分组显示出来；原因会显示在分组标题后面的「（原因后使用）」里，不填就只显示分组~": "Shows the given group; the reason appears after the group title in brackets and is left out when empty~",
        "把指定分组藏起来并临时收起里面的勾选；原因填了就会挂在分组标题后面~": "Hides the given group and temporarily collapses its ticks; a reason is appended after the group title~",
        "把接进来的条件结果反过来，比如「没有勾选某个元素」~": "Inverts the incoming condition result, e.g. an element is not ticked~",
        "把这个分组里选中的元素全部取消勾选（最常用的互斥动作）~": "Unticks every selected element in this group (the most common mutex action)~",
        "是 / 否": "true / false",
        "显示分组": "Show group",
        "有一条连线的端点节点不见了，请重新连一下~": "An endpoint node of one connection disappeared - please reconnect it~",
        "条件": "Condition",
        "条件分支": "Condition branch",
        "条件分支缺少条件表达式": "Condition branch is missing its condition expression",
        "条件成立走「成立」线，不成立走「否则」线；两条线跑完以后，还会接着走「然后」线~": "A true condition follows the true line, a false one the otherwise line; after both lines finish it continues along the then line~",
        "条件线绕成圈啦，条件会算不出来~": "The condition line loops back, so the condition can never be evaluated~",
        "每次点选素材时": "On every material tap",
        "每次点选素材都会从这里开始跑一遍的说~": "Every material tap starts running here~",
        "每次点选素材都会从这颗节点开始执行一次；应用预设码时也会执行一次的说~": "Every material tap runs once from this node; applying a preset code runs it once more~",
        "毫秒，可留空": "ms, can be left empty",
        "流程": "Flow",
        "清空整组": "Clear whole group",
        "点号后面应该跟属性名": "A property name should follow the dot",
        "然后": "Then",
        "真变假、假变真": "True becomes false, false becomes true",
        "结果": "Result",
        "而且（与）": "And (all)",
        "节点 id 重复了：": "Duplicate node id: ",
        "蓝图模式不认识条件函数「": "Blueprint mode does not know the condition function \"",
        "蓝图模式不认识的字符：": "A character blueprint mode does not understand: ",
        "蓝图模式不认这种语句（第 ": "Blueprint mode does not understand this kind of statement (no. ",
        "蓝图模式不认这里的写法": "Blueprint mode does not understand this syntax here",
        "蓝图模式只认函数调用语句（第 ": "Blueprint mode only understands function-call statements (no. ",
        "蓝图模式暂时不认模板字符串（`...`），先用普通字符串引号吧~": "Blueprint mode does not understand template strings (`...`) yet - use ordinary quotes for now~",
        "蓝图模式暂时只认分组 / 元素条件比较，这种比较写法还没支持（第 ": "Blueprint mode currently only understands group / element comparisons, and this one is not supported yet (no. ",
        "蓝图模式暂时认不出这个条件写法（第 ": "Blueprint mode cannot recognise this condition form yet (no. ",
        "蓝图模式还不认识函数「": "Blueprint mode does not know the function \"",
        "蓝图缺少「每次点选素材时」事件入口节点~": "The blueprint is missing its On every material tap event entry node~",
        "蓝图转换失败：": "Blueprint conversion failed: ",
        "蓝图里只能有一个事件入口节点~": "A blueprint can only have one event entry node~",
        "蓝图里还没有节点，至少需要一个「每次点选素材时」事件节点~": "The blueprint has no nodes yet - it needs at least one On every material tap event node~",
        "这里应该是「": "This should be \"",
        "逻辑": "Logic",
        "隐藏分组": "Hide group",
        "（蓝图模式只认由蓝图生成或几种常见写法，复杂代码可以继续在代码模式里编辑的说~）": "(Blueprint mode only accepts blueprint-generated or a few common forms; complex code can keep being edited in code mode~)",
        "显示或隐藏分组，可同时维护标题后缀和隐藏前的勾选缓存": "Show or hide a group, keeping the title suffix and the tick cache",
        "清空某个分组的全部勾选": "Clear every tick in a group",
        "设置某个元素的选中状态并刷新画面": "Set an element's selected state and refresh the view",
        "读取某个元素的选中状态": "Read an element's selected state",
        "读取某个分组当前选中的元素": "Read the currently selected element of a group",

        "切换语言": "Switch language",
        "跟随系统": "Follow system",
        "浅色": "Light",
        "深色": "Dark",
        "深色模式": "Dark mode",
        "主题": "Theme",
        "功能": "Features",
        "外观与语言": "Appearance & language",
        "界面语言": "Interface language",
        "界面语言说明": "About the language menu",
        "测试版": "Beta",
        "设置说明": "Settings help",
        "设置页把常用入口都收在这里啦~\n· 立绘管理：查看内置立绘和本地导入的立绘，卸载本地立绘，也能导入自定义 PSD 立绘；\n· 检测更新：检查有没有新版本；\n· 立绘请愿：打开立绘请愿问卷；\n· 跟随系统 / 深色模式：控制深浅色外观；开着「跟随系统」时跟着系统走，手动拨「深色模式」会自动切成手动模式；\n· 界面语言：打开语言选择面板，切换语言会重新载入页面。\n点右上角「关闭」或点空白处就回到选立绘界面~": "The settings page gathers the common entries in one place~\n· Sprite library: view built-in and local sprites, remove local sprites, and import custom PSD sprites;\n· Check for updates: check whether a new version is available;\n· Sprite request: open the sprite request survey;\n· Follow system / Dark mode: control the light/dark appearance; with Follow system on it follows the system, and toggling Dark mode switches to manual mode;\n· Interface language: open the language picker; switching language reloads the page.\nTap Close at the top right or tap the backdrop to go back to the sprite picker~",
        "互斥逻辑 / 蓝图 / 立绘调整里还有没保存的修改，切换语言会重新载入页面，这些修改会丢掉。\n确定要切换吗？": "The mutex editor, blueprint or sprite adjustment page still has unsaved edits; switching language reloads the page and those edits will be lost.\nSwitch anyway?",
        "第一次打开会按系统语言自动选择：繁体中文用简体中文界面，其它中文用简体中文，日语用日语，其余语言回退英文。\n在这里可以随时手动改；切换语言会重新载入页面。": "On first launch the UI follows the system language: Traditional Chinese uses the Simplified Chinese UI, other Chinese locales use Simplified Chinese, Japanese uses Japanese, and everything else falls back to English.\nYou can change it here at any time; switching language reloads the page.",
        "当前进度：": "Current progress: ",
        "整体进度：": "Overall progress: ",
        "准备中": "Preparing...",
        "准备图层中": "Preparing layers...",
        "离线渲染中": "Rendering offline...",
        "音频编码中": "Encoding audio...",
        "封装中": "Packaging...",
        "离线编码中": "Encoding offline...",
        "GIF 生成中": "Generating the GIF...",
        "录制中": "Recording...",
        "保存中": "Saving...",
        "准备保存中": "Preparing to save...",
        "转换数据中": "Converting data...",
        "写入临时文件中": "Writing the temp file...",
        "解码写入中": "Decoding and writing...",
        "写入文件中": "Writing the file...",
        "存入相册中": "Saving to the album...",
        "鸣谢": "Credits",
        "鸣谢说明": "About credits",
        "开发者": "Developer",
        "主要贡献者": "Key contributor",
        "鸣谢板块列了开发者、主要贡献者，以及项目实际用到的技术和许可证~": "The credits section lists the developer, the key contributor, and the technologies and licenses the project actually uses~",
        "点开发者或主要贡献者的头像或名字，会打开对应贡献者的 GitHub 主页；": "Tap the avatar or name of the developer or key contributor to open their GitHub profile;",
        "点「所用技术与协议」可展开或收起技术清单，许可证按仓库内的 LICENSE 和依赖自带的许可文件核对整理，图标都随软件放在本地。": "Tap 'Technologies & licenses' to expand or collapse the list; licenses were checked against the repository LICENSE and the license files bundled with each dependency, and all icons ship locally with the app.",
        "所用技术与协议": "Technologies & licenses",
        "原生 HTML / CSS / JavaScript": "Native HTML / CSS / JavaScript",
        "前端页面 · 无框架静态页": "Front-end pages · framework-free static site",
        "Android 壳与 5+ 运行时（DCloud）": "Android shell and 5+ runtime (DCloud)",
        "DCloud 专有许可": "DCloud proprietary license",
        "Windows 桌面端外壳": "Windows desktop shell",
        "微软专有许可": "Microsoft proprietary license",
        "桌面端内嵌浏览器组件": "Embedded browser component for the desktop app",
        "命令行工具 zse（无头渲染 / 批量出图）": "Command-line tool zse (headless rendering / batch export)",
        "浏览器端 PSD 解析": "In-browser PSD parsing",
        "Windows 安装包脚本": "Windows installer script",
        "专有免费许可": "Proprietary freeware license",
        "检测更新失败，请检查网络后重试": "Update check failed. Check your network and try again.",
        "打开 release 页面": "Open release page",
        "下载 Windows 版": "Download Windows version",
        "下载 Android 版": "Download Android version",
        "眼睛": "Eye",
        "闭眼元素": "Closed-eye element",
        "选择闭眼元素": "Choose closed-eye element",
        "自动推断": "Auto detect",
        "已选顺序：": "Selected order:",
        "未指定（自动推断）": "Not set (auto detect)",
        "移出闭眼顺序": "Remove from closed-eye sequence",
        "加入闭眼顺序": "Add to closed-eye sequence",
        "闭眼元素说明": "Closed-eye element help",
        "还没有已选闭眼元素：在下面点一下元素加入，再点一下移出；用右侧按钮调整先后顺序，眨眼时会按顺序逐帧切换。不选就交回按名称自动推断~": "No closed-eye elements chosen yet: tap an element below to add it and tap again to remove it; use the buttons on the right to reorder, and they play frame by frame in that order during a blink. Leave it empty to fall back to name-based auto detection~",
        "此分组是眼睛分组（用于自动眨眼）": "This group is an eye group (for auto blink)",
        "更多": "More",
        "分组设置": "Group settings",
        "嘴部": "Mouth",
        "此分组是嘴部分组（用于对口型）": "This group is a mouth group (for lip sync)",
        "横屏": "Landscape",
        "竖屏": "Portrait",
        "切换为横屏显示": "Switch display to landscape",
        "切换为竖屏显示": "Switch display to portrait",
        "当前浏览器无法自动锁定屏幕方向，请手动把设备转成横屏，画布会自动适配的说~": "This browser cannot lock the screen orientation automatically - please rotate the device to landscape by hand and the canvas will fit itself~",
        "当前浏览器无法自动锁定屏幕方向，请手动把设备转回竖屏，画布会自动适配的说~": "This browser cannot lock the screen orientation automatically - please rotate the device back to portrait by hand and the canvas will fit itself~",
    };
    var DICT_JA = {
        "123云盘": "123クラウド",
        "MP4输出": "MP4出力",
        "X偏移:": "Xオフセット:",
        "Y偏移:": "Yオフセット:",
        "上移": "上へ",
        "下移": "下へ",
        "不推荐": "非推奨",
        "中(360)": "中(360)",
        "交接处挤压回弹": "つなぎ目のはさみ・跳ね返り",
        "仅 MP4 使用": "MP4のみで使用",
        "位置(也可直接拖拽)": "位置（直接ドラッグも可）",
        "使用和编辑立绘请遵循「官方规章」": "立ち絵の使用・編集は「公式規約」に従ってください",
        "俊达萌立绘编辑器": "ずんだもん立ち絵エディタ",
        "保存中，请不要退出应用": "保存中です。アプリを終了しないでください",
        "停止": "停止",
        "关闭": "閉じる",
        "内容:": "内容:",
        "删除区间": "区間を削除",
        "删除图层": "レイヤーを削除",
        "删除文本图层": "テキストレイヤーを削除",
        "动画": "アニメーション",
        "区间 1": "区間 1",
        "区间 2": "区間 2",
        "区间分界": "区間の境界",
        "发现新版本": "新しいバージョンがあります",
        "取消": "キャンセル",
        "口型": "口元",
        "启用": "有効",
        "回弹": "跳ね返り",
        "回弹时长": "跳ね返りの長さ",
        "图层": "レイヤー",
        "复制区间预设码": "区間プリセットコードをコピー",
        "大(480)": "大(480)",
        "大小": "サイズ",
        "字体:": "フォント:",
        "字号:": "文字サイズ:",
        "宽度:": "幅:",
        "导入": "読み込み",
        "导入自定义立绘 PSD": "カスタム立ち絵PSDを読み込む",
        "导入预设码": "プリセットコードを読み込む",
        "导出": "書き出し",
        "小(240)": "小(240)",
        "尺寸:": "解像度:",
        "编码方式:": "エンコード:",
        "自动（离线优先）": "自動（オフライン優先）",
        "离线编码": "オフラインエンコード",
        "实时录制": "リアルタイム録画",
        "先探测编码能力": "先にエンコード対応を確認",
        "只走离线编码，失败直接报错": "オフラインのみ、失敗時はエラー",
        "实时录制：耗时≈音频时长，但不吃内存": "リアルタイム録画：音声と同じ長さ、省メモリ",
        "左右翻转": "左右反転",
        "帧数:": "フレーム数:",
        "幅度:": "振幅:",
        "平滑:": "なめらかさ:",
        "应用到全部区间分界": "すべての境界に適用",
        "开头回弹": "冒頭の跳ね返り",
        "开始导出": "書き出し開始",
        "当前立绘:???": "現在の立ち絵:???",
        "手动录屏": "手動画面録画",
        "按立绘人物排列": "キャラ別に並べる",
        "按立绘画师排列": "絵師別に並べる",
        "挤压": "はさみ",
        "挤压时长": "はさみの長さ",
        "排列方式": "並び順",
        "描边": "縁取り",
        "提示": "お知らせ",
        "提示:": "お知らせ:",
        "播放": "再生",
        "文件名:": "ファイル名:",
        "文本图层": "テキストレイヤー",
        "新建文本图层": "テキストレイヤーを追加",
        "旋转": "回転",
        "无": "なし",
        "时长:": "長さ:",
        "更改区间位置": "境界の位置を変更",
        "朗读对口型": "読み上げリップシンク",
        "未选择": "未選択",
        "未选择音频": "音声が未選択です",
        "末尾挤压": "末尾のはさみ",
        "检测更新": "更新を確認",
        "模式": "モード",
        "模糊:": "ぼかし:",
        "正在读取立绘列表...": "立ち絵リストを読み込み中...",
        "添加图层": "レイヤーを追加",
        "灵敏度:": "感度:",
        "点击点击空白处退出": "空白部分をタップで終了",
        "片段衔接": "区間のつなぎ",
        "确定": "決定",
        "确认": "確認",
        "秒（0–60，先开始录屏再等待播放）": "秒（0〜60。先に録画を始めてから待機）",
        "稍后再说": "あとで",
        "立绘样式关键帧": "立ち絵スタイルのキーフレーム",
        "立绘款式": "立ち絵スタイル",
        "立绘管理": "立ち絵管理",
        "立绘设置": "立ち絵設定",
        "立绘请愿": "立ち絵リクエスト",
        "等待:": "待機:",
        "粗细:": "太さ:",
        "終": "終",
        "编辑器模式": "エディタモード",
        "翻转": "反転",
        "背景色:": "背景色:",
        "背景颜色": "背景色",
        "能够更直观的编辑俊达萌立绘的小工具。": "ずんだもんの立ち絵をもっと直感的に編集できる小さなツールです。",
        "自动适配人物图层": "自動で人物レイヤーを合わせる",
        "蓝奏云": "藍奏雲（Lanzou）",
        "蓝奏云提取码：": "Lanzou の抽出コード：",
        "表情包": "スタンプ",
        "表情包设置": "スタンプ設定",
        "裁切": "カット",
        "说话时上下浮动": "話すと上下に浮く",
        "请先选择音频": "先に音声を選んでください",
        "软件作者 BiliBili": "作者の BiliBili",
        "返回": "戻る",
        "选择要保留的区间": "残す区間を選択",
        "选择音频": "音声を選択",
        "透明 GIF": "透過GIF",
        "透明度": "不透明度",
        "重置": "リセット",
        "阴影": "影",
        "音频": "音声",
        "预览": "プレビュー",
        "预设码": "プリセットコード",
        "频率:": "頻度:",
        "自动眨眼": "自動まばたき",
        "速度:": "速度:",
        "当前立绘的眼睛里没有闭眼素材，自动眨眼暂时用不了": "この立ち絵には閉じ目の素材がないため、自動まばたきは使えません",
        "颜色:": "色:",
        "12.5 或 0:12.5": "12.5 または 0:12.5",
        "动画说明": "アニメーションの説明",
        "口型说明": "口元の説明",
        "复制预设码": "プリセットコードをコピー",
        "导出与预设码说明": "書き出しとプリセットの説明",
        "拖动预览": "ドラッグでプレビュー",
        "放大": "拡大",
        "放大时间轴": "タイムラインを拡大",
        "文本图层说明": "テキストレイヤーの説明",
        "时间轴缩放": "タイムラインのズーム",
        "朗读对口型说明": "読み上げの説明",
        "点击输入时间跳转": "タップで時刻を入力して移動",
        "片段衔接说明": "区間のつなぎの説明",
        "片段预设码说明": "区間プリセットコードの説明",
        "立绘样式关键帧说明": "スタイルキーフレームの説明",
        "立绘管理说明": "立ち絵管理の説明",
        "粘贴预设码，例如 zun2.3|1.2,3.1": "プリセットコードを貼り付け（例 zun2.3|1.2,3.1）",
        "缩小": "縮小",
        "缩小时间轴": "タイムラインを縮小",
        "自动适配人物图层说明": "自動で人物レイヤーを合わせるの説明",
        "输入图片名称": "画像名を入力",
        "输入文字...": "文字を入力...",
        "选择要保留的区间说明": "残す区間の選択の説明",
        "重置视图": "表示をリセット",
        "面板切换": "パネル切り替え",
        "音频说明": "音声の説明",
        "预览说明": "プレビューの説明",
        "预设码说明": "プリセットコードの説明",
        " / 区间 ": " / 区間 ",
        " ms（写入 ": " ms（書き込み ",
        " ms，相册 ": " ms、アルバム ",
        " 个区间之间）": "区間）",
        " 个区间分界": "個の区間境界",
        " 个（在下方「嘴巴」列表里勾选要用的口型）": " 個（下の「口元」リストで使う口元を選んでください）",
        " 失败：": " 失敗：",
        " 秒": "秒",
        " 秒处裁切": "秒の位置でカット",
        " 秒（限制在相邻区间范围内）": "秒（隣り合う区間の範囲内に制限）",
        " 秒）": "秒）",
        " 秒，可以播放预览了的说~": "秒になりました。プレビュー再生できるのだ〜",
        "1/6 准备保存": "1/6 保存の準備",
        "2/6 Blob 转 base64": "2/6 データ変換",
        "3/6 打开文件系统（": "3/6 ファイルシステムを開く（",
        "4/6 写入文件": "4/6 ファイル書き込み",
        "4/6 创建文件": "4/6 ファイル作成",
        "6/6 保存到相册": "6/6 アルバムに保存",
        "Blob 转 base64 失败": "データ変換に失敗しました",
        "FileReader 读取失败": "ファイルの読み込みに失敗しました",
        "GIF 不使用": "GIFは使わない",
        "GIF 保存失败：": "GIFの保存に失敗：",
        "GIF 导出完成（": "GIF書き出し完了（",
        "GIF 已生成，正在保存...": "GIFを作成しました。保存中...",
        "GIF 编码失败": "GIFのエンコードに失敗しました",
        "MP4 导出完成": "MP4書き出し完了",
        "UP的一些小提示": "UPからのちょっとしたヒント",
        "_对口型.gif": "_リップシンク.gif",
        "_蓝底对口型": "_青背景リップシンク",
        "base64 内容为空": "データが空です",
        "s，点「确定」生效": "秒。「決定」で適用",
        "上传一段朗读音频，立绘会根据音量、音高大致张嘴。\n导出选项在右上角「导出」按钮里。": "読み上げ音声をアップロードすると、音量とピッチからだいたいの口の開きを真似します。\n書き出し設定は右上の「書き出し」ボタンの中にあります。",
        "保存完成": "保存完了",
        "保存流程异常": "保存処理でエラーが発生しました",
        "保存超时（": "保存がタイムアウト（",
        "全屏演示界面缺少元素": "全画面プレビューに要素が足りません",
        "写入导出文件失败（详见上方 [lipExport] 日志）": "書き出しファイルの書き込みに失敗しました（上の [lipExport] ログを参照）",
        "写入期间界面会无响应，几 MB 就要几分钟。\n": "書き込み中は画面が応答しなくなり、数MBで数分かかります。\n",
        "写入解码数据失败：": "デコードデータの書き込みに失敗：",
        "准备导出 GIF...": "GIFを準備中...",
        "分析完成：": "解析完了：",
        "分界位置 ": "境界の位置 ",
        "分界已移到 ": "境界を移動しました ",
        "创建导出文件失败": "書き出しファイルを作成できません",
        "区间 ": "区間 ",
        "区间分界设置（第 ": "区間境界の設定（",
        "区间预设码": "区間プリセットコード",
        "参与口型：": "使う口元：",
        "在不同时间段内显示立绘的不同样式。\n整个音频默认只有一个区间，直接铺满整条轨道；把播放指针移到想分开的位置，点轨道上方的「裁切」就会一分为二。\n轻点时间轴上的区间会把播放指针跳到该位置，并自动选中该区间；两个区间中间的按钮可以删除区间或更改分界位置。\n选中某个区间后，修改立绘样式会自动保存到该区间，区间内的嘴部仍会根据音频自动对口型。": "音声の時間ごとに立ち絵のスタイルを変えられます。\n最初は音声全体が1つの区間でトラックを埋めています。分けたい位置に再生ヘッドを移動して、トラック上の「カット」を押すと2つに分かれます。\nタイムライン上の区間をタップすると再生ヘッドがその位置に移動して区間が選ばれます。区間と区間の間のボタンで区間の削除や境界の移動ができます。\n区間を選んだ状態でスタイルを変えると、その区間に自動で保存されます。口元は音声に合わせて動いたままです。",
        "复制失败，请手动选中预设码复制": "コピーできませんでした。コードを選択して手動でコピーしてください",
        "复制当前区间的预设码，或粘贴别人的区间预设码导入。\n预设码会记录图层和嘴部序号；对口型模式导入时嘴部仍跟随音频，不会被覆盖。": "この区間のプリセットコードをコピー、または他の人のコードを貼り付けて読み込みます。\nコードには立ち絵IDと各レイヤーの番号が入ります。リップシンクモードでは口元は音声に従うため、読み込み時はコードの口元部分は無視されます。",
        "导出 PNG": "PNGを書き出す",
        "导出与预设码": "書き出しとプリセットコード",
        "导出保存超时，请查看控制台 [lipExport] 日志": "書き出しがタイムアウトしました。コンソールの [lipExport] ログを確認してください",
        "导出内容为空": "書き出す内容がありません",
        "已保存到相册": "アルバムに保存しました",
        "已删除区间，保留所选样式": "区間を削除しました。選んだスタイルは保持します",
        "已取消调整分界位置": "境界の変更をキャンセルしました",
        "已在 ": "保存先: ",
        "已套用到全部 ": "すべてに適用しました ",
        "已导入区间预设": "区間プリセットを読み込みました",
        "已就绪：": "準備完了：",
        "开启「说话时上下浮动」后，立绘会随声音轻微上下浮动。\n幅度控制浮动大小，频率控制浮动快慢。": "「話すと上下に浮く」をONにすると、声に合わせて立ち絵が少し上下します。\n振幅は動く大きさ、頻度は動く速さです。",
        "开始录制，请等待音频播放完...": "録画を開始しました。音声の再生が終わるまでお待ちください...",
        "开始录屏": "画面録画を開始",
        "当前环境不支持 MP4，已导出 WebM": "この環境はMP4に未対応のため、WebMで書き出しました",
        "当前环境不支持保存到相册": "この環境はアルバムへの保存に未対応です",
        "当前环境不支持视频录制": "この環境は動画録画に未対応です",
        "当前环境没有 plus.android": "plus.android がありません",
        "当前立绘没有可驱动的嘴部图层，换个立绘试试": "この立ち絵には動かせる口元レイヤーがありません。別の立ち絵を試してください",
        "当前：区间 ": "現在：区間 ",
        "当前：自动口型": "現在：自動リップシンク",
        "录制失败": "録画に失敗しました",
        "录制失败：": "録画に失敗：",
        "录屏底色": "録画の背景色",
        "我知道了~": "わかったのだ〜",
        "手动录屏仅支持手机端": "手動画面録画はスマホのみ対応です",
        "推荐用「手动录屏」配合手机自带录屏：倒计时结束开始播放，播完停止录屏，瞬间完成。": "「手動画面録画」で端末の録画機能を使うほうが速いです：カウントダウン後に再生し、終わったら録画停止で一瞬です。",
        "播放失败：": "再生に失敗：",
        "播放指针太靠近区间边缘，换个位置再裁切": "再生ヘッドが区間の端に近すぎます。位置を変えてからカットしてください",
        "文件长度不符：写入 ": "ファイル長が一致しません：書き込み ",
        "新分界：": "新しい境界：",
        "无法创建 Java byte[] 缓冲区": "Java の byte[] バッファを作成できません",
        "无法录制画布：": "キャンバスを録画できません：",
        "无法推导临时 base64 文件路径": "一時ファイルのパスを特定できません",
        "无法推导导出文件的绝对路径": "書き出しファイルの絶対パスを特定できません",
        "无详细原因": "詳細不明",
        "暂停": "一時停止",
        "最好不要选取太多嘴的说，因为该对口型的实现时根据响度来判断嘴型的，像 o a 这种特殊的音声是无法特定嘴来表示的，这也是这个模式的弊端，到时候我会和尽力攻克的(挖巨坑的来了)反正就是建议直选一个闭嘴和一个张嘴的图层，这样个人感觉效果最佳的说。": "口元はあまり多く選ばないほうがよいです。このリップシンクは音量で口の形を判断するので、o や a のような音は区別できません。これがこのモードの弱点で、そのうち何とかしたいと思っています（大きな宿題なのだ）。とりあえず「閉じた口」と「開いた口」を1つずつ選ぶのが一番きれいに見えると思います。",
        "朗读对口型的 GIF / MP4 不推荐：手机端要先把成品转成 base64，再经桥接写入文件，文件越大越慢，": "読み上げリップシンクのGIF／MP4はスマホでは非推奨です：完成品をbase64にしてブリッジ経由で書き込むため、ファイルが大きいほど遅くなり、",
        "朗读对口型的透明 GIF 体积大、编码慢；MP4 需要实时录制，导出时间与音频等长。\n": "透過GIFは容量が大きくエンコードも遅く、MP4はこれまでリアルタイム録画だったので書き出しに音声と同じ長さがかかっていました。\n",
        "未知错误": "不明なエラー",
        "本区间预设码已复制": "この区間のプリセットコードをコピーしました",
        "正在保存到相册...": "アルバムに保存中...",
        "正在写入...": "書き込み中...",
        "正在写入临时文件 ": "一時ファイルを書き込み中 ",
        "正在准备保存...": "保存の準備中...",
        "正在准备图层...": "レイヤーを準備中...",
        "正在分析口型...（": "口元を解析中...（",
        "正在导出中，请稍等": "書き出し中です。少しお待ちください",
        "正在尝试 Java 流式解码...": "ストリームデコードを試行中...",
        "正在录制... ": "録画中... ",
        "正在生成 GIF... ": "GIFを生成中... ",
        "正在解码写入 ": "デコード書き込み ",
        "正在解码写入...": "デコードして書き込み中...",
        "正在读取音频...": "音声を読み込み中...",
        "正在转换数据 ": "データ変換中 ",
        "没有找到嘴部图层": "口元レイヤーが見つかりません",
        "灵敏度越高，张嘴幅度越大；平滑越高，口型变化越柔和。\n具体嘴部素材会根据当前立绘自动匹配。": "感度が高いほど口が大きく開き、なめらかさが高いほど口の変化がやわらかくなります。\n口元の素材は今の立ち絵に合わせて自動で選ばれます。",
        "点「播放」试听音频并实时预览口型，点「停止」结束播放。\n下方进度条同时是区间时间轴：可以点击或拖动定位，上面的色块代表区间。\n再下面的缩放拖拽条可以放大/缩小时间轴，两端的加减按钮用来快速缩放。": "「再生」で音声を聴きながら口元をリアルタイムでプレビューできます。「停止」で再生終了です。\n下のバーは区間タイムラインも兼ねています：タップやドラッグで位置を移動でき、色のブロックが区間です。\nその下のバーでタイムラインを拡大／縮小でき、両端の＋−ボタンで素早くズームできます。",
        "点「选择音频」上传一段朗读音频（mp3 / wav / m4a 等）。\n上传后会自动分析口型，进度和结果显示在下方。": "「音声を選択」から読み上げ音声（mp3 / wav / m4a など）をアップロードしてください。\nアップロード後に口元を自動解析し、進み具合と結果を下に表示します。",
        "点击输入数值": "タップで数値を入力",
        "点选要保留哪一侧：两个区间会合并成一个，保留所选那一侧的立绘样式，另一侧的时间会合并进来，剩下的区间会自动重新编号。\n不想合并可以点「返回」；如果只是想调整两个区间的分界位置，请用「更改区间位置」。": "残す側を選んでください：2つの区間は1つにまとまり、選んだ側のスタイルが残り、もう片方の時間は統合されます。残った区間は自動で番号を振り直します。\nまとめたくないときは「戻る」を押してください。境界の位置だけ動かしたいときは「境界の位置を変更」を使ってください。",
        "点选要保留的那一侧，另一侧的时间会合并进来": "残す側を選ぶと、もう片方の時間が統合されます",
        "电脑端推荐直接用「MP4输出」，文件小、兼容性好。": "PC版なら「MP4出力」がおすすめです。ファイルが小さく互換性も高いです。",
        "相册保存失败（文件在 ": "アルバムへの保存に失敗しました（ファイル: ",
        "立绘 / 表情包模式：填写文件名后导出 PNG，下方的预设码可以复制分享。\n": "立ち絵／スタンプモード：ファイル名を入力してPNGを書き出します。下のプリセットコードはコピーして共有できます。\n",
        "立绘还在加载，请稍等": "立ち絵を読み込み中です。少しお待ちください",
        "立绘预设码": "立ち絵プリセットコード",
        "第 ": "第 ",
        "至少要保留一个区间": "区間は最低1つ必要です",
        "衔接参数按区间分别保存：每个区间都有自己的开头回弹和末尾挤压。\n「开头回弹」指的是整段音频第一个区间的开头，「末尾挤压」指的是最后一个区间的末尾，方便把多段视频拼接起来；开关旁的滑条可以调时长和幅度，右侧数值点一下能直接输入。\n两个区间之间的交接处挤压回弹，在中间按钮打开的面板里调整，默认关闭；面板里的「应用到全部区间分界」可以把当前分界的参数套用到所有分界。": "つなぎの設定は区間ごとに保存されます：各区間に冒頭の跳ね返りと末尾のはさみがあります。\n「冒頭の跳ね返り」は音声全体の最初の区間の先頭、「末尾のはさみ」は最後の区間の末尾に効くので、複数の動画をつなぐときに便利です。スイッチ横のスライダーで長さと振幅を調整でき、右の数値をタップすると直接入力できます。\n区間と区間のつなぎ目のはさみ・跳ね返りは中央のボタンで開くパネルで設定します（初期値はOFF）。「すべての境界に適用」で今の設定をすべてのつなぎ目にコピーできます。",
        "视频保存失败：": "動画の保存に失敗：",
        "视频已录制，正在保存...": "録画が終わりました。保存中...",
        "访问文件系统失败": "ファイルシステムにアクセスできません",
        "请先选中一个区间": "先に区間を選んでください",
        "请先选择一段音频": "先に音声を選んでください",
        "请先选择并等待音频分析完成": "先に音声を選び、解析が終わるまでお待ちください",
        "请先选择立绘": "先に立ち絵を選んでください",
        "请把播放指针移到新的分界位置，再点「确定」": "再生ヘッドを新しい境界の位置に移してから「決定」を押してください",
        "读取解码数据失败：": "デコードデータの読み込みに失敗：",
        "这个预设码属于「": "このプリセットコードは「",
        "音频分析完成": "音声の解析が完了しました",
        "音频解析失败": "音声の解析に失敗しました",
        "音频解析失败，请换成 mp3 / wav / m4a 试试": "音声を解析できませんでした。mp3 / wav / m4a で試してください",
        "音频还在分析中，请稍等": "音声を解析中です。少しお待ちください",
        "音频还没分析完成": "音声の解析がまだ終わっていません",
        "预设码格式不正确": "プリセットコードの形式が正しくありません",
        "预设码记录人物 id 和各个图层的序号，可以直接复制分享。\n在选立绘界面粘贴后点「导入」，会切换到对应立绘并还原图层。\n对口型模式下嘴部由音频驱动，导入时会忽略预设里的嘴部。": "プリセットコードには立ち絵IDと各レイヤーの番号が入っていて、そのままコピーして共有できます。\n立ち絵選択画面で貼り付けて「読み込み」を押すと、その立ち絵に切り替えてレイヤーを復元します。\nリップシンクモードでは口元は音声で動くため、読み込み時にコードの口元は無視されます。",
        "预设码里没有可用的图层": "プリセットコードに使えるレイヤーがありません",
        " · 不可卸载": " ・削除できません",
        " · 画师：": " ・絵師：",
        " 个。": "。",
        " 个元素": " 個の要素",
        " 个元素，按 PSD 的图层文件夹自动分组，可在「立绘管理 - 设置」里调整的说~": " 個の要素。PSDのレイヤーフォルダごとに自動でまとめています。「立ち絵管理 - 設定」で調整できます〜",
        " 个），切换后只保留一个默认区间。\n确定要切换到「": " 個）。切り替えると今ある区間はリセットされます。続けますか？",
        " 个，按位置匹配 ": " 個、位置で一致 ",
        " 个，按名称匹配 ": " 個、名前で一致 ",
        " 个：按图层路径匹配 ": "：レイヤーパスで一致 ",
        " 是否存在。": "。",
        " 组 / ": " グループ / ",
        "PSD 解析失败：": "PSDを解析できませんでした：",
        "PSD 解析库没有加载，无法导入。": "PSD解析ライブラリが読み込まれていないため、読み込めません。",
        "PSD 里没有可用的图层。": "このPSDには使えるレイヤーがありません。",
        "[ERR] base64 加载失败：": "base64の読み込みに失敗：",
        "[ERR] bitmap 保存失败：": "bitmapの保存に失敗：",
        "[ERR] gallery.save 失败：": "gallery.save に失敗：",
        "[ERR] plus.gallery 不存在": "plus.gallery がありません",
        "\n\nPSD 中未使用的图层（": "\n\nPSDで使われていないレイヤー（",
        "\n\n未对上的图层项（": "\n\n一致しなかったレイヤー項目（",
        "\n共 ": "\n合計 ",
        "」吗？": "」ですか？",
        "」并重置已有区间（当前 ": "」に切り替えて既存の区間をリセットします（現在 ",
        "」数据，并从立绘列表里移除。\n确定卸载吗？": "」のデータを削除し、立ち絵リストから外します。\n削除しますか？",
        "下载已触发": "ダウンロードを開始しました",
        "人物图层不可删除": "人物レイヤーは削除できません",
        "会保留为占位。\n之后点击它仍可重新导入 PSD，确定卸载吗？": " はプレースホルダーとして残ります。\nあとでタップすればPSDを再読み込みできます。削除しますか？",
        "位置用上面的「位置」滑条调整，也可以直接在预览图上拖拽。": "位置は上の「位置」スライダーで調整するか、プレビュー上で直接ドラッグできます。",
        "先点「新建文本图层」，再在图层列表里选中它，就能改下面的内容、字体、字号、粗细、颜色，以及描边和阴影。\n": "先に「テキストレイヤーを追加」を押し、レイヤーリストで選ぶと、下の内容・フォント・サイズ・太さ・色・縁取り・影を編集できます。\n",
        "关闭后不再自动适配，并且所有素材列表都会变成可多选，方便自由组合图层。": "OFFにすると自動合わせは行われず、素材リストがすべて複数選択になるので自由に組み合わせられます。",
        "内置立绘": "内蔵立ち絵",
        "内置立绘的调整只保存在本机，不会改动程序自带的立绘 js，也不能卸载的说。\n": "内蔵立ち絵の調整はこの端末にだけ保存され、同梱の立ち絵jsは書き換えません。削除もできません〜\n",
        "切换中...": "切り替え中...",
        "切换成功": "切り替えました",
        "切换立绘": "立ち絵を切り替え",
        "切换立绘会重置已有区间（当前 ": "立ち絵を切り替えると既存の区間はリセットされます（現在 ",
        "加载中...": "読み込み中...",
        "卸载": "削除",
        "卸载会删除本地保存的": "削除すると、この端末に保存された",
        "卸载会删除本地保存的自定义立绘「": "削除すると、この端末に保存されたカスタム立ち絵「",
        "卸载失败": "削除に失敗しました",
        "卸载立绘": "立ち絵を削除",
        "后使用）": " は残ります）",
        "图片加载失败": "画像の読み込みに失敗しました",
        "如果导出时勾了「合并图层副本」或只保存了拼合图像，请保留分层再导出一次。": "書き出し時に「レイヤー複製を結合」を選んだ場合や、統合画像しか保存していない場合は、レイヤーを残したままもう一度書き出してください。",
        "导入会切换到「": "読み込むと「",
        "导入失败": "読み込みに失敗しました",
        "导入成功": "読み込みました",
        "导入报告": "読み込みレポート",
        "导入预设": "プリセットを読み込む",
        "已删除：": "削除しました：",
        "已导入本地JJ式东北切蒲英，仅限个人使用，请遵守原作者规约。": "ローカルのJJ式東北きりたんを読み込みました。個人利用のみ、原作者の規約に従ってください。",
        "已导入本地JJ式俊达萌，仅限个人使用，请遵守原作者规约。": "ローカルのJJ式ずんだもんを読み込みました。個人利用のみ、原作者の規約に従ってください。",
        "已导入本地平鱼切蒲英侧坐，仅限个人使用，请遵守原作者规约。": "ローカルの平魚きりたん（横座り）を読み込みました。個人利用のみ、原作者の規約に従ってください。",
        "已导入本地平鱼绘，仅限个人使用，请遵守原作者规约。": "ローカルの平魚立ち絵を読み込みました。個人利用のみ、原作者の規約に従ってください。",
        "已导入预设": "プリセットを読み込みました",
        "已导入；当前环境无法保存，下次需要重新导入": "読み込みました。この環境では保存できないため、次回また読み込みが必要です",
        "已新建：": "作成しました：",
        "已添加：": "追加しました：",
        "已确认是目标立绘 PSD，但当前版本还没有内置 PSD 解析模块，暂时无法自动导入。": "対象の立ち絵のPSDであることは確認できましたが、このバージョンにはPSD解析モジュールがないため自動読み込みはできません。",
        "开启时，点选素材会自动按当前人物的设定做适配，例如切换姿势对应的表情组、处理互斥图层等。\n": "ONにすると、素材を選ぶときに今の人物設定に合わせて自動で調整します（ポーズごとの表情グループの切り替え、排他レイヤーの処理など）。\n",
        "当前功能为测试内容，可能有BUG和其他不稳定因素。欢迎大家来进行反馈的说~\n去github提问也或者电邮:ywang155@outlook.com": "この機能はテスト中の内容で、不具合や不安定な点があるかもしれません。フィードバック歓迎です〜\nGitHubでissueを立てるか、ywang155@outlook.com までメールしてください",
        "当前已是最新版本": "すでに最新バージョンです",
        "当前环境无法读取文件内容": "この環境ではファイルの内容を読み取れません",
        "当前立绘:": "現在の立ち絵:",
        "找不到预设对应的人物（": "プリセットに対応する人物が見つかりません（",
        "拖动调整宽度": "ドラッグで幅を調整",
        "拖动调整高度": "ドラッグで高さを調整",
        "数据，立绘列表中的": " のデータです。立ち絵リストの",
        "文件内容校验不通过": "ファイル内容の検証に失敗しました",
        "文件大小不一致": "ファイルサイズが一致しません",
        "文本": "テキスト",
        "文本图层会显示在预览里，但不会出现在导出的表情包图片里，也不会写进预设码。\n": "テキストレイヤーはプレビューには表示されますが、書き出したスタンプ画像には入らず、プリセットコードにも書き込まれません。\n",
        "暂无提示": "ヒントはまだありません",
        "暂无立绘。": "立ち絵がまだありません。",
        "朗读对口型模式": "読み上げリップシンクモード",
        "朗读模式请在设置区用「透明 GIF / 蓝底 MP4」导出": "読み上げモードでは設定エリアの「透過GIF／青背景MP4」で書き出してください",
        "未分组图层": "未分類のレイヤー",
        "未命名分组": "名前のないグループ",
        "未知": "不明",
        "未知画师": "不明な絵師",
        "本地数据删除失败，请重试。": "ローカルデータの削除に失敗しました。もう一度お試しください。",
        "本地立绘 · 画师：": "ローカル立ち絵 ・絵師：",
        "检测到有新版本啦！请选择一个渠道前往下载：": "新しいバージョンがあります！ダウンロードする配布先を選んでください：",
        "检测更新中...": "更新を確認中...",
        "正在分析音频...": "音声を解析中...",
        "正在校验 PSD...": "PSDを検証中...",
        "正在解析 PSD...": "PSDを解析中...",
        "正在解析口型...": "口元を解析中...",
        "正在读取已安装的本地立绘...": "インストール済みのローカル立ち絵を読み込み中...",
        "正在读取立绘数据...": "立ち絵データを読み込み中...",
        "正在载入": "読み込み中",
        "每个立绘右侧的「设置」都能打开立绘调整，用来调整分组和元素的顺序、改名、新建分组、删除分组、移动元素、设置是否多选和位置偏移。\n": "各立ち絵の右にある「設定」から立ち絵調整を開けます。グループと要素の並べ替え、名前変更、グループの追加・削除、要素の移動、複数選択の可否、位置オフセットを設定できます。\n",
        "没有拿到 PSD 图层数据，请重新导入。": "PSDのレイヤーデータが取得できませんでした。もう一度読み込んでください。",
        "环境检测: plus=": "環境チェック: plus=",
        "由于JJ式绘禁止二次配布，所以小工具不会内置该立绘（JJ式东北切蒲英），请自行下载「JJ式_東北きりたん立ち絵_ver1.5_修正.zip」，解压后把其中的 psd 文件导入进来即可。": "JJ式の絵は再配布禁止のため同梱していません（JJ式東北きりたん）。「JJ式_東北きりたん立ち絵_ver1.5_修正.zip」をご自身でダウンロードし、解凍した中のpsdを読み込んでください。",
        "由于JJ式绘禁止二次配布，所以小工具不会内置该立绘，请自行下载「JJ式_ずんだもん立ち絵_ver1.2.zip」，解压后把其中的 psd 文件导入进来即可。": "JJ式の絵は再配布禁止のため同梱していません。「JJ式_ずんだもん立ち絵_ver1.2.zip」をご自身でダウンロードし、解凍した中のpsdを読み込んでください。",
        "由于平鱼绘禁止二次配布，所以小工具不会内置该立绘（平鱼切蒲英侧坐），请自行下载，下载完成后把其中的 psd 文件导入进来即可。(注意需要梯子)": "平魚の絵は再配布禁止のため同梱していません（平魚きりたん横座り）。ご自身でダウンロードし（VPNが必要です）、解凍した中のpsdを読み込んでください。",
        "由于平鱼绘禁止二次配布，所以小工具不会内置该立绘，请自行进行下载，下载完成后，请解压后把其中的 psd 文件导入进来即可。(注意需要梯子)": "平魚の絵は再配布禁止のため同梱していません。ご自身でダウンロードし（VPNが必要です）、解凍した中のpsdを読み込んでください。",
        "画师主页（niconico静画）": "絵師のページ（niconico静画）",
        "画师：": "絵師：",
        "立绘调整模块没有加载，请检查 res/js/zse-sprite-adjust.js 是否存在。": "立ち絵調整モジュールが読み込まれていません。res/js/zse-sprite-adjust.js があるか確認してください。",
        "立绘调整模块没有加载，请检查 res/js/zse-sprite-adjust.js 是否存在的说~": "立ち絵調整モジュールが読み込まれていません。res/js/zse-sprite-adjust.js があるか確認してください〜",
        "结构图层项 ": "構造レイヤー項目 ",
        "结构脚本加载失败，请检查 ": "構造スクリプトの読み込みに失敗しました。確認してください: ",
        "自定义": "カスタム",
        "自定义导入的立绘：": "読み込んだカスタム立ち絵：",
        "自定义立绘": "カスタム立ち絵",
        "自定义立绘 · 画师：": "カスタム立ち絵 ・絵師：",
        "自定义立绘登记失败，关掉软件后需要重新导入": "カスタム立ち絵の登録に失敗しました。ソフトを閉じたら再度読み込みが必要です",
        "自定义立绘结构生成失败：": "カスタム立ち絵の構造生成に失敗しました：",
        "自己导入的本地立绘和自定义 PSD 立绘可以点「卸载」删除本机数据；想加入自己的立绘就点下方「导入自定义立绘 PSD」~": "自分で読み込んだローカル立ち絵とカスタムPSD立ち絵は「削除」でこの端末のデータを消せます。自分の立ち絵を追加したいときは下の「カスタム立ち絵PSDを読み込む」を押してください〜",
        "表情包模式": "スタンプモード",
        "设置": "設定",
        "该项目尚未发布任何版本或标签": "このプロジェクトにはまだリリースやタグがありません",
        "请先在图层列表里选中文本图层": "先にレイヤーリストでテキストレイヤーを選んでください",
        "读取 PSD 文件失败。": "PSDファイルの読み込みに失敗しました。",
        "读取图片失败": "画像の読み込みに失敗しました",
        "还没有选中图层": "まだレイヤーが選ばれていません",
        "这个 PSD 里没有可用的图层": "このPSDには使えるレイヤーがありません",
        "这个 PSD 里没有可用的图层。\n": "このPSDには使えるレイヤーがありません。\n",
        "这里列出了程序自带的内置立绘，以及已经导入到本机的立绘~\n": "ここには同梱の内蔵立ち絵と、この端末に読み込み済みの立ち絵が並びます〜\n",
        "选中的 PSD 不是目标立绘素材（": "選んだPSDは対象の立ち絵の素材ではありません（",
        "链接": "リンク",
        "预设码已复制": "プリセットコードをコピーしました",
        "），已取消导入。\n请使用提示里链接下载并解压出来的 ": "）。読み込みを中止しました。\n案内のリンクからダウンロードして解凍した ",
        " 个元素，确认后要选择把它们移到哪个分组，删掉的分组点「应用」后就不能恢复的说~": " 個の要素、移動先のグループを選んでください。削除したグループは「適用」後には元に戻せない的说～",
        " 个元素，请选择要把这些元素移到哪个分组：": " 個の要素、移動先のグループを選んでください：",
        " 个文件不是支持的图片，已经跳过了": " 個のファイルは対応していない画像なので読み飛ばしました",
        " 个素材，点「应用」保存到本机的说~": " 個の素材、「適用」でこの端末に保存する的说～",
        " 张图片，请选择要插入到哪个分组：": " 枚の画像、挿入先のグループを選んでください：",
        " 行）": " 行）",
        "PSD 里的图层文件夹会变成一个分组，文件夹里的图层就是分组里的元素；嵌套文件夹会各自展开成分组~\n": "PSD のレイヤーフォルダは 1 つのグループになり、フォルダ内のレイヤーがそのグループの要素になります。入れ子のフォルダはそれぞれ別のグループに展開されます的说～\n",
        "「互斥逻辑」里还有没保存的修改，请先切到「互斥逻辑」标签点「保存并生效」，改好或清空后再点「应用」的说~": "「排他ロジック」に未保存の変更があります。先に「排他ロジック」タブで「保存して適用」を押し、直すか空にしてから「適用」を押してください的说～",
        "「旋转」滑条可以在 -180° ~ 180° 之间旋转当前元素，点「水平翻转」可以把元素左右镜像过来。\n": "「回転」スライダーは現在の要素を -180°～180° の範囲で回転させ、「左右反転」を押すと左右に鏡像反転します。\n",
        "「缩放」滑条可以在 10% ~ 300% 之间放大缩小当前元素，「透明度」滑条可以控制元素的透明程度。\n": "「拡大縮小」スライダーは現在の要素を 10%～300% の範囲で拡大縮小し、「不透明度」スライダーで透過の度合いを変えられます。\n",
        "」吗？\n": "」ですか？\n",
        "」移动到：": "」の移動先：",
        "」里还有 ": "」にはまだ ",
        "上移分组": "グループを上へ",
        "下移分组": "グループを下へ",
        "互斥执行引擎没有加载，没法演练规则的说~": "排他実行エンジンが読み込まれていないので、ルールの演習ができません的说～",
        "互斥规则：": "排他ルール：",
        "互斥逻辑": "排他ロジック",
        "互斥逻辑编辑器没有加载，请检查 res/js/zse-mutex-editor.js 是否存在的说~": "排他ロジックエディタが読み込まれていません。res/js/zse-mutex-editor.js があるか確認してください的说～",
        "元素": "要素",
        "元素名称": "要素名",
        "元素调节": "要素の調整",
        "元素调节说明": "要素の調整の説明",
        "内置立绘插入的素材只保存在本机，不会写回仓库里的立绘 js~\n": "内蔵立ち絵に挿入した素材はこの端末にだけ保存され、リポジトリ内の立ち絵 js には書き戻されません的说～\n",
        "内置立绘的调整只保存在本机，不会改动仓库里的立绘 js，也不能删除立绘本身的说~\n": "内蔵立ち絵の調整はこの端末にだけ保存され、リポジトリ内の立ち絵 js は変更されず、立ち絵自体も削除できない的说～\n",
        "分组": "グループ",
        "分组「": "グループ「",
        "分组与图层": "グループとレイヤー",
        "分组从上到下对应元素的上下层次，用分组右侧的 ↑ / ↓ 图标调整顺序。\n": "グループは上から下へ要素の重なり順に対応します。グループ右側の ↑ / ↓ アイコンで順番を変えられます。\n",
        "分组名和元素名都可以直接输入修改；需要新分组时点「新建分组」，想加自己的图片就点旁边的「插入素材」，分组右侧的垃圾桶图标可以删除分组（至少保留一个分组，删除前会先让你确认，分组里还有元素时会再让你选择要移到哪个分组）。\n": "グループ名も要素名も直接入力して変更できます。新しいグループは「グループ作成」、自分の画像は隣の「素材を挿入」から。グループ右側のゴミ箱アイコンでグループを削除できます（グループは最低 1 つ残す必要があり、削除前に確認し、要素が残っていれば移動先のグループを選ばせます）。\n",
        "分组名称": "グループ名",
        "分组开了「多选」才能同时选中多个元素；没开多选的分组严格单选，点新元素时同组其它元素会自动取消，谁和谁不能共存仍然交给「互斥逻辑」里的规则来清~\n": "「複数選択」がオンのグループだけ複数の要素を同時に選べます。オフのグループは厳密に単一選択で、新しい要素を押すと同グループの他の要素は自動的に外れます。どれとどれが共存できないかは「排他ロジック」のルールが決めます的说～\n",
        "分组里的元素用卡片上的 ← / → 图标调整顺序；点文件夹箭头图标可以把元素移动到别的分组里，卡片下方的垃圾桶图标可以删除元素（会先让你确认）。\n": "グループ内の要素はカードの ← / → アイコンで順番を変えられます。フォルダ矢印アイコンで要素を他のグループへ移動でき、カード下のゴミ箱アイコンで要素を削除できます（先に確認します）的说～\n",
        "删掉的分组点「应用」后就不能恢复的说~": "削除したグループは「適用」後には元に戻せない的说～",
        "删除元素": "要素を削除",
        "删除分组": "グループを削除",
        "删除后会从当前分组里移除，点「应用」后就不能恢复的说~": "削除すると現在のグループから外れ、「適用」後には元に戻せない的说～",
        "前移元素": "要素を前へ",
        "后移元素": "要素を後ろへ",
        "多选": "複数選択",
        "已保存本机调整": "この端末の調整を保存しました",
        "已插入 ": "挿入しました：",
        "已翻转": "反転済み",
        "已选择 ": "選択中：",
        "应用": "適用",
        "找不到这个立绘的数据。": "この立ち絵のデータが見つかりません。",
        "找不到这个立绘的结构脚本": "この立ち絵の構造スクリプトが見つかりません",
        "把元素「": "要素「",
        "拖动 X / Y 滑条可以调整当前选中元素相对原始位置的偏移量，预览会同步更新~\n": "X / Y スライダーをドラッグすると、選択中の要素を元の位置からずらせます。プレビューも連動して更新されます的说～\n",
        "插入的素材会按原图尺寸摆在画布中间，位置、大小和透明度都能用下方的元素调节继续改~\n": "挿入した素材は元画像のサイズでキャンバス中央に置かれ、位置・大きさ・不透明度は下の要素の調整で続けて変えられます的说～\n",
        "插入素材": "素材を挿入",
        "插入素材说明": "素材挿入の説明",
        "新元素的名字先用文件名，没有文件名时就自动编号，之后直接改卡片上的名字就行。\n": "新しい要素の名前はまずファイル名、無ければ自動連番になります。あとでカード上の名前を直接変えられます。\n",
        "新建分组": "グループ作成",
        "无法创建结构读取环境": "構造読み込み環境を作成できません",
        "有 ": "あと ",
        "未命名元素": "名称未設定の要素",
        "未翻转": "反転なし",
        "未选择元素": "要素が選択されていません",
        "本机调整保存失败，重启后可能会丢失": "この端末への調整の保存に失敗しました。再起動すると失われる可能性があります",
        "正在读取立绘结构...": "立ち絵の構造を読み込み中...",
        "正在读取素材...": "素材を読み込み中...",
        "此分组允许同时选择多个元素": "このグループは複数の要素を同時に選べます",
        "水平翻转": "左右反転",
        "没有找到这个自定义立绘的本地数据，请重新导入 PSD。": "このカスタム立ち絵のローカルデータが見つかりません。PSD をインポートし直してください。",
        "没有读到可用的分组": "使えるグループが読み込めませんでした",
        "点「应用」后素材会和调整一起保存在本机，重启软件也还在的说~": "「適用」で素材と調整がまとめてこの端末に保存され、再起動しても残る的说～",
        "点「应用」后配置会保存到本地，下次打开这个立绘仍然生效的说~": "「適用」で設定がローカルに保存され、次にこの立ち絵を開いても有効的说～",
        "点「插入素材」可以从本机选图片（支持一次多选常见图片格式），选完后再挑一个目标分组，图片就作为新元素加进那个分组里~\n": "「素材を挿入」でこの端末から画像を選べます（よくある画像形式を複数まとめて選択可）。選んだあと挿入先のグループを選ぶと、新しい要素として追加されます的说～\n",
        "点「重置」可以把偏移、缩放、透明度、旋转和翻转都恢复成默认值。\n": "「リセット」で位置ずれ・拡大縮小・不透明度・回転・反転をすべて初期値に戻せます。\n",
        "点击元素卡片除了选中它、在面板下方调整 X / Y 偏移、缩放、透明度、旋转和水平翻转，还会按当前生效的互斥规则和多选设置演练一遍勾选~\n": "要素カードを押すと選択され、パネル下で X / Y のずれ・拡大縮小・不透明度・回転・左右反転を調整でき、さらに現在有効な排他ルールと複数選択の設定で 1 回チェックを演習します的说～\n",
        "画板预览固定在页面上方（横屏时在左侧），会跟着每次调整实时更新。\n": "プレビューはページ上部（横向きでは左側）に固定され、調整のたびにリアルタイムで更新されます。\n",
        "直接点画板预览里的图层也能切换勾选，和点列表卡片走同一套多选设置和互斥规则，画板会跟着实时重绘~\n": "プレビュー内のレイヤーを直接押しても選択を切り替えられます。カードを押すのと同じ複数選択設定・排他ルールを通り、プレビューも連動して描き直されます的说～\n",
        "确定要删除元素「": "要素「",
        "确定要删除分组「": "グループ「",
        "移动元素": "要素を移動",
        "移动到其他分组": "他のグループへ移動",
        "立绘结构读取失败：": "立ち絵の構造の読み込みに失敗：",
        "立绘调整": "立ち絵の調整",
        "立绘调整说明": "立ち絵調整の説明",
        "点击修改立绘名称": "クリックして立ち絵の名前を変更",
        "立绘名称": "立ち絵の名前",
        "分组名和元素名都可以直接输入修改；顶部淡绿色的立绘名也可以点一下直接改，改名只改显示用的名字，不会改动内置立绘的原始数据，点「应用」后列表和立绘管理面板都会跟着改名~ 需要新分组时点「新建分组」，想加自己的图片就点旁边的「插入素材」，分组右侧的垃圾桶图标可以删除分组（至少保留一个分组，删除前会先让你确认，分组里还有元素时会再让你选择要移到哪个分组）。": "グループ名と要素名は直接入力して変更できます。上部の薄緑の立ち絵名もクリックで変更できます。名前変更は表示名だけを変え、内蔵立ち絵の元データには触れません。「適用」を押すと立ち絵選択リストと立ち絵管理パネルにも新しい名前が反映されます～「新しいグループ」でグループを追加し、隣の「素材を挿入」で自分の画像を追加できます。グループ右側のゴミ箱アイコンでグループを削除できます（最低 1 つのグループが必要で、削除前に確認し、要素が残っている場合は移動先グループを選びます）。",
        "「眼睛」开关用来指定自动眨眼模式使用的眼睛分组，可以同时标记多组（左右眼分开的立绘各标一组），取消勾选就会取消标记并清掉这组的闭眼元素；点亮后工具条上会出现「闭眼元素」按钮，点它可以从所有已标记的眼睛分组里跨组挑一张或多张当闭眼帧，多选时按已选顺序逐帧切换，还能调整先后和删除；眨眼时其他眼睛分组里显示着的睁眼元素会按本机互斥规则暂时消失，睁眼后再换回原来的元素，所以要在对口型里开着互斥（自动适配人物图层）；选「自动推断」就交回按素材名 / 画面特征兜底；没标记过的老立绘会按「眼睛 / Eye」开头的分组自动推断并点亮~": "「目」スイッチは自動まばたきで使う目グループを指定します。複数グループを同時に指定でき（左右の目を分けた立ち絵など）、チェックを外すと指定を解除し、そのグループの閉じ目要素も消えます。指定するとツールバーに「閉じ目要素」ボタンが現れ、押すと指定済みの全目グループから閉じ目フレームを 1 枚以上選べます（グループをまたいで選択可能）。複数選ぶと選んだ順に順番に切り替わり、並べ替えや削除もできます。閉じ目フレームの再生中は、他の目グループに表示中の開き目要素が立ち絵の排他ルールで一時的に消え、開くと元の要素に戻ります。そのためリップシンクでは排他（キャラクターレイヤーの自動調整）を入れておく必要があります。「自動推定」を選ぶと素材名／画像特徴による推定に戻り、未指定の古い立ち絵は「眼睛 / Eye」で始まるグループを自動推定して指定します～",
        "从当前所有已标记的眼睛分组里挑闭眼元素（可以跨组挑）：": "現在指定済みの全目グループから閉じ目要素を選びます（グループをまたいで選択可能）：",
        "可以多选，眨眼时会按下面的顺序逐帧切换；播放闭眼帧时，其他眼睛分组里显示着的睁眼元素会按立绘互斥规则暂时消失，睁眼后再换回原来的元素~": "複数選択でき、まばたき中は下の順番で 1 フレームずつ切り替わります。閉じ目フレームの再生中は、他の目グループに表示中の開き目要素が立ち絵の排他ルールで一時的に消え、開くと元の要素に戻ります～",
        "点元素加入或移出，右侧按钮调整先后和删除的说~": "要素をクリックすると追加／解除、右側のボタンで順番の変更や削除ができます～",
        "如果立绘把眼眶、眼珠拆成了两个眼睛分组，闭眼元素可以跨组挑；播放闭眼帧时会按立绘互斥让其它眼睛分组的睁眼元素暂时消失，睁眼再还原，所以「立绘互斥」（自动适配人物图层）关掉时自动眨眼会压灰。": "立ち絵が目の枠と瞳を 2 つの目グループに分けている場合、閉じ目要素はグループをまたいで選べます。閉じ目フレームの再生中は立ち絵の排他ルールで他の目グループの開き目要素を一時的に隠し、開くと元に戻します。そのため「立ち絵の排他」（キャラクターレイヤーの自動調整）をオフにすると自動まばたきはグレーになります。",
        "现在自动眨眼是压灰的：这个立绘用了多个眼睛分组，闭眼时需要靠立绘互斥让其它眼睛分组里显示着的睁眼元素暂时消失；你在对口型里关掉了「立绘互斥」（立绘设置里的「自动适配人物图层」）或者把互斥规则清空了，重新打开 / 补上规则后就能恢复~": "いま自動まばたきはグレーになっています：この立ち絵は複数の目グループを使っており、閉じるときに立ち絵の排他ルールで他の目グループに表示中の開き目要素を一時的に隠す必要があります。リップシンクで「立ち絵の排他」（立ち絵設定の「キャラクターレイヤーの自動調整」）をオフにしたか、排他ルールを空にしたためです。再びオンにする／ルールを追加すると元に戻ります～",
        "现在自动眨眼是压灰的：这个立绘用了多个眼睛分组，闭眼时需要立绘互斥来隐藏其它眼睛分组的睁眼元素，但当前立绘没有可用的互斥规则；可以到立绘设置的「互斥逻辑」里写一条规则，或者只保留一个眼睛分组~": "いま自動まばたきはグレーになっています：この立ち絵は複数の目グループを使っており、閉じるときに立ち絵の排他ルールで他の目グループの開き目要素を隠す必要がありますが、この立ち絵には使える排他ルールがありません。立ち絵設定の「排他ロジック」でルールを書くか、目グループを 1 つだけにしてください～",
        "素材": "素材",
        "结构脚本加载失败": "構造スクリプトの読み込みに失敗",
        "结构脚本加载超时": "構造スクリプトの読み込みがタイムアウト",
        "缩放": "拡大縮小",
        "自定义立绘模块没有加载，无法打开调整页。": "カスタム立ち絵モジュールが読み込まれていないため、調整画面を開けません。",
        "至少要保留一个分组": "グループは最低 1 つ必要です",
        "至少需要保留一个分组和元素。": "グループと要素を最低 1 つずつ残してください。",
        "被规则取消 / 选中的元素会直接用主题色标在卡片上，方便在这里测试自己写的互斥逻辑；演练只是预览，不会改掉元素本身的设置~\n": "ルールで外された／選ばれた要素はカード上にテーマ色で示されるので、自分で書いた排他ロジックのテストに便利です。演習はプレビューだけで、要素自体の設定は変わりません的说～\n",
        "规则运行出错": "ルールの実行中にエラー",
        "运行出错：": "実行エラー：",
        "这个分组里还有 ": "このグループにはまだ ",
        "这个立绘还没有导入 PSD，请先在立绘列表里点它导入 PSD 的说~": "この立ち絵はまだ PSD がインポートされていません。立ち絵一覧でこの立ち絵を押して PSD をインポートしてください的说～",
        "这些文件里没有读到可用的图片素材，换几张常见格式的图片再试试的说~": "これらのファイルから使える画像素材が読み込めませんでした。よくある形式の画像に変えて試してください的说～",
        "这些调节只影响显示效果，不会改动元素图片本身的说。": "これらの調整は表示にだけ影響し、要素の画像自体は変更されません的说。",
        "（第 ": "（第 ",
        "\n\n对应代码：": "\n\n対応するコード：",
        "」挑一个元素，点卡片就直接选中~": "」から要素を 1 つ選び、カードを押すとそのまま選択されます的说～",
        "」节点，拖到合适的位置吧~": "」ノードを、適当な位置までドラッグしてください的说～",
        "事件入口节点是整张蓝图的起点，不能删除的说~": "イベント入口ノードはブループリント全体の起点で、削除できない的说～",
        "从当前立绘的分组里选一个": "現在の立ち絵のグループから 1 つ選ぶ",
        "写点注释吧，会直接显示在节点上的说~": "コメントを書いてみましょう。ノード上にそのまま表示されます的说～",
        "删除节点": "ノードを削除",
        "删除这个节点": "このノードを削除",
        "可用节点": "使用できるノード",
        "已断开这条线的说~": "この線は切断した的说～",
        "已添加「": "「",
        "已经按连线层级整理好布局啦~": "接続の階層に合わせてレイアウトを整えました的说～",
        "当前 id：": "現在の id：",
        "当前立绘没有可选元素，先去「分组与图层」里配好分组和元素吧~": "現在の立ち絵に選べる要素がありません。先に「グループとレイヤー」でグループと要素を設定してください的说～",
        "手填 id": "id を直接入力",
        "手填元素 id": "要素 id を直接入力",
        "执行": "実行",
        "执行线和条件线不能接在一起，请看清线的颜色再连的说~": "実行線と条件線はつなげません。線の色をよく見てから接続してください的说～",
        "按连线层级自动排一下节点位置": "接続の階層に合わせてノード位置を自動で並べる",
        "放大画布": "キャンバスを拡大",
        "整理布局": "レイアウトを整える",
        "无图": "画像なし",
        "点一下定位到这个节点": "押すとこのノードへ移動",
        "点一下恢复 100%": "押すと 100% に戻る",
        "点一下断开这条线": "押すとこの線を切断",
        "点一下编辑这个节点的注释": "押すとこのノードのコメントを編集",
        "点击打开元素选择弹窗": "押すと要素選択ダイアログを開く",
        "点这里选元素…": "ここを押して要素を選択…",
        "给「": "「",
        "缩小画布": "キャンバスを縮小",
        "节点不能自己连自己哦~": "ノードは自分自身につなげません的说～",
        "节点说明": "ノードの説明",
        "要连到对面方向的口上，执行口连执行口、条件口连条件口~": "反対側の向きの口につなげてください。実行口は実行口へ、条件口は条件口へ的说～",
        "输入口": "入力口",
        "输出口": "出力口",
        "这样连执行线会绕成圈圈啦~": "このつなぎ方だと実行線が輪になってしまいます的说～",
        "这样连条件线会绕成圈圈啦~": "このつなぎ方だと条件線が輪になってしまいます的说～",
        "选择元素": "要素を選択",
        "（对照表里没找到）": "（対照表に見つかりません）",
        "（按住拖到对面的圆点上连线）": "（反対側の丸点までドラッグして接続）",
        "（请选择…）": "（選択してください…）",
        "＋ 添加注释": "＋ コメントを追加",
        "，点击打开元素选择弹窗": "、押すと要素選択ダイアログが開きます",
        "  参数：": "  引数：",
        "  返回：": "  戻り値：",
        " 处）": " か所）",
        " 行）：": " 行目）： ",
        " 行：": " 行目： ",
        "ID 对照表": "ID 対照表",
        "\n\n可以先在代码模式里继续编辑，或者点「载入示例」看看蓝图能认的写法~": "\n\nコードモードで編集を続けるか、「サンプルを読み込む」でブループリントが解釈できる書き方を見られます的说～",
        "· 从节点边缘的圆形端口按住拖到另一个节点的端口就能连线：绿灰色的执行线只能连执行口，主题色的条件线只能连条件口；点连线可以断开。": "・ノード縁の丸いポートから別のノードのポートへドラッグすると接続できます。緑灰色の実行線は実行口にだけ、テーマ色の条件線は条件口にだけつながります。線を押すと切断できます。",
        "· 手写的复杂代码如果蓝图暂时认不出来，会留在代码模式里继续编辑，不会改坏原来的代码；蓝图能认常见的手写写法，比如 已选中 / 列表中已选 / 当前列表 / 清空列表 / 选中项 / 显示列表 / 隐藏列表 / 提示 以及 if / else。": "・手書きの複雑なコードがまだブループリントで解釈できない場合はコードモードに残り、そのまま編集でき、元のコードが壊れることもありません。ブループリントは 選択済み／リストで選択済み／現在のリスト／リストをクリア／選択項目／リストを表示／リストを非表示／ヒント といった一般的な手書きの書き方や if / else を解釈できます。",
        "· 条件分支的「成立」「否则」分别走条件成立 / 不成立的路线，两条路线跑完后会继续走「然后」线。蓝图检查没通过的节点会标红，下面的错误点一下就定位过去~": "・条件分岐の「成立」「それ以外」はそれぞれ条件が成立する／しない経路を通り、両方の経路が終わると「その後」の線へ進みます。ブループリントのチェックに通らないノードは赤く表示され、下のエラーを押すとその位置へ移動します的说～",
        "· 每个节点的属性区可以直接选当前立绘的分组 / 元素（选的还是第一阶段引擎认的 id）；节点下方的注释区点一下就能写注释，注释会直接显示在节点卡片上。": "・各ノードのプロパティ欄で現在の立ち絵のグループ／要素を直接選べます（選ばれるのは第 1 段階のエンジンが認識する id です）。ノード下のコメント欄を押すとコメントを書け、カード上にそのまま表示されます。",
        "· 点左边节点栏里的可用节点，节点就会摆到画布上；按住节点卡片拖动位置，点「整理布局」可以按连线层级自动排好。": "・左のノード一覧で使えるノードを押すとキャンバスに置かれます。カードを押したままドラッグで移動でき、「レイアウトを整える」で接続階層に合わせて自動整列します。",
        "· 蓝图生成的代码同样交给原来的互斥逻辑引擎检查和执行，不会另跑一套逻辑；保存时节点图会跟着规则一起存在本机，下次切回来位置和注释都还在。": "・ブループリントが生成したコードも元の排他ロジックエンジンが検査・実行します。別のロジックが走ることはありません。保存時はノード図がルールと一緒にこの端末に保存され、次に戻ってきたときも位置とコメントが残っています。",
        "● 有未保存的修改": "● 未保存の変更あり",
        "【蓝图模式】顶部可以切换「代码 / 蓝图」两种模式：它们说的是同一条规则，随时可以互相切换的说~": "【ブループリントモード】上部で「コード / ブループリント」を切り替えられます。どちらも同じ 1 つのルールを表していて、いつでも相互に切り替えられる的说～",
        "【蓝图节点说明】": "【ブループリントのノード説明】",
        "中文": "中国語",
        "互斥逻辑代码": "排他ロジックのコード",
        "互斥逻辑参考资料": "排他ロジックの参考資料",
        "互斥逻辑模块没有加载完全，请检查 res/js/zse-mutex-*.js 是否存在的说~": "排他ロジックのモジュールが完全に読み込まれていません。res/js/zse-mutex-*.js があるか確認してください的说～",
        "互斥逻辑说明": "排他ロジックの説明",
        "代码": "コード",
        "代码区上方的「函数名」可以在中文别名和原版英文函数名之间一键切换：切换时会自动把当前代码和蓝图生成代码里的函数名一起翻译过去，规则意思不变的说~": "コード欄上部の「関数名」は、中国語の別名と元の英語関数名をワンタッチで切り替えます。切り替えると現在のコードとブループリント生成コードの関数名が一緒に翻訳され、ルールの意味は変わりません的说～",
        "使用本机保存的规则（立即生效）": "この端末に保存されたルールを使う（すぐに有効）",
        "保存到本机失败，请再试一次的说~": "この端末への保存に失敗しました。もう一度試してください的说～",
        "保存并生效": "保存して適用",
        "兼容旧写法（英文）": "旧い書き方との互換（英語）",
        "内置立绘会把原本 actorHooks 里的规则预填进来，可以照着改；自定义 PSD 立绘从空白开始，点「载入示例」能看到一份可以直接参考的示例。": "内蔵立ち絵は元の actorHooks のルールが最初から入っているので、それを手直しできます。カスタム PSD 立ち絵は空から始まり、「サンプルを読み込む」でそのまま参考にできる例が見られます。",
        "内置立绘把编辑器清空后保存，表示这个立绘不执行互斥规则；想回到内置规则，点「恢复内置规则」再保存就好。": "内蔵立ち絵でエディタを空にして保存すると、その立ち絵は排他ルールを実行しません。内蔵ルールに戻したいときは「内蔵ルールを復元」を押してから保存してください。",
        "内置规则拆不成蓝图节点，已经切回代码模式填好啦~": "内蔵ルールはブループリントのノードに分解できないため、コードモードに戻して入れておきました的说～",
        "函数名": "関数名",
        "函数名已切换为中文（还没保存）": "関数名を中国語に切り替えました（未保存）",
        "函数名已切换为英文（还没保存）": "関数名を英語に切り替えました（未保存）",
        "函数名语言": "関数名の言語",
        "函数提示": "関数ヒント",
        "分组和元素都是按 id 查找的：分组参数要填分组 id（内置立绘的分组 id 通常就是中文分组名，改名后以 ID 对照表为准），元素参数要填元素 id；中文 id 不影响使用，照抄 ID 对照表里的内容就好。": "グループも要素も id で検索します。グループの引数にはグループ id（内蔵立ち絵のグループ id は通常そのまま中国語のグループ名です。名前を変えた場合は ID 対照表に従ってください）、要素の引数には要素 id を入れます。中国語の id でも問題なく使えるので、ID 対照表の内容をそのままコピーしてください。",
        "列表中已选": "リストで選択済み",
        "列表选中项": "リストの選択項目",
        "参数": "引数",
        "复制失败，请手动选中复制": "コピーに失敗しました。手動で選択してコピーしてください",
        "已保存到本机，切换到该立绘时立即生效": "この端末に保存しました。この立ち絵に切り替えるとすぐ有効になります",
        "已保存并立即生效": "保存してすぐ有効にしました",
        "已保存：这个立绘不执行互斥规则": "保存済み：この立ち絵は排他ルールを実行しません",
        "已切换为中文函数名": "中国語の関数名に切り替えました",
        "已切换为原版英文函数名": "元の英語関数名に切り替えました",
        "已填入内置立绘自带的规则（还没保存）": "内蔵立ち絵に付属するルールを入れておきました（未保存）",
        "已复制：": "コピーしました：",
        "已恢复为内置规则并生效": "内蔵ルールに戻して有効にしました",
        "已清空本机规则": "この端末のルールをクリアしました",
        "已清空编辑区（还没保存）": "編集欄を空にしました（未保存）",
        "已载入示例（还没保存）": "サンプルを読み込みました（未保存）",
        "已载入蓝图示例（还没保存）": "ブループリントのサンプルを読み込みました（未保存）",
        "已选中": "選択済み",
        "当前使用内置立绘自带的互斥规则": "現在は内蔵立ち絵に付属する排他ルールを使っています",
        "当前列表": "現在のリスト",
        "当前编辑区里的内容还没保存到本机，替换后会覆盖它。\n确定要替换吗？": "編集欄の内容はまだこの端末に保存されておらず、置き換えると上書きされます。\n置き換えますか？",
        "当前蓝图里还有没保存到本机的改动，载入示例会覆盖它。\n确定要载入吗？": "ブループリントにはまだこの端末に保存していない変更があり、サンプルを読み込むと上書きされます。\n読み込みますか？",
        "恢复内置规则": "内蔵ルールを復元",
        "推荐（中文）": "推奨（中国語）",
        "显示列表": "リストを表示",
        "本机规则为空：这个立绘不执行互斥规则": "この端末のルールは空です：この立ち絵は排他ルールを実行しません",
        "本机规则保存失败，重启后可能会丢失": "この端末のルールの保存に失敗しました。再起動すると失われる可能性があります",
        "正在读取本机规则...": "この端末のルールを読み込み中...",
        "没有读到当前立绘的分组数据": "現在の立ち絵のグループデータが読み込めませんでした",
        "清空列表": "リストをクリア",
        "清空规则": "ルールをクリア",
        "点击复制": "押すとコピー",
        "点击复制函数名": "押すと関数名をコピー",
        "生成的代码语法检查没通过（第 ": "生成されたコードが構文チェックを通りませんでした（第 ",
        "生成的代码语法检查没通过，看看蓝图里的设置吧~": "生成されたコードが構文チェックを通りませんでした。ブループリントの設定を確認してください的说～",
        "用途": "用途",
        "编辑区旁边的「ID 对照表」列出了当前立绘的分组和元素 id，点 ID 就能复制；「函数提示」里可以收起/展开逐个查看每个函数的用途、参数和返回值，带「点击复制」小字的标签点一下就能把名字复制走。": "編集欄の隣の「ID 対照表」には現在の立ち絵のグループと要素の id が並び、id を押すとコピーできます。「関数ヒント」は折りたたみ／展開して各関数の用途・引数・戻り値を 1 つずつ確認でき、「押すとコピー」と小さく書かれたタグを押すと名前をコピーできます。",
        "编辑模式": "編集モード",
        "自定义立绘默认没有互斥规则": "カスタム立ち絵は既定で排他ルールがありません",
        "自定义立绘默认没有互斥规则，可以点「载入示例」参考着写~": "カスタム立ち絵は既定で排他ルールがありません。「サンプルを読み込む」を参考に書けます的说～",
        "英文": "英語",
        "蓝图": "ブループリント",
        "蓝图检查未通过": "ブループリントのチェックに通りませんでした",
        "蓝图检查未通过，补好节点 / 连线后再保存的说~": "ブループリントのチェックに通りませんでした。ノード／接続を補ってから保存してください的说～",
        "蓝图检查通过，点「保存并生效」后生效的说~": "ブループリントのチェックが通りました。「保存して適用」を押すと有効になります的说～",
        "蓝图模块没有加载，请检查 res/js/zse-mutex-blueprint*.js 是否存在的说~": "ブループリントのモジュールが読み込まれていません。res/js/zse-mutex-blueprint*.js があるか確認してください的说～",
        "蓝图模式": "ブループリントモード",
        "规则写法：直接写语句（推荐），或者整段 function(clickItem){ ... } 贴进来，两种写法都能用下面的函数：": "ルールの書き方：文をそのまま書く（推奨）、または function(clickItem){ ... } 全体を貼り付ける。どちらの書き方でも下の関数が使えます：",
        "规则只保存在本机 IndexedDB，不会改仓库里的立绘 js；切换立绘、重开软件后仍然按你保存的规则执行。想恢复原样就点「恢复内置规则」（自定义立绘是「清空规则」）再保存~": "ルールはこの端末の IndexedDB にだけ保存され、リポジトリ内の立ち絵 js は変更されません。立ち絵を切り替えたりソフトを再起動しても、保存したルールで実行されます。元に戻したいときは「内蔵ルールを復元」（カスタム立ち絵は「ルールをクリア」）を押して保存してください的说～",
        "规则只有在「立绘设置」里的「自动适配人物图层」开关开着时才会执行；关掉以后所有素材都可以自由多选。": "ルールは「立ち絵設定」の「人物レイヤーを自動で合わせる」スイッチがオンになっているときだけ実行されます。オフにするとすべての素材を自由に複数選択できます。",
        "语法检查未通过": "構文チェックに通りませんでした",
        "语法检查未通过，改好后再保存的说~": "構文チェックに通りませんでした。直してから保存してください的说～",
        "语法检查通过，点「保存并生效」后生效的说~": "構文チェックが通りました。「保存して適用」を押すと有効になります的说～",
        "语法错误": "構文エラー",
        "语法错误会列在编辑器下方，点错误可以跳到对应行；规则运行出错时也会显示行号。": "構文エラーはエディタの下に並び、押すと該当行へ移動します。ルールの実行エラーのときも行番号が表示されます。",
        "载入示例": "サンプルを読み込む",
        "这个立绘原本没有互斥规则": "この立ち絵には元々排他ルールがありませんでした",
        "这个立绘原本没有互斥规则，可以点「载入示例」参考着写~": "この立ち絵には元々排他ルールがありません。「サンプルを読み込む」を参考に書けます的说～",
        "这段代码暂时转不成蓝图": "このコードはまだブループリントに変換できません",
        "这里写的是当前立绘的互斥逻辑：每次点选素材时执行一次，应用预设码时也会执行一次；写好点「保存并生效」马上生效的说~": "ここには現在の立ち絵の排他ロジックを書きます。素材を押すたびに 1 回、プリセットコードを適用したときにも 1 回実行されます。書き終えて「保存して適用」を押すとすぐ有効的说～",
        "选中项": "選択項目",
        "隐藏列表": "リストを非表示",
        "（内置写法比较复杂，已切到代码模式）": "（内蔵の書き方が複雑なため、コードモードに切り替えました）",
        "（可选）": "（任意）",
        "（无 id）": "（id なし）",
        "（未命名元素）": "（名称未設定の要素）",
        "（未命名分组）": "（名称未設定のグループ）",
        "（空分组）": "（空のグループ）",
        "上下文对象": "コンテキストオブジェクト",
        "元素 id": "要素 id",
        "分组 id（和 list.id 比较，不是标题显示文字）": "グループ id（list.id と比較するもので、タイトル表示文字ではありません）",
        "判断某个元素当前是否被勾选": "ある要素が現在チェックされているかを判定",
        "判断某个分组里现在有没有选中元素": "あるグループに今選択中の要素があるかを判定",
        "原因": "理由",
        "取消某个分组里全部元素的勾选": "あるグループの全要素のチェックを外す",
        "在屏幕上弹一条提示条": "画面にヒントバーを 1 本出す",
        "块注释没有闭合（少了结尾的 */）": "ブロックコメントが閉じていません（末尾の */ がありません）",
        "多了一个右括号 '": "右括弧が多いです '",
        "字符串没有闭合（少了结尾的 ": "文字列が閉じていません（末尾の ",
        "属性：id（元素 id）、name（元素名）、addTarget（所属分组对象；addTarget.id 是分组 id，addTarget.theTitle.innerText 是分组显示标题）；应用预设时 id 为 __preset__": "プロパティ：id（要素 id）、name（要素名）、addTarget（所属グループのオブジェクト。addTarget.id はグループ id、addTarget.theTitle.innerText はグループの表示タイトル）。プリセット適用時の id は __preset__",
        "左括号 '": "左括弧 '",
        "已选中返回 true，否则返回 false": "選択されていれば true、そうでなければ false を返す",
        "当前列表()": "現在の立ち絵の全グループオブジェクト配列（変数）。通常は上の関数で足ります",
        "当前立绘的所有分组对象数组（变量），一般用上面的函数就够了": "現在の立ち絵の全グループオブジェクト配列（変数）。通常は上の関数で足ります",
        "括号不匹配：第 ": "括弧が一致しません：第 ",
        "拿到某个分组当前选中的元素对象": "あるグループで現在選択中の要素オブジェクトを取得",
        "拿到这次点选元素所在分组的 id": "今回押した要素が属するグループの id を取得",
        "提示内容": "ヒントの内容",
        "提示条颜色，例如 \"#ff6b6b\"，不传用默认主题色": "ヒントバーの色。例：「#ff6b6b」。省略時は既定のテーマ色",
        "提示条颜色，可选": "ヒントバーの色（任意）",
        "文字": "文字",
        "时长": "表示時間",
        "是否显示": "表示するか",
        "是否选中": "選択するか",
        "显示某个分组；带原因时标题会去掉「（原因后使用）」后缀": "あるグループを表示。理由を付けるとタイトルの「（理由後に使用）」の接尾辞が外れます",
        "显示毫秒数，不传用提示默认值": "表示ミリ秒。省略時はヒントの既定値",
        "显示毫秒数，可选": "表示ミリ秒（任意）",
        "有选中元素返回 true，否则返回 false": "選択中の要素があれば true、なければ false を返す",
        "本机保存的互斥规则无法编译": "この端末に保存された排他ルールをコンパイルできません",
        "标题后面的说明文字，例如「选中白目后使用」；不传或传 \"\" 时只做显示，不改标题": "タイトルの後ろに付ける説明文。例：「白目を選んだ後に使用」。省略または空文字なら表示だけ行い、タイトルは変えません",
        "标题后面的说明文字；传空值时不改标题、改为直接显隐标题": "タイトルの後ろに付ける説明文。空値を渡すとタイトルは変えず、表示／非表示だけ切り替えます",
        "标题后面附加的说明文字；不传或传 \"\" 时连分组标题一起隐藏": "タイトルの後ろに付ける説明文。省略または空文字ならグループのタイトルごと隠します",
        "模板字符串没有闭合（少了结尾的 `）": "テンプレート文字列が閉じていません（末尾の ` がありません）",
        "正则表达式没有闭合": "正規表現が閉じていません",
        "每个分组对象含 id、theTitle、items、isSelected 等字段": "各グループオブジェクトは id、theTitle、items、isSelected などのフィールドを持ちます",
        "没有返回值": "戻り値なし",
        "直接设置某个元素的勾选状态": "ある要素のチェック状態を直接設定",
        "立绘 js 原版函数：弹一条提示": "立ち絵 js の元関数：ヒントを 1 本出す",
        "立绘 js 原版函数：显示或隐藏分组，可同时维护标题后缀和隐藏前的勾选缓存": "立ち絵 js の元関数：グループを表示／非表示。タイトルの接尾辞と非表示前のチェック状態のキャッシュも同時に保てます",
        "立绘 js 原版函数：清空某个分组的全部勾选": "立ち絵 js の元関数：あるグループのチェックをすべて外す",
        "立绘 js 原版函数：设置某个元素的选中状态并刷新画面": "立ち絵 js の元関数：ある要素の選択状態を設定して画面を更新",
        "立绘 js 原版函数：读取某个元素的选中状态": "立ち絵 js の元関数：ある要素の選択状態を読む",
        "立绘 js 原版函数：读取某个分组当前选中的元素": "立ち絵 js の元関数：あるグループで現在選択中の要素を読む",
        "要判断的分组 id（看 ID 对照表）": "判定するグループ id（ID 対照表を見てください）",
        "要操作的元素 id": "操作する要素 id",
        "要显示/隐藏的分组 id": "表示／非表示するグループ id",
        "要显示的分组 id": "表示するグループ id",
        "要查询的元素 id（看 ID 对照表）": "照会する要素 id（ID 対照表を見てください）",
        "要查询的分组 id": "照会するグループ id",
        "要清空的分组 id": "クリアするグループ id",
        "要隐藏的分组 id": "非表示にするグループ id",
        "规则太长了（超过 ": "ルールが長すぎます（超 ",
        "规则没有编译成可执行的函数": "ルールが実行可能な関数にコンパイルされませんでした",
        "规则语法错误，无法运行": "ルールに構文エラーがあり実行できません",
        "语法错误：": "構文エラー：",
        "语法错误：代码没有写完，可能少了右括号（} ) ]）": "構文エラー：コードが書き終わっていない可能性があります。閉じ括弧（} ) ]）が足りないかもしれません",
        "这次点击的分组 id；应用预设或中性刷新时是占位 id（如 __preset__）": "今回押したグループの id。プリセット適用や中立の再描画ではプレースホルダ id（__preset__ など）になります",
        "这次点选的元素对象（变量），兼容旧立绘规则时会用到它的字段": "今回押した要素のオブジェクト（変数）。旧い立ち絵ルールとの互換時にそのフィールドを使います",
        "选中的元素对象（可读 .id / .name / .img 等），没选中返回 null": "選択中の要素オブジェクト（.id / .name / .img などを読めます）。選択が無ければ null",
        "选中的元素对象，没有选中返回 null": "選択中の要素オブジェクト。選択が無ければ null",
        "选中返回 true，否则返回 false": "選択されていれば true、そうでなければ false を返す",
        "隐藏某个分组并临时收起里面的勾选（显示时会恢复）": "あるグループを隠し、中のチェックを一時的に畳みます（表示に戻すと復元されます）",
        "颜色": "色",
        "」上没有输入口 ": "」に入力口がありません ",
        "」上没有输出口 ": "」に出力口がありません ",
        "」口只能接一条条件线~": "」口は条件線を 1 本しかつなげません的说～",
        "」口只能连一条执行线~": "」口は実行線を 1 本しかつなげません的说～",
        "」的「": "」の「",
        "」的参数要写成字符串 / 数字 / 布尔值这类固定值（第 ": "」の引数は文字列 / 数値 / 真偽値のような固定値で書いてください（第 ",
        "」的执行输入口只能接一条执行线~": "」の実行入力口は実行線を 1 本しかつなげません的说～",
        "」第一个参数要填元素 id 字符串（第 ": "」の第 1 引数には要素 id の文字列が必要です（第 ",
        "」要填分组 id 字符串（第 ": "」にはグループ id の文字列が必要です（第 ",
        "」要填提示文字字符串（第 ": "」にはヒント文字列が必要です（第 ",
        "」输入口还没接条件线~": "」の入力口にまだ条件線がついていません的说～",
        "」还没接到事件入口上，现在不会执行哦~": "」がまだイベント入口につながっていないので、今は実行されません的说～",
        "」还没选好": "」がまだ選ばれていません",
        "」（第 ": "」（第 ",
        "不认识的节点类型：": "認識できないノード種別：",
        "两个分组的快捷互斥：这次点的是 A 并且 A 里选中了元素就清空 B，反过来点 B 就清空 A~": "2 グループの簡易排他：今回 A を押して A で要素が選択されていれば B をクリアし、逆に B を押せば A をクリアします的说～",
        "两个条件都成立才为真": "両方の条件が成立したときだけ真",
        "事件": "イベント",
        "事件入口 · 整张蓝图从这里开始": "イベント入口 · ブループリント全体はここから始まる",
        "代码还没写完，少了表达式": "コードが書き終わっていません。式が足りません",
        "任意一个条件成立就为真": "どちらかの条件が成立すれば真",
        "元素是否选择": "要素を選択しているか",
        "分组 A": "グループ A",
        "分组 B": "グループ B",
        "分组互斥": "グループ排他",
        "分组内有选中项吗": "グループ内に選択項目があるか",
        "列表选中项 / getListSelectStateByID 是否为空": "リストの選択項目 / getListSelectStateByID が空かどうか",
        "判断当前选择的元素所在分组，在点击生效之前原本有没有选中项；不用指定分组，跟着这次点击走~": "今回選んだ要素の属するグループに、クリックが効く前に選択項目があったかを判定します。グループを指定する必要はなく、このクリックに付いて回ります的说～",
        "判断某个元素当前是否处于选择状态（也就是有没有被勾选）；把结果连到条件分支的「条件」口上就能用~": "ある要素が現在選択状態（チェック済み）かを判定します。結果を条件分岐の「条件」口につなげば使えます的说～",
        "判断某个分组内现在是否有选中项；分组里一个都没选时结果是「否」~": "あるグループに現在選択項目があるかを判定します。グループで 1 つも選ばれていなければ結果は「いいえ」的说～",
        "判断这次点击的是不是指定分组；一般和「分组内有选中项吗」一起用，确认真的选了东西~": "今回のクリックが指定のグループかを判定します。通常は「グループ内に選択項目があるか」と組み合わせて、本当に何か選ばれたか確認します的说～",
        "判断这次点选的元素是不是指定元素（和「元素是否选择」不同，这个看的是刚刚点的是谁）~": "今回選んだ要素が指定の要素かを判定します（「要素を選択しているか」と違い、こちらは今押したのが誰かを見ます）的说～",
        "动作": "動作",
        "勾选元素": "要素をチェック",
        "取反（非）": "反転（否定）",
        "取消勾选元素": "要素のチェックを外す",
        "可留空": "空欄可",
        "否则": "それ以外",
        "在屏幕上弹一条提示条；时长不填就用默认值，颜色不填就用主题色~": "画面にヒントバーを出します。時間が空なら既定値、色が空ならテーマ色を使います的说～",
        "如 #ff6b6b，可留空": "例：#ff6b6b、空欄可",
        "字符串": "文字列",
        "左边和右边的条件都为真时，结果才为真~": "左と右の条件が両方とも真のときだけ真になります的说～",
        "左边或右边任意一个条件为真，结果就为真~": "左または右のどちらかの条件が真なら真になります的说～",
        "弹出提示": "ヒントを表示",
        "当前点击的元素是": "今回押した要素は",
        "当前点选的分组是": "今回選んだグループは",
        "当前选择的元素的这个分组在点击之前有选中项吗": "今回選んだ要素のこのグループは、クリック前に選択項目がありましたか",
        "成立": "成立",
        "成立走一条线，否则走另一条线": "成立は一方の線へ、それ以外はもう一方の線へ",
        "或者（或）": "または（いずれか）",
        "执行线绕成圈啦，节点会一直转圈圈的说~": "実行線が輪になって、ノードがずっと回り続けてしまいます的说～",
        "把指定元素勾上（和手动点它一下效果一样）~": "指定の要素をチェックします（手で 1 回押したのと同じ効果）的说～",
        "把指定元素取消勾选~": "指定の要素のチェックを外します的说～",
        "把指定分组显示出来；原因会显示在分组标题后面的「（原因后使用）」里，不填就只显示分组~": "指定のグループを表示します。理由はグループタイトルの後ろの「（理由後に使用）」に表示され、空ならグループを表示するだけ的说～",
        "把指定分组藏起来并临时收起里面的勾选；原因填了就会挂在分组标题后面~": "指定のグループを隠し、中のチェックを一時的に畳みます。理由を入れるとグループタイトルの後ろに付きます的说～",
        "把接进来的条件结果反过来，比如「没有勾选某个元素」~": "入ってきた条件の結果を反転します。たとえば「ある要素がチェックされていない」的说～",
        "把这个分组里选中的元素全部取消勾选（最常用的互斥动作）~": "このグループで選択中の要素をすべてチェック解除します（最もよく使う排他の動作）的说～",
        "是 / 否": "真 / 偽",
        "显示分组": "グループを表示",
        "有一条连线的端点节点不见了，请重新连一下~": "ある接続の端点ノードが見つかりません。つなぎ直してください的说～",
        "条件": "条件",
        "条件分支": "条件分岐",
        "条件分支缺少条件表达式": "条件分岐に条件式がありません",
        "条件成立走「成立」线，不成立走「否则」线；两条线跑完以后，还会接着走「然后」线~": "条件が成立すれば「成立」線、しなければ「それ以外」線へ。両方の線が終わると、続けて「その後」線へ進みます的说～",
        "条件线绕成圈啦，条件会算不出来~": "条件線が輪になって、条件が計算できなくなります的说～",
        "每次点选素材时": "素材を押すたびに",
        "每次点选素材都会从这里开始跑一遍的说~": "素材を押すたびにここから 1 回実行されます的说～",
        "每次点选素材都会从这颗节点开始执行一次；应用预设码时也会执行一次的说~": "素材を押すたびにこのノードから 1 回実行されます。プリセットコードを適用したときにも 1 回実行されます的说～",
        "毫秒，可留空": "ミリ秒、空欄可",
        "流程": "フロー",
        "清空整组": "グループ全体をクリア",
        "点号后面应该跟属性名": "ドットの後ろにはプロパティ名が来るはずです",
        "然后": "その後",
        "真变假、假变真": "真が偽に、偽が真に",
        "结果": "結果",
        "而且（与）": "かつ（すべて）",
        "节点 id 重复了：": "ノード id が重複しています：",
        "蓝图模式不认识条件函数「": "ブループリントモードが認識しない条件関数「",
        "蓝图模式不认识的字符：": "ブループリントモードが認識しない文字：",
        "蓝图模式不认这种语句（第 ": "ブループリントモードが認識しない文です（第 ",
        "蓝图模式不认这里的写法": "ブループリントモードがここの書き方を認識しません",
        "蓝图模式只认函数调用语句（第 ": "ブループリントモードは関数呼び出しの文だけを認識します（第 ",
        "蓝图模式暂时不认模板字符串（`...`），先用普通字符串引号吧~": "ブループリントモードはテンプレート文字列（`...`）にまだ対応していません。今は通常の引用符を使ってください的说～",
        "蓝图模式暂时只认分组 / 元素条件比较，这种比较写法还没支持（第 ": "ブループリントモードは現在グループ / 要素の比較だけに対応しており、この比較の書き方はまだ未対応です（第 ",
        "蓝图模式暂时认不出这个条件写法（第 ": "ブループリントモードはこの条件の書き方をまだ認識できません（第 ",
        "蓝图模式还不认识函数「": "ブループリントモードは関数「",
        "蓝图缺少「每次点选素材时」事件入口节点~": "ブループリントに「素材を押すたびに」のイベント入口ノードがありません的说～",
        "蓝图转换失败：": "ブループリントの変換に失敗：",
        "蓝图里只能有一个事件入口节点~": "ブループリントに置けるイベント入口ノードは 1 つだけです的说～",
        "蓝图里还没有节点，至少需要一个「每次点选素材时」事件节点~": "ブループリントにはまだノードがありません。「素材を押すたびに」イベントノードが最低 1 つ必要です的说～",
        "这里应该是「": "ここは「",
        "逻辑": "ロジック",
        "隐藏分组": "グループを非表示",
        "（蓝图模式只认由蓝图生成或几种常见写法，复杂代码可以继续在代码模式里编辑的说~）": "（ブループリントモードはブループリント生成またはいくつかの一般的な書き方だけを認識します。複雑なコードはコードモードで編集を続けられます的说～）",
        "显示或隐藏分组，可同时维护标题后缀和隐藏前的勾选缓存": "グループを表示／非表示。タイトルの接尾辞とチェック状態のキャッシュを保持します",
        "清空某个分组的全部勾选": "あるグループのチェックをすべて外します",
        "设置某个元素的选中状态并刷新画面": "ある要素の選択状態を設定して画面を更新します",
        "读取某个元素的选中状态": "ある要素の選択状態を読みます",
        "读取某个分组当前选中的元素": "あるグループで現在選択中の要素を読みます",

        "切换语言": "言語を切り替え",
        "跟随系统": "システム設定に従う",
        "浅色": "ライト",
        "深色": "ダーク",
        "深色模式": "ダークモード",
        "主题": "テーマ",
        "功能": "機能",
        "外观与语言": "外観と言語",
        "界面语言": "表示言語",
        "界面语言说明": "言語メニューの説明",
        "测试版": "ベータ版",
        "设置说明": "設定の説明",
        "设置页把常用入口都收在这里啦~\n· 立绘管理：查看内置立绘和本地导入的立绘，卸载本地立绘，也能导入自定义 PSD 立绘；\n· 检测更新：检查有没有新版本；\n· 立绘请愿：打开立绘请愿问卷；\n· 跟随系统 / 深色模式：控制深浅色外观；开着「跟随系统」时跟着系统走，手动拨「深色模式」会自动切成手动模式；\n· 界面语言：打开语言选择面板，切换语言会重新载入页面。\n点右上角「关闭」或点空白处就回到选立绘界面~": "設定ページに共通の入り口をまとめました〜\n・立ち絵管理：内蔵立ち絵とローカル立ち絵の確認、ローカル立ち絵の削除、カスタムPSD立ち絵の読み込みができます；\n・更新を確認：新しいバージョンがあるか確認します；\n・立ち絵リクエスト：立ち絵リクエストのアンケートを開きます；\n・システム設定に従う / ダークモード：ライト・ダークの外観を切り替えます。「システム設定に従う」がオンのときはシステムに従い、「ダークモード」を手動で切り替えると手動モードになります；\n・表示言語：言語選択パネルを開きます。言語を切り替えるとページを再読み込みします。\n右上の「閉じる」または背景をタップすると立ち絵選択画面に戻ります〜",
        "互斥逻辑 / 蓝图 / 立绘调整里还有没保存的修改，切换语言会重新载入页面，这些修改会丢掉。\n确定要切换吗？": "排他ロジック・ブループリント・立ち絵調整に保存していない変更があります。言語を切り替えるとページを再読み込みするため、その変更は失われます。\n切り替えますか？",
        "第一次打开会按系统语言自动选择：繁体中文用简体中文界面，其它中文用简体中文，日语用日语，其余语言回退英文。\n在这里可以随时手动改；切换语言会重新载入页面。": "初回起動時はシステム言語に従います（繁体字中国語は簡体字中国語の画面、その他の中国語も簡体字中国語、日本語は日本語、それ以外は英語）。\nここでいつでも変更できます。言語を切り替えるとページを再読み込みします。",
        "当前进度：": "現在の進捗：",
        "整体进度：": "全体の進捗：",
        "准备中": "準備中",
        "准备图层中": "レイヤーを準備中",
        "离线渲染中": "オフライン描画中",
        "音频编码中": "音声をエンコード中",
        "封装中": "パッケージ中",
        "离线编码中": "オフラインエンコード中",
        "GIF 生成中": "GIFを生成中",
        "录制中": "録画中",
        "保存中": "保存中",
        "准备保存中": "保存の準備中",
        "转换数据中": "データ変換中",
        "写入临时文件中": "一時ファイルを書き込み中",
        "解码写入中": "デコードして書き込み中",
        "写入文件中": "ファイルを書き込み中",
        "存入相册中": "アルバムに保存中",
        "鸣谢": "クレジット",
        "鸣谢说明": "クレジットについて",
        "开发者": "開発者",
        "主要贡献者": "主要コントリビューター",
        "鸣谢板块列了开发者、主要贡献者，以及项目实际用到的技术和许可证~": "クレジット欄には開発者、主要コントリビューター、そして実際に使っている技術とライセンスをまとめています~",
        "点开发者或主要贡献者的头像或名字，会打开对应贡献者的 GitHub 主页；": "開発者または主要コントリビューターのアイコンや名前をタップすると、その人の GitHub プロフィールが開きます；",
        "点「所用技术与协议」可展开或收起技术清单，许可证按仓库内的 LICENSE 和依赖自带的许可文件核对整理，图标都随软件放在本地。": "「使用技術とライセンス」をタップすると一覧を開閉できます。ライセンスはリポジトリ内の LICENSE と各依存関係に同梱のライセンスファイルで確認して整理しました。アイコンはすべてアプリに同梱しています。",
        "所用技术与协议": "使用技術とライセンス",
        "原生 HTML / CSS / JavaScript": "ネイティブ HTML / CSS / JavaScript",
        "前端页面 · 无框架静态页": "フロントエンド · フレームワークなしの静的ページ",
        "Android 壳与 5+ 运行时（DCloud）": "Android シェルと 5+ ランタイム（DCloud）",
        "DCloud 专有许可": "DCloud プロプライエタリ ライセンス",
        "Windows 桌面端外壳": "Windows デスクトップのシェル",
        "微软专有许可": "Microsoft プロプライエタリ ライセンス",
        "桌面端内嵌浏览器组件": "デスクトップ埋め込みブラウザー コンポーネント",
        "命令行工具 zse（无头渲染 / 批量出图）": "コマンドライン ツール zse（ヘッドレス描画 / 一括書き出し）",
        "浏览器端 PSD 解析": "ブラウザー内 PSD 解析",
        "Windows 安装包脚本": "Windows インストーラー スクリプト",
        "专有免费许可": "プロプライエタリ（フリーウェア）ライセンス",
        "检测更新失败，请检查网络后重试": "更新の確認に失敗しました。ネットワークを確認してもう一度お試しください。",
        "打开 release 页面": "リリースページを開く",
        "下载 Windows 版": "Windows 版をダウンロード",
        "下载 Android 版": "Android 版をダウンロード",
        "眼睛": "目",
        "闭眼元素": "閉じ目要素",
        "选择闭眼元素": "閉じ目要素を選択",
        "自动推断": "自動判定",
        "已选顺序：": "選択順：",
        "未指定（自动推断）": "未指定（自動判定）",
        "移出闭眼顺序": "閉じ目順から外す",
        "加入闭眼顺序": "閉じ目順に追加",
        "闭眼元素说明": "閉じ目要素の説明",
        "还没有已选闭眼元素：在下面点一下元素加入，再点一下移出；用右侧按钮调整先后顺序，眨眼时会按顺序逐帧切换。不选就交回按名称自动推断~": "まだ閉じ目要素が選ばれていません：下の要素をタップすると追加、もう一度タップすると解除できます。右側のボタンで順番を入れ替えられ、まばたき時はその順番で1フレームずつ切り替わります。未選択のままにすると名前からの自動判定に戻ります～",
        "此分组是眼睛分组（用于自动眨眼）": "このグループは目グループです（自動まばたき用）",
        "更多": "その他",
        "分组设置": "グループ設定",
        "嘴部": "口元",
        "此分组是嘴部分组（用于对口型）": "このグループは口元グループです（リップシンク用）",
        "横屏": "横向き",
        "竖屏": "縦向き",
        "切换为横屏显示": "横向き表示に切り替え",
        "切换为竖屏显示": "縦向き表示に切り替え",
        "当前浏览器无法自动锁定屏幕方向，请手动把设备转成横屏，画布会自动适配的说~": "このブラウザーでは画面の向きを自動で固定できないため、端末を手動で横向きに回転してください。キャンバスは自動でフィットします～",
        "当前浏览器无法自动锁定屏幕方向，请手动把设备转回竖屏，画布会自动适配的说~": "このブラウザーでは画面の向きを自動で固定できないため、端末を手動で縦向きに戻してください。キャンバスは自動でフィットします～",
    };

    // 两套译文按「中文原文」合并成一张表：缺哪边就缺哪边，查不到就用中文兜底
    var DICT = {};
    (function mergeDict(src) {
        for (var zh in src) {
            if (!Object.prototype.hasOwnProperty.call(src, zh)) { continue; }
            DICT[zh] = DICT[zh] || {};
            DICT[zh].en = src[zh];
        }
    })(DICT_EN);
    (function mergeDictJa(src) {
        for (var zh in src) {
            if (!Object.prototype.hasOwnProperty.call(src, zh)) { continue; }
            DICT[zh] = DICT[zh] || {};
            DICT[zh].ja = src[zh];
        }
    })(DICT_JA);

    // 插值句走正则：拼接出来的文案没法精确匹配，"正在保存 36%" 这类只能这么接
    var RULES = [
        // 眨眼（#8）：按像素特征挑出闭眼素材时，提示里会带素材名，只能走正则
        [/^素材名里没有闭眼关键词，按画面特征挑了「(.+)」当闭合帧$/, "No closed-eye keyword in the asset names, so「$1」was picked as the closed frame by pixel features", "素材名に閉じ目の手がかりがないため、画像の特徴から「$1」を閉じフレームとして選びました"],
        [/^正在保存 (\d+)%$/, "Saving $1%", "保存中 $1%"],
        [/^正在录制\.\.\. ([\d.]+) \/ ([\d.]+) 秒$/, "Recording... $1 / $2s", "録画中... $1 / $2 秒"],
        [/^正在准备下载：(.+)$/, "Preparing download: $1", "ダウンロードの準備中：$1"],
        [/^下载已开始：(.+)$/, "Download started: $1", "ダウンロードを開始しました：$1"],
        [/^正在转换数据 (\d+)%$/, "Converting data $1%", "データ変換中 $1%"],
        [/^正在写入 (\d+)%$/, "Writing $1%", "書き込み中 $1%"],
        [/^区间 (\d+)$/, "Section $1", "区間 $1"],
        [/^区间 (\d+) · ([\d.]+)s$/, "Section $1 · $2s", "区間 $1 · $2s"],
        [/^分界位置 ([\d.]+)s（区间 (\d+) \/ 区间 (\d+)）$/, "Boundary at $1s (sections $2 / $3)", "境界位置 $1 秒（区間 $2 / 区間 $3）"],
        [/^共 (\d+) 个区间$/, "$1 sections", "全 $1 区間"],
        [/^MP4 导出完成（(\d+) 帧 \/ ([\d.]+) 秒 \/ (\d+x\d+)）$/, "MP4 exported ($1 frames / $2s / $3)", "MP4書き出し完了（$1 フレーム / $2 秒 / $3）"],
        [/^MP4 已生成（(\d+) 帧，用时 ([\d.]+) 秒，约 ([\d.]+)× 实时），正在保存\.\.\.$/, "MP4 ready ($1 frames, $2s, about $3x realtime), saving...", "MP4を作成しました（$1 フレーム、$2 秒、約 $3 倍速）、保存中..."],
        [/^GIF 导出完成（(\d+) 帧 \/ ([\d.]+) 秒 \/ (\d+x\d+)）$/, "GIF exported ($1 frames / $2s / $3)", "GIF書き出し完了（$1 フレーム / $2 秒 / $3）"],
        [/^已删除区间，共剩 (\d+) 个$/, "Section deleted, $1 left", "区間を削除しました（残り $1）"],
        // 下面这批是「前缀 / 后缀 + 立绘名 / 数量 / 秒数」拼出来的动态提示（tip(a + b)），
        // 精确查表匹配不到，只能按正则把可变部分当 $1 留在原位；名字与数字本身是数据，不翻。
        // 注意顺序：更具体的规则必须排在宽泛的 (/^xx (.+)$/) 前面，否则会被宽泛的先吃掉。
        [/^正在载入(.+)\.\.\.$/, "Loading $1...", "$1 を読み込み中..."],
        [/^找不到预设对应的人物（(.+)）$/, "No sprite matches this preset ($1)", "プリセットに対応する立ち絵がありません（$1）"],
        [/^这个预设码属于「(.+)」，请先切换到同一立绘$/, "This preset belongs to「$1」- switch to that sprite first", "このプリセットは「$1」のものです。先に同じ立ち絵へ切り替えてください"],
        [/^(.+)已导入；当前环境无法保存，下次需要重新导入$/, "$1 imported; this environment cannot save, import it again next time", "$1 を読み込みました。この環境では保存できないため、次回もう一度読み込んでください"],
        [/^(.+)导入成功$/, "$1 imported", "$1 を読み込みました"],
        [/^(.+)切换成功$/, "$1 switched", "$1 に切り替えました"],
        [/^(.+)已卸载$/, "$1 unloaded", "$1 を読み込み解除しました"],
        [/^已在 (.+) 秒处裁切$/, "Trimmed at $1s", "$1 秒でカットしました"],
        [/^分界已移到 (.+) 秒（限制在相邻区间范围内）$/, "Boundary moved to $1s (kept within the neighbouring sections)", "境界を $1 秒に移動しました（隣接区間内に制限）"],
        [/^分界已移到 (.+) 秒$/, "Boundary moved to $1s", "境界を $1 秒に移動しました"],
        [/^已套用到全部 (\d+) 个区间分界$/, "Applied to all $1 section boundaries", "すべての $1 区間境界に適用しました"],
        [/^已套用到全部 (.+)$/, "Applied to all $1", "すべての $1 に適用しました"],
        [/^已插入 (\d+) 个素材，点「应用」保存到本机的说~$/, "Inserted $1 item(s); tap Apply to save them on this device", "$1 個の素材を挿入しました。「適用」でこの端末に保存できます"],
        [/^已插入 (.+)$/, "Inserted $1", "$1 を挿入しました"],
        [/^有 (\d+) 个文件不是支持的图片，已经跳过了$/, "$1 file(s) were not supported images and have been skipped", "対応していない画像 $1 件をスキップしました"],
        [/^互斥规则：(.+)$/, "Mutex rules: $1", "排他ルール：$1"],
        [/^已添加：(.+)$/, "Added: $1", "追加しました：$1"],
        [/^已新建：(.+)$/, "Created: $1", "作成しました：$1"],
        [/^已删除：(.+)$/, "Deleted: $1", "削除しました：$1"],
        [/^已复制：(.+)$/, "Copied: $1", "コピーしました：$1"],
        [/^播放失败：(.*)$/, "Playback failed: $1", "再生に失敗しました：$1"],
        [/^录制失败：(.*)$/, "Recording failed: $1", "録画に失敗しました：$1"],
        [/^创建录制器失败：(.*)$/, "Could not create the recorder: $1", "レコーダーを作成できませんでした：$1"],
        [/^无法录制画布：(.*)$/, "Cannot record the canvas: $1", "キャンバスを録画できません：$1"],
        [/^蓝奏云提取码：(.*)$/, "Lanzou cloud code: $1", "藍奏雲の抽出コード：$1"]
    ];

    // ---------------- 查表 ----------------

    // 词表里有一批「前缀词条」：「已就绪：」「正在分析口型...（」「下载已开始：」这种，
    // 后面还要拼文件名 / 进度。整串精确匹配永远对不上（lipSetStatus("已就绪：" + x)），
    // 所以单独挑出来做前缀匹配：前缀查表翻掉，尾巴原样留下（尾巴是数字/文件名这类数据）。
    var PREFIX_KEYS = (function () {
        var out = [];
        for (var k in DICT) {
            if (!Object.prototype.hasOwnProperty.call(DICT, k)) { continue; }
            // 只认明显是「半句话」的写法：以冒号、括号、省略号、空格结尾
            if (!/[：:（(]$|\.\.\.$|\s$/.test(k)) { continue; }
            if (DICT[k].en == null && DICT[k].ja == null) { continue; }
            out.push(k);
        }
        // 长前缀优先，避免短前缀先把长前缀的短语吃掉
        out.sort(function (a, b) { return b.length - a.length; });
        return out;
    })();

    function lookupPrefix(text) {
        for (var i = 0; i < PREFIX_KEYS.length; i++) {
            var k = PREFIX_KEYS[i];
            if (text.length <= k.length || text.indexOf(k) !== 0) { continue; }
            var head = DICT[k][lang];
            if (head == null) { continue; }
            var rest = text.slice(k.length);
            var ruledRest = applyRules(rest);
            return head + (ruledRest != null ? ruledRest : rest);
        }
        return null;
    }


    function lookup(text) {
        var hit = DICT[text];
        if (!hit) { return null; }
        var v = hit[lang];
        return v == null ? null : v;
    }

    function applyRules(text) {
        for (var i = 0; i < RULES.length; i++) {
            var rule = RULES[i];
            if (!rule[0].test(text)) { continue; }
            var tpl = rule[lang === "en" ? 1 : 2];
            if (!tpl) { return null; }
            return text.replace(rule[0], tpl);
        }
        return null;
    }

    // 单条文本翻译：命中就换，没命中原样返回（中文界面直接短路，不做任何查找）
    function lipT(text) {
        if (text == null) { return text; }
        if (lang === "zh-CN") { return text; }
        var s = String(text);
        var hit = lookup(s);
        if (hit != null) { return hit; }
        var ruled = applyRules(s);
        if (ruled != null) { return ruled; }
        var prefixed = lookupPrefix(s);
        return prefixed != null ? prefixed : s;
    }

    var CJK = /[\u4e00-\u9fff]/;

    // ---------------- 只翻界面文案，不碰数据 ----------------
    // 项目里不少数据跟界面文案长得一模一样（分组就叫「嘴巴」「眼睛」，图层叫「缩小」「翻转」），
    // 而这些文字参与逻辑比较（互斥规则里 theTitle.innerText == "眼睛"、ID 对照表、预设码），
    // 一旦被改写，规则、对照表、预设都会跟着坏。所以先把数据区划出来，一律不翻。
    var SKIP_SEL_ATTR = [
        "pre", "code", "kbd", "samp",
        "[contenteditable]", "[contenteditable='true']",
        "[data-i18n-skip]", "[data-no-i18n]",
        ".rowList", ".rowList_Item", "p[id^='text_']",
        ".localSpriteRow_name", ".decideView_item",
        ".zseMutexIdName", ".zseMutexIdItemName", ".zseMutexIdChipText", ".zseMutexIdItems", ".zseMutexGutter",
        "#zseAdjustSelectedName", "#zseAdjustSpriteName", "#zseAdjustSpriteNameInput", "#actorIntro_name", ".zseAdjustNameInput", ".zseAdjustGroupName", ".zseAdjustItemName",
        ".zseMutexPickItem", ".zseMutexPropSelect"
    ].join(",");

    var SKIP_SEL = [
        "pre", "code", "kbd", "samp", "textarea", "input", "select",
        "[contenteditable]", "[contenteditable='true']",
        "[data-i18n-skip]", "[data-no-i18n]",
        ".rowList", ".rowList_Item", "p[id^='text_']",
        ".localSpriteRow_name", ".decideView_item",
        ".zseMutexIdName", ".zseMutexIdItemName", ".zseMutexIdChipText", ".zseMutexIdItems", ".zseMutexGutter",
        "#zseAdjustSelectedName", "#zseAdjustSpriteName", "#zseAdjustSpriteNameInput", "#actorIntro_name", ".zseAdjustNameInput", ".zseAdjustGroupName", ".zseAdjustItemName",
        ".zseMutexPickItem", ".zseMutexPropSelect"
    ].join(",");

    // 表单控件只跳「文本」不跳「属性」：<input placeholder="输入文字..."> 里的提示要翻，
    // <select> 里 <option> 的文字（大(480) / 中(360) / 小(240)）也在词表里，得放过去。
    var FORM_TAGS = { TEXTAREA: 1, INPUT: 1, SELECT: 1 };

    // 老 WebView 没有 Element.closest 时自己往上找。
    // forAttr=true 表示这次是翻属性（placeholder / title …），不受表单控件黑名单限制。
    function inSkipZone(el, forAttr) {
        if (!el || el.nodeType !== 1) { return false; }
        if (forAttr) {
            // 属性这条路上，表单控件不算跳过区；其余（数据区 / 代码块 / 显式钩子）照跳
            if (el.closest) {
                try { if (el.closest(SKIP_SEL_ATTR)) { return true; } } catch (e) { }
            }
        } else if (el.closest) {
            // 文本这条路上表单控件不在 closest 里查（否则 <option> 会被父级 <select> 一起带走），
            // 交给下面的 tag 遍历逐个判断：控件本身跳过，<option> 的文字放过去
            try { return !!el.closest(SKIP_SEL_ATTR); } catch (e) { /* 选择器不支持就退回手写遍历 */ }
        }
        var allowFormText = !!(el.tagName && el.tagName === "OPTION");
        for (var n = el; n && n.nodeType === 1; n = n.parentNode) {
            var tag = n.tagName || "";
            if (!forAttr && !allowFormText && FORM_TAGS[tag]) { return true; }
            if (tag === "PRE" || tag === "CODE" || tag === "KBD" || tag === "SAMP") { return true; }
            if (n.isContentEditable) { return true; }
            if (n.getAttribute && (n.getAttribute("data-i18n-skip") != null || n.getAttribute("data-no-i18n") != null)) { return true; }
            var cls = typeof n.className === "string" ? " " + n.className + " " : "";
            if (/ rowList | rowList_Item | localSpriteRow_name | decideView_item | zseMutexIdName | zseMutexIdItemName | zseMutexIdChipText | zseMutexIdItems | zseMutexGutter | zseAdjustNameInput | zseAdjustGroupName | zseAdjustItemName | zseAdjustSpriteName | zseAdjustSpriteNameInput | zseMutexPickItem | zseMutexPropSelect /.test(cls)) { return true; }
            if (n.id === "zseAdjustSelectedName" || n.id === "zseAdjustSpriteName" || n.id === "zseAdjustSpriteNameInput" || n.id === "actorIntro_name" || (n.id && n.id.indexOf("text_") === 0)) { return true; }
        }
        return false;
    }

    // 节点文本翻译：只处理含中日韩字符、又不是纯数字/纯符号的短文本
    function translateNode(node) {
        if (inSkipZone(node.parentNode)) { return; }
        var raw = node.nodeValue;
        if (!raw || !CJK.test(raw)) { return; }
        var lead = /^\s*/.exec(raw)[0];
        var tail = /\s*$/.exec(raw)[0];
        var core = raw.slice(lead.length, raw.length - tail.length);
        if (!core) { return; }
        var out = lipT(core);
        if (out !== core) { node.nodeValue = lead + out + tail; }
    }

    var ATTRS = ["placeholder", "title", "aria-label", "alt"];

    function translateElement(el) {
        if (!el || el.nodeType !== 1) { return; }
        if (el.tagName === "SCRIPT" || el.tagName === "STYLE") { return; }
        if (inSkipZone(el, true)) { return; }
        for (var i = 0; i < ATTRS.length; i++) {
            var name = ATTRS[i];
            var v = el.getAttribute(name);
            if (!v || !CJK.test(v)) { continue; }
            var out = lipT(v);
            if (out !== v) { el.setAttribute(name, out); }
        }
        // 按钮/选项里的可见文字由文本节点负责，这里只管属性
        if (el.childNodes && el.childNodes.length) {
            for (var j = 0; j < el.childNodes.length; j++) {
                var child = el.childNodes[j];
                if (child.nodeType === 3) { translateNode(child); }
                else if (child.nodeType === 1) { translateElement(child); }
            }
        }
    }

    function translateTree(root) {
        if (!root || lang === "zh-CN") { return; }
        var el = root.nodeType === 1 ? root : (root.documentElement || null);
        if (el) { translateElement(el); }
    }

    var applying = false;

    // <head> 里的 title 不在 body 内，DOM 遍历翻不到，单独查一次表
    function applyDocumentTitle() {
        try {
            var t = document.title;
            if (!t) { return; }
            var hit = lookup(t);
            if (hit != null) { document.title = hit; }
        } catch (e) { }
    }

    function applyAll() {
        if (lang === "zh-CN") { return; }
        applying = true;
        try {
            translateTree(document.body || document.documentElement);
            lipApplyLangToChrome();
            applyDocumentTitle();
        } finally {
            applying = false;
        }
    }

    // 后续动态插入的文字（toast、进度、列表重绘）靠这个补
    function watchDynamic() {
        if (lang === "zh-CN" || typeof MutationObserver === "undefined") { return; }
        var observer = new MutationObserver(function (records) {
            if (applying) { return; }
            applying = true;
            try {
                for (var i = 0; i < records.length; i++) {
                    var rec = records[i];
                    if (rec.type === "characterData") {
                        translateNode(rec.target);
                    } else if (rec.type === "attributes") {
                        translateElement(rec.target);
                    } else {
                        for (var j = 0; j < rec.addedNodes.length; j++) {
                            var node = rec.addedNodes[j];
                            if (node.nodeType === 3) { translateNode(node); }
                            else if (node.nodeType === 1) { translateElement(node); }
                        }
                    }
                }
            } finally {
                applying = false;
            }
        });
        observer.observe(document.body || document.documentElement, {
            childList: true,
            subtree: true,
            characterData: true,
            attributes: true,
            attributeFilter: ATTRS
        });
    }

    // ---------------- 语言选择界面 ----------------

    // 语言选择界面：外观全部交给 dialog.css 的 #dialogView_lang 那一套（遮罩、居中面板、
    // 出入动效跟其它弹窗一致），结构写在 index.html 里，这里只管填选项、开关窗和问号说明的说~
    var LANG_LABEL = {
        auto: "跟随系统",
        "zh-CN": "简体中文",
        en: "English",
        ja: "日本語"
    };

    // 弹窗收起定时器：和关闭动效 0.3s 对齐，重复打开时先清掉，免得旧定时器把新弹窗藏了
    var langPickerHideTimer = 0;

    function langPickerEls() {
        return {
            bg: document.getElementById("dialogView_lang_backGround"),
            box: document.getElementById("dialogView_lang"),
            list: document.getElementById("dialogView_lang_list")
        };
    }

    // 把语言选项填进弹窗：当前语言用主题色高亮，点已经选中的语言就只关窗、不重载页面
    function lipRenderLanguageOptions() {
        var els = langPickerEls();
        if (!els.list) { return; }
        els.list.innerHTML = "";
        var pref = readPref();
        var options = ["auto", "zh-CN", "en", "ja"];
        for (var i = 0; i < options.length; i++) {
            (function (code) {
                var row = document.createElement("button");
                row.type = "button";
                row.className = code === pref ? "isCurrent" : "";
                row.setAttribute("aria-pressed", code === pref ? "true" : "false");
                // 「跟随系统」后面挂的是检测结果，拼串走 lipT，不进词表
                row.textContent = code === "auto"
                    ? lipT("跟随系统") + " (" + LANG_LABEL[lang] + ")"
                    : LANG_LABEL[code];
                row.onclick = function () {
                    if (code === pref) { lipHideLanguagePicker(); return; }
                    setLang(code);
                };
                els.list.appendChild(row);
            })(options[i]);
        }
    }

    // 打开语言弹窗：先重置动画再强制回流，连续开关也能把入场动效重新播一遍
    function lipShowLanguagePicker() {
        var els = langPickerEls();
        if (!els.bg || !els.box) { return; }
        if (langPickerHideTimer) {
            clearTimeout(langPickerHideTimer);
            langPickerHideTimer = 0;
        }
        lipRenderLanguageOptions();
        els.bg.style.display = "block";
        els.box.style.display = "flex";
        els.bg.style.animation = "none";
        els.box.style.animation = "none";
        void els.box.offsetWidth;
        els.box.style.animation = "showDialog 0.3s forwards ease";
        els.bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
    }

    // 关闭语言弹窗：播完收起动画再隐藏，和其它弹窗保持一个节奏
    function lipHideLanguagePicker() {
        var els = langPickerEls();
        if (!els.bg || !els.box) { return; }
        if (els.box.style.display === "none" || langPickerHideTimer) { return; }
        els.box.style.animation = "hideDialog 0.3s forwards ease";
        els.bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
        langPickerHideTimer = setTimeout(function () {
            langPickerHideTimer = 0;
            els.bg.style.display = "none";
            els.box.style.display = "none";
            els.bg.style.animation = "";
            els.box.style.animation = "";
        }, 300);
    }

    // 标题旁的圆形问号：语言自动选择的说明统一走通用弹窗，不铺在弹窗界面上
    function lipShowLanguageHelp() {
        if (typeof window.showDialog !== "function") { return; }
        window.showDialog(lipT("界面语言"),
            lipT("第一次打开会按系统语言自动选择：繁体中文用简体中文界面，其它中文用简体中文，日语用日语，其余语言回退英文。\n在这里可以随时手动改；切换语言会重新载入页面。"));
    }

    // 顶栏的语言按钮已经收进设置页了，这里只同步一下 <html lang>，让屏幕阅读器和输入法跟着走~
    function lipApplyLangToChrome() {
        try {
            document.documentElement.setAttribute("lang", lang === "ja" ? "ja" : (lang === "en" ? "en" : "zh-CN"));
        } catch (e) { }
    }

    // 有没保存的编辑内容时，切语言（会整页重载）先确认一下，别把人写了一半的规则弄丢
    function hasUnsavedWork() {
        // 朗读模式：音频导进来、区间改过，整页重载就得重来一遍，先问一句
        try {
            var lip = window.lipState;
            if (lip && (lip.audioBuffer || lip.audioUrl)) { return true; }
        } catch (e) { }
        var mods = [window.zseMutexEditor, window.zseSpriteAdjust, window.zseSpriteManager];
        for (var i = 0; i < mods.length; i++) {
            var m = mods[i];
            if (m && typeof m.hasUnsavedChanges === "function") {
                try { if (m.hasUnsavedChanges()) { return true; } } catch (e) { }
            }
        }
        return false;
    }

    function setLang(pref) {
        if (hasUnsavedWork() && typeof window.showConfirmView === "function") {
            window.showConfirmView(
                lipT("切换语言"),
                lipT("互斥逻辑 / 蓝图 / 立绘调整里还有没保存的修改，切换语言会重新载入页面，这些修改会丢掉。\n确定要切换吗？"),
                function () { applyLang(pref); }
            );
            return;
        }
        applyLang(pref);
    }

    function applyLang(pref) {
        try { localStorage.setItem(STORAGE_KEY, pref); } catch (e) { }
        try {
            var url = location.href.replace(/[?&]lang=[^&]*/, "");
            if (url !== location.href) { location.replace(url); return; }
        } catch (e2) { }
        location.reload();
    }

    // ---------------- 启动 ----------------

    function boot() {
        applyAll();
        watchDynamic();
        lipApplyLangToChrome();
    }

    // 设置页显示当前语言用：偏好可能是 auto，也可能已经是具体语言代码~
    function lipLanguageLabel() {
        var pref = readPref();
        return pref === "auto" ? lipT("跟随系统") : LANG_LABEL[pref];
    }

    window.lipT = lipT;
    window.lipCurrentLang = currentLang;
    window.lipLanguagePref = readPref;
    window.lipLanguageLabel = lipLanguageLabel;
    window.lipSetLanguage = setLang;
    window.lipShowLanguagePicker = lipShowLanguagePicker;
    window.lipHideLanguagePicker = lipHideLanguagePicker;
    window.lipShowLanguageHelp = lipShowLanguageHelp;
    window.lipApplyI18n = applyAll;
    window.lipDetectedLanguage = detect;

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
