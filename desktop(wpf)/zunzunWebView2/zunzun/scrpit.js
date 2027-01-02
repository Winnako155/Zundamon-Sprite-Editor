//2026/12/12: 这个js写的非常乱！！！！！！！这里的bqb:是表情包的拼音。然后那个什么下面的一堆狮山你别管反正能跑。

const nowBuild = "v1.7.1"; //当前版本（与 manifest.json 中的版本名称保持一致）
const OWNER = 'Winnako155'; //仓库所有者
const REPO = 'Zundamon-Sprite-Editor'; //仓库名称

var nowActor = ""; //当前选中的立绘
var nowActorKey = ""; //当前立绘的预设 id（与 res/js 文件名对应，用于预设码导入/导出）
var nowMode = "sprite"; //当前模式：sprite/actor
// 预览页 iframe 专用标记：index.html#zsePreview=1 时只渲染立绘编辑区，不跑启动流程~
var zsePreviewMode = String(location.hash || "").indexOf("zsePreview=1") >= 0;


document.getElementById("nowBuildText").innerHTML = nowBuild;
console.log(nowBuild);
document.getElementById("bqbView").style.display ="none";
document.getElementById("lipView").style.display ="none"; //朗读对口型设置区默认隐藏
let canvas = document.getElementById("canvas");
let bqbCanvas = document.getElementById("bqbCanvas");
let img_canvasResult = document.getElementById("img_canvasResult");
let dragOverlay = document.getElementById("dragOverlay");
//电脑端 WebView2 套壳才有“拖出 PNG / 复制到剪贴板”，手机端（HBuilderX）保持原样
var isWebView2Desktop = !!(window.chrome && window.chrome.webview);
if(isWebView2Desktop){
    document.body.classList.add("webview2");
    img_canvasResult.setAttribute("draggable", "true");
}
let button_nowActor = document.getElementById("button_nowActor");
//表情包模式：文本图层可用的系统字体（不内置字体文件，直接用系统已装字体渲染）
//family 末尾带上通用字族兜底，个别系统缺字时仍能正常显示
var bqbTextFonts = [
    { key: "heiti", name: "系统黑体", family: "'Microsoft YaHei', '微软雅黑', 'Segoe UI', sans-serif" },
    { key: "songti", name: "系统宋体", family: "'SimSun', '宋体', serif" },
    { key: "kaiti", name: "系统楷体", family: "'KaiTi', '楷体', serif" },
    { key: "fangsong", name: "系统仿宋", family: "'FangSong', '仿宋', serif" }
];
var textLayerNameSeed = 0; //文本图层名字的自增序号（文本1、文本2……）
var canvasSizeX = 1082;
var canvasSizeY = 1650;
var bqbCanvasSize = 512; //表情包画板的边长（预览和导出都用这个尺寸）
//表情包模式：多图层（数组按“从下到上”的绘制顺序存放，图层1固定为人物立绘，不可删除）
var bqbLayers = [];
var selectedLayerId = null;
var layerIdSeed = 0; //图片图层的 id 自增
var layerNameSeed = 1; //图片图层的名字自增（图层1 已被人物占用）
var layerPositionLimit = 2048; //图层位置上限(不限制在画布内，可随意拖出画面)
let ctx = canvas.getContext("2d");
let ctx_bqb = bqbCanvas.getContext("2d");
var allRowLists = [];
hideDialogView();
if (zsePreviewMode) {
    var previewStartView = document.getElementById("theStartView");
    if (previewStartView) { previewStartView.style.display = "none"; }
}



//图片预加载函数 ，传入一个素材项，异步把它的图片加载好，然后返回加载完成的Image对象
function preloadItem(target){ 
    return new Promise(resolve => {
        var img = new Image();
        img.crossOrigin = "anonymous";
        img.src = target.img;
        img.onload = function() { resolve(img); };
    });
}
var renderGeneration = 0; //当前渲染代号
var latestRenderDoneGen = 0; //最近一次真正画完的渲染代号
var renderWaitCallbacks = []; //等待首帧画完的回调（选立绘后的介绍界面用）
//等待当前立绘的首帧画完：已经画完就立即回调，否则等最新一轮渲染结束后再回调
function waitRenderFirstFrame(callback, timeout){
    var called = false;
    function done(){
        if(called){ return; }
        called = true;
        callback();
    }
    //最新一轮渲染已经画完，直接回调
    if(latestRenderDoneGen === renderGeneration){
        done();
        return;
    }
    renderWaitCallbacks.push(done);
    //素材缺失等异常情况下渲染可能一直不结束，超时后兜底回调
    setTimeout(function(){
        var index = renderWaitCallbacks.indexOf(done);
        if(index >= 0){ renderWaitCallbacks.splice(index, 1); }
        done();
    }, timeout || 2500);
}
async function render(){
    canvas.width = canvasSizeX;
    canvas.height = canvasSizeY;
    const myGen = ++renderGeneration; //当前渲染代号
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let targets = [];
    for(let i of [...allRowLists].reverse()){
        for(let j of i.items){
            if(j.isSelected){
                targets.push(j);
            }
        }
    }
    let imgs = await Promise.all(targets.map(preloadItem));
    // 期间若有更新的 render 启动，本次为过期调用，丢弃绘制，避免用旧 targets 覆盖最新画面
    if(myGen !== renderGeneration) return;
    for(let k = 0; k < targets.length; k++){
        let t = targets[k];
        // 元素透明度：没有设置过 opacity 的老素材按完全不透明画~
        var alpha = (typeof t.opacity === "number" && isFinite(t.opacity)) ? Math.max(0, Math.min(1, t.opacity)) : 1;
        // 旋转和水平翻转都围绕元素中心，没有设置过的老素材按原样画~
        var rot = (typeof t.rotation === "number" && isFinite(t.rotation)) ? t.rotation : 0;
        var flipX = !!t.flipX;
        ctx.save();
        ctx.globalAlpha = alpha;
        if (rot || flipX) {
            var cx = t.x + t.width / 2;
            var cy = t.y + t.height / 2;
            ctx.translate(cx, cy);
            if (rot) { ctx.rotate(rot * Math.PI / 180); }
            if (flipX) { ctx.scale(-1, 1); }
            ctx.drawImage(imgs[k], -t.width / 2, -t.height / 2, t.width, t.height);
        } else {
            ctx.drawImage(imgs[k], t.x, t.y, t.width, t.height);
        }
        ctx.restore();
    }
    ctx.globalAlpha = 1;
    latestRenderDoneGen = myGen;
    //通知等待首帧的界面（例如选立绘后的介绍界面需要截取当前画面）
    if(renderWaitCallbacks.length){
        var waiters = renderWaitCallbacks.splice(0);
        for(var w = 0; w < waiters.length; w++){ waiters[w](); }
    }
    if(nowMode == "sprite"){
        //如果是完整立绘模式，直接绘制到预览图片
        img_canvasResult.src = canvas.toDataURL("image/png");
    }
    else if(nowMode == "bqb"){
        //如果是人物模式，绘制到 bqb 画板
        refreshActorLayerThumb(); //主画布变了，顺手刷新人物图层的缩略图
        drawBqbResult();
    }
    else if(nowMode == "lip"){
        //朗读对口型模式用独立画布预览，这里只通知它立绘/选中项变了
        lipOnSpriteChanged();
    }
}
//把背景色和各个图层画到指定画板上
//withText=false 时不画文本图层：导出、复制、拖出都走这条分支，保证成品图里不出现文字
function drawBqbScene(targetCtx, targetCanvas, withText){
    targetCanvas.width = bqbCanvasSize;
    targetCanvas.height = bqbCanvasSize;
    targetCtx.clearRect(0, 0, bqbCanvasSize, bqbCanvasSize);
    targetCtx.fillStyle = document.getElementById("backgroundColorWell").value;
    targetCtx.fillRect(0, 0, bqbCanvasSize, bqbCanvasSize);
    // 按数组顺序(从下到上)逐个绘制图层，位置统一用 bqb 画布坐标，无翻转轴
    for(const layer of bqbLayers){
        if(!withText && layer.type == "text"){ continue; }
        drawBqbLayer(layer, targetCtx);
    }
}
//把主画布内容合成到 bqb 画板并刷新预览（这里，我用、了同步执行，拖拽时、直接调，用这样就能。，避免延迟、）
function drawBqbResult(){
    drawBqbScene(ctx_bqb, bqbCanvas, true);
    // 色板 input[type=color] 返回的是 hex 格式(如 #ffffff)，而非 rgb，所以需要用兼容判断
    var bgColor = document.getElementById("backgroundColorWell").value;
    var isWhite = (bgColor === "#ffffff" || bgColor === "#FFFFFF" || bgColor === "rgb(255, 255, 255)" || bgColor === "white");
    if(isWhite && nowMode == "bqb"){
        img_canvasResult.style.border = "1px solid #949494ff";
    }
    else{
        img_canvasResult.style.border = "none";
    }
    img_canvasResult.src = bqbCanvas.toDataURL("image/png");
}
//导出专用的画板：只画背景和图片图层，文本图层不参与（预览仍由 bqbCanvas 显示）
function getBqbExportCanvas(){
    var exportCanvas = document.createElement("canvas");
    drawBqbScene(exportCanvas.getContext("2d"), exportCanvas, false);
    return exportCanvas;
}





//↓一些辅助函数
//获取项状态 返回的是这个项的选中状态
function getItemStateByID(id){
    for(let i of allRowLists){
        for(let j of i.items){
            if(j.id == id){
                return j.isSelected;
            }
        }
    }
    return false;
}
//获取列表选中项 返回的是这个列表的选中项
function getListSelectStateByID(title){
    for(let i of allRowLists){
        if(i.id == title){
            for(let j of i.items){
                if(j.isSelected){
                    return j;
                }
            }
        }
    }
    return null;
}
function selectItemByID(id,isSelect=true){
    for(let i of allRowLists){
        for(let j of i.items){
            if(j.id == id){
                j.isSelected = isSelect;
                j.style.setProperty("background-color", isSelect ? "var(--color-primary)" : "");
                j.style.color = isSelect ? "#fff" : "";
                render();
            }
        }
    }
}
//切换列表状态 可以显示/隐藏列表
//注意::::::::::::::::夜路塞牙我要吃了你 这个tempState 是为了在隐藏列表时，保存当前选中的项，避免重复 hide 把之前存的冲掉
function changeTheRowListState(title,causeTarget,isShow=true){
    for(let i of allRowLists){
        if(i.id == title){
            if(causeTarget){
                i.theTitle.innerText = isShow ? i.theTitle.innerText.replace("（"+causeTarget+"后使用）","") : i.theTitle.innerText.replace("（"+causeTarget+"后使用）","")+"（"+causeTarget+"后使用）";
            }
            else{
                // causeTarget 留空时，标题跟随 isShow 显隐
                i.theTitle.style.display = isShow ? "" : "none";
            }
            if(!isShow){
                // 隐藏：只在当前可见时才存缓存，避免重复 hide 把之前存的冲掉
                if(i.style.display !== "none"){
                    i._tempState = [];
                    for(let j of i.items){
                        if(j.isSelected == true){
                            i._tempState.push(j);
                        }
                        j.isSelected = false;
                    }
                }
                i.style.display = "none";
            }
            else{
                // 显示：只恢复当前列表 _tempState 里存的项
                i.style.display = "flex";
                if(i._tempState){
                    for(let j of i._tempState){
                        j.isSelected = true;
                    }
                    i._tempState = [];
                }
            }
        }
    }
}
//清空列表状态 可以清空列表的所有项
function clearTheRowListState(title){
    for(let i of allRowLists){
        if(i.id == title){
            for(let j of i.items){
                j.isSelected = false;
                j.style.backgroundColor = "";
                j.style.color = "";
            }
        }
    }
}
//↑一些辅助函数


