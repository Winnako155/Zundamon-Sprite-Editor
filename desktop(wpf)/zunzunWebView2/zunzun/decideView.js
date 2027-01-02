let decideView_backGround = document.querySelector("#decideView_backGround");
let decideView = document.getElementById("decideView");
let decideView_itemList = document.getElementById("decideView_itemList");

//========== 底部弹层共用动效（选择立绘 / 设置 / 立绘调整） ==========
// 原来 0.5s 的曲线前段冲得太急，再叠上一次性渲染整页卡片，看着就一顿一顿；
// 这里把进场放慢到 0.62s、换成收尾更柔的缓动，收起保持利落 0.42s 的说~
// 三个页面都走这一套，想统一调速只改这几行，别去动居中弹窗的 showDialog / hideDialog~
var ZSE_SHEET_SHOW_MS = 620;
var ZSE_SHEET_HIDE_MS = 420;
var ZSE_SHEET_SHOW_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";
var ZSE_SHEET_HIDE_EASE = "cubic-bezier(0.4, 0, 0.2, 1)";
var zseSheetAnimTimer = 0;
var zseSheetAnimRestore = [];
// 动画期间临时给几处元素补合成层提示、关掉顶栏毛玻璃，播完立刻还原~
// 这里直接改对应元素的内联样式，不挂 class：class 一变会把整棵子树重新算样式，
// 主视图下面还压着一堆面板，动它反而比动画本身还贵的说~
function zseClearSheetAnimating(){
    if(zseSheetAnimTimer){ clearTimeout(zseSheetAnimTimer); zseSheetAnimTimer = 0; }
    for(var i = 0; i < zseSheetAnimRestore.length; i++){
        zseSheetAnimRestore[i]();
    }
    zseSheetAnimRestore = [];
}
function zseMarkSheetAnimating(ms, view, bg){
    zseClearSheetAnimating();
    function hint(el, prop, value){
        if(!el){ return; }
        var old = el.style[prop];
        el.style[prop] = value;
        zseSheetAnimRestore.push(function(){ el.style[prop] = old; });
    }
    hint(view, "willChange", "transform");
    hint(bg, "willChange", "opacity");
    hint(document.getElementById("mainView"), "willChange", "transform");
    hint(document.getElementById("topBar"), "backdropFilter", "none");
    zseSheetAnimTimer = setTimeout(zseClearSheetAnimating, ms + 40);
}
window.zseSheetMotion = {
    SHOW_MS: ZSE_SHEET_SHOW_MS,
    HIDE_MS: ZSE_SHEET_HIDE_MS,
    SHOW_EASE: ZSE_SHEET_SHOW_EASE,
    HIDE_EASE: ZSE_SHEET_HIDE_EASE,
    markAnimating: zseMarkSheetAnimating,
    // 只负责套上关键帧；要不要先清旧动画再强制回流由调用方决定~
    playShow: function(view, bg){
        view.style.animation = "decideView_show " + ZSE_SHEET_SHOW_MS + "ms forwards " + ZSE_SHEET_SHOW_EASE;
        if(bg){ bg.style.animation = "backGround_show " + ZSE_SHEET_SHOW_MS + "ms forwards " + ZSE_SHEET_SHOW_EASE; }
        zseMarkSheetAnimating(ZSE_SHEET_SHOW_MS, view, bg);
    },
    playHide: function(view, bg){
        view.style.animation = "decideView_hide " + ZSE_SHEET_HIDE_MS + "ms forwards " + ZSE_SHEET_HIDE_EASE;
        if(bg){ bg.style.animation = "backGround_hide " + ZSE_SHEET_HIDE_MS + "ms forwards " + ZSE_SHEET_HIDE_EASE; }
        zseMarkSheetAnimating(ZSE_SHEET_HIDE_MS, view, bg);
    }
};

var decideViewHideTimer = 0;
function showDecideView(){
    if(decideViewHideTimer){ clearTimeout(decideViewHideTimer); decideViewHideTimer = 0; }
    decideView_backGround.style.display = "block";
    decideView.style.display = "flex";
    // 上次收起后只是躲在屏幕外，这里把交互和辅助技术重新放开~
    decideView.removeAttribute("inert");
    decideView.removeAttribute("aria-hidden");
    decideView_backGround.style.pointerEvents = "";
    // 收起动画叫 decideView_hide、进场叫 decideView_show，名字不一样直接套上就能重播；
    // 这里不再强制回流，23 张卡片的布局一直留着，一来一回都省一次重排的说~
    window.zseSheetMotion.playShow(decideView, decideView_backGround);
    mainView.style.animation = "body_show " + ZSE_SHEET_SHOW_MS + "ms forwards " + ZSE_SHEET_SHOW_EASE;
}
function hideDecideView(){
    if(decideViewHideTimer){ clearTimeout(decideViewHideTimer); }
    window.zseSheetMotion.playHide(decideView, decideView_backGround);
    mainView.style.animation = "body_hide " + ZSE_SHEET_HIDE_MS + "ms forwards " + ZSE_SHEET_HIDE_EASE;
    decideViewHideTimer = setTimeout(function(){
        decideViewHideTimer = 0;
        // 收起后不切 display:none：保留卡片布局停在下方，遮罩先断掉点击、面板挂上 inert，
        // 动画清掉后由 CSS 的基础状态继续藏好，下次进场不用把 23 张卡片重新排一遍~
        decideView_backGround.style.pointerEvents = "none";
        decideView.setAttribute("inert", "");
        decideView.setAttribute("aria-hidden", "true");
        decideView.style.animation = "";
        decideView_backGround.style.animation = "";
    }, ZSE_SHEET_HIDE_MS);
}

if (typeof zsePreviewMode !== "undefined" && zsePreviewMode) {
    decideView.style.display = "none";
    if (window.decideView_backGround) { decideView_backGround.style.display = "none"; }
} else {
    showDecideView();
}

//人物 id 索引：预设码里用这些 id 标识立绘，和 res/js 文件名对应
var decideViewActorByKey = {};
//排列方式：none = 原顺序；character = 按立绘人物分组；painter = 按立绘画家分组
var decideViewSortMode = "none";
//列表里每个选项的 DOM 和所属人物、画师，切换排列方式时靠它重新分组
var decideViewItemEntries = [];

//========== 需用户自行导入 PSD 的外部立绘登记表 ==========
//画师禁止二次配布的立绘不随软件内置，改成「用户自己下载 PSD 再导入」。
//每个条目自带 PSD 校验（大小 + SHA-256）、提示文案、链接、结构脚本、素材目录和画师名；
//以后再加同类立绘，只要在这里追加一份配置，再用 addItem 把它登记进立绘列表即可。
var externalSpriteConfigs = {
    //平鱼俊达萌：结构脚本自带 35 组 / 243 项，PSD 为 zunda_s.psd
    zunFlatfish: {
        actorKey: "zunFlatfish",
        name: "平鱼俊达萌",
        character: "俊达萌",
        painter: "平鱼",
        ico: "res/zunFlatfish/ico.png",
        structureScript: "res/js/zunFlatfish.full.js",
        assetDir: "res/zunFlatfish/",
        psdFileName: "zunda_s.psd",
        psdSize: 8955514,
        psdSHA256: "f933fd9d79b59223f618963a148d2648444dd491644c6f8283a9dc22512c53ca",
        noticeText: "由于平鱼绘禁止二次配布，所以小工具不会内置该立绘，请自行进行下载，下载完成后，请解压后把其中的 psd 文件导入进来即可。(注意需要梯子)",
        noticeLinks: [
            { label: "链接", url: "https://seiga.nicovideo.jp/seiga/im11175267" },
            { label: "fanbox", url: "https://flatfish.fanbox.cc/posts/8135011" }
        ],
        importedHint: "已导入本地平鱼绘，仅限个人使用，请遵守原作者规约。"
    },
    //平鱼切蒲英侧坐（东北切蒲英）：结构脚本按きりたん.psd 生成，同样禁止二次配布
    kiritanFlatfish: {
        actorKey: "kiritanFlatfish",
        name: "平鱼切蒲英侧坐",
        character: "东北切蒲英",
        painter: "平鱼",
        ico: "res/kiritanFlatfish/ico.png",
        structureScript: "res/js/kiritanFlatfish.js",
        assetDir: "res/kiritanFlatfish/",
        psdFileName: "きりたん.psd",
        psdSize: 8722926,
        psdSHA256: "e6dbc2d4e94ba897e7500497e90fbc510d38ac23d5a22b49c8a8b33d72541089",
        noticeText: "由于平鱼绘禁止二次配布，所以小工具不会内置该立绘（平鱼切蒲英侧坐），请自行下载，下载完成后把其中的 psd 文件导入进来即可。(注意需要梯子)",
        noticeLinks: [
            { label: "fanbox", url: "https://flatfish.fanbox.cc/posts/8135011" }
        ],
        importedHint: "已导入本地平鱼切蒲英侧坐，仅限个人使用，请遵守原作者规约。"
    },
    //JJ式俊达萌（じょぶじゅん。绘）：结构脚本自带 26 组 / 243 项，PSD 为 ずんだもん立ち絵Ver_1.2.psd
    //画师同样禁止二次配布，所以和上面一样只做「自行导入 PSD」的入口
    zunJJ: {
        actorKey: "zunJJ",
        name: "JJ式俊达萌",
        character: "俊达萌",
        painter: "じょぶじゅん。",
        ico: "res/zunJJ/ico.png",
        structureScript: "res/js/zunJJ.full.js",
        assetDir: "res/zunJJ/",
        psdFileName: "ずんだもん立ち絵Ver_1.2.psd",
        psdSize: 10874008,
        psdSHA256: "b2fc18717a1972f7acb8d3e61006e9c6fb64164aac1168de1c2b8e17ba9fd581",
        noticeText: "由于JJ式绘禁止二次配布，所以小工具不会内置该立绘，请自行下载「JJ式_ずんだもん立ち絵_ver1.2.zip」，解压后把其中的 psd 文件导入进来即可。",
        noticeLinks: [
            { label: "画师主页（niconico静画）", url: "https://seiga.nicovideo.jp/user/illust/15756073" }
        ],
        importedHint: "已导入本地JJ式俊达萌，仅限个人使用，请遵守原作者规约。"
    },
    //JJ式东北切蒲英（じょぶじゅん。绘）：结构脚本自带 39 组 / 1069 项，PSD 为 きりたん立ち絵Ver1.5_修正.psd
    kiritanJJ: {
        actorKey: "kiritanJJ",
        name: "JJ式东北切蒲英",
        character: "东北切蒲英",
        painter: "じょぶじゅん。",
        ico: "res/kiritanJJ/ico.png",
        structureScript: "res/js/kiritanJJ.js",
        assetDir: "res/kiritanJJ/",
        psdFileName: "きりたん立ち絵Ver1.5_修正.psd",
        psdSize: 110652507,
        psdSHA256: "b0393c7dd56c44d4bb260ae98d9edd24cb4f5b293f3428c5f8311814dce6a591",
        noticeText: "由于JJ式绘禁止二次配布，所以小工具不会内置该立绘（JJ式东北切蒲英），请自行下载「JJ式_東北きりたん立ち絵_ver1.5_修正.zip」，解压后把其中的 psd 文件导入进来即可。",
        noticeLinks: [
            { label: "画师主页（niconico静画）", url: "https://seiga.nicovideo.jp/user/illust/15756073" }
        ],
        importedHint: "已导入本地JJ式东北切蒲英，仅限个人使用，请遵守原作者规约。"
    }
};
//各外部立绘的导入结果缓存（键 = 立绘 id），导入成功后再次选中直接进入
var externalSpriteModels = {};
//正在读取本地存储的立绘 id，避免连点时重复读取
var externalSpriteLoading = {};
//提示面板的收起定时器，保证关闭动画播完再隐藏
var externalSpriteViewHideTimer = 0;
//当前提示面板对应的立绘 id，点「导入」时据此找到校验配置
var externalSpriteViewKey = "";

