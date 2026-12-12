// 平鱼切蒲英（东北切蒲英）侧坐立绘脚本
// 结构按きりたん.psd 生成：画布 900 x 1000，27 组 / 150 个图层
// 画师禁止二次配布，因此仓库不内置 PNG 素材，只登记结构、默认选中和联动逻辑；
// 用户自行导入 PSD 后，运行时会把解析出的图层图片按 psdName/位置贴到下面的图层项上
canvasSizeX = 900;
canvasSizeY = 1000;
nowActor = "(平鱼)东北切蒲英";
var painter = "平鱼"; // 画师名：显示在立绘介绍界面
document.body.dataset.actor = nowActor;
var readMe = `东北切蒲英立绘（平鱼绘）禁止二次配布
========================================
※本素材禁止二次配布：小工具只提供「自行导入 PSD」的入口，不内置任何素材文件。
今回の素材についていろいろ
------------------------------
使用に関しては非商用のものに限らせて頂きます。

ニコニコ、youtubeでの利用は可能です。

追記：収益化については双方問題ございません。
　　　版権元に配慮してご利用ください。
（印刷物やデータの入ったもののDL販売など直接的に利益が出ることは禁じてます。）

他者を誹謗中傷するような作品、政治、宗教に関する使用はお控え下さい。
コンテンツツリーの登録は任意で、登録してくれるとすごく喜びます。
加工、改変等については良識の範囲内で、面白ければいいです。
二次配布は禁止にてお願いします。
------------------------------
そんな感じです。

使用について、psdを開く環境でのみお使いいただけます。

今回差分量は控えめです。
実は最近noitaに嵌ってます。

かれい
@flat_fish_`;

// ============================================================
// 立绘联动逻辑（actorHooks）
// 素材结构来自 PSD，下面这些规则是按图层含义推测出来的，可在「自动适配人物图层」开关里关掉
// 1) 睁眼组与闭眼组互斥（只取消另一组的选择，不限制眼白 / 睫毛 / 眼泪 / 黑眼圈）
// 2) 手杖只有「握持」手型时才显示，换其他手型自动收起
// 3) 电竞椅/床/马桶 与 桑拿椅 互斥
// ============================================================
actorHooks[nowActor] = kiritanFlatfishHook;
function kiritanFlatfishHook(clickItem){
    //这次点的是哪一组；应用预设码时没有列表信息，直接跳过互斥
    var clickedTitle = (clickItem && clickItem.addTarget && clickItem.addTarget.theTitle)
        ? clickItem.addTarget.theTitle.innerText : "";

    //----- 1) 睁眼 / 闭眼只做互斥，不锁死 -----
    //点睁眼就取消闭眼，点闭眼就取消睁眼
    if(clickedTitle === "眼睛（闭合）"){
        clearTheRowListState("眼睛（睁开）");
        //闭眼用不到睫毛和眼白，直接取消这两项
        clearTheRowListState("睫毛");
        clearTheRowListState("眼白");
    }
    else if(clickedTitle === "眼睛（睁开）"){
        clearTheRowListState("眼睛（闭合）");
    }
    //点了睫毛或眼白，闭合的眼睛自动取消；其它图层（眼泪、半睁眼白等）仍自由勾选
    else if(clickedTitle === "睫毛" || clickedTitle === "眼白"){
        clearTheRowListState("眼睛（闭合）");
    }

    //----- 2) 手杖只在握持手型下显示 -----
    if(getItemStateByID("Holding")){
        changeTheRowListState("手杖", "", true);
    }
    else{
        //没选握持就把手杖收起来，同时清掉已选的手杖
        changeTheRowListState("手杖", "", false);
        clearTheRowListState("手杖");
    }

    //----- 3) 椅子与桑拿椅互斥 -----
    if(getListSelectStateByID("桑拿椅")){
        clearTheRowListState("椅子");
    }
    else if(getListSelectStateByID("椅子")){
        clearTheRowListState("桑拿椅");
    }
}

