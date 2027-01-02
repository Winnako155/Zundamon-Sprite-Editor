// 闭眼元素有序列表（多选 / 旧单值兼容 / 运行时优先级与分帧）的纯 Node 单测~
import test from "node:test";
import assert from "node:assert/strict";
import {
  createSandbox,
  runScriptInSandbox,
  readAndroid,
  extractFunction,
  extractVar,
  plain,
} from "./zse-test-utils.mjs";

function loadRowListHelpers() {
  const source = readAndroid("rowList.js");
  const sandbox = createSandbox();
  const code = [
    "rowList_closedEyeKey",
    "rowList_readClosedEyes",
    "rowList_closedEyeKeys",
    "rowList_syncClosedEyeFlags",
  ].map((name) => extractFunction(source, name)).join("\n");
  runScriptInSandbox(code, sandbox, "rowList.js");
  return sandbox;
}

function loadLipEyeFunctions() {
  const rowSource = readAndroid("rowList.js");
  const lipSource = readAndroid("lipSync.js");
  const sandbox = createSandbox();
  let code = "";
  for (const name of ["rowList_isMouthId", "rowList_isEyeId"]) {
    code += extractFunction(rowSource, name) + "\n";
  }
  for (const name of [
    "lipClamp",
    "lipIsEyeList",
    "lipMatchAny",
    "lipItemText",
    "lipGetEyeLists",
    "lipGetMouthLists",
    "lipPickEyeByPattern",
    "lipPickMarkedClosedEyes",
    "lipPickMarkedClosedEye",
    "lipFindEyeSwapInList",
    "lipPickEyeByPixel",
    "lipEyePixelBusy",
    "lipFindEyeSwaps",
    "lipEyeSlotOp",
    "lipPreloadEyeOps",
    "lipEyeItemForPhase",
  ]) {
    code += extractFunction(lipSource, name) + "\n";
  }
  for (const name of ["lipEyeShutPats", "lipEyeSquintPats", "lipEyeBadPats"]) {
    code += extractVar(lipSource, name) + "\n";
  }
  code += [
    "var lipEyeFindBusy = false;",
    "var lipEyePixelCache = {};",
    "var lipEyePixelLoading = {};",
    "var lipEyePixelRepaint = 0;",
    "function lipEyePixelLoad() {}",
    "function lipLoadImage(img) { return img; }",
  ].join("\n");
  runScriptInSandbox(code, sandbox, "lipSync.js");
  return sandbox;
}

function mkItem(id, name, extra = {}) {
  return {
    id,
    name,
    img: id + ".png",
    x: 0,
    y: 0,
    width: 100,
    height: 50,
    isSelected: false,
    ...extra,
  };
}

function zun23EyeItems() {
  return [
    mkItem("Looking up", "向上看"),
    mkItem("Squinting heart eyes", "眯眼爱心"),
    mkItem("Squinting eyes", "眯眼"),
    mkItem("Half-closed eyes", "半闭眼"),
    mkItem("Gentle eyes", "温和眼"),
    mkItem("Smile", "微笑"),
  ];
}

test("闭眼有序列表：新记录按保存顺序还原并同步旧字段", () => {
  const sb = loadRowListHelpers();
  const items = [
    mkItem("a", "A"),
    mkItem("b", "B"),
    mkItem("c", "C"),
  ].map((it) => ({ ref: it.id, closedEye: false }));
  const ordered = sb.rowList_readClosedEyes(items, ["c", "a"]);
  assert.deepEqual([...ordered].map((it) => it.ref), ["c", "a"]);
  sb.rowList_syncClosedEyeFlags(items, ordered);
  assert.deepEqual(items.map((it) => it.closedEye), [true, false, true]);
  assert.deepEqual(plain(sb.rowList_closedEyeKeys(ordered)), ["c", "a"]);
});

