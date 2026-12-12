// 平鱼绘立绘脚本：由旧版归档里的 res/js/flatfish 与 zunFlatfish.js 合并适配成当前格式
// 素材来自 zunda_s.psd，画布 750 x 1000；暂未挂到正式立绘列表
canvasSizeX = 750;
canvasSizeY = 1000;
nowActor = "(平鱼)俊达萌";
var painter = "平鱼"; // 画师名：显示在立绘介绍界面
document.body.dataset.actor = nowActor;
var readMe = `抱歉，由于立绘素材禁止二次配布，我将不会提供编辑立绘的权限，请谅解。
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

fanbox
https://flatfish.fanbox.cc/

かれい
@flat_fish_`;
//----- 以下为旧版 flatfish 里的图层数据与选中判断逻辑（保持原样） -----

//(平鱼)俊达萌的选中判断逻辑
actorHooks[nowActor] = flatFishZun;

//平鱼、的、立绘、太、复杂、了、我、不写、注释、就炸、了、、
function flatFishZun(clickItem){
    //↓衣服类型的判断 来决定什么服装 用什么手
    if(getItemStateByID("Hoodie")|| getItemStateByID("Overall") || getItemStateByID("Yukata") || getItemStateByID("Maid") || getItemStateByID("Staff uniform")){ //如果选中外套，那么将禁用左右手
        changeTheRowListState("左手(常服)","",false);
        changeTheRowListState("右手(常服)","",false);
        changeTheRowListState("左手(裙子)","",false);
        changeTheRowListState("右手(裙子)","",false);
        changeTheRowListState("左手","",false);
        changeTheRowListState("右手","",false);
    }
    else{ //如果没有选中外套，那么才看你要选哪个手的样式
        if(getItemStateByID("Usual")){ //如果当前服装是常款，那么将使用制服左右手
            changeTheRowListState("左手(常服)","",true);
            changeTheRowListState("右手(常服)","",true);
            changeTheRowListState("左手(裙子)","",false);
            changeTheRowListState("右手(裙子)","",false);
            changeTheRowListState("左手","",false);
            changeTheRowListState("右手","",false);
        }
        else if(getItemStateByID("Dress")){ //如果当前服装是裙子，那么将使用裙子左右手
            changeTheRowListState("左手","",true);
            changeTheRowListState("右手(裙子)","",true);
            changeTheRowListState("左手(常服)","",false);
            changeTheRowListState("右手(常服)","",false);
            changeTheRowListState("右手","",false);
        }
        else if(getItemStateByID("Uniform") || getItemStateByID("Body Shirt")|| getItemStateByID("Plain shirt")){ //如果是其他三个需要左右手的服装
            changeTheRowListState("左手(常服)","",false);
            changeTheRowListState("右手(常服)","",false);
            changeTheRowListState("左手(裙子)","",false);
            changeTheRowListState("右手(裙子)","",false);
            changeTheRowListState("左手","",true);
            changeTheRowListState("右手","",true);
        }
        else{
            changeTheRowListState("左手","",false);
            changeTheRowListState("右手","",false);
        }
    }
    //↑衣服类型的判断 来决定什么服装 用什么手

    //↓这个是判断是否要使用手在臀部
    if(getItemStateByID("Usual clothes Right hand Hand on hip") || getItemStateByID("Right hand Hand on hip")  || getItemStateByID("Right hand Hand on hip")){
        selectItemByID("Hand on hip");
    }
    else{
        selectItemByID("Hand on hip",false);
    }
    //↑这个是判断是否要使用手在臀部

    
    

    //↓大型眼部判断 先全打开在根据情况关闭
    if(getListSelectStateByID("其它眼") != null && clickItem.addTarget.theTitle.innerText == "其它眼"){ //如果是其它眼
        clearTheRowListState("惊讶眼");
        clearTheRowListState("凶恶眼");
        clearTheRowListState("眼眶");
        clearTheRowListState("瞳孔");
        clearTheRowListState("眼部效果");
    }
    else if(getListSelectStateByID("凶恶眼") != null && clickItem.addTarget.theTitle.innerText == "凶恶眼"){ //如果是凶恶眼
        clearTheRowListState("惊讶眼");
        clearTheRowListState("其它眼");
        clearTheRowListState("眼眶");
        clearTheRowListState("瞳孔");
        clearTheRowListState("眼部效果");
    }
    else if(getListSelectStateByID("惊讶眼") != null && clickItem.addTarget.theTitle.innerText == "惊讶眼"){ //如果是惊讶眼
        clearTheRowListState("凶恶眼");
        clearTheRowListState("其它眼");
        clearTheRowListState("眼眶");
        clearTheRowListState("瞳孔");
        clearTheRowListState("眼部效果");
    }
    else if(getListSelectStateByID("眼眶") != null && clickItem.addTarget.theTitle.innerText == "眼眶"){ //如果是眼眶
        clearTheRowListState("惊讶眼");
        clearTheRowListState("凶恶眼");
        clearTheRowListState("其它眼");
        clearTheRowListState("眼部效果");
    }
    if(getListSelectStateByID("眼眶") != null){
        changeTheRowListState("瞳孔","",true);
    }
    else{
        changeTheRowListState("瞳孔","",false);
    }
    //↑大型眼部判断 先全打开在根据情况关闭
    
    //↓这个是判断是否要使用眼白
    if(getListSelectStateByID("眼眶")!=null){
        selectItemByID("Open White eyes",true);
    }
    else{
        selectItemByID("Open White eyes",false);
    }
    //↑这个是判断是否要使用眼白


    //↓手部判断
    if(getItemStateByID("Grip Grip") || getItemStateByID("Grip")){ //如果是右手握柄
        changeTheRowListState("配件(搭配右手-握柄姿势使用)","",true);
    }
    else{ //如果不是右手握柄
        changeTheRowListState("配件(搭配右手-握柄姿势使用)","",false);
    }
    if(getItemStateByID("Upward grip Upward grip") || getItemStateByID("Upward grip")){ //如果是向上握柄
        changeTheRowListState("向上配件(搭配右手-向上握柄姿势使用)","",true);
    }
    else{ //如果不是向上握柄
        changeTheRowListState("向上配件(搭配右手-向上握柄姿势使用)","",false);
    }
    if(getItemStateByID("Pick")){ //如果用到了拨片
        changeTheRowListState("拨片上插的东西(?) (搭配配件-拨片物件使用)","",true);
    }
    else{ //如果没有用到拨片
        changeTheRowListState("拨片上插的东西(?) (搭配配件-拨片物件使用)","",false);
    }
    //↑手部判断

    //↓书包判断
    changeTheRowListState("搭配背包","",false);
    if(getListSelectStateByID("后部配件")!=null){
        selectItemByID("Backpack strap",true);
    }
    else{
        selectItemByID("Backpack strap",false);
    }
    //↑书包判断
}

