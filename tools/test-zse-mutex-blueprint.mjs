// zse-mutex-blueprint.js 纯 Node 单测：节点图校验、生成代码、代码反解、只支持子集的失败用例
import test from "node:test";
import assert from "node:assert/strict";
import { createSandbox, runScriptInSandbox, readAndroid } from "./zse-test-utils.mjs";

function loadCore() {
  const sandbox = createSandbox();
  runScriptInSandbox(
    readAndroid("res", "js", "zse-mutex-engine.js"),
    sandbox,
    "zse-mutex-engine.js"
  );
  runScriptInSandbox(
    readAndroid("res", "js", "zse-mutex-blueprint.js"),
    sandbox,
    "zse-mutex-blueprint.js"
  );
  return { sandbox, engine: sandbox.zseMutexEngine, bp: sandbox.zseMutexBlueprint };
}

function countTypes(graph) {
  const counts = {};
  for (const node of graph.nodes) {
    counts[node.type] = (counts[node.type] || 0) + 1;
  }
  return counts;
}

function findNodeByType(graph, type) {
  return graph.nodes.find((node) => node.type === type) || null;
}

// 一张覆盖分支 / 显隐 / 提示 / 勾选动作的小蓝图
function makeSampleGraph() {
  return {
    version: 1,
    nodes: [
      { id: "n1", type: "event", x: 0, y: 0, comment: "", props: {} },
      { id: "n2", type: "selectItem", props: { itemId: "A" } },
      { id: "n3", type: "branch", props: {} },
      { id: "n4", type: "condCurrentGroup", props: { groupId: "眼睛" } },
      { id: "n5", type: "showGroup", props: { groupId: "额外装饰", cause: "选中" } },
      { id: "n6", type: "hideGroup", props: { groupId: "额外装饰" } },
      { id: "n7", type: "tip", props: { text: "好了", duration: "1500", color: "#ff0000" } },
    ],
    edges: [
      { from: { node: "n1", port: "exec" }, to: { node: "n2", port: "exec" } },
      { from: { node: "n2", port: "exec" }, to: { node: "n3", port: "exec" } },
      { from: { node: "n4", port: "value" }, to: { node: "n3", port: "condition" } },
      { from: { node: "n3", port: "true" }, to: { node: "n5", port: "exec" } },
      { from: { node: "n3", port: "false" }, to: { node: "n6", port: "exec" } },
      { from: { node: "n3", port: "next" }, to: { node: "n7", port: "exec" } },
    ],
  };
}

test("节点定义 / 图整理：基础查询和默认值补齐", () => {
  const { bp } = loadCore();
  assert.equal(bp.nodeDef("event").title, "每次点选素材时");
  assert.equal(bp.nodeDef("不存在的类型"), null);
  assert.ok(bp.defList().length > 0);
  assert.ok(bp.CATEGORY_ORDER.includes("动作"));

  assert.equal(bp.getPortInfo(bp.nodeDef("event"), "exec", "out").kind, "exec");
  assert.equal(bp.getPortInfo(bp.nodeDef("branch"), "condition", "in").kind, "bool");
  assert.equal(bp.getPortInfo(bp.nodeDef("event"), "不存在", "out"), null);

  const empty = bp.createEmptyGraph();
  assert.equal(empty.nodes.length, 1);
  assert.equal(empty.nodes[0].type, "event");
  assert.equal(bp.nextNodeId(empty), "n2");

  const normalized = bp.normalizeGraph({
    nodes: [
      { id: "x", type: "clearGroup", props: { groupId: "A" } },
      { id: "bad", type: "未知节点" },
    ],
    edges: [
      { from: { node: "x", port: "exec" }, to: { node: "x", port: "exec" } },
      { from: { node: "x" } },
    ],
  });
  assert.equal(normalized.version, bp.GRAPH_VERSION);
  assert.equal(normalized.nodes.length, 1);
  assert.equal(normalized.nodes[0].props.groupId, "A");
  assert.equal(normalized.nodes[0].comment, "");
  assert.equal(normalized.edges.length, 1);

  const cloned = bp.clone(normalized);
  cloned.nodes[0].props.groupId = "改掉了";
  assert.equal(normalized.nodes[0].props.groupId, "A");
});

test("validate：空图、示例图、手搭图都能正常校验", () => {
  const { bp } = loadCore();
  assert.equal(bp.validate(bp.createEmptyGraph()).ok, true);

  const example = bp.createExampleGraph();
  const exampleRes = bp.validate(example);
  assert.equal(exampleRes.ok, true, JSON.stringify(exampleRes.errors));
  assert.equal(exampleRes.warnings.length, 0);

  const sampleRes = bp.validate(makeSampleGraph());
  assert.equal(sampleRes.ok, true, JSON.stringify(sampleRes.errors));
});

