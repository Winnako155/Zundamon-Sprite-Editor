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


    /* ------------------------------------------------------------
       老内核兜底：Chromium 111 以下的 WebView 不认识 color-mix()，
       深色下那五个由主题色派生的变量会直接失效（暗底 + 深绿字）。
       这里按同样的配比在 JS 里算一遍，算好写进 inline style。
       支持 color-mix 的浏览器一行都不会执行。
       ------------------------------------------------------------ */
    var MIX_OK = (window.CSS && CSS.supports && CSS.supports('color', 'color-mix(in srgb, #ffffff, #000000)'));
    var DERIVED = [
        // [变量名, 比例, 混到哪去]  white=往白里提亮 / invert=往深色底上压 / alpha=只调透明度
        ['--color-primary-dark', 0.52, 'white'],
        ['--color-primary-light', 0.20, 'alpha'],
        ['--color-primary-border', 0.42, 'alpha'],
        ['--color-bg-gradient-top', 0.11, 'invert'],
        ['--color-item-hover', 0.24, 'alpha']
    ];

    function parseColor(v) {
        var d = document.createElement('div');
        d.style.color = v;
        if (!d.style.color) return null;
        document.body.appendChild(d);
        var c = getComputedStyle(d).color;
        document.body.removeChild(d);
        var m = /rgba?\(([^)]+)\)/.exec(c);
        if (m) {
            var p = m[1].split(',').map(function (x) { return parseFloat(x); });
            return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
        }
        var h = /^#([0-9a-f]{6})$/i.exec(c);
        if (h) return [parseInt(h[1].slice(0, 2), 16), parseInt(h[1].slice(2, 4), 16), parseInt(h[1].slice(4, 6), 16), 1];
        return null;
    }

    // 与 theme.css 里那几条 color-mix() 的配比一一对应
    function mixWith(rgb, ratio, kind) {
        if (kind === 'alpha') return 'rgba(' + rgb[0] + ',' + rgb[1] + ',' + rgb[2] + ',' + ratio.toFixed(2) + ')';
        var base = kind === 'white' ? [255, 255, 255] : [23, 25, 29];
        var r = Math.round(rgb[0] + (base[0] - rgb[0]) * ratio);
        var g = Math.round(rgb[1] + (base[1] - rgb[1]) * ratio);
        var b = Math.round(rgb[2] + (base[2] - rgb[2]) * ratio);
        return 'rgb(' + r + ',' + g + ',' + b + ')';
    }

    function polyfillDerived() {
        if (MIX_OK || !document.body) return;
        var body = document.body;
        if (themeNow() !== 'dark') {
            for (var i = 0; i < DERIVED.length; i++) body.style.removeProperty(DERIVED[i][0]);
            return;
        }
        var base = parseColor(getComputedStyle(body).getPropertyValue('--color-primary').trim() || '#4a7c59');
        if (!base) return;
        for (var j = 0; j < DERIVED.length; j++) {
            body.style.setProperty(DERIVED[j][0], mixWith(base, DERIVED[j][1], DERIVED[j][2]));
        }
    }

    function paint(mode) {
        var root = document.documentElement;
        root.setAttribute('data-theme', resolve(mode));
        root.setAttribute('data-theme-mode', mode);
        syncSelect(mode);
        syncSwaps();
        syncFavicon();
        polyfillDerived();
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
