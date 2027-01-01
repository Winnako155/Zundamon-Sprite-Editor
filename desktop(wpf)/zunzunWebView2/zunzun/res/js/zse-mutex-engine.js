/* =========================================================
   立绘互斥逻辑执行引擎（独立模块）
   - 只管和“规则”有关的事：检查语法 → 编译 → 绑定宿主执行，不碰界面也不碰 IndexedDB 的说~
   - 规则写法就是立绘 js 里那段 JavaScript：可以整段写 function(clickItem){ ... }，
     也可以只写函数体里的语句；每次点选素材时执行一次，应用预设码时也会执行一次
   - 注入的辅助函数和立绘 js 里原有的同名函数行为完全一致
     （getListSelectStateByID / getItemStateByID / clearTheRowListState /
      changeTheRowListState / selectItemByID / tip / allRowLists），
     所以内置立绘可以直接把它现有的 actorHooks 预填进来，不用改写就能跑~
   - 另外提供一组中文别名（当前列表 / 列表中已选 / 清空列表 / 显示列表 / 隐藏列表……），
     自己写规则的时候更顺眼
   - 第二阶段的蓝图编辑器会复用这里的 check / compile / createHook 和同一份宿主接口：
     宿主只需要提供 getSelectedItem / getItemState / clearList / changeListVisibility /
     selectItem / tip / getLists，不关心规则是手写还是蓝图生成的说~
   - 文件后半段是「应用运行时适配」：把引擎接到当前页面全局的素材列表函数上，
     并在切换立绘时安装或还原 actorHooks；引擎核心本身不依赖任何页面全局，方便单独测试
   ========================================================= */
