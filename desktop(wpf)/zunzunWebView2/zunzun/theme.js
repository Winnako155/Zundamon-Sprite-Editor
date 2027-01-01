/* ============================================================
   主题切换：跟随系统 / 浅色 / 深色
   - 选择结果存 localStorage（键 zse-theme）
   - 解析成 light|dark 写到 <html data-theme>，CSS 只认这个属性
   - 顶栏 #select_theme 下拉切换；系统主题变化时，auto 模式自动跟随
   - 深色下把写了 data-src-dark 的成对素材换成暗色版，并给标签页换暗色图标
   ============================================================ */
(function () {
    'use strict';

    var KEY = 'zse-theme';
    var ORDER = ['auto', 'light', 'dark'];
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

    function themeNow() {
        return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
    }

    // 下拉框回填当前选择
    function syncSelect(mode) {
        var sel = document.getElementById('select_theme');
        if (!sel) return;
        sel.value = mode;
        sel.title = LABEL[mode] || LABEL.auto;
    }

    // 成对的浅/深素材：元素上写 data-src-light / data-src-dark，深色下自动换成暗色版。
    // 只在“当前 src 正好是这一对里的一张”时才换，所以预览区换成真实立绘后不会被改回去。
    function syncSwaps() {
        var list = document.querySelectorAll('[data-src-dark]');
        for (var i = 0; i < list.length; i++) {
            var el = list[i];
            var light = el.getAttribute('data-src-light') || '';
            var dark = el.getAttribute('data-src-dark') || '';
            var cur = el.getAttribute('src') || '';
            var want = themeNow() === 'dark' ? dark : light;
            if (!want || cur === want) continue;
            if (cur === light || cur === dark) el.setAttribute('src', want);
        }
    }

    function watchSwaps() {
        syncSwaps();
        if (!window.MutationObserver) return;
        var mo = new MutationObserver(syncSwaps);
        var list = document.querySelectorAll('[data-src-dark]');
        for (var i = 0; i < list.length; i++) {
            mo.observe(list[i], { attributes: true, attributeFilter: ['src'] });
        }
    }

    // 标签页图标：深色模式挂暗色版，浅色模式不挂（保持与原来一致，不去改浅色的观感）
    function syncFavicon() {
        var link = document.getElementById('zse-favicon-dark');
        if (themeNow() === 'dark') {
            if (!link) {
                link = document.createElement('link');
                link.id = 'zse-favicon-dark';
                link.rel = 'icon';
                link.type = 'image/png';
                link.href = 'res/favicon-dark.png';
                document.head.appendChild(link);
            }
        } else if (link && link.parentNode) {
            link.parentNode.removeChild(link);
        }
    }

    function paint(mode) {
        var root = document.documentElement;
        root.setAttribute('data-theme', resolve(mode));
        root.setAttribute('data-theme-mode', mode);
        syncSelect(mode);
        syncSwaps();
        syncFavicon();
    }

    function set(mode, animate) {
        if (ORDER.indexOf(mode) < 0) mode = 'auto';
        try { localStorage.setItem(KEY, mode); } catch (e) { /* 隐私模式下写不进去就用默认的跟随系统 */ }
        if (animate) {
            document.documentElement.classList.add('theme-anim');
            setTimeout(function () { document.documentElement.classList.remove('theme-anim'); }, 220);
        }
        paint(mode);
    }

    // 首次进入：head 里的内联脚本已经先刷过一遍，这里补上下拉框回填与素材切换
    function init() {
        paint(stored());
        watchSwaps();
        // 下拉框用 onchange 触发，这里不再重复绑定，避免一次操作切两档
        if (media) {
            var onChange = function () {
                if ((document.documentElement.getAttribute('data-theme-mode') || 'auto') === 'auto') paint('auto');
            };
            if (media.addEventListener) media.addEventListener('change', onChange);
            else if (media.addListener) media.addListener(onChange);
        }
    }

    window.zseTheme = { get: stored, set: set, resolve: resolve };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
