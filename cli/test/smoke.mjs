/*
 * 俊达萌立绘编辑器 · CLI 冒烟测试
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 不依赖任何图片基准文件，只验证三条"必须成立"的性质：
 *   1. 同样的勾选渲染两次，输出字节完全一致（可复现）；
 *   2. --set 点选出来的预设码，再走 --preset 还原，字节依然一致（预设码互通）；
 *   3. 渲染结果不是全透明（防止素材缺失导致的静默空白）。
 *
 * 运行： npm test
 */
import assert from "node:assert/strict";
import { Engine } from "../lib/engine.mjs";
import { resolvePaths } from "../lib/paths.mjs";
import { setQuiet } from "../lib/log.mjs";

const ACTOR = process.env.ZSE_TEST_ACTOR || "ankomon";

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

    process.stdout.write(`\n全部通过（${passed} 项）\n`);
  } finally {
    await engine.close();
  }
}

main().catch((err) => {
  process.stderr.write("\n测试失败：" + (err && err.message ? err.message : err) + "\n");
  process.exit(1);
});