//判断是否可以使用
//各立绘的选中判断逻辑已解耦到 res/js 下各自的立绘 js 里
//立绘 js 通过 actorHooks[nowActor] = function(clickItem){ ... } 注册自己的逻辑
//没有注册的立绘（没有特殊判断逻辑）点选时不做任何处理
var actorHooks = {};
//立绘编辑模式设置：是否启用各立绘的 actorHooks 判断（自动适配人物图层），默认开启
//关闭后点选素材不再执行这些判断，并且所有素材列表都强制可多选
var actorHooksEnabled = true;
function isAbleToUse(clickItem){
    if(!actorHooksEnabled){ return; } //关闭自动适配后跳过立绘自己的判断逻辑
    var hook = actorHooks[nowActor];
    if(typeof hook === "function"){
        hook(clickItem);
    }
}
//设置“自动适配人物图层”开关：同步复选框与所有列表的多选状态
function setActorHooksEnabled(enabled){
    actorHooksEnabled = !!enabled;
    var checkbox = document.getElementById("input_actorHook");
    if(checkbox){ checkbox.checked = actorHooksEnabled; }
    //同步开关配色（用类名控制，避免部分 WebView 对 :checked 样式响应不及时）
    var switchBox = document.getElementById("actorHookSwitchBox");
    if(switchBox){ switchBox.classList.toggle("isOn", actorHooksEnabled); }
    refreshRowListMultiSelect();
    //关闭自动适配后，把之前被立绘逻辑隐藏的集合全部重新显示出来
    if(!actorHooksEnabled){ showAllRowListsByActorHook(); }
    //对口型模式下自动眨眼的多眼睛分组互斥方案跟着开关走，刷新一下置灰状态和绘制计划~
    if (typeof nowMode !== "undefined" && nowMode === "lip" && typeof lipRefreshStatic === "function") {
        try { lipRefreshStatic(); } catch (e) { console.error(e); }
    }
}
//开关右侧的圆形问号：说明这个设置的作用（复用通用提示框）
function showActorHookHelp(){
    showDialog("自动适配人物图层",
        "开启时，点选素材会自动按当前人物的设定做适配，例如切换姿势对应的表情组、处理互斥图层等。\n"
        + "关闭后不再自动适配，并且所有素材列表都会变成可多选，方便自由组合图层。");
}



// ============================================================
// 立绘预设码：导入 / 导出
// ------------------------------------------------------------
// 格式：人物id|列表序号.素材序号,列表序号.素材序号
//   例：zun2.3|2.2,4.1,9.4,12.1
//   · | 前是人物 id（res/js 文件名），| 后是各个图层
//   · 列表序号 = allRowLists 里的顺序（从 1 开始，即素材面板里的分组顺序）
//   · 素材序号 = 该列表里的素材顺序（从 1 开始）
//   · 多选列表可以重复写同一个列表序号
// 嘴部图层也正常记录；只有在对口型模式导入时才丢弃嘴部的值（嘴由音频驱动占用）。
// ============================================================

//判断一个 rowList 是不是嘴部列表（与 lipSync.js 的命名规则保持一致）
function presetIsMouthList(list){
    if(!list || !list.id){ return false; }
    var id = String(list.id);
    return id.indexOf("嘴巴") === 0 || id === "嘴" || id === "口";
}
//把预设码拼出来：actorKey + 图层索引
function buildPresetCode(actorKey, picks){
    var tokens = [];
    for(var i = 0; i < picks.length; i++){
        tokens.push(picks[i].list + "." + picks[i].item);
    }
    return String(actorKey || "") + "|" + tokens.join(",");
}
//读取当前勾选生成图层索引（包含嘴部）
function presetPicksFromSelection(){
    var picks = [];
    for(var li = 0; li < allRowLists.length; li++){
        var list = allRowLists[li];
        if(!list || !list.items){ continue; }
        for(var ii = 0; ii < list.items.length; ii++){
            if(list.items[ii].isSelected){
                picks.push({ list: li + 1, item: ii + 1 });
            }
        }
    }
    return picks;
}
//只读取当前嘴部勾选（片段预设码里单独记录嘴部，导入时再决定是否使用）
function presetMouthPicksFromSelection(){
    var picks = [];
    for(var li = 0; li < allRowLists.length; li++){
        var list = allRowLists[li];
        if(!list || !list.items || !presetIsMouthList(list)){ continue; }
        for(var ii = 0; ii < list.items.length; ii++){
            if(list.items[ii].isSelected){
                picks.push({ list: li + 1, item: ii + 1 });
            }
        }
    }
    return picks;
}
//把一组图片路径反查成图层索引（对口型的片段快照只有图片，没有列表信息）
//skipMouth=true 时跳过嘴部列表（片段快照里本来就没有嘴部图片）
function presetPicksFromImages(imgs, skipMouth){
    var remain = {};
    for(var i = 0; i < imgs.length; i++){
        var src = imgs[i];
        if(!src){ continue; }
        remain[src] = (remain[src] || 0) + 1;
    }
    var picks = [];
    for(var li = 0; li < allRowLists.length; li++){
        var list = allRowLists[li];
        if(!list || !list.items){ continue; }
        if(skipMouth && presetIsMouthList(list)){ continue; }
        for(var ii = 0; ii < list.items.length; ii++){
            var item = list.items[ii];
            if(item.img && remain[item.img]){
                remain[item.img]--;
                picks.push({ list: li + 1, item: ii + 1 });
            }
        }
    }
    return picks;
}
//导出当前立绘的预设码（没有选人物时返回空字符串）
function buildCurrentPresetCode(){
    if(!nowActorKey){ return ""; }
    return buildPresetCode(nowActorKey, presetPicksFromSelection());
}
//解析预设码：格式不对返回 null；只做语法校验，不检查立绘和图层是否存在
function parsePresetCode(raw){
    var text = String(raw == null ? "" : raw).trim();
    if(!text){ return null; }
    //宽容处理中文逗号/分号，方便手机输入法
    text = text.replace(/[，、；;]/g, ",");
    var bar = text.indexOf("|");
    if(bar <= 0){ return null; }
    var actorKey = text.slice(0, bar).trim();
    if(!/^[A-Za-z0-9._-]+$/.test(actorKey)){ return null; }
    var body = text.slice(bar + 1).trim();
    var picks = [];
    if(body){
        var tokens = body.split(/[\s,]+/);
        for(var i = 0; i < tokens.length; i++){
            var token = tokens[i];
            if(!token){ continue; }
            //列表和素材之间用 . 或 : 都行
            var m = /^(\d+)\s*[.:]\s*(\d+)$/.exec(token);
            if(!m){ return null; }
            var listNo = Number(m[1]);
            var itemNo = Number(m[2]);
            if(listNo < 1 || itemNo < 1){ return null; }
            picks.push({ list: listNo, item: itemNo });
        }
    }
    return { actorKey: actorKey, picks: picks };
}
//按 isSelected 把所有素材项的视觉状态重新刷一遍
//（changeTheRowListState 只改数据不画样式，导入后需要统一同步一次）
function syncAllRowListStyles(){
    for(var li = 0; li < allRowLists.length; li++){
        var list = allRowLists[li];
        if(!list || !list.items){ continue; }
        for(var ii = 0; ii < list.items.length; ii++){
            var item = list.items[ii];
            if(item.isSelected){
                item.style.setProperty("background-color", "var(--color-primary)");
                item.style.color = "#fff";
            }
            else{
                item.style.backgroundColor = "";
                item.style.color = "";
            }
        }
    }
}
//把预设码里的勾选应用到素材面板
//skipRender=true 时由调用方自己刷新；skipMouth=true 时保留嘴部勾选不变（对口型模式导入用）
function applyPresetPicks(picks, skipRender, skipMouth){
    //先清空要覆盖的列表勾选和隐藏缓存（嘴部是否清空由 skipMouth 决定）
    for(var li = 0; li < allRowLists.length; li++){
        var list = allRowLists[li];
        if(!list || !list.items){ continue; }
        if(skipMouth && presetIsMouthList(list)){ continue; }
        list._tempState = []; //丢弃隐藏列表里的旧勾选，避免重新显示时覆盖导入结果
        for(var ii = 0; ii < list.items.length; ii++){
            list.items[ii].isSelected = false;
            list.items[ii].style.backgroundColor = "";
            list.items[ii].style.color = "";
        }
    }
    //再按预设勾选；隐藏中的列表把勾选存进 _tempState，等联动逻辑显示时恢复
    var applied = 0;
    for(var p = 0; p < picks.length; p++){
        var targetList = allRowLists[picks[p].list - 1];
        if(!targetList || !targetList.items){ continue; }
        if(skipMouth && presetIsMouthList(targetList)){ continue; }
        var targetItem = targetList.items[picks[p].item - 1];
        if(!targetItem){ continue; }
        targetItem.isSelected = true;
        applied++;
        if(targetList.style.display === "none"){
            if(!targetList._tempState){ targetList._tempState = []; }
            targetList._tempState.push(targetItem);
        }
    }
    //跑一次立绘自己的联动逻辑（如姿势决定显示哪套表情），让列表显隐与导入结果一致。
    //传入一个中性的“点击项”，避免误触发只看点击列表标题的互斥清空。
    //关闭“自动适配人物图层”后跳过，避免导入预设时又触发起立绘判断
    var hook = actorHooksEnabled ? actorHooks[nowActor] : null;
    if(typeof hook === "function"){
        try{
            hook({ id: "__preset__", addTarget: { theTitle: { innerText: "__preset__" } } });
        }
        catch(e){
            console.error("应用预设时联动逻辑出错", e);
        }
    }
    //联动逻辑只改 isSelected，不会同步颜色，这里统一刷新，导入后立即显示正确选中态
    syncAllRowListStyles();
    if(!skipRender){ render(); }
    return applied;
}
//复制当前立绘预设码（导出弹窗底部的按钮）
function copySpritePresetCode(){
    var code = buildCurrentPresetCode();
    if(!code){
        tip("请先选择立绘", 2000, "#ff6b6b");
        return;
    }
    var ok = copyText(code);
    tip(ok === false ? "复制失败，请手动选中预设码复制" : "预设码已复制", 2000);
}
//导出弹窗：立绘/表情包模式导出命名后的 PNG
function exportSpritePngNamed(){
    var input = document.getElementById("input_exportFileName");
    var name = input ? input.value : "";
    downloadSprite(name);
    lipHideExportView();
}
//导出弹窗的确定按钮：对口型模式走原来的 GIF/MP4，其它模式导出 PNG
function exportDialogOk(){
    if(nowMode === "lip"){
        lipStartExport();
    }
    else{
        exportSpritePngNamed();
    }
}
//通用「导入预设码」弹窗：target = "region" 用于对口型片段，"mutex" 用于互斥规则分享码的导入/导出
//meta 放这次弹窗的上下文（互斥导入：actorKey / actorName / onImported；互斥导出：mode = "export" / code / onClosed）
var presetImportTarget = "region";
var presetImportMeta = null;
function showPresetImportView(target, meta){
    presetImportTarget = target || "region";
    presetImportMeta = meta || null;
    var box = document.getElementById("dialogView_preset");
    var bg = document.getElementById("dialogView_preset_backGround");
    var input = document.getElementById("input_presetCode");
    if(!box || !bg || !input){ return; }
    var isMutex = presetImportTarget === "mutex";
    var isExport = isMutex && !!(presetImportMeta && presetImportMeta.mode === "export");
    var titleEl = document.getElementById("dialogView_preset_title");
    var cancelBtn = box.querySelector(".dialogView_preset_cancel");
    var okBtn = box.querySelector(".dialogView_preset_ok");
    if(titleEl){
        titleEl.textContent = isExport ? "导出互斥规则" : (isMutex ? "导入互斥规则" : "导入预设码");
    }
    if(isExport){
        //导出只读展示分享码，确认按钮变成「复制」，窗口留着方便手动选中~
        input.value = String(presetImportMeta.code || "");
        input.readOnly = true;
        input.placeholder = "";
        if(cancelBtn){ cancelBtn.textContent = "关闭"; }
        if(okBtn){ okBtn.textContent = "复制"; }
    }
    else{
        input.value = "";
        input.readOnly = false;
        input.placeholder = isMutex ? "粘贴互斥规则分享码，ZSEMUTEX1: 开头" : "粘贴预设码，例如 zun2.3|1.2,3.1";
        if(cancelBtn){ cancelBtn.textContent = "取消"; }
        if(okBtn){ okBtn.textContent = "导入"; }
    }
    //标一下当前用途，方便排查 / CSS 也能按它区分~
    box.setAttribute("data-target", presetImportTarget);
    box.style.display = "flex";
    bg.style.display = "block";
    //重播一次弹出动画，连续复用时也能干净地弹出来
    box.style.animation = "none";
    void box.offsetWidth;
    box.style.animation = "showDialog 0.3s forwards ease";
    bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
    setTimeout(function(){ try{ input.focus(); }catch(e){} }, 50);
}
function hidePresetImportView(afterHide){
    var box = document.getElementById("dialogView_preset");
    var bg = document.getElementById("dialogView_preset_backGround");
    if(!box || !bg){ return; }
    box.style.animation = "hideDialog 0.3s forwards ease";
    bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
    setTimeout(function(){
        box.style.display = "none";
        bg.style.display = "none";
        if(typeof afterHide === "function"){ afterHide(); }
    }, 300);
}
//用户主动关弹窗（取消按钮 / 点遮罩）：互斥导出关掉后回到刚才的预设选项，接着决定要不要导入~
function closePresetImportView(){
    var meta = presetImportMeta;
    var isExport = presetImportTarget === "mutex" && meta && meta.mode === "export";
    hidePresetImportView(function(){
        if(isExport && typeof meta.onClosed === "function"){ meta.onClosed(); }
    });
}
//标题旁的问号按当前弹窗用途给对应说明
function presetDialogShowHelp(){
    if(presetImportTarget === "mutex"){
        var isExport = presetImportMeta && presetImportMeta.mode === "export";
        lipShowHelp(isExport ? "exportPreset" : "preset");
        return;
    }
    lipShowHelp("presetRegion");
}
function presetImportOk(){
    var input = document.getElementById("input_presetCode");
    var code = input ? input.value : "";
    if(presetImportTarget === "mutex"){
        var meta = presetImportMeta;
        if(meta && meta.mode === "export"){
            var copied = copyText(meta.code || code);
            tip(copied === false ? "复制失败，请手动选中分享码复制" : "互斥规则分享码已复制", 2200);
            return;
        }
        if(typeof importMutexShareCodeFromDialog === "function"){
            importMutexShareCodeFromDialog(code, meta, function(ok){
                if(!ok){ return; }
                //规则已经保存并生效，等弹窗收起动画播完再接着走预设码导入，免得和确认框的收起定时器打架~
                hidePresetImportView(function(){
                    if(meta && typeof meta.onImported === "function"){ meta.onImported(); }
                });
            });
        }
        return;
    }
    if(presetImportTarget === "region" && typeof lipImportRegionPreset === "function"){
        // lipImportRegionPreset 要等本机数据检测 / 互斥规则弹窗，改成回调式告诉这里成没成功，
        // 成功才收起弹窗，失败留着让用户改码的说~
        lipImportRegionPreset(code, function(ok){
            if(ok){ hidePresetImportView(); }
        });
    }
}



