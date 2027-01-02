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
  const inits = [];
  function fetchStub(url, init) {
    calls.push(url);
    inits.push(init || {});
    const hit = routes[url];
    if (hit instanceof Error) return Promise.reject(hit);
    if (!hit) return Promise.reject(new Error("unmapped url: " + url));
    const status = hit.status || 200;
    if (status >= 400) {
      return Promise.resolve({ ok: false, status: status });
    }
    if (hit.kind === "gitee-api") {
      // 真实 API 按 UTF-8 字节做 base64，不能直接 btoa 含中文的字符串
      const content = Buffer.from(hit.body, "utf8").toString("base64");
      return Promise.resolve({
        ok: true,
        status: status,
        json: () => Promise.resolve({ encoding: "base64", content }),
      });
    }
    return Promise.resolve({
      ok: true,
      status: status,
      body: { cancel() {} },
      text: () => Promise.resolve(hit.body),
    });
  }
  return { fetchStub, calls, inits };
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

test("归一化：清单里的 preview / thumb / cover 字段保留为预览地址", () => {
  const remote = loadRemote(() => Promise.reject(new Error("unused")));
  const sprites = remote.normalizeManifest({
    format: remote.MANIFEST_FORMAT,
    version: 1,
    sprites: [
      { file: "packs/a.zsepsd", preview: "previews/a.webp" },
      { file: "packs/b.zsepsd", thumb: "https://example.com/b.png" },
      { file: "packs/c.zsepsd", cover: "previews/c.png" },
      { file: "packs/d.zsepsd" },
    ],
  });
  assert.equal(sprites[0].preview, "previews/a.webp");
  assert.equal(sprites[1].preview, "https://example.com/b.png");
  assert.equal(sprites[2].preview, "previews/c.png");
  assert.equal(sprites[3].preview, "");
});

test("resolvePreviewUrl：相对路径按源的 raw 地址拼，完整 URL / data URL 原样返回", () => {
  const remote = loadRemote(() => Promise.reject(new Error("unused")));
  assert.equal(
    remote.resolvePreviewUrl({ preview: "previews/a.webp" }, "gitee"),
    "https://gitee.com/styisme/zundamon-sprite-packs/raw/master/previews/a.webp"
  );
  assert.equal(
    remote.resolvePreviewUrl({ preview: "./previews/a.webp" }, "github"),
    "https://raw.githubusercontent.com/styisme/zundamon-sprite-packs/main/previews/a.webp"
  );
  assert.equal(remote.resolvePreviewUrl({ preview: "https://example.com/a.png" }, "gitee"), "https://example.com/a.png");
  assert.equal(remote.resolvePreviewUrl({ preview: "data:image/png;base64,AAAA" }, "gitee"), "data:image/png;base64,AAAA");
  assert.equal(remote.resolvePreviewUrl({}, "gitee"), "");
});

test("fetchPreview：清单带预览字段时直接用，不发任何网络请求", async () => {
  const { fetchStub, calls } = makeFetch({});
  const remote = loadRemote(fetchStub);
  const result = await remote.fetchPreview({ preview: "previews/a.webp" }, "gitee");
  assert.equal(result.url, "https://gitee.com/styisme/zundamon-sprite-packs/raw/master/previews/a.webp");
  assert.equal(calls.length, 0);
});

test("fetchPreview：清单没预览字段时按 Range 从包开头取一张可见图层图，不整包下载", async () => {
  const imgA = "data:image/png;base64,AAAA";
  const imgB = "data:image/png;base64,BBBB";
  const partial = JSON.stringify({
    format: "zundamon-sprite-editor-sprite-pack",
    version: 1,
    sprite: {
      layers: [
        { width: 10, height: 10, hidden: true, visible: false, img: imgA },
        { width: 20, height: 30, hidden: false, visible: true, img: imgB },
      ],
    },
  });
  const routes = {
    [GH_PACK]: { status: 206, kind: "github-raw", body: partial },
  };
  const { fetchStub, calls, inits } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  const result = await remote.fetchPreview({ file: "packs/a.zsepsd" }, "github");
  assert.equal(result.url, imgB);
  assert.equal(calls.length, 1);
  assert.match(inits[0].headers.Range, /^bytes=0-\d+$/);
});

test("fetchPreview：分片里没完整图层时扩大 Range，支持分段读取", async () => {
  const img = "data:image/png;base64,CCCC";
  const full = JSON.stringify({
    format: "zundamon-sprite-editor-sprite-pack",
    version: 1,
    sprite: { layers: [{ width: 8, height: 8, hidden: false, visible: true, img }] },
  });
  const calls = [];
  function fetchStub(url, init) {
    calls.push(init.headers.Range);
    const body = calls.length === 1 ? full.slice(0, 20) : full;
    return Promise.resolve({ ok: true, status: 206, body: { cancel() {} }, text: () => Promise.resolve(body) });
  }
  const remote = loadRemote(fetchStub);
  const result = await remote.fetchPreview({ file: "packs/a.zsepsd" }, "github");
  assert.equal(result.url, img);
  assert.equal(calls.length, 2);
  assert.equal(calls[1], "bytes=0-131071");
});

test("fetchPreview：远程源不支持 Range（返回 200）时中止并回退占位，不拉整包", async () => {
  const full = JSON.stringify({
    format: "zundamon-sprite-editor-sprite-pack",
    version: 1,
    sprite: { layers: [{ width: 8, height: 8, img: "data:image/png;base64,DDDD" }] },
  });
  const routes = {
    [GH_PACK]: { status: 200, kind: "github-raw", body: full },
  };
  const { fetchStub } = makeFetch(routes);
  const remote = loadRemote(fetchStub);
  await assert.rejects(() => remote.fetchPreview({ file: "packs/a.zsepsd" }, "github"), /远程预览图获取失败/);
});

test("extractPreviewFromPartial：包里自带 preview 字段时优先用它", () => {
  const remote = loadRemote(() => Promise.reject(new Error("unused")));
  const text = '{"preview":"data:image/png;base64,PP","sprite":{"layers":[{"img":"data:image/png;base64,LL","width":1,"height":1}]}}';
  assert.equal(remote.extractPreviewFromPartial(text), "data:image/png;base64,PP");
});
