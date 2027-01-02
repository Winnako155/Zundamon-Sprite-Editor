// 三语渲染冒烟：中文 / English / 日本語 三种语言各跑一遍真实页面，
// 检查「界面文案翻了」+「立绘数据没被翻」+「标题、语言面板、切换确认」是否正常。
// 用法：node tools/i18n-smoke.mjs
// 依赖：cli/node_modules 里的 playwright（CI 里已随 cli 一起装），Chromium 走 PLAYWRIGHT_BROWSERS_PATH。
// 本机已经装过 Chromium 但 Playwright 找不到时，用 ZSE_CHROME=/path/to/chrome 直接指过去。
// 退出码 0 = 全过，1 = 有不通过项（CI 直接拿它当门禁）

import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WEB = path.join(ROOT, "android(HbuilderX)");
const require = createRequire(path.join(ROOT, "cli", "package.json"));
const { chromium } = require("playwright");

const MIME = {
  ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".gif": "image/gif", ".svg": "image/svg+xml", ".json": "application/json",
};

const fail = [];
const ok = (m) => console.log("  ✓ " + m);
const bad = (m) => { fail.push(m); console.log("  ✗ " + m); };

function serve() {
  const server = http.createServer((req, res) => {
    const url = decodeURIComponent((req.url || "/").split("?")[0]);
    const rel = url === "/" ? "/index.html" : url;
    const abs = path.join(WEB, rel);
    if (!abs.startsWith(WEB) || !fs.existsSync(abs) || fs.statSync(abs).isDirectory()) {
      res.writeHead(404); res.end("not found"); return;
    }
    res.writeHead(200, { "Content-Type": MIME[path.extname(abs).toLowerCase()] || "application/octet-stream" });
    fs.createReadStream(abs).pipe(res);
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

// 每种语言的期望值：设置页语言项的当前值 / 测试版标注、地标按钮、<title>、以及「不该被翻」的数据词
const CASES = [
  { lang: "zh-CN", row: "简体中文", beta: "测试版", mark: "导出", title: "俊达萌立绘编辑器" },
  { lang: "en", row: "English", beta: "Beta", mark: "Export", title: "Zundamon Sprite Editor" },
  { lang: "ja", row: "日本語", beta: "ベータ版", mark: "書き出し", title: "ずんだもん立ち絵エディタ" },
];

const server = await serve();
const base = "http://127.0.0.1:" + server.address().port + "/?lang=";
// CI 里靠 npx playwright install 装好的那份；本机可以先 ZSE_CHROME 指定一个现成的
const browser = await chromium.launch(
  process.env.ZSE_CHROME ? { executablePath: process.env.ZSE_CHROME } : {}
);

for (const c of CASES) {
  console.log("[" + c.lang + "]");
  const ctx = await browser.newContext({ locale: c.lang === "ja" ? "ja-JP" : c.lang === "en" ? "en-US" : "zh-CN" });
  const page = await ctx.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.addInitScript((v) => { try { localStorage.setItem("lipLanguage", v); } catch (e) { } }, c.lang);
  await page.goto(base + c.lang, { waitUntil: "load" });
  await page.waitForTimeout(600);

  // 1) 语言入口已经统一收进设置页：顶栏不再重复放按钮，设置项上的语言值和「测试版」都要跟着翻
  const hasTopLang = await page.evaluate(() => !!document.getElementById("button_Lang"));
  !hasTopLang ? ok("顶栏不再重复放语言按钮") : bad("顶栏还留着 #button_Lang");
  const langEntry = (await page.evaluate(() => {
    const row = document.getElementById("button_settingsLanguage");
    return row ? row.textContent : "";
  })) || "";
  langEntry.indexOf(c.row) >= 0 && langEntry.indexOf(c.beta) >= 0
    ? ok("设置页语言项 = " + c.row + " / " + c.beta)
    : bad("设置页语言项内容不对：" + langEntry.replace(/\n+/g, " "));

  // 2) 顶栏主按钮已翻译
  const mark = (await page.textContent("#button_Download").catch(() => "")) || "";
  mark.trim() === c.mark ? ok("导出按钮 = " + c.mark) : bad("导出按钮应为「" + c.mark + "」，实际「" + mark.trim() + "」");

  // 3) <title> 在 <head> 里，遍历 body 翻不到，得单独处理
  const title = await page.title();
  title === c.title ? ok("<title> = " + c.title) : bad("<title> 应为「" + c.title + "」，实际「" + title + "」");

  // 4) 语言弹窗：统一走 dialog.css 的 #dialogView_lang，带遮罩、问号说明和「测试版」标注
  const panel = await page.evaluate(() => {
    window.lipShowLanguagePicker();
    const mask = document.getElementById("dialogView_lang_backGround");
    const box = document.getElementById("dialogView_lang");
    if (!mask || !box) { return null; }
    const rows = [...box.querySelectorAll("#dialogView_lang_list button")];
    const current = box.querySelector("#dialogView_lang_list button.isCurrent");
    const help = box.querySelector(".lipHelpButton");
    const head = box.querySelector("h2");
    const cs = getComputedStyle(box);
    return {
      rows: rows.map((r) => r.textContent.trim()),
      current: current ? current.textContent.trim() : "",
      help: help ? help.textContent.trim() : "",
      hasInline: rows.some((r) => r.getAttribute("style")),
      zIndex: cs.zIndex,
      maskZIndex: getComputedStyle(mask).zIndex,
      animation: box.style.animation,
      animationName: cs.animationName,
      title: head ? head.textContent.trim() : "",
      bg: cs.backgroundColor,
    };
  });
  if (!panel) { bad("语言弹窗没打开"); }
  else {
    panel.rows.length === 4 ? ok("语言弹窗 4 项：" + panel.rows.join(" / ")) : bad("语言弹窗项数=" + panel.rows.length);
    panel.current && panel.current.indexOf(c.row) >= 0 ? ok("当前项高亮 = " + panel.current) : bad("当前项高亮不对：" + panel.current);
    panel.help === "?" ? ok("说明收进问号按钮") : bad("问号按钮缺失");
    !panel.hasInline ? ok("面板无内联样式（走 dialog.css + 主题变量）") : bad("面板仍有内联样式");
    panel.zIndex === "10006" && panel.maskZIndex === "10005" ? ok("层级 10005 / 10006（压在设置页之上、说明弹窗之下）") : bad("层级异常：" + panel.zIndex + " / " + panel.maskZIndex);
    // Chrome 序列化 animation 简写时会把动画名挪到末尾（0.3s ease 0s 1 normal forwards running showDialog），
    // 所以不能只认开头，内联简写和计算后的 animationName 任一带 showDialog 就算对的说~
    const usesShowDialog = (v) => /\bshowDialog\b/.test(v || "");
    usesShowDialog(panel.animation) || usesShowDialog(panel.animationName)
      ? ok("入场动效走通用 showDialog")
      : bad("入场动效不对：" + panel.animation + " / " + panel.animationName);
    panel.title.indexOf(c.beta) >= 0 ? ok("标题带测试版标注：" + panel.title) : bad("标题缺少测试版标注：" + panel.title);
  }
  await page.evaluate(() => { window.lipHideLanguagePicker(); });
  await page.waitForTimeout(350);

  // 5) 关键：立绘数据（分组名 / 元素名）不能被翻译，否则互斥规则和预设码会坏
  const data = await page.evaluate(() => {
    const titles = [...document.querySelectorAll("p[id^='text_']")].map((p) => p.innerText.trim());
    const items = [...document.querySelectorAll(".rowList_Item p")].map((p) => p.innerText.trim());
    return { titles, items: items.slice(0, 8) };
  });
  const damaged = [...data.titles, ...data.items].filter((t) => t && /[A-Za-z]{4,}/.test(t) && !/^(X|Y)/.test(t));
  damaged.length === 0
    ? ok("立绘分组/元素名保持中文（" + (data.titles[0] || "无分组") + " 等 " + data.titles.length + " 组）")
    : bad("立绘数据被翻译了：" + damaged.slice(0, 5).join(" / "));

  // 6) 脚本没报错
  errors.length === 0 ? ok("无 pageerror") : bad("pageerror: " + errors.slice(0, 2).join(" | "));

  // 7) MutationObserver 开销（全量重扫一次的时间，量级参考）
  const cost = await page.evaluate(() => {
    const t0 = performance.now();
    for (let i = 0; i < 20; i++) { window.lipApplyI18n(); }
    return (performance.now() - t0) / 20;
  });
  cost < 60 ? ok("整页重扫均耗时 " + cost.toFixed(1) + "ms") : bad("整页重扫偏慢：" + cost.toFixed(1) + "ms");

  // 8) 有未保存修改时切语言要先确认（否则整页重载会把写了一半的规则弄丢）
  if (c.lang === "en") {
    const guard = await page.evaluate(() => {
      window.__origDirty = window.zseSpriteAdjust && window.zseSpriteAdjust.hasUnsavedChanges;
      if (window.zseSpriteAdjust) { window.zseSpriteAdjust.hasUnsavedChanges = () => true; }
      localStorage.removeItem("lipLanguage");
      window.lipSetLanguage("ja");
      const box = document.getElementById("dialogView_confirm");
      const shown = !!box && getComputedStyle(box).display !== "none";
      const text = shown ? box.innerText : "";
      const stored = localStorage.getItem("lipLanguage");
      if (window.zseSpriteAdjust && window.__origDirty) { window.zseSpriteAdjust.hasUnsavedChanges = window.__origDirty; }
      return { shown, text, stored };
    });
    guard.shown ? ok("有未保存修改时弹确认：" + guard.text.replace(/\n+/g, " ").slice(0, 40) + "…") : bad("未保存修改没有确认拦截");
    guard.stored === null ? ok("确认前不写盘、不重载") : bad("确认前就写了语言偏好：" + guard.stored);
  }

  await ctx.close();
}

await browser.close();
server.close();

if (fail.length) {
  console.log("\n三语冒烟失败 " + fail.length + " 项");
  process.exit(1);
}
console.log("\n三语渲染冒烟通过 ✓");