// 添加人物选项（倒数第二参是人物分组名，最后一参是画师名）
// 立绘 js 里也各自声明了 painter（介绍界面用），这里登记是为了打开列表时就能按画师分组
addItem("res/zun2.3/ico.png","俊达萌","res/js/zun2.3.js","zun2.3","俊达萌","坂本アヒル");
addItem("res/zun3.2/ico.png","俊达萌新","res/js/zun3.2.js","zun3.2","俊达萌","坂本アヒル");
addItem("res/zun1.1/ico.png","俊达萌披风","res/js/zun1.1.js","zun1.1","俊达萌","坂本アヒル");
addItem("res/zunFlatfish/ico.png","平鱼俊达萌","res/js/zunFlatfish.js","zunFlatfish","俊达萌","平鱼");
addItem("res/kiritanFlatfish/ico.png","平鱼切蒲英侧坐","res/js/kiritanFlatfish.js","kiritanFlatfish","东北切蒲英","平鱼");
addItem("res/zunJJ/ico.png","JJ式俊达萌","res/js/zunJJ.full.js","zunJJ","俊达萌","じょぶじゅん。");
addItem("res/kiritanJJ/ico.png","JJ式东北切蒲英","res/js/kiritanJJ.js","kiritanJJ","东北切蒲英","じょぶじゅん。");
addItem("res/zunAkihiyo/ico.png","向日葵俊达萌侧","res/js/zunAkihiyo.js","zunAkihiyo","俊达萌","Akihiyo");
addItem("res/zunAkihiyoB/ico.png","向日葵俊达萌正","res/js/zunAkihiyoB.js","zunAkihiyoB","俊达萌","Akihiyo");
addItem("res/zunzun/ico.png","jito410俊达萌","res/js/zunzun.js","zunzun","俊达萌","すころう");
addItem("res/torakkaaZun/ico.png","とらっかぁ俊达萌","res/js/torakkaaZun.js","torakkaaZun","俊达萌","とらっかぁ");
addItem("res/ankomon/ico.png","安可萌","res/js/ankomon.js","ankomon","安可萌","坂本アヒル");
addItem("res/Kasukabe3.0/ico.png","春日部紬","res/js/kasukabe3.0.js","kasukabe3.0","春日部紬","坂本アヒル");
addItem("res/kiritan/ico.png","东北切蒲英","res/js/kiritan.js","kiritan","东北切蒲英","坂本アヒル");
addItem("res/zunko/ico.png","东北俊子","res/js/zunko.js","zunko","东北俊子","坂本アヒル");
addItem("res/metan/ico.png","四国煤炭","res/js/metan.js","metan","四国煤炭","坂本アヒル");
addItem("res/KetsugatsuYukari/ico.png","结月缘","res/js/KetsugatsuYukari.js","KetsugatsuYukari","结月缘","坂本アヒル");
addItem("res/KetsugatsuYukariB/ico.png","结月缘B","res/js/KetsugatsuYukariB.js","KetsugatsuYukariB","结月缘","坂本アヒル");
addItem("res/ChuugokuUsagi/ico.png","中国兔子","res/js/ChuugokuUsagi.js","ChuugokuUsagi","中国兔子","坂本アヒル");
addItem("res/KotobaAoi/ico.png","琴叶葵","res/js/KotobaAoi.js","KotobaAoi","琴叶葵","坂本アヒル");
addItem("res/Kotoba Akane/ico.png","琴叶茜","res/js/Kotoba Akane.js","KotobaAkane","琴叶茜","坂本アヒル");
addItem("res/noyaZundamon/ico.png","noya俊达萌","res/js/noyaZundamon.js","noyaZundamon","俊达萌","のや");
addItem("res/sozai/ico.png","雨衣","res/js/sozai.js","sozai","雨衣","坂本アヒル");

// 首屏选择页先画出来，卡片等开场动画播完再摆：别和进场动画抢同一帧~
// 等启动遮罩淡出的时候卡片和缩略图早就摆好了，用户看不到这个过程的说~
scheduleDecideViewInitialRender();

function addItem(img,name,jsPath,actorKey,character,painter){
    let item = document.createElement("div");
    item.classList.add("decideView_item");
    //不用「id=" + 名字」再 querySelector("#" + 名字) 去找了：
    //名字里带空格、括号、# 之类的字符时 CSS 选择器会直接失效，中文名字虽然能用但也不稳~
    // 卡片先在内存里搭好，不马上插进列表也不急着给 img 设 src：
    // 23 张卡片 + 23 张图一口气上屏，进场第一帧直接就被布局和解码堵死了~
    item.innerHTML = '<div class="item"><img alt="" decoding="async" loading="lazy" draggable="false"><p></p></div>';
    item.querySelector(".item p").textContent = name;
    // 缩略图地址先挂在 data-src 上，等分帧加载器轮到它才真正设 src~
    if(img){ item.querySelector(".item img").setAttribute("data-src", img); }
    //图标留作介绍界面的备用图；人物和画师只用于选立绘界面的分组
    var info = { name: name, jsPath: jsPath, icon: img, character: character || name, painter: painter || "" };
    // 原始的名字单独留一份，用户后来在调整页改名时只改显示名，不动这份内置数据~
    info._zseBaseName = name;
    decideViewActorByKey[actorKey] = info;
    decideViewItemEntries.push({ actorKey: actorKey, item: item, info: info });
    item.querySelector(".item img").addEventListener("click",function(){
        //内置素材缺失的外部立绘：已导入过就直接进入，没导入过先提示下载
        if(externalSpriteConfigs[actorKey]){
            openExternalSpriteFromDecide(actorKey);
            return;
        }
        // 用户可能已经给这个立绘改过名，点击时按最新的显示名来（原始 name 只是兜底）~
        var displayName = info.name || name;
        // 区间快照绑定的是旧立绘的图层，切换立绘后没法继续用，
        // 已经裁切出多个区间时先确认，用户确认后才切换并重置区间
        if (typeof lipState !== "undefined" && lipState.regions && lipState.regions.length > 1) {
            showConfirmView("切换立绘",
                "切换立绘会重置已有区间（当前 " + lipState.regions.length + " 个），切换后只保留一个默认区间。\n确定要切换到「" + displayName + "」吗？",
                function () { switchActor(displayName, jsPath, actorKey); });
            return;
        }
        switchActor(displayName, jsPath, actorKey);
    });
}

//========== 卡片分帧上屏 + 缩略图懒加载 ==========
// 23 张卡片一次插进列表，会让进场那一帧同时扛布局、绘制和 23 张 PNG 解码；
// 首屏等进场动画播完再摆卡片，缩略图再按每帧 5 张慢慢给，别抢动画帧的说~
var DECIDE_VIEW_ICON_BATCH = 5;
var decideViewIconQueue = [];
var decideViewIconTimer = 0;
var decideViewListReady = false;
function pumpDecideViewIcons(){
    if(decideViewIconTimer || !decideViewIconQueue.length){ return; }
    var raf = window.requestAnimationFrame || function(fn){ return setTimeout(fn, 16); };
    decideViewIconTimer = raf(function(){
        decideViewIconTimer = 0;
        for(var i = 0; i < DECIDE_VIEW_ICON_BATCH && decideViewIconQueue.length; i++){
            var img = decideViewIconQueue.shift();
            if(!img || !img.parentNode){ continue; }
            // 自定义立绘可能已经自己换过图，这里就别再拿旧地址盖回去了~
            if(img.hasAttribute("src")){ img.removeAttribute("data-src"); continue; }
            var src = img.getAttribute("data-src");
            img.removeAttribute("data-src");
            if(src){ img.setAttribute("src", src); }
        }
        if(decideViewIconQueue.length){ pumpDecideViewIcons(); }
    });
}
function queueDecideViewIcons(){
    decideViewIconQueue = [];
    var imgs = decideView_itemList.querySelectorAll("img[data-src]");
    for(var i = 0; i < imgs.length; i++){ decideViewIconQueue.push(imgs[i]); }
    pumpDecideViewIcons();
}
// 首屏渲染排在开场动画之后：启动遮罩还在盖着，不差这一下，动画帧里就干干净净了~
function scheduleDecideViewInitialRender(){
    setTimeout(function(){
        if(!decideViewListReady && !decideView_itemList.childNodes.length){ renderDecideViewItemList(); }
    }, ZSE_SHEET_SHOW_MS + 80);
}