test("闭眼有序列表：旧单值记录当成只有一项，旧多值按元素顺序", () => {
  const sb = loadRowListHelpers();
  const single = [{ ref: "a", closedEye: false }, { ref: "b", closedEye: true }];
  assert.deepEqual([...sb.rowList_readClosedEyes(single, undefined)].map((it) => it.ref), ["b"]);

  const multi = [
    { ref: "a", closedEye: true },
    { ref: "b", closedEye: false },
    { ref: "c", closedEye: true },
  ];
  assert.deepEqual([...sb.rowList_readClosedEyes(multi, undefined)].map((it) => it.ref), ["a", "c"]);
});

test("闭眼有序列表：显式空数组表示未指定，不退回旧标记；未知键和重复键会被忽略", () => {
  const sb = loadRowListHelpers();
  const items = [{ ref: "a", closedEye: true }, { ref: "b", closedEye: true }];
  assert.deepEqual([...sb.rowList_readClosedEyes(items, [])], []);
  const ordered = sb.rowList_readClosedEyes(items, ["nope", "b", "b", "a"]);
  assert.deepEqual([...ordered].map((it) => it.ref), ["b", "a"]);
});

test("闭眼有序列表：自定义 PSD 用 layerIndex 当键也能保持顺序", () => {
  const sb = loadRowListHelpers();
  const items = [
    { layerIndex: 5, closedEye: false },
    { layerIndex: 2, closedEye: true },
    { layerIndex: 9, closedEye: false },
  ];
  const ordered = sb.rowList_readClosedEyes(items, [9, "2", 5]);
  assert.deepEqual([...ordered].map((it) => it.layerIndex), [9, 2, 5]);
  assert.deepEqual(plain(sb.rowList_closedEyeKeys(ordered)), [9, 2, 5]);
  const legacy = sb.rowList_readClosedEyes(items, undefined);
  assert.deepEqual([...legacy].map((it) => it.layerIndex), [2]);
});

test("眨眼优先级：显式单闭眼元素绝对优先，不再混入名字推断的半闭帧", () => {
  const sb = loadLipEyeFunctions();
  const items = zun23EyeItems();
  items[5].closedEyeMarked = true; // 用户显式指定「微笑」当闭眼帧
  items[5].closedEyeOrder = 0;
  const list = { id: "眼睛", items, eyeMarked: true };
  sb.allRowLists = [list];

  const swap = sb.lipFindEyeSwaps()[0];
  assert.equal(swap.byMark, true);
  assert.deepEqual([...swap.frames].map((it) => it.name), ["微笑"]);
  assert.equal(swap.closed.name, "微笑");
  assert.equal(swap.half, null); // 不再把「半闭眼」推断成过渡帧

  const op = sb.lipEyeSlotOp(swap);
  assert.deepEqual([...op.frames].map((it) => it.img), ["Smile.png"]);
  for (const u of [-1, 0.05, 0.25, 0.5, 0.75, 0.99]) {
    const got = sb.lipEyeItemForPhase(op, u);
    if (u < 0) { assert.equal(got, null); }
    else { assert.equal(got.img, "Smile.png"); }
  }
});

test("眨眼优先级：多个闭眼元素按 closedEyeOrder 顺序逐段切换", () => {
  const sb = loadLipEyeFunctions();
  const items = zun23EyeItems();
  // 故意让数组顺序和播放顺序不一样，确认按 closedEyeOrder 排序~
  const half = items[3];
  const shut = items[5];
  const back = items[4];
  half.closedEyeMarked = true; half.closedEyeOrder = 0;
  shut.closedEyeMarked = true; shut.closedEyeOrder = 1;
  back.closedEyeMarked = true; back.closedEyeOrder = 2;
  const list = { id: "眼睛", items, eyeMarked: true };
  sb.allRowLists = [list];

  const swap = sb.lipFindEyeSwaps()[0];
  assert.deepEqual([...swap.frames].map((it) => it.name), ["半闭眼", "微笑", "温和眼"]);
  assert.equal(swap.closed.name, "温和眼");
  const op = sb.lipEyeSlotOp(swap);
  assert.equal(sb.lipEyeItemForPhase(op, 0.05).img, "Half-closed eyes.png");
  assert.equal(sb.lipEyeItemForPhase(op, 0.4).img, "Smile.png");
  assert.equal(sb.lipEyeItemForPhase(op, 0.9).img, "Gentle eyes.png");
  assert.equal(sb.lipEyeItemForPhase(op, -1), op.open);
});

