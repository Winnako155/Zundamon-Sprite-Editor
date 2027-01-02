// 词表校验：行数 / key 唯一性 / 转义 / 中英日 key 一致 / 语义抽检 / 数据词冲突
// 用法：node tools/check-i18n.mjs [--fix-escape]
// 退出码 0 = 通过，1 = 有问题（CI 直接拿它当门禁）

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const FILES = [
  "android(HbuilderX)/lipI18n.js",
  "desktop(wpf)/zunzunWebView2/zunzun/lipI18n.js",
];

const fail = [];
const warn = [];
const note = (m) => console.log(m);

// ---------- 解析 ----------
function parseDict(src, name) {
  const m = new RegExp("var " + name + " = \\{(.*?)\\n    \\};", "s").exec(src);
  if (!m) throw new Error("找不到 " + name);
  const pairs = [];
  const LINE = /^\s*("(?:[^"\\]|\\.)*")\s*:\s*("(?:[^"\\]|\\.)*"),?\s*$/;
  m[1].split("\n").forEach((raw, i) => {
    const line = raw.trim().replace(/,$/, "");
    if (!line) return;
    // 每行形如  "key": "value"
    const hit = LINE.exec(line);
    if (!hit) { fail.push(name + " 第 " + (i + 1) + " 行解析失败：" + line.slice(0, 70)); return; }
    let k, v;
    try { k = JSON.parse(hit[1]); } catch { fail.push(name + " key 非法 JSON：" + hit[1].slice(0, 70)); return; }
    try { v = JSON.parse(hit[2]); } catch { fail.push(name + " value 非法 JSON：" + hit[2].slice(0, 70)); return; }
    pairs.push([k, v, i + 1]);
  });
  return pairs;
}

// 语义抽检：中文里出现某个词，译文里必须出现对应英文词根
const ANCHORS = [
  ["分组", /group/i],
  ["元素", /element/i],
  ["列表", /list/i],
  ["提示", /hint|tip|tooltip|notice/i],
  ["返回", /return/i],
  ["选中", /select|pick|tick|chosen/i],
  ["删除", /delet|remov|bin/i],
  ["显示", /show|display|visible/i],
  ["隐藏", /hide|hidden/i],
  ["取消", /cancel|untick|unselect/i],
  ["保存", /sav|stor/i],
  ["读取", /read|load/i],
  ["加载", /load|read/i],
  ["错误", /error|fail|invalid/i],
  ["失败", /fail|error|could not|unable/i],
  ["时长", /duration|ms|time/i],
  ["颜色", /colou?r/i],
  ["参数", /parameter|argument/i],
  ["语法", /syntax/i],
  ["应用", /apply/i],
  ["缩放", /scale|zoom/i],
  ["旋转", /rotat/i],
  ["翻转", /flip|mirror/i],
  ["透明度", /opacity|transparen/i],
  ["复制", /copy/i],
  ["语言", /language/i],
  ["导出", /export/i],
  ["导入", /import/i],
  ["重置", /reset/i],
  ["编译", /compile/i],
  ["连线", /line|connect|wire/i],
  ["节点", /node/i],
  ["蓝图", /blueprint/i],
  ["规则", /rule/i],
  ["代码", /code/i],
  ["函数", /function/i],
  ["插值", /interpolat/i],
];

const EN_VALUE_HINTS = [
  [/group id/i, "分组"],
  [/element object/i, "元素"],
  [/return/i, "返回"],
  [/Original sprite-js function/i, "立绘 js 原版函数"],
  [/show or hide/i, "显示"],
];

