/* 场景三：登录大厅（800㎡ · 12 标准展位 ＋ 6 非遗展台） */
(function () {
  'use strict';
  var V = window.Venue;
  V.builders = V.builders || {};

  V.builders.expo = function () {
    var root = new THREE.Scene();
    root.background = new THREE.Color('#E7EBF0').convertSRGBToLinear();
    var rig = V.addLightRig(root, { hemi: 0.78, sun: 0.7, sx: 4, sy: 24, sz: 16 });
    rig.sun.shadow.camera.left = -34;
    rig.sun.shadow.camera.right = 34;
    rig.sun.shadow.camera.top = 30;
    rig.sun.shadow.camera.bottom = -30;
    rig.sun.shadow.camera.updateProjectionMatrix();

    var g = new THREE.Group();
    root.add(g);
    var labels = new THREE.Group();
    root.add(labels);
    var hotspots = [];

    var W = 40, D = 20, H = 6.2;

    var hall = V.room({
      w: W, d: D, h: H,
      wall: 'xuan', floor: 'xuan2', carpet: true,
      portal: false
    });
    g.add(hall);

    /* ---------- 玻璃幕墙与入口 ---------- */
    var glassMat = V.mat('glass', { rough: 0.12, transparent: true, opacity: 0.18 });
    var mullMat = V.mat('heqingL', { rough: 0.42, metal: 0.35 });
    [[-19.4, -4.3], [4.3, 19.4]].forEach(function (seg) {
      var len = seg[1] - seg[0], cx = (seg[0] + seg[1]) / 2;
      V.box(g, len, 5.0, 0.04, glassMat, cx, 2.5, 9.86, { cast: false });
      for (var x = seg[0]; x <= seg[1] + 0.01; x += 3.0) {
        V.box(g, 0.045, 5.0, 0.07, mullMat, x, 2.5, 9.86, { cast: false });
      }
      V.box(g, len, 0.05, 0.07, mullMat, cx, 0.06, 9.86, { cast: false });
      V.box(g, len, 0.05, 0.07, mullMat, cx, 4.98, 9.86, { cast: false });
    });
    [-4.3, 4.3].forEach(function (x) {
      V.box(g, 0.1, 5.2, 0.16, mullMat, x, 2.6, 9.86, { cast: false });
    });
    V.box(g, 8.6, 0.09, 0.18, mullMat, 0, 5.1, 9.86, { cast: false });

    /* 入口门头（外侧） */
    var gateOut = V.wallSign({
      w: 1536, h: 288, pw: 7.6, ph: 1.35, lines: ['登 录 大 厅'], size: 118,
      x: 0, y: 4.35, z: 10.12
    });
    g.add(gateOut);

    /* 展区主会标（后墙，深藏蓝） */
    var expoSign = V.wallSign({
      w: 2048, h: 384, pw: 13.5, ph: 1.8,
      bg: V.colors.accentJ, fg: '#FFFFFF', border: V.colors.accentQ,
      lines: ['齐鲁农文旅运营成果与非遗活化展'], size: 92,
      sub: '会＋展 · 2026.12.18—19',
      x: 0, y: 4.35, z: -9.82
    });
    g.add(expoSign);
    V.box(g, 13.8, 0.05, 0.06, V.mat('mai', { rough: 0.5, metal: 0.2 }), 0, 3.35, -9.8, { cast: false });

    var gateIn = V.wallSign({
      w: 1024, h: 256, pw: 5.2, ph: 1.0, lines: ['展 区 入 口'], size: 96,
      x: 0, y: 3.62, z: 9.74, ry: Math.PI, side: THREE.FrontSide
    });
    g.add(gateIn);

    /* 入口外广场 */
    V.box(g, 42, 0.22, 5.0, V.mat('xuan3', { rough: 0.95 }), 0, -0.11, 12.4, { cast: false, receive: true });
    V.plane(g, 8.6, 4.6, V.mat('carpet', { rough: 1 }), 0, 0.012, 12.4, { rx: -Math.PI / 2 });
    V.cyl(g, 0.05, 0.05, 0.9, 10, V.mat('metal', { rough: 0.4, metal: 0.4 }), -14.2, 0.45, 11.0);
    V.cyl(g, 0.05, 0.05, 0.9, 10, V.mat('metal', { rough: 0.4, metal: 0.4 }), 14.2, 0.45, 11.0);

    /* ---------- 12 个标准展位（两排，主通道 2.5m） ---------- */
    var UNITS = [
      '山东农业工程学院', '济南市农业农村局', '乡村振兴研究院',
      '鲁商乡村发展集团', '山东文旅集团', '章丘区农业农村局',
      '临沂市农业农村局', '潍坊市农业农村局', '烟台市农业农村局',
      '淄博市农业农村局', '泰安市农业农村局', '威海市农业农村局'
    ];
    var boothNums = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];
    var xs = [-12.5, -7.5, -2.5, 2.5, 7.5, 12.5];

    xs.forEach(function (x, i) {
      var b = V.booth(boothNums[i], UNITS[i]);
      b.position.set(x, 0, -6.4);
      g.add(b);
      var b2 = V.booth(boothNums[i + 6], UNITS[i + 6]);
      b2.position.set(x, 0, -0.9);
      b2.rotation.y = Math.PI;
      g.add(b2);
    });

    /* 展位区标识 */
    var bs1 = V.signStand({ top: '展位 01—06', lines: ['运营成果'], size: 64, sub: '县域 · 整村 · 人才', arrow: false, bg: V.colors.accentJ });
    bs1.position.set(-17.4, 0, -5.0);
    bs1.rotation.y = 0.35;
    g.add(bs1);
    var bs2 = V.signStand({ top: '展位 07—12', lines: ['运营成果'], size: 64, sub: '数字 · 非遗 · 共富', arrow: false, bg: V.colors.accentJ });
    bs2.position.set(-17.4, 0, 2.6);
    bs2.rotation.y = 0.5;
    g.add(bs2);

    /* ---------- 6 个非遗展台（右墙，2m × 1m） ---------- */
    var heritageItems = ['黑陶', '柳编', '鲁绣', '木版年画', '草编', '泥塑'];
    for (var h = 0; h < 6; h++) {
      var hb = V.heritage(String(h + 1), heritageItems[h]);
      hb.position.set(16.2, 0, -6.0 + h * 2.4);
      hb.rotation.y = -Math.PI / 2;
      g.add(hb);
    }

    /* ---------- 田字格互动装置 ---------- */
    var gridInst = V.gridInstallation();
    gridInst.position.set(-9.5, 0, 5.0);
    gridInst.rotation.y = 0.18;
    g.add(gridInst);

    /* ---------- 合影区 4m × 2.4m ---------- */
    var photo = V.photoWall();
    photo.position.set(6.5, 0, 8.0);
    g.add(photo);

    /* 地面动线 */
    var a1 = V.floorArrow('展区', 3.0, 1.5);
    a1.position.set(0, 0, 4.6);
    a1.rotation.y = Math.PI;
    g.add(a1);
    var a2 = V.floorArrow('非遗', 2.6, 1.3);
    a2.position.set(13.0, 0, 4.4);
    a2.rotation.y = -Math.PI / 2 - 0.4;
    g.add(a2);
    var a3 = V.floorArrow('合影', 1.8, 0.9);
    a3.position.set(6.5, 0, 6.9);
    a3.rotation.y = Math.PI;
    g.add(a3);

    /* 导览易拉宝 */
    var roll = V.rollup({
      top: '展区导览', lines: ['12 展位', '6 非遗'], sub: '登录大厅 800㎡',
      bg: V.colors.white, fg: V.colors.ink
    });
    roll.position.set(-4.2, 0, 8.5);
    g.add(roll);

    var pl1 = V.plant(1.1);
    pl1.position.set(-18.6, 0, 8.6);
    g.add(pl1);
    var pl2 = V.plant(1.0);
    pl2.position.set(19.0, 0, 9.0);
    g.add(pl2);

    /* ---------- 人物 ---------- */
    [
      { x: -9.0, z: -4.6, ry: 0.4, c: 'heqingD' },
      { x: -1.6, z: -4.2, ry: -0.5, c: 'ink2' },
      { x: 6.0, z: -4.4, ry: 0.2, c: 'fabricD' },
      { x: 12.4, z: -1.8, ry: -1.2, c: 'ink2' },
      { x: -3.0, z: 6.2, ry: 2.2, c: 'heqingD' },
      { x: 5.2, z: 7.0, ry: 0.4, c: 'fabricD' }
    ].forEach(function (p) {
      var per = V.person({ color: p.c, ry: p.ry });
      per.position.set(p.x, 0, p.z);
      g.add(per);
    });

    /* ---------------- 点击说明 ---------------- */
    var INFO_BOOTH = {
      title: '标准展位 × 12',
      tag: '配套展览',
      rows: [
        ['规格', '3m × 3m，深藏蓝框架 ＋ 纯白展板'],
        ['数量', '12 个，分两排，主通道 2.5m、次通道 1.5m'],
        ['门头', '只印编号与参展单位，不写口号、不做 logo 墙'],
        ['配置', '射灯 2 只、洽谈桌 1 张、椅 2 把、宣传册'],
        ['时段', '与会议同期开放，茶歇与午休为观展高峰']
      ],
      note: '“会＋展”双轮格局：会议负责观点，展览负责案例。展位门头只放编号与单位，避免把学术会议做成招商会。'
    };

    var INFO_HERITAGE = {
      title: '非遗展台 × 6',
      tag: '配套展览',
      rows: [
        ['规格', '2m × 1m，台高 0.75m，浅色台布 ＋ 射灯'],
        ['数量', '6 个，沿右墙一字排开'],
        ['内容', '黑陶、柳编、鲁绣、木版年画、草编、泥塑'],
        ['形式', '实物陈列 ＋ 传承人现场演示，设围挡'],
        ['基调', '深藏蓝背板、白字，与主视觉同一色系']
      ],
      note: '非遗展台不设叫卖式促销，只做展示与体验；传承人演示时段写进展区日程，与会议茶歇错峰。'
    };

    var INFO_GATE = {
      title: '登录大厅 · 主入口',
      tag: '动线起点',
      rows: [
        ['面积', '800㎡（40m × 20m）'],
        ['幕墙', '玻璃幕墙，中部 8m 宽入口'],
        ['动线', '入口 → 装置/合影 → 展位 → 非遗 → 扶梯'],
        ['提示', '展区 12 月 18 日 08:00 开放']
      ],
      note: '入口正对展区主通道，签到已在三层济南厅前厅完成，大厅只承担展览与打卡，不再摆签到台。'
    };

    var INFO_GRID = {
      title: '田字格互动装置',
      tag: '打卡点',
      rows: [
        ['规格', '3.2m × 3.2m 地台，2.5m 立体框架'],
        ['来源', '会徽“田字格”放大成立体骨架'],
        ['功能', '观众拍照打卡、展区动线节点'],
        ['位置', '入口左侧，正对主通道']
      ],
      note: '装置只做会徽的立体化，不加灯带、不加赞助商元素；夜间不发光，保持白天的克制。'
    };

    var INFO_PHOTO = {
      title: '合影区',
      tag: '打卡点',
      rows: [
        ['规格', '4m × 2.4m 背景板'],
        ['画面', '深藏蓝整幅平涂 ＋ 反白会徽与主题'],
        ['位置', '入口右侧，面向主通道'],
        ['用途', '嘉宾合影、媒体发稿配图']
      ],
      note: '合影板与主背景板同一套视觉，照片可以直接用于新闻稿，不需要再换背景。'
    };

    function zone(x, y, z, w, h, d, info) {
      var m = V.hotspot(g, { x: x, y: y, z: z, w: w, h: h, d: d, info: info });
      hotspots.push(m);
      return m;
    }
    function lab(text, sub, x, y, z, width, info) {
      var sp = V.makeLabel(text, sub, { width: width, info: info });
      sp.position.set(x, y, z);
      labels.add(sp);
      return sp;
    }

    zone(0, 1.25, -6.4, 31.0, 2.5, 4.2, INFO_BOOTH);
    zone(0, 1.25, -0.9, 31.0, 2.5, 4.2, INFO_BOOTH);
    zone(15.6, 1.1, 0, 3.4, 2.2, 18.4, INFO_HERITAGE);
    zone(0, 2.6, 9.9, 8.2, 5.2, 0.5, INFO_GATE);
    zone(-9.5, 1.2, 5.0, 4.0, 2.6, 4.0, INFO_GRID);
    zone(6.5, 1.3, 8.0, 4.4, 2.8, 1.0, INFO_PHOTO);

    lab('展位 01—06', '3m × 3m · 县域与人才', -12.5, 3.6, -6.4, 3.2, INFO_BOOTH);
    lab('展位 07—12', '3m × 3m · 数字与共富', 12.5, 3.6, -0.9, 3.2, INFO_BOOTH);
    lab('主通道 2.5m', '两排展位面对面', 0, 2.2, -3.65, 2.5, INFO_BOOTH);
    lab('非遗展台 × 6', '2m × 1m · 黑陶 · 柳编 · 鲁绣', 13.9, 3.3, 0, 3.2, INFO_HERITAGE);
    lab('田字格装置', '会徽立体化 · 打卡点', -9.5, 3.0, 5.0, 2.6, INFO_GRID);
    lab('合影区', '4m × 2.4m', 6.5, 2.9, 8.0, 2.2, INFO_PHOTO);
    lab('登录大厅 · 主入口', '800㎡ · 会＋展', -9.2, 5.0, 9.2, 3.0, INFO_GATE);

    var summary = {
      title: '登录大厅 · 成果展',
      tag: '布置概览',
      cat: 'expo',
      rows: [
        ['面积', '800㎡（40m × 20m）'],
        ['展位', '标准展位 12 个，3m × 3m，分两排'],
        ['通道', '主通道 2.5m，次通道 1.5m'],
        ['非遗', '展台 6 个，2m × 1m，沿右墙一字排开'],
        ['打卡', '田字格立体装置 ＋ 4m × 2.4m 合影区'],
        ['入口', '玻璃幕墙中部 8m 入口，不设签到台']
      ],
      note: '“齐风鲁韵”的展区基调：深藏蓝框架、纯白展板、中蓝细线；展位门头只放编号与参展单位，不做企业 logo 墙。'
    };

    var presets = [
      { name: '鸟瞰全景', pos: [0, 24.5, 22.0], target: [0, 0.8, -2.0] },
      { name: '入口正视', pos: [0, 6.2, 18.0], target: [0, 1.4, -4.0] },
      { name: '展位区', pos: [-18.0, 5.6, 9.0], target: [3.0, 1.2, -3.4] },
      { name: '非遗展台', pos: [7.0, 3.2, 5.0], target: [16.2, 1.2, -1.0] },
      { name: '装置与合影', pos: [-2.0, 5.2, 16.0], target: [0.0, 1.0, 6.2] }
    ];

    var tour = [
      {
        preset: 0,
        title: '登录大厅：会议与展览的双入口',
        desc: '800㎡ 的登录大厅承担成果展：12 个标准展位分两排，6 个非遗展台沿右墙排开，中央主通道 2.5m，入口两侧设田字格装置与合影区。'
      },
      {
        preset: 1,
        title: '入口 → 展位 → 非遗，单向动线',
        desc: '玻璃幕墙中部开 8m 宽入口，签到已在济南厅前厅完成；进入大厅先看装置与合影，再沿主通道看展，最后由扶梯上三层或去 M 层。'
      },
      {
        preset: 2,
        title: '12 个展位：把案例摆出来',
        desc: '每个展位 3m × 3m，深藏蓝框架配纯白展板，门头只写编号与参展单位：山东农业工程学院、各市农业农村局、乡村振兴研究院……与三个分论坛议题一一对应。'
      },
      {
        preset: 3,
        title: '非遗展台：黑陶、柳编与鲁绣',
        desc: '6 组非遗活化案例沿右墙陈列，2m × 1m 浅色展台、单只射灯与围挡；背板深藏蓝白字，不做叫卖式促销，只做展示与体验。'
      },
      {
        preset: 4,
        title: '装置与合影：把会徽立起来',
        desc: '入口左侧把田字格会徽放大成 2.5m 立体骨架，右侧 4m × 2.4m 合影板用同一套视觉；照片可直接用于新闻稿，不需要再换背景。'
      }
    ];

    return {
      id: 'expo',
      title: '登录大厅 · 成果展',
      sub: '800㎡ · 12 标准展位 · 6 非遗展台',
      scene: root,
      labels: labels,
      hotspots: hotspots,
      presets: presets,
      tour: tour,
      summary: summary
    };
  };
})();