rowList_init("漫画效果", true, [
    {
        img: "res/zunFlatfish/Manga effects/Sweating.png",
        name: "冒汗",
        id: "Sweating",
        x: 164,
        y: 252,
        width: 97,
        height: 204
    },
    {
        img: "res/zunFlatfish/Manga effects/Sweat drop.png",
        name: "冷汗",
        id: "Sweat drop",
        x: 215,
        y: 408,
        width: 40,
        height: 36
    },
    {
        img: "res/zunFlatfish/Manga effects/Annoyed.png",
        name: "不爽",
        id: "Annoyed",
        x: 361,
        y: 214,
        width: 112,
        height: 103
    },
    {
        img: "res/zunFlatfish/Manga effects/Rain cloud.png",
        name: "雨云",
        id: "Rain cloud",
        x: 289,
        y: 68,
        width: 212,
        height: 222
    },
    {
        img: "res/zunFlatfish/Manga effects/Chattering.png",
        name: "打颤",
        id: "Chattering",
        x: 204,
        y: 163,
        width: 358,
        height: 829
    },
    {
        img: "res/zunFlatfish/Manga effects/Shiver.png",
        name: "发抖",
        id: "Shiver",
        x: 191,
        y: 164,
        width: 362,
        height: 791
    },
    {
        img: "res/zunFlatfish/Manga effects/Sigh.png",
        name: "吐息",
        id: "Sigh",
        x: 213,
        y: 374,
        width: 264,
        height: 90
    },
    {
        img: "res/zunFlatfish/Manga effects/Phew.png",
        name: "呼",
        id: "Phew",
        x: 158,
        y: 403,
        width: 105,
        height: 106
    },
    {
        img: "res/zunFlatfish/Manga effects/Confusion.png",
        name: "混乱",
        id: "Confusion",
        x: 247,
        y: 67,
        width: 236,
        height: 97
    },
    {
        img: "res/zunFlatfish/Manga effects/Grass.png",
        name: "草",
        id: "Grass",
        x: 135,
        y: 185,
        width: 119,
        height: 297
    },
    {
        img: "res/zunFlatfish/Manga effects/Irritated.png",
        name: "烦躁",
        id: "Irritated",
        x: 77,
        y: 210,
        width: 147,
        height: 176
    },
    {
        img: "res/zunFlatfish/Manga effects/Sparkle.png",
        name: "闪闪发光",
        id: "Sparkle",
        x: 201,
        y: 255,
        width: 298,
        height: 184
    },
    {
        img: "res/zunFlatfish/Manga effects/Kiran.png",
        name: "闪亮",
        id: "Kiran",
        x: 134,
        y: 213,
        width: 161,
        height: 171
    },
    {
        img: "res/zunFlatfish/Manga effects/Ha.png",
        name: "哈",
        id: "Ha",
        x: 47,
        y: 279,
        width: 177,
        height: 158
    },
    {
        img: "res/zunFlatfish/Manga effects/Gloomy.png",
        name: "阴沉",
        id: "Gloomy",
        x: 332,
        y: 157,
        width: 183,
        height: 186
    },
    {
        img: "res/zunFlatfish/Manga effects/!.png",
        name: "！？",
        id: "!?",
        x: 313,
        y: 92,
        width: 127,
        height: 117
    },
    {
        img: "res/zunFlatfish/Manga effects/!.png",
        name: "！",
        id: "!",
        x: 353,
        y: 81,
        width: 43,
        height: 122
    },
    {
        img: "res/zunFlatfish/Manga effects/unnamed.png",
        name: "？",
        id: "?",
        x: 330,
        y: 100,
        width: 78,
        height: 108
    },
    {
        img: "res/zunFlatfish/Manga effects/Oh.png",
        name: "哦",
        id: "Oh",
        x: 123,
        y: 269,
        width: 114,
        height: 172
    }
]);
rowList_init("大左手", false, [
    {
        img: "res/zunFlatfish/Main body/Front parts/Hand/ｂ.png",
        name: "干得好",
        id: "Good hand",
        x: 407,
        y: 358,
        width: 188,
        height: 395
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Hand/Palm.png",
        name: "手掌",
        id: "Palm",
        x: 271,
        y: 482,
        width: 453,
        height: 352
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Hand/Gun.png",
        name: "枪",
        id: "Gun",
        x: 346,
        y: 294,
        width: 256,
        height: 485
    }
]);

rowList_init("拨片上插的东西(?) (搭配配件-拨片物件使用)",true,[
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Takoyaki.png",
        name: "章鱼烧",
        id: "Takoyaki",
        x: 150,
        y: 287,
        width: 76,
        height: 82
    },
])

