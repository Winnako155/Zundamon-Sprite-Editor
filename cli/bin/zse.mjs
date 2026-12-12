#!/usr/bin/env node
/*
 * 俊达萌立绘编辑器 · CLI
 * Copyright (C) 2026  Zundamon Sprite Editor CLI contributors
 *
 * 本程序是自由软件：你可以依据 GNU 通用公共许可证（GPL）第 3 版
 * 或（由你选择）任何更新版本重新发布和/或修改它。
 * 本程序按“希望它有用”的原则发布，但不提供任何担保。
 * 详见仓库根目录的 LICENSE 文件。
 *
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * zse —— 俊达萌立绘编辑器命令行入口
 *
 * 喂给它的都是编辑器本来就有的东西：立绘 id、分组名、素材名、预设码。
 * 它做的唯一一件额外的事，是把"手点 + 点导出"换成脚本 + 无头 Chromium。
 */
import { parseArgs } from "node:util";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { spawn } from "node:child_process";

import { resolvePaths, cliVersion, EDITOR_DIRNAME } from "../lib/paths.mjs";
import { readCatalog, matchActors } from "../lib/catalog.mjs";
import { Engine, loadPlaywright } from "../lib/engine.mjs";
import { startServer } from "../lib/server.mjs";
import { log, out, setQuiet, emit, timer, fmtDuration, color } from "../lib/log.mjs";

const HELP = `${color.bold("zse")} —— 俊达萌立绘编辑器命令行工具 v${cliVersion()}

${color.bold("用法")}
  zse <命令> [选项]

${color.bold("命令")}
  list                    列出全部内置立绘（id / 名称 / 画师）
  parts <id>              列出某个立绘的分组与素材，并给出当前预设码
  render                  渲染一张立绘（或按预设码还原一张）
  batch <jobs.json>       按任务文件批量渲染
  sheet                   把某个分组里的素材逐个渲染并拼成一张网格图
  anim                    用音频驱动口型，合成一段 GIF 动画（编辑器的朗读对口型模式）
  doctor                  体检：依赖、浏览器、仓库结构
  serve                   只起本地服务器，用浏览器手动打开编辑器调试
  setup-browser           安装/更新 Chromium（playwright install chromium）

${color.bold("全局选项")}
  --root <路径>           仓库根目录（默认自动向上查找）
  --chrome <路径>         指定 Chromium 可执行文件
  --headed                显示浏览器窗口（排错用）
  --timeout <毫秒>        单步超时，默认 30000
  --json                  stdout 只输出 JSON，日志走 stderr
  --quiet, -q             安静模式
  --help, -h              帮助
  --version, -V           版本

${color.bold("render 选项")}
  --char, -c <id>         立绘 id（zse list 里的第一列）
  --preset <码>           预设码，格式 人物id|列表.素材,列表.素材
  --preset-file <文件>    从文件读预设码
  --set "分组=素材"       点选一个素材，可重复；分组和素材都支持名称或 id
                          同名分组用 "面部#7=脸红" 指定第 7 组
  --direct                不模拟点击，直接置位（更快，但会跳过立绘联动钩子）
  --out, -o <文件>        输出路径，默认 ./<id>.png
  --scale <倍率>          缩放，默认 1
  --bg <颜色|none>        铺底色，如 "#ffffff"、"white"，默认 none（透明）
  --trim                  裁掉透明边
  --pad <像素>            配合 --trim，裁切后留白，默认 0
  --size <宽x高>          输出尺寸，等比缩放居中，如 512x768
  --print-preset          渲染后把等效预设码打到 stdout

${color.bold("anim 选项")}
  --char, -c <id>         立绘 id
  --preset <码>           预设码（会用其中的静态层，嘴部由音频驱动）
  --set "分组=素材"       预选静态层（眼睛、腮红等），可重复
  --audio <文件>          必填，驱动口型的音频，mp3 / wav / m4a / ogg
  --width <像素>          GIF 宽度，默认 480（编辑器上限 480）
  --fps <帧率>            帧率，默认 30（上限 60）
  --sensitivity <百分比>  口型灵敏度，20~200，默认 100
  --smooth <百分比>       口型平滑，0~100，默认 40
  --bob                   说话时整体上下浮动（默认跟随编辑器当前设置）
  --no-bob                关掉浮动
  --bob-amp <百分比>      浮动幅度 0~100，默认 50
  --bob-freq <数值x10>    浮动频率，10~60 表示 1.0~6.0Hz，默认 30
  --out, -o <文件>        输出路径，默认 ./<id>.gif

${color.bold("sheet 选项")}
  --char, -c <id>         必填，立绘 id
  --list, -l <分组名>     必填，要遍历的分组，如 "嘴巴"
  --items <1,3,5>         只取指定序号（从 1 开始），默认全部
  --cols <列数>           网格列数，默认 4
  --thumb <倍率>          每格缩放，默认 0.3
  --label                 每格左上角画序号
  --out, -o <文件>        输出路径，默认 ./<id>-<分组>.png

${color.bold("示例")}
  zse list
  zse parts ankomon
  zse render -c ankomon --set "眼睛=闭眼" --set "嘴巴=微笑" -o smile.png
  zse render --preset "zun2.3|2.2,4.1,9.4" -o out.png
  zse sheet -c ankomon -l 嘴巴 --cols 5 -o mouths.png
  zse anim -c ankomon --audio 台词.wav --set "眼睛=睁开" -o 说话.gif
  zse batch jobs.json --outdir ./小剧场
`;

