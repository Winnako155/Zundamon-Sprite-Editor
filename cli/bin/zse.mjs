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
import { hasFfmpeg, muxMp4WithAudio, ffmpegVersion } from "../lib/mux.mjs";
import { exportDefaults } from "../lib/proj-defaults.mjs";
import { log, out, setQuiet, emit, timer, fmtDuration, color } from "../lib/log.mjs";

const HELP = `${color.bold("zse")} —— 俊达萌立绘编辑器命令行工具 v${cliVersion()}

${color.bold("用法")}
  zse <命令> [选项]

${color.bold("命令")}
  list                    列出全部内置立绘（id / 名称 / 画师）
  parts <id>              列出某个立绘的分组与素材，并给出当前预设码
  info                    读取立绘元信息：画布、预设码、勾选数、缺失素材
  preset                  只输出或解析预设码，不渲染图片
  render                  渲染一张立绘（或按预设码还原一张）
  batch <jobs.json>       按任务文件批量出图（render / anim / bqb 三类任务）
  sheet                   把某个分组里的素材逐个渲染并拼成一张网格图
  anim                    用音频驱动口型，合成 GIF / 视频 / PNG 序列帧
  bqb                     表情包合成：人物层 + 图片图层 + 字幕，输出 PNG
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
  --project <文件>        读 .zseproj：立绘、图层勾选、口型参数、区间样式、导出设置全按项目来
  --audio <文件>          必填，驱动口型的音频，mp3 / wav / m4a / ogg
  --width <像素>          GIF 宽度，默认 480（编辑器上限 480）
  --fps <帧率>            帧率，默认 30（上限 60）
  --sensitivity <百分比>  口型灵敏度，20~200，默认 100
  --smooth <百分比>       口型平滑，0~100，默认 40
  --bob                   说话时整体上下浮动（默认跟随编辑器当前设置）
  --no-bob                关掉浮动
  --bob-amp <百分比>      浮动幅度 0~100，默认 50
  --bob-freq <数值x10>    浮动频率，10~60 表示 1.0~6.0Hz，默认 30
  --blink                 自动眨眼（BETA，需该立绘自带闭眼素材，默认关）
  --blink-speed <倍率>    眨眼速度 0.5~2.0，默认 1.0，间隔和合眼时长一起缩放
  --ust <文件>            UTAU 乐谱（.ust，BETA）：按歌词的元音定口型，
                          三个俊达萌（zun1.1 / zun2.3 / zun3.2）有内置嘴型对照表
  --ust-offset <毫秒>     音频相对乐谱的偏移，默认自动估；估歪了可以用它手动压
  --format <gif|mp4|webm> 输出格式，默认 gif
  --encoder <auto|offline|record>  MP4 编码方式，默认 auto
                          auto：先试离线编码（页面逐帧渲染 + WebCodecs，不等音频播完），
                          环境不支持就退回实时录制；record 保留老的 MediaRecorder 录制
  --bg <颜色|none>        MP4 背景色，默认 "#0000ff"；none = 透明底（MP4 不支持 alpha，会填黑）
  --encoder offline 与 --format webm 互斥：离线编码只出 H.264 MP4
  --bitrate <比特/秒>     MP4 视频码率，默认按 宽×高×fps×0.1 估
  --no-audio              只出画面，不封音轨
  --audio-bitrate <码率>  用 ffmpeg 补音轨时的 AAC 码率，默认 128k
  --frames-dir <目录>     额外导出 PNG 序列帧（离线、可复现，可用 ffmpeg 再封装）
  --out, -o <文件>        输出路径，默认 ./<id>.gif

${color.bold("bqb 选项")}
  --char, -c <id>         立绘 id
  --preset <码>           预设码（静态层）
  --set "分组=素材"       预选静态层，可重复
  --layers-file <JSON>    图层/字幕/人物层变换配置（见 jobs.example.json 的 bqb 示例）
  --bg <颜色>             画板底色，默认编辑器底色
  --out, -o <文件>        输出路径，默认 ./<id>-bqb.png
  --trim / --pad / --size 与 render 相同的后处理选项

${color.bold("preset 选项")}
  --decode <码>           只解析预设码语法，输出 actorKey 与 picks，不改页面
  --preset-file <文件>    从文件读预设码（decode 或 compose 都可用）
  --char / --set          compose 模式：按点选结果输出等效预设码

${color.bold("通用输出")}
  --manifest              输出旁写一份 <输出文件>.manifest.json 清单（预设码、参数、版本、缺失素材）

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
  zse info -c ankomon --json
  zse preset --decode "zun2.3|2.2,4.1,9.4"
  zse render -c ankomon --set "眼睛=闭眼" --set "嘴巴=微笑" -o smile.png
  zse render --preset "zun2.3|2.2,4.1,9.4" -o out.png
  zse sheet -c ankomon -l 嘴巴 --cols 5 -o mouths.png
  zse anim -c ankomon --audio 台词.wav --set "眼睛=睁开" -o 说话.gif
  zse anim -c ankomon --audio 台词.wav --format mp4 -o 说话.mp4
  zse anim --project 小剧场.zseproj --audio 台词.wav -o 说话.gif
  zse anim -c ankomon --audio 台词.wav --format webm --frames-dir frames
  zse anim -c zun3.2 --audio 歌.wav --ust 歌.ust -o 唱歌.gif
  zse bqb -c ankomon --layers-file sticker.json -o sticker.png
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
  project: { type: "string" },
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
  blink: { type: "boolean" },
  "blink-speed": { type: "string" },
  "encode-timeout": { type: "string" },
  ust: { type: "string" },
  "ust-offset": { type: "string" },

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

  decode: { type: "string" },
  "layers-file": { type: "string" },
  format: { type: "string" },
  encoder: { type: "string" },
  bitrate: { type: "string" },
  "no-audio": { type: "boolean" },
  "audio-bitrate": { type: "string" },
  "frames-dir": { type: "string" },
  manifest: { type: "boolean" },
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

/** 读 JSON 配置文件（bqb 图层/字幕配置、batch 任务文件复用） */
async function readJsonConfig(file) {
  const raw = await fsp.readFile(path.resolve(file), "utf8");
  try {
    return JSON.parse(raw);
  } catch (err) {
    throw new Error("配置文件不是合法 JSON：" + err.message);
  }
}

/** 本地图片 → dataURL，供页面内 Image 直接加载（不走文件选择框） */
async function readImageDataUrl(file) {
  const abs = path.resolve(file);
  const buf = await fsp.readFile(abs);
  const ext = path.extname(abs).toLowerCase().replace(/^\./, "");
  const mime = ext === "jpg" ? "jpeg" : ext || "png";
  return `data:image/${mime};base64,${buf.toString("base64")}`;
}

/** 把 batch 任务 / 单条命令的结果包一层清单元数据；导出 Buffer 不进 JSON 清单 */
function envelope(result, job) {
  const { buffer, ...rest } = result || {};
  return {
    cliVersion: cliVersion(),
    generatedAt: new Date().toISOString(),
    params: job || {},
    ...rest,
  };
}

/** 写旁挂清单：<输出文件>.manifest.json */
async function writeManifest(outFile, result) {
  const manifest = outFile + ".manifest.json";
  await fsp.writeFile(manifest, JSON.stringify(result, null, 2));
  return manifest;
}

/** 公共的“选立绘 + 预设码 + 点静态层”准备步骤，render / info / bqb 共用 */
/** 读 .zseproj：只做格式与版本校验，字段的语义交给页面里的 zseProjApplyData */
async function readProjectFile(file) {
  const abs = path.resolve(file);
  let raw;
  try {
    raw = await fsp.readFile(abs, "utf8");
  } catch (e) {
    throw new Error("读不到项目文件：" + abs);
  }
  let data;
  try {
    data = JSON.parse(raw);
  } catch (e) {
    throw new Error("项目文件不是合法 JSON：" + abs);
  }
  if (!data || data.format !== "zundamon-sprite-editor-project") {
    throw new Error("这不是项目文件（format 字段不对）：" + abs);
  }
  const v = Number(data.version || 0);
  if (!(v >= 1)) throw new Error("项目文件缺少版本号：" + abs);
  if (v > 1) {
    throw new Error(`项目文件版本 ${v} 比当前 CLI 支持的新，升级后再试：npm i -g .`);
  }
  return data;
}

async function prepareActor(engine, job) {
  const presetText = job.preset || "";
  const project = job.project || null;
  const projectKey = project && project.sprite ? String(project.sprite.actorKey || "") : "";
  const key = job.char || projectKey || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) throw new Error("需要 --char <立绘id>、--preset <预设码> 或 --project <项目文件>。先跑 zse list 看看有哪些。");

  // 项目文件自带立绘和整套设置：直接套进去，不再走 --preset / --set
  if (project) {
    if (job.char && projectKey && job.char !== projectKey) {
      throw new Error(`--char ${job.char} 与项目里的立绘 ${projectKey} 不一致，二选一`);
    }
    const applied = await engine.applyProject(project);
    if (job.sets && job.sets.length) log.warn("用了 --project，--set 会被项目里的勾选覆盖，先按项目来");
    return { key: applied.actorKey || key, info: { name: applied.actor, w: 0, h: 0 }, project: true };
  }

  const info = await engine.loadActor(key);
  if (presetText) {
    const parsed = await engine.applyPreset(presetText);
    if (job.char && parsed.actorKey && parsed.actorKey !== job.char) {
      log.warn(`预设码里的立绘是 ${parsed.actorKey}，与 --char ${job.char} 不一致，按预设码为准`);
    }
  }
  if (job.sets && job.sets.length) {
    if (job.direct) await applySetsDirect(engine, job.sets);
    else await engine.applySets(job.sets);
  }
  return { key, info };
}

/** 退出到立绘模式：batch 里 anim/bqb 跑完后，下一条 render 任务需要干净模式 */
async function resetMode(engine) {
  await engine.resetMode();
}

/** 读音频并校验非空；失败时给人话提示 */
async function readAudioFile(file) {
  const abs = path.resolve(file);
  let audio;
  try {
    audio = await fsp.readFile(abs);
  } catch {
    throw new Error("读不到音频文件：" + abs);
  }
  if (!audio.length) throw new Error("音频文件是空的：" + abs);
  return { abs, audio };
}

/** dataURL → Buffer（PNG 序列帧写盘用） */
function bufferFromDataUrl(dataUrl) {
  return Buffer.from(String(dataUrl).replace(/^data:image\/\w+;base64,/, ""), "base64");
}

/** 写 PNG 序列帧，返回清单信息 */
async function writeFrames(frames, dir) {
  const abs = path.resolve(dir);
  await fsp.mkdir(abs, { recursive: true });
  for (let i = 0; i < frames.frames.length; i++) {
    const name = `frame_${String(i + 1).padStart(4, "0")}.png`;
    await fsp.writeFile(path.join(abs, name), bufferFromDataUrl(frames.frames[i]));
  }
  return { dir: abs, count: frames.count, width: frames.width, height: frames.height };
}

/** 视频 MIME → 扩展名 */
function extFromMime(mime) {
  return /mp4|h264|avc1/i.test(String(mime)) ? "mp4" : "webm";
}

/**
 * anim 任务执行体：cmdAnim 与 batch 共用。
 * 复用已经 start 的 Engine 会话；输出格式 GIF / MP4 / WebM，可选导出 PNG 序列帧。
 */
async function animJob(engine, j, ctx = {}) {
  const presetText = j.preset || "";
  // batch 的 job 里 project 可以写文件路径，也可以内联整份对象
  if (typeof j.project === "string") j.project = await readProjectFile(j.project);
  const projectKey = j.project && j.project.sprite ? String(j.project.sprite.actorKey || "") : "";
  const key = j.char || projectKey || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) throw new Error("anim 任务需要 char、preset 或 project");
  if (!j.audio) throw new Error("anim 任务需要 audio 音频文件");

  const { abs: audioAbs, audio } = await readAudioFile(j.audio);
  // 导出设置：任务字段优先，缺了取项目里的，都没有才用内建默认（README 说「全按项目来」就靠这里）
  const defaults = exportDefaults(j.project, j);
  const format = String(defaults.format).toLowerCase();
  if (!["gif", "mp4", "webm"].includes(format)) {
    throw new Error(`未知 format=${format}，可选 gif / mp4 / webm`);
  }
  // mp4 的编码方式：auto 先试离线，不行退实时录制；offline 只走离线；record 保留老路
  const encoder = String(defaults.encoder).toLowerCase();
  if (!["auto", "offline", "record"].includes(encoder)) {
    throw new Error(`未知 encoder=${encoder}，可选 auto / offline / record`);
  }
  // 离线编码只会产出 H.264 MP4：要 webm 就只能走实时录制，别再让人以为 --encoder offline 能出 webm
  if (format === "webm" && encoder === "offline") {
    throw new Error("--encoder offline 只能输出 MP4（H.264）；要 WebM 请用 --encoder record 或 --format gif");
  }

  const started = timer();
  const { info } = await prepareActor(engine, {
    char: j.char,
    preset: presetText,
    sets: j.sets || [],
    project: j.project || null,
    direct: !!j.direct,
  });

  // UST 乐谱（BETA）：读成 Buffer 一起喂进页面，音画对齐由页面自己估
  let ustBuf = null;
  let ustAbs = "";
  if (j.ust) {
    ustAbs = path.resolve(String(j.ust));
    try {
      ustBuf = await fsp.readFile(ustAbs);
    } catch {
      throw new Error("读不到 UST 文件：" + ustAbs);
    }
    if (!ustBuf.length) throw new Error("UST 文件是空的：" + ustAbs);
  }

  const lipOpt = {
    audio,
    audioName: path.basename(audioAbs),
    ust: ustBuf || undefined,
    ustName: ustAbs ? path.basename(ustAbs) : undefined,
    ustOffset: j["ust-offset"] === undefined ? undefined : num(j["ust-offset"], 0, "ust-offset"),
    // 项目里存了 1080 / 24 就按项目来，任务里显式写了才盖掉
    width: num(defaults.width, 480, "width"),
    fps: num(defaults.fps, 30, "fps"),
    sensitivity: j.sensitivity === undefined ? undefined : num(j.sensitivity, 100, "sensitivity"),
    smooth: j.smooth === undefined ? undefined : num(j.smooth, 40, "smooth"),
    bob: j.bob !== undefined ? !!j.bob : j["no-bob"] ? false : undefined,
    bobAmp: j["bob-amp"] === undefined ? undefined : num(j["bob-amp"], 50, "bob-amp"),
    bobFreq: j["bob-freq"] === undefined ? undefined : num(j["bob-freq"], 30, "bob-freq"),
    blink: j.project && j.blink === undefined ? undefined : !!j.blink,
    blinkSpeed:
      j["blink-speed"] === undefined ? undefined : num(j["blink-speed"], 1, "blink-speed"),
    timeout: num(j["encode-timeout"], 600000, "encode-timeout"),
  };

  // mp4 走离线编码：页面逐帧渲染 + WebCodecs 编 H.264，不再等音频实时播完
  const wantAudio = !j["no-audio"];
  // --bg none 表示透明底：MP4 不支持 alpha，页面会填黑（和编辑器里看到的一致），这里如实传下去
  const bgRaw = String(defaults.bg);
  const bg = /^(none|transparent|透明)$/i.test(bgRaw) ? null : bgRaw;
  // 有 ffmpeg 时更愿意让它封 AAC（剪映、手机相册都认），页面只出画面；
  // 没 ffmpeg 才让页面自己编音轨（AAC 优先，退 Opus）
  const preferFfmpeg = wantAudio && hasFfmpeg();
  let result;
  let usedEncoder = "record";
  if (format === "gif") {
    result = await engine.exportLipGif(lipOpt);
  } else if (format === "mp4" && encoder !== "record") {
    try {
      result = await engine.exportLipMp4Offline({
        ...lipOpt,
        encodeAudio: wantAudio && !preferFfmpeg,
        bg,
        bitrate: j.bitrate === undefined ? undefined : Number(j.bitrate),
      });
      usedEncoder = "offline";
    } catch (err) {
      // auto：离线不可用（老内核 / 没 WebCodecs）就退回实时录制；offline：直接报错
      if (encoder === "offline") throw err;
      log.warn("离线编码不可用，退回实时录制：" + (err.message || err));
      result = await engine.exportLipVideo({ ...lipOpt, mime: "video/mp4" });
      usedEncoder = "record";
    }
  } else if (format === "webm") {
    // 要 WebM 就明确钉死容器走实时录制，避免内核默认给 mp4 却把文件叫成 .webm
    result = await engine.exportLipVideo({ ...lipOpt, mime: "video/webm" });
    usedEncoder = "record";
  } else {
    result = await engine.exportLipVideo({ ...lipOpt, mime: "video/mp4" });
    usedEncoder = "record";
  }

  const ext = format === "gif" ? "gif" : extFromMime(result.mime);
  // 编辑器会按浏览器能力选择 MP4 或 WebM；即使任务里写了另一个扩展名，也按实际 MIME 改后缀，避免后缀和容器不一致
  const outName = j.out
    ? path.extname(j.out)
      ? j.out.replace(/\.[^.]+$/, `.${ext}`)
      : `${j.out}.${ext}`
    : `${key}.${ext}`;
  const outAbs = path.isAbsolute(outName) ? outName : path.join(ctx.outdir || process.cwd(), outName);
  const finalOut = await ensureOut(outAbs);

  // 页面编不出 AAC 时（部分 Chromium / WebView 内核没有 AAC 编码器），
  // 视频流已经是 H.264 了，交给 ffmpeg 只做封装（-c:v copy），不重编码、不影响画质
  let muxedAudio = false;
  let bytes = result.bytes;
  if (ext === "mp4" && wantAudio && result.offline && !result.hasAudio) {
    if (hasFfmpeg()) {
      log.step("  用 ffmpeg 封装音轨（视频流直接复制，不重编码）…");
      try {
        const muxed = await muxMp4WithAudio({
          video: result.buffer,
          audioPath: audioAbs,
          outPath: finalOut,
          audioBitrate: j["audio-bitrate"] || "128k",
        });
        muxedAudio = true;
        bytes = muxed.bytes;
      } catch (err) {
        // 封装失败也别把片子丢掉：无声版照常落盘，给个明确提示
        log.warn("封装音轨失败，本次导出为无声视频：" + (err.message || err));
      }
    } else {
      log.warn("页面编不了音轨，机器上也没有 ffmpeg：本次导出为无声视频");
    }
  }
  if (!muxedAudio) await fsp.writeFile(finalOut, result.buffer);

  let frames;
  if (j["frames-dir"]) {
    const collected = await engine.collectLipFrames();
    frames = await writeFrames(collected, j["frames-dir"]);
  }

  const seconds = Number(result.duration.toFixed(2));
  return {
    file: finalOut,
    bytes,
    kind: "anim",
    format: ext,
    mime: result.mime || "image/gif",
    actorKey: key,
    actor: info.name,
    audio: audioAbs,
    seconds,
    fps: result.fps,
    frames: result.frames,
    size: `${result.width}x${result.height}`,
    regions: result.regions,
    mouthFrames: result.mouthFrames,
    blink: result.blink ? { ...result.blink, requested: !!j.blink } : undefined,
    // 乐谱（BETA）：没给 --ust 时是 null，出片仍然按响度判断
    ust: result.ust || null,
    missing: result.missing,
    framesDir: frames,
    encoder: usedEncoder,
    // 离线编码才有的两个数字：编码耗时 / 相对实时的倍数
    encodeMs: result.encodeMs,
    speed: result.offline && result.wallMs ? Number((result.duration / (result.wallMs / 1000)).toFixed(2)) : undefined,
    // 音轨口径要说实话：ffmpeg 封的 / 页面自己编的（aac、opus）/ 实时录制带的 / 明确不要的
    audioTrack: ext !== "mp4"
      ? undefined
      : !wantAudio
        ? "skipped"
        : muxedAudio
          ? "ffmpeg-aac"
          : usedEncoder === "record"
            ? "recorder"
            : result.hasAudio
              ? (result.codec === "opus" ? "page-opus" : "page-aac")
              : "none",
    ms: Math.round(started() * 1000),
  };
}

/**
 * bqb 任务执行体：cmdBqb 与 batch 共用。
 * 先在主画布选好静态层，再把主画布作为人物层、图片图层和字幕合成到 bqbCanvas。
 */
async function bqbJob(engine, j, ctx = {}) {
  const presetText = j.preset || "";
  const key = j.char || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) throw new Error("bqb 任务需要 char 或 preset");

  const started = timer();
  const { info } = await prepareActor(engine, {
    char: j.char,
    preset: presetText,
    sets: j.sets || [],
    direct: !!j.direct,
  });

  // 人物层来源是主画布；先按当前勾选渲染一次，保证主画布不是上一条任务的残留
  const base = await engine.renderPng();

  const layers = await Promise.all(
    (j.layers || []).map(async (l, i) => {
      const layer = { ...l };
      if (layer.file && !layer.dataUrl) {
        layer.dataUrl = await readImageDataUrl(
          ctx.configDir ? path.isAbsolute(layer.file) ? layer.file : path.join(ctx.configDir, layer.file) : layer.file
        );
      }
      if (!layer.dataUrl) throw new Error(`图层 #${i + 1} 缺少 dataUrl 或 file`);
      layer.name = layer.name || `图层${i + 2}`;
      delete layer.file;
      return layer;
    })
  );

  const composed = await engine.bqbCompose({
    actor: j.actor,
    layers,
    subtitle: j.subtitle,
    bg: j.bg,
  });
  const finalUrl = await engine.transform(composed.dataUrl, {
    scale: num(j.scale, 1, "scale"),
    bg: j.bg,
    trim: !!j.trim,
    pad: num(j.pad, 0, "pad"),
    size: typeof j.size === "string" ? parseSize(j.size) : j.size,
  });

  const outName = j.out || `${key}-bqb.png`;
  const outAbs = path.isAbsolute(outName) ? outName : path.join(ctx.outdir || process.cwd(), outName);
  const abs = await ensureOut(outAbs);
  const bytes = await writePng(abs, finalUrl);
  const parts = await engine.parts();

  return {
    file: abs,
    bytes,
    kind: "bqb",
    actorKey: key,
    actor: info.name,
    canvas: "512x512",
    preset: parts.preset,
    missing: [...(base.missing || []), ...(composed.missing || [])],
    empty: composed.empty || base.empty,
    layers: layers.length,
    subtitle: j.subtitle && j.subtitle.text ? String(j.subtitle.text) : "",
    ms: Math.round(started() * 1000),
  };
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