(function (root) {
    "use strict";

    var VERSION = 2;
    // 规则写太长一般是粘错了，先拦一下，避免语法检查卡住界面
    var MAX_SOURCE_LENGTH = 200000;

    // 和立绘 js 里原有全局函数同名的辅助函数（顺序固定，编译时按这个顺序注入参数）
    var LEGACY_HELPERS = [
        "getListSelectStateByID",
        "getItemStateByID",
        "clearTheRowListState",
        "changeTheRowListState",
        "selectItemByID",
        "tip",
        "allRowLists"
    ];
    // 给手写规则用的中文别名（本质是上面这些函数的薄包装）
    var CN_HELPERS = [
        "当前列表",
        "列表中已选",
        "列表选中项",
        "已选中",
        "清空列表",
        "显示列表",
        "隐藏列表",
        "选中项",
        "提示"
    ];
    var HELPER_NAMES = LEGACY_HELPERS.concat(CN_HELPERS);

    // 给编辑器「函数提示」折叠面板、说明弹窗和以后蓝图编辑器共用的函数文档。
    // 每个条目都写清：分组、签名、用途、参数（名字/类型/是否可选/说明）、返回值（类型/说明）~
    // 注意：item 和分组都是按 id 查找的，所以参数里统一写「分组 id / 元素 id」，
    // 具体 id 看编辑区旁边的「ID 对照表」（分组 id 对内置立绘来说通常就是中文分组名）~
    var API_DOC = [
        {
            group: "推荐（中文）",
            name: "当前列表",
            signature: "当前列表()",
            purpose: "拿到这次点选元素所在分组的 id",
            params: [],
            returns: { type: "string", desc: "这次点击的分组 id；应用预设或中性刷新时是占位 id（如 __preset__）" }
        },
        {
            group: "推荐（中文）",
            name: "列表中已选",
            signature: "列表中已选(分组id)",
            purpose: "判断某个分组里现在有没有选中元素",
            params: [{ name: "分组id", type: "string", desc: "要判断的分组 id（看 ID 对照表）" }],
            returns: { type: "boolean", desc: "有选中元素返回 true，否则返回 false" }
        },
        {
            group: "推荐（中文）",
            name: "列表选中项",
            signature: "列表选中项(分组id)",
            purpose: "拿到某个分组当前选中的元素对象",
            params: [{ name: "分组id", type: "string", desc: "要查询的分组 id" }],
            returns: { type: "Element | null", desc: "选中的元素对象（可读 .id / .name / .img 等），没选中返回 null" }
        },
        {
            group: "推荐（中文）",
            name: "已选中",
            signature: "已选中(元素id)",
            purpose: "判断某个元素当前是否被勾选",
            params: [{ name: "元素id", type: "string", desc: "要查询的元素 id（看 ID 对照表）" }],
            returns: { type: "boolean", desc: "已选中返回 true，否则返回 false" }
        },
        {
            group: "推荐（中文）",
            name: "清空列表",
            signature: "清空列表(分组id)",
            purpose: "取消某个分组里全部元素的勾选",
            params: [{ name: "分组id", type: "string", desc: "要清空的分组 id" }],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "推荐（中文）",
            name: "显示列表",
            signature: "显示列表(分组id, 原因?)",
            purpose: "显示某个分组；带原因时标题会去掉「（原因后使用）」后缀",
            params: [
                { name: "分组id", type: "string", desc: "要显示的分组 id" },
                { name: "原因", type: "string", desc: "标题后面的说明文字，例如「选中白目后使用」；不传或传 \"\" 时只做显示，不改标题", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "推荐（中文）",
            name: "隐藏列表",
            signature: "隐藏列表(分组id, 原因?)",
            purpose: "隐藏某个分组并临时收起里面的勾选（显示时会恢复）",
            params: [
                { name: "分组id", type: "string", desc: "要隐藏的分组 id" },
                { name: "原因", type: "string", desc: "标题后面附加的说明文字；不传或传 \"\" 时连分组标题一起隐藏", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "推荐（中文）",
            name: "选中项",
            signature: "选中项(元素id, 是否选中?)",
            purpose: "直接设置某个元素的勾选状态",
            params: [
                { name: "元素id", type: "string", desc: "要操作的元素 id" },
                { name: "是否选中", type: "boolean", desc: "true 选中 / false 取消；不传默认 true", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "推荐（中文）",
            name: "提示",
            signature: "提示(文字, 时长?, 颜色?)",
            purpose: "在屏幕上弹一条提示条",
            params: [
                { name: "文字", type: "string", desc: "提示内容" },
                { name: "时长", type: "number", desc: "显示毫秒数，不传用提示默认值", optional: true },
                { name: "颜色", type: "string", desc: "提示条颜色，例如 \"#ff6b6b\"，不传用默认主题色", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "兼容旧写法（英文）",
            name: "getListSelectStateByID",
            signature: "getListSelectStateByID(分组id)",
            purpose: "立绘 js 原版函数：读取某个分组当前选中的元素",
            params: [{ name: "分组id", type: "string", desc: "分组 id（和 list.id 比较，不是标题显示文字）" }],
            returns: { type: "Element | null", desc: "选中的元素对象，没有选中返回 null" }
        },
        {
            group: "兼容旧写法（英文）",
            name: "getItemStateByID",
            signature: "getItemStateByID(元素id)",
            purpose: "立绘 js 原版函数：读取某个元素的选中状态",
            params: [{ name: "元素id", type: "string", desc: "元素 id" }],
            returns: { type: "boolean", desc: "选中返回 true，否则返回 false" }
        },
        {
            group: "兼容旧写法（英文）",
            name: "clearTheRowListState",
            signature: "clearTheRowListState(分组id)",
            purpose: "立绘 js 原版函数：清空某个分组的全部勾选",
            params: [{ name: "分组id", type: "string", desc: "要清空的分组 id" }],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "兼容旧写法（英文）",
            name: "changeTheRowListState",
            signature: "changeTheRowListState(分组id, 原因?, 是否显示?)",
            purpose: "立绘 js 原版函数：显示或隐藏分组，可同时维护标题后缀和隐藏前的勾选缓存",
            params: [
                { name: "分组id", type: "string", desc: "要显示/隐藏的分组 id" },
                { name: "原因", type: "string", desc: "标题后面的说明文字；传空值时不改标题、改为直接显隐标题", optional: true },
                { name: "是否显示", type: "boolean", desc: "true 显示 / false 隐藏，不传默认 true", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "兼容旧写法（英文）",
            name: "selectItemByID",
            signature: "selectItemByID(元素id, 是否选中?)",
            purpose: "立绘 js 原版函数：设置某个元素的选中状态并刷新画面",
            params: [
                { name: "元素id", type: "string", desc: "要操作的元素 id" },
                { name: "是否选中", type: "boolean", desc: "true 选中 / false 取消，不传默认 true", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "兼容旧写法（英文）",
            name: "tip",
            signature: "tip(文字, 时长?, 颜色?)",
            purpose: "立绘 js 原版函数：弹一条提示",
            params: [
                { name: "文字", type: "string", desc: "提示内容" },
                { name: "时长", type: "number", desc: "显示毫秒数，可选", optional: true },
                { name: "颜色", type: "string", desc: "提示条颜色，可选", optional: true }
            ],
            returns: { type: "undefined", desc: "没有返回值" }
        },
        {
            group: "上下文对象",
            name: "clickItem",
            signature: "clickItem",
            purpose: "这次点选的元素对象（变量），兼容旧立绘规则时会用到它的字段",
            params: [],
            returns: {
                type: "object",
                desc: "属性：id（元素 id）、name（元素名）、addTarget（所属分组对象；addTarget.id 是分组 id，addTarget.theTitle.innerText 是分组显示标题）；应用预设时 id 为 __preset__"
            }
        },
        {
            group: "上下文对象",
            name: "allRowLists",
            signature: "allRowLists",
            purpose: "当前立绘的所有分组对象数组（变量），一般用上面的函数就够了",
            params: [],
            returns: { type: "Array", desc: "每个分组对象含 id、theTitle、items、isSelected 等字段" }
        }
    ];

    // 编辑器里「载入示例」按钮塞进去的参考示例：分组名是通用示例，换成自己立绘里的分组名就能跑~
    var EXAMPLE_SOURCE = [
        "// ===== 互斥逻辑示例（参数一律填「ID 对照表」里的 id） =====",
        "// 分组参数 = 分组 id（内置立绘好多分组 id 和中文分组名一样，比如「眼睛」）；",
        "// 元素参数 = 元素 id。右边「ID 对照表」点一下就能复制，别拿显示名去猜的说~",
        "// 这段代码每次点选素材都会执行一次；应用预设码时也会执行，",
        "// 这时 当前列表() 是占位 id（__preset__），不会误触发清空~",
        "",
        "// 1) 点选「眼睛」这个分组时，清空同部位的「白目」「基本眼组」分组",
        "if (当前列表() === \"眼睛\" && 列表中已选(\"眼睛\")) {",
        "    清空列表(\"白目\");",
        "    清空列表(\"基本眼组\");",
        "}",
        "// 反过来，选了「白目」或「基本眼组」就把「眼睛」清空，避免多套眼睛叠在一起",
        "if ((当前列表() === \"白目\" || 当前列表() === \"基本眼组\") && 列表中已选(当前列表())) {",
        "    清空列表(\"眼睛\");",
        "}",
        "",
        "// 2) 只有勾选了 id 为 EnableExtra 的元素，才显示「额外装饰」分组；否则隐藏并收起勾选",
        "//    第二个参数是标题后面的说明文字，不想要说明就写成 \"\"",
        "if (已选中(\"EnableExtra\")) {",
        "    显示列表(\"额外装饰\", \"选中启用\");",
        "} else {",
        "    隐藏列表(\"额外装饰\", \"选中启用\");",
        "}",
        "",
        "// 3) 两套服装互斥：选了 A 分组就清空 B 分组，选了 B 分组就清空 A 分组",
        "if (当前列表() === \"服装A\" && 列表中已选(\"服装A\")) {",
        "    清空列表(\"服装B\");",
        "} else if (当前列表() === \"服装B\" && 列表中已选(\"服装B\")) {",
        "    清空列表(\"服装A\");",
        "}",
        "",
        "// 4) 也可以写原版立绘 js 里的函数名，行为一模一样：",
        "// if (getItemStateByID(\"ArmsCrossed\")) { changeTheRowListState(\"后臂\", \"取消抱臂\", false); }",
        ""
    ].join("\n");

    // ---------- 基础工具 ----------
    function normalizeSource(source) {
        return String(source == null ? "" : source).replace(/\r\n?/g, "\n");
    }

    function isIdentStartCode(code) {
        if (code >= 65 && code <= 90) { return true; } // A-Z
        if (code >= 97 && code <= 122) { return true; } // a-z
        if (code === 95 || code === 36) { return true; } // _ $
        return code >= 0x80; // 中文 / 日文等非 ASCII 字符也允许当标识符
    }

    function isIdentPartCode(code) {
        if (code >= 48 && code <= 57) { return true; } // 0-9
        return isIdentStartCode(code);
    }

    function isDigitCode(code) {
        return code >= 48 && code <= 57;
    }

    // 这些关键字后面出现的 / 更可能是正则表达式开头，而不是除号
    var REGEX_PREFIX_KEYWORDS = {
        "return": 1, "typeof": 1, "instanceof": 1, "in": 1, "of": 1, "new": 1,
        "delete": 1, "void": 1, "throw": 1, "case": 1, "do": 1, "else": 1,
        "yield": 1, "await": 1
    };

    // 去掉开头的空白和注释，用来判断规则是“整段函数”还是“函数体语句”
    function stripLeadingTrivia(source) {
        var i = 0;
        var len = source.length;
        while (i < len) {
            var ch = source.charAt(i);
            if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r" || ch === "\uFEFF") {
                i++;
                continue;
            }
            if (ch === "/" && source.charAt(i + 1) === "/") {
                i += 2;
                while (i < len && source.charAt(i) !== "\n") { i++; }
                continue;
            }
            if (ch === "/" && source.charAt(i + 1) === "*") {
                var end = source.indexOf("*/", i + 2);
                if (end < 0) { return ""; }
                i = end + 2;
                continue;
            }
            break;
        }
        return source.slice(i);
    }

    // "function" = 整段函数（含命名函数 / 箭头函数）；"body" = 直接写语句
    function detectStyle(source) {
        var text = stripLeadingTrivia(source);
        if (/^(async\s+)?function\b/.test(text)) { return "function"; }
        if (/^\([^)]*\)\s*=>/.test(text)) { return "function"; }
        if (/^[A-Za-z_$][\w$]*\s*=>/.test(text)) { return "function"; }
        return "body";
    }

    // ---------- 词法检查：字符串 / 注释 / 括号 / 正则有没有写完整 ----------
    // 只做括号配对和明显的词法错误提示，真正的语法由 Function 构造器把关~
    function scanSource(source) {
        var errors = [];
        var stack = []; // 未闭合的括号 { ch, line, col }
        var lineOpenStack = {}; // 行号 -> 这行结束时的未闭合括号字符数组（定位语法错误行用）
        var line = 1;
        var col = 1;
        var i = 0;
        var len = source.length;
        var canStartRegex = true;

        function markLine() {
            var arr = [];
            for (var k = 0; k < stack.length; k++) { arr.push(stack[k].ch); }
            lineOpenStack[line] = arr;
        }

        // 逐字符前进，同时维护行列号和每行末尾的括号快照
        function advanceOne() {
            var ch = source.charAt(i);
            i++;
            if (ch === "\n") {
                markLine();
                line++;
                col = 1;
            } else {
                col++;
            }
        }

        function addError(atLine, atCol, message) {
            errors.push({ line: atLine, column: atCol, message: message });
        }

        while (i < len) {
            var ch = source.charAt(i);
            var next = source.charAt(i + 1);

            // 空白和换行
            if (ch === "\n" || ch === "\r" || ch === " " || ch === "\t" || ch === "\uFEFF") {
                advanceOne();
                continue;
            }

            // 单行注释
            if (ch === "/" && next === "/") {
                advanceOne();
                advanceOne();
                while (i < len && source.charAt(i) !== "\n") { advanceOne(); }
                continue;
            }

            // 块注释
            if (ch === "/" && next === "*") {
                var cLine = line;
                var cCol = col;
                advanceOne();
                advanceOne();
                var closed = false;
                while (i < len) {
                    if (source.charAt(i) === "*" && source.charAt(i + 1) === "/") {
                        advanceOne();
                        advanceOne();
                        closed = true;
                        break;
                    }
                    advanceOne();
                }
                if (!closed) {
                    addError(cLine, cCol, "块注释没有闭合（少了结尾的 */）");
                }
                continue;
            }

            // 单 / 双引号字符串
            if (ch === "\"" || ch === "'") {
                var quote = ch;
                var sLine = line;
                var sCol = col;
                advanceOne(); // 开头的引号
                var strClosed = false;
                while (i < len) {
                    var sc = source.charAt(i);
                    if (sc === "\\") {
                        advanceOne();
                        if (i < len && source.charAt(i) !== "\n") { advanceOne(); }
                        continue;
                    }
                    if (sc === quote) {
                        advanceOne();
                        strClosed = true;
                        break;
                    }
                    if (sc === "\n") {
                        // 不消费换行，让外层继续往下扫，尽量多报几处
                        break;
                    }
                    advanceOne();
                }
                if (!strClosed) {
                    addError(sLine, sCol, "字符串没有闭合（少了结尾的 " + quote + "）");
                }
                canStartRegex = false;
                continue;
            }

            // 模板字符串：简单按整段文本跳过（${...} 里的括号不参与配对，语法交给 Function 检查）
            if (ch === "`") {
                var tLine = line;
                var tCol = col;
                advanceOne();
                var tClosed = false;
                while (i < len) {
                    var tc = source.charAt(i);
                    if (tc === "\\") {
                        advanceOne();
                        if (i < len) { advanceOne(); }
                        continue;
                    }
                    if (tc === "`") {
                        advanceOne();
                        tClosed = true;
                        break;
                    }
                    advanceOne();
                }
                if (!tClosed) {
                    addError(tLine, tCol, "模板字符串没有闭合（少了结尾的 `）");
                }
                canStartRegex = false;
                continue;
            }

            // 正则表达式和除号共用一个 /，按前一个词法单元猜
            if (ch === "/") {
                if (canStartRegex) {
                    var rLine = line;
                    var rCol = col;
                    advanceOne(); // 开头的 /
                    var inClass = false;
                    var rClosed = false;
                    while (i < len) {
                        var rc = source.charAt(i);
                        if (rc === "\\") {
                            advanceOne();
                            if (i < len) { advanceOne(); }
                            continue;
                        }
                        if (rc === "\n") { break; }
                        if (rc === "[") { inClass = true; advanceOne(); continue; }
                        if (rc === "]") { inClass = false; advanceOne(); continue; }
                        if (rc === "/" && !inClass) {
                            advanceOne();
                            rClosed = true;
                            break;
                        }
                        advanceOne();
                    }
                    if (!rClosed) {
                        addError(rLine, rCol, "正则表达式没有闭合");
                    } else {
                        // 吃掉后面的修饰符 gimsuy 之类的
                        while (i < len && isIdentPartCode(source.charCodeAt(i))) { advanceOne(); }
                    }
                    canStartRegex = false;
                } else {
                    advanceOne();
                    canStartRegex = true;
                }
                continue;
            }

            // 标识符 / 关键字
            if (isIdentStartCode(source.charCodeAt(i))) {
                var wordStart = i;
                advanceOne();
                while (i < len && isIdentPartCode(source.charCodeAt(i))) { advanceOne(); }
                var word = source.slice(wordStart, i);
                canStartRegex = !!REGEX_PREFIX_KEYWORDS[word];
                continue;
            }

            // 数字（简单跳过整段数字，不细究小数点 / 进制）
            if (isDigitCode(source.charCodeAt(i))) {
                advanceOne();
                while (i < len) {
                    var nc = source.charAt(i);
                    if (isIdentPartCode(source.charCodeAt(i)) || nc === ".") {
                        advanceOne();
                    } else {
                        break;
                    }
                }
                canStartRegex = false;
                continue;
            }

            // 左括号入栈
            if (ch === "(" || ch === "[" || ch === "{") {
                stack.push({ ch: ch, line: line, col: col });
                canStartRegex = true;
                advanceOne();
                continue;
            }

            // 右括号出栈并核对配对
            if (ch === ")" || ch === "]" || ch === "}") {
                var expect = ch === ")" ? "(" : (ch === "]" ? "[" : "{");
                if (!stack.length) {
                    addError(line, col, "多了一个右括号 '" + ch + "'，前面没有对应的 '" + expect + "'");
                } else {
                    var top = stack.pop();
                    if (top.ch !== expect) {
                        addError(line, col,
                            "括号不匹配：第 " + top.line + " 行的 '" + top.ch + "' 对不上这里的 '" + ch + "'");
                    }
                }
                canStartRegex = false;
                advanceOne();
                continue;
            }

            // 其他运算符 / 标点
            advanceOne();
            canStartRegex = true;
        }

        // 走到文件末尾：还没闭合的左括号逐个报出来
        while (stack.length) {
            var open = stack.pop();
            addError(open.line, open.col, "左括号 '" + open.ch + "' 没有闭合");
        }
        if (lineOpenStack[line] === undefined) { markLine(); }
        return { errors: errors, lineOpenStack: lineOpenStack };
    }

    // ---------- 编译成真正的函数 ----------
    // style = "function"：把整段函数表达式包一层 return，注入辅助函数后得到那个函数
    // style = "body"：把语句包成 function(辅助函数..., clickItem){ 语句 }，调用时再把 clickItem 传进去
    function buildCompiled(source, style, helpers) {
        var values = [];
        for (var i = 0; i < HELPER_NAMES.length; i++) {
            values.push(helpers ? helpers[HELPER_NAMES[i]] : undefined);
        }
        if (style === "function") {
            var args = HELPER_NAMES.concat(["return (" + source + ");"]);
            var factory = Function.apply(null, args);
            return factory.apply(null, values);
        }
        var bodyArgs = HELPER_NAMES.concat(["clickItem", source]);
        var raw = Function.apply(null, bodyArgs);
        return function (clickItem) {
            var callArgs = values.concat([clickItem]);
            return raw.apply(null, callArgs);
        };
    }

    // 只查语法，不执行：用 Function 构造器编译一下就知道能不能过
    function syntaxCheck(source, style) {
        if (style === "function") {
            Function.apply(null, HELPER_NAMES.concat(["return (" + source + ");"]));
        } else {
            Function.apply(null, HELPER_NAMES.concat(["clickItem", source]));
        }
    }

    function translateSyntaxMessage(message) {
        var text = String(message == null ? "语法错误" : message);
        if (text === "Unexpected end of input") {
            return "语法错误：代码没有写完，可能少了右括号（} ) ]）";
        }
        return "语法错误：" + text;
    }

    // 把未闭合的左括号按反序补成右括号，用来做“前缀能否编译”的探测
    function closersFor(openChars) {
        var out = "";
        for (var i = openChars.length - 1; i >= 0; i--) {
            var ch = openChars[i];
            out += (ch === "(" ? ")" : (ch === "[" ? "]" : "}"));
        }
        return out;
    }

    // 整个脚本编译失败时，靠“最长能通过编译的行前缀”来推算出错在第几行~
    function locateSyntaxErrorLine(source, style, lineOpenStack) {
        var lines = source.split("\n");
        var total = lines.length;

        function prefixOk(upto) {
            if (upto <= 0) { return true; }
            var prefix = lines.slice(0, upto).join("\n");
            var suffix = closersFor(lineOpenStack[upto] || []);
            try {
                syntaxCheck(prefix + "\n" + suffix, style);
                return true;
            } catch (e) {
                return false;
            }
        }

        var lo = 1;
        var hi = total;
        var lastOk = 0;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (prefixOk(mid)) {
                lastOk = mid;
                lo = mid + 1;
            } else {
                hi = mid - 1;
            }
        }
        // 个别写法（例如 if 后面换行再写 {）会让靠前的行单独编译不过，
        // 边界验证不通过时退回逐行检查，保证给出的行号靠谱
        if (prefixOk(lastOk + 1)) {
            lastOk = 0;
            for (var m = 1; m <= total; m++) {
                if (prefixOk(m)) { lastOk = m; }
            }
        }
        return Math.min(total, Math.max(1, lastOk + 1));
    }

    // ---------- 对外：语法检查 ----------
    // 返回 { ok, style, errors: [{ line, column, message }] }
    function checkSource(source) {
        var normalized = normalizeSource(source);
        var style = detectStyle(normalized);
        if (normalized.length > MAX_SOURCE_LENGTH) {
            return {
                ok: false,
                style: style,
                errors: [{ line: 1, column: 1, message: "规则太长了（超过 " + MAX_SOURCE_LENGTH + " 个字符），请精简一下的说~" }]
            };
        }
        var scan = scanSource(normalized);
        if (scan.errors.length) {
            return { ok: false, style: style, errors: scan.errors };
        }
        if (!normalized.trim()) {
            return { ok: true, style: style, errors: [] };
        }
        try {
            syntaxCheck(normalized, style);
            return { ok: true, style: style, errors: [] };
        } catch (err) {
            var line = locateSyntaxErrorLine(normalized, style, scan.lineOpenStack);
            return {
                ok: false,
                style: style,
                errors: [{
                    line: line,
                    column: 1,
                    message: translateSyntaxMessage(err && err.message ? err.message : String(err))
                }]
            };
        }
    }

    // ---------- 对外：编译 ----------
    // 返回 { ok, errors, style, source, build(helpers) }；build 在真正运行前才调用
    function compileSource(source) {
        var normalized = normalizeSource(source);
        var checked = checkSource(normalized);
        if (!checked.ok) {
            return {
                ok: false,
                errors: checked.errors,
                style: checked.style,
                source: normalized
            };
        }
        return {
            ok: true,
            errors: [],
            style: checked.style,
            source: normalized,
            build: function (helpers) {
                return buildCompiled(normalized, checked.style, helpers);
            }
        };
    }

    // ---------- 带点击项的辅助函数 ----------
    // 读取这次点击的分组 id。
    // 注意：必须优先取 addTarget.id（和 getListSelectStateByID / clearTheRowListState
    // 内部比较的 list.id 是同一个东西），不能拿标题显示文字 theTitle.innerText 当分组名~
    // 因为分组被隐藏时会加上「（xxx后使用）」后缀、改名时标题也会变，只有 id 是稳定的；
    // 只有应用预设 / 中性刷新这种模拟点击对象没有 id 时，才退回 innerText 占位~
    function clickedListId(clickItem) {
        if (!clickItem) { return ""; }
        var target = clickItem.addTarget;
        if (target) {
            if (target.id != null && String(target.id) !== "") {
                return String(target.id);
            }
            if (target.theTitle) {
                return String(target.theTitle.innerText || "");
            }
        }
        if (clickItem.theTitle) {
            return String(clickItem.theTitle.innerText || "");
        }
        return "";
    }

    // 宿主接口 -> 注入到规则里的函数表
    // 宿主只需要提供下面这几个操作，后续蓝图编辑器做出来的执行器也一样填这张表~
    function createHelpers(host, state) {
        host = host || {};
        var h = {};

        // 原版同名函数：和 scrpit.js / rowList.js 里的行为保持一致
        h.getListSelectStateByID = function (title) {
            return host.getSelectedItem ? host.getSelectedItem(String(title)) : null;
        };
        h.getItemStateByID = function (id) {
            return host.getItemState ? !!host.getItemState(id) : false;
        };
        h.clearTheRowListState = function (title) {
            if (host.clearList) { host.clearList(String(title)); }
        };
        h.changeTheRowListState = function (title, causeTarget, isShow) {
            // 原函数第三个参数默认 true：只传两个参数时按“显示”处理
            var show = (isShow === undefined) ? true : !!isShow;
            if (host.changeListVisibility) {
                host.changeListVisibility(String(title), causeTarget == null ? "" : String(causeTarget), show);
            }
        };
        h.selectItemByID = function (id, isSelect) {
            if (host.selectItem) { host.selectItem(id, isSelect !== false); }
        };
        h.tip = function (msg, dur, color) {
            if (host.tip) { host.tip(msg, dur, color); }
        };
        h.allRowLists = host.getLists ? host.getLists() : [];

        // 中文别名
        h.当前列表 = function () {
            return clickedListId(state.clickItem);
        };
        h.列表中已选 = function (title) {
            return h.getListSelectStateByID(title) != null;
        };
        h.列表选中项 = function (title) {
            return h.getListSelectStateByID(title);
        };
        h.已选中 = function (id) {
            return h.getItemStateByID(id);
        };
        h.清空列表 = function (title) {
            h.clearTheRowListState(title);
        };
        h.显示列表 = function (title, cause) {
            h.changeTheRowListState(title, cause == null ? "" : cause, true);
        };
        h.隐藏列表 = function (title, cause) {
            h.changeTheRowListState(title, cause == null ? "" : cause, false);
        };
        h.选中项 = function (id, isSelect) {
            h.selectItemByID(id, isSelect !== false);
        };
        h.提示 = function (msg, dur, color) {
            h.tip(msg, dur, color);
        };
        return h;
    }

    // 从运行时报错里尽量读出规则里的行号（V8 的栈是 <anonymous>:行:列，前面有 2 行包装）
    function runtimeErrorInfo(error, program) {
        var message = (error && error.message) ? String(error.message) : String(error);
        var stack = (error && error.stack) ? String(error.stack) : "";
        var line = 0;
        var column = 0;
        // 前面必须是空白或括号，避免把 eval 所在脚本（xxx.<anonymous>:行）误当成规则里的行号
        var match = /(?:^|[(\s,])<anonymous>:(\d+):(\d+)/.exec(stack);
        if (match) {
            line = Math.max(1, (parseInt(match[1], 10) || 3) - 2);
            column = parseInt(match[2], 10) || 1;
        }
        return {
            message: "运行出错：" + message,
            line: line,
            column: column,
            stack: stack,
            source: program ? program.source : ""
        };
    }

    // ---------- 对外：创建可执行的规则钩子 ----------
    // programOrSource 可以是源码字符串，也可以是 compile() 的结果
    // options.onError(info) 在规则运行出错时回调（引擎会吞掉异常，不影响立绘继续操作）
    function createHook(programOrSource, host, options) {
        options = options || {};
        var program = (typeof programOrSource === "string")
            ? compileSource(programOrSource)
            : programOrSource;
        if (!program || !program.ok) {
            if (typeof options.onError === "function") {
                var first = (program && program.errors && program.errors[0]) || {};
                options.onError({
                    message: first.message || "规则语法错误，无法运行",
                    line: first.line || 0,
                    column: first.column || 0,
                    source: (program && program.source) || ""
                });
            }
            return null;
        }
        var state = { clickItem: null };
        var helpers = null;
        var fn = null;
        try {
            helpers = createHelpers(host, state);
            fn = program.build(helpers);
        } catch (err) {
            if (typeof options.onError === "function") {
                options.onError(runtimeErrorInfo(err, program));
            }
            return null;
        }
        if (typeof fn !== "function") {
            if (typeof options.onError === "function") {
                options.onError({
                    message: "规则没有编译成可执行的函数",
                    line: 1,
                    column: 1,
                    source: program.source
                });
            }
            return null;
        }
        var hook = function (clickItem) {
            state.clickItem = clickItem || null;
            try {
                return fn(clickItem || null);
            } catch (err) {
                var info = runtimeErrorInfo(err, program);
                if (typeof options.onError === "function") {
                    try { options.onError(info); } catch (e) { /* 报错回调自己出错也不影响立绘 */ }
                }
                if (typeof console !== "undefined" && console.error) {
                    console.error("[互斥逻辑] " + info.message + (info.line ? "（第 " + info.line + " 行）" : ""));
                }
                return undefined;
            }
        };
        return hook;
    }

    // 一次性执行规则（语法检查失败时返回 undefined，不会抛异常）
    function runRule(programOrSource, host, clickItem, options) {
        var hook = createHook(programOrSource, host, options);
        if (!hook) { return undefined; }
        return hook(clickItem);
    }

    // =========================================================
    // 应用运行时适配（把引擎接到当前页面的全局素材列表上）
    // ---------------------------------------------------------
    // 这一层只做两件事：
    //   1) 立绘脚本加载完后，捕获它原本的 actorHooks，再按本机保存的规则决定装哪个钩子
    //   2) 给引擎提供一份宿主实现，直接转发到页面上原有的 getListSelectStateByID 等函数
    // 规则存储由 zse-mutex-store.js 管，界面由 zse-mutex-editor.js 管，互不越界的说~
    // =========================================================
    var runtime = (function () {
        var builtinHooks = {}; // actorKey -> 立绘脚本原本注册的 actorHooks 函数
        var builtinSources = {}; // actorKey -> 原本 actorHooks 的源码文本（给编辑器预填用）
        var installedHooks = {}; // actorKey -> 当前安装的自定义规则钩子
        var lastErrors = {}; // actorKey -> 最近一次编译/运行错误
        var appHost = null;

        function getAppHost() {
            if (appHost) { return appHost; }
            appHost = {
                getSelectedItem: function (title) {
                    if (typeof root.getListSelectStateByID === "function") {
                        return root.getListSelectStateByID(title);
                    }
                    return null;
                },
                getItemState: function (id) {
                    if (typeof root.getItemStateByID === "function") {
                        return !!root.getItemStateByID(id);
                    }
                    return false;
                },
                clearList: function (title) {
                    if (typeof root.clearTheRowListState === "function") {
                        root.clearTheRowListState(title);
                    }
                },
                changeListVisibility: function (title, cause, show) {
                    if (typeof root.changeTheRowListState === "function") {
                        root.changeTheRowListState(title, cause, show);
                    }
                },
                selectItem: function (id, selected) {
                    if (typeof root.selectItemByID === "function") {
                        root.selectItemByID(id, selected);
                    }
                },
                tip: function (msg, dur, color) {
                    if (typeof root.tip === "function") {
                        root.tip(msg, dur, color);
                    }
                },
                getLists: function () {
                    return (root.allRowLists && typeof root.allRowLists.length === "number")
                        ? root.allRowLists : [];
                }
            };
            return appHost;
        }

        function functionSource(fn) {
            if (typeof fn !== "function") { return ""; }
            try {
                return Function.prototype.toString.call(fn) || "";
            } catch (e) {
                return "";
            }
        }

        function currentActorName() {
            return (typeof root.nowActor === "string") ? root.nowActor : "";
        }

        function currentActorKey() {
            return (typeof root.nowActorKey === "string") ? root.nowActorKey : "";
        }

        function isInstalledHook(fn) {
            return !!(fn && fn._zseMutexInstalled);
        }

        // 在覆盖 actorHooks 之前，先把立绘脚本自己注册的那份留底（给“恢复内置规则”用）
        function captureBuiltin(actorKey) {
            if (!actorKey) { return; }
            var actorName = currentActorName();
            var hooks = root.actorHooks;
            if (!actorName || !hooks) { return; }
            var current = hooks[actorName];
            if (typeof current !== "function" || isInstalledHook(current)) { return; }
            builtinHooks[actorKey] = current;
            builtinSources[actorKey] = functionSource(current);
        }

        function restoreBuiltin(actorKey, actorName) {
            var hooks = root.actorHooks;
            if (!hooks || !actorName) { return; }
            var original = builtinHooks[actorKey];
            if (typeof original === "function") {
                hooks[actorName] = original;
            } else if (isInstalledHook(hooks[actorName])) {
                // 没有自带 actorHooks 的内置立绘不安装任何默认规则，
                // 直接清掉用户规则钩子，点选行为交给分组自身的多选设置~
                delete hooks[actorName];
            }
            delete installedHooks[actorKey];
        }

        // 保存后立刻用中性的“点击项”跑一遍：隐藏/显示类规则马上能看到效果，
        // 只依赖点选分组标题的规则不会误触发清空（和应用预设码时传的占位项一个道理）
        function neutralRefresh() {
            if (!root.allRowLists || !root.allRowLists.length) { return; }
            var actorName = currentActorName();
            var hooks = root.actorHooks;
            var hook = (hooks && actorName) ? hooks[actorName] : null;
            if (typeof hook === "function") {
                try {
                    hook({
                        id: "__zseMutexRefresh__",
                        addTarget: {
                            id: "__zseMutexRefresh__",
                            theTitle: { innerText: "__zseMutexRefresh__" }
                        }
                    });
                } catch (e) {
                    console.error("互斥规则刷新出错", e);
                }
            }
            if (typeof root.syncAllRowListStyles === "function") { root.syncAllRowListStyles(); }
            if (typeof root.render === "function") { root.render(); }
        }

        // 立绘脚本加载完 / 规则保存后调用：按本机规则安装钩子或还原本内置钩子
        // options.refresh = true 时额外执行一次中性刷新，让改动立即体现到画面上
        function applyForActor(actorKey, options) {
            if (!actorKey) { return false; }
            options = options || {};

            var store = root.zseMutexStore;
            // 本机规则还没预读进来时先等它读完，读完再补装一次
            if (store && typeof store.isLoaded === "function" && !store.isLoaded()) {
                if (typeof store.preload === "function") {
                    store.preload(function () {
                        if (currentActorKey() === actorKey) {
                            applyForActor(actorKey, options);
                        }
                    });
                }
                return false;
            }
            // 要安装的立绘不是当前加载的立绘：先不碰 actorHooks，也别去捕获当前立绘的
            // 内置 hook（否则会把别的立绘的规则记到这个立绘名下），等它自己加载时再装~
            if (currentActorKey() !== actorKey) { return false; }
            // 在覆盖 actorHooks 之前，先把立绘脚本自己注册的那份留底
            captureBuiltin(actorKey);
            var actorName = currentActorName();
            var hooks = root.actorHooks;
            if (!actorName || !hooks) { return false; }

            // 预览页签从父窗口拿到了权威规则状态：没有保存过本机规则时明确要求用立绘自带规则，
            // 避免预览 iframe 里自己那份还没刷新到的本机规则缓存把新保存 / 删除结果盖掉~
            if (!Object.prototype.hasOwnProperty.call(options, "source") && options.useBuiltin) {
                restoreBuiltin(actorKey, actorName);
                lastErrors[actorKey] = null;
                if (options.refresh) { neutralRefresh(); }
                return true;
            }

            var rule = (store && typeof store.getRule === "function") ? store.getRule(actorKey) : null;
            // options.source 由「预览」页签传入，用来临时执行互斥编辑器里还没保存的源码（不写入本机规则）~
            var hasSourceOverride = Object.prototype.hasOwnProperty.call(options, "source");
            var ruleSource = hasSourceOverride
                ? String(options.source == null ? "" : options.source)
                : ((rule && typeof rule.source === "string") ? rule.source : null);
            if (ruleSource !== null) {
                var program = compileSource(ruleSource);
                if (program.ok) {
                    var hook = createHook(program, getAppHost(), {
                        onError: (function (key) {
                            return function (info) { lastErrors[key] = info; };
                        })(actorKey)
                    });
                    if (typeof hook === "function") {
                        hook._zseMutexInstalled = true;
                        hook._zseMutexActorKey = actorKey;
                        hooks[actorName] = hook;
                        installedHooks[actorKey] = hook;
                        lastErrors[actorKey] = null;
                        if (options.refresh) { neutralRefresh(); }
                        return true;
                    }
                }
                // 规则存坏了（理论上保存前都检查过）或预览里的临时源码语法有错：先退回内置规则，别让立绘完全不能点
                var bad = (program.errors && program.errors[0]) || {};
                lastErrors[actorKey] = {
                    message: bad.message || "互斥规则无法编译",
                    line: bad.line || 0,
                    column: bad.column || 0,
                    compile: true,
                    source: ruleSource
                };
                restoreBuiltin(actorKey, actorName);
                if (options.refresh) { neutralRefresh(); }
                return false;
            }

            // 没有本机规则：用回立绘脚本自带的 actorHooks
            restoreBuiltin(actorKey, actorName);
            lastErrors[actorKey] = null;
            if (options.refresh) { neutralRefresh(); }
            return true;
        }

        return {
            applyForActor: applyForActor,
            // 给编辑器拿内置立绘原本 actorHooks 的源码（没有自带 actorHooks 时为空）
            getBuiltinSource: function (actorKey) {
                return builtinSources[actorKey] || "";
            },
            getBuiltinHook: function (actorKey) {
                return builtinHooks[actorKey] || null;
            },
            getInstalledHook: function (actorKey) {
                return installedHooks[actorKey] || null;
            },
            isOverridden: function (actorKey) {
                return !!installedHooks[actorKey];
            },
            isActiveActor: function (actorKey) {
                return currentActorKey() === actorKey;
            },
            getLastError: function (actorKey) {
                return lastErrors[actorKey] || null;
            },
            clearLastError: function (actorKey) {
                lastErrors[actorKey] = null;
            },
            createAppHost: getAppHost,
            neutralRefresh: neutralRefresh
        };
    })();

    // 导出给页面使用（同时挂到 globalThis，方便单独测试引擎核心）
    var exported = {
        VERSION: VERSION,
        MAX_SOURCE_LENGTH: MAX_SOURCE_LENGTH,
        LEGACY_HELPERS: LEGACY_HELPERS,
        CN_HELPERS: CN_HELPERS,
        HELPER_NAMES: HELPER_NAMES,
        API_DOC: API_DOC,
        EXAMPLE_SOURCE: EXAMPLE_SOURCE,
        normalizeSource: normalizeSource,
        detectStyle: detectStyle,
        check: checkSource,
        compile: compileSource,
        createHook: createHook,
        run: runRule,
        runtime: runtime
    };
    root.zseMutexEngine = exported;
    root.zseMutexRuntime = runtime;
    // decideView.js 在立绘脚本加载完后调用这个入口来安装/还原本机互斥规则
    root.zseApplyMutexRule = function (actorKey, options) {
        return runtime.applyForActor(actorKey, options);
    };
})(typeof window !== "undefined" ? window : (typeof globalThis !== "undefined" ? globalThis : this));
