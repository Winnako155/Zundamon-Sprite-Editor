// zse-sprite-pack.js 纯 Node 单测：
// - .zsepsd 打包对象字段齐全（format / version / sprite）
// - 校验往返：名称、画师、画布尺寸、图层图与配置保留，actorKey 重新生成
// - 非法 / 缺图层 / 图层缺图的打包文件必须被拒绝
// 浏览器侧的 DOM 绑定与下载动作不在本单测范围，用假 document 占位即可。
import test from "node:test";
import assert from "node:assert/strict";
import { createSandbox, runScriptInSandbox, readAndroid, plain } from "./zse-test-utils.mjs";

const DOT_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";

function loadPack() {
  const code = readAndroid("res/js", "zse-sprite-pack.js");
  const sandbox = createSandbox({
    window: {},
    document: {
      readyState: "complete",
      getElementById: () => null,
      addEventListener() {},
      body: { appendChild() {}, removeChild() {} },
    },
  });
  runScriptInSandbox(code, sandbox, "zse-sprite-pack.js");
  return sandbox.window.zseSpritePack;
}

function makeRecord() {
  return {
    actorKey: "custom_orig",
    name: "测试立绘",
    character: "自定义立绘",
    painter: "画师A",
    canvasWidth: 1082,
    canvasHeight: 1082,
    layers: [
      { uid: "l1", name: "头发", x: 10, y: 20, width: 100, height: 200,
        hidden: false, visible: true, img: DOT_PNG },
    ],
    config: { version: 1, groups: [{ name: "眼", multiSelect: false, items: [], closedEyes: [], mouth: false, eye: true }], closedEyes: [] },
  };
}

test("打包：format / version 与 sprite 元信息齐全", () => {
  const pack = loadPack();
  const data = pack.build(makeRecord());
  assert.equal(data.format, "zundamon-sprite-editor-sprite-pack");
  assert.equal(data.version, 1);
  assert.equal(data.kind, "custom-sprite");
  assert.equal(data.sprite.name, "测试立绘");
  assert.equal(data.sprite.painter, "画师A");
  assert.equal(data.sprite.canvasWidth, 1082);
  assert.equal(data.sprite.layers.length, 1);
});

test("校验往返：图层图与配置保留，actorKey 重新生成", () => {
  const pack = loadPack();
  const data = pack.build(makeRecord());
  const rec = pack.validate(data).record;
  assert.equal(rec.name, "测试立绘");
  assert.equal(rec.painter, "画师A");
  assert.equal(rec.canvasHeight, 1082);
  assert.equal(rec.layers[0].img, DOT_PNG);
  assert.notEqual(rec.actorKey, "custom_orig");
  assert.match(rec.actorKey, /^custom_/);
  assert.equal(rec.config.groups.length, 1);
});

test("拒绝：空对象 / 错误 format / 缺图层 / 图层缺图", () => {
  const pack = loadPack();

  assert.throws(() => pack.validate({}), /不是立绘打包文件/);
  assert.throws(() => pack.validate({ format: "other", version: 1, sprite: { layers: [] } }), /不是立绘打包文件/);
  assert.throws(() => pack.validate({ format: pack.FORMAT, version: 1, sprite: { layers: [] } }), /没有可用的图层/);

  const noImg = pack.build({ ...makeRecord(), layers: [{ name: "空层", img: "" }] });
  assert.throws(() => pack.validate(noImg), /缺少图片/);
});

test("拒绝：版本无法识别 / 版本过新", () => {
  const pack = loadPack();
  const base = plain(pack.build(makeRecord()));
  assert.throws(() => pack.validate({ ...base, version: 0 }), /版本无法识别/);
  assert.throws(() => pack.validate({ ...base, version: 999 }), /版本过新/);
});

test("打包：留存的原始 PSD 源随包内嵌并在校验后还原", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.psd = { fileName: "角色.psd", mime: "image/vnd.adobe.photoshop", bytes: 1234, base64: "QUJDREVGRw==" };
  const data = pack.build(record);
  assert.equal(data.sprite.psd.base64, "QUJDREVGRw==");
  assert.equal(data.sprite.psd.fileName, "角色.psd");
  assert.equal(data.sprite.psd.bytes, 1234);

  const rec = pack.validate(data).record;
  assert.equal(rec.psd.base64, "QUJDREVGRw==");
  assert.equal(rec.psd.bytes, 1234);
  assert.equal(rec.psd.mime, "image/vnd.adobe.photoshop");
});

test("兼容：旧包不带 psd 字段时还原为 null", () => {
  const pack = loadPack();
  const data = pack.build(makeRecord());
  assert.equal(data.sprite.psd, undefined);
  const rec = pack.validate(data).record;
  assert.equal(rec.psd, null);
});
