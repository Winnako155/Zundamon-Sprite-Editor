// JJ式俊达萌立绘脚本（外部立绘：素材由用户自行导入 PSD，仓库不内置）
// 结构按 ずんだもん立ち絵Ver_1.2.psd 生成：画布 1196 x 2334，26 组 / 243 个图层
// 画师禁止二次配布，因此仓库不内置 PNG 素材，只登记结构、默认选中和联动逻辑；
// 用户自行导入 PSD 后，运行时会把解析出的图层图片按 psdName / 位置贴到下面的图层项上
canvasSizeX = 1196;
canvasSizeY = 2334;
nowActor = "(JJ式)俊达萌";
var painter = "じょぶじゅん。"; // 画师名：显示在立绘介绍界面
document.body.dataset.actor = nowActor;
// 画师主页：niconico 静画（立绘介绍界面里作为链接显示）
var painterHomepage = "https://seiga.nicovideo.jp/user/illust/15756073";
var readMe = `这个画师的画风很可爱所以就支援了的说。
JJ式俊达萌立绘（じょぶじゅん。绘）禁止二次配布
========================================
※本素材禁止二次配布：小工具只提供「自行导入 PSD」的入口，不内置任何素材文件。
本作品は、ずんだもんのフリー立ち絵素材です。
----------------------------------------------------------
注意事項は
商用利用の禁止（印刷して販売したり、データを販売したり…）
二次頒布の禁止
誹謗中傷を目的にした利用の禁止
です。
----------------------------------------------------------

フリー素材なので上記以外（動画利用、アイコン利用、加工、改変...etc）は基本OKです。
コンテンツツリー登録、クレジット表記は...してしてして、でも任意でいいよｂ

その他、利用規約は版権元の下記のURLからサイトをご確認ください。
https://zunko.jp/
東北ずん子officialページ

データに不備やミス、または要望があれば
TwitterのDMかリプで教えてください。

じょぶじゅん。
@JoveJun

画师主页（niconico静画）: https://seiga.nicovideo.jp/user/illust/15756073
----------------------------------------------------------
使用について、psdを開く環境でのみお使いいただけます。`;

// 介绍界面关闭后再补一句提示：decideView.js 在收起介绍界面时读取这个变量并用通用弹窗显示
var introNotice = `JJ绘的图层互斥实在是太难做辣！！！！！
所以我就只简单做了一做互斥，做了个滚木。建议你么关闭自动适配人物图层然后在进行编辑，JJ绘的图层特别特别多。这个假期我弄不完，元旦在补`;

// ============================================================
// 立绘联动逻辑（actorHooks）
// 素材结构来自 PSD；图层名里像「（ポーズ1専用）」这种括号是写联动规则用的说明，
// 显示名里已经去掉了，下面这些规则就是按那些说明写的，可以在「自动适配人物图层」开关里整体关掉
// 1) 身体互斥：双臂（两只手一起）与单只手不能同时用，姿势2 与姿势1 的手臂也不能同时用
// 2) 「专用」图层：括号里写明只给某个姿势用的图层，条件不满足时自动取消勾选
// ============================================================

//按标题取列表：rowList 的 id 就是标题
function zunJJList(title){
    for(var i = 0; i < allRowLists.length; i++){
        var list = allRowLists[i];
        if(list && list.id === title){ return list; }
    }
    return null;
}
//整组取消勾选（切换身体姿势时用）
function zunJJClearLists(titles){
    for(var i = 0; i < titles.length; i++){
        var list = zunJJList(titles[i]);
        if(!list){ continue; }
        for(var j = 0; j < list.items.length; j++){
            list.items[j].isSelected = false;
            list.items[j].style.backgroundColor = "";
            list.items[j].style.color = "";
        }
    }
}
//取消某一项的勾选（专用条件不满足时用）
function zunJJUnpick(item){
    item.isSelected = false;
    item.style.backgroundColor = "";
    item.style.color = "";
}
//所有列表里，名字带这个词的项是否有被选中的
function zunJJHasName(token){
    for(var i = 0; i < allRowLists.length; i++){
        var list = allRowLists[i];
        if(!list || !list.items){ continue; }
        for(var j = 0; j < list.items.length; j++){
            var item = list.items[j];
            if(item.isSelected && String(item.name).indexOf(token) >= 0){ return true; }
        }
    }
    return false;
}
//指定列表里，名字带这个词的项是否有被选中的
function zunJJListHasName(title, token){
    var list = zunJJList(title);
    if(!list){ return false; }
    for(var i = 0; i < list.items.length; i++){
        var item = list.items[i];
        if(item.isSelected && String(item.name).indexOf(token) >= 0){ return true; }
    }
    return false;
}
//指定的几个列表里是否有任意一项被选中
function zunJJAnyListSelected(titles){
    for(var i = 0; i < titles.length; i++){
        var list = zunJJList(titles[i]);
        if(!list){ continue; }
        for(var j = 0; j < list.items.length; j++){
            if(list.items[j].isSelected){ return true; }
        }
    }
    return false;
}
//按 id 找图层项
function zunJJItemById(id){
    for(var i = 0; i < allRowLists.length; i++){
        var list = allRowLists[i];
        if(!list || !list.items){ continue; }
        for(var j = 0; j < list.items.length; j++){
            if(list.items[j].id === id){ return list.items[j]; }
        }
    }
    return null;
}

//PSD 括号里写明「专用」的图层：条件不满足就自动取消勾选
//need          任意列表里名字带这些词的项被选中即可
//needList      只在指定列表里找（例如「右手姿势」里的点赞）
//needListAny   这些列表里有任意一项被选中即可
var zunJJNeeds = [
    { id: "action_bang_leave_only", need: ["交给我"], label: "交给我" },
    { id: "action_grit_guts_only", need: ["加油手势"], label: "加油手势" },
    { id: "action_grit_right_up", needList: "右手姿势", need: ["点赞"], label: "右手点赞" },
    { id: "action_grit_left_up", needList: "左手姿势", need: ["点赞"], label: "左手点赞" },
    { id: "action_shiver_pose2_only", need: ["姿势2"], needListAny: ["姿势2"], label: "姿势2" },
    { id: "collar_plus_leash_pose1", need: ["姿势1"], label: "姿势1" },
    { id: "collar_plus_leash_pose2", need: ["姿势2"], needListAny: ["姿势2"], label: "姿势2" },
    { id: "cheek_blush_bangs_normal_only", needList: "前发", need: ["通常"], label: "通常前发" },
    { id: "sick_shadow_plus_bangs_normal_only", needList: "前发", need: ["通常"], label: "通常前发" },
    { id: "sick_shadow_plus_bangs_sidepart_only", needList: "前发", need: ["三七分"], label: "三七分刘海" },
    { id: "sick_shadow_plus_bangs_blunt_only", needList: "前发", need: ["齐刘海"], label: "齐刘海" },
    { id: "sick_shadow_plus_bangs_forehead_only", needList: "前发", need: ["露额"], label: "露额头" },
    { id: "pale_plus_bangs_normal_only", needList: "前发", need: ["通常"], label: "通常前发" },
    { id: "pale_plus_bangs_sidepart_only", needList: "前发", need: ["三七分"], label: "三七分刘海" },
    { id: "pale_plus_bangs_blunt_only", needList: "前发", need: ["齐刘海"], label: "齐刘海" },
    { id: "pale_plus_bangs_forehead_only", needList: "前发", need: ["露额"], label: "露额头" }
];