async function cmdInfo(opts, paths) {
  const presetText = await readPresetText(opts);
  const sets = (opts.set || []).map(parseSetArg);
  const engine = new Engine(engineOpts(opts, paths));
  try {
    await engine.start();
    const { key, info } = await prepareActor(engine, { char: opts.char, preset: presetText, sets, direct: !!opts.direct });
    const parts = await engine.parts();
    const rendered = await engine.renderPng();
    const selected = parts.lists.reduce((n, l) => n + l.items.filter((it) => it.selected).length, 0);

    const result = {
      actorKey: parts.actorKey || key,
      actor: info.name,
      canvas: parts.canvas,
      mode: parts.mode,
      preset: parts.preset,
      lists: parts.lists.length,
      selected,
      missing: rendered.missing,
      empty: rendered.empty,
    };

    if (opts.json) {
      emit(JSON.stringify(result, null, 2));
    } else {
      out("");
      out(color.bold(`${result.actor}（${result.actorKey}）  ${result.canvas.width}×${result.canvas.height}`));
      out(`模式：${result.mode}    分组：${result.lists}    已选：${result.selected}`);
      out(color.dim(`预设码：${result.preset || "（空）"}`));
      if (result.missing.length) out(color.yellow(`缺失素材：${result.missing.length} 个`));
      if (result.empty) out(color.red("当前勾选会渲染成全透明"));
    }
  } finally {
    await engine.close();
  }
}

