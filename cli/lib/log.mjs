/*
 * 俊达萌立绘编辑器 · CLI
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * 极简日志层。
 * 约定：给人看的信息走 stderr，机器可读的 JSON 走 stdout，
 * 这样 `zse render --json | jq` 不会被彩色日志污染。
 */
const supportsColor =
  process.stderr.isTTY && !process.env.NO_COLOR && process.env.TERM !== "dumb";

const wrap = (code) => (s) => (supportsColor ? `\u001b[${code}m${s}\u001b[0m` : String(s));

export const color = {
  dim: wrap("2"),
  red: wrap("31"),
  green: wrap("32"),
  yellow: wrap("33"),
  blue: wrap("36"),
  bold: wrap("1"),
};

const state = { quiet: false };

export function setQuiet(v) {
  state.quiet = !!v;
}

export const log = {
  info(msg) {
    if (!state.quiet) process.stderr.write(`${msg}\n`);
  },
  step(msg) {
    if (!state.quiet) process.stderr.write(`${color.dim("·")} ${msg}\n`);
  },
  ok(msg) {
    if (!state.quiet) process.stderr.write(`${color.green("✓")} ${msg}\n`);
  },
  warn(msg) {
    process.stderr.write(`${color.yellow("!")} ${msg}\n`);
  },
  error(msg) {
    process.stderr.write(`${color.red("✗")} ${msg}\n`);
  },
  plain(msg) {
    if (!state.quiet) process.stderr.write(`${msg}\n`);
  },
};

/** stdout 输出：结果类内容（表格、JSON、路径）。不做 quiet 过滤，因为这就是结果本身 */
export function out(text) {
  process.stdout.write(String(text) + "\n");
}

/** stdout 输出：JSON 或结果路径，永远不带装饰 */
export function emit(text) {
  process.stdout.write(String(text) + "\n");
}

/** 计时器：返回一个停止函数，读到秒数 */
export function timer() {
  const t0 = process.hrtime.bigint();
  return () => Number(process.hrtime.bigint() - t0) / 1e9;
}

/** 把秒数格式化成 1.23s / 2m01s */
export function fmtDuration(sec) {
  if (sec < 60) return sec.toFixed(2) + "s";
  const m = Math.floor(sec / 60);
  const s = Math.round(sec - m * 60);
  return `${m}m${String(s).padStart(2, "0")}s`;
}