//判断一条专用规则的当前条件是否满足
function zunJJNeedOk(rule){
    if(rule.needListAny && zunJJAnyListSelected(rule.needListAny)){ return true; }
    if(!rule.need){ return false; }
    for(var k = 0; k < rule.need.length; k++){
        if(rule.needList){
            if(zunJJListHasName(rule.needList, rule.need[k])){ return true; }
        }
        else if(zunJJHasName(rule.need[k])){ return true; }
    }
    return false;
}

//遍历所有专用关系：条件不满足的项直接取消勾选；刚点的那项补一句提示
function zunJJCheckNeeds(clicked){
    for(var i = 0; i < zunJJNeeds.length; i++){
        var rule = zunJJNeeds[i];
        var item = zunJJItemById(rule.id);
        if(!item || !item.isSelected){ continue; }
        if(zunJJNeedOk(rule)){ continue; }
        zunJJUnpick(item);
        if(clicked && clicked === item && typeof tip === "function"){
            tip("「" + item.name + "」需要先选择「" + rule.label + "」");
        }
    }
}

function zunJJHook(clickItem){
    //这次点的是哪一组；应用预设码时没有列表信息，就只做专用条件检查
    var list = (clickItem && clickItem.addTarget) ? clickItem.addTarget : null;
    var title = (list && list.id) ? list.id : "";

    //----- 1) 身体互斥 -----
    if(title === "双臂姿势"){
        zunJJClearLists(["左手姿势", "右手姿势"]);
    }
    else if(title === "左手姿势" || title === "右手姿势"){
        zunJJClearLists(["双臂姿势"]);
    }
    else if(title === "姿势2"){
        zunJJClearLists(["双臂姿势", "左手姿势", "右手姿势"]);
    }
    //姿势1 的手臂与姿势2 的道具不共用，切换时互相收起
    if(title === "双臂姿势" || title === "左手姿势" || title === "右手姿势"){
        zunJJClearLists(["姿势2道具"]);
    }
    else if(title === "姿势2" || title === "姿势2道具"){
        zunJJClearLists(["双臂道具", "右手道具"]);
    }

    //----- 2) 「专用」图层的前置条件 -----
    zunJJCheckNeeds(clickItem);
}
actorHooks[nowActor] = zunJJHook;

//把 PSD 里默认可见的图层设为初始勾选：直接置 isSelected，最后统一 render 一次
function zunJJApplyDefaultPicks(ids){
    for(var i = 0; i < allRowLists.length; i++){
        var items = allRowLists[i].items;
        for(var j = 0; j < items.length; j++){
            var item = items[j];
            if(ids.indexOf(item.id) < 0){ continue; }
            item.isSelected = true;
            item.style.setProperty("background-color", "var(--color-primary)");
            item.style.color = "#fff";
        }
    }
    render();
}



rowList_init("动作特效", true, [
    {
        img: "res/no-image.png",
        name: "蒸汽",
        id: "action_steam",
        psdName: "ずんだもん/アクション/湯気",
        x: 400, y: 173, width: 430, height: 488
    },
    {
        img: "res/no-image.png",
        name: "过呼吸与吐息",
        id: "action_hyperventilate_breath",
        psdName: "ずんだもん/アクション/過呼吸、吐息",
        x: 387, y: 851, width: 334, height: 78
    },
    {
        img: "res/no-image.png",
        name: "一惊",
        id: "action_flinch",
        psdName: "ずんだもん/アクション/ビクッ",
        x: 238, y: 453, width: 170, height: 235
    },
    {
        img: "res/no-image.png",
        name: "啪！",
        id: "action_bang_leave_only",
        psdName: "ずんだもん/アクション/バンッ（任せて専用）",
        x: 477, y: 1012, width: 64, height: 71
    },
    {
        img: "res/no-image.png",
        name: "嗯！",
        id: "action_grit_guts_only",
        psdName: "ずんだもん/アクション/ぐッ（ガッツポーズ専用）",
        x: 342, y: 890, width: 65, height: 75
    },
    {
        img: "res/no-image.png",
        name: "嗯嗯",
        id: "action_grit_right_up",
        psdName: "ずんだもん/アクション/ぐッぐッ（右👍専用）",
        x: 271, y: 887, width: 65, height: 75
    },
    {
        img: "res/no-image.png",
        name: "嗯嗯（2）",
        id: "action_grit_left_up",
        psdName: "ずんだもん/アクション/ぐッぐッ（左👍専用）",
        x: 625, y: 913, width: 64, height: 71
    },
    {
        img: "res/no-image.png",
        name: "发抖",
        id: "action_shiver_pose2_only",
        psdName: "ずんだもん/アクション/ぶるぶる（ポーズ2漏れそう専用）",
        x: 418, y: 886, width: 403, height: 400
    },
    {
        img: "res/no-image.png",
        name: "哇哈哈",
        id: "action_laugh",
        psdName: "ずんだもん/アクション/きゃはは",
        x: 252, y: 627, width: 98, height: 168
    },
    {
        img: "res/no-image.png",
        name: "问号",
        id: "action_question_mark",
        psdName: "ずんだもん/アクション/？",
        x: 785, y: 406, width: 105, height: 180
    },
    {
        img: "res/no-image.png",
        name: "感叹号",
        id: "action_exclamation",
        psdName: "ずんだもん/アクション/！",
        x: 689, y: 377, width: 89, height: 189
    },
    {
        img: "res/no-image.png",
        name: "感叹问号",
        id: "action_exclamation_question",
        psdName: "ずんだもん/アクション/！？",
        x: 689, y: 377, width: 201, height: 209
    },
    {
        img: "res/no-image.png",
        name: "眨眼星",
        id: "action_wink_star",
        psdName: "ずんだもん/アクション/ウインク星",
        x: 704, y: 751, width: 81, height: 46
    },
    {
        img: "res/no-image.png",
        name: "察觉",
        id: "action_notice",
        psdName: "ずんだもん/アクション/気付き",
        x: 278, y: 651, width: 102, height: 195
    },
    {
        img: "res/no-image.png",
        name: "烦躁",
        id: "action_annoyed",
        psdName: "ずんだもん/アクション/イラッ",
        x: 686, y: 559, width: 120, height: 115
    },
    {
        img: "res/no-image.png",
        name: "叹气",
        id: "action_sigh",
        psdName: "ずんだもん/アクション/ため息",
        x: 472, y: 893, width: 56, height: 56
    },
    {
        img: "res/no-image.png",
        name: "闪亮",
        id: "action_sparkle",
        psdName: "ずんだもん/アクション/きらきら",
        x: 305, y: 705, width: 97, height: 104
    },
    {
        img: "res/no-image.png",
        name: "战栗",
        id: "action_shiver_chill",
        psdName: "ずんだもん/アクション/ぞくぞく",
        x: 434, y: 845, width: 390, height: 129
    },
    {
        img: "res/no-image.png",
        name: "叮（灵光）",
        id: "action_ding",
        psdName: "ずんだもん/アクション/ぴこーん",
        x: 727, y: 348, width: 146, height: 183
    },
    {
        img: "res/no-image.png",
        name: "郁闷",
        id: "action_moody",
        psdName: "ずんだもん/アクション/もやもや",
        x: 718, y: 453, width: 110, height: 163
    },
    {
        img: "res/no-image.png",
        name: "睡眠",
        id: "action_sleep_zzz",
        psdName: "ずんだもん/アクション/ｚｚZ",
        x: 701, y: 584, width: 111, height: 201
    },
    {
        img: "res/no-image.png",
        name: "阴郁",
        id: "action_gloomy",
        psdName: "ずんだもん/アクション/どよん",
        x: 525, y: 517, width: 343, height: 315
    }
]);