rowList_init("图标", true, [
    {
        img: "res/kiritanFlatfish/Icons/Oh.png",
        name: "哦!",
        id: "Oh",
        psdName: "アイコン/おっ",
        x: 226,
        y: 181,
        width: 66,
        height: 124
    },
    {
        img: "res/kiritanFlatfish/Icons/Annoyed.png",
        name: "不爽",
        id: "Annoyed",
        psdName: "アイコン/むか",
        x: 441,
        y: 150,
        width: 85,
        height: 75
    },
    {
        img: "res/kiritanFlatfish/Icons/ExclaimQuestion.png",
        name: "！？",
        id: "ExclaimQuestion",
        psdName: "アイコン/！？",
        x: 242,
        y: 53,
        width: 111,
        height: 114
    },
    {
        img: "res/kiritanFlatfish/Icons/Exclaim.png",
        name: "感叹号",
        id: "Exclaim",
        psdName: "アイコン/！",
        x: 289,
        y: 61,
        width: 59,
        height: 103
    },
    {
        img: "res/kiritanFlatfish/Icons/Question.png",
        name: "问号",
        id: "Question",
        psdName: "アイコン/？",
        x: 426,
        y: 30,
        width: 52,
        height: 90
    },
    {
        img: "res/kiritanFlatfish/Icons/Dizzy.png",
        name: "圈圈",
        id: "Dizzy",
        psdName: "アイコン/ぐるぐる",
        x: 194,
        y: 139,
        width: 123,
        height: 79
    },
    {
        img: "res/kiritanFlatfish/Icons/Grit.png",
        name: "呲牙",
        id: "Grit",
        psdName: "アイコン/ぎぎ",
        x: 194,
        y: 166,
        width: 123,
        height: 166
    },
    {
        img: "res/kiritanFlatfish/Icons/Realize.png",
        name: "哈!",
        id: "Realize",
        psdName: "アイコン/はっ",
        x: 233,
        y: 107,
        width: 102,
        height: 170
    },
    {
        img: "res/kiritanFlatfish/Icons/Sparkle.png",
        name: "闪闪",
        id: "Sparkle",
        psdName: "アイコン/きらきら",
        x: 237,
        y: 82,
        width: 422,
        height: 336
    },
    {
        img: "res/kiritanFlatfish/Icons/Kyupin.png",
        name: "心动",
        id: "Kyupin",
        psdName: "アイコン/きゅぴん",
        x: 148,
        y: 117,
        width: 189,
        height: 232
    },
    {
        img: "res/kiritanFlatfish/Icons/Gaa.png",
        name: "嘎—",
        id: "Gaa",
        psdName: "アイコン/がー",
        x: 206,
        y: 79,
        width: 130,
        height: 135
    },
    {
        img: "res/kiritanFlatfish/Icons/Laugh.png",
        name: "笑",
        id: "Laugh",
        psdName: "アイコン/笑い",
        x: 210,
        y: 180,
        width: 149,
        height: 278
    },
    {
        img: "res/kiritanFlatfish/Icons/Pop.png",
        name: "啪!",
        id: "Pop",
        psdName: "アイコン/ぱっ",
        x: 232,
        y: 183,
        width: 128,
        height: 236
    },
    {
        img: "res/kiritanFlatfish/Icons/Ascend.png",
        name: "升天",
        id: "Ascend",
        psdName: "アイコン/昇天",
        x: 300,
        y: 40,
        width: 302,
        height: 59
    },
    {
        img: "res/kiritanFlatfish/Icons/Gloom.png",
        name: "阴郁",
        id: "Gloom",
        psdName: "アイコン/どんより",
        x: 418,
        y: 103,
        width: 103,
        height: 152
    },
    {
        img: "res/kiritanFlatfish/Icons/Relief.png",
        name: "松口气",
        id: "Relief",
        psdName: "アイコン/ほっ",
        x: 229,
        y: 302,
        width: 87,
        height: 77
    },
    {
        img: "res/kiritanFlatfish/Icons/Smoke.png",
        name: "烟",
        id: "Smoke",
        psdName: "アイコン/煙",
        x: 161,
        y: 69,
        width: 567,
        height: 125
    },
    {
        img: "res/kiritanFlatfish/Icons/Steam.png",
        name: "蒸汽",
        id: "Steam",
        psdName: "アイコン/ゆげ",
        x: 279,
        y: -23,
        width: 385,
        height: 303
    },
    {
        img: "res/kiritanFlatfish/Icons/SweatBurst.png",
        name: "大汗",
        id: "SweatBurst",
        psdName: "アイコン/あせあせ",
        x: 207,
        y: 270,
        width: 147,
        height: 155
    },
    {
        img: "res/kiritanFlatfish/Icons/Furious.png",
        name: "火大",
        id: "Furious",
        psdName: "アイコン/カッ",
        x: 77,
        y: 225,
        width: 248,
        height: 136
    },
    {
        img: "res/kiritanFlatfish/Icons/Heart.png",
        name: "心",
        id: "Heart",
        psdName: "アイコン/ハート",
        x: 224,
        y: 278,
        width: 70,
        height: 48
    },
    {
        img: "res/kiritanFlatfish/Icons/Hearts.png",
        name: "多心",
        id: "Hearts",
        psdName: "アイコン/ハート多",
        x: 264,
        y: 211,
        width: 297,
        height: 158
    },
    {
        img: "res/kiritanFlatfish/Icons/Sigh.png",
        name: "叹气",
        id: "Sigh",
        psdName: "アイコン/吐息",
        x: 271,
        y: 284,
        width: 290,
        height: 105
    },
]);

