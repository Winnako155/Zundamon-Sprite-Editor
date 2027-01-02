/*
 * 俊达萌立绘编辑器 · 检查两端共用脚本（lipMp4.js / zseProj.js）是否逐字一致
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 桌面端（WebView2）和手机端（WebView）共用同一份离线 MP4 编码器与项目文件实现，
 * 只有「直接按零件流式写盘」（partsOnly）这一处是手机端需要的分支；项目文件则两端完全一致。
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
  "desktop(wpf)/zunzunWebView2/zunzun/zseProj.js",
  "android(HbuilderX)/zseProj.js",
  "desktop(wpf)/zunzunWebView2/zunzun/lipUst.js",
  "android(HbuilderX)/lipUst.js",
];

const read = async (rel) => {
  const raw = await fsp.readFile(path.join(root, rel), "utf8");
  return raw.replace(/\r\n/g, "\n").split("\n");
};

const main = async () => {
  let all;
  try {
    all = await Promise.all(FILES.map(read));
  } catch (e) {
    console.error("读不到文件：" + (e && e.message ? e.message : e));
    process.exit(1);
  }
  // 成对比：FILES 按「桌面端, 手机端」成对排列（lipMp4.js、lipUst.js …）
  for (let p = 0; p + 1 < FILES.length; p += 2) {
    const left = all[p];
    const right = all[p + 1];
    const name = FILES[p].split("/").pop();
    const n = Math.max(left.length, right.length);
    for (let i = 0; i < n; i++) {
      if (left[i] === right[i]) continue;
      console.error("两份 " + name + " 不一致，第一处差异在第 " + (i + 1) + " 行：");
      console.error("  " + FILES[p] + "：" + JSON.stringify(left[i] ?? "<无此行>"));
      console.error("  " + FILES[p + 1] + "：" + JSON.stringify(right[i] ?? "<无此行>"));
      console.error("两端共用的文件请两份一起改。");
      process.exit(1);
    }
    console.log("✓ 两端 " + name + " 一致（" + left.length + " 行）");
  }
};

await main();