test("validate：缺事件 / 重复 id / 缺属性 / 连线错误 / 成环都能报出来", () => {
  const { bp, engine } = loadCore();
  assert.ok(engine);

  // 缺事件入口
  let res = bp.validate({ nodes: [{ id: "n1", type: "clearGroup", props: { groupId: "A" } }], edges: [] });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /缺少|事件入口/.test(e.message)));

  // 多个事件入口
  res = bp.validate({
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "event", props: {} },
    ],
    edges: [],
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /只能有一个事件入口/.test(e.message)));

  // 节点 id 重复
  const dup = bp.createEmptyGraph();
  dup.nodes.push({ id: "n1", type: "clearGroup", props: { groupId: "A" } });
  res = bp.validate(dup);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /节点 id 重复/.test(e.message)));

  // 必填属性没填
  const missingProp = bp.createEmptyGraph();
  missingProp.nodes.push({ id: "n2", type: "clearGroup", props: {} });
  res = bp.validate(missingProp);
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /还没选好/.test(e.message)));

  // 执行线和条件线接在一起
  res = bp.validate({
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "condItemSelected", props: { itemId: "A" } },
      { id: "n3", type: "selectItem", props: { itemId: "B" } },
    ],
    edges: [
      { from: { node: "n1", port: "exec" }, to: { node: "n3", port: "exec" } },
      { from: { node: "n2", port: "value" }, to: { node: "n3", port: "exec" } },
    ],
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /不能接在一起/.test(e.message)));

  // 节点自己连自己
  res = bp.validate({
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "clearGroup", props: { groupId: "A" } },
    ],
    edges: [{ from: { node: "n2", port: "exec" }, to: { node: "n2", port: "exec" } }],
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /不能自己连自己/.test(e.message)));

  // 同一个执行输出口连了两条线
  res = bp.validate({
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "clearGroup", props: { groupId: "A" } },
      { id: "n3", type: "clearGroup", props: { groupId: "B" } },
    ],
    edges: [
      { from: { node: "n1", port: "exec" }, to: { node: "n2", port: "exec" } },
      { from: { node: "n1", port: "exec" }, to: { node: "n3", port: "exec" } },
    ],
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /只能连一条执行线/.test(e.message)));

  // 逻辑节点输入口没接条件线
  res = bp.validate({
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "logicNot", props: {} },
    ],
    edges: [],
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /输入口还没接条件线/.test(e.message)));

  // 条件线成环
  res = bp.validate({
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "logicNot", props: {} },
      { id: "n3", type: "logicNot", props: {} },
    ],
    edges: [
      { from: { node: "n2", port: "value" }, to: { node: "n3", port: "value" } },
      { from: { node: "n3", port: "value" }, to: { node: "n2", port: "value" } },
    ],
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => /条件线绕成圈/.test(e.message)));

  // 动作节点没接到事件上：只提醒，不拦
  const unreachable = {
    nodes: [
      { id: "n1", type: "event", props: {} },
      { id: "n2", type: "clearGroup", props: { groupId: "A" } },
    ],
    edges: [],
  };
  const warnRes = bp.validate(unreachable);
  assert.equal(warnRes.ok, true);
  assert.ok(warnRes.warnings.some((w) => /还没接到事件入口/.test(w.message)));
});

test("generate / parse：示例蓝图往返转换后节点和注释都对得上", () => {
  const { bp, engine } = loadCore();
  const example = bp.createExampleGraph();
  const source = bp.generate(example);
  assert.ok(source.length > 0);
  const checked = engine.check(source);
  assert.equal(checked.ok, true, JSON.stringify(checked.errors));

  const parsed = bp.parse(source);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.equal(bp.validate(parsed.graph).ok, true);
  assert.deepEqual(countTypes(parsed.graph), countTypes(example));

  const eventBefore = findNodeByType(example, "event");
  const eventAfter = findNodeByType(parsed.graph, "event");
  assert.equal(eventAfter.comment, eventBefore.comment);
  assert.ok(source.includes("[事件注释]"));

  // 空图只生成空规则，空代码解析回来是一张只有事件节点的新图
  assert.equal(bp.generate(bp.createEmptyGraph()), "");
  const emptyParsed = bp.parse("");
  assert.equal(emptyParsed.ok, true);
  assert.equal(emptyParsed.graph.nodes.length, 1);
  assert.equal(emptyParsed.graph.nodes[0].type, "event");
});

