/*
 * 俊达萌立绘编辑器 · CLI 冒烟测试
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 不依赖任何图片基准文件，只验证"必须成立"的性质：
 *   1. 同样的勾选渲染两次，输出字节完全一致（可复现）；
 *   2. --set 点选出来的预设码，再走 --preset 还原，字节依然一致（预设码互通）；
 *   3. 预设码纯解析、bqb 合成、PNG 序列帧这些新链路能产出非空结果；
 *   4. 渲染结果不是全透明（防止素材缺失导致的静默空白）；
 *   5. 同一段音频两次合成的 GIF 字节一致（口型动画同样可复现）。
 *
 * 运行： npm test
 */
import assert from "node:assert/strict";
import { Engine } from "../lib/engine.mjs";
import { resolvePaths } from "../lib/paths.mjs";
import { setQuiet } from "../lib/log.mjs";

const ACTOR = process.env.ZSE_TEST_ACTOR || "ankomon";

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
  const engine = new Engine({ root: paths.root });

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

    process.stdout.write(`\n全部通过（${passed} 项）\n`);
  } finally {
    await engine.close();
  }
}

main().catch((err) => {
  process.stderr.write("\n测试失败：" + (err && err.message ? err.message : err) + "\n");
  process.exit(1);
});