rowList_init("头饰", false, [
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Mask.png",
        name: "口罩",
        id: "Mask",
        psdName: "上部パーツ/飾り/マスク",
        x: 350,
        y: 267,
        width: 156,
        height: 100
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Headphones.png",
        name: "耳机",
        id: "Headphones",
        psdName: "上部パーツ/飾り/ヘッドホン",
        x: 406,
        y: 126,
        width: 146,
        height: 192
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/PinMic.png",
        name: "领夹麦",
        id: "PinMic",
        psdName: "上部パーツ/飾り/ピンマイク",
        x: 329,
        y: 334,
        width: 54,
        height: 39
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Mic.png",
        name: "麦克风",
        id: "Mic",
        psdName: "上部パーツ/飾り/マイク",
        x: 0,
        y: 211,
        width: 294,
        height: 221
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/CatEars.png",
        name: "猫耳",
        id: "CatEars",
        psdName: "上部パーツ/飾り/猫耳",
        x: 300,
        y: 60,
        width: 220,
        height: 153
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Flower.png",
        name: "花",
        id: "Flower",
        psdName: "上部パーツ/飾り/はな",
        x: 455,
        y: 179,
        width: 42,
        height: 42
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/LongOrnament.png",
        name: "长发饰",
        id: "LongOrnament",
        psdName: "上部パーツ/飾り/長め",
        x: 314,
        y: 141,
        width: 313,
        height: 213
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/UsualOrnament.png",
        name: "常用发饰",
        id: "UsualOrnament",
        psdName: "上部パーツ/飾り/いつもの",
        x: 314,
        y: 141,
        width: 298,
        height: 198
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Blade.png",
        name: "刀刃",
        id: "Blade",
        psdName: "上部パーツ/飾り/刃",
        x: 314,
        y: 141,
        width: 293,
        height: 99
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Dango.png",
        name: "团子",
        id: "Dango",
        psdName: "上部パーツ/飾り/団子",
        x: 327,
        y: 115,
        width: 246,
        height: 92
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Ornament/Towel.png",
        name: "毛巾",
        id: "Towel",
        psdName: "上部パーツ/飾り/タオル",
        x: 345,
        y: 103,
        width: 193,
        height: 69
    },
]);

rowList_init("桑拿道具", true, [
    {
        img: "res/kiritanFlatfish/UpperParts/Sauna/Ladle.png",
        name: "长柄勺",
        id: "Ladle",
        psdName: "上部パーツ/サウナ/おたま",
        x: 17,
        y: 574,
        width: 299,
        height: 190
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Sauna/ColdBath.png",
        name: "冷水池",
        id: "ColdBath",
        psdName: "上部パーツ/サウナ/水風呂",
        x: 21,
        y: 571,
        width: 1342,
        height: 456
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Sauna/Grass.png",
        name: "草",
        id: "Grass",
        psdName: "上部パーツ/サウナ/草",
        x: 18,
        y: 549,
        width: 289,
        height: 194
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Sauna/Finnish/WoodBox.png",
        name: "木箱",
        id: "WoodBox",
        psdName: "上部パーツ/サウナ/フィンランド式/箱",
        x: 453,
        y: 519,
        width: 433,
        height: 482
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Sauna/Finnish/BirchWhisk.png",
        name: "白桦扇",
        id: "BirchWhisk",
        psdName: "上部パーツ/サウナ/フィンランド式/VASTA",
        x: 31,
        y: 449,
        width: 275,
        height: 306
    },
    {
        img: "res/kiritanFlatfish/UpperParts/Sauna/Finnish/Propane.png",
        name: "煤气罐",
        id: "Propane",
        psdName: "上部パーツ/サウナ/フィンランド式/プロパン",
        x: 366,
        y: 704,
        width: 246,
        height: 413
    },
]);

rowList_init("椅子扶手", false, [
    {
        img: "res/kiritanFlatfish/UpperParts/Armrest.png",
        name: "椅子扶手",
        id: "Armrest",
        psdName: "上部パーツ/椅子肘置き",
        x: 437,
        y: 568,
        width: 250,
        height: 316
    },
]);

rowList_init("光照效果", false, [
    {
        img: "res/kiritanFlatfish/UpperParts/NormalClothes.png",
        name: "顶光",
        id: "SpotLight",
        psdName: "上部パーツ/通常服用",
        x: 124,
        y: 80,
        width: 664,
        height: 921
    },
]);

rowList_init("手杖", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Cane/Cane.png",
        name: "手杖",
        id: "Cane",
        psdName: "きりたん/手/持ち手/杖/初期",
        x: 134,
        y: 351,
        width: 118,
        height: 240
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Cane/CaneGreen.png",
        name: "手杖·绿",
        id: "CaneGreen",
        psdName: "きりたん/手/持ち手/杖/緑",
        x: 137,
        y: 360,
        width: 98,
        height: 196
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Cane/CaneYellow.png",
        name: "手杖·黄",
        id: "CaneYellow",
        psdName: "きりたん/手/持ち手/杖/黄",
        x: 116,
        y: 332,
        width: 118,
        height: 220
    },
]);

