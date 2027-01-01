// zse-custom-structure.js 纯 Node 单测：
// - 结构脚本的加载分发（有自定义模块就回调、没有就弹导入失败）
// - 预设码 `人物id|列表.素材` 的解析与非法格式拒绝（解析函数实际住在 scrpit.js 里）
// - ZSEMUTEX1: 互斥规则分享码的往返解析与非法输入（实际住在 decideView.js 里）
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

test("zse-custom-structure：自定义模块已加载时把图层数据交回去", () => {
  const calls = [];
  const sandbox = createSandbox({
    window: {
      zseBuildCustomStructure() { calls.push("build"); },
    },
    showDialog(title, content) { calls.push(["dialog", title, content]); },
  });
  runScriptInSandbox(
    readAndroid("res", "js", "zse-custom-structure.js"),
    sandbox,
    "zse-custom-structure.js"
  );
  assert.deepEqual(calls, ["build"]);
});

test("zse-custom-structure：自定义模块没加载时提示导入失败", () => {
  const calls = [];
  const sandbox = createSandbox({
    window: {},
    showDialog(title, content) { calls.push([title, content]); },
  });
  runScriptInSandbox(
    readAndroid("res", "js", "zse-custom-structure.js"),
    sandbox,
    "zse-custom-structure.js"
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0][0], "导入失败");
  assert.match(calls[0][1], /zse-custom-sprite\.js/);
});

function loadPresetFunctions() {
  const source = readAndroid("scrpit.js");
  const sandbox = createSandbox();
  runScriptInSandbox(
    extractFunction(source, "buildPresetCode") + "\n" + extractFunction(source, "parsePresetCode"),
    sandbox,
    "scrpit.js"
  );
  return sandbox;
}

test("预设码：人物id|列表.素材 能拼出来也能原样解析", () => {
  const { buildPresetCode, parsePresetCode } = loadPresetFunctions();
  assert.equal(
    buildPresetCode("zun2.3", [{ list: 2, item: 4 }, { list: 9, item: 1 }]),
    "zun2.3|2.4,9.1"
  );
  assert.equal(buildPresetCode("", []), "|");

  assert.deepEqual(plain(parsePresetCode("zun2.3|2.4,9.1")), {
    actorKey: "zun2.3",
    picks: [{ list: 2, item: 4 }, { list: 9, item: 1 }],
  });
});

test("预设码：空白、中文标点、冒号和只写人物都能宽容处理", () => {
  const { parsePresetCode } = loadPresetFunctions();
  assert.deepEqual(plain(parsePresetCode("  zun2.3 | 2.4，9.1  ")), {
    actorKey: "zun2.3",
    picks: [{ list: 2, item: 4 }, { list: 9, item: 1 }],
  });
  assert.deepEqual(plain(parsePresetCode("zun2.3|2:4;9:1")), {
    actorKey: "zun2.3",
    picks: [{ list: 2, item: 4 }, { list: 9, item: 1 }],
  });
  assert.deepEqual(plain(parsePresetCode("zun2.3|2.4 9.1")), {
    actorKey: "zun2.3",
    picks: [{ list: 2, item: 4 }, { list: 9, item: 1 }],
  });
  // 只写人物 id、后面不跟图层：合法但 picks 为空
  assert.deepEqual(plain(parsePresetCode("zun2.3|")), { actorKey: "zun2.3", picks: [] });
  assert.deepEqual(plain(parsePresetCode("zun2.3|   ")), { actorKey: "zun2.3", picks: [] });
  // 允许的人物 id 字符：字母、数字、点、下划线、减号
  assert.deepEqual(plain(parsePresetCode("my_actor-1.0|1.1")), {
    actorKey: "my_actor-1.0",
    picks: [{ list: 1, item: 1 }],
  });
});

test("预设码：非法格式一律返回 null", () => {
  const { parsePresetCode } = loadPresetFunctions();
  const badCodes = [
    null,
    undefined,
    "",
    "   ",
    "zun2.3",               // 没有 |
    "|1.2",                 // 没有人物 id
    "zun 2.3|1.2",          // 人物 id 里有空格
    "zun/2.3|1.2",          // 人物 id 里有斜杠
    "zun2.3|0.1",           // 列表序号从 1 开始
    "zun2.3|1.0",           // 素材序号从 1 开始
    "zun2.3|-1.2",          // 负数
    "zun2.3|1.x",           // 素材不是数字
    "zun2.3|1",             // 少了 .素材
    "zun2.3|1.2.3",         // 多了个点
    "zun2.3|1.2,abc",       // 混进非法 token
    "zun2.3|1.2,2.",        // 第二个 token 不完整
  ];
  for (const code of badCodes) {
    assert.equal(parsePresetCode(code), null, JSON.stringify(code));
  }
});