rowList_init("双臂姿势", false, [
    {
        img: "res/no-image.png",
        name: "游戏机横握·本体",
        id: "both_arms_body",
        psdName: "ずんだもん/腕/ポーズ1/両腕/*ゲームP/本体",
        x: 354, y: 943, width: 424, height: 282
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·本体",
        id: "both_arms_body_2",
        psdName: "ずんだもん/腕/ポーズ1/両腕/*ゲームS/本体",
        x: 348, y: 939, width: 439, height: 286
    },
    {
        img: "res/no-image.png",
        name: "抱臂·本体",
        id: "both_arms_body_3",
        psdName: "ずんだもん/腕/ポーズ1/両腕/*腕組/本体",
        x: 400, y: 941, width: 367, height: 275
    },
    {
        img: "res/no-image.png",
        name: "哭丧脸·本体",
        id: "both_arms_body_4",
        psdName: "ずんだもん/腕/ポーズ1/両腕/*泣きべそ/本体",
        x: 303, y: 804, width: 483, height: 317
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·本体",
        id: "both_arms_body_5",
        psdName: "ずんだもん/腕/ポーズ1/両腕/*おねだり+α/本体",
        x: 393, y: 906, width: 370, height: 296
    }
]);

rowList_init("双臂道具", true, [
    {
        img: "res/no-image.png",
        name: "撒娇用项圈",
        id: "both_arms_beg_collar",
        psdName: "ずんだもん/腕/ポーズ1/両腕/*おねだり+α/おねだり用首輪",
        x: 395, y: 881, width: 276, height: 341
    }
]);

rowList_init("左手姿势", false, [
    {
        img: "res/no-image.png",
        name: "单指左指·本体",
        id: "left_body",
        psdName: "ずんだもん/腕/ポーズ1/左/*☚/本体",
        x: 477, y: 941, width: 291, height: 278
    },
    {
        img: "res/no-image.png",
        name: "点赞·本体",
        id: "left_body_2",
        psdName: "ずんだもん/腕/ポーズ1/左/*👍/本体",
        x: 542, y: 941, width: 225, height: 278
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "left_body_3",
        psdName: "ずんだもん/腕/ポーズ1/左/*偉そう/本体",
        x: 650, y: 938, width: 208, height: 402
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·本体",
        id: "left_body_4",
        psdName: "ずんだもん/腕/ポーズ1/左/*金だよ金/本体",
        x: 469, y: 943, width: 309, height: 282
    },
    {
        img: "res/no-image.png",
        name: "交给我·本体",
        id: "left_body_5",
        psdName: "ずんだもん/腕/ポーズ1/左/*任せて/本体",
        x: 511, y: 943, width: 267, height: 282
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "left_body_6",
        psdName: "ずんだもん/腕/ポーズ1/左/*だらん/本体",
        x: 657, y: 941, width: 110, height: 584
    },
    {
        img: "res/no-image.png",
        name: "指向左边？·本体",
        id: "left_body_7",
        psdName: "ずんだもん/腕/ポーズ1/左/*👈？/本体",
        x: 495, y: 870, width: 272, height: 316
    },
    {
        img: "res/no-image.png",
        name: "万岁·本体",
        id: "left_body_8",
        psdName: "ずんだもん/腕/ポーズ1/左/*万歳/本体",
        x: 666, y: 496, width: 318, height: 567
    },
    {
        img: "res/no-image.png",
        name: "剪刀手·本体",
        id: "left_body_9",
        psdName: "ずんだもん/腕/ポーズ1/左/*ピース/本体",
        x: 579, y: 832, width: 184, height: 339
    }
]);

rowList_init("右手姿势", false, [
    {
        img: "res/no-image.png",
        name: "单指左指·本体",
        id: "right_body",
        psdName: "ずんだもん/腕/ポーズ1/右/*☚/本体",
        x: 230, y: 952, width: 282, height: 249
    },
    {
        img: "res/no-image.png",
        name: "点赞·本体",
        id: "right_body_2",
        psdName: "ずんだもん/腕/ポーズ1/右/*👍/本体",
        x: 307, y: 933, width: 205, height: 268
    },
    {
        img: "res/no-image.png",
        name: "挑衅·本体",
        id: "right_body_3",
        psdName: "ずんだもん/腕/ポーズ1/右/*煽り/本体",
        x: 393, y: 853, width: 140, height: 348
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "right_body_4",
        psdName: "ずんだもん/腕/ポーズ1/右/*偉そう/本体",
        x: 364, y: 952, width: 314, height: 363
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·本体",
        id: "right_body_5",
        psdName: "ずんだもん/腕/ポーズ1/右/*ガッツポーズ+α/本体",
        x: 342, y: 942, width: 170, height: 259
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "right_body_6",
        psdName: "ずんだもん/腕/ポーズ1/右/*だらん/本体",
        x: 411, y: 947, width: 112, height: 332
    },
    {
        img: "res/no-image.png",
        name: "OK手势·本体",
        id: "right_body_7",
        psdName: "ずんだもん/腕/ポーズ1/右/*OK/本体",
        x: 269, y: 893, width: 243, height: 308
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·本体",
        id: "right_body_8",
        psdName: "ずんだもん/腕/ポーズ1/右/*飲み物食べ物+α/本体",
        x: 336, y: 922, width: 181, height: 280
    },
    {
        img: "res/no-image.png",
        name: "挑拨·本体",
        id: "right_body_9",
        psdName: "ずんだもん/腕/ポーズ1/右/*挑発/本体",
        x: 387, y: 902, width: 309, height: 260
    },
    {
        img: "res/no-image.png",
        name: "万岁·本体",
        id: "right_body_10",
        psdName: "ずんだもん/腕/ポーズ1/右/*万歳/本体",
        x: 166, y: 504, width: 384, height: 535
    },
    {
        img: "res/no-image.png",
        name: "剪刀手·本体",
        id: "right_body_11",
        psdName: "ずんだもん/腕/ポーズ1/右/*ピース/本体",
        x: 377, y: 835, width: 163, height: 288
    }
]);

rowList_init("右手道具", true, [
    {
        img: "res/no-image.png",
        name: "冰棒棍",
        id: "right_ice_pop",
        psdName: "ずんだもん/腕/ポーズ1/右/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 352, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "right_kiritanpo",
        psdName: "ずんだもん/腕/ポーズ1/右/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 337, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "糖果",
        id: "right_candy",
        psdName: "ずんだもん/腕/ポーズ1/右/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 337, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "right_microphone",
        psdName: "ずんだもん/腕/ポーズ1/右/*ガッツポーズ+α/アイテム/*マイク",
        x: 341, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "能量饮料",
        id: "right_energy_drink",
        psdName: "ずんだもん/腕/ポーズ1/右/*飲み物食べ物+α/アイテム/*エナジードリンク",
        x: 319, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "黑色物质",
        id: "right_dark_substance",
        psdName: "ずんだもん/腕/ポーズ1/右/*飲み物食べ物+α/アイテム/*黒い何か",
        x: 330, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "豆沙饼",
        id: "right_zunda_mochi",
        psdName: "ずんだもん/腕/ポーズ1/右/*飲み物食べ物+α/アイテム/*ずんだもち",
        x: 343, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "牛奶",
        id: "right_milk",
        psdName: "ずんだもん/腕/ポーズ1/右/*飲み物食べ物+α/アイテム/*牛乳",
        x: 317, y: 891, width: 163, height: 171
    }
]);