rowList_init("手", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Controller.png",
        name: "手柄",
        id: "Controller",
        psdName: "きりたん/手/コントローラー",
        x: 165,
        y: 476,
        width: 179,
        height: 98
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Gendo.png",
        name: "碇司令式",
        id: "Gendo",
        psdName: "きりたん/手/ゲンドウ",
        x: 204,
        y: 471,
        width: 138,
        height: 108
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/PotterWheel.png",
        name: "拉坯",
        id: "PotterWheel",
        psdName: "きりたん/手/ろくろ",
        x: 169,
        y: 464,
        width: 177,
        height: 152
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Mamazon.png",
        name: "纸箱",
        id: "Mamazon",
        psdName: "きりたん/手/mamazon",
        x: 152,
        y: 407,
        width: 210,
        height: 178
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Holding/Holding.png",
        name: "握持",
        id: "Holding",
        psdName: "きりたん/手/持ち手/持ち手",
        x: 181,
        y: 474,
        width: 159,
        height: 95
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hands/Grip.png",
        name: "握拳",
        id: "Grip",
        psdName: "きりたん/手/にぎり",
        x: 175,
        y: 471,
        width: 169,
        height: 103
    },
]);

rowList_init("面部阴影", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/FaceShadow.png",
        name: "阴影",
        id: "FaceShadow",
        psdName: "きりたん/本体/表情/闇",
        x: 333,
        y: 154,
        width: 177,
        height: 149
    },
]);

rowList_init("眉毛", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyebrows/NormalBrow.png",
        name: "普通眉",
        id: "NormalBrow",
        psdName: "きりたん/本体/表情/まゆげ/通常",
        x: 349,
        y: 203,
        width: 83,
        height: 51
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyebrows/SadBrow.png",
        name: "悲伤眉",
        id: "SadBrow",
        psdName: "きりたん/本体/表情/まゆげ/悲しみ",
        x: 346,
        y: 209,
        width: 93,
        height: 45
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyebrows/SurprisedBrow.png",
        name: "惊讶眉",
        id: "SurprisedBrow",
        psdName: "きりたん/本体/表情/まゆげ/驚き",
        x: 342,
        y: 189,
        width: 85,
        height: 54
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyebrows/QuestionBrow.png",
        name: "疑惑眉",
        id: "QuestionBrow",
        psdName: "きりたん/本体/表情/まゆげ/ん？",
        x: 348,
        y: 206,
        width: 82,
        height: 46
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyebrows/AngryBrow.png",
        name: "生气眉",
        id: "AngryBrow",
        psdName: "きりたん/本体/表情/まゆげ/おこ",
        x: 339,
        y: 211,
        width: 87,
        height: 47
    },
]);

rowList_init("眼泪", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/TearsOpen.png",
        name: "眼泪(睁眼)",
        id: "TearsOpen",
        psdName: "きりたん/本体/表情/目/開き/涙",
        x: 433,
        y: 254,
        width: 21,
        height: 18
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/TearsClosed.png",
        name: "眼泪(闭眼)",
        id: "TearsClosed",
        psdName: "きりたん/本体/表情/目/閉じ/涙",
        x: 442,
        y: 245,
        width: 21,
        height: 18
    },
]);

rowList_init("黑眼圈", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/DarkCircles.png",
        name: "黑眼圈",
        id: "DarkCircles",
        psdName: "きりたん/本体/表情/目/開き/クマ",
        x: 360,
        y: 265,
        width: 80,
        height: 33
    },
]);