const OPTIONS = {
  help: { type: "boolean", short: "h" },
  version: { type: "boolean", short: "V" },
  quiet: { type: "boolean", short: "q" },
  json: { type: "boolean" },
  root: { type: "string" },
  chrome: { type: "string" },
  headed: { type: "boolean" },
  timeout: { type: "string" },

  char: { type: "string", short: "c" },
  preset: { type: "string" },
  "preset-file": { type: "string" },
  set: { type: "string", multiple: true },
  direct: { type: "boolean" },
  out: { type: "string", short: "o" },
  scale: { type: "string" },
  bg: { type: "string" },
  trim: { type: "boolean" },
  pad: { type: "string" },
  size: { type: "string" },
  "print-preset": { type: "boolean" },

  audio: { type: "string" },
  width: { type: "string" },
  fps: { type: "string" },
  sensitivity: { type: "string" },
  smooth: { type: "string" },
  bob: { type: "boolean" },
  "no-bob": { type: "boolean" },
  "bob-amp": { type: "string" },
  "bob-freq": { type: "string" },
  "encode-timeout": { type: "string" },

  list: { type: "string", short: "l" },
  items: { type: "string" },
  cols: { type: "string" },
  thumb: { type: "string" },
  label: { type: "boolean" },

  outdir: { type: "string" },
  "fail-fast": { type: "boolean" },
  port: { type: "string" },
  open: { type: "boolean" },
  force: { type: "boolean" },
};

/**
 * Playwright 会把页面内的异常包成 "page.evaluate: Error: xxx" 并附一整段调用栈。
 * 用户关心的是 xxx，栈只在 ZSE_DEBUG 时才需要。
 */
function cleanError(err) {
  let msg = err && err.message ? err.message : String(err);
  msg = msg.replace(/^page\.evaluate:\s*(Error:\s*)?/, "");
  msg = msg.split(/\n\s+at\s/)[0];
  return msg.trim();
}

function fail(err, code = 1) {
  log.error(cleanError(err));
  if (process.env.ZSE_DEBUG && err && err.stack) process.stderr.write(err.stack + "\n");
  process.exit(code);
}

/** "宽x高" 或 "宽*高" */
function parseSize(raw) {
  if (!raw) return undefined;
  const m = /^(\d+)\s*[xX*×]\s*(\d+)$/.exec(String(raw).trim());
  if (!m) throw new Error(`--size 格式应为 512x768，收到的是 ${raw}`);
  return { w: Number(m[1]), h: Number(m[2]) };
}

/** "分组=素材"；分组支持 "面部#7=脸红" 的形式在同名分组里消歧 */
function parseSetArg(raw) {
  const text = String(raw);
  const at = text.indexOf("=");
  if (at <= 0) throw new Error(`--set 需要 "分组=素材" 的形式，收到的是 ${raw}`);
  const list = text.slice(0, at).trim();
  const item = text.slice(at + 1).trim();
  const m = /^(.*?)#(\d+)$/.exec(list);
  if (m) return { list: m[1].trim(), index: Number(m[2]), item };
  return { list, item };
}

