/* ============================================================
   主题切换：跟随系统 / 浅色 / 深色
   - 选择结果存 localStorage（键 zse-theme）
   - 解析成 light|dark 写到 <html data-theme>，CSS 只认这个属性
   - 顶栏 #button_theme 循环切换；系统主题变化时，auto 模式自动跟随
   ============================================================ */
(function () {
    'use strict';

    var KEY = 'zse-theme';
    var ORDER = ['auto', 'light', 'dark'];
    var ICON = { auto: '◐', light: '☀', dark: '🌙' };
    var LABEL = { auto: '主题：跟随系统', light: '主题：浅色', dark: '主题：深色' };
    var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function stored() {
        try {
            var v = localStorage.getItem(KEY);
            return ORDER.indexOf(v) >= 0 ? v : 'auto';
        } catch (e) {
            return 'auto';
        }
    }

    function systemDark() {
        return !!(media && media.matches);
    }

    function resolve(mode) {
        return mode === 'auto' ? (systemDark() ? 'dark' : 'light') : mode;
    }

    function paint(mode) {
        var root = document.documentElement;
        root.setAttribute('data-theme', resolve(mode));
        root.setAttribute('data-theme-mode', mode);
    }

    function syncButton(mode) {
        var btn = document.getElementById('button_theme');
        if (!btn) return;
        btn.textContent = ICON[mode] || ICON.auto;
        btn.title = (LABEL[mode] || LABEL.auto) + '（点击切换）';
    }

    function set(mode, animate) {
        if (ORDER.indexOf(mode) < 0) mode = 'auto';
        try { localStorage.setItem(KEY, mode); } catch (e) { /* 隐私模式下写不进去就用默认的跟随系统 */ }
        if (animate) {
            document.documentElement.classList.add('theme-anim');
            setTimeout(function () { document.documentElement.classList.remove('theme-anim'); }, 220);
        }
        paint(mode);
        syncButton(mode);
    }

    function cycle() {
        var cur = document.documentElement.getAttribute('data-theme-mode') || stored();
        set(ORDER[(ORDER.indexOf(cur) + 1) % ORDER.length], true);
    }

    // 预览区的占位图（res/no-image.png）是深绿字压在透明底上，深色模式下会糊掉。
    // 给它挂 .isPlaceholder，theme.css 里只对这一态做提亮；换成真实立绘后自动摘掉。
    function markPlaceholder() {
        var img = document.getElementById('img_canvasResult');
        if (!img) return;
        var sync = function () {
            var isPlaceholder = /no-image\.png(\?|$)/.test(img.getAttribute('src') || '');
            img.classList.toggle('isPlaceholder', isPlaceholder);
        };
        sync();
        if (window.MutationObserver) {
            new MutationObserver(sync).observe(img, { attributes: true, attributeFilter: ['src'] });
        }
    }

    // 首次进入：head 里的内联脚本已经先刷过一遍，这里补上按钮上的图标与提示
    function init() {
        var mode = stored();
        paint(mode);
        syncButton(mode);
        markPlaceholder();
        // 按钮本身用 onclick="zseTheme.cycle()" 触发，这里不再重复绑定，避免一次点击切两档
        if (media) {
            var onChange = function () {
                if ((document.documentElement.getAttribute('data-theme-mode') || 'auto') === 'auto') {
                    paint('auto');
                    syncButton('auto');
                }
            };
            if (media.addEventListener) media.addEventListener('change', onChange);
            else if (media.addListener) media.addListener(onChange);
        }
    }

    window.zseTheme = { get: stored, set: set, cycle: cycle, resolve: resolve };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
