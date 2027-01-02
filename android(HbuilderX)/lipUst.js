/*
 * 俊达萌立绘编辑器 · UST 乐谱驱动口型（BETA）
 * SPDX-License-Identifier: GPL-3.0-only
 *
 * 现在「朗读对口型」只能按响度判断张嘴大小，同一个响度下啊和哦长得一样。
 * 这个文件把 UTAU 的 .ust 读进来，用音符的时值和歌词决定「该是哪个元音」，
 * 响度只留作「有没有在发声 / 说得多轻」的补充。
 *
 * 本文件只做纯计算，不碰 DOM，桌面端与手机端共用同一份（tools/check-lipmp4-sync.mjs 一起验）。
 *
 * 用法：
 *   var track = LipUst.parse(text);            // 文本 → 音符表
 *   var off   = LipUst.estimateOffset(track, envelope, envRate, duration);
 *   var vowel = LipUst.vowelAt(track, t, off);  // 某一时刻该用哪个元音
 */

(function (global) {
    "use strict";

    // ============================================================
    // 一、文本解码：老 ust 很多是 Shift-JIS
    // ============================================================

    function decode(input) {
        var u8 = (input instanceof Uint8Array) ? input : new Uint8Array(input);
        // 先按 UTF-8 严格解码，成功就说明是 UTF-8（新版本 UTAU / OpenUtau 存的）
        try {
            return new TextDecoder("utf-8", { fatal: true }).decode(u8);
        }
        catch (e) { /* 不是合法 UTF-8，往下试 Shift-JIS */ }
        try {
            return new TextDecoder("shift_jis").decode(u8);
        }
        catch (e2) {
            return new TextDecoder("utf-8").decode(u8);
        }
    }

    // ============================================================
    // 二、元音判定：拼音 / 假名 / 汉字 三条路
    // ============================================================

    // 拼音声母（长的放前面，zh/ch/sh 必须先吃掉）
    var PINYIN_INITS = ["zh", "ch", "sh", "b", "p", "m", "f", "d", "t", "n", "l",
        "g", "k", "h", "j", "q", "x", "r", "z", "c", "s", "y", "w"];

    // 韵母 → 主元音（韵腹）。唱歌时嘴型基本跟着韵腹走。
    var PINYIN_FINALS = {
        "a": "a", "o": "o", "e": "e", "i": "i", "u": "u", "v": "u", "ê": "e",
        "ai": "a", "ei": "e", "ao": "a", "ou": "o",
        "an": "a", "en": "e", "ang": "a", "eng": "e", "er": "e",
        "ia": "a", "ie": "e", "iao": "a", "iu": "o", "ian": "e", "in": "i",
        "iang": "a", "ing": "i", "iong": "o",
        "ua": "a", "uo": "o", "uai": "a", "ui": "e", "uan": "a", "un": "e",
        "uang": "a", "ueng": "e",
        "ve": "e", "van": "e", "vn": "u",
        "ue": "e", "üe": "e", "üan": "e", "ün": "u",
        "ng": "e", "n": "e", "m": "u"
    };

    function vowelOfPinyin(raw) {
        var sy = String(raw || "").toLowerCase().replace(/[0-9]/g, "").replace(/u:/g, "v").replace(/ü/g, "v");
        if (!sy) { return null; }
        // y / w 开头的写法先还原成真正的韵母：yi→i、yu→v、ya→ia、wu→u、wa→ua
        if (sy.charAt(0) === "y") {
            var yRest = sy.slice(1);
            if (!yRest) { return "i"; }
            if (yRest.charAt(0) === "u") { sy = "v" + yRest.slice(1); }
            else if (yRest.charAt(0) === "i") { sy = yRest; }
            else { sy = "i" + yRest; }
        }
        else if (sy.charAt(0) === "w") {
            var wRest = sy.slice(1);
            sy = wRest ? ("u" + wRest) : "u";
        }
        // 整体认读：zhi/chi/shi/ri/zi/ci/si 的元音是舌尖音，嘴型最接近 i
        if (/^(zh|ch|sh|r|z|c|s)i$/.test(sy)) { return "i"; }
        for (var i = 0; i < PINYIN_INITS.length; i++) {
            var init = PINYIN_INITS[i];
            if (sy.indexOf(init) === 0) {
                var rest = sy.slice(init.length);
                // j/q/x 后面的 u 其实是 ü：juan→üan（韵腹 e）、jun→ün（圆唇 u）
                if (/^[jqx]$/.test(init) && rest.charAt(0) === "u") { rest = "v" + rest.slice(1); }
                if (PINYIN_FINALS[rest]) { return PINYIN_FINALS[rest]; }
                var guess = guessVowel(rest);
                if (guess) { return guess; }
            }
        }
        if (PINYIN_FINALS[sy]) { return PINYIN_FINALS[sy]; }
        return guessVowel(sy);
    }

    // 兜底：按「有 a 就是 a，其次 o、e」的直觉挑一个
    function guessVowel(s) {
        if (!s) { return null; }
        if (s.indexOf("a") >= 0) { return "a"; }
        if (s.indexOf("o") >= 0) { return "o"; }
        if (s.indexOf("e") >= 0) { return "e"; }
        if (s.indexOf("i") >= 0) { return "i"; }
        if (s.indexOf("u") >= 0 || s.indexOf("v") >= 0) { return "u"; }
        return null;
    }

    // 五十音：一行一个元音。小写拗音（ゃゅょ）和外来语小元音都算进本行，
    // 这样「きゃ」拿到的是 a，「しょ」拿到的是 o。
    var KANA_ROWS = [
        ["a", "あかさたなはまやらわがざだばぱぁゃゎゕアカサタナハマヤラワガザダバパァャヮヵ"],
        ["i", "いきしちにひみりゐぎじぢびぴぃイキシチニヒミリヰギジヂビピィ"],
        ["u", "うくすつぬふむゆるゔぐずづぶぷぅゅゥウクスツヌフムユルグズヅブプゥュ"],
        ["e", "えけせてねへめれゑげぜでべぺぇエケセテネヘメレヱゲゼデベペェ"],
        ["o", "おこそとのほもよろをごぞどぼぽぉょオコソトノホモヨロヲゴゾドボポォョ"]
    ];
    var KANA_VOWEL = {};
    (function () {
        for (var r = 0; r < KANA_ROWS.length; r++) {
            var chars = KANA_ROWS[r][1];
            for (var i = 0; i < chars.length; i++) { KANA_VOWEL[chars.charAt(i)] = KANA_ROWS[r][0]; }
        }
    })();

    function vowelOfKana(s) {
        // 整条都是长音符：跟着歌单上延长，交给调用方按延音处理
        if (/^[ー～\-]+$/.test(s)) { return "cont"; }
        // 从后往前找：拗音写在后面，取最后一个能识别的假名
        for (var i = s.length - 1; i >= 0; i--) {
            var ch = s.charAt(i);
            if (ch === "ー" || ch === "～" || ch === "-") { continue; } // 长音符：沿用前一个元音，下一轮会读到
            if (ch === "っ" || ch === "ッ") { return "closed"; }
            if (ch === "ん" || ch === "ン") { return "closed"; }
            if (KANA_VOWEL[ch]) { return KANA_VOWEL[ch]; }
        }
        return null;
    }

    // 汉字 → 韵腹：GB2312 一级+二级共 6763 字的紧凑表（两个等长字符串，按下标对齐）
    var LIP_UST_HANZI_CHARS="啊阿埃挨哎唉哀皑癌蔼矮艾碍爱隘鞍氨安俺按暗岸胺案肮昂盎凹敖熬翱袄傲奥懊澳芭捌扒叭吧笆八疤巴拔跋靶把耙坝霸罢爸白柏百摆佰败拜稗斑班搬扳般颁板版扮拌伴瓣半办绊邦帮梆榜膀绑棒磅蚌镑傍谤苞胞包褒剥薄雹保堡饱宝抱报暴豹鲍爆杯碑悲卑北辈背贝钡倍狈备惫焙被奔苯本笨崩绷甭泵蹦迸逼鼻比鄙笔彼碧蓖蔽毕毙毖币庇痹闭敝弊必辟壁臂避陛鞭边编贬扁便变卞辨辩辫遍标彪膘表鳖憋别瘪彬斌濒滨宾摈兵冰柄丙秉饼炳病并玻菠播拨钵波博勃搏铂箔伯帛舶脖膊渤泊驳捕卜哺补埠不布步簿部怖擦猜裁材才财睬踩采彩菜蔡餐参蚕残惭惨灿苍舱仓沧藏操糙槽曹草厕策侧册测层蹭插叉茬茶查碴搽察岔差诧拆柴豺搀掺蝉馋谗缠铲产阐颤昌猖场尝常长偿肠厂敞畅唱倡超抄钞朝嘲潮巢吵炒车扯撤掣彻澈郴臣辰尘晨忱沉陈趁衬撑称城橙成呈乘程惩澄诚承逞骋秤吃痴持匙池迟弛驰耻齿侈尺赤翅斥炽充冲虫崇宠抽酬畴踌稠愁筹仇绸瞅丑臭初出橱厨躇锄雏滁除楚础储矗搐触处揣川穿椽传船喘串疮窗幢床闯创吹炊捶锤垂春椿醇唇淳纯蠢戳绰疵茨磁雌辞慈瓷词此刺赐次聪葱囱匆从丛凑粗醋簇促蹿篡窜摧崔催脆瘁粹淬翠村存寸磋撮搓措挫错搭达答瘩打大呆歹傣戴带殆代贷袋待逮怠耽担丹单郸掸胆旦氮但惮淡诞弹蛋当挡党荡档刀捣蹈倒岛祷导到稻悼道盗德得的蹬灯登等瞪凳邓堤低滴迪敌笛狄涤翟嫡抵底地蒂第帝弟递缔颠掂滇碘点典靛垫电佃甸店惦奠淀殿碉叼雕凋刁掉吊钓调跌爹碟蝶迭谍叠丁盯叮钉顶鼎锭定订丢东冬董懂动栋侗恫冻洞兜抖斗陡豆逗痘都督毒犊独读堵睹赌杜镀肚度渡妒端短锻段断缎堆兑队对墩吨蹲敦顿囤钝盾遁掇哆多夺垛躲朵跺舵剁惰堕蛾峨鹅俄额讹娥恶厄扼遏鄂饿恩而儿耳尔饵洱二贰发罚筏伐乏阀法珐藩帆番翻樊矾钒繁凡烦反返范贩犯饭泛坊芳方肪房防妨仿访纺放菲非啡飞肥匪诽吠肺废沸费芬酚吩氛分纷坟焚汾粉奋份忿愤粪丰封枫蜂峰锋风疯烽逢冯缝讽奉凤佛否夫敷肤孵扶拂辐幅氟符伏俘服浮涪福袱弗甫抚辅俯釜斧脯腑府腐赴副覆赋复傅付阜父腹负富讣附妇缚咐噶嘎该改概钙盖溉干甘杆柑竿肝赶感秆敢赣冈刚钢缸肛纲岗港杠篙皋高膏羔糕搞镐稿告哥歌搁戈鸽胳疙割革葛格蛤阁隔铬个各给根跟耕更庚羹埂耿梗工攻功恭龚供躬公宫弓巩汞拱贡共钩勾沟苟狗垢构购够辜菇咕箍估沽孤姑鼓古蛊骨谷股故顾固雇刮瓜剐寡挂褂乖拐怪棺关官冠观管馆罐惯灌贯光广逛瑰规圭硅归龟闺轨鬼诡癸桂柜跪贵刽辊滚棍锅郭国果裹过哈骸孩海氦亥害骇酣憨邯韩含涵寒函喊罕翰撼捍旱憾悍焊汗汉夯杭航壕嚎豪毫郝好耗号浩呵喝荷菏核禾和何合盒貉阂河涸赫褐鹤贺嘿黑痕很狠恨哼亨横衡恒轰哄烘虹鸿洪宏弘红喉侯猴吼厚候后呼乎忽瑚壶葫胡蝴狐糊湖弧虎唬护互沪户花哗华猾滑画划化话槐徊怀淮坏欢环桓还缓换患唤痪豢焕涣宦幻荒慌黄磺蝗簧皇凰惶煌晃幌恍谎灰挥辉徽恢蛔回毁悔慧卉惠晦贿秽会烩汇讳诲绘荤昏婚魂浑混豁活伙火获或惑霍货祸击圾基机畸稽积箕肌饥迹激讥鸡姬绩缉吉极棘辑籍集及急疾汲即嫉级挤几脊己蓟技冀季伎祭剂悸济寄寂计记既忌际妓继纪嘉枷夹佳家加荚颊贾甲钾假稼价架驾嫁歼监坚尖笺间煎兼肩艰奸缄茧检柬碱硷拣捡简俭剪减荐槛鉴践贱见键箭件健舰剑饯渐溅涧建僵姜将浆江疆蒋桨奖讲匠酱降蕉椒礁焦胶交郊浇骄娇嚼搅铰矫侥脚狡角饺缴绞剿教酵轿较叫窖揭接皆秸街阶截劫节桔杰捷睫竭洁结解姐戒藉芥界借介疥诫届巾筋斤金今津襟紧锦仅谨进靳晋禁近烬浸尽劲荆兢茎睛晶鲸京惊精粳经井警景颈静境敬镜径痉靖竟竞净炯窘揪究纠玖韭久灸九酒厩救旧臼舅咎就疚鞠拘狙疽居驹菊局咀矩举沮聚拒据巨具距踞锯俱句惧炬剧捐鹃娟倦眷卷绢撅攫抉掘倔爵觉决诀绝均菌钧军君峻俊竣浚郡骏喀咖卡咯开揩楷凯慨刊堪勘坎砍看康慷糠扛抗亢炕考拷烤靠坷苛柯棵磕颗科壳咳可渴克刻客课肯啃垦恳坑吭空恐孔控抠口扣寇枯哭窟苦酷库裤夸垮挎跨胯块筷侩快宽款匡筐狂框矿眶旷况亏盔岿窥葵奎魁傀馈愧溃坤昆捆困括扩廓阔垃拉喇蜡腊辣啦莱来赖蓝婪栏拦篮阑兰澜谰揽览懒缆烂滥琅榔狼廊郎朗浪捞劳牢老佬姥酪烙涝勒乐雷镭蕾磊累儡垒擂肋类泪棱楞冷厘梨犁黎篱狸离漓理李里鲤礼莉荔吏栗丽厉励砾历利傈例俐痢立粒沥隶力璃哩俩联莲连镰廉怜涟帘敛脸链恋炼练粮凉梁粱良两辆量晾亮谅撩聊僚疗燎寥辽潦了撂镣廖料列裂烈劣猎琳林磷霖临邻鳞淋凛赁吝拎玲菱零龄铃伶羚凌灵陵岭领另令溜琉榴硫馏留刘瘤流柳六龙聋咙笼窿隆垄拢陇楼娄搂篓漏陋芦卢颅庐炉掳卤虏鲁麓碌露路赂鹿潞禄录陆戮驴吕铝侣旅履屡缕虑氯律率滤绿峦挛孪滦卵乱掠略抡轮伦仑沦纶论萝螺罗逻锣箩骡裸落洛骆络妈麻玛码蚂马骂嘛吗埋买麦卖迈脉瞒馒蛮满蔓曼慢漫谩芒茫盲氓忙莽猫茅锚毛矛铆卯茂冒帽貌贸么玫枚梅酶霉煤没眉媒镁每美昧寐妹媚门闷们萌蒙檬盟锰猛梦孟眯醚靡糜迷谜弥米秘觅泌蜜密幂棉眠绵冕免勉娩缅面苗描瞄藐秒渺庙妙蔑灭民抿皿敏悯闽明螟鸣铭名命谬摸摹蘑模膜磨摩魔抹末莫墨默沫漠寞陌谋牟某拇牡亩姆母墓暮幕募慕木目睦牧穆拿哪呐钠那娜纳氖乃奶耐奈南男难囊挠脑恼闹淖呢馁内嫩能妮霓倪泥尼拟你匿腻逆溺蔫拈年碾撵捻念娘酿鸟尿捏聂孽啮镊镍涅您柠狞凝宁拧泞牛扭钮纽脓浓农弄奴努怒女暖虐疟挪懦糯诺哦欧鸥殴藕呕偶沤啪趴爬帕怕琶拍排牌徘湃派攀潘盘磐盼畔判叛乓庞旁耪胖抛咆刨炮袍跑泡呸胚培裴赔陪配佩沛喷盆砰抨烹澎彭蓬棚硼篷膨朋鹏捧碰坯砒霹批披劈琵毗啤脾疲皮匹痞僻屁譬篇偏片骗飘漂瓢票撇瞥拼频贫品聘乒坪苹萍平凭瓶评屏坡泼颇婆破魄迫粕剖扑铺仆莆葡菩蒲埔朴圃普浦谱曝瀑期欺栖戚妻七凄漆柒沏其棋奇歧畦崎脐齐旗祈祁骑起岂乞企启契砌器气迄弃汽泣讫掐恰洽牵扦钎铅千迁签仟谦乾黔钱钳前潜遣浅谴堑嵌欠歉枪呛腔羌墙蔷强抢橇锹敲悄桥瞧乔侨巧鞘撬翘峭俏窍切茄且怯窃钦侵亲秦琴勤芹擒禽寝沁青轻氢倾卿清擎晴氰情顷请庆琼穷秋丘邱球求囚酋泅趋区蛆曲躯屈驱渠取娶龋趣去圈颧权醛泉全痊拳犬券劝缺炔瘸却鹊榷确雀裙群然燃冉染瓤壤攘嚷让饶扰绕惹热壬仁人忍韧任认刃妊纫扔仍日戎茸蓉荣融熔溶容绒冗揉柔肉茹蠕儒孺如辱乳汝入褥软阮蕊瑞锐闰润若弱撒洒萨腮鳃塞赛三叁伞散桑嗓丧搔骚扫嫂瑟色涩森僧莎砂杀刹沙纱傻啥煞筛晒珊苫杉山删煽衫闪陕擅赡膳善汕扇缮墒伤商赏晌上尚裳梢捎稍烧芍勺韶少哨邵绍奢赊蛇舌舍赦摄射慑涉社设砷申呻伸身深娠绅神沈审婶甚肾慎渗声生甥牲升绳省盛剩胜圣师失狮施湿诗尸虱十石拾时什食蚀实识史矢使屎驶始式示士世柿事拭誓逝势是嗜噬适仕侍释饰氏市恃室视试收手首守寿授售受瘦兽蔬枢梳殊抒输叔舒淑疏书赎孰熟薯暑曙署蜀黍鼠属术述树束戍竖墅庶数漱恕刷耍摔衰甩帅栓拴霜双爽谁水睡税吮瞬顺舜说硕朔烁斯撕嘶思私司丝死肆寺嗣四伺似饲巳松耸怂颂送宋讼诵搜艘擞嗽苏酥俗素速粟僳塑溯宿诉肃酸蒜算虽隋随绥髓碎岁穗遂隧祟孙损笋蓑梭唆缩琐索锁所塌他它她塔獭挞蹋踏胎苔抬台泰酞太态汰坍摊贪瘫滩坛檀痰潭谭谈坦毯袒碳探叹炭汤塘搪堂棠膛唐糖倘躺淌趟烫掏涛滔绦萄桃逃淘陶讨套特藤腾疼誊梯剔踢锑提题蹄啼体替嚏惕涕剃屉天添填田甜恬舔腆挑条迢眺跳贴铁帖厅听烃汀廷停亭庭挺艇通桐酮瞳同铜彤童桶捅筒统痛偷投头透凸秃突图徒途涂屠土吐兔湍团推颓腿蜕褪退吞屯臀拖托脱鸵陀驮驼椭妥拓唾挖哇蛙洼娃瓦袜歪外豌弯湾玩顽丸烷完碗挽晚皖惋宛婉万腕汪王亡枉网往旺望忘妄威巍微危韦违桅围唯惟为潍维苇萎委伟伪尾纬未蔚味畏胃喂魏位渭谓尉慰卫瘟温蚊文闻纹吻稳紊问嗡翁瓮挝蜗涡窝我斡卧握沃巫呜钨乌污诬屋无芜梧吾吴毋武五捂午舞伍侮坞戊雾晤物勿务悟误昔熙析西硒矽晰嘻吸锡牺稀息希悉膝夕惜熄烯溪汐犀檄袭席习媳喜铣洗系隙戏细瞎虾匣霞辖暇峡侠狭下厦夏吓掀锨先仙鲜纤咸贤衔舷闲涎弦嫌显险现献县腺馅羡宪陷限线相厢镶香箱襄湘乡翔祥详想响享项巷橡像向象萧硝霄削哮嚣销消宵淆晓小孝校肖啸笑效楔些歇蝎鞋协挟携邪斜胁谐写械卸蟹懈泄泻谢屑薪芯锌欣辛新忻心信衅星腥猩惺兴刑型形邢行醒幸杏性姓兄凶胸匈汹雄熊休修羞朽嗅锈秀袖绣墟戌需虚嘘须徐许蓄酗叙旭序畜恤絮婿绪续轩喧宣悬旋玄选癣眩绚靴薛学穴雪血勋熏循旬询寻驯巡殉汛训讯逊迅压押鸦鸭呀丫芽牙蚜崖衙涯雅哑亚讶焉咽阉烟淹盐严研蜒岩延言颜阎炎沿奄掩眼衍演艳堰燕厌砚雁唁彦焰宴谚验殃央鸯秧杨扬佯疡羊洋阳氧仰痒养样漾邀腰妖瑶摇尧遥窑谣姚咬舀药要耀椰噎耶爷野冶也页掖业叶曳腋夜液一壹医揖铱依伊衣颐夷遗移仪胰疑沂宜姨彝椅蚁倚已乙矣以艺抑易邑屹亿役臆逸肄疫亦裔意毅忆义益溢诣议谊译异翼翌绎茵荫因殷音阴姻吟银淫寅饮尹引隐印英樱婴鹰应缨莹萤营荧蝇迎赢盈影颖硬映哟拥佣臃痈庸雍踊蛹咏泳涌永恿勇用幽优悠忧尤由邮铀犹油游酉有友右佑釉诱又幼迂淤于盂榆虞愚舆余俞逾鱼愉渝渔隅予娱雨与屿禹宇语羽玉域芋郁吁遇喻峪御愈欲狱育誉浴寓裕预豫驭鸳渊冤元垣袁原援辕园员圆猿源缘远苑愿怨院曰约越跃钥岳粤月悦阅耘云郧匀陨允运蕴酝晕韵孕匝砸杂栽哉灾宰载再在咱攒暂赞赃脏葬遭糟凿藻枣早澡蚤躁噪造皂灶燥责择则泽贼怎增憎曾赠扎喳渣札轧铡闸眨栅榨咋乍炸诈摘斋宅窄债寨瞻毡詹粘沾盏斩辗崭展蘸栈占战站湛绽樟章彰漳张掌涨杖丈帐账仗胀瘴障招昭找沼赵照罩兆肇召遮折哲蛰辙者锗蔗这浙珍斟真甄砧臻贞针侦枕疹诊震振镇阵蒸挣睁征狰争怔整拯正政帧症郑证芝枝支吱蜘知肢脂汁之织职直植殖执值侄址指止趾只旨纸志挚掷至致置帜峙制智秩稚质炙痔滞治窒中盅忠钟衷终种肿重仲众舟周州洲诌粥轴肘帚咒皱宙昼骤珠株蛛朱猪诸诛逐竹烛煮拄瞩嘱主著柱助蛀贮铸筑住注祝驻抓爪拽专砖转撰赚篆桩庄装妆撞壮状椎锥追赘坠缀谆准捉拙卓桌琢茁酌啄着灼浊兹咨资姿滋淄孜紫仔籽滓子自渍字鬃棕踪宗综总纵邹走奏揍租足卒族祖诅阻组钻纂嘴醉最罪尊遵昨左佐柞做作坐座亍丌兀丐廿卅丕亘丞鬲孬噩丨禺丿匕乇夭爻卮氐囟胤馗毓睾鼗丶亟鼐乜乩亓芈孛啬嘏仄厍厝厣厥厮靥赝匚叵匦匮匾赜卦卣刂刈刎刭刳刿剀剌剞剡剜蒯剽劂劁劐劓冂罔亻仃仉仂仨仡仫仞伛仳伢佤仵伥伧伉伫佞佧攸佚佝佟佗伲伽佶佴侑侉侃侏佾佻侪佼侬侔俦俨俪俅俚俣俜俑俟俸倩偌俳倬倏倮倭俾倜倌倥倨偾偃偕偈偎偬偻傥傧傩傺僖儆僭僬僦僮儇儋仝氽佘佥俎龠汆籴兮巽黉馘冁夔勹匍訇匐凫夙兕亠兖亳衮袤亵脔裒禀嬴蠃羸冫冱冽冼凇冖冢冥讠讦讧讪讴讵讷诂诃诋诏诎诒诓诔诖诘诙诜诟诠诤诨诩诮诰诳诶诹诼诿谀谂谄谇谌谏谑谒谔谕谖谙谛谘谝谟谠谡谥谧谪谫谮谯谲谳谵谶卩卺阝阢阡阱阪阽阼陂陉陔陟陧陬陲陴隈隍隗隰邗邛邝邙邬邡邴邳邶邺邸邰郏郅邾郐郄郇郓郦郢郜郗郛郫郯郾鄄鄢鄞鄣鄱鄯鄹酃酆刍奂劢劬劭劾哿勐勖勰叟燮矍廴凵凼鬯厶弁畚巯坌垩垡塾墼壅壑圩圬圪圳圹圮圯坜圻坂坩垅坫垆坼坻坨坭坶坳垭垤垌垲埏垧垴垓垠埕埘埚埙埒垸埴埯埸埤埝堋堍埽埭堀堞堙塄堠塥塬墁墉墚墀馨鼙懿艹艽艿芏芊芨芄芎芑芗芙芫芸芾芰苈苊苣芘芷芮苋苌苁芩芴芡芪芟苄苎芤苡茉苷苤茏茇苜苴苒苘茌苻苓茑茚茆茔茕苠苕茜荑荛荜茈莒茼茴茱莛荞茯荏荇荃荟荀茗荠茭茺茳荦荥荨茛荩荬荪荭荮莰荸莳莴莠莪莓莜莅荼莶莩荽莸荻莘莞莨莺莼菁萁菥菘堇萘萋菝菽菖萜萸萑萆菔菟萏萃菸菹菪菅菀萦菰菡葜葑葚葙葳蒇蒈葺蒉葸萼葆葩葶蒌蒎萱葭蓁蓍蓐蓦蒽蓓蓊蒿蒺蓠蒡蒹蒴蒗蓥蓣蔌甍蔸蓰蔹蔟蔺蕖蔻蓿蓼蕙蕈蕨蕤蕞蕺瞢蕃蕲蕻薤薨薇薏蕹薮薜薅薹薷薰藓藁藜藿蘧蘅蘩蘖蘼廾弈夼奁耷奕奚奘匏尢尥尬尴扌扪抟抻拊拚拗拮挢拶挹捋捃掭揶捱捺掎掴捭掬掊捩掮掼揲揸揠揿揄揞揎摒揆掾摅摁搋搛搠搌搦搡摞撄摭撖摺撷撸撙撺擀擐擗擤擢攉攥攮弋忒甙弑卟叱叽叩叨叻吒吖吆呋呒呓呔呖呃吡呗呙吣吲咂咔呷呱呤咚咛咄呶呦咝哐咭哂咴哒咧咦哓哔呲咣哕咻咿哌哙哚哜咩咪咤哝哏哞唛哧唠哽唔哳唢唣唏唑唧唪啧喏喵啉啭啁啕唿啐唼唷啖啵啶啷唳唰啜喋嗒喃喱喹喈喁喟啾嗖喑啻嗟喽喾喔喙嗪嗷嗉嘟嗑嗫嗬嗔嗦嗝嗄嗯嗥嗲嗳嗌嗍嗨嗵嗤辔嘞嘈嘌嘁嘤嘣嗾嘀嘧嘭噘嘹噗嘬噍噢噙噜噌噔嚆噤噱噫噻噼嚅嚓嚯囔囗囝囡囵囫囹囿圄圊圉圜帏帙帔帑帱帻帼帷幄幔幛幞幡岌屺岍岐岖岈岘岙岑岚岜岵岢岽岬岫岱岣峁岷峄峒峤峋峥崂崃崧崦崮崤崞崆崛嵘崾崴崽嵬嵛嵯嵝嵫嵋嵊嵩嵴嶂嶙嶝豳嶷巅彳彷徂徇徉後徕徙徜徨徭徵徼衢彡犭犰犴犷犸狃狁狎狍狒狨狯狩狲狴狷猁狳猃狺狻猗猓猡猊猞猝猕猢猹猥猬猸猱獐獍獗獠獬獯獾舛夥飧夤夂饣饧饨饩饪饫饬饴饷饽馀馄馇馊馍馐馑馓馔馕庀庑庋庖庥庠庹庵庾庳赓廒廑廛廨廪膺忄忉忖忏怃忮怄忡忤忾怅怆忪忭忸怙怵怦怛怏怍怩怫怊怿怡恸恹恻恺恂恪恽悖悚悭悝悃悒悌悛惬悻悱惝惘惆惚悴愠愦愕愣惴愀愎愫慊慵憬憔憧憷懔懵忝隳闩闫闱闳闵闶闼闾阃阄阆阈阊阋阌阍阏阒阕阖阗阙阚丬爿戕氵汔汜汊沣沅沐沔沌汨汩汴汶沆沩泐泔沭泷泸泱泗沲泠泖泺泫泮沱泓泯泾洹洧洌浃浈洇洄洙洎洫浍洮洵洚浏浒浔洳涑浯涞涠浞涓涔浜浠浼浣渚淇淅淞渎涿淠渑淦淝淙渖涫渌涮渫湮湎湫溲湟溆湓湔渲渥湄滟溱溘滠漭滢溥溧溽溻溷滗溴滏溏滂溟潢潆潇漤漕滹漯漶潋潴漪漉漩澉澍澌潸潲潼潺濑濉澧澹澶濂濡濮濞濠濯瀚瀣瀛瀹瀵灏灞宀宄宕宓宥宸甯骞搴寤寮褰寰蹇謇辶迓迕迥迮迤迩迦迳迨逅逄逋逦逑逍逖逡逵逶逭逯遄遑遒遐遨遘遢遛暹遴遽邂邈邃邋彐彗彖彘尻咫屐屙孱屣屦羼弪弩弭艴弼鬻屮妁妃妍妩妪妣妗姊妫妞妤姒妲妯姗妾娅娆姝娈姣姘姹娌娉娲娴娑娣娓婀婧婊婕娼婢婵胬媪媛婷婺媾嫫媲嫒嫔媸嫠嫣嫱嫖嫦嫘嫜嬉嬗嬖嬲嬷孀尕尜孚孥孳孑孓孢驵驷驸驺驿驽骀骁骅骈骊骐骒骓骖骘骛骜骝骟骠骢骣骥骧纟纡纣纥纨纩纭纰纾绀绁绂绉绋绌绐绔绗绛绠绡绨绫绮绯绱绲缍绶绺绻绾缁缂缃缇缈缋缌缏缑缒缗缙缜缛缟缡缢缣缤缥缦缧缪缫缬缭缯缰缱缲缳缵幺畿巛甾邕玎玑玮玢玟珏珂珑玷玳珀珉珈珥珙顼琊珩珧珞玺珲琏琪瑛琦琥琨琰琮琬琛琚瑁瑜瑗瑕瑙瑷瑭瑾璜璎璀璁璇璋璞璨璩璐璧瓒璺韪韫韬杌杓杞杈杩枥枇杪杳枘枧杵枨枞枭枋杷杼柰栉柘栊柩枰栌柙枵柚枳柝栀柃枸柢栎柁柽栲栳桠桡桎桢桄桤梃栝桕桦桁桧桀栾桊桉栩梵梏桴桷梓桫棂楮棼椟椠棹椤棰椋椁楗棣椐楱椹楠楂楝榄楫榀榘楸椴槌榇榈槎榉楦楣楹榛榧榻榫榭槔榱槁槊槟榕槠榍槿樯槭樗樘橥槲橄樾檠橐橛樵檎橹樽樨橘橼檑檐檩檗檫猷獒殁殂殇殄殒殓殍殚殛殡殪轫轭轱轲轳轵轶轸轷轹轺轼轾辁辂辄辇辋辍辎辏辘辚軎戋戗戛戟戢戡戥戤戬臧瓯瓴瓿甏甑甓攴旮旯旰昊昙杲昃昕昀炅曷昝昴昱昶昵耆晟晔晁晏晖晡晗晷暄暌暧暝暾曛曜曦曩贲贳贶贻贽赀赅赆赈赉赇赍赕赙觇觊觋觌觎觏觐觑牮犟牝牦牯牾牿犄犋犍犏犒挈挲掰搿擘耄毪毳毽毵毹氅氇氆氍氕氘氙氚氡氩氤氪氲攵敕敫牍牒牖爰虢刖肟肜肓肼朊肽肱肫肭肴肷胧胨胩胪胛胂胄胙胍胗朐胝胫胱胴胭脍脎胲胼朕脒豚脶脞脬脘脲腈腌腓腴腙腚腱腠腩腼腽腭腧塍媵膈膂膑滕膣膪臌朦臊膻臁膦欤欷欹歃歆歙飑飒飓飕飙飚殳彀毂觳斐齑斓於旆旄旃旌旎旒旖炀炜炖炝炻烀炷炫炱烨烊焐焓焖焯焱煳煜煨煅煲煊煸煺熘熳熵熨熠燠燔燧燹爝爨灬焘煦熹戾戽扃扈扉礻祀祆祉祛祜祓祚祢祗祠祯祧祺禅禊禚禧禳忑忐怼恝恚恧恁恙恣悫愆愍慝憩憝懋懑戆肀聿沓泶淼矶矸砀砉砗砘砑斫砭砜砝砹砺砻砟砼砥砬砣砩硎硭硖硗砦硐硇硌硪碛碓碚碇碜碡碣碲碹碥磔磙磉磬磲礅磴礓礤礞礴龛黹黻黼盱眄眍盹眇眈眚眢眙眭眦眵眸睐睑睇睃睚睨睢睥睿瞍睽瞀瞌瞑瞟瞠瞰瞵瞽町畀畎畋畈畛畲畹疃罘罡罟詈罨罴罱罹羁罾盍盥蠲钅钆钇钋钊钌钍钏钐钔钗钕钚钛钜钣钤钫钪钭钬钯钰钲钴钶钷钸钹钺钼钽钿铄铈铉铊铋铌铍铎铐铑铒铕铖铗铙铘铛铞铟铠铢铤铥铧铨铪铩铫铮铯铳铴铵铷铹铼铽铿锃锂锆锇锉锊锍锎锏锒锓锔锕锖锘锛锝锞锟锢锪锫锩锬锱锲锴锶锷锸锼锾锿镂锵镄镅镆镉镌镎镏镒镓镔镖镗镘镙镛镞镟镝镡镢镤镥镦镧镨镩镪镫镬镯镱镲镳锺矧矬雉秕秭秣秫稆嵇稃稂稞稔稹稷穑黏馥穰皈皎皓皙皤瓞瓠甬鸠鸢鸨鸩鸪鸫鸬鸲鸱鸶鸸鸷鸹鸺鸾鹁鹂鹄鹆鹇鹈鹉鹋鹌鹎鹑鹕鹗鹚鹛鹜鹞鹣鹦鹧鹨鹩鹪鹫鹬鹱鹭鹳疒疔疖疠疝疬疣疳疴疸痄疱疰痃痂痖痍痣痨痦痤痫痧瘃痱痼痿瘐瘀瘅瘌瘗瘊瘥瘘瘕瘙瘛瘼瘢瘠癀瘭瘰瘿瘵癃瘾瘳癍癞癔癜癖癫癯翊竦穸穹窀窆窈窕窦窠窬窨窭窳衤衩衲衽衿袂袢裆袷袼裉裢裎裣裥裱褚裼裨裾裰褡褙褓褛褊褴褫褶襁襦襻疋胥皲皴矜耒耔耖耜耠耢耥耦耧耩耨耱耋耵聃聆聍聒聩聱覃顸颀颃颉颌颍颏颔颚颛颞颟颡颢颥颦虍虔虬虮虿虺虼虻蚨蚍蚋蚬蚝蚧蚣蚪蚓蚩蚶蛄蚵蛎蚰蚺蚱蚯蛉蛏蚴蛩蛱蛲蛭蛳蛐蜓蛞蛴蛟蛘蛑蜃蜇蛸蜈蜊蜍蜉蜣蜻蜞蜥蜮蜚蜾蝈蜴蜱蜩蜷蜿螂蜢蝽蝾蝻蝠蝰蝌蝮螋蝓蝣蝼蝤蝙蝥螓螯螨蟒蟆螈螅螭螗螃螫蟥螬螵螳蟋蟓螽蟑蟀蟊蟛蟪蟠蟮蠖蠓蟾蠊蠛蠡蠹蠼缶罂罄罅舐竺竽笈笃笄笕笊笫笏筇笸笪笙笮笱笠笥笤笳笾笞筘筚筅筵筌筝筠筮筻筢筲筱箐箦箧箸箬箝箨箅箪箜箢箫箴篑篁篌篝篚篥篦篪簌篾篼簏簖簋簟簪簦簸籁籀臾舁舂舄臬衄舡舢舣舭舯舨舫舸舻舳舴舾艄艉艋艏艚艟艨衾袅袈裘裟襞羝羟羧羯羰羲籼敉粑粝粜粞粢粲粼粽糁糇糌糍糈糅糗糨艮暨羿翎翕翥翡翦翩翮翳糸絷綦綮繇纛麸麴赳趄趔趑趱赧赭豇豉酊酐酎酏酤酢酡酰酩酯酽酾酲酴酹醌醅醐醍醑醢醣醪醭醮醯醵醴醺豕鹾趸跫踅蹙蹩趵趿趼趺跄跖跗跚跞跎跏跛跆跬跷跸跣跹跻跤踉跽踔踝踟踬踮踣踯踺蹀踹踵踽踱蹉蹁蹂蹑蹒蹊蹰蹶蹼蹯蹴躅躏躔躐躜躞豸貂貊貅貘貔斛觖觞觚觜觥觫觯訾謦靓雩雳雯霆霁霈霏霎霪霭霰霾龀龃龅龆龇龈龉龊龌黾鼋鼍隹隼隽雎雒瞿雠銎銮鋈錾鍪鏊鎏鐾鑫鱿鲂鲅鲆鲇鲈稣鲋鲎鲐鲑鲒鲔鲕鲚鲛鲞鲟鲠鲡鲢鲣鲥鲦鲧鲨鲩鲫鲭鲮鲰鲱鲲鲳鲴鲵鲶鲷鲺鲻鲼鲽鳄鳅鳆鳇鳊鳋鳌鳍鳎鳏鳐鳓鳔鳕鳗鳘鳙鳜鳝鳟鳢靼鞅鞑鞒鞔鞯鞫鞣鞲鞴骱骰骷鹘骶骺骼髁髀髅髂髋髌髑魅魃魇魉魈魍魑飨餍餮饕饔髟髡髦髯髫髻髭髹鬈鬏鬓鬟鬣麽麾縻麂麇麈麋麒鏖麝麟黛黜黝黠黟黢黩黧黥黪黯鼢鼬鼯鼹鼷鼽鼾齄";
    var LIP_UST_HANZI_VOWELS="aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaoaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiiiiiiiiieeeeeeeeeeeeaaaaeeeeiiiiiiiiiiiiiiiooooooooooooooooooououuuuuuuuuaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiooooooooooooooooouuuuuuuuuuuuuuuuaaaaaaaaaaaaaaeeeeeeeeeeeeooiiiiiiiiiiiiooooooouuuuaaaeeeeeeeeeeeooooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeiiiiiiiiiiiiiiiiiiieeeeeeeeeeeeeeeeaaaaaaaaaeeeeeeeiiiiiiiiiooooooooooooooooooouuuuuuuuuuuuuuaaaaaaeeeeeeeeeeeeeooooooooooooeeeeeeeeeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeuouuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeaeeeeeeeeeeeeeeeoooooooooooooooooooooooouuuuuuuuuuuuuuuuuuaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeooooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeaeeeeeeeeeeeeeeeeeeoooooooooooooooouuuuuuuuuuuuuuuuuuaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeooooooooooiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeaeeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaeaaaaaaaaaaaaaaaaaeeeeeeeeeueeeeeeeeeieeeeeeeiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuuuuaaaaaaaeeeeeeeeeeeeeeeeeeeeeaaaeaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeoooooooouuuuuuuaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiaeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaeaaaaeeeeeiiiiiiiiiiiiiiiiiiiiiiiiiioooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuaaaaaaeeeeeeeeeooooooooooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiieeeeeeeeeaaaaaaaaeeiiiiiiiiiiiiooooooooooooooooooooouuuuuuuuuuuuuuuaaaaaaaaaaaaaaaaaaaaaeeeeeiiiiiiiiiiieeeeeeeaaaaeeeeeeeiiiiiiioooooooouuuuaeeooooooooooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiieeeeaaaaeeiiiiiiiiiiiiiiooooooooouuuuuuuuuuuuuuuiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiaaaeeeeeeeeeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaeaeeeiiiiiiiiiiiiiiiiiiiiiiiioooooooooouuuuuuuuuuuuuaaaaaaaaaaaeeeeeeeeeeaaaaaaaaaaaaeeeeeeeeeeeeeeiooooooooooooouuuuuuuuuuaaeeeeeooaaaaaaaaaaaaaaaaaaeeeeeaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiieiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiioooooooooouuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuaaaaaaaaaaaeeeeeeeeooooiiiiiiiiiiiiiiiioooooooooooouuuuuuuuuuuuaaaeeeeeeeeeeeeeeooooooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeiiiiiiiiiiiiiiieeeeeeeeaaaaaeeeiiiiiiiiiiooooooooooooooooouuuuuuuuuuuaaeeeeeeeeeoooooooooooaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeooooooooouuuuuuuuuuuuuuuuuuuuuuuuuuuuuiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaeaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiiiiiiiiiioooooooooooooooouuuuuuuuuuuuuuuuuuuaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiioooooooooooooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuuaaaaaaaaaaaaaaaaaaaaeeeeaeeeeeeeeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeaaaaaaaaaaaaaaaaaaaaaaaaaaaeaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiooooooooooooooooooooooooouuuuuuuuuuuuuuuuuuuuuuuuuuaaaaaaaaaaaaaaaaeeeeeeeeooooooooeooiiiiiiiiaiiiiiiooooooooooouuuuuuuuaaeeeeeeoooaoooouiuaeaieeeaeeueioaaiiiieuaauiaeiiieeueeoaeieaaoeeeeaoaieiueaaiaaaaeaoioaeiaeaeueuiaauaaauiaoioooiaieoaauiaaaoooaioiuioieeoaouooiiaoueaeieooaioiiieaooaaoeeeueaiieooaeauouuuioaoeaeaoiioeiueeoioiaeoaoueueiauiaeaieeoaeeuaaaeooeueaeeeeeeuaaiieoauiieeeaeaaeeiuueiaeoeiaieoeieaeiaoaauaiieeiaaiuaeaeiiaiuiaaaaiaoaoieuaauaeeeueoeeieaaieeoeeauioeeueeaiiiiaaoeueioiuaaeoaaaaaieioeeaiaiieeuaaueieoeaaoaiiiiaaaueiaoiauaeeiieuiieeaoiueiaeuoioaeoauuaiiuiaiaioiaeiaiiuoeuiaueiaeeiiaoaoieeiaeooaiiooeeoiueueoieaaieiiioiaiauaeuaiuuaeauaeaiuaaeeaeaaieieaaioaaaeiuoeeeaiiaeoaiuueoieuiuouaeeeeeieaioeoeieoiaaueeaioueaeioiaeaiiaaoaaaoeaeuaaeaaiueeeaaiaauoeeaeaaiuaaieaueaeoaoaoiiaeeueaaaiiooaaieaiuiioaeaaauuiaieieoiiaaauioioaoiaieeaeiaiiaeoiaaoieiaoeoaiaeuaoaioieeoaiaaaueaoaoiaiaaeaaieeoeooiieouoeiauueeeeoeaeaeaaoaoieeaaiieoiieeauaaoiueeaieiaiuaoaeeaeuiouiuaeieaoeoeoaauaiieiuaeaeaaueoaoaoaiioaeeaaoauaooeoaaaeuooieeoiaieiieiaueaoaiaaaeauaaoaaaoeaaeoaoeiaiueiaiooieuiuaeeeaaieaeeaaoeiiiaeieuiiaoueaoooiaaaiueaoaoauieaiaeiiiaeauioouaaaoeouueaaoiuaiioaeaeeeeoeeeiiaeieaaoueeeeeeaiueoiaouieeeaaeoiaaueoauaieeeueeeeaaaaeiiaeaueeiueeaeeauouaioiaoaaooiiaeeaeieuiueaeaoueuuuaeoaeaieauiiouoieaeoeauaeaeaoaueeaoeaieeaiuiuaeiouaaiaiaaauoaeuiuaauiaaoaaeiaaeuuiaoaeieeaaeeaioeieeuaeaeeoauoeieaiaoauioaieeeauaaoaaoaoeiueaeaieaiaiieaiuaiuiuiueoeauuiiieouiaoaeaauaaiaiiaeoieeiaeaiauaaiuooiaiiiaaaaeaiaiaaaaauuieeaaiuoiuaaaeiieeaiuaoaaoaiaiuoeaaeiuaeuouuauaaeaiiieaeoooaaieaiaeieoeiieuaiieiaaeoaeaeaeaaaaiaaoiieieeeoeaoiaeouaaaoieeiiiueaoaeuauaaaaaiaieoaauauuiaeeeauaiaaiiaaeeueoaaauaieooiuaaoioiioiioeaaaaieaiiaoaeeeaaauauueioiueueaoeaoeiuoeaaeaiiuoaeeuauaeieeaeeaeaoioueiaiuauuaeioeaiueiuaeaioaoaouaeeeaaiiieeueuiieuiaiiaueeaoiouieeaaiiaeaeaoiueeiuaaaaaaeieoeaauaiieeaaeuaeaeaieeaiaeiaiiiaieaoiauaiiiuoiueaiauuuiueeaeaaeaaueeauauuueaeaoaieeuiaueoaoeooaiaaoeaaeooauaeooaeuiiaoaaaaeeieooaaaiaeuoieoaeaeueieuieiaueaaeiuiiaieaauoaauouueiaueaaiioiaeeaiuuaaeauaeaauueaaaeeoaaeiuaeeeaaauiiuoueiieiuuuoiiieaiaioiaeaeaeueaieeieieaeauuaeaiaaoeeaoeeaaioaoiaouiaaaaoaeoieeieueiaeeeaiueeaaeoaiuuueoeaaeaieiioaeioaieieoeaeiaeaiuiiaeaeeaauauiaiaiieeaaiaioaauaaeauuauaeaaooaueueouoeuaeoiaaiiioaaeoeaaeaaiauioaaaaaeeoaauaaeeeiaeoeoaeaiuaaoeeeeuoeaaieaieaoaaoaeeoeaaoiaiaaaoouaiaeuueauaaeooiaaoeoiiiouuiuaeeeieeuaeaaioeuooaaeuouuiieiaoaoiuueiuaaeeueieuaeieoaaouuuaeieiaioaeaaauaaaiiauoeaueueuuaaioaoaaioaiaaoiaoioaaieieuioioeeaaoeueuuiaaeieaaaeeeeeeauiiuoaeaueaieauaiueeieiaioaaooaooeiaiiaeaaaiaeeieaeaeaaauiueoiaeeeuieeaeooiiaueioaaoieooaaiiuioiaaoeeauiuuaiiiueooiiaaaaeeoaueeuouoooeaiaaaaaiiaaiaaaaiaoaaaeeaaoeaeeiuuoiiaiuuiuieaiuooaeeoiiaaeioieaaeeiaaaaieeuoeoiaoaaeeaooeiiiueouaeeaeoaouuoieuaaiioaaeuueiaeeoaoeiaaoaiiaoeaieiaiaiiaioaoaiuooaeiiiiueeeeiiiiiaauuoueiaaeaiiaoiuuoeiiaaeueeeuiuaaauaiuieioeoeueaaeuaiuaioaoaeaieeiaaioaiieoieeaouooeoeaiueuauuiaeaeiaoooiueauiouiiiiuieiieeaiaeaeuaaieuooiaoeeauouooauaoaoeioaaieuuuoaeeeeiaaeeieeiaeaaiiioeeauieaiieeeouaeaaiaaaeaeaioeaeiaaaaaeuooeeouuioeeioaaiueaaaaaiaaeaoaeaaaiioaoiaeoeiieuiiaeiauoaiuuiiaaeouaioaa";
    var HANZI_INDEX = null;
    function hanziVowel(ch) {
        if (!HANZI_INDEX) {
            HANZI_INDEX = {};
            for (var i = 0; i < LIP_UST_HANZI_CHARS.length; i++) {
                HANZI_INDEX[LIP_UST_HANZI_CHARS.charAt(i)] = LIP_UST_HANZI_VOWELS.charAt(i) || "a";
            }
        }
        return HANZI_INDEX[ch] || null;
    }

    function isHanzi(ch) { return /[\u4e00-\u9fa5]/.test(ch); }
    function isKana(ch) { return /[\u3040-\u30ff]/.test(ch); }

    // 一条歌词 → 元音
    // 返回："a" / "i" / "u" / "e" / "o" / "closed" / "cont" / "rest" / null
    function vowelOf(lyric) {
        var s = String(lyric == null ? "" : lyric).trim();
        if (!s) { return null; }
        if (s === "R" || s === "r") { return "rest"; }
        if (s === "-") { return "cont"; }
        if (/^(br|Br|BR)/.test(s)) { return "closed"; }

        var parts = s.split(/\s+/).filter(function (p) { return p; });
        // 一条上写了好几个字时，取最后一个能判定的（唱到结尾时的嘴型最明显）
        for (var i = parts.length - 1; i >= 0; i--) {
            var p = parts[i];
            var v = null;
            var last = p.charAt(p.length - 1);
            if (isHanzi(last)) { v = hanziVowel(last) || guessHanzi(p); }
            else if (isKana(last)) { v = vowelOfKana(p); }
            else if (/^[A-Za-z:'0-9\-]+$/.test(p)) {
                // 带声调数字（hao3）和尾横线（a-）的拼音也要认：先剥掉尾横线，
                // 声调数字交给 vowelOfPinyin 自己 replace 掉~
                v = vowelOfPinyin(p.replace(/-+$/, ""));
            }
            if (!v && isHanzi(p.charAt(0))) { v = hanziVowel(p.charAt(0)); }
            if (v) { return v; }
        }
        return null;
    }

    function guessHanzi(p) {
        for (var i = p.length - 1; i >= 0; i--) {
            var v = hanziVowel(p.charAt(i));
            if (v) { return v; }
        }
        return null;
    }

    // ============================================================
    // 三、解析 .ust
    // ============================================================

    var TICKS_PER_BEAT = 480;

    // 文本 → { tempo, preutterance, notes: [{ t, dur, lyric, vowel }] }
    function parse(text) {
        var lines = String(text || "").replace(/\r\n?/g, "\n").split("\n");
        var tempo = 120;
        var globalPre = 0;
        var notes = [];
        var cur = null;
        var seenSetting = false; // 第一轨开头的 [#SETTING] 只放全局设置，再遇到就说明换轨了
        var ended = false;

        function flush() {
            if (cur && cur.length > 0) { notes.push(cur); }
            cur = null;
        }

        for (var i = 0; i < lines.length; i++) {
            var line = lines[i].trim();
            if (!line) { continue; }
            var m = /^\[#(-?\d+)\]$/.exec(line);
            if (m) {
                flush();
                if (ended) { continue; }
                cur = { length: 0, lyric: "", pre: NaN };
                continue;
            }
            if (line === "[#TRACKEND]") { flush(); ended = true; continue; }
            if (/^\[#SETTING\]$/i.test(line)) {
                flush();
                if (seenSetting) { ended = true; }
                seenSetting = true;
                continue;
            }
            if (/^\[#[A-Z_!]+\]$/i.test(line)) {
                flush();
                if (/^\[#PREUTTERANCE\]$/i.test(line)) { continue; }
                continue;
            }
            var kv = /^([A-Za-z_]+)=(.*)$/.exec(line);
            if (!kv) { continue; }
            var key = kv[1].toLowerCase();
            var val = kv[2];
            if (!cur) {
                // 多轨工程只看第一轨：[#TRACKEND] 之后、或第二轨的 [#SETTING] 之后的
                // Tempo 不属于第一轨，写进全局会把第一轨的时长整体算错~
                if (!ended) {
                    if (key === "tempo") { tempo = parseFloat(val) || tempo; }
                    else if (key === "preutterance") { globalPre = parseFloat(val) || 0; }
                }
                continue;
            }
            if (key === "length") { cur.length = parseInt(val, 10) || 0; }
            else if (key === "lyric") { cur.lyric = val; }
            else if (key === "preutterance") { cur.pre = parseFloat(val); }
            else if (key === "tempo") { cur.tempo = parseFloat(val) || tempo; }
        }
        flush();

        // ticks → 毫秒：每拍 480 ticks。音符里带 Tempo= 时按当时的速度算。
        // 起音按 preutterance 提前（t - preMs）：先如实算出来，最后再统一平移。
        // 以前每个音符都先 Math.max(0, ...) 夹一次，等于让音符各自抢跑，
        // 相邻段会重叠（vowelAt 的二分查找假定段不重叠），平移那一步也永远走不到~
        var t = 0;
        var out = [];
        for (var k = 0; k < notes.length; k++) {
            var n = notes[k];
            var bpm = n.tempo || tempo;
            var durMs = n.length * 60000 / (bpm * TICKS_PER_BEAT);
            var preMs = isFinite(n.pre) ? n.pre : globalPre;
            var vowel = vowelOf(n.lyric);
            out.push({
                t: t - preMs,        // 起音比音符起点早 preutterance
                end: t + durMs,      // 音符本身的收尾（不含 preutterance）
                dur: durMs,
                lyric: n.lyric,
                vowel: vowel || "cont"
            });
            t += durMs;
        }
        // 起音被拉到负数的，整条时间轴平移到 0
        var shift = 0;
        if (out.length && out[0].t < 0) {
            shift = -out[0].t;
            for (var s = 0; s < out.length; s++) {
                out[s].t += shift;
                out[s].end += shift;
            }
        }
        return { tempo: tempo, preutterance: globalPre, shift: shift, notes: out };
    }

    // ============================================================
    // 四、把音符表变成「某一时刻该用哪个元音」
    // ============================================================

    // 生成查询用的分段表：空档（休止）也记进去，查询时不用再算
    function buildTrack(parsed) {
        var segs = [];
        var notes = (parsed && parsed.notes) || [];
        for (var i = 0; i < notes.length; i++) {
            var n = notes[i];
            var prev = segs.length ? segs[segs.length - 1] : null;
            var start = n.t;
            // preutterance 会把起音压进上一个音符里：夹到上一段的结尾，
            // 保证段与段不重叠（vowelAt 的二分查找靠这个前提）~
            if (prev && start < prev.t1) { start = prev.t1; }
            var end = (typeof n.end === "number") ? n.end : (start + n.dur);
            if (end <= start) { end = start + 1; }
            // 音符之间有空档：补一段休止，避免把上一段的嘴型延续过去
            if (prev && start > prev.t1 + 1) {
                segs.push({ t0: prev.t1, t1: start, vowel: "rest", next: n.vowel });
            }
            segs.push({ t0: start, t1: end, vowel: n.vowel, lyric: n.lyric });
        }
        // 每段的「下一个元音」，用于尾部过渡
        for (var j = 0; j < segs.length; j++) {
            var nx = null;
            for (var k = j + 1; k < segs.length; k++) {
                if (segs[k].vowel !== "rest" && segs[k].vowel !== "cont") { nx = segs[k].vowel; break; }
            }
            segs[j].next = segs[j].next || nx || null;
        }
        var total = segs.length ? segs[segs.length - 1].t1 : 0;
        return { segs: segs, total: total };
    }

    // 某一时刻（毫秒）该显示哪个元音
    // offsetMs：音频比乐谱整体偏移多少（正数表示音频晚）
    function vowelAt(track, timeSec, offsetMs) {
        if (!track || !track.segs || !track.segs.length) { return null; }
        var t = (timeSec || 0) * 1000 - (offsetMs || 0);
        var segs = track.segs;
        // 二分找到所在段
        var lo = 0, hi = segs.length - 1, hit = -1;
        while (lo <= hi) {
            var mid = (lo + hi) >> 1;
            if (t < segs[mid].t0) { hi = mid - 1; }
            else if (t > segs[mid].t1) { lo = mid + 1; }
            else { hit = mid; break; }
        }
        if (hit < 0) { return "rest"; }
        var seg = segs[hit];
        // 延音：跟着上一个真正的元音走
        var vowel = seg.vowel;
        if (vowel === "cont") {
            for (var i = hit - 1; i >= 0; i--) {
                if (segs[i].vowel !== "cont" && segs[i].vowel !== "rest") { vowel = segs[i].vowel; break; }
            }
        }
        // 尾部 15%（最多 90ms）提前换到下一个元音，唱起来不会一卡一卡的
        var dur = seg.t1 - seg.t0;
        var tail = Math.min(90, dur * 0.15);
        if (seg.next && dur > 60 && (seg.t1 - t) <= tail && seg.next !== vowel && vowel !== "rest") {
            return seg.next;
        }
        return vowel;
    }

    // ============================================================
    // 五、自动对齐：估一个全局偏移量
    // ============================================================

    // 拿「音符有歌声」的掩码和音频包络做互相关，在 ±250ms 里找最贴合的位置。
    // 只做全局偏移（不做逐音对齐），BETA 阶段够用。
    function estimateOffset(track, envelope, envRate, durationSec) {
        if (!track || !track.segs.length || !envelope || !envelope.length) { return 0; }
        var rate = envRate || 50;
        var stepMs = 10;
        var maxMs = 250;
        var best = 0, bestScore = -Infinity;
        var envLen = envelope.length;
        for (var off = -maxMs; off <= maxMs; off += stepMs) {
            var score = 0;
            // 抽样算，避免 3 万帧 × 81 个候选把主线程堵住
            for (var i = 0; i < envLen; i += 2) {
                var ms = i / rate * 1000 - off;
                var v = vowelAt(track, ms / 1000, 0);
                var singing = (v && v !== "rest") ? 1 : 0;
                var e = envelope[i] || 0;
                score += (singing ? e : (0.35 - Math.min(e, 0.35)));
            }
            if (score > bestScore) { bestScore = score; best = off; }
        }
        // 时长差太多说明不是同一份音频，别乱对齐
        var audioMs = durationSec ? durationSec * 1000 : envLen / rate * 1000;
        if (Math.abs(audioMs - track.total) > Math.max(1500, track.total * 0.25)) { return 0; }
        return best;
    }

    // ============================================================
    // ============================================================
    // 六、嘴型对照表（BETA）
    // ============================================================

    // 键是立绘 id（decideView.js 里的 actorKey），值是该元音用哪张素材。
    // 数组里按优先级排，取第一个能在当前立绘里找到的；匹配时 id 的 F/U 前缀会被忽略，
    // 所以同一份对照表能分别对上「嘴巴」和「嘴巴(抬头)」两套素材。
    // 注意：渲染时按当前状态二选一取其中一套分组，resolveMouthMap 每次只传那一组的 items，
    // 不会把两套嘴混在一个池子里挑的说~
    //
    // 覆盖仓库内置的全部 23 款立绘。素材是按拟声词命名的，没有真正的
    // 「a/i/u/e/o 口型」标注，所以这张表是人工对照的结果：优先找语义最近的
    // （啊哈→a、哎嘿/咿→i、哦/姆呼→u、诶→e、呼哦→o、嗯→闭口），
    // 素材本身没有对应口型的（例如向日葵那两套只有「嘴巴1..14」），
    // 就按开口高度排：最高的当 a、次高的当 o、中等偏高的给 e/i。
    // 新立绘只要把候选名加进来就能用；找不到的元音会被跳过，不影响其它元音。
    var ACTOR_MOUTH = {
        "zun3.2": {
            a: ["Aha"],
            i: ["Ehe"],
            u: ["O"],
            e: ["Hoa"],
            o: ["Hou"],
            closed: ["N", "Nn-"]
        },
        "zun2.3": {
            a: ["Hoah"],
            i: ["Nheh-"],
            u: ["O"],
            e: ["Hoa"],
            o: ["Ohoo"],
            closed: ["Nn-", "Mufu"]
        },
        "zun1.1": {
            a: ["Hoa-"],
            i: ["Uhee", "Uhe-"],
            u: ["O"],
            e: ["Hoa"],
            o: ["Hou"],
            closed: ["N", "Nn-"]
        },
        "ankomon": {
            a: ["Waa", "Ea-", "Uoa-"],
            i: ["Uhe-", "Grin"],
            u: ["Mufu", "Uoa-"],
            e: ["E", "E-"],
            o: ["Oo-", "O"],
            closed: ["N", "Nn-", "Smile"]
        },
        "kiritan": {
            a: ["Gao-", "Waai", "Wa"],
            i: ["Uhe-", "Nishishi"],
            u: ["Fushi-", "Owa-"],
            e: ["N'e-"],
            o: ["O", "Owa-"],
            closed: ["N", "Nn-", "Nikori"]
        },
        "kasukabe3.0": {
            a: ["Waai", "Wa"],
            i: ["I-", "Nishi-"],
            u: ["Mufu"],
            e: ["Ea-", "Hoa-"],
            o: ["Oa-", "O"],
            closed: ["Mu", "Mun", "Smile"]
        },
        "metan": {
            a: ["Waa", "Triangle"],
            i: ["Ii"],
            u: ["Uee", "Yu"],
            e: ["Triangle", "Uee"],
            o: ["O", "InvertedTriangle"],
            closed: ["Nn", "GentleSmile", "Momu"]
        },
        "sozai": {
            a: ["Ahaa", "Aha", "A", "Uwaa"],
            i: ["Ii", "Ehe"],
            u: ["Mufu"],
            e: ["Ee", "E"],
            o: ["Oh", "Oo", "O"],
            closed: ["N", "Nn", "GentleSmile"]
        },
        "torakkaaZun": {
            a: ["A", "Awawa"],
            i: ["I", "Ii"],
            u: ["U"],
            e: ["E"],
            o: ["O"],
            closed: ["Mu", "SmileMouth", "Omega"]
        },
        "ChuugokuUsagi": {
            a: ["Aha", "Waa"],
            i: ["Nihe", "Uhe"],
            u: ["Pucker", "Uoah"],
            e: ["Eah"],
            o: ["Oah", "O"],
            closed: ["N", "Nnn", "Munyu", "Smile"]
        },
        "zunko": {
            a: ["Aha-", "Aha", "Ae"],
            i: ["Nmu"],
            u: ["Oo-"],
            e: ["Ea-"],
            o: ["O", "Oo-"],
            closed: ["N", "omega", "Smile"]
        },
        "KotobaAkane": {
            a: ["Waa", "Uoo"],
            i: ["Uhehe"],
            u: ["Hoo", "Uoo"],
            e: ["E"],
            o: ["Oo", "Uoo", "O"],
            closed: ["Nn", "Muu", "Sniff", "GentleSmile"]
        },
        "KotobaAoi": {
            a: ["Waa", "Uoo"],
            i: ["Uhehe"],
            u: ["Hoo", "Uoo"],
            e: ["E"],
            o: ["Oo", "Uoo", "O"],
            closed: ["Nn", "Muu", "Sniff", "GentleSmile"]
        },
        "KetsugatsuYukari": {
            a: ["Uaah", "LaughBig", "Oah"],
            i: ["Hahii", "Grin"],
            u: ["Ooh", "Nho"],
            e: ["LaughSmall", "Triangle"],
            o: ["Oah", "O"],
            closed: ["N", "Nmu", "Smile"]
        },
        "KetsugatsuYukariB": {
            a: ["Uaah", "LaughBig", "Oah"],
            i: ["Hahii", "Grin"],
            u: ["Ooh", "Nho"],
            e: ["LaughSmall", "Triangle"],
            o: ["Oah", "O"],
            closed: ["N", "Nmu", "Smile"]
        },
        "noyaZundamon": {
            a: ["CrossMouthOpenLaughStrong", "LHipMouthOpenLaughStrong"],
            i: ["CrossMouthOpenSillySmile", "LHipMouthOpenSillySmile"],
            u: ["CrossMouthOpenDot", "LHipMouthOpenDot"],
            e: ["CrossMouthHalfLaugh", "LHipMouthHalfLaugh"],
            o: ["CrossMouthOpenJaggedTeeth", "LHipMouthOpenJaggedTeeth"],
            closed: ["CrossMouthClosedSmile", "LHipMouthClosedSmile"]
        },
        "zunzun": {
            a: ["BigSmile"],
            i: ["Smile"],
            u: ["Oh"],
            e: ["Dumbfounded"],
            o: ["Oh"],
            closed: ["NormalMouth", "Dumbfounded"]
        },
        "zunAkihiyo": {
            a: ["Mouth 10"],
            i: ["Mouth 11"],
            u: ["Mouth 6"],
            e: ["Mouth 9"],
            o: ["Mouth 2"],
            closed: ["Mouth 14", "Mouth 13"]
        },
        "zunAkihiyoB": {
            a: ["Mouth 11"],
            i: ["Mouth 12"],
            u: ["Mouth 9"],
            e: ["Mouth 1"],
            o: ["Mouth 4"],
            closed: ["Mouth 7", "Mouth 5"]
        },
        "zunFlatfish": {
            a: ["AIUEO A", "A"],
            i: ["I"],
            u: ["AIUEO U", "U"],
            e: ["E"],
            o: ["O"],
            closed: ["N", "Omega"]
        },
        "kiritanFlatfish": {
            a: ["MouthALong", "MouthA"],
            i: ["MouthI"],
            u: ["MouthUhehe"],
            e: ["MouthELong", "MouthEhehe"],
            o: ["MouthO", "MouthOLong"],
            closed: ["MouthN"]
        },
        "kiritanJJ": {
            a: ["mouth_a_open"],
            i: ["mouth_i_open"],
            u: ["mouth_u_big", "mouth_u_small"],
            e: ["mouth_e_open"],
            o: ["mouth_o_open"],
            closed: ["mouth_n", "mouth_nn"]
        },
        "zunJJ": {
            a: ["mouth_a_open"],
            i: ["mouth_i_open"],
            u: ["mouth_u_big", "mouth_u_small"],
            e: ["mouth_e_open"],
            o: ["mouth_o_open"],
            closed: ["mouth_n", "mouth_nn"]
        }
    };

    // 20 个旧本地自定义立绘复用俊子（zun1.1）嘴集 13 帧，元音切帧与 zun1.1 一致
    var ZUN11_CUSTOM_KEYS = [
        "custom_myclrc78", "custom_myclrd0h", "custom_myclre18", "custom_myclrevh",
        "custom_myclrgv5", "custom_myclrhs7", "custom_myclrixg", "custom_myclrk0p",
        "custom_myclrl5l", "custom_myclrlpm", "custom_myclrm5g", "custom_myclrn30",
        "custom_myclrnx9", "custom_myclrp4t", "custom_myclrqa2", "custom_myclrrad",
        "custom_myclrs5t", "custom_myclrt7v", "custom_myclrubp", "custom_myclrvi2"
    ];
    ZUN11_CUSTOM_KEYS.forEach(function (k) { ACTOR_MOUTH[k] = ACTOR_MOUTH["zun1.1"]; });

    function normalize(s) {
        return String(s || "").toLowerCase().replace(/\.png$/, "").replace(/[^a-z0-9]/g, "");
    }

    // 六个要指的口型：五个元音 + 闭嘴/静音（休止和闭嘴共用 closed 那一帧）
    var MOUTH_VOWELS = ["a", "i", "u", "e", "o", "closed"];

    // 把嘴部素材整理成查找池：id 去掉 F/U 前缀后放一份，img 文件名也放一份。
    // 同一张嘴在「嘴巴」和「嘴巴(抬头)」里 id 分别是 F / U 开头，去掉前缀后候选名在两组里都能对上；
    // 实际选哪一组由 lipSync 按当前显示 / 勾选的状态决定，这里只负责组内匹配~
    function buildMouthPool(items) {
        var pool = [];
        for (var i = 0; i < items.length; i++) {
            var it = items[i];
            if (!it) { continue; }
            var img = String(it.img || "");
            var base = img.slice(img.lastIndexOf("/") + 1).replace(/\.png$/i, "");
            var id = String(it.id || "");
            var idStripped = id.replace(/^[FU]/, "");
            pool.push({
                item: it,
                idFull: id.toLowerCase(),
                idRaw: idStripped.toLowerCase(),
                baseRaw: base.toLowerCase(),
                idFullNorm: normalize(id),
                idNorm: normalize(idStripped),
                baseNorm: normalize(base)
            });
        }
        return pool;
    }

    // 按一个候选名在查找池里找素材：先原样 id，再剥前缀，再忽略符号，最后按前缀兜底。
    // 手动指定存的是分组里那张素材的完整 id，这里再兜一层剥前缀，旧数据里没带前缀的也能认出来~
    function findMouthInPool(pool, want) {
        var rawWant = String(want == null ? "" : want).toLowerCase();
        if (!rawWant) { return null; }
        var normWant = normalize(want);
        // 手动指定存的是完整 id（可能带 F/U 前缀），换到另一套嘴巴列表时也要认出来~
        var rawWantStripped = rawWant.replace(/^[fu]/, "");
        var normWantStripped = normalize(rawWantStripped);
        var k;
        // 0) 原样 id 先比：Uoo（呜哦）不能被剥成 oo 抢走真正叫 Oo（哦）的素材
        for (k = 0; k < pool.length; k++) {
            if (pool[k].idFull === rawWant || pool[k].baseRaw === rawWant) { return pool[k].item; }
        }
        // 1) 去掉 F/U 前缀后原样（区分结尾的 -，让 "Hoa-" 不会被 "Hoa" 抢走）
        for (k = 0; k < pool.length; k++) {
            if (pool[k].idRaw === rawWant) { return pool[k].item; }
        }
        // 2) 去掉符号后精确（吃下 N'e- / Nheh- 这种带撇号的）
        for (k = 0; k < pool.length; k++) {
            if (pool[k].idFullNorm === normWant || pool[k].baseNorm === normWant) { return pool[k].item; }
        }
        for (k = 0; k < pool.length; k++) {
            if (pool[k].idNorm === normWant) { return pool[k].item; }
        }
        // 2.5) 两边都去掉 F/U 前缀再比：F 开头列表里指的帧，U 开头列表里也能对上
        if (rawWantStripped && rawWantStripped !== rawWant) {
            for (k = 0; k < pool.length; k++) {
                if (pool[k].idRaw === rawWantStripped || pool[k].idNorm === normWantStripped) { return pool[k].item; }
            }
        }
        // 3) 前缀（「呜嘿诶」和「呜嘿—」这种同一张嘴的两种写法）
        if (normWant) {
            for (k = 0; k < pool.length; k++) {
                if (pool[k].idFullNorm.indexOf(normWant) === 0 || pool[k].idNorm.indexOf(normWant) === 0 || pool[k].baseNorm.indexOf(normWant) === 0) { return pool[k].item; }
            }
        }
        if (normWantStripped && normWantStripped !== normWant) {
            for (k = 0; k < pool.length; k++) {
                if (pool[k].idNorm.indexOf(normWantStripped) === 0) { return pool[k].item; }
            }
        }
        return null;
    }

    // 给界面用：按手动指定的 key 在候选素材里找对应的那一项~
    function matchMouthItem(items, want) {
        if (!items || !items.length) { return null; }
        return findMouthInPool(buildMouthPool(items), want);
    }

    // 在一个嘴部分组里把五个元音 + 闭口都找出来
    // items：这一套嘴的 item 数组（有 id / img / name）；有抬头 / 不抬头两套嘴时，
    //        调用方按当前状态只传生效那一套，两套不会混着挑
    // picks：这一组用户手动指定的「元音 → 素材 key」（可选），比写死的对照表优先；
    //        手动指了但当前勾选的帧里找不到，就退回对照表，不会把口型卡死~
    function resolveMouthMap(actorKey, items, picks) {
        var map = {};
        if (!items || !items.length) { return map; }
        var table = ACTOR_MOUTH[actorKey] || {};
        var pool = buildMouthPool(items);

        var keys = {};
        for (var v = 0; v < MOUTH_VOWELS.length; v++) { keys[MOUTH_VOWELS[v]] = true; }
        Object.keys(table).forEach(function (k) { keys[k] = true; });
        if (picks && typeof picks === "object") {
            Object.keys(picks).forEach(function (k) { keys[k] = true; });
        }
        Object.keys(keys).forEach(function (vowel) {
            // 手动指定优先：用户在界面里指的那一帧说了算
            if (picks && typeof picks[vowel] === "string" && picks[vowel]) {
                var manualHit = findMouthInPool(pool, picks[vowel]);
                if (manualHit) { map[vowel] = manualHit; return; }
            }
            var cands = table[vowel] || [];
            for (var c = 0; c < cands.length; c++) {
                var hit = findMouthInPool(pool, cands[c]);
                if (hit) { map[vowel] = hit; break; }
            }
        });
        return map;
    }

    global.LipUst = {
        decode: decode,
        parse: parse,
        buildTrack: buildTrack,
        vowelOf: vowelOf,
        vowelOfPinyin: vowelOfPinyin,
        vowelOfKana: vowelOfKana,
        vowelAt: vowelAt,
        estimateOffset: estimateOffset,
        resolveMouthMap: resolveMouthMap,
        matchMouthItem: matchMouthItem,
        mouthVowels: MOUTH_VOWELS,
        actorMouthTable: ACTOR_MOUTH,
        supportedActors: Object.keys(ACTOR_MOUTH)
    };
})(typeof window !== "undefined" ? window : this);