/** 同 parseSetArg，但只解析分组名（sheet 用） */
function parseListArg(raw) {
  const text = String(raw || "").trim();
  const m = /^(.*?)#(\d+)$/.exec(text);
  if (m) return { listTitle: m[1].trim(), listIndex: Number(m[2]) };
  return { listTitle: text };
}

function num(raw, dflt, name) {
  if (raw === undefined) return dflt;
  const v = Number(raw);
  if (!Number.isFinite(v)) throw new Error(`--${name} 需要一个数字，收到的是 ${raw}`);
  return v;
}

/** 保证输出目录存在；返回绝对路径 */
async function ensureOut(file) {
  const abs = path.resolve(file);
  await fsp.mkdir(path.dirname(abs), { recursive: true });
  return abs;
}

async function writePng(abs, dataUrl) {
  const base64 = String(dataUrl).replace(/^data:image\/\w+;base64,/, "");
  const buf = Buffer.from(base64, "base64");
  await fsp.writeFile(abs, buf);
  return buf.length;
}

/** 从预设码里摸出人物 id（格式校验交给页面内的 parsePresetCode） */
function actorKeyFromPreset(code) {
  const t = String(code || "").trim();
  const bar = t.indexOf("|");
  return bar > 0 ? t.slice(0, bar).trim() : t;
}

async function readPresetText(opts) {
  if (opts.preset) return opts.preset;
  if (opts["preset-file"]) {
    const raw = await fsp.readFile(path.resolve(opts["preset-file"]), "utf8");
    const line = raw
      .split(/\r?\n/)
      .map((s) => s.trim())
      .filter((s) => s && !s.startsWith("#"))[0];
    if (!line) throw new Error("预设码文件是空的");
    return line;
  }
  return "";
}

// ---------------------------------------------------------------- 命令实现

async function cmdList(opts, paths) {
  let catalog = readCatalog(paths.editorDir).map((a) => ({ ...a, source: "builtin" }));

  // 静态解析失败（作者改了 decideView.js 的写法）时回退到浏览器
  if (!catalog.length) {
    log.step("静态解析没有命中，改用浏览器读取角色表…");
    const engine = new Engine(engineOpts(opts, paths));
    try {
      await engine.start();
      catalog = await engine.actors();
    } finally {
      await engine.close();
    }
  }

  if (opts.json) {
    emit(JSON.stringify(catalog, null, 2));
    return;
  }

  const pad = Math.max(...catalog.map((a) => a.key.length), 3);
  out(color.bold(`${"id".padEnd(pad)}  名称            角色            画师`));
  for (const a of catalog) {
    out(
      `${a.key.padEnd(pad)}  ${a.name.padEnd(14)}  ${(a.character || "").padEnd(14)}  ${a.painter || ""}`
    );
  }
  out("");
  out(color.dim(`共 ${catalog.length} 个。用 zse parts <id> 看某个立绘的分组与素材。`));
}

async function cmdParts(opts, paths) {
  const key = opts.char || opts._[1];
  if (!key) throw new Error("用法：zse parts <立绘id>");

  const engine = new Engine(engineOpts(opts, paths));
  try {
    await engine.start();
    const info = await engine.loadActor(key);
    const parts = await engine.parts();

    if (opts.json) {
      emit(JSON.stringify({ actorKey: parts.actorKey, name: parts.actor, canvas: parts.canvas, preset: parts.preset, lists: parts.lists }, null, 2));
      return;
    }

    out("");
    out(color.bold(`${parts.actor}（${parts.actorKey}）  ${parts.canvas.width}×${parts.canvas.height}`));
    out(color.dim(`当前预设码：${parts.preset || "（空）"}`));
    out("");
    for (const l of parts.lists) {
      const tags = [l.multi ? "多选" : "单选"];
      if (!l.visible) tags.push("当前隐藏");
      out(`${color.bold(String(l.index).padStart(2) + ". " + l.title)} ${color.dim("[" + tags.join("/") + "]")}`);
      const line = l.items
        .map((it) => (it.selected ? color.green(`[${it.index}]${it.name}`) : color.dim(`[${it.index}]${it.name}`)))
        .join("  ");
      out("    " + line);
    }
    out("");
    out(color.dim("渲染示例： zse render -c " + key + ' --set "' + parts.lists[0].title + "=" + parts.lists[0].items[0].name + '"'));
  } finally {
    await engine.close();
  }
}

