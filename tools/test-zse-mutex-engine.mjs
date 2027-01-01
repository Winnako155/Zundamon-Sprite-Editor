// zse-mutex-engine.js 纯 Node 单测：语法检查、编译执行、宿主回调、空规则语义
import test from "node:test";
import assert from "node:assert/strict";
import { createSandbox, runScriptInSandbox, readAndroid, quietConsole } from "./zse-test-utils.mjs";

function loadEngine(extra) {
  const sandbox = createSandbox({ console: quietConsole, ...(extra || {}) });
  runScriptInSandbox(
    readAndroid("res", "js", "zse-mutex-engine.js"),
    sandbox,
    "zse-mutex-engine.js"
  );
  return { sandbox, engine: sandbox.zseMutexEngine, runtime: sandbox.zseMutexRuntime };
}

// 伪造一个「点选了某个分组的某个素材」的点击项
function clicked(listId, itemId) {
  return {
    id: itemId || "item",
    addTarget: { id: listId, theTitle: { innerText: listId } },
  };
}

function makeHost(state) {
  const calls = { cleared: [], selected: [], visibility: [], tips: [] };
  const host = {
    getSelectedItem(title) {
      return state.listSelected && state.listSelected[title] ? state.listSelected[title] : null;
    },
    getItemState(id) {
      return !!(state.items && state.items[id]);
    },
    clearList(id) {
      calls.cleared.push(id);
      if (state.listSelected) { delete state.listSelected[id]; }
    },
    changeListVisibility(id, cause, show) {
      calls.visibility.push([id, cause, show]);
    },
    selectItem(id, selected) {
      calls.selected.push([id, selected]);
    },
    tip(msg, dur, color) {
      calls.tips.push([msg, dur, color]);
    },
    getLists() {
      return state.lists || [];
    },
  };
  return { host, calls };
}

test("check：合法源码（函数体 / 整段函数 / 箭头函数）都能通过语法检查", () => {
  const { engine } = loadEngine();
  const body = engine.check('清空列表("白目");');
  assert.equal(body.ok, true);
  assert.equal(body.style, "body");
  assert.equal(body.errors.length, 0);

  const fn = engine.check('function(clickItem){ if (clickItem && clickItem.isSelected) { 清空列表("A"); } }');
  assert.equal(fn.ok, true);
  assert.equal(fn.style, "function");

  const arrow = engine.check('(clickItem) => { 提示("hi"); }');
  assert.equal(arrow.ok, true);
  assert.equal(arrow.style, "function");

  const arrow2 = engine.check('clickItem => { 清空列表("A"); }');
  assert.equal(arrow2.ok, true);
  assert.equal(arrow2.style, "function");

  // 空规则 / 只有注释也算合法（空规则是一种「明确关闭互斥」的写法）
  assert.equal(engine.check("").ok, true);
  assert.equal(engine.check("  \n\t ").ok, true);
  assert.equal(engine.check("// 只有注释\n/* 块注释 */").ok, true);
});

test("check：词法错误、语法错误、超长源码都会被拦下", () => {
  const { engine } = loadEngine();

  const cases = [
    ['清空列表("白目";', /左括号|没有闭合/],
    ['清空列表("白目"));', /多了一个右括号/],
    ['清空列表("白目);', /字符串没有闭合/],
    ["/* 没写完的注释", /块注释没有闭合/],
    ['清空列表("x"];', /括号不匹配/],
    ["if () { }", /^语法错误：/],
  ];
  for (const [source, pattern] of cases) {
    const res = engine.check(source);
    assert.equal(res.ok, false, source);
    assert.ok(res.errors.length >= 1, source);
    assert.match(res.errors[0].message, pattern, source + " => " + res.errors[0].message);
  }

  // 太长直接拒绝，别让语法检查把界面卡住
  const longSource = "提示(1);" + " ".repeat(engine.MAX_SOURCE_LENGTH);
  const longRes = engine.check(longSource);
  assert.equal(longRes.ok, false);
  assert.match(longRes.errors[0].message, /规则太长了/);

  // compile 失败时不给出 build
  const bad = engine.compile('清空列表("A";');
  assert.equal(bad.ok, false);
  assert.equal(typeof bad.build, "undefined");
  assert.ok(bad.errors.length >= 1);
});

