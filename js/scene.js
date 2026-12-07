/* ============================================================================
 * 接待实训 · 第一人称场景渲染器（Canvas 2D · 单点透视）
 *
 * 设计约束（见 04 视觉与界面规范 / 05 技术规格 §5）
 *   - 纯静态、零依赖、file:// 可跑；不用 ES 模块语法，不请求任何外部资源
 *     （脚本 / 图片 / 字体 / 音频 / 网络）。
 *   - 世界坐标：右手系，米制。相机站在 (cam.x, 0, cam.z)，视点高 1.62m，
 *     默认朝 -z 看；yaw > 0 表示向右转，范围 ±18°。
 *   - 投影：水平 FOV 60°，focal = (W/2) / tan(FOV/2)，再把 (xc,yc,zc) 投到屏幕。
 *   - 深度排序：所有面/线/文字/会徽/人物按「相机空间 z 的质心」由远到近绘制
 *     （画家算法），带 bias 的同平面元素（贴在背景板上的主屏、会徽）微调先后。
 *   - 性能：整帧静态内容画进离屏层（OffscreenCanvas 优先，否则隐藏 canvas），
 *     只有 setScene / look / focus / resize 才重绘；每帧只做 drawImage + 扫描线。
 *
 * 对外 API（全部挂在 window.Scene）
 *   init(canvasEl)            一次性初始化（含 devicePixelRatio）
 *   setScene(bgId, opts)      切场景 + 0.6s 淡入；opts = { npcs, title, subtitle, cam }
 *   look(deltaYaw)            偏航角增量（弧度），自动夹到 ±18°
 *   focus(target)             target = 姓名 | 序号 | {x,z,yaw} | null，高亮并微调视线
 *   start() / stop()          控制 requestAnimationFrame 循环
 *   tick(dt)                  手动推进一步（外部驱动时用）
 *   renderOnce()              不启动循环，只渲染一帧
 *   resize()                  DOM 尺寸变化后调用
 *   dispose()                 释放
 * ==========================================================================*/