function engineOpts(opts, paths) {
  return {
    root: paths.root,
    chrome: opts.chrome,
    headed: !!opts.headed,
    timeout: num(opts.timeout, 30000, "timeout"),
  };
}

async function renderOne(engine, job) {
  const started = timer();

  const presetText = job.preset || "";
  const key = job.char || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) throw new Error("需要 --char 或 --preset 指定立绘");

  const info = await engine.loadActor(key);

  if (presetText) {
    const parsed = await engine.applyPreset(presetText);
    // 预设码自带人物 id，和 --char 矛盾时以报错代替静默覆盖，避免出图对不上人
    if (job.char && parsed.actorKey && parsed.actorKey !== job.char) {
      log.warn(`预设码里的立绘是 ${parsed.actorKey}，与 --char ${job.char} 不一致，按预设码为准`);
    }
  }

  if (job.sets && job.sets.length) {
    if (job.direct) {
      await applySetsDirect(engine, job.sets);
    } else {
      await engine.applySets(job.sets);
    }
  }

  const { dataUrl, missing, empty } = await engine.renderPng();
  const finalUrl = await engine.transform(dataUrl, {
    scale: job.scale,
    bg: job.bg,
    trim: job.trim,
    pad: job.pad,
    size: job.size,
  });

  const outAbs = await ensureOut(job.out);
  const bytes = await writePng(outAbs, finalUrl);

  const parts = await engine.parts();

  return {
    file: outAbs,
    bytes,
    actorKey: key,
    actor: info.name,
    canvas: `${parts.canvas.width}x${parts.canvas.height}`,
    preset: parts.preset,
    missing,
    empty,
    ms: Math.round(started() * 1000),
  };
}

/** --direct：直接改 isSelected，不触发点击事件（也就跳过立绘联动钩子） */
async function applySetsDirect(engine, sets) {
  await engine.page.evaluate((pairs) => {
    const errors = [];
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
      if (!target.isAbleToSelectMulti) for (const it of target.items) it.isSelected = false;
      hit.isSelected = true;
    }
    if (errors.length) throw new Error(errors.join("；"));
  }, sets);
}

async function cmdRender(opts, paths) {
  const presetText = await readPresetText(opts);
  const sets = (opts.set || []).map(parseSetArg);
  const key = opts.char || (presetText ? actorKeyFromPreset(presetText) : "");

  if (!key) throw new Error("需要 --char <立绘id> 或 --preset <预设码>。先跑 zse list 看看有哪些。");

  const outFile = opts.out || `${key}.png`;
  const job = {
    char: opts.char,
    preset: presetText,
    sets,
    direct: !!opts.direct,
    out: outFile,
    scale: num(opts.scale, 1, "scale"),
    bg: opts.bg,
    trim: !!opts.trim,
    pad: num(opts.pad, 0, "pad"),
    size: parseSize(opts.size),
  };

  const engine = new Engine(engineOpts(opts, paths));
  const started = timer();
  try {
    await engine.start();
    const result = await renderOne(engine, job);

    if (opts["print-preset"]) emit(result.preset);

    if (opts.json) {
      emit(JSON.stringify(result, null, 2));
    } else {
      log.ok(`${result.actor} → ${result.file}`);
      log.step(`${result.canvas}  ${(result.bytes / 1024).toFixed(0)} KB  用时 ${fmtDuration(started())}`);
      if (result.missing.length) {
        log.warn(`有 ${result.missing.length} 个素材缺失，已按透明处理：`);
        for (const m of result.missing.slice(0, 8)) log.plain("    " + m);
        if (result.missing.length > 8) log.plain("    …还有 " + (result.missing.length - 8) + " 个");
      }
      if (result.empty) {
        log.error("输出整张全透明：选中的图层全都没画上去，检查一下素材是否缺失或分组名写错了。");
        process.exitCode = 1;
      }
    }
  } finally {
    await engine.close();
  }
}

