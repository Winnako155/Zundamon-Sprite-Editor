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
        for (var i = 0; i < list.length; i++) {
            var code = normalize(list[i]);
            if (code) { return code; }
        }
        return "en"; // 一个都不认识：按需求回退英文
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
        "嘴巴": "Mouth",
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
        "手机端正在迁移 Capacitor，暂时继续使用导出速度较慢的旧方案。\n": "The phone build is moving to Capacitor, so it still uses the slower old export path for now.\n",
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
        "有条件的可以在电脑端体验，导出会快很多。": "If you can, try the desktop build - exporting is much faster there.",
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
        "嘴巴": "口元",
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
        "手机端正在迁移 Capacitor，暂时继续使用导出速度较慢的旧方案。\n": "スマホ版は Capacitor へ移行中なので、当面は書き出しの遅い旧方式を使います。\n",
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
        "有条件的可以在电脑端体验，导出会快很多。": "可能ならPC版で試してください。書き出しがずっと速いです。",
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
        [/^正在保存 (\d+)%$/, "Saving $1%", "保存中 $1%"],
        [/^正在转换数据 (\d+)%$/, "Converting data $1%", "データ変換中 $1%"],
        [/^正在写入 (\d+)%$/, "Writing $1%", "書き込み中 $1%"],
        [/^区间 (\d+)$/, "Section $1", "区間 $1"],
        [/^共 (\d+) 个区间$/, "$1 sections", "全 $1 区間"],
        [/^MP4 导出完成（(\d+) 帧 \/ ([\d.]+) 秒 \/ (\d+x\d+)）$/, "MP4 exported ($1 frames / $2s / $3)", "MP4書き出し完了（$1 フレーム / $2 秒 / $3）"],
        [/^MP4 已生成（(\d+) 帧，用时 ([\d.]+) 秒，约 ([\d.]+)× 实时），正在保存\.\.\.$/, "MP4 ready ($1 frames, $2s, about $3x realtime), saving...", "MP4を作成しました（$1 フレーム、$2 秒、約 $3 倍速）、保存中..."],
        [/^GIF 导出完成（(\d+) 帧 \/ ([\d.]+) 秒 \/ (\d+x\d+)）$/, "GIF exported ($1 frames / $2s / $3)", "GIF書き出し完了（$1 フレーム / $2 秒 / $3）"],
        [/^已删除区间，共剩 (\d+) 个$/, "Section deleted, $1 left", "区間を削除しました（残り $1）"]
    ];

    // ---------------- 查表 ----------------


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
        return ruled != null ? ruled : s;
    }

    var CJK = /[\u4e00-\u9fff]/;

    // 节点文本翻译：只处理含中日韩字符、又不是纯数字/纯符号的短文本
    function translateNode(node) {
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

    function applyAll() {
        if (lang === "zh-CN") { return; }
        applying = true;
        try {
            translateTree(document.body || document.documentElement);
            lipApplyLangToChrome();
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

    var LANG_LABEL = {
        auto: "跟随系统",
        "zh-CN": "简体中文",
        en: "English",
        ja: "日本語"
    };

    // 顶栏按钮只放短标记（中文 / EN / 日）：英文全称塞进顶栏会跟「导出」挤在一起，
    // 完整语言名留给选择面板
    var LANG_SHORT = { "zh-CN": "中文", en: "EN", ja: "日" };

    function langButtonText() {
        var pref = readPref();
        return LANG_SHORT[pref === "auto" ? lang : pref];
    }

    function lipApplyLangToChrome() {
        try {
            document.documentElement.setAttribute("lang", lang === "ja" ? "ja" : (lang === "en" ? "en" : "zh-CN"));
        } catch (e) { }
        var btn = document.getElementById("button_Lang");
        if (btn) { btn.textContent = langButtonText(); }
    }

    function setLang(pref) {
        try { localStorage.setItem(STORAGE_KEY, pref); } catch (e) { }
        try {
            var url = location.href.replace(/[?&]lang=[^&]*/, "");
            if (url !== location.href) { location.replace(url); return; }
        } catch (e2) { }
        location.reload();
    }

    function lipShowLanguagePicker() {
        var old = document.getElementById("lipLangPicker");
        if (old && old.parentNode) { old.parentNode.removeChild(old); }

        var mask = document.createElement("div");
        mask.id = "lipLangPicker";
        mask.style.cssText = "position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:99999;display:flex;align-items:center;justify-content:center;";

        var box = document.createElement("div");
        box.style.cssText = "background:#fff;border-radius:14px;padding:18px 16px 14px;max-width:320px;width:86%;box-shadow:0 8px 30px rgba(0,0,0,.25);font-size:15px;color:#222;";

        var title = document.createElement("div");
        title.textContent = lipT("界面语言");
        title.style.cssText = "font-weight:600;font-size:16px;margin-bottom:10px;";
        box.appendChild(title);

        var hint = document.createElement("div");
        hint.textContent = lipT("第一次打开会按系统语言自动选择；在这里可以随时改回来。");
        hint.style.cssText = "color:#666;font-size:13px;line-height:1.5;margin-bottom:12px;";
        box.appendChild(hint);

        var pref = readPref();
        var options = ["auto", "zh-CN", "en", "ja"];
        for (var i = 0; i < options.length; i++) {
            (function (code) {
                var row = document.createElement("button");
                row.type = "button";
                row.style.cssText = "display:block;width:100%;text-align:left;padding:10px 12px;margin-bottom:8px;border-radius:10px;"
                    + "border:1px solid " + (pref === code ? "#79c04a" : "#ddd") + ";"
                    + "background:" + (pref === code ? "#eef8e6" : "#fafafa") + ";font-size:15px;color:#222;";
                var name = LANG_LABEL[code];
                var suffix = code === "auto" ? "（" + LANG_LABEL[lang] + "）" : "";
                row.textContent = name + suffix;
                row.onclick = function () {
                    if (pref === code) { close(); return; }
                    setLang(code);
                };
                box.appendChild(row);
            })(options[i]);
        }

        var cancel = document.createElement("button");
        cancel.type = "button";
        cancel.textContent = lipT("取消");
        cancel.style.cssText = "display:block;width:100%;padding:10px 12px;border-radius:10px;border:none;background:#f0f0f0;color:#444;font-size:15px;";
        box.appendChild(cancel);

        mask.appendChild(box);
        document.body.appendChild(mask);

        function close() {
            if (mask.parentNode) { mask.parentNode.removeChild(mask); }
        }
        cancel.onclick = close;
        mask.onclick = function (e) { if (e.target === mask) { close(); } };
    }

    // ---------------- 启动 ----------------

    function boot() {
        applyAll();
        watchDynamic();
        lipApplyLangToChrome();
    }

    window.lipT = lipT;
    window.lipCurrentLang = currentLang;
    window.lipSetLanguage = setLang;
    window.lipShowLanguagePicker = lipShowLanguagePicker;
    window.lipApplyI18n = applyAll;
    window.lipDetectedLanguage = detect;

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", boot);
    } else {
        boot();
    }
})();
