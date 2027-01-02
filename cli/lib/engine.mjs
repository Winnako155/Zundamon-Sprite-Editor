/*
 * 俊达萌立绘编辑器 · CLI
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * 渲染引擎：把编辑器页面当成一个"无头导出器"来驱动。
 *
 * 设计原则（也是对原项目零侵入的保证）：
 *   1. 不 import 编辑器里的任何模块——它是经典脚本，靠 DOM 全局活着；
 *   2. 只通过页面已经暴露的全局函数工作：switchActor / render / parsePresetCode …
 *   3. 所有"提速"手段都是在页面运行时打补丁，不落盘、不改源码。
 *
 * 页面内的关键约定（来自 scrpit.js / rowList.js / decideView.js）：
 *   - allRowLists: 图层分组数组，顺序即面板顺序；每项 {id, items[], isAbleToSelectMulti}
 *   - item.isSelected 决定是否参与合成；render() 倒序遍历后叠加
 *   - canvasSizeX/Y 由结构脚本在加载时写入
 *   - buildCurrentPresetCode() 产出 `actorKey|列表.素材,列表.素材`
 */
import { startServer } from "./server.mjs";
import { log } from "./log.mjs";

/** 1x1 透明 PNG：素材缺失时代替真图，避免 drawImage 抛错把整轮渲染打断 */
const BLANK_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

export class Engine {
  /**
   * @param {object} opts
   * @param {string} opts.root 仓库根目录
   * @param {string} [opts.chrome] 自定义 Chromium 可执行文件
   * @param {boolean} [opts.headed] 显示窗口（调试用）
   * @param {number} [opts.timeout] 单步超时（ms）
   */
  constructor(opts) {
    this.opts = { timeout: 30000, ...opts };
    this.server = null;
    this.browser = null;
    this.page = null;
    this.pageErrors = [];
    this.actorCache = new Map();
  }