async function cmdBatch(opts, paths) {
  const file = opts._[1];
  if (!file) throw new Error("用法：zse batch <jobs.json>");

  const rawText = await fsp.readFile(path.resolve(file), "utf8");
  let conf;
  try {
    conf = JSON.parse(rawText);
  } catch (err) {
    throw new Error("任务文件不是合法 JSON：" + err.message);
  }

  const jobs = Array.isArray(conf) ? conf : conf.jobs;
  if (!Array.isArray(jobs) || !jobs.length) throw new Error("任务文件里没有 jobs 数组");

  const outdir = path.resolve(opts.outdir || conf.outdir || "out");
  const defaults = (!Array.isArray(conf) && conf.defaults) || {};
  await fsp.mkdir(outdir, { recursive: true });

  const engine = new Engine(engineOpts(opts, paths));
  const started = timer();
  const results = [];
  const failures = [];

  try {
    await engine.start();
    for (let i = 0; i < jobs.length; i++) {
      const j = { ...defaults, ...jobs[i] };
      const label = `[${i + 1}/${jobs.length}] ${j.char || actorKeyFromPreset(j.preset || "")} ${j.out || ""}`;
      log.step(label);

      // 兼容 set（对象）与 sets（数组）两种写法
      const sets = j.sets
        ? j.sets.map((s) => (typeof s === "string" ? parseSetArg(s) : s))
        : j.set
        ? Object.entries(j.set).map(([list, item]) => {
            const { listTitle, listIndex } = parseListArg(list);
            return { list: listTitle, index: listIndex, item: String(item) };
          })
        : [];

      const outName = j.out || `${j.char || actorKeyFromPreset(j.preset || "")}-${i + 1}.png`;
      try {
        const result = await renderOne(engine, {
          char: j.char,
          preset: j.preset || "",
          sets,
          direct: !!j.direct,
          out: path.isAbsolute(outName) ? outName : path.join(outdir, outName),
          scale: j.scale ?? 1,
          bg: j.bg,
          trim: !!j.trim,
          pad: j.pad || 0,
          size: typeof j.size === "string" ? parseSize(j.size) : j.size,
        });
        results.push(result);
        log.ok(`  ${path.basename(result.file)}  ${(result.bytes / 1024).toFixed(0)} KB  ${result.ms}ms`);
      } catch (err) {
        failures.push({ job: j, error: cleanError(err) });
        log.error(`  ${cleanError(err)}`);
        if (opts["fail-fast"]) throw err;
      }
    }
  } finally {
    await engine.close();
  }

  const summary = {
    total: jobs.length,
    ok: results.length,
    failed: failures.length,
    outdir,
    elapsed: fmtDuration(started()),
    results,
    failures,
  };

  if (opts.json) {
    emit(JSON.stringify(summary, null, 2));
  } else {
    log.plain("");
    log.plain(
      color.bold(`完成 ${summary.ok}/${summary.total}，用时 ${summary.elapsed}，输出目录 ${outdir}`)
    );
  }
  if (failures.length) process.exitCode = 2;
}

async function cmdSheet(opts, paths) {
  const key = opts.char;
  const listTitle = opts.list;
  if (!key || !listTitle) throw new Error('用法：zse sheet -c <立绘id> -l "<分组名>"');

  const items = opts.items
    ? String(opts.items)
        .split(/[,，\s]+/)
        .filter(Boolean)
        .map((n) => Number(n))
    : undefined;

  const engine = new Engine(engineOpts(opts, paths));
  try {
    await engine.start();
    await engine.loadActor(key);

    const sheet = await engine.sheet({
      ...parseListArg(listTitle),
      items,
      cols: num(opts.cols, 4, "cols"),
      thumb: num(opts.thumb, 0.3, "thumb"),
      label: !!opts.label,
    });

    if (sheet.error) {
      throw new Error(
        sheet.error + (sheet.titles ? `\n可选分组：${sheet.titles.join("、")}` : "")
      );
    }

    const outFile = opts.out || `${key}-${listTitle}.png`;
    const abs = await ensureOut(outFile);
    const bytes = await writePng(abs, sheet.dataUrl);

    if (opts.json) {
      emit(JSON.stringify({ file: abs, bytes, frames: sheet.frames }, null, 2));
    } else {
      log.ok(`${sheet.frames.length} 帧 → ${abs}`);
      log.step(`${(bytes / 1024).toFixed(0)} KB`);
    }
  } finally {
    await engine.close();
  }
}