rowList_init("配件(搭配右手-握柄姿势使用)", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Candy.png",
        name: "糖果",
        id: "Parts Candy",
        x: 145,
        y: 416,
        width: 81,
        height: 162
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Pick.png",
        name: "拨片",
        id: "Pick",
        x: 173,
        y: 335,
        width: 24,
        height: 267
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Frying pan.png",
        name: "煎锅",
        id: "Frying pan",
        x: 137,
        y: 361,
        width: 97,
        height: 240
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Cup.png",
        name: "杯子",
        id: "Cup",
        x: 182,
        y: 478,
        width: 91,
        height: 106
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Pickaxe.png",
        name: "镐",
        id: "Pickaxe",
        x: 71,
        y: 361,
        width: 231,
        height: 262
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Sword.png",
        name: "剑",
        id: "Sword",
        x: 117,
        y: 297,
        width: 128,
        height: 338
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Sasumata.png",
        name: "刺叉",
        id: "Sasumata",
        x: 60,
        y: 100,
        width: 248,
        height: 908
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Net.png",
        name: "网",
        id: "Net",
        x: 76,
        y: 108,
        width: 258,
        height: 893
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Parts/Torch.png",
        name: "火把",
        id: "Torch",
        x: 136,
        y: 342,
        width: 81,
        height: 273
    }
]);

rowList_init("搭配背包", false, [
    {
        img: "res/zunFlatfish/Main body/Backpack strap.png",
        name: "背包绳",
        id: "Backpack strap",
        x: 282,
        y: 452,
        width: 184,
        height: 199
    }
]);

rowList_init("脸部装饰", true, [
    {
        img: "res/zunFlatfish/Main body/Front parts/Bandage.png",
        name: "创可贴",
        id: "Bandage",
        x: 396,
        y: 222,
        width: 94,
        height: 85
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Bat (hide face).png",
        name: "球棒",
        id: "Bat (hide face)",
        x: 90,
        y: 307,
        width: 328,
        height: 118
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Light helmet.png",
        name: "带灯头盔",
        id: "Light helmet",
        x: 236,
        y: 186,
        width: 286,
        height: 278
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Mo Polk.png",
        name: "余大嘴(",
        id: "Mo Polk",
        x: 286,
        y: 357,
        width: 129,
        height: 81
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Ring.png",
        name: "圆环",
        id: "Ring",
        x: 342,
        y: 89,
        width: 266,
        height: 160
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Collar.png",
        name: "项圈",
        id: "Collar",
        x: 340,
        y: 434,
        width: 74,
        height: 30
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Bud.png",
        name: "花蕾",
        id: "Bud",
        x: 209,
        y: 99,
        width: 379,
        height: 122
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Stall mask.png",
        name: "摊位面具",
        id: "Stall mask",
        x: 280,
        y: 191,
        width: 239,
        height: 133
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Band white.png",
        name: "白色发带",
        id: "Band white",
        x: 305,
        y: 221,
        width: 167,
        height: 86
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Band black.png",
        name: "黑色发带",
        id: "Band black",
        x: 305,
        y: 221,
        width: 167,
        height: 86
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Head halo.png",
        name: "头环",
        id: "Head halo",
        x: 264,
        y: 250,
        width: 243,
        height: 42
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Hat.png",
        name: "帽子",
        id: "Hat",
        x: 235,
        y: 148,
        width: 320,
        height: 176
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Mask.png",
        name: "面具",
        id: "Mask",
        x: 255,
        y: 204,
        width: 212,
        height: 241
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Zundamon.png",
        name: "毛豆精",
        id: "Zundamon",
        x: 84,
        y: 5,
        width: 491,
        height: 469
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Thief mask.png",
        name: "小偷面罩",
        id: "Thief mask",
        x: 237,
        y: 107,
        width: 411,
        height: 296
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Fake mustache.png",
        name: "假胡须",
        id: "Fake mustache",
        x: 291,
        y: 357,
        width: 94,
        height: 45
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Maid headband.png",
        name: "女仆发箍",
        id: "Maid headband",
        x: 271,
        y: 209,
        width: 197,
        height: 90
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Ribbon.png",
        name: "蝴蝶结",
        id: "Ribbon",
        x: 286,
        y: 196,
        width: 159,
        height: 67
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Straw hat.png",
        name: "草帽",
        id: "Straw hat",
        x: 163,
        y: 194,
        width: 452,
        height: 187
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Canned food.png",
        name: "罐头",
        id: "Canned food",
        x: 312,
        y: 82,
        width: 125,
        height: 141
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Sprout.png",
        name: "芽",
        id: "Sprout",
        x: 299,
        y: 55,
        width: 83,
        height: 166
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Some cover thing.png",
        name: "某种罩子",
        id: "Some cover thing",
        x: 212,
        y: 312,
        width: 325,
        height: 177
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Helmet.png",
        name: "头盔",
        id: "Helmet",
        x: 238,
        y: 167,
        width: 296,
        height: 145
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Cavity.png",
        name: "蛀牙",
        id: "Cavity",
        x: 207,
        y: 398,
        width: 72,
        height: 49
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Cut decoration.png",
        name: "切饰",
        id: "Cut decoration",
        x: 384,
        y: 138,
        width: 163,
        height: 149
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/5G.png",
        name: "5G",
        id: "5G",
        x: 265,
        y: 112,
        width: 262,
        height: 194
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Warm knit.png",
        name: "保暖针织",
        id: "Warm knit",
        x: 213,
        y: 159,
        width: 311,
        height: 351
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Free range.png",
        name: "草稿",
        id: "Free range",
        x: 194,
        y: 163,
        width: 340,
        height: 288
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Earring.png",
        name: "耳钉",
        id: "Earring",
        x: 453,
        y: 387,
        width: 13,
        height: 25
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Ear piercing.png",
        name: "眉钉",
        id: "Ear piercing",
        x: 392,
        y: 366,
        width: 22,
        height: 11
    }
]);


