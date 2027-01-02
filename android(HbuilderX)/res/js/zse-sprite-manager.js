/* =========================================================
   立绘管理器（独立模块）
   - 列出程序自带的内置立绘，以及已经导入到本机的立绘（外部 PSD 立绘 / 自定义 PSD 立绘）
   - 每个立绘都有一个「设置」按钮，点开进入独立的「立绘调整」页面~
   - 内置立绘不能卸载；本地导入的立绘可以卸载（删除本机保存的数据）
   - 说明类文字统一收在标题旁的圆形问号按钮里，用通用弹窗展示的说~
   ========================================================= */
(function () {
    "use strict";

    // 词条取词：非中文界面命中词表，拿不到就原样返回
    function T(text) {
        return (typeof window.lipT === "function") ? window.lipT(text) : text;
    }

    // 立绘管理面板的收起定时器，保证关闭动画播完再隐藏
    var localSpriteViewHideTimer = 0;
    // 每次刷新列表的代号：异步读取 IndexedDB 期间又刷新时，旧的读取结果不再画上去
    var managerRenderGen = 0;

    // 打开立绘管理面板；阻止冒泡，避免点到“点击空白退出”把选立绘界面一起关掉
    function openLocalSpriteView(ev) {
        if (ev && ev.stopPropagation) { ev.stopPropagation(); }
        var bg = document.getElementById("localSpriteView_backGround");
        var view = document.getElementById("localSpriteView");
        if (!bg || !view) { return; }
        // 上一次的收起还没播完时先取消，避免隐藏定时器把新打开的面板一起关掉
        if (localSpriteViewHideTimer) { clearTimeout(localSpriteViewHideTimer); localSpriteViewHideTimer = 0; }
        bg.style.display = "block";
        view.style.display = "flex";
        // 和其他弹窗一致的进入动画；先清掉再设，保证重复打开也能重新播放
        bg.style.animation = "none";
        view.style.animation = "none";
        void view.offsetWidth;
        bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
        view.style.animation = "showDialog 0.3s forwards ease";
        renderLocalSpriteList();
    }

    // 关闭立绘管理面板：先播收起动画，动画结束后再隐藏
    function hideLocalSpriteView() {
        var bg = document.getElementById("localSpriteView_backGround");
        var view = document.getElementById("localSpriteView");
        if (!bg || !view) { return; }
        if (view.style.display === "none" || localSpriteViewHideTimer) { return; }
        bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
        view.style.animation = "hideDialog 0.3s forwards ease";
        localSpriteViewHideTimer = setTimeout(function () {
            localSpriteViewHideTimer = 0;
            bg.style.display = "none";
            view.style.display = "none";
        }, 300);
    }

    // 标题旁的圆形问号：说明立绘管理面板的用途
    function showLocalSpriteHelp() {
        showDialog("立绘管理",
            "这里列出了程序自带的内置立绘，以及已经导入到本机的立绘~\n"
            + "每个立绘右侧的「设置」都能打开立绘调整，用来调整分组和元素的顺序、改名、新建分组、删除分组、移动元素、设置是否多选和位置偏移。\n"
            + "内置立绘的调整只保存在本机，不会改动程序自带的立绘 js，也不能卸载的说。\n"
            + "自己导入的本地立绘和自定义 PSD 立绘可以点「卸载」删除本机数据；想加入自己的立绘就点下方「导入自定义立绘 PSD」~");
    }

    // 创建一行立绘：缩略图 + 名称/信息 + 操作按钮
    function createSpriteRow(opts) {
        var row = document.createElement("div");
        row.className = "localSpriteRow";
        var main = document.createElement("div");
        main.className = "localSpriteRow_main";
        var thumb = document.createElement("img");
        thumb.className = "localSpriteRow_thumb";
        thumb.alt = "";
        thumb.src = opts.icon || "";
        thumb.onerror = function () {
            this.onerror = null;
            if (opts.fallbackIcon) { this.src = opts.fallbackIcon; }
        };
        var info = document.createElement("div");
        info.className = "localSpriteRow_info";
        var name = document.createElement("p");
        name.className = "localSpriteRow_name";
        name.textContent = opts.name || "";
        var meta = document.createElement("p");
        meta.className = "localSpriteRow_meta";
        meta.textContent = opts.meta || "";
        info.appendChild(name);
        info.appendChild(meta);
        main.appendChild(thumb);
        main.appendChild(info);
        row.appendChild(main);

        var actions = document.createElement("div");
        actions.className = "localSpriteRow_actions";
        var settings = document.createElement("button");
        settings.type = "button";
        settings.className = "localSpriteRow_settings";
        settings.textContent = "设置";
        settings.onclick = (function (key) {
            return function () {
                if (window.zseSpriteAdjust && typeof window.zseSpriteAdjust.open === "function") {
                    window.zseSpriteAdjust.open(key);
                } else {
                    showDialog("提示", "立绘调整模块没有加载，请检查 res/js/zse-sprite-adjust.js 是否存在的说~");
                }
            };
        })(opts.actorKey);
        actions.appendChild(settings);
        // 本地自定义立绘可以导出成 .zsepsd 打包文件，方便在别的机器上直接导入
        if (typeof opts.onExport === "function") {
            var pack = document.createElement("button");
            pack.type = "button";
            pack.className = "localSpriteRow_pack";
            pack.textContent = "导出打包";
            pack.onclick = opts.onExport;
            actions.appendChild(pack);
        }
        // 内置立绘不能删除：只有传了 onUninstall 的本地立绘才画卸载按钮
        if (typeof opts.onUninstall === "function") {
            var uninstall = document.createElement("button");
            uninstall.type = "button";
            uninstall.className = "localSpriteRow_uninstall";
            uninstall.textContent = "卸载";
            uninstall.onclick = opts.onUninstall;
            actions.appendChild(uninstall);
        }
        row.appendChild(actions);
        return row;
    }

    // 刷新立绘列表：内置立绘直接列出来，本地立绘要逐个读取 IndexedDB 里的导入结果
    function renderLocalSpriteList() {
        var list = document.getElementById("localSpriteView_list");
        var hint = document.getElementById("localSpriteView_hint");
        if (!list || !hint) { return; }
        var myGen = ++managerRenderGen;
        list.innerHTML = "";
        hint.style.display = "block";
        hint.textContent = "正在读取已安装的本地立绘...";

        // 内置立绘：选立绘列表里登记过、且不需要自己导入 PSD 的那些
        var builtins = [];
        for (var i = 0; i < decideViewItemEntries.length; i++) {
            var entry = decideViewItemEntries[i];
            if (!entry || !entry.actorKey) { continue; }
            if (externalSpriteConfigs[entry.actorKey]) { continue; }
            var binfo = entry.info || decideViewActorByKey[entry.actorKey] || {};
            builtins.push({
                actorKey: entry.actorKey,
                name: binfo.name || entry.actorKey,
                icon: binfo.icon || "",
                painter: binfo.painter || ""
            });
        }

        // 本地立绘：外部 PSD 立绘 + 自定义 PSD 立绘，按登记表顺序逐个读
        var keys = [];
        for (var key in externalSpriteConfigs) {
            if (externalSpriteConfigs.hasOwnProperty(key)) { keys.push(key); }
        }
        var locals = [];
        (function readNext(index) {
            if (index >= keys.length) {
                if (myGen === managerRenderGen) { paint(builtins, locals); }
                return;
            }
            var k = keys[index];
            loadExternalSpriteModel(k, function (model) {
                if (model && model.layers && model.layers.length) {
                    locals.push({ config: externalSpriteConfigs[k], model: model });
                }
                readNext(index + 1);
            });
        })(0);

        function paint(builtinList, localList) {
            list.innerHTML = "";
            // 用户自己导入的本地立绘排在前面，内置立绘跟在后面；
            // 两份列表内部都保持读取时的原有顺序，分区标题也跟着这个顺序走的说~
            if (localList.length) {
                var localTitle = document.createElement("p");
                localTitle.className = "localSpriteSectionTitle";
                localTitle.textContent = "本地立绘";
                list.appendChild(localTitle);
                for (var l = 0; l < localList.length; l++) {
                    (function (l) {
                        var config = localList[l].config;
                        var model = localList[l].model;
                        var stats = model.stats || {};
                        var isCustom = !!(config && config.custom);
                        var metaText;
                        if (isCustom) {
                            metaText = "自定义立绘 · 画师：" + (config.painter || "自定义")
                                + (stats.groups ? " · " + stats.groups + " 组 / " + stats.items + " 个元素" : " · " + model.layers.length + " 个元素");
                        } else {
                            metaText = "本地立绘 · 画师：" + (config.painter || "未知")
                                + (stats.groups ? " · " + stats.groups + " 组 / " + stats.items + " 个元素" : " · " + model.layers.length + " 个元素");
                        }
                        list.appendChild(createSpriteRow({
                            actorKey: config.actorKey,
                            name: (typeof window.getActorDisplayName === "function")
                                ? window.getActorDisplayName(config.actorKey, config.name)
                                : config.name,
                            icon: config.ico || (model.layers[0] && model.layers[0].img) || "",
                            fallbackIcon: (model.layers[0] && model.layers[0].img) || "",
                            meta: metaText,
                            onUninstall: (function (cfg) {
                                return function () { uninstallExternalSprite(cfg); };
                            })(config),
                            onExport: isCustom ? (function (m) {
                                return function () { exportSpritePack(m); };
                            })(model) : null
                        }));
                    })(l);
                }
            }
            if (builtinList.length) {
                var builtinTitle = document.createElement("p");
                builtinTitle.className = "localSpriteSectionTitle";
                builtinTitle.textContent = "内置立绘";
                list.appendChild(builtinTitle);
                for (var b = 0; b < builtinList.length; b++) {
                    (function (b) {
                        var item = builtinList[b];
                        list.appendChild(createSpriteRow({
                            actorKey: item.actorKey,
                            name: item.name,
                            icon: item.icon,
                            meta: "内置立绘" + (item.painter ? " · 画师：" + item.painter : "") + " · 不可卸载",
                            fallbackIcon: ""
                        }));
                    })(b);
                }
            }
            if (builtinList.length || localList.length) {
                hint.style.display = "none";
                hint.textContent = "";
            } else {
                hint.style.display = "block";
                hint.textContent = "暂无立绘。";
            }
        }
    }

    // 卸载本地导入的立绘：先确认，再删除本机数据；内置立绘不会走到这里
    function uninstallExternalSprite(config) {
        if (!config || !externalSpriteConfigs[config.actorKey]) { return; }
        if (config.custom) {
            showConfirmView("卸载立绘",
                "卸载会删除本地保存的自定义立绘「" + config.name + "」数据，并从立绘列表里移除。\n确定卸载吗？",
                function () {
                    deleteExternalSpriteModel(config.actorKey, function (result) {
                        if (result === "error") {
                            showDialog("卸载失败", "本地数据删除失败，请重试。");
                            return;
                        }
                        externalSpriteModels[config.actorKey] = null;
                        // 卸载自定义立绘时把它的本机互斥规则也一起清掉，避免留下孤儿数据~
                        if (window.zseMutexStore && typeof window.zseMutexStore.removeRule === "function") {
                            window.zseMutexStore.removeRule(config.actorKey);
                        }
                        if (window.zseCustomSprite && typeof window.zseCustomSprite.forget === "function") {
                            window.zseCustomSprite.forget(config.actorKey, function () {
                                renderLocalSpriteList();
                                tip(config.name + "已卸载");
                            });
                        } else {
                            renderLocalSpriteList();
                            tip(config.name + "已卸载");
                        }
                    });
                });
            return;
        }
        // 外部 PSD 立绘（平鱼绘等）：只删本机导入的图层数据，立绘选项保留为占位
        showConfirmView("卸载立绘",
            "卸载会删除本地保存的" + config.name + "数据，立绘列表中的" + config.name + "会保留为占位。\n之后点击它仍可重新导入 PSD，确定卸载吗？",
            function () {
                deleteExternalSpriteModel(config.actorKey, function (result) {
                    if (result === "error") {
                        showDialog("卸载失败", "本地数据删除失败，请重试。");
                        return;
                    }
                    externalSpriteModels[config.actorKey] = null;
                    renderLocalSpriteList();
                    tip(config.name + "已卸载");
                });
            });
    }

    // 导出本地自定义立绘：把图层图和软件私有配置打成 .zsepsd 单文件下载。
    // 导出前先做版权与再配布确认：素材版权责任由导出者自行承担，本工具与创造者概不负责。
    function exportSpritePack(model) {
        if (!window.zseSpritePack || typeof window.zseSpritePack.download !== "function") {
            showDialog(T("提示"), T("立绘打包模块没有加载，请检查 res/js/zse-sprite-pack.js 是否存在的说~"));
            return;
        }
        var doExport = function () {
            try {
                window.zseSpritePack.download(model);
                tip(T("已导出打包文件"));
            } catch (e) {
                showDialog(T("导出失败"), (e && e.message) || T("打包时出错，请重试。"));
            }
        };
        if (typeof showConfirmView === "function") {
            showConfirmView(
                T("版权与再配布提示"),
                T("本打包包含经本工具调整 / 组合的改変立绘素材。再次配布时须标注为「改変した立ち絵」，并遵守原画师的规章与使用范围；素材版权责任由您自行承担，本工具及其创造者不对素材使用后果负责。是否继续导出？"),
                doExport,
                function () { /* 取消：不导出 */ }
            );
            return;
        }
        doExport();
    }

    // 导入 .zsepsd 打包文件：弹出文件选择框，读取与登记由 zse-sprite-pack.js 绑定处理
    function zseOpenSpritePackPicker() {
        var input = document.getElementById("input_customSpritePack");
        if (!input) { return; }
        input.value = "";
        input.click();
    }

    // ---------------- 远程立绘（双源拉取清单与打包） ----------------

    // 远程面板收起定时器，保证收起动画播完再隐藏
    var remoteSpriteViewHideTimer = 0;
    // 远程清单读取代号：异步拉取期间又关闭 / 重开时，旧结果不再画上去
    var remoteRenderGen = 0;
    // 最近一次成功拉到清单的源，下载包文件时优先走它
    var remoteSourceId = "";
    var remoteEntries = [];
    // 远程清单是否正在加载：收起面板时要把 GIF loading 一起收掉
    var remoteLoading = false;
    // 远程预览：懒加载观察器 / 加载中 GIF / 失败提示去重
    var REMOTE_PREVIEW_LOADING = "res/img/loading.gif";
    var REMOTE_PREVIEW_PLACEHOLDER = "res/no-image.png";
    var remotePreviewObserver = null;
    var remotePreviewErrorNotified = false;

    function notifyRemotePreviewError() {
        if (remotePreviewErrorNotified) { return; }
        remotePreviewErrorNotified = true;
        if (typeof tip === "function") { tip("预览图加载失败，已显示占位图"); }
    }

    function resetRemotePreviewState() {
        remotePreviewErrorNotified = false;
        if (remotePreviewObserver) {
            try { remotePreviewObserver.disconnect(); } catch (e) { }
            remotePreviewObserver = null;
        }
    }

    // 单条预览图：先显示现有 loading.gif，滚动到可见再懒加载；失败统一回退占位图
    function loadRemotePreview(img, entry, myGen) {
        var remote = window.zseSpriteRemote;
        function showPlaceholder() {
            img.onerror = null;
            img.src = REMOTE_PREVIEW_PLACEHOLDER;
            notifyRemotePreviewError();
        }
        if (!remote) { showPlaceholder(); return; }
        if (entry && entry.preview) {
            var direct = (typeof remote.resolvePreviewUrl === "function")
                ? remote.resolvePreviewUrl(entry, remoteSourceId) : "";
            if (!direct) { showPlaceholder(); return; }
            img.onerror = showPlaceholder;
            img.src = direct;
            return;
        }
        if (typeof remote.fetchPreview !== "function") { showPlaceholder(); return; }
        remote.fetchPreview(entry, remoteSourceId).then(function (result) {
            if (myGen !== remoteRenderGen) { return; }
            var url = result && result.url;
            if (!url) { showPlaceholder(); return; }
            img.onerror = showPlaceholder;
            img.src = url;
        }).catch(function () {
            if (myGen !== remoteRenderGen) { return; }
            showPlaceholder();
        });
    }

    function watchRemotePreview(img, entry, myGen) {
        function start() { loadRemotePreview(img, entry, myGen); }
        if (typeof IntersectionObserver !== "function") { start(); return; }
        if (!remotePreviewObserver) {
            var list = document.getElementById("remoteSpriteView_list");
            remotePreviewObserver = new IntersectionObserver(function (items) {
                for (var i = 0; i < items.length; i++) {
                    if (!items[i].isIntersecting) { continue; }
                    var target = items[i].target;
                    remotePreviewObserver.unobserve(target);
                    var fn = target._zseRemotePreviewStart;
                    if (typeof fn === "function") { fn(); }
                }
            }, { root: list, rootMargin: "80px" });
        }
        img._zseRemotePreviewStart = start;
        remotePreviewObserver.observe(img);
    }

    function finishRemoteLoading() {
        if (!remoteLoading) { return; }
        remoteLoading = false;
        if (typeof hideLoading === "function") { hideLoading(); }
    }

    function openRemoteSpriteView() {
        var bg = document.getElementById("remoteSpriteView_backGround");
        var view = document.getElementById("remoteSpriteView");
        if (!bg || !view) { return; }
        if (remoteSpriteViewHideTimer) { clearTimeout(remoteSpriteViewHideTimer); remoteSpriteViewHideTimer = 0; }
        bg.style.display = "block";
        view.style.display = "flex";
        bg.style.animation = "none";
        view.style.animation = "none";
        void view.offsetWidth;
        bg.style.animation = "showDialog_BackGround 0.3s forwards ease";
        view.style.animation = "showDialog 0.3s forwards ease";
        loadRemoteManifest();
    }

    function hideRemoteSpriteView() {
        var bg = document.getElementById("remoteSpriteView_backGround");
        var view = document.getElementById("remoteSpriteView");
        if (!bg || !view) { return; }
        if (view.style.display === "none" || remoteSpriteViewHideTimer) { return; }
        // 清单还在拉的时候关掉面板：作废这次结果，并把 loading 收掉
        if (remoteLoading) {
            remoteRenderGen++;
            finishRemoteLoading();
        }
        resetRemotePreviewState();
        bg.style.animation = "hideDialog_BackGround 0.3s forwards ease";
        view.style.animation = "hideDialog 0.3s forwards ease";
        remoteSpriteViewHideTimer = setTimeout(function () {
            remoteSpriteViewHideTimer = 0;
            bg.style.display = "none";
            view.style.display = "none";
        }, 300);
    }

    function showRemoteSpriteHelp() {
        showDialog("远程立绘",
            "这里列出远程素材仓里提供的可导入立绘打包，点「导入」即可下载并加入本机。\n"
            + "立绘素材版权归各画师所有，使用与再配布请遵守画师的官方规章；远程源 Gitee 优先，拉不通时会自动回退 GitHub。\n"
            + "当前素材仓地址是开发期临时源，正式版会切换到官方素材仓。");
    }

    // 拉远程清单：双源由 zse-sprite-remote 内部回退，这里只负责出结果或报错
    function loadRemoteManifest() {
        var list = document.getElementById("remoteSpriteView_list");
        var hint = document.getElementById("remoteSpriteView_hint");
        if (!list || !hint) { return; }
        var myGen = ++remoteRenderGen;
        resetRemotePreviewState();
        list.innerHTML = "";
        hint.style.display = "none";
        hint.textContent = "";

        if (!window.zseSpriteRemote || typeof window.zseSpriteRemote.getManifest !== "function") {
            hint.textContent = T("远程立绘模块没有加载");
            hint.style.display = "block";
            return;
        }
        remoteLoading = true;
        if (typeof showLoading === "function") { showLoading(T("正在获取远程立绘清单...")); }
        window.zseSpriteRemote.getManifest().then(function (result) {
            if (myGen !== remoteRenderGen) { return; }
            finishRemoteLoading();
            remoteEntries = result.sprites || [];
            remoteSourceId = result.source ? result.source.id : "";
            renderRemoteList(myGen);
        }).catch(function (e) {
            if (myGen !== remoteRenderGen) { return; }
            finishRemoteLoading();
            hint.style.display = "block";
            hint.textContent = T("获取远程清单失败");
            if (typeof showDialog === "function") {
                showDialog(T("获取远程清单失败"), (e && e.message) || T("远程立绘清单无法获取，请检查网络后重试。"));
            }
        });
    }

    function renderRemoteList(myGen) {
        var list = document.getElementById("remoteSpriteView_list");
        var hint = document.getElementById("remoteSpriteView_hint");
        if (!list || !hint) { return; }
        resetRemotePreviewState();
        list.innerHTML = "";
        if (!remoteEntries.length) {
            hint.style.display = "block";
            hint.textContent = T("远程立绘列表为空");
            return;
        }
        hint.style.display = "none";
        hint.textContent = "";
        for (var i = 0; i < remoteEntries.length; i++) {
            (function (entry) {
                var row = document.createElement("div");
                row.className = "localSpriteRow";
                var main = document.createElement("div");
                main.className = "localSpriteRow_main";
                var thumb = document.createElement("img");
                thumb.className = "localSpriteRow_thumb";
                thumb.alt = "";
                thumb.loading = "lazy";
                thumb.src = REMOTE_PREVIEW_LOADING;
                main.appendChild(thumb);
                var info = document.createElement("div");
                info.className = "localSpriteRow_info";
                var name = document.createElement("p");
                name.className = "localSpriteRow_name";
                name.textContent = entry.name || T("自定义立绘");
                info.appendChild(name);
                var metaBits = [];
                if (entry.character) { metaBits.push(entry.character); }
                if (entry.painter) { metaBits.push(T("画师：") + entry.painter); }
                if (metaBits.length) {
                    var meta = document.createElement("p");
                    meta.className = "localSpriteRow_meta";
                    meta.textContent = metaBits.join(" · ");
                    info.appendChild(meta);
                }
                if (entry.note) {
                    var note = document.createElement("p");
                    note.className = "localSpriteRow_meta";
                    note.textContent = entry.note;
                    info.appendChild(note);
                }
                main.appendChild(info);
                row.appendChild(main);

                var actions = document.createElement("div");
                actions.className = "localSpriteRow_actions";
                var importBtn = document.createElement("button");
                importBtn.type = "button";
                importBtn.className = "localSpriteRow_settings";
                importBtn.textContent = T("导入");
                importBtn.onclick = function () { importRemoteSprite(entry, importBtn); };
                actions.appendChild(importBtn);
                row.appendChild(actions);
                list.appendChild(row);
                watchRemotePreview(thumb, entry, myGen);
            })(remoteEntries[i]);
        }
    }

    // 从远程下载打包文件并登记到本机：拉包走双源，校验与登记复用打包模块既有通道
    function importRemoteSprite(entry, button) {
        var remote = window.zseSpriteRemote;
        var pack = window.zseSpritePack;
        if (!remote || !pack || typeof pack.validate !== "function" || typeof pack.importRecord !== "function") {
            showDialog(T("提示"), T("立绘打包模块没有加载，请检查 res/js/zse-sprite-pack.js 是否存在的说~"));
            return;
        }
        if (button) {
            button.disabled = true;
            button.textContent = T("正在下载...");
        }
        var restore = function () {
            if (typeof hideLoading === "function") { hideLoading(); }
            if (button) {
                button.disabled = false;
                button.textContent = T("导入");
            }
        };
        if (typeof showLoading === "function") { showLoading("正在下载..."); }
        remote.fetchPack(entry, remoteSourceId).then(function (result) {
            var record = pack.validate(result.pack).record;
            return Promise.resolve(pack.importRecord(record));
        }).then(function () {
            restore();
            if (typeof hideRemoteSpriteView === "function") { hideRemoteSpriteView(); }
            if (typeof tip === "function") { tip(T("打包立绘已导入")); }
            renderLocalSpriteList();
        }).catch(function (e) {
            restore();
            if (e && e.isCancelled) {
                if (typeof tip === "function") { tip(T("已取消导入。")); }
                return;
            }
            showDialog(T("导入失败"), (e && e.message) || T("打包文件无法识别，请重试。"));
        });
    }

    // 暴露给 HTML 里的 onclick 和旧引用使用
    window.openLocalSpriteView = openLocalSpriteView;
    window.hideLocalSpriteView = hideLocalSpriteView;
    window.showLocalSpriteHelp = showLocalSpriteHelp;
    window.renderLocalSpriteList = renderLocalSpriteList;
    window.uninstallExternalSprite = uninstallExternalSprite;
    window.zseOpenSpritePackPicker = zseOpenSpritePackPicker;
    window.zseOpenSpriteRemoteView = openRemoteSpriteView;
    window.hideRemoteSpriteView = hideRemoteSpriteView;
    window.showRemoteSpriteHelp = showRemoteSpriteHelp;
})();
