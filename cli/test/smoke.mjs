/*
 * 俊达萌立绘编辑器 · CLI 冒烟测试
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 不依赖任何图片基准文件，只验证"必须成立"的性质：
 *   1. 同样的勾选渲染两次，输出字节完全一致（可复现）；
 *   2. --set 点选出来的预设码，再走 --preset 还原，字节依然一致（预设码互通）；
 *   3. 预设码纯解析、bqb 合成、PNG 序列帧这些新链路能产出非空结果；
 *   4. 渲染结果不是全透明（防止素材缺失导致的静默空白）；
 *   5. 同一段音频两次合成的 GIF 字节一致（口型动画同样可复现）；
 *   6. 自动眨眼（BETA）开关能真的改变睁/闭眼帧，速度决定眨眼次数，且同参数可复现。
 *   7. 项目文件（.zseproj）：采集 → 套用 → 回读一致；打开项目要清掉上一份音频，
 *      区间等音频就绪信号一次性补上；项目里的导出设置不能被 CLI 默认值盖掉；
 *      项目里的立绘不在本机时必须拒绝，而不是把勾选套到当前立绘上。
 *   8. 带 .ust 乐谱时口型按元音驱动：拼音/汉字/假名三种歌词都能解析出元音，
 *      带乐谱与不带乐谱出片不同，且同参数两次导出字节一致（可复现）；
 *   9. 嘴部对照表覆盖仓库内置的全部立绘，摘掉后能静默退回响度判断；
 *  10. UST 解析的三处修正（多轨 tempo / preutterance 不重叠 / 声调拼音）、
 *      元音映射只取勾选的嘴部帧，以及导入失败时清掉旧乐谱并把错误写进乐谱状态行。
 *
 * 运行： npm test
 */
import assert from "node:assert/strict";
import { Engine } from "../lib/engine.mjs";
import { resolvePaths } from "../lib/paths.mjs";
import { setQuiet } from "../lib/log.mjs";
import { exportDefaults } from "../lib/proj-defaults.mjs";

const ACTOR = process.env.ZSE_TEST_ACTOR || "ankomon";

/** 现场造一份最小 .ust：Tempo 120，每音符 480 tick（= 1 拍 = 0.5s），歌词由调用方给 */
function makeUst(lyrics) {
  const lines = ["#SETTING", "Tempo=120", "Tracks=1", "#TRACK", "#VOICE1"];
  lyrics.forEach((lyric, i) => {
    lines.push(`[#${String(i + 1).padStart(4, "0")}]`);
    lines.push(`Length=480`);
    if (i === 0) lines.push("Lyric=" + lyric);
    else lines.push("Lyric=" + lyric);
    lines.push("NoteNum=" + (i + 1));
    lines.push("PreUtterance=");
  });
  lines.push("#PREV");
  lines.push("[#PREV]");
  lines.push("Lyric=R");
  lines.push("Length=480");
  return lines.join("\n") + "\n";
}

/** 1×1 红色 PNG，只用来当 bqb 图片图层占位，验证图层链路而不校验图像内容 */
const DOT_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";

/** 现场合成一段 8kHz 单声道 WAV：几段有起伏的"说话"，只用来驱动口型，不追求好听 */
function makeWav(seconds) {
  const sr = 8000;
  const n = Math.round(sr * seconds);
  const data = Buffer.alloc(n * 2);
  const bursts = [
    [0.05, 0.25],
    [0.38, 0.22],
    [0.68, 0.3],
  ];
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    let v = 0;
    for (const [st, len] of bursts) {
      if (t >= st && t < st + len) {
        const k = (t - st) / len;
        v += Math.sin(Math.PI * k) * Math.sin(2 * Math.PI * 180 * t) * 0.7;
      }
    }
    data.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(v * 32767))), i * 2);
  }
  const head = Buffer.alloc(44);
  head.write("RIFF", 0);
  head.writeUInt32LE(36 + data.length, 4);
  head.write("WAVEfmt ", 8);
  head.writeUInt32LE(16, 16);
  head.writeUInt16LE(1, 20);
  head.writeUInt16LE(1, 22);
  head.writeUInt32LE(sr, 24);
  head.writeUInt32LE(sr * 2, 28);
  head.writeUInt16LE(2, 32);
  head.writeUInt16LE(16, 34);
  head.write("data", 36);
  head.writeUInt32LE(data.length, 40);
  return Buffer.concat([head, data]);
}

let passed = 0;
function ok(label) {
  passed++;
  process.stdout.write(`  ✓ ${label}\n`);
}