rowList_init("眼镜", false, [
    {
        img: "res/zunFlatfish/Main body/Front parts/Glasses/Circle shape.png",
        name: "圆形",
        id: "Circle shape",
        x: 266,
        y: 294,
        width: 179,
        height: 93
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Glasses/Oxy.png",
        name: "ｵｼｬ",
        id: "Oxy",
        x: 263,
        y: 305,
        width: 188,
        height: 74
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Glasses/Sunglasses.png",
        name: "墨镜",
        id: "Sunglasses",
        x: 263,
        y: 305,
        width: 188,
        height: 74
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Glasses/Glasses.png",
        name: "眼镜",
        id: "Glasses",
        x: 263,
        y: 305,
        width: 188,
        height: 74
    }
]);

rowList_init("发夹", true, [
    {
        img: "res/zunFlatfish/Main body/Front parts/Hairpin/X mark.png",
        name: "叉",
        id: "X mark",
        x: 323,
        y: 279,
        width: 59,
        height: 25
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Hairpin/Bean.png",
        name: "豆",
        id: "Bean",
        x: 410,
        y: 261,
        width: 58,
        height: 40
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Hairpin/Bean character.png",
        name: "豆字",
        id: "Bean character",
        x: 426,
        y: 302,
        width: 46,
        height: 32
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Hairpin/Bean flower.png",
        name: "豆花",
        id: "Bean flower",
        x: 269,
        y: 255,
        width: 46,
        height: 68
    }
]);

rowList_init("豆和头发", true, [
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Side short.png",
        name: "短侧发",
        id: "Side short",
        x: 465,
        y: 222,
        width: 105,
        height: 88
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/On shoulder.png",
        name: "搭肩",
        id: "On shoulder",
        x: 286,
        y: 415,
        width: 170,
        height: 128
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Braid.png",
        name: "麻花辫",
        id: "Braid",
        x: 400,
        y: 228,
        width: 81,
        height: 268
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Small.png",
        name: "小巧",
        id: "Small",
        x: 270,
        y: 167,
        width: 245,
        height: 96
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Topknot.png",
        name: "发髻",
        id: "Topknot",
        x: 373,
        y: 133,
        width: 99,
        height: 84
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Dumpling.png",
        name: "团子",
        id: "Dumpling",
        x: 417,
        y: 191,
        width: 113,
        height: 97
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Flat.png",
        name: "贴平",
        id: "Flat",
        x: 286,
        y: 206,
        width: 384,
        height: 135
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Pattern.png",
        name: "花纹",
        id: "Pattern",
        x: 265,
        y: 106,
        width: 253,
        height: 151
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Sideburns.png",
        name: "鬓角",
        id: "Sideburns",
        x: 255,
        y: 227,
        width: 215,
        height: 285
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Side.png",
        name: "侧发",
        id: "Side",
        x: 454,
        y: 248,
        width: 123,
        height: 187
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Cat.png",
        name: "猫",
        id: "Cat",
        x: 282,
        y: 158,
        width: 217,
        height: 112
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Bean.png",
        name: "豆",
        id: "Beans and hair Bean",
        x: 196,
        y: 114,
        width: 77,
        height: 69
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Slash.png",
        name: "斩",
        id: "Slash",
        x: 249,
        y: 46,
        width: 345,
        height: 217
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/With earrings.png",
        name: "带耳环",
        id: "With earrings",
        x: 248,
        y: 103,
        width: 339,
        height: 160
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Normal.png",
        name: "普通",
        id: "Normal",
        x: 248,
        y: 103,
        width: 339,
        height: 160
    },
    {
        img: "res/zunFlatfish/Main body/Front parts/Beans and hair/Blindfold.png",
        name: "眼罩",
        id: "Blindfold",
        x: 283,
        y: 216,
        width: 156,
        height: 148
    }
]);



rowList_init("面部配件", true, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Pale.png",
        name: "苍白",
        id: "Pale",
        x: 237,
        y: 200,
        width: 292,
        height: 197
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Darkness.png",
        name: "暗黑",
        id: "Darkness",
        x: 258,
        y: 227,
        width: 199,
        height: 162
    }
]);

rowList_init("眉毛", false, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyebrows/Normal.png",
        name: "普通",
        id: "Eyebrows Normal",
        x: 298,
        y: 277,
        width: 120,
        height: 24
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyebrows/Surprised.png",
        name: "惊讶",
        id: "Surprised",
        x: 298,
        y: 266,
        width: 120,
        height: 24
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyebrows/Angry.png",
        name: "愤怒",
        id: "Angry",
        x: 301,
        y: 272,
        width: 109,
        height: 36
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyebrows/Sad.png",
        name: "悲伤",
        id: "Sad",
        x: 299,
        y: 282,
        width: 115,
        height: 24
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyebrows/Very sad.png",
        name: "超悲伤",
        id: "Very sad",
        x: 300,
        y: 297,
        width: 104,
        height: 39
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyebrows/Suspicious.png",
        name: "怀疑",
        id: "Suspicious",
        x: 305,
        y: 286,
        width: 115,
        height: 23
    }
]);
rowList_init("眼部效果", true, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Highlight.png",
        name: "高光",
        id: "Effects Highlight",
        x: 299,
        y: 343,
        width: 115,
        height: 24
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Upper highlight large.png",
        name: "大高光",
        id: "Upper highlight large",
        x: 306,
        y: 318,
        width: 95,
        height: 29
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Upper highlight.png",
        name: "上方高光",
        id: "Upper highlight",
        x: 312,
        y: 317,
        width: 90,
        height: 30
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Spiral.png",
        name: "晕眩",
        id: "Effects Spiral",
        x: 296,
        y: 317,
        width: 120,
        height: 51
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Shiitake.png",
        name: "星星眼",
        id: "Shiitake",
        x: 302,
        y: 319,
        width: 111,
        height: 45
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Surprised eyes.png",
        name: "惊讶眼",
        id: "Surprised eyes",
        x: 311,
        y: 330,
        width: 87,
        height: 25
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Effects/Normal eyes.png",
        name: "普通眼",
        id: "Normal eyes",
        x: 298,
        y: 316,
        width: 117,
        height: 44
    }
]);
rowList_init("其它眼", false, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/OO.png",
        name: "〇〇",
        id: "OO",
        x: 282,
        y: 309,
        width: 148,
        height: 66
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/OO tears.png",
        name: "OO泪",
        id: "OO tears",
        x: 277,
        y: 313,
        width: 160,
        height: 77
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Oval.png",
        name: "椭圆",
        id: "Oval",
        x: 277,
        y: 313,
        width: 160,
        height: 58
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Circle.png",
        name: "圆",
        id: "Circle",
        x: 287,
        y: 308,
        width: 135,
        height: 61
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Black circle.png",
        name: "黑圆",
        id: "Black circle",
        x: 287,
        y: 310,
        width: 135,
        height: 55
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Popping out.png",
        name: "弹出",
        id: "Popping out",
        x: 244,
        y: 290,
        width: 183,
        height: 83
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Spiral swirl.png",
        name: "漩涡",
        id: "Spiral swirl",
        x: 274,
        y: 307,
        width: 155,
        height: 62
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/X-X.png",
        name: "><",
        id: "X-X",
        x: 281,
        y: 299,
        width: 156,
        height: 76
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/UU.png",
        name: "UU",
        id: "UU",
        x: 286,
        y: 332,
        width: 148,
        height: 38
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Caret.png",
        name: "^^",
        id: "Caret",
        x: 281,
        y: 322,
        width: 162,
        height: 44
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Flat line.png",
        name: "一字线",
        id: "Flat line",
        x: 282,
        y: 322,
        width: 159,
        height: 45
    }
]);

