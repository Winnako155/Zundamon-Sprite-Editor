// zse-sprite-remote.js 纯 Node 单测（假 fetch，不真联网）：
// - 清单归一化：字段兜底、缺路径跳过、错误 format / 版本拒绝
// - getManifest 双源：Gitee 成功即不碰 GitHub；Gitee 失败回退 GitHub；两源都失败聚合报错
// - Gitee 走 contents API（base64 解码），GitHub 走 raw 文本；fetchPack 优先指定源后回退
// 浏览器侧 DOM 绑定不在本单测范围。
import test from "node:test";
import assert from "node:assert/strict";
import crypto from "node:crypto";
import { createSandbox, runScriptInSandbox, readAndroid } from "./zse-test-utils.mjs";

function sha256Hex(s) {
  return crypto.createHash("sha256").update(s, "utf8").digest("hex");
}

function loadRemote(fetchStub) {
  const code = readAndroid("res/js", "zse-sprite-remote.js");
  const sandbox = createSandbox({
    fetch: fetchStub,
    window: {},
    atob,
    btoa,
    TextDecoder,
    TextEncoder,
    Uint8Array,
    crypto,
  });
  runScriptInSandbox(code, sandbox, "zse-sprite-remote.js");
  return sandbox.window.zseSpriteRemote;
}

// 按 URL 路由造假 fetch：
// route = { status, kind: "gitee-api" | "github-raw", body }；gitee-api 把 body 编成 base64 由 json() 返回
function makeFetch(routes) {
  const calls = [];
  function fetchStub(url) {
    calls.push(url);
    const hit = routes[url];
    if (hit instanceof Error) return Promise.reject(hit);
    if (!hit) return Promise.reject(new Error("unmapped url: " + url));
    if (hit.status >= 400) {
      return Promise.resolve({ ok: false, status: hit.status });
    }
    if (hit.kind === "gitee-api") {
      // 真实 API 按 UTF-8 字节做 base64，不能直接 btoa 含中文的字符串
      const content = Buffer.from(hit.body, "utf8").toString("base64");
      return Promise.resolve({
        ok: true,
        status: 200,
        json: () => Promise.resolve({ encoding: "base64", content }),
      });
    }
    return Promise.resolve({
      ok: true,
      status: 200,
      text: () => Promise.resolve(hit.body),
    });
  }
  return { fetchStub, calls };
}

const MANIFEST_BODY = JSON.stringify({
  format: "zundamon-sprite-editor-pack-manifest",
  version: 1,
  sprites: [
    { name: "立绘A", character: "俊达萌", painter: "画师P", file: "packs/a.zsepsd" },
    { name: "缺路径", file: "" },
    { painter: "无名", file: "packs/b.zsepsd", note: "备注" },
  ],
});

const GITEE_MANIFEST = "https://gitee.com/api/v5/repos/styisme/zundamon-sprite-packs/contents/manifest.json?ref=master";
const GH_MANIFEST = "https://raw.githubusercontent.com/styisme/zundamon-sprite-packs/main/manifest.json";
const GITEE_PACK = "https://gitee.com/api/v5/repos/styisme/zundamon-sprite-packs/contents/packs/a.zsepsd?ref=master";
const GH_PACK = "https://raw.githubusercontent.com/styisme/zundamon-sprite-packs/main/packs/a.zsepsd";

test("归一化：字段兜底，缺路径条目跳过", () => {
  const remote = loadRemote(() => Promise.reject(new Error("unused")));
  const sprites = remote.normalizeManifest(JSON.parse(MANIFEST_BODY));
  assert.equal(sprites.length, 2);
  assert.equal(sprites[0].name, "立绘A");
  assert.equal(sprites[0].character, "俊达萌");
  assert.equal(sprites[0].file, "packs/a.zsepsd");
  assert.equal(sprites[1].name, "自定义立绘");
  assert.equal(sprites[1].note, "备注");
  assert.equal(sprites[1].sha256, "");
});

