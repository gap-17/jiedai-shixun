/* 会场实例图集数据（整合版实景图 35 张 + 平面布置示意图） */
(function () {
  'use strict';

  var categories = [
    { id: 'brand',   name: '品牌识别', short: '品牌', count: 6 },
    { id: 'stage',   name: '主舞台',   short: '主舞台', count: 7 },
    { id: 'signin',  name: '签到迎宾', short: '签到', count: 4 },
    { id: 'way',     name: '导视系统', short: '导视', count: 3 },
    { id: 'expo',    name: '展陈区',   short: '展陈', count: 3 },
    { id: 'interact',name: '互动打卡', short: '打卡', count: 2 },
    { id: 'material',name: '会议物料', short: '物料', count: 6 },
    { id: 'aux',     name: '辅助空间', short: '辅助', count: 4 },
    { id: 'mood',    name: '氛围与图纸', short: '氛围', count: 1 }
  ];

  var items = [
    { n: 1,  cat: 'brand',    title: '会徽 · 正形版', desc: '田字格骨架：一横一竖、右下格填实，横线右端出框上挑，竖线下端留断口。' },
    { n: 2,  cat: 'brand',    title: '会徽 · 反白版', desc: '深藏蓝底上的纯白反白版，用于背景板、门头与深底物料。' },
    { n: 3,  cat: 'brand',    title: '横式锁标', desc: '会徽与标准字横向组合，比例 1∶0.40，用于门头与会标横排。', wide: true, bg: '#183159' },
    { n: 4,  cat: 'brand',    title: '竖式锁标', desc: '会徽、会名、主办单位三段竖向组合，用于立牌与易拉宝。' },
    { n: 5,  cat: 'brand',    title: '主视觉海报', desc: '深藏蓝整幅平涂配反白会徽，不加渐变光效与彩色射灯。' },
    { n: 6,  cat: 'brand',    title: '品牌识别应用', desc: '席卡、证件、资料袋、导视等物料在同一套版式下平铺展开。' },

    { n: 7,  cat: 'stage',    title: '主背景板与主屏', desc: '8m × 3.4m 深藏蓝背景板，6m × 3.375m LED 主屏居中嵌入，会徽居右下角。' },
    { n: 8,  cat: 'stage',    title: '主舞台 45° 全景', desc: '背景板、主屏、发言台与专家桌的相对位置，屏区两侧留出净空。' },
    { n: 9,  cat: 'stage',    title: '主发言台特写', desc: '1.2m × 0.6m × 1.1m 深藏蓝直角台，台左定位，正面只留反白会徽。' },
    { n: 10, cat: 'stage',    title: '专家汇报桌特写', desc: '4.2m × 0.7m 白面深蓝裙长桌，桌面接口盒与鹅颈麦内嵌，桌脚带刹车万向轮。' },
    { n: 11, cat: 'stage',    title: '贵宾席第一排 9 席', desc: '1 号居中、先左后右交错展开；浅灰单人沙发配茶几、文件夹板与席卡。' },
    { n: 12, cat: 'stage',    title: '学者席与听众席', desc: '学者席 2 排白面深蓝裙长桌，听众席 5 排深灰软包椅，排距 0.85m。' },
    { n: 13, cat: 'stage',    title: '会场鸟瞰全景', desc: '30m × 20m 剧院形主会场：舞台、150 席、双侧主通道与后区加座一次看全。' },

    { n: 14, cat: 'signin',   title: '登录大厅迎宾背景', desc: '入口迎宾背景以深藏蓝＋反白会徽为主，只承担识别，不设签到台。' },
    { n: 15, cat: 'signin',   title: '签到区三通道', desc: '嘉宾、代表、媒体·工作人员三组签到台，台前 1.5m 贴地贴引导线。' },
    { n: 16, cat: 'signin',   title: '资料台与礼品台', desc: '资料台与礼品台分设、相距不小于 2m，按证件颜色三档摆放。' },
    { n: 17, cat: 'signin',   title: '接站与志愿者', desc: '接站牌与志愿者证件沿用同一套色带，场外只写方位不写座号。' },

    { n: 18, cat: 'way',      title: '场外导视立牌', desc: '场馆外环路、车库电梯厅、一层大堂每 30m 一处，深藏蓝底白字、60mm 色带。' },
    { n: 19, cat: 'way',      title: '座区牌与地贴', desc: '场内导视只写区名、座号范围与洗手间方向，30mm 色带与场外区分。' },
    { n: 20, cat: 'way',      title: '楼层索引与门牌', desc: 'M 层走廊设楼层索引与分论坛门牌，同一位置不重复设置标识。' },

    { n: 21, cat: 'expo',     title: '成果展区全景', desc: '登录大厅 800㎡：12 个标准展位分两排，主通道 2.5m，6 个非遗展台沿右墙。' },
    { n: 22, cat: 'expo',     title: '标准展位单体', desc: '3m × 3m 桁架展位，深藏蓝框架、纯白展板，门头只印编号与参展单位。' },
    { n: 23, cat: 'expo',     title: '论文海报区', desc: '论文海报与展签统一版式，字号不小于 14pt，方便近距离阅读。' },

    { n: 24, cat: 'interact', title: '田字格互动装置', desc: '把 0.6m 会徽放大为 2.5m 立体骨架，入口左侧正对主通道，不加灯带。' },
    { n: 25, cat: 'interact', title: '合影区', desc: '4m × 2.4m 合影板沿用主背景板视觉，照片可直接用于新闻稿。' },

    { n: 26, cat: 'material', title: '席卡特写', desc: '200mm × 100mm 折叠立式，上下 12mm 深藏蓝回纹带，中间留白印姓名与单位。' },
    { n: 27, cat: 'material', title: '桌牌 · 背签 · 椅背牌', desc: '学者席桌牌下沿加中蓝细线，背签 A4 横版、字号不小于 48pt。' },
    { n: 28, cat: 'material', title: '资料袋与内容物', desc: '资料袋按正式代表、列席代表、旁听三档分色，袋内物品统一摆放。' },
    { n: 29, cat: 'material', title: '三级证件', desc: '贵宾深藏蓝、学者中蓝、学生与媒体冷灰，媒体另发采访证。' },
    { n: 30, cat: 'material', title: '会议手册与摘要集', desc: '会议手册、论文摘要集与日程单页同一开本，封面只留会徽与会名。' },
    { n: 31, cat: 'material', title: '纪念品组合', desc: '地方特产与文创纪念品按档分装，凭券领取，不与签到台混放。' },

    { n: 32, cat: 'aux',      title: '分论坛会场 60 席', desc: 'M 层会议室全围式口字形，白台面＋深蓝桌裙，中间留 1.5m 空地。' },
    { n: 33, cat: 'aux',      title: '贵宾休息室', desc: '茶几端头摆盆花，不设花篮；座次图张挂于入口，供引导员核对。' },
    { n: 34, cat: 'aux',      title: '茶歇区', desc: '3m 长条茶歇台靠墙布置，只放饮品、水果与点心，不设造型台。' },
    { n: 35, cat: 'aux',      title: '媒体采访区', desc: '前厅东侧 3m × 2.4m 背景板，配 2 盏补光灯，与签到动线分离。' },

    { n: 36, cat: 'mood',     title: '会场平面布置示意图', desc: '主会场、M 层分论坛与登录大厅成果展的平面关系，与三维场景一一对应。', wide: true, bg: '#F4F6FA' }
  ];

  var sceneCategory = { main: 'stage', sub: 'aux', expo: 'expo' };

  var featured = [8, 15, 21, 24, 26, 7];

  window.VenueGallery = {
    categories: categories,
    items: items,
    sceneCategory: sceneCategory,
    featured: featured
  };
})();