rowList_init("凶恶眼", true, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Bad look/White eyes.png",
        name: "眼白",
        id: "White eyes",
        x: 284,
        y: 314,
        width: 142,
        height: 53
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Bad look/Right.png",
        name: "右",
        id: "Right",
        x: 293,
        y: 321,
        width: 110,
        height: 34
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Bad look/Left.png",
        name: "左",
        id: "Left",
        x: 304,
        y: 319,
        width: 111,
        height: 36
    },
]);

rowList_init("惊讶眼", true, [
        {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Surprised/White eyes.png",
        name: "眼白",
        id: "Surprised White eyes",
        x: 278,
        y: 308,
        width: 152,
        height: 67
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Surprised/shang.png",
        name: "上",
        id: "上",
        x: 305,
        y: 323,
        width: 93,
        height: 30
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Surprised/Front.png",
        name: "正面",
        id: "Front",
        x: 309,
        y: 330,
        width: 89,
        height: 28
    },
]);

rowList_init("眼眶", false, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Jito eyelashes.png",
        name: "眯眼睫毛",
        id: "Jito eyelashes",
        x: 279,
        y: 301,
        width: 162,
        height: 74
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Normal eyelashes.png",
        name: "普通睫毛",
        id: "Normal eyelashes",
        x: 279,
        y: 302,
        width: 162,
        height: 73
    },
]);

rowList_init("瞳孔", false, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Normal.png",
        name: "普通",
        id: "Pupils Normal",
        x: 296,
        y: 316,
        width: 120,
        height: 55
    },
        {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Upward/Spiral.png",
        name: "(向上)晕眩",
        id: "Spiral",
        x: 296,
        y: 308,
        width: 120,
        height: 63
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Upward/Surprised.png",
        name: "(向上)惊讶",
        id: "Upward Surprised",
        x: 301,
        y: 313,
        width: 108,
        height: 58
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Upward/With pupil.png",
        name: "(向上)有瞳孔",
        id: "With pupil",
        x: 296,
        y: 308,
        width: 120,
        height: 63
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Upward/Normal.png",
        name: "(向上)普通",
        id: "Upward Normal",
        x: 296,
        y: 308,
        width: 120,
        height: 63
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Upward/Bleeding.png",
        name: "(向上)渗出",
        id: "Bleeding",
        x: 295,
        y: 307,
        width: 121,
        height: 64
    },
        {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Highlight.png",
        name: "(向下)高光",
        id: "Highlight",
        x: 300,
        y: 346,
        width: 115,
        height: 23
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Spiral.png",
        name: "(向下)晕眩",
        id: "Downward Spiral",
        x: 298,
        y: 324,
        width: 117,
        height: 50
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Pupil white.png",
        name: "(向下)白瞳孔",
        id: "Pupil white",
        x: 298,
        y: 324,
        width: 117,
        height: 50
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Pupil large.png",
        name: "(向下)大瞳孔",
        id: "Pupil large",
        x: 298,
        y: 324,
        width: 117,
        height: 50
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Pupil 2.png",
        name: "(向下)瞳孔2",
        id: "Pupil 2",
        x: 305,
        y: 329,
        width: 101,
        height: 36
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Pupil.png",
        name: "(向下)瞳孔",
        id: "Pupil",
        x: 298,
        y: 324,
        width: 117,
        height: 50
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Downward/Normal.png",
        name: "(向下)普通",
        id: "Downward Normal",
        x: 298,
        y: 324,
        width: 117,
        height: 50
    },
        {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Side glance/Normal.png",
        name: "(斜视)普通",
        id: "Side glance Normal",
        x: 300,
        y: 316,
        width: 129,
        height: 54
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Side glance/Sick.png",
        name: "(斜视)病娇",
        id: "Sick",
        x: 298,
        y: 313,
        width: 131,
        height: 57
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Side glance/Spiral.png",
        name: "(斜视)晕眩",
        id: "Side glance Spiral",
        x: 300,
        y: 313,
        width: 129,
        height: 57
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Side glance/Surprised/Spiral.png",
        name: "晕眩",
        id: "Surprised Spiral",
        x: 309,
        y: 321,
        width: 115,
        height: 40
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Side glance/Surprised/Surprised.png",
        name: "惊讶",
        id: "Surprised Surprised",
        x: 309,
        y: 321,
        width: 115,
        height: 40
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Front/Spiral.png",
        name: "(正面)晕眩",
        id: "Front Spiral",
        x: 301,
        y: 318,
        width: 107,
        height: 47
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Front/Sick.png",
        name: "(正面)病娇",
        id: "Front Sick",
        x: 295,
        y: 316,
        width: 121,
        height: 55
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Front/Surprised/Spiral.png",
        name: "(正面)晕眩",
        id: "Front Surprised Spiral",
        x: 303,
        y: 324,
        width: 102,
        height: 38
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Pupils/Front/Surprised/Surprised.png",
        name: "(正面)惊讶",
        id: "Front Surprised Surprised",
        x: 303,
        y: 324,
        width: 102,
        height: 38
    }
]);

