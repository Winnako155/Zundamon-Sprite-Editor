// zse-mutex-store.js 纯 Node 单测：预读、保存 / 删除、空规则与「没有规则」的区别、清空
import test from "node:test";
import assert from "node:assert/strict";
import { createSandbox, runScriptInSandbox, readAndroid, plain } from "./zse-test-utils.mjs";

const RULES_KEY = "__zseMutexRules";
const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

// 最小化的 IndexedDB 假实现：只需要 objectStore.get / put / delete 和事务回调
function createMockDb(initialMap, options = {}) {
  const data = new Map();
  for (const [key, value] of Object.entries(initialMap || {})) {
    data.set(key, value);
  }
  const db = {
    transaction() {
      const tx = { oncomplete: null, onerror: null, onabort: null };
      tx.objectStore = () => ({
        get(key) {
          const req = {};
          Promise.resolve().then(() => {
            req.result = data.get(key);
            if (req.onsuccess) { req.onsuccess(); }
          });
          return req;
        },
        put(value, key) {
          Promise.resolve().then(() => {
            if (options.failWrite) {
              if (tx.onerror) { tx.onerror(); }
              return;
            }
            data.set(key, JSON.parse(JSON.stringify(value)));
            if (tx.oncomplete) { tx.oncomplete(); }
          });
        },
        delete(key) {
          Promise.resolve().then(() => {
            if (options.failWrite) {
              if (tx.onerror) { tx.onerror(); }
              return;
            }
            data.delete(key);
            if (tx.oncomplete) { tx.oncomplete(); }
          });
        },
      });
      return tx;
    },
  };
  return { db, data };
}

function loadStore(db) {
  const sandbox = createSandbox();
  sandbox.externalSpriteStoreName = "sprites";
  if (db) {
    sandbox.openExternalSpriteDB = (callback) => callback(db);
  }
  runScriptInSandbox(
    readAndroid("res", "js", "zse-mutex-store.js"),
    sandbox,
    "zse-mutex-store.js"
  );
  return { sandbox, store: sandbox.zseMutexStore };
}

test("preload：启动预读会把本机规则整理进缓存，坏记录直接跳过", async () => {
  const { db } = createMockDb({
    [RULES_KEY]: {
      a: { source: '清空列表("B");', updatedAt: 111 },
      bad: { source: 123, updatedAt: 1 },
      bp: {
        source: "提示(1);",
        updatedAt: "42",
        blueprint: { nodes: [], edges: [] },
        blueprintSource: "提示(1); // bp",
      },
      bpFallback: { source: "提示(2);", updatedAt: 0, blueprint: { nodes: [] } },
      empty: { source: "", updatedAt: 9 },
    },
  });
  const { store } = loadStore(db);
  assert.equal(store.isLoaded(), false);
  await flush();
  assert.equal(store.isLoaded(), true);
  assert.equal(store.RULES_KEY, RULES_KEY);

  assert.deepEqual(plain(store.getRule("a")), { source: '清空列表("B");', updatedAt: 111 });
  assert.equal(store.getRule("bad"), null);
  assert.equal(store.getRule("不存在"), null);
  assert.equal(store.hasLocalRule("a"), true);
  assert.equal(store.hasLocalRule("bad"), false);

  const bp = store.getRule("bp");
  assert.equal(bp.updatedAt, 42);
  assert.deepEqual(plain(bp.blueprint), { nodes: [], edges: [] });
  assert.equal(bp.blueprintSource, "提示(1); // bp");

  // 有蓝图但没单独写 blueprintSource 时，退回当前规则源码
  assert.equal(store.getRule("bpFallback").blueprintSource, "提示(2);");

  // 空字符串是有效规则：表示明确关闭互斥，不是「没有规则」
  assert.equal(store.getRule("empty").source, "");
  assert.equal(store.hasLocalRule("empty"), true);
  assert.equal("blueprint" in store.getRule("empty"), false);
});

