/* 场景一：济南厅主会场（600㎡ · 150 席 · 前厅配套） */
(function () {
  'use strict';
  var V = window.Venue;
  V.builders = V.builders || {};

  V.builders.main = function () {
    var root = new THREE.Scene();
    root.background = new THREE.Color('#E7EBF0').convertSRGBToLinear();

    var rig = V.addLightRig(root, { hemi: 0.68, sun: 0.88, sx: 12, sy: 22, sz: 18 });
    rig.sun.shadow.camera.left = -36;
    rig.sun.shadow.camera.right = 36;
    rig.sun.shadow.camera.top = 34;
    rig.sun.shadow.camera.bottom = -32;
    rig.sun.shadow.camera.updateProjectionMatrix();

    var stageLight = new THREE.SpotLight(0xfff8f0, 0.95, 26, 0.7, 0.92, 1.2);
    stageLight.position.set(0, 8.4, -7.4);
    stageLight.target.position.set(0, 1.0, -9.6);
    stageLight.castShadow = true;
    stageLight.shadow.mapSize.width = 1024;
    stageLight.shadow.mapSize.height = 1024;
    root.add(stageLight);
    root.add(stageLight.target);

    var audienceLight = new THREE.PointLight(0xfff6ec, 0.24, 26, 1.4);
    audienceLight.position.set(0, 5.4, 2.0);
    root.add(audienceLight);

    var lobbyLight = new THREE.PointLight(0xfff6ec, 0.3, 22, 1.3);
    lobbyLight.position.set(0, 4.4, 13.2);
    root.add(lobbyLight);

    var g = new THREE.Group();
    root.add(g);
    var labels = new THREE.Group();
    root.add(labels);
    var hotspots = [];

    /* ---------------- 主会场 30m × 20m ---------------- */
    var room = V.room({
      w: 30, d: 20, h: 6.5,
      wall: 'xuan', floor: 'xuan2', carpet: true,
      openW: 2.0, doorH: 2.7,
      portalSign: '济 南 厅',
      door: { side: 'right', z: -1.2, w: 1.9, h: 2.2 }
    });
    g.add(room);

    /* 舞台 16m × 4.5m × 0.45m */
    var stage = V.stage({ w: 16, d: 4.5, h: 0.45 });
    stage.position.set(0, 0, -7.75);
    g.add(stage);

    /* 背景板 8m × 4.0m（画面区 3.4m）+ 6m × 3.375m LED */
    var backdrop = V.backdrop({ w: 8, h: 4.0 });
    backdrop.position.set(0, 0.45, -9.78);
    g.add(backdrop);

    /* 发言台：台左，中心距台左沿 3.0m，退台口 0.6m */
    var lectern = V.lectern();
    lectern.position.set(-5.0, 0.45, -6.4);
    g.add(lectern);

    /* 专家汇报桌：台右，中心距台左沿 13.2m */
    var expertG = new THREE.Group();
    expertG.position.set(5.2, 0.45, -6.4);
    g.add(expertG);
    expertG.add(V.expertTable(4.2));
    [-1.55, -0.95, -0.35, 0.35, 0.95, 1.55].forEach(function (x) {
      var ch = V.simpleChair('fabric');
      ch.position.set(x, 0, -0.62);
      ch.rotation.y = Math.PI;
      expertG.add(ch);
    });

    /* 台口旗帜：校旗 + 会旗 */
    var flagL = V.flag('school');
    flagL.position.set(-7.3, 0.45, -5.95);
    g.add(flagL);
    var flagR = V.flag('meeting');
    flagR.position.set(7.3, 0.45, -5.95);
    g.add(flagR);

    /* 两侧返看屏 3m × 1.7m */
    var sideTex = V.ledTexture();
    function sideScreen() {
      var s = new THREE.Group();
      V.box(s, 3.0, 1.7, 0.1, V.mat('ink', { rough: 0.55 }), 0, 1.5, 0);
      V.texturedPlane(s, sideTex, 2.88, 1.6, 0, 1.5, 0.056, {});
      V.box(s, 0.09, 1.5, 0.09, V.mat('metal', { rough: 0.4, metal: 0.4 }), 0, 0.7, -0.12);
      V.box(s, 0.8, 0.05, 0.42, V.mat('metal', { rough: 0.45, metal: 0.3 }), 0, 0.03, -0.12);
      return s;
    }
    var scrL = sideScreen();
    scrL.position.set(-10.3, 0, -4.9);
    scrL.rotation.y = 0.55;
    g.add(scrL);
    var scrR = sideScreen();
    scrR.position.set(10.3, 0, -4.9);
    scrR.rotation.y = -0.55;
    g.add(scrR);

    /* 舞台两侧 4 组绿植 */
    [[-9.1, -6.4, 1.06], [-9.1, -8.1, 0.96], [9.1, -6.4, 1.06], [9.1, -8.1, 0.96]].forEach(function (p) {
      var pl = V.plant(p[2]);
      pl.position.set(p[0], 0, p[1]);
      g.add(pl);
    });

    /* ---------------- 贵宾席：9 沙发 + 8 茶几 ---------------- */
    var vipG = new THREE.Group();
    g.add(vipG);
    var sofaXs = [];
    var centerSofas = [];
    var centerTeas = [];
    for (var i = 0; i < 9; i++) sofaXs.push(-6 + i * 1.5);
    sofaXs.forEach(function (x, idx) {
      var s = V.sofa('fabric');
      s.position.set(x, 0, -2.55);
      vipG.add(s);
      if (idx >= 3 && idx <= 5) centerSofas.push(s);
    });
    for (var t = 0; t < 8; t++) {
      var tt = V.sideTable(String(t + 1));
      tt.position.set(-5.25 + t * 1.5, 0, -2.55);
      tt.scale.set(0.72, 1, 0.72);
      vipG.add(tt);
      if (t === 3 || t === 4) centerTeas.push(tt);
    }

    /* 主持席：第一排右端外侧 */
    var hostChair = V.simpleChair();
    hostChair.position.set(7.25, 0, -2.55);
    g.add(hostChair);
    var hostDesk = V.sideTable(null);
    hostDesk.position.set(7.85, 0, -2.55);
    hostDesk.scale.set(0.8, 1, 0.8);
    g.add(hostDesk);

    /* ---------------- 学者席：2 排 × 10 桌 × 2 座 = 40 ---------------- */
    var scholarSeats = [];
    [-0.5, 1.1].forEach(function (z, row) {
      [-5.0, 5.0].forEach(function (bx) {
        for (var k = 0; k < 5; k++) {
          var tbx = bx - 3.6 + k * 1.8;
          var tb = V.longTable(1.78, {});
          tb.position.set(tbx, 0, z);
          V.tableItems(tb, 1.5, 0, 2, {
            cards: row === 0 ? ['学者', '报告'] : ['代表', '论文']
          });
          g.add(tb);
          scholarSeats.push({ x: tbx - 0.44, z: z + 0.52 });
          scholarSeats.push({ x: tbx + 0.44, z: z + 0.52 });
        }
      });
    });
    g.add(V.chairBatch(scholarSeats, { color: 'fabric' }));

    /* ---------------- 听众席：5 排 × 20 座 = 100 ---------------- */
    var audienceSeats = [];
    for (var r = 0; r < 5; r++) {
      var az = 3.15 + r * 0.85;
      [-6.49, 0.91].forEach(function (start) {
        for (var k = 0; k < 10; k++) audienceSeats.push({ x: start + k * 0.62, z: az });
      });
    }
    g.add(V.chairBatch(audienceSeats, { color: 'fabricD' }));

    /* 媒体席 2 座：后区右侧 */
    [12.0, 12.85].forEach(function (x) {
      var ch = V.simpleChair('ink2');
      ch.position.set(x, 0, 6.4);
      ch.rotation.y = Math.PI / 2;
      g.add(ch);
    });

    /* 备用折叠椅 30 把：3 垛靠左墙 */
    function foldingStack() {
      var s = new THREE.Group();
      var fabMat = V.mat('fabricD', { rough: 0.95 });
      var frameMat = V.mat('metal', { rough: 0.5, metal: 0.35 });
      for (var k = 0; k < 10; k++) {
        V.box(s, 0.44, 0.035, 0.42, fabMat, 0, 0.46 + k * 0.1, 0);
        V.box(s, 0.44, 0.24, 0.035, fabMat, 0, 0.6 + k * 0.1, 0.2);
        V.box(s, 0.04, 0.46, 0.04, frameMat, -0.19, 0.23, -0.16);
        V.box(s, 0.04, 0.46, 0.04, frameMat, 0.19, 0.23, -0.16);
      }
      return s;
    }
    [5.2, 6.4, 7.6].forEach(function (z) {
      var st = foldingStack();
      st.position.set(-13.5, 0, z);
      st.rotation.y = Math.PI / 2;
      g.add(st);
    });

    /* ---------------- 圆桌研讨模式（15:42—16:05） ---------------- */
    var roundG = new THREE.Group();
    roundG.visible = false;
    g.add(roundG);
    for (var q = 0; q < 7; q++) {
      var ang = (200 + q * (140 / 6)) * Math.PI / 180;
      var ach = V.simpleChair('fabric');
      ach.position.set(Math.cos(ang) * 1.65, 0, -2.7 + Math.sin(ang) * 1.65);
      ach.rotation.y = Math.PI / 2 - ang;
      roundG.add(ach);
    }

    var roundOn = false;
    function setRoundtable(on) {
      roundOn = !!on;
      centerSofas.forEach(function (s) { s.visible = !roundOn; });
      centerTeas.forEach(function (t) { t.visible = !roundOn; });
      roundG.visible = roundOn;
      roundLab.visible = roundOn;
      if (roundOn) {
        expertG.position.set(-11.9, 0, 1.3);
        expertG.rotation.y = Math.PI / 2;
      } else {
        expertG.position.set(5.2, 0.45, -6.4);
        expertG.rotation.y = 0;
      }
    }

    /* ---------------- 前厅 30m × 6m ---------------- */
    var lobby = new THREE.Group();
    g.add(lobby);
    var wallM = V.mat('xuan', { rough: 0.95 });
    V.box(lobby, 30, 0.24, 6, V.mat('xuan2', { rough: 0.92 }), 0, -0.12, 13, { cast: false });
    V.plane(lobby, 28.8, 4.8, V.mat('carpet', { rough: 1 }), 0, 0.008, 13, { rx: -Math.PI / 2 });
    V.box(lobby, 0.22, 4.6, 6, wallM, -15, 2.3, 13, { cast: false });
    V.box(lobby, 0.22, 4.6, 6, wallM, 15, 2.3, 13, { cast: false });
    V.box(lobby, 8.2, 0.02, 0.12, V.mat('mai', { rough: 0.5 }), 0, 0.02, 10.05, { cast: false });

    /* 入口玻璃幕墙（中部 8m 开口） */
    var glassMat = V.mat('glass', { rough: 0.12, transparent: true, opacity: 0.16 });
    var mullMat = V.mat('heqingL', { rough: 0.42, metal: 0.35 });
    [[-15, -4], [4, 15]].forEach(function (seg) {
      var len = seg[1] - seg[0], cx = (seg[0] + seg[1]) / 2;
      V.box(lobby, len, 4.6, 0.04, glassMat, cx, 2.3, 15.9, { cast: false });
      V.box(lobby, len, 0.08, 0.08, mullMat, cx, 0.05, 15.9, { cast: false });
      V.box(lobby, len, 0.08, 0.08, mullMat, cx, 4.55, 15.9, { cast: false });
      for (var x = seg[0]; x <= seg[1] + 0.01; x += 2.2) {
        V.box(lobby, 0.05, 4.6, 0.07, mullMat, x, 2.3, 15.9, { cast: false });
      }
    });
    V.box(lobby, 8.3, 1.8, 0.2, wallM, 0, 3.7, 15.9, { cast: false });
    V.box(lobby, 8.3, 0.1, 0.32, V.mat('heqing', { rough: 0.55 }), 0, 2.8, 15.9);
    [-4.15, 4.15].forEach(function (x) {
      V.box(lobby, 0.14, 2.8, 0.32, V.mat('heqing', { rough: 0.55 }), x, 1.4, 15.9);
    });

    var outSign = V.wallSign({
      w: 1536, h: 256, pw: 6.6, ph: 1.1,
      lines: ['签到 · 资料 · 伴手礼'], size: 84,
      x: 0, y: 3.35, z: 16.02
    });
    lobby.add(outSign);

    /* 签到 3 组 */
    [
      { x: -3.2, label: '嘉宾通道' },
      { x: 0, label: '代表通道' },
      { x: 3.2, label: '媒体 · 工作人员' }
    ].forEach(function (c) {
      var k = V.counter(c.label);
      k.position.set(c.x, 0, 13.2);
      lobby.add(k);
    });

    /* A4 名单架 3 个 */
    function a4Stand(text) {
      var s = new THREE.Group();
      V.cyl(s, 0.02, 0.02, 1.12, 8, V.mat('metal', { rough: 0.4, metal: 0.5 }), 0, 0.56, 0);
      V.box(s, 0.06, 0.03, 0.4, V.mat('metal', { rough: 0.45, metal: 0.4 }), 0, 0.02, 0.06);
      var tex = V.signTexture({
        w: 256, h: 384, bg: '#FFFFFF', fg: V.colors.ink,
        lines: [text], size: 30, border: V.colors.warm
      });
      V.texturedPlane(s, tex, 0.3, 0.44, 0, 1.0, 0.02, { side: THREE.DoubleSide });
      return s;
    }
    [
      { x: -5.0, t: '参会名单' },
      { x: -1.7, t: '日程安排' },
      { x: 1.5, t: '座位分区' }
    ].forEach(function (s) {
      var st = a4Stand(s.t);
      st.position.set(s.x, 0, 14.2);
      lobby.add(st);
    });

    /* 资料发放 2 台 */
    [-6.4, 6.4].forEach(function (x) {
      var tb = V.longTable(1.8, {});
      tb.position.set(x, 0, 15.1);
      lobby.add(tb);
      for (var b = 0; b < 4; b++) {
        V.box(lobby, 0.3, 0.05, 0.22, V.mat('maiL', { rough: 0.9 }), x - 0.6 + b * 0.4, 0.79, 15.1, { ry: 0.04 * b });
        V.box(lobby, 0.25, 0.012, 0.17, V.mat('heqing', { rough: 0.8 }), x - 0.6 + b * 0.4, 0.82, 15.1);
      }
    });

    /* 伴手礼 2 台，间距 ≥2m */
    [8.6, 12.6].forEach(function (x) {
      var tb = V.longTable(1.8, {});
      tb.position.set(x, 0, 14.9);
      lobby.add(tb);
      for (var b = 0; b < 3; b++) {
        V.box(lobby, 0.22, 0.16, 0.16, V.mat('xuan3', { rough: 0.85 }), x - 0.5 + b * 0.5, 0.84, 14.9, { ry: 0.08 * b });
        V.box(lobby, 0.17, 0.03, 0.03, V.mat('heqing', { rough: 0.7 }), x - 0.5 + b * 0.5, 0.93, 14.99);
      }
    });

    /* 媒体采访区：3m × 2.4m 背景板 + 2 盏补光灯 */
    var interview = new THREE.Group();
    interview.position.set(12.4, 0, 11.65);
    lobby.add(interview);
    V.box(interview, 3.0, 2.4, 0.12, V.mat('heqing', { rough: 0.82 }), 0, 1.2, 0);
    var itex = V.signTexture({
      w: 1024, h: 768, bg: V.colors.accentJ, fg: '#FFFFFF',
      top: '2026 农文旅融合', topColor: 'rgba(255,255,255,0.66)',
      lines: ['媒体采访'], size: 100, border: V.colors.accentQ
    });
    V.texturedPlane(interview, itex, 2.9, 2.2, 0, 1.22, 0.072, {});
    [-1.75, 1.75].forEach(function (x) {
      V.cyl(interview, 0.02, 0.02, 2.05, 8, V.mat('metal', { rough: 0.4, metal: 0.5 }), x, 1.02, 0.6);
      V.box(interview, 0.5, 0.7, 0.06, V.mat('xuan', { rough: 0.5 }), x, 2.0, 0.62, { rx: 0.1 });
      V.cyl(interview, 0.14, 0.17, 0.05, 16, V.mat('metal', { rough: 0.45, metal: 0.3 }), x, 0.03, 0.6);
    });
    [11.85, 12.95].forEach(function (x) {
      var ch = V.simpleChair('fabric');
      ch.position.set(x, 0, 12.55);
      ch.rotation.y = Math.PI;
      interview.parent.add(ch);
      ch.position.x = x;
    });

    /* 茶歇 3m：前厅西侧 */
    var tea = V.teaTable(3.0);
    tea.position.set(-13.1, 0, 13.0);
    tea.rotation.y = Math.PI / 2;
    lobby.add(tea);

    /* 会务值班桌 */
    var duty = V.counter('会务值班');
    duty.position.set(-9.9, 0, 14.9);
    lobby.add(duty);

    /* 前厅绿植 */
    var lp1 = V.plant(1.0);
    lp1.position.set(-14.3, 0, 15.1);
    lobby.add(lp1);
    var lp2 = V.plant(0.95);
    lp2.position.set(14.3, 0, 14.1);
    lobby.add(lp2);

    /* 入口外广场 */
    V.box(g, 32, 0.22, 5.2, V.mat('xuan3', { rough: 0.95 }), 0, -0.11, 18.6, { cast: false, receive: true });
    V.plane(g, 8.4, 4.8, V.mat('carpet', { rough: 1 }), 0, 0.012, 18.6, { rx: -Math.PI / 2 });
    V.cyl(g, 0.05, 0.05, 0.9, 10, V.mat('metal', { rough: 0.4, metal: 0.4 }), -13.6, 0.45, 17.2);
    V.cyl(g, 0.05, 0.05, 0.9, 10, V.mat('metal', { rough: 0.4, metal: 0.4 }), 13.6, 0.45, 17.2);

    /* ---------------- 地面动线 ---------------- */
    var a1 = V.floorArrow('入口', 2.4, 1.2);
    a1.position.set(0, 0, 15.2);
    a1.rotation.y = Math.PI;
    g.add(a1);
    var a2 = V.floorArrow('会场', 2.4, 1.2);
    a2.position.set(0, 0, 11.6);
    a2.rotation.y = Math.PI;
    g.add(a2);
    var a3 = V.floorArrow('侧门', 2.0, 1.0);
    a3.position.set(13.6, 0, -1.2);
    a3.rotation.y = -Math.PI / 2;
    g.add(a3);

    /* ---------------- 点击说明 ---------------- */
    var INFO = {
      stage: {
        title: '舞台与背景板',
        tag: '环境布置 · 会标',
        rows: [
          ['舞台', '16m × 4.5m，台高 0.45m，浅灰地毯面、深藏蓝台唇'],
          ['背景板', '8m × 4.0m 框架，画面区 3.4m，深藏蓝 #12305C'],
          ['主屏', 'LED 6m × 3.375m（16:9），屏底距台面 0.9m'],
          ['会徽', '田字格，0.6m，位于背景板右下角'],
          ['署名', '主办 / 承办 / 共同承办，反白小字'],
          ['台口', '两角设校旗与会旗，两侧设 3m × 1.7m 返看屏']
        ],
        note: '背景板以深藏蓝整幅平涂，让白色会徽与白字成为唯一焦点；不放花艺、不放企业 logo、不用彩色氛围灯。'
      },
      lectern: {
        title: '发言台',
        tag: '舞台左区',
        rows: [
          ['规格', '1.2m × 0.6m × 1.1m，深藏蓝'],
          ['位置', '中心距台左沿 3.0m，前沿退台口 0.6m'],
          ['台面', '鹅颈麦、议程夹、提词器'],
          ['正面', '留白，仅白色田字格会徽']
        ],
        note: '发言台不居中，给右侧专家桌留出视线；致辞、报告、主持都在此完成，台上不设领导座、不设长条主席台。'
      },
      expert: {
        title: '专家汇报桌',
        tag: '舞台右区',
        rows: [
          ['规格', '4.2m × 0.7m × 0.75m，白面深蓝裙，带万向轮'],
          ['位置', '中心距台左沿 13.2m'],
          ['人数', '4—6 人（主持、点评、嘉宾）'],
          ['设备', '3 支话筒、2 个接口盒'],
          ['转换', '圆桌研讨时 3 分钟内推至场侧']
        ],
        note: '专家桌在台上但不设桌牌墙，桌面只留话筒、水与论文；需要时整体推走，腾出圆桌研讨空间。'
      },
      guest: {
        title: '贵宾席 · 9 座',
        tag: '台下第一排',
        rows: [
          ['座位', '9 张单人沙发（1.1m × 0.9m），浅灰'],
          ['排序', '1 号居中，2 号左手、3 号右手交错展开'],
          ['配置', '8 张 0.4m 茶几、文件夹板、茶水、席卡'],
          ['主持席', '第一排右端外侧，不占贵宾席编号']
        ],
        note: '领导与嘉宾坐台下第一排，致辞后沿台前通道由右侧门离场，不上下舞台；镜头里舞台始终只有报告人。'
      },
      scholar: {
        title: '学者席 · 2 排 40 座',
        tag: '座区划分',
        rows: [
          ['排数', '2 排，每排 10 张 1.8m 长桌'],
          ['座位', '每排 20 座，共 40 座'],
          ['桌面', '白台面 + 深藏蓝落地桌裙，桌牌、论文、饮用水'],
          ['间距', '与贵宾席 1.2m，与听众席 1.0m']
        ],
        note: '长条桌便于放置论文与电脑；白面深蓝裙在镜头里形成一道连续横线，与浅灰座椅形成层次。'
      },
      audience: {
        title: '听众席 · 5 排 100 座',
        tag: '座区划分',
        rows: [
          ['排数', '5 排，每排 20 座，共 100 座（含媒体席 2）'],
          ['座椅', '深灰软包，排距 0.85m'],
          ['通道', '中央 1.2m，两侧 ≥1.2m'],
          ['备用', '左墙码放 30 把折叠椅'],
          ['屏幕', '两侧返看屏同步主屏画面']
        ],
        note: '听众席只设座椅不设桌，保证疏散宽度与摄影机位；媒体席靠后区右侧门，便于进出。'
      },
      signin: {
        title: '签到区 · 前厅',
        tag: '前厅 · 三通道',
        rows: [
          ['位置', '济南厅前厅，入口内侧'],
          ['通道', '嘉宾 / 代表 / 媒体·工作人员 3 组'],
          ['配置', '扫码 2 台、A4 名单架 3 个、备用打印机 1 台'],
          ['发放', '证件、资料袋、日程册、餐券']
        ],
        note: '前厅完成签到、资料、伴手礼、采访、茶歇与值班六件事；会场内不再摆签到台，避免入口拥堵。'
      },
      info: {
        title: '资料发放台 × 2',
        tag: '前厅',
        rows: [
          ['规格', '1.8m × 0.6m 白桌，深藏蓝桌裙'],
          ['位置', '入口内侧左右各 1 台'],
          ['内容', '会议手册、论文摘要集、日程单页'],
          ['提示', '凭代表证领取，1 人 1 套']
        ],
        note: '资料台与签到台分开，签完到再取资料，动线单向不回头。'
      },
      gift: {
        title: '伴手礼发放台 × 2',
        tag: '前厅东侧',
        rows: [
          ['规格', '1.8m × 0.6m，两张桌间距 ≥2m'],
          ['内容', '地方特产与文创伴手礼'],
          ['方式', '凭券领取，1 人 1 份'],
          ['动线', '领取后由东侧门直接入场']
        ],
        note: '伴手礼桌与签到台分开布置，避免人流在门口堆积。'
      },
      interview: {
        title: '媒体采访区',
        tag: '前厅东侧',
        rows: [
          ['背景', '3m × 2.4m，深藏蓝 + 田字格'],
          ['配置', '2 盏补光灯、2 把扶手椅'],
          ['用途', '媒体约访、嘉宾合影'],
          ['时段', '开幕式后与茶歇时段']
        ],
        note: '采访区背景只用深藏蓝与田字格，不设赞助商 logo，保证画面干净。'
      },
      tea: {
        title: '茶歇区',
        tag: '前厅西侧',
        rows: [
          ['位置', '前厅西侧靠墙'],
          ['形式', '3m 长条茶歇台，白桌布 + 深蓝桌旗'],
          ['供应', '茶水、咖啡、点心'],
          ['撤场', '每场结束前 10 分钟撤台']
        ],
        note: '茶歇放在前厅，会议进行中不推车入场，减少对镜头的干扰。'
      },
      duty: {
        title: '会务值班桌',
        tag: '前厅西侧',
        rows: [
          ['位置', '前厅西侧，茶歇台旁'],
          ['人员', '会务值班 1—2 人'],
          ['职责', '失物、临时证件、医疗联络、车辆调度'],
          ['记录', '所有临时需求先登记再分派']
        ],
        note: '值班桌是现场问题的唯一出口，避免多头指挥。'
      },
      door: {
        title: '侧门 · 领导离场',
        tag: '动线',
        rows: [
          ['位置', '会场右侧、贵宾席后方'],
          ['用途', '领导致辞后离场、茶歇与巡展'],
          ['动线', '沿台前通道向右，不经过舞台'],
          ['陪送', '校长陪送，接待组引导']
        ],
        note: '领导不必从台上走下、全场注视；镜头里舞台始终只有报告人，避免学术会议拍成政务会。'
      },
      entrance: {
        title: '主入口 · 济南厅前厅',
        tag: '动线起点',
        rows: [
          ['前厅', '30m × 6m，签到、资料、伴手礼、采访、茶歇、值班'],
          ['入口', '玻璃幕墙中部 8m 开口，内门 2.0m 双开门'],
          ['分流', '嘉宾 / 代表 / 媒体三通道'],
          ['提示', '12 月 17 日报到，18 日 08:50 前入场完毕']
        ],
        note: '入场动线：入口 → 签到 → 资料 / 伴手礼 → 会场，避免与贵宾席、舞台通道交叉；散场按排依次放行。'
      },
      host: {
        title: '主持席',
        tag: '座区',
        rows: [
          ['位置', '第一排右端外侧'],
          ['编号', '不占贵宾席编号'],
          ['人员', '承办学院院长（组委会秘书长）'],
          ['用法', '开场与宣布事项时使用发言台，其余环节在座位侧起身报幕']
        ],
        note: '主持席不往复上下台，减少走动对镜头与流程的干扰。'
      },
      roundtable: {
        title: '圆桌研讨模式',
        tag: '15:42—16:05',
        rows: [
          ['调整', '撤去第一排中间 3 张沙发、2 张茶几'],
          ['增设', '7 张扶手椅围成弧线'],
          ['专家桌', '整体推至场侧'],
          ['复原', '16:05 前恢复原状'],
          ['用时', '转换约 10 分钟，不换背景板']
        ],
        note: '圆桌研讨不换场、不撤背景板，只动第一排中间家具；点击工具栏“圆桌研讨”可查看切换后的布置。'
      }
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

    zone(0, 1.8, -9.6, 16, 3.6, 2.4, INFO.stage);
    zone(-5.0, 1.0, -6.4, 1.4, 2.2, 1.0, INFO.lectern);
    zone(5.2, 1.5, -6.4, 4.4, 2.2, 1.2, INFO.expert);
    zone(0, 0.8, -2.55, 13.4, 1.6, 1.4, INFO.guest);
    zone(7.6, 0.8, -2.55, 1.9, 1.6, 1.2, INFO.host);
    zone(0, 0.75, 0.3, 19.4, 1.6, 2.8, INFO.scholar);
    zone(0, 0.6, 4.85, 14.0, 1.4, 4.2, INFO.audience);
    zone(13.6, 1.2, -1.2, 1.2, 2.4, 2.2, INFO.door);
    zone(0, 1.0, 13.2, 10.0, 1.6, 2.2, INFO.signin);
    zone(6.4, 0.9, 15.1, 2.2, 1.4, 1.0, INFO.info);
    zone(10.6, 0.9, 14.9, 5.2, 1.4, 1.0, INFO.gift);
    zone(12.4, 1.3, 11.9, 3.4, 2.6, 2.2, INFO.interview);
    zone(-13.1, 0.9, 13.0, 1.2, 1.6, 3.4, INFO.tea);
    zone(-9.9, 0.9, 14.9, 2.0, 1.4, 1.0, INFO.duty);
    zone(0, 1.6, 15.9, 8.4, 3.2, 0.8, INFO.entrance);

    lab('舞台 · LED 主屏', '16m × 4.5m · 6m 主屏', -8.6, 3.55, -8.9, 3.1, INFO.stage);
    lab('发言台', '台左 · 1.2 × 0.6m', -1.4, 1.95, -6.2, 2.1, INFO.lectern);
    lab('专家桌', '4.2m · 4—6 人', 8.7, 1.9, -6.5, 2.2, INFO.expert);
    lab('贵宾席 · 9 座', '沙发＋茶几 · 1 号居中', -10.4, 2.45, -2.55, 2.9, INFO.guest);
    lab('主持席', '不编号', 9.1, 1.7, -2.55, 1.7, INFO.host);
    lab('学者席 · 40 座', '2 排 × 10 桌', -12.2, 1.9, 0.3, 2.7, INFO.scholar);
    lab('听众席 · 100 座', '5 排 · 中央通道 1.2m', -11.0, 2.2, 4.85, 3.0, INFO.audience);
    lab('侧门 · 领导离场', '沿台前通道', 12.3, 2.3, -1.2, 2.5, INFO.door);
    lab('签到区 · 三通道', '前厅 · 嘉宾 / 代表 / 媒体', -6.4, 2.5, 13.2, 3.2, INFO.signin);
    lab('资料发放', '2 台白桌', 6.4, 2.2, 15.1, 2.2, INFO.info);
    lab('伴手礼', '间距 ≥2m', 10.6, 2.25, 14.9, 2.1, INFO.gift);
    lab('媒体采访', '3m × 2.4m 背景板', 12.4, 2.95, 11.9, 2.4, INFO.interview);
    lab('茶歇 · 值班', '前厅西侧', -12.4, 2.3, 13.4, 2.4, INFO.tea);
    lab('主入口', '玻璃幕墙 8m 开口', -8.2, 3.1, 15.6, 2.6, INFO.entrance);

    var roundLab = V.makeLabel('圆桌研讨', '15:42—16:05 · 7 椅弧线', { width: 2.6, info: INFO.roundtable });
    roundLab.position.set(0, 2.35, -3.5);
    roundLab.visible = false;
    labels.add(roundLab);

    var summary = {
      title: '主会场 · 济南厅',
      tag: '布置概览',
      cat: 'stage',
      rows: [
        ['面积', '600㎡（30m × 20m），另设前厅 30m × 6m'],
        ['座位', '150 席：贵宾 9 ＋ 主持 1 ＋ 学者 40 ＋ 听众 100'],
        ['舞台', '16m × 4.5m × 0.45m，LED 主屏 6m × 3.375m'],
        ['座区', '贵宾 9 沙发、学者 2 排、听众 5 排，前区留 2.5m 通道'],
        ['前厅', '签到 3 组、资料 2 台、伴手礼 2 台、采访 3×2.4m'],
        ['基调', '深藏蓝 ＋ 白 ＋ 中蓝，冷灰地毯，无彩色氛围灯']
      ],
      note: '按校正版《会场布置方案》搭建：深藏蓝背景板、田字格会徽、150 席剧院形座区；点击“圆桌研讨”可切换 15:42 的圆桌环节。模型为示意比例，实际以场馆最终确认图为准。'
    };

    var presets = [
      { name: '鸟瞰全景', pos: [0, 23.5, 27.5], target: [0, 0.4, 3.0] },
      { name: '舞台正视', pos: [0, 4.7, 7.6], target: [0, 2.2, -8.6] },
      { name: '贵宾与学者席', pos: [9.6, 3.9, 3.4], target: [-0.6, 0.95, -1.9] },
      { name: '听众席', pos: [0, 3.1, 13.6], target: [0, 1.6, -6.0] },
      { name: '前厅签到', pos: [0, 24.5, 16.6], target: [0, 0.1, 12.8] }
    ];

    var tour = [
      {
        preset: 0,
        title: '济南厅：30m × 20m 的剧院形主会场',
        desc: '主会场采用上下相对式：16m 舞台在前，贵宾席、学者席、听众席依次向后展开，共 150 席；入口外接 30m × 6m 前厅，签到与服务集中在这里。'
      },
      {
        preset: 1,
        title: '舞台：深藏蓝背景板与 6m LED 主屏',
        desc: '背景板 8m × 4.0m，深藏蓝整幅平涂，右下角 0.6m 田字格会徽；发言台在台左、专家桌在台右，台口两角立校旗与会旗，两侧设返看屏。'
      },
      {
        preset: 2,
        title: '台下第一排：9 座贵宾沙发',
        desc: '1 号居中，2 号左手、3 号右手交错展开；沙发配茶几、文件夹板与席卡。主持席在第一排右端外侧，不占编号。15:42 圆桌研讨时撤去中间 3 张沙发、加 7 把扶手椅。'
      },
      {
        preset: 3,
        title: '学者席与听众席：40 ＋ 100 座',
        desc: '第二排起为 2 排学者长条桌，白台面配深藏蓝落地桌裙；后区 5 排深灰座椅。中央通道 1.2m，两侧不小于 1.2m，左墙另备 30 把折叠椅。'
      },
      {
        preset: 4,
        title: '前厅：签到、资料、伴手礼、采访、茶歇、值班',
        desc: '前厅一眼看完六件事：三组签到台、两台资料桌、两台伴手礼桌、3m × 2.4m 采访背景板、西侧茶歇与值班桌；签完到再取资料，动线单向不回头。'
      }
    ];

    return {
      id: 'main',
      title: '主会场 · 济南厅',
      sub: '山东国际会展中心 · 600㎡ · 剧院形 · 150 席',
      scene: root,
      labels: labels,
      hotspots: hotspots,
      presets: presets,
      tour: tour,
      summary: summary,
      setRoundtable: setRoundtable,
      roundInfo: INFO.roundtable
    };
  };
})();