rowList_init("姿势2", false, [
    {
        img: "res/no-image.png",
        name: "憋不住·本体",
        id: "pose2_body",
        psdName: "ずんだもん/腕/ポーズ2/*漏れそう/本体",
        x: 435, y: 892, width: 348, height: 557
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·本体",
        id: "pose2_body_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/本体",
        x: 447, y: 890, width: 339, height: 277
    },
    {
        img: "res/no-image.png",
        name: "肚子疼",
        id: "pose2_stomach_ache",
        psdName: "ずんだもん/腕/ポーズ2/*おなかを抑える+α/*おなか痛い",
        x: 446, y: 894, width: 332, height: 330
    },
    {
        img: "res/no-image.png",
        name: "想吐+道具·本体",
        id: "pose2_body_3",
        psdName: "ずんだもん/腕/ポーズ2/*吐きそう+α/本体",
        x: 447, y: 852, width: 339, height: 315
    },
    {
        img: "res/no-image.png",
        name: "双手剪刀手·本体",
        id: "pose2_body_4",
        psdName: "ずんだもん/腕/ポーズ2/*ダブルピース/本体",
        x: 377, y: 832, width: 424, height: 291
    },
    {
        img: "res/no-image.png",
        name: "指向左边？·本体",
        id: "pose2_body_5",
        psdName: "ずんだもん/腕/ポーズ2/*👈？/本体",
        x: 442, y: 867, width: 343, height: 422
    },
    {
        img: "res/no-image.png",
        name: "哭丧脸·本体",
        id: "pose2_body_6",
        psdName: "ずんだもん/腕/ポーズ2/*泣きべそ/本体",
        x: 320, y: 804, width: 479, height: 317
    }
]);

rowList_init("姿势2道具", true, [
    {
        img: "res/no-image.png",
        name: "炸弹项圈",
        id: "pose2_bomb_collar",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/爆弾首輪",
        x: 561, y: 878, width: 113, height: 98
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字9",
        id: "pose2_digit_9",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/9",
        x: 583, y: 959, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字8",
        id: "pose2_digit_8",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/8",
        x: 583, y: 959, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字7",
        id: "pose2_digit_7",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/7",
        x: 584, y: 959, width: 16, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字6",
        id: "pose2_digit_6",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/6",
        x: 583, y: 959, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字5",
        id: "pose2_digit_5",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/5",
        x: 583, y: 959, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·四",
        id: "pose2_four",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/4",
        x: 583, y: 960, width: 17, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字3",
        id: "pose2_digit_3",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/3",
        x: 584, y: 959, width: 16, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字2",
        id: "pose2_digit_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/2",
        x: 584, y: 959, width: 15, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字1",
        id: "pose2_digit_1",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/1",
        x: 593, y: 961, width: 7, height: 13
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·个位·数字0",
        id: "pose2_digit_0",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/1の桁/0",
        x: 583, y: 959, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字9",
        id: "pose2_digit_9_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/9",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字8",
        id: "pose2_digit_8_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/8",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字7",
        id: "pose2_digit_7_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/7",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字6",
        id: "pose2_digit_6_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/6",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字5",
        id: "pose2_digit_5_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/5",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·四",
        id: "pose2_four_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/4",
        x: 569, y: 960, width: 16, height: 13
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字3",
        id: "pose2_digit_3_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/3",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字2",
        id: "pose2_digit_2_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/2",
        x: 569, y: 959, width: 15, height: 14
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字1",
        id: "pose2_digit_1_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/1",
        x: 577, y: 960, width: 8, height: 13
    },
    {
        img: "res/no-image.png",
        name: "难受+道具·道具·炸弹项圈+配件·计数器·十位·数字0",
        id: "pose2_digit_0_2",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/爆弾首輪+α/カウンター/10の桁/0",
        x: 569, y: 959, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "项圈",
        id: "pose2_collar",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/首輪+α/首輪",
        x: 557, y: 877, width: 112, height: 99
    },
    {
        img: "res/no-image.png",
        name: "牵引绳",
        id: "pose2_leash",
        psdName: "ずんだもん/腕/ポーズ2/*苦しい+α/アイテム/首輪+α/リード",
        x: 652, y: 881, width: 120, height: 40
    },
    {
        img: "res/no-image.png",
        name: "还能撑",
        id: "pose2_still_ok",
        psdName: "ずんだもん/腕/ポーズ2/*おなかを抑える+α/*まだ大丈夫",
        x: 287, y: 880, width: 490, height: 344
    },
    {
        img: "res/no-image.png",
        name: "不行不行不行",
        id: "pose2_no_no_no",
        psdName: "ずんだもん/腕/ポーズ2/*おなかを抑える+α/*むりむりむり",
        x: 264, y: 856, width: 514, height: 368
    },
    {
        img: "res/no-image.png",
        name: "呕吐",
        id: "pose2_vomit_big",
        psdName: "ずんだもん/腕/ポーズ2/*おなかを抑える+α/げええええええ",
        x: 463, y: 823, width: 200, height: 651
    },
    {
        img: "res/no-image.png",
        name: "吐一点",
        id: "pose2_slight_vomit",
        psdName: "ずんだもん/腕/ポーズ2/*吐きそう+α/ちょいゲロ",
        x: 538, y: 866, width: 49, height: 79
    }
]);

rowList_init("脸部饰品", true, [
    {
        img: "res/no-image.png",
        name: "口罩",
        id: "face_accessory_mask",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*マスク",
        x: 430, y: 806, width: 250, height: 98
    },
    {
        img: "res/no-image.png",
        name: "胡子",
        id: "face_accessory_mustache",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*髭",
        x: 477, y: 819, width: 156, height: 61
    },
    {
        img: "res/no-image.png",
        name: "阿拉蕾眼镜",
        id: "face_accessory_arale_glasses",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*アラレちゃんメガネ",
        x: 400, y: 756, width: 281, height: 106
    },
    {
        img: "res/no-image.png",
        name: "鼻子眼镜",
        id: "face_accessory_nose_glasses",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*鼻メガネ",
        x: 400, y: 756, width: 281, height: 124
    },
    {
        img: "res/no-image.png",
        name: "派对眼镜",
        id: "face_accessory_party_glasses",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*パリピメガネ",
        x: 409, y: 739, width: 277, height: 112
    },
    {
        img: "res/no-image.png",
        name: "墨镜",
        id: "face_accessory_sunglasses",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*サングラス",
        x: 401, y: 738, width: 306, height: 103
    },
    {
        img: "res/no-image.png",
        name: "可疑套装",
        id: "face_accessory_suspicious_set",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*不審者セット",
        x: 400, y: 738, width: 306, height: 166
    },
    {
        img: "res/no-image.png",
        name: "生剥鬼面具",
        id: "face_accessory_namahage",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*なまはげ",
        x: 334, y: 503, width: 469, height: 428
    }
]);

rowList_init("炸弹项圈+配件", true, [
    {
        img: "res/no-image.png",
        name: "本体",
        id: "bomb_collar_plus_body",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/本体",
        x: 567, y: 879, width: 106, height: 82
    }
]);

