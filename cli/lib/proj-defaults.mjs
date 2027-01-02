/*
 * 俊达萌立绘编辑器 · CLI：项目（.zseproj）里的导出设置怎么落到 anim 任务上
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 评审里点出来的是「用了 --project，导出却被 CLI 的默认值盖掉」：
 * 那时 animJob 不论项目写了什么，都固定传 width:480 / fps:30 / bg:#0000FF，
 * 与 README 说的「导出设置全按项目来」对不上。这里把「任务字段优先、缺了就取项目、
 * 都没有才用内建默认」这条规则收成一处，命令行和测试共用同一份实现。
 *
 * 返回的是「还没校验过的原始字符串」，具体的数值校验仍由调用方按各自的错误文案做，
 * 免得把 CLI 的参数报错格式搬到 lib 里。
 */
const builtin = {
  width: 480,
  fps: 30,
  bg: "#0000FF",
  format: "gif",
  encoder: "auto",
};

const pick = (v) => (v === undefined || v === null || v === "" ? null : v);

/** 项目里 export.kind 的取值：gif / mp4 / manual（手动录屏，桌面端会回落到 mp4） */
function formatFromKind(kind) {
  const k = String(kind || "").toLowerCase();
  if (k === "mp4" || k === "manual") return "mp4";
  if (k === "gif") return "gif";
  return null;
}

/**
 * 解析一次 anim 任务的导出设置。
 * @param {object|null} project 项目数据（可能没有 export 段）
 * @param {object} job 任务字段（命令行参数或 batch 里的一项）
 * @returns {{width:string|number, fps:string|number, bg:string, format:string, encoder:string,
 *            fromProject:{width:boolean,fps:boolean,bg:boolean,format:boolean,encoder:boolean}}}
 */
export function exportDefaults(project, job = {}) {
  const ex = (project && project.export) || {};
  const kind = String(ex.kind || "").toLowerCase();
  const fromProject = { width: false, fps: false, bg: false, format: false, encoder: false };

  let width = pick(job.width);
  if (width === null) {
    width = builtin.width;
    if (pick(ex.size) !== null) { width = ex.size; fromProject.width = true; }
  }

  let fps = pick(job.fps);
  if (fps === null) {
    fps = builtin.fps;
    if (pick(ex.fps) !== null) { fps = ex.fps; fromProject.fps = true; }
  }

  let bg = pick(job.bg);
  if (bg === null) {
    bg = builtin.bg;
    if (pick(ex.bg) !== null) { bg = String(ex.bg); fromProject.bg = true; }
  }

  let format = pick(job.format);
  if (format === null) {
    format = formatFromKind(kind) || builtin.format;
    fromProject.format = !!formatFromKind(kind);
  }

  let encoder = pick(job.encoder);
  if (encoder === null) {
    // 手动录屏只有实时录制这一条路；其余按项目里选的编码方式走
    if (kind === "manual") { encoder = "record"; fromProject.encoder = true; }
    else if (pick(ex.mp4Mode) !== null) { encoder = ex.mp4Mode; fromProject.encoder = true; }
    else { encoder = builtin.encoder; }
  }

  return { width, fps, bg, format: String(format).toLowerCase(), encoder: String(encoder).toLowerCase(), fromProject };
}