rowList_init("眼底效果", true, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Eye effects/Tears.png",
        name: "眼泪",
        id: "Tears",
        x: 287,
        y: 347,
        width: 137,
        height: 37
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Closed/Tears 2.png",
        name: "眼泪2",
        id: "Tears 2",
        x: 280,
        y: 341,
        width: 153,
        height: 35
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Eye effects/Eye bags.png",
        name: "黑眼圈",
        id: "Eye bags",
        x: 299,
        y: 353,
        width: 114,
        height: 23
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Eye effects/Squinting.png",
        name: "微眯",
        id: "Squinting",
        x: 304,
        y: 354,
        width: 113,
        height: 21
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/Eye effects/Surprised.png",
        name: "惊讶",
        id: "Eye effects Surprised",
        x: 299,
        y: 355,
        width: 105,
        height: 20
    }
]);



rowList_init("嘴巴", false, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Roll cake.png",
        name: "蛋糕卷",
        id: "Roll cake",
        x: 233,
        y: 367,
        width: 139,
        height: 74
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Candy.png",
        name: "糖果",
        id: "Candy",
        x: 267,
        y: 375,
        width: 85,
        height: 61
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/A.png",
        name: "あ",
        id: "A",
        x: 325,
        y: 374,
        width: 52,
        height: 46
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/U.png",
        name: "ぅ",
        id: "U",
        x: 327,
        y: 399,
        width: 15,
        height: 6
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Zunda.png",
        name: "豆沙",
        id: "Zunda",
        x: 305,
        y: 367,
        width: 69,
        height: 67
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Drool.png",
        name: "口水",
        id: "Drool",
        x: 328,
        y: 377,
        width: 43,
        height: 58
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Wawa.png",
        name: "哇哇",
        id: "Wawa",
        x: 318,
        y: 379,
        width: 69,
        height: 37
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Wa!.png",
        name: "哇！",
        id: "Wa!",
        x: 322,
        y: 368,
        width: 59,
        height: 54
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Wa-.png",
        name: "哇—",
        id: "Wa-",
        x: 328,
        y: 369,
        width: 54,
        height: 52
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/)ー(.png",
        name: ")ー(",
        id: ")ー(",
        x: 329,
        y: 377,
        width: 34,
        height: 20
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/3.png",
        name: "３",
        id: "3",
        x: 330,
        y: 386,
        width: 20,
        height: 26
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/L.png",
        name: "L",
        id: "L",
        x: 330,
        y: 383,
        width: 16,
        height: 13
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/N.png",
        name: "ん",
        id: "N",
        x: 326,
        y: 403,
        width: 8,
        height: 6
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Omega.png",
        name: "ω",
        id: "Omega",
        x: 326,
        y: 380,
        width: 29,
        height: 15
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Hehe.png",
        name: "嘿嘿",
        id: "Hehe",
        x: 332,
        y: 384,
        width: 17,
        height: 12
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/Noda.png",
        name: "のだ",
        id: "Noda",
        x: 327,
        y: 376,
        width: 44,
        height: 41
    },
        {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/AIUEO/A.png",
        name: "あ",
        id: "AIUEO A",
        x: 334,
        y: 383,
        width: 45,
        height: 37
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/AIUEO/I.png",
        name: "い",
        id: "I",
        x: 332,
        y: 387,
        width: 47,
        height: 23
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/AIUEO/U.png",
        name: "う",
        id: "AIUEO U",
        x: 326,
        y: 397,
        width: 15,
        height: 9
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/AIUEO/E.png",
        name: "え",
        id: "E",
        x: 329,
        y: 384,
        width: 61,
        height: 28
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Mouth/AIUEO/O.png",
        name: "お",
        id: "O",
        x: 339,
        y: 387,
        width: 24,
        height: 27
    }
]);


rowList_init("效果", true, [
        {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Po.png",
        name: "普通",
        id: "Po",
        x: 286,
        y: 352,
        width: 141,
        height: 50
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Drunk.png",
        name: "醉意",
        id: "Drunk",
        x: 277,
        y: 316,
        width: 145,
        height: 94
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Redness.png",
        name: "泛红",
        id: "Redness",
        x: 281,
        y: 345,
        width: 152,
        height: 65
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Normal.png",
        name: "普通",
        id: "Effects Normal",
        x: 279,
        y: 355,
        width: 137,
        height: 48
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Tear mole.png",
        name: "泪痣",
        id: "Tear mole",
        x: 413,
        y: 361,
        width: 5,
        height: 4
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Ketchup.png",
        name: "番茄酱",
        id: "Ketchup",
        x: 289,
        y: 376,
        width: 122,
        height: 52
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Runny nose.png",
        name: "鼻涕",
        id: "Runny nose",
        x: 328,
        y: 364,
        width: 14,
        height: 18
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Ink.png",
        name: "墨",
        id: "Ink",
        x: 279,
        y: 310,
        width: 164,
        height: 71
    },
    {
        img: "res/zunFlatfish/Main body/Body/Staff uniform/Tea.png",
        name: "茶",
        id: "Tea",
        x: 308,
        y: 797,
        width: 103,
        height: 112
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Eyes/Open/White eyes.png",
        name: "眼白",
        id: "Open White eyes",
        x: 285,
        y: 308,
        width: 145,
        height: 67
    }
]);