test("saveRule：空字符串也会存下来，并且能区分「明确关闭」和「没有规则」", async () => {
  const { db, data } = createMockDb();
  const { store } = loadStore(db);
  await flush();

  assert.equal(store.getRule("actor"), null);
  assert.equal(store.hasLocalRule("actor"), false);

  const ok = await new Promise((resolve) => store.saveRule("actor", "", resolve));
  assert.equal(ok, true);
  assert.equal(store.getRule("actor").source, "");
  assert.equal(store.hasLocalRule("actor"), true);

  const saved = data.get(RULES_KEY);
  assert.equal(typeof saved.actor.source, "string");
  assert.equal(saved.actor.source, "");
  assert.ok(saved.actor.updatedAt > 0);

  // 重新加载模块（模拟重开软件）：空规则依然要读回来
  const reloaded = loadStore(db);
  await flush();
  assert.equal(reloaded.store.hasLocalRule("actor"), true);
  assert.equal(reloaded.store.getRule("actor").source, "");

  const removed = await new Promise((resolve) => store.removeRule("actor", resolve));
  assert.equal(removed, true);
  assert.equal(store.getRule("actor"), null);
  assert.equal(store.hasLocalRule("actor"), false);
  assert.equal(Object.prototype.hasOwnProperty.call(data.get(RULES_KEY), "actor"), false);
});

test("saveRule：蓝图附带信息会一起存，兼容老的三参数调用方式", async () => {
  const { db, data } = createMockDb();
  const { store } = loadStore(db);
  await flush();

  const ok1 = await new Promise((resolve) => {
    store.saveRule("bp", "提示(1);", {
      blueprint: { nodes: [], edges: [] },
      blueprintSource: "蓝图源码",
    }, resolve);
  });
  assert.equal(ok1, true);
  assert.equal(store.getRule("bp").blueprintSource, "蓝图源码");
  assert.deepEqual(data.get(RULES_KEY).bp.blueprint, { nodes: [], edges: [] });

  // 老调用：saveRule(actorKey, source, callback)
  const ok2 = await new Promise((resolve) => store.saveRule("old", "提示(2);", resolve));
  assert.equal(ok2, true);
  assert.equal(store.getRule("old").source, "提示(2);");
  assert.equal("blueprint" in store.getRule("old"), false);

  // 传了蓝图但没给 blueprintSource：默认用规则源码
  const ok3 = await new Promise((resolve) => {
    store.saveRule("bp2", "提示(3);", { blueprint: { nodes: [] } }, resolve);
  });
  assert.equal(ok3, true);
  assert.equal(store.getRule("bp2").blueprintSource, "提示(3);");

  // 没有 actorKey 时直接失败回调
  const missing = await new Promise((resolve) => store.saveRule("", "提示(4);", resolve));
  assert.equal(missing, false);
  const removeMissing = await new Promise((resolve) => store.removeRule("", resolve));
  assert.equal(removeMissing, true);
});

test("没有 IndexedDB 时：内存缓存照常工作，写入回调 false", async () => {
  const { store } = loadStore(null);
  assert.equal(store.isLoaded(), true);
  assert.equal(store.getRule("x"), null);

  const ok = await new Promise((resolve) => store.saveRule("x", "", resolve));
  assert.equal(ok, false);
  // 写库失败但内存缓存还是更新了，至少这次会话里能用
  assert.equal(store.getRule("x").source, "");

  const cleared = await new Promise((resolve) => store.clearAllRules(resolve));
  assert.equal(cleared, true);
  assert.equal(store.getRule("x"), null);

  // clearAllRules 不传回调也不能炸
  store.clearAllRules();
});

test("写库失败：回调 false，不把界面晾在等结果", async () => {
  const { db } = createMockDb({}, { failWrite: true });
  const { store } = loadStore(db);
  await flush();
  const ok = await new Promise((resolve) => store.saveRule("a", "提示(1);", resolve));
  assert.equal(ok, false);
  // 内存里仍保留，方便当前会话继续用
  assert.equal(store.getRule("a").source, "提示(1);");
});

test("clearAllRules：内存缓存和数据库里的键一起清掉", async () => {
  const { db, data } = createMockDb({
    [RULES_KEY]: { a: { source: "提示(1);", updatedAt: 1 } },
  });
  const { store } = loadStore(db);
  await flush();
  assert.equal(store.hasLocalRule("a"), true);

  const ok = await new Promise((resolve) => store.clearAllRules(resolve));
  assert.equal(ok, true);
  assert.equal(store.hasLocalRule("a"), false);
  assert.equal(data.has(RULES_KEY), false);
});