// 查一个立绘当前该显示的名字：改过名就用改后的，没改过用登记的原名~
function getActorDisplayName(actorKey, fallbackName){
    var info = decideViewActorByKey[actorKey];
    if(info && info.name){ return info.name; }
    return fallbackName || actorKey;
}
window.getActorDisplayName = getActorDisplayName;

// 给立绘改显示名：只改界面上显示用的名字，不动立绘 js 里的原始名，也不动 nowActor（互斥 hook 靠它找规则）~
// displayName 传空 / null 时恢复成原始内置名（清除本机调整记录里的改名时用）
function setActorDisplayName(actorKey, displayName){
    var info = decideViewActorByKey[actorKey];
    if(!info){ return; }
    if(!info._zseBaseName){ info._zseBaseName = info.name || actorKey; }
    var rawName = (displayName == null) ? "" : String(displayName).trim();
    var finalName = rawName || info._zseBaseName;
    info.name = finalName;
    // 选择立绘列表里的名字跟着更新
    for(var i = 0; i < decideViewItemEntries.length; i++){
        var entry = decideViewItemEntries[i];
        if(entry && entry.actorKey === actorKey){
            var p = entry.item ? entry.item.querySelector(".item p") : null;
            if(p){ p.textContent = finalName; }
        }
    }
    // 自定义立绘的配置对象（立绘管理面板读它）同步一份；内置 / 外部立绘的登记表保持原样不污染~
    var cfg = externalSpriteConfigs[actorKey];
    if(cfg && cfg.custom){
        if(!cfg._zseBaseName){ cfg._zseBaseName = cfg.name || info._zseBaseName; }
        cfg.name = rawName || cfg._zseBaseName;
    }
    // 顶栏「当前立绘」按钮
    if(typeof nowActorKey !== "undefined" && nowActorKey === actorKey && typeof button_nowActor !== "undefined" && button_nowActor){
        button_nowActor.innerHTML = (window.lipT ? lipT("当前立绘:") : "当前立绘:") + finalName;
    }
    // 人物介绍里的名字也跟着换，别一边新名字一边旧名字~
    if(typeof nowActorKey !== "undefined" && nowActorKey === actorKey){
        var introNameEl = document.getElementById("actorIntro_name");
        if(introNameEl){ introNameEl.textContent = finalName; }
    }
    // 立绘管理面板开着的话顺手刷新一下，名字保持一致
    var manager = document.getElementById("localSpriteView");
    if(manager && manager.style.display && manager.style.display !== "none" && typeof window.renderLocalSpriteList === "function"){
        window.renderLocalSpriteList();
    }
}
window.setActorDisplayName = setActorDisplayName;

//按当前排列方式重建立绘列表：无 = 原顺序，其余按人物/画师分组并显示分组标题
function renderDecideViewItemList(){
    decideViewListReady = true;
    // 先在文档片段里把结构拼好，最后一次性换进列表，只触发一次布局的说~
    var frag = document.createDocumentFragment();
    decideView_itemList.classList.toggle("isGrouped", decideViewSortMode !== "none");
    if(decideViewSortMode === "none"){
        for(var i = 0; i < decideViewItemEntries.length; i++){
            frag.appendChild(decideViewItemEntries[i].item);
        }
    } else {
        //按人物或画师聚合，分组顺序跟随列表里第一次出现的顺序
        var groups = [], groupIndex = {};
        for(var j = 0; j < decideViewItemEntries.length; j++){
            var entry = decideViewItemEntries[j];
            var title = (decideViewSortMode === "character")
                ? (entry.info.character || entry.info.name)
                : (entry.info.painter || "未知画师");
            if(!groupIndex[title]){
                groupIndex[title] = { title: title, entries: [] };
                groups.push(groupIndex[title]);
            }
            groupIndex[title].entries.push(entry);
        }
        for(var g = 0; g < groups.length; g++){
            var group = document.createElement("div");
            group.className = "decideView_group";
            var titleEl = document.createElement("p");
            titleEl.className = "decideView_groupTitle";
            titleEl.textContent = groups[g].title;
            var itemsEl = document.createElement("div");
            itemsEl.className = "decideView_groupItems";
            for(var k = 0; k < groups[g].entries.length; k++){
                itemsEl.appendChild(groups[g].entries[k].item);
            }
            group.appendChild(titleEl);
            group.appendChild(itemsEl);
            frag.appendChild(group);
        }
    }
    decideView_itemList.textContent = "";
    decideView_itemList.appendChild(frag);
    queueDecideViewIcons();
}

//切换排列方式：更新按钮选中态并重建列表
function setDecideViewSort(mode){
    if(mode !== "none" && mode !== "character" && mode !== "painter"){ return; }
    decideViewSortMode = mode;
    var buttons = document.querySelectorAll("#decideView_sort .decideView_sortButton");
    for(var i = 0; i < buttons.length; i++){
        buttons[i].classList.toggle("isActive", buttons[i].getAttribute("data-sort") === mode);
    }
    renderDecideViewItemList();
}

//========== 外部立绘的导入提示 ==========

//显示外部立绘提示：说明禁止二次配布，并给出这个立绘自己的下载链接和导入入口
function showExternalSpriteView(actorKey){
    var config = externalSpriteConfigs[actorKey];
    var bg = document.getElementById("externalSpriteView_backGround");
    var view = document.getElementById("externalSpriteView");
    if(!config || !bg || !view){ return; }
    //记下当前是哪个立绘，点「导入」时按这份配置做校验
    externalSpriteViewKey = actorKey;
    //文案和链接都来自登记表，不同立绘各写各的
    var textEl = document.getElementById("externalSpriteView_text");
    if(textEl){ textEl.textContent = config.noticeText || ""; }
    var linkBox = document.getElementById("externalSpriteView_links");
    if(linkBox){
        linkBox.innerHTML = "";
        var links = config.noticeLinks || [];
        for(var i = 0; i < links.length; i++){
            var line = document.createElement("p");
            line.className = "externalSpriteView_linkLine";
            if(links[i].label){ line.appendChild(document.createTextNode(links[i].label + "：")); }
            var a = document.createElement("a");
            a.href = "javascript:void(0);";
            a.textContent = links[i].url;
            a.onclick = (function(url){ return function(){ openZundamonLink(url); }; })(links[i].url);
            line.appendChild(a);
            linkBox.appendChild(line);
        }
    }
    //上一次的收起还没播完时先取消，避免隐藏定时器把新打开的面板一起关掉
    if(externalSpriteViewHideTimer){ clearTimeout(externalSpriteViewHideTimer); externalSpriteViewHideTimer = 0; }
    bg.style.display = "block";
    view.style.display = "flex";
    //和其他弹窗一致的进入动画；先清掉再设，保证重复打开也能重新播放
    bg.style.animation = "none";
    view.style.animation = "none";
    void view.offsetWidth;
    bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
    view.style.animation = "showDialog 0.3s forwards ease";
}

//关闭外部立绘提示，先播收起动画再回到立绘选择界面
function hideExternalSpriteView(){
    var bg = document.getElementById("externalSpriteView_backGround");
    var view = document.getElementById("externalSpriteView");
    if(!bg || !view){ return; }
    if(view.style.display === "none" || externalSpriteViewHideTimer){ return; }
    bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
    view.style.animation = "hideDialog 0.3s forwards ease";
    externalSpriteViewHideTimer = setTimeout(function(){
        externalSpriteViewHideTimer = 0;
        bg.style.display = "none";
        view.style.display = "none";
    }, 300);
}

//让用户选择解压出来的 PSD 文件
function chooseExternalSpritePsd(){
    var input = document.getElementById("input_externalSpritePsd");
    if(!input){ return; }
    //部分 Android WebView 会把 .psd 这种未知扩展名当成图片类型，只弹出相机；
    //这里统一放宽为任意文件，选完再按大小和哈希校验是不是目标 PSD
    input.setAttribute("accept", "*/*");
    input.removeAttribute("capture");
    input.value = "";
    input.click();
}

//点选外部立绘：已导入过就直接进入，没导入过先提示下载并导入
function openExternalSpriteFromDecide(actorKey, onLoaded){
    var config = externalSpriteConfigs[actorKey];
    if(!config){ return; }
    if(externalSpriteModels[actorKey]){
        openExternalSpriteWithLayers(config, externalSpriteModels[actorKey], onLoaded);
        return;
    }
    if(externalSpriteLoading[actorKey]){ return; }
    externalSpriteLoading[actorKey] = true;
    //先找本地保存过的导入结果，避免每次启动都要重新导入
    loadExternalSpriteModel(actorKey, function(model){
        externalSpriteLoading[actorKey] = false;
        if(model && model.layers && model.layers.length){
            externalSpriteModels[actorKey] = model;
            openExternalSpriteWithLayers(config, model, onLoaded);
        }
        else{
            showExternalSpriteView(actorKey);
        }
    });
}

//计算文件的 SHA-256：优先用 WebCrypto，环境不支持时用纯 JS 实现兜底
function computeFileSHA256(file, callback){
    var reader = new FileReader();
    reader.onload = function(){
        var buffer = reader.result;
        if(window.crypto && window.crypto.subtle && window.crypto.subtle.digest){
            window.crypto.subtle.digest("SHA-256", buffer).then(function(digest){
                callback(bytesToHex(new Uint8Array(digest)));
            }).catch(function(){
                callback(sha256Hex(buffer));
            });
            return;
        }
        callback(sha256Hex(buffer));
    };
    reader.onerror = function(){ callback(""); };
    reader.readAsArrayBuffer(file);
}

//字节数组转小写十六进制
function bytesToHex(bytes){
    var out = "";
    for(var i = 0; i < bytes.length; i++){
        out += ("0" + bytes[i].toString(16)).slice(-2);
    }
    return out;
}

