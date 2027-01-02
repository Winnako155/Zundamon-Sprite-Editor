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

function loadPack(extraWindow = {}) {
  const code = readAndroid("res/js", "zse-sprite-pack.js");
  const sandbox = createSandbox({
    window: { ...extraWindow },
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

// 可注入互斥引擎 / 存储 / 自定义模块的加载器，覆盖校验与登记链路
function loadPackWithWin(winExtra, globalExtra) {
  const window = Object.assign(
    { zseMutexEngine: null, zseMutexStore: null, zseCustomSprite: null },
    winExtra
  );
  const sandbox = createSandbox({
    window,
    document: {
      readyState: "complete",
      getElementById: () => null,
      addEventListener() {},
      body: { appendChild() {}, removeChild() {} },
    },
    ...globalExtra,
  });
  runScriptInSandbox(readAndroid("res/js", "zse-sprite-pack.js"), sandbox, "zse-sprite-pack.js");
  return { pack: sandbox.window.zseSpritePack, window };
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

test("版权：不内嵌画师原始 PSD，记录里带 psd 也不会进包", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.psd = { fileName: "角色.psd", mime: "image/vnd.adobe.photoshop", bytes: 1234, base64: "QUJDREVGRw==" };
  const data = pack.build(record);
  assert.equal(data.sprite.psd, undefined);

  const rec = pack.validate(data).record;
  assert.equal(rec.psd, undefined);
});

test("兼容：旧包里残留的 psd 字段在校验时被丢弃，不回写记录", () => {
  const pack = loadPack();
  const data = pack.build(makeRecord());
  data.sprite.psd = { fileName: "旧包.psd", mime: "image/vnd.adobe.photoshop", bytes: 1, base64: "QUJD" };
  const rec = pack.validate(data).record;
  assert.equal(rec.psd, undefined);
});

function makeLip() {
  return {
    version: 1,
    mouthSet: "zun1.1",
    frames: [
      { id: "Mufu", name: "姆呼", x: 465, y: 479, w: 66, h: 18, img: DOT_PNG },
      { id: "Hoa-", name: "呼啊—", x: 465, y: 463, w: 63, h: 53, img: DOT_PNG },
    ],
    map: { a: ["Hoa-"], i: ["Uhee"], u: ["O"], e: ["Hoa"], o: ["Hou"], closed: ["N", "Nn-"] },
  };
}

test("打包：UST 嘴集帧与元音映射随包内嵌并在校验后还原", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.lip = makeLip();
  const data = pack.build(record);
  assert.equal(data.sprite.lip.frames.length, 2);
  assert.equal(data.sprite.lip.frames[1].id, "Hoa-");
  assert.deepEqual(data.sprite.lip.map.a, ["Hoa-"]);

  const rec = pack.validate(data).record;
  assert.equal(rec.lip.frames.length, 2);
  assert.equal(rec.lip.frames[0].name, "姆呼");
  assert.equal(rec.lip.frames[0].w, 66);
  assert.equal(rec.lip.frames[0].img, DOT_PNG);
  assert.deepEqual(rec.lip.map.closed, ["N", "Nn-"]);
  assert.equal(rec.lip.mouthSet, "zun1.1");
});

test("兼容：旧包不带 lip 字段时还原为空", () => {
  const pack = loadPack();
  const data = pack.build(makeRecord());
  assert.equal(data.sprite.lip, undefined);
  const rec = pack.validate(data).record;
  assert.equal(rec.lip, undefined);
});

test("打包：嘴集帧图层的 lipId 随包往返保留（供往返去重，避免重复追加嘴帧）", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.layers[0].lipId = "Mufu";
  const data = pack.build(record);
  assert.equal(data.sprite.layers[0].lipId, "Mufu");
  const rec = pack.validate(data).record;
  assert.equal(rec.layers[0].lipId, "Mufu");
});

test("归一化：缺图帧被丢弃，帧与映射都为空时不保留 lip 字段", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.lip = {
    frames: [{ id: "bad", name: "坏帧", img: "short" }, { id: "ok", img: DOT_PNG }],
    map: {},
  };
  const data = pack.build(record);
  assert.equal(data.sprite.lip.frames.length, 1);
  const rec = pack.validate(data).record;
  assert.equal(rec.lip.frames.length, 1);
  assert.equal(rec.lip.map, undefined);

  const empty = makeRecord();
  empty.lip = { frames: [], map: {} };
  const dataEmpty = pack.build(empty);
  assert.equal(dataEmpty.sprite.lip, undefined);
  assert.equal(pack.validate(dataEmpty).record.lip, undefined);
});

test("往返：角色名 character 随包保留", () => {
  const pack = loadPack();
  const record = { ...makeRecord(), character: "测试角色" };
  const rec = pack.validate(pack.build(record)).record;
  assert.equal(rec.character, "测试角色");
});

test("往返：旧版扁平记录字段（_idx / blendMode / opacity / _flip）不丢", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.config = null;
  record.layers = [{
    name: "旧图层", x: 1, y: 2, width: 3, height: 4, img: DOT_PNG,
    _idx: 5, blendMode: "multiply", opacity: 0.5, _flip: true,
  }];
  const data = pack.build(record);
  assert.equal(data.sprite.layers[0]._idx, 5);
  assert.equal(data.sprite.layers[0].blendMode, "multiply");
  assert.equal(data.sprite.layers[0].opacity, 0.5);
  assert.equal(data.sprite.layers[0]._flip, true);
  const rec = pack.validate(data).record;
  assert.equal(rec.layers[0]._idx, 5);
  assert.equal(rec.layers[0].blendMode, "multiply");
  assert.equal(rec.layers[0].opacity, 0.5);
  assert.equal(rec.layers[0]._flip, true);
  assert.equal(rec.config, null);
});

