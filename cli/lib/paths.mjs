/*
 * 俊达萌立绘编辑器 · CLI
 * Copyright (C) 2026  Zundamon Sprite Editor CLI contributors
 *
 * 本程序是自由软件：你可以依据 GNU 通用公共许可证（GPL）第 3 版
 * 或（由你选择）任何更新版本重新发布和/或修改它。
 * 本程序按“希望它有用”的原则发布，但不提供任何担保。
 * 详见仓库根目录的 LICENSE 文件。
 *
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * 目录定位：CLI 永远放在仓库的 `cli/` 下，编辑器本体在 `android(HbuilderX)/`。
 * 不写死绝对路径，方便把仓库放到任何位置、也方便用 --root 指向别的检出。
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const CLI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/** 编辑器主目录名（HBuilderX 5+ App 工程） */
export const EDITOR_DIRNAME = "android(HbuilderX)";

/**
 * 解析仓库根目录并校验关键文件。
 * @param {string} [explicit] --root 传入的路径，优先级最高
 * @returns {{root:string, editorDir:string, entry:string, resDir:string, jsDir:string}}
 */
export function resolvePaths(explicit) {
  const candidates = [];
  if (explicit) candidates.push(path.resolve(explicit));
  if (process.env.ZSE_ROOT) candidates.push(path.resolve(process.env.ZSE_ROOT));
  candidates.push(path.resolve(CLI_DIR, ".."));

  for (const root of candidates) {
    const editorDir = path.join(root, EDITOR_DIRNAME);
    const entry = path.join(editorDir, "index.html");
    if (fs.existsSync(entry)) {
      return {
        root,
        editorDir,
        entry,
        resDir: path.join(editorDir, "res"),
        jsDir: path.join(editorDir, "res", "js"),
      };
    }
  }

  throw new Error(
    `找不到编辑器入口 index.html。\n` +
      `已尝试：\n${candidates.map((c) => "  - " + path.join(c, EDITOR_DIRNAME, "index.html")).join("\n")}\n` +
      `如果仓库结构变了，请用 --root <仓库路径> 指定。`
  );
}

/** 本 CLI 的版本号（读 package.json，避免两处不一致） */
export function cliVersion() {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(CLI_DIR, "package.json"), "utf8"));
    return pkg.version || "0.0.0";
  } catch {
    return "0.0.0";
  }
}