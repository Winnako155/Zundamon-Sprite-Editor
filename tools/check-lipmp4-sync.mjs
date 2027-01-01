/*
 * 俊达萌立绘编辑器 · 检查两端 lipMp4.js 是否一致
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 桌面端（WebView2）和手机端（WebView）共用同一份离线 MP4 编码器，
 * 只有「直接按零件流式写盘」（partsOnly）这一处是手机端需要的分支。
 * 评审里提过要防的就是「改了一份忘了另一份」，所以这里做字节级比对，
 * 行尾统一成 LF 再比，避免 Windows 上检出后 CRLF 造成假报警。
 *
 * 用法：node tools/check-lipmp4-sync.mjs
 * 退出码：0 一致；1 不一致（打印首个差异行）
 */
import fsp from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = [
  "desktop(wpf)/zunzunWebView2/zunzun/lipMp4.js",
  "android(HbuilderX)/lipMp4.js",
];

const read = async (rel) => {
  const raw = await fsp.readFile(path.join(root, rel), "utf8");
  return raw.replace(/\r\n/g, "\n").split("\n");
};

const main = async () => {
  let left;
  let right;
  try {
    [left, right] = await Promise.all(FILES.map(read));
  } catch (e) {
    console.error("读不到文件：" + (e && e.message ? e.message : e));
    process.exit(1);
  }
  const n = Math.max(left.length, right.length);
  for (let i = 0; i < n; i++) {
    if (left[i] === right[i]) continue;
    console.error("两份 lipMp4.js 不一致，第一处差异在第 " + (i + 1) + " 行：");
    console.error("  " + FILES[0] + "：" + JSON.stringify(left[i] ?? "<无此行>"));
    console.error("  " + FILES[1] + "：" + JSON.stringify(right[i] ?? "<无此行>"));
    console.error("改编码器时请两份一起改（手机端独有分支只有 partsOnly 直写那一处）。");
    process.exit(1);
  }
  console.log("✓ 两端 lipMp4.js 一致（" + left.length + " 行）");
};

await main();