test("校验：缺图图层被过滤后，配置里的 layerIndex 跟着重排", () => {
  const pack = loadPack();
  const record = makeRecord();
  record.layers = [
    { uid: "bad", name: "缺图", img: "short" },
    { uid: "l1", name: "图层一", img: DOT_PNG },
    { uid: "l2", name: "图层二", img: DOT_PNG },
  ];
  record.config = {
    version: 1,
    groups: [{ name: "眼", items: [{ layerIndex: 1 }, { layerIndex: 2 }], closedEyes: ["2"] }],
    closedEyes: ["1", "2"],
  };
  const rec = pack.validate(pack.build(record)).record;
  assert.equal(rec.layers.length, 2);
  assert.equal(rec.layers[0].name, "图层一");
  const cfg = plain(rec.config);
  assert.deepEqual(cfg.groups[0].items.map((it) => it.layerIndex), [0, 1]);
  assert.deepEqual(cfg.groups[0].closedEyes, [1]);
  assert.deepEqual(cfg.closedEyes, [0, 1]);
});

test("校验：互斥规则形状不对或引擎校验不通过时拒绝导入", () => {
  const pack = loadPack();
  const badShape = plain(pack.build(makeRecord()));
  badShape.sprite.mutex = { source: 123 };
  assert.throws(() => pack.validate(badShape), /互斥规则校验没通过/);

  const checked = loadPack({
    zseMutexEngine: { check: () => ({ ok: false, errors: ["bad"] }) },
  });
  const badCode = plain(checked.build(makeRecord()));
  badCode.sprite.mutex = { source: "return 1;" };
  assert.throws(() => checked.validate(badCode), /互斥规则校验没通过/);

  const okPack = loadPack({
    zseMutexEngine: { check: () => ({ ok: true, errors: [] }) },
  });
  const good = plain(okPack.build(makeRecord()));
  good.sprite.mutex = { source: "return 1;" };
  const rec = okPack.validate(good).record;
  assert.equal(rec.mutex.source, "return 1;");
});

test("打包：sourceKey 随包往返保留（供来源标识按稳定值命中）", () => {
  const pack = loadPack();
  const rec0 = makeRecord();
  rec0.sourceKey = "custom_source_a";
  const data = pack.build(rec0);
  assert.equal(data.sprite.sourceKey, "custom_source_a");
  const rec = pack.validate(data).record;
  assert.equal(rec.sourceKey, "custom_source_a");
});

test("打包：记录缺嘴帧时从当前嘴巴分组收集帧位图", () => {
  const pack = loadPack();
  const rec = makeRecord();
  rec.layers = [{ uid: "m1", name: "姆呼", lipId: "Mufu", x: 465, y: 479, width: 66, height: 18, img: DOT_PNG }];
  rec.config.groups = [{ name: "嘴巴", multiSelect: false, mouth: true, items: [{ layerIndex: 0, name: "姆呼", lipId: "Mufu" }] }];
  delete rec.lip;
  const data = pack.build(rec);
  assert.equal(data.sprite.lip.frames.length, 1);
  assert.equal(data.sprite.lip.frames[0].id, "Mufu");
  assert.equal(data.sprite.lip.frames[0].img, DOT_PNG);
});

test("互斥：引擎在线时非法规则在校验阶段被拒绝", () => {
  const { pack } = loadPackWithWin({
    zseMutexEngine: { check: () => ({ ok: false, errors: ["语法错误"] }) },
  });
  const data = pack.build(makeRecord());
  data.sprite.mutex = { source: "bad rule" };
  assert.throws(() => pack.validate(data), /互斥规则/);
});

test("互斥：引擎在线且规则合法时放行并原样带回", () => {
  const { pack } = loadPackWithWin({
    zseMutexEngine: { check: () => ({ ok: true }) },
  });
  const data = pack.build(makeRecord());
  data.sprite.mutex = { source: '提示(1);' };
  const rec = pack.validate(data).record;
  assert.equal(rec.mutex.source, '提示(1);');
});

test("导入：无确认弹窗环境直接登记，规则写回本机存储", () => {
  const saved = [];
  const { pack } = loadPackWithWin({
    zseCustomSprite: { commitNew(rec) { saved.push(rec.actorKey); } },
    zseMutexStore: { saveRule(key, source, opts, cb) { saved.push([key, source]); cb && cb(); } },
  });
  const rec = makeRecord();
  rec.mutex = { source: '提示(1);' };
  return Promise.resolve(pack.importRecord(rec)).then((r) => {
    assert.equal(r.actorKey, rec.actorKey);
    assert.ok(saved.some((x) => Array.isArray(x) && x[1] === '提示(1);'));
  });
});

test("导入：带规则时弹确认，取消则不登记", () => {
  let committed = false;
  const { pack } = loadPackWithWin(
    {
      zseCustomSprite: { commitNew() { committed = true; } },
      zseMutexStore: { saveRule() {} },
    },
    {
      showConfirmView(title, content, onOk, onCancel) { onCancel(); },
    }
  );
  const rec = makeRecord();
  rec.mutex = { source: '提示(1);' };
  return Promise.resolve(pack.importRecord(rec)).then(
    () => assert.fail("取消时应当拒绝登记"),
    (e) => {
      assert.match(e.message, /已取消/);
      assert.equal(committed, false);
    }
  );
});