//纯 JS 的 SHA-256：老内核或非安全上下文里 crypto.subtle 不可用时兜底
function sha256Hex(buffer){
    var bytes = new Uint8Array(buffer);
    var length = bytes.length;
    var padLength = ((length + 9 + 63) >> 6) << 6;
    var data = new Uint8Array(padLength);
    data.set(bytes);
    data[length] = 0x80;
    //末尾 8 字节写入原始比特长度（大端）
    var bitHigh = Math.floor(length / 536870912);
    var bitLow = (length << 3) >>> 0;
    data[padLength - 8] = (bitHigh >>> 24) & 0xff;
    data[padLength - 7] = (bitHigh >>> 16) & 0xff;
    data[padLength - 6] = (bitHigh >>> 8) & 0xff;
    data[padLength - 5] = bitHigh & 0xff;
    data[padLength - 4] = (bitLow >>> 24) & 0xff;
    data[padLength - 3] = (bitLow >>> 16) & 0xff;
    data[padLength - 2] = (bitLow >>> 8) & 0xff;
    data[padLength - 1] = bitLow & 0xff;

    var k = [
        0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
        0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
        0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
        0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
        0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
        0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
        0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
        0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
    ];
    var h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19];
    var w = new Int32Array(64);
    function rotr(x, n){ return (x >>> n) | (x << (32 - n)); }
    for(var offset = 0; offset < padLength; offset += 64){
        for(var t = 0; t < 16; t++){
            var p = offset + t * 4;
            w[t] = (data[p] << 24) | (data[p + 1] << 16) | (data[p + 2] << 8) | data[p + 3];
        }
        for(t = 16; t < 64; t++){
            var x = w[t - 15], y = w[t - 2];
            var s0 = rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3);
            var s1 = rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10);
            w[t] = (w[t - 16] + s0 + w[t - 7] + s1) | 0;
        }
        var a = h[0], b = h[1], c = h[2], d = h[3], e = h[4], f = h[5], g = h[6], hh = h[7];
        for(t = 0; t < 64; t++){
            var S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
            var ch = (e & f) ^ (~e & g);
            var temp1 = (hh + S1 + ch + k[t] + w[t]) | 0;
            var S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
            var maj = (a & b) ^ (a & c) ^ (b & c);
            var temp2 = (S0 + maj) | 0;
            hh = g; g = f; f = e; e = (d + temp1) | 0; d = c; c = b; b = a; a = (temp1 + temp2) | 0;
        }
        h[0] = (h[0] + a) | 0; h[1] = (h[1] + b) | 0; h[2] = (h[2] + c) | 0; h[3] = (h[3] + d) | 0;
        h[4] = (h[4] + e) | 0; h[5] = (h[5] + f) | 0; h[6] = (h[6] + g) | 0; h[7] = (h[7] + hh) | 0;
    }
    var hex = "";
    for(var i = 0; i < 8; i++){ hex += ("00000000" + (h[i] >>> 0).toString(16)).slice(-8); }
    return hex;
}

//导入失败统一提示，不进入立绘
function showExternalSpriteImportFailed(config, reason){
    showDialog("导入失败", "选中的 PSD 不是目标立绘素材（" + reason + "），已取消导入。\n请使用提示里链接下载并解压出来的 " + config.psdFileName + "。");
}

//导入用户自己下载的 PSD：先按登记表校验大小和哈希，再交给通用解析入口 window.parseExternalPsd
function importExternalSpritePsdFile(file){
    var config = externalSpriteConfigs[externalSpriteViewKey];
    if(!config || !file){ return; }
    hideExternalSpriteView();
    //文件大小先做快速排除，避免对明显不对的文件做完整哈希
    if(file.size !== config.psdSize){
        showExternalSpriteImportFailed(config, "文件大小不一致");
        return;
    }
    showLoading("正在校验 PSD...");
    computeFileSHA256(file, function(hash){
        if(!hash){
            hideLoading();
            showExternalSpriteImportFailed(config, "当前环境无法读取文件内容");
            return;
        }
        if(hash !== config.psdSHA256){
            hideLoading();
            showExternalSpriteImportFailed(config, "文件内容校验不通过");
            return;
        }
        //解析模块还没接入时给出说明，避免校验通过后没有任何反馈
        if(typeof window.parseExternalPsd !== "function"){
            hideLoading();
            showDialog("提示", "已确认是目标立绘 PSD，但当前版本还没有内置 PSD 解析模块，暂时无法自动导入。");
            return;
        }
        //解析和导出图层要花点时间，先收起选择界面并用加载弹窗提示进度
        hideDecideView();
        setLoadingText("正在解析 PSD...");
        window.parseExternalPsd(file, function(layers){
            if(!layers || layers.length === 0){
                hideLoading();
                tip("这个 PSD 里没有可用的图层");
                return;
            }
            //PSD 只提供图片；分组、图层项、actorHooks 和默认选中都来自各自的固定结构脚本
            var record = { actorKey: config.actorKey, savedAt: Date.now(), layers: layers };
            externalSpriteModels[config.actorKey] = record;
            openExternalSpriteWithLayers(config, record);
        });
    });
}

//========== PSD 解析与本地保存 ==========

//把 ag-psd 的图层树转成“图层名 + 层级路径 + 位置 + 图片”的列表，供固定结构对位使用
window.parseExternalPsd = function(file, callback){
    if(typeof agPsd === "undefined"){
        hideLoading();
        showDialog("导入失败", "PSD 解析库没有加载，无法导入。");
        return;
    }
    //给 ag-psd 指定浏览器的 canvas 创建方式，它靠这个解码每个图层的像素
    agPsd.initializeCanvas(function(width, height){
        var c = document.createElement("canvas");
        c.width = width;
        c.height = height;
        return c;
    });
    var reader = new FileReader();
    reader.onload = function(){
        var psd = null;
        try {
            psd = agPsd.readPsd(reader.result, { skipCompositeImageData: true, skipThumbnail: true });
        }
        catch(e){
            hideLoading();
            showDialog("导入失败", "PSD 解析失败：" + (e && e.message ? e.message : "未知错误"));
            return;
        }
        var layers = externalSpriteLayersFromPsd(psd);
        if(layers.length === 0){
            hideLoading();
            showDialog("导入失败", "PSD 里没有可用的图层。");
            return;
        }
        hideLoading();
        callback(layers);
    };
    reader.onerror = function(){
        hideLoading();
        showDialog("导入失败", "读取 PSD 文件失败。");
    };
    reader.readAsArrayBuffer(file);
};

//从 PSD 里取出所有图层图片；只保留图片、位置、名称和层级路径，不生成列表结构
function externalSpriteLayersFromPsd(psd){
    var layers = [];
    function walk(node, prefix){
        if(!node){ return; }
        if(node.children){
            //组名也拼进路径，结构脚本里的 psdName 用的就是这条完整路径
            var nextPrefix = prefix + (node.name || "") + "/";
            for(var i = 0; i < node.children.length; i++){ walk(node.children[i], nextPrefix); }
            return;
        }
        //没有像素的图层（调整层、组结束标记等）跳过；隐藏图层也要，结构里可能用到
        if(!node.canvas || !node.canvas.width || !node.canvas.height){ return; }
        var img = "";
        //优先用 WebP：带透明通道、体积和编码时间都明显小于 PNG
        try { img = node.canvas.toDataURL("image/webp", 0.92); }
        catch(e){ img = ""; }
        if(!img || img.indexOf("data:image/webp") !== 0){
            try { img = node.canvas.toDataURL("image/png"); } catch(e){ return; }
        }
        if(!img || img.length < 32){ return; }
        layers.push({
            name: node.name || "",
            //层级路径（组路径/图层名）：用来把 PSD 图层精确对到结构里的 psdName 上
            path: prefix + (node.name || ""),
            x: node.left || 0,
            y: node.top || 0,
            width: node.canvas.width,
            height: node.canvas.height,
            hidden: !!node.hidden,
            img: img
        });
    }
    var roots = psd.children || [];
    for(var k = 0; k < roots.length; k++){ walk(roots[k], ""); }
    return layers;
}

//本地保存导入结果：用 IndexedDB 按立绘 id 各存一份，桌面端和手机端都能在下次启动时直接读取
var externalSpriteDBName = "zundamonSpriteEditor";
//沿用旧的存储名，升级前导入过平鱼绘的用户不用重新导入
var externalSpriteStoreName = "flatfishModel";

function openExternalSpriteDB(callback){
    if(!window.indexedDB){ callback(null); return; }
    var req;
    try { req = window.indexedDB.open(externalSpriteDBName, 1); }
    catch(e){ callback(null); return; }
    var called = false;
    function done(db){
        if(called){ return; }
        called = true;
        callback(db);
    }
    //个别环境里 IndexedDB 事件可能一直不回来，超时按不可用处理
    var timer = setTimeout(function(){ done(null); }, 8000);
    req.onupgradeneeded = function(){
        var db = req.result;
        if(!db.objectStoreNames.contains(externalSpriteStoreName)){
            db.createObjectStore(externalSpriteStoreName);
        }
    };
    req.onsuccess = function(){ clearTimeout(timer); done(req.result); };
    req.onerror = function(){ clearTimeout(timer); done(null); };
}

//保存某个外部立绘的解析结果（含每个图层的图片 data URL）
function saveExternalSpriteModel(actorKey, model, callback){
    openExternalSpriteDB(function(db){
        if(!db){ if(callback){ callback(false); } return; }
        var called = false;
        function done(ok){ if(called){ return; } called = true; if(callback){ callback(ok); } }
        //数据量较大，给足写入时间，但超时后仍要给出结果
        var timer = setTimeout(function(){ done(false); }, 60000);
        try {
            var tx = db.transaction(externalSpriteStoreName, "readwrite");
            tx.objectStore(externalSpriteStoreName).put(model, actorKey);
            tx.oncomplete = function(){ clearTimeout(timer); done(true); };
            tx.onerror = function(){ clearTimeout(timer); done(false); };
            tx.onabort = function(){ clearTimeout(timer); done(false); };
        }
        catch(e){ clearTimeout(timer); done(false); }
    });
}