test("normalizeSource / detectStyle：行尾归一和规则形态判断", () => {
  const { engine } = loadEngine();
  assert.equal(engine.normalizeSource("a\r\nb\rc\n"), "a\nb\nc\n");
  assert.equal(engine.normalizeSource(null), "");
  assert.equal(engine.detectStyle("  // 注释\nfunction(clickItem){}"), "function");
  assert.equal(engine.detectStyle("  /* 注释 */\n清空列表(\"A\");"), "body");
});

test("执行：中文辅助函数能完成选中 / 取消 / 互斥清空 / 显隐 / 提示", () => {
  const { engine } = loadEngine();
  const state = {
    listSelected: { "眼睛": { id: "眼1" } },
    items: { EnableExtra: true },
    lists: [{ id: "眼睛" }, { id: "白目" }],
  };
  const { host, calls } = makeHost(state);
  const rule = `
if (当前列表() === "眼睛" && 列表中已选("眼睛")) {
    清空列表("白目");
    清空列表("基本眼组");
}
if (已选中("EnableExtra")) {
    显示列表("额外装饰", "选中启用");
} else {
    隐藏列表("额外装饰", "选中启用");
}
选中项("EnableExtra", false);
提示("好了", 1000, "#fff");
`;
  const hook = engine.createHook(rule, host);
  assert.equal(typeof hook, "function");
  hook(clicked("眼睛", "眼1"));
  assert.deepEqual(calls.cleared, ["白目", "基本眼组"]);
  assert.deepEqual(calls.visibility, [["额外装饰", "选中启用", true]]);
  assert.deepEqual(calls.selected, [["EnableExtra", false]]);
  assert.deepEqual(calls.tips, [["好了", 1000, "#fff"]]);

  // 点别的分组时不该误触发清空
  hook(clicked("白目", "白1"));
  assert.deepEqual(calls.cleared, ["白目", "基本眼组"]);

  // 没勾 EnableExtra 时走 else 隐藏分组
  state.items.EnableExtra = false;
  hook(clicked("白目", "白1"));
  const last = calls.visibility[calls.visibility.length - 1];
  assert.deepEqual(last, ["额外装饰", "选中启用", false]);
});

test("执行：兼容旧英文函数名、clickItem 字段和 allRowLists", () => {
  const { engine } = loadEngine();
  const state = {
    listSelected: { "B": { id: "b1" } },
    items: { ArmsCrossed: true },
    lists: ["L1", "L2", "L3"],
  };
  const { host, calls } = makeHost(state);
  const rule = `function(clickItem) {
    if (getItemStateByID("ArmsCrossed")) { changeTheRowListState("后臂", "取消抱臂", false); }
    if (clickItem && clickItem.isSelected) {
        clearTheRowListState("服装A");
        selectItemByID("服装B", true);
    }
    changeTheRowListState("默认显示");
    if (getListSelectStateByID("B") != null) { 提示(allRowLists.length); }
}`;
  const hook = engine.createHook(rule, host);
  hook({
    id: "x",
    isSelected: true,
    addTarget: { id: "B", theTitle: { innerText: "B" } },
  });
  assert.deepEqual(calls.cleared, ["服装A"]);
  assert.deepEqual(calls.selected, [["服装B", true]]);
  assert.deepEqual(calls.visibility[0], ["后臂", "取消抱臂", false]);
  assert.deepEqual(calls.visibility[1], ["默认显示", "", true]);
  assert.deepEqual(calls.tips, [[3, undefined, undefined]]);
});

