/* ============================================================
   右上角提示（toast）
   进场：只做从右往左的水平位移（主题色铺开 → 白色内容面铺开 → 文字出现）
   退场：原地滑出屏幕右侧、自身位置不变
   补位：等退场动画播完，其余提示再依次上移补位
   ============================================================ */

/* 按 DOM 顺序依次排布所有提示（退场中的不参与补位）
   提示高度随文案行数变化，所以按实际高度累加位置 */
function tipLayout(){
    var list = document.querySelectorAll('.tipView:not(.tipViewOut)');
    var top = 0;
    for(var i = 0; i < list.length; i++){
        list[i].style.top = top + 'px';
        top += list[i].offsetHeight + 10; /* 相邻提示之间留 10px 间距 */
    }
}

function tip(content, time = 2000, color){
    console.log("[tip]", content);
    var tipList = document.querySelector('.tipList');
    if(!tipList){ return; }
    var tipView = document.createElement('div');
    tipView.classList.add('tipView');
    // 指定了颜色（如错误提示的红色）就覆盖强调色，否则跟随全局主题色
    if(color){ tipView.style.setProperty('--tip-accent', color); }
    tipView.innerHTML = '<div class="tipContent"><p>' + content + '</p></div>';
    // 首次定位不要过渡，否则会多出一段纵向位移动画
    tipView.style.transition = 'none';
    tipList.appendChild(tipView);
    tipLayout();
    // 强制一次重排，让初始位置先生效，再把过渡还给 CSS
    void tipView.offsetHeight;
    tipView.style.transition = '';
    // 第一段：面板从右侧滑入，此时整条是主题色背景
    setTimeout(function(){
        tipView.style.transform = 'translateX(0)';
        // 第二段：白色内容面铺开、文字浮现（由 CSS 的延迟控制）
        tipView.classList.add('tipViewOn');
    }, 50);
    setTimeout(function(){
        // 退场：原地滑出屏幕右侧，不再带动自身位置
        tipView.classList.add('tipViewOut');
        tipView.classList.remove('tipViewOn');
        tipView.style.transform = 'translateX(100%)';
        setTimeout(function(){
            tipView.remove();
            // 等这条播完退场动画，其余提示再开始补位
            tipLayout();
        }, 480);
    }, time);
}