test("眨眼优先级：缺 eyeMarked 元数据的旧结构也认元素上的显式闭眼标记", () => {
  const sb = loadLipEyeFunctions();
  const items = zun23EyeItems();
  items[5].closedEyeMarked = true; // 没有 closedEyeOrder、也没有列表 eyeMarked
  const list = { id: "表情覆盖", items };
  sb.allRowLists = [list];

  assert.equal(sb.lipGetEyeLists().length, 1);
  const swaps = sb.lipFindEyeSwaps();
  assert.equal(swaps.length, 1);
  assert.equal(swaps[0].byMark, true);
  assert.equal(swaps[0].closed.name, "微笑");
});

test("眨眼回退：没有显式指定时才按名称推断半闭 / 闭眼，节奏保持原来的 30% / 70%", () => {
  const sb = loadLipEyeFunctions();
  const items = zun23EyeItems();
  items.push(mkItem("Closed", "闭眼"));
  const list = { id: "眼睛", items, eyeMarked: true };
  sb.allRowLists = [list];

  const swap = sb.lipFindEyeSwaps()[0];
  assert.equal(swap.byMark, false);
  assert.equal(swap.closed.name, "闭眼");
  assert.equal(swap.half.name, "半闭眼");
  const op = sb.lipEyeSlotOp(swap);
  assert.equal(op.frames, null);
  assert.equal(sb.lipEyeItemForPhase(op, 0.29).img, "Half-closed eyes.png");
  assert.equal(sb.lipEyeItemForPhase(op, 0.31).img, "Closed.png");
  assert.equal(sb.lipEyeItemForPhase(op, 0.69).img, "Closed.png");
  assert.equal(sb.lipEyeItemForPhase(op, 0.71).img, "Half-closed eyes.png");

  // zun2.3 本身没有真闭眼素材，未指定时维持不眨眼（不会乱抓半闭眼当闭眼）~
  const zunList = { id: "眼睛", items: zun23EyeItems(), eyeMarked: true };
  sb.allRowLists = [zunList];
  assert.equal(sb.lipFindEyeSwaps().length, 0);
});

test("眨眼槽位：显式多帧的图片都会进入预加载列表，且指定元素和睁眼同图时不眨眼", () => {
  const sb = loadLipEyeFunctions();
  const items = zun23EyeItems();
  items[3].closedEyeMarked = true; items[3].closedEyeOrder = 0;
  items[5].closedEyeMarked = true; items[5].closedEyeOrder = 1;
  const list = { id: "眼睛", items, eyeMarked: true };
  sb.allRowLists = [list];

  const swap = sb.lipFindEyeSwaps()[0];
  const op = sb.lipEyeSlotOp(swap);
  const jobs = sb.lipPreloadEyeOps([op], []);
  assert.ok(jobs.includes("Half-closed eyes.png"));
  assert.ok(jobs.includes("Smile.png"));

  // 当前勾选的睁眼正好是唯一指定的闭眼元素：没有可换的，直接不眨~
  const sameItems = zun23EyeItems();
  sameItems[5].isSelected = true;
  sameItems[5].closedEyeMarked = true;
  const sameList = { id: "眼睛", items: sameItems, eyeMarked: true };
  sb.allRowLists = [sameList];
  assert.equal(sb.lipFindEyeSwaps().length, 0);
});
