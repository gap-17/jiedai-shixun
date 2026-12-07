/*!
 * js/ui.js —— 会场接待实训（第一人称）界面渲染与交互层
 *
 * 职责：全部 DOM 渲染与交互。开场页 / HUD / 台词打字机 / 选项卡 / 反馈条 /
 *       呼叫总值班台 / 成就弹窗 / 结算页 / 成就墙 / 菜单 / 键盘 1-2-3-Enter-Esc。
 *
 * 依赖（全部可选，缺失时静默降级，不抛错）：
 *   window.GAME_DATA  数据（剧本、成就、人物）
 *   window.Game       状态机（start / answer / next / callDesk / reset / rank / on / state）
 *   window.Scene      场景渲染器（setScene(sceneBg, {npcs, title, subtitle})）
 *
 * 约定：本文件不写任何剧情文本；除 TEXT 里的界面词外，所有文字来自 GAME_DATA。
 *       所有文字一律用 textContent 写入，不使用 innerHTML。
 */
(function () {
  'use strict';

  /* ==========================================================================
   * 0. 界面词表（全部为界面用语，共 10 条；剧情文本严禁写在此处）
   * ========================================================================== */
  /* 数据缺 deskHint 时的兜底提示（不写剧情，只说明操作） */
  var LOCK_FALLBACK = '这一步要先按「呼叫总值班台」，呼叫完再回来作答。';

  var TEXT = {
    start: '上岗',
    cont: '继续',
    restart: '重来',
    wall: '成就墙',
    desk: '呼叫总值班台',
    menu: '设置',
    gallery: '会场实录',
    venue: '三维会场',
    unknown: '？？？',
    correct: '处置得当',
    plausible: '差一步',
    wrong: '这样不行'
  };

  /* 判定档位 → 界面词 */
  var TIER_WORD = { correct: TEXT.correct, plausible: TEXT.plausible, wrong: TEXT.wrong };

  /* 数据未给出 delta 时的兜底分值（与 02 号成就清单 §1 一致） */
  var FALLBACK_DELTA = { correct: 10, plausible: 0, wrong: -8 };

  /* 评级兜底线（与 02 号 §1 一致），Game.rank 可用时以 Game 为准 */
  var RANK_LINES = [[285, 'S'], [240, 'A'], [180, 'B'], [120, 'C']];

  /* 头像纯色块取色（品牌五色，见 04 号 §1） */
  var NPC_COLORS = ['#12305C', '#2E6BA8', '#183159', '#5A6B80', '#1B3F6E'];

  /* ==========================================================================
   * 1. 运行时状态
   * ========================================================================== */
  var M = {
    root: null,
    el: {},
    mounted: false,
    bound: false,

    screen: 'intro',      // intro | game | summary | wall
    baseScreen: 'game',   // 成就墙叠加在下层哪个屏幕上

    scene: null,
    step: null,
    stepId: '',
    order: [],            // 当前展示顺序 [{key, text, raw, index}]
    orderStepId: '',      // 打乱结果所属的决策点（同一决策点内顺序不变）
    prevCorrectIndex: -1, // 上一个决策点 correct 落在第几位（0 起）
    picker: null,         // correct 位置抽签器（口袋算法）

    answered: false,      // 当前决策点是否已提交
    feedbackStepId: '',   // 已经渲染过反馈的决策点
    lockedShown: false,   // 当前是否停在被锁提示上
    deskCalled: false,    // 本决策点是否已呼叫总值班台

    typing: null,
    typed: 0,
    fullLine: '',
    lastLine: '',

    syncedScene: '',
    syncedNpc: '',
    cardSceneId: '',
    cardTimer: null,

    toastQueue: [],
    toastBusy: false,
    toasted: {},          // 已弹过的成就代码，避免重复
    achSeen: {},          // 本地镜像：已解锁成就代码（core 未及时回写时的兜底）
    menuOpen: false
  };
  M.picker = createPicker(Math.random);

  /* ==========================================================================
   * 2. 小工具（全部防御式，数据缺字段不抛错）
   * ========================================================================== */
  function data() {
    return (typeof window !== 'undefined' && window.GAME_DATA) ? window.GAME_DATA : {};
  }

  function arr(v) {
    return Array.isArray(v) ? v : [];
  }

  function txt(v, fb) {
    if (typeof v === 'string' && v !== '') return v;
    if (typeof v === 'number' && isFinite(v)) return String(v);
    return (fb === undefined ? '' : fb);
  }

  function num(v, fb) {
    return (typeof v === 'number' && isFinite(v)) ? v : fb;
  }

  /* 建节点：文字一律走 textContent */
  function mk(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined && text !== null) n.textContent = String(text);
    return n;
  }

  function setText(node, v) {
    if (node) node.textContent = (v === undefined || v === null) ? '' : String(v);
  }

  function setAttr(node, k, v) {
    if (node) node.setAttribute(k, String(v));
  }

  /* 显隐：同时用 hidden 属性、is-hidden 类和内联 display，保证任何样式表下都正确 */
  function toggleLayer(node, on) {
    if (!node) return;
    if (on) {
      node.removeAttribute('hidden');
      node.classList.remove('is-hidden');
      node.style.display = '';
    } else {
      node.setAttribute('hidden', 'hidden');
      node.classList.add('is-hidden');
      node.style.display = 'none';
    }
  }

  /* 调用 Game 的方法；无 Game / 无该方法 / 抛错都返回 null */
  function call(name, args) {
    var g = (typeof window !== 'undefined') ? window.Game : null;
    if (!g || typeof g[name] !== 'function') return null;
    try {
      return g[name].apply(g, args || []);
    } catch (e) {
      if (window.console && window.console.warn) window.console.warn('[ui] Game.' + name + ' failed', e);
      return null;
    }
  }

  function snapshot() {
    var g = (typeof window !== 'undefined') ? window.Game : null;
    return (g && g.state) ? g.state : null;
  }

  function raf(fn) {
    if (window.requestAnimationFrame) return window.requestAnimationFrame(fn);
    return setTimeout(fn, 16);
  }

  /* ==========================================================================
   * 3. 选项随机排列（A3 证据）
   *
   * 规则：三个选项随机排列；correct 不得连续两次落在第 1 位。
   * 实现：正确位置用「口袋抽签」——每次把 [0,1,2] 洗牌装袋，逐个取出；
   *       若上一个决策点 correct 排在 0（第 1 位），本次跳过 0，从剩下的
   *       {1,2} 里按袋中顺序取，因此绝不会连续两次排第一，同时保证整局里
   *       0 / 1 / 2 三个位置都被抽到（05 号 §7 第 3 条要求）。
   * 可测：UI._internal.createPicker(rand) 可注入伪随机数生成器。
   * ========================================================================== */
  function shuffled(list, rand) {
    var a = list.slice(), i, j, t;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(rand() * (i + 1));
      t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  function createPicker(rand) {
    var rnd = rand || Math.random;
    var bag = [];
    return function next(prevCorrectIndex) {
      var forbid = (prevCorrectIndex === 0) ? 0 : -1;
      var i;

      if (forbid < 0) {
        if (!bag.length) bag = shuffled([0, 1, 2], rnd);
        return bag.shift();
      }
      /* 上一个决策点 correct 排第 1，本次从 {1,2} 里取 */
      for (i = 0; i < bag.length; i++) {
        if (bag[i] !== forbid) return bag.splice(i, 1)[0];
      }
      bag = shuffled([0, 1, 2], rnd);
      for (i = 0; i < bag.length; i++) {
        if (bag[i] !== forbid) return bag.splice(i, 1)[0];
      }
      return 1; /* 不可达：袋中一定有非 forbid 项 */
    };
  }

  /* 把 correct 放到指定位置，其余两个随机填充剩下两个位置 */
  function arrangeOptions(options, correctIndex, rand) {
    var rnd = rand || Math.random;
    var list = arr(options), i, o;
    var correct = null, rest = [];
    for (i = 0; i < list.length; i++) {
      o = list[i];
      if (o && o.key === 'correct') correct = o;
      else if (o) rest.push(o);
    }
    if (!correct) return list.slice(); /* 数据不符合 schema 时不打乱，避免丢选项 */
    rest = shuffled(rest, rnd);
    var out = [], cursor = 0;
    for (i = 0; i < list.length; i++) {
      out.push(i === correctIndex ? correct : rest[cursor++]);
    }
    return out;
  }

  /* ==========================================================================
   * 4. 会徽（内联 SVG，逐节点创建，不使用 innerHTML）
   * ========================================================================== */
  var SVG_NS = 'http://www.w3.org/2000/svg';

  function svgEl(tag) {
    return document.createElementNS(SVG_NS, tag);
  }

  function svgPath(d, filled) {
    var p = svgEl('path');
    p.setAttribute('d', d);
    if (filled) {
      p.setAttribute('fill', 'currentColor');
    } else {
      p.setAttribute('fill', 'none');
      p.setAttribute('stroke', 'currentColor');
      p.setAttribute('stroke-width', '7.2');
      p.setAttribute('stroke-linecap', 'square');
      p.setAttribute('stroke-linejoin', 'miter');
    }
    return p;
  }

  function makeLogo(cls) {
    var svg = svgEl('svg');
    svg.setAttribute('viewBox', '0 0 120 120');
    svg.setAttribute('class', cls || 'logo');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('focusable', 'false');

    var rect = svgEl('rect');
    rect.setAttribute('x', '20');
    rect.setAttribute('y', '20');
    rect.setAttribute('width', '80');
    rect.setAttribute('height', '80');
    rect.setAttribute('fill', 'none');
    rect.setAttribute('stroke', 'currentColor');
    rect.setAttribute('stroke-width', '7.2');

    svg.appendChild(rect);
    svg.appendChild(svgPath('M60 20v70', false));
    svg.appendChild(svgPath('M20 60h84q10 0 14-12', false));
    svg.appendChild(svgPath('M81 67h19v33H67V81z', true));
    return svg;
  }

  /* ==========================================================================
   * 5. 建 DOM
   * ========================================================================== */
  function buildIntro(root) {
    var layer = mk('section', 'layer intro');
    var inner = mk('div', 'intro-inner');
    var logoWrap = mk('div', 'intro-logo');
    logoWrap.appendChild(makeLogo('logo logo--lg'));

    M.el.introTitle = mk('h1', 'intro-title');
    M.el.introSubtitle = mk('p', 'intro-subtitle');
    M.el.introMeta = mk('ul', 'intro-meta');
    M.el.introPrologue = mk('div', 'intro-prologue');

    M.el.btnStart = mk('button', 'btn-start', TEXT.start);
    M.el.btnStart.type = 'button';
    M.el.btnStart.addEventListener('click', startGame);

    inner.appendChild(logoWrap);
    inner.appendChild(M.el.introTitle);
    inner.appendChild(M.el.introSubtitle);
    inner.appendChild(M.el.introMeta);
    inner.appendChild(M.el.introPrologue);
    inner.appendChild(M.el.btnStart);
    layer.appendChild(inner);
    root.appendChild(layer);
    M.el.intro = layer;
  }

  function buildGame(root) {
    var layer = mk('section', 'layer game');

    /* ---- HUD ---- */
    var hud = mk('header', 'hud');

    var left = mk('div', 'hud-left');
    var logoWrap = mk('span', 'hud-logo');
    logoWrap.appendChild(makeLogo('logo logo--sm'));
    M.el.hudSceneId = mk('span', 'hud-scene-id');
    M.el.hudSceneName = mk('span', 'hud-scene-name');
    left.appendChild(logoWrap);
    left.appendChild(M.el.hudSceneId);
    left.appendChild(M.el.hudSceneName);

    var mid = mk('div', 'hud-mid');
    M.el.hudTime = mk('span', 'hud-time');
    M.el.hudPlace = mk('span', 'hud-place');
    mid.appendChild(M.el.hudTime);
    mid.appendChild(M.el.hudPlace);

    var right = mk('div', 'hud-right');
    M.el.hudScore = mk('span', 'hud-score');
    M.el.hudPost = mk('span', 'hud-post');
    M.el.btnGallery = mk('button', 'btn-gallery', TEXT.gallery);
    M.el.btnGallery.type = 'button';
    M.el.btnGallery.addEventListener('click', onGallery);
    M.el.btnVenue = mk('button', 'btn-gallery btn-venue', TEXT.venue);
    M.el.btnVenue.type = 'button';
    M.el.btnVenue.addEventListener('click', onVenue);
    M.el.btnMenu = mk('button', 'btn-menu', TEXT.menu);
    M.el.btnMenu.type = 'button';
    M.el.btnMenu.addEventListener('click', openMenu);
    right.appendChild(M.el.hudScore);
    right.appendChild(M.el.hudPost);
    right.appendChild(M.el.btnGallery);
    right.appendChild(M.el.btnVenue);
    right.appendChild(M.el.btnMenu);

    hud.appendChild(left);
    hud.appendChild(mid);
    hud.appendChild(right);

    /* ---- 进度条 ---- */
    var progress = mk('div', 'progress');
    M.el.progressFill = mk('div', 'progress-fill');
    M.el.progressText = mk('span', 'progress-text');
    progress.appendChild(M.el.progressFill);
    progress.appendChild(M.el.progressText);

    /* ---- 入场卡 ---- */
    var card = mk('div', 'scene-card is-hidden');
    M.el.cardId = mk('span', 'scene-card-id');
    M.el.cardName = mk('h2', 'scene-card-name');
    M.el.cardMeta = mk('p', 'scene-card-meta');
    M.el.cardBrief = mk('p', 'scene-card-brief');
    card.appendChild(M.el.cardId);
    card.appendChild(M.el.cardName);
    card.appendChild(M.el.cardMeta);
    card.appendChild(M.el.cardBrief);

    /* ---- 舞台：台词 / 选项 / 反馈 ---- */
    var stage = mk('div', 'stage');

    var dialogue = mk('div', 'dialogue');
    M.el.npcAvatar = mk('div', 'npc-avatar');
    M.el.npcAvatar.setAttribute('aria-hidden', 'true');

    var dialogueMain = mk('div', 'dialogue-main');
    var nameRow = mk('div', 'npc-name-row');
    M.el.npcName = mk('span', 'npc-name');
    M.el.npcRole = mk('span', 'npc-role');
    M.el.npcEmotion = mk('span', 'npc-emotion');
    nameRow.appendChild(M.el.npcName);
    nameRow.appendChild(M.el.npcRole);
    nameRow.appendChild(M.el.npcEmotion);

    M.el.dialogueText = mk('p', 'dialogue-text');
    dialogueMain.appendChild(nameRow);
    dialogueMain.appendChild(M.el.dialogueText);

    dialogue.appendChild(M.el.npcAvatar);
    dialogue.appendChild(dialogueMain);
    dialogue.addEventListener('click', skipTyping);

    M.el.options = mk('div', 'options');
    M.el.options.setAttribute('role', 'group');

    var feedback = mk('div', 'feedback is-hidden');
    var fbHead = mk('div', 'feedback-head');
    M.el.deskGate = mk('p', 'desk-gate is-hidden');
    M.el.deskGate.setAttribute('role', 'status');
    M.el.verdict = mk('span', 'verdict');
    M.el.delta = mk('span', 'delta');
    fbHead.appendChild(M.el.verdict);
    fbHead.appendChild(M.el.delta);
    M.el.basis = mk('p', 'basis');
    M.el.hint = mk('p', 'hint');

    M.el.btnContinue = mk('button', 'continue', TEXT.cont);
    M.el.btnContinue.type = 'button';
    M.el.btnContinue.addEventListener('click', onContinue);
    var arrow = mk('span', 'continue-arrow', '\u25B8');
    arrow.setAttribute('aria-hidden', 'true');
    M.el.btnContinue.appendChild(arrow);

    feedback.appendChild(fbHead);
    feedback.appendChild(M.el.basis);
    feedback.appendChild(M.el.hint);
    feedback.appendChild(M.el.btnContinue);

    stage.appendChild(dialogue);
    stage.appendChild(M.el.deskGate);
    stage.appendChild(M.el.options);
    stage.appendChild(feedback);

    /* ---- 呼叫总值班台 ---- */
    M.el.btnDesk = mk('button', 'btn-desk is-hidden', TEXT.desk);
    M.el.btnDesk.type = 'button';
    M.el.btnDesk.setAttribute('aria-pressed', 'false');
    M.el.btnDesk.addEventListener('click', onCallDesk);

    layer.appendChild(hud);
    layer.appendChild(progress);
    layer.appendChild(card);
    layer.appendChild(stage);
    layer.appendChild(M.el.btnDesk);
    root.appendChild(layer);

    M.el.game = layer;
    M.el.dialogue = dialogue;
    M.el.feedback = feedback;
    M.el.card = card;
    M.el.stage = stage;
  }

  function buildToasts(root) {
    var box = mk('div', 'ach-toasts');
    box.setAttribute('aria-live', 'polite');
    box.setAttribute('aria-atomic', 'false');
    root.appendChild(box);
    M.el.toasts = box;
  }

  function buildMenu(root) {
    var mask = mk('div', 'menu-mask is-hidden');
    var menu = mk('div', 'menu');
    menu.setAttribute('role', 'dialog');
    menu.setAttribute('aria-modal', 'true');
    menu.setAttribute('tabindex', '-1');

    var title = mk('h2', 'menu-title', TEXT.menu);
    var list = mk('div', 'menu-list');

    var bResume = mk('button', 'menu-item', TEXT.cont);
    bResume.type = 'button';
    bResume.addEventListener('click', closeMenu);

    var bWall = mk('button', 'menu-item', TEXT.wall);
    bWall.type = 'button';
    bWall.addEventListener('click', function () {
      closeMenu();
      openWall();
    });

    var bRestart = mk('button', 'menu-item', TEXT.restart);
    bRestart.type = 'button';
    bRestart.addEventListener('click', function () {
      closeMenu();
      restart();
    });

    list.appendChild(bResume);
    list.appendChild(bWall);
    list.appendChild(bRestart);

    menu.appendChild(title);
    menu.appendChild(list);
    mask.appendChild(menu);

    mask.addEventListener('click', function (e) {
      if (e.target === mask) closeMenu();
    });

    root.appendChild(mask);
    M.el.menuMask = mask;
    M.el.menu = menu;
    M.el.menuFirst = bResume;
  }

  function buildSummary(root) {
    var layer = mk('section', 'layer summary is-hidden');
    var inner = mk('div', 'summary-inner');

    inner.appendChild(makeLogo('logo summary-logo'));

    M.el.rank = mk('div', 'rank');
    M.el.rankScore = mk('div', 'rank-score');
    M.el.stats = mk('ul', 'stats');
    M.el.summaryAch = mk('ul', 'summary-ach');

    var actions = mk('div', 'summary-actions');
    M.el.btnRestart = mk('button', 'btn-restart', TEXT.restart);
    M.el.btnRestart.type = 'button';
    M.el.btnRestart.addEventListener('click', restart);

    M.el.btnWallFromSummary = mk('button', 'btn-wall', TEXT.wall);
    M.el.btnWallFromSummary.type = 'button';
    M.el.btnWallFromSummary.addEventListener('click', openWall);

    actions.appendChild(M.el.btnRestart);
    actions.appendChild(M.el.btnWallFromSummary);

    /* 雷达图宿主：紧跟评级之后、分项明细之前，保证首屏就能看到五项能力图 */
    M.el.radarHost = mk('div', 'summary-radar-host');

    inner.appendChild(M.el.rank);
    inner.appendChild(M.el.rankScore);
    inner.appendChild(M.el.radarHost);
    inner.appendChild(M.el.stats);
    inner.appendChild(M.el.summaryAch);
    inner.appendChild(actions);
    layer.appendChild(inner);
    root.appendChild(layer);

    M.el.summary = layer;
  }

  function buildWall(root) {
    var layer = mk('section', 'layer wall is-hidden');

    var head = mk('div', 'wall-head');
    head.appendChild(makeLogo('logo logo--sm'));
    var title = mk('h2', 'wall-title', TEXT.wall);
    M.el.wallCount = mk('span', 'wall-count');

    M.el.wallClose = mk('button', 'btn-wall-close', TEXT.cont);
    M.el.wallClose.type = 'button';
    M.el.wallClose.addEventListener('click', closeWall);

    head.appendChild(title);
    head.appendChild(M.el.wallCount);
    head.appendChild(M.el.wallClose);

    M.el.wallGrid = mk('div', 'wall-grid');

    layer.appendChild(head);
    layer.appendChild(M.el.wallGrid);
    root.appendChild(layer);
    M.el.wall = layer;
  }

  /* ==========================================================================
   * 6. 屏幕切换
   * ========================================================================== */
  function showOnly(name) {
    M.screen = name;
    var base = (name === 'wall') ? (M.baseScreen || 'game') : name;
    toggleLayer(M.el.intro, base === 'intro');
    toggleLayer(M.el.game, base === 'game');
    toggleLayer(M.el.summary, base === 'summary');
    toggleLayer(M.el.wall, name === 'wall');
  }

  function showGame() {
    if (M.screen === 'wall') { M.baseScreen = 'game'; return; }
    showOnly('game');
  }

  function showIntro() {
    var meta = data().meta || {};
    setText(M.el.introTitle, txt(meta.title, ''));
    setText(M.el.introSubtitle, txt(meta.subtitle, ''));

    var items = [txt(meta.date, ''), txt(meta.hall, ''), txt(meta.capacity, '')];
    M.el.introMeta.textContent = '';
    items.forEach(function (t) {
      if (t) M.el.introMeta.appendChild(mk('li', 'intro-meta-item', t));
    });

    /* 序章四行：优先 GAME_DATA.prologue，其次 meta.prologue（数组或换行字符串） */
    var lines = arr(data().prologue);
    if (!lines.length) lines = arr(meta.prologue);
    if (!lines.length && typeof meta.prologue === 'string') lines = meta.prologue.split('\n');
    M.el.introPrologue.textContent = '';
    lines.forEach(function (t) {
      if (txt(t, '')) M.el.introPrologue.appendChild(mk('p', 'prologue-line', txt(t, '')));
    });

    showOnly('intro');
  }

  /* ==========================================================================
   * 7. 数据查找
   * ========================================================================== */
  function findSceneDef(id) {
    var scenes = arr(data().scenes), i, s, b;
    for (i = 0; i < scenes.length; i++) {
      if (scenes[i] && scenes[i].id === id) return scenes[i];
    }
    /* 追加卡（S2X 等）挂在宿主场次的 bonus 上 */
    for (i = 0; i < scenes.length; i++) {
      s = scenes[i];
      b = s && s.bonus;
      if (b && (b.id === id || !id)) {
        return {
          id: txt(b.id, txt(id, '')),
          name: txt(b.name, txt(s.name, '')),
          time: txt(b.time, txt(s.time, '')),
          place: txt(b.place, txt(s.place, '')),
          brief: txt(b.brief, ''),
          sceneBg: txt(b.sceneBg, txt(s.sceneBg, '')),
          steps: arr(b.steps),
          isBonus: true
        };
      }
    }
    return scenes.length ? scenes[0] : null;
  }

  function findOption(step, key) {
    var list = arr(step && step.options), i;
    for (i = 0; i < list.length; i++) {
      if (list[i] && list[i].key === key) return list[i];
    }
    return null;
  }

  /* 从 state.answers 里读出某个决策点提交过的选项 key */
  function answeredKey(state, stepId) {
    var a = state && state.answers;
    if (!a) return '';
    var v = a[stepId];
    if (typeof v === 'string') return v;
    if (v && typeof v.key === 'string') return v.key;
    if (v && typeof v.option === 'string') return v.option;
    return '';
  }

  function tierFromKey(key) {
    if (key === 'correct') return 'correct';
    if (key === 'wrong') return 'wrong';
    return 'plausible';
  }

  function deltaOf(step, key) {
    var opt = findOption(step, key);
    var d = num(opt && opt.delta, null);
    if (d === null) d = num(FALLBACK_DELTA[tierFromKey(key)], 0);
    return d;
  }

  function deltaText(d) {
    if (!d) return '0';
    return d > 0 ? ('+' + d) : ('\u2212' + Math.abs(d));
  }

  function unlockedCodes() {
    var st = snapshot() || {}, list = arr(st.achievements), out = {}, i, v, k;
    for (i = 0; i < list.length; i++) {
      v = list[i];
      if (typeof v === 'string') out[v] = true;
      else if (v) out[txt(v.code, txt(v.id, ''))] = true;
    }
    /* 并上本地镜像，避免 core 尚未把成就写进 state 时成就墙全灰 */
    for (k in M.achSeen) {
      if (Object.prototype.hasOwnProperty.call(M.achSeen, k)) out[k] = true;
    }
    return out;
  }

  /* ==========================================================================
   * 8. 台词打字机
   * ========================================================================== */
  function stopTyping() {
    if (M.typing) {
      clearInterval(M.typing);
      M.typing = null;
    }
    if (M.el.dialogue) M.el.dialogue.classList.remove('is-typing');
  }

  function finishTyping() {
    stopTyping();
    setText(M.el.dialogueText, M.fullLine);
  }

  function typeLine(text) {
    stopTyping();
    M.fullLine = text || '';
    setText(M.el.dialogueText, '');
    if (!M.fullLine) return;
    M.typed = 0;
    if (M.el.dialogue) M.el.dialogue.classList.add('is-typing');
    M.typing = setInterval(function () {
      M.typed += 2;
      if (M.typed >= M.fullLine.length) {
        finishTyping();
        return;
      }
      setText(M.el.dialogueText, M.fullLine.slice(0, M.typed));
    }, 28);
  }

  /* 点击台词框：只在同一条台词内跳到全文 */
  function skipTyping() {
    if (M.typing) finishTyping();
  }

  /* ==========================================================================
   * 9. 场景层联动
   * ========================================================================== */
  function syncScene(scene, step) {
    var S = (typeof window !== 'undefined') ? window.Scene : null;
    if (!S || typeof S.setScene !== 'function') return;

    var npcs = {}, i, list = arr(scene && scene.steps), keys = [], k;
    if (step && step.npc) keys.push(step.npc);
    for (i = 0; i < list.length; i++) {
      k = list[i] && list[i].npc;
      if (k && keys.indexOf(k) < 0) keys.push(k);
    }
    var dict = data().npcs || {};
    var out = [];
    for (i = 0; i < keys.length; i++) {
      var n = dict[keys[i]] || {};
      out.push({
        id: keys[i],
        name: txt(n.name, keys[i]),
        role: txt(n.role, ''),
        tone: txt(n.tone, '')
      });
    }
    npcs = out;

    try {
      S.setScene(txt(scene && scene.sceneBg, ''), {
        npcs: npcs,
        title: txt(scene && scene.name, ''),
        subtitle: [txt(scene && scene.time, ''), txt(scene && scene.place, '')].filter(Boolean).join(' ')
      });
    } catch (e) {
      /* 场景层不可用时静默跳过，界面照常工作 */
    }
  }

  /* ==========================================================================
   * 10. 渲染：HUD / 入场卡 / 台词 / 选项 / 反馈
   * ========================================================================== */
  function renderHud(state, scene, idx, total) {
    setText(M.el.hudSceneId, txt(scene && scene.id, ''));
    setText(M.el.hudSceneName, txt(scene && scene.name, ''));
    setText(M.el.hudTime, txt(scene && scene.time, ''));
    setText(M.el.hudPlace, txt(scene && scene.place, ''));
    setText(M.el.hudScore, String(num(state && state.score, 0)));

    var post = txt(state && state.post, txt((data().meta || {}).post, ''));
    setText(M.el.hudPost, post);
    /* data 里没有岗位字段时不留空壳，避免 HUD 右侧出现一段空白 */
    M.el.hudPost.hidden = !post;
    M.el.hudPost.classList.toggle('is-hidden', !post);

    var pct = total > 0 ? Math.round((idx / total) * 100) : 0;
    if (M.el.progressFill) M.el.progressFill.style.width = pct + '%';
    setText(M.el.progressText, (total > 0 ? idx + 1 : 0) + '/' + total);
  }

  function renderSceneCard(scene) {
    if (!scene || M.cardSceneId === scene.id) return;
    M.cardSceneId = txt(scene.id, '');
    setText(M.el.cardId, txt(scene.id, ''));
    setText(M.el.cardName, txt(scene.name, ''));
    setText(M.el.cardMeta, [txt(scene.time, ''), txt(scene.place, '')].filter(Boolean).join(' · '));
    setText(M.el.cardBrief, txt(scene.brief, ''));
    toggleLayer(M.el.card, true);
    if (M.cardTimer) clearTimeout(M.cardTimer);
    M.cardTimer = setTimeout(function () {
      toggleLayer(M.el.card, false);
    }, 4000);
  }

  function renderDialogue(step) {
    var dict = data().npcs || {};
    var key = txt(step && step.npc, '');
    var npc = dict[key] || {};
    var name = txt(npc.name, txt(key, TEXT.unknown));

    setText(M.el.npcName, name);
    setText(M.el.npcRole, txt(npc.role, ''));
    setText(M.el.npcEmotion, txt(step && step.emotion, ''));

    if (M.el.npcAvatar) {
      setText(M.el.npcAvatar, name.charAt(0) || TEXT.unknown);
      var color = txt(npc.color, '');
      if (!color) {
        var h = 0, i;
        for (i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) % 9973;
        color = NPC_COLORS[h % NPC_COLORS.length];
      }
      M.el.npcAvatar.style.background = color;
    }

    var line = txt(step && step.line, '');
    if (line !== M.lastLine) {
      M.lastLine = line;
      typeLine(line);
    }
  }

  function buildOptions(step) {
    if (M.orderStepId === (step && step.id)) return; /* 同一步重绘不换顺序 */
    var correctIndex = M.picker(M.prevCorrectIndex);
    M.prevCorrectIndex = correctIndex;
    var placed = arrangeOptions(step && step.options, correctIndex, Math.random);
    M.order = placed.map(function (o, i) {
      return {
        key: txt(o && o.key, ''),
        text: txt(o && o.text, ''),
        raw: o || null,
        index: i
      };
    });
    M.orderStepId = txt(step && step.id, '');
  }

  function paintOptions() {
    M.el.options.textContent = '';
    var gate = !!(M.step && M.step.requires === 'callDesk') && !M.deskCalled;
    M.el.options.className = gate ? 'options is-gated' : 'options';
    M.order.forEach(function (o, i) {
      var b = mk('button', 'option');
      b.type = 'button';
      b.setAttribute('data-key', o.key);
      b.setAttribute('data-index', String(i));
      b.style.animationDelay = (i * 40) + 'ms';
      if (gate) {
        /* 未呼叫值班台：按钮置为不可作答（disabled + 半透明 + 右上角挂锁字），
           既能被键盘/读屏感知，也不会产生「点了只弹空提示、继续又回到原点」的死循环 */
        b.disabled = true;
        b.setAttribute('aria-disabled', 'true');
        b.setAttribute('title', txt(M.step.deskHint, LOCK_FALLBACK));
        b.classList.add('is-locked-opt');
      }

      b.appendChild(mk('span', 'option-index', String(i + 1)));
      b.appendChild(mk('span', 'option-text', o.text));
      if (gate) b.appendChild(mk('span', 'option-lock', '先呼叫值班台'));
      b.addEventListener('click', function () {
        choose(i);
      });
      M.el.options.appendChild(b);
    });
    paintGate();
  }

  /* 未呼叫值班台的常驻提示条（不是弹层，不遮挡选项，玩家一眼能看到该做什么） */
  function paintGate() {
    var need = !!(M.step && M.step.requires === 'callDesk') && !M.deskCalled;
    var el = M.el.deskGate;
    if (!el) return;
    if (!need) {
      toggleLayer(el, false);
      return;
    }
    setText(el, txt(M.step.deskHint, LOCK_FALLBACK));
    toggleLayer(el, true);
  }

  function renderDesk(step) {
    var need = !!(step && step.requires === 'callDesk');
    toggleLayer(M.el.btnDesk, need);
    if (!need) {
      paintGate();
      return;
    }
    if (M.deskCalled) {
      M.el.btnDesk.classList.add('is-called');
      M.el.btnDesk.classList.remove('is-waiting');
      M.el.btnDesk.setAttribute('aria-pressed', 'true');
    } else {
      M.el.btnDesk.classList.remove('is-called');
      M.el.btnDesk.classList.add('is-waiting');
      M.el.btnDesk.setAttribute('aria-pressed', 'false');
    }
    paintGate();
  }

  function renderFeedback(res, key, step) {
    var opt = findOption(step, key) || {};
    var tier = txt(res && res.tier, '') || tierFromKey(key);
    if (!TIER_WORD[tier]) tier = tierFromKey(key);

    var delta = res ? num(res.delta, null) : null;
    if (delta === null) delta = num(opt.delta, num(FALLBACK_DELTA[tier], 0));

    M.el.feedback.className = 'feedback is-' + tier;
    setText(M.el.verdict, TIER_WORD[tier]);
    setText(M.el.delta, deltaText(delta));
    setText(M.el.basis, txt(res && res.basis, txt(opt.basis, '')));
    setText(M.el.hint, txt(res && res.hint, txt(opt.feedback, '')));

    M.lockedShown = false;
    toggleLayer(M.el.feedback, true);
    toggleLayer(M.el.options, false);
    M.feedbackStepId = txt(step && step.id, '');
  }

  /* 提交受限选项 / 未呼叫总值班台时的提示：只提示，不扣分 */
  function showLocked(hint) {
    var step = M.step;
    var msg = txt(hint, txt(step && (step.deskHint || step.hint), ''));

    M.el.feedback.className = 'feedback is-locked';
    setText(M.el.verdict, '');
    setText(M.el.delta, '');
    setText(M.el.basis, msg);
    setText(M.el.hint, '');
    M.lockedShown = true;
    toggleLayer(M.el.feedback, true);
    toggleLayer(M.el.options, false);

    if (M.el.btnDesk) {
      M.el.btnDesk.classList.remove('flash');
      void M.el.btnDesk.offsetWidth; /* 强制重排，让动画重新播放 */
      M.el.btnDesk.classList.add('flash');
    }
  }

  /* ==========================================================================
   * 11. 渲染主入口
   * ========================================================================== */
  function render(state) {
    if (!M.mounted) return;
    var st = state || snapshot();

    if (M.screen === 'summary') return; /* 结算页由 showSummary 独占 */

    if (!st || !st.sceneId) {
      if (M.screen !== 'wall') showIntro();
      return;
    }

    /* 追加卡（S2X/S3X/S4X/S5X）阶段：优先按 bonusId 取步骤表，否则会一直渲染宿主场次的第 0 步，
       表现为「答完点继续原地打转」的死循环 */
    var scene = findSceneDef(st.bonusId || st.sceneId);
    if (!scene) {
      if (M.screen !== 'wall') showIntro();
      return;
    }

    var steps = arr(scene.steps);
    var idx = Math.max(0, Math.min(steps.length - 1, num(st.stepIndex, 0)));
    var step = steps[idx] || null;

    M.scene = scene;
    showGame();
    renderHud(st, scene, idx, steps.length);
    renderSceneCard(scene);

    if (!step) {
      /* 场次没有决策点：清空舞台，避免残留上一场文字 */
      setText(M.el.dialogueText, '');
      setText(M.el.npcName, '');
      M.el.options.textContent = '';
      toggleLayer(M.el.feedback, false);
      toggleLayer(M.el.btnDesk, false);
      return;
    }

    renderStepBody(st, scene, step);
  }

  function renderStepBody(state, scene, step) {
    var id = txt(step.id, '');

    if (M.stepId !== id) {
      M.stepId = id;
      M.deskCalled = false;
      M.lastLine = '';
      M.answered = false;
      M.feedbackStepId = '';
      M.lockedShown = false;
      stopTyping();
    }
    M.step = step;

    renderDialogue(step);

    var npcKey = txt(step.npc, '');
    if (M.syncedScene !== txt(scene.id, '') || M.syncedNpc !== npcKey) {
      M.syncedScene = txt(scene.id, '');
      M.syncedNpc = npcKey;
      syncScene(scene, step);
    }

    renderDesk(step);

    /* 已提交过（含刷新恢复）：直接展示反馈，不重复打乱顺序 */
    var key = answeredKey(state, id);
    if (key) {
      M.answered = true;
      toggleLayer(M.el.options, false);
      M.el.options.className = 'options';
      if (M.feedbackStepId !== id) renderFeedback(null, key, step);
      paintGate();
      return;
    }

    M.answered = false;
    M.feedbackStepId = '';
    toggleLayer(M.el.feedback, false);
    toggleLayer(M.el.options, true);
    buildOptions(step);
    paintOptions();
  }

  /* ==========================================================================
   * 12. 交互
   * ========================================================================== */
  function choose(i) {
    if (M.answered) return;
    var step = M.step;
    if (!step) return;

    /* 未呼叫值班台：不弹提示条，只把注意力导到「呼叫总值班台」按钮上。
       选项此刻已是 disabled 态，这里只兜住键盘/程序化触发，绝不进入「提示 ↔ 继续」的往返。 */
    if (step.requires === 'callDesk' && !M.deskCalled) {
      nudgeDesk();
      return;
    }

    var pick = M.order[i];
    if (!pick || !pick.key) return;

    var res = call('answer', [step.id, pick.key]);
    if (res && res.locked) {
      /* core 侧仍是权威：万一 M.deskCalled 与存档不一致，就地同步成「已锁定」并解锁按钮 */
      M.deskCalled = false;
      M.el.btnDesk.classList.remove('is-called');
      M.el.btnDesk.setAttribute('aria-pressed', 'false');
      paintOptions();
      nudgeDesk();
      return;
    }

    M.answered = true;
    renderFeedback(res, pick.key, step);
    if (res && arr(res.newAchievements).length) toastAch(res.newAchievements);
    if (snapshot()) renderHudKeep(snapshot());
  }

  /* 把视线/焦点引向呼叫按钮（不改变任何游戏状态） */
  function nudgeDesk() {
    var b = M.el.btnDesk;
    if (!b) return;
    b.classList.remove('flash');
    void b.offsetWidth;
    b.classList.add('flash');
    if (typeof b.focus === 'function') { try { b.focus(); } catch (e) { /* 忽略 */ } }
  }

  /* 提交后只更新 HUD 数字，不重排舞台 */
  function renderHudKeep(st) {
    var scene = M.scene;
    if (!scene) return;
    setText(M.el.hudScore, String(num(st && st.score, 0)));
  }

  function onContinue() {
    if (M.lockedShown) {
      M.lockedShown = false;
      toggleLayer(M.el.feedback, false);
      toggleLayer(M.el.options, true);
      paintOptions();
      paintGate();
      return;
    }
    if (!M.answered) {
      /* 未作答时「继续」不是出路：只把注意力导到正确的地方，不改变状态 */
      if (M.step && M.step.requires === 'callDesk' && !M.deskCalled) nudgeDesk();
      return;
    }
    M.answered = false;
    call('next', []);
    refresh();
  }

  function onCallDesk() {
    if (!M.step) return;
    if (M.deskCalled) return;
    M.deskCalled = true;
    call('callDesk', [M.step.id]);
    M.el.btnDesk.classList.add('is-called');
    M.el.btnDesk.classList.remove('is-waiting');
    M.el.btnDesk.setAttribute('aria-pressed', 'true');

    /* 解锁选项：重建按钮（此时才是可作答态），并收掉常驻提示条 */
    if (!M.answered) {
      paintOptions();
      toggleLayer(M.el.options, true);
    }
    paintGate();

    /* 正停在被锁提示上：收起提示，回到选项 */
    if (M.lockedShown) {
      M.lockedShown = false;
      toggleLayer(M.el.feedback, false);
      toggleLayer(M.el.options, true);
    }
  }

  function startGame() {
    if (!window.Game || typeof window.Game.start !== 'function') return;
    call('start', []);
    var st = snapshot();
    if (st && st.sceneId) {
      showGame();
      render(st);
    } else {
      showGame();
      refresh();
    }
  }

  function restart() {
    call('reset', []);
    M.toasted = {};
    M.orderStepId = '';
    M.stepId = '';
    M.feedbackStepId = '';
    M.cardSceneId = '';
    M.prevCorrectIndex = -1;
    M.deskCalled = false;
    M.answered = false;
    M.lockedShown = false;
    M.lastLine = '';
    M.toastQueue = [];
    M.picker = createPicker(Math.random);
    stopTyping();
    showIntro();
  }

  function refresh() {
    render(snapshot());
  }

  /* ==========================================================================
   * 13. 菜单 / 成就墙 / 结算页
   * ========================================================================== */
  function openMenu() {
    if (!M.mounted) return;
    toggleLayer(M.el.menuMask, true);
    M.menuOpen = true;
    if (M.el.menuFirst && M.el.menuFirst.focus) M.el.menuFirst.focus();
  }

  function closeMenu() {
    if (!M.mounted) return;
    toggleLayer(M.el.menuMask, false);
    M.menuOpen = false;
  }

  function openWall() {
    if (!M.mounted) return;
    if (M.screen !== 'wall') M.baseScreen = (M.screen === 'summary') ? 'summary' : 'game';
    renderWall();
    showOnly('wall');
    if (M.el.wallClose && M.el.wallClose.focus) M.el.wallClose.focus();
  }

  /* 会场实录：把作业二的方案实景图集接到 HUD 上，随时可查 */
  function onVenue() {
    var V = window.Venue3D;
    if (!V || typeof V.open !== 'function') return;
    V.open();
  }

  function onGallery() {
    var G = window.GalleryUI;
    if (!G || typeof G.open !== 'function') return;
    var st = call('state', []) || {};
    G.open({ sceneId: st.sceneId || null });
  }

  function closeWall() {
    if (!M.mounted) return;
    showOnly(M.baseScreen || 'game');
  }

  function renderWall() {
    var list = arr(data().achievements);
    var got = unlockedCodes();
    var count = 0;

    M.el.wallGrid.textContent = '';
    list.forEach(function (a) {
      if (!a) return;
      var code = txt(a.code, txt(a.id, ''));
      var on = !!got[code];
      if (on) count++;

      var card = mk('article', on ? 'ach-card is-unlocked' : 'ach-card locked');
      card.setAttribute('data-code', code);

      card.appendChild(mk('div', 'ach-card-icon', on ? code : '?'));
      card.appendChild(mk('h3', 'ach-card-name', on ? txt(a.name, code) : TEXT.unknown));
      card.appendChild(mk('p', 'ach-card-desc', on ? txt(a.desc, '') : ''));
      if (txt(a.scene, '')) card.appendChild(mk('span', 'ach-card-scene', txt(a.scene, '')));

      M.el.wallGrid.appendChild(card);
    });

    setText(M.el.wallCount, count + '/' + list.length);
  }

  function rankOf(score) {
    var g = window.Game;
    if (g && typeof g.rank === 'function') {
      try {
        var r = g.rank(score);
        if (r) return String(r);
      } catch (e) { /* 落到本地兜底 */ }
    }
    var i;
    for (i = 0; i < RANK_LINES.length; i++) {
      if (score >= RANK_LINES[i][0]) return RANK_LINES[i][1];
    }
    return 'D';
  }

  function sceneStats(st) {
    var scenes = arr(data().scenes), given = null, out = [];
    if (st && st.sceneScores && typeof st.sceneScores === 'object') given = st.sceneScores;

    scenes.forEach(function (s) {
      if (!s) return;
      var steps = arr(s.steps), sc = 0, max = 0, i;
      if (given && typeof given[s.id] === 'number') {
        sc = given[s.id];
        max = steps.length * 10;
      } else {
        for (i = 0; i < steps.length; i++) {
          var key = answeredKey(st, steps[i].id);
          max += 10;
          if (key) sc += deltaOf(steps[i], key);
        }
      }
      out.push({ id: txt(s.id, ''), name: txt(s.name, txt(s.id, '')), score: sc, max: max });
    });
    return out;
  }

  function showSummary(payload) {
    if (!M.mounted) return;
    var st = snapshot() || {};
    var score = num(payload && payload.score, num(st.score, 0));
    var rank = rankOf(score);

    setText(M.el.rank, rank);
    setAttr(M.el.rank, 'data-rank', rank);
    setText(M.el.rankScore, String(score));

    M.el.stats.textContent = '';
    sceneStats(st).forEach(function (row) {
      var li = mk('li', 'stat-row');
      li.appendChild(mk('span', 'stat-name', row.name));
      li.appendChild(mk('span', 'stat-score', row.score + '/' + row.max));
      M.el.stats.appendChild(li);
    });

    var got = unlockedCodes();
    M.el.summaryAch.textContent = '';
    arr(data().achievements).forEach(function (a) {
      if (!a || !got[a.code]) return;
      var li = mk('li', 'summary-ach-item');
      li.appendChild(mk('span', 'summary-ach-code', txt(a.code, '')));
      li.appendChild(mk('span', 'summary-ach-name', txt(a.name, '')));
      M.el.summaryAch.appendChild(li);
    });

    showOnly('summary');

    /* 把五项能力雷达图嵌进结算页（report.js 已把 SVG 建好，这里只负责换挂载点） */
    var R = window.Report;
    if (R && typeof R.showRadar === 'function' && M.el.radarHost) {
      try { R.showRadar({ state: st, container: M.el.radarHost }); } catch (e2) { /* 图异常不影响结算 */ }
    }
  }

  /* ==========================================================================
   * 14. 成就弹窗（右上滑入，3.2s 停留，400ms 间隔，最多排 3 个）
   * ========================================================================== */
  function normalizeAch(p) {
    if (!p) return [];
    if (Array.isArray(p)) return p;
    if (typeof p === 'string') return [p];
    return [p];
  }

  function findAchByCode(code) {
    var list = arr(data().achievements), i;
    for (i = 0; i < list.length; i++) {
      if (list[i] && txt(list[i].code, '') === code) return list[i];
    }
    return { code: code };
  }

  function toastAch(list) {
    if (!M.mounted) return;
    var items = normalizeAch(list), i, a, code;
    for (i = 0; i < items.length; i++) {
      a = items[i];
      code = (typeof a === 'string') ? a : txt(a && (a.code || a.id), '');
      if (!code || M.toasted[code]) continue;
      M.toasted[code] = true;
      M.achSeen[code] = true;
      /* 最多同时 3 个（1 个在播 + 队列里的），超出的丢弃 */
      if (M.toastQueue.length + (M.toastBusy ? 1 : 0) >= 3) continue;
      M.toastQueue.push(typeof a === 'string' ? findAchByCode(a) : a);
    }
    pumpToast();
  }

  function pointsOf(a) {
    var p = num(a && a.points, null);
    if (p !== null) return p;
    p = num(a && a.score, null);
    if (p !== null) return p;
    return (a && a.hidden) ? 20 : 5;
  }

  function buildToast(a) {
    var node = mk('div', 'ach-toast');
    node.setAttribute('role', 'status');

    node.appendChild(mk('div', 'ach-icon', txt(a && a.code, '')));
    var body = mk('div', 'ach-body');
    body.appendChild(mk('div', 'ach-toast-name', txt(a && a.name, TEXT.unknown)));
    body.appendChild(mk('div', 'ach-toast-desc', txt(a && a.desc, '')));
    node.appendChild(body);
    node.appendChild(mk('div', 'ach-points', '+' + pointsOf(a)));
    return node;
  }

  function pumpToast() {
    if (M.toastBusy || !M.toastQueue.length) return;
    M.toastBusy = true;
    var item = M.toastQueue.shift();
    var node = buildToast(item);
    M.el.toasts.appendChild(node);

    raf(function () {
      node.classList.add('in');
    });

    setTimeout(function () {
      node.classList.remove('in');
      node.classList.add('out');
      setTimeout(function () {
        if (node.parentNode) node.parentNode.removeChild(node);
        setTimeout(function () {
          M.toastBusy = false;
          pumpToast();
        }, 400);
      }, 240);
    }, 3200);
  }

  /* ==========================================================================
   * 15. 键盘
   * ========================================================================== */
  function onKey(e) {
    if (!M.mounted) return;
    var k = e.key;

    if (k === 'Escape') {
      if (M.menuOpen) { closeMenu(); e.preventDefault(); return; }
      if (M.screen === 'wall') { closeWall(); e.preventDefault(); return; }
      if (M.screen === 'game') { openMenu(); e.preventDefault(); return; }
      return;
    }

    if (M.menuOpen) return;

    if (M.screen === 'wall') return;

    if (M.screen === 'intro') {
      if (k === 'Enter' || k === ' ') { startGame(); e.preventDefault(); }
      return;
    }

    if (M.screen === 'summary') {
      if (k === 'Enter') { restart(); e.preventDefault(); }
      return;
    }

    if (M.screen !== 'game') return;

    if (M.typing && (k === '1' || k === '2' || k === '3' || k === 'Enter')) {
      finishTyping();
      return;
    }

    if (k === '1' || k === '2' || k === '3') {
      var i = Number(k) - 1;
      if (M.el.options && M.el.options.children && M.el.options.children[i]) choose(i);
      e.preventDefault();
      return;
    }

    if (k === 'Enter') {
      if (M.answered || M.lockedShown) { onContinue(); e.preventDefault(); }
    }
  }

  function bindKeys() {
    if (M.keysBound) return;
    M.keysBound = true;
    document.addEventListener('keydown', onKey);
  }

  /* ==========================================================================
   * 16. 绑定 core 事件（事件名以 core.js 实际实现为准，见交付报告）
   * ========================================================================== */
  function onSceneStart(p) {
    var id = (typeof p === 'string') ? p : txt(p && (p.sceneId || p.id), '');
    var st = snapshot() || {};
    var scene = findSceneDef(id || st.sceneId);
    if (scene) {
      M.cardSceneId = '';
      M.syncedScene = '';
      syncScene(scene, null);
    }
    showGame();
    refresh();
  }

  function bindGame() {
    var g = (typeof window !== 'undefined') ? window.Game : null;
    if (!g || typeof g.on !== 'function' || M.bound) return;
    M.bound = true;

    g.on('sceneStart', onSceneStart);
    g.on('bonusStart', onSceneStart);
    g.on('stepShow', function () { refresh(); });
    g.on('answered', function () { refresh(); });
    g.on('sceneEnd', function () { refresh(); });
    g.on('gameEnd', function (p) { showSummary(p); });
    g.on('achievement', function (p) { toastAch(normalizeAch(p)); });
    g.on('saved', function () { /* 自动存档，界面无需提示 */ });
  }

  /* ==========================================================================
   * 17. 挂载与导出
   * ========================================================================== */
  function mount(rootEl) {
    if (M.mounted) return;
    var root = rootEl || document.getElementById('app') || document.body;
    M.root = root;

    while (root.firstChild) root.removeChild(root.firstChild);

    buildIntro(root);
    buildGame(root);
    buildToasts(root);
    buildMenu(root);
    buildSummary(root);
    buildWall(root);

    M.mounted = true;
    bindGame();
    bindKeys();

    var st = snapshot();
    if (st && st.sceneId) {
      showGame();
      render(st);
    } else {
      showIntro();
    }
  }

  var UI = {
    mount: mount,
    render: render,
    refresh: refresh,
    toastAch: toastAch,
    openWall: openWall,
    closeWall: closeWall,
    showSummary: showSummary,
    openMenu: openMenu,
    closeMenu: closeMenu,
    bindGame: bindGame,
    /* 供 QA / 单测使用，不属于对外契约 */
    _internal: {
      TEXT: TEXT,
      createPicker: createPicker,
      arrangeOptions: arrangeOptions,
      shuffled: shuffled,
      tierFromKey: tierFromKey,
      deltaOf: deltaOf,
      state: function () { return M; }
    }
  };

  window.UI = UI;
})();