rowList_init("眼睛（闭合）", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/ClosedFlat.png",
        name: "闭眼·平",
        id: "ClosedFlat",
        psdName: "きりたん/本体/表情/目/閉じ/○○平",
        x: 345,
        y: 227,
        width: 108,
        height: 72
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/ClosedFlatTears.png",
        name: "闭眼·平(泪)",
        id: "ClosedFlatTears",
        psdName: "きりたん/本体/表情/目/閉じ/○○平涙",
        x: 345,
        y: 229,
        width: 109,
        height: 73
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/ClosedRound.png",
        name: "闭眼·圆",
        id: "ClosedRound",
        psdName: "きりたん/本体/表情/目/閉じ/○○",
        x: 348,
        y: 230,
        width: 100,
        height: 68
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/ClosedRoundTears.png",
        name: "闭眼·圆(泪)",
        id: "ClosedRoundTears",
        psdName: "きりたん/本体/表情/目/閉じ/○○涙",
        x: 348,
        y: 230,
        width: 100,
        height: 68
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/AngryEyes.png",
        name: "生气闭眼",
        id: "AngryEyes",
        psdName: "きりたん/本体/表情/目/閉じ/おこ/おこ",
        x: 348,
        y: 229,
        width: 108,
        height: 72
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/AngryEyesBall.png",
        name: "生气闭眼(有眼球)",
        id: "AngryEyesBall",
        psdName: "きりたん/本体/表情/目/閉じ/おこ/おこ眼球アリ",
        x: 348,
        y: 229,
        width: 108,
        height: 73
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/ClosedCat.png",
        name: "猫眼",
        id: "ClosedCat",
        psdName: "きりたん/本体/表情/目/閉じ/ねこ",
        x: 350,
        y: 225,
        width: 110,
        height: 74
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/XxEyes.png",
        name: ">< 眼",
        id: "XxEyes",
        psdName: "きりたん/本体/表情/目/閉じ/＞＜",
        x: 342,
        y: 229,
        width: 120,
        height: 72
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/LineEyes.png",
        name: "平线眼",
        id: "LineEyes",
        psdName: "きりたん/本体/表情/目/閉じ/ーー",
        x: 347,
        y: 238,
        width: 121,
        height: 58
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/SmileEyes.png",
        name: "微笑闭眼",
        id: "SmileEyes",
        psdName: "きりたん/本体/表情/目/閉じ/にっこり",
        x: 343,
        y: 230,
        width: 121,
        height: 63
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/SleepEyes.png",
        name: "睡眼",
        id: "SleepEyes",
        psdName: "きりたん/本体/表情/目/閉じ/眠り",
        x: 349,
        y: 241,
        width: 114,
        height: 53
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Closed/SpiralEyes.png",
        name: "蚊香眼",
        id: "SpiralEyes",
        psdName: "きりたん/本体/表情/目/閉じ/ぐる",
        x: 347,
        y: 230,
        width: 111,
        height: 65
    },
]);

rowList_init("睫毛", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Lashes/Lashes.png",
        name: "普通睫毛",
        id: "Lashes",
        psdName: "きりたん/本体/表情/目/開き/通常セット/睫毛/通常",
        x: 340,
        y: 216,
        width: 125,
        height: 82
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Lashes/JitoLashes.png",
        name: "半睁睫毛",
        id: "JitoLashes",
        psdName: "きりたん/本体/表情/目/開き/通常セット/睫毛/じと",
        x: 341,
        y: 216,
        width: 124,
        height: 81
    },
]);

rowList_init("眼睛（睁开）", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Normal.png",
        name: "普通",
        id: "Normal",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/通常",
        x: 356,
        y: 236,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Spiral.png",
        name: "圈圈眼",
        id: "Spiral",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/ぐるぐる",
        x: 356,
        y: 236,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Glitter.png",
        name: "星星眼",
        id: "Glitter",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/きら",
        x: 356,
        y: 236,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Sick.png",
        name: "病娇眼",
        id: "Sick",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/病み",
        x: 356,
        y: 236,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Cloudy.png",
        name: "浑浊眼",
        id: "Cloudy",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/濁り",
        x: 358,
        y: 241,
        width: 73,
        height: 50
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Dot.png",
        name: "点眼",
        id: "Dot",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/点",
        x: 361,
        y: 247,
        width: 59,
        height: 38
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Scorn.png",
        name: "蔑视眼",
        id: "Scorn",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/蔑み",
        x: 357,
        y: 240,
        width: 78,
        height: 50
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Teary.png",
        name: "泪汪汪",
        id: "Teary",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/うるうる",
        x: 358,
        y: 238,
        width: 80,
        height: 53
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Surprised.png",
        name: "惊讶眼",
        id: "Surprised",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/驚き",
        x: 361,
        y: 246,
        width: 66,
        height: 41
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Front/Highlight.png",
        name: "高光眼",
        id: "Highlight",
        psdName: "きりたん/本体/表情/目/開き/通常セット/正面向き/ハイライト",
        x: 357,
        y: 254,
        width: 78,
        height: 39
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpNormal.png",
        name: "上视·普通",
        id: "UpNormal",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/通常",
        x: 356,
        y: 232,
        width: 77,
        height: 60
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpGlitter.png",
        name: "上视·星星",
        id: "UpGlitter",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/きら",
        x: 356,
        y: 232,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpSpiral.png",
        name: "上视·圈圈",
        id: "UpSpiral",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/ぐるぐる",
        x: 356,
        y: 232,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpSick.png",
        name: "上视·病娇",
        id: "UpSick",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/病み",
        x: 356,
        y: 232,
        width: 77,
        height: 61
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpCloudy.png",
        name: "上视·浑浊",
        id: "UpCloudy",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/濁り",
        x: 357,
        y: 237,
        width: 74,
        height: 50
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpDot.png",
        name: "上视·点眼",
        id: "UpDot",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/点",
        x: 361,
        y: 242,
        width: 58,
        height: 38
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Up/UpSurprised.png",
        name: "上视·惊讶",
        id: "UpSurprised",
        psdName: "きりたん/本体/表情/目/開き/通常セット/上向き/驚き",
        x: 361,
        y: 241,
        width: 64,
        height: 42
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Simple1.png",
        name: "简眼1",
        id: "Simple1",
        psdName: "きりたん/本体/表情/目/開き/簡易1",
        x: 340,
        y: 216,
        width: 125,
        height: 82
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Simple2.png",
        name: "简眼2",
        id: "Simple2",
        psdName: "きりたん/本体/表情/目/開き/簡易2",
        x: 341,
        y: 216,
        width: 124,
        height: 81
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Jito/JitoCloudy.png",
        name: "半睁·浑浊",
        id: "JitoCloudy",
        psdName: "きりたん/本体/表情/目/開き/じと/濁り",
        x: 348,
        y: 233,
        width: 108,
        height: 64
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Jito/JitoUp.png",
        name: "半睁·上视",
        id: "JitoUp",
        psdName: "きりたん/本体/表情/目/開き/じと/上向き",
        x: 348,
        y: 233,
        width: 108,
        height: 64
    },
]);