async function cmdPreset(opts, paths) {
  const presetText = await readPresetText(opts);
  const raw = opts.decode || opts._[1] || presetText;
  const isDecode = !!(opts.decode || opts._[1] || (!opts.char && !(opts.set || []).length && presetText));

  const engine = new Engine(engineOpts(opts, paths));
  try {
    await engine.start();

    if (isDecode) {
      if (!raw) throw new Error("decode 需要预设码： zse preset --decode \"actor|1.1,2.2\"");
      const parsed = await engine.parsePreset(raw);
      const result = { decode: true, ...parsed, picks: parsed.picks, count: parsed.picks.length };
      if (opts.json) emit(JSON.stringify(result, null, 2));
      else {
        out("");
        out(color.bold(`立绘：${result.actorKey}`));
        out(`素材点选：${result.count} 项`);
        for (const p of result.picks) out(`  列表 ${p.list} → 素材 ${p.item}`);
      }
      return;
    }

    const sets = (opts.set || []).map(parseSetArg);
    const { key, info } = await prepareActor(engine, { char: opts.char, preset: presetText, sets, direct: !!opts.direct });
    const parts = await engine.parts();
    const parsed = parts.preset ? await engine.parsePreset(parts.preset) : { actorKey: parts.actorKey, picks: [] };
    const result = { actorKey: parts.actorKey || key, actor: info.name, preset: parts.preset, picks: parsed.picks, count: parsed.picks.length };

    if (opts.json) emit(JSON.stringify(result, null, 2));
    else emit(result.preset);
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
  const projectKey = job.project && job.project.sprite ? String(job.project.sprite.actorKey || "") : "";
  const key = job.char || projectKey || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) throw new Error("需要 --char、--preset 或 --project 指定立绘");

  // 项目文件自带立绘和整套勾选：套完之后不再走 --preset / --set
  if (job.project) {
    if (job.char && projectKey && job.char !== projectKey) {
      throw new Error(`--char ${job.char} 与项目里的立绘 ${projectKey} 不一致，二选一`);
    }
    const applied = await engine.applyProject(job.project);
    if ((job.sets && job.sets.length) || presetText) log.warn("用了 --project，--preset / --set 会被项目里的设置覆盖，先按项目来");
    const outAbs0 = await ensureOut(job.out);
    const { dataUrl: d0, missing: m0, empty: e0 } = await engine.renderPng();
    const finalUrl0 = await engine.transform(d0, {
      scale: job.scale,
      bg: job.bg,
      trim: job.trim,
      pad: job.pad,
      size: job.size,
    });
    const bytes0 = await writePng(outAbs0, finalUrl0);
    const parts0 = await engine.parts();
    return {
      file: outAbs0,
      bytes: bytes0,
      actorKey: applied.actorKey || key,
      actor: applied.actor,
      canvas: `${parts0.canvas.width}x${parts0.canvas.height}`,
      preset: parts0.preset,
      missing: m0,
      empty: e0,
      ms: Math.round(started() * 1000),
    };
  }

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
  const project = opts.project ? await readProjectFile(opts.project) : null;
  const projectKey = project && project.sprite ? String(project.sprite.actorKey || "") : "";
  const key = opts.char || projectKey || (presetText ? actorKeyFromPreset(presetText) : "");

  if (!key) {
    throw new Error("需要 --char <立绘id>、--preset <预设码> 或 --project <项目文件>。先跑 zse list 看看有哪些。");
  }

  const outFile = opts.out || `${key}.png`;
  const job = {
    char: opts.char,
    preset: presetText,
    sets,
    project,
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
    const reported = envelope(result, job);
    if (opts.manifest) reported.manifest = await writeManifest(result.file, reported);

    if (opts["print-preset"]) emit(result.preset);

    if (opts.json) {
      emit(JSON.stringify(reported, null, 2));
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

/** batch 任务里的 set 兼容对象与数组两种写法 */
function normalizeJobSets(j) {
  return j.sets
    ? j.sets.map((s) => (typeof s === "string" ? parseSetArg(s) : s))
    : j.set
    ? Object.entries(j.set).map(([list, item]) => {
        const { listTitle, listIndex } = parseListArg(list);
        return { list: listTitle, index: listIndex, item: String(item) };
      })
    : [];
}

async function cmdBatch(opts, paths) {
  const file = opts._[1];
  if (!file) throw new Error("用法：zse batch <jobs.json>");

  const conf = await readJsonConfig(file);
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
      j.sets = normalizeJobSets(j);
      const type = String(j.type || "render").toLowerCase();
      const label = `[${i + 1}/${jobs.length}] ${type} ${j.char || actorKeyFromPreset(j.preset || "")} ${j.out || ""}`;
      log.step(label);

      try {
        let result;
        if (type === "render") {
          const outName = j.out || `${j.char || actorKeyFromPreset(j.preset || "")}-${i + 1}.png`;
          result = await renderOne(engine, {
            char: j.char,
            preset: j.preset || "",
            sets: j.sets,
            direct: !!j.direct,
            out: path.isAbsolute(outName) ? outName : path.join(outdir, outName),
            scale: j.scale ?? 1,
            bg: j.bg,
            trim: !!j.trim,
            pad: j.pad || 0,
            size: typeof j.size === "string" ? parseSize(j.size) : j.size,
          });
        } else if (type === "anim") {
          result = await animJob(engine, j, { outdir });
        } else if (type === "bqb") {
          result = await bqbJob(engine, j, { outdir });
        } else {
          throw new Error(`未知任务类型 type=${type}，可选 render / anim / bqb`);
        }

        const reported = envelope(result, { ...j, type });
        const writeManifestSidecar = j.manifest === undefined ? !!opts.manifest : !!j.manifest;
        if (writeManifestSidecar && result.file) reported.manifest = await writeManifest(result.file, reported);
        results.push(reported);
        log.ok(`  ${path.basename(result.file)}  ${(result.bytes / 1024).toFixed(0)} KB  ${result.ms}ms`);
      } catch (err) {
        failures.push({ job: j, error: cleanError(err) });
        log.error(`  ${cleanError(err)}`);
        if (opts["fail-fast"]) throw err;
      } finally {
        // 每条任务结束后退出特殊模式，避免影响下一条复用同一会话的任务
        await resetMode(engine).catch(() => {});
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
    cliVersion: cliVersion(),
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
  const project = opts.project ? await readProjectFile(opts.project) : null;
  const projectKey = project && project.sprite ? String(project.sprite.actorKey || "") : "";
  const key = opts.char || projectKey || (presetText ? actorKeyFromPreset(presetText) : "");
  if (!key) {
    throw new Error("需要 --char <立绘id>、--preset <预设码> 或 --project <项目文件>。先跑 zse list 看看有哪些。");
  }
  if (!opts.audio) throw new Error("需要 --audio <音频文件>（mp3 / wav / m4a / ogg 都行）");

  const job = {
    char: opts.char,
    preset: presetText,
    sets,
    project,
    direct: !!opts.direct,
    audio: opts.audio,
    out: opts.out,
    // 格式 / 编码方式 / 尺寸 / 帧率都不在这里补默认值：留 undefined，
    // 交给 animJob 按「任务 > 项目 > 内建默认」的次序决定，项目里的导出设置才不会被盖掉
    format: opts.format,
    "frames-dir": opts["frames-dir"],
    encoder: opts.encoder,
    bg: opts.bg,
    bitrate: opts.bitrate,
    "no-audio": !!opts["no-audio"],
    "audio-bitrate": opts["audio-bitrate"],
    width: opts.width === undefined ? undefined : num(opts.width, 480, "width"),
    fps: opts.fps === undefined ? undefined : num(opts.fps, 30, "fps"),
    sensitivity: opts.sensitivity === undefined ? undefined : num(opts.sensitivity, 100, "sensitivity"),
    smooth: opts.smooth === undefined ? undefined : num(opts.smooth, 40, "smooth"),
    bob: opts.bob !== undefined ? !!opts.bob : opts["no-bob"] ? false : undefined,
    "bob-amp": opts["bob-amp"] === undefined ? undefined : num(opts["bob-amp"], 50, "bob-amp"),
    "bob-freq": opts["bob-freq"] === undefined ? undefined : num(opts["bob-freq"], 30, "bob-freq"),
    // 用项目文件时，没显式给 --blink 就不动页面里的设定；否则保持「默认关」的老行为
    blink: project && opts.blink === undefined ? undefined : !!opts.blink,
    "blink-speed":
      opts["blink-speed"] === undefined ? undefined : num(opts["blink-speed"], 1, "blink-speed"),
    "encode-timeout": num(opts["encode-timeout"], 600000, "encode-timeout"),
    ust: opts.ust,
    "ust-offset": opts["ust-offset"],
  };

  const engine = new Engine(engineOpts(opts, paths));
  const started = timer();
  try {
    await engine.start();
    const result = await animJob(engine, job, { outdir: process.cwd() });
    const reported = envelope(result, job);
    if (opts.manifest) reported.manifest = await writeManifest(result.file, reported);

    if (opts.json) {
      emit(JSON.stringify(reported, null, 2));
    } else {
      log.ok(`${result.actor} → ${result.file}`);
      log.step(
        `${result.size}  ${result.fps}fps  ${result.frames} 帧  ${result.seconds}s  ${result.format}  ` +
          `${(result.bytes / 1024).toFixed(0)} KB  用时 ${fmtDuration(started())}`
      );
      if (result.encoder === "offline") {
        log.step(
          `离线编码：${result.format} 用时 ${(result.encodeMs / 1000).toFixed(1)} 秒` +
            (result.speed ? `（约 ${result.speed}× 实时）` : "") +
            (result.audioTrack === "ffmpeg-aac"
              ? "，音轨由 ffmpeg 封装"
              : result.audioTrack === "page-aac" || result.audioTrack === "page-opus"
                ? `，音轨由页面编码（${result.audioTrack === "page-opus" ? "Opus" : "AAC"}）`
                : result.audioTrack === "none"
                  ? "，无声（页面没有可用的音频编码器）"
                  : "")
        );
      } else if (result.format === "mp4" || result.format === "webm") {
        log.step("实时录制导出" + (result.format === "mp4" ? "（--encoder offline 可快很多）" : ""));
      }
      if (result.blink) {
        if (result.blink.requested && !result.blink.hasEyeSwap) {
          log.warn(`这个立绘没有闭眼素材，自动眨眼本次无效（换带闭眼素材的立绘再试）`);
        } else if (result.blink.enabled) {
          log.step(
            `自动眨眼 ${result.blink.windows} 次  ${result.blink.speed}×  闭眼帧「${result.blink.closedName}」`
          );
        }
      }
      if (result.framesDir) log.step(`序列帧：${result.framesDir.count} 张 → ${result.framesDir.dir}`);
      if (result.missing.length) {
        log.warn(`有 ${result.missing.length} 个素材缺失，已按透明处理（连嘴都可能缺）`);
      }
    }
  } finally {
    await engine.close();
  }
}

async function cmdBqb(opts, paths) {
  const presetText = await readPresetText(opts);
  const cfg = opts["layers-file"] ? await readJsonConfig(opts["layers-file"]) : {};
  const configDir = opts["layers-file"] ? path.dirname(path.resolve(opts["layers-file"])) : process.cwd();

  const cfgSets = cfg.sets
    ? cfg.sets.map((s) => (typeof s === "string" ? parseSetArg(s) : s))
    : cfg.set
    ? Object.entries(cfg.set).map(([list, item]) => {
        const { listTitle, listIndex } = parseListArg(list);
        return { list: listTitle, index: listIndex, item: String(item) };
      })
    : [];
  const sets = (opts.set || []).map(parseSetArg).length
    ? (opts.set || []).map(parseSetArg)
    : cfgSets;

  const job = {
    char: opts.char || cfg.char,
    preset: presetText || cfg.preset || "",
    sets,
    direct: !!opts.direct,
    out: opts.out || cfg.out,
    layers: cfg.layers || [],
    actor: cfg.actor,
    subtitle: cfg.subtitle,
    bg: opts.bg || cfg.bg,
    scale: num(opts.scale ?? cfg.scale, 1, "scale"),
    trim: !!opts.trim || !!cfg.trim,
    pad: num(opts.pad ?? cfg.pad, 0, "pad"),
    size: parseSize(opts.size) || (typeof cfg.size === "string" ? parseSize(cfg.size) : cfg.size),
  };

  const engine = new Engine(engineOpts(opts, paths));
  try {
    await engine.start();
    const result = await bqbJob(engine, job, { outdir: process.cwd(), configDir });
    const reported = envelope(result, job);
    if (opts.manifest) reported.manifest = await writeManifest(result.file, reported);

    if (opts.json) {
      emit(JSON.stringify(reported, null, 2));
    } else {
      log.ok(`${result.actor} → ${result.file}`);
      log.step(`${result.canvas}  ${result.layers} 个图层  ${(result.bytes / 1024).toFixed(0)} KB  ${result.ms}ms`);
      if (result.missing.length) log.warn(`有 ${result.missing.length} 个素材缺失，已按透明处理`);
      if (result.empty) log.error("表情包合成结果为空：检查人物静态层和图片图层是否都加载成功");
    }
  } finally {
    await engine.close();
  }
}

async function cmdDoctor(opts, paths) {
  const entries = [];
  const add = (status, label, detail = "") => entries.push({ status, label, detail });
  const ok = (label, detail = "") => add("ok", label, detail);
  const bad = (label, detail = "") => add("bad", label, detail);
  const warn = (label, detail = "") => add("warn", label, detail);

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
  if (jsDirCount) ok("结构脚本", `${jsDirCount} 个文件`);
  else warn("结构脚本", `目录里没有文件：${paths.jsDir}`);

  // playwright
  try {
    const pw = await loadPlaywright();
    ok("playwright", "已安装");
    const exe = pw.chromium.executablePath();
    if (fs.existsSync(exe)) ok("Chromium", exe);
    else bad("Chromium", `未找到 ${exe}；执行： zse setup-browser`);
  } catch (err) {
    bad("playwright", err.message.replace(/\n/g, "; "));
  }

  // 端口
  try {
    const s = await startServer(paths.root, { port: 0 });
    ok("本地静态服务器", `可监听 127.0.0.1:${s.port}`);
    await s.close();
  } catch (err) {
    bad("本地静态服务器", err.message);
  }

  // ffmpeg：只在页面编不了 AAC（部分 Chromium / WebView 内核）时用来补音轨
  const ffv = ffmpegVersion();
  if (ffv) ok("ffmpeg", ffv);
  else {
    warn(
      "ffmpeg",
      "未安装；仅当页面自己编不了音轨（部分 Chromium / WebView 内核没有 AAC 编码器）时才会少音轨，" +
        "能用页面的 AAC 时不影响（apt install ffmpeg 可补上封装音轨的能力）"
    );
  }

  if (process.env.PLAYWRIGHT_BROWSERS_PATH) {
    warn("PLAYWRIGHT_BROWSERS_PATH", process.env.PLAYWRIGHT_BROWSERS_PATH);
  }

  const counts = entries.reduce(
    (acc, e) => ({ ...acc, [e.status]: (acc[e.status] || 0) + 1 }),
    { ok: 0, warn: 0, bad: 0 }
  );
  const summary = {
    ...counts,
    // bad 是运行不起来的硬问题；warn 只是提示，不判失败
    exitCode: counts.bad ? 1 : 0,
  };

  if (opts.json) {
    emit(JSON.stringify({ summary, entries }, null, 2));
  } else {
    const marks = { ok: color.green("✓"), warn: color.yellow("!"), bad: color.red("✗") };
    for (const e of entries) out(`${marks[e.status]} ${e.label.padEnd(16)} ${color.dim(e.detail)}`);
    out("");
    out(color.dim(`ok ${summary.ok} / warn ${summary.warn} / bad ${summary.bad}；退出码 ${summary.exitCode}`));
  }
  if (summary.exitCode) process.exitCode = summary.exitCode;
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
      case "info":
        await cmdInfo(opts, paths);
        break;
      case "preset":
        await cmdPreset(opts, paths);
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
      case "bqb":
        await cmdBqb(opts, paths);
        break;
      case "doctor":
        await cmdDoctor(opts, paths);
        break;
      case "serve":
        await cmdServe(opts, paths);
        break;
      default:
        log.error(`未知命令：${command}`);
        log.plain(color.dim("可用命令：list / parts / info / preset / render / batch / sheet / anim / bqb / doctor / serve / setup-browser"));
        process.exit(1);
    }
  } catch (err) {
    fail(err);
  }
}

// 打断时安静退出，别把 Chromium 进程留在后台
process.on("SIGINT", () => process.exit(130));

main();