// ---------- 主流程 ----------
const dicts = {};
for (const rel of FILES) {
  const abs = path.join(ROOT, rel);
  if (!fs.existsSync(abs)) { fail.push("缺少文件：" + rel); continue; }
  const src = fs.readFileSync(abs, "utf8");
  const en = parseDict(src, "DICT_EN");
  const ja = parseDict(src, "DICT_JA");
  dicts[rel] = { src, en, ja };
  note(`== ${rel}`);
  note(`  DICT_EN ${en.length} 行 / ${new Set(en.map((p) => p[0])).size} 个唯一 key`);
  note(`  DICT_JA ${ja.length} 行 / ${new Set(ja.map((p) => p[0])).size} 个唯一 key`);

  // 1) 重复 key
  const seen = new Map();
  for (const [k, v, ln] of en) {
    if (!seen.has(k)) seen.set(k, []);
    seen.get(k).push([v, ln]);
  }
  for (const [k, list] of seen) {
    if (list.length > 1) {
      const vals = new Set(list.map((x) => x[0]));
      if (vals.size > 1) {
        fail.push(`DICT_EN key 重复且译文冲突：${JSON.stringify(k)} -> ${[...vals].map((v) => JSON.stringify(v.slice(0, 48))).join(" | ")}（行 ${list.map((x) => x[1]).join(",")}）`);
      } else {
        warn.push(`DICT_EN key 重复但译文一致：${JSON.stringify(k)}（行 ${list.map((x) => x[1]).join(",")}）`);
      }
    }
  }

  // 2) 转义 / 空值
  for (const [k, v, ln] of en) {
    if (k.includes('\\"') || v.includes('\\"')) fail.push(`DICT_EN 第 ${ln} 行含字面量反斜杠引号：${JSON.stringify(k).slice(0, 50)}`);
    if (!v.trim()) fail.push(`DICT_EN 第 ${ln} 行译文为空：${JSON.stringify(k)}`);
  }
  for (const [k, v, ln] of ja) {
    if (k.includes('\\"') || v.includes('\\"')) fail.push(`DICT_JA 第 ${ln} 行含字面量反斜杠引号：${JSON.stringify(k).slice(0, 50)}`);
    if (!v.trim()) fail.push(`DICT_JA 第 ${ln} 行译文为空：${JSON.stringify(k)}`);
  }

  // 3) 中英日 key 必须一致
  const enKeys = new Set(en.map((p) => p[0]));
  const jaKeys = new Set(ja.map((p) => p[0]));
  for (const k of enKeys) if (!jaKeys.has(k)) fail.push(`DICT_JA 缺少 key：${JSON.stringify(k)}`);
  for (const k of jaKeys) if (!enKeys.has(k)) fail.push(`DICT_EN 缺少 key：${JSON.stringify(k)}`);

  // 4) 语义抽检
  for (const [k, v] of en) {
    for (const [zh, re] of ANCHORS) {
      if (!k.includes(zh)) continue;
      if (/-id\b|\bid\b/i.test(v) && !k.includes("id")) continue;
      if (!re.test(v)) {
        warn.push(`语义抽检（供人工判读）：key ${JSON.stringify(k)} 含「${zh}」，译文是 ${JSON.stringify(v.slice(0, 60))}`);
      }
    }
    for (const [re, zh] of EN_VALUE_HINTS) {
      if (re.test(v) && !k.includes(zh)) {
        fail.push(`疑似错位：key ${JSON.stringify(k)} 的译文 ${JSON.stringify(v.slice(0, 60))} 看起来属于含「${zh}」的条目`);
      }
    }
  }
}

// 5) 两份副本必须逐字一致
if (FILES.length === 2) {
  const a = dicts[FILES[0]]?.src;
  const b = dicts[FILES[1]]?.src;
  if (a && b && a !== b) fail.push("两份 lipI18n.js 内容不一致");
}