(function (global) {
  'use strict';

  /* ======================= 1. 调色板（04 §1，唯一允许的色值） ======================= */

  var COLOR = {
    deep: '#12305C',   // 深藏蓝：背景、背景板、贵宾证件
    deep2: '#183159',  // 深藏蓝暗：面板底、遮罩
    mid: '#2E6BA8',    // 中蓝：辅助线、代表证件、可交互高亮
    white: '#FFFFFF',  // 纯白：卡片、反白会徽与文字
    gray: '#C3C9D1',   // 冷灰：分隔线、媒体与学生证件
    ink: '#141A22',    // 墨黑：正文、剪影
    shade: '#0C1A33'   // 极少量阴影（规格允许）
  };

  // 16 进制 → rgba()，所有透明度都从这 7 个基色派生，不新增色值
  function rgba(hex, a) {
    var n = parseInt(hex.slice(1), 16);
    return 'rgba(' + ((n >> 16) & 255) + ',' + ((n >> 8) & 255) + ',' + (n & 255) + ',' + a + ')';
  }
  function S(name) { return COLOR[name]; }                 // 实色
  function A(name, alpha) { return rgba(COLOR[name], alpha); } // 透明度变体

  // 三档证件色（04 §1，对应 深藏蓝 / 中蓝 / 冷灰）
  var BAND = { deep: S('deep'), mid: S('mid'), gray: S('gray') };

  var FONT_STACK = '"Source Han Sans SC","Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif';

  /* ======================= 2. 相机与投影常量 ======================= */

  var EYE_H = 1.62;                       // 视点高（米）
  var FOV_H = 60 * Math.PI / 180;         // 水平视场角
  var YAW_MAX = 18 * Math.PI / 180;       // 偏航角上限
  var NEAR = 0.12;                        // 近裁剪面（相机空间 z）
  var PAD = 6;                            // 离屏层出血像素（供走路晃动平移用）
  var FADE_MS = 600;                      // 场景淡入时长
  var MOVE_MS = 600;                      // 站位平移时长
  var LABEL_SAFE_Y = 0.66;                // 姓名牌最低允许位置（占画面高比例；以下是 DOM 台词框）

  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function ease(t) { return t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t; } // easeInOutQuad

  /* ======================= 3. 全局视图状态 ======================= */

  var view = {
    canvas: null, ctx: null,
    dpr: 1, W: 0, H: 0, focal: 0,
    bg: null, bgCtx: null,            // 离屏静态层
    dirty: true,                      // 需要重绘离屏层
    cam: { x: 0, z: 0, yaw: 0 },      // 当前相机
    camFrom: null, camTo: null, camT0: 0,   // 0.6s 站位平移
    sceneId: '', scene: null,
    npcs: [], focusName: null,
    fade: 0,                          // 1 = 全遮（深藏蓝），0 = 完全显示
    time: 0, running: false, raf: 0, lastTs: 0,
    reduceMotion: false,
    pending: null                     // init 之前调用 setScene 的缓存
  };

  var SCENE_CACHE = {};               // 场景几何只构建一次

  /* ======================= 4. 投影 ======================= */

  // 世界坐标 → 相机空间：xc 右、yc 上、zc 前（>0 在镜头前）
  function toCam(x, y, z) {
    var dx = x - view.cam.x, dy = y - EYE_H, dz = z - view.cam.z;
    var s = Math.sin(view.cam.yaw), c = Math.cos(view.cam.yaw);
    return { x: dx * c + dz * s, y: dy, z: dx * s - dz * c };
  }

  // 相机空间 → 屏幕像素
  function toScreen(cp) {
    return {
      x: view.W * 0.5 + view.focal * cp.x / cp.z,
      y: view.H * 0.5 - view.focal * cp.y / cp.z
    };
  }

  // 单平面（z >= NEAR）Sutherland–Hodgman 裁剪，保证贴着镜头的网格线不会爆掉
  function clipNear(pts) {
    var out = [], i, n = pts.length;
    for (i = 0; i < n; i++) {
      var a = pts[i], b = pts[(i + 1) % n];
      var ain = a.z >= NEAR, bin = b.z >= NEAR;
      if (ain) out.push(a);
      if (ain !== bin) {
        var t = (NEAR - a.z) / (b.z - a.z);
        out.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR });
      }
    }
    return out;
  }

  // 线段近平面裁剪
  function clipSeg(a, b) {
    if (a.z < NEAR && b.z < NEAR) return null;
    if (a.z >= NEAR && b.z >= NEAR) return [a, b];
    var t = (NEAR - a.z) / (b.z - a.z);
    var m = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: NEAR };
    return a.z < NEAR ? [m, b] : [a, m];
  }

  /* ======================= 5. 图元（几何无关的描述对象） ======================= */

  function poly(pts, fill, stroke, lw) {
    return { t: 'p', p: pts, f: fill || null, s: stroke || null, w: lw || 1, b: 0 };
  }
  function line3(a, b, color, lw) {
    return { t: 'l', a: a, b: b, f: color, w: lw || 1, b: 0 };
  }
  function text3(p, txt, hm, color, opt) {
    var o = opt || {};
    return { t: 't', p: p, txt: txt, hm: hm, f: color, align: o.align || 'center',
             weight: o.weight || 600, b: o.bias || 0 };
  }
  // 会徽：平面原点 + 单位右向量 + 单位上向量 + 边长（米）
  function emblem(o, ru, uu, sz, color, lwr) {
    return { t: 'e', o: o, ru: ru, uu: uu, sz: sz, f: color, lwr: lwr || 0.06, b: 0 };
  }
  function bias(it, v) { it.b = v; return it; }

  /* ======================= 6. 几何构造助手 ======================= */

  // 方盒：+z 面 / -z 面 / 顶面 / 左面 / 右面（底面默认省略，需要时传 bottom）
  function box(l, x0, x1, y0, y1, z0, z1, o) {
    o = o || {};
    var F = o.fill || A('gray', 0.45);
    var side = o.side || F;
    var st = o.stroke || null, lw = o.lw || 1;
    l.push(poly([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], o.front || F, st, lw));
    l.push(poly([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], o.back || side, st, lw));
    l.push(poly([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], o.top || F, st, lw));
    l.push(poly([[x0, y0, z1], [x0, y1, z1], [x0, y1, z0], [x0, y0, z0]], side, st, lw));
    l.push(poly([[x1, y0, z1], [x1, y1, z1], [x1, y1, z0], [x1, y0, z0]], side, st, lw));
    if (o.bottom) {
      l.push(poly([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], o.bottom, st, lw));
    }
    return l;
  }

  // 墙面（竖直平面，朝 +z）
  function wallZ(l, x0, x1, y0, y1, z, o) {
    o = o || {};
    l.push(poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], o.fill || S('white'), o.stroke || null, o.lw || 1));
    return l;
  }

  // 地面矩形
  function floorRect(l, x0, x1, z0, z1, fill) {
    l.push(poly([[x0, 0, z1], [x1, 0, z1], [x1, 0, z0], [x0, 0, z0]], fill));
    return l;
  }

  // 地面网格（近大远小由投影天然产生）
  function grid(l, x0, x1, z0, z1, step, color, lw) {
    var x, z, n;
    n = Math.round((x1 - x0) / step);
    for (var i = 0; i <= n; i++) {
      x = x0 + i * step;
      l.push(line3([x, 0, z1], [x, 0, z0], color, lw));
    }
    n = Math.round((z1 - z0) / step);
    for (var j = 0; j <= n; j++) {
      z = z0 + j * step;
      l.push(line3([x0, 0, z], [x1, 0, z], color, lw));
    }
    return l;
  }

  /* ---- 细节装饰（7.7 节）：只往静态图元表里追加，全部在 setScene 时画一次 ---- */

  // 地面浅色缝线：比 grid 更细的砖缝，用来把大块地面分块
  function floorSeams(l, x0, x1, z0, z1, stepX, stepZ, color, lw) {
    var i, n = Math.round((x1 - x0) / stepX);
    for (i = 1; i < n; i++) l.push(line3([x0 + i * stepX, 0.002, z1], [x0 + i * stepX, 0.002, z0], color, lw));
    n = Math.round((z1 - z0) / stepZ);
    for (i = 1; i < n; i++) l.push(line3([x0, 0.002, z0 + i * stepZ], [x1, 0.002, z0 + i * stepZ], color, lw));
    return l;
  }

  // 踢脚线 + 天花线：墙根一条深色带、墙顶一条浅色带（贴同一面墙，靠 1~2cm 内缩避 z-fighting）
  function skirting(l, x0, x1, z, h, base, crown) {
    l.push(bias(poly([[x0, 0, z], [x1, 0, z], [x1, base, z], [x0, base, z]], A('deep2', 0.85)), -0.004));
    l.push(bias(poly([[x0, h - crown, z], [x1, h - crown, z], [x1, h, z], [x0, h, z]], A('white', 0.35)), -0.004));
    return l;
  }

  // 灯带在地面的光斑：地面上的浅色梯形，越远越淡
  function lightPool(l, x, z0, z1, halfW0, halfW1, alpha) {
    l.push(bias(poly([[x - halfW0, 0.003, z0], [x + halfW0, 0.003, z0],
                      [x + halfW1, 0.003, z1], [x - halfW1, 0.003, z1]], A('white', alpha)), -0.006));
    return l;
  }

  // 玻璃反光斜纹：贴在同一玻璃面上的一组斜条，逐条从浅到深（模拟反射衰减）
  function glassStreak(l, cx, y0, y1, z, n, alpha) {
    for (var i = 0; i < n; i++) {
      var x0 = cx - 1.1 + i * 0.55;
      l.push(bias(poly([[x0, y0, z], [x0 + 0.16, y0, z], [x0 + 0.52, y1, z], [x0 + 0.36, y1, z]],
                       A('white', alpha * (1 - i / (n + 0.6)))), -0.008));
    }
    return l;
  }

  // 桌沿高光：台面靠前的一条细亮线
  function edgeHi(l, x0, x1, y, z) {
    l.push(line3([x0, y, z], [x1, y, z], A('white', 0.55), 1));
    return l;
  }

  // 远景层次：远处压暗的淡色剪影块（不参与焦点，只造纵深）
  function farSilhouette(l, x0, x1, y0, y1, z, alpha) {
    l.push(bias(poly([[x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z]], A('deep2', alpha)), 0.02));
    return l;
  }

  // 脚下投影：贴地椭圆近似（多边形 8 边），人物站位处一块淡淡的暗影
  function castShadow(l, x, z, rx, rz) {
    var p = [], i, a;
    for (i = 0; i < 8; i++) {
      a = i * Math.PI / 4;
      p.push([x + Math.cos(a) * rx, 0.004, z + Math.sin(a) * rz]);
    }
    l.push(bias(poly(p, A('ink', 0.16)), -0.008));
    return l;
  }

  // 材质的明暗分区：地面上一条横向的明暗过渡（灯光区 / 非灯光区）
  function floorZone(l, x0, x1, z0, z1, alpha) {
    l.push(bias(poly([[x0, 0.0025, z0], [x1, 0.0025, z0], [x1, 0.0025, z1], [x0, 0.0025, z1]],
                     A('white', alpha)), -0.005));
    return l;
  }

  // 地面标线（带宽度的贴地长条，比 line 更像「地贴」）
  function floorStrip(l, x, halfW, z0, z1, fill) {
    l.push(poly([[x - halfW, 0.004, z1], [x + halfW, 0.004, z1],
                 [x + halfW, 0.004, z0], [x - halfW, 0.004, z0]], fill));
    return l;
  }

  // 服务台：台体 + 台面 + 前沿细线
  function counter(l, cx, w, z0, z1, topH, o) {
    o = o || {};
    var x0 = cx - w / 2, x1 = cx + w / 2;
    box(l, x0, x1, 0, topH - 0.05, z0, z1, { fill: o.body || S('deep2'), side: o.side || A('deep2', 0.92) });
    box(l, x0 - 0.03, x1 + 0.03, topH - 0.05, topH, z0 - 0.03, z1 + 0.03,
        { fill: o.top || S('white'), side: o.top || S('white'), stroke: A('gray', 0.9) });
    l.push(line3([x0, topH - 0.05, z1 + 0.001], [x1, topH - 0.05, z1 + 0.001], o.edge || A('white', 0.5), 1));
    return l;
  }

  // 台签（立在前台面上的小牌子）
  function tentCard(l, cx, y, z, w, h, bandColor) {
    box(l, cx - w / 2, cx + w / 2, y, y + h, z - 0.02, z, { fill: bandColor, side: A('deep', 0.35) });
    l.push(line3([cx - w / 2 + 0.02, y + h - 0.035, z + 0.001],
                 [cx + w / 2 - 0.02, y + h - 0.035, z + 0.001], A('white', 0.85), 2));
    return l;
  }

  // 贵宾沙发（从后方看：靠背 + 扶手 + 座面）
  function sofa(l, cx, z, w) {
    var x0 = cx - w / 2, x1 = cx + w / 2;
    var seatH = 0.44, backH = 0.88, armW = 0.14;
    // 靠背正面（朝舞台，-z）
    l.push(poly([[x0, seatH, z - 0.42], [x1, seatH, z - 0.42], [x1, backH, z - 0.42], [x0, backH, z - 0.42]],
                A('deep2', 0.95)));
    // 靠背顶面
    l.push(poly([[x0, backH, z - 0.42], [x1, backH, z - 0.42], [x1, backH, z - 0.16], [x0, backH, z - 0.16]],
                A('deep2', 0.78)));
    // 靠背背面（朝观众席，+z，正对相机）
    l.push(poly([[x0, 0.10, z - 0.16], [x1, 0.10, z - 0.16], [x1, backH, z - 0.16], [x0, backH, z - 0.16]],
                A('deep', 0.92), A('deep2', 0.8), 1));
    // 座面
    l.push(poly([[x0, seatH, z - 0.16], [x1, seatH, z - 0.16], [x1, seatH, z + 0.30], [x0, seatH, z + 0.30]],
                A('deep2', 0.72)));
    // 座面前沿
    l.push(poly([[x0, 0, z + 0.30], [x1, 0, z + 0.30], [x1, seatH, z + 0.30], [x0, seatH, z + 0.30]],
                A('deep2', 0.95)));
    // 左右扶手
    l.push(poly([[x0, seatH, z + 0.30], [x0 + armW, seatH, z + 0.30], [x0 + armW, backH - 0.16, z - 0.16],
                 [x0, backH - 0.16, z - 0.16]], A('deep', 0.85)));
    l.push(poly([[x1 - armW, seatH, z + 0.30], [x1, seatH, z + 0.30], [x1, backH - 0.16, z - 0.16],
                 [x1 - armW, backH - 0.16, z - 0.16]], A('deep', 0.85)));
    return l;
  }

  // 长条会议桌（学者席 / 专家汇报桌）
  function longTable(l, cx, z, w, d, topH) {
    var x0 = cx - w / 2, x1 = cx + w / 2, z0 = z - d / 2, z1 = z + d / 2;
    l.push(poly([[x0, topH, z1], [x1, topH, z1], [x1, topH, z0], [x0, topH, z0]], A('gray', 0.95)));
    l.push(poly([[x0, 0.0, z1], [x1, 0.0, z1], [x1, topH, z1], [x0, topH, z1]], A('deep2', 0.9)));
    l.push(poly([[x0, 0.0, z1], [x0 + 0.05, 0.0, z1], [x0 + 0.05, topH, z1], [x0, topH, z1]], A('gray', 0.6)));
    l.push(poly([[x0, topH - 0.02, z1 + 0.001], [x1, topH - 0.02, z1 + 0.001],
                 [x1, topH - 0.02, z0], [x0, topH - 0.02, z0]], null, A('white', 0.25), 1));
    return l;
  }

  // 一排椅背（听众席按排合并，控制图元数量）
  function chairBand(l, x0, x1, z, backH) {
    var d = 0.24;
    l.push(poly([[x0, 0, z + d], [x1, 0, z + d], [x1, backH, z + d], [x0, backH, z + d]], A('deep2', 0.9)));
    l.push(poly([[x0, backH, z + d], [x1, backH, z + d], [x1, backH, z - d], [x0, backH, z - d]], A('gray', 0.45)));
    l.push(line3([x0, backH + 0.004, z + d], [x1, backH + 0.004, z + d], A('white', 0.22), 1));
    return l;
  }

  // 侧幕：宽窄交替的竖条，用透明度差代替渐变表现褶皱（禁止渐变）
  function curtain(l, x0, x1, z, yTop, dir) {
    var n = Math.max(4, Math.round(Math.abs(x1 - x0) / 0.34));
    var step = (x1 - x0) / n;
    for (var i = 0; i < n; i++) {
      var a = x0 + i * step, b = a + step;
      var zz = (i % 2 === 0) ? z : z + 0.07 * dir;
      l.push(poly([[a, 0, zz], [b, 0, zz], [b, yTop, zz], [a, yTop, zz]],
                  A('shade', i % 2 === 0 ? 0.86 : 0.62)));
    }
    return l;
  }

  /* ======================= 7. 六个场景的几何 ======================= */

  /* 7.1 station —— 济南西站西出口：雨棚、接站牌、班车、站房 */
  function buildStation() {
    var l = [];
    floorRect(l, -24, 24, -26, 8, A('gray', 0.42));
    grid(l, -16, 16, -16, 6, 2, A('ink', 0.06), 1);
    // 细节：广场砖缝 + 雨天地面反光 + 远处街景剪影 + 站位脚下阴影
    floorSeams(l, -16, 16, -16, 6, 1, 1, A('ink', 0.05), 1);
    floorZone(l, -16, 16, -13, 5, 0.05);
    lightPool(l, 0, -1.2, -7.0, 1.5, 5.6, 0.07);
    farSilhouette(l, -15, -9, 0.6, 3.2, -20.5, 0.35);
    farSilhouette(l, 8.5, 15, 0.9, 4.0, -21.5, 0.30);
    farSilhouette(l, -3.4, 3.4, 1.6, 3.6, -22.0, 0.22);
    castShadow(l, 0, -4.2, 0.34, 0.16);

    // 站房立面（远处）：冷灰墙体 + 深蓝基座 + 玻璃门带
    wallZ(l, -16, 16, 0, 6.4, -13.0, { fill: A('gray', 0.5) });
    box(l, -16, 16, 0, 1.25, -13.0, -12.7, { fill: A('deep', 0.92) });
    for (var i = 0; i < 7; i++) {
      var gx = -8 + i * 2.4;
      l.push(poly([[gx, 1.35, -12.99], [gx + 1.9, 1.35, -12.99], [gx + 1.9, 3.7, -12.99], [gx, 3.7, -12.99]],
                  A('deep2', 0.55), A('gray', 0.7), 1));
    }
    l.push(line3([-16, 3.95, -12.98], [16, 3.95, -12.98], A('deep', 0.6), 3));
    // 细节：玻璃门带的反光斜纹（贴同一 z 面，逐条衰减），把整排玻璃读成有反射的面
    glassStreak(l, 0, 1.40, 3.65, -12.985, 6, 0.10);

    // 雨棚：檐板 + 前沿细线 + 四根立柱（底面朝下，必须画）
    box(l, -4.6, 4.6, 3.02, 3.16, -9.2, -1.1,
        { fill: A('deep', 0.96), top: A('deep', 0.86), side: A('deep', 0.9), bottom: A('deep2', 0.96) });
    l.push(line3([-4.6, 3.0, -1.1], [4.6, 3.0, -1.1], A('mid', 0.85), 2));
    l.push(line3([-4.6, 3.0, -9.2], [-4.6, 3.0, -1.1], A('mid', 0.45), 1));
    box(l, -4.3, -4.08, 0, 3.02, -1.6, -1.38, { fill: A('deep', 0.94), side: A('deep2', 0.94) });
    box(l, 4.08, 4.3, 0, 3.02, -1.6, -1.38, { fill: A('deep', 0.94), side: A('deep2', 0.94) });
    box(l, -4.3, -4.08, 0, 3.02, -8.4, -8.18, { fill: A('deep', 0.9), side: A('deep2', 0.9) });
    box(l, 4.08, 4.3, 0, 3.02, -8.4, -8.18, { fill: A('deep', 0.9), side: A('deep2', 0.9) });

    // 深藏蓝接站牌：立杆 + 牌面 + 反白会徽 + 文字
    var px = -1.45, pz = -2.75;
    box(l, px - 0.035, px + 0.035, 0, 1.30, pz - 0.03, pz + 0.03, { fill: A('ink', 0.85) });
    box(l, px - 0.62, px + 0.62, 0, 0.06, pz - 0.16, pz + 0.16, { fill: A('ink', 0.7) });
    l.push(bias(poly([[px - 0.62, 1.28, pz + 0.01], [px + 0.62, 1.28, pz + 0.01],
                      [px + 0.62, 2.14, pz + 0.01], [px - 0.62, 2.14, pz + 0.01]],
                     S('deep'), A('white', 0.75), 1), -0.01));
    l.push(bias(emblem([px - 0.55, 1.42, pz + 0.02], [1, 0, 0], [0, 1, 0], 0.34, S('white'), 0.06), -0.02));
    l.push(bias(text3([px - 0.12, 1.66, pz + 0.02], '接 待 组', 0.155, A('white', 0.95),
                      { align: 'left', weight: 600 }), -0.02));
    l.push(bias(text3([px - 0.12, 1.44, pz + 0.02], '西出口', 0.10, A('gray', 0.9),
                      { align: 'left', weight: 400 }), -0.02));

    // 接送班车（右后方）：车身 + 窗带 + 车轮 + 门缝
    var bz0 = -11.2, bz1 = -8.1;
    box(l, 2.2, 9.8, 0.62, 3.15, bz0, bz1, { fill: A('deep', 0.95), side: A('deep', 0.88), top: A('deep2', 0.9) });
    l.push(poly([[2.5, 1.78, bz1 + 0.01], [9.5, 1.78, bz1 + 0.01], [9.5, 2.78, bz1 + 0.01], [2.5, 2.78, bz1 + 0.01]],
                A('shade', 0.9), A('white', 0.35), 1));
    box(l, 2.0, 2.25, 0, 0.68, bz0 + 1.2, bz1 - 1.2, { fill: A('ink', 0.9) });
    box(l, 8.55, 8.8, 0, 0.68, bz0 + 1.2, bz1 - 1.2, { fill: A('ink', 0.9) });
    l.push(line3([6.4, 0.62, bz1 + 0.01], [6.4, 3.15, bz1 + 0.01], A('gray', 0.55), 1));
    l.push(bias(text3([3.3, 1.35, bz1 + 0.02], '接送班车', 0.30, A('white', 0.9),
                      { align: 'left', weight: 500 }), -0.01));

    return {
      cam: { x: 0, z: 0, yaw: 0 }, npcZ: -4.2, prims: l,
      rain: true, scan: null
    };
  }

  /* 7.2 lobby —— 会议中心一层大堂：报到处工位、导视立牌、玻璃门 */
  function buildLobby() {
    var l = [];
    floorRect(l, -14, 14, -13, 8, S('white'));
    grid(l, -10, 10, -12, 6, 1.5, A('gray', 0.55), 1);
    // 细节：大理石分块缝 + 灯带光斑 + 后墙踢脚线/天花线 + 站位脚下阴影
    floorSeams(l, -10, 10, -12, 6, 1.5, 1.5, A('gray', 0.45), 1);
    floorZone(l, -10, 10, -6, 4, 0.04);
    for (var dq = 0; dq < 3; dq++) lightPool(l, 0, -2 - dq * 3.2 - 0.9, -2 - dq * 3.2 + 0.9, 1.1, 1.6, 0.10);
    skirting(l, -14, 14, -13.0, 4.6, 0.12, 0.10);
    castShadow(l, 0, -3.9, 0.34, 0.16);
    for (var i = -2; i <= 2; i++) {
      l.push(line3([i * 6, 0.004, 6], [i * 6, 0.004, -12], A('mid', 0.22), 2));
    }

    // 顶棚 + 三条灯带
    l.push(poly([[-14, 4.6, 8], [14, 4.6, 8], [14, 4.6, -13], [-14, 4.6, -13]], A('gray', 0.30)));
    for (var k = 0; k < 3; k++) {
      var z = -2 - k * 3.2;
      l.push(poly([[-5.2, 4.58, z + 0.16], [5.2, 4.58, z + 0.16], [5.2, 4.58, z - 0.16], [-5.2, 4.58, z - 0.16]],
                  S('white'), A('gray', 0.9), 1));
    }

    // 后墙 + 玻璃门 + 门头上方会徽标牌
    wallZ(l, -14, 14, 0, 4.6, -13.0, { fill: A('gray', 0.22) });
    box(l, -3.0, 3.0, 0, 3.0, -13.0, -12.85, { fill: A('deep2', 0.9) });
    l.push(line3([0, 0, -12.84], [0, 3.0, -12.84], A('mid', 0.8), 2));
    l.push(line3([-3.0, 2.2, -12.84], [3.0, 2.2, -12.84], A('gray', 0.7), 1));
    box(l, -2.4, 2.4, 3.18, 4.1, -13.0, -12.9, { fill: S('deep') });
    l.push(bias(emblem([-2.15, 3.30, -12.89], [1, 0, 0], [0, 1, 0], 0.62, S('white')), -0.01));
    l.push(bias(text3([0.55, 3.66, -12.89], '会 议 中 心', 0.34, S('white'), { align: 'left' }), -0.01));

    // 报到处工位（左前）：台体 + 台面 + 显示器 + 台签
    counter(l, -3.1, 3.4, -6.2, -5.4, 1.05, { body: S('deep') });
    box(l, -3.9, -3.2, 1.05, 1.52, -6.05, -5.75, { fill: A('ink', 0.9) });
    l.push(poly([[-3.86, 1.12, -5.74], [-3.24, 1.12, -5.74], [-3.24, 1.44, -5.74], [-3.86, 1.44, -5.74]],
                A('mid', 0.55), A('gray', 0.8), 1));
    tentCard(l, -2.2, 1.05, -5.62, 0.26, 0.17, S('mid'));
    // 台体正面的反白「报 到 处」字样：大堂里唯一的字形识别点
    l.push(bias(text3([-0.4, 0.62, -5.38], '报 到 处', 0.22, S('white'), { weight: 600 }), -0.02));
    box(l, -4.7, -4.1, 1.05, 1.9, -6.15, -5.9, { fill: A('gray', 0.55), side: A('gray', 0.4) });

    // 导视立牌（右侧）：深蓝立柱牌 + 白色信息条 + 中蓝箭头
    var tx = 4.4, tz = -7.2;
    box(l, tx - 0.55, tx + 0.55, 0, 2.35, tz - 0.06, tz + 0.06, { fill: S('deep') });
    box(l, tx - 0.62, tx + 0.62, 0, 0.07, tz - 0.18, tz + 0.18, { fill: A('ink', 0.7) });
    l.push(bias(poly([[tx - 0.42, 1.62, tz + 0.07], [tx + 0.26, 1.62, tz + 0.07],
                      [tx + 0.26, 1.70, tz + 0.07], [tx - 0.42, 1.70, tz + 0.07]], S('white')), -0.01));
    l.push(bias(poly([[tx - 0.42, 1.40, tz + 0.07], [tx + 0.06, 1.40, tz + 0.07],
                      [tx + 0.06, 1.48, tz + 0.07], [tx - 0.42, 1.48, tz + 0.07]], A('white', 0.7)), -0.01));
    l.push(bias(poly([[tx - 0.42, 0.92, tz + 0.07], [tx + 0.30, 0.92, tz + 0.07],
                      [tx + 0.30, 1.00, tz + 0.07], [tx - 0.42, 1.00, tz + 0.07]], S('mid')), -0.01));
    l.push(bias(emblem([tx - 0.28, 1.92, tz + 0.07], [1, 0, 0], [0, 1, 0], 0.44, S('white')), -0.01));

    // 两根方柱
    box(l, -8.2, -7.55, 0, 4.6, -8.3, -7.65, { fill: A('white', 1), side: A('gray', 0.9), stroke: A('gray', 0.8) });
    box(l, 7.55, 8.2, 0, 4.6, -8.3, -7.65, { fill: A('white', 1), side: A('gray', 0.9), stroke: A('gray', 0.8) });

    return { cam: { x: 0, z: 0.4, yaw: 0 }, npcZ: -3.9, prims: l, rain: false, scan: null };
  }

  /* 7.3 foyer —— 济南厅前厅：三条签到通道 + 一米线 + 地贴引导线 */
  function buildFoyer() {
    var l = [];
    floorRect(l, -9, 9, -10, 6, S('white'));
    grid(l, -8, 8, -9, 5, 1, A('gray', 0.22), 1);
    // 细节：地砖缝 + 灯带光斑 + 门侧踢脚线/天花线 + 三处站位脚下阴影
    floorSeams(l, -8, 8, -9, 5, 1, 1, A('gray', 0.20), 1);
    for (var dq = 0; dq < 2; dq++) lightPool(l, 0, -1.6 - dq * 3.0 - 0.8, -1.6 - dq * 3.0 + 0.8, 1.2, 1.7, 0.09);
    skirting(l, -9, 9, -10.0, 4.6, 0.12, 0.10);
    castShadow(l, -2.9, -4.6, 0.34, 0.16);
    castShadow(l, 0, -4.6, 0.34, 0.16);
    castShadow(l, 2.9, -4.6, 0.34, 0.16);

    // 地贴引导线：三条中蓝，从站位铺到各自通道
    var lanes = [
      { x: -2.9, band: S('deep'), name: '嘉宾' },
      { x: 0, band: S('mid'), name: '代表' },
      { x: 2.9, band: S('gray'), name: '媒体' }
    ];
    for (var i = 0; i < lanes.length; i++) {
      floorStrip(l, lanes[i].x, 0.045, 0.4, -4.4, A('mid', 0.85));
      l.push(poly([[lanes[i].x - 0.16, 0.006, -4.4], [lanes[i].x + 0.16, 0.006, -4.4],
                   [lanes[i].x, 0.006, -4.75]], A('mid', 0.85)));
    }
    // 一米线（虚线横带）
    for (var d = -4.4; d <= 4.4; d += 0.55) {
      l.push(poly([[d, 0.005, -3.62], [d + 0.26, 0.005, -3.62],
                   [d + 0.26, 0.005, -3.70], [d, 0.005, -3.70]], A('mid', 0.7)));
    }

    // 后墙 + 门洞 + 门头会徽（厅名）
    wallZ(l, -9, 9, 0, 4.6, -9.6, { fill: A('gray', 0.20) });
    for (var m = 0; m < lanes.length; m++) {
      box(l, lanes[m].x - 1.1, lanes[m].x + 1.1, 0, 3.0, -9.6, -9.45, { fill: A('deep2', 0.85) });
    }
    box(l, -4.4, 4.4, 3.35, 4.35, -9.6, -9.48, { fill: S('deep') });
    l.push(bias(emblem([-4.05, 3.55, -9.47], [1, 0, 0], [0, 1, 0], 0.62, S('white')), -0.01));
    l.push(bias(text3([-2.55, 3.86, -9.47], '济 南 厅 · 签 到 处', 0.32, S('white'), { align: 'left' }), -0.01));

    // 三条签到通道：台体 + 台面 + 台签 + 头顶吊牌
    for (var n = 0; n < lanes.length; n++) {
      var ln = lanes[n];
      counter(l, ln.x, 1.9, -6.9, -6.1, 1.05, { body: S('deep2') });
      tentCard(l, ln.x, 1.05, -6.28, 0.34, 0.22, ln.band);
      // 吊牌：两根吊杆 + 牌面
      box(l, ln.x - 0.9, ln.x + 0.9, 2.35, 2.72, -7.35, -7.28, { fill: ln.band });
      l.push(line3([ln.x - 0.6, 2.72, -7.31], [ln.x - 0.6, 4.6, -7.31], A('gray', 0.7), 1));
      l.push(line3([ln.x + 0.6, 2.72, -7.31], [ln.x + 0.6, 4.6, -7.31], A('gray', 0.7), 1));
      l.push(bias(text3([ln.x, 2.56, -7.27], ln.name + '通道', 0.20,
                        n === 2 ? A('ink', 0.85) : S('white'), { weight: 600 }), -0.02));
    }

    // 顶棚 + 两条灯带 + 侧墙
    l.push(poly([[-9, 4.6, 6], [9, 4.6, 6], [9, 4.6, -9.6], [-9, 4.6, -9.6]], A('gray', 0.26)));
    for (var q = 0; q < 2; q++) {
      var cz = -1.6 - q * 3.0;
      l.push(poly([[-4.0, 4.58, cz + 0.14], [4.0, 4.58, cz + 0.14], [4.0, 4.58, cz - 0.14], [-4.0, 4.58, cz - 0.14]],
                  S('white'), A('gray', 0.85), 1));
    }

    return { cam: { x: 0, z: 0.4, yaw: 0 }, npcZ: -4.6, prims: l, rain: false, scan: null };
  }

  /* 7.4 hall —— 济南厅内：背景板 + 主屏 + 发言台 + 专家汇报桌 + 九沙发 + 学者席 + 听众席 */
  function buildHall() {
    var l = [];
    floorRect(l, -16, 16, -12, 13, A('gray', 0.40));
    grid(l, -14, 14, -11, 12, 2, A('ink', 0.05), 1);
    // 细节：地毯分块缝 + 舞台灯在地面的光斑 + 两侧走道边缘高光
    floorSeams(l, -14, 14, -11, 12, 2, 2, A('ink', 0.04), 1);
    floorZone(l, -8, 8, -5.75, 6, 0.05);
    lightPool(l, 0, -5.7, -1.0, 3.0, 5.0, 0.10);
    edgeHi(l, -8.3, 8.3, 0.005, -5.9);

    // 双侧主通道（浅色走道，位置与 3D 参考一致：±9 附近，宽约 1.8m）
    floorStrip(l, -9.2, 0.9, 12, -6.0, A('white', 0.5));
    floorStrip(l, 9.2, 0.9, 12, -6.0, A('white', 0.5));
    l.push(line3([-8.3, 0.004, 12], [-8.3, 0.004, -6.0], A('mid', 0.35), 2));
    l.push(line3([8.3, 0.004, 12], [8.3, 0.004, -6.0], A('mid', 0.35), 2));

    // 舞台（16 × 4.5，高 0.45）+ 台口白线
    box(l, -8, 8, 0, 0.45, -9.9, -5.75, { fill: A('deep2', 0.92), top: A('shade', 0.55), side: A('deep', 0.9) });
    l.push(line3([-8, 0.46, -5.75], [8, 0.46, -5.75], A('white', 0.5), 2));
    // 台口上方横梁 + 两侧侧幕，把背景板框住
    box(l, -8.6, 8.6, 4.55, 5.35, -10.2, -9.5, { fill: A('deep', 0.95) });
    box(l, -8.3, -7.5, 0, 4.55, -9.6, -9.35, { fill: A('shade', 0.9) });
    box(l, 7.5, 8.3, 0, 4.55, -9.6, -9.35, { fill: A('shade', 0.9) });

    // 背景板 8m × 4.0m（画面区 3.4m），底部落在台面上 y=0.45
    l.push(poly([[-4, 0.45, -9.78], [4, 0.45, -9.78], [4, 4.45, -9.78], [-4, 4.45, -9.78]], S('deep')));
    l.push(bias(poly([[-3.8, 0.75, -9.77], [3.8, 0.75, -9.77], [3.8, 4.15, -9.77], [-3.8, 4.15, -9.77]],
                     S('deep'), A('white', 0.35), 2), -0.01));
    // 主屏 6m × 3.375m，居中嵌入背景板（深色矩形）
    l.push(bias(poly([[-3, 0.775, -9.74], [3, 0.775, -9.74], [3, 4.15, -9.74], [-3, 4.15, -9.74]],
                     A('shade', 0.96), A('mid', 0.55), 1), -0.02));
    // 反白会徽 + 厅名（会名由 UI 顶栏负责，画面内不重复写死）
    l.push(bias(emblem([-0.46, 2.42, -9.73], [1, 0, 0], [0, 1, 0], 0.92, A('white', 0.95)), -0.03));
    l.push(bias(text3([0, 1.95, -9.73], '济 南 厅', 0.30, A('white', 0.92), { weight: 600 }), -0.03));
    l.push(bias(text3([0, 1.62, -9.73], '2026 · 学术会议', 0.17, A('gray', 0.8), { weight: 400 }), -0.03));

    // 发言台（台口左，中心距台左沿 3.0m，退台口 0.6m）
    box(l, -5.33, -4.67, 0.45, 1.42, -6.65, -6.15, { fill: S('deep2'), side: A('deep', 0.92), top: A('gray', 0.6) });
    l.push(bias(poly([[-5.25, 1.44, -6.62], [-4.75, 1.44, -6.62], [-4.78, 1.82, -6.42], [-5.22, 1.82, -6.42]],
                     A('gray', 0.7), A('white', 0.5), 1), -0.01));
    l.push(line3([-5.0, 1.82, -6.52], [-5.0, 2.16, -6.50], A('ink', 0.8), 2));
    l.push(bias(text3([-5.0, 1.10, -6.14], '发言', 0.14, A('white', 0.8), { weight: 400 }), -0.01));

    // 专家汇报桌（台右，4.2 × 0.7 × 0.75）+ 六把椅背
    longTable(l, 5.2, -6.4, 4.2, 0.7, 1.20);
    for (var c = 0; c < 6; c++) {
      var cx = 5.2 + [-1.55, -0.95, -0.35, 0.35, 0.95, 1.55][c];
      l.push(poly([[cx - 0.22, 0.45, -6.95], [cx + 0.22, 0.45, -6.95], [cx + 0.22, 1.05, -6.95],
                   [cx - 0.22, 1.05, -6.95]], A('deep', 0.85)));
    }

    // 第一排：9 张沙发（间距 1.5m，仅隔 35cm）+ 8 张边几
    for (var s = 0; s < 9; s++) sofa(l, -6 + s * 1.5, -2.55, 1.15);
    for (var t = 0; t < 8; t++) {
      var sx = -5.25 + t * 1.5;
      box(l, sx - 0.19, sx + 0.19, 0, 0.42, -2.72, -2.38, { fill: A('gray', 0.5), top: A('white', 0.85) });
    }

    // 学者席：2 排 × 2 区 × 5 桌
    var rowsZ = [-0.5, 1.1];
    for (var r = 0; r < rowsZ.length; r++) {
      for (var side = -1; side <= 1; side += 2) {
        for (var k = 0; k < 5; k++) {
          // 每区 5 张 1.78m 长桌，左区 -8.6…-1.4，右区 1.4…8.6（与 3D 参考一致）
          longTable(l, side * 5.0 - 3.6 + k * 1.8, rowsZ[r], 1.78, 0.55, 0.74);
        }
      }
    }

    // 听众席：5 排 × 2 区 × 10 座（按排合并成带，控制图元数）
    for (var a = 0; a < 5; a++) {
      var az = 3.15 + a * 0.85;
      chairBand(l, -6.49, -0.91, az, 0.86);
      chairBand(l, 0.91, 5.49, az, 0.86);
    }

    // 顶棚 + 两条灯带（远处才进画，构图收口）
    l.push(poly([[-16, 6.5, 13], [16, 6.5, 13], [16, 6.5, -12], [-16, 6.5, -12]], A('gray', 0.26)));
    for (var g = 0; g < 3; g++) {
      var lz = 0.5 - g * 3.4;
      l.push(poly([[-6.5, 6.46, lz + 0.18], [6.5, 6.46, lz + 0.18], [6.5, 6.46, lz - 0.18], [-6.5, 6.46, lz - 0.18]],
                  S('white'), A('gray', 0.7), 1));
    }

    return {
      cam: { x: 0, z: 7.9, yaw: 0 },   // 会务组站在后区中央通道
      npcZ: 2.6, prims: l, rain: false,
      // 主屏四角，供每帧扫描线使用
      scan: [[-3, 0.775, -9.74], [3, 0.775, -9.74], [3, 4.15, -9.74], [-3, 4.15, -9.74]]
    };
  }

  /* 7.5 lounge —— 贵宾室：茶水、座次图、独立通道门 */
  function buildLounge() {
    var l = [];
    floorRect(l, -6, 6, -7.4, 5, A('gray', 0.42));
    // 细节：木地板分块缝 + 灯带光斑 + 踢脚线/天花线 + 站位脚下阴影
    floorSeams(l, -6, 6, -7.4, 5, 0.9, 1.2, A('deep2', 0.16), 1);
    lightPool(l, 0, -3.0, -1.8, 1.0, 1.8, 0.10);
    skirting(l, -6, 6, -7.2, 3.5, 0.12, 0.10);
    castShadow(l, 0, -2.6, 0.34, 0.16);
    grid(l, -5.6, 5.6, -7, 4, 1, A('ink', 0.05), 1);
    l.push(line3([-5.2, 0.004, 4], [-5.2, 0.004, -7.1], A('mid', 0.3), 3));
    l.push(line3([5.2, 0.004, 4], [5.2, 0.004, -7.1], A('mid', 0.3), 3));

    // 后墙（白）+ 左墙
    wallZ(l, -6, 6, 0, 3.5, -7.2, { fill: A('gray', 0.18) });
    l.push(poly([[-6, 0, 5], [-6, 0, -7.2], [-6, 3.5, -7.2], [-6, 3.5, 5]], A('white', 0.9)));
    l.push(poly([[-6, 3.5, 5], [6, 3.5, 5], [6, 3.5, -7.2], [-6, 3.5, -7.2]], A('gray', 0.24)));

    // 座次图：深蓝面板 + 3×3 白色方格 + 中蓝序号线
    box(l, -3.9, -1.5, 1.05, 2.62, -7.2, -7.08, { fill: S('deep') });
    l.push(bias(poly([[-3.78, 1.16, -7.07], [-1.62, 1.16, -7.07], [-1.62, 2.50, -7.07], [-3.78, 2.50, -7.07]],
                     null, A('white', 0.5), 1), -0.01));
    for (var r = 0; r < 3; r++) {
      for (var c = 0; c < 3; c++) {
        var bx = -3.62 + c * 0.72, by = 2.26 - r * 0.38;
        l.push(bias(poly([[bx, by, -7.06], [bx + 0.5, by, -7.06], [bx + 0.5, by + 0.24, -7.06], [bx, by + 0.24, -7.06]],
                         A('white', r === 0 && c === 1 ? 0.95 : 0.55), A('white', 0.8), 1), -0.02));
      }
    }
    l.push(bias(text3([-2.7, 1.30, -7.05], '座 次 图', 0.15, A('white', 0.85), { weight: 400 }), -0.02));

    // 独立通道门（右后）：门扇 + 门框 + 门上小牌
    box(l, 2.5, 3.9, 0, 2.18, -7.2, -7.06, { fill: A('white', 1), stroke: A('deep', 0.85), lw: 2 });
    l.push(bias(poly([[2.62, 0.06, -7.05], [3.78, 0.06, -7.05], [3.78, 2.06, -7.05], [2.62, 2.06, -7.05]],
                     A('white', 1), null), -0.01));
    l.push(line3([3.20, 0.06, -7.04], [3.20, 2.06, -7.04], A('gray', 0.85), 1));
    l.push(bias(poly([[3.44, 0.98, -7.03], [3.52, 0.98, -7.03], [3.52, 1.12, -7.03], [3.44, 1.12, -7.03]],
                     A('gray', 0.95)), -0.02));
    box(l, 2.35, 4.05, 2.30, 2.62, -7.2, -7.08, { fill: S('deep'), });
    l.push(bias(text3([3.2, 2.40, -7.06], '独立通道', 0.16, S('white'), { weight: 500 }), -0.02));

    // 茶水台：台体 + 白台面 + 保温桶 + 茶杯
    counter(l, 2.3, 3.2, -5.4, -4.6, 0.95, { body: S('deep2') });
    box(l, 0.9, 1.3, 0.95, 1.40, -5.2, -4.9, { fill: A('gray', 0.85), side: A('gray', 0.7), top: A('white', 0.9) });
    box(l, 1.4, 1.8, 0.95, 1.40, -5.2, -4.9, { fill: A('gray', 0.85), side: A('gray', 0.7), top: A('white', 0.9) });
    for (var u = 0; u < 5; u++) {
      var ux = 2.15 + u * 0.22;
      box(l, ux - 0.035, ux + 0.035, 0.95, 1.06, -5.05, -4.98, { fill: S('white'), side: A('gray', 0.9) });
    }
    l.push(bias(text3([3.0, 0.72, -4.59], '茶 水', 0.13, A('white', 0.85), { weight: 400 }), -0.02));

    // 贵宾沙发 + 茶几（面向相机）
    sofa(l, -2.6, -2.5, 2.1);
    box(l, -2.1, -1.1, 0.0, 0.40, -1.65, -1.15, { fill: A('deep', 0.9), top: A('white', 0.9) });

    return { cam: { x: 0, z: 1.4, yaw: 0 }, npcZ: -2.6, prims: l, rain: false, scan: null };
  }

  /* 7.6 backstage —— 侧幕 / 台侧候场 */
  function buildBackstage() {
    var l = [];
    floorRect(l, -7, 7, -8, 4, A('shade', 0.92));
    grid(l, -6, 6, -7, 3, 1, A('mid', 0.16), 1);
    // 细节：台板分块缝 + 台口灯打到地面的光斑 + 站位脚下阴影
    floorSeams(l, -6, 6, -7, 3, 1, 1, A('mid', 0.10), 1);
    lightPool(l, 0, -7.4, -5.6, 3.4, 4.6, 0.10);
    castShadow(l, 0, -2.4, 0.34, 0.16);

    // 候场位地面标记：中蓝框 + 白色叉（两道交叉白带）
    l.push(line3([-1.5, 0.006, -1.6], [1.5, 0.006, -1.6], A('mid', 0.85), 2));
    l.push(line3([-1.5, 0.006, -4.0], [1.5, 0.006, -4.0], A('mid', 0.85), 2));
    l.push(line3([-1.5, 0.006, -1.6], [-1.5, 0.006, -4.0], A('mid', 0.85), 2));
    l.push(line3([1.5, 0.006, -1.6], [1.5, 0.006, -4.0], A('mid', 0.85), 2));
    l.push(poly([[0.42, 0.008, -2.55], [0.52, 0.008, -2.55], [-0.42, 0.008, -3.05], [-0.52, 0.008, -3.05]], A('white', 0.8)));
    l.push(poly([[-0.52, 0.009, -2.55], [-0.42, 0.009, -2.55], [0.52, 0.009, -3.05], [0.42, 0.009, -3.05]], A('white', 0.8)));
    l.push(bias(text3([-1.9, 0.02, -2.80], '候场位', 0.13, A('white', 0.75), { weight: 400 }), -0.01));

    // 左右侧幕 + 幕上横梁
    curtain(l, -6.2, -2.4, -1.35, 4.7, 1);
    curtain(l, 2.4, 6.2, -1.35, 4.7, 1);
    box(l, -6.2, 6.2, 4.7, 5.3, -1.5, -1.2, { fill: A('deep', 0.95) });

    // 远端台口亮区（台面被灯打亮）+ 右侧 LED 边缘
    l.push(poly([[-3.6, 0, -7.6], [3.6, 0, -7.6], [3.6, 3.9, -7.6], [-3.6, 3.9, -7.6]], A('white', 0.9)));
    l.push(poly([[-3.6, 0, -7.58], [-3.6, 3.9, -7.58], [-3.2, 3.9, -7.58], [-3.2, 0, -7.58]], A('gray', 0.9)));
    l.push(poly([[1.35, 1.05, -7.55], [3.5, 1.05, -7.55], [3.5, 3.55, -7.55], [1.35, 3.55, -7.55]],
                A('shade', 0.9), A('mid', 0.5), 1));
    l.push(poly([[-3.6, 3.9, -7.56], [3.6, 3.9, -7.56], [3.6, 4.4, -7.56], [-3.6, 4.4, -7.56]], A('deep2', 0.95)));

    // 返看屏（监视器）：底座 + 立杆 + 屏幕
    box(l, -2.15, -1.65, 0, 0.05, -2.75, -2.45, { fill: A('ink', 0.8) });
    box(l, -1.93, -1.87, 0.05, 1.16, -2.63, -2.57, { fill: A('ink', 0.75) });
    box(l, -2.25, -1.55, 1.16, 1.58, -2.66, -2.52, { fill: A('ink', 0.92), side: A('ink', 0.8) });
    l.push(bias(poly([[-2.19, 1.21, -2.51], [-1.61, 1.21, -2.51], [-1.61, 1.53, -2.51], [-2.19, 1.53, -2.51]],
                     A('mid', 0.28), A('mid', 0.7), 1), -0.02));
    l.push(bias(text3([-1.9, 1.00, -2.55], '返看', 0.10, A('white', 0.6), { weight: 400 }), -0.02));

    // 设备箱（航空箱）
    box(l, 1.8, 2.9, 0, 0.86, -3.3, -2.4, { fill: A('deep2', 0.96), side: A('deep', 0.9), top: A('gray', 0.5), stroke: A('gray', 0.35) });
    l.push(line3([1.8, 0.55, -2.39], [2.9, 0.55, -2.39], A('gray', 0.6), 1));
    l.push(bias(text3([2.35, 0.28, -2.37], '设 备', 0.11, A('white', 0.75), { weight: 400 }), -0.01));

    return { cam: { x: 0, z: 1.0, yaw: 0 }, npcZ: -2.4, prims: l, rain: false, scan: null };
  }

  var BUILDERS = {
    station: buildStation,
    lobby: buildLobby,
    foyer: buildFoyer,
    hall: buildHall,
    lounge: buildLounge,
    backstage: buildBackstage
  };

  function getScene(id) {
    var key = BUILDERS[id] ? id : 'station';
    if (!SCENE_CACHE[key]) SCENE_CACHE[key] = BUILDERS[key]();
    return SCENE_CACHE[key];
  }

  /* ======================= 8. 绘制原语 ======================= */

  // 会徽路径：04 §2 的 SVG 按 120×120 视口归一化到 0..1（贝塞尔段用折线近似）
  var EMBLEM_STROKES = [
    [[1 / 6, 1 / 6], [5 / 6, 1 / 6], [5 / 6, 5 / 6], [1 / 6, 5 / 6], [1 / 6, 1 / 6]], // 外框 80×80
    [[0.5, 1 / 6], [0.5, 0.75]],                                                     // 竖线到 90
    [[1 / 6, 0.5], [0.8667, 0.5], [0.9167, 0.4833], [0.95, 0.46], [0.9833, 0.4]]     // 横线 + 右端上挑
  ];
  var EMBLEM_FILL = [[0.675, 0.5583], [5 / 6, 0.5583], [5 / 6, 5 / 6], [0.5583, 5 / 6], [0.5583, 0.675]];

  // 平面上 (u,v) → 世界坐标
  function planePoint(e, u, v) {
    var s = e.sz;
    return [e.o[0] + (e.ru[0] * u + e.uu[0] * v) * s,
            e.o[1] + (e.ru[1] * u + e.uu[1] * v) * s,
            e.o[2] + (e.ru[2] * u + e.uu[2] * v) * s];
  }

  function drawEmblem(ctx, e) {
    var c = toCam(e.o[0] + e.ru[0] * e.sz * 0.5 + e.uu[0] * e.sz * 0.5,
                  e.o[1] + e.ru[1] * e.sz * 0.5 + e.uu[1] * e.sz * 0.5,
                  e.o[2] + e.ru[2] * e.sz * 0.5 + e.uu[2] * e.sz * 0.5);
    if (c.z < NEAR + 0.2) return;
    var lw = Math.max(1, e.sz * e.lwr * view.focal / c.z);
    ctx.strokeStyle = e.f;
    ctx.fillStyle = e.f;
    ctx.lineWidth = lw;
    ctx.lineJoin = 'miter';
    var i, j, sp;
    for (i = 0; i < EMBLEM_STROKES.length; i++) {
      sp = EMBLEM_STROKES[i];
      ctx.beginPath();
      for (j = 0; j < sp.length; j++) {
        var p = toCam.apply(null, planePoint(e, sp[j][0], sp[j][1]));
        if (p.z < NEAR) { ctx.beginPath(); break; }   // 越界则放弃这一笔
        var s = toScreen(p);
        if (j === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
      }
      ctx.stroke();
    }
    ctx.beginPath();
    for (j = 0; j < EMBLEM_FILL.length; j++) {
      var q = toCam.apply(null, planePoint(e, EMBLEM_FILL[j][0], EMBLEM_FILL[j][1]));
      if (q.z < NEAR) return;
      var t = toScreen(q);
      if (j === 0) ctx.moveTo(t.x, t.y); else ctx.lineTo(t.x, t.y);
    }
    ctx.closePath();
    ctx.fill();
  }

  function drawText3(ctx, it) {
    var c = toCam(it.p[0], it.p[1], it.p[2]);
    if (c.z < NEAR + 0.1) return;
    var s = toScreen(c);
    var px = Math.max(7, it.hm * view.focal / c.z);
    ctx.font = it.weight + ' ' + px.toFixed(1) + 'px ' + FONT_STACK;
    ctx.textAlign = it.align === 'left' ? 'left' : 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = it.f;
    ctx.fillText(it.txt, s.x, s.y);
  }

  // 人物：深色剪影 + 证件色块 + 头顶姓名小牌（不画五官）
  function drawFigure(ctx, f) {
    var c = toCam(f.x, 0, f.z);
    if (c.z < 0.8) return;
    var sc = view.focal / c.z;                        // 每米对应像素
    var gx = view.W * 0.5 + view.focal * c.x / c.z;
    var gy = view.H * 0.5 + view.focal * EYE_H / c.z; // 脚底投影
    var topY = gy - 1.70 * sc;
    var headR = 0.105 * sc;
    var headY = gy - 1.555 * sc;

    // 躯干剪影
    ctx.beginPath();
    ctx.moveTo(gx - 0.235 * sc, gy - 1.395 * sc);
    ctx.lineTo(gx + 0.235 * sc, gy - 1.395 * sc);
    ctx.lineTo(gx + 0.195 * sc, gy - 0.52 * sc);
    ctx.lineTo(gx + 0.165 * sc, gy - 0.02 * sc);
    ctx.lineTo(gx - 0.165 * sc, gy - 0.02 * sc);
    ctx.lineTo(gx - 0.195 * sc, gy - 0.52 * sc);
    ctx.closePath();
    ctx.fillStyle = A('shade', 0.93);
    ctx.fill();
    ctx.strokeStyle = A('deep2', 0.75);
    ctx.lineWidth = Math.max(1, sc * 0.012);
    ctx.stroke();

    // 头（纯色圆，无五官）
    ctx.beginPath();
    ctx.arc(gx, headY, headR, 0, Math.PI * 2);
    ctx.fillStyle = A('shade', 0.93);
    ctx.fill();
    ctx.stroke();

    // 证件色块 + 挂绳
    var badgeW = 0.082 * sc, badgeH = 0.115 * sc;
    var bx = gx - 0.01 * sc, by = gy - 1.20 * sc;
    ctx.beginPath();
    ctx.moveTo(gx, gy - 1.395 * sc);
    ctx.lineTo(bx + badgeW * 0.5, by);
    ctx.strokeStyle = A('gray', 0.55);
    ctx.lineWidth = Math.max(1, sc * 0.008);
    ctx.stroke();
    ctx.fillStyle = f.band;
    ctx.fillRect(bx - badgeW * 0.5, by, badgeW, badgeH);
    ctx.strokeStyle = A('white', 0.55);
    ctx.lineWidth = 1;
    ctx.strokeRect(bx - badgeW * 0.5 + 0.5, by + 0.5, badgeW - 1, badgeH - 1);

    // 脚下高亮（focus 时）
    if (view.focusName && f.name === view.focusName) {
      ctx.fillStyle = A('mid', 0.95);
      ctx.fillRect(gx - 0.30 * sc, gy - 0.035 * sc, 0.60 * sc, Math.max(2, 0.035 * sc));
    }

    // 姓名小牌：白底 + 1px 冷灰描边
    // 台词框（DOM 层 .dialogue）压在画布底部，小牌不能钻到它下面：
    // 靠近底部的 NPC 小牌上移到安全线以上；再挤不下就干脆省略小牌（姓名仍在左上角 HUD 里）。
    var fs = 12, sub = 9, padX = 6, h = f.label ? 26 : 18;
    ctx.font = '600 ' + fs + 'px ' + FONT_STACK;
    var tw = ctx.measureText(f.name).width;
    var tw2 = 0;
    if (f.label) {
      ctx.font = '400 ' + sub + 'px ' + FONT_STACK;
      tw2 = ctx.measureText(f.label).width;
    }
    var bw = Math.max(tw, tw2) + padX * 2;
    var bx0 = gx - bw / 2, by0 = topY - h - 8;

    // 安全线以下（即 y 大于 SAFE_BOTTOM * H）会被台词框 / 选项按钮盖住
    var safeBottom = view.H * LABEL_SAFE_Y;
    if (by0 + h > safeBottom - 4) {
      by0 = safeBottom - 4 - h - 10;                 /* 先整体上移，连接线仍指向头顶 */
      if (by0 + h > topY - 6) {                      /* 上移后压到头：不画小牌，避免「字压在脸上」 */
        return;
      }
    }
    if (by0 < 2) return;                            /* 顶出画面也不画，宁缺不穿帮 */

    ctx.save();
    ctx.fillStyle = S('white');
    ctx.fillRect(bx0, by0, bw, h);
    ctx.lineWidth = (view.focusName && f.name === view.focusName) ? 2 : 1;
    ctx.strokeStyle = (view.focusName && f.name === view.focusName) ? S('mid') : A('gray', 0.95);
    ctx.strokeRect(bx0 + 0.5, by0 + 0.5, bw - 1, h - 1);
    // 小牌左侧色块，与证件同色
    ctx.fillStyle = f.band;
    ctx.fillRect(bx0, by0, 3, h);

    ctx.fillStyle = S('ink');
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.font = '600 ' + fs + 'px ' + FONT_STACK;
    ctx.fillText(f.name, bx0 + padX, by0 + (f.label ? 8.5 : h / 2));
    if (f.label) {
      ctx.fillStyle = A('ink', 0.62);
      ctx.font = '400 ' + sub + 'px ' + FONT_STACK;
      ctx.fillText(f.label, bx0 + padX, by0 + 19);
    }
    // 连到头顶的小竖线（被上移时指向原顶部，不画进头部）
    ctx.strokeStyle = A('gray', 0.9);
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(gx, by0 + h);
    ctx.lineTo(gx, Math.min(topY - 2, by0 + h + 14));
    ctx.stroke();
    ctx.restore();
  }

  function drawPrim(ctx, it) {
    var i, cp, s, cl;
    if (it.t === 'p') {
      cp = [];
      for (i = 0; i < it.p.length; i++) cp.push(toCam(it.p[i][0], it.p[i][1], it.p[i][2]));
      cl = clipNear(cp);
      if (cl.length < 3) return;
      ctx.beginPath();
      for (i = 0; i < cl.length; i++) {
        s = toScreen(cl[i]);
        if (i === 0) ctx.moveTo(s.x, s.y); else ctx.lineTo(s.x, s.y);
      }
      ctx.closePath();
      if (it.f) { ctx.fillStyle = it.f; ctx.fill(); }
      if (it.s) { ctx.strokeStyle = it.s; ctx.lineWidth = it.w; ctx.stroke(); }
    } else if (it.t === 'l') {
      var a = toCam(it.a[0], it.a[1], it.a[2]);
      var b = toCam(it.b[0], it.b[1], it.b[2]);
      var seg = clipSeg(a, b);
      if (!seg) return;
      var p1 = toScreen(seg[0]), p2 = toScreen(seg[1]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.strokeStyle = it.f;
      ctx.lineWidth = it.w;
      ctx.stroke();
    } else if (it.t === 't') {
      drawText3(ctx, it);
    } else if (it.t === 'e') {
      drawEmblem(ctx, it);
    } else if (it.t === 'f') {
      drawFigure(ctx, it.fig);
    }
  }

  // 排序用深度：相机空间 z 的质心
  function depthOf(it) {
    var i, n, sx = 0, sy = 0, sz = 0, c;
    if (it.t === 'p') {
      n = it.p.length;
      for (i = 0; i < n; i++) {
        c = toCam(it.p[i][0], it.p[i][1], it.p[i][2]);
        sx += c.x; sy += c.y; sz += c.z;
      }
      return (sz / n) + it.b;
    }
    if (it.t === 'l') {
      var a = toCam(it.a[0], it.a[1], it.a[2]);
      var b = toCam(it.b[0], it.b[1], it.b[2]);
      return (a.z + b.z) * 0.5;
    }
    if (it.t === 'f') return toCam(it.fig.x, 1.0, it.fig.z).z - 0.05;
    // 文字 / 会徽
    return toCam(it.p ? it.p[0] : it.o[0], it.p ? it.p[1] : it.o[1], it.p ? it.p[2] : it.o[2]).z + it.b;
  }

  /* ======================= 9. 渲染管线 ======================= */

  function makeLayer() {
    var w = Math.max(1, Math.round((view.W + PAD * 2) * view.dpr));
    var h = Math.max(1, Math.round((view.H + PAD * 2) * view.dpr));
    var cv = null, cc = null;
    try {
      if (typeof OffscreenCanvas === 'function') cv = new OffscreenCanvas(w, h);
    } catch (e) { cv = null; }
    if (!cv) {
      cv = document.createElement('canvas');
      cv.width = w; cv.height = h;
    }
    cc = cv.getContext('2d');
    view.bg = cv;
    view.bgCtx = cc;
  }

  // 重绘离屏静态层（只在 setScene / look / focus / resize 时发生）
  function renderLayer() {
    var bctx = view.bgCtx;
    if (!bctx) return;
    var dpr = view.dpr, W = view.W, H = view.H;
    var g = view.bgCtx;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, view.bg.width, view.bg.height);
    g.setTransform(dpr, 0, 0, dpr, PAD * dpr, PAD * dpr);
    g.lineJoin = 'miter';
    g.textBaseline = 'middle';
    // 底色（防止出血区露白）
    g.fillStyle = S('deep2');
    g.fillRect(-PAD, -PAD, W + PAD * 2, H + PAD * 2);

    var sc = view.scene;
    view.dirty = false;
    if (!sc) return;

    // NPC 及姓名牌作为整体参与深度排序：depthOf 只取脚下的世界 z，
    // 姓名牌、脚下高亮、躯体都用同一个 z（近裁剪前移 5cm），
    // 所以其它图元只可能整体在人物的「前」或「后」，不会插进人物和姓名牌之间。
    var queue = sc.prims.slice();
    for (var i = 0; i < view.npcs.length; i++) queue.push({ t: 'f', fig: view.npcs[i], b: 0 });

    // 远 → 近 排序后逐项绘制（画家算法）；同深度按「场景图元先、人物后」稳定收尾
    var order = new Array(queue.length);
    for (i = 0; i < queue.length; i++) order[i] = { it: queue[i], z: depthOf(queue[i]), k: (queue[i].t === 'f' ? 1 : 0) };
    order.sort(function (a, b) { return (b.z - a.z) || (a.k - b.k); });
    for (i = 0; i < order.length; i++) {
      if (order[i].z <= NEAR * 0.5) continue;
      drawPrim(g, order[i].it);
    }
    view.dirty = false;
  }

  // 每帧叠加：雨丝（station）、主屏扫描线（hall）、淡入遮罩
  function drawOverlay(ctx) {
    var sc = view.scene;
    if (!sc) return;
    var t = view.time;

    if (sc.rain) {
      var n = 70, seed = 20261218;
      ctx.strokeStyle = A('white', 0.22);
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (var i = 0; i < n; i++) {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        var rx = (seed / 2147483648) * view.W;
        seed = (seed * 1103515245 + 12345) % 2147483648;
        var ry = (seed / 2147483648) * view.H;
        var fall = view.reduceMotion ? 0 : (t * 320 + i * 37) % (view.H + 60);
        var y0 = (ry + fall) % (view.H + 60) - 30;
        ctx.moveTo(rx, y0);
        ctx.lineTo(rx - 1.5, y0 + 16);
      }
      ctx.stroke();
    }

    if (sc.scan) {
      var q = [], ok = true;
      for (var k = 0; k < 4; k++) {
        var cp = toCam(sc.scan[k][0], sc.scan[k][1], sc.scan[k][2]);
        if (cp.z < NEAR) { ok = false; break; }
        q.push(toScreen(cp));
      }
      if (ok) {
        // 在屏幕矩形内按时间上下移动的 1px 扫描线（0.06 透明度，细微）
        var phase = view.reduceMotion ? 0.5 : (Math.sin(t * 0.9) * 0.5 + 0.5);
        var yl = q[0].y + (q[3].y - q[0].y) * phase;
        var xl = q[0].x + (q[1].x - q[0].x) * phase;
        var xr = q[3].x + (q[2].x - q[3].x) * phase;
        ctx.beginPath();
        ctx.moveTo(xl, yl);
        ctx.lineTo(xr, yl);
        ctx.strokeStyle = A('white', 0.10);
        ctx.lineWidth = 1;
        ctx.stroke();
        ctx.strokeStyle = A('mid', 0.06);
        ctx.lineWidth = 3;
        ctx.stroke();
      }
    }
  }

  function draw() {
    var ctx = view.ctx;
    if (!ctx || !view.canvas) return;
    if (view.dirty) renderLayer();

    var bobX = 0, bobY = 0;
    if (!view.reduceMotion) {
      bobX = Math.sin(view.time * 1.15) * 1.2;   // 站桩时的轻微呼吸晃动
      bobY = Math.sin(view.time * 1.62) * 0.9;
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, view.canvas.width, view.canvas.height);
    if (view.bg) {
      ctx.drawImage(view.bg, (-PAD + bobX) * view.dpr, (-PAD + bobY) * view.dpr);
    }
    ctx.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
    drawOverlay(ctx);

    if (view.fade > 0.001) {
      ctx.fillStyle = A('deep', clamp(view.fade, 0, 1));
      ctx.fillRect(-PAD, -PAD, view.W + PAD * 2, view.H + PAD * 2);
    }
  }

  /* ======================= 10. 每帧推进 ======================= */

  function step(dt) {
    view.time += dt;

    // 0.6s 站位平移（进入新决策点时的相机移动）
    if (view.camTo) {
      var k = clamp((view.time - view.camT0) / (MOVE_MS / 1000), 0, 1);
      var e = ease(k);
      view.cam.x = view.camFrom.x + (view.camTo.x - view.camFrom.x) * e;
      view.cam.z = view.camFrom.z + (view.camTo.z - view.camFrom.z) * e;
      view.cam.yaw = view.camFrom.yaw + (view.camTo.yaw - view.camFrom.yaw) * e;
      view.dirty = true;
      if (k >= 1) { view.camTo = null; }
    }

    // 0.6s 淡入
    if (view.fade > 0) {
      view.fade = Math.max(0, view.fade - dt / (FADE_MS / 1000));
    }

    draw();
  }

  function frame(ts) {
    if (!view.running) return;
    var dt = view.lastTs ? (ts - view.lastTs) / 1000 : 0.016;
    view.lastTs = ts;
    step(clamp(dt, 0, 0.05));
    view.raf = global.requestAnimationFrame(frame);
  }

  /* ======================= 11. 公开 API ======================= */

  function init(canvasEl) {
    if (!canvasEl || !canvasEl.getContext) return false;
    view.canvas = canvasEl;
    view.ctx = canvasEl.getContext('2d');
    view.dpr = Math.min(2, Math.max(1, global.devicePixelRatio || 1));
    detectMotion();
    resize();
    global.addEventListener('resize', resize);
    if (view.pending) {
      var pd = view.pending;
      view.pending = null;
      setScene(pd[0], pd[1]);
    } else {
      view.dirty = true;
      draw();
    }
    return true;
  }

  function detectMotion() {
    try {
      view.reduceMotion = !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) { view.reduceMotion = false; }
  }

  function resize() {
    if (!view.canvas) return;
    var rect = view.canvas.getBoundingClientRect ? view.canvas.getBoundingClientRect() : null;
    var w = Math.round(rect && rect.width ? rect.width : (view.canvas.clientWidth || 1280));
    var h = Math.round(rect && rect.height ? rect.height : (view.canvas.clientHeight || 720));
    if (w < 2 || h < 2) return;
    view.W = w;
    view.H = h;
    view.dpr = Math.min(2, Math.max(1, global.devicePixelRatio || 1));
    view.canvas.width = Math.round(w * view.dpr);
    view.canvas.height = Math.round(h * view.dpr);
    view.focal = (w * 0.5) / Math.tan(FOV_H * 0.5);
    makeLayer();
    view.dirty = true;
    if (!view.running) draw();
  }

  function setScene(bgId, opts) {
    opts = opts || {};
    if (!view.canvas) { view.pending = [bgId, opts]; return; }
    var same = (view.sceneId === bgId);
    var sc = getScene(bgId);
    view.sceneId = BUILDERS[bgId] ? bgId : 'station';
    view.scene = sc;

    // NPC 布局：x 为世界横向米制，缺省时均分；band 决定证件色块
    var src = opts.npcs || [];
    var list = [], i, n = src.length;
    for (i = 0; i < n; i++) {
      var o = src[i] || {};
      var x = (typeof o.x === 'number' && isFinite(o.x))
        ? o.x
        : (n === 1 ? 0 : -2.0 + i * (4.0 / Math.max(1, n - 1)));
      list.push({
        name: String(o.name == null ? '' : o.name),
        label: o.label ? String(o.label) : '',
        band: BAND[o.band] || BAND.gray,
        x: clamp(x, -3.4, 3.4),
        z: sc.npcZ
      });
    }
    view.npcs = list;
    if (view.focusName) {
      var keep = false;
      for (i = 0; i < list.length; i++) if (list[i].name === view.focusName) keep = true;
      if (!keep) view.focusName = null;
    }

    // 相机：换场景直接切到站位并淡入；同场景则 0.6s 平移到新站位
    var target = opts.cam && typeof opts.cam === 'object'
      ? { x: Number(opts.cam.x) || 0, z: Number(opts.cam.z) || 0,
          yaw: clamp(Number(opts.cam.yaw) || 0, -YAW_MAX, YAW_MAX) }
      : { x: sc.cam.x, z: sc.cam.z, yaw: sc.cam.yaw };

    if (!same) {
      view.cam.x = target.x; view.cam.z = target.z; view.cam.yaw = target.yaw;
      view.camTo = null;
      view.fade = 1;
    } else if (Math.abs(view.cam.x - target.x) > 0.01 ||
               Math.abs(view.cam.z - target.z) > 0.01 ||
               Math.abs(view.cam.yaw - target.yaw) > 0.001) {
      view.camFrom = { x: view.cam.x, z: view.cam.z, yaw: view.cam.yaw };
      view.camTo = target;
      view.camT0 = view.time;
    }
    view.dirty = true;
    if (!view.running) draw();
  }

  function look(deltaYaw) {
    if (!view.canvas || typeof deltaYaw !== 'number' || !isFinite(deltaYaw)) return;
    view.cam.yaw = clamp(view.cam.yaw + deltaYaw, -YAW_MAX, YAW_MAX);
    view.camTo = null;             // 手动转头优先于站位动画
    view.dirty = true;
    if (!view.running) draw();
  }

  function focus(target) {
    if (!view.canvas) return;
    if (target == null) {
      if (view.focusName !== null) { view.focusName = null; view.dirty = true; if (!view.running) draw(); }
      return;
    }
    // {x,z,yaw} 形式：直接给站位
    if (typeof target === 'object') {
      view.camTo = { x: Number(target.x) || view.cam.x,
                     z: Number(target.z) || view.cam.z,
                     yaw: clamp(Number(target.yaw) || 0, -YAW_MAX, YAW_MAX) };
      view.camFrom = { x: view.cam.x, z: view.cam.z, yaw: view.cam.yaw };
      view.camT0 = view.time;
      view.dirty = true;
      if (!view.running) draw();
      return;
    }
    var found = null, i;
    if (typeof target === 'number') {
      found = view.npcs[target] || null;
    } else {
      for (i = 0; i < view.npcs.length; i++) {
        if (view.npcs[i].name === target) { found = view.npcs[i]; break; }
      }
    }
    if (!found) { view.focusName = null; view.dirty = true; if (!view.running) draw(); return; }
    view.focusName = found.name;
    // 视线微微转向该人物（不越 ±18°）
    var dx = found.x - view.cam.x, dz = found.z - view.cam.z;
    if (Math.abs(dz) > 0.4) {
      var want = Math.atan2(dx, -dz) * 0.55;
      view.cam.yaw = clamp(want, -YAW_MAX, YAW_MAX);
    }
    view.camTo = null;
    view.dirty = true;
    if (!view.running) draw();
  }

  function tick(dt) {
    step(typeof dt === 'number' && isFinite(dt) ? clamp(dt, 0, 0.05) : 0.016);
  }

  function renderOnce() {
    if (view.dirty) renderLayer();
    draw();
  }

  function start() {
    if (view.running || !view.canvas) return;
    view.running = true;
    view.lastTs = 0;
    view.raf = global.requestAnimationFrame(frame);
  }

  function stop() {
    view.running = false;
    if (view.raf && global.cancelAnimationFrame) global.cancelAnimationFrame(view.raf);
    view.raf = 0;
    view.lastTs = 0;
  }

  function dispose() {
    stop();
    try { global.removeEventListener('resize', resize); } catch (e) { /* 忽略 */ }
    view.bg = null;
    view.bgCtx = null;
    view.scene = null;
    view.npcs = [];
    view.canvas = null;
    view.ctx = null;
    view.dirty = true;
  }

  global.Scene = {
    init: init,
    setScene: setScene,
    look: look,
    focus: focus,
    tick: tick,
    renderOnce: renderOnce,
    start: start,
    stop: stop,
    resize: resize,
    dispose: dispose,
    // 只读调试信息（ui.js 一般不使用）
    get state() {
      return {
        sceneId: view.sceneId, npcs: view.npcs.length, focus: view.focusName,
        yawDeg: view.cam.yaw * 180 / Math.PI, fade: view.fade,
        width: view.W, height: view.H, dpr: view.dpr
      };
    }
  };

})(typeof window !== 'undefined' ? window : this);