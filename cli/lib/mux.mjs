/*
 * 俊达萌立绘编辑器 · CLI
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * 用系统 ffmpeg 给离线编码出的 MP4 补音轨。
 *
 * 为什么不直接在页面里编 AAC：Chromium 系内核（含部分 WebView、上游构建）
 * 去掉了 AAC 编码器，页面只能出画面。视频既然已经是 H.264，就不该重新编码——
 * 直接 -c:v copy 把音频封进去，几十毫秒的事，不会掉画质也不会变慢。
 *
 * 只在需要时（页面编不了音轨）才调用，没有 ffmpeg 时由调用方决定怎么兜。
 */
import { spawn, spawnSync } from "node:child_process";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";

let cached = null;

/** 系统里有没有 ffmpeg（结果缓存，一次进程只查一次） */
export function hasFfmpeg() {
  if (cached !== null) return cached;
  try {
    const r = spawnSync("ffmpeg", ["-version"], { stdio: "ignore" });
    cached = r.status === 0;
  } catch {
    cached = false;
  }
  return cached;
}

/** 只用 ffprobe 读时长（秒，读不到返回 0） */
function probeDuration(file) {
  try {
    const r = spawnSync(
      "ffprobe",
      ["-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", file],
      { encoding: "utf8" }
    );
    if (r.status !== 0) return 0;
    const v = Number(String(r.stdout || "").trim());
    return Number.isFinite(v) && v > 0 ? v : 0;
  } catch {
    return 0;
  }
}

/** 跑一个 ffmpeg 命令，返回 {ok, stderr} */
function runFfmpeg(args) {
  return new Promise((resolve) => {
    const child = spawn("ffmpeg", args, { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    child.stderr.on("data", (b) => {
      err += b.toString();
      if (err.length > 8000) err = err.slice(-8000);
    });
    child.on("error", (e) => resolve({ ok: false, stderr: String(e.message || e) }));
    child.on("close", (code) => resolve({ ok: code === 0, stderr: err }));
  });
}

/**
 * 把音轨封进已有的 MP4（视频流直接复制，不重新编码）。
 *
 * @param {object} opt
 * @param {Buffer} opt.video 页面产出的无声 MP4
 * @param {string} opt.audioPath 原始音频文件
 * @param {string} opt.outPath 输出 MP4
 * @param {string} [opt.audioBitrate="128k"]
 * @param {number} [opt.audioDurationHint] 音轨理论上不该超过视频长度，用于日志
 */
export async function muxMp4WithAudio(opt) {
  const { video, audioPath, outPath, audioBitrate = "128k" } = opt;
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "zse-mux-"));
  const videoPath = path.join(dir, "video.mp4");
  try {
    await fsp.writeFile(videoPath, video);
    // 音轨长度不一定等于视频长度：-shortest 配 -c:v copy 时，画面会在音频结束处被切，
    // 最后一个 GOP 里已经编码好的帧会被整段丢掉（口型最后一下常被吃掉）。
    // 所以改成把输出时长钉成视频自身的长度：音频不够就补静音，长了就截音轨，画面帧一个不少。
    const videoDur = probeDuration(videoPath);
    const args = [
      "-y",
      "-v", "error",
      "-i", videoPath,
      "-i", audioPath,
      "-map", "0:v:0",
      "-map", "1:a:0",
      "-c:v", "copy",
      "-c:a", "aac",
      "-b:a", audioBitrate,
    ];
    if (videoDur > 0) {
      args.push("-t", videoDur.toFixed(3));
    } else {
      // 探不到视频时长时退回老行为，至少不会产出一个比画面更长的文件
      args.push("-shortest");
    }
    args.push(
      // faststart：moov 提到文件头，手机相册 / <video> 边下边播都不用等整个文件
      "-movflags", "+faststart",
      outPath
    );
    const res = await runFfmpeg(args);
    if (!res.ok) {
      const e = new Error("ffmpeg 封装音轨失败：" + (res.stderr.trim().split("\n").pop() || "未知错误"));
      e.code = "FFMPEG_MUX_FAILED";
      throw e;
    }
    const stat = await fsp.stat(outPath);
    return { bytes: stat.size, outPath };
  } finally {
    await fsp.rm(dir, { recursive: true, force: true });
  }
}

/** 只查 ffmpeg 版本，给 doctor 用 */
export function ffmpegVersion() {
  try {
    const r = spawnSync("ffmpeg", ["-version"], { encoding: "utf8" });
    if (r.status !== 0) return "";
    return (r.stdout || "").split("\n")[0].trim();
  } catch {
    return "";
  }
}
