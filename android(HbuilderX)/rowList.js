function clearAllLists(){
    for(let i of allRowLists){
        i.remove();
        i.theTitle.remove();
    }
    allRowLists = [];
}

function rowList_init(titleText,isAbleToSelectMulti = false,bin,addLocation = "#setView") {
    var title = document.createElement("p"); //创建列表标题
    title.innerText = titleText; //设置标题文本
    title.style.fontSize = "20px"; //设置标题字体大小
    title.style.margin = "5px 0"; //设置标题外边距
    title.id = "text_"+titleText;
    document.querySelector(addLocation).appendChild(title); //将标题添加到视图中
    let rowList = document.createElement("div");  //创建列表容器
    rowList.classList.add("rowList"); //添加列表容器名
    rowList.id = titleText;
    rowList.theTitle = title;
    rowList.addLocation = addLocation;
    allRowLists.push(rowList);
    document.querySelector(addLocation).appendChild(rowList); //将列表容器添加到视图中
    rowList.items = []; //选中的项数组
    rowList.multiSelectDefault = isAbleToSelectMulti; //记录立绘脚本原本设置的多选状态
    //“自动适配人物图层”关闭时，所有列表都强制可多选
    rowList.isAbleToSelectMulti = isAbleToSelectMulti || !actorHooksEnabled;

    for (let i of bin) { //遍历数据数组
        rowList_addItem(i.img, i.name,i.id,i.x,i.y,i.width,i.height,rowList); //添加列表项
        //结构脚本可选声明 psdName（PSD 里的完整图层路径），导入 PSD 时用来精确对位
        rowList.items[rowList.items.length - 1].psdName = i.psdName || "";
    }
}

function rowList_addItem(imgSrc,nameText,id,x,y,width,height,addTarget) { 
    let rowList_Item = document.createElement("div");  //创建列表项容器
    rowList_Item.id = id;
    rowList_Item.classList.add("rowList_Item"); //添加列表项容器名
    let imgEl = document.createElement("img"); //创建图片元素
    imgEl.src = imgSrc; //设置图片源
    rowList_Item.appendChild(imgEl); //将图片元素添加到列表项容器中
    rowList_Item.isSelected = false; //是否选中
    rowList_Item.x = x; //设置x坐标
    rowList_Item.y = y; //设置y坐标
    rowList_Item.width = width; //设置宽度
    rowList_Item.height = height; //设置高度
    rowList_Item.img = imgSrc; //设置图片源
    rowList_Item.name = nameText; //设置名称文本
    addTarget.items.push(rowList_Item); //将当前项添加到选中的项数组中
    let nameEl = document.createElement("p"); //创建名称元素
    nameEl.innerText = nameText; //设置名称文本
    nameEl.style.fontSize = "14px"; //设置名称字体大小
    rowList_Item.appendChild(nameEl); //将名称元素添加到列表项容器中
    addTarget.appendChild(rowList_Item); //将列表项容器添加到目标容器中
    rowList_Item.addEventListener("click", function() {                                                                                                                                                                                                                                                                                                                                                                                                                                                              
        rowList_update(this,addTarget);
    });
}
var tempRes = [];
//老规则：分组 id 以「嘴巴 / 嘴 / 口」开头就当成嘴部分组~
function rowList_isMouthId(id){
    var text = String(id == null ? "" : id);
    return text.indexOf("嘴巴") === 0 || text.indexOf("嘴") === 0 || text.indexOf("口") === 0;
}
//判断是不是嘴部分组：优先认调整页标记的结果，没有标记时退回老的 id 前缀匹配~
function rowList_isMouthList(addTarget){
    if (!addTarget) { return false; }
    if (typeof addTarget.mouthMarked === "boolean") { return addTarget.mouthMarked; }
    return rowList_isMouthId(addTarget.id);
}
//老规则：分组 id 以「眼睛 / Eye」开头就当成眼睛分组，给自动眨眼兜底用~
//眼框 / 眼睛特效 / 自定义眼睛配件不算，把睁闭眼拆成「眼睛（闭合）」的也不算~
function rowList_isEyeId(id){
    var text = String(id == null ? "" : id);
    if (!text) { return false; }
    if (text.indexOf("眼睛") !== 0 && text.indexOf("Eye") !== 0) { return false; }
    if (text.indexOf("眶") >= 0 || text.indexOf("特效") >= 0 || text.indexOf("配件") >= 0 || text.indexOf("闭合") >= 0) { return false; }
    return true;
}
//判断是不是眼睛分组：优先认调整页标记的结果（可以标记多组），没有标记时退回老的 id 规则~
function rowList_isEyeList(addTarget){
    if (!addTarget) { return false; }
    if (typeof addTarget.eyeMarked === "boolean") { return addTarget.eyeMarked; }
    return rowList_isEyeId(addTarget.id);
}
function rowList_update(thisItem,addTarget){
    // UST 开着时对口型模式的嘴巴分组压灰锁住，点击和自动逻辑都别改它的勾选~
    if(addTarget && addTarget.classList && addTarget.classList.contains("lipUstMouthLocked")){ return; }
    var allowMulti;
    if (typeof zsePreviewMode !== "undefined" && zsePreviewMode) {
        //「预览」页签按草稿里的分组多选设置严格单选 / 多选，没开多选的分组只留一个~
        allowMulti = !!addTarget.multiSelectDefault;
    }
    else{
        //主编辑区按分组自己的多选设置来：rowList_init 里没开多选的分组只留一个，
        //开了「自动适配人物图层」才按脚本设置限制，关掉后 refreshRowListMultiSelect 会把所有分组放开多选~
        allowMulti = !!addTarget.isAbleToSelectMulti;
    }
    if(allowMulti){
        if(!thisItem.isSelected){
            thisItem.isSelected = true; //设置为选中
        }
        else{
            thisItem.isSelected = false; //设置为未选中
        }
    }
    else{
        for(let i of addTarget.items){
            if(i !== thisItem){
                i.isSelected = false; //设置为未选中
            }
        }
        if(!thisItem.isSelected){
            thisItem.isSelected = true; //设置为选中
        }
        else{
            thisItem.isSelected = false; //设置为未选中
        }
    }
    for (let i of addTarget.items) {
        if(i.isSelected){
            i.style.setProperty("background-color", "var(--color-primary)");
            i.style.color = "#fff";
        }
        else{
            i.style.backgroundColor = "";
            i.style.color = "";
        }
    }
    thisItem.addTarget = addTarget;
    if(addTarget.addLocation == "#setView"){
        isAbleToUse(thisItem);
        render();
    }
    //对口型模式：第一次点击嘴部集合时弹一次使用提示（具体判断在 lipSync.js）
    if(typeof lipOnMouthListClicked === "function"){ lipOnMouthListClicked(addTarget); }
}

