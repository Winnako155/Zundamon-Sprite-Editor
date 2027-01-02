// 一条命令跑完互斥引擎 / 存储 / 蓝图 / 自定义结构模块的全部纯 Node 单测：
//   node tools/test-zse.mjs
// 用的是 Node 自带的 node:test，不装任何新依赖~
import "./test-zse-mutex-engine.mjs";
import "./test-zse-mutex-store.mjs";
import "./test-zse-mutex-blueprint.mjs";
import "./test-zse-custom-structure.mjs";
import "./test-zse-closed-eye.mjs";
import "./test-zse-sprite-pack.mjs";
import "./test-zse-sprite-remote.mjs";