rowList_init("眼白", true, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Standard/EyeWhite.png",
        name: "眼白",
        id: "EyeWhite",
        psdName: "きりたん/本体/表情/目/開き/通常セット/白目",
        x: 352,
        y: 230,
        width: 98,
        height: 65
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Eyes/Open/Jito/JitoWhite.png",
        name: "半睁眼白",
        id: "JitoWhite",
        psdName: "きりたん/本体/表情/目/開き/じと/白目",
        x: 348,
        y: 233,
        width: 108,
        height: 64
    },
]);

rowList_init("嘴巴", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthN.png",
        name: "嗯",
        id: "MouthN",
        psdName: "きりたん/本体/表情/口/ん",
        x: 370,
        y: 321,
        width: 8,
        height: 5
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthI.png",
        name: "咦",
        id: "MouthI",
        psdName: "きりたん/本体/表情/口/い",
        x: 385,
        y: 303,
        width: 33,
        height: 29
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthOLong.png",
        name: "哦—",
        id: "MouthOLong",
        psdName: "きりたん/本体/表情/口/おー",
        x: 379,
        y: 321,
        width: 24,
        height: 17
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthWaa.png",
        name: "哇",
        id: "MouthWaa",
        psdName: "きりたん/本体/表情/口/わっ",
        x: 369,
        y: 312,
        width: 53,
        height: 33
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthOmega.png",
        name: "猫嘴",
        id: "MouthOmega",
        psdName: "きりたん/本体/表情/口/ω",
        x: 377,
        y: 311,
        width: 21,
        height: 14
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthO.png",
        name: "哦",
        id: "MouthO",
        psdName: "きりたん/本体/表情/口/お",
        x: 383,
        y: 325,
        width: 16,
        height: 12
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthWaaLong.png",
        name: "哇—",
        id: "MouthWaaLong",
        psdName: "きりたん/本体/表情/口/わー",
        x: 377,
        y: 303,
        width: 55,
        height: 46
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthALong.png",
        name: "啊—",
        id: "MouthALong",
        psdName: "きりたん/本体/表情/口/あー",
        x: 380,
        y: 309,
        width: 52,
        height: 26
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthEhehe.png",
        name: "嘿嘿",
        id: "MouthEhehe",
        psdName: "きりたん/本体/表情/口/えへへ",
        x: 381,
        y: 298,
        width: 42,
        height: 32
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthELong.png",
        name: "诶—",
        id: "MouthELong",
        psdName: "きりたん/本体/表情/口/えー",
        x: 380,
        y: 299,
        width: 46,
        height: 34
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthWaaEllipsis.png",
        name: "哇…",
        id: "MouthWaaEllipsis",
        psdName: "きりたん/本体/表情/口/ﾜ…",
        x: 378,
        y: 314,
        width: 30,
        height: 21
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthGii.png",
        name: "呲牙",
        id: "MouthGii",
        psdName: "きりたん/本体/表情/口/ぎぎ",
        x: 383,
        y: 307,
        width: 50,
        height: 28
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthGaaLong.png",
        name: "嘎—",
        id: "MouthGaaLong",
        psdName: "きりたん/本体/表情/口/がー",
        x: 376,
        y: 298,
        width: 56,
        height: 49
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthGahaha.png",
        name: "嘎哈哈",
        id: "MouthGahaha",
        psdName: "きりたん/本体/表情/口/がはは",
        x: 375,
        y: 292,
        width: 56,
        height: 53
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthHehe.png",
        name: "嘿嘿",
        id: "MouthHehe",
        psdName: "きりたん/本体/表情/口/へへ",
        x: 375,
        y: 300,
        width: 49,
        height: 32
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthUhehe.png",
        name: "呜嘿嘿",
        id: "MouthUhehe",
        psdName: "きりたん/本体/表情/口/うへへ",
        x: 376,
        y: 301,
        width: 49,
        height: 32
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthThree.png",
        name: "嘟嘴",
        id: "MouthThree",
        psdName: "きりたん/本体/表情/口/３",
        x: 371,
        y: 317,
        width: 22,
        height: 21
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Mouth/MouthA.png",
        name: "啊",
        id: "MouthA",
        psdName: "きりたん/本体/表情/口/あ",
        x: 379,
        y: 313,
        width: 37,
        height: 30
    },
]);