// 检测更新：只有手动点「检测更新」才弹 loading、结果提示或新版本弹窗；
// 启动时的自动检查彻底静默，新版本 / 已是最新 / 请求失败都只记日志，不打扰用户的说~
function checkUpdate(manual){
    // 预览 iframe 只用来试看立绘，完全跳过更新检测，不弹任何更新提示~
    if (typeof zsePreviewMode !== "undefined" && zsePreviewMode) { return; }
    var isManual = !!manual;
    function tr(text){
        return (typeof window.lipT === "function") ? window.lipT(text) : text;
    }
    // 手动检查时用带 GIF 的 loading 窗，别让人以为按钮没反应~
    if (isManual && typeof showLoading === "function") {
        showLoading(tr("检测更新中..."));
    }
    var loadingClosed = false;
    function closeLoading(){
        if (loadingClosed) { return; }
        loadingClosed = true;
        if (isManual && typeof hideLoading === "function") { hideLoading(); }
    }
    checkGitHubVersion(OWNER, REPO, nowBuild).then(function(result){
        console.log(result && result.message);
        closeLoading();
        // 自动检查到这里就够了：结果只留在控制台，弹窗和提示统统不给，免得启动就糊用户一脸~
        if (!isManual) { return; }
        // 拉不到 GitHub 数据：手动检查给个明确提示，别让人干等~
        if (!result || result.isUpToDate === null || result.isUpToDate === undefined) {
            tip(tr("检测更新失败，请检查网络后重试"), 3000, "#ff6b6b");
            return;
        }
        if (result.isUpToDate === false) {
            showDialogUpdate(result);
            return;
        }
        // 已是最新版本：手动检查才提示一下~
        tip(tr(result.latestVersion ? "当前已是最新版本" : "该项目尚未发布任何版本或标签"));
    }).catch(function(err){
        console.error("检测更新出错:", err);
        closeLoading();
        if (isManual) {
            tip(tr("检测更新失败，请检查网络后重试"), 3000, "#ff6b6b");
        }
    });
    setTimeout(function(){
        hideTheStartView();
    }, 1500);
}
function hideTheStartView(){
    document.getElementById("theStartView").style.animation = "hideTheStartView 1s forwards";
    setTimeout(function(){
        document.getElementById("theStartView").style.display = "none";
    }, 1000);
}
//把用户输入的文件名清理成各平台都能保存的名字（去掉非法字符和 .png 后缀）
function sanitizeExportName(raw){
    var name = String(raw == null ? "" : raw).trim();
    name = name.replace(/\.png$/i, ""); //避免用户自己输入 .png 后变成 xxx.png.png
    name = name.replace(/[\\/:*?"<>|]/g, "_").replace(/\s+$/g, "");
    if(!name){ name = "zundamon"; }
    return name.slice(0, 80);
}
//保存成品图：fileName 只传名字，不带扩展名
function downloadSprite(fileName){
    //朗读对口型模式是动态成品，导出入口放在它自己的设置区
    if(nowMode == "lip"){
        tip("朗读模式请在设置区用「透明 GIF / 蓝底 MP4」导出");
        return;
    }
    //名字没传就用当前立绘名；统一清理一遍，避免出现非法文件名
    var baseName = sanitizeExportName(fileName || nowActor);
    // 先判断一下环境
    var hasPlus = typeof plus !== "undefined";
    var hasPlusIO = hasPlus && plus.io;
    var hasGallery = hasPlus && plus.gallery;
    var diag = "环境检测: plus=" + hasPlus + " plus.io=" + !!hasPlusIO + " gallery=" + !!hasGallery;
    console.log(diag);

    //表情包模式导出 bqb 画板（文本图层不参与），立绘模式导出主画布(也是用、上三元，运算符了、口牙)
    var exportCanvas = (nowMode == "bqb") ? getBqbExportCanvas() : canvas;

    // === 普通浏览器环境 ===
    if(!hasPlus){
        var a = document.createElement("a");
        a.href = exportCanvas.toDataURL("image/png");
        a.download = baseName + ".png";
        a.click();
        setTimeout(function(){ tip("下载已触发"); }, 500);
        return;
    }


    // === HTML5+ 环境 ===
    var dataUrl = exportCanvas.toDataURL("image/png");
    var base64 = dataUrl.replace(/^data:image\/\w+;base64,/, "");
    var ext = ".png";

    function doSave(){
        try{
            var dir = "_downloads/";

            // 用 plus.nativeObj.Bitmap 加载 base64 → 保存到文件 → 保存相册
            var bitmap = new plus.nativeObj.Bitmap("temp_" + Date.now());
            console.log("[Step1] loadBase64Data...");

            bitmap.loadBase64Data(base64, function(){
                console.log("[Step2] bitmap 加载成功");

                // 异步递归查重 + 保存
                function trySave(fPath, index){
                    plus.io.resolveLocalFileSystemURL(fPath, function(){
                        trySave(dir + baseName + "(" + index + ")" + ext, index + 1);
                    }, function(){
                        // 文件不存在，保存 bitmap 为 PNG
                        console.log("[Step3] 保存路径:", fPath);
                        bitmap.save(fPath, {format: "png", quality: 100}, function(){
                            console.log("[Step4] bitmap.save 成功");
                            plus.io.resolveLocalFileSystemURL(fPath, function(entry){
                                var localPath = entry.toLocalURL();
                                console.log("[Step5] localPath:", localPath);
                                saveToGallery(localPath, fPath);
                            });
                        }, function(err){
                            console.error("bitmap.save err", err);
                            tip("[ERR] bitmap 保存失败：" + (err.message || err.code || "?"), 4000);
                        });
                    });
                }

                trySave(dir + baseName + ext, 1);

            }, function(err){
                console.error("loadBase64Data err", err);
                tip("[ERR] base64 加载失败：" + (err.message || err.code || "?"), 4000);
            });

        } catch(e){
            console.error("err", e);
            tip("[ERR] " + (e.message || String(e)), 4000);
        }
    }

    function saveToGallery(localPath, filePath){
        if(!plus.gallery){
            tip("[ERR] plus.gallery 不存在");
            return;
        }
        plus.gallery.save(localPath, function(){
            tip("已保存到相册");
        }, function(err){
            tip("[ERR] gallery.save 失败：" + (err.message || err.code || "?"), 3000);
            console.error("gallery.save err", err);
        });
    }

    doSave();
}

function switchMode(mode){
    if(mode == "sprite"){
        nowMode = "sprite";
        tip("完整立绘模式");
        img_canvasResult.style.border = "none";
    }
    else if(mode == "bqb"){
        nowMode = "bqb";
        tip("表情包模式");
        initBqbLayers();
    }
    else if(mode == "lip"){
        nowMode = "lip";
        tip("朗读对口型模式");
        lipEnterMode();
        //每次进入朗读对口型模式都用现有提示框提醒当前为测试功能；
        //0.3s 延时是为了等模式选择弹框收起，避免共用遮罩被 hideDialogViewMode 的延时关闭收掉。
        setTimeout(function(){
            showDialog("提示", "当前功能为测试内容，可能有BUG和其他不稳定因素。欢迎大家来进行反馈的说~\n去github提问也或者电邮:ywang155@outlook.com");
        }, 320);
    }
    //表情包模式/朗读模式显示各自的设置面板，立绘模式隐藏
    //面板显隐、底部导航条都交给 panelNavApply 统一处理（每次进入模式先回到第一块面板）
    panelNavIndex = 0;
    panelNavApply(0);
    //朗读模式用独立预览画布，避免逐帧刷新 1082x1650 的大图上 img 卡顿
    document.getElementById("lipPreviewCanvas").style.display = (mode == "lip") ? "" : "none";
    img_canvasResult.style.display = (mode == "lip") ? "none" : "";
    if(mode != "lip"){
        lipLeaveMode(); //离开朗读模式时停掉播放/录制
    }
    //手势层：表情包模式拖图层，立绘/对口型模式只在开启手型平移时启用
    updateDragOverlay();
    dragOverlay.style.pointerEvents = ""; //切模式时恢复手势层，避免 Alt 拖出状态残留
    updateCopyResultButton();
    updateZoomControls(); //工具按钮/滚轮在立绘编辑与对口型模式生效
    hideDialogViewMode();
    render();
}

// ============================================================
// 表情包 / 对口型模式：底部导航条切换两块面板
// 索引 0 = 当前模式自己的设置面板（表情包设置 / 朗读对口型设置）
// 索引 1 = 立绘设置面板（#setView，素材与图层选择）
// 布局规则：
//   - 纵向（窄屏，与样式里的 768px 断点一致）：导航条常驻，一次只显示一块面板
//   - 横向：只有可用宽度小于阈值时才启用导航条；够宽时两块面板并排显示，导航条收起
// ============================================================
var panelNavIndex = 0;          //当前选中的面板
var PANEL_NAV_ROW_MIN = 980;    //横向布局下启用导航条的宽度阈值（px）
var panelNavSlideTimers = {};   //面板滑入动画的收尾定时器

// 当前模式的设置面板；立绘模式返回 null（立绘模式没有导航条）
function panelNavModeView(){
    if(nowMode == "lip"){ return document.getElementById("lipView"); }
    if(nowMode == "bqb"){ return document.getElementById("bqbView"); }
    return null;
}

// 当前是否纵向布局：和样式里的 768px 断点保持一致，按窗口宽度判断
function panelNavIsPortrait(){
    return window.innerWidth <= 768;
}

// 是否启用“一次只显示一块面板 + 底部导航条”的紧凑布局
function panelNavIsCompact(){
    if(!panelNavModeView()){ return false; }
    if(panelNavIsPortrait()){ return true; }
    var mainViewEl = document.getElementById("mainView");
    if(!mainViewEl){ return false; }
    return mainViewEl.clientWidth < PANEL_NAV_ROW_MIN;
}

// 把导航条贴到当前面板的底部居中
// 纵向布局：面板就是整行宽度，直接用样式里的 left:50% 居中，不做像素计算，避免任何误差
// 横向布局：面板只占右半边，按面板中心定位，并把结果夹在视口内
function panelNavPosition(){
    var nav = document.getElementById("panelNav");
    if(!nav || nav.style.display == "none"){ return; }
    if(panelNavIsPortrait()){
        nav.style.left = ""; //交回样式的 left:50%
        return;
    }
    var active = (panelNavIndex == 0) ? panelNavModeView() : document.getElementById("setView");
    if(!active || getComputedStyle(active).display == "none"){ return; }
    // 用 offsetLeft/offsetWidth 逐层累加算中心，不能用 getBoundingClientRect：
    // 面板滑入动画带 translateX，动画期间 rect 是偏移过的，快速连点会让导航条被甩到屏幕两边
    var centerX = 0;
    var node = active;
    while(node){
        centerX += node.offsetLeft;
        node = node.offsetParent;
    }
    centerX += active.offsetWidth / 2;
    if(centerX <= 0){ return; }
    // 夹在视口内：导航条既不能跑到屏幕外，也不能因为定位值过大把页面撑宽
    var half = nav.offsetWidth / 2 + 6;
    var maxCenter = window.innerWidth - half;
    centerX = Math.min(Math.max(centerX, half), Math.max(maxCenter, half));
    nav.style.left = centerX + "px";
}

// 同步导航条的文字、图标与选中状态
function panelNavSyncTabs(){
    var modeText = document.getElementById("text_panelNavMode");
    if(modeText){ modeText.innerText = (nowMode == "lip") ? "对口型" : "表情包"; }
    var btnMode = document.getElementById("panelNavItem_mode");
    var btnSet = document.getElementById("panelNavItem_set");
    if(btnMode){
        btnMode.classList.toggle("isActive", panelNavIndex == 0);
        btnMode.setAttribute("aria-selected", panelNavIndex == 0 ? "true" : "false");
    }
    if(btnSet){
        btnSet.classList.toggle("isActive", panelNavIndex == 1);
        btnSet.setAttribute("aria-selected", panelNavIndex == 1 ? "true" : "false");
    }
}

// 高亮块跟随当前选中项；animate 为 false 时先关掉过渡，避免首次定位时“飞过去”
function panelNavUpdateIndicator(animate){
    var nav = document.getElementById("panelNav");
    var ind = document.getElementById("panelNavIndicator");
    if(!nav || !ind || nav.style.display == "none"){ return; }
    var btn = document.getElementById(panelNavIndex == 0 ? "panelNavItem_mode" : "panelNavItem_set");
    if(!btn){ return; }
    var navRect = nav.getBoundingClientRect();
    var btnRect = btn.getBoundingClientRect();
    if(!animate){ ind.style.transition = "none"; }
    ind.style.width = btnRect.width + "px";
    ind.style.height = btnRect.height + "px";
    ind.style.transform = "translate(" + (btnRect.left - navRect.left) + "px,"
        + (btnRect.top - navRect.top) + "px)";
    if(!animate){
        void ind.offsetWidth; //读一次布局，让新位置立即生效
        ind.style.transition = "";
    }
}

// 面板滑入：dir > 0 从右侧滑入，dir < 0 从左侧滑入
function panelNavPlaySlide(el, dir){
    if(!el){ return; }
    el.classList.remove("panelSlideFromLeft", "panelSlideFromRight");
    void el.offsetWidth; //强制重排，连续切换时动画可以重新播放
    el.classList.add(dir > 0 ? "panelSlideFromRight" : "panelSlideFromLeft");
    //动画结束后清掉类名，避免影响之后的布局；连续切换以最后一次为准
    if(panelNavSlideTimers[el.id]){ clearTimeout(panelNavSlideTimers[el.id]); }
    panelNavSlideTimers[el.id] = setTimeout(function(){
        panelNavSlideTimers[el.id] = 0;
        el.classList.remove("panelSlideFromLeft", "panelSlideFromRight");
    }, 420);
}

// 按当前模式、窗口尺寸和选中的面板，统一刷新面板显隐、导航条与滑入动画
// slideDir：1 从右侧滑入面板，-1 从左侧滑入，0 不做动画（切模式 / 改窗口尺寸）
function panelNavApply(slideDir){
    var nav = document.getElementById("panelNav");
    var bqb = document.getElementById("bqbView");
    var lip = document.getElementById("lipView");
    var setView = document.getElementById("setView");
    var modeView = panelNavModeView();
    var compact = panelNavIsCompact();
    var showModePanel = (panelNavIndex == 0) || !compact; //宽屏并排时两块都显示

    if(nav){ nav.style.display = compact ? "flex" : "none"; }
    document.body.classList.toggle("panelNavCompact", compact);
    if(bqb){ bqb.style.display = (modeView && modeView.id == "bqbView" && showModePanel) ? "" : "none"; }
    if(lip){ lip.style.display = (modeView && modeView.id == "lipView" && showModePanel) ? "" : "none"; }
    if(setView){ setView.style.display = (compact && panelNavIndex != 1) ? "none" : ""; }

    panelNavSyncTabs();
    panelNavUpdateIndicator(slideDir ? true : false);
    panelNavPosition();
    if(compact && slideDir){
        panelNavPlaySlide((panelNavIndex == 0) ? modeView : setView, slideDir);
    }
    //电脑端视图分隔条：面板显隐变化后重建
    if(window.refreshPaneSplitters){ window.refreshPaneSplitters(); }
}

// 点击导航条：切换到指定面板（0 = 模式设置，1 = 立绘设置）
function panelNavSelect(index){
    if(index == panelNavIndex){ return; }
    var dir = (index > panelNavIndex) ? 1 : -1; //索引变大从右侧滑入，变小从左侧滑入
    panelNavIndex = index;
    panelNavApply(dir);
}

// 窗口尺寸变化（含横竖屏切换）：重新判断是并排还是导航条切换
var panelNavResizeTimer = 0;
window.addEventListener("resize", function(){
    if(panelNavResizeTimer){ clearTimeout(panelNavResizeTimer); }
    panelNavResizeTimer = setTimeout(function(){
        panelNavResizeTimer = 0;
        panelNavApply(0);
    }, 120);
});

//↓一堆、表情包模式的设置项（多图层）
//图层自然尺寸：人物用主画布尺寸，图片用图片自身尺寸
function layerNaturalSize(layer){
    if(layer.type == "actor"){ return {w: canvasSizeX, h: canvasSizeY}; }
    if(layer.image){ return {w: layer.image.width, h: layer.image.height}; }
    return {w: 0, h: 0};
}
//图层基准缩放：默认等比缩到能完整放进 bqb 画布(contain)，再乘以用户设置的大小百分比
function layerBaseScale(layer){
    const nat = layerNaturalSize(layer);
    if(!nat.w || !nat.h){ return 1; }
    return Math.min(bqbCanvasSize / nat.w, bqbCanvasSize / nat.h);
}
//按 key 找系统字体；没设置过字体（或旧数据里的 key 已不存在）时统一回落到系统黑体
function getBqbTextFont(key){
    for(let i = 0; i < bqbTextFonts.length; i++){
        if(bqbTextFonts[i].key == key){ return bqbTextFonts[i]; }
    }
    for(let i = 0; i < bqbTextFonts.length; i++){
        if(bqbTextFonts[i].key == "heiti"){ return bqbTextFonts[i]; }
    }
    return bqbTextFonts[0];
}
//绘制单个图层：先套图层自己的透明度，再按类型画图片或文字
function drawBqbLayer(layer, targetCtx){
    const c = targetCtx || ctx_bqb;
    c.save();
    //透明度 0~100，0 就完全看不见；导出时同样生效
    var opacity = (typeof layer.opacity == "number") ? layer.opacity : 100;
    c.globalAlpha = Math.min(1, Math.max(0, opacity / 100));
    if(layer.type == "text"){
        drawBqbTextLayer(layer, c);
    }
    else{
        drawBqbImageLayer(layer, c);
    }
    c.restore();
}
//图片/人物图层：以图层中心为锚点，翻转作用于图层自身、再旋转
function drawBqbImageLayer(layer, c){
    const nat = layerNaturalSize(layer);
    const scale = layerBaseScale(layer) * (layer.size / 100);
    const w = nat.w * scale;
    const h = nat.h * scale;
    const src = (layer.type == "actor") ? canvas : layer.image;
    if(!src || !w || !h){ return; }
    c.save();
    c.translate(layer.positionX, layer.positionY);
    c.scale(layer.flipX ? -1 : 1, 1);
    c.rotate(layer.rotation * Math.PI / 180);
    c.drawImage(src, -w / 2, -h / 2, w, h);
    c.restore();
}
//文本图层：以图层位置为中心画一行字，旋转/翻转/大小/透明度都和图片图层一样走同一套参数
function drawBqbTextLayer(layer, c){
    if(!layer.text){ return; }
    //大小滑条同样作用于文字：100% 时就是设定的字号；描边宽度和阴影也按同一比例缩放
    const k = layer.size / 100;
    const fontSize = layer.fontSize * k;
    if(!fontSize || fontSize <= 0){ return; }
    c.save();
    c.translate(layer.positionX, layer.positionY);
    c.scale(layer.flipX ? -1 : 1, 1);
    c.rotate(layer.rotation * Math.PI / 180);
    c.font = (layer.weight || 400) + " " + fontSize + "px " + getBqbTextFont(layer.font).family;
    c.textAlign = "center";
    c.textBaseline = "middle";
    //阴影：先单独画一层带阴影的文字垫在下面，描边和填充再盖上去，阴影才不会盖住笔画
    var shadowBlur = (layer.shadowBlur || 0) * k;
    var shadowX = (layer.shadowX || 0) * k;
    var shadowY = (layer.shadowY || 0) * k;
    if(shadowBlur > 0 || shadowX != 0 || shadowY != 0){
        c.shadowColor = layer.shadowColor || "#000000";
        c.shadowBlur = shadowBlur;
        c.shadowOffsetX = shadowX;
        c.shadowOffsetY = shadowY;
        c.fillStyle = layer.color || "#FFFFFF";
        c.fillText(layer.text, 0, 0);
        c.shadowColor = "rgba(0,0,0,0)";
        c.shadowBlur = 0;
        c.shadowOffsetX = 0;
        c.shadowOffsetY = 0;
    }
    //描边：宽度为 0 就是不描边
    var strokeWidth = (layer.strokeWidth || 0) * k;
    if(strokeWidth > 0){
        c.lineJoin = "round";
        c.lineCap = "round";
        c.lineWidth = strokeWidth;
        c.strokeStyle = layer.strokeColor || "#000000";
        c.strokeText(layer.text, 0, 0);
    }
    c.fillStyle = layer.color || "#FFFFFF";
    c.fillText(layer.text, 0, 0);
    c.restore();
}

//初始化图层：没有图层时创建「图层1 = 人物」，并保证有选中项
function initBqbLayers(){
    if(bqbLayers.length == 0){
        bqbLayers.push({
            id: "layer_actor",
            name: "图层1",
            type: "actor",
            image: null,
            thumb: "",
            size: 100,
            positionX: 256,
            positionY: 256,
            rotation: 0,
            flipX: false,
            opacity: 100
        });
    }
    if(!selectedLayerId){
        selectedLayerId = bqbLayers[0].id;
    }
    renderBqbLayerList();
    syncLayerSliders();
}
function getLayerById(id){
    for(const layer of bqbLayers){
        if(layer.id == id){ return layer; }
    }
    return null;
}
function getSelectedLayer(){
    return getLayerById(selectedLayerId);
}
//人物图层的缩略图：把主画布等比缩小画到小画布上导出
function makeActorThumb(){
    if(!canvas.width || !canvas.height || !canvasSizeX || !canvasSizeY){ return ""; }
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 98;
    const cc = c.getContext("2d");
    const s = Math.min(c.width / canvasSizeX, c.height / canvasSizeY);
    const w = canvasSizeX * s;
    const h = canvasSizeY * s;
    cc.drawImage(canvas, (c.width - w) / 2, (c.height - h) / 2, w, h);
    return c.toDataURL("image/png");
}
//刷新人物图层缩略图（只在主画布重绘后调用，避免拖动时反复生成）
function refreshActorLayerThumb(){
    const layer = getLayerById("layer_actor");
    if(!layer){ return; }
    const thumb = makeActorThumb();
    if(!thumb){ return; }
    layer.thumb = thumb;
    const imgEl = document.querySelector('#bqbLayerList [data-layer-id="' + layer.id + '"] img');
    if(imgEl){ imgEl.src = thumb; }
}
//渲染图层列表：顶层显示在最前面，选中项高亮（样式沿用 rowList）
function renderBqbLayerList(){
    const list = document.getElementById("bqbLayerList");
    if(!list){ return; }
    list.innerHTML = "";
    for(let i = bqbLayers.length - 1; i >= 0; i--){
        const layer = bqbLayers[i];
        const item = document.createElement("div");
        item.classList.add("rowList_Item");
        item.dataset.layerId = layer.id;
        if(layer.type == "text"){
            //文本图层没有缩略图，用「文」字占位
            const markEl = document.createElement("div");
            markEl.classList.add("bqbTextLayerMark");
            markEl.innerText = "文";
            item.appendChild(markEl);
        }
        else{
            const imgEl = document.createElement("img");
            imgEl.src = layer.thumb || "";
            item.appendChild(imgEl);
        }
        const nameEl = document.createElement("p");
        nameEl.innerText = layer.name;
        nameEl.style.fontSize = "14px";
        item.appendChild(nameEl);
        item.addEventListener("click", function(){ selectLayer(layer.id); });
        if(layer.id == selectedLayerId){
            item.style.setProperty("background-color", "var(--color-primary)");
            item.style.color = "#fff";
        }
        list.appendChild(item);
    }
}
//选中某个图层：高亮并让滑条对准该图层的参数
function selectLayer(id){
    if(!getLayerById(id)){ return; }
    selectedLayerId = id;
    renderBqbLayerList();
    syncLayerSliders();
}
//把选中图层的参数写回滑条
function syncLayerSliders(){
    const layer = getSelectedLayer();
    if(!layer){ return; }
    document.getElementById("input_layerSize").value = layer.size;
    document.getElementById("input_layerSizeText").innerHTML = Math.round(layer.size) + "%";
    document.getElementById("input_layerPositionX").value = Math.round(layer.positionX);
    document.getElementById("input_layerPositionY").value = Math.round(layer.positionY);
    document.getElementById("input_layerPositionXText").innerHTML = Math.round(layer.positionX) + "px";
    document.getElementById("input_layerPositionYText").innerHTML = Math.round(layer.positionY) + "px";
    document.getElementById("input_layerRotation").value = layer.rotation;
    document.getElementById("input_layerRotationText").innerHTML = Math.round(layer.rotation) + "°";
    //左右翻转改成滑动开关：把图层状态同步到复选框和开关配色
    var flipCheckbox = document.getElementById("input_layerFlip");
    if(flipCheckbox){ flipCheckbox.checked = !!layer.flipX; }
    var flipSwitchBox = document.getElementById("switchBox_layerFlip");
    if(flipSwitchBox){ flipSwitchBox.classList.toggle("isOn", !!layer.flipX); }
    //透明度
    var opacity = (typeof layer.opacity == "number") ? layer.opacity : 100;
    document.getElementById("input_layerOpacity").value = opacity;
    document.getElementById("input_layerOpacityText").innerHTML = Math.round(opacity) + "%";
    //文本图层面板跟着选中项走（选中的不是文本图层时面板置灰）
    syncTextLayerControls(layer);
}
//把选中图层的内容同步到「文本图层」面板；选中的不是文本图层时把面板置灰
function syncTextLayerControls(layer){
    var isText = !!layer && layer.type == "text";
    var ids = ["input_textLayerContent", "select_textLayerFont", "input_textLayerFontSize", "input_textLayerWeight", "textLayerColorWell",
        "textLayerStrokeColorWell", "input_textLayerStrokeWidth", "textLayerShadowColorWell",
        "input_textLayerShadowBlur", "input_textLayerShadowX", "input_textLayerShadowY"];
    for(var i = 0; i < ids.length; i++){
        var el = document.getElementById(ids[i]);
        if(el){ el.disabled = !isText; }
    }
    if(!isText){ return; }
    document.getElementById("input_textLayerContent").value = layer.text;
    document.getElementById("select_textLayerFont").value = layer.font;
    document.getElementById("input_textLayerFontSize").value = layer.fontSize;
    document.getElementById("input_textLayerFontSizeText").innerHTML = Math.round(layer.fontSize) + "px";
    document.getElementById("input_textLayerWeight").value = layer.weight;
    document.getElementById("input_textLayerWeightText").innerHTML = layer.weight;
    document.getElementById("textLayerColorWell").value = layer.color;
    document.getElementById("textLayerStrokeColorWell").value = layer.strokeColor;
    document.getElementById("input_textLayerStrokeWidth").value = layer.strokeWidth;
    document.getElementById("input_textLayerStrokeWidthText").innerHTML = Math.round(layer.strokeWidth) + "px";
    document.getElementById("textLayerShadowColorWell").value = layer.shadowColor;
    document.getElementById("input_textLayerShadowBlur").value = layer.shadowBlur;
    document.getElementById("input_textLayerShadowBlurText").innerHTML = Math.round(layer.shadowBlur) + "px";
    document.getElementById("input_textLayerShadowX").value = layer.shadowX;
    document.getElementById("input_textLayerShadowXText").innerHTML = Math.round(layer.shadowX) + "px";
    document.getElementById("input_textLayerShadowY").value = layer.shadowY;
    document.getElementById("input_textLayerShadowYText").innerHTML = Math.round(layer.shadowY) + "px";
}
//添加图层：手机端(HBuilderX/HTML5+)走系统相册，电脑端走文件选择
function addBqbLayer(){
    if(typeof plus !== "undefined" && plus.gallery && plus.gallery.pick){
        plus.gallery.pick(function(path){
            readLayerImageFromPlus(path);
        }, function(err){
            console.log("gallery.pick 取消或失败", err);
        }, {filter: "image", multiple: false});
    }
    else{
        document.getElementById("input_bgImage").click();
    }
}
//HTML5+ 环境：用 FileReader 把相册图片读成 dataURL，避免本地图片污染画布导致 toDataURL 失败
function readLayerImageFromPlus(path){
    plus.io.resolveLocalFileSystemURL(path, function(entry){
        entry.file(function(file){
            var reader = new plus.io.FileReader();
            reader.onloadend = function(e){
                addImageLayer(e.target.result);
            };
            reader.readAsDataURL(file);
        }, function(err){
            tip("读取图片失败", 3000, "#ff6b6b");
            console.error(err);
        });
    }, function(err){
        //拿不到 entry 时退回本地路径
        addImageLayer(plus.io.convertLocalFileSystemURL ? plus.io.convertLocalFileSystemURL(path) : path);
        console.error(err);
    });
}
//新增一个图片图层（默认放在最上层，可用上移/下移调整）
function addImageLayer(src){
    var img = new Image();
    img.onload = function(){
        layerIdSeed++;
        layerNameSeed++;
        var layer = {
            id: "layer_" + layerIdSeed,
            name: "图层" + layerNameSeed,
            type: "image",
            image: img,
            thumb: src,
            size: 100,
            positionX: 256,
            positionY: 256,
            rotation: 0,
            flipX: false,
            opacity: 100
        };
        bqbLayers.push(layer);
        selectedLayerId = layer.id;
        renderBqbLayerList();
        syncLayerSliders();
        drawBqbResult();
        tip("已添加：" + layer.name);
    };
    img.onerror = function(){
        tip("图片加载失败", 3000, "#ff6b6b");
    };
    img.src = src;
}
document.getElementById("input_bgImage").onchange = function(){
    var file = this.files && this.files[0];
    if(!file) return;
    var reader = new FileReader();
    reader.onload = function(e){ addImageLayer(e.target.result); };
    reader.readAsDataURL(file);
    this.value = ""; //清空，允许重复选择同一张图片
};
//新建一个文本图层：默认摆在画布中间，建好就选中，方便直接改文字
function addTextLayer(){
    layerIdSeed++;
    textLayerNameSeed++;
    var layer = {
        id: "text_" + layerIdSeed,
        name: "文本" + textLayerNameSeed,
        type: "text",
        text: "文本",
        font: "heiti", //默认字体：系统黑体
        fontSize: 46,
        weight: 400,
        color: "#FFFFFF",
        strokeColor: "#000000",
        strokeWidth: 0,
        shadowColor: "#000000",
        shadowBlur: 0,
        shadowX: 0,
        shadowY: 0,
        size: 100,
        positionX: bqbCanvasSize / 2,
        positionY: bqbCanvasSize / 2,
        rotation: 0,
        flipX: false,
        opacity: 100
    };
    bqbLayers.push(layer);
    selectedLayerId = layer.id;
    renderBqbLayerList();
    syncLayerSliders();
    drawBqbResult();
    tip("已新建：" + layer.name);
}
//删除选中的文本图层（选中的是图片/人物图层时不动它）
function deleteTextLayer(){
    const layer = getSelectedLayer();
    if(!layer){ tip("还没有选中图层"); return; }
    if(layer.type != "text"){ tip("请先在图层列表里选中文本图层"); return; }
    removeBqbLayer(layer);
    tip("已删除：" + layer.name);
}
//把图层从数组里移除：选中项自动挪到相邻图层
function removeBqbLayer(layer){
    const idx = bqbLayers.indexOf(layer);
    if(idx < 0){ return; }
    bqbLayers.splice(idx, 1);
    selectedLayerId = bqbLayers[Math.min(idx, bqbLayers.length - 1)].id;
    renderBqbLayerList();
    syncLayerSliders();
    drawBqbResult();
}
//删除选中的图层（人物图层不可删除）
function deleteBqbLayer(){
    const layer = getSelectedLayer();
    if(!layer){ tip("还没有选中图层"); return; }
    if(layer.type == "actor"){ tip("人物图层不可删除"); return; }
    removeBqbLayer(layer);
    tip("已删除：" + layer.name);
}
//上移/下移选中图层：direction 1 向上(更靠前)，-1 向下(更靠后)
function moveBqbLayer(direction){
    const layer = getSelectedLayer();
    if(!layer){ tip("还没有选中图层"); return; }
    const idx = bqbLayers.indexOf(layer);
    const newIdx = idx + direction;
    if(newIdx < 0 || newIdx >= bqbLayers.length){ return; }
    bqbLayers.splice(idx, 1);
    bqbLayers.splice(newIdx, 0, layer);
    renderBqbLayerList();
    drawBqbResult();
}
document.getElementById("input_layerSize").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.size = Number(this.value);
    document.getElementById("input_layerSizeText").innerHTML = this.value + "%";
    drawBqbResult();
};
document.getElementById("input_layerPositionX").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.positionX = Number(this.value);
    document.getElementById("input_layerPositionXText").innerHTML = this.value + "px";
    drawBqbResult();
};
document.getElementById("input_layerPositionY").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.positionY = Number(this.value);
    document.getElementById("input_layerPositionYText").innerHTML = this.value + "px";
    drawBqbResult();
};
document.getElementById("input_layerRotation").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.rotation = Number(this.value);
    document.getElementById("input_layerRotationText").innerHTML = this.value + "°";
    drawBqbResult();
};
document.getElementById("input_layerOpacity").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.opacity = Number(this.value);
    document.getElementById("input_layerOpacityText").innerHTML = this.value + "%";
    drawBqbResult();
};
function resetLayerSize(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.size = 100;
    syncLayerSliders();
    drawBqbResult();
}
function resetLayerPosition(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.positionX = 256;
    layer.positionY = 256;
    syncLayerSliders();
    drawBqbResult();
}
function resetLayerRotation(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.rotation = 0;
    syncLayerSliders();
    drawBqbResult();
}
function resetLayerOpacity(){
    const layer = getSelectedLayer();
    if(!layer) return;
    layer.opacity = 100;
    syncLayerSliders();
    drawBqbResult();
}
function toggleLayerFlip(checked){
    const layer = getSelectedLayer();
    if(!layer) return;
    //带参数时用复选框的当前状态，没传参数时保持原来的取反行为
    layer.flipX = (typeof checked === "boolean") ? checked : !layer.flipX;
    syncLayerSliders();
    drawBqbResult();
}
//重置人物图层的大小/位置/旋转/翻转（切换立绘时回到默认）
function resetActorLayerTransform(){
    const layer = getLayerById("layer_actor");
    if(!layer){ return; }
    layer.size = 100;
    layer.positionX = 256;
    layer.positionY = 256;
    layer.rotation = 0;
    layer.flipX = false;
    if(layer.id == selectedLayerId){ syncLayerSliders(); }
    if(nowMode == "bqb"){ drawBqbResult(); }
}
document.getElementById("backgroundColorWell").oninput = function(){
    render();
};
//把系统字体填进「文本图层」的字体下拉框（下拉框里的顺序和 bqbTextFonts 一致）
function initBqbTextFontSelect(){
    const select = document.getElementById("select_textLayerFont");
    if(!select){ return; }
    select.innerHTML = "";
    for(let i = 0; i < bqbTextFonts.length; i++){
        const option = document.createElement("option");
        option.value = bqbTextFonts[i].key;
        option.innerText = bqbTextFonts[i].name;
        select.appendChild(option);
    }
}
initBqbTextFontSelect();
initBqbLayers();
dragOverlay.style.display = "none"; //默认是 sprite 模式，手势层隐藏（切到 bqb 时由 switchMode 打开）
updateCopyResultButton(); //电脑端初始为完整立绘模式，显示左下角复制按钮
//↑一堆、表情包模式的设置项（多图层）