// 6) 数据词冲突：词表 key 不该命中立绘脚本（res/js/<立绘>.js）里的字面量
const webDirs = ["android(HbuilderX)", "desktop(wpf)/zunzunWebView2/zunzun"];
const dataWords = new Set();
for (const dir of webDirs) {
  const jsDir = path.join(ROOT, dir, "res", "js");
  if (!fs.existsSync(jsDir)) continue;
  for (const f of fs.readdirSync(jsDir)) {
    if (!f.endsWith(".js") || f.startsWith("zse-") || f === "lipI18n.js") continue;
    const txt = fs.readFileSync(path.join(jsDir, f), "utf8");
    for (const m of txt.matchAll(/"([\u4e00-\u9fff][^"\n]{0,12})"/g)) dataWords.add(m[1]);
  }
}
const allKeys = new Set();
for (const rel of FILES) for (const [k] of dicts[rel]?.en ?? []) allKeys.add(k);
// 只出现在立绘脚本里、界面源码里根本没有的词 = 纯数据词，进词表一定是错的
const uiWords = new Set();
for (const dir of webDirs) {
  const rels = [];
  const rootDir = path.join(ROOT, dir);
  if (!fs.existsSync(rootDir)) continue;
  for (const f of fs.readdirSync(rootDir)) if (f.endsWith(".js")) rels.push(path.join(rootDir, f));
  for (const f of fs.readdirSync(path.join(rootDir, "res", "js")).filter((x) => x.startsWith("zse-") || x === "lipSync.js")) rels.push(path.join(rootDir, "res", "js", f));
  for (const abs of rels) {
    const txt = fs.readFileSync(abs, "utf8");
    for (const m of txt.matchAll(/[\u4e00-\u9fff]{1,12}/g)) uiWords.add(m[0]);
    for (const k of allKeys) if (txt.includes(k)) uiWords.add(k);
  }
}
const collide = [...allKeys].filter((k) => dataWords.has(k) && !uiWords.has(k));
if (collide.length) {
  fail.push("纯数据词不该进词表：" + collide.map((k) => JSON.stringify(k)).join(", "));
}
const dual = [...allKeys].filter((k) => dataWords.has(k) && uiWords.has(k));
if (dual.length) {
  warn.push("界面词与数据词同名（靠 lipI18n 的 data-i18n-skip 跳过数据区，勿删词条）：" + dual.map((k) => JSON.stringify(k)).join(", "));
}

// ---------- 覆盖率：界面源码里还有哪些中文串没进词表 ----------
// 只做「提醒」不拦门禁：这些串里混着大量数据（分组名、元素名），没法自动判定该不该翻，
// 但至少让新增文案的时候能一眼看到「这句还没词条」。
const covered = new Set(allKeys);
for (const w of [...covered]) covered.add(w.trim());
const leftover = new Map();
const DLG = path.join(ROOT, "desktop(wpf)/zunzunWebView2/zunzun/");
const uiFiles = [
  path.join(DLG, "index.html"),
  path.join(DLG, "lipSync.js"),
  path.join(DLG, "res/js/zse-mutex-editor.js"),
  path.join(DLG, "res/js/zse-sprite-adjust.js"),
  path.join(DLG, "res/js/zse-sprite-manager.js"),
  path.join(DLG, "res/js/zse-custom-sprite.js"),
  path.join(DLG, "res/js/zse-sprite-pack.js"),
  path.join(DLG, "res/js/zse-sprite-remote.js"),
];
const CJK_RUN = /[\u4e00-\u9fff][^"'`<>{}()\[\]\n]{1,}[\u4e00-\u9fff]/g;
for (const abs of uiFiles) {
  if (!fs.existsSync(abs)) continue;
  const txt = fs.readFileSync(abs, "utf8");
  for (const m of txt.matchAll(CJK_RUN)) {
    const v = m[0].trim();
    if (v.length < 4 || covered.has(v)) continue;
    if (!leftover.has(v)) leftover.set(v, path.relative(ROOT, abs));
  }
}
if (leftover.size) {
  warn.push(`界面源码里还有 ${leftover.size} 条中文串没有词条（数据文本居多，新增界面文案时请顺手补）`);
  let n = 0;
  for (const [v, file] of leftover) {
    if (n++ >= 12) break;
    note(`  · ${JSON.stringify(v.slice(0, 40))}  ${file}`);
  }
}

// ---------- 输出 ----------
note("");
if (warn.length) {
  note(`警告 ${warn.length} 条：`);
  for (const w of warn.slice(0, 30)) note("  · " + w);
}
if (fail.length) {
  console.error(`\n失败 ${fail.length} 条：`);
  for (const f of fail.slice(0, 80)) console.error("  ✗ " + f);
  process.exit(1);
}
note("词表检查通过 ✓");