//读取某个外部立绘保存过的导入结果
function loadExternalSpriteModel(actorKey, callback){
    openExternalSpriteDB(function(db){
        if(!db){ callback(null); return; }
        try {
            var req = db.transaction(externalSpriteStoreName, "readonly").objectStore(externalSpriteStoreName).get(actorKey);
            req.onsuccess = function(){ callback(req.result || null); };
            req.onerror = function(){ callback(null); };
        }
        catch(e){ callback(null); }
    });
}

//删除某个外部立绘保存的数据；返回 ok / nodata（本来就没存）/ error
function deleteExternalSpriteModel(actorKey, callback){
    openExternalSpriteDB(function(db){
        if(!db){ callback("nodata"); return; }
        var called = false;
        function done(result){
            if(called){ return; }
            called = true;
            callback(result);
        }
        var timer = setTimeout(function(){ done("error"); }, 20000);
        try {
            var tx = db.transaction(externalSpriteStoreName, "readwrite");
            tx.objectStore(externalSpriteStoreName).delete(actorKey);
            tx.oncomplete = function(){ clearTimeout(timer); done("ok"); };
            tx.onerror = function(){ clearTimeout(timer); done("error"); };
            tx.onabort = function(){ clearTimeout(timer); done("error"); };
        }
        catch(e){ clearTimeout(timer); done("error"); }
    });
}

//立绘管理器的实现已经搬到独立的 res/js/zse-sprite-manager.js，这里只留下结构加载与数据工具~

//载入该立绘的固定结构脚本，再把 PSD 图层图片贴上去；不根据 PSD 生成或改写任何列表结构
function openExternalSpriteWithLayers(config, record, onLoaded, options){
    if(!config){ return; }
    if(!record || !record.layers || record.layers.length === 0){
        showExternalSpriteView(config.actorKey);
        return;
    }
    // 预览页和主界面共用结构加载流程，加载期间统一用项目加载弹窗提示当前步骤~
    var isLoadingPreview = (typeof zsePreviewMode !== "undefined" && zsePreviewMode);
    // quiet 模式给「恢复全部立绘至默认值」刷新用：不弹 loading、不隐藏选择页、不重置对口型区间，
    // 也不弹介绍界面 / 导入报告，调用方自己负责 loading 和收尾~
    var isQuiet = !!(options && options.quiet);
    var keepRegions = !!(options && options.keepRegions);
    if(!isQuiet){
        showLoading(isLoadingPreview ? "正在加载预览…" : "正在读取立绘结构…");
        hideDecideView();
    }
    clearAllLists();
    nowActorKey = config.actorKey;
    if(!keepRegions && typeof lipResetRegions === "function"){ lipResetRegions(); }
    //结构、actorHooks、默认选中都来自各自归档适配好的固定脚本
    var script = document.createElement("script");
    script.src = config.structureScript;
    script.onload = function(){
        var afterStructure = function(skipPatch){
            var result = skipPatch ? { missing: [], unused: [] } : patchExternalSpriteImages(record.layers);
            //内置 / 外部立绘的本机调整：结构列表建好后按本机保存的顺序和名称套一遍的说~
            if(typeof window.zseApplyLocalSpriteAdjust === "function"){
                window.zseApplyLocalSpriteAdjust(config.actorKey);
            }
            //互斥逻辑：本机保存过用户规则就替换 actorHooks，没有就用立绘脚本自带的规则~
            if(typeof window.zseApplyMutexRule === "function"){
                window.zseApplyMutexRule(config.actorKey);
            }
            render();
            if (isQuiet) {
                if(typeof onLoaded === "function"){ onLoaded(true); }
                return;
            }
            //预览页只负责试看：不保存导入记录、不弹介绍界面~
            if (isLoadingPreview) {
                if (typeof onLoaded === "function") { onLoaded(); }
                hideLoading();
                return;
            }
            hideLoading();
            //记录分组和图层数量，立绘管理面板要显示
            var itemCount = 0;
            for(var i = 0; i < allRowLists.length; i++){ itemCount += allRowLists[i].items.length; }
            record.actorKey = config.actorKey;
            record.stats = { groups: allRowLists.length, items: itemCount, psdLayers: record.layers.length };
            record.savedAt = record.savedAt || Date.now();
            saveExternalSpriteModel(config.actorKey, record, function(ok){
                if(!ok){ tip(getActorDisplayName(config.actorKey, config.name) + "已导入；当前环境无法保存，下次需要重新导入"); }
            });
            //导入预设码时要在介绍界面截图之前套用勾选，所以先回调
            if(typeof onLoaded === "function"){ onLoaded(); }
            var startIntro = function(){
                var displayName = getActorDisplayName(config.actorKey, config.name);
                showActorIntro({
                    name: displayName,
                    painter: window.painter || config.painter,
                    hint: window.readMe || config.importedHint
                });
                waitRenderFirstFrame(function(){
                    updateActorIntroSprite(config.ico);
                }, 1500);
                button_nowActor.innerHTML = (window.lipT ? lipT("当前立绘:") : "当前立绘:") + displayName;
                tip(displayName + "导入成功");
            };
            //对不上的图层名要列出来报告，不静默丢弃
            if(result.missing.length || result.unused.length){
                showDialog("导入报告", buildExternalSpriteReport(result), startIntro);
            }
            else{
                startIntro();
            }
        };
        //旧版自定义立绘是异步合成的，等结构脚本把列表建好再回填图片 / 统计数量
        if(typeof window.zseAwaitCustomStructure === "function"){
            window.zseAwaitCustomStructure(afterStructure);
            return;
        }
        afterStructure(false);
    };
    script.onerror = function(){
        if (isQuiet) {
            if(typeof onLoaded === "function"){ onLoaded(false); }
            return;
        }
        hideLoading();
        showDialog("导入失败", getActorDisplayName(config.actorKey, config.name) + "结构脚本加载失败，请检查 " + config.structureScript + " 是否存在。");
    };
    document.body.appendChild(script);
}

//名称归一化：去掉空白并统一小写，方便和 PSD 图层名比较
function normalizeExternalName(text){
    return String(text || "").replace(/\s+/g, "").toLowerCase();
}

//用位置和尺寸做兜底匹配的键
function externalSpriteGeomKey(obj){
    return Math.round(obj.x) + "," + Math.round(obj.y) + "," + Math.round(obj.width) + "," + Math.round(obj.height);
}

//按结构里的 psdName（PSD 完整图层路径）精确找未使用的图层，同名图层也能一一对上
function findExternalLayerByPath(item, byPath, used){
    var key = normalizeExternalName(item.psdName);
    if(!key){ return -1; }
    var pool = byPath[key];
    if(!pool){ return -1; }
    for(var i = 0; i < pool.length; i++){
        if(!used[pool[i]]){ return pool[i]; }
    }
    return -1;
}

//按名称找未使用的 PSD 图层：依次比较结构里的名称、id、原图片文件名
function findExternalLayerByName(item, byName, used){
    var imgFile = String(item.img || "").split("/").pop().replace(/\.[^.]+$/, "");
    var keys = [normalizeExternalName(item.name), normalizeExternalName(item.id), normalizeExternalName(imgFile)];
    for(var k = 0; k < keys.length; k++){
        var pool = byName[keys[k]];
        if(!pool){ continue; }
        for(var i = 0; i < pool.length; i++){
            if(!used[pool[i]]){ return pool[i]; }
        }
    }
    return -1;
}

//按位置找未使用的 PSD 图层；同位置有多个时，优先取隐藏状态和默认勾选一致的
function findExternalLayerByGeom(item, byGeom, used, layers){
    var pool = byGeom[externalSpriteGeomKey(item)];
    if(!pool){ return -1; }
    var fallback = -1;
    for(var i = 0; i < pool.length; i++){
        var idx = pool[i];
        if(used[idx]){ continue; }
        if(fallback < 0){ fallback = idx; }
        if(layers[idx].hidden === !item.isSelected){ return idx; }
    }
    return fallback;
}

//把 PSD 图片贴到固定结构的图层项上；返回匹配数量、未对上的项和 PSD 里没用到的图层
function patchExternalSpriteImages(layers){
    var byPath = {}, byName = {}, byGeom = {}, used = [];
    for(var i = 0; i < layers.length; i++){
        var layer = layers[i];
        if(layer.path){
            var pk = normalizeExternalName(layer.path);
            if(!byPath[pk]){ byPath[pk] = []; }
            byPath[pk].push(i);
        }
        var key = normalizeExternalName(layer.name);
        if(!byName[key]){ byName[key] = []; }
        byName[key].push(i);
        var g = externalSpriteGeomKey(layer);
        if(!byGeom[g]){ byGeom[g] = []; }
        byGeom[g].push(i);
        used.push(false);
    }
    var result = { missing: [], unused: [], byPath: 0, byName: 0, byGeom: 0, itemTotal: 0 };
    for(var r = 0; r < allRowLists.length; r++){
        var list = allRowLists[r];
        for(var s = 0; s < list.items.length; s++){
            var item = list.items[s];
            result.itemTotal++;
            //图层路径优先，其次名称，最后用位置兜底
            var index = findExternalLayerByPath(item, byPath, used);
            if(index >= 0){ result.byPath++; }
            else{
                index = findExternalLayerByName(item, byName, used);
                if(index >= 0){ result.byName++; }
                else{
                    index = findExternalLayerByGeom(item, byGeom, used, layers);
                    if(index >= 0){ result.byGeom++; }
                }
            }
            if(index < 0){ result.missing.push(item.name); continue; }
            used[index] = true;
            item.img = layers[index].img;
            var imgEl = item.querySelector("img");
            if(imgEl){ imgEl.src = layers[index].img; }
        }
    }
    for(var k = 0; k < layers.length; k++){
        if(!used[k]){ result.unused.push(layers[k].name || ("图层" + (k + 1))); }
    }
    console.log("立绘导入：结构图层项 " + result.itemTotal + " 个，按路径匹配 " + result.byPath + " 个，按名称匹配 " + result.byName + " 个，按位置匹配 " + result.byGeom + " 个");
    if(result.missing.length){ console.warn("未对上的结构图层项：" + result.missing.join("、")); }
    if(result.unused.length){ console.warn("PSD 中未使用的图层：" + result.unused.join("、")); }
    return result;
}