//「文本图层」标题旁的圆形问号：说明这一块的用法（复用通用提示框）
function showTextLayerHelp(){
    showDialog("文本图层",
        "文本图层会显示在预览里，但不会出现在导出的表情包图片里，也不会写进预设码。\n"
        + "先点「新建文本图层」，再在图层列表里选中它，就能改下面的内容、字体、字号、粗细、颜色，以及描边和阴影。\n"
        + "位置用上面的「位置」滑条调整，也可以直接在预览图上拖拽。");
}
//↓文本图层的参数修改（都作用在图层列表里当前选中的那个文本图层上）
document.getElementById("input_textLayerContent").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.text = this.value;
    drawBqbResult();
};
document.getElementById("select_textLayerFont").onchange = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.font = this.value;
    drawBqbResult();
};
document.getElementById("input_textLayerFontSize").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.fontSize = Number(this.value);
    document.getElementById("input_textLayerFontSizeText").innerHTML = this.value + "px";
    drawBqbResult();
};
document.getElementById("input_textLayerWeight").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.weight = Number(this.value);
    document.getElementById("input_textLayerWeightText").innerHTML = this.value;
    drawBqbResult();
};
document.getElementById("textLayerColorWell").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.color = this.value;
    drawBqbResult();
};
document.getElementById("textLayerStrokeColorWell").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.strokeColor = this.value;
    drawBqbResult();
};
document.getElementById("input_textLayerStrokeWidth").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.strokeWidth = Number(this.value);
    document.getElementById("input_textLayerStrokeWidthText").innerHTML = this.value + "px";
    drawBqbResult();
};
document.getElementById("textLayerShadowColorWell").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.shadowColor = this.value;
    drawBqbResult();
};
document.getElementById("input_textLayerShadowBlur").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.shadowBlur = Number(this.value);
    document.getElementById("input_textLayerShadowBlurText").innerHTML = this.value + "px";
    drawBqbResult();
};
document.getElementById("input_textLayerShadowX").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.shadowX = Number(this.value);
    document.getElementById("input_textLayerShadowXText").innerHTML = this.value + "px";
    drawBqbResult();
};
document.getElementById("input_textLayerShadowY").oninput = function(){
    const layer = getSelectedLayer();
    if(!layer || layer.type != "text"){ return; }
    layer.shadowY = Number(this.value);
    document.getElementById("input_textLayerShadowYText").innerHTML = this.value + "px";
    drawBqbResult();
};

