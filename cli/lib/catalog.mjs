/*
 * 俊达萌立绘编辑器 · CLI
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * 角色目录（静态解析）。
 *
 * `decideView.js` 里每个内置立绘都有一行 addItem：
 *   addItem(图标, 显示名, 结构脚本路径, 预设码 id, 角色名, 画师名)
 * 这行数据是纯字面量，所以 `zse list` 不需要拉起浏览器，毫秒级返回。
 * 拿不到时（作者改了写法）由调用方回退到浏览器侧读取 decideViewActorByKey。
 */
import fs from "node:fs";
import path from "node:path";

const ADD_ITEM_RE =
  /addItem\(\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*,\s*"([^"]*)"\s*\)/g;

/**
 * @param {string} editorDir 编辑器目录
 * @returns {Array<{key:string,name:string,script:string,icon:string,character:string,painter:string}>}
 */
export function readCatalog(editorDir) {
  const file = path.join(editorDir, "decideView.js");
  const src = fs.readFileSync(file, "utf8");
  const out = [];
  const seen = new Set();
  let m;
  while ((m = ADD_ITEM_RE.exec(src)) !== null) {
    const [, icon, name, script, key, character, painter] = m;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, name, script, icon, character, painter });
  }
  return out;
}

/** 按 key / 显示名 / 角色名 模糊查找，返回命中的条目数组 */
export function matchActors(catalog, query) {
  if (!query) return [];
  const q = String(query).trim();
  const ql = q.toLowerCase();
  const exact = catalog.filter((a) => a.key.toLowerCase() === ql || a.name === q);
  if (exact.length) return exact;
  return catalog.filter(
    (a) =>
      a.key.toLowerCase().includes(ql) ||
      a.name.includes(q) ||
      a.character.includes(q)
  );
}