//拼导入报告：对不上的名字全部列出来
function buildExternalSpriteReport(result){
    var text = "结构图层项 " + result.itemTotal + " 个：按图层路径匹配 " + result.byPath + " 个，按名称匹配 " + result.byName + " 个，按位置匹配 " + result.byGeom + " 个。";
    if(result.missing.length){
        text += "\n\n未对上的图层项（" + result.missing.length + "）：\n" + result.missing.join("、");
    }
    if(result.unused.length){
        text += "\n\nPSD 中未使用的图层（" + result.unused.length + "）：\n" + result.unused.join("、");
    }
    return text;
}

//绑定 PSD 文件选择：用户选完文件后走当前提示面板对应立绘的导入流程
(function bindExternalSpritePsdInput(){
    var input = document.getElementById("input_externalSpritePsd");
    if(!input){ return; }
    input.addEventListener("change", function(){
        importExternalSpritePsdFile(input.files && input.files[0]);
        input.value = "";
    });
})();

//========== 互斥规则分享码 ==========
// 预设码里只放人物 id 和「列表序号.素材序号」，本机互斥规则不带在里面，
// 要单独传给别人的话就用 ZSEMUTEX1: 开头的分享码，内容是一段 JSON 的说~
var MUTEX_SHARE_PREFIX = "ZSEMUTEX1:";

//把本机保存的规则拼成分享码：v / actorKey / source / blueprint / blueprintSource / updatedAt 都写全，缺的给空值
function buildMutexShareCode(actorKey, rule){
    if(!actorKey || !rule || typeof rule.source !== "string"){ return ""; }
    var hasBlueprint = !!(rule.blueprint && typeof rule.blueprint === "object");
    var payload = {
        v: 1,
        actorKey: actorKey,
        source: rule.source,
        blueprint: hasBlueprint ? rule.blueprint : null,
        blueprintSource: (typeof rule.blueprintSource === "string")
            ? rule.blueprintSource
            : (hasBlueprint ? rule.source : ""),
        updatedAt: Number(rule.updatedAt) || 0
    };
    return MUTEX_SHARE_PREFIX + JSON.stringify(payload);
}

//解析互斥规则分享码：格式不对 / 缺字段都返回 ok=false 和原因，别让坏码写进本机
function parseMutexShareCode(raw){
    var text = String(raw == null ? "" : raw).trim();
    if(text.indexOf(MUTEX_SHARE_PREFIX) !== 0){
        return { ok: false, error: "分享码要以 " + MUTEX_SHARE_PREFIX + " 开头" };
    }
    var jsonText = text.slice(MUTEX_SHARE_PREFIX.length).trim();
    if(!jsonText){ return { ok: false, error: "分享码里没有内容" }; }
    var data = null;
    try{
        data = JSON.parse(jsonText);
    }
    catch(e){
        return { ok: false, error: "分享码里的 JSON 解析失败" };
    }
    if(!data || typeof data !== "object" || Object.prototype.toString.call(data) === "[object Array]"){
        return { ok: false, error: "分享码内容格式不对" };
    }
    var actorKey = (typeof data.actorKey === "string") ? data.actorKey.trim() : "";
    if(!actorKey){ return { ok: false, error: "分享码里没有人物 id" }; }
    if(typeof data.source !== "string"){ return { ok: false, error: "分享码里缺少规则文本 source" }; }
    var blueprint = (data.blueprint && typeof data.blueprint === "object") ? data.blueprint : null;
    var blueprintSource = (typeof data.blueprintSource === "string")
        ? data.blueprintSource
        : (blueprint ? data.source : "");
    return {
        ok: true,
        v: Number(data.v) || 1,
        actorKey: actorKey,
        source: data.source,
        blueprint: blueprint,
        blueprintSource: blueprintSource,
        updatedAt: Number(data.updatedAt) || 0
    };
}

//把互斥规则分享码导入本机：校验人物一致 → 语法检查 → 已有规则先确认覆盖 → 保存并立即生效
// callback(true/false) 告诉调用方成没成功（失败时弹窗留着让用户改码）
function importMutexShareCodeFromDialog(raw, meta, callback){
    var finish = (typeof callback === "function") ? callback : function(){ };
    var parsed = parseMutexShareCode(raw);
    if(!parsed.ok){
        tip("互斥规则分享码不正确：" + parsed.error, 3500, "#ff6b6b");
        finish(false);
        return;
    }
    var expectedActorKey = (meta && meta.actorKey) ? String(meta.actorKey) : "";
    if(expectedActorKey && parsed.actorKey !== expectedActorKey){
        tip("这个分享码属于「" + parsed.actorKey + "」，和预设码的人物「" + expectedActorKey + "」对不上", 3500, "#ff6b6b");
        finish(false);
        return;
    }
    var engine = window.zseMutexEngine;
    if(!engine || typeof engine.check !== "function"){
        tip("互斥逻辑模块没加载完全，暂时不能导入互斥规则", 3500, "#ff6b6b");
        finish(false);
        return;
    }
    //语法检查不通过就不让存，免得存进去一条跑不起来的规则把立绘点坏了~
    var checked = engine.check(parsed.source);
    if(!checked || !checked.ok){
        var firstErr = (checked && checked.errors && checked.errors[0]) || {};
        tip("互斥规则语法检查没通过"
            + (firstErr.line ? "（第 " + firstErr.line + " 行）" : "")
            + "：" + (firstErr.message || "规则有语法错误"), 4000, "#ff6b6b");
        finish(false);
        return;
    }
    var store = window.zseMutexStore;
    if(!store || typeof store.saveRule !== "function"){
        tip("互斥逻辑模块没加载完全，暂时不能导入互斥规则", 3500, "#ff6b6b");
        finish(false);
        return;
    }
    var saveAndApply = function(){
        //getRule 返回 null 才是真没规则；source 为空字符串是「明确关闭互斥」，一样算本机已有规则，覆盖前也要问一声~
        var existing = (typeof store.getRule === "function") ? store.getRule(parsed.actorKey) : null;
        var doSave = function(){
            var extra = null;
            if(parsed.blueprint){
                extra = {
                    blueprint: parsed.blueprint,
                    blueprintSource: parsed.blueprintSource || parsed.source
                };
            }
            //先把规则写进本机（内存缓存同步更新），再立刻装上生效；
            //这一步必须赶在预设勾选前面，不然 applyPresetPicks 末尾的中立事件会把刚选中的图层按规则清掉的说~
            store.saveRule(parsed.actorKey, parsed.source, extra, function(ok){
                if(!ok){ tip("互斥规则写入本机失败，重启后可能会丢失", 4000); }
            });
            if(window.zseMutexRuntime && typeof window.zseMutexRuntime.applyForActor === "function"){
                window.zseMutexRuntime.applyForActor(parsed.actorKey, { refresh: true });
            }
            tip(String(parsed.source).trim() === ""
                ? "已导入互斥规则：这个立绘不执行互斥"
                : "互斥规则已导入并生效", 2400);
            finish(true);
        };
        if(existing != null){
            var actorName = (meta && meta.actorName) ? meta.actorName : parsed.actorKey;
            var isEmptyRule = String(existing.source || "").trim() === "";
            showConfirmView("覆盖本机互斥规则",
                "本机已经有「" + actorName + "」的互斥规则" + (isEmptyRule ? "（现在是明确关闭互斥）" : "") + "。\n"
                + "导入会覆盖本机现有规则（空规则也算本机已有规则），确定要覆盖吗？",
                doSave);
            return;
        }
        doSave();
    };
    if(typeof store.preload === "function"){ store.preload(saveAndApply); }
    else{ saveAndApply(); }
}

//========== 预设码导入前的「本机数据」检测 ==========
// 预设码只带人物 id 和「列表序号.素材序号」，本机的立绘调整 / 自定义 PSD / 互斥规则它一个都不带；
// 导入前先把本机有什么摊开告诉用户，特别是立绘调整会让序号错位、还原到错误图层的说~
function collectPresetLocalData(actorKey){
    var adjust = false;
    if(window.zseSpriteAdjust && typeof window.zseSpriteAdjust.hasLocalAdjust === "function"){
        try{ adjust = !!window.zseSpriteAdjust.hasLocalAdjust(actorKey); }catch(e){ adjust = false; }
    }
    var rule = null;
    if(window.zseMutexStore && typeof window.zseMutexStore.getRule === "function"){
        try{ rule = window.zseMutexStore.getRule(actorKey); }catch(e){ rule = null; }
    }
    //注意：getRule 返回 null 才是没保存过；source 为空字符串表示「明确关闭互斥」，也是本机规则~
    var hasRule = rule != null;
    var hasRuleSource = !!(rule && typeof rule.source === "string" && rule.source.trim() !== "");
    var custom = !!(externalSpriteConfigs[actorKey] && externalSpriteConfigs[actorKey].custom);
    return {
        adjust: adjust,
        rule: rule,
        hasRule: hasRule,
        hasRuleSource: hasRuleSource,
        custom: custom,
        any: adjust || hasRule || custom
    };
}

//等立绘调整、互斥规则两边的本机缓存都预读完再查，不然刚启动就导入会漏判；
//正常启动早就读完了，真等久了才弹带 GIF 的 loading，别为几十毫秒闪一下~
function whenPresetLocalDataReady(callback){
    var remaining = 2;
    var finished = false;
    var loadingShown = false;
    var loadingTimer = setTimeout(function(){
        loadingTimer = 0;
        if(finished){ return; }
        loadingShown = true;
        showLoading("正在读取本机数据…");
    }, 120);
    function step(){
        if(finished){ return; }
        remaining--;
        if(remaining > 0){ return; }
        finished = true;
        if(loadingTimer){ clearTimeout(loadingTimer); loadingTimer = 0; }
        //真弹过 loading 就一定要收回去，别让 GIF 挂在那儿挡操作~
        if(loadingShown){ loadingShown = false; hideLoading(); }
        callback();
    }
    var adjustApi = window.zseSpriteAdjust;
    if(adjustApi && typeof adjustApi.whenReady === "function"){ adjustApi.whenReady(step); }
    else{ step(); }
    var store = window.zseMutexStore;
    if(store && typeof store.preload === "function"){ store.preload(step); }
    else{ step(); }
}

