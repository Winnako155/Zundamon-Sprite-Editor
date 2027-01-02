/* ============================================================
   Material Design 2 水波纹（全项目共用，一套实现管所有按钮）
   - 用 document 级事件委托找按钮，不给任何按钮单独绑事件；
     页面后面动态生成的按钮也能自动吃到波纹的说~
   - 从实际点击 / 触摸点开始扩散，圆半径按离按钮最远的角来算，
     保证一定能铺到边；波纹层用完就删，连点也不会留下残留节点
   - 只监听 pointerdown / pointermove 这些被动事件（passive），
     不 preventDefault、不 stopPropagation、不抢指针捕获，
     所以立绘调整、蓝图节点那些拖拽操作完全不会被波纹拦住
   - 鼠标连点、长按会及时收掉波纹；失焦、指针离开、窗口切走、
     按住拖拽 / 滑动超过阈值都改成短促渐隐，不再瞬删；
     只有 pointercancel / touchcancel 这种彻底作废的情况立刻清除~
   - prefers-reduced-motion 开启时直接不创建波纹（也不玩渐隐）
   ============================================================ */
(function () {
    'use strict';

    var XHTML_NS = 'http://www.w3.org/1999/xhtml';
    // 所有可点的按钮类元素共用这一份选择器：原生 button 一网打尽，
    // 剩下语义 / 结构不同的卡片、标签行、折叠标题、模式选择图再单独列出来~
    var HOST_SELECTOR = [
        'button',
        '[role="button"]',
        'label.settingsRowSwitch',
        '.item',
        '.rowList_Item',
        '.switchLabel',
        '.zseAdjustItem',
        '.zseMutexApiSignature',
        'summary',
        '#dialogView_mode img'
    ].join(',');

    // 没法往里塞子节点的空元素（目前只用到模式选择图片），换一种挂法
    var VOID_TAGS = {
        IMG: true, INPUT: true, BR: true, HR: true, AREA: true,
        EMBED: true, SOURCE: true, TRACK: true, WBR: true
    };

    var MOVE_LIMIT = 10;          // 指针移动超过这个距离就当拖拽 / 滑动，直接收掉波纹
    var RIPPLE_DURATION = 520;    // 与 ripple.css 里 zseRippleGrow 的时长保持一致
    var FADE_OUT_DURATION = 180;  // 被动结束后的渐隐时长，与 ripple.css 里 zseRippleFade 对齐~
    var CLEANUP_GRACE = 160;      // animationend / transitionend 万一没来的兜底清理延迟
    var MAX_LIVE_RIPPLES = 12;    // 极端狂点时的保护上限，超过先把最早那层收掉

    var motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    var pressMap = {};            // 当前按住还没松开的指针：key -> { ripple, startX, startY }
    var liveRipples = [];         // 还在播放 / 淡出的波纹记录，统一兜底清理

    function reducedMotion() {
        return !!(motionQuery && motionQuery.matches);
    }

    function clamp(value, min, max) {
        return value < min ? min : (value > max ? max : value);
    }

    // 自己实现 closest 兜底：老 WebView 的 SVG 元素上 closest 可能不灵~
    function closest(el, selector) {
        if (!el || el.nodeType !== 1) { return null; }
        if (el.closest) {
            try { return el.closest(selector); } catch (e) { /* 落回手动冒泡 */ }
        }
        var matches = el.matches || el.webkitMatchesSelector || el.msMatchesSelector || el.mozMatchesSelector;
        while (el && el.nodeType === 1) {
            if (matches) {
                try {
                    if (matches.call(el, selector)) { return el; }
                } catch (e2) {
                    return null;
                }
            }
            el = el.parentElement || el.parentNode;
        }
        return null;
    }

    // 输入框、文本域、下拉框、可编辑区里不冒波纹，输入文字和选字照旧~
    function isFormField(el) {
        var cur = el;
        while (cur && cur.nodeType === 1) {
            var tag = cur.tagName;
            if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || tag === 'OPTION') { return true; }
            if (cur.isContentEditable) { return true; }
            cur = cur.parentElement || cur.parentNode;
        }
        return false;
    }

    function findHost(target) {
        if (!target || target.nodeType !== 1) { return null; }
        if (isFormField(target)) { return null; }
        var host = closest(target, HOST_SELECTOR);
        if (!host) { return null; }
        if (host.disabled || host.getAttribute('aria-disabled') === 'true') { return null; }
        if (host.hasAttribute('data-zse-no-ripple')) { return null; }
        // SVG 元素（比如蓝图连线）塞不了 HTML 覆盖层，直接跳过，免得干扰它们的点击 / 拖拽~
        if (host.namespaceURI && host.namespaceURI !== XHTML_NS) { return null; }
        return host;
    }

    function isVoidHost(host) {
        return !!VOID_TAGS[host.tagName];
    }

    // 普通按钮：把裁剪层直接塞进宿主里，天然跟着按钮圆角、滚动和显隐一起走~
    function createHostLayer(host, hostStyle) {
        var layer = document.createElement('span');
        layer.className = 'zseRippleLayer';
        layer.setAttribute('aria-hidden', 'true');
        // 只有原本 static 的宿主才补 position: relative，绝对定位的按钮保持原样~
        if (!hostStyle || hostStyle.position === 'static') {
            host.classList.add('zseRippleHost');
        }
        host.appendChild(layer);
        return layer;
    }

    // 空元素（img 等）没法当容器：在它的定位父级里盖一块同位置同圆角的裁剪层，
    // 父级也没定位时最后退回视口固定层，总之不去改按钮自己的样式~
    function createVoidLayer(host, rect, hostStyle) {
        var layer = document.createElement('span');
        layer.className = 'zseRippleLayer';
        layer.setAttribute('aria-hidden', 'true');
        layer.style.right = 'auto';
        layer.style.bottom = 'auto';

        var parent = host.parentNode;
        var parentStyle = (parent && parent.nodeType === 1 && window.getComputedStyle)
            ? window.getComputedStyle(parent) : null;
        if (parent && parent.nodeType === 1 && parent !== document.body && parentStyle && parentStyle.position !== 'static') {
            var pRect = parent.getBoundingClientRect();
            layer.style.position = 'absolute';
            // absolute 子节点的坐标系是父级 padding box，还要把滚动偏移补回来~
            layer.style.left = (rect.left - pRect.left - (parent.clientLeft || 0) + (parent.scrollLeft || 0)) + 'px';
            layer.style.top = (rect.top - pRect.top - (parent.clientTop || 0) + (parent.scrollTop || 0)) + 'px';
            layer.style.width = rect.width + 'px';
            layer.style.height = rect.height + 'px';
            layer.style.borderRadius = (hostStyle && hostStyle.borderRadius) || '0';
            layer.style.color = (hostStyle && hostStyle.color) || '';
            layer.style.zIndex = '1';
            parent.appendChild(layer);
            return layer;
        }

        layer.style.position = 'fixed';
        layer.style.left = rect.left + 'px';
        layer.style.top = rect.top + 'px';
        layer.style.width = rect.width + 'px';
        layer.style.height = rect.height + 'px';
        layer.style.borderRadius = (hostStyle && hostStyle.borderRadius) || '0';
        layer.style.color = (hostStyle && hostStyle.color) || '';
        layer.style.zIndex = '11500'; // 高于各弹窗层（100xx 那一档），低于 loading 弹窗（12000）~
        document.body.appendChild(layer);
        return layer;
    }

    function removeRipple(rec) {
        if (!rec || rec.removed) { return; }
        rec.removed = true;
        if (rec.timer) {
            clearTimeout(rec.timer);
            rec.timer = 0;
        }
        var layer = rec.layer;
        if (layer && layer.parentNode) { layer.parentNode.removeChild(layer); }
        var idx = liveRipples.indexOf(rec);
        if (idx >= 0) { liveRipples.splice(idx, 1); }
    }

    // 被动结束（失焦 / 指针离开 / 窗口切走 / 同按钮连点顶掉上一发）时别瞬删：
    // 先把当前这一帧的透明度冻住，再过渡到 0，过渡完才收节点，
    // 看着就像波纹自己散掉一样，没那么生硬的说~
    function fadeRipple(rec) {
        if (!rec || rec.removed || rec.fading) { return; }
        if (reducedMotion()) { removeRipple(rec); return; }
        rec.fading = true;
        if (rec.timer) {
            clearTimeout(rec.timer);
            rec.timer = 0;
        }
        var wave = rec.wave;
        if (wave) {
            var frozenOpacity = '';
            var frozenTransform = '';
            if (window.getComputedStyle) {
                try {
                    var waveStyle = window.getComputedStyle(wave);
                    frozenOpacity = waveStyle.opacity;
                    frozenTransform = waveStyle.transform;
                } catch (e) { frozenOpacity = ''; frozenTransform = ''; }
            }
            // 关键点：停掉生长动画时要把 transform 也冻在当前这一帧！
            // 不然会掉回 CSS 里的 scale(0)，波纹啪一下缩没，看着就像被瞬间删掉一样，
            // 明明节点和透明度过渡都还在的说~
            wave.style.animation = 'none';
            if (frozenTransform && frozenTransform !== 'none') {
                wave.style.transform = frozenTransform;
            }
            if (frozenOpacity !== '' && isFinite(parseFloat(frozenOpacity))) {
                wave.style.opacity = frozenOpacity;
            }
            wave.classList.add('zseRippleFade');
            // 强制一次回流，让浏览器把冻住的透明度和尺寸当成过渡起点~
            void wave.offsetWidth;
            wave.style.opacity = '0';
        }
        // 正常情况下 transitionend 就收尾了，这里只兜底过渡没触发（或被动画取消打断）的情况~
        rec.timer = setTimeout(function () { removeRipple(rec); }, FADE_OUT_DURATION + CLEANUP_GRACE);
    }

    function spawnRipple(host, clientX, clientY) {
        var rect = host.getBoundingClientRect();
        if (!rect || rect.width <= 0 || rect.height <= 0) { return null; }
        var hostStyle = window.getComputedStyle ? window.getComputedStyle(host) : null;
        var layer;
        var x, y, radius;

        if (isVoidHost(host)) {
            layer = createVoidLayer(host, rect, hostStyle);
            if (!layer) { return null; }
            var layerRect = layer.getBoundingClientRect();
            var lw = layerRect.width || rect.width;
            var lh = layerRect.height || rect.height;
            x = clientX - layerRect.left;
            y = clientY - layerRect.top;
            var px = clamp(x, 0, lw);
            var py = clamp(y, 0, lh);
            var dx = Math.max(px, lw - px);
            var dy = Math.max(py, lh - py);
            radius = Math.sqrt(dx * dx + dy * dy) + 2;
        } else {
            layer = createHostLayer(host, hostStyle);
            // 用按钮内部布局尺寸来算圆的大小：按钮 press 时可能 scale(0.95) 这类缩放，
            // 直接拿屏幕矩形算会在缩小后盖不满边角，所以先换算回内部坐标~
            var scaleX = (host.offsetWidth > 0) ? (rect.width / host.offsetWidth) : 1;
            var scaleY = (host.offsetHeight > 0) ? (rect.height / host.offsetHeight) : 1;
            if (!scaleX || !isFinite(scaleX)) { scaleX = 1; }
            if (!scaleY || !isFinite(scaleY)) { scaleY = 1; }
            var borderLeft = parseFloat(hostStyle && hostStyle.borderLeftWidth) || 0;
            var borderTop = parseFloat(hostStyle && hostStyle.borderTopWidth) || 0;
            var innerW = host.clientWidth || Math.round(rect.width / scaleX);
            var innerH = host.clientHeight || Math.round(rect.height / scaleY);
            x = (clientX - rect.left) / scaleX - borderLeft;
            y = (clientY - rect.top) / scaleY - borderTop;
            var cx = clamp(x, 0, innerW);
            var cy = clamp(y, 0, innerH);
            var ddx = Math.max(cx, innerW - cx);
            var ddy = Math.max(cy, innerH - cy);
            radius = Math.sqrt(ddx * ddx + ddy * ddy) + 2;
        }

        var wave = document.createElement('span');
        wave.className = 'zseRippleWave';
        wave.setAttribute('aria-hidden', 'true');
        wave.style.width = (radius * 2) + 'px';
        wave.style.height = (radius * 2) + 'px';
        wave.style.left = x + 'px';
        wave.style.top = y + 'px';

        var rec = { layer: layer, wave: wave, timer: 0, removed: false, fading: false, host: host };
        var onEnd = function () {
            // 开始淡出后我们把生长动画停掉了，这时候的 animationend / cancel 不算数，
            // 交给过渡结束和兜底定时器收尾，别把渐隐截断成瞬删~
            if (rec.fading) { return; }
            removeRipple(rec);
        };
        var onFaded = function (ev) {
            if (!rec.fading) { return; }
            if (ev && ev.propertyName && ev.propertyName !== 'opacity') { return; }
            removeRipple(rec);
        };
        wave.addEventListener('animationend', onEnd);
        wave.addEventListener('animationcancel', onEnd);
        wave.addEventListener('transitionend', onFaded);
        layer.appendChild(wave);

        // 每次点击只建「裁剪层 + 波纹圆」两个小节点，动画结束或兜底定时器到点就一起清掉~
        rec.timer = setTimeout(onEnd, RIPPLE_DURATION + CLEANUP_GRACE);
        liveRipples.push(rec);
        if (liveRipples.length > MAX_LIVE_RIPPLES) {
            removeRipple(liveRipples[0]);
        }
        return rec;
    }

    // 把一个宿主上还在播的波纹都改成渐隐：失焦、同按钮连点时用~
    function fadeHostRipples(host) {
        if (!host) { return; }
        // 先拷一份再遍历：淡出过程里 liveRipples 会增删，直接遍历容易漏~
        var list = liveRipples.slice();
        for (var i = 0; i < list.length; i++) {
            if (list[i].host === host) { fadeRipple(list[i]); }
        }
    }

    // ---------- 按下 / 移动 / 抬起：每根指针一条记录 ----------
    function startPress(key, target, clientX, clientY) {
        if (reducedMotion()) { return; }
        var host = findHost(target);
        if (!host) { return; }
        if (pressMap[key]) { fadePress(key); }
        // 同一个按钮连点时，把上一发还在播的波纹先淡掉，
        // 免得越叠越多攒出一堆半截残影~
        fadeHostRipples(host);
        var rec = spawnRipple(host, clientX, clientY);
        if (!rec) { return; }
        pressMap[key] = { ripple: rec, startX: clientX, startY: clientY, host: host };
    }

    function movePress(key, clientX, clientY) {
        var press = pressMap[key];
        if (!press) { return; }
        var dx = clientX - press.startX;
        var dy = clientY - press.startY;
        // 触摸滑动列表、按住拖拽超过阈值时也算被动结束，走短促渐隐，
        // 别在按钮外面猛地闪没了；真正作废的情况才在 cancel 里立即清~
        if (dx * dx + dy * dy > MOVE_LIMIT * MOVE_LIMIT) {
            fadePress(key);
        }
    }

    function endPress(key, removeNow) {
        var press = pressMap[key];
        if (!press) { return; }
        delete pressMap[key];
        if (removeNow && press.ripple) { removeRipple(press.ripple); }
    }

    // 指针离开宿主 / 拖拽超过阈值都算被动结束，改走渐隐而不是删掉；
    // 记录先摘掉，防止后面的 pointerout / pointerup 再对它做二次收尾~
    function fadePress(key) {
        var press = pressMap[key];
        if (!press) { return; }
        delete pressMap[key];
        if (press.ripple) { fadeRipple(press.ripple); }
    }

    // 切窗口 / 系统失焦：按住记录清空，场上波纹统一淡出，
    // 免得鼠标在窗口外松开留下一堆不动弹的残影~
    function fadeAllRipples() {
        var keys = [];
        for (var key in pressMap) {
            if (Object.prototype.hasOwnProperty.call(pressMap, key)) { keys.push(key); }
        }
        for (var i = 0; i < keys.length; i++) {
            delete pressMap[keys[i]];
        }
        var list = liveRipples.slice();
        for (var j = 0; j < list.length; j++) {
            fadeRipple(list[j]);
        }
    }

    function isSameHost(host, node) {
        if (!host || !node) { return false; }
        return node === host || !!(host.contains && host.contains(node));
    }

    function bindPointerEvents() {
        document.addEventListener('pointerdown', function (ev) {
            if (ev.pointerType !== 'touch' && ev.button !== 0) { return; }
            // 多指触摸只认第一根手指，捏合 / 双指拖拽时不乱冒波纹~
            if (ev.pointerType === 'touch' && ev.isPrimary === false) { return; }
            startPress('p' + ev.pointerId, ev.target, ev.clientX, ev.clientY);
        }, { passive: true, capture: true });

        document.addEventListener('pointermove', function (ev) {
            movePress('p' + ev.pointerId, ev.clientX, ev.clientY);
        }, { passive: true, capture: true });

        var onEnd = function (ev) {
            endPress('p' + ev.pointerId, ev.type === 'pointercancel');
        };
        document.addEventListener('pointerup', onEnd, { passive: true, capture: true });
        document.addEventListener('pointercancel', onEnd, { passive: true, capture: true });

        // 按住期间指针移出按钮（但还没到拖拽阈值）算被动结束，慢慢淡掉就好；
        // 在按钮内部子元素之间挪来挪去不算离开~
        document.addEventListener('pointerout', function (ev) {
            var press = pressMap['p' + ev.pointerId];
            if (!press || !press.host) { return; }
            if (isSameHost(press.host, ev.relatedTarget)) { return; }
            fadePress('p' + ev.pointerId);
        }, { passive: true, capture: true });
    }

    // 老内核没有 PointerEvent 时退回 touch + mouse 两套被动监听
    function bindFallbackEvents() {
        var lastTouchAt = 0;

        document.addEventListener('touchstart', function (ev) {
            lastTouchAt = Date.now();
            if (ev.touches.length !== 1) { return; }
            var touch = ev.changedTouches[0] || ev.touches[0];
            if (!touch) { return; }
            startPress('t' + touch.identifier, ev.target, touch.clientX, touch.clientY);
        }, { passive: true, capture: true });

        document.addEventListener('touchmove', function (ev) {
            for (var i = 0; i < ev.changedTouches.length; i++) {
                var touch = ev.changedTouches[i];
                movePress('t' + touch.identifier, touch.clientX, touch.clientY);
            }
        }, { passive: true, capture: true });

        var onTouchEnd = function (ev) {
            for (var i = 0; i < ev.changedTouches.length; i++) {
                var touch = ev.changedTouches[i];
                endPress('t' + touch.identifier, ev.type === 'touchcancel');
            }
        };
        document.addEventListener('touchend', onTouchEnd, { passive: true, capture: true });
        document.addEventListener('touchcancel', onTouchEnd, { passive: true, capture: true });

        document.addEventListener('mousedown', function (ev) {
            if (ev.button !== 0) { return; }
            // 触摸后浏览器补发的那串鼠标事件不再重播一遍波纹~
            if (Date.now() - lastTouchAt < 700) { return; }
            if (ev.sourceCapabilities && ev.sourceCapabilities.firesTouchEvents) { return; }
            startPress('mouse', ev.target, ev.clientX, ev.clientY);
        }, { passive: true, capture: true });

        document.addEventListener('mousemove', function (ev) {
            movePress('mouse', ev.clientX, ev.clientY);
        }, { passive: true, capture: true });
        document.addEventListener('mouseup', function () {
            endPress('mouse', false);
        }, { passive: true, capture: true });

        // 老内核没有 pointerout，用 mouseout 兜底判断鼠标是不是真离开按钮了~
        document.addEventListener('mouseout', function (ev) {
            var press = pressMap.mouse;
            if (!press || !press.host) { return; }
            if (isSameHost(press.host, ev.relatedTarget)) { return; }
            fadePress('mouse');
        }, { passive: true, capture: true });
    }

    if (window.PointerEvent) {
        bindPointerEvents();
    } else {
        bindFallbackEvents();
    }
    // 按钮失焦时把它的波纹短促淡掉，快速切换焦点也不会攒下一堆残影；
    // 焦点只是在同一个宿主内部挪（比如子元素之间）就不打断~
    document.addEventListener('focusout', function (ev) {
        var host = closest(ev.target, HOST_SELECTOR);
        if (!host) { return; }
        if (isSameHost(host, ev.relatedTarget)) { return; }
        fadeHostRipples(host);
    }, { passive: true, capture: true });
    // 窗口失焦 / 切走同样走渐隐收尾~
    window.addEventListener('blur', fadeAllRipples);
})();