  /** 启动服务器 + 浏览器 + 打开编辑器页 */
  async start() {
    const { chromium } = await loadPlaywright();

    this.server = await startServer(this.opts.root);
    log.step(`本地服务 ${this.server.origin}`);

    this.browser = await chromium.launch({
      headless: !this.opts.headed,
      executablePath: this.opts.chrome || undefined,
      args: ["--disable-gpu", "--hide-scrollbars", "--mute-audio"],
    });

    const context = await this.browser.newContext({
      viewport: { width: 1280, height: 900 },
      deviceScaleFactor: 1,
      // 编辑器会读 localStorage 记住面板状态；用干净上下文保证每次输出可复现
      bypassCSP: true,
    });

    // 界面文案是多语言的，默认按浏览器语言（无头浏览器是 en-US）切英文，
    // 而 CLI 下面一堆按中文标签找元素的逻辑；先把语言钉成简体中文再进页面
    await context.addInitScript(() => {
      try { localStorage.setItem("lipLanguage", "zh-CN"); } catch (e) { }
    });

    this.page = await context.newPage();
    this.page.setDefaultTimeout(this.opts.timeout);
    this.page.on("pageerror", (e) => this.pageErrors.push(e.message));

    // 只放行本地服务；GitHub API 之类的联网一律掐断，避免无网环境卡在等更新
    await this.page.route("**/*", (route) => {
      const url = route.request().url();
      if (
        url.startsWith(this.server.origin) ||
        url.startsWith("data:") ||
        url.startsWith("blob:") ||
        url.startsWith("about:")
      ) {
        return route.continue();
      }
      return route.abort();
    });

    log.step("打开编辑器页面…");
    await this.page.goto(this.server.editorUrl, { waitUntil: "load", timeout: this.opts.timeout });
    await this.waitReady();

    // ---- 运行时补丁（只在内存里生效）----
    await this.page.evaluate(
      ({ blank }) => {
        // 1) 介绍页/弹窗一律静音：CLI 只要画布，不要遮罩
        window.showActorIntro = () => {};
        const realDialog = window.showDialog;
        window.showDialog = function () {};
        window.__zseRealDialog = realDialog;

        // 2) preloadItem 容忍加载失败：resolve 一张透明小图，而不是永远挂起
        //    原实现只挂 onload，素材缺失（比如画师禁止分发的图层）会让 render() 永不返回
        window.__zseMissing = [];
        window.__zseBlank = blank;
        window.preloadItem = function (target) {
          return new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = "anonymous";
            img.onload = () => resolve(img);
            img.onerror = () => {
              if (window.__zseMissing.indexOf(target.img) < 0) window.__zseMissing.push(target.img);
              const b = new Image();
              b.onload = () => resolve(b);
              b.onerror = () => resolve(img);
              b.src = blank;
            };
            img.src = target.img;
          });
        };

        // 3) 分组/素材解析器。
        //    编辑器里存在同名分组（安可萌的"面部"出现了两次：五官杂物 + 脸颊），
        //    所以不能简单地 find(id === title)，必须允许"名称#序号"消歧。
        window.__zseResolveList = function (title, index) {
          const lists = window.allRowLists || [];
          if (index) {
            const l = lists[index - 1];
            return l ? { ok: true, listIndex: index, title: l.id } : { error: "list-missing", titles: lists.map((x) => x.id) };
          }
          const hits = [];
          lists.forEach((l, li) => {
            if (l && (l.id === title || (l.theTitle && l.theTitle.innerText === title))) {
              hits.push({ l, li });
            }
          });
          if (!hits.length) return { error: "list-missing", titles: lists.map((x) => x.id) };
          if (hits.length > 1) {
            return { error: "ambiguous", titles: hits.map((h) => h.li + 1 + "#" + h.l.id) };
          }
          return { ok: true, listIndex: hits[0].li + 1, title: hits[0].l.id };
        };

        window.__zseResolve = function (title, itemName, index) {
          const lists = window.allRowLists || [];
          const resolved = window.__zseResolveList(title, index);
          if (resolved.error) return resolved;

          const list = lists[resolved.listIndex - 1];
          let found = -1;
          (list.items || []).forEach((it, ii) => {
            if (found < 0 && (it.id === itemName || it.name === itemName)) found = ii;
          });
          if (found < 0) {
            return {
              error: "item-missing",
              list: list.id,
              available: (list.items || []).map((i) => i.name),
            };
          }
          return {
            ok: true,
            listIndex: resolved.listIndex,
            itemIndex: found + 1,
            list: list.id,
            item: list.items[found].name,
          };
        };
      },
      { blank: BLANK_PNG }
    );

    return this;
  }

  /** 等编辑器脚本就绪（角色索引建好、关键函数在） */
  async waitReady() {
    await this.page.waitForFunction(
      () =>
        typeof window.switchActor === "function" &&
        typeof window.render === "function" &&
        window.decideViewActorByKey &&
        Object.keys(window.decideViewActorByKey).length > 0,
      null,
      { timeout: this.opts.timeout, polling: 100 }
    );
  }

  /** 浏览器侧的角色清单（比静态解析更权威，含外部立绘） */
  async actors() {
    return this.page.evaluate(() =>
      Object.entries(window.decideViewActorByKey).map(([key, info]) => ({
        key,
        name: info.name,
        script: info.jsPath,
        icon: info.icon,
        character: info.character,
        painter: info.painter,
      }))
    );
  }

  /** 切换立绘并等结构脚本执行完 */
  async loadActor(key) {
    if (this.actorCache.has(key)) {
      // 已加载过同一立绘时仍要走一遍 switchActor：素材面板状态可能被上一条任务改脏
    }

    const info = await this.page.evaluate(async (k) => {
      const actor = window.decideViewActorByKey[k];
      if (!actor) {
        throw new Error(
          "未知立绘 id: " + k + "。可用： " + Object.keys(window.decideViewActorByKey).join(", ")
        );
      }
      window.__zseLoadDone = false;
      window.__zseMissing = [];
      window.switchActor(actor.name, actor.jsPath, k, () => {
        window.__zseLoadDone = true;
      });

      const t0 = Date.now();
      while (!window.__zseLoadDone) {
        if (Date.now() - t0 > 20000) {
          throw new Error(
            "加载立绘超时：" + k + "（结构脚本 " + actor.jsPath + " 可能不存在或语法有误）"
          );
        }
        await new Promise((r) => setTimeout(r, 30));
      }
      return { name: actor.name, w: window.canvasSizeX, h: window.canvasSizeY };
    }, key);

    // 0 个分组 = 结构脚本只有说明文字（画师禁止二次配布的立绘就是这样）。
    // 这种情况不报错的话会安静地导出一张全透明 PNG，非常坑。
    const listCount = await this.page.evaluate(() => (window.allRowLists || []).length);
    if (!listCount) {
      throw new Error(
        `立绘「${info.name}」没有素材面板（0 个分组）。\n` +
          `多半是画师禁止二次配布的素材（例如 平鱼俊达萌），仓库里只有说明文字、没有图层，` +
          `编辑器要求使用者自己导入 PSD。这类立绘 CLI 无法渲染。`
      );
    }

    this.actorCache.set(key, info);
    return info;
  }

  /** 应用预设码（`actorKey|1.1,2.3`），返回解析结果 */
  async applyPreset(code) {
    return this.page.evaluate((raw) => {
      const parsed = window.parsePresetCode(raw);
      if (!parsed) throw new Error("预设码格式不正确：" + raw);
      // skipRender=true：由调用方统一渲染一次，避免中途白画
      window.applyPresetPicks(parsed.picks, true);
      return { actorKey: parsed.actorKey, picks: parsed.picks };
    }, code);
  }

  /**
   * 采集当前界面状态成一份项目数据（.zseproj 的 JSON 对象）。
   * 不含音频字节，结构与 web 端 zseProjCollect() 完全一致。
   */
  async project() {
    return this.page.evaluate(() => {
      if (typeof window.zseProjCollect !== "function") throw new Error("当前页面没有项目文件支持");
      return window.zseProjCollect();
    });
  }

  /**
   * 套用一份项目数据：立绘、图层勾选、朗读参数、区间样式、导出设置。
   * 音频由调用方自己喂（--audio），所以这里 skipAudio，避免把内嵌音频又读一遍。
   */
  async applyProject(data) {
    const want = data && data.sprite ? String(data.sprite.actorKey || "") : "";
    return this.page.evaluate(async ({ d, want }) => {
      if (typeof window.zseProjApplyData !== "function") throw new Error("当前页面没有项目文件支持");
      try {
        await window.zseProjApplyData(d, { skipAudio: true });
      } catch (e) {
        // 页面会以 SPRITE_MISSING 拒绝「项目里的立绘不在本机」，别把它当成套用成功
        if (e && e.code === "SPRITE_MISSING") {
          throw new Error(`项目里的立绘 ${e.actorKey || want} 不在本机，无法套用这份项目`);
        }
        throw e;
      }
      // 页面套完再回读一次：以界面上真正生效的立绘为准，不一致就是没套对
      const got = String(window.nowActorKey || "");
      if (want && got !== want) {
        throw new Error(`项目里的立绘是 ${want}，套用后界面停在 ${got}，已放弃`);
      }
      return {
        actor: window.nowActor,
        actorKey: got,
        mode: window.nowMode,
        regions: (window.lipState && window.lipState.regions ? window.lipState.regions.length : 0),
        pendingRegions: (typeof window.zseProjReady === "function") ? !window.zseProjReady() : false,
      };
    }, { d: data, want });
  }

  /** 只解析预设码语法，不改页面勾选；用于 `zse preset --decode` 校验和转储 */
  async parsePreset(code) {
    return this.page.evaluate((raw) => {
      const parsed = window.parsePresetCode(raw);
      if (!parsed) throw new Error("预设码格式不正确：" + raw);
      return { actorKey: parsed.actorKey, picks: parsed.picks };
    }, code);
  }

  /**
   * 表情包（bqb）合成：人物层来自已经渲染好的主画布，图片图层按数组顺序从下到上叠放，
   * 字幕直接写编辑器的全局字幕变量。全程只调用页面已有的 switchMode / drawBqbResult。
   *
   * @param {object} opt
   * @param {{x?:number,y?:number,size?:number,rotation?:number,flipX?:boolean}} [opt.actor] 人物层变换
   * @param {Array<{dataUrl:string,name?:string,x?:number,y?:number,size?:number,rotation?:number,flipX?:boolean}>} [opt.layers] 图片图层
   * @param {{text?:string,color?:string,strokeColor?:string,strokeSize?:number,fontSize?:number,bottomMargin?:number}} [opt.subtitle]
   * @param {string} [opt.bg] 画板底色（对应编辑器背景色控件）
   */
  async bqbCompose(opt = {}) {
    const dataUrl = await this.page.evaluate(async (o) => {
      // 进入表情包模式；介绍弹窗/提示已在启动补丁里静音
      window.switchMode("bqb");

      // 重置图层栈：只保留人物层，清掉同一会话上一条 bqb 任务注入的图片层
      const actor = o.actor || {};
      window.bqbLayers = [
        {
          id: "layer_actor",
          name: "图层1",
          type: "actor",
          image: null,
          thumb: "",
          size: actor.size ?? 100,
          positionX: actor.x ?? 256,
          positionY: actor.y ?? 256,
          rotation: actor.rotation ?? 0,
          flipX: !!actor.flipX,
        },
      ];
      window.selectedLayerId = "layer_actor";

      const bgInput = document.getElementById("backgroundColorWell");
      if (bgInput && o.bg) bgInput.value = o.bg;

      const layers = [];
      for (let i = 0; i < (o.layers || []).length; i++) {
        const l = o.layers[i] || {};
        const img = await new Promise((res, rej) => {
          const im = new Image();
          im.onload = () => res(im);
          im.onerror = () => rej(new Error("图层图片加载失败：" + (l.name || `#${i + 1}`)));
          im.src = l.dataUrl;
        });
        layers.push({
          id: "layer_" + (i + 2),
          name: l.name || "图层" + (i + 2),
          type: "image",
          image: img,
          thumb: l.dataUrl,
          size: l.size ?? 100,
          positionX: l.x ?? 256,
          positionY: l.y ?? 256,
          rotation: l.rotation ?? 0,
          flipX: !!l.flipX,
        });
      }
      window.bqbLayers.push(...layers);

      if (o.subtitle && o.subtitle.text) {
        window.subtitleText = String(o.subtitle.text);
        window.subtitleColor = o.subtitle.color ?? "#FFFFFF";
        window.subtitleStrokeColor = o.subtitle.strokeColor ?? "#000000";
        window.subtitleStrokeSize = o.subtitle.strokeSize ?? 8;
        window.subtitleFontSize = o.subtitle.fontSize ?? 46;
        window.subtitleBottomMargin = o.subtitle.bottomMargin ?? 26;
      } else {
        window.subtitleText = "";
      }

      window.drawBqbResult();
      return window.bqbCanvas.toDataURL("image/png");
    }, opt);

    const missing = await this.page.evaluate(() => (window.__zseMissing || []).slice());
    return { dataUrl, missing, empty: false };
  }

  /**
   * 按「分组=素材」点选。
   * 走真实的 click 事件，这样立绘自带的联动钩子（例如"抱臂"要关掉"右臂"层）
   * 会和 GUI 里手点完全一致。
   */
  async applySets(sets) {
    if (!sets || !sets.length) return { applied: [] };

    return this.page.evaluate((pairs) => {
      const realRender = window.render;
      // 连续点选期间先停掉自动重绘，最后统一渲染一次
      window.render = () => {};
      const applied = [];
      const errors = [];
      try {
        for (const { list, item, index } of pairs) {
          const r = window.__zseResolve(list, item, index);
          if (r.error === "list-missing") {
            errors.push(`没有名为「${list}」的分组。可用分组：${r.titles.join("、")}`);
            continue;
          }
          if (r.error === "ambiguous") {
            errors.push(`「${list}」有多个同名分组，请写成 "分组#序号=素材"：${r.titles.join("、")}`);
            continue;
          }
          if (r.error === "item-missing") {
            errors.push(`分组「${r.list}」里没有「${item}」。可选：${r.available.join("、")}`);
            continue;
          }

          const target = window.allRowLists[r.listIndex - 1];
          const hit = target.items[r.itemIndex - 1];
          // 单选列表里重复点同一项会取消选中，所以已经选中就跳过
          if (!target.isAbleToSelectMulti && hit.isSelected) {
            applied.push({ list: r.list, item: r.item, changed: false });
            continue;
          }
          hit.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          applied.push({ list: r.list, item: r.item, changed: true });
        }
      } finally {
        window.render = realRender;
      }
      if (errors.length) {
        const e = new Error(errors.join("；"));
        e.details = errors;
        throw e;
      }
      return { applied };
    }, sets);
  }

  /**
   * MP4 编码方式（导出面板的「编码方式」下拉）：读可选值、当前值、提示显隐。
   * 传 mode 时顺便切换一次，方便测试与诊断；页面不在朗读模式时返回 { exists: false }。
   */
  async mp4EncoderMode(mode) {
    return this.page.evaluate((m) => {
      const sel = document.getElementById("input_lipMp4Mode");
      if (!sel) { return { exists: false }; }
      if (m) {
        sel.value = m;
        if (typeof window.lipSelectMp4Mode === "function") window.lipSelectMp4Mode();
      }
      const row = document.getElementById("lipExportModeRow");
      const hint = document.getElementById("hint_lipExportMode");
      const shown = hint
        ? Array.from(hint.querySelectorAll("[data-mode-hint]")).filter(
            (s) => getComputedStyle(s).display !== "none"
          ).map((s) => s.textContent)
        : [];
      return {
        exists: true,
        value: sel.value,
        options: Array.from(sel.options).map((o) => o.value),
        labels: Array.from(sel.options).map((o) => o.textContent),
        mode: typeof window.lipGetMp4Mode === "function" ? window.lipGetMp4Mode() : null,
        rowVisible: row ? getComputedStyle(row).display !== "none" : false,
        hint: shown,
      };
    }, mode || null);
  }

  /**
   * 模拟一次 MP4 分发，回报实际走到哪条路：探测（离线编码）还是实时录制。
   * 两条路都打桩，不产生真正的编码开销，用来证明「实时录制」不先探测 WebCodecs。
   * 主干里的 lipMp4Probe 是异步的（返回 Promise），桩也按失败结果 resolve，
   * 这样 auto / offline 都会真的走进探测失败分支，而不是被同步抛错带偏。
   */
  async probeMp4Dispatch(mode) {
    return this.page.evaluate(async (m) => {
      const sel = document.getElementById("input_lipMp4Mode");
      if (!sel || typeof window.lipExportMp4 !== "function") { return { exists: false }; }
      const backup = {
        probe: window.lipMp4Probe,
        rec: window.lipExportMp4ByRecording,
        mode: sel.value,
        envelope: window.lipState.envelope,
        staticReady: window.lipState.staticReady,
        exporting: window.lipState.exporting,
      };
      // 进度面板 / 状态文字 / 进度条现场快照，避免用例之间互相污染
      const box = document.getElementById("lipExportProgress");
      const statusEl = document.getElementById("text_lipExportStatus");
      const stageEl = document.getElementById("text_lipExportStage");
      const bars = ["lipExportProgressCurBar", "lipExportProgressAllBar"].map((id) => {
        const el = document.getElementById(id);
        const track = el ? el.parentNode : null;
        return el ? { id, width: el.style.width, now: track ? track.getAttribute("aria-valuenow") : null } : null;
      }).filter(Boolean);
      const pcts = ["text_lipExportCurPct", "text_lipExportAllPct"].map((id) => {
        const el = document.getElementById(id);
        return el ? { id, text: el.textContent } : null;
      }).filter(Boolean);
      const panel = {
        open: box ? box.classList.contains("lipExportProgressOpen") : false,
        ariaHidden: box ? box.getAttribute("aria-hidden") : null,
        status: statusEl ? statusEl.innerHTML : null,
        stage: stageEl ? stageEl.textContent : null,
      };

      const flags = { probed: false, recorded: false };
      window.lipMp4Probe = () => {
        flags.probed = true;
        return Promise.resolve({ video: false, audio: false, reason: "stub" });
      };
      window.lipExportMp4ByRecording = () => { flags.recorded = true; };
      sel.value = m;
      window.lipState.exporting = false;
      window.lipState.staticReady = true;
      if (!window.lipState.envelope) window.lipState.envelope = { duration: 1 };
      try {
        window.lipExportMp4();
        // 探测走 then 回调，等微任务跑完再看分发结果
        await new Promise((r) => setTimeout(r, 0));
        const statusNow = document.getElementById("text_lipExportStatus");
        flags.status = statusNow ? statusNow.textContent || "" : "";
        flags.panelOpen = box ? box.classList.contains("lipExportProgressOpen") : false;
        flags.exporting = !!window.lipState.exporting;
      } catch (e) {
        flags.error = String((e && e.message) || e);
      } finally {
        window.lipMp4Probe = backup.probe;
        window.lipExportMp4ByRecording = backup.rec;
        window.lipState.envelope = backup.envelope;
        window.lipState.staticReady = backup.staticReady;
        window.lipState.exporting = backup.exporting;
        sel.value = backup.mode;
        if (typeof window.lipHideExportProgress === "function") window.lipHideExportProgress();
        if (box) {
          box.classList.toggle("lipExportProgressOpen", panel.open);
          if (panel.ariaHidden !== null) box.setAttribute("aria-hidden", panel.ariaHidden);
        }
        if (statusEl && panel.status !== null) statusEl.innerHTML = panel.status;
        if (stageEl && panel.stage !== null) stageEl.textContent = panel.stage;
        for (const b of bars) {
          const el = document.getElementById(b.id);
          if (!el) continue;
          el.style.width = b.width;
          if (el.parentNode && b.now !== null) el.parentNode.setAttribute("aria-valuenow", b.now);
        }
        for (const p of pcts) {
          const el = document.getElementById(p.id);
          if (el) el.textContent = p.text;
        }
      }
      return {
        exists: true,
        mode: m,
        probed: flags.probed,
        recorded: flags.recorded,
        status: flags.status || "",
        panelOpen: !!flags.panelOpen,
        exporting: !!flags.exporting,
        error: flags.error || null,
      };
    }, mode);
  }

  /** 读当前勾选状态 → 面板结构 */
  async parts() {
    return this.page.evaluate(() => {
      const lists = (window.allRowLists || []).map((l, li) => ({
        index: li + 1,
        title: l.id,
        multi: !!l.isAbleToSelectMulti,
        visible: l.style ? l.style.display !== "none" : true,
        items: (l.items || []).map((it, ii) => ({
          index: ii + 1,
          id: it.id,
          name: it.name,
          img: it.img,
          selected: !!it.isSelected,
        })),
      }));
      return {
        canvas: { width: window.canvasSizeX, height: window.canvasSizeY },
        mode: window.nowMode,
        actor: window.nowActor,
        actorKey: window.nowActorKey,
        preset: typeof window.buildCurrentPresetCode === "function" ? window.buildCurrentPresetCode() : "",
        lists,
      };
    });
  }

  /** 渲染一次并返回 PNG dataURL */
  async renderPng() {
    await this.page.evaluate(async () => {
      await window.render();
    });
    const missing = await this.page.evaluate(() => window.__zseMissing.slice());
    const { dataUrl, empty } = await this.page.evaluate(() => {
      const c = window.nowMode === "bqb" ? window.bqbCanvas : window.canvas;
      // 缩到 48×48 抽样，判断是不是整张全透明（素材全缺时就会这样）
      const probe = document.createElement("canvas");
      probe.width = 48;
      probe.height = 48;
      const pctx = probe.getContext("2d");
      pctx.drawImage(c, 0, 0, 48, 48);
      const px = pctx.getImageData(0, 0, 48, 48).data;
      let solid = 0;
      for (let i = 3; i < px.length; i += 4) if (px[i] > 8) solid++;
      return { dataUrl: c.toDataURL("image/png"), empty: solid === 0 };
    });
    return { dataUrl, missing, empty };
  }

  /**
   * 后处理：缩放 / 底色 / 裁透明边 / 强制尺寸。
   * 全部在页面里用 canvas 完成，省掉 Node 侧任何图像库依赖。
   * @param {string} dataUrl
   * @param {{scale?:number,bg?:string,trim?:boolean,pad?:number,size?:{w:number,h:number}}} opt
   */
  async transform(dataUrl, opt = {}) {
    if (!opt.scale && !opt.bg && !opt.trim && !opt.size) return dataUrl;
    return this.page.evaluate(
      async ({ url, o }) => {
        const img = await new Promise((res, rej) => {
          const i = new Image();
          i.onload = () => res(i);
          i.onerror = () => rej(new Error("后处理读图失败"));
          i.src = url;
        });

        let sx = 0;
        let sy = 0;
        let sw = img.naturalWidth;
        let sh = img.naturalHeight;

        if (o.trim) {
          const tmp = document.createElement("canvas");
          tmp.width = sw;
          tmp.height = sh;
          const tctx = tmp.getContext("2d");
          tctx.drawImage(img, 0, 0);
          const data = tctx.getImageData(0, 0, sw, sh).data;
          let minX = sw;
          let minY = sh;
          let maxX = -1;
          let maxY = -1;
          for (let y = 0; y < sh; y++) {
            const row = y * sw * 4;
            for (let x = 0; x < sw; x++) {
              if (data[row + x * 4 + 3] > 0) {
                if (x < minX) minX = x;
                if (x > maxX) maxX = x;
                if (y < minY) minY = y;
                if (y > maxY) maxY = y;
              }
            }
          }
          if (maxX >= 0) {
            const pad = Math.max(0, o.pad | 0);
            sx = Math.max(0, minX - pad);
            sy = Math.max(0, minY - pad);
            sw = Math.min(img.naturalWidth - sx, maxX - minX + 1 + pad * 2);
            sh = Math.min(img.naturalHeight - sy, maxY - minY + 1 + pad * 2);
          }
        }

        const scale = o.scale > 0 ? o.scale : 1;
        let outW = Math.max(1, Math.round(sw * scale));
        let outH = Math.max(1, Math.round(sh * scale));

        if (o.size) {
          const k = Math.min(o.size.w / sw, o.size.h / sh);
          outW = Math.max(1, Math.round(sw * k));
          outH = Math.max(1, Math.round(sh * k));
        }

        const canvas = document.createElement("canvas");
        canvas.width = o.size ? o.size.w : outW;
        canvas.height = o.size ? o.size.h : outH;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingEnabled = true;
        ctx.imageSmoothingQuality = "high";
        if (o.bg && o.bg !== "none") {
          ctx.fillStyle = o.bg;
          ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        const dx = Math.round((canvas.width - outW) / 2);
        const dy = Math.round((canvas.height - outH) / 2);
        ctx.drawImage(img, sx, sy, sw, sh, dx, dy, outW, outH);
        return canvas.toDataURL("image/png");
      },
      { url: dataUrl, o: opt }
    );
  }

  /**
   * 生成表情拼图：把某个分组里的每个素材各渲染一张，拼成网格。
   * @param {{listTitle:string, items?:number[], cols?:number, thumb?:number, label?:boolean, gap?:number}} opt
   */
  async sheet(opt) {
    const { listTitle, listIndex, items, cols = 4, thumb = 0.3, label = false, gap = 12 } = opt;

    const list = await this.page.evaluate(
      ({ title, index }) => {
        const r = window.__zseResolveList(title, index);
        if (r.error === "list-missing") {
          return { error: "没有名为「" + title + "」的分组", titles: r.titles };
        }
        if (r.error === "ambiguous") {
          return {
            error: "「" + title + "」有多个同名分组，请用 --list \"名称#序号\" 指定",
            titles: r.titles,
          };
        }
        const l = window.allRowLists[r.listIndex - 1];
        return {
          listIndex: r.listIndex,
          multi: !!l.isAbleToSelectMulti,
          items: (l.items || []).map((it, i) => ({ index: i + 1, name: it.name, id: it.id })),
        };
      },
      { title: listTitle, index: listIndex }
    );

    if (list.error) return { error: list.error, titles: list.titles };

    const picked =
      items && items.length ? list.items.filter((i) => items.includes(i.index)) : list.items;

    if (!picked.length) return { error: "这个分组里没有可用的素材" };

    const frames = [];
    const realRender = await this.page.evaluateHandle(() => window.render);

    for (const item of picked) {
      // 单选分组：点它即可；多选分组：先清空同组再点它，保证每帧只有这一项
      await this.page.evaluate(
        async ({ li, id, multi }) => {
          const l = window.allRowLists[li - 1];
          if (!multi) {
            const el = l.items.find((i) => i.id === id);
            if (el && !el.isSelected) el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
          } else {
            for (const it of l.items) it.isSelected = it.id === id;
          }
          await window.render();
        },
        { li: list.listIndex, id: item.id, multi: list.multi }
      );
      const url = await this.page.evaluate(() => window.canvas.toDataURL("image/png"));
      frames.push({ name: item.name, url });
    }

    const dataUrl = await this.page.evaluate(
      async ({ frames, cols, thumb, label, gap }) => {
        const imgs = await Promise.all(
          frames.map(
            (f) =>
              new Promise((res, rej) => {
                const i = new Image();
                i.onload = () => res(i);
                i.onerror = () => rej(new Error("拼图读图失败"));
                i.src = f.url;
              })
          )
        );
        const cellW = Math.round(imgs[0].naturalWidth * thumb);
        const cellH = Math.round(imgs[0].naturalHeight * thumb);
        const rows = Math.ceil(imgs.length / cols);
        const canvas = document.createElement("canvas");
        canvas.width = cols * cellW + (cols + 1) * gap;
        canvas.height = rows * cellH + (rows + 1) * gap;
        const ctx = canvas.getContext("2d");
        ctx.imageSmoothingQuality = "high";
        imgs.forEach((img, i) => {
          const cx = gap + (i % cols) * (cellW + gap);
          const cy = gap + Math.floor(i / cols) * (cellH + gap);
          ctx.drawImage(img, cx, cy, cellW, cellH);
          if (label) {
            ctx.fillStyle = "rgba(0,0,0,0.55)";
            ctx.fillRect(cx, cy + cellH - 26, 46, 26);
            ctx.fillStyle = "#fff";
            ctx.font = "16px sans-serif";
            ctx.fillText(String(i + 1), cx + 10, cy + cellH - 8);
          }
        });
        return canvas.toDataURL("image/png");
      },
      { frames, cols, thumb, label, gap }
    );

    // 恢复原渲染引用，避免页面被后续 sheet 复用时报错
    void realRender;
    return { dataUrl, frames: frames.map((f) => f.name), cell: { w: 0, h: 0 } };
  }

  /**
   * 用「朗读对口型」模式合成一段动画（GIF89a，透明背景）。
   *
   * 这是编辑器里唯一能产出逐帧动画的模式，链路完全在页面内完成：
   * 音频 → decodeAudioData → 每 20ms 统计能量得到张嘴包络 →
   * 按包络从嘴部图层挑素材逐帧绘制 → 内置 LZW 编码器离线拼 GIF。
   * 所以它和静态渲染一样是确定性的，不依赖实时播放（MP4 那条路才要实时录屏，没用）。
   *
   * 关键点：GIF 编好后原函数会走 lipDownloadBlob 触发 <a download>，
   * 无头环境里我们把它换掉，只留 Blob，再用 base64 取回 Node 侧。
   *
   * @param {object} opt
   * @param {Buffer} opt.audio 音频字节
   * @param {string} [opt.audioName] 文件名（页面只用它当显示名）
   * @param {number} [opt.width] 目标宽度，编辑器上限 480
   * @param {number} [opt.fps] 帧率，编辑器上限 60
   * @param {number} [opt.sensitivity] 灵敏度百分比（20~200）
   * @param {number} [opt.smooth] 平滑百分比（0~100）
   * @param {boolean} [opt.bob] 说话时整体上下浮动
   * @param {number} [opt.bobAmp] 浮动幅度（0~100）
   * @param {number} [opt.bobFreq] 浮动频率 ×10（10~60 即 1.0~6.0Hz）
   * @param {boolean} [opt.blink] 自动眨眼（BETA）。缺省按 false 处理——批量任务之间不串状态，
   *   和编辑器里默认关闭一致；要开就显式传 true
   * @param {number} [opt.blinkSpeed] 眨眼速度倍率（0.5~2.0，页面滑条同档）
   * @param {number} [opt.timeout] 编码超时
   */
  /**
   * 对口型导出的公共准备阶段：进 lip 模式 → 喂音频 → 等包络 → 应用参数 → 等图层就绪。
   * GIF 离线编码、视频实时录制、PNG 序列帧三种输出共用这一段。
   */
  async _prepareLip(opt) {
    const {
      audio,
      audioName = "audio.wav",
      // 尺寸 / 帧率同理：没传就保持项目（或页面）里的值，不强行写成 480 / 30
      width = null,
      fps = null,
      sensitivity,
      smooth,
      bob,
      ust,
      ustName = "score.ust",
      ustOffset,
      bobAmp,
      bobFreq,
      // 这两个不给默认值：CLI 没传就别动页面，项目里的眨眼设置才不会被 1.0× / 关 盖掉
      blink = null,
      blinkSpeed = null,
      timeout = 600000,
      // GIF 只有 480 宽，MP4 能到 1080；这里由调用方决定上限
      maxWidth = 480,
    } = opt;

    // 1) 切到对口型模式：lipEnterMode 会建静态图层快照、自动挑出嘴部素材并锁定嘴部列表
    await this.page.evaluate(() => {
      window.switchMode("lip");
    });
    await this.page.waitForFunction(
      () =>
        window.nowMode === "lip" &&
        window.lipState &&
        Array.isArray(window.lipState.mouthFrames) &&
        window.lipState.mouthFrames.length > 0,
      null,
      { timeout: this.opts.timeout }
    );

    // 2) 把音频做成 File 喂给 lipLoadFile —— 等价于用户在面板里点「选择音频」
    const b64 = audio.toString("base64");
    await this.page.evaluate(
      async ({ b64, name }) => {
        // 截获保存链路，只留 Blob；GIF / 视频分别挂在不同的全局键上
        window.__zseGif = null;
        window.__zseGifName = "";
        window.__zseVideo = null;
        window.__zseVideoName = "";
        window.__zseExportKind = "gif";
        window.lipDownloadBlob = function (blob, filename, onDone, onFail) {
          // 由调用方在导出前设置 __zseExportKind；不能靠 recording 判断，
          // 因为视频保存前 lipExportMp4 会先把 recording 置回 false。
          const key = window.__zseExportKind === "video" ? "__zseVideo" : "__zseGif";
          window[key] = blob;
          window[key + "Name"] = filename || "";
          if (onDone) onDone();
          if (onFail) onFail();
        };
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        window.lipLoadFile(new File([bytes], name));
      },
      { b64, name: audioName }
    );

    // 3) 等口型包络算完（解码失败时 envelope 会一直是 null，这里带状态文字报错）
    try {
      await this.page.waitForFunction(() => window.lipState.envelope !== null, null, {
        timeout: Math.min(timeout, 120000),
      });
    } catch {
      const status = await this.page.evaluate(() => {
        const el = document.getElementById("text_lipStatus");
        return el ? el.textContent : "";
      });
      throw new Error(
        status && /失败/.test(status)
          ? `音频解析失败：${status}`
          : "音频解析失败，换成 mp3 / wav / m4a 再试。"
      );
    }

    // 3.5) 导入 UST 乐谱（BETA）：和「选择音频」一样做成 File 喂进去，
    //      之后画面不用再管元音，lipVowelAt 会在每帧自己查表。
    if (ust) {
      const ub64 = ust.toString("base64");
      // 等「这次导入产生了结果」：lipState.ustImportTick 每次成功 / 失败都会自增，
      // 所以要在喂文件之前先记下当前值。只看 ustTrack !== null 的话，同一页面会话里
      // 先成功导入再导入一份坏谱，会立刻通过等待并拿旧乐谱继续导出~
      const tickBefore = await this.page.evaluate(() => window.lipState.ustImportTick || 0);
      await this.page.evaluate(
        async ({ b64, name }) => {
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          window.lipLoadUstFile(new File([bytes], name));
        },
        { b64: ub64, name: ustName }
      );
      try {
        await this.page.waitForFunction(
          (before) => (window.lipState.ustImportTick || 0) > before,
          tickBefore,
          { timeout: Math.min(timeout, 30000) }
        );
      } catch {
        throw new Error("UST 解析失败：页面没有给出导入结果");
      }
      const ustState = await this.page.evaluate(() => ({
        ok: !!window.lipState.ustTrack,
        err: window.lipState.ustError || "",
      }));
      if (!ustState.ok) {
        throw new Error(ustState.err || "UST 解析失败：没有读到音符（确认是第一轨、文件没坏）");
      }
      if (ustOffset !== null && ustOffset !== undefined && isFinite(Number(ustOffset))) {
        await this.page.evaluate((off) => {
          window.lipState.ustOffset = Number(off);
          window.lipUstUpdateStatus();
        }, Number(ustOffset));
      }
    } else {
      // 没给乐谱时把上一份清掉，别让同一次会话里前后两次导出互相串味
      await this.page.evaluate(() => {
        if (typeof window.lipUstClearTrack === "function") {
          window.lipUstClearTrack();
        } else {
          window.lipState.ustTrack = null;
          window.lipState.ustName = "";
          window.lipState.ustNoteCount = 0;
          window.lipState.ustOffset = 0;
        }
        window.lipState.ustError = "";
        window.lipState.ustEnabled = false;
        if (window.lipUstUpdateStatus) window.lipUstUpdateStatus();
      });
    }

    // 4) 应用参数。这些控件靠 oninput / onchange 写回 lipState，直接改 value 不生效，
    //    所以必须补一个事件派发，和真人拖滑块走同一条路径。
    await this.page.evaluate(
      (o) => {
        const setRange = (id, v) => {
          if (v === null || v === undefined) return;
          const el = document.getElementById(id);
          if (!el) return;
          el.value = String(v);
          el.dispatchEvent(new Event("input", { bubbles: true }));
        };
        setRange("input_lipSensitivity", o.sensitivity);
        setRange("input_lipSmooth", o.smooth);
        setRange("input_lipBobAmp", o.bobAmp);
        setRange("input_lipBobFreq", o.bobFreq);
        if (o.bob !== null && o.bob !== undefined) {
          const el = document.getElementById("input_lipBob");
          if (el) {
            el.checked = !!o.bob;
            el.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        // 自动眨眼（BETA）：勾选框的 onchange 才会把状态写进 lipState，
        // 直接改 checked 不生效；速度滑条同理，用 input 事件走同一条路径。
        // 没闭眼素材时页面会把勾选框置灰，这里照设不报错——是否真的会眨由后面的 info 回读确认。
        if (o.blink !== null && o.blink !== undefined) {
          const el = document.getElementById("input_lipBlink");
          if (el) {
            el.checked = !!o.blink;
            el.dispatchEvent(new Event("change", { bubbles: true }));
          }
        }
        // 时长已由音频定下，这里重排一次时刻表，下面的回读和导出用的是同一份
        if (typeof window.lipBuildBlinkWindows === "function") window.lipBuildBlinkWindows();
        if (o.blinkSpeed !== null && o.blinkSpeed !== undefined) {
          // 页面滑条是 50~200（0.5×~2.0×），超范围时收到最近一档，和在界面上拖到底等价
          const pct = Math.round(Math.min(200, Math.max(50, o.blinkSpeed * 100)) / 10) * 10;
          setRange("input_lipBlinkSpeed", pct);
        }
        const sizeEl = document.getElementById("input_lipExportSize");
        if (sizeEl && o.width) {
          const want = String(o.width);
          // 下拉里的档位是页面按导出类型重建的，--width 指定的档位可能不在其中；
          // 直接赋 value 会静默失败，于是后面读回时就“回落”成了别的尺寸
          let hit = false;
          for (let i = 0; i < sizeEl.options.length; i++) {
            if (String(sizeEl.options[i].value) === want) { hit = true; break; }
          }
          if (!hit) {
            const opt = document.createElement("option");
            opt.value = want;
            opt.textContent = want + "p";
            sizeEl.appendChild(opt);
          }
          sizeEl.value = want;
        }
        const fpsEl = document.getElementById("input_lipExportFps");
        if (fpsEl && o.fps !== null && o.fps !== undefined) {
          fpsEl.value = String(o.fps);
          if (typeof window.lipCommitExportFps === "function") window.lipCommitExportFps();
        }
      },
      { sensitivity, smooth, bob, bobAmp, bobFreq, blink, blinkSpeed, width, fps }
    );

    // 5) 静态图层与区间快照的图片都得加载完，否则导出的帧会缺层
    await this.page.waitForFunction(
      () =>
        window.lipState.staticReady &&
        window.lipRegionsReady() &&
        // 项目里的区间要等音频就绪信号落位之后才算齐（zseProj.js 挂起的那一份）
        (typeof window.zseProjReady !== "function" || window.zseProjReady()),
      null,
      { timeout: this.opts.timeout }
    );

    const canvas = await this.canvasSize();
    const info = await this.page.evaluate((maxW) => {
      const sizeEl = document.getElementById("input_lipExportSize");
      const raw = sizeEl ? String(sizeEl.value || "") : "";
      const got = Number(raw);
      if (!got) throw new Error("导出尺寸没设上（下拉里没有这一档）：" + JSON.stringify(raw));
      return {
        duration: window.lipState.duration,
        fps: window.lipGetExportFps(),
        width: Math.min(maxW, got),
        regions: window.lipState.regions.length,
        mouthFrames: window.lipState.mouthFrames.length,
        blink: (() => {
          const sw = window.lipState.eyeSwap;
          return {
            enabled: !!window.lipState.blinkEnabled,
            speed: Number(window.lipState.blinkSpeed || 1),
            // 有没有可用的闭眼素材：没有的话 enabled 会被页面当作无效
            hasEyeSwap: !!sw,
            closedName: sw && sw.closed ? sw.closed.name : "",
            // 时刻表长度直接反映速度与时长：为 0 说明这一轮不会眨
            windows: Array.isArray(window.lipState.blinkWindows) ? window.lipState.blinkWindows.length : 0,
          };
        })(),
        // 乐谱（BETA）：没导入时 ust 为 null
        ust: window.lipState.ustTrack
          ? {
              notes: window.lipState.ustNoteCount || 0,
              tempo: window.lipState.ustTempo || 0,
              offsetMs: Math.round(window.lipState.ustOffset || 0),
              vowels: Object.keys(window.lipState.ustMouthMap || {}),
              enabled: !!window.lipState.ustEnabled,
            }
          : null,
      };
    }, maxWidth);
    // H.264 要求宽高为偶数，这里先对齐，后面编码和输出都按这个尺寸走
    info.width = Math.max(2, info.width - (info.width % 2));
    info.height = Math.max(2, Math.round((info.width * canvas.h) / canvas.w));
    info.height = Math.max(2, info.height - (info.height % 2));
    return info;
  }

  /** 从页面取回被截获的导出 Blob（base64 + 文件名 + MIME） */
  async _readBlob(winKey) {
    return this.page.evaluate(async (key) => {
      const blob = window[key];
      if (!blob) throw new Error("没有拿到导出 Blob：" + key);
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) {
        s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
      }
      return { b64: btoa(s), name: window[key + "Name"] || "", mime: blob.type || "" };
    }, winKey);
  }

  async exportLipGif(opt) {
    const { timeout = 600000 } = opt;
    const info = await this._prepareLip(opt);

    // 6) 开编。lipExportGif 是「每两帧让一次主线程」的分片循环，只能轮询等结果
    await this.page.evaluate(() => {
      window.__zseExportKind = "gif";
      window.lipState.exporting = false;
      window.lipExportGif();
    });

    const deadline = Date.now() + timeout;
    let lastPct = -1;
    for (;;) {
      const st = await this.page.evaluate(() => ({
        done: window.__zseGif !== null,
        exporting: !!window.lipState.exporting,
        status: (document.getElementById("text_lipExportStatus") || {}).textContent || "",
      }));
      if (st.done) break;
      const pct = /(\d+)%/.exec(st.status);
      if (pct) {
        const v = Number(pct[1]);
        if (v !== lastPct && (v % 20 === 0 || v === 100)) {
          log.step(`  GIF 编码 ${v}%`);
          lastPct = v;
        }
      }
      if (!st.exporting && /失败|错误/.test(st.status)) {
        throw new Error("GIF 导出失败" + (st.status ? `：${st.status}` : ""));
      }
      if (Date.now() > deadline) {
        throw new Error(
          `GIF 编码超时（${Math.round(timeout / 1000)} 秒）` +
            (st.status ? `，页面状态：${st.status}` : "") +
            "。把 --width / --fps 调小一点再试。"
        );
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    // 7) 取回字节
    const out = await this.page.evaluate(async () => {
      const blob = window.__zseGif;
      const buf = new Uint8Array(await blob.arrayBuffer());
      let s = "";
      const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) {
        s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
      }
      return { b64: btoa(s), name: window.__zseGifName };
    });

    const buffer = Buffer.from(out.b64, "base64");
    return {
      buffer,
      bytes: buffer.length,
      gifName: out.name,
      duration: info.duration,
      fps: info.fps,
      width: info.width,
      height: info.height,
      frames: Math.max(1, Math.round(info.duration * info.fps)),
      regions: info.regions,
      mouthFrames: info.mouthFrames,
      blink: info.blink,
      ust: info.ust,
      missing: await this.page.evaluate(() => (window.__zseMissing || []).slice()),
    };
  }

  /**
   * 用编辑器现有的 MediaRecorder 路径导出视频（MP4 优先，环境不支持时退 WebM）。
   * 与离线 GIF 不同：这是实时录制，时长约等于音频长度；画面是编辑器的蓝底视频。
   */
  async exportLipVideo(opt) {
    const info = await this._prepareLip({ ...opt, maxWidth: 1080 });
    const forceMime = opt && opt.mime ? String(opt.mime) : "";

    const supported = await this.page.evaluate(
      () =>
        typeof MediaRecorder !== "undefined" &&
        !!HTMLCanvasElement.prototype.captureStream &&
        typeof window.lipExportMp4 === "function"
    );
    if (!supported) {
      throw new Error("当前环境不支持视频录制（MediaRecorder 或 canvas.captureStream 不可用）");
    }

    // 这条路径就是「实时录制」，明确走 lipExportMp4ByRecording：
    // lipExportMp4 是分发器，会先试离线编码，--encoder record 会被它无视
    await this.page.evaluate((mime) => {
      window.__zseExportKind = "video";
      window.__zseForceMime = mime || null;
      if (typeof window.lipExportMp4ByRecording === "function") {
        window.lipExportMp4ByRecording();
      } else {
        window.lipExportMp4("record");
      }
    }, forceMime);

    // 录制在音频播完后自动 stop；轮询等被截获的视频 Blob
    const deadline = Date.now() + Math.round((info.duration + 15) * 1000);
    for (;;) {
      const st = await this.page.evaluate(() => ({
        done: window.__zseVideo !== null,
        exporting: !!window.lipState.exporting,
        status: (document.getElementById("text_lipExportStatus") || {}).textContent || "",
      }));
      if (st.done) break;
      if (!st.exporting && /失败|错误/.test(st.status)) {
        throw new Error("视频导出失败" + (st.status ? "：" + st.status : ""));
      }
      if (Date.now() > deadline) {
        throw new Error(`视频录制超时（约 ${Math.round(info.duration + 15)} 秒），可改用 --format gif 或 --frames-dir`);
      }
      await new Promise((r) => setTimeout(r, 300));
    }

    const out = await this._readBlob("__zseVideo");
    const dims = await this.page.evaluate((fallback) => ({
      w: window.lipState.exportW || fallback.width,
      h: window.lipState.exportH || fallback.height,
    }), info);
    const buffer = Buffer.from(out.b64, "base64");
    return {
      buffer,
      bytes: buffer.length,
      mime: out.mime,
      videoName: out.name,
      duration: info.duration,
      fps: info.fps,
      width: dims.w,
      height: dims.h,
      frames: Math.max(1, Math.round(info.duration * info.fps)),
      regions: info.regions,
      mouthFrames: info.mouthFrames,
      blink: info.blink,
      ust: info.ust,
      missing: await this.page.evaluate(() => (window.__zseMissing || []).slice()),
    };
  }

  /**
   * 离线导出 MP4：页面内逐帧渲染 + WebCodecs(H.264) 编码 + MP4 封装。
   *
   * 比 exportLipVideo 的实时录制快得多：不再等音频播完一遍，30 秒的音频通常几秒出片，
   * 帧数也是精确的（实时录制会被 rAF 掉帧）。
   *
   * 页面里的 AAC 编码器不一定可用（Chromium 上游构建去掉了 AAC），
   * 所以这里支持只出画面，交给调用方用 ffmpeg 把音轨封进去。
   *
   * @param {object} opt 与 _prepareLip 相同的参数，另加：
   * @param {boolean} [opt.encodeAudio=true] 是否让页面自己编音轨（AAC 优先，退 Opus）；
   *        为 false 时只出画面，由调用方用 ffmpeg 封装音频
   * @param {string|null} [opt.bg] 背景色；null / "none" 时页面临时填黑（MP4 不带 alpha）
   * @param {number} [opt.bitrate] 视频码率
   * @param {number} [opt.timeout] 编码超时（毫秒）
   */
  async exportLipMp4Offline(opt = {}) {
    // 「audio」在 opt 里是音频字节（给 _prepareLip 用），这里换个名字避免撞车
    const { timeout = 600000, encodeAudio = true, bg = "#0000FF", bitrate, onProgress } = opt;
    const info = await this._prepareLip({ ...opt, maxWidth: 1080 });

    const cap = await this.page.evaluate(
      (o) => window.lipMp4Probe(o),
      { width: info.width, height: info.height, fps: info.fps, audio: encodeAudio }
    );
    if (!cap.video) {
      const e = new Error("当前环境无法离线编码 H.264：" + (cap.reason || "编码器不可用"));
      e.code = "NO_WEBCODECS";
      throw e;
    }

    // 页面里把编码跑起来（不 await），Node 侧轮询进度，这样能实时打日志
    await this.page.evaluate(
      ({ width, height, fps, bg, audio, bitrate }) => {
        window.__zseMp4 = null;
        window.__zseMp4Err = null;
        // 同一个页面里连着跑第二个 batch 时，上一次超时置上的取消标志还在，
        // 不复位的话新编码第一帧就被自己取消掉
        window.__zseCancelMp4 = false;
        window.__zseMp4Pct = 0;
        window.__zseMp4Text = "";
        window.lipMp4EncodeOffline({
          width,
          height,
          fps,
          bg,
          audio,
          bitrate,
          shouldCancel: () => !!window.__zseCancelMp4,
          onProgress: (pct, text) => {
            window.__zseMp4Pct = pct;
            window.__zseMp4Text = text || "";
          },
        })
          .then((res) => {
            window.__zseMp4 = res;
          })
          .catch((err) => {
            window.__zseMp4Err = String((err && err.message) || err);
          });
      },
      { width: info.width, height: info.height, fps: info.fps, bg, audio: encodeAudio, bitrate }
    );

    const started = Date.now();
    const deadline = started + timeout;
    let lastPct = -1;
    for (;;) {
      const st = await this.page.evaluate(() => ({
        done: !!window.__zseMp4,
        err: window.__zseMp4Err,
        pct: window.__zseMp4Pct || 0,
        text: window.__zseMp4Text || "",
      }));
      if (st.err) throw new Error("离线编码失败：" + st.err);
      if (st.done) break;
      const pct = Math.floor(st.pct * 100);
      if (pct !== lastPct && (pct % 20 === 0 || pct >= 95)) {
        log.step(`  离线编码 ${pct}%`);
        lastPct = pct;
        if (onProgress) onProgress(pct, st.text);
      }
      if (Date.now() > deadline) {
        await this.page.evaluate(() => {
          window.__zseCancelMp4 = true;
        });
        // 编码器是异步收尾的：等它把这一轮真正跑完（最多再等 15 秒），
        // 然后复位标志，避免残留状态连累同一页面里的下一次导出
        const graceUntil = Date.now() + 15000;
        let settled = false;
        while (Date.now() < graceUntil) {
          const st2 = await this.page.evaluate(() => ({
            done: !!window.__zseMp4,
            err: !!window.__zseMp4Err,
          }));
          if (st2.done || st2.err) { settled = true; break; }
          await new Promise((r) => setTimeout(r, 200));
        }
        await this.page.evaluate(() => {
          window.__zseCancelMp4 = false;
          window.__zseMp4 = null;
          window.__zseMp4Err = null;
        });
        throw new Error(
          `离线编码超时（${Math.round(timeout / 1000)} 秒）` +
            (settled ? "，页面已退出这一轮编码" : "，页面本轮编码在 15 秒内没停下来，建议重启页面或换 --encoder record")
        );
      }
      await new Promise((r) => setTimeout(r, 200));
    }

    const out = await this.page.evaluate(async () => {
      const r = window.__zseMp4;
      const buf = new Uint8Array(await r.blob.arrayBuffer());
      let s = "";
      const CH = 0x8000;
      for (let i = 0; i < buf.length; i += CH) {
        s += String.fromCharCode.apply(null, buf.subarray(i, i + CH));
      }
      return {
        b64: btoa(s),
        bytes: r.blob.size,
        frames: r.frames,
        width: r.width,
        height: r.height,
        hasAudio: !!r.hasAudio,
        codec: r.codec,
        encodeMs: r.ms,
      };
    });

    const buffer = Buffer.from(out.b64, "base64");
    return {
      buffer,
      bytes: buffer.length,
      mime: "video/mp4",
      videoName: "",
      duration: info.duration,
      fps: info.fps,
      width: out.width || info.width,
      height: out.height || info.height,
      frames: out.frames || Math.max(1, Math.round(info.duration * info.fps)),
      regions: info.regions,
      mouthFrames: info.mouthFrames,
      blink: info.blink,
      hasAudio: out.hasAudio,
      codec: out.codec,
      encodeMs: out.encodeMs,
      wallMs: Date.now() - started,
      offline: true,
      missing: await this.page.evaluate(() => (window.__zseMissing || []).slice()),
    };
  }

  /**
   * 导出 PNG 序列帧（离线、可复现，不依赖实时录制）。
   * 返回每帧的 PNG dataURL，由调用方写盘；后续可用 ffmpeg 自行封装 MP4/WebM/GIF。
   */
  async collectLipFrames() {
    return this.page.evaluate(() => {
      const st = window.lipState;
      const fps = window.lipGetExportFps();
      const width = Math.min(480, Number(document.getElementById("input_lipExportSize").value) || 360);
      const height = Math.max(2, Math.round((width * window.canvasSizeY) / window.canvasSizeX));
      const total = Math.max(1, Math.round(st.duration * fps));
      const oc = document.createElement("canvas");
      oc.width = width;
      oc.height = height;
      const octx = oc.getContext("2d");
      const frames = [];
      for (let i = 0; i < total; i++) {
        const t = i / fps;
        window.lipDrawScene(octx, width, height, window.lipOpennessAt(t), null, t);
        frames.push(oc.toDataURL("image/png"));
      }
      return { width, height, count: total, frames };
    });
  }

  /** 画布尺寸（结构脚本写入的 canvasSizeX/Y） */
  async canvasSize() {
    return this.page.evaluate(() => ({ w: window.canvasSizeX, h: window.canvasSizeY }));
  }

  /** 页面里发生过的 JS 异常（用于渲染出来是空白时给用户线索） */
  takePageErrors() {
    const list = this.pageErrors.slice();
    this.pageErrors = [];
    return list;
  }

  /** 切回普通立绘模式（batch 复用同一页面时调用，避免上一条 anim/bqb 残留模式） */
  async resetMode() {
    await this.page.evaluate(() => {
      if (window.nowMode && window.nowMode !== "sprite") window.switchMode("sprite");
    });
  }

  async close() {
    try {
      if (this.browser) await this.browser.close();
    } catch {
      /* 关闭失败无所谓，进程退出会回收 */
    }
    try {
      if (this.server) await this.server.close();
    } catch {
      /* 同上 */
    }
  }
}

/** 延迟加载 playwright，没装依赖时给出人话提示而不是堆栈 */
export async function loadPlaywright() {
  try {
    return await import("playwright");
  } catch (err) {
    if (err && (err.code === "ERR_MODULE_NOT_FOUND" || /Cannot find package/.test(err.message))) {
      const e = new Error(
        "缺少依赖 playwright。请在 cli 目录执行：\n  npm install\n  npm run setup-browser"
      );
      e.code = "NO_PLAYWRIGHT";
      throw e;
    }
    throw err;
  }
}