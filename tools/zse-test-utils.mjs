// 互斥 / 自定义结构模块单测的小工具
// 这些模块都是浏览器里的 IIFE（挂在 window/globalThis 上），这里用 node:vm 造个假全局来加载，
// 不引第三方依赖，也不写死本机目录的说~
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export function readAndroid(...parts) {
  return fs.readFileSync(path.join(ROOT, "android(HbuilderX)", ...parts), "utf8");
}

export function readRepo(...parts) {
  return fs.readFileSync(path.join(ROOT, ...parts), "utf8");
}

// 测试里不想被模块的 console 刷屏，但又想保留真正的错误输出排查
export const quietConsole = {
  log() {},
  info() {},
  warn() {},
  error() {},
};

// vm 里建出来的对象原型来自另一个 realm，deepStrictEqual 前先转回本 realm 的普通对象
export function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

export function createSandbox(extra = {}) {
  const sandbox = {
    console: quietConsole,
    setTimeout,
    clearTimeout,
    queueMicrotask,
    ...extra,
  };
  vm.createContext(sandbox);
  return sandbox;
}

export function runScriptInSandbox(code, sandbox, filename) {
  vm.runInContext(code, sandbox, { filename });
}

// 从浏览器脚本里抠出一个顶层函数（按花括号配对切，顺手跳过字符串和注释）
export function extractFunction(source, name) {
  const key = "function " + name + "(";
  const start = source.indexOf(key);
  if (start < 0) { throw new Error("找不到函数 " + name); }
  let braceStart = source.indexOf("{", start);
  if (braceStart < 0) { throw new Error("找不到函数体 " + name); }
  let depth = 0;
  let quote = "";
  for (let i = braceStart; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];
    if (quote) {
      if (ch === "\\") { i++; continue; }
      if (ch === quote) { quote = ""; }
      continue;
    }
    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") { i++; }
      continue;
    }
    if (ch === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      if (end < 0) { throw new Error("注释没闭合，切不出 " + name); }
      i = end + 1;
      continue;
    }
    if (ch === "\"" || ch === "'" || ch === "`") { quote = ch; continue; }
    if (ch === "{") { depth++; continue; }
    if (ch === "}") {
      depth--;
      if (depth === 0) { return source.slice(start, i + 1); }
    }
  }
  throw new Error("函数括号没配平 " + name);
}

// 抠一个简单的 var 声明（目前只给 MUTEX_SHARE_PREFIX 用）
export function extractVar(source, name) {
  const m = new RegExp("var\\s+" + name + "\\s*=\\s*[^;]+;").exec(source);
  if (!m) { throw new Error("找不到变量 " + name); }
  return m[0];
}
