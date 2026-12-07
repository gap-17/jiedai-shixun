/*!
 * js/app.js —— 集成层：把 UI / Core / Scene 三者接起来
 *
 * 职责边界（本文件只做「接线」，不含剧情、不含样式、不含计分规则）：
 *   1. 启动顺序：Scene.init(#scene-canvas) → UI.mount(#app) → Scene.start()
 *   2. 输入桥接：鼠标横向 / ←→ / A D 转头 → Scene.look()；
 *      数据层声明了多个在场 NPC 时，按 3/4 键切换聚焦（选项键的兜底见 UI）
 *   3. 埋点桥接：呼叫总值班台 → Game.setFlag('deskCalls')，界面上的「切本地缓存」
 *      记录 → Game.setFlag('localCache')（F8 成就的两个触发口径）
 *   4. 生命周期：进入场次时按需启停场景渲染；prefers-reduced-motion 下不跑常驻循环
 *   5. 成绩面板：js/report.js 的实时面板与结算雷达图；模态层（成就墙/结算）打开时让位
 *   6. 交互玩法：js/interact.js 的限时/分流/排序环节，按场次触发，结果写入 Game flag
 *   7. 兜底：任一模块缺失时给出可见提示，不留白屏
 */
(function (window, document) {
  'use strict';

  var CFG = {
    lookPerPx: 0.00085,      /* 鼠标每像素对应的偏航弧度量（约 0.05°/px） */
    lookPerKey: 0.035,       /* 方向键单次偏航弧度量（约 2°） */
    lookKeyRepeat: 16,       /* 按住方向键时的最小间隔 ms */
    cardMinMs: 1400          /* 入场卡至少停留时长，防止一闪而过 */
  };

  var APP = {
    booted: false,
    sceneReady: false,
    uiReady: false,
    sceneOn: false,
    reduced: false,
    yawKeyAt: 0,
    cardAt: 0,
    npcNames: [],
    focusIdx: -1,
    hint: null,
    reportReady: false,
    interactReady: false,
    ixDone: {},          /* 已执行过的交互环节（按 id），一次流程只跑一次 */
    modalDepth: 0        /* 模态层打开计数，>0 时成绩面板让位 */
  };

  /* ---------------------------------------------------------------- 工具 */

  function byId(id) { return document.getElementById(id); }

  function hasApi(obj, name) {
    return !!obj && typeof obj[name] === 'function';
  }

  function prefersReduced() {
    try {
      return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    } catch (e) {
      return false;
    }
  }

  function showFallback(msg) {
    var app = byId('app');
    if (!app) return;
    var box = byId('boot-fallback');
    if (!box) {
      box = document.createElement('div');
      box.id = 'boot-fallback';
      box.className = 'screen';
      box.setAttribute('role', 'alert');
      box.style.cssText =
        'position:fixed;inset:0;z-index:99;display:flex;align-items:center;justify-content:center;' +
        'background:#12305C;color:#FFFFFF;font-size:15px;line-height:1.9;padding:32px;text-align:center;';
      app.appendChild(box);
    }
    box.textContent = msg;
  }

  /* ------------------------------------------------------------ 场景接线 */

  function initScene() {
    var canvas = byId('scene-canvas');
    if (!canvas || !hasApi(window.Scene, 'init')) {
      APP.sceneReady = false;
      return;
    }
    try {
      APP.sceneReady = window.Scene.init(canvas) !== false;
    } catch (e) {
      APP.sceneReady = false;
      if (window.console) window.console.warn('[app] Scene.init 失败，降级为纯界面模式', e);
    }
    if (APP.sceneReady && hasApi(window.Scene, 'resize')) {
      try { window.Scene.resize(); } catch (e2) { /* 尺寸自适应失败不影响游戏 */ }
    }
  }

  function startScene() {
    if (!APP.sceneReady || APP.sceneOn) return;
    APP.sceneOn = true;
    if (hasApi(window.Scene, 'start')) {
      try { window.Scene.start(); } catch (e) { /* 渲染循环失败时保留静态帧 */ }
    }
  }

  function stopScene() {
    if (!APP.sceneReady || !APP.sceneOn) return;
    APP.sceneOn = false;
    if (hasApi(window.Scene, 'stop')) {
      try { window.Scene.stop(); } catch (e) { /* 忽略 */ }
    }
  }

  /* 取当前场次里「有哪些人站在现场」——用于聚焦切换 */
  function npcNamesOfScene() {
    var d = window.GAME_DATA, st = window.Game && window.Game.state;
    if (!d || !st) return [];
    var scene = null, i;
    var list = d.scenes || [];
    for (i = 0; i < list.length; i++) if (list[i].id === st.sceneId) { scene = list[i]; break; }
    if (!scene) return [];
    var steps = (st.bonusId && scene.bonus && scene.bonus.steps) ? scene.bonus.steps : scene.steps || [];
    var out = [], seen = {}, npcs = d.npcs || {};
    for (i = 0; i < steps.length; i++) {
      var code = steps[i] && steps[i].npc;
      if (!code || seen[code]) continue;
      seen[code] = 1;
      out.push((npcs[code] && npcs[code].name) || code);
    }
    return out;
  }

  function cycleFocus() {
    if (!APP.sceneReady || !hasApi(window.Scene, 'focus')) return;
    if (!APP.npcNames.length) APP.npcNames = npcNamesOfScene();
    if (!APP.npcNames.length) return;
    APP.focusIdx = (APP.focusIdx + 1) % (APP.npcNames.length + 1);
    var target = APP.focusIdx >= APP.npcNames.length ? null : APP.npcNames[APP.focusIdx];
    try { window.Scene.focus(target); } catch (e) { /* 聚焦失败退回默认视角 */ }
  }

  /* ------------------------------------------------------------ 输入接线 */

  function onMouseMove(e) {
    if (!APP.sceneReady || !APP.sceneOn) return;
    if (typeof e.movementX !== 'number' || !e.movementX) return;
    try { window.Scene.look(e.movementX * CFG.lookPerPx); } catch (err) { /* 忽略 */ }
  }

  function isTypingTarget(el) {
    if (!el) return false;
    var tag = (el.tagName || '').toUpperCase();
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function onKeyDown(e) {
    if (isTypingTarget(e.target)) return;
    var k = e.key;

    /* T：打开「三维会场」（作业二 three.js 实时场景） */
    if (k === 't' || k === 'T') {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (openVenue3D()) e.preventDefault();
      return;
    }

    /* G：随时打开「会场实录」图集（作业二方案实景图） */
    if (k === 'g' || k === 'G') {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (openGallery()) e.preventDefault();
      return;
    }

    if (k !== 'ArrowLeft' && k !== 'ArrowRight' && k !== 'a' && k !== 'A' && k !== 'd' && k !== 'D'
      && k !== '3' && k !== '4') return;

    if (k === '3' || k === '4') {
      /* 3/4 键的归属交给 UI（选项卡有 3 个座位）；UI 未消费时才做聚焦切换 */
      if (e.defaultPrevented) return;
      cycleFocus();
      return;
    }

    if (!APP.sceneReady || !APP.sceneOn) return;
    var now = Date.now();
    if (now - APP.yawKeyAt < CFG.lookKeyRepeat) return;
    APP.yawKeyAt = now;
    var dir = (k === 'ArrowLeft' || k === 'a' || k === 'A') ? -1 : 1;
    try { window.Scene.look(dir * CFG.lookPerKey); } catch (e2) { /* 忽略 */ }
    e.preventDefault();
  }

  /* ------------------------------------------------------------ 埋点接线 */

  function bindFlags() {
    var g = window.Game;
    if (!g) return;

    /* F8 口径一：呼叫过总值班台。core 内部已记 calledDesk，这里只补计数，不覆盖其判定 */
    if (hasApi(g, 'on')) {
      try {
        g.on('callDesk', function () {
          if (hasApi(g, 'setFlag')) g.setFlag('deskCalls', (Number(g.flag && g.flag('deskCalls')) || 0) + 1);
        });
      } catch (e) { /* 事件缺失不影响主流程 */ }
    }

    /* F8 口径二：界面上的「记录到本地缓存」按钮。UI 若实现了该按钮，会派发此事件 */
    document.addEventListener('gate:local-cache', function () {
      if (hasApi(g, 'setFlag')) g.setFlag('localCache', 1);
    });
  }

  /* ------------------------------------------------------------ 事件接线 */

  function onSceneStart() {
    APP.cardAt = Date.now();
    APP.focusIdx = -1;
    APP.npcNames = [];
    if (APP.reduced) {
      /* 降级动效：不跑常驻循环，只出一帧静态画面 */
      if (APP.sceneReady && hasApi(window.Scene, 'renderOnce')) {
        try { window.Scene.renderOnce(); } catch (e) { /* 忽略 */ }
      }
      stopScene();
      return;
    }
    startScene();
  }

  function onGameEnd() {
    stopScene();
  }

  function bindGameEvents() {
    var g = window.Game;
    if (!g || !hasApi(g, 'on')) return;
    try {
      g.on('sceneStart', function () { onSceneStart(); syncReport(); maybeRunInteract(); });
      g.on('bonusStart', onSceneStart);
      g.on('gameEnd', function () { onGameEnd(); syncReport(); });
      g.on('reset', function () {
        APP.focusIdx = -1;
        APP.npcNames = [];
        APP.ixDone = {};
        syncReport();
      });
      ["answered", "stepShow", "next", "sceneEnd", "callDesk", "achievement", "load"]
        .forEach(function (ev) { g.on(ev, syncReport); });
    } catch (e) { /* 忽略 */ }
  }

  /* ------------------------------------------------------------ 成绩面板 */

  /* report.js 可能不存在（旧版本/裁剪版），全部调用都做存在性判断 */
  function initReport() {
    var R = window.Report;
    if (!hasApi(R, 'mount')) return;
    var root = byId('app') || document.body;
    try {
      R.mount({ root: root, game: window.Game });
      APP.reportReady = true;
      syncReport();
    } catch (e) {
      if (window.console) window.console.warn('[app] Report.mount 失败', e);
    }
  }

  function syncReport() {
    var R = window.Report, g = window.Game;
    if (!APP.reportReady || !hasApi(R, 'update')) return;
    try { R.update(g && g.state ? g.state : {}); } catch (e) { /* 面板异常不影响游戏 */ }
  }

  /* 模态层让位：成就墙、结算页打开时收起实时面板，关闭后恢复 */
  function reportLayer(open) {
    var R = window.Report;
    if (!APP.reportReady) return;
    APP.modalDepth = Math.max(0, APP.modalDepth + (open ? 1 : -1));
    var hide = APP.modalDepth > 0;
    try {
      if (hasApi(R, 'setModal') || hasApi(R, 'hideForModal')) {
        (R.setModal || R.hideForModal).call(R, hide);
      } else if (hide && hasApi(R, 'panelToggle')) {
        R.panelToggle(false);
      }
    } catch (e) { /* 忽略 */ }
  }

  /* 监听成就墙 / 结算层的显隐，把实时面板挡在它们后面 */
  function watchModals() {
    var app = byId('app');
    if (!app || typeof window.MutationObserver !== 'function') return;
    var seen = { summary: false, wall: false };
    var mo = new window.MutationObserver(function () {
      // 关键：观察者的回调绝不能回写自己正在观察的子树。
      // 面板（.rp-layer）也挂在 #app 下，回调里若再调 syncReport → Report.update 改面板 class，
      // 就会立刻再次命中本观察者，形成无限自激循环把主线程钉死（实测点击一次阻塞 30–60 秒）。
      // 因此这里只读取模态层的状态，写操作一律交给显隐的发起方。
      var sum = app.querySelector('.layer.summary');
      var wall = app.querySelector('.layer.wall');
      [['summary', sum], ['wall', wall]].forEach(function (pair) {
        var key = pair[0], el = pair[1];
        if (!el) return;
        var vis = !el.hasAttribute('hidden') && el.className.indexOf('is-hidden') < 0;
        if (vis === seen[key]) return;
        seen[key] = vis;
        reportLayer(vis);
      });
    });
    try { mo.observe(app, { attributes: true, subtree: true, attributeFilter: ['class', 'hidden'] }); } catch (e) { /* 忽略 */ }
  }

  /* ------------------------------------------------------------ 交互玩法 */

  /* 场次 → 交互环节。id 用于去重；每次「重来」清空 APP.ixDone */
  var IX_PLAN = {
    'S2': { kind: 'queue', id: 'queue-s2', opts: { title: '代表通道开始排队', desc: '在倒计时内把到场的代表依次扫码发证，队伍不能积压。' } },
    'S3': { kind: 'order', id: 'order-s3', opts: { title: '贵宾按序落位', desc: '按 1—9 号顺序把贵宾依次引至第一排，不集中簇拥。' } },
    'S4': { kind: 'sort', id: 'sort-s4', opts: { title: '参会资料分流', desc: '按证件类别把资料分到对应的通道与工位。' } }
  };

  function maybeRunInteract() {
    var g = window.Game, I = window.Interact;
    if (!APP.interactReady || !hasApi(I, 'run')) return;
    var st = g && g.state;
    if (!st || !st.sceneId) return;
    var plan = IX_PLAN[st.sceneId];
    if (!plan || APP.ixDone[plan.id]) return;
    if (APP.modalDepth > 0) return;              /* 有模态层时不要抢焦点 */
    APP.ixDone[plan.id] = true;
    try {
      I.run(plan.kind, plan.opts, function (res) {
        /* 结果已由 interact.js 写入 Game flag，这里只做一次面板刷新与提示 */
        syncReport();
        if (window.console && res) window.console.info('[app] 交互完成', res.id, res.outcome);
      });
    } catch (e) {
      if (window.console) window.console.warn('[app] Interact.run 失败', e);
    }
  }

  function initInteract() {
    if (!hasApi(window.Interact, 'run')) return;
    APP.interactReady = true;
  }

  /* 会场实录：作业二的方案实景图集，HUD「会场实录」按钮与 G 键共用 */
  function initGallery() {
    var G = window.GalleryUI;
    if (!hasApi(G, 'mount')) return;
    try {
      G.mount({ game: window.Game });
      APP.galleryReady = true;
    } catch (e) {
      if (window.console) window.console.warn('[app] GalleryUI.mount 失败', e);
    }
  }

  function initVenue3D() {
    var V = window.Venue3D;
    if (!hasApi(V, 'mount')) return;
    try {
      V.mount({ src: 'assets/3d/index.html' });
      APP.venueReady = true;
    } catch (e) {
      if (window.console) window.console.warn('[app] Venue3D.mount 失败', e);
    }
  }

  function openVenue3D() {
    var V = window.Venue3D;
    if (!hasApi(V, 'open')) return false;
    V.open();
    return true;
  }

  function openGallery() {
    var G = window.GalleryUI;
    if (!hasApi(G, 'open')) return false;
    var st = window.Game && window.Game.state;
    G.open({ sceneId: (st && st.sceneId) || null });
    return true;
  }

  /* ------------------------------------------------------------ 启动 */

  function boot() {
    if (APP.booted) return;
    APP.booted = true;
    APP.reduced = prefersReduced();

    if (!window.GAME_DATA) {
      showFallback('剧本数据 js/data.js 未能加载。请确认 index.html 与本目录的 js 文件夹在同一层。');
      return;
    }

    initScene();

    var app = byId('app');
    if (app && hasApi(window.UI, 'mount')) {
      try {
        window.UI.mount(app);
        APP.uiReady = true;
      } catch (e) {
        if (window.console) window.console.warn('[app] UI.mount 失败', e);
      }
    }
    if (!APP.uiReady) {
      showFallback('界面层 js/ui.js 未能初始化。请检查文件是否完整，或换用 Chrome / Edge 打开。');
      return;
    }

    initReport();
    initInteract();
    initGallery();
    initVenue3D();
    bindGameEvents();
    bindFlags();
    watchModals();
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('beforeunload', function () {
      if (hasApi(window.Game, 'save')) { try { window.Game.save(); } catch (e) { /* 关闭时存不上不影响 */ } }
    });

    /* 开场页就先把会场画出来：玩家一进来就站在现场 */
    if (APP.sceneReady && hasApi(window.Scene, 'setScene')) {
      try {
        window.Scene.setScene('station', { title: '济南西站', subtitle: '2026-12-17 13:40' });
        if (APP.reduced && hasApi(window.Scene, 'renderOnce')) window.Scene.renderOnce();
      } catch (e2) { /* 忽略 */ }
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }

  /* 供 QA / 控制台调试 */
  window.App = {
    boot: boot,
    cycleFocus: cycleFocus,
    syncReport: syncReport,
    runInteract: maybeRunInteract,
    state: function () {
      return {
        booted: APP.booted, uiReady: APP.uiReady, sceneReady: APP.sceneReady,
        sceneOn: APP.sceneOn, reduced: APP.reduced, focusIdx: APP.focusIdx,
        npcs: APP.npcNames.slice(),
        reportReady: APP.reportReady, interactReady: APP.interactReady,
        ixDone: Object.keys(APP.ixDone), modalDepth: APP.modalDepth
      };
    }
  };

})(window, document);