//弹本机数据选项：继续导入（主按钮最显眼）/ 导入互斥规则 / 分享我的互斥规则（仅本机有规则时）/ 取消
//文案别堆太长，两句话讲清「检测到了什么 + 不确定就点继续导入」就够了~
function showPresetLocalChoiceDialog(actorKey, actorName, data, onContinue){
    var what;
    if(data.adjust){
        what = "本机对「" + actorName + "」的立绘做过调整";
        if(data.custom){ what += "，还导入过自定义立绘"; }
        if(data.hasRule){ what += data.custom ? "并存有互斥规则" : "，还存有互斥规则"; }
    }
    else if(data.custom){
        what = "本机为「" + actorName + "」导入过自定义立绘";
        if(data.hasRule){ what += "，还存有互斥规则"; }
    }
    else{
        what = "本机存有「" + actorName + "」的互斥规则";
    }
    var content = what + (data.adjust ? "，直接还原可能错位。" : "，直接还原可能对不上。")
        + "不确定就点继续导入。";
    var choices = [
        { label: "继续导入", primary: true, onPick: function(){ onContinue(); } },
        {
            label: "导入互斥规则",
            onPick: function(){
                //复用导入预设码弹窗，target=mutex；导入成功后规则先生效，再接着走 onContinue 套用预设~
                showPresetImportView("mutex", {
                    actorKey: actorKey,
                    actorName: actorName,
                    mode: "import",
                    onImported: function(){ onContinue(); }
                });
            }
        }
    ];
    if(data.hasRule){
        choices.push({
            label: "分享我的互斥规则",
            onPick: function(){
                var code = buildMutexShareCode(actorKey, data.rule);
                showPresetImportView("mutex", {
                    actorKey: actorKey,
                    actorName: actorName,
                    mode: "export",
                    code: code,
                    onClosed: function(){
                        //分享弹窗关掉后回到刚才的选择，用户再决定继续导入还是取消~
                        showPresetLocalChoiceDialog(actorKey, actorName, data, onContinue);
                    }
                });
            }
        });
    }
    showChoiceDialog("要导入互斥规则吗？", content, choices, null);
}

//预设码导入统一入口：先检测本机数据，没有就直接继续，命中就先弹选项，用户选完再继续
function runPresetLocalGuard(actorKey, actorName, onContinue){
    whenPresetLocalDataReady(function(){
        var data = collectPresetLocalData(actorKey);
        if(!data.any){
            onContinue();
            return;
        }
        showPresetLocalChoiceDialog(actorKey, actorName || actorKey, data, onContinue);
    });
}

//导入预设码：解析 → 找到对应立绘 → 检测本机数据 → 切换（如需要）→ 应用图层勾选
function importPresetFromDecideView(){
    var input = document.getElementById("input_decidePreset");
    var raw = input ? input.value : "";
    var parsed = parsePresetCode(raw);
    if(!parsed){
        tip("预设码格式不正确", 3000, "#ff6b6b");
        return;
    }
    var actor = decideViewActorByKey[parsed.actorKey];
    if(!actor){
        tip("找不到预设对应的人物（" + parsed.actorKey + "）", 3000, "#ff6b6b");
        return;
    }
    //只有对口型模式导入时舍弃嘴部：嘴由音频驱动，不能被预设覆盖
    var skipMouth = (nowMode === "lip");
    var applyPreset = function(){
        if(input){ input.value = ""; }
        //外部立绘：素材要用户自己导入，先把立绘打开再套用勾选
        if(externalSpriteConfigs[parsed.actorKey]){
            if(nowActorKey === parsed.actorKey && allRowLists.length > 0){
                applyPresetPicks(parsed.picks, false, skipMouth);
                hideDecideView();
                showCurrentActorIntro();
                tip("已导入预设");
                return;
            }
            openExternalSpriteFromDecide(parsed.actorKey, function(){
                applyPresetPicks(parsed.picks, false, skipMouth);
                tip("已导入预设");
            });
            return;
        }
        //同一个立绘：直接套用勾选即可，不用重新加载脚本；导入同样展示介绍界面
        if(nowActorKey === parsed.actorKey && allRowLists.length > 0){
            applyPresetPicks(parsed.picks, false, skipMouth);
            hideDecideView();
            showCurrentActorIntro();
            tip("已导入预设");
            return;
        }
        //不同立绘：等新立绘的 js 加载完、列表建好后再套用，介绍界面截图预设应用后的样式
        switchActor(actor.name, actor.jsPath, parsed.actorKey, function(){
            applyPresetPicks(parsed.picks, false, skipMouth);
            tip("已导入预设");
        });
    };
    var confirmThenApply = function(){
        //切换到别的立绘会重置区间，已经裁切出多个区间时先让用户确认
        if(nowActorKey !== parsed.actorKey && typeof lipState !== "undefined" && lipState.regions && lipState.regions.length > 1){
            showConfirmView("导入预设",
                "导入会切换到「" + actor.name + "」并重置已有区间（当前 " + lipState.regions.length + " 个）。\n确定要导入吗？",
                applyPreset);
            return;
        }
        applyPreset();
    };
    //解析成功、人物也找到之后，applyPreset 执行之前先查本机数据~
    runPresetLocalGuard(parsed.actorKey, actor.name, confirmThenApply);
}

//真正执行切换：加载新立绘的 js，并清掉旧片段的绘制状态
//加载完统一用全屏介绍界面展示这个立绘；onLoaded 里的预设码应用会在截图之前执行
function switchActor(name,jsPath,actorKey,onLoaded){
    // 预览页里切换立绘统一显示预览加载文案，主界面切换则显示切换立绘文案~
    var isLoadingPreview = (typeof zsePreviewMode !== "undefined" && zsePreviewMode);
    showLoading(isLoadingPreview ? "正在加载预览…" : "正在切换立绘…");
    hideDecideView();
    clearAllLists();
    nowActorKey = actorKey || ""; //记录人物 id，导出预设码时使用
    // 清空片段列表/时间轴色块/选中状态，避免新立绘上残留旧片段的图层和嘴部
    if (typeof lipResetRegions === "function") { lipResetRegions(); }
    setTimeout(() => {
        tip(name + "切换成功");
        resetActorLayerTransform();
        console.log("重置人物位置");
    }, 500);
    var actorInfo = decideViewActorByKey[actorKey] || {};
    //先清掉上一个人物的说明和画师名，确保读到的是这次加载的 js 里的内容
    window.readMe = "";
    window.painter = "";
    //介绍界面关闭后要补的提示（只有个别立绘的 js 里声明了 introNotice）
    window.introNotice = "";
    //人物 js 自带 showDialog("提示", readMe)，这里先拦截，改由全屏介绍界面展示
    actorIntroSuppressDialog = true;
    // 创建script元素并设置js路径
    let script = document.createElement("script");
    script.src = jsPath;
    //立绘 js 执行完（素材列表已建好）再通知调用方，导入预设需要等这一刻
    script.onload = function(){
        actorIntroSuppressDialog = false;
        //内置立绘的本机调整：脚本建好列表后按本机保存的顺序/名称套用（只改当前页面，不动 js 文件）~
        if(typeof window.zseApplyLocalSpriteAdjust === "function"){
            window.zseApplyLocalSpriteAdjust(actorKey);
        }
        //互斥逻辑：本机保存过用户规则就替换 actorHooks，没有就用立绘脚本自带的规则~
        if(typeof window.zseApplyMutexRule === "function"){
            window.zseApplyMutexRule(actorKey);
        }
        //预览页只负责试看：直接回调让调整页套草稿，不弹介绍界面~
        if (isLoadingPreview) {
            actorIntroSuppressDialog = false;
            if (typeof onLoaded === "function") { onLoaded(); }
            hideLoading();
            return;
        }
        //人物 js 里的画师名是权威值，载入后同步到分组数据，保证按画师排列时一致
        if(typeof painter === "string" && painter && actorInfo.painter !== painter){
            actorInfo.painter = painter;
            if(decideViewSortMode === "painter"){ renderDecideViewItemList(); }
        }
        hideLoading();
        //说明文本和画师名来自人物 js 里定义的 readMe / painter
        showActorIntro({
            name: name,
            painter: (typeof painter === "string") ? painter : "",
            hint: (typeof readMe === "string") ? readMe : ""
        });
        //先执行调用方的回调（导入预设会在这里套用图层勾选）
        if(typeof onLoaded === "function"){ onLoaded(); }
        //等这一轮渲染画完再截取：预设码导入时截到的就是应用后的样式
        waitRenderFirstFrame(function(){
            updateActorIntroSprite(actorInfo.icon);
        }, 1500);
    };
    script.onerror = function(){
        //立绘脚本加载失败时收起拦截，避免影响后续操作
        actorIntroSuppressDialog = false;
        hideLoading();
    };
    // 将script元素添加到body中以加载js文件
    document.body.appendChild(script);
    button_nowActor.innerHTML = (window.lipT ? lipT("当前立绘:") : "当前立绘:") + name;
}

