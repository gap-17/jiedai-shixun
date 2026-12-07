/* 场景二：M 层分论坛（3 间会议室 · 全围式口字形 · 各 60 座） */
(function () {
  'use strict';
  var V = window.Venue;
  V.builders = V.builders || {};

  V.builders.sub = function () {
    var root = new THREE.Scene();
    root.background = new THREE.Color('#E7EBF0').convertSRGBToLinear();
    var rig = V.addLightRig(root, { hemi: 0.72, sun: 0.78, sx: 8, sy: 22, sz: 18 });
    rig.sun.shadow.camera.left = -46;
    rig.sun.shadow.camera.right = 46;
    rig.sun.shadow.camera.top = 34;
    rig.sun.shadow.camera.bottom = -34;
    rig.sun.shadow.camera.updateProjectionMatrix();

    var g = new THREE.Group();
    root.add(g);
    var labels = new THREE.Group();
    root.add(labels);
    var hotspots = [];

    /* 走廊地面（M 层公共区） */
    V.box(g, 62, 0.22, 10.6, V.mat('xuan2', { rough: 0.94 }), -1.5, -0.11, 5.3, { cast: false });
    V.plane(g, 60, 8.4, V.mat('carpet', { rough: 1 }), -1.5, 0.012, 5.3, { rx: -Math.PI / 2 });

    /* ---------------- 单间会议室 ---------------- */
    var ROOMS = [
      {
        cx: -23, w: 15, d: 13.2,
        idx: '一', name: '县域统筹与片区化开发',
        sub: '谁来统？连片开发的边界如何划定？',
        ask: '县域平台公司、镇村、企业三者的权责如何切分？',
        ringW: 11, ringD: 8, nTop: 18, nSide: 12,
        media: false,
        info: {
          title: '分论坛一 · 60 座',
          tag: '全围式 · 口字形',
          rows: [
            ['场地', 'M 层 1 号会议室，198㎡（15m × 13.2m）'],
            ['格局', '全围式口字形，环桌 60 座'],
            ['议题', '县域统筹与片区化开发'],
            ['设问', '谁来统？连片开发的边界如何划定？'],
            ['不收', '单纯的空间规划、景观设计方案']
          ],
          note: '口字形让每位报告人都能看到所有人，适合以设问驱动的讨论式分论坛；两轮之间不重复报告人，共接收 8 篇论文。'
        }
      },
      {
        cx: -5, w: 15, d: 13.2,
        idx: '二', name: '乡村运营主体培育',
        sub: '乡村 CEO 从哪来、怎么留？',
        ask: '整村运营的合同怎么签、绩效怎么考？',
        ringW: 11, ringD: 8, nTop: 18, nSide: 12,
        media: false,
        info: {
          title: '分论坛二 · 60 座',
          tag: '全围式 · 口字形',
          rows: [
            ['场地', 'M 层 2 号会议室，198㎡（15m × 13.2m）'],
            ['格局', '全围式口字形，环桌 60 座'],
            ['议题', '乡村运营主体培育'],
            ['设问', '乡村 CEO 从哪来、怎么留？'],
            ['不收', '单纯的民宿营销、短视频涨粉经验']
          ],
          note: '以运营主体为中心设问，召集人从录用作者中产生，另设点评人 1 名作学术回应，联络员 1 名记录争议点，供《济南共识》起草。'
        }
      },
      {
        cx: 16, w: 22, d: 19,
        idx: '三', name: '联农带农与收益分配机制',
        sub: '农民以什么方式入股？',
        ask: '“带动”如何量化、由谁核验？',
        ringW: 16, ringD: 11, nTop: 20, nSide: 10,
        media: true,
        info: {
          title: '分论坛三 · 60 座',
          tag: '全围式 · 口字形',
          rows: [
            ['场地', 'M 层 3 号会议室，412㎡（约 22m × 19m）'],
            ['格局', '全围式口字形，环桌 60 座'],
            ['议题', '联农带农与收益分配机制'],
            ['设问', '“带动”如何量化、由谁核验？'],
            ['加座', '环外媒体席 6 座、门口录音席 1 座'],
            ['不收', '落不到分配机制上的产业规划']
          ],
          note: '三号会议室面积最大，桌间留出更宽的回旋空间，便于分组磋商；本场争议条款若无法表决，转为“存疑条款”附于共识文本之后。'
        }
      }
    ];

    var INFO_SCREEN = {
      title: '会标 · 投影幕',
      tag: '设备物品',
      rows: [
        ['会标', '2.4m × 1.2m，深藏蓝底白字“分论坛 ×”'],
        ['投影幕', '壁挂 2.6m × 1.46m（16:9）'],
        ['内容', '分论坛名称、核心设问、不收稿范围'],
        ['设备', '投影 1 台、备用笔记本 1 台、翻页笔 1 支'],
        ['备份', '讲稿与 PPT 提前 1 天拷入会场电脑']
      ],
      note: '幕布只放议题与设问，不放装饰画面；每轮开场由召集人重申设问，防止跑题。'
    };

    var INFO_RING = {
      title: '口字形会议桌',
      tag: '座位格局',
      rows: [
        ['桌型', '四面围合，中间留空 1.5m 以上'],
        ['桌面', '白色台面 + 深藏蓝落地桌裙'],
        ['座位', '60 座，座椅间距 ≥0.6m'],
        ['物件', '桌牌、论文、饮用水、话筒 2 支'],
        ['通道', '座椅后沿距墙 ≥1.2m']
      ],
      note: '全围式适合研讨会：报告人与听众同坐一桌，问答不设台阶，发言不必上台，讨论更平等。'
    };

    var INFO_MEDIA = {
      title: '媒体席 · 录音席',
      tag: '3 号会议室加座',
      rows: [
        ['媒体席', '环外 6 座，留 1.2m 通道'],
        ['录音席', '门口 1 座，录音笔 + 监听耳机'],
        ['位置', '不占 60 个正式席位'],
        ['提示', '录音前确认发言人授权']
      ],
      note: '媒体与录音席位放在环外，不打断口字形的讨论节奏；设备线缆沿墙走，不横穿通道。'
    };

    var INFO_TEA = {
      title: 'M 层走廊茶歇',
      tag: '现场服务',
      rows: [
        ['位置', 'M 层走廊，三间会议室之间'],
        ['形式', '长条茶歇台，不设造型台'],
        ['供应', '饮品、水果、点心'],
        ['撤场', '每场结束前 10 分钟撤台，不挡通道']
      ],
      note: '换场时主会场与分论坛的人流在走廊交汇，茶歇台靠墙布置，中部留出 ≥2.4m 的通行宽度。'
    };

    var INFO_SIGN = {
      title: 'M 层导视',
      tag: '指示标牌',
      rows: [
        ['立牌', '楼层与分论坛方向，深藏蓝底白字'],
        ['地贴', '扶梯口、走廊转角连续引导'],
        ['易拉宝', '当日议程速查'],
        ['提示', '跨层换场预留 10 分钟']
      ],
      note: '主会场在三层、分论坛在 M 层（夹层），两层之间靠扶梯连接；会前在扶梯口固定 2 名引导员。'
    };

    var INFO_BOARD = {
      title: '白板',
      tag: '讨论工具',
      rows: [
        ['规格', '2.0m × 1.1m 移动白板'],
        ['位置', '会议室侧墙，不挡投影'],
        ['用途', '记录争议点、分组磋商'],
        ['物料', '白板笔 3 色、板擦 1 个']
      ],
      note: '白板只记录讨论结论与存疑条款，会后拍照归档，供《济南共识》起草使用。'
    };

    /* 投影幕（壁挂） */
    function screenBoard(text, sub) {
      var grp = new THREE.Group();
      var tex = V.signTexture({
        w: 1024, h: 576, bg: V.colors.white, fg: V.colors.ink,
        lines: [text], size: 96, border: V.colors.warm, sub: sub, subColor: V.colors.ink
      });
      var mat = new THREE.MeshBasicMaterial({ map: tex });
      var panel = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.46), mat);
      panel.position.set(0, 0, 0.02);
      grp.add(panel);
      V.box(grp, 2.72, 0.05, 0.09, V.mat('metal', { rough: 0.5, metal: 0.4 }), 0, 0.755, 0.02);
      V.box(grp, 2.72, 0.05, 0.09, V.mat('metal', { rough: 0.5, metal: 0.4 }), 0, -0.755, 0.02);
      V.box(grp, 0.05, 1.56, 0.09, V.mat('metal', { rough: 0.5, metal: 0.4 }), -1.335, 0, 0.02);
      V.box(grp, 0.05, 1.56, 0.09, V.mat('metal', { rough: 0.5, metal: 0.4 }), 1.335, 0, 0.02);
      return grp;
    }

    /* 口字形环桌 + 60 椅 */
    function ring(cx, cz, w, d, nTop, nSide, idx) {
      var block = new THREE.Group();

      var tbT = V.longTable(w, {});
      tbT.position.set(0, 0, -d / 2);
      V.tableItems(tbT, w - 0.8, 0, Math.round(nTop / 3), { cards: ['召集人', '分论坛' + idx, '点评人'] });
      block.add(tbT);

      var tbB = V.longTable(w, {});
      tbB.position.set(0, 0, d / 2);
      V.tableItems(tbB, w - 0.8, 0, Math.round(nTop / 3), { cards: ['代表', '论文', '代表'] });
      block.add(tbB);

      var tbL = V.longTable(d, {});
      tbL.position.set(-w / 2, 0, 0);
      tbL.rotation.y = Math.PI / 2;
      V.tableItems(tbL, d - 0.8, 0, Math.round(nSide / 3), { cards: ['代表', '乡村 CEO'] });
      block.add(tbL);

      var tbR = V.longTable(d, {});
      tbR.position.set(w / 2, 0, 0);
      tbR.rotation.y = Math.PI / 2;
      V.tableItems(tbR, d - 0.8, 0, Math.round(nSide / 3), { cards: ['运营主体', '学者'] });
      block.add(tbR);

      /* 话筒：长桌内侧 2 支 */
      [-w * 0.18, w * 0.18].forEach(function (x) {
        V.cyl(block, 0.012, 0.012, 0.34, 8, V.mat('metal', { rough: 0.4, metal: 0.6 }), x, 0.91, -d / 2 + 0.26);
        V.sphere(block, 0.03, V.mat('ink', { rough: 0.6 }), x, 1.08, -d / 2 + 0.26, { seg: 10 });
      });

      /* 座椅：上排面向 +z，下排面向 -z，左右向内 */
      var seats = [];
      var i, x, z, step;
      step = (w - 0.8) / (nTop - 1);
      for (i = 0; i < nTop; i++) {
        x = -w / 2 + 0.4 + i * step;
        seats.push({ x: x, z: -d / 2 - 0.62, ry: Math.PI });
        seats.push({ x: x, z: d / 2 + 0.62, ry: 0 });
      }
      step = (d - 0.8) / (nSide - 1);
      for (i = 0; i < nSide; i++) {
        z = -d / 2 + 0.4 + i * step;
        seats.push({ x: -w / 2 - 0.62, z: z, ry: -Math.PI / 2 });
        seats.push({ x: w / 2 + 0.62, z: z, ry: Math.PI / 2 });
      }
      block.add(V.chairBatch(seats, { color: 'fabric' }));

      block.position.set(cx, 0, cz);
      return block;
    }

    /* 逐间搭建 */
    ROOMS.forEach(function (r) {
      var room = V.room({
        w: r.w, d: r.d, h: 4.2,
        wall: 'xuan', floor: 'xuan2', carpet: true,
        openW: 3.0, doorH: 2.6
      });
      room.position.set(r.cx, 0, -r.d / 2);
      g.add(room);

      /* 后墙：会标 + 投影幕 */
      var set = V.wallSign({
        w: 1024, h: 512, pw: 2.4, ph: 1.2,
        bg: V.colors.accentJ, fg: '#FFFFFF',
        lines: ['分论坛' + r.idx], size: 128, border: V.colors.accentQ,
        sub: '全围式 · 60 座',
        x: r.cx, y: 3.42, z: -r.d + 0.17
      });
      g.add(set);

      var screen = screenBoard('分论坛' + r.idx, r.sub);
      screen.position.set(r.cx, 2.0, -r.d + 0.2);
      g.add(screen);

      var ringG = ring(r.cx, -r.d / 2, r.ringW, r.ringD, r.nTop, r.nSide, r.idx);
      g.add(ringG);

      /* 侧墙白板 */
      var wb = V.whiteboard(2.0, 1.1);
      wb.position.set(r.cx - r.w / 2 + 0.18, 0, -r.d / 2);
      wb.rotation.y = Math.PI / 2;
      g.add(wb);

      var pl = V.plant(0.9);
      pl.position.set(r.cx + r.w / 2 - 1.1, 0, -r.d + 1.4);
      g.add(pl);

      /* 3 号会议室：环外媒体席 6 + 门口录音席 1 */
      if (r.media) {
        var mediaSeats = [];
        for (var m = 0; m < 6; m++) {
          mediaSeats.push({ x: r.cx - 2.6 + m * 1.04, z: -2.5 });
        }
        g.add(V.chairBatch(mediaSeats, { color: 'ink2' }));

        var recDesk = V.longTable(1.2, { d: 0.6, h: 0.74 });
        recDesk.position.set(r.cx - 5.2, 0, -1.5);
        g.add(recDesk);
        V.box(g, 0.26, 0.07, 0.18, V.mat('ink2', { rough: 0.45, metal: 0.3 }), r.cx - 5.2, 0.79, -1.5);
        V.box(g, 0.1, 0.01, 0.06, V.mat('mai', { rough: 0.5 }), r.cx - 5.15, 0.83, -1.46);
        var recChair = V.simpleChair('ink2');
        recChair.position.set(r.cx - 5.2, 0, -0.85);
        recChair.rotation.y = Math.PI;
        g.add(recChair);

        hotspots.push(V.hotspot(g, {
          x: r.cx - 0.5, y: 0.8, z: -2.4, w: 8.6, h: 1.5, d: 2.6, info: INFO_MEDIA
        }));

        var labMedia = V.makeLabel('媒体席 6 ＋ 录音 1', '环外加座 · 不占正式席位', { width: 2.9, info: INFO_MEDIA });
        labMedia.position.set(r.cx + 0.6, 1.95, -1.9);
        labels.add(labMedia);
      }

      /* 点击区 */
      hotspots.push(V.hotspot(g, {
        x: r.cx, y: 1.0, z: -r.d / 2, w: r.ringW + 2.6, h: 2.0, d: r.ringD + 2.6, info: r.info
      }));
      hotspots.push(V.hotspot(g, {
        x: r.cx, y: 2.4, z: -r.d + 0.55, w: 3.2, h: 1.7, d: 0.8, info: INFO_SCREEN
      }));
      hotspots.push(V.hotspot(g, {
        x: r.cx - r.w / 2 + 0.3, y: 0.7, z: -r.d / 2, w: 0.6, h: 1.4, d: 2.2, info: INFO_BOARD
      }));

      var lab = V.makeLabel(r.name, '60 座 · 口字形布局', { width: 3.2, info: r.info });
      lab.position.set(r.cx, 2.45, -r.d / 2);
      labels.add(lab);
    });

    /* ---------------- 走廊布置 ---------------- */
    var tea = V.teaTable(4.0);
    tea.position.set(4.0, 0, 6.4);
    g.add(tea);

    var sign1 = V.signStand({ top: 'M 层', lines: ['分论坛', '一 · 二 · 三'], size: 76, sub: '各 60 座 · 口字形' });
    sign1.position.set(-14, 0, 4.6);
    sign1.rotation.y = Math.PI;
    g.add(sign1);

    var sign2 = V.signStand({ top: '三层', lines: ['济南厅'], size: 88, sub: '主会场 · 扶梯上行', bg: V.colors.accentJ });
    sign2.position.set(9.2, 0, 4.6);
    sign2.rotation.y = Math.PI;
    g.add(sign2);

    var roll = V.rollup({ top: '当日议程', lines: ['分论坛', '第二轮'], sub: '19 日上午 08:55', bg: V.colors.white, fg: V.colors.ink });
    roll.position.set(-0.5, 0, 8.4);
    roll.rotation.y = Math.PI;
    g.add(roll);

    var a1 = V.floorArrow('分论坛', 2.6, 1.3);
    a1.position.set(-23, 0, 2.6);
    a1.rotation.y = Math.PI;
    g.add(a1);
    var a2 = V.floorArrow('分论坛', 2.6, 1.3);
    a2.position.set(-5, 0, 2.6);
    a2.rotation.y = Math.PI;
    g.add(a2);
    var a3 = V.floorArrow('分论坛', 2.6, 1.3);
    a3.position.set(16, 0, 2.6);
    a3.rotation.y = Math.PI;
    g.add(a3);

    var p1 = V.person({ color: 'fabricD', ry: -0.6 });
    p1.position.set(-13.2, 0, 6.0);
    g.add(p1);
    var p2 = V.person({ color: 'heqingD', ry: 0.9 });
    p2.position.set(8.6, 0, 6.8);
    g.add(p2);

    hotspots.push(V.hotspot(g, { x: 4.0, y: 0.8, z: 6.4, w: 4.6, h: 1.6, d: 1.2, info: INFO_TEA }));
    hotspots.push(V.hotspot(g, { x: -14, y: 1.2, z: 4.6, w: 1.2, h: 2.2, d: 0.6, info: INFO_SIGN }));

    var labTea = V.makeLabel('M 层茶歇', '不设造型台', { width: 2.4, info: INFO_TEA });
    labTea.position.set(4.0, 2.05, 6.4);
    labels.add(labTea);

    var labCorr = V.makeLabel('M 层导视', '分论坛 / 济南厅', { width: 2.6, info: INFO_SIGN });
    labCorr.position.set(-14, 2.75, 4.6);
    labels.add(labCorr);

    var summary = {
      title: 'M 层 · 分论坛',
      tag: '布置概览',
      cat: 'aux',
      rows: [
        ['场地', 'M 层（夹层）3 间会议室：198／198／412㎡'],
        ['格局', '全围式口字形，每间 60 座'],
        ['桌面', '白色台面 ＋ 深藏蓝落地桌裙'],
        ['标识', '2.4m × 1.2m 会标 ＋ 2.6m × 1.46m 投影幕'],
        ['加座', '3 号会议室环外媒体席 6 座、录音席 1 座'],
        ['走廊', '茶歇靠墙，中部留 ≥2.4m 通道']
      ],
      note: '三个分论坛按“主体—能力—机制”递进设置，同一时段并行，代表按论文归属入场；两轮之间交换场次，每人可听两场。'
    };

    var presets = [
      { name: '全景', pos: [-1.7, 27.5, 47], target: [-1.7, 0.8, -4.5] },
      { name: '分论坛一', pos: [-23, 9.2, 12.5], target: [-23, 0.8, -6.0] },
      { name: '分论坛二', pos: [-5, 9.2, 12.5], target: [-5, 0.8, -6.0] },
      { name: '分论坛三', pos: [16, 12.5, 13.5], target: [16, 0.8, -7.5] },
      { name: '走廊', pos: [0, 3.4, 9.4], target: [-2, 1.4, 1.5] }
    ];

    var tour = [
      {
        preset: 0,
        title: 'M 层：三间会议室并行',
        desc: '分论坛设在 M 层（夹层），三间会议室依次排开：198㎡、198㎡、412㎡，每间全围式口字形、60 座，同时开两轮。'
      },
      {
        preset: 1,
        title: '会议桌围成“口”字，主客同坐',
        desc: '白色台面配深藏蓝落地桌裙，四面环坐 60 人；发言不必上台，召集人开场重申设问，点评人现场回应。桌面只放桌牌、论文、水与话筒。'
      },
      {
        preset: 2,
        title: '同一套模板，三种议题',
        desc: '三间会议室共用同一套桌椅模板与物料规格，只换 2.4m × 1.2m 会标与幕布内容；布展一次成型，撤场也快。'
      },
      {
        preset: 3,
        title: '最大的三号会议室',
        desc: '412㎡ 会议室留给议题最“硬”的联农带农与收益分配机制，桌间回旋空间更大；环外加 6 个媒体席与 1 个门口录音席，不占正式席位。'
      },
      {
        preset: 4,
        title: '走廊：茶歇、导视与换场',
        desc: '茶歇台靠墙摆放，中部留出通行宽度；立牌指路“分论坛”与“济南厅”，跨层换场预留 10 分钟，扶梯口固定引导员。'
      }
    ];

    return {
      id: 'sub',
      title: '分会场 · M 层',
      sub: '3 间会议室 · 全围式口字形 · 各 60 座',
      scene: root,
      labels: labels,
      hotspots: hotspots,
      presets: presets,
      tour: tour,
      summary: summary
    };
  };
})();