async function main() {
  setQuiet(true);
  const paths = resolvePaths();
  // 允许用 ZSE_CHROME 指向自备 Chromium；不设就走 Playwright 自带的那个
  const engine = new Engine({ root: paths.root, chrome: process.env.ZSE_CHROME || undefined });

  try {
    await engine.start();
    process.stdout.write(`引擎就绪，测试立绘：${ACTOR}\n`);

    // 1) 装载 + 点选
    await engine.loadActor(ACTOR);
    await engine.applySets([
      { list: "眼睛", item: "闭眼" },
      { list: "嘴巴", item: "微笑" },
    ]);
    const first = await engine.renderPng();
    assert.ok(!first.empty, "第一次渲染就是全透明，说明素材或分组有问题");
    assert.equal(first.missing.length, 0, `有素材缺失：${first.missing.join(", ")}`);
    ok("点选渲染");

    // 2) 可复现
    const second = await engine.renderPng();
    assert.equal(second.dataUrl, first.dataUrl, "两次渲染结果不一致，渲染不可复现");
    ok("两次渲染字节一致");

    // 3) 预设码往返
    const state = await engine.parts();
    assert.ok(state.preset.includes("|"), "预设码格式不对：" + state.preset);
    await engine.loadActor(ACTOR); // 重载，回到默认状态
    const restored = await engine.applyPreset(state.preset);
    assert.equal(restored.actorKey, ACTOR, "预设码里的人物 id 不对");
    const third = await engine.renderPng();
    assert.equal(third.dataUrl, first.dataUrl, "预设码还原出来的图与点选不一致");
    ok("预设码往返一致");

    // 3a) 纯解析预设码：不改页面勾选，只校验 parsePresetCode 桥接
    const decoded = await engine.parsePreset(state.preset);
    assert.equal(decoded.actorKey, ACTOR, "解析出的人物 id 不对");
    assert.ok(decoded.picks.length >= 1, "预设码解析出 0 个素材点选");
    ok(`预设码解析：${decoded.picks.length} 项`);

    // 3b) bqb 表情包合成：人物层 + 图片图层 + 字幕，结果不能全透明
    const bqb = await engine.bqbCompose({
      actor: { size: 80, x: 256, y: 270 },
      layers: [{ dataUrl: DOT_PNG, name: "测试贴纸", x: 384, y: 128, size: 40 }],
      subtitle: { text: "测试" },
      bg: "#ffffff",
    });
    assert.ok(bqb.dataUrl.startsWith("data:image/png;base64,"), "bqb 没有返回 PNG dataURL");
    assert.ok(!bqb.empty, "bqb 合成结果全透明");
    assert.equal(bqb.missing.length, 0, `bqb 有素材缺失：${bqb.missing.join(", ")}`);
    ok("表情包合成非空");

    // 4) 口型动画：GIF89a 头、尺寸、帧数、两次导出字节一致
    await engine.loadActor(ACTOR);
    const audio = makeWav(1.2);
    const gifOpt = { audio, audioName: "smoke.wav", width: 240, fps: 10 };
    const gif1 = await engine.exportLipGif(gifOpt);
    assert.equal(gif1.buffer.subarray(0, 6).toString("latin1"), "GIF89a", "不是 GIF89a 文件");
    assert.equal(gif1.buffer.readUInt16LE(6), 240, "GIF 宽度不对");
    assert.equal(gif1.frames, 12, `帧数应为 12，实际 ${gif1.frames}`);
    assert.ok(gif1.bytes > 4096, "GIF 太小，可能没画出内容：" + gif1.bytes);
    ok(`口型动画 ${gif1.frames} 帧 ${(gif1.bytes / 1024).toFixed(0)}KB`);

    const gif2 = await engine.exportLipGif(gifOpt);
    assert.ok(gif1.buffer.equals(gif2.buffer), "两次合成的 GIF 不一致，口型动画不可复现");
    ok("两次合成字节一致");

    // 4b) PNG 序列帧：离线逐帧复用 lipDrawScene，帧数应与 GIF 一致
    const frames = await engine.collectLipFrames();
    assert.equal(frames.count, gif1.frames, `序列帧数 ${frames.count} 与 GIF 帧数 ${gif1.frames} 不一致`);
    assert.equal(frames.width, gif1.width, "序列帧宽度与 GIF 不一致");
    assert.equal(frames.height, gif1.height, "序列帧高度与 GIF 不一致");
    assert.ok(frames.frames.every((u) => u.startsWith("data:image/png;base64,")), "存在不是 PNG 的序列帧");
    ok(`PNG 序列帧 ${frames.count} 张`);

    // 4c) MP4 编码方式：能选「实时录制」，且该模式不先探测 WebCodecs
    const modeInfo = await engine.mp4EncoderMode();
    assert.ok(modeInfo.exists, "导出面板里没有「编码方式」下拉");
    assert.deepEqual(modeInfo.options, ["auto", "offline", "record"], `编码方式选项不对：${modeInfo.options.join("/")}`);
    const recMode = await engine.mp4EncoderMode("record");
    assert.equal(recMode.mode, "record", "选「实时录制」后 lipGetMp4Mode() 没对应上");
    assert.equal(recMode.hint.length, 1, `提示应只显示一条，实际 ${recMode.hint.length} 条`);
    // 探测桩固定按「不可用」resolve，三条分发路径都要真的走到各自分支
    const autoDispatch = await engine.probeMp4Dispatch("auto");
    assert.equal(autoDispatch.error, null, `auto 模式分发返回了错误：${autoDispatch.error}`);
    assert.equal(autoDispatch.probed, true, "auto 模式应该先探测编码能力");
    assert.equal(autoDispatch.recorded, true, "auto 模式探测失败后应回退实时录制");
    const offlineDispatch = await engine.probeMp4Dispatch("offline");
    assert.equal(offlineDispatch.error, null, `offline 模式分发返回了错误：${offlineDispatch.error}`);
    assert.equal(offlineDispatch.probed, true, "offline 模式应该先探测编码能力");
    assert.equal(offlineDispatch.recorded, false, "offline 模式探测失败不应该偷偷退回收录");
    assert.ok(
      /离线编码不可用/.test(offlineDispatch.status) && /stub/.test(offlineDispatch.status),
      `offline 模式探测失败应报错，实际状态：${JSON.stringify(offlineDispatch.status)}`
    );
    const recDispatch = await engine.probeMp4Dispatch("record");
    assert.equal(recDispatch.error, null, `record 模式分发返回了错误：${recDispatch.error}`);
    assert.equal(recDispatch.recorded, true, "record 模式没有直接走实时录制");
    assert.equal(recDispatch.probed, false, "record 模式仍然先探测了 WebCodecs");
    await engine.mp4EncoderMode("auto"); // 复位，别影响后面的用例
    ok("MP4 编码方式可选，实时录制不探测");

    // 5) 自动眨眼（BETA）：开 / 关各出一版，瞳孔区域应有若干帧不同，且同参数可复现
    await engine.loadActor(ACTOR);
    const blinkAudio = makeWav(4);
    const blinkBase = { audio: blinkAudio, audioName: "blink.wav", width: 240, fps: 12 };
    const blinkOff = await engine.exportLipGif({ ...blinkBase, blink: false });
    assert.equal(blinkOff.blink.enabled, false, "没要求眨眼，页面却开着");
    const offFrames = await engine.collectLipFrames();

    const blinkOn = await engine.exportLipGif({ ...blinkBase, blink: true, blinkSpeed: 2 });
    assert.equal(blinkOn.blink.enabled, true, "传了 blink 但页面没开");
    assert.ok(blinkOn.blink.hasEyeSwap, `测试立绘 ${ACTOR} 没有闭眼素材，无法验证眨眼`);
    assert.ok(blinkOn.blink.windows >= 1, "眨眼时刻表是空的");
    assert.equal(blinkOn.frames, blinkOff.frames, "开关眨眼不应该改变总帧数");
    const onFrames = await engine.collectLipFrames();

    const blinkFrames = [];
    for (let i = 0; i < onFrames.frames.length; i++) {
      if (onFrames.frames[i] !== offFrames.frames[i]) blinkFrames.push(i);
    }
    // 一次眨眼至少占「半闭 → 闭 → 半闭」两个以上的导出帧
    assert.ok(blinkFrames.length >= 2, `开启眨眼后有 ${blinkFrames.length} 帧变化，闭眼没画出来`);
    ok(`眨眼 ${blinkOn.blink.windows} 次 / ${blinkFrames.length} 帧有闭眼影像（闭眼帧「${blinkOn.blink.closedName}」）`);

    // 速度直接决定眨几次：同一段音频，慢速的次数必须少于快速
    const blinkSlow = await engine.exportLipGif({ ...blinkBase, blink: true, blinkSpeed: 0.5 });
    assert.ok(
      blinkSlow.blink.windows < blinkOn.blink.windows,
      `速度没有生效：0.5× ${blinkSlow.blink.windows} 次，2× ${blinkOn.blink.windows} 次`
    );
    assert.equal(blinkSlow.blink.speed, 0.5, "速度没按 0.5× 生效");
    ok(`眨眼速度生效：0.5× ${blinkSlow.blink.windows} 次 / 2× ${blinkOn.blink.windows} 次`);

    const blinkAgain = await engine.exportLipGif({ ...blinkBase, blink: true, blinkSpeed: 2 });
    assert.ok(
      blinkAgain.buffer.equals(blinkOn.buffer),
      "两次同参数眨眼导出不一致，眨眼不可复现（时刻表种子可能被污染了）"
    );
    ok("两次眨眼导出字节一致");

    // 6) 项目文件（.zseproj）：采集 → 改参数 → 套回去，参数与区间都要还原
    await engine.loadActor(ACTOR);
    const projGif = await engine.exportLipGif({ ...gifOpt, audio: makeWav(2) });
    assert.ok(projGif.frames > 0, "项目用例的基准导出失败");
    // 导出后音频时长已就绪，区间才能落位，所以这时候采集快照
    const snap = await engine.project();
    assert.equal(snap.format, "zundamon-sprite-editor-project", "项目快照的 format 不对");
    assert.equal(snap.sprite.actorKey, ACTOR, "项目快照里的立绘 id 不对");
    assert.ok(Array.isArray(snap.sprite.picks) && snap.sprite.picks.length > 0, "项目快照里没有图层勾选");
    assert.equal(snap.audio.data, null, "项目快照不该自带音频字节");
    ok(`项目快照：${snap.sprite.picks.length} 个图层 / ${snap.lip.regions.length} 个区间`);

    // 改掉灵敏度再套回去，值必须回到项目里的那个数
    snap.lip.sensitivity = "37";
    await engine.page.evaluate(() => {
      const el = document.getElementById("input_lipSensitivity");
      el.value = "90";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const applied = await engine.applyProject(snap);
    assert.equal(applied.actorKey, ACTOR, "套用项目后立绘 id 变了");
    const after = await engine.project();
    assert.equal(after.lip.sensitivity, "37", `灵敏度没还原：${after.lip.sensitivity}`);
    // 打开项目会先把上一份音频清掉，区间挂起等音频就绪（见 6e），所以这里先确认它挂起，
    // 再把音频喂回去，区间必须一次性补齐到项目里的个数
    assert.equal(after.lip.regions.length, 0, "打开项目时旧音频已清，区间不该立刻落位");
    const regionsBack = await engine.exportLipGif({ ...gifOpt, audio: makeWav(2) });
    assert.equal(
      regionsBack.regions,
      snap.lip.regions.length,
      `区间没还原：${regionsBack.regions} / ${snap.lip.regions.length}`
    );
    ok(`项目套用：灵敏度 ${after.lip.sensitivity}、音频就绪后区间 ${regionsBack.regions} 个`);

    // 同一份项目套两次、各导一次：字节必须一致（项目是真的可复现，不是碰巧）
    const p1 = await engine.exportLipGif({ ...gifOpt, audio: makeWav(2) });
    await engine.applyProject(snap);
    const p2 = await engine.exportLipGif({ ...gifOpt, audio: makeWav(2) });
    assert.ok(p1.buffer.equals(p2.buffer), "两次套用同一项目后导出不一致");
    assert.equal(p1.frames, projGif.frames, "套用项目后帧数变了");
    ok("同一项目两次导出字节一致");

    // 6c) 项目里的导出设置不能被 CLI 的默认值盖掉（评审第 5 条）
    const projExport = { kind: "mp4", size: "720", fps: "24", bg: "#112233", mp4Mode: "offline" };
    const dProj = exportDefaults({ export: projExport }, {});
    assert.equal(dProj.width, "720", "项目里的尺寸没被采用");
    assert.equal(dProj.fps, "24", "项目里的帧率没被采用");
    assert.equal(dProj.bg, "#112233", "项目里的背景色没被采用");
    assert.equal(dProj.format, "mp4", "项目里的导出类型没被采用");
    assert.equal(dProj.encoder, "offline", "项目里的编码方式没被采用");
    const dJob = exportDefaults({ export: projExport }, { width: 480, fps: 30, bg: "none", format: "gif", encoder: "record" });
    assert.equal(dJob.width, 480, "任务里显式写的尺寸没优先");
    assert.equal(dJob.fps, 30, "任务里显式写的帧率没优先");
    assert.equal(dJob.bg, "none", "任务里显式写的背景没优先");
    assert.equal(dJob.format, "gif", "任务里显式写的格式没优先");
    assert.equal(dJob.encoder, "record", "任务里显式写的编码方式没优先");
    assert.equal(exportDefaults(null, {}).bg, "#0000FF", "没有项目时的内建默认背景色变了");
    ok("项目导出设置的优先级：任务 > 项目 > 内建默认");

    // 6d) 套用项目后回读：导出类型 / 尺寸 / 帧率都要真的落回界面
    const snap2 = JSON.parse(JSON.stringify(snap));
    snap2.export = { ...snap2.export, ...projExport };
    snap2.lip.blink = { enabled: true, speed: "200" };
    await engine.applyProject(snap2);
    const back = await engine.project();
    assert.equal(back.export.kind, "mp4", "导出类型没恢复");
    assert.equal(back.export.size, "720", "导出尺寸没恢复");
    assert.equal(back.export.fps, "24", "帧率没恢复");
    assert.equal(back.export.mp4Mode, "offline", "编码方式没恢复");
    assert.equal(back.lip.blink.enabled, true, "眨眼开关没恢复");
    assert.equal(String(back.lip.blink.speed), "200", "眨眼速度没恢复");
    // 不传 width / fps 时，_prepareLip 不能再把页面改回 480 / 30
    const mp4 = await engine.exportLipMp4Offline({ audio: makeWav(2) });
    assert.equal(mp4.width, 720, `导出被默认值盖掉了：实际 ${mp4.width} 宽`);
    assert.equal(mp4.fps, 24, `导出帧率被默认值盖掉了：实际 ${mp4.fps}`);
    assert.equal(mp4.blink.speed, 2, `眨眼速度被默认值盖掉了：${mp4.blink.speed}`);
    ok(`项目导出回读：${mp4.width}p / ${mp4.fps}fps / 眨眼 ${mp4.blink.speed}×`);

    // 6e) 打开项目要先把上一份音频和区间清干净，区间等音频就绪后一次性补上
    await engine.applyProject(snap);
    const cleared = await engine.page.evaluate(() => ({
      hasFile: !!window.lipState.file,
      duration: window.lipState.duration,
      regions: window.lipState.regions.length,
      ready: (typeof window.zseProjReady === "function") ? window.zseProjReady() : true,
    }));
    assert.equal(cleared.hasFile, false, "打开项目后旧音频还留着");
    assert.equal(cleared.duration, 0, "打开项目后旧音频时长还留着");
    assert.equal(cleared.regions, 0, `打开项目后旧区间还留着：${cleared.regions} 个`);
    assert.equal(cleared.ready, false, "项目里的区间没有挂起等音频");
    const regDone = await engine.exportLipGif({ ...gifOpt, audio: makeWav(2) });
    assert.equal(regDone.regions, snap.lip.regions.length, `音频就绪后区间没补齐：${regDone.regions}/${snap.lip.regions.length}`);
    const ready2 = await engine.page.evaluate(() => (typeof window.zseProjReady === "function") ? window.zseProjReady() : true);
    assert.equal(ready2, true, "区间补上之后仍然挂着未就绪");
    ok(`打开项目清旧状态：区间 ${regDone.regions} 个在音频就绪后补上`);

    // 6f) 项目里的立绘不在本机：必须拒绝，且不能把它的勾选套到当前立绘上
    const beforeKey = await engine.page.evaluate(() => window.nowActorKey);
    let missingErr = null;
    try {
      await engine.applyProject({
        ...JSON.parse(JSON.stringify(snap)),
        sprite: { ...snap.sprite, actorKey: "no-such-actor", picks: [[1, 1]] },
      });
    } catch (e) {
      missingErr = e;
    }
    assert.ok(missingErr, "缺立绘的项目没有被拒绝");
    assert.match(missingErr.message, /no-such-actor/, `报错里没提到缺的立绘：${missingErr.message}`);
    const afterKey = await engine.page.evaluate(() => window.nowActorKey);
    assert.equal(afterKey, beforeKey, "缺立绘时立绘被换掉了");
    ok("缺立绘的项目被拒绝，界面没被污染");

    // 6g) 自动保存的基准不含时间戳：没有改动时不能每轮都重写
    const autoT1 = await engine.page.evaluate(() => {
      window.zseProjSetAutoSave(true);
      const raw = localStorage.getItem("zse-auto-project");
      return raw ? JSON.parse(raw).savedAt : "";
    });
    assert.ok(autoT1, "打开自动保存后没有立刻写下基准");
    await new Promise((r) => setTimeout(r, 9000)); // 覆盖两轮 4 秒的检测
    const autoT2 = await engine.page.evaluate(() => {
      const raw = localStorage.getItem("zse-auto-project");
      return raw ? JSON.parse(raw).savedAt : "";
    });
    assert.equal(autoT2, autoT1, "没改动也在重写自动保存（时间戳进了比较基准）");
    ok("自动保存空转已修：无改动时不再重写");

    // 6b) 不是项目文件的数据必须拒绝
    let rejected = false;
    try {
      await engine.applyProject({ hello: 1 });
    } catch (e) {
      rejected = true;
    }
    assert.ok(rejected, "非项目数据没有被拒绝");
    ok("非项目数据被拒绝");
    // 5) UST 乐谱驱动口型（BETA）：拼音 / 汉字 / 假名三种歌词都要能解出元音
    assert.ok(await engine.page.evaluate(() => !!(window.LipUst && window.LipUst.buildTrack)), "页面没加载 lipUst.js");
    const vowelProbe = await engine.page.evaluate(() => {
      const pick = (lyrics) => {
        const text = [
          "#SETTING",
          "Tempo=120",
          "#TRACK",
          "#VOICE1",
          ...lyrics.map((lyric, i) => [`[#000${i + 1}]`, "Length=480", "Lyric=" + lyric, "NoteNum=" + (i + 1)].join("\n")),
          "#PREV",
          "[#PREV]",
          "Lyric=R",
          "Length=480",
        ].join("\n");
        const notes = window.LipUst.parse(text);
        const track = window.LipUst.buildTrack(notes);
        return window.LipUst.vowelAt(track, 0.1);
      };
      return {
        pinyin: pick(["hao"]),
        hanzi: pick(["好"]),
        kana: pick(["ほ"]),
        closedTail: pick(["a", "R"]),
      };
    });
    // hao 的韵腹是 a（韵尾 o 不算），好(hǎo) 同；ほ是 ho，元音 o
    assert.equal(vowelProbe.pinyin, "a", "拼音 hao 的元音应解析为 a，实际 " + vowelProbe.pinyin);
    assert.equal(vowelProbe.hanzi, "a", "汉字 好的元音应解析为 a，实际 " + vowelProbe.hanzi);
    assert.equal(vowelProbe.kana, "o", "假名 ほ的元音应解析为 o，实际 " + vowelProbe.kana);
    ok("UST 元音解析：拼音/汉字/假名一致");

    // 5a) 带乐谱导出：用 zun3.2（嘴部素材最全的一只）验证元音字面量
    // 元音映射只按「用户勾选、真正参与口型」的帧建，所以先像用户那样把嘴部素材全勾上，
    // 才能验证五个元音都能对上素材（默认只自动勾最闭 / 最张两帧）
    await engine.loadActor("zun3.2");
    await engine.page.evaluate(() => {
      // 刚载入立绘时嘴部列表还没建（第一次刷新要等进入口型模式），先刷一遍再勾
      window.lipRefreshMouthLists();
      const list = window.lipState.mouthList;
      if (list && list.items) {
        list.items.forEach((it) => { it.isSelected = true; });
      }
      window.lipRefreshMouthLists();
    });
    const ustBuf = Buffer.from(makeUst(["a", "i", "u", "e", "o"]), "utf8");
    const withUst = await engine.exportLipGif({
      audio,
      audioName: "smoke.wav",
      ust: ustBuf,
      ustName: "smoke.ust",
      width: 240,
      fps: 10,
      blink: false,
    });
    assert.ok(withUst.ust, "导出结果没带回 ust 摘要");
    // 尾部 R 是休止，只用来补静音段，不计入「音符数」
    assert.equal(withUst.ust.notes, 5, `应解析出 5 个音符（休止 R 不计），实际 ${withUst.ust.notes}`);
    assert.equal(withUst.ust.tempo, 120, "节拍没读到");
    assert.ok(withUst.mouthFrames >= 2, `嘴部帧应是多张，实际 ${withUst.mouthFrames}`);
    ["a", "i", "u", "e", "o"].forEach((v) => {
      assert.ok(withUst.ust.vowels.includes(v), `元音集合里缺 ${v}：${withUst.ust.vowels.join(",")}`);
    });
    ok(`带乐谱导出：${withUst.ust.notes} 音符 / ${withUst.ust.vowels.length} 种元音`);

    // 5b) 乐谱要真的改画面：带 / 不带 ust 的帧不能一样，但两次带 ust 必须字节一致
    const plain = await engine.exportLipGif({ audio, audioName: "smoke.wav", width: 240, fps: 10, blink: false });
    assert.ok(!withUst.buffer.equals(plain.buffer), "带乐谱和按响度出的片子一模一样，乐谱没起作用");
    const withUst2 = await engine.exportLipGif({
      audio,
      audioName: "smoke.wav",
      ust: ustBuf,
      ustName: "smoke.ust",
      width: 240,
      fps: 10,
      blink: false,
    });
    assert.ok(withUst.buffer.equals(withUst2.buffer), "同参数两次带乐谱导出不一致");
    ok("乐谱影响画面且可复现");

    // 5c) 覆盖检查：内置立绘都要有对照表（不是只有三只俊达萌）
    const coverage = await engine.page.evaluate(() => ({
      supported: window.LipUst.supportedActors.slice().sort(),
      mapped: Object.keys(window.LipUst.resolveMouthMap(
        window.nowActorKey || "",
        (window.lipState.mouthList && window.lipState.mouthList.items) || window.lipState.mouthFrames || []
      )).length,
    }));
    assert.ok(coverage.supported.length >= 20, `对照表只覆盖 ${coverage.supported.length} 只立绘`);
    assert.ok(coverage.mapped >= 5, `当前立绘只对上 ${coverage.mapped} 个元音`);

    // 5d) 摘掉对照表后要静默降级：照旧按响度出片，不报错、不空白
    const degrade = await engine.page.evaluate(() => {
      const tbl = window.LipUst.actorMouthTable;
      const key = window.nowActorKey;
      const saved = tbl[key];
      delete tbl[key];
      try {
        window.lipUstResolveMouthMap();
        return { key, vowels: Object.keys(window.lipState.ustMouthMap || {}).length, saved: !!saved };
      } finally {
        if (saved) tbl[key] = saved;
        window.lipUstResolveMouthMap();
      }
    });
    assert.ok(degrade.saved, `测试立绘 ${degrade.key} 本来就没有对照表，测不出降级`);
    assert.equal(degrade.vowels, 0, `摘掉对照表后还有 ${degrade.vowels} 个元音被映射`);
    const fallback = await engine.exportLipGif({
      audio,
      audioName: "smoke.wav",
      ust: ustBuf,
      ustName: "smoke.ust",
      width: 240,
      fps: 10,
      blink: false,
    });
    assert.ok(fallback.bytes > 4096, "降级后 GIF 太小，可能没画内容：" + fallback.bytes);
    assert.equal(fallback.ust.notes, 5, "降级时乐谱仍应解析成功");
    assert.equal(fallback.ust.vowels.length, 6, `恢复对照表后应变回 6 个元音，实际 ${fallback.ust.vowels.length}`);
    ok(`对照表覆盖 ${coverage.supported.length} 只立绘，摘掉后静默降级`);

    // 5e) 解析三修：多轨 Tempo 不污染第一轨、preutterance 不让相邻段重叠、声调拼音
    const parseFixes = await engine.page.evaluate(() => {
      const join = (parts) => parts.join("\n");
      // 第一轨 120 BPM、第二轨 240 BPM：第一轨的时长不能跟着第二轨变
      const multi = join([
        "#SETTING", "Tempo=120", "#TRACK", "#VOICE1",
        "[#0001]", "Length=480", "Lyric=a", "NoteNum=60",
        "[#TRACKEND]",
        "#SETTING", "Tempo=240", "#TRACK", "#VOICE1",
        "[#0001]", "Length=480", "Lyric=o", "NoteNum=60",
        "[#TRACKEND]",
      ]);
      const p1 = window.LipUst.parse(multi);
      // 第二个音符带 preutterance：起音会压进第一个音符里，段不能重叠
      const pre = join([
        "#SETTING", "Tempo=120", "#TRACK", "#VOICE1",
        "[#0001]", "Length=480", "Lyric=a", "NoteNum=60",
        "[#0002]", "Length=480", "Lyric=i", "NoteNum=62", "Preutterance=200",
      ]);
      const p2 = window.LipUst.parse(pre);
      const t2 = window.LipUst.buildTrack(p2);
      let overlap = false;
      for (let i = 1; i < t2.segs.length; i++) {
        if (t2.segs[i].t0 < t2.segs[i - 1].t1 - 0.001) { overlap = true; }
      }
      return {
        tempo: p1.tempo,
        notes: p1.notes.length,
        dur: p1.notes[0] ? p1.notes[0].dur : 0,
        rawStart: p2.notes[1] ? p2.notes[1].t : 0,
        segs: t2.segs.map((s) => [Math.round(s.t0), Math.round(s.t1)]),
        overlap,
        pinyinTone: window.LipUst.vowelOf("hao3"),
        pinyinDash: window.LipUst.vowelOf("a-"),
      };
    });
    assert.equal(parseFixes.notes, 1, `多轨工程应只读第一轨（1 个音符），实际 ${parseFixes.notes}`);
    assert.equal(parseFixes.tempo, 120, `多轨工程第一轨 tempo 应为 120，实际 ${parseFixes.tempo}`);
    assert.equal(Math.round(parseFixes.dur), 500, `120 BPM 下一个 480 tick 的音符是 500ms，实际 ${parseFixes.dur}`);
    assert.ok(parseFixes.rawStart < 500, `第二个音符起音应被 preutterance 提前（<500ms），实际 ${parseFixes.rawStart}`);
    assert.equal(parseFixes.overlap, false, "preutterance 让相邻段重叠了：" + JSON.stringify(parseFixes.segs));
    assert.equal(parseFixes.pinyinTone, "a", `hao3 应解析为 a，实际 ${parseFixes.pinyinTone}`);
    assert.equal(parseFixes.pinyinDash, "a", `a- 应解析为 a，实际 ${parseFixes.pinyinDash}`);
    ok("多轨 tempo / preutterance 不重叠 / 声调拼音");

    // 5f) 元音映射只落在「用户勾选、真正参与口型」的帧上，状态行跟着刷新
    const frameMap = await engine.page.evaluate(() => {
      const all = window.lipState.mouthFrames.slice();
      const keep = [all[0], all[all.length - 1]];
      all.forEach((f) => { f.isSelected = keep.indexOf(f) >= 0; });
      window.lipRefreshMouthLists();
      const frameIds = window.lipState.mouthFrames.map((f) => f.id);
      const mappedIds = Object.values(window.lipState.ustMouthMap || {}).map((it) => it.id);
      const status = (document.getElementById("text_lipUstStatus") || {}).textContent || "";
      // 恢复原来的勾选，别影响后面的导出用例
      all.forEach((f) => { f.isSelected = true; });
      window.lipRefreshMouthLists();
      return { frameIds, mappedIds, status, allCount: Object.keys(window.LipUst.actorMouthTable[window.nowActorKey] || {}).length };
    });
    const outside = frameMap.mappedIds.filter((id) => frameMap.frameIds.indexOf(id) < 0);
    assert.equal(outside.length, 0, `映射落到了没勾选的素材上：${outside.join(",")}`);
    assert.ok(frameMap.mappedIds.length >= 1, "只留两帧时也应该至少映射上一个元音");
    const statusMatch = /对上 (\d+) 个元音素材/.exec(frameMap.status);
    assert.ok(statusMatch, "状态行没写「对上 N 个元音素材」：" + frameMap.status);
    assert.equal(Number(statusMatch[1]), frameMap.mappedIds.length, `状态行的 ${statusMatch[1]} 与实际的 ${frameMap.mappedIds.length} 不一致`);
    ok(`元音映射只取勾选帧（${frameMap.mappedIds.length} 个元音 / ${frameMap.frameIds.length} 帧）`);

    // 5g) 先成功导出过乐谱，再导入一份坏谱：旧乐谱必须被清掉，错误写在乐谱状态行
    const afterBad = await engine.page.evaluate(async () => {
      window.lipState.ustImportTick = 0;
      window.lipLoadUstFile(new File(["#SETTING\nTempo=120\n#TRACK\n"], "bad.ust"));
      const started = Date.now();
      while (!(window.lipState.ustImportTick > 0) && Date.now() - started < 5000) {
        await new Promise((r) => setTimeout(r, 30));
      }
      return {
        tick: window.lipState.ustImportTick,
        track: !!window.lipState.ustTrack,
        err: window.lipState.ustError || "",
        status: (document.getElementById("text_lipUstStatus") || {}).textContent || "",
        name: (document.getElementById("text_lipUstName") || {}).textContent || "",
      };
    });
    assert.ok(afterBad.tick > 0, "导入失败没有把 ustImportTick 加一，CLI 会一直等");
    assert.equal(afterBad.track, false, "导入失败后还留着上一份乐谱");
    assert.ok(afterBad.err.length > 0, "导入失败没记下原因");
    assert.ok(afterBad.status.indexOf("没读到音符") >= 0 || afterBad.status.indexOf("解析失败") >= 0, "错误没写到乐谱状态行：" + afterBad.status);
    assert.equal(afterBad.name, "未导入", `文件名应清成「未导入」，实际「${afterBad.name}」`);
    ok("导入失败清旧乐谱 + 错误进乐谱状态行");

    // 5h) CLI 侧同样按「这次导入」的结果判断：坏谱要抛错，不能拿旧乐谱继续导出
    let badUstErr = "";
    try {
      await engine.exportLipGif({
        audio,
        audioName: "smoke.wav",
        ust: Buffer.from("#SETTING\nTempo=120\n#TRACK\n", "utf8"),
        ustName: "bad.ust",
        width: 240,
        fps: 10,
        blink: false,
      });
    } catch (e) {
      badUstErr = String((e && e.message) || e);
    }
    assert.ok(/没读到音符|解析失败|UST/.test(badUstErr), `CLI 应该报乐谱相关的错，实际「${badUstErr}」`);
    ok("CLI 导入坏谱明确报错");

    process.stdout.write(`\n全部通过（${passed} 项）\n`);
  } finally {
    await engine.close();
  }
}

main().catch((err) => {
  process.stderr.write("\n测试失败：" + (err && err.message ? err.message : err) + "\n");
  process.exit(1);
});