rowList_init("计数器·十位", false, [
    {
        img: "res/no-image.png",
        name: "数字9",
        id: "digit_tens_digit_9",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/9",
        x: 576, y: 944, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字8",
        id: "digit_tens_digit_8",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/8",
        x: 576, y: 944, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字7",
        id: "digit_tens_digit_7",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/7",
        x: 576, y: 944, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字6",
        id: "digit_tens_digit_6",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/6",
        x: 576, y: 944, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字5",
        id: "digit_tens_digit_5",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/5",
        x: 576, y: 944, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "四",
        id: "digit_tens_four",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/4",
        x: 576, y: 945, width: 16, height: 13
    },
    {
        img: "res/no-image.png",
        name: "数字3",
        id: "digit_tens_digit_3",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/3",
        x: 576, y: 944, width: 16, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字2",
        id: "digit_tens_digit_2",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/2",
        x: 576, y: 944, width: 15, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字1",
        id: "digit_tens_digit_1",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/1",
        x: 584, y: 945, width: 8, height: 13
    },
    {
        img: "res/no-image.png",
        name: "数字0",
        id: "digit_tens_digit_0",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/10の桁/0",
        x: 576, y: 944, width: 16, height: 14
    }
]);

rowList_init("计数器·个位", false, [
    {
        img: "res/no-image.png",
        name: "数字9",
        id: "digit_ones_digit_9",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/9",
        x: 590, y: 944, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "数字8",
        id: "digit_ones_digit_8",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/8",
        x: 590, y: 944, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "数字7",
        id: "digit_ones_digit_7",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/7",
        x: 591, y: 944, width: 16, height: 15
    },
    {
        img: "res/no-image.png",
        name: "数字6",
        id: "digit_ones_digit_6",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/6",
        x: 590, y: 944, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "数字5",
        id: "digit_ones_digit_5",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/5",
        x: 590, y: 944, width: 17, height: 15
    },
    {
        img: "res/no-image.png",
        name: "四",
        id: "digit_ones_four",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/4",
        x: 590, y: 945, width: 17, height: 14
    },
    {
        img: "res/no-image.png",
        name: "数字3",
        id: "digit_ones_digit_3",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/3",
        x: 591, y: 944, width: 16, height: 15
    },
    {
        img: "res/no-image.png",
        name: "数字2",
        id: "digit_ones_digit_2",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/2",
        x: 591, y: 944, width: 15, height: 15
    },
    {
        img: "res/no-image.png",
        name: "数字1",
        id: "digit_ones_digit_1",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/1",
        x: 600, y: 946, width: 7, height: 13
    },
    {
        img: "res/no-image.png",
        name: "数字0",
        id: "digit_ones_digit_0",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*爆弾首輪+α/カウンター/1の桁/0",
        x: 590, y: 944, width: 17, height: 15
    }
]);

rowList_init("项圈+配件", true, [
    {
        img: "res/no-image.png",
        name: "本体",
        id: "collar_plus_body",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*首輪+α/本体",
        x: 566, y: 881, width: 105, height: 80
    },
    {
        img: "res/no-image.png",
        name: "牵引绳",
        id: "collar_plus_leash_pose1",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*首輪+α/リード（ポーズ1専用）",
        x: 637, y: 908, width: 106, height: 39
    },
    {
        img: "res/no-image.png",
        name: "牵引绳（2）",
        id: "collar_plus_leash_pose2",
        psdName: "ずんだもん/顔/顔周りアクセサリ/*首輪+α/リード（ポーズ2専用）",
        x: 634, y: 880, width: 114, height: 58
    }
]);

rowList_init("表情辅助", true, [
    {
        img: "res/no-image.png",
        name: "大哭",
        id: "expression_helper_wailing",
        psdName: "ずんだもん/顔/*表情　/表情補助/号泣",
        x: 461, y: 811, width: 198, height: 86
    },
    {
        img: "res/no-image.png",
        name: "泪",
        id: "expression_helper_tears_generic",
        psdName: "ずんだもん/顔/*表情　/表情補助/涙（だいたいこれでいける）",
        x: 418, y: 811, width: 283, height: 45
    },
    {
        img: "res/no-image.png",
        name: "泪（平静、生气、横线）",
        id: "expression_helper_tears_calm_angry",
        psdName: "ずんだもん/顔/*表情　/表情補助/涙（穏やか、怒り、--）",
        x: 410, y: 796, width: 295, height: 44
    },
    {
        img: "res/no-image.png",
        name: "泪（喵、尼可）",
        id: "expression_helper_tears_nyaa_niko",
        psdName: "ずんだもん/顔/*表情　/表情補助/涙（にゃー、ニコ）",
        x: 399, y: 781, width: 307, height: 50
    },
    {
        img: "res/no-image.png",
        name: "泪（呆滞、白眼、螺旋）",
        id: "expression_helper_tears_blank_white_spiral",
        psdName: "ずんだもん/顔/*表情　/表情補助/涙（あほ面、白目、ぐるぐる）",
        x: 428, y: 815, width: 261, height: 46
    },
    {
        img: "res/no-image.png",
        name: "怀疑",
        id: "expression_helper_suspicion",
        psdName: "ずんだもん/顔/*表情　/表情補助/疑い",
        x: 485, y: 739, width: 129, height: 99
    },
    {
        img: "res/no-image.png",
        name: "汗（下巴）",
        id: "expression_helper_sweat_chin",
        psdName: "ずんだもん/顔/*表情　/表情補助/汗（顎）",
        x: 549, y: 907, width: 30, height: 19
    },
    {
        img: "res/no-image.png",
        name: "汗（额头）",
        id: "expression_helper_sweat_forehead",
        psdName: "ずんだもん/顔/*表情　/表情補助/汗（額）",
        x: 439, y: 698, width: 16, height: 24
    },
    {
        img: "res/no-image.png",
        name: "汗（脸颊）",
        id: "expression_helper_sweat_cheek",
        psdName: "ずんだもん/顔/*表情　/表情補助/汗（頬）",
        x: 631, y: 839, width: 16, height: 25
    }
]);

rowList_init("病态阴影+差分", false, [
    {
        img: "res/no-image.png",
        name: "通常前发",
        id: "sick_shadow_plus_bangs_normal_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/病み影+α/*前髪「通常」専用",
        x: 299, y: 599, width: 406, height: 244
    },
    {
        img: "res/no-image.png",
        name: "三七分",
        id: "sick_shadow_plus_bangs_sidepart_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/病み影+α/*前髪「七三分け」専用",
        x: 299, y: 616, width: 383, height: 227
    },
    {
        img: "res/no-image.png",
        name: "齐刘海",
        id: "sick_shadow_plus_bangs_blunt_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/病み影+α/*前髪「パッツン」専用",
        x: 299, y: 644, width: 437, height: 208
    },
    {
        img: "res/no-image.png",
        name: "露额",
        id: "sick_shadow_plus_bangs_forehead_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/病み影+α/*前髪「おでこ」専用",
        x: 299, y: 584, width: 385, height: 259
    }
]);

rowList_init("脸色发青+差分", false, [
    {
        img: "res/no-image.png",
        name: "通常前发",
        id: "pale_plus_bangs_normal_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/青ざめ+α/*前髪「通常」専用",
        x: 298, y: 599, width: 406, height: 244
    },
    {
        img: "res/no-image.png",
        name: "三七分",
        id: "pale_plus_bangs_sidepart_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/青ざめ+α/*前髪「七三分け」専用",
        x: 298, y: 616, width: 383, height: 227
    },
    {
        img: "res/no-image.png",
        name: "齐刘海",
        id: "pale_plus_bangs_blunt_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/青ざめ+α/*前髪「パッツン」専用",
        x: 298, y: 644, width: 437, height: 208
    },
    {
        img: "res/no-image.png",
        name: "露额",
        id: "pale_plus_bangs_forehead_only",
        psdName: "ずんだもん/顔/*表情　/表情補助/青ざめ+α/*前髪「おでこ」専用",
        x: 298, y: 584, width: 385, height: 259
    }
]);