// ===== 表情包模式：拖拽预览图移动选中的图层（鼠标/触屏通用） =====
var isDraggingBqb = false;
var dragStartClientX = 0;
var dragStartClientY = 0;
var dragStartPosX = 0;
var dragStartPosY = 0;

//把拖拽后的位置同步回滑条和文字
function syncBqbSliders(){
    const layer = getSelectedLayer();
    if(!layer){ return; }
    document.getElementById("input_layerPositionX").value = Math.round(layer.positionX);
    document.getElementById("input_layerPositionY").value = Math.round(layer.positionY);
    document.getElementById("input_layerPositionXText").innerHTML = Math.round(layer.positionX) + "px";
    document.getElementById("input_layerPositionYText").innerHTML = Math.round(layer.positionY) + "px";
}

//移动端桌面端通用拖拽：手势绑在透明手势层 dragOverlay 上
//触摸目标是普通 div 而不是 <img>，反正就是这样的话 webview 就不会把长按当成原生图片拖拽
function getDragClient(e){
    if(e.touches && e.touches.length > 0){
        return {x: e.touches[0].clientX, y: e.touches[0].clientY};
    }
    return {x: e.clientX, y: e.clientY};
}
function dragBqbStart(e){
    if(nowMode != "bqb") return;
    //电脑端按住 Alt 时手势层让路，改为拖出成品图（见下方 WebView2 拖拽逻辑）
    if(isWebView2Desktop && e.altKey) return;
    const layer = getSelectedLayer();
    if(!layer){ return; }
    e.preventDefault(); //阻止触摸默认行为
    const p = getDragClient(e);
    isDraggingBqb = true;
    dragStartClientX = p.x;
    dragStartClientY = p.y;
    dragStartPosX = layer.positionX;
    dragStartPosY = layer.positionY;
    dragOverlay.style.cursor = "grabbing";
}
function dragBqbMove(e){
    if(!isDraggingBqb || nowMode != "bqb") return;
    const layer = getSelectedLayer();
    if(!layer){ return; }
    if(e.cancelable) e.preventDefault(); //注意!@#$%夜路塞牙我要吃了你社会很单、纯，、不阻止的话移、。动端拖一下就会被页面滚动接管
    const p = getDragClient(e);
    //屏幕位移 → bqb画布位移（因为、预览图，被CSS缩放过，所以、要按显，示尺寸换算口牙，）
    const rect = img_canvasResult.getBoundingClientRect();
    const dx = (p.x - dragStartClientX) * (bqbCanvas.width / rect.width);
    const dy = (p.y - dragStartClientY) * (bqbCanvas.height / rect.height);
    //图层位置本身就是 bqb 画布坐标，无翻转轴，范围跟滑条一致 [-layerPositionLimit, +layerPositionLimit]
    layer.positionX = Math.min(layerPositionLimit, Math.max(-layerPositionLimit, dragStartPosX + dx));
    layer.positionY = Math.min(layerPositionLimit, Math.max(-layerPositionLimit, dragStartPosY + dy));
    syncBqbSliders();
    drawBqbResult(); //同步重绘，不走异步 render，避免拖拽延迟
}
function dragBqbEnd(){
    if(!isDraggingBqb) return;
    isDraggingBqb = false;
    dragOverlay.style.cursor = "grab";
}
//触屏逻辑：touchmove 直接、挂，在 window 上，手指滑出、画布也能继，续跟口牙、
dragOverlay.addEventListener("touchstart", dragBqbStart, {passive: false});
window.addEventListener("touchmove", dragBqbMove, {passive: false});
window.addEventListener("touchend", dragBqbEnd);
window.addEventListener("touchcancel", dragBqbEnd);

