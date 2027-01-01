// JJ式东北切蒲英立绘脚本（外部立绘：素材由用户自行导入 PSD，仓库不内置）
// 结构按 きりたん立ち絵Ver1.5_修正.psd 生成：画布 1436 x 2334，39 组 / 1069 个图层
// 画师禁止二次配布，因此仓库不内置 PNG 素材，只登记结构、默认选中和联动逻辑；
// 用户自行导入 PSD 后，运行时会把解析出的图层图片按 psdName / 位置贴到下面的图层项上
canvasSizeX = 1436;
canvasSizeY = 2334;
nowActor = "(JJ式)东北切蒲英";
var painter = "じょぶじゅん。"; // 画师名：显示在立绘介绍界面
document.body.dataset.actor = nowActor;
// 画师主页：niconico 静画（立绘介绍界面里作为链接显示）
var painterHomepage = "https://seiga.nicovideo.jp/user/illust/15756073";
var readMe = `这个画师的画风很可爱所以就支援了的说。
JJ式东北切蒲英立绘（じょぶじゅん。绘）禁止二次配布
========================================
※本素材禁止二次配布：小工具只提供「自行导入 PSD」的入口，不内置任何素材文件。
本作品は、東北きりたんのフリー立ち絵素材です。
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
// 素材结构来自 PSD；图层名里像「（素体"日焼け"を表示してください）」这种括号是写联动规则用的说明，
// 显示名里已经去掉了，下面这些规则就是按那些说明写的，可以在「自动适配人物图层」开关里整体关掉
// 1) 服装互斥：一次只能穿一套衣服，换服装时把其他套的姿势和道具一起收起
// 2) 「专用」图层：括号里写明只给某个发型 / 姿势 / 素体用的图层，条件不满足时自动取消勾选
// ============================================================

//按标题取列表：rowList 的 id 就是标题
function kiritanJJList(title){
    for(var i = 0; i < allRowLists.length; i++){
        var list = allRowLists[i];
        if(list && list.id === title){ return list; }
    }
    return null;
}
//整组取消勾选（切换服装时用）
function kiritanJJClearLists(titles){
    for(var i = 0; i < titles.length; i++){
        var list = kiritanJJList(titles[i]);
        if(!list){ continue; }
        for(var j = 0; j < list.items.length; j++){
            list.items[j].isSelected = false;
            list.items[j].style.backgroundColor = "";
            list.items[j].style.color = "";
        }
    }
}
//取消某一项的勾选（专用条件不满足时用）
function kiritanJJUnpick(item){
    item.isSelected = false;
    item.style.backgroundColor = "";
    item.style.color = "";
}
//所有列表里，名字带这个词的项是否有被选中的
function kiritanJJHasName(token){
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
function kiritanJJListHasName(title, token){
    var list = kiritanJJList(title);
    if(!list){ return false; }
    for(var i = 0; i < list.items.length; i++){
        var item = list.items[i];
        if(item.isSelected && String(item.name).indexOf(token) >= 0){ return true; }
    }
    return false;
}
//指定的几个列表里是否有任意一项被选中
function kiritanJJAnyListSelected(titles){
    for(var i = 0; i < titles.length; i++){
        var list = kiritanJJList(titles[i]);
        if(!list){ continue; }
        for(var j = 0; j < list.items.length; j++){
            if(list.items[j].isSelected){ return true; }
        }
    }
    return false;
}
//按 id 找图层项
function kiritanJJItemById(id){
    for(var i = 0; i < allRowLists.length; i++){
        var list = allRowLists[i];
        if(!list || !list.items){ continue; }
        for(var j = 0; j < list.items.length; j++){
            if(list.items[j].id === id){ return list.items[j]; }
        }
    }
    return null;
}

//每套服装 = 一个姿势列表 + 一个道具列表（没有道具列表的留空）
var kiritanJJOutfits = [
    ["啦啦队姿势", ""],
    ["泳装姿势", "泳装道具"],
    ["兔女郎姿势", "兔女郎道具"],
    ["斜挎带与围裙姿势", "斜挎带与围裙道具"],
    ["宽松T恤姿势", "宽松T恤道具"],
    ["连衣裙姿势", "连衣裙道具"],
    ["和服（丰满）姿势", "和服（丰满）道具"],
    ["和服姿势", "和服道具"],
    ["浴巾姿势", "浴巾道具"],
    ["藏青校园泳装姿势", "藏青校园泳装道具"],
    ["内衣（脱衣）姿势", "内衣（脱衣）道具"]
];

//PSD 括号里写明「专用」的图层：条件不满足就自动取消勾选
//need          任意列表里名字带这些词的项被选中即可
//needList      只在指定列表里找（例如「头发」里的低双马尾）
//needListAny   这些列表里有任意一项被选中即可
var kiritanJJNeeds = [
    { id: "action_bang_leave_only", need: ["交给我"], label: "交给我" },
    { id: "action_grit_guts_only", need: ["加油手势"], label: "加油手势" },
    { id: "action_grit_double_up", need: ["双点赞"], label: "双点赞" },
    { id: "action_frills", need: ["女孩子姿势"], label: "女孩子姿势" },
    { id: "hair_ornament_kitchen_knife_low_twintails", needList: "头发", need: ["低双马尾"], label: "低双马尾" },
    { id: "hair_ornament_itako_hairpin", needList: "头发", need: ["低双马尾"], label: "低双马尾" },
    { id: "cheek_blush_hair_over_eyes_only", needList: "头发", need: ["遮眼发"], label: "遮眼发" },
    { id: "base_body_tanned_body2", needListAny: ["泳装姿势", "兔女郎姿势", "宽松T恤姿势", "藏青校园泳装姿势", "内衣（脱衣）姿势"], label: "泳装 / 兔女郎 / 宽松T恤 / 藏青泳装 / 内衣" }
];

//判断一条专用规则的当前条件是否满足
function kiritanJJNeedOk(rule){
    if(rule.needListAny && kiritanJJAnyListSelected(rule.needListAny)){ return true; }
    if(!rule.need){ return false; }
    for(var k = 0; k < rule.need.length; k++){
        if(rule.needList){
            if(kiritanJJListHasName(rule.needList, rule.need[k])){ return true; }
        }
        else if(kiritanJJHasName(rule.need[k])){ return true; }
    }
    return false;
}

//遍历所有专用关系：条件不满足的项直接取消勾选；刚点的那项补一句提示
function kiritanJJCheckNeeds(clicked){
    for(var i = 0; i < kiritanJJNeeds.length; i++){
        var rule = kiritanJJNeeds[i];
        var item = kiritanJJItemById(rule.id);
        if(!item || !item.isSelected){ continue; }
        if(kiritanJJNeedOk(rule)){ continue; }
        kiritanJJUnpick(item);
        if(clicked && clicked === item && typeof tip === "function"){
            tip("「" + item.name + "」需要先选择「" + rule.label + "」");
        }
    }
}

function kiritanJJHook(clickItem){
    //这次点的是哪一组；应用预设码时没有列表信息，就只做专用条件检查
    var list = (clickItem && clickItem.addTarget) ? clickItem.addTarget : null;
    var title = (list && list.id) ? list.id : "";

    //----- 1) 服装互斥：点哪一套就收起其他套的姿势和道具 -----
    if(title){
        for(var i = 0; i < kiritanJJOutfits.length; i++){
            var pair = kiritanJJOutfits[i];
            if(title !== pair[0] && title !== pair[1]){ continue; }
            for(var j = 0; j < kiritanJJOutfits.length; j++){
                if(j === i){ continue; }
                kiritanJJClearLists([kiritanJJOutfits[j][0], kiritanJJOutfits[j][1]]);
            }
            break;
        }
    }

    //----- 2) 「专用」图层的前置条件 -----
    kiritanJJCheckNeeds(clickItem);
}
actorHooks[nowActor] = kiritanJJHook;

//把 PSD 里默认可见的图层设为初始勾选：直接置 isSelected，最后统一 render 一次
function kiritanJJApplyDefaultPicks(ids){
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
        psdName: "きりたん/アクション/湯気",
        x: 635, y: 173, width: 430, height: 488
    },
    {
        img: "res/no-image.png",
        name: "过呼吸与吐息",
        id: "action_hyperventilate_breath",
        psdName: "きりたん/アクション/過呼吸、吐息",
        x: 622, y: 851, width: 334, height: 78
    },
    {
        img: "res/no-image.png",
        name: "一惊",
        id: "action_flinch",
        psdName: "きりたん/アクション/ビクッ",
        x: 473, y: 453, width: 170, height: 235
    },
    {
        img: "res/no-image.png",
        name: "啪！",
        id: "action_bang_leave_only",
        psdName: "きりたん/アクション/バンッ（任せて専用）",
        x: 712, y: 1012, width: 64, height: 71
    },
    {
        img: "res/no-image.png",
        name: "嗯！",
        id: "action_grit_guts_only",
        psdName: "きりたん/アクション/ぐッ（ガッツポーズ専用）",
        x: 577, y: 890, width: 65, height: 75
    },
    {
        img: "res/no-image.png",
        name: "嗯嗯",
        id: "action_grit_double_up",
        psdName: "きりたん/アクション/ぐッぐッ（👍👍専用）",
        x: 506, y: 887, width: 418, height: 97
    },
    {
        img: "res/no-image.png",
        name: "胸部",
        id: "action_bust",
        psdName: "きりたん/アクション/ボイン（巨乳専用）",
        x: 614, y: 926, width: 210, height: 142
    },
    {
        img: "res/no-image.png",
        name: "荷叶边",
        id: "action_frills",
        psdName: "きりたん/アクション/フリフリ（女の子専用）",
        x: 555, y: 923, width: 577, height: 465
    },
    {
        img: "res/no-image.png",
        name: "发抖",
        id: "action_shiver",
        psdName: "きりたん/アクション/ぶるぶる",
        x: 626, y: 441, width: 388, height: 1035
    },
    {
        img: "res/no-image.png",
        name: "哇哈哈",
        id: "action_laugh",
        psdName: "きりたん/アクション/きゃはは",
        x: 487, y: 627, width: 98, height: 168
    },
    {
        img: "res/no-image.png",
        name: "问号",
        id: "action_question_mark",
        psdName: "きりたん/アクション/？",
        x: 1020, y: 406, width: 105, height: 180
    },
    {
        img: "res/no-image.png",
        name: "感叹号",
        id: "action_exclamation",
        psdName: "きりたん/アクション/！",
        x: 924, y: 377, width: 89, height: 189
    },
    {
        img: "res/no-image.png",
        name: "感叹问号",
        id: "action_exclamation_question",
        psdName: "きりたん/アクション/！？",
        x: 924, y: 377, width: 201, height: 209
    },
    {
        img: "res/no-image.png",
        name: "察觉",
        id: "action_notice",
        psdName: "きりたん/アクション/気付き",
        x: 513, y: 651, width: 102, height: 195
    },
    {
        img: "res/no-image.png",
        name: "烦躁",
        id: "action_annoyed",
        psdName: "きりたん/アクション/イラッ",
        x: 921, y: 559, width: 120, height: 115
    },
    {
        img: "res/no-image.png",
        name: "叹气",
        id: "action_sigh",
        psdName: "きりたん/アクション/ため息",
        x: 707, y: 893, width: 56, height: 56
    },
    {
        img: "res/no-image.png",
        name: "闪亮",
        id: "action_sparkle",
        psdName: "きりたん/アクション/きらきら",
        x: 540, y: 705, width: 97, height: 104
    },
    {
        img: "res/no-image.png",
        name: "战栗",
        id: "action_shiver_chill",
        psdName: "きりたん/アクション/ぞくぞく",
        x: 678, y: 864, width: 354, height: 119
    },
    {
        img: "res/no-image.png",
        name: "叮（灵光）",
        id: "action_ding",
        psdName: "きりたん/アクション/ぴこーん",
        x: 962, y: 348, width: 146, height: 183
    },
    {
        img: "res/no-image.png",
        name: "郁闷",
        id: "action_moody",
        psdName: "きりたん/アクション/もやもや",
        x: 953, y: 453, width: 110, height: 163
    },
    {
        img: "res/no-image.png",
        name: "睡眠",
        id: "action_sleep_zzz",
        psdName: "きりたん/アクション/ｚｚZ",
        x: 936, y: 584, width: 111, height: 201
    },
    {
        img: "res/no-image.png",
        name: "阴郁",
        id: "action_gloomy",
        psdName: "きりたん/アクション/どよん",
        x: 760, y: 517, width: 343, height: 315
    }
]);

rowList_init("鞋子", false, [
    {
        img: "res/no-image.png",
        name: "足袋与木屐",
        id: "shoes_tabi_geta",
        psdName: "きりたん/衣服、ポーズ/靴/*足袋、下駄",
        x: 606, y: 1987, width: 470, height: 307
    },
    {
        img: "res/no-image.png",
        name: "外出装",
        id: "shoes_going_out",
        psdName: "きりたん/衣服、ポーズ/靴/*よそ行き",
        x: 593, y: 2038, width: 486, height: 228
    },
    {
        img: "res/no-image.png",
        name: "沙滩拖鞋",
        id: "shoes_beach_sandals",
        psdName: "きりたん/衣服、ポーズ/靴/ビーチサンダル",
        x: 606, y: 2130, width: 472, height: 131
    }
]);

rowList_init("啦啦队姿势", false, [
    {
        img: "res/no-image.png",
        name: "右前",
        id: "cheerleader_right_front",
        psdName: "きりたん/衣服、ポーズ/服/*チア/*右前",
        x: 44, y: 859, width: 1011, height: 787
    },
    {
        img: "res/no-image.png",
        name: "左前",
        id: "cheerleader_left_front",
        psdName: "きりたん/衣服、ポーズ/服/*チア/*左前",
        x: 254, y: 783, width: 803, height: 863
    },
    {
        img: "res/no-image.png",
        name: "右举",
        id: "cheerleader_right_up",
        psdName: "きりたん/衣服、ポーズ/服/*チア/*右上げ",
        x: 264, y: 377, width: 1006, height: 1269
    },
    {
        img: "res/no-image.png",
        name: "左举",
        id: "cheerleader_left_up",
        psdName: "きりたん/衣服、ポーズ/服/*チア/*左上げ",
        x: 340, y: 385, width: 968, height: 1261
    },
    {
        img: "res/no-image.png",
        name: "待机",
        id: "cheerleader_idle",
        psdName: "きりたん/衣服、ポーズ/服/*チア/*待機",
        x: 340, y: 779, width: 967, height: 867
    }
]);

rowList_init("泳装姿势", false, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点",
        id: "swimsuit_double_point",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*☚☚",
        x: 463, y: 907, width: 526, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握",
        id: "swimsuit_game_landscape",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP",
        x: 587, y: 907, width: 406, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手",
        id: "swimsuit_dangling",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*だらん",
        x: 642, y: 907, width: 354, height: 652
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握",
        id: "swimsuit_game_portrait",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS",
        x: 581, y: 907, width: 437, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅",
        id: "swimsuit_taunt2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*あおり",
        x: 626, y: 853, width: 465, height: 536
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势",
        id: "swimsuit_smug_pose",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*偉そう",
        x: 602, y: 907, width: 489, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱",
        id: "swimsuit_money_money",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金",
        x: 602, y: 907, width: 391, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我",
        id: "swimsuit_leave_it_to_me",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*任せて",
        x: 602, y: 907, width: 391, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势",
        id: "swimsuit_buddha_pose",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*大仏",
        x: 502, y: 893, width: 491, height: 496
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势",
        id: "swimsuit_ok",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*OK",
        x: 504, y: 893, width: 587, height: 496
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势",
        id: "swimsuit_defense_pose",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*防犯",
        x: 575, y: 907, width: 418, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿",
        id: "swimsuit_model_stance",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち",
        x: 642, y: 907, width: 449, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂",
        id: "swimsuit_arms_crossed2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*腕組み",
        x: 633, y: 907, width: 363, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·本体",
        id: "swimsuit_body",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/本体",
        x: 527, y: 907, width: 611, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·本体",
        id: "swimsuit_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/本体",
        x: 540, y: 907, width: 449, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·本体",
        id: "swimsuit_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*本/本体",
        x: 581, y: 907, width: 437, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·本体",
        id: "swimsuit_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/本体",
        x: 626, y: 906, width: 364, height: 483
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·本体",
        id: "swimsuit_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/本体",
        x: 575, y: 907, width: 516, height: 482
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·本体",
        id: "swimsuit_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/本体",
        x: 569, y: 907, width: 522, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点",
        id: "swimsuit_double_point_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*☚☚",
        x: 463, y: 907, width: 526, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握",
        id: "swimsuit_game_landscape_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ゲームP",
        x: 587, y: 907, width: 406, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手",
        id: "swimsuit_dangling_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*だらん",
        x: 642, y: 907, width: 354, height: 652
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握",
        id: "swimsuit_game_portrait_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ゲームS",
        x: 581, y: 907, width: 437, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅",
        id: "swimsuit_taunt2_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*あおり",
        x: 626, y: 853, width: 465, height: 536
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势",
        id: "swimsuit_smug_pose_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*偉そう",
        x: 598, y: 907, width: 493, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱",
        id: "swimsuit_money_money_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*金だよ金",
        x: 598, y: 907, width: 395, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我",
        id: "swimsuit_leave_it_to_me_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*任せて",
        x: 598, y: 907, width: 395, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势",
        id: "swimsuit_buddha_pose_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*大仏",
        x: 502, y: 893, width: 491, height: 496
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势",
        id: "swimsuit_ok_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*OK",
        x: 504, y: 893, width: 587, height: 496
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势",
        id: "swimsuit_defense_pose_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*防犯",
        x: 575, y: 907, width: 418, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿",
        id: "swimsuit_model_stance_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*モデル立ち",
        x: 642, y: 907, width: 449, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂",
        id: "swimsuit_arms_crossed",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*腕組",
        x: 633, y: 907, width: 363, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·本体",
        id: "swimsuit_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/女の子＋α/本体",
        x: 527, y: 907, width: 611, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·本体",
        id: "swimsuit_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*👍👍＋α/本体",
        x: 540, y: 907, width: 449, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·本体",
        id: "swimsuit_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*本/本体",
        x: 581, y: 907, width: 437, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·本体",
        id: "swimsuit_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*おねだり+α/本体",
        x: 626, y: 906, width: 364, height: 483
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·本体",
        id: "swimsuit_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ガッツポーズ+α/本体",
        x: 575, y: 907, width: 516, height: 482
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·本体",
        id: "swimsuit_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*飲み物食べ物+α/本体",
        x: 569, y: 907, width: 522, height: 482
    }
]);

rowList_init("泳装道具", true, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·沙锤",
        id: "swimsuit_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/マラカス",
        x: 520, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（绿）",
        id: "swimsuit_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 475, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（青）",
        id: "swimsuit_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 474, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒",
        id: "swimsuit_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*Jコン",
        x: 538, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·真人同人志",
        id: "swimsuit_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*リアル同人誌",
        x: 592, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·大腿写真集",
        id: "swimsuit_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*太もも写真集",
        x: 592, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·简易同人志",
        id: "swimsuit_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*簡易同人誌",
        x: 592, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀",
        id: "swimsuit_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁",
        x: 584, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀（带血）",
        id: "swimsuit_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁（血有り）",
        x: 584, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·冰棒棍",
        id: "swimsuit_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 586, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·切蒲英棒",
        id: "swimsuit_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 571, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·糖果",
        id: "swimsuit_candy",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 571, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·麦克风",
        id: "swimsuit_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*マイク",
        x: 575, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·能量饮料",
        id: "swimsuit_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 552, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·黑色物质",
        id: "swimsuit_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/黒い何か",
        x: 563, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·豆沙饼",
        id: "swimsuit_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 576, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·牛奶",
        id: "swimsuit_milk",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/牛乳",
        x: 550, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·沙锤",
        id: "swimsuit_maracas_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/女の子＋α/マラカス",
        x: 520, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（绿）",
        id: "swimsuit_glowstick_green_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 475, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（青）",
        id: "swimsuit_glowstick_blue_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 474, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒",
        id: "swimsuit_glowstick_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*👍👍＋α/アイテム/*Jコン",
        x: 538, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·真人同人志",
        id: "swimsuit_real_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*本/アイテム/*リアル同人誌",
        x: 592, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·大腿写真集",
        id: "swimsuit_thigh_photobook_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*本/アイテム/*太もも写真集",
        x: 592, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·简易同人志",
        id: "swimsuit_simple_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*本/アイテム/*簡易同人誌",
        x: 592, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀",
        id: "swimsuit_kitchen_knife_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*おねだり+α/アイテム/*包丁",
        x: 584, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀（带血）",
        id: "swimsuit_kitchen_knife_blood_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*おねだり+α/アイテム/*包丁（血有り）",
        x: 584, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·冰棒棍",
        id: "swimsuit_ice_pop_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 586, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·切蒲英棒",
        id: "swimsuit_kiritanpo_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 571, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·糖果",
        id: "swimsuit_candy_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 571, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·麦克风",
        id: "swimsuit_microphone_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*ガッツポーズ+α/アイテム/*マイク",
        x: 575, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·能量饮料",
        id: "swimsuit_energy_drink_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 552, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·黑色物质",
        id: "swimsuit_dark_substance_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*飲み物食べ物+α/アイテム/黒い何か",
        x: 563, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·豆沙饼",
        id: "swimsuit_zunda_mochi_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 576, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·牛奶",
        id: "swimsuit_milk_2",
        psdName: "きりたん/衣服、ポーズ/服/*水着/*通常/*飲み物食べ物+α/アイテム/牛乳",
        x: 550, y: 891, width: 163, height: 171
    }
]);

rowList_init("兔女郎姿势", false, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·本体",
        id: "bunny_body",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/本体",
        x: 529, y: 179, width: 611, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·本体",
        id: "bunny_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*☚☚/本体",
        x: 465, y: 179, width: 617, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·本体",
        id: "bunny_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/本体",
        x: 542, y: 179, width: 540, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·本体",
        id: "bunny_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "垂手",
        id: "bunny_dangling",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*だらん/*だらん",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·本体",
        id: "bunny_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*本/本体",
        x: 565, y: 179, width: 517, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·本体",
        id: "bunny_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS/本体",
        x: 565, y: 179, width: 517, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·本体",
        id: "bunny_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·本体",
        id: "bunny_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*あおり/本体",
        x: 586, y: 179, width: 507, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·本体",
        id: "bunny_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*偉そう/本体",
        x: 586, y: 179, width: 507, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·本体",
        id: "bunny_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·本体",
        id: "bunny_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*任せて/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·本体",
        id: "bunny_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*大仏/本体",
        x: 504, y: 179, width: 578, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·本体",
        id: "bunny_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/本体",
        x: 572, y: 179, width: 521, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·本体",
        id: "bunny_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/本体",
        x: 571, y: 179, width: 522, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·本体",
        id: "bunny_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*OK/本体",
        x: 506, y: 179, width: 587, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·本体",
        id: "bunny_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*防犯/本体",
        x: 572, y: 179, width: 510, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·本体",
        id: "bunny_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち/本体",
        x: 586, y: 179, width: 507, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·本体",
        id: "bunny_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*腕組/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·本体",
        id: "bunny_body_19",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*女の子＋α/本体",
        x: 529, y: 179, width: 611, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·本体",
        id: "bunny_body_20",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*☚☚/本体",
        x: 465, y: 179, width: 617, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·本体",
        id: "bunny_body_21",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*👍👍＋α/本体",
        x: 542, y: 179, width: 540, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·本体",
        id: "bunny_body_22",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ゲームP/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·本体",
        id: "bunny_body_23",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*だらん/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·本体",
        id: "bunny_body_24",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*本/本体",
        x: 565, y: 179, width: 517, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·本体",
        id: "bunny_body_25",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ゲームS/本体",
        x: 565, y: 179, width: 517, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·本体",
        id: "bunny_body_26",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "图层 97",
        id: "bunny_layer_97",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/フォルダー 33/レイヤー 97",
        x: 630, y: 908, width: 360, height: 291
    },
    {
        img: "res/no-image.png",
        name: "图层 44",
        id: "bunny_layer_44",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/フォルダー 33/レイヤー 44",
        x: 607, y: 894, width: 410, height: 334
    },
    {
        img: "res/no-image.png",
        name: "图层 46",
        id: "bunny_layer_46",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/フォルダー 33/レイヤー 46",
        x: 704, y: 892, width: 345, height: 168
    },
    {
        img: "res/no-image.png",
        name: "图层 25",
        id: "bunny_layer_25",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/フォルダー 33/レイヤー 25",
        x: 973, y: 964, width: 9, height: 15
    },
    {
        img: "res/no-image.png",
        name: "图层 106",
        id: "bunny_layer_106",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/フォルダー 33/レイヤー 106",
        x: 628, y: 906, width: 364, height: 296
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·本体",
        id: "bunny_body_27",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*あおり/本体",
        x: 586, y: 179, width: 507, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·本体",
        id: "bunny_body_28",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*偉そう/本体",
        x: 586, y: 179, width: 507, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·本体",
        id: "bunny_body_29",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*金だよ金/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·本体",
        id: "bunny_body_30",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*任せて/本体",
        x: 586, y: 179, width: 496, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·本体",
        id: "bunny_body_31",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*大仏/本体",
        x: 504, y: 179, width: 578, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·本体",
        id: "bunny_body_32",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ガッツポーズ+α/本体",
        x: 572, y: 179, width: 521, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·本体",
        id: "bunny_body_33",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*飲み物食べ物+α/本体",
        x: 571, y: 179, width: 522, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·本体",
        id: "bunny_body_34",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*OK/本体",
        x: 506, y: 179, width: 587, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·本体",
        id: "bunny_body_35",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*防犯/本体",
        x: 572, y: 179, width: 510, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·本体",
        id: "bunny_body_36",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*モデル立ち/本体",
        x: 586, y: 179, width: 507, height: 2082
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·本体",
        id: "bunny_body_37",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*腕組/本体",
        x: 586, y: 179, width: 496, height: 2082
    }
]);

rowList_init("兔女郎道具", true, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·沙锤",
        id: "bunny_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（绿）",
        id: "bunny_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（青）",
        id: "bunny_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒",
        id: "bunny_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·真人同人志",
        id: "bunny_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·大腿写真集",
        id: "bunny_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·简易同人志",
        id: "bunny_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀",
        id: "bunny_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀（带血）",
        id: "bunny_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·冰棒棍",
        id: "bunny_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·切蒲英棒",
        id: "bunny_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·糖果",
        id: "bunny_candy",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·麦克风",
        id: "bunny_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·能量饮料",
        id: "bunny_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·黑色物质",
        id: "bunny_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·豆沙饼",
        id: "bunny_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·牛奶",
        id: "bunny_milk",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·沙锤",
        id: "bunny_maracas_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（绿）",
        id: "bunny_glowstick_green_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（青）",
        id: "bunny_glowstick_blue_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒",
        id: "bunny_glowstick_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·真人同人志",
        id: "bunny_real_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·大腿写真集",
        id: "bunny_thigh_photobook_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·简易同人志",
        id: "bunny_simple_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀",
        id: "bunny_kitchen_knife_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀（带血）",
        id: "bunny_kitchen_knife_blood_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·冰棒棍",
        id: "bunny_ice_pop_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·切蒲英棒",
        id: "bunny_kiritanpo_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·糖果",
        id: "bunny_candy_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·麦克风",
        id: "bunny_microphone_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·能量饮料",
        id: "bunny_energy_drink_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·黑色物质",
        id: "bunny_dark_substance_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·豆沙饼",
        id: "bunny_zunda_mochi_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·牛奶",
        id: "bunny_milk_2",
        psdName: "きりたん/衣服、ポーズ/服/*バニー/*通常/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    }
]);

rowList_init("斜挎带与围裙姿势", false, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·本体",
        id: "sash_apron_body",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*女の子＋α/本体",
        x: 529, y: 913, width: 611, height: 592
    },
    {
        img: "res/no-image.png",
        name: "双指点·本体",
        id: "sash_apron_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*☚☚/本体",
        x: 465, y: 913, width: 556, height: 592
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·本体",
        id: "sash_apron_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*👍👍＋α/本体",
        x: 542, y: 913, width: 479, height: 592
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·本体",
        id: "sash_apron_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ゲームP/本体",
        x: 589, y: 913, width: 446, height: 592
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "sash_apron_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*だらん/本体",
        x: 594, y: 913, width: 441, height: 646
    },
    {
        img: "res/no-image.png",
        name: "书本·本体",
        id: "sash_apron_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*本/本体",
        x: 583, y: 913, width: 452, height: 592
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·本体",
        id: "sash_apron_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ゲームS/本体",
        x: 583, y: 913, width: 452, height: 592
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·本体",
        id: "sash_apron_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*おねだり+α/本体",
        x: 594, y: 906, width: 407, height: 599
    },
    {
        img: "res/no-image.png",
        name: "挑衅·本体",
        id: "sash_apron_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*あおり/本体",
        x: 594, y: 853, width: 499, height: 652
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "sash_apron_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*偉そう/本体",
        x: 594, y: 913, width: 499, height: 592
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·本体",
        id: "sash_apron_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*金だよ金/本体",
        x: 594, y: 913, width: 441, height: 592
    },
    {
        img: "res/no-image.png",
        name: "交给我·本体",
        id: "sash_apron_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*任せて/本体",
        x: 594, y: 913, width: 441, height: 592
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·本体",
        id: "sash_apron_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*大仏/本体",
        x: 504, y: 893, width: 531, height: 612
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·本体",
        id: "sash_apron_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ガッツポーズ+α/本体",
        x: 577, y: 913, width: 516, height: 592
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·本体",
        id: "sash_apron_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*飲み物食べ物+α/本体",
        x: 571, y: 913, width: 522, height: 592
    },
    {
        img: "res/no-image.png",
        name: "OK手势·本体",
        id: "sash_apron_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*OK/本体",
        x: 506, y: 893, width: 587, height: 612
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·本体",
        id: "sash_apron_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*防犯/本体",
        x: 577, y: 913, width: 458, height: 592
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·本体",
        id: "sash_apron_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*モデル立ち/本体",
        x: 594, y: 913, width: 499, height: 592
    },
    {
        img: "res/no-image.png",
        name: "抱臂·本体",
        id: "sash_apron_body_19",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*腕組/本体",
        x: 594, y: 913, width: 427, height: 592
    }
]);

rowList_init("斜挎带与围裙道具", true, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·围裙",
        id: "sash_apron_apron",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*女の子＋α/前掛け",
        x: 627, y: 1095, width: 349, height: 505
    },
    {
        img: "res/no-image.png",
        name: "沙锤",
        id: "sash_apron_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "双指点·围裙",
        id: "sash_apron_apron_2",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*☚☚/前掛け",
        x: 627, y: 1095, width: 349, height: 505
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·围裙",
        id: "sash_apron_apron_3",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*👍👍＋α/前掛け",
        x: 627, y: 1095, width: 349, height: 505
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（绿）",
        id: "sash_apron_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（青）",
        id: "sash_apron_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "荧光棒",
        id: "sash_apron_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "围裙图层 421",
        id: "sash_apron_apron_layer_421",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ゲームP/前掛けレイヤー 421",
        x: 627, y: 1096, width: 345, height: 500
    },
    {
        img: "res/no-image.png",
        name: "垂手·围裙",
        id: "sash_apron_apron_4",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*だらん/前掛け",
        x: 627, y: 1095, width: 345, height: 505
    },
    {
        img: "res/no-image.png",
        name: "书本·围裙",
        id: "sash_apron_apron_5",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*本/前掛け",
        x: 627, y: 1097, width: 345, height: 499
    },
    {
        img: "res/no-image.png",
        name: "真人同人志",
        id: "sash_apron_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "大腿写真集",
        id: "sash_apron_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "简易同人志",
        id: "sash_apron_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·围裙",
        id: "sash_apron_apron_6",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ゲームS/前掛け",
        x: 627, y: 1107, width: 341, height: 489
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·围裙",
        id: "sash_apron_apron_7",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*おねだり+α/前掛け",
        x: 627, y: 1095, width: 345, height: 501
    },
    {
        img: "res/no-image.png",
        name: "菜刀",
        id: "sash_apron_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "菜刀（带血）",
        id: "sash_apron_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "挑衅·围裙",
        id: "sash_apron_apron_8",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*あおり/前掛け",
        x: 627, y: 1095, width: 345, height: 501
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·围裙",
        id: "sash_apron_apron_9",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*偉そう/前掛け",
        x: 627, y: 1095, width: 345, height: 501
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·围裙",
        id: "sash_apron_apron_10",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*金だよ金/前掛け",
        x: 620, y: 1049, width: 373, height: 548
    },
    {
        img: "res/no-image.png",
        name: "交给我·围裙",
        id: "sash_apron_apron_11",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*任せて/前掛け",
        x: 618, y: 1048, width: 373, height: 548
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·围裙",
        id: "sash_apron_apron_12",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*大仏/前掛け",
        x: 627, y: 1048, width: 364, height: 548
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·围裙",
        id: "sash_apron_apron_13",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ガッツポーズ+α/前掛け",
        x: 627, y: 1048, width: 374, height: 548
    },
    {
        img: "res/no-image.png",
        name: "冰棒",
        id: "sash_apron_ice_candy",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ガッツポーズ+α/アイテム/*アイスキャンディー",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "sash_apron_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "糖果",
        id: "sash_apron_candy",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "sash_apron_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·围裙",
        id: "sash_apron_apron_14",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*飲み物食べ物+α/前掛け",
        x: 627, y: 1048, width: 373, height: 548
    },
    {
        img: "res/no-image.png",
        name: "能量饮料",
        id: "sash_apron_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "黑色物质",
        id: "sash_apron_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "豆沙饼",
        id: "sash_apron_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "牛奶",
        id: "sash_apron_milk",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "OK手势·围裙图层",
        id: "sash_apron_apron_layer_a",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*OK/前掛けイヤー ",
        x: 627, y: 1048, width: 373, height: 548
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·围裙",
        id: "sash_apron_apron_15",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*防犯/前掛け",
        x: 627, y: 1048, width: 364, height: 548
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·围裙",
        id: "sash_apron_apron_16",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*モデル立ち/前掛け",
        x: 627, y: 1048, width: 374, height: 548
    },
    {
        img: "res/no-image.png",
        name: "抱臂·围裙图层",
        id: "sash_apron_apron_layer_b",
        psdName: "きりたん/衣服、ポーズ/服/*たすき掛け&前掛け/*腕組/前掛けレイヤー ",
        x: 627, y: 1048, width: 344, height: 548
    }
]);

rowList_init("宽松T恤姿势", false, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·本体",
        id: "baggy_tshirt_body",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/本体",
        x: 528, y: 888, width: 611, height: 573
    },
    {
        img: "res/no-image.png",
        name: "双指点",
        id: "baggy_tshirt_double_point",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*☚☚/*☚☚",
        x: 465, y: 916, width: 776, height: 546
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·本体",
        id: "baggy_tshirt_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/本体",
        x: 542, y: 916, width: 699, height: 546
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·本体",
        id: "baggy_tshirt_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP/本体",
        x: 589, y: 889, width: 540, height: 573
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手·本体",
        id: "baggy_tshirt_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*だらん/本体",
        x: 628, y: 889, width: 501, height: 670
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·本体",
        id: "baggy_tshirt_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/本体",
        x: 583, y: 917, width: 448, height: 545
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·本体",
        id: "baggy_tshirt_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS/本体",
        x: 583, y: 917, width: 448, height: 545
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·本体",
        id: "baggy_tshirt_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/本体",
        x: 628, y: 906, width: 613, height: 556
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·本体",
        id: "baggy_tshirt_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*あおり/本体",
        x: 628, y: 853, width: 465, height: 609
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·本体",
        id: "baggy_tshirt_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*偉そう/本体",
        x: 604, y: 918, width: 489, height: 544
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·本体",
        id: "baggy_tshirt_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金/本体",
        x: 604, y: 917, width: 427, height: 545
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·本体",
        id: "baggy_tshirt_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*任せて/本体",
        x: 604, y: 917, width: 427, height: 545
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·本体",
        id: "baggy_tshirt_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*大仏/本体",
        x: 504, y: 893, width: 527, height: 569
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·本体",
        id: "baggy_tshirt_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/本体",
        x: 577, y: 918, width: 516, height: 544
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·本体",
        id: "baggy_tshirt_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/本体",
        x: 571, y: 918, width: 522, height: 544
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·本体",
        id: "baggy_tshirt_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*OK/本体",
        x: 504, y: 893, width: 587, height: 569
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·本体",
        id: "baggy_tshirt_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*防犯/本体",
        x: 577, y: 917, width: 454, height: 545
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·本体",
        id: "baggy_tshirt_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち/本体",
        x: 628, y: 918, width: 465, height: 544
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·本体",
        id: "baggy_tshirt_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*腕組/本体",
        x: 628, y: 916, width: 613, height: 546
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·本体",
        id: "baggy_tshirt_body_19",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*女の子＋α/本体",
        x: 529, y: 889, width: 611, height: 573
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·本体",
        id: "baggy_tshirt_body_20",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*☚☚/本体",
        x: 465, y: 916, width: 776, height: 546
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·本体",
        id: "baggy_tshirt_body_21",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/本体",
        x: 542, y: 916, width: 699, height: 546
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握",
        id: "baggy_tshirt_game_landscape",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームP/*ゲームP",
        x: 589, y: 935, width: 406, height: 290
    },
    {
        img: "res/no-image.png",
        name: "垂手",
        id: "baggy_tshirt_dangling",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*だらん/*だらん",
        x: 644, y: 938, width: 354, height: 621
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·本体",
        id: "baggy_tshirt_body_22",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/本体",
        x: 583, y: 917, width: 448, height: 545
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·本体",
        id: "baggy_tshirt_body_23",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームS/本体",
        x: 583, y: 917, width: 448, height: 545
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·本体",
        id: "baggy_tshirt_body_24",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/本体",
        x: 628, y: 916, width: 613, height: 546
    },
    {
        img: "res/no-image.png",
        name: "图层 97",
        id: "baggy_tshirt_layer_97",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/フォルダー 33/レイヤー 97",
        x: 630, y: 908, width: 360, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·分组 33·图层 44",
        id: "baggy_tshirt_layer_44",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/フォルダー 33/レイヤー 44",
        x: 607, y: 894, width: 410, height: 334
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·分组 33·图层 46",
        id: "baggy_tshirt_layer_46",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/フォルダー 33/レイヤー 46",
        x: 704, y: 892, width: 345, height: 168
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·分组 33·图层 25",
        id: "baggy_tshirt_layer_25",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/フォルダー 33/レイヤー 25",
        x: 973, y: 964, width: 9, height: 15
    },
    {
        img: "res/no-image.png",
        name: "图层 106",
        id: "baggy_tshirt_layer_106",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/フォルダー 33/レイヤー 106",
        x: 628, y: 906, width: 364, height: 296
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·本体",
        id: "baggy_tshirt_body_25",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*あおり/本体",
        x: 628, y: 853, width: 465, height: 609
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·本体",
        id: "baggy_tshirt_body_26",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*偉そう/本体",
        x: 600, y: 918, width: 493, height: 544
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·本体",
        id: "baggy_tshirt_body_27",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*金だよ金/本体",
        x: 600, y: 917, width: 431, height: 545
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·本体",
        id: "baggy_tshirt_body_28",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*任せて/本体",
        x: 600, y: 917, width: 431, height: 545
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·本体",
        id: "baggy_tshirt_body_29",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*大仏/本体",
        x: 504, y: 893, width: 527, height: 569
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·本体",
        id: "baggy_tshirt_body_30",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/本体",
        x: 577, y: 918, width: 516, height: 544
    },
    {
        img: "res/no-image.png",
        name: "图层 96",
        id: "baggy_tshirt_layer_96",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/4/レイヤー 96",
        x: 886, y: 934, width: 204, height: 397
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·四·图层 44",
        id: "baggy_tshirt_layer_44_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/4/レイヤー 44",
        x: 789, y: 934, width: 330, height: 417
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·四·图层 46",
        id: "baggy_tshirt_layer_46_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/4/レイヤー 46",
        x: 756, y: 880, width: 307, height: 161
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·四·图层 25",
        id: "baggy_tshirt_layer_25_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/4/レイヤー 25",
        x: 966, y: 951, width: 11, height: 13
    },
    {
        img: "res/no-image.png",
        name: "图层 91",
        id: "baggy_tshirt_layer_91",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/4/レイヤー 91",
        x: 884, y: 942, width: 209, height: 391
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·本体",
        id: "baggy_tshirt_body_31",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/本体",
        x: 571, y: 918, width: 522, height: 544
    },
    {
        img: "res/no-image.png",
        name: "OK手势",
        id: "baggy_tshirt_ok",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*OK/*OK",
        x: 506, y: 893, width: 587, height: 569
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·本体",
        id: "baggy_tshirt_body_32",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*防犯/本体",
        x: 577, y: 917, width: 454, height: 545
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·本体",
        id: "baggy_tshirt_body_33",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*モデル立ち/本体",
        x: 628, y: 918, width: 465, height: 544
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·本体",
        id: "baggy_tshirt_body_34",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*腕組/本体",
        x: 628, y: 916, width: 371, height: 546
    }
]);

rowList_init("宽松T恤道具", true, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·沙锤",
        id: "baggy_tshirt_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/マラカス",
        x: 521, y: 857, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/文字/*理解らされたら 負け",
        x: 662, y: 1085, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/文字/*11才 学生です。",
        x: 662, y: 1081, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/文字/*じょん。",
        x: 662, y: 1073, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*☚☚/文字/*理解らされたら 負け",
        x: 663, y: 1087, width: 194, height: 278
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*☚☚/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*☚☚/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_3",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/文字/*理解らされたら 負け",
        x: 661, y: 1087, width: 194, height: 278
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_3",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_3",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（绿）",
        id: "baggy_tshirt_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（青）",
        id: "baggy_tshirt_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒",
        id: "baggy_tshirt_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_4",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_4",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP/文字/*11才 学生です。",
        x: 663, y: 1088, width: 203, height: 277
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_4",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP/文字/*じょん。",
        x: 663, y: 1085, width: 167, height: 308
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_5",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*だらん/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_5",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*だらん/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_5",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*だらん/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_6",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_6",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_6",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/文字/*じょん。",
        x: 663, y: 1074, width: 152, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·真人同人志",
        id: "baggy_tshirt_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·大腿写真集",
        id: "baggy_tshirt_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·简易同人志",
        id: "baggy_tshirt_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_7",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS/文字/*理解らされたら 負け",
        x: 661, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_7",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_7",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS/文字/*じょん。",
        x: 663, y: 1074, width: 156, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_8",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 199, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_8",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/文字/*11才 学生です。",
        x: 662, y: 1081, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_8",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/文字/*じょん。",
        x: 662, y: 1073, width: 156, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀",
        id: "baggy_tshirt_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀（带血）",
        id: "baggy_tshirt_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_9",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*あおり/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_9",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*あおり/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_9",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*あおり/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_10",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*偉そう/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_10",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*偉そう/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_10",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*偉そう/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_11",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_11",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金/文字/*11才 学生です。",
        x: 663, y: 1082, width: 203, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_11",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金/文字/*じょん。",
        x: 661, y: 1075, width: 167, height: 318
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_12",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*任せて/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_12",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*任せて/文字/*11才 学生です。",
        x: 663, y: 1085, width: 203, height: 280
    },
    {
        img: "res/no-image.png",
        name: "文字「ょん。」",
        id: "baggy_tshirt_text_yon",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*任せて/文字/*ょん。",
        x: 663, y: 1074, width: 167, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_13",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*大仏/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_13",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*大仏/文字/*11才 学生です。",
        x: 663, y: 1082, width: 203, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_12",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*大仏/文字/*じょん。",
        x: 663, y: 1075, width: 167, height: 318
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_14",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_14",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_13",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·冰棒棍",
        id: "baggy_tshirt_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·切蒲英棒",
        id: "baggy_tshirt_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·糖果",
        id: "baggy_tshirt_candy",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·麦克风",
        id: "baggy_tshirt_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_15",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_15",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_14",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/文字/*じょん。",
        x: 661, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·能量饮料",
        id: "baggy_tshirt_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·黑色物质",
        id: "baggy_tshirt_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·豆沙饼",
        id: "baggy_tshirt_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·牛奶",
        id: "baggy_tshirt_milk",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_16",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*OK/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_16",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*OK/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_15",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*OK/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_17",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*防犯/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_17",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*防犯/文字/*11才 学生です。",
        x: 663, y: 1085, width: 203, height: 280
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_16",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*防犯/文字/*じょん。",
        x: 663, y: 1075, width: 167, height: 318
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_18",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_18",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_17",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_19",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*腕組/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 198, height: 279
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_19",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*腕組/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_18",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*日焼け腕（素体”日焼け”を表示してください）/*腕組/文字/*じょん。",
        x: 663, y: 1074, width: 171, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·沙锤",
        id: "baggy_tshirt_maracas_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_20",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*女の子＋α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_20",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*女の子＋α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_19",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*女の子＋α/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_21",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*☚☚/文字/*理解らされたら 負け",
        x: 663, y: 1087, width: 194, height: 278
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_21",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*☚☚/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_20",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*☚☚/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_22",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/文字/*理解らされたら 負け",
        x: 663, y: 1087, width: 194, height: 278
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_22",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_21",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/文字/*じょん。",
        x: 662, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（绿）",
        id: "baggy_tshirt_glowstick_green_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（青）",
        id: "baggy_tshirt_glowstick_blue_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒",
        id: "baggy_tshirt_glowstick_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·本体",
        id: "baggy_tshirt_body_35",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームP/本体",
        x: 628, y: 889, width: 501, height: 573
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_23",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームP/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_23",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームP/文字/*11才 学生です。",
        x: 663, y: 1088, width: 203, height: 277
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_22",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームP/文字/*じょん。",
        x: 663, y: 1085, width: 167, height: 308
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·本体",
        id: "baggy_tshirt_body_36",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*だらん/本体",
        x: 628, y: 889, width: 501, height: 573
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_24",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*だらん/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_24",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*だらん/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_23",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*だらん/文字/*じょん。",
        x: 662, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_25",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_25",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_24",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/文字/*じょん。",
        x: 663, y: 1074, width: 152, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·真人同人志",
        id: "baggy_tshirt_real_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·大腿写真集",
        id: "baggy_tshirt_thigh_photobook_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·简易同人志",
        id: "baggy_tshirt_simple_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_26",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームS/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_26",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームS/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_25",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ゲームS/文字/*じょん。",
        x: 662, y: 1074, width: 156, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_27",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 199, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_27",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_26",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/文字/*じょん。",
        x: 663, y: 1074, width: 156, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀",
        id: "baggy_tshirt_kitchen_knife_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀（带血）",
        id: "baggy_tshirt_kitchen_knife_blood_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_28",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*あおり/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_28",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*あおり/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_27",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*あおり/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_29",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*偉そう/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_29",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*偉そう/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_28",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*偉そう/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_30",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*金だよ金/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_30",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*金だよ金/文字/*11才 学生です。",
        x: 663, y: 1082, width: 203, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_29",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*金だよ金/文字/*じょん。",
        x: 662, y: 1075, width: 167, height: 318
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_31",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*任せて/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_31",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*任せて/文字/*11才 学生です。",
        x: 663, y: 1085, width: 203, height: 280
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_30",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*任せて/文字/*じょん。",
        x: 663, y: 1074, width: 167, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_32",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*大仏/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_32",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*大仏/文字/*11才 学生です。",
        x: 663, y: 1082, width: 203, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_31",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*大仏/文字/*じょん。",
        x: 663, y: 1075, width: 167, height: 318
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_33",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_33",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_32",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·冰棒棍",
        id: "baggy_tshirt_ice_pop_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·切蒲英棒",
        id: "baggy_tshirt_kiritanpo_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·糖果",
        id: "baggy_tshirt_candy_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·麦克风",
        id: "baggy_tshirt_microphone_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_34",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_34",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_33",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·能量饮料",
        id: "baggy_tshirt_energy_drink_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·黑色物质",
        id: "baggy_tshirt_dark_substance_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·豆沙饼",
        id: "baggy_tshirt_zunda_mochi_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·牛奶",
        id: "baggy_tshirt_milk_2",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_35",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*OK/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_35",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*OK/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_34",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*OK/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_36",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*防犯/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_36",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*防犯/文字/*11才 学生です。",
        x: 663, y: 1085, width: 203, height: 280
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_35",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*防犯/文字/*じょん。",
        x: 663, y: 1075, width: 167, height: 318
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_37",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*モデル立ち/文字/*理解らされたら 負け",
        x: 663, y: 1086, width: 200, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_37",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*モデル立ち/文字/*11才 学生です。",
        x: 663, y: 1082, width: 204, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_36",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*モデル立ち/文字/*じょん。",
        x: 663, y: 1074, width: 172, height: 319
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·文字图层·文字「被理解就输了」",
        id: "baggy_tshirt_text_understood_lose_38",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*腕組/文字/*理解らされたら 負け",
        x: 661, y: 1086, width: 198, height: 279
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·文字图层·文字「11岁学生」",
        id: "baggy_tshirt_text_11_student_38",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*腕組/文字/*11才 学生です。",
        x: 663, y: 1082, width: 202, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·文字图层·文字「じょん。」",
        id: "baggy_tshirt_text_jon_37",
        psdName: "きりたん/衣服、ポーズ/服/*だるT/*通常/*腕組/文字/*じょん。",
        x: 663, y: 1074, width: 171, height: 319
    }
]);

rowList_init("连衣裙姿势", false, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·本体",
        id: "one_piece_body",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*女の子+α/本体",
        x: 528, y: 905, width: 611, height: 815
    },
    {
        img: "res/no-image.png",
        name: "双点赞",
        id: "one_piece_double_thumbs",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*☚☚/👍👍",
        x: 465, y: 905, width: 668, height: 815
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·本体",
        id: "one_piece_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*👍👍+α/本体",
        x: 542, y: 905, width: 591, height: 815
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·本体",
        id: "one_piece_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ゲームP/本体",
        x: 589, y: 905, width: 544, height: 815
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "one_piece_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*だらん/本体",
        x: 610, y: 905, width: 523, height: 815
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·本体",
        id: "one_piece_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*本+α/本体",
        x: 583, y: 905, width: 550, height: 815
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·本体",
        id: "one_piece_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ゲームS/本体",
        x: 583, y: 905, width: 550, height: 815
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·本体",
        id: "one_piece_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*おねだり+α/本体",
        x: 610, y: 905, width: 523, height: 815
    },
    {
        img: "res/no-image.png",
        name: "挑衅·本体",
        id: "one_piece_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*あおり/本体",
        x: 610, y: 853, width: 523, height: 867
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "one_piece_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*偉そう/本体",
        x: 600, y: 905, width: 533, height: 815
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·本体",
        id: "one_piece_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*金だよ金/本体",
        x: 600, y: 905, width: 533, height: 815
    },
    {
        img: "res/no-image.png",
        name: "交给我·本体",
        id: "one_piece_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*任せて/本体",
        x: 600, y: 905, width: 533, height: 815
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·本体",
        id: "one_piece_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*大仏/本体",
        x: 504, y: 893, width: 629, height: 827
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·本体",
        id: "one_piece_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ガッツポーズ+α/本体",
        x: 577, y: 905, width: 556, height: 815
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·本体",
        id: "one_piece_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*飲み物食べ物+α/本体",
        x: 571, y: 905, width: 562, height: 815
    },
    {
        img: "res/no-image.png",
        name: "OK手势·本体",
        id: "one_piece_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*OK/本体",
        x: 504, y: 893, width: 629, height: 827
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·本体",
        id: "one_piece_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*防犯/本体",
        x: 577, y: 905, width: 556, height: 815
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·本体",
        id: "one_piece_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*モデル立ち/本体",
        x: 610, y: 905, width: 523, height: 815
    },
    {
        img: "res/no-image.png",
        name: "抱臂·本体",
        id: "one_piece_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*腕組/本体",
        x: 610, y: 905, width: 523, height: 815
    }
]);

rowList_init("连衣裙道具", true, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·书包背带",
        id: "one_piece_schoolbag_strap",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*女の子+α/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "沙锤",
        id: "one_piece_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*女の子+α/マラカス",
        x: 521, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "双指点·书包背带",
        id: "one_piece_schoolbag_strap_2",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*☚☚/ランドセルベルト",
        x: 702, y: 906, width: 305, height: 394
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·书包背带",
        id: "one_piece_schoolbag_strap_3",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*👍👍+α/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（绿）",
        id: "one_piece_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*👍👍+α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（青）",
        id: "one_piece_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*👍👍+α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "荧光棒",
        id: "one_piece_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*👍👍+α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·书包背带",
        id: "one_piece_schoolbag_strap_4",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ゲームP/ランドセルベルト",
        x: 707, y: 911, width: 300, height: 389
    },
    {
        img: "res/no-image.png",
        name: "垂手·书包背带",
        id: "one_piece_schoolbag_strap_5",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*だらん/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·书包背带",
        id: "one_piece_schoolbag_strap_6",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*本+α/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "真人同人志",
        id: "one_piece_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*本+α/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "大腿写真集",
        id: "one_piece_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*本+α/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "简易同人志",
        id: "one_piece_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*本+α/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·书包背带",
        id: "one_piece_schoolbag_strap_7",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ゲームS/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·书包背带",
        id: "one_piece_schoolbag_strap_8",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*おねだり+α/ランドセルベルト",
        x: 743, y: 911, width: 264, height: 389
    },
    {
        img: "res/no-image.png",
        name: "菜刀",
        id: "one_piece_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "菜刀（带血）",
        id: "one_piece_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "挑衅·书包背带",
        id: "one_piece_schoolbag_strap_9",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*あおり/ランドセルベルト",
        x: 748, y: 911, width: 259, height: 389
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·书包背带",
        id: "one_piece_schoolbag_strap_10",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*偉そう/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·书包背带",
        id: "one_piece_schoolbag_strap_11",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*金だよ金/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "交给我·书包背带",
        id: "one_piece_schoolbag_strap_12",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*任せて/ランドセルベルト",
        x: 703, y: 911, width: 304, height: 389
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·书包背带",
        id: "one_piece_schoolbag_strap_13",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*大仏/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·书包背带",
        id: "one_piece_schoolbag_strap_14",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ガッツポーズ+α/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "冰棒棍",
        id: "one_piece_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 587, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "one_piece_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 572, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "糖果",
        id: "one_piece_candy",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 572, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "one_piece_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*ガッツポーズ+α/アイテム/*マイク",
        x: 576, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·书包背带",
        id: "one_piece_schoolbag_strap_15",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*飲み物食べ物+α/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "能量饮料",
        id: "one_piece_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*飲み物食べ物+α/アイテム/*エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "黑色物质",
        id: "one_piece_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*飲み物食べ物+α/アイテム/*黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "豆沙饼",
        id: "one_piece_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*飲み物食べ物+α/アイテム/*ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "牛奶",
        id: "one_piece_milk",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*飲み物食べ物+α/アイテム/*牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "OK手势·书包背带",
        id: "one_piece_schoolbag_strap_16",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*OK/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·书包背带",
        id: "one_piece_schoolbag_strap_17",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*防犯/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·书包背带",
        id: "one_piece_schoolbag_strap_18",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*モデル立ち/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    },
    {
        img: "res/no-image.png",
        name: "抱臂·书包背带",
        id: "one_piece_schoolbag_strap_19",
        psdName: "きりたん/衣服、ポーズ/服/*ワンピース/*腕組/ランドセルベルト",
        x: 702, y: 911, width: 305, height: 389
    }
]);

rowList_init("和服（丰满）姿势", false, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·本体",
        id: "kimono_busty_body",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*女の子＋α/本体",
        x: 529, y: 913, width: 611, height: 668
    },
    {
        img: "res/no-image.png",
        name: "翻转",
        id: "kimono_busty_flip",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*女の子＋α/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "书包背带",
        id: "kimono_busty_schoolbag_strap",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*女の子＋α/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 293
    },
    {
        img: "res/no-image.png",
        name: "沙锤",
        id: "kimono_busty_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*女の子＋α/マラカス",
        x: 521, y: 857, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "双指点·本体",
        id: "kimono_busty_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*☚☚/本体",
        x: 465, y: 913, width: 544, height: 592
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·本体",
        id: "kimono_busty_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*👍👍＋α/本体",
        x: 542, y: 913, width: 467, height: 592
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·本体",
        id: "kimono_busty_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ゲームP/本体",
        x: 589, y: 913, width: 433, height: 610
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "kimono_busty_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*だらん/本体",
        x: 594, y: 913, width: 474, height: 776
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·本体",
        id: "kimono_busty_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*本+α/本体",
        x: 583, y: 913, width: 446, height: 595
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·本体",
        id: "kimono_busty_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ゲームS/本体",
        x: 583, y: 913, width: 446, height: 611
    },
    {
        img: "res/no-image.png",
        name: "图层 304",
        id: "kimono_busty_layer_304",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*おねだり+α/レイヤー 304",
        x: 594, y: 906, width: 412, height: 629
    },
    {
        img: "res/no-image.png",
        name: "挑衅·本体",
        id: "kimono_busty_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*煽り/本体",
        x: 594, y: 853, width: 511, height: 716
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "kimono_busty_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*偉そう/本体",
        x: 594, y: 913, width: 511, height: 657
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·本体",
        id: "kimono_busty_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*金だよ金/本体",
        x: 594, y: 913, width: 428, height: 657
    },
    {
        img: "res/no-image.png",
        name: "交给我·本体",
        id: "kimono_busty_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*任せて/本体",
        x: 594, y: 913, width: 428, height: 657
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·本体",
        id: "kimono_busty_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*大仏/本体",
        x: 504, y: 893, width: 518, height: 631
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·本体",
        id: "kimono_busty_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/本体",
        x: 577, y: 913, width: 528, height: 656
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·本体",
        id: "kimono_busty_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/本体",
        x: 571, y: 913, width: 534, height: 656
    },
    {
        img: "res/no-image.png",
        name: "OK手势·本体",
        id: "kimono_busty_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*OK/本体",
        x: 504, y: 893, width: 601, height: 676
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·本体",
        id: "kimono_busty_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*防犯/本体",
        x: 577, y: 913, width: 445, height: 611
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·本体",
        id: "kimono_busty_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*モデル立ち/本体",
        x: 594, y: 913, width: 511, height: 776
    }
]);

rowList_init("和服（丰满）道具", true, [
    {
        img: "res/no-image.png",
        name: "双指点·翻转",
        id: "kimono_busty_flip_2",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*☚☚/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "双指点·书包背带",
        id: "kimono_busty_schoolbag_strap_2",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*☚☚/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 248
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·翻转",
        id: "kimono_busty_flip_3",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*👍👍＋α/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·书包背带",
        id: "kimono_busty_schoolbag_strap_3",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*👍👍＋α/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 248
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（绿）",
        id: "kimono_busty_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 475, y: 800, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（青）",
        id: "kimono_busty_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 474, y: 796, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "荧光棒",
        id: "kimono_busty_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*👍👍＋α/アイテム/*Jコン",
        x: 538, y: 944, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·翻转",
        id: "kimono_busty_flip_4",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ゲームP/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·书包背带",
        id: "kimono_busty_schoolbag_strap_4",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ゲームP/ランドセルベルト",
        x: 745, y: 907, width: 210, height: 226
    },
    {
        img: "res/no-image.png",
        name: "垂手·翻转",
        id: "kimono_busty_flip_5",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*だらん/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "垂手·书包背带",
        id: "kimono_busty_schoolbag_strap_5",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*だらん/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 293
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·翻转",
        id: "kimono_busty_flip_6",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*本+α/反転",
        x: 683, y: 1235, width: 67, height: 59
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·书包背带",
        id: "kimono_busty_schoolbag_strap_6",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*本+α/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 293
    },
    {
        img: "res/no-image.png",
        name: "真人同人志",
        id: "kimono_busty_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*本+α/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "大腿写真集",
        id: "kimono_busty_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*本+α/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "简易同人志",
        id: "kimono_busty_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*本+α/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·翻转",
        id: "kimono_busty_flip_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ゲームS/反転",
        x: 683, y: 1185, width: 67, height: 109
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·书包背带",
        id: "kimono_busty_schoolbag_strap_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ゲームS/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 293
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·翻转",
        id: "kimono_busty_flip_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*おねだり+α/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·书包背带",
        id: "kimono_busty_schoolbag_strap_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*おねだり+α/ランドセルベルト",
        x: 745, y: 906, width: 219, height: 293
    },
    {
        img: "res/no-image.png",
        name: "菜刀",
        id: "kimono_busty_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*おねだり+α/アイテム/*包丁",
        x: 586, y: 726, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "菜刀（带血）",
        id: "kimono_busty_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 726, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "挑衅·翻转",
        id: "kimono_busty_flip_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*煽り/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "挑衅·书包背带",
        id: "kimono_busty_schoolbag_strap_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*煽り/ランドセルベルト",
        x: 751, y: 906, width: 213, height: 293
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·翻转",
        id: "kimono_busty_flip_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*偉そう/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·书包背带",
        id: "kimono_busty_schoolbag_strap_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*偉そう/ランドセルベルト",
        x: 744, y: 906, width: 220, height: 293
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·翻转",
        id: "kimono_busty_flip_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*金だよ金/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·书包背带",
        id: "kimono_busty_schoolbag_strap_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*金だよ金/ランドセルベルト",
        x: 744, y: 906, width: 220, height: 217
    },
    {
        img: "res/no-image.png",
        name: "交给我·翻转",
        id: "kimono_busty_flip_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*任せて/反転",
        x: 683, y: 1168, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "交给我·书包背带",
        id: "kimono_busty_schoolbag_strap_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*任せて/ランドセルベルト",
        x: 744, y: 907, width: 220, height: 217
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·翻转",
        id: "kimono_busty_flip_13",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*大仏/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·书包背带",
        id: "kimono_busty_schoolbag_strap_13",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*大仏/ランドセルベルト",
        x: 744, y: 906, width: 220, height: 217
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·翻转",
        id: "kimono_busty_flip_14",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·书包背带",
        id: "kimono_busty_schoolbag_strap_14",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/ランドセルベルト",
        x: 642, y: 905, width: 322, height: 292
    },
    {
        img: "res/no-image.png",
        name: "冰棒棍",
        id: "kimono_busty_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 587, y: 877, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "kimono_busty_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 572, y: 886, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "糖果",
        id: "kimono_busty_candy",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 572, y: 871, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "kimono_busty_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*ガッツポーズ+α/アイテム/*マイク",
        x: 576, y: 895, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·翻转",
        id: "kimono_busty_flip_15",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·书包背带",
        id: "kimono_busty_schoolbag_strap_15",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/ランドセルベルト",
        x: 642, y: 905, width: 322, height: 292
    },
    {
        img: "res/no-image.png",
        name: "能量饮料",
        id: "kimono_busty_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/アイテム/*エナジードリンク",
        x: 554, y: 892, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "黑色物质",
        id: "kimono_busty_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/アイテム/*黒い何か",
        x: 565, y: 895, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "豆沙饼",
        id: "kimono_busty_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/アイテム/*ずんだもち",
        x: 578, y: 928, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "牛奶",
        id: "kimono_busty_milk",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*飲み物食べ物＋α/アイテム/*牛乳",
        x: 552, y: 890, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "OK手势·翻转",
        id: "kimono_busty_flip_16",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*OK/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "OK手势·书包背带",
        id: "kimono_busty_schoolbag_strap_16",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*OK/ランドセルベルト",
        x: 642, y: 905, width: 322, height: 292
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·翻转",
        id: "kimono_busty_flip_17",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*防犯/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·书包背带",
        id: "kimono_busty_schoolbag_strap_17",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*防犯/ランドセルベルト",
        x: 642, y: 905, width: 322, height: 212
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·翻转",
        id: "kimono_busty_flip_18",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*モデル立ち/反転",
        x: 683, y: 1167, width: 67, height: 127
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·书包背带",
        id: "kimono_busty_schoolbag_strap_18",
        psdName: "きりたん/衣服、ポーズ/服/*和服巨乳/*モデル立ち/ランドセルベルト",
        x: 744, y: 906, width: 220, height: 293
    }
]);

rowList_init("和服姿势", false, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·本体",
        id: "kimono_body",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*女の子＋α/本体",
        x: 529, y: 913, width: 611, height: 668
    },
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·翻转",
        id: "kimono_flip",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*女の子＋α/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·书包背带",
        id: "kimono_schoolbag_strap",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*女の子＋α/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 288
    },
    {
        img: "res/no-image.png",
        name: "沙锤",
        id: "kimono_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*女の子＋α/マラカス",
        x: 521, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "双指点·本体",
        id: "kimono_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*☚☚/本体",
        x: 465, y: 913, width: 544, height: 592
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·本体",
        id: "kimono_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*👍👍＋α/本体",
        x: 542, y: 913, width: 467, height: 592
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·本体",
        id: "kimono_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ゲームP/本体",
        x: 589, y: 913, width: 433, height: 610
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "kimono_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*だらん/本体",
        x: 594, y: 913, width: 474, height: 776
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·本体",
        id: "kimono_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*本+α/本体",
        x: 583, y: 913, width: 446, height: 595
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·本体",
        id: "kimono_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ゲームS/本体",
        x: 583, y: 913, width: 446, height: 611
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·本体",
        id: "kimono_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*おねだり＋α/本体",
        x: 594, y: 906, width: 412, height: 629
    },
    {
        img: "res/no-image.png",
        name: "挑衅·本体",
        id: "kimono_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*煽り/本体",
        x: 594, y: 853, width: 511, height: 716
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "kimono_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*偉そう/本体",
        x: 594, y: 913, width: 511, height: 657
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·本体",
        id: "kimono_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*金だよ金/本体",
        x: 594, y: 913, width: 428, height: 657
    },
    {
        img: "res/no-image.png",
        name: "交给我·本体",
        id: "kimono_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*任せて/本体",
        x: 594, y: 913, width: 428, height: 657
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·本体",
        id: "kimono_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*大仏/本体",
        x: 504, y: 893, width: 518, height: 631
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·本体",
        id: "kimono_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/本体",
        x: 577, y: 913, width: 528, height: 656
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·本体",
        id: "kimono_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/本体",
        x: 571, y: 913, width: 534, height: 656
    },
    {
        img: "res/no-image.png",
        name: "OK手势·本体",
        id: "kimono_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*OK/本体",
        x: 504, y: 893, width: 601, height: 676
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·本体",
        id: "kimono_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*防犯/本体",
        x: 577, y: 913, width: 445, height: 611
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·本体",
        id: "kimono_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*モデル立ち/本体",
        x: 594, y: 913, width: 511, height: 776
    },
    {
        img: "res/no-image.png",
        name: "抱臂·本体",
        id: "kimono_body_19",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*腕組/本体",
        x: 594, y: 913, width: 411, height: 613
    },
    {
        img: "res/no-image.png",
        name: "时钟7点",
        id: "kimono_clock_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/7時",
        x: 235, y: 913, width: 870, height: 725
    },
    {
        img: "res/no-image.png",
        name: "时钟8点",
        id: "kimono_clock_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/8時",
        x: 116, y: 913, width: 989, height: 725
    },
    {
        img: "res/no-image.png",
        name: "时钟9点",
        id: "kimono_clock_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/9時",
        x: 36, y: 913, width: 1069, height: 725
    },
    {
        img: "res/no-image.png",
        name: "时钟10点",
        id: "kimono_clock_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/10時",
        x: 192, y: 781, width: 913, height: 857
    },
    {
        img: "res/no-image.png",
        name: "时钟10点半",
        id: "kimono_clock_10_30",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/10時半",
        x: 275, y: 676, width: 830, height: 962
    },
    {
        img: "res/no-image.png",
        name: "时钟11点",
        id: "kimono_clock_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/11時",
        x: 230, y: 253, width: 875, height: 1385
    },
    {
        img: "res/no-image.png",
        name: "时钟12点",
        id: "kimono_clock_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/12時",
        x: 374, y: 212, width: 731, height: 1426
    },
    {
        img: "res/no-image.png",
        name: "指向·翻转",
        id: "kimono_flip_2",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "指向·书包背带",
        id: "kimono_schoolbag_strap_2",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*指さし/ランドセルベルト",
        x: 701, y: 906, width: 262, height: 291
    },
    {
        img: "res/no-image.png",
        name: "若隐若现·本体",
        id: "kimono_body_20",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*チラ見せ/本体",
        x: 597, y: 913, width: 441, height: 670
    }
]);

rowList_init("和服道具", true, [
    {
        img: "res/no-image.png",
        name: "双指点·翻转",
        id: "kimono_flip_3",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*☚☚/反転",
        x: 692, y: 1033, width: 84, height: 253
    },
    {
        img: "res/no-image.png",
        name: "双指点·书包背带",
        id: "kimono_schoolbag_strap_3",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*☚☚/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 176
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·翻转",
        id: "kimono_flip_4",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*👍👍＋α/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·书包背带",
        id: "kimono_schoolbag_strap_4",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*👍👍＋α/ランドセルベルト",
        x: 702, y: 906, width: 262, height: 181
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（绿）",
        id: "kimono_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（青）",
        id: "kimono_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "荧光棒",
        id: "kimono_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·翻转",
        id: "kimono_flip_5",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ゲームP/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·书包背带",
        id: "kimono_schoolbag_strap_5",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ゲームP/ランドセルベルト",
        x: 704, y: 911, width: 252, height: 207
    },
    {
        img: "res/no-image.png",
        name: "垂手·翻转",
        id: "kimono_flip_6",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*だらん/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "垂手·书包背带",
        id: "kimono_schoolbag_strap_6",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*だらん/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 273
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·翻转",
        id: "kimono_flip_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*本+α/反転",
        x: 696, y: 950, width: 98, height: 336
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·书包背带",
        id: "kimono_schoolbag_strap_7",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*本+α/ランドセルベルト",
        x: 702, y: 906, width: 262, height: 229
    },
    {
        img: "res/no-image.png",
        name: "真人同人志",
        id: "kimono_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*本+α/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "大腿写真集",
        id: "kimono_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*本+α/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "简易同人志",
        id: "kimono_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*本+α/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·翻转",
        id: "kimono_flip_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ゲームS/反転",
        x: 693, y: 950, width: 101, height: 336
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·书包背带",
        id: "kimono_schoolbag_strap_8",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ゲームS/ランドセルベルト",
        x: 702, y: 911, width: 262, height: 224
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·翻转",
        id: "kimono_flip_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*おねだり＋α/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·书包背带",
        id: "kimono_schoolbag_strap_9",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*おねだり＋α/ランドセルベルト",
        x: 742, y: 911, width: 214, height: 147
    },
    {
        img: "res/no-image.png",
        name: "菜刀",
        id: "kimono_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*おねだり＋α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "菜刀（带血）",
        id: "kimono_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*おねだり＋α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "挑衅·翻转",
        id: "kimono_flip_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*煽り/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "挑衅·书包背带",
        id: "kimono_schoolbag_strap_10",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*煽り/ランドセルベルト",
        x: 746, y: 911, width: 210, height: 286
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·翻转",
        id: "kimono_flip_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*偉そう/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·书包背带",
        id: "kimono_schoolbag_strap_11",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*偉そう/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 288
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·翻转",
        id: "kimono_flip_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*金だよ金/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·书包背带",
        id: "kimono_schoolbag_strap_12",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*金だよ金/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 205
    },
    {
        img: "res/no-image.png",
        name: "交给我·翻转",
        id: "kimono_flip_13",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*任せて/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "交给我·书包背带",
        id: "kimono_schoolbag_strap_13",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*任せて/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 204
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·翻转",
        id: "kimono_flip_14",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*大仏/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·书包背带",
        id: "kimono_schoolbag_strap_14",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*大仏/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 205
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·翻转",
        id: "kimono_flip_15",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·书包背带",
        id: "kimono_schoolbag_strap_15",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 286
    },
    {
        img: "res/no-image.png",
        name: "冰棒棍",
        id: "kimono_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/アイテム/*アイスキャン弟子",
        x: 587, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "kimono_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/アイテム/*きりたんぽ",
        x: 572, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "糖果",
        id: "kimono_candy",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/アイテム/*キャンディ",
        x: 572, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "kimono_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*ガッツポーズ＋α/アイテム/*マイク",
        x: 576, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·翻转",
        id: "kimono_flip_16",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·书包背带",
        id: "kimono_schoolbag_strap_16",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 286
    },
    {
        img: "res/no-image.png",
        name: "能量饮料",
        id: "kimono_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/アイテム/*エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "黑色物质",
        id: "kimono_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/アイテム/*黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "豆沙饼",
        id: "kimono_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/アイテム/*ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "牛奶",
        id: "kimono_milk",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*飲み物食べ物＋α/アイテム/*牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "OK手势·翻转",
        id: "kimono_flip_17",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*OK/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "OK手势·书包背带",
        id: "kimono_schoolbag_strap_17",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*OK/ランドセルベルト",
        x: 702, y: 906, width: 262, height: 291
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·翻转",
        id: "kimono_flip_18",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*防犯/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "书包背带（重名图层）",
        id: "kimono_schoolbag_strap_dup",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*防犯/ランドランドセルベルトル",
        x: 702, y: 911, width: 254, height: 222
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·书包背带",
        id: "kimono_schoolbag_strap_18",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*モデル立ち/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 288
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·翻转",
        id: "kimono_flip_19",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*モデル立ち/反転",
        x: 692, y: 950, width: 102, height: 336
    },
    {
        img: "res/no-image.png",
        name: "抱臂·书包背带",
        id: "kimono_schoolbag_strap_19",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*腕組/ランドセルベルト",
        x: 702, y: 911, width: 254, height: 160
    },
    {
        img: "res/no-image.png",
        name: "抱臂·翻转",
        id: "kimono_flip_20",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*腕組/反転",
        x: 693, y: 950, width: 101, height: 336
    },
    {
        img: "res/no-image.png",
        name: "若隐若现·书包背带",
        id: "kimono_schoolbag_strap_20",
        psdName: "きりたん/衣服、ポーズ/服/*和服/*チラ見せ/ランドセルベルト",
        x: 701, y: 911, width: 254, height: 266
    }
]);

rowList_init("浴巾姿势", false, [
    {
        img: "res/no-image.png",
        name: "女孩子姿势+道具·本体",
        id: "bath_towel_body",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*女の子＋α/本体",
        x: 529, y: 935, width: 611, height: 530
    },
    {
        img: "res/no-image.png",
        name: "双指点·本体",
        id: "bath_towel_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*☚☚/本体",
        x: 465, y: 936, width: 526, height: 529
    },
    {
        img: "res/no-image.png",
        name: "双点赞+道具·本体",
        id: "bath_towel_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*👍👍＋α/本体",
        x: 542, y: 933, width: 449, height: 532
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（绿）",
        id: "bath_towel_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*👍👍＋α/サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "荧光棒（青）",
        id: "bath_towel_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*👍👍＋α/サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "荧光棒",
        id: "bath_towel_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*👍👍＋α/Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "游戏机横握·本体",
        id: "bath_towel_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ゲームP/本体",
        x: 589, y: 935, width: 406, height: 530
    },
    {
        img: "res/no-image.png",
        name: "垂手·本体",
        id: "bath_towel_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*だらん/本体",
        x: 626, y: 938, width: 372, height: 621
    },
    {
        img: "res/no-image.png",
        name: "书本+道具·本体",
        id: "bath_towel_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*本＋α/本体",
        x: 583, y: 935, width: 437, height: 530
    },
    {
        img: "res/no-image.png",
        name: "游戏机竖握·本体",
        id: "bath_towel_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ゲームS/本体",
        x: 583, y: 929, width: 437, height: 536
    },
    {
        img: "res/no-image.png",
        name: "撒娇+道具·本体",
        id: "bath_towel_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*おねだり＋α/本体",
        x: 626, y: 906, width: 367, height: 559
    },
    {
        img: "res/no-image.png",
        name: "挑衅·本体",
        id: "bath_towel_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*あおり/本体",
        x: 626, y: 853, width: 467, height: 612
    },
    {
        img: "res/no-image.png",
        name: "得意姿势·本体",
        id: "bath_towel_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*偉そう/本体",
        x: 600, y: 934, width: 493, height: 531
    },
    {
        img: "res/no-image.png",
        name: "是钱哦钱·本体",
        id: "bath_towel_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*金だよ金/本体",
        x: 600, y: 935, width: 395, height: 530
    },
    {
        img: "res/no-image.png",
        name: "交给我·本体",
        id: "bath_towel_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*任せて/本体",
        x: 600, y: 935, width: 395, height: 530
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势·本体",
        id: "bath_towel_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*大仏/本体",
        x: 504, y: 893, width: 491, height: 572
    },
    {
        img: "res/no-image.png",
        name: "加油手势+道具·本体",
        id: "bath_towel_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ガッツポーズ＋α/本体",
        x: 577, y: 934, width: 516, height: 531
    },
    {
        img: "res/no-image.png",
        name: "饮料食物+道具·本体",
        id: "bath_towel_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*飲み物食べ物＋α/本体",
        x: 571, y: 922, width: 522, height: 543
    },
    {
        img: "res/no-image.png",
        name: "OK手势·本体",
        id: "bath_towel_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*OK/本体",
        x: 577, y: 934, width: 516, height: 531
    },
    {
        img: "res/no-image.png",
        name: "防犯姿势·本体",
        id: "bath_towel_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*防犯/本体",
        x: 577, y: 934, width: 418, height: 531
    },
    {
        img: "res/no-image.png",
        name: "模特站姿·本体",
        id: "bath_towel_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*モデル立ち/本体",
        x: 626, y: 934, width: 467, height: 531
    },
    {
        img: "res/no-image.png",
        name: "抱臂·本体",
        id: "bath_towel_body_19",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*腕組み/本体",
        x: 626, y: 939, width: 372, height: 526
    }
]);

rowList_init("浴巾道具", true, [
    {
        img: "res/no-image.png",
        name: "沙锤",
        id: "bath_towel_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "真人同人志",
        id: "bath_towel_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*本＋α/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "大腿写真集",
        id: "bath_towel_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*本＋α/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "简易同人志",
        id: "bath_towel_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*本＋α/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "菜刀",
        id: "bath_towel_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*おねだり＋α/アイテム/*包丁",
        x: 586, y: 726, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "菜刀（带血）",
        id: "bath_towel_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*おねだり＋α/アイテム/*包丁（血有り）",
        x: 586, y: 726, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "冰棒棍",
        id: "bath_towel_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ガッツポーズ＋α/アイテム/*アイスキャン弟子",
        x: 587, y: 877, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "bath_towel_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ガッツポーズ＋α/アイテム/*きりたんぽ",
        x: 572, y: 886, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "糖果",
        id: "bath_towel_candy",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ガッツポーズ＋α/アイテム/*キャンディ",
        x: 572, y: 871, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "bath_towel_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*ガッツポーズ＋α/アイテム/*マイク",
        x: 576, y: 895, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "能量饮料",
        id: "bath_towel_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*飲み物食べ物＋α/アイテム/*エナジードリンク",
        x: 554, y: 892, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "黑色物质",
        id: "bath_towel_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*飲み物食べ物＋α/アイテム/*黒い何か",
        x: 565, y: 895, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "豆沙饼",
        id: "bath_towel_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*飲み物食べ物＋α/アイテム/*ずんだもち",
        x: 578, y: 928, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "牛奶",
        id: "bath_towel_milk",
        psdName: "きりたん/衣服、ポーズ/服/*バスタオル/*飲み物食べ物＋α/アイテム/*牛乳",
        x: 552, y: 890, width: 163, height: 171
    }
]);

rowList_init("藏青校园泳装姿势", false, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·本体",
        id: "navy_school_swimsuit_body",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*女の子＋α/*本体",
        x: 529, y: 922, width: 611, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·半脱",
        id: "navy_school_swimsuit_half_off",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*女の子＋α/*半脱ぎ",
        x: 529, y: 935, width: 611, height: 456
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·沙锤",
        id: "navy_school_swimsuit_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*女の子＋α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*女の子＋α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·本体",
        id: "navy_school_swimsuit_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*☚☚/本体",
        x: 465, y: 922, width: 526, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·本体",
        id: "navy_school_swimsuit_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*👍👍＋α/本体",
        x: 542, y: 922, width: 449, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·本体",
        id: "navy_school_swimsuit_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ゲームP/本体",
        x: 589, y: 922, width: 406, height: 469
    },
    {
        img: "res/no-image.png",
        name: "垂手",
        id: "navy_school_swimsuit_dangling",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*だらん/*だらん",
        x: 644, y: 922, width: 354, height: 637
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·本体",
        id: "navy_school_swimsuit_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*本/本体",
        x: 583, y: 922, width: 437, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·本体",
        id: "navy_school_swimsuit_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ゲームS/本体",
        x: 583, y: 922, width: 437, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·本体",
        id: "navy_school_swimsuit_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*おねだり+α/本体",
        x: 628, y: 906, width: 364, height: 485
    },
    {
        img: "res/no-image.png",
        name: "挑衅",
        id: "navy_school_swimsuit_taunt2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*あおり/*あおり",
        x: 628, y: 853, width: 465, height: 538
    },
    {
        img: "res/no-image.png",
        name: "得意姿势",
        id: "navy_school_swimsuit_smug_pose",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*偉そう/*偉そう",
        x: 600, y: 922, width: 493, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·本体",
        id: "navy_school_swimsuit_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*金だよ金/本体",
        x: 600, y: 922, width: 395, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·本体",
        id: "navy_school_swimsuit_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*任せて/本体",
        x: 600, y: 922, width: 395, height: 469
    },
    {
        img: "res/no-image.png",
        name: "大佛姿势",
        id: "navy_school_swimsuit_buddha_pose",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*大仏/*大仏",
        x: 504, y: 893, width: 491, height: 498
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·本体",
        id: "navy_school_swimsuit_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/本体",
        x: 577, y: 922, width: 516, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·本体",
        id: "navy_school_swimsuit_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/本体",
        x: 571, y: 922, width: 522, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·本体",
        id: "navy_school_swimsuit_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*OK/本体",
        x: 506, y: 893, width: 587, height: 498
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·本体",
        id: "navy_school_swimsuit_body_13",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*防犯/本体",
        x: 577, y: 922, width: 418, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·本体",
        id: "navy_school_swimsuit_body_14",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*モデル立ち/本体",
        x: 644, y: 922, width: 449, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·抱臂",
        id: "navy_school_swimsuit_arms_crossed",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*腕組/*腕組",
        x: 635, y: 939, width: 363, height: 277
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·本体",
        id: "navy_school_swimsuit_body_15",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*腕組/本体",
        x: 645, y: 922, width: 281, height: 469
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·泳帽",
        id: "navy_school_swimsuit_swim_cap_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*腕組/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂·厂商标志",
        id: "navy_school_swimsuit_maker_logo_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*腕組/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·半脱",
        id: "navy_school_swimsuit_half_off_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*女の子＋α/*半脱ぎ",
        x: 529, y: 935, width: 611, height: 456
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·通常·本体",
        id: "navy_school_swimsuit_body_16",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*女の子＋α/*通常/本体",
        x: 529, y: 922, width: 611, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·通常·泳帽",
        id: "navy_school_swimsuit_swim_cap_3",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*女の子＋α/*通常/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·通常·厂商标志",
        id: "navy_school_swimsuit_maker_logo_3",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*女の子＋α/*通常/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·通常·沙锤",
        id: "navy_school_swimsuit_maracas_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*女の子＋α/*通常/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "双点赞",
        id: "navy_school_swimsuit_double_thumbs",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*☚☚/👍👍",
        x: 465, y: 922, width: 526, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·本体",
        id: "navy_school_swimsuit_body_17",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*👍👍＋α/本体",
        x: 542, y: 922, width: 449, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·本体",
        id: "navy_school_swimsuit_body_18",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ゲームP/本体",
        x: 589, y: 922, width: 406, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·本体",
        id: "navy_school_swimsuit_body_19",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*だらん/本体",
        x: 644, y: 922, width: 354, height: 637
    },
    {
        img: "res/no-image.png",
        name: "通常·书本+道具·本体",
        id: "navy_school_swimsuit_body_20",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*本＋α/本体",
        x: 583, y: 922, width: 437, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·本体",
        id: "navy_school_swimsuit_body_21",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ゲームS/本体",
        x: 583, y: 922, width: 437, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·本体",
        id: "navy_school_swimsuit_body_22",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/本体",
        x: 645, y: 922, width: 281, height: 469
    },
    {
        img: "res/no-image.png",
        name: "图层 97",
        id: "navy_school_swimsuit_layer_97",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/フォルダー 33/レイヤー 97",
        x: 630, y: 908, width: 360, height: 291
    },
    {
        img: "res/no-image.png",
        name: "图层 44",
        id: "navy_school_swimsuit_layer_44",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/フォルダー 33/レイヤー 44",
        x: 607, y: 894, width: 410, height: 334
    },
    {
        img: "res/no-image.png",
        name: "图层 46",
        id: "navy_school_swimsuit_layer_46",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/フォルダー 33/レイヤー 46",
        x: 704, y: 892, width: 345, height: 168
    },
    {
        img: "res/no-image.png",
        name: "图层 25",
        id: "navy_school_swimsuit_layer_25",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/フォルダー 33/レイヤー 25",
        x: 973, y: 964, width: 9, height: 15
    },
    {
        img: "res/no-image.png",
        name: "图层 106",
        id: "navy_school_swimsuit_layer_106",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/フォルダー 33/レイヤー 106",
        x: 628, y: 906, width: 364, height: 296
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·本体",
        id: "navy_school_swimsuit_body_23",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*煽り/本体",
        x: 628, y: 853, width: 465, height: 538
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·本体",
        id: "navy_school_swimsuit_body_24",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*偉そう/本体",
        x: 600, y: 922, width: 493, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·本体",
        id: "navy_school_swimsuit_body_25",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*金だよ金/本体",
        x: 600, y: 922, width: 395, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·本体",
        id: "navy_school_swimsuit_body_26",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*任せて/本体",
        x: 600, y: 922, width: 395, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·本体",
        id: "navy_school_swimsuit_body_27",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*大仏/本体",
        x: 504, y: 893, width: 491, height: 498
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·本体",
        id: "navy_school_swimsuit_body_28",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/本体",
        x: 577, y: 922, width: 516, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·本体",
        id: "navy_school_swimsuit_body_29",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/本体",
        x: 571, y: 922, width: 522, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·本体",
        id: "navy_school_swimsuit_body_30",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*OK/本体",
        x: 605, y: 922, width: 488, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·泳帽",
        id: "navy_school_swimsuit_swim_cap_4",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*OK/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_4",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*OK/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势·本体（2）",
        id: "navy_school_swimsuit_body_31",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*OK/本体",
        x: 504, y: 893, width: 146, height: 180
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·本体",
        id: "navy_school_swimsuit_body_32",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*防犯/本体",
        x: 577, y: 922, width: 418, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·本体",
        id: "navy_school_swimsuit_body_33",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*モデル立ち/本体",
        x: 644, y: 922, width: 449, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·本体",
        id: "navy_school_swimsuit_body_34",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*腕組/本体",
        x: 645, y: 922, width: 281, height: 469
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·抱臂",
        id: "navy_school_swimsuit_arms_crossed_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*腕組/*腕組",
        x: 635, y: 939, width: 363, height: 277
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·泳帽",
        id: "navy_school_swimsuit_swim_cap_5",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*腕組/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂·厂商标志",
        id: "navy_school_swimsuit_maker_logo_5",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*腕組/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    }
]);

rowList_init("藏青校园泳装道具", true, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·泳帽",
        id: "navy_school_swimsuit_swim_cap_6",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*☚☚/水着帽",
        x: 840, y: 956, width: 86, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点·厂商标志",
        id: "navy_school_swimsuit_maker_logo_6",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*☚☚/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_7",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*👍👍＋α/水着帽",
        x: 847, y: 956, width: 79, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_7",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*👍👍＋α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（绿）",
        id: "navy_school_swimsuit_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（青）",
        id: "navy_school_swimsuit_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒",
        id: "navy_school_swimsuit_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·泳帽",
        id: "navy_school_swimsuit_swim_cap_8",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ゲームP/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握·厂商标志",
        id: "navy_school_swimsuit_maker_logo_8",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ゲームP/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手·泳帽",
        id: "navy_school_swimsuit_swim_cap_9",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*だらん/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手·厂商标志",
        id: "navy_school_swimsuit_maker_logo_9",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*だらん/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·泳帽",
        id: "navy_school_swimsuit_swim_cap_10",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*本/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·厂商标志",
        id: "navy_school_swimsuit_maker_logo_10",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*本/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·真人同人志",
        id: "navy_school_swimsuit_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·大腿写真集",
        id: "navy_school_swimsuit_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·简易同人志",
        id: "navy_school_swimsuit_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·泳帽",
        id: "navy_school_swimsuit_swim_cap_11",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ゲームS/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握·厂商标志",
        id: "navy_school_swimsuit_maker_logo_11",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ゲームS/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_12",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*おねだり+α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_12",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*おねだり+α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀",
        id: "navy_school_swimsuit_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀（带血）",
        id: "navy_school_swimsuit_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·泳帽",
        id: "navy_school_swimsuit_swim_cap_13",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*あおり/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅·厂商标志",
        id: "navy_school_swimsuit_maker_logo_13",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*あおり/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·泳帽",
        id: "navy_school_swimsuit_swim_cap_14",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*偉そう/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_14",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*偉そう/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·泳帽",
        id: "navy_school_swimsuit_swim_cap_15",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*金だよ金/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱·厂商标志",
        id: "navy_school_swimsuit_maker_logo_15",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*金だよ金/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·泳帽",
        id: "navy_school_swimsuit_swim_cap_16",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*任せて/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我·厂商标志",
        id: "navy_school_swimsuit_maker_logo_16",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*任せて/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·泳帽",
        id: "navy_school_swimsuit_swim_cap_17",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*大仏/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_17",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*大仏/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_18",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_18",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·冰棒棍",
        id: "navy_school_swimsuit_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·切蒲英棒",
        id: "navy_school_swimsuit_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·糖果",
        id: "navy_school_swimsuit_candy",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·麦克风",
        id: "navy_school_swimsuit_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_19",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_19",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·能量饮料",
        id: "navy_school_swimsuit_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·黑色物质",
        id: "navy_school_swimsuit_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·豆沙饼",
        id: "navy_school_swimsuit_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·牛奶",
        id: "navy_school_swimsuit_milk",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·泳帽",
        id: "navy_school_swimsuit_swim_cap_20",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*OK/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_20",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*OK/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·泳帽",
        id: "navy_school_swimsuit_swim_cap_21",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*防犯/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_21",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*防犯/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·泳帽",
        id: "navy_school_swimsuit_swim_cap_22",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*モデル立ち/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿·厂商标志",
        id: "navy_school_swimsuit_maker_logo_22",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*日焼け腕（素体の”日焼け”を表示してください）/*モデル立ち/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·泳帽",
        id: "navy_school_swimsuit_swim_cap_23",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*☚☚/水着帽",
        x: 840, y: 956, width: 86, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点·厂商标志",
        id: "navy_school_swimsuit_maker_logo_23",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*☚☚/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_24",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*👍👍＋α/水着帽",
        x: 856, y: 956, width: 70, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_24",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*👍👍＋α/アイテム/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（绿）",
        id: "navy_school_swimsuit_glowstick_green_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*👍👍＋α/アイテム/サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（青）",
        id: "navy_school_swimsuit_glowstick_blue_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*👍👍＋α/アイテム/サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒",
        id: "navy_school_swimsuit_glowstick_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*👍👍＋α/アイテム/Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·泳帽",
        id: "navy_school_swimsuit_swim_cap_25",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ゲームP/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握·厂商标志",
        id: "navy_school_swimsuit_maker_logo_25",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ゲームP/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·泳帽",
        id: "navy_school_swimsuit_swim_cap_26",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*だらん/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手·厂商标志",
        id: "navy_school_swimsuit_maker_logo_26",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*だらん/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·书本+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_27",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*本＋α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·书本+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_27",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*本＋α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·书本+道具·道具·真人同人志",
        id: "navy_school_swimsuit_real_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*本＋α/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·书本+道具·道具·大腿写真集",
        id: "navy_school_swimsuit_thigh_photobook_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*本＋α/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "通常·书本+道具·道具·简易同人志",
        id: "navy_school_swimsuit_simple_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*本＋α/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握·泳帽",
        id: "navy_school_swimsuit_swim_cap_28",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ゲームS/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "书包背带",
        id: "navy_school_swimsuit_schoolbag_strap",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ゲームS/ランドセルベルト",
        x: 702, y: 906, width: 305, height: 394
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_29",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_28",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀",
        id: "navy_school_swimsuit_kitchen_knife_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/アイテム/*包丁",
        x: 586, y: 726, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀（带血）",
        id: "navy_school_swimsuit_kitchen_knife_blood_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*おねだり＋α/アイテム/*包丁（血有り）",
        x: 586, y: 726, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·泳帽",
        id: "navy_school_swimsuit_swim_cap_30",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*煽り/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅·厂商标志",
        id: "navy_school_swimsuit_maker_logo_29",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*煽り/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·泳帽",
        id: "navy_school_swimsuit_swim_cap_31",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*偉そう/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_30",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*偉そう/メーカーロゴ",
        x: 712, y: 1020, width: 155, height: 287
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·泳帽",
        id: "navy_school_swimsuit_swim_cap_32",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*金だよ金/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱·厂商标志",
        id: "navy_school_swimsuit_maker_logo_31",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*金だよ金/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·泳帽",
        id: "navy_school_swimsuit_swim_cap_33",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*任せて/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我·厂商标志",
        id: "navy_school_swimsuit_maker_logo_32",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*任せて/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·泳帽",
        id: "navy_school_swimsuit_swim_cap_34",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*大仏/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_33",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*大仏/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_35",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_34",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·冰棒棍",
        id: "navy_school_swimsuit_ice_pop_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/アイテム/*アイスキャン弟子",
        x: 587, y: 877, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·切蒲英棒",
        id: "navy_school_swimsuit_kiritanpo_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/アイテム/*きりたんぽ",
        x: 572, y: 886, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·糖果",
        id: "navy_school_swimsuit_candy_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/アイテム/*キャンディ",
        x: 572, y: 871, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·麦克风",
        id: "navy_school_swimsuit_microphone_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*ガッツポーズ＋α/アイテム/*マイク",
        x: 576, y: 895, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·泳帽",
        id: "navy_school_swimsuit_swim_cap_36",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·厂商标志",
        id: "navy_school_swimsuit_maker_logo_35",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·能量饮料",
        id: "navy_school_swimsuit_energy_drink_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/アイテム/*エナジードリンク",
        x: 554, y: 892, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·黑色物质",
        id: "navy_school_swimsuit_dark_substance_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/アイテム/*黒い何か",
        x: 565, y: 895, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·豆沙饼",
        id: "navy_school_swimsuit_zunda_mochi_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/アイテム/*ずんだもち",
        x: 578, y: 928, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·牛奶",
        id: "navy_school_swimsuit_milk_2",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*飲み物食べ物＋α/アイテム/*牛乳",
        x: 552, y: 890, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·泳帽",
        id: "navy_school_swimsuit_swim_cap_37",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*防犯/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势·厂商标志",
        id: "navy_school_swimsuit_maker_logo_36",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*防犯/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·泳帽",
        id: "navy_school_swimsuit_swim_cap_38",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*モデル立ち/水着帽",
        x: 839, y: 956, width: 87, height: 94
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿·厂商标志",
        id: "navy_school_swimsuit_maker_logo_37",
        psdName: "きりたん/衣服、ポーズ/服/*紺スクール水着/*通常/*モデル立ち/メーカーロゴ",
        x: 830, y: 1276, width: 37, height: 31
    }
]);

rowList_init("内衣（脱衣）姿势", true, [
    {
        img: "res/no-image.png",
        name: "内裤",
        id: "underwear_shorts",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/ショーツ",
        x: 647, y: 1297, width: 277, height: 94
    },
    {
        img: "res/no-image.png",
        name: "内搭",
        id: "underwear_inner",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/インナー",
        x: 645, y: 923, width: 293, height: 395
    },
    {
        img: "res/no-image.png",
        name: "挂脖毛巾（未对应全部姿势）",
        id: "underwear_neck_towel",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/首掛けタオル（全ポーズ対応してません）",
        x: 714, y: 900, width: 496, height: 262
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双指点",
        id: "underwear_double_point",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*☚☚",
        x: 465, y: 936, width: 526, height: 283
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机横握",
        id: "underwear_game_landscape",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ゲームP",
        x: 589, y: 935, width: 406, height: 290
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·垂手",
        id: "underwear_dangling",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*だらん",
        x: 644, y: 938, width: 354, height: 621
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·游戏机竖握",
        id: "underwear_game_portrait",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ゲームS",
        x: 583, y: 931, width: 437, height: 294
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·挑衅",
        id: "underwear_taunt2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*あおり",
        x: 628, y: 853, width: 465, height: 487
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·得意姿势",
        id: "underwear_smug_pose",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*偉そう",
        x: 604, y: 934, width: 489, height: 406
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·是钱哦钱",
        id: "underwear_money_money",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*金だよ金",
        x: 604, y: 935, width: 391, height: 383
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·交给我",
        id: "underwear_leave_it_to_me",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*任せて",
        x: 604, y: 935, width: 391, height: 383
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·大佛姿势",
        id: "underwear_buddha_pose",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*大仏",
        x: 504, y: 893, width: 491, height: 332
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·OK手势",
        id: "underwear_ok",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*OK",
        x: 506, y: 893, width: 587, height: 447
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·防犯姿势",
        id: "underwear_defense_pose",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*防犯",
        x: 577, y: 934, width: 418, height: 291
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·模特站姿",
        id: "underwear_model_stance",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*モデル立ち",
        x: 644, y: 934, width: 449, height: 406
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·抱臂",
        id: "underwear_arms_crossed2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*腕組み",
        x: 635, y: 932, width: 363, height: 284
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·本体",
        id: "underwear_body",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/本体",
        x: 529, y: 935, width: 611, height: 292
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·本体",
        id: "underwear_body_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/本体",
        x: 542, y: 933, width: 449, height: 286
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·本体",
        id: "underwear_body_3",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*本/本体",
        x: 583, y: 935, width: 437, height: 347
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·本体",
        id: "underwear_body_4",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/本体",
        x: 628, y: 906, width: 364, height: 296
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·本体",
        id: "underwear_body_5",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/本体",
        x: 577, y: 934, width: 516, height: 406
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·本体",
        id: "underwear_body_6",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/本体",
        x: 571, y: 922, width: 522, height: 418
    },
    {
        img: "res/no-image.png",
        name: "通常·双指点",
        id: "underwear_double_point_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*☚☚",
        x: 465, y: 936, width: 526, height: 283
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机横握",
        id: "underwear_game_landscape_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ゲームP",
        x: 589, y: 935, width: 406, height: 290
    },
    {
        img: "res/no-image.png",
        name: "通常·垂手",
        id: "underwear_dangling_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*だらん",
        x: 644, y: 938, width: 354, height: 621
    },
    {
        img: "res/no-image.png",
        name: "通常·游戏机竖握",
        id: "underwear_game_portrait_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ゲームS",
        x: 583, y: 931, width: 437, height: 294
    },
    {
        img: "res/no-image.png",
        name: "通常·挑衅",
        id: "underwear_taunt2_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*あおり",
        x: 628, y: 853, width: 465, height: 487
    },
    {
        img: "res/no-image.png",
        name: "通常·得意姿势",
        id: "underwear_smug_pose_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*偉そう",
        x: 604, y: 934, width: 489, height: 406
    },
    {
        img: "res/no-image.png",
        name: "通常·是钱哦钱",
        id: "underwear_money_money_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*金だよ金",
        x: 604, y: 935, width: 391, height: 383
    },
    {
        img: "res/no-image.png",
        name: "通常·交给我",
        id: "underwear_leave_it_to_me_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*任せて",
        x: 604, y: 935, width: 391, height: 383
    },
    {
        img: "res/no-image.png",
        name: "通常·大佛姿势",
        id: "underwear_buddha_pose_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*大仏",
        x: 504, y: 893, width: 491, height: 332
    },
    {
        img: "res/no-image.png",
        name: "通常·OK手势",
        id: "underwear_ok_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*OK",
        x: 506, y: 893, width: 587, height: 447
    },
    {
        img: "res/no-image.png",
        name: "通常·防犯姿势",
        id: "underwear_defense_pose_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*防犯",
        x: 577, y: 934, width: 418, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·模特站姿",
        id: "underwear_model_stance_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*モデル立ち",
        x: 644, y: 934, width: 449, height: 406
    },
    {
        img: "res/no-image.png",
        name: "通常·抱臂",
        id: "underwear_arms_crossed",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*腕組",
        x: 635, y: 939, width: 363, height: 277
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·本体",
        id: "underwear_body_7",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*女の子＋α/本体",
        x: 529, y: 935, width: 611, height: 292
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·本体",
        id: "underwear_body_8",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*👍👍＋α/本体",
        x: 542, y: 933, width: 449, height: 286
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·本体",
        id: "underwear_body_9",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*本/本体",
        x: 583, y: 935, width: 437, height: 347
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·本体",
        id: "underwear_body_10",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*おねだり+α/本体",
        x: 628, y: 906, width: 364, height: 296
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·本体",
        id: "underwear_body_11",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ガッツポーズ+α/本体",
        x: 577, y: 934, width: 516, height: 406
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·本体",
        id: "underwear_body_12",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*飲み物食べ物+α/本体",
        x: 571, y: 922, width: 522, height: 418
    }
]);

rowList_init("内衣（脱衣）道具", true, [
    {
        img: "res/no-image.png",
        name: "晒黑手臂·女孩子姿势+道具·沙锤",
        id: "underwear_maracas",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（绿）",
        id: "underwear_glowstick_green",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒（青）",
        id: "underwear_glowstick_blue",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·双点赞+道具·道具·荧光棒",
        id: "underwear_glowstick",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·真人同人志",
        id: "underwear_real_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·大腿写真集",
        id: "underwear_thigh_photobook",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·书本·道具·简易同人志",
        id: "underwear_simple_doujinshi",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀",
        id: "underwear_kitchen_knife",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·撒娇+道具·道具·菜刀（带血）",
        id: "underwear_kitchen_knife_blood",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·冰棒棍",
        id: "underwear_ice_pop",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·切蒲英棒",
        id: "underwear_kiritanpo",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·糖果",
        id: "underwear_candy",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·加油手势+道具·道具·麦克风",
        id: "underwear_microphone",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·能量饮料",
        id: "underwear_energy_drink",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·黑色物质",
        id: "underwear_dark_substance",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·豆沙饼",
        id: "underwear_zunda_mochi",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "晒黑手臂·饮料食物+道具·道具·牛奶",
        id: "underwear_milk",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*日焼け腕（素体”日焼け”を表示してください）/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    },
    {
        img: "res/no-image.png",
        name: "通常·女孩子姿势+道具·沙锤",
        id: "underwear_maracas_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*女の子＋α/マラカス",
        x: 522, y: 858, width: 661, height: 222
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（绿）",
        id: "underwear_glowstick_green_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*👍👍＋α/アイテム/*サイリウム（緑）",
        x: 477, y: 801, width: 493, height: 291
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒（青）",
        id: "underwear_glowstick_blue_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*👍👍＋α/アイテム/*サイリウム（青）",
        x: 476, y: 797, width: 494, height: 295
    },
    {
        img: "res/no-image.png",
        name: "通常·双点赞+道具·道具·荧光棒",
        id: "underwear_glowstick_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*👍👍＋α/アイテム/*Jコン",
        x: 540, y: 945, width: 362, height: 196
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·真人同人志",
        id: "underwear_real_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*本/アイテム/*リアル同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·大腿写真集",
        id: "underwear_thigh_photobook_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*本/アイテム/*太もも写真集",
        x: 594, y: 1048, width: 272, height: 231
    },
    {
        img: "res/no-image.png",
        name: "通常·书本·道具·简易同人志",
        id: "underwear_simple_doujinshi_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*本/アイテム/*簡易同人誌",
        x: 594, y: 1049, width: 272, height: 230
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀",
        id: "underwear_kitchen_knife_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*おねだり+α/アイテム/*包丁",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·撒娇+道具·道具·菜刀（带血）",
        id: "underwear_kitchen_knife_blood_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*おねだり+α/アイテム/*包丁（血有り）",
        x: 586, y: 727, width: 135, height: 301
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·冰棒棍",
        id: "underwear_ice_pop_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ガッツポーズ+α/アイテム/*アイスキャン弟子",
        x: 588, y: 878, width: 173, height: 141
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·切蒲英棒",
        id: "underwear_kiritanpo_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ガッツポーズ+α/アイテム/*きりたんぽ",
        x: 573, y: 887, width: 192, height: 144
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·糖果",
        id: "underwear_candy_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ガッツポーズ+α/アイテム/*キャンディ",
        x: 573, y: 872, width: 194, height: 158
    },
    {
        img: "res/no-image.png",
        name: "通常·加油手势+道具·道具·麦克风",
        id: "underwear_microphone_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*ガッツポーズ+α/アイテム/*マイク",
        x: 577, y: 896, width: 153, height: 133
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·能量饮料",
        id: "underwear_energy_drink_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*飲み物食べ物+α/アイテム/エナジードリンク",
        x: 554, y: 893, width: 169, height: 160
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·黑色物质",
        id: "underwear_dark_substance_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*飲み物食べ物+α/アイテム/黒い何か",
        x: 565, y: 896, width: 163, height: 136
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·豆沙饼",
        id: "underwear_zunda_mochi_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*飲み物食べ物+α/アイテム/ずんだもち",
        x: 578, y: 929, width: 104, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常·饮料食物+道具·道具·牛奶",
        id: "underwear_milk_2",
        psdName: "きりたん/衣服、ポーズ/服/*下着（脱衣）/*通常/*飲み物食べ物+α/アイテム/牛乳",
        x: 552, y: 891, width: 163, height: 171
    }
]);

rowList_init("特殊表情套装", true, [
    {
        img: "res/no-image.png",
        name: "得意脸",
        id: "special_face_set_smug_face",
        psdName: "きりたん/顔/*特殊表情セット/*どや顔（表情フォルダレイヤーを非表示にしてください）",
        x: 634, y: 609, width: 292, height: 252
    },
    {
        img: "res/no-image.png",
        name: "星期五的切蒲英",
        id: "special_face_set_friday_kiritan",
        psdName: "きりたん/顔/*特殊表情セット/*金曜日のきりたん（服フォルダレイヤーを非表示にしてください）",
        x: 399, y: 185, width: 904, height: 2071
    }
]);

rowList_init("脸部饰品", true, [
    {
        img: "res/no-image.png",
        name: "口罩",
        id: "face_accessory_mask",
        psdName: "きりたん/顔/顔周りアクセサリ/*マスク",
        x: 665, y: 809, width: 238, height: 95
    },
    {
        img: "res/no-image.png",
        name: "胡子",
        id: "face_accessory_mustache",
        psdName: "きりたん/顔/顔周りアクセサリ/*髭",
        x: 707, y: 819, width: 156, height: 61
    },
    {
        img: "res/no-image.png",
        name: "阿拉蕾眼镜",
        id: "face_accessory_arale_glasses",
        psdName: "きりたん/顔/顔周りアクセサリ/*アラレちゃんメガネ",
        x: 631, y: 756, width: 276, height: 106
    },
    {
        img: "res/no-image.png",
        name: "鼻子眼镜",
        id: "face_accessory_nose_glasses",
        psdName: "きりたん/顔/顔周りアクセサリ/*鼻メガネ",
        x: 631, y: 756, width: 276, height: 124
    },
    {
        img: "res/no-image.png",
        name: "派对眼镜",
        id: "face_accessory_party_glasses",
        psdName: "きりたん/顔/顔周りアクセサリ/*パリピメガネ",
        x: 639, y: 739, width: 277, height: 112
    },
    {
        img: "res/no-image.png",
        name: "墨镜",
        id: "face_accessory_sunglasses",
        psdName: "きりたん/顔/顔周りアクセサリ/*サングラス",
        x: 630, y: 738, width: 306, height: 103
    },
    {
        img: "res/no-image.png",
        name: "可疑套装",
        id: "face_accessory_suspicious_set",
        psdName: "きりたん/顔/顔周りアクセサリ/*不審者セット",
        x: 630, y: 738, width: 306, height: 166
    },
    {
        img: "res/no-image.png",
        name: "生剥鬼面具",
        id: "face_accessory_namahage",
        psdName: "きりたん/顔/顔周りアクセサリ/*なまはげ",
        x: 557, y: 503, width: 469, height: 428
    }
]);

rowList_init("眉毛", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "eyebrows_normal",
        psdName: "きりたん/顔/*表情　/眉/*通常",
        x: 664, y: 696, width: 214, height: 21
    },
    {
        img: "res/no-image.png",
        name: "通常眉（高）",
        id: "eyebrows_normal_high",
        psdName: "きりたん/顔/*表情　/眉/*通常高",
        x: 670, y: 667, width: 206, height: 27
    },
    {
        img: "res/no-image.png",
        name: "缓八字眉",
        id: "eyebrows_soft_hachi",
        psdName: "きりたん/顔/*表情　/眉/*緩やか八",
        x: 658, y: 716, width: 226, height: 17
    },
    {
        img: "res/no-image.png",
        name: "横线",
        id: "eyebrows_line",
        psdName: "きりたん/顔/*表情　/眉/*--",
        x: 657, y: 684, width: 241, height: 11
    },
    {
        img: "res/no-image.png",
        name: "倒八字眉（低）",
        id: "eyebrows_reverse_hachi_low",
        psdName: "きりたん/顔/*表情　/眉/*逆八低",
        x: 670, y: 707, width: 192, height: 28
    },
    {
        img: "res/no-image.png",
        name: "倒八字眉",
        id: "eyebrows_reverse_hachi",
        psdName: "きりたん/顔/*表情　/眉/*逆八",
        x: 652, y: 657, width: 243, height: 35
    },
    {
        img: "res/no-image.png",
        name: "困扰眉（弯）",
        id: "eyebrows_troubled_brow_curve",
        psdName: "きりたん/顔/*表情　/眉/*困り眉カーブ",
        x: 671, y: 711, width: 207, height: 24
    },
    {
        img: "res/no-image.png",
        name: "困扰眉（直）",
        id: "eyebrows_troubled_brow_straight",
        psdName: "きりたん/顔/*表情　/眉/*困り眉ストレート",
        x: 657, y: 701, width: 235, height: 23
    }
]);

rowList_init("表情辅助", true, [
    {
        img: "res/no-image.png",
        name: "泪",
        id: "expression_helper_tears_generic",
        psdName: "きりたん/顔/*表情　/表情補助/涙（だいたいこれでいける）",
        x: 653, y: 811, width: 283, height: 45
    },
    {
        img: "res/no-image.png",
        name: "泪（细目、平静、生气、螺旋、同心圆）",
        id: "expression_helper_tears_narrow_calm_angry",
        psdName: "きりたん/顔/*表情　/表情補助/涙（細目、穏やか、怒り、ぐるぐる、◎◎）",
        x: 645, y: 796, width: 295, height: 44
    },
    {
        img: "res/no-image.png",
        name: "泪（喵、尼可、横线）",
        id: "expression_helper_tears_nyaa_niko_line",
        psdName: "きりたん/顔/*表情　/表情補助/涙（にゃー、ニコ、--）",
        x: 634, y: 781, width: 307, height: 50
    },
    {
        img: "res/no-image.png",
        name: "泪（海苔、呆滞、白眼）",
        id: "expression_helper_tears_nori_blank_white",
        psdName: "きりたん/顔/*表情　/表情補助/涙（海苔二枚、あほ面、白目）",
        x: 663, y: 807, width: 261, height: 46
    },
    {
        img: "res/no-image.png",
        name: "大哭",
        id: "expression_helper_wailing",
        psdName: "きりたん/顔/*表情　/表情補助/号泣",
        x: 682, y: 797, width: 212, height: 100
    },
    {
        img: "res/no-image.png",
        name: "怀疑",
        id: "expression_helper_suspicion",
        psdName: "きりたん/顔/*表情　/表情補助/疑い",
        x: 707, y: 738, width: 129, height: 99
    },
    {
        img: "res/no-image.png",
        name: "汗（下巴）",
        id: "expression_helper_sweat_chin",
        psdName: "きりたん/顔/*表情　/表情補助/汗（顎）",
        x: 784, y: 907, width: 30, height: 19
    },
    {
        img: "res/no-image.png",
        name: "汗（额头）",
        id: "expression_helper_sweat_forehead",
        psdName: "きりたん/顔/*表情　/表情補助/汗（額）",
        x: 744, y: 764, width: 16, height: 24
    },
    {
        img: "res/no-image.png",
        name: "汗（脸颊）",
        id: "expression_helper_sweat_cheek",
        psdName: "きりたん/顔/*表情　/表情補助/汗（頬）",
        x: 866, y: 839, width: 16, height: 25
    },
    {
        img: "res/no-image.png",
        name: "脸色发青",
        id: "expression_helper_pale",
        psdName: "きりたん/顔/*表情　/表情補助/青ざめ",
        x: 533, y: 616, width: 383, height: 228
    },
    {
        img: "res/no-image.png",
        name: "病态阴影",
        id: "expression_helper_sick_shadow",
        psdName: "きりたん/顔/*表情　/表情補助/病み影",
        x: 628, y: 634, width: 325, height: 225
    }
]);

rowList_init("眼睛", false, [
    {
        img: "res/no-image.png",
        name: "视线正面·通常",
        id: "eyes_normal",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*通常",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "死鱼眼",
        id: "eyes_dead_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*ジト",
        x: 645, y: 749, width: 272, height: 83
    },
    {
        img: "res/no-image.png",
        name: "半睁眼",
        id: "eyes_half_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*半目",
        x: 646, y: 748, width: 273, height: 84
    },
    {
        img: "res/no-image.png",
        name: "坏笑",
        id: "eyes_smirk",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*にやけ",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "视线正面·螺旋眼",
        id: "eyes_spiral_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*ぐるぐる",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "病娇眼",
        id: "eyes_yandere_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*病み",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "￥眼",
        id: "eyes_yen_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*￥",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "视线正面·爱心眼",
        id: "eyes_heart_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*♡",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "睁大眼",
        id: "eyes_wide_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*見開き",
        x: 644, y: 735, width: 270, height: 97
    },
    {
        img: "res/no-image.png",
        name: "病娇睁眼",
        id: "eyes_yandere_wide",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*病み見開き",
        x: 644, y: 735, width: 270, height: 97
    },
    {
        img: "res/no-image.png",
        name: "视线正面·闪亮眼",
        id: "eyes_sparkle_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*キラキラ",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "细眼",
        id: "eyes_narrow_eyes",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*細目",
        x: 650, y: 771, width: 276, height: 61
    },
    {
        img: "res/no-image.png",
        name: "通常（三白眼）",
        id: "eyes_normal_sanpaku",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*通常（三白眼）",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "坏笑（三白眼）",
        id: "eyes_smirk_sanpaku",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*にやけ（三白眼）",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "死鱼眼（三白眼）",
        id: "eyes_dead_eyes_sanpaku",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*ジト（三白眼）",
        x: 645, y: 749, width: 272, height: 83
    },
    {
        img: "res/no-image.png",
        name: "睁大眼（三白眼）",
        id: "eyes_wide_eyes_sanpaku",
        psdName: "きりたん/顔/*表情　/目/*視線正面/*見開き（三白眼）",
        x: 645, y: 728, width: 274, height: 104
    },
    {
        img: "res/no-image.png",
        name: "同心圆眼",
        id: "eyes_target_eyes",
        psdName: "きりたん/顔/*表情　/目/*その他/*◎◎",
        x: 652, y: 736, width: 258, height: 96
    },
    {
        img: "res/no-image.png",
        name: "白眼",
        id: "eyes_white_eyes",
        psdName: "きりたん/顔/*表情　/目/*その他/*白目",
        x: 648, y: 742, width: 268, height: 90
    },
    {
        img: "res/no-image.png",
        name: "呆滞脸",
        id: "eyes_blank_face",
        psdName: "きりたん/顔/*表情　/目/*その他/*あほ面",
        x: 676, y: 731, width: 210, height: 101
    },
    {
        img: "res/no-image.png",
        name: "两条海苔（眯眼）",
        id: "eyes_nori_eyes",
        psdName: "きりたん/顔/*表情　/目/*その他/*海苔二枚",
        x: 692, y: 740, width: 182, height: 82
    },
    {
        img: "res/no-image.png",
        name: "其他·螺旋眼",
        id: "eyes_spiral_eyes_2",
        psdName: "きりたん/顔/*表情　/目/*その他/*ぐるぐる",
        x: 669, y: 748, width: 228, height: 76
    },
    {
        img: "res/no-image.png",
        name: "生气眼",
        id: "eyes_angry_eyes",
        psdName: "きりたん/顔/*表情　/目/*その他/*怒り",
        x: 656, y: 753, width: 252, height: 75
    },
    {
        img: "res/no-image.png",
        name: "闪光眼",
        id: "eyes_glowing_eyes",
        psdName: "きりたん/顔/*表情　/目/*その他/*ピカー",
        x: 642, y: 625, width: 273, height: 217
    },
    {
        img: "res/no-image.png",
        name: "平静闭眼",
        id: "eyes_calm_closed",
        psdName: "きりたん/顔/*表情　/目/*閉じ系/*穏やか",
        x: 658, y: 785, width: 259, height: 47
    },
    {
        img: "res/no-image.png",
        name: "＞＜眼",
        id: "eyes_angle_eyes",
        psdName: "きりたん/顔/*表情　/目/*閉じ系/*＞＜",
        x: 656, y: 752, width: 252, height: 80
    },
    {
        img: "res/no-image.png",
        name: "坏笑眼",
        id: "eyes_smirk_eyes",
        psdName: "きりたん/顔/*表情　/目/*閉じ系/*ニヤ",
        x: 665, y: 770, width: 248, height: 62
    },
    {
        img: "res/no-image.png",
        name: "笑眯眯",
        id: "eyes_grin_grin",
        psdName: "きりたん/顔/*表情　/目/*閉じ系/*ニコ二ニコ",
        x: 664, y: 769, width: 249, height: 63
    },
    {
        img: "res/no-image.png",
        name: "喵—",
        id: "eyes_mouth_nyaa",
        psdName: "きりたん/顔/*表情　/目/*閉じ系/*にゃー",
        x: 656, y: 770, width: 258, height: 62
    },
    {
        img: "res/no-image.png",
        name: "横线",
        id: "eyes_line",
        psdName: "きりたん/顔/*表情　/目/*閉じ系/*--",
        x: 661, y: 775, width: 245, height: 57
    },
    {
        img: "res/no-image.png",
        name: "视线向下·通常",
        id: "eyes_normal_2",
        psdName: "きりたん/顔/*表情　/目/*視線下/*通常",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "视线向下·闪亮眼",
        id: "eyes_sparkle_eyes_2",
        psdName: "きりたん/顔/*表情　/目/*視線下/*キラキラ",
        x: 642, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "视线向下·爱心眼",
        id: "eyes_heart_eyes_2",
        psdName: "きりたん/顔/*表情　/目/*視線下/*♡",
        x: 642, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "半目（上）",
        id: "eyes_half_up",
        psdName: "きりたん/顔/*表情　/目/*半目視線差分/*半目上",
        x: 652, y: 764, width: 260, height: 68
    },
    {
        img: "res/no-image.png",
        name: "半目（下）",
        id: "eyes_half_down",
        psdName: "きりたん/顔/*表情　/目/*半目視線差分/*半目下",
        x: 652, y: 764, width: 260, height: 68
    },
    {
        img: "res/no-image.png",
        name: "半目（左）",
        id: "eyes_half_left",
        psdName: "きりたん/顔/*表情　/目/*半目視線差分/*半目左",
        x: 652, y: 764, width: 260, height: 68
    },
    {
        img: "res/no-image.png",
        name: "半目（正面）",
        id: "eyes_half_front",
        psdName: "きりたん/顔/*表情　/目/*半目視線差分/*半目正面",
        x: 652, y: 764, width: 260, height: 68
    },
    {
        img: "res/no-image.png",
        name: "半目（右）",
        id: "eyes_half_right",
        psdName: "きりたん/顔/*表情　/目/*半目視線差分/*半目右",
        x: 652, y: 764, width: 260, height: 68
    },
    {
        img: "res/no-image.png",
        name: "半目爱心",
        id: "eyes_half_heart",
        psdName: "きりたん/顔/*表情　/目/*半目視線差分/*半目♡",
        x: 652, y: 764, width: 260, height: 68
    },
    {
        img: "res/no-image.png",
        name: "三白眼视线差分·正面",
        id: "eyes_layer",
        psdName: "きりたん/顔/*表情　/目/*三白眼視線差分/*正面",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "三白眼视线差分·右手",
        id: "eyes_right",
        psdName: "きりたん/顔/*表情　/目/*三白眼視線差分/*右",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "三白眼视线差分·左手",
        id: "eyes_left",
        psdName: "きりたん/顔/*表情　/目/*三白眼視線差分/*左",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "三白眼视线差分·下",
        id: "eyes_layer_2",
        psdName: "きりたん/顔/*表情　/目/*三白眼視線差分/*下",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "三白眼视线差分·上",
        id: "eyes_layer_3",
        psdName: "きりたん/顔/*表情　/目/*三白眼視線差分/*上",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常视线差分·正面",
        id: "eyes_layer_4",
        psdName: "きりたん/顔/*表情　/目/*通常視線差分/*正面",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常视线差分·右手",
        id: "eyes_right_2",
        psdName: "きりたん/顔/*表情　/目/*通常視線差分/*右",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常视线差分·左手",
        id: "eyes_left_2",
        psdName: "きりたん/顔/*表情　/目/*通常視線差分/*左",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常视线差分·下",
        id: "eyes_layer_5",
        psdName: "きりたん/顔/*表情　/目/*通常視線差分/*下",
        x: 644, y: 739, width: 275, height: 93
    },
    {
        img: "res/no-image.png",
        name: "通常视线差分·上",
        id: "eyes_layer_6",
        psdName: "きりたん/顔/*表情　/目/*通常視線差分/*上",
        x: 644, y: 739, width: 275, height: 93
    }
]);

rowList_init("嘴巴", false, [
    {
        img: "res/no-image.png",
        name: "哈哇哇",
        id: "mouth_hawawa",
        psdName: "きりたん/顔/*表情　/口/*あ系/*はわわ",
        x: 770, y: 852, width: 83, height: 46
    },
    {
        img: "res/no-image.png",
        name: "啊哈",
        id: "mouth_aha",
        psdName: "きりたん/顔/*表情　/口/*あ系/*あは",
        x: 762, y: 844, width: 92, height: 58
    },
    {
        img: "res/no-image.png",
        name: "喵",
        id: "mouth_nya",
        psdName: "きりたん/顔/*表情　/口/*あ系/*にゃ",
        x: 768, y: 855, width: 56, height: 34
    },
    {
        img: "res/no-image.png",
        name: "啊口型",
        id: "mouth_a_open",
        psdName: "きりたん/顔/*表情　/口/*あ系/*あ",
        x: 780, y: 858, width: 52, height: 35
    },
    {
        img: "res/no-image.png",
        name: "ﾊﾟｯ",
        id: "mouth_pat",
        psdName: "きりたん/顔/*表情　/口/*あ系/*ﾊﾟｯ",
        x: 782, y: 857, width: 51, height: 37
    },
    {
        img: "res/no-image.png",
        name: "尼卡（笑）",
        id: "mouth_nika",
        psdName: "きりたん/顔/*表情　/口/*あ系/*ニカ",
        x: 771, y: 860, width: 65, height: 25
    },
    {
        img: "res/no-image.png",
        name: "呐哈—",
        id: "mouth_nahaa",
        psdName: "きりたん/顔/*表情　/口/*あ系/*なはー",
        x: 774, y: 846, width: 55, height: 53
    },
    {
        img: "res/no-image.png",
        name: "啊！",
        id: "mouth_a_exclaim",
        psdName: "きりたん/顔/*表情　/口/*あ系/*あ！",
        x: 774, y: 839, width: 93, height: 67
    },
    {
        img: "res/no-image.png",
        name: "尼帕（笑）",
        id: "mouth_nipa",
        psdName: "きりたん/顔/*表情　/口/*あ系/*ニパ",
        x: 767, y: 839, width: 75, height: 52
    },
    {
        img: "res/no-image.png",
        name: "嘁",
        id: "mouth_tch",
        psdName: "きりたん/顔/*表情　/口/*い系/*ッチ",
        x: 775, y: 866, width: 52, height: 13
    },
    {
        img: "res/no-image.png",
        name: "衣口型",
        id: "mouth_i_open",
        psdName: "きりたん/顔/*表情　/口/*い系/*い",
        x: 776, y: 861, width: 70, height: 31
    },
    {
        img: "res/no-image.png",
        name: "呜依",
        id: "mouth_uii",
        psdName: "きりたん/顔/*表情　/口/*い系/*ういい",
        x: 771, y: 859, width: 68, height: 28
    },
    {
        img: "res/no-image.png",
        name: "嘿嘿",
        id: "mouth_nihi",
        psdName: "きりたん/顔/*表情　/口/*い系/*にひ",
        x: 791, y: 848, width: 47, height: 30
    },
    {
        img: "res/no-image.png",
        name: "啾",
        id: "mouth_chu",
        psdName: "きりたん/顔/*表情　/口/*う系/*ちゅ",
        x: 756, y: 853, width: 25, height: 36
    },
    {
        img: "res/no-image.png",
        name: "呜（小）",
        id: "mouth_u_small",
        psdName: "きりたん/顔/*表情　/口/*う系/*う小",
        x: 779, y: 870, width: 17, height: 14
    },
    {
        img: "res/no-image.png",
        name: "呜（大）",
        id: "mouth_u_big",
        psdName: "きりたん/顔/*表情　/口/*う系/*う大",
        x: 776, y: 854, width: 28, height: 32
    },
    {
        img: "res/no-image.png",
        name: "呜嘻",
        id: "mouth_uhi",
        psdName: "きりたん/顔/*表情　/口/*え系/*うひ",
        x: 772, y: 871, width: 57, height: 13
    },
    {
        img: "res/no-image.png",
        name: "呜诶",
        id: "mouth_uee",
        psdName: "きりたん/顔/*表情　/口/*え系/*うええ",
        x: 768, y: 862, width: 72, height: 34
    },
    {
        img: "res/no-image.png",
        name: "诶口型",
        id: "mouth_e_open",
        psdName: "きりたん/顔/*表情　/口/*え系/*え",
        x: 782, y: 862, width: 46, height: 22
    },
    {
        img: "res/no-image.png",
        name: "口水",
        id: "mouth_drool",
        psdName: "きりたん/顔/*表情　/口/*え系/*よだれ",
        x: 774, y: 862, width: 61, height: 26
    },
    {
        img: "res/no-image.png",
        name: "诶…",
        id: "mouth_ee",
        psdName: "きりたん/顔/*表情　/口/*え系/*えぇ…",
        x: 783, y: 857, width: 63, height: 31
    },
    {
        img: "res/no-image.png",
        name: "哦口型",
        id: "mouth_o_open",
        psdName: "きりたん/顔/*表情　/口/*お系/*お",
        x: 786, y: 867, width: 30, height: 23
    },
    {
        img: "res/no-image.png",
        name: "咧啰咧啰",
        id: "mouth_rerorero",
        psdName: "きりたん/顔/*表情　/口/*お系/*れろれろ",
        x: 766, y: 853, width: 44, height: 52
    },
    {
        img: "res/no-image.png",
        name: "哟",
        id: "mouth_nyo",
        psdName: "きりたん/顔/*表情　/口/*お系/*にょ",
        x: 769, y: 847, width: 45, height: 48
    },
    {
        img: "res/no-image.png",
        name: "嗯口型",
        id: "mouth_n",
        psdName: "きりたん/顔/*表情　/口/*ん系/*ん",
        x: 790, y: 882, width: 11, height: 7
    },
    {
        img: "res/no-image.png",
        name: "扭",
        id: "mouth_nyu",
        psdName: "きりたん/顔/*表情　/口/*ん系/*にゅ",
        x: 768, y: 865, width: 44, height: 12
    },
    {
        img: "res/no-image.png",
        name: "嗯——",
        id: "mouth_nn",
        psdName: "きりたん/顔/*表情　/口/*ん系/*んーー",
        x: 766, y: 863, width: 59, height: 10
    },
    {
        img: "res/no-image.png",
        name: "舔",
        id: "mouth_lick",
        psdName: "きりたん/顔/*表情　/口/*ん系/*ペロ",
        x: 762, y: 857, width: 74, height: 26
    },
    {
        img: "res/no-image.png",
        name: "噗—",
        id: "mouth_puku",
        psdName: "きりたん/顔/*表情　/口/*ん系/*ぷくー",
        x: 784, y: 851, width: 41, height: 27
    },
    {
        img: "res/no-image.png",
        name: "尼可（笑）",
        id: "mouth_niko",
        psdName: "きりたん/顔/*表情　/口/*ん系/*ニコ",
        x: 770, y: 866, width: 49, height: 16
    },
    {
        img: "res/no-image.png",
        name: "疯狂笑",
        id: "mouth_psycho_smile",
        psdName: "きりたん/顔/*表情　/口/*ん系/*サイコ笑い",
        x: 739, y: 845, width: 111, height: 42
    },
    {
        img: "res/no-image.png",
        name: "呣呣",
        id: "mouth_mumu",
        psdName: "きりたん/顔/*表情　/口/*ん系/*むむ",
        x: 780, y: 871, width: 41, height: 11
    },
    {
        img: "res/no-image.png",
        name: "呣",
        id: "mouth_mu",
        psdName: "きりたん/顔/*表情　/口/*ん系/*む",
        x: 787, y: 866, width: 21, height: 12
    },
    {
        img: "res/no-image.png",
        name: "呣扭呣扭",
        id: "mouth_munyumunya",
        psdName: "きりたん/顔/*表情　/口/*ん系/*むにゅむにゅ",
        x: 768, y: 870, width: 63, height: 8
    },
    {
        img: "res/no-image.png",
        name: "嘿",
        id: "mouth_he",
        psdName: "きりたん/顔/*表情　/口/*ん系/*へ",
        x: 772, y: 857, width: 42, height: 22
    },
    {
        img: "res/no-image.png",
        name: "得意笑",
        id: "mouth_smug_smile",
        psdName: "きりたん/顔/*表情　/口/*ん系/*どやスマイル",
        x: 774, y: 851, width: 58, height: 28
    },
    {
        img: "res/no-image.png",
        name: "吐舌",
        id: "mouth_tongue_out",
        psdName: "きりたん/顔/*表情　/口/*ん系/*べー",
        x: 771, y: 868, width: 57, height: 28
    }
]);

rowList_init("脸颊", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "cheek_normal",
        psdName: "きりたん/顔/*表情　/頬/*通常",
        x: 640, y: 788, width: 268, height: 83
    },
    {
        img: "res/no-image.png",
        name: "害羞",
        id: "cheek_shy",
        psdName: "きりたん/顔/*表情　/頬/*照れ",
        x: 652, y: 770, width: 256, height: 107
    },
    {
        img: "res/no-image.png",
        name: "滑稽",
        id: "cheek_comical",
        psdName: "きりたん/顔/*表情　/頬/*コミカル",
        x: 674, y: 820, width: 229, height: 26
    },
    {
        img: "res/no-image.png",
        name: "满脸通红",
        id: "cheek_red_face",
        psdName: "きりたん/顔/*表情　/頬/*顔真っ赤",
        x: 594, y: 634, width: 404, height: 279
    },
    {
        img: "res/no-image.png",
        name: "脸红",
        id: "cheek_blush_hair_over_eyes_only",
        psdName: "きりたん/顔/*表情　/頬/*顔真っ赤（目隠れ専用）",
        x: 673, y: 755, width: 232, height: 155
    },
    {
        img: "res/no-image.png",
        name: "黑眼圈",
        id: "cheek_eye_bags2",
        psdName: "きりたん/顔/*表情　/頬/目のくま",
        x: 659, y: 766, width: 255, height: 75
    }
]);

rowList_init("呆毛", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "ahoge_normal",
        psdName: "きりたん/髪/アホ毛/*通常",
        x: 754, y: 415, width: 86, height: 63
    },
    {
        img: "res/no-image.png",
        name: "竖起呆毛",
        id: "ahoge_up",
        psdName: "きりたん/髪/アホ毛/*ピン",
        x: 811, y: 355, width: 32, height: 114
    },
    {
        img: "res/no-image.png",
        name: "弱弱呆毛",
        id: "ahoge_weak_ahoge",
        psdName: "きりたん/髪/アホ毛/*へなあ",
        x: 726, y: 453, width: 107, height: 72
    }
]);

rowList_init("发饰", true, [
    {
        img: "res/no-image.png",
        name: "菜刀（通常）",
        id: "hair_ornament_kitchen_knife_normal",
        psdName: "きりたん/髪/髪飾り/包丁（通常）",
        x: 562, y: 485, width: 548, height: 230
    },
    {
        img: "res/no-image.png",
        name: "菜刀（放下）",
        id: "hair_ornament_kitchen_knife_down",
        psdName: "きりたん/髪/髪飾り/包丁（下げ）",
        x: 559, y: 546, width: 566, height: 195
    },
    {
        img: "res/no-image.png",
        name: "菜刀",
        id: "hair_ornament_kitchen_knife_ponytail",
        psdName: "きりたん/髪/髪飾り/包丁（ポニテ用）",
        x: 826, y: 362, width: 202, height: 161
    },
    {
        img: "res/no-image.png",
        name: "山彦耳",
        id: "hair_ornament_itako_ears",
        psdName: "きりたん/髪/髪飾り/イタコ耳",
        x: 620, y: 342, width: 432, height: 293
    },
    {
        img: "res/no-image.png",
        name: "俊子",
        id: "hair_ornament_zunko",
        psdName: "きりたん/髪/髪飾り/ずん子",
        x: 644, y: 461, width: 358, height: 206
    },
    {
        img: "res/no-image.png",
        name: "俊达萌",
        id: "hair_ornament_zundamon_face",
        psdName: "きりたん/髪/髪飾り/ずんだもん",
        x: 565, y: 398, width: 525, height: 262
    },
    {
        img: "res/no-image.png",
        name: "蝴蝶结",
        id: "hair_ornament_ribbon",
        psdName: "きりたん/髪/髪飾り/リボン",
        x: 591, y: 488, width: 511, height: 183
    },
    {
        img: "res/no-image.png",
        name: "山彦发夹",
        id: "hair_ornament_itako_hairpin",
        psdName: "きりたん/髪/髪飾り/イタコ髪留め（ローツインテ専用）",
        x: 654, y: 786, width: 433, height: 80
    },
    {
        img: "res/no-image.png",
        name: "菜刀（2）",
        id: "hair_ornament_kitchen_knife_low_twintails",
        psdName: "きりたん/髪/髪飾り/包丁（ローツインテ専用）",
        x: 1014, y: 737, width: 131, height: 236
    },
    {
        img: "res/no-image.png",
        name: "洗头帽",
        id: "hair_ornament_shampoo_hat",
        psdName: "きりたん/髪/髪飾り/シャンプーハット",
        x: 507, y: 515, width: 650, height: 153
    }
]);

rowList_init("耳机", true, [
    {
        img: "res/no-image.png",
        name: "本体",
        id: "headset_body",
        psdName: "きりたん/髪/髪飾り/ヘッドセット/本体",
        x: 588, y: 464, width: 478, height: 408
    },
    {
        img: "res/no-image.png",
        name: "猫耳",
        id: "headset_cat_ears",
        psdName: "きりたん/髪/髪飾り/ヘッドセット/ネコ耳",
        x: 638, y: 415, width: 341, height: 169
    },
    {
        img: "res/no-image.png",
        name: "麦克风",
        id: "headset_microphone",
        psdName: "きりたん/髪/髪飾り/ヘッドセット/マイク",
        x: 812, y: 828, width: 140, height: 98
    }
]);

rowList_init("头巾+差分", false, [
    {
        img: "res/no-image.png",
        name: "白色",
        id: "headband_plus_white",
        psdName: "きりたん/髪/髪飾り/ハチマキ＋α/*白",
        x: 604, y: 507, width: 419, height: 511
    },
    {
        img: "res/no-image.png",
        name: "红色",
        id: "headband_plus_red",
        psdName: "きりたん/髪/髪飾り/ハチマキ＋α/*赤",
        x: 605, y: 507, width: 419, height: 511
    },
    {
        img: "res/no-image.png",
        name: "头巾「喜欢俊子」",
        id: "headband_plus_headband_zunko_love",
        psdName: "きりたん/髪/髪飾り/ハチマキ＋α/*ずん子LOVE",
        x: 606, y: 507, width: 417, height: 511
    },
    {
        img: "res/no-image.png",
        name: "头巾「合格」",
        id: "headband_plus_headband_pass",
        psdName: "きりたん/髪/髪飾り/ハチマキ＋α/*合●格",
        x: 610, y: 507, width: 413, height: 511
    },
    {
        img: "res/no-image.png",
        name: "头巾「必胜」",
        id: "headband_plus_headband_must_win",
        psdName: "きりたん/髪/髪飾り/ハチマキ＋α/*必●勝",
        x: 604, y: 507, width: 419, height: 511
    },
    {
        img: "res/no-image.png",
        name: "头巾「推俊达萌」",
        id: "headband_plus_headband_oshi",
        psdName: "きりたん/髪/髪飾り/ハチマキ＋α/*ズッ推し",
        x: 604, y: 507, width: 419, height: 511
    }
]);

rowList_init("头发", false, [
    {
        img: "res/no-image.png",
        name: "通常",
        id: "hair_normal",
        psdName: "きりたん/髪/髪/*通常",
        x: 536, y: 570, width: 654, height: 364
    },
    {
        img: "res/no-image.png",
        name: "马尾",
        id: "hair_ponytail",
        psdName: "きりたん/髪/髪/*ポニテ",
        x: 893, y: 422, width: 307, height: 327
    },
    {
        img: "res/no-image.png",
        name: "放发",
        id: "hair_down",
        psdName: "きりたん/髪/髪/*おろし",
        x: 611, y: 586, width: 479, height: 425
    },
    {
        img: "res/no-image.png",
        name: "低双马尾",
        id: "hair_low_twintails",
        psdName: "きりたん/髪/髪/*ローツインテ",
        x: 548, y: 595, width: 643, height: 455
    },
    {
        img: "res/no-image.png",
        name: "遮眼发",
        id: "hair_over_eyes",
        psdName: "きりたん/髪/髪/目隠れ",
        x: 621, y: 475, width: 377, height: 370
    }
]);

rowList_init("素体", false, [
    {
        img: "res/no-image.png",
        name: "晒黑素体",
        id: "base_body_tanned_body2",
        psdName: "きりたん/素体/*日焼け（水着、バニー、だるT、紺スクール水着、下着　専用）",
        x: 554, y: 455, width: 523, height: 1801
    },
    {
        img: "res/no-image.png",
        name: "通常",
        id: "base_body_normal",
        psdName: "きりたん/素体/*通常",
        x: 554, y: 455, width: 523, height: 1801
    }
]);

rowList_init("气场", true, [
    {
        img: "res/no-image.png",
        name: "喜欢喜欢气场",
        id: "aura_love_aura",
        psdName: "きりたん/オーラ/*好き好きオーラ",
        x: 319, y: 210, width: 1025, height: 848
    },
    {
        img: "res/no-image.png",
        name: "不祥气场",
        id: "aura_ominous_aura",
        psdName: "きりたん/オーラ/*不穏",
        x: 335, y: 138, width: 1011, height: 912
    },
    {
        img: "res/no-image.png",
        name: "蓬松光",
        id: "aura_fluffy_glow",
        psdName: "きりたん/オーラ/*ぽわぽわ",
        x: 668, y: 274, width: 606, height: 599
    },
    {
        img: "res/no-image.png",
        name: "后光",
        id: "aura_halo",
        psdName: "きりたん/オーラ/*後光",
        x: 399, y: 185, width: 904, height: 788
    }
]);

rowList_init("背后饰品", true, [
    {
        img: "res/no-image.png",
        name: "切蒲英棒",
        id: "back_accessory_kiritanpo",
        psdName: "きりたん/後ろアクセサリー/きりたんぽ",
        x: 404, y: 644, width: 998, height: 693
    },
    {
        img: "res/no-image.png",
        name: "背后蝴蝶结",
        id: "back_accessory_back_ribbon",
        psdName: "きりたん/後ろアクセサリー/後ろリボン",
        x: 536, y: 1121, width: 654, height: 592
    }
]);

rowList_init("书包+配件", true, [
    {
        img: "res/no-image.png",
        name: "书包本体",
        id: "schoolbag_plus_schoolbag_body",
        psdName: "きりたん/後ろアクセサリー/ランドセル+α/ランドセル本体",
        x: 702, y: 906, width: 442, height: 409
    },
    {
        img: "res/no-image.png",
        name: "钥匙扣",
        id: "schoolbag_plus_keychain",
        psdName: "きりたん/後ろアクセサリー/ランドセル+α/キーホルダー",
        x: 1072, y: 1113, width: 64, height: 111
    }
]);


kiritanJJApplyDefaultPicks([
    "underwear_shorts",
    "underwear_inner",
    "underwear_body_7",
    "eyebrows_normal_high",
    "eyes_normal_sanpaku",
    "mouth_mumu",
    "cheek_normal",
    "ahoge_normal",
    "hair_ornament_kitchen_knife_normal",
    "hair_normal",
    "base_body_normal"
]);
