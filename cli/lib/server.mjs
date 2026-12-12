/*
 * 俊达萌立绘编辑器 · CLI
 * SPDX-License-Identifier: GPL-3.0-only
 */

/**
 * 本地静态服务器。
 *
 * 为什么非要有它：编辑器的导出链路是 canvas.toDataURL()。
 * 如果直接用 file:// 打开 index.html，任何 <img> 都会把画布标记为跨域污染，
 * toDataURL 会抛 SecurityError。所以必须给页面一个 http 源。
 *
 * 只监听 127.0.0.1，只读，不写盘，不解析目录列表。
 */
import http from "node:http";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { log } from "./log.mjs";

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".psd": "application/octet-stream",
  ".mp4": "video/mp4",
  ".wasm": "application/wasm",
};

const HOST = "127.0.0.1";

/**
 * @param {string} root 仓库根目录
 * @param {{port?:number}} [opts] port=0 表示由系统分配空闲端口
 */
export async function startServer(root, opts = {}) {
  const rootResolved = path.resolve(root);

  const server = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, `http://${HOST}`);
      // 路径里带括号（android(HbuilderX)）和空格（Kotoba Akane），必须解码后逐段校验
      let rel = decodeURIComponent(url.pathname);
      if (rel.endsWith("/")) rel += "index.html";
      const abs = path.resolve(rootResolved, "." + rel);

      // 防目录穿越：解析后的绝对路径必须仍在 root 之内
      if (abs !== rootResolved && !abs.startsWith(rootResolved + path.sep)) {
        res.writeHead(403).end("forbidden");
        return;
      }

      const stat = await fsp.stat(abs).catch(() => null);
      if (!stat || !stat.isFile()) {
        res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }).end("404 " + rel);
        return;
      }

      const type = MIME[path.extname(abs).toLowerCase()] || "application/octet-stream";
      res.writeHead(200, {
        "content-type": type,
        "content-length": stat.size,
        // 不缓存：CLI 场景下改完素材要立刻生效，缓存只会制造幽灵 bug
        "cache-control": "no-store",
      });
      fs.createReadStream(abs).pipe(res);
    } catch (err) {
      log.error("静态服务器处理请求失败：" + (err && err.message));
      res.writeHead(500).end("500");
    }
  });

  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(opts.port || 0, HOST, resolve);
  });

  const { port } = server.address();
  return {
    port,
    origin: `http://${HOST}:${port}`,
    /** 编辑器页面的完整地址（目录名带括弧，必须编码） */
    editorUrl: `http://${HOST}:${port}/` + encodeURI("android(HbuilderX)/index.html"),
    async close() {
      await new Promise((r) => server.close(r));
    },
  };
}