test("归一化：拒绝空对象 / 错误 format / 版本无法识别 / 版本过新", () => {
  const remote = loadRemote(() => Promise.reject(new Error("unused")));
  assert.throws(() => remote.normalizeManifest(null), /不是有效对象/);
  assert.throws(() => remote.normalizeManifest({ format: "other", version: 1 }), /格式无法识别/);
  assert.throws(() => remote.normalizeManifest({ format: remote.MANIFEST_FORMAT, version: 0 }), /版本无法识别/);
  assert.throws(() => remote.normalizeManifest({ format: remote.MANIFEST_FORMAT, version: 999 }), /版本过新/);
});

test("getManifest：Gitee API（base64）成功即不回退 GitHub", async () => {
  const routes = {
    [GITEE_MANIFEST]: { status: 200, kind: "gitee-api", body: MANIFEST_BODY },
  };
  const { fetchStub, calls } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  const result = await remote.getManifest();
  assert.equal(result.source.id, "gitee");
  assert.equal(result.sprites.length, 2);
  assert.equal(calls.length, 1);
  assert.equal(calls[0], GITEE_MANIFEST);
});

test("getManifest：Gitee 返回 500，自动回退 GitHub raw 成功", async () => {
  const routes = {
    [GITEE_MANIFEST]: { status: 500, kind: "gitee-api", body: "boom" },
    [GH_MANIFEST]: { status: 200, kind: "github-raw", body: MANIFEST_BODY },
  };
  const { fetchStub, calls } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  const result = await remote.getManifest();
  assert.equal(result.source.id, "github");
  assert.equal(result.sprites.length, 2);
  assert.equal(calls.length, 2);
});

test("getManifest：两源都失败，聚合报错并带上各源错误", async () => {
  const routes = {
    [GITEE_MANIFEST]: { status: 403, kind: "gitee-api", body: "denied" },
    [GH_MANIFEST]: new Error("network down"),
  };
  const { fetchStub } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  await assert.rejects(() => remote.getManifest(), /两个远程源都拉取失败/);
});

test("fetchPack：优先 Gitee API，失败再回退 GitHub raw；去掉开头斜杠", async () => {
  const packBody = JSON.stringify({ format: "zundamon-sprite-editor-sprite-pack", version: 1, sprite: { layers: [] } });
  const routes = {
    [GITEE_PACK]: { status: 502, kind: "gitee-api", body: "bad" },
    [GH_PACK]: { status: 200, kind: "github-raw", body: packBody },
  };
  const { fetchStub, calls } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  const entry = { file: "/packs/a.zsepsd" };
  const result = await remote.fetchPack(entry, "gitee");
  assert.equal(result.source.id, "github");
  assert.equal(result.pack.format, "zundamon-sprite-editor-sprite-pack");
  assert.equal(calls[1], GH_PACK);
});

test("fetchPack：清单带 sha256 且匹配则校验通过", async () => {
  const packBody = JSON.stringify({ format: "zundamon-sprite-editor-sprite-pack", version: 1, sprite: { layers: [] } });
  const routes = {
    [GH_PACK]: { status: 200, kind: "github-raw", body: packBody },
  };
  const { fetchStub, calls } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  const entry = { file: "packs/a.zsepsd", sha256: sha256Hex(packBody) };
  const result = await remote.fetchPack(entry, "github");
  assert.equal(result.pack.format, "zundamon-sprite-editor-sprite-pack");
  assert.equal(calls.length, 1);
});

test("fetchPack：sha256 不匹配直接拒绝，不回退另一源", async () => {
  const packBody = JSON.stringify({ format: "zundamon-sprite-editor-sprite-pack", version: 1, sprite: { layers: [] } });
  const routes = {
    [GH_PACK]: { status: 200, kind: "github-raw", body: packBody },
  };
  const { fetchStub, calls } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  const entry = { file: "packs/a.zsepsd", sha256: "deadbeef" };
  await assert.rejects(() => remote.fetchPack(entry, "github"), /校验值不一致/);
  assert.equal(calls.length, 1); // 内容校验失败不触发源回退
});
