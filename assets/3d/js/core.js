/* 通用：配色、材质、Canvas 文字贴图、会徽图形、标注与小工具 */
(function () {
  'use strict';
  var V = window.Venue = window.Venue || {};

  V.colors = {
    ink: '#141A22', white: '#FFFFFF', warm: '#C3C9D1',
    accentQ: '#2E6BA8', accentJ: '#12305C',
    xuan: '#FFFFFF', xuan2: '#F2F4F7', xuan3: '#DCE1E7',
    heqing: '#12305C', heqingD: '#0C2140', heqingL: '#5A6E8A', heqingPale: '#E8EDF3',
    mai: '#2E6BA8', maiL: '#C3C9D1',
    ink2: '#3A4552',
    lotus: '#FFFFFF',
    wood: '#E6E9ED', woodD: '#C9CFD7',
    fabric: '#C9CED6', fabricD: '#4A525C',
    carpet: '#C9CED5',
    stage: '#D5D9DF', stageD: '#BFC5CD',
    metal: '#6B7684', glass: '#DCE6F2',
    leaf: '#5E7F69', leafD: '#44604F'
  };

  V.FONT_SANS = '"Microsoft YaHei","PingFang SC","Noto Sans SC","Hiragino Sans GB",sans-serif';
  V.FONT_SERIF = '"Source Han Serif SC","Noto Serif SC","Songti SC",SimSun,serif';

  var matCache = {};
  function srgb(color) {
    return new THREE.Color(V.colors[color] || color).convertSRGBToLinear();
  }
  V.srgb = srgb;
  V.mat = function (color, opt) {
    opt = opt || {};
    var rough = opt.rough == null ? 0.86 : opt.rough;
    var metal = opt.metal == null ? 0.02 : opt.metal;
    var key = color + '|' + rough + '|' + metal + '|' + (opt.transparent ? 't' + (opt.opacity == null ? 0.5 : opt.opacity) : '');
    if (matCache[key]) return matCache[key];
    var m = new THREE.MeshStandardMaterial({
      color: srgb(color),
      roughness: rough,
      metalness: metal
    });
    if (opt.transparent) {
      m.transparent = true;
      m.opacity = opt.opacity == null ? 0.5 : opt.opacity;
      m.depthWrite = false;
    }
    if (opt.side) m.side = opt.side;
    if (opt.emissive) {
      m.emissive = new THREE.Color(V.colors[opt.emissive] || opt.emissive);
      m.emissiveIntensity = opt.ei == null ? 0.35 : opt.ei;
    }
    matCache[key] = m;
    return m;
  };

  V.basic = function (color, opacity) {
    var key = 'basic|' + color + '|' + opacity;
    if (matCache[key]) return matCache[key];
    var m = new THREE.MeshBasicMaterial({
      color: srgb(color),
      transparent: opacity != null,
      opacity: opacity == null ? 1 : opacity
    });
    matCache[key] = m;
    return m;
  };

  /* ---------------- Canvas ---------------- */
  V.canvas = function (w, h) {
    var c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    return c;
  };

  V.texture = function (canvas) {
    var t = new THREE.CanvasTexture(canvas);
    t.encoding = THREE.sRGBEncoding;
    t.anisotropy = V.anisotropy || 4;
    t.needsUpdate = true;
    return t;
  };

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }
  V.roundRect = roundRect;

  /* 会徽：田字格骨架 —— 一横一竖、右下格填实，横线右端出框上挑、竖线下端断口、右下格切角 */
  V.drawEmblem = function (ctx, cx, cy, r, opt) {
    opt = opt || {};
    var color = opt.color || opt.ring || V.colors.accentJ;
    var bg = opt.bg === null ? null : (opt.bg || V.colors.white);
    var s = r / 50;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(s, s);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = 8;
    ctx.lineJoin = 'miter';
    ctx.lineCap = 'butt';

    /* 外框 */
    ctx.beginPath();
    ctx.rect(-40, -40, 80, 80);
    ctx.stroke();

    /* 竖线：下端留断口 */
    ctx.beginPath();
    ctx.moveTo(0, -40);
    ctx.lineTo(0, 30);
    ctx.stroke();

    /* 横线：右端出框上挑 */
    ctx.beginPath();
    ctx.moveTo(-40, 0);
    ctx.lineTo(44, 0);
    ctx.quadraticCurveTo(54, 0, 58, -12);
    ctx.stroke();

    /* 右下格填实 */
    ctx.beginPath();
    ctx.moveTo(7, 7);
    ctx.lineTo(40, 7);
    ctx.lineTo(40, 40);
    ctx.lineTo(7, 40);
    ctx.closePath();
    ctx.fill();

    /* 右下格切角：用底色三角挖空 */
    if (bg) {
      ctx.fillStyle = bg;
      ctx.beginPath();
      ctx.moveTo(7, 7);
      ctx.lineTo(23, 7);
      ctx.lineTo(7, 23);
      ctx.closePath();
      ctx.fill();
    } else {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.beginPath();
      ctx.moveTo(7, 7);
      ctx.lineTo(23, 7);
      ctx.lineTo(7, 23);
      ctx.closePath();
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    ctx.restore();
  };

  /* 独立会徽贴图：深蓝底白徽 / 白底深蓝徽 */
  V.emblemTexture = function (bgColor, fgColor, size) {
    var S = size || 512;
    var c = V.canvas(S, S);
    var x = c.getContext('2d');
    x.fillStyle = bgColor || V.colors.accentJ;
    x.fillRect(0, 0, S, S);
    V.drawEmblem(x, S / 2, S / 2, S * 0.36, {
      color: fgColor || V.colors.white,
      bg: bgColor || V.colors.accentJ
    });
    return V.texture(c);
  };

  /* 主背景板 8m × 4.0m：深藏蓝平涂 + 反白会徽 + 主办署名 */
  V.backdropTexture = function () {
    var W = 2048, H = 1024;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.fillStyle = V.colors.accentJ;
    x.fillRect(0, 0, W, H);

    /* 左侧可见带：反白会徽 */
    V.drawEmblem(x, 214, 470, 104, { color: '#FFFFFF', bg: V.colors.accentJ });

    /* 右侧可见带：主办 / 承办 / 共同承办 */
    x.textAlign = 'left';
    x.textBaseline = 'top';
    var rx = 1770;
    function org(y, label, lines) {
      x.fillStyle = 'rgba(255,255,255,0.62)';
      x.font = '500 26px ' + V.FONT_SANS;
      x.fillText(label, rx, y);
      x.fillStyle = '#FFFFFF';
      x.font = '500 28px ' + V.FONT_SANS;
      lines.forEach(function (t, i) { x.fillText(t, rx, y + 38 + i * 38); });
    }
    org(342, '主办', ['山东农业工程学院', '山东省旅游行业协会']);
    org(508, '承办', ['山东农业工程学院', '人文学院']);
    org(674, '共同承办', ['乡村振兴研究院']);

    /* 屏下可见带：小会徽与会议信息 */
    V.drawEmblem(x, W / 2 - 330, 972, 34, { color: '#FFFFFF', bg: V.colors.accentJ });
    x.fillStyle = 'rgba(255,255,255,0.9)';
    x.font = '500 26px ' + V.FONT_SANS;
    x.fillText('2026.12.18—19  ·  山东国际会展中心', W / 2 - 270, 964);

    return V.texture(c);
  };

  /* 主屏画面 6m × 3.375m（16:9） */
  V.ledTexture = function () {
    var W = 1536, H = 864;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, W * 0.6, H);
    g.addColorStop(0, '#0E264B');
    g.addColorStop(0.52, '#17457C');
    g.addColorStop(1, '#2E6BA8');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);

    var glow = x.createRadialGradient(W * 0.5, H * 0.42, 0, W * 0.5, H * 0.42, W * 0.6);
    glow.addColorStop(0, 'rgba(120,175,235,0.22)');
    glow.addColorStop(1, 'rgba(120,175,235,0)');
    x.fillStyle = glow;
    x.fillRect(0, 0, W, H);

    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#FFFFFF';
    x.font = '700 142px ' + V.FONT_SERIF;
    x.fillText('运营致远 · 共生兴村', W / 2, H * 0.42);

    x.strokeStyle = 'rgba(255,255,255,0.7)';
    x.lineWidth = 3;
    x.beginPath();
    x.moveTo(W / 2 - 400, H * 0.55);
    x.lineTo(W / 2 + 400, H * 0.55);
    x.stroke();

    x.fillStyle = 'rgba(255,255,255,0.95)';
    x.font = '500 56px ' + V.FONT_SANS;
    x.fillText('2026 农文旅融合高质量发展学术研讨会', W / 2, H * 0.64);

    x.fillStyle = 'rgba(255,255,255,0.72)';
    x.font = '400 34px ' + V.FONT_SANS;
    x.fillText('2026.12.18—19  ·  中国 · 济南', W / 2, H * 0.76);

    return V.texture(c);
  };

  /* 旗帜：校旗 / 会旗，深藏蓝底反白 */
  V.flagTexture = function (kind) {
    var W = 512, H = 768;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.fillStyle = V.colors.accentJ;
    x.fillRect(0, 0, W, H);
    x.strokeStyle = 'rgba(255,255,255,0.35)';
    x.lineWidth = 3;
    x.strokeRect(22, 22, W - 44, H - 44);

    V.drawEmblem(x, W / 2, 230, 92, { color: '#FFFFFF', bg: V.colors.accentJ });

    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.fillStyle = '#FFFFFF';
    x.font = '600 52px ' + V.FONT_SERIF;
    var lines = kind === 'school' ? ['山东农业', '工程学院'] : ['运营致远', '共生兴村'];
    x.fillText(lines[0], W / 2, 430);
    x.fillText(lines[1], W / 2, 502);

    x.fillStyle = 'rgba(255,255,255,0.7)';
    x.font = '400 24px ' + V.FONT_SANS;
    x.fillText('2026 农文旅融合', W / 2, 640);

    return V.texture(c);
  };

  /* 合影区背景板 4m × 2.4m */
  V.photoTexture = function () {
    var W = 1200, H = 720;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    var g = x.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, '#0C2140');
    g.addColorStop(0.6, '#12305C');
    g.addColorStop(1, '#2E6BA8');
    x.fillStyle = g;
    x.fillRect(0, 0, W, H);

    V.drawEmblem(x, 150, 170, 74, { color: '#FFFFFF', bg: V.colors.accentJ });

    x.textAlign = 'left';
    x.textBaseline = 'middle';
    x.fillStyle = '#FFFFFF';
    x.font = '700 86px ' + V.FONT_SERIF;
    x.fillText('运营致远 · 共生兴村', 270, 172);

    x.fillStyle = 'rgba(255,255,255,0.92)';
    x.font = '500 40px ' + V.FONT_SANS;
    x.fillText('2026 农文旅融合高质量发展学术研讨会', 270, 268);

    x.strokeStyle = 'rgba(255,255,255,0.45)';
    x.lineWidth = 2;
    x.beginPath();
    x.moveTo(270, 330);
    x.lineTo(1140, 330);
    x.stroke();

    x.fillStyle = 'rgba(255,255,255,0.75)';
    x.font = '400 30px ' + V.FONT_SANS;
    x.fillText('山东国际会展中心 · 国际会议中心　｜　2026.12.18—19', 270, 378);

    x.fillStyle = 'rgba(255,255,255,0.14)';
    V.drawEmblem(x, 980, 560, 190, { color: 'rgba(255,255,255,0.14)', bg: null });

    return V.texture(c);
  };

  /* 展位门头：深藏蓝底白字，只印编号与参展单位 */
  V.boothTexture = function (num, line2) {
    var W = 768, H = 512;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.fillStyle = V.colors.white;
    x.fillRect(0, 0, W, H);

    x.fillStyle = V.colors.accentJ;
    x.fillRect(0, 0, W, 150);
    x.fillStyle = '#FFFFFF';
    x.font = '500 40px ' + V.FONT_SANS;
    x.textAlign = 'left';
    x.textBaseline = 'middle';
    x.fillText('展位', 42, 78);
    x.font = '700 96px ' + V.FONT_SERIF;
    x.fillText(num, 150, 74);

    x.strokeStyle = V.colors.warm;
    x.lineWidth = 2;
    x.strokeRect(26, 176, W - 52, H - 250);

    x.fillStyle = V.colors.ink;
    x.font = '700 52px ' + V.FONT_SANS;
    var unit = line2 || '参展单位';
    x.fillText(unit, 54, 258);

    x.fillStyle = V.colors.heqingL;
    x.font = '400 27px ' + V.FONT_SANS;
    x.fillText('齐鲁农文旅运营成果与非遗活化展', 54, 330);

    x.fillStyle = V.colors.accentJ;
    x.fillRect(54, 366, 90, 3);
    x.fillStyle = V.colors.accentQ;
    x.font = '500 24px ' + V.FONT_SANS;
    x.fillText('2026.12.18—19', 54, 408);

    V.drawEmblem(x, W - 102, H - 74, 44, { bg: V.colors.white });

    return V.texture(c);
  };

  /* 立牌 / 门头 标识 */
  V.signTexture = function (opt) {
    opt = opt || {};
    var W = opt.w || 512;
    var H = opt.h || 768;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.fillStyle = opt.bg || V.colors.ink;
    x.fillRect(0, 0, W, H);

    x.strokeStyle = opt.border || V.colors.warm;
    x.lineWidth = 6;
    x.strokeRect(22, 22, W - 44, H - 44);

    x.textAlign = 'center';
    x.textBaseline = 'middle';

    var top = opt.top || '';
    if (top) {
      x.fillStyle = opt.topColor || V.colors.warm;
      x.font = '600 ' + Math.round(W * 0.062) + 'px ' + V.FONT_SANS;
      x.fillText(top, W / 2, H * 0.17);
    }

    var lines = opt.lines || [];
    x.fillStyle = opt.fg || '#FFFFFF';
    var size = opt.size || Math.round(W * 0.14);
    x.font = '700 ' + size + 'px ' + (opt.serif ? V.FONT_SERIF : V.FONT_SANS);
    var startY = H * (lines.length > 1 ? 0.42 : 0.5);
    var gap = size * 1.34;
    for (var i = 0; i < lines.length; i++) {
      x.fillText(lines[i], W / 2, startY + i * gap);
    }

    if (opt.sub) {
      x.fillStyle = opt.subColor || 'rgba(255,255,255,0.8)';
      x.font = '400 ' + Math.round(W * 0.072) + 'px ' + V.FONT_SANS;
      x.fillText(opt.sub, W / 2, startY + lines.length * gap + size * 0.2);
    }

    if (opt.arrow) {
      var ay = H * 0.86;
      x.strokeStyle = opt.fg || '#FFFFFF';
      x.lineWidth = 12;
      x.lineCap = 'round';
      x.lineJoin = 'round';
      x.beginPath();
      x.moveTo(W * 0.36, ay + 20);
      x.lineTo(W / 2, ay - 24);
      x.lineTo(W * 0.64, ay + 20);
      x.stroke();
    }

    return V.texture(c);
  };

  /* 场景标注（悬浮文字） */
  V.labelTexture = function (text, sub) {
    var W = 512, H = sub ? 150 : 112;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.clearRect(0, 0, W, H);

    x.fillStyle = 'rgba(255,255,255,0.96)';
    roundRect(x, 4, 4, W - 8, H - 8, 12);
    x.fill();
    x.strokeStyle = 'rgba(195,201,209,0.95)';
    x.lineWidth = 2;
    x.stroke();

    x.fillStyle = V.colors.accentJ;
    roundRect(x, 4, 4, 12, H - 8, 6);
    x.fill();

    x.textAlign = 'left';
    x.textBaseline = 'middle';
    x.fillStyle = V.colors.ink;
    x.font = '700 40px ' + V.FONT_SANS;
    x.fillText(text, 34, sub ? H * 0.38 : H / 2);

    if (sub) {
      x.fillStyle = V.colors.ink2;
      x.font = '400 24px ' + V.FONT_SANS;
      x.fillText(sub, 34, H * 0.74);
    }
    return V.texture(c);
  };

  V.makeLabel = function (text, sub, opt) {
    opt = opt || {};
    var tex = V.labelTexture(text, sub);
    var mat = new THREE.SpriteMaterial({
      map: tex,
      transparent: true,
      depthTest: true,
      depthWrite: false
    });
    var sp = new THREE.Sprite(mat);
    var w = opt.width || (sub ? 2.7 : 2.4);
    var h = w * (sub ? 150 / 512 : 112 / 512);
    sp.scale.set(w * 1, h, 1);
    sp.userData.baseW = w;
    sp.userData.baseH = h;
    sp.renderOrder = 30;
    if (opt.info) sp.userData.info = opt.info;
    return sp;
  };

  /* 席卡：纯白卡面，上下深藏蓝回纹带；姓名黑色宋体，单位小字 */
  V.cardTexture = function (text, unit) {
    var W = 512, H = 256;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.fillStyle = V.colors.white;
    x.fillRect(0, 0, W, H);

    x.fillStyle = V.colors.accentJ;
    x.fillRect(0, 0, W, 26);
    x.fillRect(0, H - 26, W, 26);

    /* 回纹带：单线折纹，不描边 */
    x.strokeStyle = 'rgba(255,255,255,0.55)';
    x.lineWidth = 2;
    for (var i = 0; i < 8; i++) {
      var bx = 28 + i * 64;
      x.beginPath();
      x.moveTo(bx, 9); x.lineTo(bx + 18, 9); x.lineTo(bx + 18, 17); x.lineTo(bx + 34, 17);
      x.moveTo(bx, H - 9); x.lineTo(bx + 18, H - 9); x.lineTo(bx + 18, H - 17); x.lineTo(bx + 34, H - 17);
      x.stroke();
    }

    V.drawEmblem(x, W - 54, 66, 22, { bg: V.colors.white });

    x.fillStyle = V.colors.ink;
    x.textAlign = 'center';
    x.textBaseline = 'middle';
    x.font = '700 58px ' + V.FONT_SERIF;
    x.fillText(text, W / 2, H / 2 - 4);

    x.fillStyle = V.colors.heqingL;
    x.font = '400 26px ' + V.FONT_SANS;
    x.fillText(unit || '2026 农文旅融合', W / 2, H / 2 + 48);

    return V.texture(c);
  };

  /* 地面动线箭头 */
  V.arrowTexture = function (text) {
    var W = 512, H = 512;
    var c = V.canvas(W, H);
    var x = c.getContext('2d');
    x.clearRect(0, 0, W, H);
    x.strokeStyle = 'rgba(46,107,168,0.85)';
    x.fillStyle = 'rgba(46,107,168,0.13)';
    x.lineWidth = 20;
    x.lineJoin = 'round';
    x.beginPath();
    x.moveTo(W / 2, H * 0.22);
    x.lineTo(W * 0.76, H * 0.6);
    x.lineTo(W * 0.585, H * 0.6);
    x.lineTo(W * 0.585, H * 0.9);
    x.lineTo(W * 0.415, H * 0.9);
    x.lineTo(W * 0.415, H * 0.6);
    x.lineTo(W * 0.24, H * 0.6);
    x.closePath();
    x.fill();
    x.stroke();
    if (text) {
      x.save();
      x.translate(W * 0.28, H * 0.5);
      x.rotate(-Math.PI / 2);
      x.fillStyle = V.colors.ink;
      x.font = '700 40px ' + V.FONT_SANS;
      x.textAlign = 'center';
      x.textBaseline = 'middle';
      x.fillText(text, 0, 0);
      x.restore();
    }
    return V.texture(c);
  };

  /* ---------------- 基础几何 ---------------- */
  V.box = function (parent, w, h, d, mat, x, y, z, opt) {
    opt = opt || {};
    var m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    if (opt.ry) m.rotation.y = opt.ry;
    if (opt.rx) m.rotation.x = opt.rx;
    if (opt.rz) m.rotation.z = opt.rz;
    m.castShadow = opt.cast !== false;
    m.receiveShadow = opt.receive !== false;
    if (opt.name) m.name = opt.name;
    if (opt.userData) m.userData = opt.userData;
    parent.add(m);
    return m;
  };

  V.cyl = function (parent, rt, rb, h, seg, mat, x, y, z, opt) {
    opt = opt || {};
    var m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg || 20), mat);
    m.position.set(x, y, z);
    if (opt.ry) m.rotation.y = opt.ry;
    if (opt.rx) m.rotation.x = opt.rx;
    if (opt.rz) m.rotation.z = opt.rz;
    m.castShadow = opt.cast !== false;
    m.receiveShadow = opt.receive !== false;
    parent.add(m);
    return m;
  };

  V.sphere = function (parent, r, mat, x, y, z, opt) {
    opt = opt || {};
    var m = new THREE.Mesh(new THREE.SphereGeometry(r, opt.seg || 16, opt.seg || 12), mat);
    m.position.set(x, y, z);
    if (opt.sx) m.scale.x = opt.sx;
    if (opt.sy) m.scale.y = opt.sy;
    if (opt.sz) m.scale.z = opt.sz;
    m.castShadow = opt.cast !== false;
    parent.add(m);
    return m;
  };

  V.plane = function (parent, w, h, mat, x, y, z, opt) {
    opt = opt || {};
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    if (opt.rx != null) m.rotation.x = opt.rx;
    if (opt.ry) m.rotation.y = opt.ry;
    if (opt.rz) m.rotation.z = opt.rz;
    m.castShadow = false;
    m.receiveShadow = opt.receive !== false;
    parent.add(m);
    return m;
  };

  V.texturedPlane = function (parent, tex, w, h, x, y, z, opt) {
    opt = opt || {};
    var mat = new THREE.MeshBasicMaterial({
      map: tex,
      transparent: !!opt.transparent,
      side: opt.side || THREE.FrontSide,
      depthWrite: opt.depthWrite !== false
    });
    var m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    m.position.set(x, y, z);
    if (opt.rx != null) m.rotation.x = opt.rx;
    if (opt.ry) m.rotation.y = opt.ry;
    if (opt.rz) m.rotation.z = opt.rz;
    m.renderOrder = opt.renderOrder || 1;
    parent.add(m);
    return m;
  };

  /* 不可见点击区域 */
  V.hotspot = function (parent, opt) {
    var geo = new THREE.BoxGeometry(opt.w, opt.h, opt.d);
    var mat = new THREE.MeshBasicMaterial({
      transparent: true,
      opacity: 0.001,
      depthWrite: false
    });
    var m = new THREE.Mesh(geo, mat);
    m.position.set(opt.x, opt.y, opt.z);
    m.userData.isHotspot = true;
    m.userData.info = opt.info;
    parent.add(m);
    return m;
  };

  V.addLightRig = function (scene, opt) {
    opt = opt || {};
    var hemi = new THREE.HemisphereLight(0xffffff, opt.ground || 0xd3d8df, opt.hemi == null ? 0.62 : opt.hemi);
    scene.add(hemi);

    var sun = new THREE.DirectionalLight(0xffffff, opt.sun == null ? 0.9 : opt.sun);
    sun.position.set(opt.sx || 10, opt.sy || 20, opt.sz || 12);
    sun.castShadow = true;
    sun.shadow.mapSize.width = 2048;
    sun.shadow.mapSize.height = 2048;
    sun.shadow.camera.left = -26;
    sun.shadow.camera.right = 26;
    sun.shadow.camera.top = 26;
    sun.shadow.camera.bottom = -26;
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 80;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.02;
    scene.add(sun);
    return { hemi: hemi, sun: sun };
  };
})();