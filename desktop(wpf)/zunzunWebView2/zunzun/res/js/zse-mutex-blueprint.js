/* =========================================================
   立绘互斥逻辑 · 蓝图数据模型（独立模块）
   - 只负责「节点图」本身：节点定义、校验、生成代码、从代码反向解析成节点图
   - 生成的代码仍然是普通互斥逻辑源码，交给第一阶段的 zse-mutex-engine.js 检查和执行，
     这里绝不另写一套运行逻辑的说~
   - 蓝图和代码是同一条规则的两种表示：generate() 把节点图变成代码，
     parse() 把代码（蓝图生成的或常见手写写法）还原成节点图~
   - 画布界面由 zse-mutex-blueprint-ui.js 负责，本模块不碰 DOM，方便单独测试
   ========================================================= */
(function (root) {
    "use strict";

    var GRAPH_VERSION = 1;
    // 这些关键字后面出现的 / 更可能是正则开头（解析代码时切词用）
    var REGEX_PREFIX_KEYWORDS = {
        "return": 1, "typeof": 1, "instanceof": 1, "in": 1, "of": 1, "new": 1,
        "delete": 1, "void": 1, "throw": 1, "case": 1, "do": 1, "else": 1
    };

    // ---------- 节点定义 ----------
    // 节点类型严格按现有 actorHooks 能做的事 + 第一阶段引擎的宿主接口来定：
    //   条件：已选中 / 列表中已选 / 当前列表
    //   逻辑：与 / 或 / 非
    //   流程：条件分支（成立 / 否则 / 然后）
    //   动作：勾选元素 / 取消勾选 / 清空整组 / 分组互斥 / 显示分组 / 隐藏分组 / 提示
    // 每个节点上都带 comment 字段，界面会把注释直接显示在节点卡片上~
    var NODE_DEFS = {
        event: {
            type: "event",
            category: "事件",
            title: "每次点选素材时",
            subtitle: "事件入口 · 整张蓝图从这里开始",
            help: "每次点选素材都会从这颗节点开始执行一次；应用预设码时也会执行一次的说~",
            execIn: false,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: []
        },
        condItemSelected: {
            type: "condItemSelected",
            category: "条件",
            title: "元素是否选择",
            subtitle: "条件 · 已选中(元素 id)",
            help: "判断某个元素当前是否处于选择状态（也就是有没有被勾选）；把结果连到条件分支的「条件」口上就能用~",
            execIn: false,
            execOuts: [],
            boolIns: [],
            boolOuts: [{ id: "value", label: "是 / 否" }],
            props: [{ key: "itemId", label: "元素", kind: "item" }]
        },
        condClickedItem: {
            type: "condClickedItem",
            category: "条件",
            title: "当前点击的元素是",
            subtitle: "条件 · clickItem.id === 元素 id",
            help: "判断这次点选的元素是不是指定元素（和「元素是否选择」不同，这个看的是刚刚点的是谁）~",
            execIn: false,
            execOuts: [],
            boolIns: [],
            boolOuts: [{ id: "value", label: "是 / 否" }],
            props: [{ key: "itemId", label: "元素", kind: "item" }]
        },
        condClickedItemSelected: {
            type: "condClickedItemSelected",
            category: "条件",
            title: "当前点击的元素已被勾选",
            subtitle: "条件 · clickItem && clickItem.isSelected",
            help: "判断这次点选之后，被点的元素是不是处于勾选状态；手写规则里常见的 clickItem && clickItem.isSelected 会转成这个节点~",
            execIn: false,
            execOuts: [],
            boolIns: [],
            boolOuts: [{ id: "value", label: "是 / 否" }],
            props: []
        },
        condGroupSelected: {
            type: "condGroupSelected",
            category: "条件",
            title: "分组内有选中项吗",
            subtitle: "条件 · 列表中已选(分组 id)",
            help: "判断某个分组内现在是否有选中项；分组里一个都没选时结果是「否」~",
            execIn: false,
            execOuts: [],
            boolIns: [],
            boolOuts: [{ id: "value", label: "是 / 否" }],
            props: [{ key: "groupId", label: "分组", kind: "group" }]
        },
        condCurrentGroup: {
            type: "condCurrentGroup",
            category: "条件",
            title: "当前点选的分组是",
            subtitle: "条件 · 当前列表() === 分组 id",
            help: "判断这次点击的是不是指定分组；一般和「分组内有选中项吗」一起用，确认真的选了东西~",
            execIn: false,
            execOuts: [],
            boolIns: [],
            boolOuts: [{ id: "value", label: "是 / 否" }],
            props: [{ key: "groupId", label: "分组", kind: "group" }]
        },
        condCurrentGroupSelected: {
            type: "condCurrentGroupSelected",
            category: "条件",
            title: "当前选择的元素的这个分组在点击之前有选中项吗",
            subtitle: "条件 · 列表中已选(当前列表())",
            help: "判断当前选择的元素所在分组，在点击生效之前原本有没有选中项；不用指定分组，跟着这次点击走~",
            execIn: false,
            execOuts: [],
            boolIns: [],
            boolOuts: [{ id: "value", label: "是 / 否" }],
            props: []
        },
        logicAnd: {
            type: "logicAnd",
            category: "逻辑",
            title: "而且（与）",
            subtitle: "两个条件都成立才为真",
            help: "左边和右边的条件都为真时，结果才为真~",
            execIn: false,
            execOuts: [],
            boolIns: [{ id: "a", label: "条件 A" }, { id: "b", label: "条件 B" }],
            boolOuts: [{ id: "value", label: "结果" }],
            props: []
        },
        logicOr: {
            type: "logicOr",
            category: "逻辑",
            title: "或者（或）",
            subtitle: "任意一个条件成立就为真",
            help: "左边或右边任意一个条件为真，结果就为真~",
            execIn: false,
            execOuts: [],
            boolIns: [{ id: "a", label: "条件 A" }, { id: "b", label: "条件 B" }],
            boolOuts: [{ id: "value", label: "结果" }],
            props: []
        },
        logicNot: {
            type: "logicNot",
            category: "逻辑",
            title: "取反（非）",
            subtitle: "真变假、假变真",
            help: "把接进来的条件结果反过来，比如「没有勾选某个元素」~",
            execIn: false,
            execOuts: [],
            boolIns: [{ id: "value", label: "条件" }],
            boolOuts: [{ id: "value", label: "结果" }],
            props: []
        },
        branch: {
            type: "branch",
            category: "流程",
            title: "条件分支",
            subtitle: "成立走一条线，否则走另一条线",
            help: "条件成立走「成立」线，不成立走「否则」线；两条线跑完以后，还会接着走「然后」线~",
            execIn: true,
            execOuts: [{ id: "true", label: "成立" }, { id: "false", label: "否则" }, { id: "next", label: "然后" }],
            boolIns: [{ id: "condition", label: "条件" }],
            boolOuts: [],
            props: []
        },
        selectItem: {
            type: "selectItem",
            category: "动作",
            title: "勾选元素",
            subtitle: "选中项(元素 id, true)",
            help: "把指定元素勾上（和手动点它一下效果一样）~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [{ key: "itemId", label: "元素", kind: "item" }]
        },
        selectClickedItem: {
            type: "selectClickedItem",
            category: "动作",
            title: "重新勾选这次点击的元素",
            subtitle: "选中项(clickItem.id, true)",
            help: "把这次点击的元素重新勾上；通常跟在「清空整组」后面，清空后把刚点的元素留下来~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: []
        },
        unselectItem: {
            type: "unselectItem",
            category: "动作",
            title: "取消勾选元素",
            subtitle: "选中项(元素 id, false)",
            help: "把指定元素取消勾选~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [{ key: "itemId", label: "元素", kind: "item" }]
        },
        clearGroup: {
            type: "clearGroup",
            category: "动作",
            title: "清空整组",
            subtitle: "清空列表(分组 id)",
            help: "把这个分组里选中的元素全部取消勾选（最常用的互斥动作）~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [{ key: "groupId", label: "分组", kind: "group" }]
        },
        mutexGroups: {
            type: "mutexGroups",
            category: "动作",
            title: "分组互斥",
            subtitle: "选了 A 就清空 B，选了 B 就清空 A",
            help: "两个分组的快捷互斥：这次点的是 A 并且 A 里选中了元素就清空 B，反过来点 B 就清空 A~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [{ key: "groupIdA", label: "分组 A", kind: "group" }, { key: "groupIdB", label: "分组 B", kind: "group" }]
        },
        showGroup: {
            type: "showGroup",
            category: "动作",
            title: "显示分组",
            subtitle: "显示列表(分组 id, 原因?)",
            help: "把指定分组显示出来；原因会显示在分组标题后面的「（原因后使用）」里，不填就只显示分组~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [{ key: "groupId", label: "分组", kind: "group" }, { key: "cause", label: "原因", kind: "text", placeholder: "可留空", optional: true }]
        },
        hideGroup: {
            type: "hideGroup",
            category: "动作",
            title: "隐藏分组",
            subtitle: "隐藏列表(分组 id, 原因?)",
            help: "把指定分组藏起来并临时收起里面的勾选；原因填了就会挂在分组标题后面~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [{ key: "groupId", label: "分组", kind: "group" }, { key: "cause", label: "原因", kind: "text", placeholder: "可留空", optional: true }]
        },
        tip: {
            type: "tip",
            category: "动作",
            title: "弹出提示",
            subtitle: "提示(文字, 时长?, 颜色?)",
            help: "在屏幕上弹一条提示条；时长不填就用默认值，颜色不填就用主题色~",
            execIn: true,
            execOuts: [{ id: "exec", label: "然后" }],
            boolIns: [],
            boolOuts: [],
            props: [
                { key: "text", label: "文字", kind: "text", placeholder: "提示内容" },
                { key: "duration", label: "时长", kind: "number", placeholder: "毫秒，可留空", optional: true },
                { key: "color", label: "颜色", kind: "text", placeholder: "如 #ff6b6b，可留空", optional: true }
            ]
        }
    };

    var CATEGORY_ORDER = ["事件", "条件", "逻辑", "流程", "动作"];

    function nodeDef(type) {
        return NODE_DEFS[type] || null;
    }

    function defList() {
        var out = [];
        for (var type in NODE_DEFS) {
            if (Object.prototype.hasOwnProperty.call(NODE_DEFS, type)) {
                out.push(NODE_DEFS[type]);
            }
        }
        return out;
    }

    function clone(obj) {
        return JSON.parse(JSON.stringify(obj));
    }

    // ---------- 基础工具 ----------
    function isString(v) {
        return typeof v === "string";
    }

    function str(v) {
        return (v == null) ? "" : String(v);
    }

    // 生成为 JS 字符串字面量，中文 id 照常保留，引号和换行会正确转义
    function jsString(value) {
        return JSON.stringify(str(value));
    }

    // 节点 props 的默认值：缺字段补空串，方便界面直接读写
    function ensureNodeProps(node) {
        var def = nodeDef(node.type);
        if (!node.props || typeof node.props !== "object") { node.props = {}; }
        if (def) {
            for (var i = 0; i < def.props.length; i++) {
                var key = def.props[i].key;
                if (node.props[key] === undefined || node.props[key] === null) {
                    node.props[key] = "";
                }
            }
        }
        if (typeof node.comment !== "string") { node.comment = ""; }
        if (typeof node.x !== "number" || !isFinite(node.x)) { node.x = 40; }
        if (typeof node.y !== "number" || !isFinite(node.y)) { node.y = 40; }
        return node;
    }

    // 把外部来的（旧版本 / 存储里的）图整理成标准结构
    function normalizeGraph(graph) {
        var out = { version: GRAPH_VERSION, nodes: [], edges: [] };
        if (!graph || typeof graph !== "object") { return out; }
        var nodes = graph.nodes || [];
        var edges = graph.edges || [];
        var i;
        for (i = 0; i < nodes.length; i++) {
            var n = nodes[i] || {};
            if (!nodeDef(n.type)) { continue; }
            var node = {
                id: str(n.id) || ("n" + (i + 1)),
                type: n.type,
                x: Number(n.x) || 0,
                y: Number(n.y) || 0,
                comment: str(n.comment),
                props: {}
            };
            if (n.props && typeof n.props === "object") {
                for (var k in n.props) {
                    if (Object.prototype.hasOwnProperty.call(n.props, k)) {
                        node.props[k] = n.props[k];
                    }
                }
            }
            ensureNodeProps(node);
            out.nodes.push(node);
        }
        for (i = 0; i < edges.length; i++) {
            var e = edges[i] || {};
            var from = e.from || {};
            var to = e.to || {};
            if (!from.node || !to.node) { continue; }
            out.edges.push({
                from: { node: str(from.node), port: str(from.port) },
                to: { node: str(to.node), port: str(to.port) }
            });
        }
        return out;
    }

    function createEmptyGraph() {
        var graph = { version: GRAPH_VERSION, nodes: [], edges: [] };
        graph.nodes.push(ensureNodeProps({
            id: "n1",
            type: "event",
            x: 40,
            y: 80,
            comment: "",
            props: {}
        }));
        return graph;
    }

    function findNode(graph, id) {
        if (!graph || !graph.nodes) { return null; }
        for (var i = 0; i < graph.nodes.length; i++) {
            if (graph.nodes[i].id === id) { return graph.nodes[i]; }
        }
        return null;
    }

    function nextNodeId(graph) {
        var max = 0;
        var nodes = (graph && graph.nodes) || [];
        for (var i = 0; i < nodes.length; i++) {
            var m = /^n(\d+)$/.exec(nodes[i].id || "");
            if (m) {
                var num = parseInt(m[1], 10) || 0;
                if (num > max) { max = num; }
            }
        }
        return "n" + (max + 1);
    }

    // 端口查找：输出口 / 输入口统一判断，界面连线时也用它校验
    function getPortInfo(def, portId, direction) {
        if (!def) { return null; }
        var list;
        if (direction === "out") {
            list = def.execOuts.concat(def.boolOuts);
        } else {
            list = (def.execIn ? [{ id: "exec", label: "执行" }] : []).concat(def.boolIns);
        }
        for (var i = 0; i < list.length; i++) {
            if (list[i].id === portId) {
                var isExec = false;
                if (direction === "out") {
                    isExec = def.execOuts.some(function (p) { return p.id === portId; });
                } else {
                    isExec = def.execIn && portId === "exec";
                }
                return { id: portId, label: list[i].label, kind: isExec ? "exec" : "bool" };
            }
        }
        return null;
    }

    // ---------- 校验节点图 ----------
    // 返回 { ok, errors: [{nodeId, message}], warnings: [{nodeId, message}] }
    function validate(graph) {
        var errors = [];
        var warnings = [];
        if (!graph || !graph.nodes || !graph.nodes.length) {
            errors.push({ nodeId: "", message: "蓝图里还没有节点，至少需要一个「每次点选素材时」事件节点~" });
            return { ok: false, errors: errors, warnings: warnings };
        }
        var nodeMap = {};
        var eventCount = 0;
        var i, node, def;
        for (i = 0; i < graph.nodes.length; i++) {
            node = graph.nodes[i];
            if (nodeMap[node.id]) {
                errors.push({ nodeId: node.id, message: "节点 id 重复了：" + node.id });
            }
            nodeMap[node.id] = node;
            def = nodeDef(node.type);
            if (!def) {
                errors.push({ nodeId: node.id, message: "不认识的节点类型：" + node.type });
                continue;
            }
            if (node.type === "event") { eventCount++; }
            for (var p = 0; p < def.props.length; p++) {
                var prop = def.props[p];
                if (prop.optional) { continue; }
                var value = str(node.props ? node.props[prop.key] : "").trim();
                if (!value) {
                    errors.push({ nodeId: node.id, message: "「" + def.title + "」还没选好" + prop.label + "的说~" });
                }
            }
        }
        if (eventCount === 0) {
            errors.push({ nodeId: "", message: "蓝图缺少「每次点选素材时」事件入口节点~" });
        } else if (eventCount > 1) {
            errors.push({ nodeId: "", message: "蓝图里只能有一个事件入口节点~" });
        }

        // 连线端口合法性 + exec 口一对一、bool 输入口一对一
        var execOutUsed = {};
        var execInUsed = {};
        var boolInUsed = {};
        var edges = graph.edges || [];
        var validEdges = [];
        for (i = 0; i < edges.length; i++) {
            var e = edges[i];
            var fromNode = nodeMap[e.from && e.from.node];
            var toNode = nodeMap[e.to && e.to.node];
            if (!fromNode || !toNode) {
                errors.push({ nodeId: "", message: "有一条连线的端点节点不见了，请重新连一下~" });
                continue;
            }
            var fromDef = nodeDef(fromNode.type);
            var toDef = nodeDef(toNode.type);
            var outInfo = getPortInfo(fromDef, e.from.port, "out");
            var inInfo = getPortInfo(toDef, e.to.port, "in");
            if (!outInfo) {
                errors.push({ nodeId: fromNode.id, message: "「" + fromDef.title + "」上没有输出口 " + e.from.port });
                continue;
            }
            if (!inInfo) {
                errors.push({ nodeId: toNode.id, message: "「" + toDef.title + "」上没有输入口 " + e.to.port });
                continue;
            }
            if (fromNode.id === toNode.id) {
                errors.push({ nodeId: fromNode.id, message: "节点不能自己连自己哦~" });
                continue;
            }
            if (outInfo.kind !== inInfo.kind) {
                errors.push({ nodeId: fromNode.id, message: "执行线和条件线不能接在一起，请看清线的颜色再连的说~" });
                continue;
            }
            var outKey = fromNode.id + ":" + e.from.port;
            var inKey = toNode.id + ":" + e.to.port;
            if (outInfo.kind === "exec") {
                if (execOutUsed[outKey]) {
                    errors.push({ nodeId: fromNode.id, message: "「" + fromDef.title + "」的「" + outInfo.label + "」口只能连一条执行线~" });
                }
                execOutUsed[outKey] = true;
                if (execInUsed[inKey]) {
                    errors.push({ nodeId: toNode.id, message: "「" + toDef.title + "」的执行输入口只能接一条执行线~" });
                }
                execInUsed[inKey] = true;
            } else {
                if (boolInUsed[inKey]) {
                    errors.push({ nodeId: toNode.id, message: "「" + toDef.title + "」的「" + inInfo.label + "」口只能接一条条件线~" });
                }
                boolInUsed[inKey] = true;
            }
            validEdges.push(e);
        }

        // 条件节点的必要输入口有没有接上
        for (i = 0; i < graph.nodes.length; i++) {
            node = graph.nodes[i];
            def = nodeDef(node.type);
            if (!def || !def.boolIns.length) { continue; }
            for (var bi = 0; bi < def.boolIns.length; bi++) {
                var pin = def.boolIns[bi];
                if (!boolInUsed[node.id + ":" + pin.id]) {
                    errors.push({ nodeId: node.id, message: "「" + def.title + "」的「" + pin.label + "」输入口还没接条件线~" });
                }
            }
        }

        // 执行线环路检测
        function hasCycle(kind) {
            var adj = {};
            for (var ei = 0; ei < validEdges.length; ei++) {
                var ed = validEdges[ei];
                var fk = getPortInfo(nodeDef(nodeMap[ed.from.node].type), ed.from.port, "out");
                if (!fk || fk.kind !== kind) { continue; }
                if (!adj[ed.from.node]) { adj[ed.from.node] = []; }
                adj[ed.from.node].push(ed.to.node);
            }
            var state = {};
            function visit(id) {
                if (state[id] === 1) { return true; }
                if (state[id] === 2) { return false; }
                state[id] = 1;
                var nexts = adj[id] || [];
                for (var j = 0; j < nexts.length; j++) {
                    if (visit(nexts[j])) { return true; }
                }
                state[id] = 2;
                return false;
            }
            for (var key in adj) {
                if (Object.prototype.hasOwnProperty.call(adj, key) && visit(key)) { return true; }
            }
            return false;
        }
        if (hasCycle("exec")) {
            errors.push({ nodeId: "", message: "执行线绕成圈啦，节点会一直转圈圈的说~" });
        }
        if (hasCycle("bool")) {
            errors.push({ nodeId: "", message: "条件线绕成圈啦，条件会算不出来~" });
        }

        // 没接到事件上的动作 / 流程节点只给提醒，不拦保存
        var reachable = {};
        var eventNode = null;
        for (i = 0; i < graph.nodes.length; i++) {
            if (graph.nodes[i].type === "event") { eventNode = graph.nodes[i]; break; }
        }
        if (eventNode) {
            var execAdj = {};
            for (i = 0; i < validEdges.length; i++) {
                var ee = validEdges[i];
                var of = getPortInfo(nodeDef(nodeMap[ee.from.node].type), ee.from.port, "out");
                if (!of || of.kind !== "exec") { continue; }
                if (!execAdj[ee.from.node]) { execAdj[ee.from.node] = []; }
                execAdj[ee.from.node].push(ee.to.node);
            }
            var stack = [eventNode.id];
            reachable[eventNode.id] = true;
            while (stack.length) {
                var cur = stack.pop();
                var nexts = execAdj[cur] || [];
                for (i = 0; i < nexts.length; i++) {
                    if (!reachable[nexts[i]]) {
                        reachable[nexts[i]] = true;
                        stack.push(nexts[i]);
                    }
                }
            }
            for (i = 0; i < graph.nodes.length; i++) {
                node = graph.nodes[i];
                def = nodeDef(node.type);
                if (!def || !def.execIn) { continue; }
                if (!reachable[node.id]) {
                    warnings.push({ nodeId: node.id, message: "「" + def.title + "」还没接到事件入口上，现在不会执行哦~" });
                }
            }
        }

        return { ok: errors.length === 0, errors: errors, warnings: warnings };
    }

    // ---------- 节点图 → 代码 ----------
    function buildEdgeIndexes(graph) {
        var execOut = {}; // "node:port" -> nextNodeId
        var boolIn = {}; // "node:port" -> sourceNodeId
        var edges = graph.edges || [];
        for (var i = 0; i < edges.length; i++) {
            var e = edges[i];
            var fromNode = findNode(graph, e.from.node);
            if (!fromNode) { continue; }
            var def = nodeDef(fromNode.type);
            var info = getPortInfo(def, e.from.port, "out");
            if (!info) { continue; }
            if (info.kind === "exec") {
                execOut[e.from.node + ":" + e.from.port] = e.to.node;
            } else {
                boolIn[e.to.node + ":" + e.to.port] = e.from.node;
            }
        }
        return { execOut: execOut, boolIn: boolIn };
    }

    function emitCommentLines(lines, comment, indent) {
        var text = str(comment);
        if (!text.trim()) { return; }
        var parts = text.replace(/\r\n?/g, "\n").split("\n");
        for (var i = 0; i < parts.length; i++) {
            lines.push(indent + "// [注释] " + parts[i]);
        }
    }

    // 收集条件分支下面用到的条件节点，生成代码时顺手写一行注释，
    // 节点标题改名后这里也会跟着同步的说~
    function collectConditionNotes(nodeId, idx, graph, visiting, out) {
        if (!nodeId || visiting[nodeId]) { return; }
        var node = findNode(graph, nodeId);
        if (!node) { return; }
        var def = nodeDef(node.type);
        if (!def) { return; }
        visiting[nodeId] = true;
        if (def.boolIns && def.boolIns.length) {
            for (var i = 0; i < def.boolIns.length; i++) {
                collectConditionNotes(idx.boolIn[nodeId + ":" + def.boolIns[i].id], idx, graph, visiting, out);
            }
            visiting[nodeId] = false;
            return;
        }
        if (def.category === "条件") {
            var props = node.props || {};
            var target = "";
            if (node.type === "condItemSelected" || node.type === "condClickedItem") {
                target = str(props.itemId);
            } else if (node.type === "condGroupSelected" || node.type === "condCurrentGroup") {
                target = str(props.groupId);
            }
            var line = def.title || node.type;
            if (target) { line += "（" + target + "）"; }
            var comment = str(node.comment).trim().replace(/\s*\n\s*/g, " ");
            if (comment) { line += " —— " + comment; }
            out.push(line);
        }
        visiting[nodeId] = false;
    }

    function conditionExpression(nodeId, idx, graph, visiting) {
        if (!nodeId) { return "false"; }
        var node = findNode(graph, nodeId);
        if (!node) { return "false"; }
        if (visiting[nodeId]) { return "false"; }
        visiting[nodeId] = true;
        var def = nodeDef(node.type);
        var expr = "false";
        var props = node.props || {};
        if (node.type === "condItemSelected") {
            expr = "已选中(" + jsString(props.itemId) + ")";
        } else if (node.type === "condClickedItem") {
            expr = "clickItem.id === " + jsString(props.itemId);
        } else if (node.type === "condClickedItemSelected") {
            expr = "(clickItem && clickItem.isSelected)";
        } else if (node.type === "condGroupSelected") {
            expr = "列表中已选(" + jsString(props.groupId) + ")";
        } else if (node.type === "condCurrentGroup") {
            expr = "当前列表() === " + jsString(props.groupId);
        } else if (node.type === "condCurrentGroupSelected") {
            expr = "列表中已选(当前列表())";
        } else if (node.type === "logicAnd") {
            var a = conditionExpression(idx.boolIn[nodeId + ":a"], idx, graph, visiting);
            var b = conditionExpression(idx.boolIn[nodeId + ":b"], idx, graph, visiting);
            expr = "(" + a + " && " + b + ")";
        } else if (node.type === "logicOr") {
            var oa = conditionExpression(idx.boolIn[nodeId + ":a"], idx, graph, visiting);
            var ob = conditionExpression(idx.boolIn[nodeId + ":b"], idx, graph, visiting);
            expr = "(" + oa + " || " + ob + ")";
        } else if (node.type === "logicNot") {
            var inner = conditionExpression(idx.boolIn[nodeId + ":value"], idx, graph, visiting);
            expr = "(!(" + inner + "))";
        } else if (def) {
            expr = "false";
        }
        visiting[nodeId] = false;
        return expr;
    }

    function actionStatements(node) {
        var props = node.props || {};
        var lines = [];
        if (node.type === "selectItem") {
            lines.push("选中项(" + jsString(props.itemId) + ", true);");
        } else if (node.type === "selectClickedItem") {
            lines.push("选中项(clickItem.id, true);");
        } else if (node.type === "unselectItem") {
            lines.push("选中项(" + jsString(props.itemId) + ", false);");
        } else if (node.type === "clearGroup") {
            lines.push("清空列表(" + jsString(props.groupId) + ");");
        } else if (node.type === "showGroup") {
            if (str(props.cause).trim()) {
                lines.push("显示列表(" + jsString(props.groupId) + ", " + jsString(props.cause) + ");");
            } else {
                lines.push("显示列表(" + jsString(props.groupId) + ");");
            }
        } else if (node.type === "hideGroup") {
            if (str(props.cause).trim()) {
                lines.push("隐藏列表(" + jsString(props.groupId) + ", " + jsString(props.cause) + ");");
            } else {
                lines.push("隐藏列表(" + jsString(props.groupId) + ");");
            }
        } else if (node.type === "tip") {
            var dur = str(props.duration).trim();
            var color = str(props.color).trim();
            if (dur && color) {
                lines.push("提示(" + jsString(props.text) + ", " + dur + ", " + jsString(color) + ");");
            } else if (dur) {
                lines.push("提示(" + jsString(props.text) + ", " + dur + ");");
            } else if (color) {
                lines.push("提示(" + jsString(props.text) + ", 2000, " + jsString(color) + ");");
            } else {
                lines.push("提示(" + jsString(props.text) + ");");
            }
        } else if (node.type === "mutexGroups") {
            var a = jsString(props.groupIdA);
            var b = jsString(props.groupIdB);
            lines.push("// 分组互斥：" + str(props.groupIdA) + " 和 " + str(props.groupIdB) + " 只能留一个");
            lines.push("if (当前列表() === " + a + " && 列表中已选(" + a + ")) {");
            lines.push("    清空列表(" + b + ");");
            lines.push("}");
            lines.push("if (当前列表() === " + b + " && 列表中已选(" + b + ")) {");
            lines.push("    清空列表(" + a + ");");
            lines.push("}");
        }
        return lines;
    }

    // 生成蓝图对应的源码（交给 zse-mutex-engine.js 检查和执行）
    function generate(graph) {
        graph = normalizeGraph(graph);
        var idx = buildEdgeIndexes(graph);
        var lines = [];
        lines.push("// =========================================================");
        lines.push("// 互斥逻辑蓝图（由蓝图编辑器生成，和蓝图节点一一对应的说~）");
        lines.push("// 每次点选素材时执行一次；应用预设码时也会执行一次。");
        lines.push("// 改完记得点「保存并生效」才会写进本机哦~");
        lines.push("// =========================================================");

        var eventNode = null;
        for (var i = 0; i < graph.nodes.length; i++) {
            if (graph.nodes[i].type === "event") { eventNode = graph.nodes[i]; break; }
        }
        if (!eventNode) {
            lines.push("");
            return lines.join("\n");
        }
        // 只有事件入口、没接任何动作：当成空规则，方便「清空规则」和自定义立绘保持空白~
        if (graph.nodes.length === 1 && !str(eventNode.comment).trim() && !idx.execOut[eventNode.id + ":exec"]) {
            return "";
        }
        if (str(eventNode.comment).trim()) {
            var eventComment = str(eventNode.comment).replace(/\r\n?/g, "\n").split("\n");
            for (i = 0; i < eventComment.length; i++) {
                lines.push("// [事件注释] " + eventComment[i]);
            }
        }
        lines.push("");
        var visited = {};
        var indent = "";

        function emitChain(startNodeId, level) {
            var currentId = startNodeId;
            var pad = "";
            for (var p = 0; p < level; p++) { pad += "    "; }
            while (currentId) {
                if (visited[currentId]) { break; }
                visited[currentId] = true;
                var node = findNode(graph, currentId);
                if (!node) { break; }
                if (node.type === "branch") {
                    emitCommentLines(lines, node.comment, pad);
                    var conditionNotes = [];
                    collectConditionNotes(idx.boolIn[node.id + ":condition"], idx, graph, {}, conditionNotes);
                    for (var cni = 0; cni < conditionNotes.length; cni++) {
                        lines.push(pad + "// [条件] " + conditionNotes[cni]);
                    }
                    var cond = conditionExpression(idx.boolIn[node.id + ":condition"], idx, graph, {});
                    var trueNext = idx.execOut[node.id + ":true"];
                    var falseNext = idx.execOut[node.id + ":false"];
                    lines.push(pad + "if (" + cond + ") {");
                    if (trueNext) {
                        emitChain(trueNext, level + 1);
                    } else {
                        lines.push(pad + "    // 成立这条线还没接动作");
                    }
                    if (falseNext) {
                        lines.push(pad + "} else {");
                        emitChain(falseNext, level + 1);
                    }
                    lines.push(pad + "}");
                    currentId = idx.execOut[node.id + ":next"];
                    continue;
                }
                emitCommentLines(lines, node.comment, pad);
                var stmts = actionStatements(node);
                for (var s = 0; s < stmts.length; s++) {
                    lines.push(pad + stmts[s]);
                }
                currentId = idx.execOut[node.id + ":exec"];
            }
        }

        emitChain(idx.execOut[eventNode.id + ":exec"], 0);
        lines.push("");
        return lines.join("\n");
    }

    // ---------- 代码 → 节点图（词法 + 语法解析） ----------
    function tokenize(source) {
        var tokens = [];
        var comments = [];
        var i = 0;
        var len = source.length;
        var line = 1;
        var col = 1;
        var canStartRegex = true;

        function advanceOne() {
            var ch = source.charAt(i);
            i++;
            if (ch === "\n") { line++; col = 1; } else { col++; }
            return ch;
        }
        function isIdentStart(code) {
            return (code >= 65 && code <= 90) || (code >= 97 && code <= 122)
                || code === 95 || code === 36 || code >= 0x80;
        }
        function isIdentPart(code) {
            return isIdentStart(code) || (code >= 48 && code <= 57);
        }
        function fail(msg, atLine, atCol) {
            var err = new Error(msg);
            err.zseLine = atLine || line;
            err.zseCol = atCol || col;
            throw err;
        }

        while (i < len) {
            var ch = source.charAt(i);
            var next = source.charAt(i + 1);
            if (ch === " " || ch === "\t" || ch === "\r" || ch === "\n" || ch === "\uFEFF") {
                advanceOne();
                continue;
            }
            // 行注释
            if (ch === "/" && next === "/") {
                var cs = i;
                while (i < len && source.charAt(i) !== "\n") { advanceOne(); }
                comments.push({ text: source.slice(cs + 2, i), start: cs, end: i });
                continue;
            }
            // 块注释
            if (ch === "/" && next === "*") {
                var bs = i;
                var cLine = line;
                advanceOne(); advanceOne();
                var closed = false;
                while (i < len) {
                    if (source.charAt(i) === "*" && source.charAt(i + 1) === "/") {
                        advanceOne(); advanceOne(); closed = true; break;
                    }
                    advanceOne();
                }
                if (!closed) { fail("块注释没有闭合（少了结尾的 */）", cLine, 1); }
                comments.push({ text: source.slice(bs + 2, i - 2), start: bs, end: i, block: true });
                continue;
            }
            // 字符串
            if (ch === "\"" || ch === "'") {
                var quote = ch;
                var startLine = line;
                var startCol = col;
                var sStart = i;
                advanceOne();
                var val = "";
                var sClosed = false;
                while (i < len) {
                    var sc = source.charAt(i);
                    if (sc === "\\") {
                        advanceOne();
                        if (i >= len) { break; }
                        var esc = source.charAt(i);
                        var map = { n: "\n", r: "\r", t: "\t", "\\": "\\", "\"": "\"", "'": "'", "/": "/" };
                        val += (map[esc] !== undefined ? map[esc] : esc);
                        advanceOne();
                        continue;
                    }
                    if (sc === quote) { advanceOne(); sClosed = true; break; }
                    if (sc === "\n") { break; }
                    val += sc;
                    advanceOne();
                }
                if (!sClosed) { fail("字符串没有闭合（少了结尾的 " + quote + "）", startLine, startCol); }
                tokens.push({ type: "string", value: val, line: startLine, col: startCol, start: sStart, end: i });
                canStartRegex = false;
                continue;
            }
            // 模板字符串：蓝图用不到，遇到直接提示
            if (ch === "`") {
                fail("蓝图模式暂时不认模板字符串（`...`），先用普通字符串引号吧~", line, col);
            }
            // 数字
            if (ch >= "0" && ch <= "9") {
                var nStart = i;
                var nLine = line;
                var nCol = col;
                advanceOne();
                while (i < len && /[0-9.]/.test(source.charAt(i))) { advanceOne(); }
                tokens.push({ type: "number", value: Number(source.slice(nStart, i)), line: nLine, col: nCol, start: nStart, end: i });
                canStartRegex = false;
                continue;
            }
            // 标识符（支持中文）
            if (isIdentStart(source.charCodeAt(i))) {
                var wStart = i;
                var wLine = line;
                var wCol = col;
                advanceOne();
                while (i < len && isIdentPart(source.charCodeAt(i))) { advanceOne(); }
                var word = source.slice(wStart, i);
                tokens.push({ type: "ident", value: word, line: wLine, col: wCol, start: wStart, end: i });
                canStartRegex = !!REGEX_PREFIX_KEYWORDS[word];
                continue;
            }
            // 运算符和标点（按最长匹配）
            var three = source.substr(i, 3);
            var two = source.substr(i, 2);
            var op = "";
            if (three === "===" || three === "!==") { op = three; }
            else if (two === "==" || two === "!=" || two === ">=" || two === "<=" || two === "&&" || two === "||" || two === "=>" || two === "++" || two === "--" || two === "+=" || two === "-=") { op = two; }
            if (op) {
                var oLine = line;
                var oCol = col;
                var oStart = i;
                advanceOne(); advanceOne();
                if (op.length === 3) { advanceOne(); }
                tokens.push({ type: "punct", value: op, line: oLine, col: oCol, start: oStart, end: i });
                canStartRegex = true;
                continue;
            }
            if ("(){}[],;:?.+-*/%<>!=&|".indexOf(ch) >= 0) {
                var pLine = line;
                var pCol = col;
                var pStart = i;
                advanceOne();
                tokens.push({ type: "punct", value: ch, line: pLine, col: pCol, start: pStart, end: i });
                canStartRegex = true;
                continue;
            }
            fail("蓝图模式不认识的字符：" + ch, line, col);
        }
        return { tokens: tokens, comments: comments };
    }

    function parseSourceToAst(source) {
        var norm = String(source == null ? "" : source).replace(/\r\n?/g, "\n");
        // 蓝图生成的源码 / 常见手写源码都可能是整段函数，先把最外层 function(...){ ... } 剥掉
        var trimmed = norm.trim();
        var wrapper = /^(?:async\s+)?function\s*[A-Za-z0-9_$\u0080-\uffff]*\s*\([^)]*\)\s*\{([\s\S]*)\}\s*;?\s*$/.exec(trimmed);
        if (wrapper) {
            norm = wrapper[1];
        } else {
            var arrow1 = /^\([^)]*\)\s*=>\s*\{([\s\S]*)\}\s*;?\s*$/.exec(trimmed);
            var arrow2 = /^[A-Za-z_$\u0080-\uffff][A-Za-z0-9_$\u0080-\uffff]*\s*=>\s*\{([\s\S]*)\}\s*;?\s*$/.exec(trimmed);
            if (arrow1) { norm = arrow1[1]; }
            else if (arrow2) { norm = arrow2[1]; }
        }
        var lex = tokenize(norm);
        var tokens = lex.tokens;
        var pos = 0;

        function peek(offset) { return tokens[pos + (offset || 0)] || null; }
        function isPunct(value, offset) {
            var t = peek(offset);
            return !!(t && t.type === "punct" && t.value === value);
        }
        function isIdent(value, offset) {
            var t = peek(offset);
            return !!(t && t.type === "ident" && (value === undefined || t.value === value));
        }
        function consumePunct(value) {
            if (isPunct(value)) { pos++; return true; }
            return false;
        }
        function expectPunct(value) {
            var t = peek();
            if (!t || t.type !== "punct" || t.value !== value) {
                throw parseError("这里应该是「" + value + "」", t);
            }
            pos++;
            return t;
        }
        function parseError(msg, token) {
            var err = new Error(msg);
            err.zseLine = token ? token.line : (tokens.length ? tokens[tokens.length - 1].line : 1);
            err.zseCol = token ? token.col : 1;
            return err;
        }
        function nodeLoc(startToken, endToken) {
            return {
                start: startToken ? startToken.start : 0,
                end: endToken ? endToken.end : 0,
                line: startToken ? startToken.line : 1
            };
        }

        function parseProgram() {
            var stmts = [];
            while (pos < tokens.length) {
                if (consumePunct(";")) { continue; }
                stmts.push(parseStatement());
            }
            return stmts;
        }

        function parseBlockOrStatement() {
            if (isPunct("{")) {
                consumePunct("{");
                var list = [];
                while (pos < tokens.length && !isPunct("}")) {
                    if (consumePunct(";")) { continue; }
                    list.push(parseStatement());
                }
                expectPunct("}");
                return list;
            }
            return [parseStatement()];
        }

        function parseStatement() {
            var startTok = peek();
            if (isIdent("if")) {
                pos++;
                expectPunct("(");
                var testStart = peek();
                var test = parseExpression();
                var testEnd = tokens[pos - 1];
                expectPunct(")");
                var cons = parseBlockOrStatement();
                var alt = [];
                if (isIdent("else")) {
                    pos++;
                    alt = parseBlockOrStatement();
                }
                return {
                    type: "If",
                    test: test,
                    consequent: cons,
                    alternate: alt,
                    loc: nodeLoc(startTok, tokens[pos - 1]),
                    testLoc: nodeLoc(testStart, testEnd)
                };
            }
            if (isPunct("{")) {
                return { type: "Block", body: parseBlockOrStatement(), loc: nodeLoc(startTok, tokens[pos - 1]) };
            }
            var expr = parseExpression();
            consumePunct(";");
            return { type: "Expr", expr: expr, loc: nodeLoc(startTok, tokens[pos - 1]) };
        }

        function parseExpression() { return parseOr(); }
        function parseOr() {
            var left = parseAnd();
            while (isPunct("||")) {
                var op = tokens[pos++];
                var right = parseAnd();
                left = { type: "Binary", op: "||", left: left, right: right, line: op.line };
            }
            return left;
        }
        function parseAnd() {
            var left = parseEquality();
            while (isPunct("&&")) {
                var op = tokens[pos++];
                var right = parseEquality();
                left = { type: "Binary", op: "&&", left: left, right: right, line: op.line };
            }
            return left;
        }
        function parseEquality() {
            var left = parseUnary();
            while (isPunct("===") || isPunct("==") || isPunct("!==") || isPunct("!=")) {
                var op = tokens[pos++];
                var right = parseUnary();
                left = { type: "Binary", op: op.value, left: left, right: right, line: op.line };
            }
            return left;
        }
        function parseUnary() {
            if (isPunct("!")) {
                var op = tokens[pos++];
                return { type: "Unary", op: "!", arg: parseUnary(), line: op.line };
            }
            return parsePrimary();
        }
        function parsePrimary() {
            var t = peek();
            if (!t) { throw parseError("代码还没写完，少了表达式", t); }
            var atom = null;
            if (t.type === "string" || t.type === "number") {
                pos++;
                atom = { type: "Literal", value: t.value, valueType: t.type, line: t.line };
            } else if (t.type === "ident") {
                if (t.value === "true" || t.value === "false") {
                    pos++;
                    atom = { type: "Literal", value: t.value === "true", valueType: "boolean", line: t.line };
                } else if (t.value === "null") {
                    pos++;
                    atom = { type: "Literal", value: null, valueType: "null", line: t.line };
                } else {
                    pos++;
                    if (isPunct("(")) {
                        pos++;
                        var args = [];
                        if (!isPunct(")")) {
                            while (pos < tokens.length) {
                                args.push(parseExpression());
                                if (consumePunct(",")) { continue; }
                                break;
                            }
                        }
                        expectPunct(")");
                        atom = { type: "Call", name: t.value, args: args, line: t.line };
                    } else {
                        atom = { type: "Ident", name: t.value, line: t.line };
                    }
                }
            } else if (isPunct("(")) {
                pos++;
                var inner = parseExpression();
                expectPunct(")");
                atom = { type: "Paren", expr: inner, line: t.line };
            } else {
                throw parseError("蓝图模式不认这里的写法", t);
            }
            // 成员访问：clickItem.id / clickItem.addTarget.theTitle.innerText 这类*
            while (isPunct(".") || isPunct("?.")) {
                var dot = tokens[pos++];
                var prop = peek();
                if (!prop || prop.type !== "ident") {
                    throw parseError("点号后面应该跟属性名", prop);
                }
                pos++;
                atom = { type: "Member", object: atom, property: prop.value, line: dot.line };
            }
            return atom;
        }

        var ast = parseProgram();
        return { ast: ast, comments: lex.comments, source: norm };
    }

    // 从 AST 里读取字面量参数
    function literalArg(arg) {
        if (!arg) { return { ok: true, value: undefined, missing: true }; }
        if (arg.type === "Paren") { return literalArg(arg.expr); }
        if (arg.type === "Literal") { return { ok: true, value: arg.value }; }
        return { ok: false, value: undefined };
    }

    function callArgStrings(call) {
        var values = [];
        for (var i = 0; i < call.args.length; i++) {
            var lit = literalArg(call.args[i]);
            if (!lit.ok) { return null; }
            values.push(lit.missing ? undefined : lit.value);
        }
        return values;
    }

    // 识别 `当前列表() === "x"` / `"x" === 当前列表()`，支持 == / ===
    function matchCurrentGroupEquality(expr, negate) {
        if (!expr) { return null; }
        if (expr.type === "Paren") { return matchCurrentGroupEquality(expr.expr, negate); }
        if (expr.type === "Unary" && expr.op === "!") {
            return matchCurrentGroupEquality(expr.arg, !negate);
        }
        if (expr.type !== "Binary") { return null; }
        var op = expr.op;
        if (op === "!==" || op === "!=") { negate = !negate; }
        else if (op !== "===" && op !== "==") { return null; }
        var a = expr.left;
        var b = expr.right;
        if (a && a.type === "Call" && a.name === "当前列表" && a.args.length === 0) {
            var lb = literalArg(b);
            if (lb.ok && typeof lb.value === "string") { return { groupId: lb.value, negate: !!negate }; }
        }
        if (b && b.type === "Call" && b.name === "当前列表" && b.args.length === 0) {
            var la = literalArg(a);
            if (la.ok && typeof la.value === "string") { return { groupId: la.value, negate: !!negate }; }
        }
        return null;
    }

    // 把 clickItem.addTarget.theTitle.innerText 这类成员访问拍成字符串，方便和字面量比较
    function memberPath(expr) {
        if (!expr) { return ""; }
        if (expr.type === "Paren") { return memberPath(expr.expr); }
        if (expr.type === "Ident") { return expr.name; }
        if (expr.type === "Member") {
            var base = memberPath(expr.object);
            return base ? (base + "." + expr.property) : "";
        }
        return "";
    }

    function equalityLiteral(expr, pathMatcher) {
        // 识别 pathMatcher(左侧/右侧) == "字符串"
        if (!expr || expr.type === "Paren") { return expr ? equalityLiteral(expr.expr, pathMatcher) : null; }
        if (expr.type === "Unary" && expr.op === "!") {
            var innerNeg = equalityLiteral(expr.arg, pathMatcher);
            if (innerNeg) { innerNeg.negate = !innerNeg.negate; }
            return innerNeg;
        }
        if (expr.type !== "Binary") { return null; }
        var op = expr.op;
        if (op === "!==" || op === "!=") { /* negate */ }
        else if (op === "===" || op === "==") { /* positive */ }
        else { return null; }
        var other = null;
        var hit = false;
        if (pathMatcher(memberPath(expr.left))) { hit = true; other = expr.right; }
        else if (pathMatcher(memberPath(expr.right))) { hit = true; other = expr.left; }
        if (!hit) { return null; }
        var lit = literalArg(other);
        if (!lit.ok || typeof lit.value !== "string") { return null; }
        return { value: lit.value, negate: op === "!==" || op === "!=" };
    }

    function matchClickItemEquality(expr) {
        return equalityLiteral(expr, function (path) { return path === "clickItem.id"; });
    }

    function isCurrentListReference(expr) {
        if (!expr) { return false; }
        if (expr.type === "Paren") { return isCurrentListReference(expr.expr); }
        if (expr.type === "Call" && expr.name === "当前列表" && expr.args.length === 0) { return true; }
        if (expr.type === "Member") {
            var path = memberPath(expr);
            return path === "clickItem.addTarget.id"
                || path === "clickItem.addTarget.theTitle.innerText"
                || path === "clickItem.theTitle.innerText";
        }
        return false;
    }

    // 旧立绘常用 clickItem.addTarget.theTitle.innerText 判断点击的分组，
    // 这里统一映射到「当前点选的分组是」节点（生成 当前列表() === id，更稳定）~
    function matchClickedGroupTitleEquality(expr) {
        var hit = equalityLiteral(expr, function (path) {
            return path === "clickItem.addTarget.theTitle.innerText"
                || path === "clickItem.addTarget.id"
                || path === "clickItem.theTitle.innerText";
        });
        return hit ? { groupId: hit.value, negate: hit.negate } : null;
    }

    // 手写 / 旧版默认规则里常见的 clickItem && clickItem.isSelected：
    // 拆成「有点击对象 + 被点元素已勾选」两个片段，整理 && 条件时合并成一个蓝图条件节点~
    function unwrapParenExpr(expr) {
        while (expr && expr.type === "Paren") { expr = expr.expr; }
        return expr;
    }

    function isClickItemIdent(expr) {
        var e = unwrapParenExpr(expr);
        return !!(e && e.type === "Ident" && e.name === "clickItem");
    }

    function isClickedItemSelectedExpr(expr) {
        var e = unwrapParenExpr(expr);
        if (!e) { return false; }
        if (e.type === "Member" && memberPath(e) === "clickItem.isSelected") { return true; }
        if (e.type === "Binary" && e.op === "&&") {
            return (isClickItemIdent(e.left) && isClickedItemSelectedExpr(e.right))
                || (isClickItemIdent(e.right) && isClickedItemSelectedExpr(e.left));
        }
        return false;
    }

    function isClickedItemIdExpr(expr) {
        var e = unwrapParenExpr(expr);
        return !!(e && e.type === "Member" && memberPath(e) === "clickItem.id");
    }

    // 识别"列表选中项 / getListSelectStateByID 是否为空"的比较
    function matchGroupSelectedNullCheck(expr) {
        // 返回 { groupId, negate } 或 null
        function check(node, negate) {
            if (!node) { return null; }
            if (node.type === "Paren") { return check(node.expr, negate); }
            if (node.type === "Unary" && node.op === "!") { return check(node.arg, !negate); }
            if (node.type !== "Binary") { return null; }
            var op = node.op;
            if (op === "!==" || op === "!=") { /* not null -> selected */ }
            else if (op === "===" || op === "==") { negate = !negate; }
            else { return null; }
            var call = null;
            var other = null;
            if (node.left && node.left.type === "Call") { call = node.left; other = node.right; }
            else if (node.right && node.right.type === "Call") { call = node.right; other = node.left; }
            if (!call || !other) { return null; }
            if (call.name !== "列表选中项" && call.name !== "getListSelectStateByID") { return null; }
            var lit = literalArg(other);
            if (!lit.ok || lit.value !== null) { return null; }
            var args = callArgStrings(call);
            if (!args || typeof args[0] !== "string") { return null; }
            return { groupId: args[0], negate: !!negate };
        }
        return check(expr, false);
    }

    function matchIfMutexClear(ifStmt) {
        // 识别 if (当前列表() === "A" && 列表中已选("A")) { 清空列表("B"); }
        if (!ifStmt || ifStmt.type !== "If") { return null; }
        if (ifStmt.alternate && ifStmt.alternate.length) { return null; }
        if (!ifStmt.consequent || ifStmt.consequent.length !== 1) { return null; }
        var only = ifStmt.consequent[0];
        if (!only || only.type !== "Expr" || !only.expr || only.expr.type !== "Call") { return null; }
        if (!isClearCall(only.expr)) { return null; }
        var clearArgs = callArgStrings(only.expr);
        if (!clearArgs || typeof clearArgs[0] !== "string") { return null; }
        var clearedGroup = clearArgs[0];
        var test = ifStmt.test;
        if (test && test.type === "Paren") { test = test.expr; }
        if (!test || test.type !== "Binary" || test.op !== "&&") { return null; }
        var cur = matchCurrentGroupEquality(test.left, false) || matchClickedGroupTitleEquality(test.left);
        if (!cur || cur.negate) {
            cur = matchCurrentGroupEquality(test.right, false) || matchClickedGroupTitleEquality(test.right);
            if (!cur || cur.negate) { return null; }
        }
        var sel = matchGroupSelectedCall(test.left) || matchGroupSelectedCall(test.right);
        if (!sel) { return null; }
        if (cur.groupId !== sel) { return null; }
        return { quard: cur.groupId, cleared: clearedGroup };
    }

    function isClearCall(call) {
        return !!(call && call.type === "Call" && (call.name === "清空列表" || call.name === "clearTheRowListState"));
    }

    function matchGroupSelectedCall(expr) {
        if (!expr) { return null; }
        if (expr.type === "Paren") { return matchGroupSelectedCall(expr.expr); }
        if (expr.type !== "Call") { return null; }
        if (expr.name !== "列表中已选" && expr.name !== "getListSelectStateByID") { return null; }
        var args = callArgStrings(expr);
        if (!args || typeof args[0] !== "string") { return null; }
        return args[0];
    }
    function matchElementSelectedCall(expr) {
        if (!expr) { return null; }
        if (expr.type === "Paren") { return matchElementSelectedCall(expr.expr); }
        if (expr.type !== "Call") { return null; }
        if (expr.name !== "已选中" && expr.name !== "getItemStateByID") { return null; }
        var args = callArgStrings(expr);
        if (!args || typeof args[0] !== "string") { return null; }
        return args[0];
    }

    // AST → 节点图
    function astToGraph(ast, options) {
        var graph = createEmptyGraph();
        var eventNode = graph.nodes[0];
        var ctx = options || {};

        function addNode(type, props, loc) {
            var node = ensureNodeProps({
                id: nextNodeId(graph),
                type: type,
                x: 0,
                y: 0,
                comment: takeNodeComment(loc),
                props: props || {}
            });
            graph.nodes.push(node);
            return node;
        }

        // 只取紧挨着语句上方的 [注释] 行（蓝图生成时打的标记），普通注释不当节点注释
        function takeNodeComment(loc) {
            if (!loc || !ctx.comments || !ctx.comments.length) { return ""; }
            var parts = [];
            var cursor = loc.start;
            for (var i = ctx.comments.length - 1; i >= 0; i--) {
                var c = ctx.comments[i];
                if (c.end > cursor) { continue; }
                if (c.start < (ctx.lastEnd || 0)) { break; }
                // 注释和语句之间只能有空白（或其它紧邻的 [注释] 行）
                var between = ctx.source.slice(c.end, cursor);
                if (/[^\s]/.test(between)) { break; }
                var m = /^\s*\[注释\]\s?(.*)$/.exec(c.text);
                if (m) {
                    parts.unshift(m[1]);
                    cursor = c.start;
                    ctx.lastEnd = c.start;
                    continue;
                }
                // 普通注释不往更上面翻了，免得把别的节点注释捡过来
                break;
            }
            return parts.join("\n");
        }

        function connect(fromNodeId, fromPort, toNodeId, toPort) {
            graph.edges.push({
                from: { node: fromNodeId, port: fromPort },
                to: { node: toNodeId, port: toPort }
            });
        }

        function fail(node, message) {
            var err = new Error(message);
            err.zseLine = node && node.line ? node.line : 1;
            throw err;
        }

        function buildCondition(expr) {
            if (!expr) { fail(null, "条件分支缺少条件表达式"); }
            if (expr.type === "Paren") { return buildCondition(expr.expr); }
            if (isClickedItemSelectedExpr(expr)) {
                return addNode("condClickedItemSelected");
            }
            if (expr.type === "Unary" && expr.op === "!") {
                var notNode = addNode("logicNot");
                var inner = buildCondition(expr.arg);
                connect(inner.id, "value", notNode.id, "value");
                return notNode;
            }
            if (expr.type === "Binary") {
                if (expr.op === "||") {
                    var orLogic = addNode("logicOr");
                    var oa = buildCondition(expr.left);
                    var ob = buildCondition(expr.right);
                    connect(oa.id, "value", orLogic.id, "a");
                    connect(ob.id, "value", orLogic.id, "b");
                    return orLogic;
                }
                if (expr.op === "&&") {
                    // 把连续的 && 拆开，顺手把 clickItem && clickItem.isSelected 合并成一个条件节点~
                    var operands = [];
                    (function collectAnd(e) {
                        var u = unwrapParenExpr(e);
                        if (u && u.type === "Binary" && u.op === "&&") {
                            collectAnd(u.left);
                            collectAnd(u.right);
                        } else {
                            operands.push(e);
                        }
                    })(expr);
                    var hasClickedSelected = false;
                    for (var oi = 0; oi < operands.length; oi++) {
                        if (isClickedItemSelectedExpr(operands[oi])) { hasClickedSelected = true; break; }
                    }
                    var builtParts = [];
                    for (var pi = 0; pi < operands.length; pi++) {
                        var part = operands[pi];
                        if (hasClickedSelected && isClickItemIdent(part)) { continue; }
                        if (isClickedItemSelectedExpr(part)) {
                            builtParts.push(addNode("condClickedItemSelected"));
                        } else {
                            builtParts.push(buildCondition(part));
                        }
                    }
                    if (!builtParts.length) {
                        fail(expr, "蓝图模式暂时认不出这个条件写法（第 " + (expr.line || 1) + " 行）");
                    }
                    var combined = builtParts[0];
                    for (var bi = 1; bi < builtParts.length; bi++) {
                        var andLogic = addNode("logicAnd");
                        connect(combined.id, "value", andLogic.id, "a");
                        connect(builtParts[bi].id, "value", andLogic.id, "b");
                        combined = andLogic;
                    }
                    return combined;
                }
                // a === "x" / 当前列表() === "x"
                var cur = matchCurrentGroupEquality(expr, false);
                if (cur) {
                    if (cur.negate) {
                        var curNot = addNode("logicNot");
                        var curCond = addNode("condCurrentGroup", { groupId: cur.groupId });
                        connect(curCond.id, "value", curNot.id, "value");
                        return curNot;
                    }
                    return addNode("condCurrentGroup", { groupId: cur.groupId });
                }
                var nullCheck = matchGroupSelectedNullCheck(expr);
                if (nullCheck) {
                    if (nullCheck.negate) {
                        var gNot = addNode("logicNot");
                        var gCond = addNode("condGroupSelected", { groupId: nullCheck.groupId });
                        connect(gCond.id, "value", gNot.id, "value");
                        return gNot;
                    }
                    return addNode("condGroupSelected", { groupId: nullCheck.groupId });
                }
                // clickItem.id == "元素 id"：这次点的是不是某个元素
                var clickedItem = matchClickItemEquality(expr);
                if (clickedItem) {
                    if (clickedItem.negate) {
                        var ciNot = addNode("logicNot");
                        var ciCond = addNode("condClickedItem", { itemId: clickedItem.value });
                        connect(ciCond.id, "value", ciNot.id, "value");
                        return ciNot;
                    }
                    return addNode("condClickedItem", { itemId: clickedItem.value });
                }
                // clickItem.addTarget.theTitle.innerText == "分组"：旧立绘判断点击分组的老写法
                var clickedGroup = matchClickedGroupTitleEquality(expr);
                if (clickedGroup) {
                    if (clickedGroup.negate) {
                        var cgNot = addNode("logicNot");
                        var cgCond = addNode("condCurrentGroup", { groupId: clickedGroup.groupId });
                        connect(cgCond.id, "value", cgNot.id, "value");
                        return cgNot;
                    }
                    return addNode("condCurrentGroup", { groupId: clickedGroup.groupId });
                }
                // 条件函数和 true / false 比较：直接当条件或取反处理
                if (expr.op === "===" || expr.op === "==" || expr.op === "!==" || expr.op === "!=") {
                    var boolLit = null;
                    var otherExpr = null;
                    if (expr.right && expr.right.type === "Literal" && typeof expr.right.value === "boolean") {
                        boolLit = expr.right.value;
                        otherExpr = expr.left;
                    } else if (expr.left && expr.left.type === "Literal" && typeof expr.left.value === "boolean") {
                        boolLit = expr.left.value;
                        otherExpr = expr.right;
                    }
                    if (boolLit !== null) {
                        var isEqualOp = expr.op === "===" || expr.op === "==";
                        var wantTruthy = isEqualOp ? boolLit : !boolLit;
                        var builtOther = buildCondition(otherExpr);
                        if (!wantTruthy) {
                            var bNot = addNode("logicNot");
                            connect(builtOther.id, "value", bNot.id, "value");
                            return bNot;
                        }
                        return builtOther;
                    }
                }
                fail(expr, "蓝图模式暂时只认分组 / 元素条件比较，这种比较写法还没支持（第 " + (expr.line || 1) + " 行）");
            }
            if (expr.type === "Call") {
                // 列表中已选(当前列表())：不指定分组，跟着这次点击的分组走~
                if ((expr.name === "列表中已选" || expr.name === "getListSelectStateByID")
                    && expr.args.length === 1
                    && isCurrentListReference(expr.args[0])) {
                    return addNode("condCurrentGroupSelected", {});
                }
                var elemId = matchElementSelectedCall(expr);
                if (elemId !== null) {
                    return addNode("condItemSelected", { itemId: elemId });
                }
                var groupId = matchGroupSelectedCall(expr);
                if (groupId !== null) {
                    return addNode("condGroupSelected", { groupId: groupId });
                }
                fail(expr, "蓝图模式不认识条件函数「" + expr.name + "」（第 " + (expr.line || 1) + " 行）");
            }
            fail(expr, "蓝图模式暂时认不出这个条件写法（第 " + (expr.line || 1) + " 行）");
            return null;
        }

        function callNameOf(stmt) {
            if (stmt && stmt.type === "Expr" && stmt.expr && stmt.expr.type === "Call") {
                return stmt.expr.name;
            }
            return "";
        }

        function actionFromCall(call, loc) {
            var name = call.name;
            // 手写 / 旧版默认规则里的 选中项(clickItem.id, true)：不是固定 id，单独映射成「重新勾选这次点击的元素」节点~
            if ((name === "选中项" || name === "selectItemByID")
                && call.args && call.args.length >= 1 && isClickedItemIdExpr(call.args[0])) {
                var wantSelect = true;
                if (call.args.length > 1) {
                    var flagLit = literalArg(call.args[1]);
                    if (!flagLit.ok || (flagLit.value !== undefined && typeof flagLit.value !== "boolean")) {
                        fail(call, "「" + name + "」的参数要写成字符串 / 数字 / 布尔值这类固定值（第 " + (call.line || 1) + " 行）");
                    }
                    if (flagLit.value !== undefined) { wantSelect = !!flagLit.value; }
                }
                if (wantSelect) {
                    return addNode("selectClickedItem", {}, loc);
                }
                fail(call, "蓝图模式暂时只认重新勾选这次点击的元素（第二个参数写 true 的说~）");
            }
            var args = callArgStrings(call);
            if (!args) {
                fail(call, "「" + call.name + "」的参数要写成字符串 / 数字 / 布尔值这类固定值（第 " + (call.line || 1) + " 行）");
            }
            var node;
            if (name === "选中项" || name === "selectItemByID") {
                if (typeof args[0] !== "string") {
                    fail(call, "「" + name + "」第一个参数要填元素 id 字符串（第 " + (call.line || 1) + " 行）");
                }
                var selected = (args.length > 1 && args[1] !== undefined) ? !!args[1] : true;
                node = addNode(selected ? "selectItem" : "unselectItem", { itemId: args[0] }, loc);
            } else if (name === "清空列表" || name === "clearTheRowListState") {
                if (typeof args[0] !== "string") {
                    fail(call, "「" + name + "」要填分组 id 字符串（第 " + (call.line || 1) + " 行）");
                }
                node = addNode("clearGroup", { groupId: args[0] }, loc);
            } else if (name === "显示列表" || name === "隐藏列表") {
                if (typeof args[0] !== "string") {
                    fail(call, "「" + name + "」要填分组 id 字符串（第 " + (call.line || 1) + " 行）");
                }
                node = addNode(name === "显示列表" ? "showGroup" : "hideGroup", {
                    groupId: args[0],
                    cause: args[1] === undefined ? "" : str(args[1])
                }, loc);
            } else if (name === "changeTheRowListState") {
                if (typeof args[0] !== "string") {
                    fail(call, "「" + name + "」要填分组 id 字符串（第 " + (call.line || 1) + " 行）");
                }
                var show = (args.length > 2 && args[2] !== undefined) ? !!args[2] : true;
                node = addNode(show ? "showGroup" : "hideGroup", {
                    groupId: args[0],
                    cause: args[1] === undefined || args[1] === null ? "" : str(args[1])
                }, loc);
            } else if (name === "提示" || name === "tip") {
                if (typeof args[0] !== "string") {
                    fail(call, "「" + name + "」要填提示文字字符串（第 " + (call.line || 1) + " 行）");
                }
                node = addNode("tip", {
                    text: args[0],
                    duration: args[1] === undefined ? "" : str(args[1]),
                    color: args[2] === undefined ? "" : str(args[2])
                }, loc);
            } else {
                fail(call, "蓝图模式还不认识函数「" + name + "」（第 " + (call.line || 1) + " 行）");
            }
            return node;
        }

        // 把一段语句串成执行线；currentOut 是上一条线的输出口
        function buildSequence(stmts, currentOut, stopIndex) {
            var index = 0;
            while (index < stmts.length) {
                var stmt = stmts[index];
                if (stmt.type === "Block") {
                    var sub = buildSequence(stmt.body, currentOut, stmt.body.length);
                    currentOut = sub.out;
                    index++;
                    continue;
                }
                if (stmt.type === "If") {
                    // 先看是不是一对「分组互斥」写法
                    var pair = matchIfMutexClear(stmt);
                    var nextStmt = stmts[index + 1];
                    if (pair && nextStmt && nextStmt.type === "If") {
                        var pair2 = matchIfMutexClear(nextStmt);
                        if (pair2 && pair2.quard === pair.cleared && pair2.cleared === pair.quard) {
                            var mutex = addNode("mutexGroups", {
                                groupIdA: pair.quard,
                                groupIdB: pair.cleared
                            }, stmt.loc);
                            connect(currentOut.node, currentOut.port, mutex.id, "exec");
                            currentOut = { node: mutex.id, port: "exec" };
                            index += 2;
                            continue;
                        }
                    }
                    var branch = addNode("branch", {}, stmt.loc);
                    connect(currentOut.node, currentOut.port, branch.id, "exec");
                    var condNode = buildCondition(stmt.test);
                    connect(condNode.id, "value", branch.id, "condition");
                    buildSequence(stmt.consequent, { node: branch.id, port: "true" }, stmt.consequent.length);
                    buildSequence(stmt.alternate || [], { node: branch.id, port: "false" }, (stmt.alternate || []).length);
                    currentOut = { node: branch.id, port: "next" };
                    index++;
                    continue;
                }
                if (stmt.type === "Expr") {
                    if (!stmt.expr || stmt.expr.type !== "Call") {
                        fail(stmt, "蓝图模式只认函数调用语句（第 " + stmt.loc.line + " 行）");
                    }
                    var act = actionFromCall(stmt.expr, stmt.loc);
                    connect(currentOut.node, currentOut.port, act.id, "exec");
                    currentOut = { node: act.id, port: "exec" };
                    index++;
                    continue;
                }
                fail(stmt, "蓝图模式不认这种语句（第 " + (stmt.loc ? stmt.loc.line : 1) + " 行）");
            }
            return { out: currentOut };
        }

        buildSequence(ast, { node: eventNode.id, port: "exec" });
        autoLayout(graph);
        return graph;
    }

    function parse(source, options) {
        var text = String(source == null ? "" : source);
        if (!text.trim()) {
            return { ok: true, graph: createEmptyGraph(), errors: [] };
        }
        try {
            var parsed = parseSourceToAst(text);
            var graph = astToGraph(parsed.ast, {
                source: parsed.source,
                comments: parsed.comments
            });
            // 事件节点的注释是单独打标记的，这里顺手捡回来~
            var eventComments = [];
            for (var ci = 0; ci < parsed.comments.length; ci++) {
                var cm = /^\s*\[事件注释\]\s?(.*)$/.exec(parsed.comments[ci].text || "");
                if (cm) { eventComments.push(cm[1]); }
            }
            if (eventComments.length) {
                for (var ni = 0; ni < graph.nodes.length; ni++) {
                    if (graph.nodes[ni].type === "event") {
                        graph.nodes[ni].comment = eventComments.join("\n");
                        break;
                    }
                }
            }
            return { ok: true, graph: graph, errors: [] };
        } catch (err) {
            return {
                ok: false,
                graph: null,
                errors: [{
                    line: err && err.zseLine ? err.zseLine : 1,
                    column: err && err.zseCol ? err.zseCol : 1,
                    message: "蓝图转换失败：" + ((err && err.message) ? err.message : String(err))
                        + "（蓝图模式只认由蓝图生成或几种常见写法，复杂代码可以继续在代码模式里编辑的说~）"
                }]
            };
        }
    }

    // ---------- 自动排列布局（解析出来的图、示例图、点「整理布局」时用） ----------
    function autoLayout(graph) {
        if (!graph || !graph.nodes || !graph.nodes.length) { return graph; }
        var nodeMap = {};
        var i;
        for (i = 0; i < graph.nodes.length; i++) { nodeMap[graph.nodes[i].id] = graph.nodes[i]; }
        // 按有向边算最长层级（exec 和 bool 边都算），无边或成环时兜底为 0
        var incoming = {};
        var outgoing = {};
        for (i = 0; i < graph.edges.length; i++) {
            var e = graph.edges[i];
            if (!nodeMap[e.from.node] || !nodeMap[e.to.node]) { continue; }
            if (!incoming[e.to.node]) { incoming[e.to.node] = []; }
            incoming[e.to.node].push(e.from.node);
            if (!outgoing[e.from.node]) { outgoing[e.from.node] = []; }
            outgoing[e.from.node].push(e.to.node);
        }
        var depthCache = {};
        var visiting = {};
        function depthOf(id) {
            if (depthCache[id] !== undefined) { return depthCache[id]; }
            if (visiting[id]) { return 0; }
            visiting[id] = true;
            var preds = incoming[id] || [];
            var max = 0;
            for (var p = 0; p < preds.length; p++) {
                var d = depthOf(preds[p]) + 1;
                if (d > max) { max = d; }
            }
            visiting[id] = false;
            depthCache[id] = max;
            return max;
        }
        for (i = 0; i < graph.nodes.length; i++) { depthOf(graph.nodes[i].id); }
        var columns = {};
        for (i = 0; i < graph.nodes.length; i++) {
            var node = graph.nodes[i];
            var d = depthCache[node.id] || 0;
            if (!columns[d]) { columns[d] = []; }
            columns[d].push(node);
        }
        for (var key in columns) {
            if (!Object.prototype.hasOwnProperty.call(columns, key)) { continue; }
            var col = parseInt(key, 10) || 0;
            var list = columns[key];
            // 事件节点放最上面，条件节点往下排
            list.sort(function (a, b) {
                if (a.type === "event" && b.type !== "event") { return -1; }
                if (b.type === "event" && a.type !== "event") { return 1; }
                return 0;
            });
            for (var r = 0; r < list.length; r++) {
                list[r].x = 40 + col * 290;
                list[r].y = 50 + r * 210;
            }
        }
        return graph;
    }

    // ---------- 示例蓝图：和第一阶段示例代码意思差不多，顺便把常用节点都摆一遍 ----------
    function createExampleGraph() {
        var graph = { version: GRAPH_VERSION, nodes: [], edges: [] };
        var idSeq = 0;
        function add(type, props, comment) {
            idSeq++;
            var node = ensureNodeProps({
                id: "n" + idSeq,
                type: type,
                x: 0,
                y: 0,
                comment: comment || "",
                props: props || {}
            });
            graph.nodes.push(node);
            return node;
        }
        function link(a, aPort, b, bPort) {
            graph.edges.push({
                from: { node: a.id, port: aPort },
                to: { node: b.id, port: bPort }
            });
        }

        var ev = add("event", {}, "每次点选素材都会从这里开始跑一遍的说~");
        // 1) 点选「眼睛」并且眼睛分组里真的有选中项 → 清空白目和基本眼组
        var b1 = add("branch", {}, "眼睛选好了，就把同部位另外两套收起来~");
        var c1 = add("logicAnd", {}, "两个条件都满足才算点中眼睛");
        var c1a = add("condCurrentGroup", { groupId: "眼睛" }, "这次点的分组是「眼睛」");
        var c1b = add("condGroupSelected", { groupId: "眼睛" }, "「眼睛」里确实选中了元素");
        var clear1 = add("clearGroup", { groupId: "白目" }, "收起「白目」，避免多套眼睛叠在一起");
        var clear2 = add("clearGroup", { groupId: "基本眼组" }, "「基本眼组」也一起收起来");
        link(ev, "exec", b1, "exec");
        link(c1, "value", b1, "condition");
        link(c1a, "value", c1, "a");
        link(c1b, "value", c1, "b");
        link(b1, "true", clear1, "exec");
        link(clear1, "exec", clear2, "exec");

        // 2) 反过来选了「白目」或「基本眼组」，就把「眼睛」清空
        var b2 = add("branch", {}, "反过来选了别的眼睛，就把「眼睛」清掉~");
        var c2 = add("logicOr", {}, "点的是白目或者基本眼组任意一个");
        var c2a = add("condCurrentGroup", { groupId: "白目" }, "这次点的分组是「白目」");
        var c2b = add("condCurrentGroup", { groupId: "基本眼组" }, "这次点的分组是「基本眼组」");
        var clear3 = add("clearGroup", { groupId: "眼睛" }, "清空「眼睛」分组");
        link(b1, "next", b2, "exec");
        link(c2, "value", b2, "condition");
        link(c2a, "value", c2, "a");
        link(c2b, "value", c2, "b");
        link(b2, "true", clear3, "exec");

        // 3) 勾了 EnableExtra 才显示「额外装饰」，没勾就隐藏并收起勾选
        var b3 = add("branch", {}, "根据 EnableExtra 的勾选状态决定「额外装饰」显不显示~");
        var c3 = add("condItemSelected", { itemId: "EnableExtra" }, "元素 EnableExtra 是否选择（有没有被勾选）");
        var show3 = add("showGroup", { groupId: "额外装饰", cause: "选中启用" }, "显示「额外装饰」");
        var hide3 = add("hideGroup", { groupId: "额外装饰", cause: "选中启用" }, "隐藏「额外装饰」并收起里面的勾选");
        link(b2, "next", b3, "exec");
        link(c3, "value", b3, "condition");
        link(b3, "true", show3, "exec");
        link(b3, "false", hide3, "exec");

        // 4) 两套服装互斥
        var mutex = add("mutexGroups", { groupIdA: "服装A", groupIdB: "服装B" }, "服装 A 和服装 B 只能留一套~");
        link(b3, "next", mutex, "exec");

        // 5) 点「单色模式」时把 EnableExtra 勾上，点别的分组时再按需要取消
        var b4 = add("branch", {}, "点「单色模式」分组时同步勾选 EnableExtra");
        var c4 = add("condCurrentGroup", { groupId: "单色模式" }, "这次点的分组是不是「单色模式」");
        var sel4 = add("selectItem", { itemId: "EnableExtra" }, "把 EnableExtra 勾上");
        var unsel4 = add("unselectItem", { itemId: "EnableExtra" }, "不是单色模式就把 EnableExtra 取消");
        link(mutex, "exec", b4, "exec");
        link(c4, "value", b4, "condition");
        link(b4, "true", sel4, "exec");
        link(b4, "false", unsel4, "exec");

        autoLayout(graph);
        return graph;
    }

    // ---------- 中英文函数名互相翻译（代码模式切换用） ----------
    // 只改函数调用名，字符串、注释、缩进和换行都原样保留的说~
    function translateSource(source, direction) {
        var text = String(source == null ? "" : source);
        if (!text.trim() || (direction !== "cn2en" && direction !== "en2cn")) { return text; }
        var norm = text.replace(/\r\n?/g, "\n");
        var tokens;
        try {
            tokens = tokenize(norm).tokens;
        } catch (e) {
            return norm; // 代码本身暂时切不了词就原样返回，不把用户代码改坏
        }

        function tokAt(i) { return tokens[i] || null; }
        function isP(i, v) {
            var t = tokens[i];
            return !!(t && t.type === "punct" && t.value === v);
        }
        function isI(i, v) {
            var t = tokens[i];
            return !!(t && t.type === "ident" && (v === undefined || t.value === v));
        }
        function isPropAccess(i) {
            var prev = tokens[i - 1];
            return !!(prev && prev.type === "punct" && prev.value === ".");
        }

        // 找到从 openIndex 处的 "(" 开始的调用信息：闭合括号位置和顶层参数范围
        function callInfo(openIndex) {
            if (!isP(openIndex, "(")) { return null; }
            var depth = 1;
            var args = [];
            var curStart = -1;
            var i;
            for (i = openIndex + 1; i < tokens.length; i++) {
                var t = tokens[i];
                if (t.type === "punct") {
                    if (t.value === "(" || t.value === "[" || t.value === "{") {
                        depth++;
                        if (curStart < 0) { curStart = i; }
                        continue;
                    }
                    if (t.value === ")" || t.value === "]" || t.value === "}") {
                        depth--;
                        if (depth === 0) {
                            if (curStart >= 0) {
                                args.push({ s: tokens[curStart].start, e: tokens[i - 1].end });
                            }
                            return { closeIndex: i, args: args };
                        }
                        continue;
                    }
                    if (t.value === "," && depth === 1) {
                        if (curStart >= 0) {
                            args.push({ s: tokens[curStart].start, e: tokens[i - 1].end });
                            curStart = -1;
                        }
                        continue;
                    }
                }
                if (curStart < 0) { curStart = i; }
            }
            return null;
        }

        var edits = [];
        var i2 = 0;
        while (i2 < tokens.length) {
            var t = tokens[i2];
            if (t.type !== "ident" || isPropAccess(i2)) { i2++; continue; }
            var name = t.value;

            // EN -> CN：clickItem.addTarget.id / clickItem.addTarget.theTitle.innerText -> 当前列表()
            if (direction === "en2cn" && name === "clickItem") {
                var chainEnd = -1;
                if (isP(i2 + 1, ".") && isI(i2 + 2, "addTarget") && isP(i2 + 3, ".") && isI(i2 + 4, "id")) {
                    chainEnd = i2 + 4;
                } else if (isP(i2 + 1, ".") && isI(i2 + 2, "addTarget") && isP(i2 + 3, ".")
                    && isI(i2 + 4, "theTitle") && isP(i2 + 5, ".") && isI(i2 + 6, "innerText")) {
                    chainEnd = i2 + 6;
                }
                if (chainEnd >= 0) {
                    edits.push({ s: t.start, e: tokens[chainEnd].end, text: "当前列表()" });
                    i2 = chainEnd + 1;
                    continue;
                }
            }

            // 必须紧跟着 "(" 才当函数调用处理
            if (!isP(i2 + 1, "(")) { i2++; continue; }
            var info = callInfo(i2 + 1);
            if (!info) { i2++; continue; }
            var callEnd = tokens[info.closeIndex].end;
            var argSlices = [];
            for (var ai = 0; ai < info.args.length; ai++) {
                argSlices.push(norm.slice(info.args[ai].s, info.args[ai].e));
            }
            function trArg(s) { return translateSource(s, direction).trim(); }
            var replacement = null;

            if (direction === "cn2en") {
                if (name === "当前列表") {
                    if (argSlices.length === 0) { replacement = "clickItem.addTarget.id"; }
                } else if (name === "列表中已选" || name === "列表选中项") {
                    replacement = "getListSelectStateByID(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "已选中") {
                    replacement = "getItemStateByID(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "清空列表") {
                    replacement = "clearTheRowListState(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "选中项") {
                    replacement = "selectItemByID(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "提示") {
                    replacement = "tip(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "显示列表" || name === "隐藏列表") {
                    var a0 = argSlices.length > 0 ? trArg(argSlices[0]) : "";
                    var a1 = argSlices.length > 1 ? trArg(argSlices[1]) : '""';
                    replacement = "changeTheRowListState(" + a0 + ", " + a1 + ", " + (name === "显示列表" ? "true" : "false") + ")";
                }
            } else {
                if (name === "getItemStateByID") {
                    replacement = "已选中(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "clearTheRowListState") {
                    replacement = "清空列表(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "selectItemByID") {
                    replacement = "选中项(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "tip") {
                    replacement = "提示(" + argSlices.map(trArg).join(", ") + ")";
                } else if (name === "changeTheRowListState") {
                    var ca0 = argSlices.length > 0 ? trArg(argSlices[0]) : "";
                    var ca1 = argSlices.length > 1 ? trArg(argSlices[1]) : '""';
                    var third = info.args.length > 2 ? norm.slice(info.args[2].s, info.args[2].e).trim() : "true";
                    if (third === "false") {
                        replacement = "隐藏列表(" + ca0 + ", " + ca1 + ")";
                    } else if (third === "true") {
                        replacement = "显示列表(" + ca0 + ", " + ca1 + ")";
                    }
                } else if (name === "getListSelectStateByID") {
                    var argsText = argSlices.length ? trArg(argSlices[0]) : "";
                    // getListSelectStateByID(...) != null / == null 这两种比较换成中文布尔写法
                    var next1 = tokAt(info.closeIndex + 1);
                    var next2 = tokAt(info.closeIndex + 2);
                    var next3 = tokAt(info.closeIndex + 3);
                    if (next2 && next2.type === "punct" && (next2.value === "!" || next2.value === "=") && next3
                        && next3.type === "ident" && next3.value === "null") {
                        // 组合运算符在词法里是 != / !== / == / ===
                    }
                    if (next1 && next1.type === "punct" && (next1.value === "!=" || next1.value === "!==" || next1.value === "==" || next1.value === "===")
                        && next2 && next2.type === "ident" && next2.value === "null") {
                        var notNull = next1.value === "!=" || next1.value === "!==";
                        replacement = (notNull ? "" : "!") + "列表中已选(" + argsText + ")";
                        callEnd = next2.end;
                    } else {
                        var after = tokAt(info.closeIndex + 1);
                        var usedAsValue = !!(after && after.type === "punct" && (after.value === "." || after.value === "[" || after.value === "?"));
                        replacement = (usedAsValue ? "列表选中项(" : "列表中已选(") + argsText + ")";
                    }
                }
            }

            if (replacement !== null) {
                edits.push({ s: t.start, e: callEnd, text: replacement });
                // 跳过整个调用，避免里面的标识符再被重复处理（参数已在 trArg 里递归翻译过）
                while (i2 < tokens.length && tokens[i2].start < callEnd) { i2++; }
                continue;
            }
            i2++;
        }

        // 从后往前替换，前面的偏移量保持不变
        edits.sort(function (a, b) { return b.s - a.s; });
        var out = norm;
        for (var ei = 0; ei < edits.length; ei++) {
            out = out.slice(0, edits[ei].s) + edits[ei].text + out.slice(edits[ei].e);
        }
        return out;
    }

    root.zseMutexBlueprint = {
        GRAPH_VERSION: GRAPH_VERSION,
        translateSource: translateSource,
        NODE_DEFS: NODE_DEFS,
        CATEGORY_ORDER: CATEGORY_ORDER,
        nodeDef: nodeDef,
        defList: defList,
        clone: clone,
        normalizeGraph: normalizeGraph,
        createEmptyGraph: createEmptyGraph,
        createExampleGraph: createExampleGraph,
        findNode: findNode,
        nextNodeId: nextNodeId,
        getPortInfo: getPortInfo,
        validate: validate,
        generate: generate,
        parse: parse,
        autoLayout: autoLayout
    };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