async function cmdAnim(opts, paths) {
  const presetText = await readPresetText(opts);
  const sets = (opts.set || []).map(parseSetArg);
  const key = opts.char || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) throw new Error("需要 --char <立绘id> 或 --preset <预设码>。先跑 zse list 看看有哪些。");

  if (!opts.audio) throw new Error("需要 --audio <音频文件>（mp3 / wav / m4a / ogg 都行）");
  const audioAbs = path.resolve(opts.audio);
  let audio;
  try {
    audio = await fsp.readFile(audioAbs);
  } catch {
    throw new Error("读不到音频文件：" + audioAbs);
  }
  if (!audio.length) throw new Error("音频文件是空的：" + audioAbs);

  const outAbs = await ensureOut(opts.out || `${key}.gif`);
  const engine = new Engine(engineOpts(opts, paths));
  const started = timer();

  try {
    await engine.start();
    const info = await engine.loadActor(key);

    if (presetText) {
      const parsed = await engine.applyPreset(presetText);
      if (opts.char && parsed.actorKey && parsed.actorKey !== opts.char) {
        log.warn(`预设码里的立绘是 ${parsed.actorKey}，与 --char ${opts.char} 不一致，按预设码为准`);
      }
    }
    // 眼睛/腮红这类静态层先选好，再进对口型模式（模式切换时才会拍快照）
    if (sets.length) await engine.applySets(sets);

    log.step(`合成动画：${info.name} ${path.basename(audioAbs)}`);

    const result = await engine.exportLipGif({
      audio,
      audioName: path.basename(audioAbs),
      width: num(opts.width, 480, "width"),
      fps: num(opts.fps, 30, "fps"),
      sensitivity: opts.sensitivity === undefined ? undefined : num(opts.sensitivity, 100, "sensitivity"),
      smooth: opts.smooth === undefined ? undefined : num(opts.smooth, 40, "smooth"),
      bob: opts.bob === undefined ? opts["no-bob"] ? false : undefined : true,
      bobAmp: opts["bob-amp"] === undefined ? undefined : num(opts["bob-amp"], 50, "bob-amp"),
      bobFreq: opts["bob-freq"] === undefined ? undefined : num(opts["bob-freq"], 30, "bob-freq"),
      timeout: num(opts["encode-timeout"], 600000, "encode-timeout"),
    });

    await fsp.writeFile(outAbs, result.buffer);

    const summary = {
      file: outAbs,
      bytes: result.bytes,
      actorKey: key,
      actor: info.name,
      audio: audioAbs,
      seconds: Number(result.duration.toFixed(2)),
      fps: result.fps,
      frames: result.frames,
      size: `${result.width}x${result.height}`,
      regions: result.regions,
      mouthFrames: result.mouthFrames,
      missing: result.missing,
      ms: Math.round(started() * 1000),
    };

    if (opts.json) {
      emit(JSON.stringify(summary, null, 2));
    } else {
      log.ok(`${summary.actor} → ${summary.file}`);
      log.step(
        `${summary.size}  ${summary.fps}fps  ${summary.frames} 帧  ${summary.seconds}s  ` +
          `${(summary.bytes / 1024).toFixed(0)} KB  用时 ${fmtDuration(started())}`
      );
      if (summary.missing.length) {
        log.warn(`有 ${summary.missing.length} 个素材缺失，已按透明处理（连嘴都可能缺）`);
      }
    }
  } finally {
    await engine.close();
  }
}