rowList_init("汗", true, [
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Sweat/Single.png",
        name: "单个",
        id: "Single",
        x: 291,
        y: 396,
        width: 19,
        height: 14
    },
    {
        img: "res/zunFlatfish/Main body/Face parts/Effects/Sweat/Multiple.png",
        name: "多个",
        id: "Multiple",
        x: 347,
        y: 344,
        width: 37,
        height: 96
    }
]);





rowList_init("枝", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Parentheses/Sinking.png",
        name: "下沉",
        id: "Sinking",
        x: 200,
        y: 245,
        width: 351,
        height: 142
    },
    {
        img: "res/zunFlatfish/Main body/Body/Parentheses/Surprised.png",
        name: "惊讶",
        id: "Parentheses Surprised",
        x: 201,
        y: 159,
        width: 386,
        height: 108
    },
    {
        img: "res/zunFlatfish/Main body/Body/Parentheses/Normal.png",
        name: "普通",
        id: "Parentheses Normal",
        x: 220,
        y: 244,
        width: 302,
        height: 138
    }
]);
rowList_init("向上配件(搭配右手-向上握柄姿势使用)", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Upward grip/With ketchup.png",
        name: "带番茄酱",
        id: "With ketchup",
        x: 4,
        y: 504,
        width: 216,
        height: 129
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Upward grip/Kitchen knife.png",
        name: "菜刀",
        id: "Kitchen knife",
        x: 4,
        y: 504,
        width: 216,
        height: 129
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Upward grip/Bag.png",
        name: "袋子",
        id: "Bag",
        x: 85,
        y: 579,
        width: 157,
        height: 335
    },
]);


rowList_init("外套", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Hoodie.png",
        name: "卫衣",
        id: "Hoodie",
        x: 127,
        y: 426,
        width: 472,
        height: 471
    },
]);
rowList_init("右手", false, [
    {
        img: "res/zunFlatfish/Main body/Front hands/Calling out.png",
        name: "搭话",
        id: "Calling out",
        x: 192,
        y: 388,
        width: 132,
        height: 206
    },
    {
        img: "res/zunFlatfish/Main body/Front hands/Hand to mouth.png",
        name: "手捂嘴",
        id: "Hand to mouth",
        x: 209,
        y: 385,
        width: 145,
        height: 187
    },
    {
        img: "res/zunFlatfish/Main body/Front hands/Nod nod.png",
        name: "嗯嗯",
        id: "Nod nod",
        x: 221,
        y: 418,
        width: 163,
        height: 193
    },
    {
        img: "res/zunFlatfish/Main body/Front hands/Hand on hip.png",
        name: "手叉腰",
        id: "Hand on hip",
        x: 240,
        y: 629,
        width: 52,
        height: 79
    }
]);
rowList_init("左手", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Left hand/Prey.png",
        name: "猎物",
        id: "Prey",
        x: 460,
        y: 412,
        width: 122,
        height: 402
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Left hand/Fist.png",
        name: "拳头",
        id: "Fist",
        x: 479,
        y: 502,
        width: 99,
        height: 103
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Left hand/Coin purse.png",
        name: "钱包",
        id: "Coin purse",
        x: 411,
        y: 457,
        width: 171,
        height: 158
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Left hand/Cat.png",
        name: "猫",
        id: "Left hand Cat",
        x: 470,
        y: 491,
        width: 128,
        height: 125
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Left hand/Hand on hip.png",
        name: "手叉腰",
        id: "Left hand Hand on hip",
        x: 414,
        y: 546,
        width: 164,
        height: 162
    }
]);

rowList_init("左手(常服)", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Left hand/Fist.png",
        name: "拳头",
        id: "Left hand Fist",
        x: 431,
        y: 470,
        width: 147,
        height: 135
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Left hand/Coin purse.png",
        name: "钱包",
        id: "Left hand Coin purse",
        x: 411,
        y: 457,
        width: 171,
        height: 158
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Left hand/Cat.png",
        name: "猫",
        id: "Usual clothes Left hand Cat",
        x: 431,
        y: 470,
        width: 167,
        height: 146
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Left hand/Hand on hip.png",
        name: "手叉腰",
        id: "Usual clothes Left hand Hand on hip",
        x: 414,
        y: 470,
        width: 175,
        height: 238
    }
]);

rowList_init("服装", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Usual.png",
        name: "常款",
        id: "Usual",
        x: 230,
        y: 205,
        width: 293,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Overall.png",
        name: "连体",
        id: "Overall",
        x: 197,
        y: 194,
        width: 407,
        height: 892
    },
    {
        img: "res/zunFlatfish/Main body/Body/Yukata.png",
        name: "浴衣",
        id: "Yukata",
        x: 197,
        y: 205,
        width: 380,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Maid.png",
        name: "女仆装",
        id: "Maid",
        x: 140,
        y: 205,
        width: 522,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Body/Dress.png",
        name: "连衣裙",
        id: "Dress",
        x: 213,
        y: 205,
        width: 376,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Body/Uniform.png",
        name: "制服",
        id: "Uniform",
        x: 220,
        y: 205,
        width: 359,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Body/Shirt.png",
        name: "衬衫",
        id: "Body Shirt",
        x: 219,
        y: 205,
        width: 358,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Body/Plain shirt.png",
        name: "素色衬衫",
        id: "Plain shirt",
        x: 219,
        y: 205,
        width: 358,
        height: 881
    },
    {
        img: "res/zunFlatfish/Main body/Body/Staff uniform/Staff uniform.png",
        name: "职员服",
        id: "Staff uniform",
        x: 212,
        y: 205,
        width: 320,
        height: 881
    }

]);