test("generate / parse：手搭蓝图生成的代码可执行，反解后属性不变", () => {
  const { bp, engine } = loadCore();
  const graph = makeSampleGraph();
  const source = bp.generate(graph);
  assert.ok(source.includes('选中项("A", true);'));
  assert.ok(source.includes('if (当前列表() === "眼睛") {'));
  assert.ok(source.includes('显示列表("额外装饰", "选中");'));
  assert.ok(source.includes('隐藏列表("额外装饰");'));
  assert.ok(source.includes('提示("好了", 1500, "#ff0000");'));
  assert.equal(engine.check(source).ok, true);

  const parsed = bp.parse(source);
  assert.equal(parsed.ok, true, JSON.stringify(parsed.errors));
  assert.equal(bp.validate(parsed.graph).ok, true);
  assert.deepEqual(countTypes(parsed.graph), countTypes(graph));
  assert.equal(findNodeByType(parsed.graph, "selectItem").props.itemId, "A");
  assert.equal(findNodeByType(parsed.graph, "showGroup").props.cause, "选中");
  assert.equal(findNodeByType(parsed.graph, "hideGroup").props.cause, "");
  const tip = findNodeByType(parsed.graph, "tip");
  assert.equal(tip.props.text, "好了");
  assert.equal(tip.props.duration, "1500");
  assert.equal(tip.props.color, "#ff0000");

  // 生成的代码真的能按预期跑
  const calls = { selected: [], visibility: [], tips: [] };
  const host = {
    getSelectedItem() { return null; },
    getItemState() { return false; },
    clearList() {},
    changeListVisibility(id, cause, show) { calls.visibility.push([id, cause, show]); },
    selectItem(id, selected) { calls.selected.push([id, selected]); },
    tip(...args) { calls.tips.push(args); },
    getLists() { return []; },
  };
  engine.run(source, host, { id: "i1", addTarget: { id: "眼睛", theTitle: { innerText: "眼睛" } } });
  assert.deepEqual(calls.selected, [["A", true]]);
  assert.deepEqual(calls.visibility, [["额外装饰", "选中", true]]);
  assert.deepEqual(calls.tips, [["好了", 1500, "#ff0000"]]);
});

test("parse：常见手写写法也能还原（整段函数 / clickItem 判断）", () => {
  const { bp } = loadCore();
  const wrapped = bp.parse(`function(clickItem) {
    if (clickItem && clickItem.isSelected) {
        清空列表("B");
    }
    if (clickItem.id === "btn") {
        选中项(clickItem.id, true);
    }
}`);
  assert.equal(wrapped.ok, true, JSON.stringify(wrapped.errors));
  assert.equal(bp.validate(wrapped.graph).ok, true);
  assert.ok(findNodeByType(wrapped.graph, "condClickedItemSelected"));
  assert.ok(findNodeByType(wrapped.graph, "condClickedItem"));
  assert.ok(findNodeByType(wrapped.graph, "selectClickedItem"));
  assert.ok(findNodeByType(wrapped.graph, "clearGroup"));

  const legacyGroup = bp.parse('if (clickItem.addTarget.theTitle.innerText === "眼睛") { 清空列表("白目"); }');
  assert.equal(legacyGroup.ok, true, JSON.stringify(legacyGroup.errors));
  assert.equal(findNodeByType(legacyGroup.graph, "condCurrentGroup").props.groupId, "眼睛");
});

test("parse：只支持子集，认不出的写法必须明确失败而不是硬猜", () => {
  const { bp } = loadCore();
  const cases = [
    ["模板字符串", "清空列表(`A`);", /模板字符串/],
    ["不认识的函数", '清空列表("A"); 神秘函数("B");', /不认识函数/],
    ["不支持的比较条件", 'if ("A" === "B") { 清空列表("C"); }', /暂时只认分组/],
    ["非调用语句", "var x = 1;", /蓝图转换失败/],
    ["参数不是固定值", "清空列表(当前列表());", /固定值/],
    ["取消重新勾选点击元素", "选中项(clickItem.id, false);", /只认重新勾选/],
    ["块注释未闭合", "/* 注释", /块注释没有闭合/],
    ["不认识的字符", '清空列表("A") @;', /不认识/],
  ];
  for (const [label, source, pattern] of cases) {
    const res = bp.parse(source);
    assert.equal(res.ok, false, label);
    assert.equal(res.graph, null, label);
    assert.ok(res.errors.length >= 1, label);
    assert.match(res.errors[0].message, pattern, label + " => " + res.errors[0].message);
  }
});

test("translateSource：中英文函数名互转保留字符串和排版", () => {
  const { bp } = loadCore();
  assert.equal(bp.translateSource("当前列表()", "cn2en"), "clickItem.addTarget.id");
  assert.equal(
    bp.translateSource('清空列表("白目");', "cn2en"),
    'clearTheRowListState("白目");'
  );
  assert.equal(
    bp.translateSource('显示列表("装饰", "原因");', "cn2en"),
    'changeTheRowListState("装饰", "原因", true);'
  );
  assert.equal(
    bp.translateSource('隐藏列表("装饰");', "cn2en"),
    'changeTheRowListState("装饰", "", false);'
  );
  assert.equal(bp.translateSource('getItemStateByID("A")', "en2cn"), '已选中("A")');
  assert.equal(bp.translateSource('clearTheRowListState("A")', "en2cn"), '清空列表("A")');
  assert.equal(
    bp.translateSource('getListSelectStateByID("A") != null', "en2cn"),
    '列表中已选("A")'
  );
  assert.equal(bp.translateSource('清空列表("A");', "其他方向"), '清空列表("A");');
});