rowList_init("眉毛", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "eyebrows_normal",
        psdName: "ずんだもん/顔/*表情　/眉/*通常",
        x: 440, y: 692, width: 214, height: 19
    },
    {
        img: "res/no-image.png",
        name: "通常眉（高）",
        id: "eyebrows_normal_high",
        psdName: "ずんだもん/顔/*表情　/眉/*通常高",
        x: 446, y: 645, width: 202, height: 28
    },
    {
        img: "res/no-image.png",
        name: "缓八字眉",
        id: "eyebrows_soft_hachi",
        psdName: "ずんだもん/顔/*表情　/眉/*緩やか八",
        x: 432, y: 676, width: 231, height: 17
    },
    {
        img: "res/no-image.png",
        name: "横线",
        id: "eyebrows_line",
        psdName: "ずんだもん/顔/*表情　/眉/*--",
        x: 428, y: 683, width: 240, height: 9
    },
    {
        img: "res/no-image.png",
        name: "倒八字眉（低）",
        id: "eyebrows_reverse_hachi_low",
        psdName: "ずんだもん/顔/*表情　/眉/*逆八低",
        x: 444, y: 691, width: 194, height: 27
    },
    {
        img: "res/no-image.png",
        name: "倒八字眉",
        id: "eyebrows_reverse_hachi",
        psdName: "ずんだもん/顔/*表情　/眉/*逆八",
        x: 427, y: 653, width: 243, height: 38
    },
    {
        img: "res/no-image.png",
        name: "锐利眉",
        id: "eyebrows_sharp_brow",
        psdName: "ずんだもん/顔/*表情　/眉/*キリ",
        x: 440, y: 657, width: 202, height: 41
    },
    {
        img: "res/no-image.png",
        name: "波浪眉",
        id: "eyebrows_wavy_brow",
        psdName: "ずんだもん/顔/*表情　/眉/*波",
        x: 441, y: 689, width: 210, height: 18
    },
    {
        img: "res/no-image.png",
        name: "困扰眉（弯）",
        id: "eyebrows_troubled_brow_curve",
        psdName: "ずんだもん/顔/*表情　/眉/*困り眉カーブ",
        x: 454, y: 684, width: 192, height: 20
    },
    {
        img: "res/no-image.png",
        name: "困扰眉（直）",
        id: "eyebrows_troubled_brow_straight",
        psdName: "ずんだもん/顔/*表情　/眉/*困り眉ストレート",
        x: 428, y: 689, width: 235, height: 22
    }
]);