// 设置页「恢复全部立绘至默认值」后悄悄重载当前立绘：
// 不弹介绍界面、不隐藏选择页、不重置对口型区间，只按清空后的默认结构重建列表并重新生效内置互斥规则~
// onDone(true/false)：没有正在显示的立绘时也算完成，不用刷新~
function reloadCurrentActorQuietly(onDone){
    var done = (typeof onDone === "function") ? onDone : function(){ };
    var actorKey = (typeof nowActorKey === "string") ? nowActorKey : "";
    if(!actorKey || typeof allRowLists === "undefined" || !allRowLists || !allRowLists.length){
        done(true);
        return;
    }
    var cfg = externalSpriteConfigs[actorKey];
    if(cfg){
        var startWithRecord = function(record){
            if(!record || !record.layers || record.layers.length === 0){ done(false); return; }
            externalSpriteModels[actorKey] = record;
            // 外部 / 自定义立绘走原来的加载入口（自定义立绘还要靠它把图层记录递给结构脚本），
            // 传 quiet 选项跳过 loading、介绍界面和记录重复保存~
            if(typeof window.openExternalSpriteWithLayers === "function"){
                window.openExternalSpriteWithLayers(cfg, record, function(ok){
                    done(ok !== false);
                }, { quiet: true, keepRegions: true });
            }
            else{
                done(false);
            }
        };
        var cached = externalSpriteModels[actorKey];
        if(cached && cached.layers && cached.layers.length){
            startWithRecord(cached);
        }
        else{
            loadExternalSpriteModel(actorKey, function(model){ startWithRecord(model); });
        }
        return;
    }
    var info = decideViewActorByKey[actorKey];
    if(!info || !info.jsPath){ done(false); return; }
    // 内置立绘重新跑一遍它自己的脚本，把分组和图层恢复成刚加载时的样子；
    // 先压下脚本里的 showDialog("提示", readMe)，避免刷新时再弹一次介绍~
    actorIntroSuppressDialog = true;
    clearAllLists();
    var script = document.createElement("script");
    script.src = info.jsPath;
    script.onload = function(){
        actorIntroSuppressDialog = false;
        try{
            if(typeof window.zseApplyLocalSpriteAdjust === "function"){
                window.zseApplyLocalSpriteAdjust(actorKey);
            }
            if(typeof window.zseApplyMutexRule === "function"){
                window.zseApplyMutexRule(actorKey);
            }
            if(typeof syncAllRowListStyles === "function"){ syncAllRowListStyles(); }
            if(typeof render === "function"){ render(); }
            done(true);
        }
        catch(e){
            console.error(e);
            done(false);
        }
    };
    script.onerror = function(){
        actorIntroSuppressDialog = false;
        done(false);
    };
    document.body.appendChild(script);
}
window.zseReloadCurrentActorQuietly = reloadCurrentActorQuietly;

//按当前已加载的人物打开介绍界面：同一个立绘导入预设时用，截图同样等预设画完
function showCurrentActorIntro(){
    var actorInfo = decideViewActorByKey[nowActorKey] || {};
    showActorIntro({
        name: actorInfo.name || nowActor,
        painter: (typeof painter === "string") ? painter : "",
        hint: (typeof readMe === "string") ? readMe : ""
    });
    waitRenderFirstFrame(function(){
        updateActorIntroSprite(actorInfo.icon);
    }, 1500);
}

// ============================================================
// 立绘介绍界面
// 选中立绘后整屏展示：人物名、画师、立绘、半透明背景大图、提示文本，
// 取代人物 js 里原来的“提示”弹窗；点确认按钮后整屏渐隐消失。
// ============================================================
var actorIntroHideTimer = 0;
var actorIntroSpriteFallbackTimer = 0; //立绘动画最终态的兜底定时器

//把人物自带的说明拆成副标题和正文：首行是素材名，紧跟的一整行等号当作分隔线
function splitActorReadMe(text){
    var lines = String(text || "").replace(/\r\n/g, "\n").split("\n");
    var subtitle = (lines[0] || "").trim();
    var start = 1;
    if(/^[=\-]{4,}$/.test((lines[1] || "").trim())){ start = 2; }
    return { subtitle: subtitle, body: lines.slice(start).join("\n").trim() };
}

//把画布转成介绍界面用的图片地址：优先 WebP，体积小、编码解码都比 PNG 快，立绘能更快显示
function canvasToPreviewURL(srcCanvas){
    var url = "";
    try{ url = srcCanvas.toDataURL("image/webp", 0.92); }catch(e){ url = ""; }
    //不支持 WebP 的旧内核会退回 PNG
    if(!url || url.indexOf("data:image/webp") !== 0){
        url = srcCanvas.toDataURL("image/png");
    }
    return url;
}

//判断画布是否还是空的：渲染没画完时截出来会是全透明，直接显示就是“立绘不显示”
function actorPreviewLooksBlank(){
    if(typeof canvas === "undefined" || !canvas || !canvas.width || !canvas.height){ return true; }
    try{
        var tmp = document.createElement("canvas");
        tmp.width = 64;
        tmp.height = 64;
        var ctx64 = tmp.getContext("2d");
        ctx64.drawImage(canvas, 0, 0, 64, 64);
        var data = ctx64.getImageData(0, 0, 64, 64).data;
        for(var i = 3; i < data.length; i += 4){
            if(data[i] > 8){ return false; }
        }
        return true;
    }
    catch(e){ return false; }
}

//截取并放进介绍界面：画布还没画完时等一小会再截，避免截到全透明的空图
function updateActorIntroSprite(fallbackIcon){
    var tries = 0;
    function attempt(){
        if(actorPreviewLooksBlank() && tries < 4){
            tries++;
            setTimeout(attempt, 300);
            return;
        }
        setActorIntroSprite(captureActorPreview() || fallbackIcon || "");
    }
    attempt();
}

//截取当前立绘：超大画布先等比缩小，界面显示够用，也能减少编码耗时和内存占用
function captureActorPreview(){
    if(typeof canvas === "undefined" || !canvas || !canvas.width || !canvas.height){ return ""; }
    try{
        //介绍界面里立绘高度约 500px，缩到 900px 高在高分屏下也够清晰
        var maxHeight = 900;
        if(canvas.height <= maxHeight){ return canvasToPreviewURL(canvas); }
        var scale = maxHeight / canvas.height;
        var tmp = document.createElement("canvas");
        tmp.width = Math.round(canvas.width * scale);
        tmp.height = Math.round(canvas.height * scale);
        tmp.getContext("2d").drawImage(canvas, 0, 0, tmp.width, tmp.height);
        return canvasToPreviewURL(tmp);
    }
    catch(e){
        console.error(e);
        return "";
    }
}

//打开介绍界面：先铺背景和文字，立绘等首帧画完后再补上
function showActorIntro(actor){
    var view = document.getElementById("actorIntro");
    if(!view){ return; }
    if(actorIntroHideTimer){ clearTimeout(actorIntroHideTimer); actorIntroHideTimer = 0; }
    if(actorIntroSpriteFallbackTimer){ clearTimeout(actorIntroSpriteFallbackTimer); actorIntroSpriteFallbackTimer = 0; }
    //清掉上一次的状态，保证连续打开时入场动画重新播放
    view.classList.remove("isVisible", "isLeaving", "hasSprite");
    var sprite = document.getElementById("actorIntro_sprite");
    var bigSprite = document.getElementById("actorIntro_bigSprite");
    if(sprite){ sprite.removeAttribute("src"); resetActorIntroSpriteStyle(sprite); }
    if(bigSprite){ bigSprite.removeAttribute("src"); resetActorIntroSpriteStyle(bigSprite); }
    document.getElementById("actorIntro_name").textContent = actor.name || "";
    document.getElementById("actorIntro_painter").textContent = actor.painter ? ("画师：" + actor.painter) : "";
    var parts = splitActorReadMe(actor.hint || "");
    document.getElementById("actorIntro_subTitle").textContent = parts.subtitle;
    var hint = document.getElementById("actorIntro_hint");
    hint.textContent = parts.body || "暂无提示";
    hint.scrollTop = 0;
    view.style.display = "block";
    //强制重排，避免连续打开时浏览器合并动画、看不到入场过程
    void view.offsetWidth;
    view.classList.add("isVisible");
}

//清掉立绘上兜底用的内联样式，让下一次打开时 CSS 入场动画能正常重新播放
function resetActorIntroSpriteStyle(el){
    if(!el){ return; }
    el.style.animation = "";
    el.style.opacity = "";
    el.style.transform = "";
}

//把截取到的立绘放进介绍界面：主立绘和背景大图同源，背景图靠 CSS 降低透明度
function setActorIntroSprite(src){
    var view = document.getElementById("actorIntro");
    if(!view || !src){ return; }
    var sprite = document.getElementById("actorIntro_sprite");
    var bigSprite = document.getElementById("actorIntro_bigSprite");
    if(sprite){ sprite.src = src; }
    if(bigSprite){ bigSprite.src = src; }
    view.classList.add("hasSprite");
    //兜底：窗口被遮挡、动画被中断等情况下 CSS 动画可能停在 0 帧，立绘会一直透明；
    //动画本应结束时显式取消动画并补上最终状态，保证立绘一定能看到
    if(actorIntroSpriteFallbackTimer){ clearTimeout(actorIntroSpriteFallbackTimer); }
    actorIntroSpriteFallbackTimer = setTimeout(function(){
        actorIntroSpriteFallbackTimer = 0;
        if(!view.classList.contains("hasSprite")){ return; }
        if(sprite){
            sprite.style.animation = "none";
            sprite.style.opacity = "1";
            sprite.style.transform = "translateX(0)";
        }
        if(bigSprite){
            bigSprite.style.animation = "none";
            bigSprite.style.opacity = "0.16";
            bigSprite.style.transform = "translateX(0)";
        }
    }, 800);
}

//点确认：整屏渐隐后收起，并释放截图占用的内存
function hideActorIntro(){
    var view = document.getElementById("actorIntro");
    if(!view || view.style.display === "none" || view.classList.contains("isLeaving")){ return; }
    view.classList.add("isLeaving");
    if(actorIntroSpriteFallbackTimer){ clearTimeout(actorIntroSpriteFallbackTimer); actorIntroSpriteFallbackTimer = 0; }
    if(actorIntroHideTimer){ clearTimeout(actorIntroHideTimer); }
    actorIntroHideTimer = setTimeout(function(){
        actorIntroHideTimer = 0;
        view.style.display = "none";
        view.classList.remove("isVisible", "isLeaving", "hasSprite");
        var sprite = document.getElementById("actorIntro_sprite");
        var bigSprite = document.getElementById("actorIntro_bigSprite");
        if(sprite){ sprite.removeAttribute("src"); resetActorIntroSpriteStyle(sprite); }
        if(bigSprite){ bigSprite.removeAttribute("src"); resetActorIntroSpriteStyle(bigSprite); }
        //个别立绘（JJ式那两位）希望在介绍界面结束后再补一句提示，复用通用弹窗
        var notice = window.introNotice;
        if(typeof notice === "string" && notice){ showDialog("提示", notice); }
    }, 480);
}