rowList_init("右手(常服)", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Megaphone.png",
        name: "扩音器",
        id: "Right hand Megaphone",
        x: 25,
        y: 349,
        width: 348,
        height: 277
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Money.png",
        name: "钱",
        id: "Right hand Money",
        x: 20,
        y: 458,
        width: 333,
        height: 166
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Cat.png",
        name: "猫",
        id: "Usual clothes Right hand Cat",
        x: 142,
        y: 462,
        width: 213,
        height: 163
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Proposal.png",
        name: "提案",
        id: "Right hand Proposal",
        x: 147,
        y: 447,
        width: 197,
        height: 173
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Hand on hip.png",
        name: "手叉腰",
        id: "Usual clothes Right hand Hand on hip",
        x: 201,
        y: 464,
        width: 162,
        height: 268
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Dangling.png",
        name: "下垂",
        id: "Right hand Dangling",
        x: 213,
        y: 461,
        width: 162,
        height: 404
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Grip/Grip.png",
        name: "握柄",
        id: "Grip Grip",
        x: 158,
        y: 456,
        width: 209,
        height: 170
    },
    {
        img: "res/zunFlatfish/Main body/Body/Usual clothes/Right hand/Upward grip/Upward grip.png",
        name: "向上握柄",
        id: "Upward grip Upward grip",
        x: 137,
        y: 454,
        width: 234,
        height: 207
    }
]);


rowList_init("右手(裙子)", false, [
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Megaphone.png",
        name: "扩音器",
        id: "Megaphone",
        x: 27,
        y: 356,
        width: 325,
        height: 278
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Money.png",
        name: "钱",
        id: "Money",
        x: 20,
        y: 465,
        width: 319,
        height: 159
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Hand raised.png",
        name: "举手",
        id: "Hand raised",
        x: 177,
        y: 138,
        width: 192,
        height: 409
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Cat.png",
        name: "猫",
        id: "Right hand Cat",
        x: 142,
        y: 465,
        width: 199,
        height: 160
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Proposal.png",
        name: "提案",
        id: "Proposal",
        x: 166,
        y: 414,
        width: 172,
        height: 173
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Hand on hip.png",
        name: "手叉腰",
        id: "Right hand Hand on hip",
        x: 211,
        y: 464,
        width: 152,
        height: 260
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Dangling.png",
        name: "下垂",
        id: "Dangling",
        x: 213,
        y: 461,
        width: 144,
        height: 404
    },
    {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Grip/Grip.png",
        name: "握柄",
        id: "Grip",
        x: 158,
        y: 468,
        width: 187,
        height: 158
    },
        {
        img: "res/zunFlatfish/Main body/Body/Shirts etc/Right hand/Upward grip/Upward grip.png",
        name: "向上握柄",
        id: "Upward grip",
        x: 137,
        y: 462,
        width: 221,
        height: 199
    }
]);

rowList_init("后部配件", false, [
    {
        img: "res/zunFlatfish/Main body/Back parts/School backpack.png",
        name: "书包",
        id: "School backpack",
        x: 313,
        y: 405,
        width: 286,
        height: 306
    },
    {
        img: "res/zunFlatfish/Main body/Back parts/Travel.png",
        name: "旅行",
        id: "Travel",
        x: 298,
        y: 296,
        width: 337,
        height: 442
    },
    {
        img: "res/zunFlatfish/Main body/Back parts/Backpack.png",
        name: "背包",
        id: "Backpack",
        x: 330,
        y: 439,
        width: 255,
        height: 298
    },
]);
rowList_init("???",true,[
    {
        img: "res/zunFlatfish/Main body/Back parts/Bean tea.png",
        name: "豆茶()",
        id: "Bean tea",
        x: 324,
        y: 766,
        width: 92,
        height: 235
    }
])
rowList_init("后发", true, [
    {
        img: "res/zunFlatfish/Main body/Back parts/Bean.png",
        name: "豆",
        id: "Back parts Bean",
        x: 307,
        y: 123,
        width: 140,
        height: 110
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Short tied.png",
        name: "短发扎起",
        id: "Short tied",
        x: 262,
        y: 388,
        width: 262,
        height: 95
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Side back.png",
        name: "侧后方",
        id: "Side back",
        x: 186,
        y: 255,
        width: 127,
        height: 184
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Long.png",
        name: "长发",
        id: "Long",
        x: 180,
        y: 239,
        width: 482,
        height: 542
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Super long.png",
        name: "超长发",
        id: "Super long",
        x: 110,
        y: 258,
        width: 515,
        height: 669
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Perm.png",
        name: "烫发",
        id: "Perm",
        x: 238,
        y: 221,
        width: 303,
        height: 255
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Tail.png",
        name: "尾",
        id: "Tail",
        x: 396,
        y: 550,
        width: 284,
        height: 303
    }
]);
rowList_init("背饰",false,[
    {
        img: "res/zunFlatfish/Main body/Back hair/Ponytail/String.png",
        name: "绳子",
        id: "String",
        x: 352,
        y: 394,
        width: 185,
        height: 309
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Ponytail/Ribbon.png",
        name: "蝴蝶结",
        id: "Ponytail Ribbon",
        x: 265,
        y: 304,
        width: 288,
        height: 186
    },
]);
rowList_init("马尾辫", false, [
    {
        img: "res/zunFlatfish/Main body/Back hair/Ponytail/Modest.png",
        name: "低调",
        id: "Modest",
        x: 437,
        y: 343,
        width: 207,
        height: 350
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Ponytail/Usual.png",
        name: "常款",
        id: "Ponytail Usual",
        x: 437,
        y: 343,
        width: 303,
        height: 512
    },
    {
        img: "res/zunFlatfish/Main body/Back hair/Ponytail/Ponytail hair.png",
        name: "马尾发",
        id: "Ponytail hair",
        x: 390,
        y: 294,
        width: 287,
        height: 521
    }
]);

selectItemByID("Normal",true);
selectItemByID("Eyebrows Normal",true);
selectItemByID("X-X",true);
selectItemByID("Wa!",true);
selectItemByID("Redness",true);
selectItemByID("Parentheses Normal",true);
selectItemByID("Usual",true);
selectItemByID("Usual clothes Left hand Hand on hip",true);
selectItemByID("Ponytail Usual",true);
document.getElementById("Usual clothes Right hand Hand on hip").click();