rowList_init("眼睛", false, [
    {
        img: "res/no-image.png",
        name: "同心圆眼",
        id: "eyes_target_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*◎◎",
        x: 421, y: 750, width: 260, height: 93
    },
    {
        img: "res/no-image.png",
        name: "圆圈眼",
        id: "eyes_circle_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*○○",
        x: 453, y: 767, width: 200, height: 53
    },
    {
        img: "res/no-image.png",
        name: "其他·白眼",
        id: "eyes_white_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*白目",
        x: 419, y: 748, width: 268, height: 90
    },
    {
        img: "res/no-image.png",
        name: "呆滞脸",
        id: "eyes_blank_face",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*あほ面",
        x: 441, y: 735, width: 214, height: 101
    },
    {
        img: "res/no-image.png",
        name: "两条海苔（眯眼）",
        id: "eyes_nori_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*海苔二枚",
        x: 457, y: 742, width: 182, height: 82
    },
    {
        img: "res/no-image.png",
        name: "螺旋眼",
        id: "eyes_spiral_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*ぐるぐる",
        x: 430, y: 758, width: 234, height: 76
    },
    {
        img: "res/no-image.png",
        name: "生气眼",
        id: "eyes_angry_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*怒り",
        x: 424, y: 763, width: 252, height: 73
    },
    {
        img: "res/no-image.png",
        name: "闪光眼",
        id: "eyes_glowing_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*その他/*ピカー",
        x: 422, y: 623, width: 259, height: 219
    },
    {
        img: "res/no-image.png",
        name: "平静闭眼",
        id: "eyes_calm_closed",
        psdName: "ずんだもん/顔/*表情　/目/*閉じ系/*穏やか",
        x: 427, y: 785, width: 259, height: 47
    },
    {
        img: "res/no-image.png",
        name: "＞＜眼",
        id: "eyes_angle_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*閉じ系/*＞＜",
        x: 425, y: 752, width: 252, height: 80
    },
    {
        img: "res/no-image.png",
        name: "尼可（笑）",
        id: "eyes_mouth_niko",
        psdName: "ずんだもん/顔/*表情　/目/*閉じ系/*ニコ",
        x: 434, y: 770, width: 247, height: 63
    },
    {
        img: "res/no-image.png",
        name: "笑眼",
        id: "eyes_smile_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*閉じ系/*笑顔",
        x: 431, y: 759, width: 255, height: 55
    },
    {
        img: "res/no-image.png",
        name: "喵—",
        id: "eyes_mouth_nyaa",
        psdName: "ずんだもん/顔/*表情　/目/*閉じ系/*にゃー",
        x: 425, y: 767, width: 258, height: 65
    },
    {
        img: "res/no-image.png",
        name: "横线",
        id: "eyes_line",
        psdName: "ずんだもん/顔/*表情　/目/*閉じ系/*--",
        x: 429, y: 783, width: 251, height: 50
    },
    {
        img: "res/no-image.png",
        name: "通常·有高光+差分·正面",
        id: "eyes_layer",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト有り+α/*正面",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·有高光+差分·右手",
        id: "eyes_right",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト有り+α/*右",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·有高光+差分·左手",
        id: "eyes_left",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト有り+α/*左",
        x: 417, y: 719, width: 280, height: 339
    },
    {
        img: "res/no-image.png",
        name: "通常·有高光+差分·上",
        id: "eyes_layer_2",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト有り+α/*上",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·有高光+差分·下",
        id: "eyes_layer_3",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト有り+α/*下",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·无高光+差分·正面",
        id: "eyes_layer_4",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト無し+α/*正面",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·无高光+差分·右手",
        id: "eyes_right_2",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト無し+α/*右",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·无高光+差分·左手",
        id: "eyes_left_2",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト無し+α/*左",
        x: 417, y: 719, width: 280, height: 339
    },
    {
        img: "res/no-image.png",
        name: "通常·无高光+差分·上",
        id: "eyes_layer_5",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト無し+α/*上",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·无高光+差分·下",
        id: "eyes_layer_6",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ハイライト無し+α/*下",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "眨眼",
        id: "eyes_wink",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*ウインク",
        x: 417, y: 719, width: 266, height: 113
    },
    {
        img: "res/no-image.png",
        name: "偷瞄",
        id: "eyes_peek",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*チラ",
        x: 423, y: 767, width: 271, height: 65
    },
    {
        img: "res/no-image.png",
        name: "半睁眼",
        id: "eyes_half_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*半目",
        x: 429, y: 738, width: 268, height: 94
    },
    {
        img: "res/no-image.png",
        name: "坏笑",
        id: "eyes_smirk",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*にやけ",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "病娇眼",
        id: "eyes_yandere_eyes",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*病み",
        x: 417, y: 719, width: 280, height: 113
    },
    {
        img: "res/no-image.png",
        name: "通常·白眼",
        id: "eyes_white_eyes_2",
        psdName: "ずんだもん/顔/*表情　/目/*通常/*白目",
        x: 417, y: 719, width: 280, height: 113
    }
]);

rowList_init("嘴巴", false, [
    {
        img: "res/no-image.png",
        name: "哈哇哇",
        id: "mouth_hawawa",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*はわわ",
        x: 535, y: 852, width: 83, height: 46
    },
    {
        img: "res/no-image.png",
        name: "啊哈",
        id: "mouth_aha",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*あは",
        x: 527, y: 844, width: 92, height: 58
    },
    {
        img: "res/no-image.png",
        name: "啊口型",
        id: "mouth_a_open",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*あ",
        x: 545, y: 858, width: 52, height: 35
    },
    {
        img: "res/no-image.png",
        name: "ﾊﾟｯ",
        id: "mouth_pat",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*ﾊﾟｯ",
        x: 547, y: 857, width: 51, height: 37
    },
    {
        img: "res/no-image.png",
        name: "尼卡（笑）",
        id: "mouth_nika",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*ニカ",
        x: 536, y: 860, width: 65, height: 25
    },
    {
        img: "res/no-image.png",
        name: "呐哈—",
        id: "mouth_nahaa",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*なはー",
        x: 539, y: 846, width: 55, height: 53
    },
    {
        img: "res/no-image.png",
        name: "啊！",
        id: "mouth_a_exclaim",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*あ！",
        x: 543, y: 839, width: 89, height: 67
    },
    {
        img: "res/no-image.png",
        name: "尼帕（笑）",
        id: "mouth_nipa",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*ニパ",
        x: 533, y: 845, width: 75, height: 52
    },
    {
        img: "res/no-image.png",
        name: "呐哈",
        id: "mouth_naha",
        psdName: "ずんだもん/顔/*表情　/口/*あ系/*なは",
        x: 531, y: 850, width: 62, height: 42
    },
    {
        img: "res/no-image.png",
        name: "嘁",
        id: "mouth_tch",
        psdName: "ずんだもん/顔/*表情　/口/*い系/*ッチ",
        x: 540, y: 866, width: 52, height: 13
    },
    {
        img: "res/no-image.png",
        name: "衣口型",
        id: "mouth_i_open",
        psdName: "ずんだもん/顔/*表情　/口/*い系/*い",
        x: 541, y: 857, width: 70, height: 31
    },
    {
        img: "res/no-image.png",
        name: "呜依",
        id: "mouth_uii",
        psdName: "ずんだもん/顔/*表情　/口/*い系/*ういい",
        x: 536, y: 859, width: 68, height: 28
    },
    {
        img: "res/no-image.png",
        name: "嘿嘿",
        id: "mouth_nihi",
        psdName: "ずんだもん/顔/*表情　/口/*い系/*にひ",
        x: 557, y: 860, width: 47, height: 30
    },
    {
        img: "res/no-image.png",
        name: "啾",
        id: "mouth_chu",
        psdName: "ずんだもん/顔/*表情　/口/*う系/*ちゅ",
        x: 532, y: 855, width: 25, height: 36
    },
    {
        img: "res/no-image.png",
        name: "呜（小）",
        id: "mouth_u_small",
        psdName: "ずんだもん/顔/*表情　/口/*う系/*う小",
        x: 544, y: 870, width: 17, height: 14
    },
    {
        img: "res/no-image.png",
        name: "呜（大）",
        id: "mouth_u_big",
        psdName: "ずんだもん/顔/*表情　/口/*う系/*う大",
        x: 541, y: 854, width: 28, height: 32
    },
    {
        img: "res/no-image.png",
        name: "呜诶",
        id: "mouth_uee",
        psdName: "ずんだもん/顔/*表情　/口/*え系/*うええ",
        x: 533, y: 862, width: 72, height: 34
    },
    {
        img: "res/no-image.png",
        name: "呜嘿",
        id: "mouth_uhe",
        psdName: "ずんだもん/顔/*表情　/口/*え系/*うへ",
        x: 541, y: 867, width: 57, height: 13
    },
    {
        img: "res/no-image.png",
        name: "诶口型",
        id: "mouth_e_open",
        psdName: "ずんだもん/顔/*表情　/口/*え系/*え",
        x: 547, y: 862, width: 46, height: 22
    },
    {
        img: "res/no-image.png",
        name: "口水",
        id: "mouth_drool",
        psdName: "ずんだもん/顔/*表情　/口/*え系/*よだれ",
        x: 539, y: 862, width: 61, height: 26
    },
    {
        img: "res/no-image.png",
        name: "诶…",
        id: "mouth_ee",
        psdName: "ずんだもん/顔/*表情　/口/*え系/*えぇ…",
        x: 548, y: 857, width: 63, height: 31
    },
    {
        img: "res/no-image.png",
        name: "呕吐",
        id: "mouth_vomit_big",
        psdName: "ずんだもん/顔/*表情　/口/*え系/*げええええええ",
        x: 463, y: 823, width: 200, height: 651
    },
    {
        img: "res/no-image.png",
        name: "哦口型",
        id: "mouth_o_open",
        psdName: "ずんだもん/顔/*表情　/口/*お系/*お",
        x: 551, y: 867, width: 30, height: 23
    },
    {
        img: "res/no-image.png",
        name: "咧啰咧啰",
        id: "mouth_rerorero",
        psdName: "ずんだもん/顔/*表情　/口/*お系/*れろれろ",
        x: 531, y: 853, width: 44, height: 52
    },
    {
        img: "res/no-image.png",
        name: "哟",
        id: "mouth_nyo",
        psdName: "ずんだもん/顔/*表情　/口/*お系/*にょ",
        x: 534, y: 848, width: 45, height: 47
    },
    {
        img: "res/no-image.png",
        name: "三角口",
        id: "mouth_triangle",
        psdName: "ずんだもん/顔/*表情　/口/*お系/*三角",
        x: 549, y: 860, width: 34, height: 34
    },
    {
        img: "res/no-image.png",
        name: "嗯口型",
        id: "mouth_n",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*ん",
        x: 555, y: 882, width: 11, height: 7
    },
    {
        img: "res/no-image.png",
        name: "扭",
        id: "mouth_nyu",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*にゅ",
        x: 536, y: 865, width: 44, height: 12
    },
    {
        img: "res/no-image.png",
        name: "嗯——",
        id: "mouth_nn",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*んーー",
        x: 531, y: 863, width: 59, height: 10
    },
    {
        img: "res/no-image.png",
        name: "舔",
        id: "mouth_lick",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*ペロ",
        x: 527, y: 857, width: 74, height: 26
    },
    {
        img: "res/no-image.png",
        name: "噗—",
        id: "mouth_puku",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*ぷくー",
        x: 549, y: 851, width: 41, height: 27
    },
    {
        img: "res/no-image.png",
        name: "想吐",
        id: "mouth_about_to_vomit",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*吐きそう",
        x: 534, y: 826, width: 59, height: 52
    },
    {
        img: "res/no-image.png",
        name: "尼可（笑）",
        id: "mouth_niko",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*ニコ",
        x: 535, y: 866, width: 49, height: 16
    },
    {
        img: "res/no-image.png",
        name: "疯狂笑",
        id: "mouth_psycho_smile",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*サイコ笑い",
        x: 504, y: 845, width: 111, height: 42
    },
    {
        img: "res/no-image.png",
        name: "呣呣",
        id: "mouth_mumu",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*むむ",
        x: 545, y: 871, width: 41, height: 11
    },
    {
        img: "res/no-image.png",
        name: "呣",
        id: "mouth_mu",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*む",
        x: 552, y: 866, width: 21, height: 12
    },
    {
        img: "res/no-image.png",
        name: "呣扭呣扭",
        id: "mouth_munyumunya",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*むにゅむにゅ",
        x: 533, y: 871, width: 63, height: 8
    },
    {
        img: "res/no-image.png",
        name: "嘿",
        id: "mouth_he",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*へ",
        x: 537, y: 857, width: 42, height: 22
    },
    {
        img: "res/no-image.png",
        name: "得意笑",
        id: "mouth_smug_smile",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*どやスマイル",
        x: 539, y: 851, width: 58, height: 28
    },
    {
        img: "res/no-image.png",
        name: "吐舌",
        id: "mouth_tongue_out",
        psdName: "ずんだもん/顔/*表情　/口/*ん系/*べー",
        x: 535, y: 860, width: 57, height: 28
    }
]);

rowList_init("脸颊", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "cheek_normal",
        psdName: "ずんだもん/顔/*表情　/頬/通常",
        x: 421, y: 778, width: 275, height: 102
    },
    {
        img: "res/no-image.png",
        name: "害羞",
        id: "cheek_shy",
        psdName: "ずんだもん/顔/*表情　/頬/照れ",
        x: 422, y: 771, width: 274, height: 110
    },
    {
        img: "res/no-image.png",
        name: "滑稽",
        id: "cheek_comical",
        psdName: "ずんだもん/顔/*表情　/頬/コミカル",
        x: 439, y: 819, width: 240, height: 26
    },
    {
        img: "res/no-image.png",
        name: "黑眼圈",
        id: "cheek_eye_bags",
        psdName: "ずんだもん/顔/*表情　/頬/くま",
        x: 429, y: 770, width: 262, height: 73
    },
    {
        img: "res/no-image.png",
        name: "脸红",
        id: "cheek_blush_bangs_normal_only",
        psdName: "ずんだもん/顔/*表情　/頬/顔真っ赤（前髪「通常」専用）",
        x: 424, y: 620, width: 340, height: 291
    }
]);

rowList_init("前发", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "bangs_normal",
        psdName: "ずんだもん/髪/前髪/*通常",
        x: 453, y: 491, width: 208, height: 309
    },
    {
        img: "res/no-image.png",
        name: "三七分刘海",
        id: "bangs_side_part_bangs",
        psdName: "ずんだもん/髪/前髪/*七三分け",
        x: 439, y: 488, width: 242, height: 277
    },
    {
        img: "res/no-image.png",
        name: "齐刘海",
        id: "bangs_blunt_bangs",
        psdName: "ずんだもん/髪/前髪/*パッツン",
        x: 410, y: 509, width: 295, height: 339
    },
    {
        img: "res/no-image.png",
        name: "露额头",
        id: "bangs_forehead",
        psdName: "ずんだもん/髪/前髪/*おでこ",
        x: 500, y: 368, width: 135, height: 215
    }
]);

rowList_init("呆毛", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "ahoge_normal",
        psdName: "ずんだもん/髪/触覚/*通常",
        x: 285, y: 303, width: 712, height: 237
    },
    {
        img: "res/no-image.png",
        name: "竖起呆毛",
        id: "ahoge_up",
        psdName: "ずんだもん/髪/触覚/*ピン",
        x: 425, y: 164, width: 337, height: 375
    },
    {
        img: "res/no-image.png",
        name: "下垂呆毛",
        id: "ahoge_droopy_ahoge",
        psdName: "ずんだもん/髪/触覚/*垂れ",
        x: 261, y: 500, width: 622, height: 290
    }
]);

rowList_init("姿势", false, [
    {
        img: "res/no-image.png",
        name: "姿势2+差分·素体",
        id: "pose_base_body",
        psdName: "ずんだもん/ポーズ/*ポーズ2+α/素体",
        x: 304, y: 452, width: 601, height: 1675
    },
    {
        img: "res/no-image.png",
        name: "姿势2+差分·漏出",
        id: "pose_wet",
        psdName: "ずんだもん/ポーズ/*ポーズ2+α/お漏らし",
        x: 586, y: 1323, width: 107, height: 189
    },
    {
        img: "res/no-image.png",
        name: "姿势1+差分·素体",
        id: "pose_base_body_2",
        psdName: "ずんだもん/ポーズ/*ポーズ1+α/素体",
        x: 304, y: 452, width: 540, height: 1718
    },
    {
        img: "res/no-image.png",
        name: "姿势1+差分·漏出",
        id: "pose_wet_2",
        psdName: "ずんだもん/ポーズ/*ポーズ1+α/お漏らし",
        x: 474, y: 1318, width: 107, height: 189
    }
]);

rowList_init("与切蒲英组合", false, [
    {
        img: "res/no-image.png",
        name: "握牵引绳的手",
        id: "with_kiritan_leash_hand_kiritan_only",
        psdName: "ずんだもん/きりたん組み合わせ/（きりたんガッツポーズ専用）リードを持つ手",
        x: 730, y: 824, width: 268, height: 391
    }
]);

rowList_init("尾巴", false, [
    {
        img: "res/no-image.png",
        name: "摆尾",
        id: "tail_swing",
        psdName: "ずんだもん/尻尾/振り",
        x: 294, y: 854, width: 419, height: 620
    },
    {
        img: "res/no-image.png",
        name: "通常",
        id: "tail_normal",
        psdName: "ずんだもん/尻尾/通常",
        x: 671, y: 869, width: 398, height: 606
    },
    {
        img: "res/no-image.png",
        name: "残影",
        id: "tail_afterimage",
        psdName: "ずんだもん/尻尾/残像",
        x: 231, y: 1395, width: 836, height: 164
    }
]);

rowList_init("气场", true, [
    {
        img: "res/no-image.png",
        name: "喜欢喜欢气场",
        id: "aura_love_aura",
        psdName: "ずんだもん/オーラ/*好き好きオーラ",
        x: 84, y: 210, width: 1025, height: 848
    },
    {
        img: "res/no-image.png",
        name: "不祥气场",
        id: "aura_ominous_aura",
        psdName: "ずんだもん/オーラ/*不穏",
        x: 100, y: 138, width: 1011, height: 912
    },
    {
        img: "res/no-image.png",
        name: "蓬松光",
        id: "aura_fluffy_glow",
        psdName: "ずんだもん/オーラ/*ぽわぽわ",
        x: 433, y: 274, width: 606, height: 599
    },
    {
        img: "res/no-image.png",
        name: "后光",
        id: "aura_halo",
        psdName: "ずんだもん/オーラ/*後光",
        x: 164, y: 185, width: 904, height: 788
    }
]);


zunJJApplyDefaultPicks([
    "left_body_9",
    "right_body_4",
    "eyebrows_normal_high",
    "eyes_wink",
    "mouth_naha",
    "cheek_normal",
    "bangs_normal",
    "ahoge_normal",
    "pose_base_body_2",
    "tail_normal"
]);