rowList_init("表情效果", true, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Effect/SweatDrop.png",
        name: "汗滴",
        id: "SweatDrop",
        psdName: "きりたん/本体/表情/効果/あせ",
        x: 425,
        y: 297,
        width: 16,
        height: 12
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Effect/HeavySweat.png",
        name: "大汗",
        id: "HeavySweat",
        psdName: "きりたん/本体/表情/効果/あせあせ",
        x: 375,
        y: 265,
        width: 107,
        height: 102
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Effect/AngerMark.png",
        name: "怒气纹",
        id: "AngerMark",
        psdName: "きりたん/本体/表情/効果/三",
        x: 366,
        y: 255,
        width: 35,
        height: 33
    },
]);

rowList_init("脸颊", true, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Cheeks/Flush.png",
        name: "脸红",
        id: "Flush",
        psdName: "きりたん/本体/表情/効果/頬/火照り",
        x: 358,
        y: 245,
        width: 116,
        height: 66
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Cheeks/FlushLines.png",
        name: "脸红斜线",
        id: "FlushLines",
        psdName: "きりたん/本体/表情/効果/頬/火照り線",
        x: 362,
        y: 272,
        width: 88,
        height: 32
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Cheeks/Blush.png",
        name: "红晕",
        id: "Blush",
        psdName: "きりたん/本体/表情/効果/頬/赤",
        x: 402,
        y: 250,
        width: 70,
        height: 63
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Cheeks/CheekLines.png",
        name: "腮红斜线",
        id: "CheekLines",
        psdName: "きりたん/本体/表情/効果/頬/頬線",
        x: 420,
        y: 270,
        width: 32,
        height: 17
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Face/Cheeks/DeepBlush.png",
        name: "满脸通红",
        id: "DeepBlush",
        psdName: "きりたん/本体/表情/効果/頬/真っ赤",
        x: 305,
        y: 181,
        width: 163,
        height: 168
    },
]);

rowList_init("桑拿汗", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Outfit/Sauna/SaunaSweat.png",
        name: "桑拿汗",
        id: "SaunaSweat",
        psdName: "きりたん/本体/身体/サウナ/あせ",
        x: 177,
        y: 411,
        width: 320,
        height: 549
    },
]);

rowList_init("书包", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Outfit/Usual/Backpack.png",
        name: "书包",
        id: "Backpack",
        psdName: "きりたん/本体/身体/いつもの/ランドセル",
        x: 364,
        y: 362,
        width: 360,
        height: 215
    },
]);

rowList_init("身体", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Outfit/Sauna/SaunaOutfit.png",
        name: "桑拿服",
        id: "SaunaOutfit",
        psdName: "きりたん/本体/身体/サウナ/サウナ",
        x: 151,
        y: 127,
        width: 485,
        height: 874
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Outfit/Usual/UsualOutfit.png",
        name: "常服",
        id: "UsualOutfit",
        psdName: "きりたん/本体/身体/いつもの/いつもの",
        x: 124,
        y: 127,
        width: 638,
        height: 874
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Body/Outfit/Shirt.png",
        name: "衬衫",
        id: "Shirt",
        psdName: "きりたん/本体/身体/シャツ",
        x: 152,
        y: 127,
        width: 486,
        height: 874
    },
]);

rowList_init("头发", true, [
    {
        img: "res/kiritanFlatfish/Kiritan/Hair/LongHair.png",
        name: "长发",
        id: "LongHair",
        psdName: "きりたん/髪/長め",
        x: 315,
        y: 158,
        width: 428,
        height: 405
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hair/Ahoge.png",
        name: "呆毛",
        id: "Ahoge",
        psdName: "きりたん/髪/アホ毛",
        x: 384,
        y: 86,
        width: 45,
        height: 47
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hair/BackHair.png",
        name: "后发",
        id: "BackHair",
        psdName: "きりたん/髪/いつもの奥",
        x: 323,
        y: 186,
        width: 146,
        height: 190
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hair/Ponytail.png",
        name: "马尾",
        id: "Ponytail",
        psdName: "きりたん/髪/ポニテ",
        x: 459,
        y: 174,
        width: 171,
        height: 187
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hair/Flip.png",
        name: "翘发",
        id: "Flip",
        psdName: "きりたん/髪/跳ね",
        x: 377,
        y: 221,
        width: 257,
        height: 173
    },
    {
        img: "res/kiritanFlatfish/Kiritan/Hair/Bun.png",
        name: "丸子头",
        id: "Bun",
        psdName: "きりたん/髪/まげ",
        x: 534,
        y: 110,
        width: 128,
        height: 162
    },
]);