function loadShareCodeFunctions() {
  const source = readAndroid("decideView.js");
  const sandbox = createSandbox();
  runScriptInSandbox(
    extractVar(source, "MUTEX_SHARE_PREFIX") +
      "\n" +
      extractFunction(source, "buildMutexShareCode") +
      "\n" +
      extractFunction(source, "parseMutexShareCode"),
    sandbox,
    "decideView.js"
  );
  return sandbox;
}

test("ZSEMUTEX1：分享码生成后能完整解析回来（含蓝图）", () => {
  const { MUTEX_SHARE_PREFIX, buildMutexShareCode, parseMutexShareCode } = loadShareCodeFunctions();
  assert.equal(MUTEX_SHARE_PREFIX, "ZSEMUTEX1:");

  const rule = {
    source: '清空列表("B");',
    blueprint: { version: 1, nodes: [], edges: [] },
    blueprintSource: '清空列表("B"); // 蓝图',
    updatedAt: 1700000000123,
  };
  const code = buildMutexShareCode("zun2.3", rule);
  assert.ok(code.startsWith("ZSEMUTEX1:"));
  assert.equal(buildMutexShareCode("", rule), "");
  assert.equal(buildMutexShareCode("a", null), "");
  assert.equal(buildMutexShareCode("a", { source: 123 }), "");

  const parsed = parseMutexShareCode(code);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.v, 1);
  assert.equal(parsed.actorKey, "zun2.3");
  assert.equal(parsed.source, rule.source);
  assert.deepEqual(plain(parsed.blueprint), rule.blueprint);
  assert.equal(parsed.blueprintSource, rule.blueprintSource);
  assert.equal(parsed.updatedAt, rule.updatedAt);

  // 前后带空白 / 换行也能解析
  assert.equal(parseMutexShareCode("  " + code + "\n").ok, true);
});

test("ZSEMUTEX1：空规则、无蓝图和字段兜底", () => {
  const { MUTEX_SHARE_PREFIX, buildMutexShareCode, parseMutexShareCode } = loadShareCodeFunctions();

  // 空规则也是合法规则，分享码里 source 就是空字符串
  const plain = parseMutexShareCode(buildMutexShareCode("actor", { source: "", updatedAt: 0 }));
  assert.equal(plain.ok, true);
  assert.equal(plain.actorKey, "actor");
  assert.equal(plain.source, "");
  assert.equal(plain.blueprint, null);
  assert.equal(plain.blueprintSource, "");
  assert.equal(plain.updatedAt, 0);

  // 蓝图里没单独写 blueprintSource：退回规则源码
  const noBpSource = parseMutexShareCode(
    "ZSEMUTEX1:" + JSON.stringify({
      actorKey: "a",
      source: "提示(1);",
      blueprint: { nodes: [] },
      blueprintSource: 123,
    })
  );
  assert.equal(noBpSource.ok, true);
  assert.equal(noBpSource.blueprintSource, "提示(1);");

  // 数字字段是字符串时会转成数字，缺省版本号按 1 处理
  const coerced = parseMutexShareCode(
    MUTEX_SHARE_PREFIX + JSON.stringify({ actorKey: "  a  ", source: "s", updatedAt: "123", v: "2" })
  );
  assert.equal(coerced.ok, true);
  assert.equal(coerced.actorKey, "a");
  assert.equal(coerced.updatedAt, 123);
  assert.equal(coerced.v, 2);
});

test("ZSEMUTEX1：非法分享码返回 ok=false 和具体原因", () => {
  const { MUTEX_SHARE_PREFIX, parseMutexShareCode } = loadShareCodeFunctions();
  const cases = [
    [null, /开头/],
    ["", /开头/],
    ["ZSEMUTEX2:{}", /开头/],
    [MUTEX_SHARE_PREFIX, /没有内容/],
    [MUTEX_SHARE_PREFIX + "   ", /没有内容/],
    [MUTEX_SHARE_PREFIX + "{坏掉的 json", /JSON 解析失败/],
    [MUTEX_SHARE_PREFIX + "[]", /格式不对/],
    [MUTEX_SHARE_PREFIX + '"hello"', /格式不对/],
    [MUTEX_SHARE_PREFIX + "{}", /没有人物 id/],
    [MUTEX_SHARE_PREFIX + JSON.stringify({ actorKey: "   ", source: "s" }), /没有人物 id/],
    [MUTEX_SHARE_PREFIX + JSON.stringify({ actorKey: "a" }), /缺少规则文本/],
    [MUTEX_SHARE_PREFIX + JSON.stringify({ actorKey: "a", source: 123 }), /缺少规则文本/],
  ];
  for (const [input, pattern] of cases) {
    const res = parseMutexShareCode(input);
    assert.equal(res.ok, false, String(input));
    assert.match(res.error, pattern, String(input));
  }
});