test("空规则：钩子能创建但不会调用任何宿主操作", () => {
  const { engine } = loadEngine();
  let hostCalls = 0;
  const host = {
    getSelectedItem() { hostCalls++; return null; },
    getItemState() { hostCalls++; return false; },
    clearList() { hostCalls++; },
    changeListVisibility() { hostCalls++; },
    selectItem() { hostCalls++; },
    tip() { hostCalls++; },
    getLists() { return []; },
  };
  const program = engine.compile("   ");
  assert.equal(program.ok, true);
  const hook = engine.createHook(program, host);
  assert.equal(typeof hook, "function");
  assert.equal(hook(clicked("眼睛", "i1")), undefined);
  assert.equal(hostCalls, 0);
  assert.equal(engine.run("", host, clicked("眼睛", "i1")), undefined);
  assert.equal(hostCalls, 0);
});

test("run：一次性执行规则并把返回值交回调用方", () => {
  const { engine } = loadEngine();
  const state = { listSelected: {}, items: {}, lists: [] };
  const { host } = makeHost(state);
  assert.equal(engine.run('return 当前列表();', host, clicked("分组X", "i1")), "分组X");
  // 点击项没有分组 id 时，退回 addTarget.theTitle.innerText
  assert.equal(
    engine.run('return 当前列表();', host, { id: "i1", addTarget: { theTitle: { innerText: "标题分组" } } }),
    "标题分组"
  );
});

test("createHook：运行时报错走 onError，不把异常抛给调用方", () => {
  const { engine } = loadEngine();
  const errors = [];
  const host = {
    getSelectedItem() { return null; },
    getItemState() { return false; },
    clearList() { throw new Error("宿主炸了"); },
    changeListVisibility() {},
    selectItem() {},
    tip() {},
    getLists() { return []; },
  };
  const hook = engine.createHook('清空列表("A");', host, {
    onError(info) { errors.push(info); },
  });
  assert.equal(hook(clicked("A", "i1")), undefined);
  assert.equal(errors.length, 1);
  assert.match(errors[0].message, /运行出错：宿主炸了/);

  // 语法错误在创建阶段就回调 onError，并返回 null
  const syntaxErrors = [];
  const bad = engine.createHook('清空列表("A";', host, {
    onError(info) { syntaxErrors.push(info); },
  });
  assert.equal(bad, null);
  assert.equal(syntaxErrors.length, 1);
  assert.match(syntaxErrors[0].message, /左括号|语法/);
});

test("runtime：空规则表示明确关闭互斥，没规则才恢复立绘自带钩子", () => {
  const sandbox = createSandbox();
  let builtinCalls = 0;
  const builtin = function () { builtinCalls++; };
  sandbox.actorHooks = { actorA: builtin };
  sandbox.nowActor = "actorA";
  sandbox.nowActorKey = "actorA";
  sandbox.allRowLists = [];
  let rule = { source: "", updatedAt: 1 };
  sandbox.zseMutexStore = {
    isLoaded() { return true; },
    getRule(key) { return key === "actorA" ? rule : null; },
  };
  runScriptInSandbox(
    readAndroid("res", "js", "zse-mutex-engine.js"),
    sandbox,
    "zse-mutex-engine.js"
  );

  // 本机保存了空规则：装上什么都不做的钩子，立绘自带钩子不再执行
  assert.equal(sandbox.zseApplyMutexRule("actorA"), true);
  assert.equal(sandbox.zseMutexRuntime.isOverridden("actorA"), true);
  sandbox.actorHooks.actorA(clicked("A", "i1"));
  assert.equal(builtinCalls, 0);

  // 删掉本机规则：回到立绘自带钩子
  rule = null;
  assert.equal(sandbox.zseApplyMutexRule("actorA"), true);
  assert.equal(sandbox.zseMutexRuntime.isOverridden("actorA"), false);
  assert.equal(sandbox.actorHooks.actorA, builtin);
  sandbox.actorHooks.actorA();
  assert.equal(builtinCalls, 1);

  // 规则源码有语法错：退回自带钩子并记下错误，别让立绘点不动
  rule = { source: '清空列表("A";', updatedAt: 2 };
  assert.equal(sandbox.zseApplyMutexRule("actorA"), false);
  const err = sandbox.zseMutexRuntime.getLastError("actorA");
  assert.ok(err && err.compile === true);
  assert.equal(sandbox.actorHooks.actorA, builtin);
});