//根据“自动适配人物图层”开关刷新所有列表的多选状态：
//开启时恢复各列表原本的设置，关闭时全部强制多选
function refreshRowListMultiSelect(){
    for(let i of allRowLists){
        if(!i){ continue; }
        i.isAbleToSelectMulti = !!i.multiSelectDefault || !actorHooksEnabled;
    }
}

//关闭“自动适配人物图层”后调用：把被立绘逻辑隐藏的集合全部重新显示出来
//同时去掉隐藏时追加的“（xxx后使用）”标题提示
function showAllRowListsByActorHook(){
    for(let i of allRowLists){
        if(!i){ continue; }
        i.theTitle.innerText = i.theTitle.innerText.replace(/（[^（）]*后使用）/g, "");
        i.theTitle.style.display = "";
        i._tempState = []; //隐藏时缓存的选中项不再恢复，交给用户重新选择
        if(i.style.display === "none"){
            i.style.display = "flex";
        }
    }
}

// ============================================================
// 闭眼元素的有序列表（和旧版「单个元素标记」兼容）
// 老版本只在元素自己身上写 closedEye: true，表示唯一那张闭眼帧；
// 新版本把多个闭眼元素按播放顺序存进分组级的 closedEyes 数组。
// 读取时新数组优先；没有这个字段就退回老标记，按元素顺序当成只有那一项的说~
// ============================================================
// 元素在配置里的稳定键：内置立绘用 ref，自定义 PSD 用 layerIndex~
function rowList_closedEyeKey(item){
    if(!item){ return null; }
    if(item.ref != null && String(item.ref) !== ""){ return item.ref; }
    if(item.layerIndex != null && String(item.layerIndex) !== ""){ return item.layerIndex; }
    return null;
}

// 从保存的数据里还原有序闭眼列表：返回按播放顺序排好的元素对象数组~
function rowList_readClosedEyes(items, savedOrder, keyOf){
    items = Array.isArray(items) ? items : [];
    var getKey = (typeof keyOf === "function") ? keyOf : rowList_closedEyeKey;
    var result = [];
    function pushItem(it){
        if(it && result.indexOf(it) < 0){ result.push(it); }
    }
    if(Array.isArray(savedOrder)){
        for(var i = 0; i < savedOrder.length; i++){
            var want = String(savedOrder[i]);
            for(var j = 0; j < items.length; j++){
                var key = getKey(items[j]);
                if(key != null && String(key) === want){ pushItem(items[j]); break; }
            }
        }
        return result;
    }
    // 旧记录没有有序列表，只有元素上的 closedEye 单值标记：按元素顺序收进列表~
    for(var k = 0; k < items.length; k++){
        if(items[k] && items[k].closedEye){ pushItem(items[k]); }
    }
    return result;
}

// 把有序闭眼列表写成可保存的键数组，数组顺序就是眨眼时的播放顺序~
function rowList_closedEyeKeys(items, keyOf){
    var getKey = (typeof keyOf === "function") ? keyOf : rowList_closedEyeKey;
    var keys = [];
    var list = Array.isArray(items) ? items : [];
    for(var i = 0; i < list.length; i++){
        var key = getKey(list[i]);
        if(key != null && String(key) !== ""){ keys.push(key); }
    }
    return keys;
}

// 让元素上的旧字段 closedEye 跟有序列表保持同步，老版本读新记录也能认出闭眼元素~
function rowList_syncClosedEyeFlags(items, orderedItems){
    var list = Array.isArray(items) ? items : [];
    var ordered = Array.isArray(orderedItems) ? orderedItems : [];
    for(var i = 0; i < list.length; i++){
        if(list[i]){ list[i].closedEye = ordered.indexOf(list[i]) >= 0; }
    }
}