async function cmdDoctor(opts, paths) {
  const lines = [];
  const ok = (label, detail = "") => lines.push([color.green("✓"), label, detail]);
  const bad = (label, detail = "") => lines.push([color.red("✗"), label, detail]);
  const warn = (label, detail = "") => lines.push([color.yellow("!"), label, detail]);

  // Node
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 18) ok("Node", "v" + process.versions.node);
  else bad("Node", "v" + process.versions.node + "，需要 >= 18.17");

  // 仓库
  ok("仓库根目录", paths.root);
  ok("编辑器入口", `${EDITOR_DIRNAME}/index.html`);

  const catalog = readCatalog(paths.editorDir);
  if (catalog.length) ok("内置立绘", `${catalog.length} 个`);
  else warn("内置立绘", "静态解析为 0，可能 decideView.js 改了写法");

  const jsDirCount = fs.existsSync(paths.jsDir) ? fs.readdirSync(paths.jsDir).length : 0;
  ok("结构脚本", `${jsDirCount} 个文件`);

  // playwright
  try {
    const pw = await loadPlaywright();
    ok("playwright", "已安装");
    const exe = pw.chromium.executablePath();
    if (fs.existsSync(exe)) ok("Chromium", exe);
    else bad("Chromium", `未找到 ${exe}\n     执行： zse setup-browser`);
  } catch (err) {
    bad("playwright", err.message.replace(/\n/g, "\n     "));
  }

  // 端口
  try {
    const s = await startServer(paths.root, { port: 0 });
    ok("本地静态服务器", `可监听 127.0.0.1:${s.port}`);
    await s.close();
  } catch (err) {
    bad("本地静态服务器", err.message);
  }

  if (process.env.PLAYWRIGHT_BROWSERS_PATH) {
    warn("PLAYWRIGHT_BROWSERS_PATH", process.env.PLAYWRIGHT_BROWSERS_PATH);
  }

  if (opts.json) {
    emit(JSON.stringify(lines.map(([s, l, d]) => ({ status: s, label: l, detail: d })), null, 2));
    return;
  }
  for (const [mark, label, detail] of lines) {
    out(`${mark} ${label.padEnd(16)} ${color.dim(detail)}`);
  }
}

async function cmdServe(opts, paths) {
  const server = await startServer(paths.root, { port: num(opts.port, 0, "port") });
  log.ok(`编辑器地址：${server.editorUrl}`);
  log.plain(color.dim("Ctrl+C 退出。这个地址也能直接用桌面浏览器打开，手动点选后用浏览器自带的截图/下载。"));
  if (opts.open) {
    const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "start" : "xdg-open";
    spawn(cmd, [server.editorUrl], { stdio: "ignore", detached: true }).unref();
  }
  await new Promise((resolve) => {
    process.on("SIGINT", resolve);
    process.on("SIGTERM", resolve);
  });
  await server.close();
}

async function cmdSetupBrowser(opts) {
  log.step("安装 Chromium（playwright install chromium）…");
  const args = ["playwright", "install", "chromium"];
  if (opts.force) args.push("--force");
  await new Promise((resolve, reject) => {
    const p = spawn(process.execPath === "" ? "npx" : npxBin(), args, {
      stdio: "inherit",
      env: process.env,
      cwd: path.resolve(path.dirname(new URL(import.meta.url).pathname), ".."),
    });
    p.on("exit", (code) => (code === 0 ? resolve() : reject(new Error("安装失败，退出码 " + code))));
    p.on("error", reject);
  });
  log.ok("完成");
}

function npxBin() {
  return process.platform === "win32" ? "npx.cmd" : "npx";
}

// ---------------------------------------------------------------- 主流程

async function main() {
  let parsed;
  try {
    parsed = parseArgs({ options: OPTIONS, allowPositionals: true, args: process.argv.slice(2) });
  } catch (err) {
    log.error(err.message);
    log.plain(color.dim("用 zse --help 查看用法"));
    process.exit(1);
  }

  const opts = { ...parsed.values, _: parsed.positionals };
  if (opts.quiet) setQuiet(true);

  if (opts.version) {
    console.log(cliVersion());
    return;
  }
  if (opts.help || !opts._.length) {
    console.log(HELP);
    return;
  }

  const [command] = opts._;

  try {
    if (command === "setup-browser") {
      await cmdSetupBrowser(opts);
      return;
    }

    const paths = resolvePaths(opts.root);

    switch (command) {
      case "list":
        await cmdList(opts, paths);
        break;
      case "parts":
        await cmdParts(opts, paths);
        break;
      case "render":
        await cmdRender(opts, paths);
        break;
      case "batch":
        await cmdBatch(opts, paths);
        break;
      case "sheet":
        await cmdSheet(opts, paths);
        break;
      case "anim":
        await cmdAnim(opts, paths);
        break;
      case "doctor":
        await cmdDoctor(opts, paths);
        break;
      case "serve":
        await cmdServe(opts, paths);
        break;
      default:
        log.error(`未知命令：${command}`);
        log.plain(color.dim("可用命令：list / parts / render / batch / sheet / doctor / serve / setup-browser"));
        process.exit(1);
    }
  } catch (err) {
    fail(err);
  }
}

// 打断时安静退出，别把 Chromium 进程留在后台
process.on("SIGINT", () => process.exit(130));

main();