rowList_init("身后物件", false, [
    {
        img: "res/kiritanFlatfish/Kiritan/Tanpo.png",
        name: "软垫",
        id: "Cushion",
        psdName: "きりたん/たんぽ",
        x: 372,
        y: 91,
        width: 474,
        height: 686
    },
]);

rowList_init("桑拿椅", true, [
    {
        img: "res/kiritanFlatfish/Chair/SaunaSet/Finnish/SaunaStones.png",
        name: "桑拿石",
        id: "SaunaStones",
        psdName: "椅子/サウナセット/フィンランド式/kivaskivi",
        x: 145,
        y: 266,
        width: 218,
        height: 277
    },
    {
        img: "res/kiritanFlatfish/Chair/SaunaSet/Finnish/SaunaStove.png",
        name: "桑拿炉",
        id: "SaunaStove",
        psdName: "椅子/サウナセット/フィンランド式/かまど",
        x: 25,
        y: 498,
        width: 680,
        height: 503
    },
    {
        img: "res/kiritanFlatfish/Chair/SaunaSet/HotWater.png",
        name: "柴火炉",
        id: "FireStove",
        psdName: "椅子/サウナセット/熱いやつ",
        x: 6,
        y: 331,
        width: 689,
        height: 670
    },
    {
        img: "res/kiritanFlatfish/Chair/SaunaSet/WoodBench.png",
        name: "木凳",
        id: "WoodBench",
        psdName: "椅子/サウナセット/木",
        x: 311,
        y: 754,
        width: 534,
        height: 253
    },
]);

rowList_init("椅子", false, [
    {
        img: "res/kiritanFlatfish/Chair/Toilet.png",
        name: "马桶",
        id: "Toilet",
        psdName: "椅子/トイレ",
        x: 231,
        y: 270,
        width: 670,
        height: 731
    },
    {
        img: "res/kiritanFlatfish/Chair/Bed.png",
        name: "床",
        id: "Bed",
        psdName: "椅子/ベッド",
        x: 70,
        y: 631,
        width: 831,
        height: 370
    },
    {
        img: "res/kiritanFlatfish/Chair/GamingChair.png",
        name: "电竞椅",
        id: "GamingChair",
        psdName: "椅子/ゲーミング椅子",
        x: 164,
        y: 138,
        width: 629,
        height: 898
    },
]);

rowList_init("背景框", true, [
    {
        img: "res/kiritanFlatfish/Wipe/Room.png",
        name: "房间",
        id: "Room",
        psdName: "ワイプ/部屋",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
    {
        img: "res/kiritanFlatfish/Wipe/Fusuma/Fusuma.png",
        name: "和室拉门",
        id: "Fusuma",
        psdName: "ワイプ/ふすま/ふすま",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
    {
        img: "res/kiritanFlatfish/Wipe/Fusuma/FusumaDark.png",
        name: "和室拉门·暗",
        id: "FusumaDark",
        psdName: "ワイプ/ふすま/ふすま暗",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
    {
        img: "res/kiritanFlatfish/Wipe/Fusuma/Zunda.png",
        name: "拉门上的俊达萌",
        id: "Zunda",
        psdName: "ワイプ/ふすま/ず",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
    {
        img: "res/kiritanFlatfish/Wipe/SauvojenTuntija.png",
        name: "萨乌沃的知者",
        id: "SauvojenTuntija",
        psdName: "ワイプ/Sauvojen Tuntija",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
    {
        img: "res/kiritanFlatfish/Wipe/Space.png",
        name: "宇宙",
        id: "Space",
        psdName: "ワイプ/宇宙",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
    {
        img: "res/kiritanFlatfish/Wipe/Frame.png",
        name: "相框",
        id: "Frame",
        psdName: "ワイプ/枠",
        x: 144,
        y: 80,
        width: 644,
        height: 509
    },
]);

rowList_init("背景", false, [
    {
        img: "res/kiritanFlatfish/Background.png",
        name: "背景",
        id: "Background",
        psdName: "背景",
        x: 0,
        y: 0,
        width: 900,
        height: 1000
    },
]);

//默认选中：常服 + 马尾 + 手柄 + 电竞椅，和默认合成预览一致
selectItemByID("NormalBrow");
selectItemByID("Lashes");
selectItemByID("Normal");
selectItemByID("EyeWhite");
selectItemByID("MouthO");
selectItemByID("CheekLines");
selectItemByID("Backpack");
selectItemByID("UsualOutfit");
selectItemByID("Ponytail");
selectItemByID("Armrest");
selectItemByID("Controller");
selectItemByID("GamingChair");