//鼠标逻辑：mousemove 挂在 window 上，拖出画布范围也持续跟踪口牙，，
dragOverlay.addEventListener("mousedown", dragBqbStart);
window.addEventListener("mousemove", dragBqbMove);
window.addEventListener("mouseup", dragBqbEnd);

// ---------- 电脑端 WebView2：成品图拖出 PNG / 复制到剪贴板 ----------
// 只有在 WebView2 套壳里才启用；手机端不满足 isWebView2Desktop，行为与以前完全一致
function getResultPngDataUrl(){
    //表情包模式导出 bqb 画板（文本图层不参与），完整立绘模式导出主画布
    var exportCanvas = (nowMode == "bqb") ? getBqbExportCanvas() : canvas;
    return exportCanvas.toDataURL("image/png");
}
function getResultFileName(){
    var name = String(nowActor || "zunzun");
    name = name.replace(/[\\/:*?"<>|]/g, "_"); //去掉 Windows 文件名非法字符
    return name + ".png";
}
function getZunzunBridge(){
    try{
        if(window.chrome && window.chrome.webview && window.chrome.webview.hostObjects){
            return window.chrome.webview.hostObjects.zunzunBridge || null;
        }
    }catch(e){}
    return null;
}
function updateCopyResultButton(){
    var btn = document.getElementById("button_copyResult");
    if(!btn){ return; }
    //只有电脑端、且当前模式有静态成品图（表情包 / 完整立绘）才显示
    btn.style.display = (isWebView2Desktop && nowMode != "lip") ? "block" : "none";
}

// ---------- 立绘编辑 / 对口型模式：预览缩放（右下角加减按钮 + 滚轮）与手型平移 ----------
var spriteZoom = 1;          //当前缩放倍率（1 = 默认显示大小）
var SPRITE_ZOOM_MIN = 0.5;   //最小倍率
var SPRITE_ZOOM_MAX = 3;     //最大倍率
var SPRITE_ZOOM_STEP = 0.2;  //按钮每次缩放的步长
var spritePanX = 0;          //平移偏移X（像素，相对画布视图正中）
var spritePanY = 0;          //平移偏移Y
var isHandMode = false;      //手型平移开关：开启后拖拽变成平移预览，不再拖出成品图
var isPanningView = false;   //当前是否正在平移
var panStartClientX = 0;     //平移起始点（屏幕坐标）
var panStartClientY = 0;
var panStartX = 0;           //平移起始偏移
var panStartY = 0;
var zoomHintTimer = 0;       //缩放提示的淡出定时器

//预览区是否支持缩放/平移：立绘编辑模式和对口型模式一致，表情包模式不参与
function isViewZoomMode(){
    return nowMode == "sprite" || nowMode == "lip";
}
//当前模式要缩放/平移的目标元素：立绘模式用展示图，对口型模式用预览画布
function getViewZoomTarget(){
    if(nowMode == "lip"){ return document.getElementById("lipPreviewCanvas"); }
    if(nowMode == "sprite"){ return img_canvasResult; }
    return null;
}
//把倍率和平移量写到目标元素上，并同步两个缩放按钮的可用状态
function applySpriteZoom(){
    var target = getViewZoomTarget();
    if(target){
        //先平移再缩放：平移量按屏幕像素算，不会被倍率放大
        target.style.transform = "translate(" + spritePanX + "px, " + spritePanY + "px) scale(" + spriteZoom + ")";
    }
    var zoomIn = document.getElementById("button_zoomIn");
    var zoomOut = document.getElementById("button_zoomOut");
    if(zoomIn){ zoomIn.disabled = spriteZoom >= SPRITE_ZOOM_MAX - 0.001; }
    if(zoomOut){ zoomOut.disabled = spriteZoom <= SPRITE_ZOOM_MIN + 0.001; }
    //重置按钮：已经在初始状态（100% 且没平移过）时置灰
    var zoomReset = document.getElementById("button_zoomReset");
    if(zoomReset){
        zoomReset.disabled = (Math.abs(spriteZoom - 1) < 0.001
            && Math.abs(spritePanX) < 0.5 && Math.abs(spritePanY) < 0.5);
    }
}
//左上角缩放提示：显示当前倍率，1 秒内没有新的缩放操作就淡出
function showZoomHint(){
    var hint = document.getElementById("zoomHint");
    if(!hint){ return; }
    hint.innerText = Math.round(spriteZoom * 100) + "%";
    hint.classList.add("zoomHintOn");
    if(zoomHintTimer){ clearTimeout(zoomHintTimer); }
    zoomHintTimer = setTimeout(function(){
        zoomHintTimer = 0;
        hint.classList.remove("zoomHintOn");
    }, 1000);
}
//设置缩放倍率（自动夹在最小/最大之间）
function setSpriteZoom(value){
    spriteZoom = Math.min(SPRITE_ZOOM_MAX, Math.max(SPRITE_ZOOM_MIN, value));
    applySpriteZoom();
    showZoomHint();
}
//加减按钮：direction 传 1 放大，-1 缩小
function zoomSprite(direction){
    setSpriteZoom(spriteZoom + direction * SPRITE_ZOOM_STEP);
}
//重置按钮：缩放倍率和拖动偏移一起退回初始状态；
//这里只改样式（不清空 transform），交给 CSS 的 transform 过渡做动画衔接，不会瞬跳
function resetSpriteZoomToDefault(){
    spritePanX = 0;
    spritePanY = 0;
    spriteZoom = 1;
    applySpriteZoom();
    showZoomHint(); //左上角提示刷回 100%，给个反馈
}
//清掉缩放和平移，避免残留影响表情包模式的预览图
function resetSpriteView(){
    spriteZoom = 1;
    spritePanX = 0;
    spritePanY = 0;
    img_canvasResult.style.transform = "";
    var lipCanvas = document.getElementById("lipPreviewCanvas");
    if(lipCanvas){ lipCanvas.style.transform = ""; }
    var hint = document.getElementById("zoomHint");
    if(hint){ hint.classList.remove("zoomHintOn"); }
    if(zoomHintTimer){ clearTimeout(zoomHintTimer); zoomHintTimer = 0; }
    //离开缩放模式时顺手收掉还按着的捏合手势，别把 .panning 留在画布上~
    pinchEnd();
}
//工具按钮只在立绘编辑模式和对口型模式显示；离开时清掉缩放/平移
function updateZoomControls(){
    var box = document.getElementById("canvasTools");
    var supported = isViewZoomMode();
    if(box){ box.style.display = supported ? "flex" : "none"; }
    if(supported){ applySpriteZoom(); }
    else{ resetSpriteView(); }
    var handBtn = document.getElementById("button_handMode");
    if(handBtn){
        handBtn.disabled = !supported;
        handBtn.classList.toggle("canvasToolButtonOn", supported && isHandMode);
        handBtn.setAttribute("aria-pressed", (supported && isHandMode) ? "true" : "false");
    }
    updateDragOverlay();
}
//手型平移开关：开启后手势层接管拖拽，改成平移预览（立绘模式不再拖出成品图）
function toggleHandMode(){
    isHandMode = !isHandMode;
    updateZoomControls();
}
//手势层显隐：表情包模式拖图层；立绘编辑/对口型模式只在开启手型平移时接管拖拽
function updateDragOverlay(){
    var show = (nowMode == "bqb") || (isHandMode && isViewZoomMode());
    dragOverlay.style.display = show ? "" : "none";
    dragOverlay.style.cursor = show ? "grab" : "";
}
//平移范围限制：预览图中心最多拖到画布视图边缘，避免把图拖丢
function clampSpritePan(x, y){
    var target = getViewZoomTarget();
    if(!target){ return {x: 0, y: 0}; }
    var limitX = target.offsetWidth * spriteZoom / 2;
    var limitY = target.offsetHeight * spriteZoom / 2;
    return {
        x: Math.max(-limitX, Math.min(limitX, x)),
        y: Math.max(-limitY, Math.min(limitY, y))
    };
}
//手型平移到手势层上：与表情包拖图层互斥（那边只在 bqb 模式响应）
function viewPanStart(e){
    if(!isHandMode || !isViewZoomMode()){ return; }
    //手型平移只认单指：两指同时落下交给画布捏合缩放，别互相抢~
    if(e.touches && e.touches.length > 1){ return; }
    e.preventDefault();
    var p = getDragClient(e);
    isPanningView = true;
    panStartClientX = p.x;
    panStartClientY = p.y;
    panStartX = spritePanX;
    panStartY = spritePanY;
    //拖拽期间关掉过渡，手指/鼠标才能 1:1 跟手
    document.getElementById("canvasView").classList.add("panning");
    dragOverlay.style.cursor = "grabbing";
}
function viewPanMove(e){
    if(!isPanningView){ return; }
    if(e.cancelable) e.preventDefault();
    var p = getDragClient(e);
    var pos = clampSpritePan(panStartX + (p.x - panStartClientX), panStartY + (p.y - panStartClientY));
    spritePanX = pos.x;
    spritePanY = pos.y;
    applySpriteZoom();
}
function viewPanEnd(){
    if(!isPanningView){ return; }
    isPanningView = false;
    document.getElementById("canvasView").classList.remove("panning");
    dragOverlay.style.cursor = (isHandMode && isViewZoomMode()) ? "grab" : "";
}
dragOverlay.addEventListener("touchstart", viewPanStart, {passive: false});
dragOverlay.addEventListener("mousedown", viewPanStart);
window.addEventListener("touchmove", viewPanMove, {passive: false});
window.addEventListener("mousemove", viewPanMove);
window.addEventListener("touchend", viewPanEnd);
window.addEventListener("touchcancel", viewPanEnd);
window.addEventListener("mouseup", viewPanEnd);
//滚轮缩放：立绘编辑模式和对口型模式都支持，其它模式保持原有行为
document.getElementById("canvasView").addEventListener("wheel", function(e){
    if(!isViewZoomMode()){ return; }
    e.preventDefault();
    setSpriteZoom(spriteZoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
}, {passive: false});
// ---------- 手机端：画布双指捏合缩放 ----------
// 和滚轮 / 加减按钮共用 spriteZoom / spritePanX / spritePanY 这一套状态，
// 上下限同样是 SPRITE_ZOOM_MIN ~ SPRITE_ZOOM_MAX；
// 缩放焦点落在两指中点：靠同步修 spritePan 把中点底下的那一点钉住，
// 整个捏合过程不跳不抖，松手后保持当前缩放不回弹的说~
var pinchActive = false;       //当前是否正在双指捏合
var pinchIdA = null;           //第一根手指的 identifier
var pinchIdB = null;           //第二根手指的 identifier
var pinchStartDist = 0;        //起始两指距离
var pinchStartZoom = 1;        //起始缩放倍率
var pinchStartPanX = 0;        //起始平移偏移
var pinchStartPanY = 0;
var pinchStartMidX = 0;        //起始两指中点（屏幕坐标）
var pinchStartMidY = 0;

function findTouchById(list, id){
    if(!list){ return null; }
    for(var i = 0; i < list.length; i++){
        if(list[i].identifier === id){ return list[i]; }
    }
    return null;
}
//两指的中点和距离
function pinchMetrics(a, b){
    var dx = a.clientX - b.clientX;
    var dy = a.clientY - b.clientY;
    return {
        dist: Math.sqrt(dx * dx + dy * dy),
        midX: (a.clientX + b.clientX) / 2,
        midY: (a.clientY + b.clientY) / 2
    };
}
//未变换时缩放目标就摆在画布视图正中（缩放也是绕它进行的），这里取这个中心
function viewZoomCenter(){
    var view = document.getElementById("canvasView");
    if(!view){ return {x: 0, y: 0}; }
    var rect = view.getBoundingClientRect();
    return {x: rect.left + rect.width / 2, y: rect.top + rect.height / 2};
}
//点画布里的工具按钮不算捏合（不然点缩放键会被手势抢走）
function pinchIgnoreTarget(target){
    for(var n = target; n && n.nodeType === 1; n = n.parentNode){
        if(n.id === "canvasTools" || n.id === "button_copyResult"){ return true; }
    }
    return false;
}
//捏合开始时如果手型平移正在跑，先把平移收掉，避免两边一起改 spritePan
function cancelViewPanForPinch(){
    if(!isPanningView){ return; }
    isPanningView = false;
    dragOverlay.style.cursor = (isHandMode && isViewZoomMode()) ? "grab" : "";
}
function pinchStart(e){
    if(!isViewZoomMode()){ return; }
    if(pinchIgnoreTarget(e.target)){ return; }
    if(!e.touches || e.touches.length < 2){ return; }
    var a = e.touches[0];
    var b = e.touches[1];
    var m = pinchMetrics(a, b);
    if(!(m.dist > 0)){ return; }
    if(e.cancelable) e.preventDefault();
    cancelViewPanForPinch();
    pinchActive = true;
    pinchIdA = a.identifier;
    pinchIdB = b.identifier;
    pinchStartDist = m.dist;
    pinchStartZoom = spriteZoom;
    pinchStartPanX = spritePanX;
    pinchStartPanY = spritePanY;
    pinchStartMidX = m.midX;
    pinchStartMidY = m.midY;
    //捏合期间关掉 CSS 过渡（复用 .panning），手指才能 1:1 跟手
    document.getElementById("canvasView").classList.add("panning");
}
function pinchMove(e){
    if(!pinchActive){ return; }
    if(!isViewZoomMode()){ pinchEnd(); return; }
    var a = findTouchById(e.touches, pinchIdA);
    var b = findTouchById(e.touches, pinchIdB);
    if(!a || !b){
        //原来那两根手指少了一根：直接收尾，等剩下的手指抬起再重新算，避免跳~
        pinchEnd();
        return;
    }
    var m = pinchMetrics(a, b);
    if(!(m.dist > 0)){ return; }
    if(e.cancelable) e.preventDefault();
    var z = Math.min(SPRITE_ZOOM_MAX, Math.max(SPRITE_ZOOM_MIN, pinchStartZoom * (m.dist / pinchStartDist)));
    var k = z / pinchStartZoom;
    var c = viewZoomCenter();
    //起始时两指中点底下的画布点，相对缩放中心的偏移是 (M0 - C) - pan0；
    //乘上 k 后要让它落在现在的两指中点 M 下面，所以新的 pan 是
    //  pan' = (M - C) - ((M0 - C) - pan0) * k
    var panX = (m.midX - c.x) - ((pinchStartMidX - c.x) - pinchStartPanX) * k;
    var panY = (m.midY - c.y) - ((pinchStartMidY - c.y) - pinchStartPanY) * k;
    spriteZoom = z;
    var pos = clampSpritePan(panX, panY);
    spritePanX = pos.x;
    spritePanY = pos.y;
    applySpriteZoom();
    showZoomHint();
}
function pinchEnd(){
    if(!pinchActive){ return; }
    pinchActive = false;
    pinchIdA = null;
    pinchIdB = null;
    //手型平移还占着 .panning 就先留着；没有的话把过渡恢复
    if(!isPanningView){
        document.getElementById("canvasView").classList.remove("panning");
    }
}
//手势监听挂在 #canvasView 上：手型平移的 dragOverlay 是它的子节点，触摸照样冒泡上来~
//单指一根都不碰，原来的拖动 / 点击选中照旧走各自的处理，不会被误判成捏合
var scrubCanvasView = document.getElementById("canvasView");
scrubCanvasView.addEventListener("touchstart", function(e){
    if(!isViewZoomMode()){ return; }
    if(e.touches && e.touches.length >= 2){
        if(!pinchActive){ pinchStart(e); }
        else if(e.cancelable){ e.preventDefault(); }
    }
}, {passive: false});
scrubCanvasView.addEventListener("touchmove", function(e){
    if(pinchActive){ pinchMove(e); }
}, {passive: false});
window.addEventListener("touchend", function(e){
    if(!pinchActive){ return; }
    if(!e.touches || e.touches.length < 2
        || !findTouchById(e.touches, pinchIdA) || !findTouchById(e.touches, pinchIdB)){
        pinchEnd();
    }
});
window.addEventListener("touchcancel", function(e){
    if(!pinchActive){ return; }
    if(!e.touches || e.touches.length < 2
        || !findTouchById(e.touches, pinchIdA) || !findTouchById(e.touches, pinchIdB)){
        pinchEnd();
    }
});
updateZoomControls(); //初始为完整立绘模式，显示右下角工具按钮
function copyResultByWebApi(dataUrl){
    if(!navigator.clipboard || typeof ClipboardItem === "undefined"){
        tip("当前环境不支持复制图片");
        return;
    }
    fetch(dataUrl).then(function(res){ return res.blob(); }).then(function(blob){
        return navigator.clipboard.write([new ClipboardItem({"image/png": blob})]);
    }).then(function(){
        tip("已复制成品图到剪贴板");
    }).catch(function(err){
        console.error(err);
        tip("复制失败，可以先用「导出」保存图片");
    });
}
function copyResultImage(){
    if(!isWebView2Desktop){ return; }
    if(nowMode == "lip"){ return; }
    var dataUrl = getResultPngDataUrl();
    var base64 = dataUrl.substring(dataUrl.indexOf(",") + 1);
    var bridge = getZunzunBridge();
    if(bridge && typeof bridge.CopyPng === "function"){
        try{
            var ret = bridge.CopyPng(base64); //原生剪贴板，最稳
            if(ret && typeof ret.then === "function"){
                ret.then(function(){
                    tip("已复制成品图到剪贴板");
                }, function(err){
                    console.error(err);
                    copyResultByWebApi(dataUrl); //桥调用失败时退回网页剪贴板
                });
            }else{
                tip("已复制成品图到剪贴板");
            }
            return;
        }catch(err){
            console.error(err);
        }
    }
    copyResultByWebApi(dataUrl);
}
//把当前成品图以 PNG 文件的形式拖出：
//Chromium 的 DownloadURL 拖出的是虚拟文件，资源管理器能识别并另存，但剪映/Premiere 等只接受真实文件路径，
//所以改为把图片交给宿主（WPF）落临时 PNG 并用标准文件拖放（CF_HDROP），页面侧不再使用 DownloadURL
img_canvasResult.addEventListener("dragstart", function(e){
    if(!isWebView2Desktop || nowMode == "lip" || isHandMode){
        e.preventDefault();
        return;
    }
    var dataUrl = getResultPngDataUrl();
    var fileName = getResultFileName();
    var bridge = getZunzunBridge();
    var dragByHost = false;
    if(bridge && typeof bridge.StartDragPng === "function"){
        try{
            var base64 = dataUrl.substring(dataUrl.indexOf(",") + 1);
            var ret = bridge.StartDragPng(base64, fileName); //宿主负责写临时文件并启动系统拖放
            if(ret && typeof ret.then === "function"){
                ret.then(function(){}, function(err){ console.error(err); });
            }
            dragByHost = true;
        }catch(err){
            console.error(err);
        }
    }
    if(dragByHost){
        e.preventDefault(); //阻止 Chromium 自带的虚拟文件拖放，由宿主接管
        return;
    }
    //宿主不可用时退回旧方案：至少还能拖到桌面另存
    try{
        e.dataTransfer.effectAllowed = "copy";
        e.dataTransfer.setData("DownloadURL", "image/png:" + fileName + ":" + dataUrl);
        e.dataTransfer.setData("text/plain", fileName);
    }catch(err){
        console.error(err);
        e.preventDefault();
        tip("当前环境不支持拖出图片");
    }
});
//拦截原生图片拖拽和长按菜单；电脑端只放行成品图的拖出（手型平移时不放行）
window.addEventListener("dragstart", function(e){
    if(isWebView2Desktop && e.target === img_canvasResult && nowMode != "lip" && !isHandMode){
        return;
    }
    e.preventDefault();
});
dragOverlay.addEventListener("contextmenu", function(e){ e.preventDefault(); });
img_canvasResult.addEventListener("contextmenu", function(e){ e.preventDefault(); });

//表情包模式下成品图被手势层盖住：按住 Alt 时让手势层暂时不接收鼠标，才能从图片开始拖出
function setBqbDragOutMode(on){
    if(!isWebView2Desktop || nowMode != "bqb"){ return; }
    dragOverlay.style.pointerEvents = on ? "none" : "";
}
window.addEventListener("keydown", function(e){
    if(e.key === "Alt"){ setBqbDragOutMode(true); }
});
window.addEventListener("keyup", function(e){
    if(e.key === "Alt"){ setBqbDragOutMode(false); }
});
window.addEventListener("blur", function(){ setBqbDragOutMode(false); });
