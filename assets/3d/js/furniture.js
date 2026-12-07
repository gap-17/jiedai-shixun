/* 通用构件：房间、舞台、家具、展位、标识、人物 */
(function () {
  'use strict';
  var V = window.Venue;

  /* ---------- 房间 ---------- */
  V.room = function (opt) {
    var g = new THREE.Group();
    var w = opt.w, d = opt.d, h = opt.h;
    var wallMat = V.mat(opt.wall || 'xuan', { rough: 0.95 });
    var floorMat = V.mat(opt.floor || 'xuan2', { rough: 0.92 });

    V.box(g, w, 0.24, d, floorMat, 0, -0.12, 0, { cast: false, receive: true });
    if (opt.carpet !== false) {
      var cp = V.plane(g, w - 1.4, d - 1.4, V.mat(opt.carpetColor || 'carpet', { rough: 1 }), 0, 0.008, 0, { rx: -Math.PI / 2 });
      cp.receiveShadow = true;
    }

    V.box(g, w, h, 0.22, wallMat, 0, h / 2, -d / 2, { cast: false });
    V.box(g, 0.22, h, d, wallMat, -w / 2, h / 2, 0, { cast: false });
    V.box(g, 0.22, h, d, wallMat, w / 2, h / 2, 0, { cast: false });

    /* 踢脚线 */
    var baseMat = V.mat('heqingD', { rough: 0.7 });
    V.box(g, w - 0.6, 0.1, 0.06, baseMat, 0, 0.05, -d / 2 + 0.14, { cast: false });
    V.box(g, 0.06, 0.1, d - 0.6, baseMat, -w / 2 + 0.14, 0.05, 0, { cast: false });
    V.box(g, 0.06, 0.1, d - 0.6, baseMat, w / 2 - 0.14, 0.05, 0, { cast: false });

    if (opt.trim) {
      var trimMat = V.mat('mai', { rough: 0.55, metal: 0.15 });
      V.box(g, w - 0.8, 0.025, 0.02, trimMat, 0, h * 0.66, -d / 2 + 0.13, { cast: false });
      V.box(g, 0.02, 0.025, d - 0.8, trimMat, -w / 2 + 0.13, h * 0.66, 0, { cast: false });
      V.box(g, 0.02, 0.025, d - 0.8, trimMat, w / 2 - 0.13, h * 0.66, 0, { cast: false });
    }

    /* 侧门（右侧墙开洞） */
    if (opt.door) {
      var door = opt.door;
      var side = door.side || 'right';
      var sx = side === 'right' ? w / 2 : -w / 2;
      var gap = door.w || 1.8;
      var dh = door.h || 2.2;
      var z0 = door.z - gap / 2, z1 = door.z + gap / 2;
      var seg1 = (z0 + d / 2), seg2 = (d / 2 - z1);
      if (seg1 > 0.01) V.box(g, 0.22, h, seg1, wallMat, sx, h / 2, -d / 2 + seg1 / 2, { cast: false });
      if (seg2 > 0.01) V.box(g, 0.22, h, seg2, wallMat, sx, h / 2, z1 + seg2 / 2, { cast: false });
      V.box(g, 0.22, h - dh, gap, wallMat, sx, dh + (h - dh) / 2, door.z, { cast: false });

      var frameMat = V.mat('woodD', { rough: 0.7 });
      V.box(g, 0.26, dh, 0.1, frameMat, sx, dh / 2, z0);
      V.box(g, 0.26, dh, 0.1, frameMat, sx, dh / 2, z1);
      V.box(g, 0.26, 0.1, gap, frameMat, sx, dh, door.z);

      var panelMat = V.mat('wood', { rough: 0.75 });
      var panel = V.box(g, 0.05, dh - 0.06, gap - 0.1, panelMat, sx - (side === 'right' ? 0.22 : -0.22), (dh - 0.06) / 2, z1 - (gap - 0.1) / 2, { ry: side === 'right' ? -1.15 : 1.15 });

      var exTex = V.signTexture({ w: 512, h: 160, bg: V.colors.ink, lines: ['安全出口'], size: 64, border: '#FFFFFF' });
      var exMat = new THREE.MeshBasicMaterial({ map: exTex, transparent: true, side: THREE.DoubleSide });
      var ex = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.31), exMat);
      ex.position.set(sx - (side === 'right' ? 0.15 : -0.15), dh + 0.3, door.z);
      ex.rotation.y = side === 'right' ? -Math.PI / 2 : Math.PI / 2;
      g.add(ex);
    }

    /* 入口门框（前侧开口，可开双扇门） */
    if (opt.portal) {
      var openW = opt.openW != null ? opt.openW : (opt.portalWidth || 8);
      var doorH = opt.doorH || 2.6;
      var halfW = openW / 2;
      var segW = w / 2 - halfW;
      if (segW > 0.02) {
        V.box(g, segW, h, 0.22, wallMat, -w / 2 + segW / 2, h / 2, d / 2, { cast: false });
        V.box(g, segW, h, 0.22, wallMat, w / 2 - segW / 2, h / 2, d / 2, { cast: false });
      }
      V.box(g, openW, h - doorH, 0.22, wallMat, 0, doorH + (h - doorH) / 2, d / 2, { cast: false });

      var frameMat = V.mat('heqing', { rough: 0.55 });
      V.box(g, 0.12, doorH, 0.3, frameMat, -halfW, doorH / 2, d / 2);
      V.box(g, 0.12, doorH, 0.3, frameMat, halfW, doorH / 2, d / 2);
      V.box(g, openW + 0.12, 0.12, 0.3, frameMat, 0, doorH, d / 2);

      /* 双扇玻璃门：向外开启，便于展示厅内 */
      if (opt.doors !== false && openW <= 4.6) {
        var leaf = halfW;
        [-1, 1].forEach(function (side) {
          var pivot = new THREE.Group();
          pivot.position.set(side * halfW, 0, d / 2 - 0.02);
          var dm = V.mat('glass', { rough: 0.25, metal: 0.08, transparent: true, opacity: 0.42 });
          var panel = V.box(pivot, leaf, doorH - 0.08, 0.05, dm, -side * leaf / 2, (doorH - 0.08) / 2, 0, { cast: false });
          V.box(pivot, 0.05, doorH - 0.08, 0.07, frameMat, -side * (leaf - 0.05), (doorH - 0.08) / 2, 0, { cast: false });
          V.box(pivot, leaf, 0.06, 0.07, frameMat, -side * leaf / 2, doorH - 0.06, 0, { cast: false });
          V.box(pivot, leaf, 0.06, 0.07, frameMat, -side * leaf / 2, 0.04, 0, { cast: false });
          pivot.rotation.y = side * 1.18;
          g.add(pivot);
        });
      }

      if (opt.portalSign) {
        var t = V.signTexture({
          w: 1024, h: 256, bg: V.colors.accentJ, fg: '#FFFFFF',
          top: '山东国际会展中心 · 国际会议中心', topColor: 'rgba(255,255,255,0.7)',
          lines: [opt.portalSign], size: 96, border: V.colors.accentQ
        });
        V.texturedPlane(g, t, 4.8, 1.2, 0, doorH + 0.85, d / 2 - 0.12, { ry: Math.PI });
        V.texturedPlane(g, t, 4.8, 1.2, 0, doorH + 0.85, d / 2 + 0.12, {});
      }
    }

    return g;
  };

  /* ---------- 舞台：16m × 4.5m × 0.45m，浅灰台面 + 深藏蓝台唇 ---------- */
  V.stage = function (opt) {
    opt = opt || {};
    var w = opt.w || 16, d = opt.d || 4.5, h = opt.h || 0.45;
    var g = new THREE.Group();
    /* 台体与台唇 */
    V.box(g, w, h - 0.04, d, V.mat('heqing', { rough: 0.72 }), 0, (h - 0.04) / 2, 0);
    V.box(g, w, 0.04, d, V.mat('stage', { rough: 0.95 }), 0, h - 0.02, 0);
    V.box(g, w, 0.05, 0.06, V.mat('accentJ', { rough: 0.6 }), 0, h - 0.01, d / 2 + 0.02);
    /* 台唇细线 */
    V.box(g, w, 0.018, 0.02, V.mat('mai', { rough: 0.5, metal: 0.15 }), 0, h * 0.55, d / 2 + 0.03, { cast: false });
    /* 台阶：中部两级 */
    V.box(g, 3.2, 0.15, 0.78, V.mat('stage', { rough: 0.95 }), 0, 0.075, d / 2 + 0.39);
    V.box(g, 3.2, 0.3, 0.38, V.mat('stage', { rough: 0.95 }), 0, 0.15, d / 2 + 0.19);
    V.box(g, 3.24, 0.02, 0.02, V.mat('mai', { rough: 0.5 }), 0, 0.3, d / 2 + 0.38, { cast: false });
    return g;
  };

  /* ---------- 背景板：8m × 4.0m，深藏蓝 + 6m × 3.375m LED 主屏 ---------- */
  V.backdrop = function (opt) {
    opt = opt || {};
    var w = opt.w || 8, h = opt.h || 4.0;
    var ledW = opt.ledW || 6, ledH = opt.ledH || 3.375, ledBottom = opt.ledBottom || 0.45;
    var g = new THREE.Group();
    var side = V.mat('heqing', { rough: 0.88 });
    var front = new THREE.MeshBasicMaterial({ map: V.backdropTexture() });
    var mats = [side, side, side, side, front, side];
    var mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.18), mats);
    mesh.position.y = h / 2;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    g.add(mesh);

    /* LED 主屏 */
    V.texturedPlane(g, V.ledTexture(), ledW, ledH, 0, ledBottom + ledH / 2, 0.096, { renderOrder: 2 });
    var fr = V.mat('ink', { rough: 0.55 });
    V.box(g, ledW + 0.12, 0.06, 0.1, fr, 0, ledBottom + ledH + 0.03, 0.09, { cast: false });
    V.box(g, ledW + 0.12, 0.06, 0.1, fr, 0, ledBottom - 0.03, 0.09, { cast: false });
    V.box(g, 0.06, ledH + 0.12, 0.1, fr, -ledW / 2 - 0.03, ledBottom + ledH / 2, 0.09, { cast: false });
    V.box(g, 0.06, ledH + 0.12, 0.1, fr, ledW / 2 + 0.03, ledBottom + ledH / 2, 0.09, { cast: false });

    V.box(g, w + 0.1, 0.05, 0.24, V.mat('accentQ', { rough: 0.5 }), 0, 0.025, 0);
    return g;
  };

  /* ---------- 主发言台：1.2m × 0.6m × 1.1m，深藏蓝 ---------- */
  V.lectern = function () {
    var g = new THREE.Group();
    var body = V.mat('heqing', { rough: 0.62 });
    V.box(g, 1.2, 0.98, 0.6, body, 0, 0.49, 0);
    V.box(g, 1.26, 0.1, 0.66, V.mat('heqingD', { rough: 0.55 }), 0, 1.03, 0.01, { rx: -0.06 });
    V.box(g, 1.2, 0.026, 0.03, V.mat('mai', { rough: 0.45, metal: 0.2 }), 0, 0.97, 0.305, { cast: false });
    /* 正面反白会徽 */
    V.texturedPlane(g, V.emblemTexture(V.colors.accentJ, '#FFFFFF', 512), 0.44, 0.44, 0, 0.58, 0.302, {});
    /* 麦克风与提词器 */
    V.cyl(g, 0.012, 0.012, 0.32, 8, V.mat('metal', { rough: 0.4, metal: 0.6 }), 0.28, 1.24, 0.1, { rz: 0.24 });
    V.sphere(g, 0.03, V.mat('ink', { rough: 0.6 }), 0.315, 1.39, 0.1, { seg: 10 });
    V.box(g, 0.34, 0.02, 0.24, V.mat('ink2', { rough: 0.4, metal: 0.2 }), -0.2, 1.085, 0.05, { rx: -0.12 });
    V.plane(g, 0.3, 0.18, V.basic('xuan', 0.86), -0.2, 1.095, 0.056, { rx: -0.12 });
    return g;
  };

  /* ---------- 专家汇报桌：4.2m × 0.7m × 0.75m，白面深蓝裙，万向轮 ---------- */
  V.expertTable = function (w) {
    var W = w || 4.2;
    var g = new THREE.Group();
    V.box(g, W - 0.04, 0.04, 0.7, V.mat('xuan', { rough: 0.9 }), 0, 0.73, 0);
    V.box(g, W - 0.08, 0.68, 0.6, V.mat('heqing', { rough: 0.8 }), 0, 0.34, 0);
    V.box(g, W - 0.02, 0.02, 0.02, V.mat('mai', { rough: 0.5, metal: 0.2 }), 0, 0.7, 0.36, { cast: false });
    /* 轮组 */
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        V.cyl(g, 0.05, 0.05, 0.045, 12, V.mat('ink2', { rough: 0.5, metal: 0.3 }), sx * (W / 2 - 0.24), 0.045, sz * 0.24, { rz: Math.PI / 2 });
      });
    });
    /* 桌面接口盒与话筒 */
    [-W * 0.26, W * 0.26].forEach(function (x) {
      V.box(g, 0.22, 0.015, 0.12, V.mat('ink2', { rough: 0.4, metal: 0.25 }), x, 0.755, -0.2);
    });
    [-W * 0.3, 0, W * 0.3].forEach(function (x) {
      V.cyl(g, 0.01, 0.01, 0.26, 8, V.mat('metal', { rough: 0.4, metal: 0.6 }), x, 0.86, -0.14, { rz: 0.18 });
      V.sphere(g, 0.026, V.mat('ink', { rough: 0.6 }), x + 0.025, 0.985, -0.14, { seg: 10 });
    });
    return g;
  };

  /* ---------- 单人沙发：1.1m × 0.9m，浅灰 ---------- */
  V.sofa = function (color) {
    var g = new THREE.Group();
    var fab = V.mat(color || 'fabric', { rough: 0.97 });
    V.box(g, 1.1, 0.3, 0.9, V.mat('fabricD', { rough: 0.98 }), 0, 0.17, 0);
    V.box(g, 0.96, 0.13, 0.72, fab, 0, 0.38, 0.03);
    V.box(g, 1.1, 0.56, 0.18, fab, 0, 0.6, 0.36);
    V.box(g, 0.12, 0.38, 0.9, fab, -0.49, 0.39, 0);
    V.box(g, 0.12, 0.38, 0.9, fab, 0.49, 0.39, 0);
    V.box(g, 1.1, 0.015, 0.015, V.mat('heqingL', { rough: 0.6 }), 0, 0.885, 0.44, { cast: false });
    [-1, 1].forEach(function (sx) {
      V.box(g, 0.05, 0.05, 0.05, V.mat('metal', { rough: 0.35, metal: 0.4 }), sx * 0.45, 0.025, -0.32, { cast: false });
      V.box(g, 0.05, 0.05, 0.05, V.mat('metal', { rough: 0.35, metal: 0.4 }), sx * 0.45, 0.025, 0.32, { cast: false });
    });
    /* 文件夹板 */
    V.box(g, 0.33, 0.018, 0.24, V.mat('heqing', { rough: 0.8 }), 0, 0.46, 0.02, { rx: 0.06 });
    V.box(g, 0.27, 0.004, 0.19, V.mat('xuan', { rough: 0.9 }), 0, 0.474, 0.02, { rx: 0.06 });
    return g;
  };

  /* ---------- 茶水几：0.4m × 0.4m，白色哑光；配茶杯/矿泉水/席卡 ---------- */
  V.sideTable = function (label) {
    var g = new THREE.Group();
    V.box(g, 0.4, 0.04, 0.4, V.mat('xuan', { rough: 0.55 }), 0, 0.55, 0);
    V.box(g, 0.36, 0.025, 0.36, V.mat('warm', { rough: 0.7 }), 0, 0.53, 0);
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        V.box(g, 0.028, 0.53, 0.028, V.mat('metal', { rough: 0.35, metal: 0.45 }), sx * 0.16, 0.265, sz * 0.16);
      });
    });
    V.cyl(g, 0.04, 0.034, 0.07, 16, V.mat('white', { rough: 0.35 }), -0.09, 0.605, 0.06);
    V.cyl(g, 0.028, 0.028, 0.19, 12, V.mat('glass', { rough: 0.2, metal: 0.05, transparent: true, opacity: 0.65 }), 0.1, 0.645, -0.04);
    V.cyl(g, 0.014, 0.014, 0.03, 10, V.mat('heqing', { rough: 0.6 }), 0.1, 0.755, -0.04);
    if (label) {
      var mat = new THREE.MeshBasicMaterial({ map: V.cardTexture(String(label)), side: THREE.DoubleSide });
      var card = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.11), mat);
      card.position.set(0, 0.64, 0.0);
      card.rotation.y = 0.14;
      g.add(card);
      V.box(g, 0.08, 0.012, 0.05, V.mat('heqing', { rough: 0.8 }), 0, 0.582, 0.0);
    }
    return g;
  };

  /* ---------- 扶手椅：浅灰软包，主持 / 专家 / 圆桌 ---------- */
  V.simpleChair = function (color) {
    var g = new THREE.Group();
    var fab = V.mat(color || 'fabric', { rough: 0.96 });
    var frame = V.mat('metal', { rough: 0.38, metal: 0.45 });
    V.box(g, 0.52, 0.09, 0.5, fab, 0, 0.46, 0);
    V.box(g, 0.52, 0.58, 0.1, fab, 0, 0.78, 0.22);
    V.box(g, 0.08, 0.05, 0.44, fab, -0.3, 0.64, 0.02);
    V.box(g, 0.08, 0.05, 0.44, fab, 0.3, 0.64, 0.02);
    V.box(g, 0.05, 0.22, 0.05, fab, -0.3, 0.53, 0.2);
    V.box(g, 0.05, 0.22, 0.05, fab, 0.3, 0.53, 0.2);
    [-1, 1].forEach(function (sx) {
      [-1, 1].forEach(function (sz) {
        V.box(g, 0.035, 0.42, 0.035, frame, sx * 0.21, 0.21, sz * 0.19);
      });
    });
    return g;
  };

  /* ---------- 批量座椅（InstancedMesh，一次绘制） ---------- */
  V.chairBatch = function (seats, opt) {
    opt = opt || {};
    var g = new THREE.Group();
    var n = seats.length;
    if (!n) return g;
    var fabric = V.mat(opt.color || 'fabric', { rough: 0.95 });
    var frame = V.mat('metal', { rough: 0.45, metal: 0.4 });
    var ims = [];
    function inst(geo, mat) {
      var im = new THREE.InstancedMesh(geo, mat, n);
      im.castShadow = true;
      im.receiveShadow = false;
      im.frustumCulled = false;
      g.add(im);
      ims.push(im);
      return im;
    }
    var seatIM = inst(new THREE.BoxGeometry(0.47, 0.1, 0.46), fabric);
    var backIM = inst(new THREE.BoxGeometry(0.47, 0.5, 0.09), fabric);
    var legA = inst(new THREE.BoxGeometry(0.04, 0.44, 0.04), frame);
    var legB = inst(new THREE.BoxGeometry(0.04, 0.44, 0.04), frame);
    var legC = inst(new THREE.BoxGeometry(0.04, 0.44, 0.04), frame);
    var legD = inst(new THREE.BoxGeometry(0.04, 0.44, 0.04), frame);

    var mtx = new THREE.Matrix4();
    var quat = new THREE.Quaternion();
    var yAxis = new THREE.Vector3(0, 1, 0);
    var one = new THREE.Vector3(1, 1, 1);
    var pos = new THREE.Vector3();

    function put(im, idx, ox, oy, oz, ry, x, z) {
      var c = Math.cos(ry), s = Math.sin(ry);
      pos.set(x + ox * c + oz * s, oy, z - ox * s + oz * c);
      quat.setFromAxisAngle(yAxis, ry);
      mtx.compose(pos, quat, one);
      im.setMatrixAt(idx, mtx);
    }

    for (var i = 0; i < n; i++) {
      var s = seats[i];
      var ry = s.ry || 0;
      put(seatIM, i, 0, 0.45, 0, ry, s.x, s.z);
      put(backIM, i, 0, 0.725, 0.205, ry, s.x, s.z);
      put(legA, i, -0.2, 0.22, -0.18, ry, s.x, s.z);
      put(legB, i, 0.2, 0.22, -0.18, ry, s.x, s.z);
      put(legC, i, -0.2, 0.22, 0.18, ry, s.x, s.z);
      put(legD, i, 0.2, 0.22, 0.18, ry, s.x, s.z);
    }
    for (var k = 0; k < ims.length; k++) ims[k].instanceMatrix.needsUpdate = true;
    return g;
  };

  /* ---------- 长条桌：纯白台面 + 深藏蓝落地桌裙 ---------- */
  V.longTable = function (w, opt) {
    opt = opt || {};
    var d = opt.d || 0.5;
    var h = opt.h || 0.75;
    var g = new THREE.Group();
    var skirt = V.mat(opt.skirt || 'heqing', { rough: 0.94 });
    var top = V.mat(opt.top || 'xuan', { rough: 0.9 });
    /* 桌裙垂至地面 */
    V.box(g, w - 0.03, h - 0.05, d - 0.07, skirt, 0, (h - 0.05) / 2, 0);
    /* 台面 */
    V.box(g, w + 0.02, 0.045, d + 0.03, top, 0, h - 0.022, 0);
    /* 中蓝细线 */
    V.box(g, w + 0.03, 0.015, 0.015, V.mat('mai', { rough: 0.5 }), 0, h - 0.05, d / 2 + 0.015, { cast: false });
    if (opt.runner) {
      V.box(g, w - 0.4, 0.006, 0.16, V.mat('maiL', { rough: 0.9 }), 0, h + 0.005, 0, { cast: false });
    }
    return g;
  };

  /* 桌面小物：资料 / 水瓶 / 席卡 / 桌牌 */
  V.tableItems = function (parent, w, z, count, opt) {
    opt = opt || {};
    var paperMat = V.mat('xuan2', { rough: 0.9 });
    var bottleMat = V.mat('glass', { rough: 0.2, metal: 0.05, transparent: true, opacity: 0.6 });
    var n = count || 2;
    var topY = opt.y || 0.78;
    for (var i = 0; i < n; i++) {
      var x = -w / 2 + (w / (n + 1)) * (i + 1);
      V.box(parent, 0.29, 0.012, 0.2, paperMat, x, topY, z);
      V.cyl(parent, 0.028, 0.028, 0.19, 10, bottleMat, x + 0.2, topY + 0.09, z - 0.03);
      if (opt.cards) {
        var mat = new THREE.MeshBasicMaterial({ map: V.cardTexture(opt.cards[i % opt.cards.length] || '代表'), side: THREE.DoubleSide });
        var card = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.1), mat);
        card.position.set(x, topY + 0.055, z - 0.02);
        card.rotation.y = 0.04;
        parent.add(card);
      }
      if (opt.backSigns) {
        var bt = V.cardTexture(opt.backSigns[i % opt.backSigns.length] || '代表');
        V.texturedPlane(parent, bt, 0.34, 0.17, x, topY - 0.12, z + 0.255, { scale: false });
      }
    }
  };

  /* ---------- 绿植（散尾葵） ---------- */
  V.plant = function (scale) {
    var g = new THREE.Group();
    var s = scale || 1;
    V.cyl(g, 0.27 * s, 0.21 * s, 0.42 * s, 20, V.mat('xuan3', { rough: 0.9 }), 0, 0.21 * s, 0);
    V.cyl(g, 0.25 * s, 0.25 * s, 0.03 * s, 20, V.mat('ink2', { rough: 0.95 }), 0, 0.42 * s, 0);
    var leafMat = V.mat('leaf', { rough: 0.9 });
    var leafMat2 = V.mat('leafD', { rough: 0.9 });
    for (var i = 0; i < 9; i++) {
      var a = (i / 9) * Math.PI * 2 + 0.3;
      var tilt = 0.55 + (i % 3) * 0.16;
      var leaf = V.sphere(g, 1, i % 2 ? leafMat : leafMat2, Math.cos(a) * 0.16 * s, 0.55 * s, Math.sin(a) * 0.16 * s, {
        sx: 0.1 * s, sy: 0.5 * s, sz: 0.055 * s
      });
      leaf.rotation.y = -a;
      leaf.rotation.z = Math.cos(a) * tilt;
      leaf.rotation.x = -Math.sin(a) * tilt;
      leaf.position.set(Math.cos(a) * 0.26 * s, (0.72 + (i % 3) * 0.12) * s, Math.sin(a) * 0.26 * s);
    }
    for (var j = 0; j < 5; j++) {
      var b = (j / 5) * Math.PI * 2 + 1.1;
      var st = V.cyl(g, 0.012 * s, 0.016 * s, 0.75 * s, 6, leafMat2, Math.cos(b) * 0.04 * s, 0.78 * s, Math.sin(b) * 0.04 * s);
      st.rotation.z = Math.cos(b) * 0.22;
      st.rotation.x = -Math.sin(b) * 0.22;
    }
    return g;
  };

  /* ---------- 签到台：纯白台面 + 深藏蓝台裙 + 三通道立牌 ---------- */
  V.counter = function (label, opt) {
    opt = opt || {};
    var g = new THREE.Group();
    V.box(g, 1.8, 0.72, 0.62, V.mat('xuan', { rough: 0.92 }), 0, 0.36, 0);
    V.box(g, 1.84, 0.035, 0.66, V.mat('xuan', { rough: 0.85 }), 0, 0.775, 0);
    V.box(g, 1.62, 0.5, 0.02, V.mat('heqing', { rough: 0.75 }), 0, 0.4, 0.32);
    V.box(g, 1.62, 0.018, 0.025, V.mat('mai', { rough: 0.5 }), 0, 0.65, 0.335, { cast: false });
    /* 台签 */
    var tex = V.signTexture({
      w: 512, h: 192, bg: V.colors.accentJ, fg: '#FFFFFF',
      lines: [label], size: 60, border: V.colors.accentQ
    });
    var mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    var sign = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.375), mat);
    sign.position.set(0, 1.02, 0.06);
    g.add(sign);
    V.box(g, 0.05, 0.24, 0.05, V.mat('metal', { rough: 0.4 }), -0.36, 0.89, 0.3);
    V.box(g, 0.05, 0.24, 0.05, V.mat('metal', { rough: 0.4 }), 0.36, 0.89, 0.3);

    /* 笔记本电脑 */
    V.box(g, 0.34, 0.02, 0.24, V.mat('ink2', { rough: 0.5, metal: 0.3 }), -0.42, 0.8, -0.04);
    V.box(g, 0.34, 0.23, 0.015, V.mat('ink2', { rough: 0.4, metal: 0.3 }), -0.42, 0.91, -0.16, { rx: -0.28 });
    V.plane(g, 0.31, 0.2, V.basic('xuan', 0.9), -0.42, 0.912, -0.149, { rx: -0.28 });
    /* 资料与名单架 */
    V.box(g, 0.3, 0.05, 0.22, V.mat('maiL', { rough: 0.9 }), 0.28, 0.83, 0.02, { ry: 0.08 });
    V.box(g, 0.26, 0.09, 0.19, V.mat('xuan', { rough: 0.9 }), 0.28, 0.85, 0.03, { ry: -0.05 });
    V.box(g, 0.02, 0.012, 0.16, V.mat('heqing', { rough: 0.6 }), 0.42, 0.81, 0.06, { ry: 0.5 });
    return g;
  };

  /* ---------- 茶歇台 ---------- */
  V.teaTable = function (len) {
    var L = len || 4;
    var g = new THREE.Group();
    V.box(g, L, 0.74, 0.8, V.mat('xuan', { rough: 0.95 }), 0, 0.37, 0);
    V.box(g, L + 0.04, 0.03, 0.84, V.mat('xuan', { rough: 0.85 }), 0, 0.755, 0);
    V.box(g, L - 0.4, 0.008, 0.18, V.mat('heqing', { rough: 0.9 }), 0, 0.773, 0, { cast: false });
    /* 托盘与杯具 */
    for (var i = 0; i < 3; i++) {
      var x = -L / 2 + 0.75 + i * (L - 1.5) / 2;
      V.cyl(g, 0.24, 0.24, 0.025, 24, V.mat('white', { rough: 0.4 }), x, 0.785, -0.02);
      for (var k = 0; k < 4; k++) {
        V.cyl(g, 0.036, 0.03, 0.07, 12, V.mat('white', { rough: 0.35 }), x - 0.13 + (k % 2) * 0.26, 0.83, -0.09 + Math.floor(k / 2) * 0.15);
      }
    }
    /* 保温壶 / 饮品 */
    V.cyl(g, 0.09, 0.09, 0.3, 16, V.mat('heqing', { rough: 0.5, metal: 0.2 }), L / 2 - 0.35, 0.92, 0.14);
    V.sphere(g, 0.085, V.mat('heqingD', { rough: 0.5 }), L / 2 - 0.35, 1.07, 0.14, { sy: 0.6 });
    V.box(g, 0.3, 0.06, 0.2, V.mat('maiL', { rough: 0.9 }), -L / 2 + 0.35, 0.8, 0.2);
    return g;
  };

  /* ---------- 标准展位 3m × 3m：深藏蓝框架 + 纯白展板 + 桌 1 椅 2 ---------- */
  V.booth = function (num, line2) {
    var g = new THREE.Group();
    var frameMat = V.mat('heqing', { rough: 0.66 });
    var panelMat = V.mat('xuan', { rough: 0.95 });
    /* 地毯 */
    V.box(g, 3, 0.02, 3, V.mat('xuan3', { rough: 1 }), 0, 0.012, 0, { cast: false });
    /* 立柱 */
    V.box(g, 0.07, 2.55, 0.07, frameMat, -1.46, 1.275, 1.46);
    V.box(g, 0.07, 2.55, 0.07, frameMat, 1.46, 1.275, 1.46);
    V.box(g, 0.07, 2.55, 0.07, frameMat, -1.46, 1.275, -1.46);
    V.box(g, 0.07, 2.55, 0.07, frameMat, 1.46, 1.275, -1.46);
    /* 门头 */
    var hTex = V.boothTexture(num, line2);
    var hMat = new THREE.MeshBasicMaterial({ map: hTex });
    var header = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.5, 0.14), [
      frameMat, frameMat, frameMat, frameMat, hMat, panelMat
    ]);
    header.position.set(0, 2.36, 1.42);
    header.castShadow = true;
    g.add(header);
    /* 背板 */
    V.box(g, 3.0, 2.1, 0.07, panelMat, 0, 1.13, -1.44);
    V.box(g, 3.0, 0.03, 0.1, V.mat('mai', { rough: 0.55 }), 0, 2.18, -1.44);
    /* 展板图片与说明条 */
    var tones = ['heqingPale', 'xuan2', 'maiL'];
    for (var i = 0; i < 3; i++) {
      V.box(g, 0.78, 0.56, 0.02, V.mat(tones[i % 3], { rough: 0.92 }), -0.92 + i * 0.92, 1.48, -1.39);
      V.box(g, 0.78, 0.12, 0.022, V.mat('xuan', { rough: 0.9 }), -0.92 + i * 0.92, 1.2, -1.385);
      V.box(g, 0.5, 0.02, 0.024, V.mat('heqingL', { rough: 0.8 }), -0.92 + i * 0.92, 1.2, -1.382, { cast: false });
    }
    /* 洽谈桌：纯白台面 + 深藏蓝桌裙 */
    V.box(g, 1.5, 0.7, 0.5, V.mat('heqing', { rough: 0.82 }), 0, 0.35, 0.95);
    V.box(g, 1.54, 0.03, 0.54, V.mat('xuan', { rough: 0.88 }), 0, 0.71, 0.95);
    V.box(g, 1.5, 0.018, 0.02, V.mat('mai', { rough: 0.5 }), 0, 0.675, 1.21, { cast: false });
    /* 两把工作人员椅：面向来客 */
    [-0.45, 0.45].forEach(function (x) {
      var ch = V.simpleChair('xuan3');
      ch.position.set(x, 0, 0.38);
      g.add(ch);
    });
    /* 宣传册 */
    V.box(g, 0.24, 0.08, 0.18, V.mat('maiL', { rough: 0.9 }), -0.42, 0.77, 0.95, { ry: 0.1 });
    V.box(g, 0.22, 0.04, 0.16, V.mat('heqing', { rough: 0.8 }), -0.4, 0.83, 0.95, { ry: -0.08 });
    V.box(g, 0.22, 0.03, 0.16, V.mat('xuan', { rough: 0.9 }), 0.34, 0.755, 0.98, { ry: 0.12 });
    /* 射灯 2 盏 */
    for (var k = 0; k < 2; k++) {
      V.cyl(g, 0.035, 0.035, 0.1, 10, V.mat('ink2', { rough: 0.4, metal: 0.5 }), -0.7 + k * 1.4, 2.1, 1.25, { rx: 0.7 });
      V.cyl(g, 0.05, 0.05, 0.012, 12, V.basic('xuan', 0.95), -0.7 + k * 1.4, 2.06, 1.3, { rx: 0.7 });
    }
    return g;
  };

  /* ---------- 非遗展台：2m × 1m，台高 0.75m，浅色台布 + 射灯 + 围挡 ---------- */
  V.heritage = function (num, item) {
    var g = new THREE.Group();
    V.box(g, 2.2, 0.1, 1.2, V.mat('xuan3', { rough: 0.9 }), 0, 0.05, 0);
    V.box(g, 2.0, 0.68, 1.0, V.mat('xuan', { rough: 0.93 }), 0, 0.41, 0);
    V.box(g, 2.04, 0.04, 1.04, V.mat('xuan2', { rough: 0.86 }), 0, 0.77, 0);
    V.box(g, 1.96, 0.012, 0.03, V.mat('mai', { rough: 0.5 }), 0, 0.735, 0.51, { cast: false });

    /* 背板小门头 */
    var t = V.signTexture({
      w: 512, h: 160, bg: V.colors.accentJ, fg: '#FFFFFF',
      top: item || '非遗活化', topColor: 'rgba(255,255,255,0.66)',
      lines: ['非遗展台 ' + num], size: 54, border: V.colors.accentQ
    });
    V.texturedPlane(g, t, 1.6, 0.5, 0, 1.24, -0.46, {});
    V.box(g, 1.64, 0.04, 0.06, V.mat('mai', { rough: 0.5 }), 0, 1.51, -0.46, { cast: false });
    V.box(g, 0.04, 1.5, 0.06, V.mat('metal', { rough: 0.4 }), -0.8, 0.75, -0.46);
    V.box(g, 0.04, 1.5, 0.06, V.mat('metal', { rough: 0.4 }), 0.8, 0.75, -0.46);

    /* 黑陶 / 柳编 / 鲁绣 */
    V.sphere(g, 0.2, V.mat('ink', { rough: 0.32, metal: 0.12 }), -0.52, 1.0, 0.05, { sy: 1.3 });
    V.cyl(g, 0.065, 0.085, 0.12, 14, V.mat('ink', { rough: 0.32 }), -0.52, 1.32, 0.05);
    V.cyl(g, 0.24, 0.27, 0.03, 20, V.mat('woodD', { rough: 0.85 }), 0.1, 0.81, 0.02);
    V.cyl(g, 0.2, 0.2, 0.1, 18, V.mat('maiL', { rough: 0.95 }), 0.1, 0.87, 0.02);
    V.box(g, 0.3, 0.15, 0.22, V.mat('lotus', { rough: 0.95 }), 0.55, 0.87, 0.02, { ry: 0.2 });
    V.box(g, 0.32, 0.015, 0.24, V.mat('carpet', { rough: 0.95 }), 0.55, 0.955, 0.02, { ry: 0.2 });

    /* 射灯 1 盏 */
    V.cyl(g, 0.02, 0.02, 1.55, 8, V.mat('metal', { rough: 0.4 }), 0.9, 0.78, -0.42);
    V.cyl(g, 0.05, 0.05, 0.12, 10, V.mat('ink2', { rough: 0.4, metal: 0.5 }), 0.9, 1.55, -0.32, { rx: 0.8 });
    V.cyl(g, 0.065, 0.065, 0.012, 12, V.basic('xuan', 0.95), 0.9, 1.51, -0.26, { rx: 0.8 });

    /* 易碎展品围挡 */
    [-0.9, 0.9].forEach(function (x) {
      V.cyl(g, 0.025, 0.03, 0.55, 10, V.mat('metal', { rough: 0.45, metal: 0.4 }), x, 0.305, 0.7);
      V.sphere(g, 0.035, V.mat('mai', { rough: 0.5 }), x, 0.585, 0.7, { seg: 10 });
    });
    V.box(g, 1.8, 0.015, 0.015, V.mat('heqingL', { rough: 0.7 }), 0, 0.47, 0.7, { cast: false });

    return g;
  };

  /* ---------- 白板 ---------- */
  V.whiteboard = function (w, h) {
    var W = w || 1.8, H = h || 1.05;
    var g = new THREE.Group();
    V.box(g, W, H, 0.04, V.mat('xuan', { rough: 0.55 }), 0, H / 2, 0);
    V.box(g, W + 0.05, 0.045, 0.06, V.mat('metal', { rough: 0.4, metal: 0.45 }), 0, H / 2 + 0.02, 0);
    V.box(g, W, 0.03, 0.05, V.mat('metal', { rough: 0.4, metal: 0.45 }), 0, H + 0.02, 0.01);
    V.box(g, W, 0.03, 0.05, V.mat('metal', { rough: 0.4, metal: 0.45 }), 0, 0.015, 0.01);
    V.box(g, W, 0.05, 0.14, V.mat('metal', { rough: 0.35, metal: 0.5 }), 0, 0.05, 0.06);
    return g;
  };

  /* ---------- 旗帜：旗杆 + 直立旗面 1.2m × 0.8m ---------- */
  V.flag = function (kind) {
    var g = new THREE.Group();
    V.cyl(g, 0.02, 0.025, 2.2, 12, V.mat('metal', { rough: 0.35, metal: 0.55 }), 0, 1.1, 0);
    V.cyl(g, 0.16, 0.18, 0.04, 20, V.mat('metal', { rough: 0.45, metal: 0.4 }), 0, 0.02, 0);
    var mat = new THREE.MeshBasicMaterial({ map: V.flagTexture(kind), side: THREE.DoubleSide });
    var panel = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.2), mat);
    panel.position.set(0.42, 1.52, 0);
    g.add(panel);
    V.cyl(g, 0.012, 0.012, 0.86, 8, V.mat('metal', { rough: 0.4 }), 0.42, 2.12, 0, { rz: Math.PI / 2 });
    return g;
  };

  /* ---------- 田字格互动装置 ---------- */
  V.gridInstallation = function () {
    var g = new THREE.Group();
    V.box(g, 3.2, 0.12, 3.2, V.mat('xuan3', { rough: 0.9 }), 0, 0.06, 0);
    V.box(g, 2.6, 0.04, 2.6, V.mat('carpet', { rough: 0.98 }), 0, 0.13, 0);
    var mat = V.mat('heqing', { rough: 0.55, emissive: 'accentJ', ei: 0.18 });
    var edge = V.mat('mai', { rough: 0.4, metal: 0.2 });
    /* 外框 */
    V.box(g, 2.5, 0.14, 0.14, mat, 0, 2.3, 0);
    V.box(g, 2.5, 0.14, 0.14, edge, 0, 1.1, 0);
    V.box(g, 0.14, 1.34, 0.14, mat, -1.18, 1.7, 0);
    V.box(g, 0.14, 1.34, 0.14, mat, 1.18, 1.7, 0);
    /* 一竖一横 */
    V.box(g, 0.12, 1.2, 0.12, edge, 0, 1.7, 0);
    V.box(g, 2.36, 0.12, 0.12, edge, 0, 1.7, 0);
    /* 右下格填实 */
    V.box(g, 1.1, 1.1, 0.13, mat, 0.59, 1.15, 0);
    V.box(g, 0.22, 0.22, 0.05, V.mat('xuan3', { rough: 0.8 }), 0.15, 1.59, 0.08, { rz: Math.PI / 4 });
    /* 横线右端上挑 */
    V.box(g, 0.5, 0.12, 0.12, edge, 1.4, 1.9, 0, { rz: 0.5 });
    /* 地台标识 */
    var t = V.signTexture({
      w: 512, h: 192, bg: V.colors.accentJ, fg: '#FFFFFF',
      lines: ['田字格'], size: 76, border: V.colors.accentQ
    });
    V.texturedPlane(g, t, 1.0, 0.375, 0, 0.42, 1.31, {});
    return g;
  };

  /* ---------- 合影区背景板 4m × 2.4m ---------- */
  V.photoWall = function () {
    var g = new THREE.Group();
    var mat = new THREE.MeshBasicMaterial({ map: V.photoTexture() });
    var panel = new THREE.Mesh(new THREE.BoxGeometry(4.0, 2.4, 0.14), [
      V.mat('heqing'), V.mat('heqing'), V.mat('heqing'), V.mat('heqing'), mat, V.mat('xuan')
    ]);
    panel.position.y = 1.2;
    panel.castShadow = true;
    g.add(panel);
    V.box(g, 4.1, 0.06, 0.3, V.mat('mai', { rough: 0.5 }), 0, 0.03, 0);
    return g;
  };

  /* ---------- 立式导视 / 易拉宝 ---------- */
  V.signStand = function (opt) {
    opt = opt || {};
    var g = new THREE.Group();
    var tex = V.signTexture({
      w: 512, h: 1024,
      bg: opt.bg || V.colors.ink,
      top: opt.top || 'M 层',
      lines: opt.lines || ['分论坛'],
      size: opt.size || 84,
      sub: opt.sub || '',
      arrow: opt.arrow !== false
    });
    var mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    var panel = new THREE.Mesh(new THREE.PlaneGeometry(0.78, 1.56), mat);
    panel.position.set(0, 1.25, 0);
    panel.castShadow = true;
    g.add(panel);
    V.cyl(g, 0.03, 0.03, 0.5, 10, V.mat('metal', { rough: 0.4, metal: 0.4 }), 0, 0.25, 0);
    V.cyl(g, 0.3, 0.34, 0.05, 24, V.mat('metal', { rough: 0.5, metal: 0.3 }), 0, 0.03, 0);
    return g;
  };

  V.rollup = function (opt) {
    opt = opt || {};
    var g = new THREE.Group();
    var tex = V.signTexture({
      w: 512, h: 1280,
      bg: opt.bg || V.colors.white,
      fg: opt.fg || V.colors.ink,
      border: V.colors.warm,
      top: opt.top || '',
      topColor: V.colors.warm,
      lines: opt.lines || ['成果展'],
      size: 76,
      sub: opt.sub || '',
      arrow: false
    });
    var mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.DoubleSide });
    var panel = new THREE.Mesh(new THREE.PlaneGeometry(0.82, 2.05), mat);
    panel.position.set(0, 1.12, 0);
    g.add(panel);
    V.box(g, 0.86, 0.05, 0.24, V.mat('metal', { rough: 0.5, metal: 0.3 }), 0, 0.06, 0);
    V.cyl(g, 0.02, 0.02, 2.0, 8, V.mat('metal', { rough: 0.4 }), 0, 1.15, -0.12, { rz: -0.06 });
    return g;
  };

  /* ---------- 地面动线箭头 ---------- */
  V.floorArrow = function (text, len, w) {
    var g = new THREE.Group();
    var tex = V.arrowTexture(text);
    var mat = new THREE.MeshBasicMaterial({
      map: tex, transparent: true, depthWrite: false, opacity: 0.9
    });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w || 1.5, len || 2.6), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.y = 0.025;
    m.renderOrder = 3;
    g.add(m);
    return g;
  };

  /* ---------- 简化人物（无面部，避免畸变） ---------- */
  V.person = function (opt) {
    opt = opt || {};
    var g = new THREE.Group();
    var coat = V.mat(opt.color || 'ink2', { rough: 0.95 });
    var dark = V.mat('heqingD', { rough: 0.95 });
    V.cyl(g, 0.17, 0.22, 0.92, 12, coat, 0, 0.46, 0);
    V.sphere(g, 0.115, V.mat('fabricD', { rough: 0.9 }), 0, 1.55, 0, { seg: 12 });
    V.cyl(g, 0.055, 0.07, 0.72, 8, dark, -0.09, 0.36, 0);
    V.cyl(g, 0.055, 0.07, 0.72, 8, dark, 0.09, 0.36, 0);
    V.cyl(g, 0.055, 0.06, 0.64, 8, coat, -0.26, 0.7, 0, { rz: 0.1 });
    V.cyl(g, 0.055, 0.06, 0.64, 8, coat, 0.26, 0.7, 0, { rz: -0.1 });
    if (opt.ry) g.rotation.y = opt.ry;
    return g;
  };

  /* ---------- 墙面门头字 ---------- */
  V.wallSign = function (opt) {
    var t = V.signTexture({
      w: opt.w || 1024,
      h: opt.h || 256,
      bg: opt.bg || V.colors.white,
      fg: opt.fg || V.colors.ink,
      lines: opt.lines || [],
      size: opt.size || 92,
      border: opt.border === false ? null : V.colors.warm,
      sub: opt.sub || ''
    });
    var mat = new THREE.MeshBasicMaterial({ map: t, side: opt.side || THREE.DoubleSide });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(opt.pw || 4.4, opt.ph || 1.1), mat);
    m.position.set(opt.x || 0, opt.y || 2.4, opt.z || 0);
    if (opt.ry) m.rotation.y = opt.ry;
    return m;
  };
})();