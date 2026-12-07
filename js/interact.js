/* interact.js —— 选择题之外的第二类交互（会务接待实训）
 *
 * 依赖：window.Game（js/core.js，只调用 setFlag 写 flag；Game.state 只读）
 * 约束：纯 ES2018 静态脚本；无 import / fetch / 外部资源；DOM 一律 createElement + textContent；
 *      样式经 <style> 注入，类名统一 ix- 前缀；不占用 1 / 2 / 3 / Enter 全局键。
 *
 * 对外契约：window.Interact = { run(kind, opts, onDone), close(), isOpen(), active(), KINDS, FLAGS, version }
 *   run(kind, opts, onDone) -> 句柄 { kind, id, done, cancelled, result, close() } | null（同 id 已玩过 / 未知 kind）
 *   onDone(result) 只在本次运行「结束」时被调用一次：
 *     { kind, id, outcome: 'win' | 'lose' | 'skip', score0, score1, reason, stats }
 *     Esc / 「跳过」= outcome:'skip'；失败后「再来一次」不通知，重来后按新结果通知。
 *
 * 结果口径（score0 / score1 为 10 分制「本环节得分」，score1 = -1 表示跳过不计分）：
 *   queue  成 min(T, 成功次数 × ratio)；失 0
 *   sort   成 round(10 × (maxErr − 排错) / maxErr)；失 0
 *   order  成 max(2, round(10 × (N − 失误) / N) − (失误>0 ? 1 : 0))；失 0
 * flag 在每次收口时按结局写一次（key = 本环节最终结局，keyTry = 尝试次数）。
 */
(function (window, document) {
  'use strict';

  var VERSION = '1.0.0';

  var FLAGS = {
    queue: { run: 'ixQueue', try: 'ixQueueTry' },
    sort: { run: 'ixSort', try: 'ixSortTry' },
    order: { run: 'ixOrder', try: 'ixOrderTry' }
  };
  var KINDS = ['queue', 'sort', 'order'];
  var DEFAULTS = {
    queue: { id: 'queue-s2-1', title: '报到签到 · 连扫连发', target: 8, limit: 12, ratio: 1.6, tolerance: 1 },
    sort: { id: 'sort-s2-2', title: '参会资料分流', maxErr: 3 },
    order: { id: 'order-s3-3', title: '引导贵宾入座', maxErr: 0 }
  };
  /* 岗位底座色 = 类别色（九色板内无额外色值）；PRESS 用中蓝 + 冷灰描边双通道区分 */
  var CATS = {
    A: { label: 'A 类', seat: 'CATE · 主席台', color: '#12305C' },
    B: { label: 'B 类', seat: 'CATE · 贵宾区', color: '#183159' },
    C: { label: 'C 类', seat: 'CATE · 代表区', color: '#2E6BA8' },
    S: { label: '工作人员与媒体', seat: 'CATE · 服务区', color: '#C3C9D1' },
    P: { label: 'PRESS 证', seat: '媒体采访证', color: '#2E6BA8', press: true }
  };
  var URNS = ['A', 'B', 'C', 'S', 'P'];
  /* 9 位贵宾以会议接待方案给出的「席位称谓」标识：方案按职务定座次，来宾姓名在方案阶段并不确定，
     礼宾座次牌写的也是职务。禁止虚构人名。 */
  var GUESTS = ['济南市委书记', '省文旅厅负责人', '省农业农村厅负责人', '校党委书记', '校长',
    '章丘区委书记', '市文旅局长', '中国农业大学教授（学术委员会主任）', '三涧溪村党委书记'];
  var PICKABLE = 'button, [tabindex], a[href], input, select, textarea';
  var FONT = '"Source Han Sans SC","Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif';
  var SVGNS = 'http://www.w3.org/2000/svg';

  /* ------------------------------------------------------------ 小工具 */

  function num(v, d) { var n = Number(v); return isFinite(n) ? n : d; }
  function clamp(v, lo, hi) { return v < lo ? lo : (v > hi ? hi : v); }
  function hasClass(el, c) { return !!(el && el.classList && el.classList.contains(c)); }
  function shift(a) {
    if (a.stopPropagation) a.stopPropagation();
    if (a.preventDefault) a.preventDefault();
  }
  function mk(tag, cls, text) {
    var el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null && text !== '') el.textContent = String(text);
    return el;
  }
  function btn(label, cls) {
    var b = mk('button', cls || 'ix-btn', label);
    b.type = 'button';
    return b;
  }
  function on(root, type, fn, capture) {
    if (!root || !root.addEventListener) return function () {};
    root.addEventListener(type, fn, !!capture);
    return function () { if (root.removeEventListener) root.removeEventListener(type, fn, !!capture); };
  }
  function setW(el, w) { if (el && el.style) el.style.width = w; }
  function game() { return window.Game || null; }
  function readFlag(k) {
    try { return game() && game().flag ? num(game().flag(k), 0) : 0; } catch (e) { return 0; }
  }
  function writeFlag(k, v) {
    if (!game() || !game().setFlag) return;
    try { game().setFlag(k, v); } catch (e) { /* flag 写失败不得打断交互 */ }
  }
  function makeRng(seed) {
    if (seed === undefined || seed === null || !isFinite(Number(seed))) return Math.random;
    var s = Number(seed) >>> 0;
    return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  }
  function fillPaintSvg(cat) {
    /* 与游戏内场景同款证件色块；shading: 深藏蓝=高亮 / 中蓝=中调 / 冷灰=浅调 / PRESS 加一道白边 */
    var c = CATS[cat] || {};
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 20 13');
    svg.setAttribute('class', 'ix-illu');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('preserveAspectRatio', 'none');
    if (cat === 'P') {
      var r = document.createElementNS(SVGNS, 'rect');
      r.setAttribute('width', '20'); r.setAttribute('height', '13'); r.setAttribute('fill', c.color); svg.appendChild(r);
      var b = document.createElementNS(SVGNS, 'rect');
      b.setAttribute('x', '2'); b.setAttribute('y', '2'); b.setAttribute('width', '16'); b.setAttribute('height', '9');
      b.setAttribute('fill', 'none'); b.setAttribute('stroke', '#FFFFFF'); b.setAttribute('stroke-width', '1.4');
      svg.appendChild(b);
      return svg;
    }
    var path = document.createElementNS(SVGNS, 'path');
    var shade = cat === 'A' ? '#12305C' : cat === 'B' ? '#183159' : cat === 'C' ? '#2E6BA8' : '#C3C9D1';
    var line = cat === 'S' ? '#2E6BA8' : 'rgba(255,255,255,.55)';
    path.setAttribute('d', 'M0 0h20v13H0z');
    path.setAttribute('fill', shade);
    svg.appendChild(path);
    var s2 = document.createElementNS(SVGNS, 'path');
    s2.setAttribute('d', 'M3 2h14v9H3z');
    s2.setAttribute('fill', 'none');
    s2.setAttribute('stroke', line);
    s2.setAttribute('stroke-width', '1');
    svg.appendChild(s2);
    return svg;
  }

  /* ------------------------------------------------------------ 样式注入 */

  var STYLE_ID = 'ix-style';
  var CSS = [
    '.ix-open{cursor:hidden}',
    '.ix-overlay{position:fixed;inset:0;z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px;' +
      'background:rgba(12,26,51,.9);font-family:' + FONT + ';color:#FFFFFF;font-size:15px;line-height:24px;' +
      'user-select:none;-webkit-user-select:none}',
    '.ix-panel{position:relative;width:min(760px,96vw);max-height:92vh;overflow:auto;border-radius:6px;background:#183159;' +
      'border:1px solid rgba(195,201,209,.42);box-shadow:0 24px 60px rgba(12,26,51,.6)}',
    '.ix-panel *{box-sizing:border-box}',
    '.ix-head{display:flex;align-items:flex-start;gap:12px;padding:14px 16px 10px;border-bottom:1px solid rgba(195,201,209,.24)}',
    '.ix-titles{flex:1 1 auto;min-width:0}',
    '.ix-tag{font-size:12px;line-height:18px;color:#C3C9D1;letter-spacing:.08em}',
    '.ix-title{font-size:19px;line-height:26px;font-weight:600}',
    '.ix-body{padding:12px 16px}',
    '.ix-brief{margin:0 0 12px;color:rgba(255,255,255,.86)}',
    '.ix-kicker{margin:8px 0 6px;font-size:12px;line-height:18px;color:#C3C9D1;letter-spacing:.08em}',
    '.ix-progress{display:flex;align-items:center;gap:12px;margin:0 0 12px;font-size:13px;color:rgba(255,255,255,.8)}',
    '.ix-count{font-variant-numeric:tabular-nums;color:#FFFFFF}',
    '.ix-clock{font-variant-numeric:tabular-nums;min-width:72px;text-align:right}',
    '.ix-bar{position:relative;flex:1 1 auto;height:10px;border-radius:5px;background:#12305C;border:1px solid rgba(195,201,209,.42);overflow:hidden}',
    '.ix-bar-fill{position:absolute;left:0;top:0;bottom:0;background:#2E6BA8;transition:width .1s linear}',
    '.ix-bar-fill.is-low{background:#A33A3A}',
    '.ix-btn{font:inherit;cursor:pointer;border-radius:4px;padding:7px 16px;border:1px solid rgba(195,201,209,.42);' +
      'background:transparent;color:#C3C9D1;transition:background .12s,border-color .12s,opacity .12s}',
    '.ix-btn:hover:not(:disabled){background:rgba(46,107,168,.28);border-color:#2E6BA8;color:#FFFFFF}',
    '.ix-btn:disabled{opacity:.45;cursor:default}',
    '.ix-btn.is-primary{background:#2E6BA8;border-color:#2E6BA8;color:#FFFFFF}',
    '.ix-btn.is-primary:hover:not(:disabled){background:#12305C}',
    '.ix-btn.is-ghost{font-size:13px;padding:4px 10px}',
    '.ix-msg{min-height:24px;margin:10px 0 0;font-size:14px;line-height:24px;color:rgba(255,255,255,.86)}',
    '.ix-msg.is-ok{color:#2F7D5B}',
    '.ix-msg.is-warn{color:#B8782A}',
    '.ix-msg.is-bad{color:#A33A3A}',
    '.ix-final{margin-top:12px;padding:10px 12px;border-radius:4px;border-left:3px solid #2E6BA8;background:rgba(12,26,51,.6);animation:ix-in .2s ease-out both}',
    '.ix-final-title{font-size:16px;line-height:22px;font-weight:600}',
    '.ix-final.is-win .ix-final-title{color:#2F7D5B}',
    '.ix-final.is-lose .ix-final-title{color:#A33A3A}',
    '.ix-final.is-skip .ix-final-title{color:#B8782A}',
    '.ix-final-text{margin:2px 0 8px;font-size:14px;line-height:22px}',
    '.ix-final-meta{display:flex;flex-wrap:wrap;gap:4px 16px;font-size:13px;line-height:20px;color:#C3C9D1}',
    '.ix-actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:10px;margin-top:12px}',
    '.ix-foot{padding:8px 16px 12px;font-size:12px;line-height:18px;color:rgba(255,255,255,.64);border-top:1px solid rgba(195,201,209,.18)}',
    '.ix-port{display:block;width:100%;min-height:76px;padding:10px;border-radius:6px;border:1px solid #2E6BA8;background:rgba(46,107,168,.18);color:#FFFFFF;cursor:pointer;font:inherit;text-align:center;transition:background .12s,border-color .12s}',
    '.ix-port:hover:not(:disabled){background:rgba(46,107,168,.34);border-color:#FFFFFF}',
    '.ix-port:disabled{opacity:.5;cursor:default}',
    '.ix-port-main{font-size:16px;line-height:22px;font-weight:600}',
    '.ix-port-hint{font-size:13px;line-height:20px;color:rgba(255,255,255,.86)}',
    '.ix-port-key{margin-top:4px;font-size:12px;line-height:18px;letter-spacing:.1em;color:#C3C9D1}',
    '.ix-desk{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;margin:4px 0 0;min-height:112px}',
    '.ix-cat{display:inline-block;font-size:11px;line-height:16px;letter-spacing:.08em;padding:0 6px;border-radius:2px;border:1px solid transparent;white-space:nowrap}',
    '.ix-cat[data-cat=A]{background:#12305C;color:#FFFFFF}',
    '.ix-cat[data-cat=B]{background:#183159;color:#FFFFFF}',
    '.ix-cat[data-cat=C]{background:#2E6BA8;color:#FFFFFF}',
    '.ix-cat[data-cat=S]{background:#C3C9D1;color:#141A22}',
    '.ix-cat[data-cat=P]{background:#2E6BA8;color:#FFFFFF;border-color:#C3C9D1}',
    '.ix-illu{display:block;width:34px;height:22px;border-radius:2px}',
    '.ix-card{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;width:116px;height:104px;' +
      'padding:4px;border-radius:4px;border:1px solid rgba(195,201,209,.42);background:rgba(12,26,51,.6);color:#FFFFFF;' +
      'font:inherit;text-align:center;cursor:pointer;animation:ix-in .18s ease-out both;transition:border-color .12s,background .12s,opacity .12s}',
    '.ix-card:hover:not(:disabled){border-color:#FFFFFF}',
    '.ix-card:focus-visible{outline:2px solid #FFFFFF;outline-offset:2px}',
    '.ix-card.is-focus{border-color:#FFFFFF;background:rgba(46,107,168,.34)}',
    '.ix-card.is-bad{border-color:#A33A3A;animation:ix-shake .22s ease-out}',
    '.ix-card.ix-queued{opacity:.3;cursor:default}',
    '.ix-card-t{font-size:16px;line-height:22px;font-weight:700;letter-spacing:.06em}',
    '.ix-card-n{font-size:12px;line-height:18px;color:#C3C9D1}',
    '.ix-cor{display:flex;flex-wrap:wrap;gap:8px;margin-top:6px}',
    '.ix-cor-chip{display:inline-flex;align-items:center;gap:6px;font-size:12px;line-height:22px;padding:0 8px;border-radius:2px;border:1px solid rgba(195,201,209,.42);color:#C3C9D1}',
    '.ix-targets{display:flex;flex-wrap:wrap;gap:10px;margin-top:6px}',
    '.ix-drop{flex:1 1 140px;min-height:118px;border-radius:6px;border:1px dashed rgba(195,201,209,.42);background:#0C1A33;padding:10px;cursor:pointer;transition:border-color .12s,background .12s}',
    '.ix-drop:hover{border-color:#2E6BA8}',
    '.ix-drop.is-over{border-style:solid;border-color:#FFFFFF;background:rgba(46,107,168,.24)}',
    '.ix-drop.is-bad{border-color:#A33A3A;animation:ix-shake .22s ease-out}',
    '.ix-drop.is-full{border-style:solid;border-color:#2F7D5B}',
    '.ix-drop:focus-visible{outline:2px solid #FFFFFF;outline-offset:2px}',
    '.ix-drop-head{display:flex;align-items:center;gap:6px;font-size:14px;line-height:22px}',
    '.ix-drop-seat{font-size:12px;line-height:18px;color:#C3C9D1}',
    '.ix-slots{display:flex;flex-wrap:wrap;gap:6px;margin-top:8px;min-height:46px}',
    '.ix-slot{display:flex;flex-direction:column;align-items:center;justify-content:center;width:44px;height:42px;border-radius:3px;border:1px solid #2F7D5B;background:rgba(47,125,91,.24);font-size:11px;line-height:13px;color:#FFFFFF}',
    '.ix-expl{margin-top:8px;font-size:12px;line-height:18px;color:rgba(255,255,255,.64)}',
    '.ix-guest{display:block;margin-top:6px;border-radius:6px;background:#12305C;border:1px solid rgba(46,107,168,.55)}',
    '.ix-guest.is-pending{border-color:#FFFFFF}',
    '.ix-guest.is-done{border-color:#2F7D5B;opacity:.86}',
    '.ix-guest-head{display:flex;align-items:center;gap:8px;padding:6px 8px}',
    '.ix-guest-no{display:inline-flex;flex:none;align-items:center;justify-content:center;width:22px;height:22px;border-radius:50%;background:rgba(195,201,209,.16);font-size:12px;line-height:1;color:#C3C9D1}',
    '.ix-guest.is-pending .ix-guest-no{background:#2E6BA8;color:#FFFFFF}',
    '.ix-guest-name{font-size:14px;line-height:22px}',
    '.ix-guest-seat{margin-left:auto;font-size:12px;line-height:18px;color:#C3C9D1}',
    '.ix-seats{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}',
    '.ix-seat{display:flex;flex-direction:column;align-items:center;justify-content:center;height:44px;padding:0 2px;border-radius:3px;' +
      'font:inherit;font-size:11px;line-height:13px;cursor:pointer;border:1px solid rgba(195,201,209,.42);background:transparent;color:#C3C9D1;' +
      'transition:background .12s,border-color .12s,color .12s}',
    '.ix-seat:hover:not(:disabled){background:rgba(46,107,168,.24);border-color:#2E6BA8;color:#FFFFFF}',
    '.ix-seat:focus-visible{outline:2px solid #FFFFFF;outline-offset:1px}',
    '.ix-seat.is-filled{border-color:#2F7D5B;background:rgba(47,125,91,.3);color:#FFFFFF;cursor:default}',
    '.ix-seat.is-bad{border-color:#A33A3A;animation:ix-shake .22s ease-out}',
    '@keyframes ix-in{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}',
    '@keyframes ix-shake{0%,100%{transform:none}25%{transform:translateX(-5px)}75%{transform:translateX(5px)}}',
    '@media (max-width:560px){.ix-seats{grid-template-columns:repeat(3,minmax(0,1fr))}.ix-card{width:calc(50% - 4px)}}',
    '@media (prefers-reduced-motion:reduce){.ix-panel *,.ix-panel *::before,.ix-panel *::after{animation:none!important;transition:none!important}}'
  ].join('\n');

  function ensureStyle() {
    if (document.getElementById && document.getElementById(STYLE_ID)) return;
    var st = document.createElement('style');
    st.id = STYLE_ID;
    st.textContent = CSS;
    var host = document.head || document.body || document.documentElement;
    if (host) host.appendChild(st);
  }

  /* ------------------------------------------------------------ 运行框架
   * 一次运行 = 一个 h（唯一状态）。收口只有 closeNow 一条路：
   *   杀定时器 → 卸监听 → 摘 DOM → 写 flag（run/try）→ onDone 一次。
   * 「再来一次」= 软摘当前 DOM（不写 flag、不通知）→ 同一 h 重新挂载。h 仍是同一对象，
   * 所以不存在「新运行忘了管旧运行」的悬挂定时器。
   */

  var S = { active: null, lastFocus: null, seen: {} };

  function disarm(h) {
    if (!h) return;
    if (h.iv !== null && h.iv !== undefined) { window.clearInterval(h.iv); h.iv = null; }
    if (typeof h.timers === 'object') h.timers.forEach(function (id) { window.clearTimeout(id); });
    h.timers = [];
  }

  function unmount(h) {
    disarm(h);
    var u = h.uns; h.uns = [];
    for (var i = 0; i < u.length; i++) { try { u[i](); } catch (e) { /* 忽略 */ } }
    if (h.ov && h.ov.parentNode) h.ov.parentNode.removeChild(h.ov);
    if (document.documentElement) document.documentElement.classList.remove('ix-open');
    h.ov = null;
  }

  function closeNow(outcome, reason) {
    var h = S.active;
    if (!h) return false;
    S.active = null;
    unmount(h);
    if (S.lastFocus && S.lastFocus.focus) { try { S.lastFocus.focus(); } catch (e) { /* 忽略 */ } }
    S.lastFocus = null;

    h.done = true;
    h.cancelled = outcome !== 'win';
    h.final = outcome;
    var F = FLAGS[h.kind];
    if (F) {
      writeFlag(F.run, outcome === 'win' ? 1 : 0);
      writeFlag(F.try, num(readFlag(F.try), 0) + 1);
    }
    S.seen[h.id] = true;

    if (h.res) { h.res.outcome = outcome; h.res.reason = reason || ''; h.res.stats = h.stats; }
    if (typeof h.onDone === 'function') {
      try { h.onDone(h.res); } catch (e2) { if (window.console) window.console.warn('[interact] onDone 抛错', e2); }
    }
    return true;
  }

  /* 同一 h 内部重来：只软摘 DOM，不写 flag、不通知 onDone */
  function relaunch(h) {
    unmount(h);
    h.stats = {};
    h.res = baseResult(h, 'skip');
    h.final = null;
    mountAll(h);
  }

  function baseResult(h, outcome) {
    return { kind: h.kind, id: h.id, outcome: outcome, score0: 0, score1: -1, reason: '', stats: h.stats };
  }

  function build(kind, o, onDone) {
    ensureStyle();
    var opt = {}, k;
    var dk = DEFAULTS[kind] || {};
    for (k in dk) if (Object.prototype.hasOwnProperty.call(dk, k)) opt[k] = dk[k];
    if (o && typeof o === 'object') for (k in o) if (Object.prototype.hasOwnProperty.call(o, k)) opt[k] = o[k];

    var h = {
      kind: kind, opt: opt, id: String(opt.id || dk.id || kind),
      onDone: onDone, uns: [], timers: [], stats: {}, final: null, done: false, cancelled: false,
      iv: null, score0: 0
    };
    h.res = baseResult(h, 'skip');

    var ov = mk('div', 'ix-overlay ix-overlay-' + kind);
    ov.setAttribute('role', 'dialog');
    ov.setAttribute('aria-modal', 'true');
    ov.setAttribute('aria-label', String(opt.title || dk.title || '会务操作'));
    var panel = mk('div', 'ix-panel');
    var head = mk('div', 'ix-head');
    var titles = mk('div', 'ix-titles');
    titles.appendChild(mk('div', 'ix-tag', '会务操作 · ' + (kind === 'queue' ? '限时操作' : kind === 'sort' ? '归位分流' : '按序落位')));
    titles.appendChild(mk('div', 'ix-title', String(opt.title || dk.title || '会务操作')));
    var skip = btn('跳过（Esc）', 'ix-btn is-ghost ix-skip');
    head.appendChild(titles);
    head.appendChild(skip);
    var body = mk('div', 'ix-body');
    var foot = mk('div', 'ix-foot', String(opt.foot || 'Esc 或「跳过」可随时返回原流程；本环节结果会记入本场结算。'));
    panel.appendChild(head);
    panel.appendChild(body);
    panel.appendChild(foot);
    ov.appendChild(panel);

    h.ov = ov;
    h.body = body;
    h.panel = panel;
    h.skipBtn = skip;
    h.bg = overlayBackdrop(ov);

    if (document.activeElement) S.lastFocus = document.activeElement;
    (document.body || document.documentElement).appendChild(ov);
    if (document.documentElement) document.documentElement.classList.add('ix-open');

    skip.addEventListener('click', function () { if (S.active === h) closeNow('skip', 'user'); });
    h.uns.push(on(ov, 'keydown', function (e) { onPanelKey(h, e); }, true));
    /* 文档捕获阶段：先于 ui.js 的 document 监听，Esc 只关本层，不会顺带弹出游戏菜单 */
    h.uns.push(on(document, 'keydown', function (e) {
      if (S.active !== h || (h.ov && h.ov.contains && h.ov.contains(e.target))) return;
      onPanelKey(h, e);
    }, true));
    return h;
  }

  function overlayBackdrop(ov) {
    /* 面板之外的点击不关闭（防误触），只吃掉事件 */
    return on(ov, 'click', function (e) { if (e.target === ov) e.stopPropagation(); });
  }

  function onPanelKey(h, e) {
    var k = e.key;
    if (k === 'Escape') { shift(e); closeNow('skip', 'user'); return; }
    if (h.final) {
      if (k === 'Enter') {
        shift(e);
        if (h.final === 'lose') relaunch(h);
        else closeNow(h.final === 'win' ? 'win' : 'skip', h.final);
      }
      return;
    }
    if (k === 'Enter') {
      /* 界面上的按钮自己会处理 Enter；这里是给「整个面板聚焦」时的兜底 */
      shift(e);
      return;
    }
    if (k !== ' ' && k !== 'Spacebar' && k !== 'Enter' && !/^[1-9]$/.test(k) &&
        k.indexOf('Arrow') !== 0) return;   // 其余按键（含修饰键）不拦截，交还给页面
    /* 注意：文档级捕获监听必须真正处理该键才 shift()。若无条件下 preventDefault，
       浏览器会取消空格默认的 click 激活，导致 ov 上层的按钮点击 / 焦点行为异常。 */
    var fn = KEYHANDLERS[h.kind];
    if (typeof fn === 'function' && fn(k, h)) { shift(e); return; }
    if (k === ' ' || k === 'Spacebar') shift(e);
  }

  var KEYHANDLERS = {};   // 由各 mount 注入 keyOf 实现；显式登记，不靠字符串拼属性名

  var MOUNTERS = {   // 显式登记，避免按字符串拼属性名查表时拿不到函数声明
    queue: function (h) { return mount_queue(h); },
    sort: function (h) { return mount_sort(h); },
    order: function (h) { return mount_order(h); }
  };

  function mountAll(h) {
    h.body.textContent = '';
    try {
      MOUNTERS[h.kind](h);
    } catch (e) {
      if (window.console) window.console.warn('[interact] 组件挂载失败，安全收口', e);
      closeNow('skip', 'init-error');
      return;
    }
    if (S.active !== h) return;
    var f = h.firstFocus;
    if (f && f.focus) { try { f.focus(); } catch (e2) { /* 忽略 */ } }
  }

  /* 统一倒计时：h.timers 记录所有 timeout，收口时一并清 */
  function later(h, fn, ms) {
    var id = window.setTimeout(function () {
      var i = h.timers.indexOf(id);
      if (i >= 0) h.timers.splice(i, 1);
      fn();
    }, ms);
    h.timers.push(id);
    return id;
  }

  /* 结算区：win / lose 两种；lose 带「再来一次（Enter）」，跳过着色 */
  function finalBox(h, outcome, title, text, meta) {
    h.final = outcome;
    h.firstFocus = null;
    hideInputs(h);
    var box = mk('div', 'ix-final is-' + outcome);
    box.setAttribute('role', 'status');
    box.setAttribute('tabindex', '-1');
    box.appendChild(mk('div', 'ix-final-title', title));
    box.appendChild(mk('div', 'ix-final-text', text));
    var m = mk('div', 'ix-final-meta');
    for (var i = 0; i < (meta || []).length; i++) m.appendChild(mk('span', null, meta[i]));
    box.appendChild(m);
    var acts = mk('div', 'ix-actions');
    if (outcome === 'lose') {
      var rb = btn('再来一次（Enter）', 'ix-btn is-primary ix-retry');
      rb.addEventListener('click', function () { relaunch(h); });
      acts.appendChild(rb);
    }
    var ok = btn(outcome === 'win' ? '完成，返回流程（Enter）' : '跳过，返回流程', 'ix-btn ' + (outcome === 'win' ? 'is-primary' : ''));
    ok.addEventListener('click', function () { closeNow(outcome === 'win' ? 'win' : 'skip', outcome); });
    acts.appendChild(ok);
    box.appendChild(acts);
    h.body.appendChild(box);
    h.res.outcome = outcome;
    h.res.score0 = h.score0;
    h.res.score1 = h.score0;
    try { rb && rb.focus(); } catch (e) { /* 忽略 */ }
    if (!rb) { try { ok.focus(); } catch (e3) { /* 忽略 */ } }
    return box;
  }

  /* 结算时把交互控件整体失活，避免旧按钮还能再触发一遍判定 */
  function hideInputs(h) {
    var els = h.body.querySelectorAll('.ix-port, .ix-card, .ix-drop, .ix-seat');
    for (var i = 0; i < els.length; i++) { els[i].disabled = true; els[i].setAttribute('aria-disabled', 'true'); }
    if (h.skipBtn) h.skipBtn.disabled = false;
  }

  function skipFrom(h) { closeNow('skip', 'user'); }

  /* ==========================================================================
   * 一、queue —— 限时连打（报到签到台，代表通道排长队）
   *   规则：倒计时 limit 秒内完成 target 次「扫码发证」= 达标；时间到未满 = 失败（给中文原因 + 再来一次）。
   *   操作：点按钮 / 空格 / 回车；一次按下只记一次（keyup 后才恢复），防按住连发。
   *   写入：Game.setFlag('ixQueue', 1|0) 与 Game.setFlag('ixQueueTry', n)。
   * ========================================================================== */

  function mount_queue(h) {
    var o = h.opt;
    var total = clamp(Math.round(num(o.target, 8)), 1, 99);
    var limit = clamp(Math.round(num(o.limit, 12)), 3, 999);
    var tol = Math.max(0, Math.round(num(o.tolerance, 1)));
    var n = 0, peak = 0, left = limit * 1000, pressed = false, t0 = Date.now();

    h.body.appendChild(mk('p', 'ix-brief', String(o.copy ||
      '代表通道排起长队。在倒计时内连续完成 ' + total + ' 次扫码发证，队伍才不堵在前台。')));

    var prog = mk('div', 'ix-progress');
    var countEl = mk('span', 'ix-count');
    var bar = mk('div', 'ix-bar');
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', String(limit));
    var fillEl = mk('div', 'ix-bar-fill');
    setW(fillEl, '100%');
    bar.appendChild(fillEl);
    var clockEl = mk('span', 'ix-clock');
    prog.appendChild(countEl);
    prog.appendChild(bar);
    prog.appendChild(clockEl);
    h.body.appendChild(prog);

    var port = btn('扫码发证', 'ix-port');
    port.appendChild(mk('div', 'ix-port-main', '扫码 · 发证'));
    port.appendChild(mk('div', 'ix-port-hint', '点这里，或按空格 / 回车'));
    port.appendChild(mk('div', 'ix-port-key', 'SPACE · ENTER'));
    h.body.appendChild(port);

    var msgEl = mk('p', 'ix-msg');
    var log = mk('p', 'ix-expl');
    h.body.appendChild(log);
    h.body.appendChild(msgEl);
    h.firstFocus = port;

    function queueLen() { return Math.max(2, Math.round((total - n) * num(o.ratio, 1.6))); }

    function hud() {
      countEl.textContent = '已发证 ' + n + ' / ' + total;
      var sec = Math.max(0, Math.ceil(left / 1000));
      clockEl.textContent = '剩余 ' + sec + ' 秒';
      setW(fillEl, (left / (limit * 1000) * 100).toFixed(2) + '%');
      fillEl.className = 'ix-bar-fill' + (sec <= 3 ? ' is-low' : '');
      bar.setAttribute('aria-valuenow', String(sec));
    }

    function say(text, tone) { msgEl.textContent = String(text || ''); msgEl.className = 'ix-msg' + (tone ? ' is-' + tone : ''); }

    function finishWin() {
      var used = Math.max(0, Math.ceil((Date.now() - t0) / 1000));
      h.score0 = Math.min(total, Math.round(n * num(o.ratio, 1.6)));
      h.stats.hits = n; h.stats.peak = peak; h.stats.tolerance = tol; h.stats.seconds = used;
      finalBox(h, 'win', '达标 · 通道清空',
        '连续 ' + n + ' 次扫码发证完成，代表依次入馆，签到台恢复流畅。',
        ['已扫 ' + n + ' / ' + total, '用时 ' + used + ' / ' + limit + ' 秒', '最长排队约 ' + peak + ' 人', '本环节得分 ' + h.score0]);
    }

    function finishLose() {
      h.score0 = 0;
      h.stats.hits = n; h.stats.peak = peak; h.stats.tolerance = tol;
      say('倒计时结束，通道还剩 ' + queueLen() + ' 位代表没办完。队伍可以等，代表不能等。', 'bad');
      finalBox(h, 'lose', '未达标 · 通道堵住了',
        '限时操作失败：倒计时耗尽时只完成 ' + n + ' / ' + total + ' 次。可在本轮重来。',
        ['已扫 ' + n + ' / ' + total, '时间上限 ' + limit + ' 秒', '本环节得分 0']);
    }

    function act() {
      if (h.final || pressed) return;
      pressed = true;
      n++;
      hud();
      if (n >= total) { say('最后一位代表入馆，通道清空。', 'ok'); finishWin(); return; }
      say('「第 ' + n + ' 位代表已入馆，下一位请出示证件。」', 'ok');
      if (n % 3 === 0) log.textContent = '队伍还剩约 ' + queueLen() + ' 人。';
    }

    port.addEventListener('click', act);
    h.uns.push(on(window, 'keyup', function (e) {
      if (e.key === ' ' || e.key === 'Spacebar' || e.key === 'Enter') pressed = false;
    }, true));
    KEYHANDLERS.queue = function (k, hh) {
      if (k === ' ' || k === 'Spacebar' || k === 'Enter') { act(); return true; }
      return false;
    };

    /* 用 interval 的标称步长累计而不是真实墙钟：浏览器切标签页时 setTimeout/setInterval 会被节流或
       合并，按墙钟算会让倒计时"一次性跳光"；按步长累计则 N 次 tick 恒等于 N 个步长，行为可预期。 */
    var STEP = 100;
    var iv = window.setInterval(function () {
      if (h.final) return;
      left -= STEP;
      if (queueLen() > peak) peak = queueLen();
      if (left <= 0) {
        left = 0;
        hud();
        window.clearInterval(iv);
        h.iv = null;
        finishLose();
        return;
      }
      hud();
    }, 100);
    h.iv = iv;
    h.timers.push(iv);   // setInterval 句柄与 timeout 混装：clearTimeout 对 interval 句柄无效，单独在 disarm 处理
    hud();
  }

  /* ==========================================================================
   * 二、sort —— 拖拽 / 点选归位（证件按类别分到通道或工位）
   *   类别：A 深藏蓝 / B 深藏蓝 / C 中蓝 / 工作人员与媒体 冷灰 / PRESS（中蓝 + 冷灰框）
   *   放对：证件进工位并计数；放错：立即中文提示「正确去处」，证件回桌面。
   *   累计放错达到 maxErr（默认 3）→ 失败（可重来）；全部归位 → 成功。
   *   写入：Game.setFlag('ixSort', 1|0) 与 Game.setFlag('ixSortTry', n)。
   * ========================================================================== */

  function defaultCards() {
    return [
      { cat: 'A', name: 'A 类证件' }, { cat: 'B', name: 'B 类证件' }, { cat: 'B', name: 'B 类证件' },
      { cat: 'C', name: 'C 类证件' }, { cat: 'C', name: 'C 类证件' }, { cat: 'C', name: 'C 类证件' },
      { cat: 'S', name: '工作证' }, { cat: 'S', name: '媒体证' }, { cat: 'P', name: 'PRESS 证' }
    ];
  }

  function cardLabel(c, i) {
    if (c.label) return String(c.label);
    var base = c.cat === 'A' ? 'A 类证件' : c.cat === 'B' ? 'B 类证件' : c.cat === 'C' ? 'C 类证件'
      : c.cat === 'S' ? (c.name || '工作证') : 'PRESS 证';
    return base + (c.no ? ' ' + c.no : '');
  }

  function mount_sort(h) {
    var o = h.opt;
    var maxErr = Math.max(1, Math.round(num(o.maxErr, 3)));
    var deck = Array.isArray(o.items) && o.items.length ? o.items.slice() : defaultCards();
    var rng = makeRng(o.seed);
    var order = deck.map(function (c, i) { return i; }), i, j, t;
    for (i = order.length - 1; i > 0; i--) { j = Math.floor(rng() * (i + 1)); t = order[i]; order[i] = order[j]; order[j] = t; }
    var cards = order.map(function (idx) { return deck[idx]; });
    var targets = Array.isArray(o.targets) && o.targets.length ? o.targets.slice() : URNS.map(function (c) {
      return { id: c, label: (c === 'S' || c === 'P') ? (c === 'S' ? '服务工位' : '媒体通道') : c + ' 类通道', cat: c, seat: CATS[c].seat };
    });

    var placed = 0, errs = 0, sel = null, cardEls = [], targetEls = {};

    h.body.appendChild(mk('p', 'ix-brief', String(o.copy ||
      '桌面上散放着一叠证件。按类别把它们送到正确的通道或工位；放错会立刻提示，累计 ' + maxErr + ' 次放错本轮作废。')));

    var prog = mk('div', 'ix-progress');
    var stat = mk('span', 'ix-count');
    var bar = mk('div', 'ix-bar');
    var fillEl = mk('div', 'ix-bar-fill');
    setW(fillEl, '0%');
    bar.appendChild(fillEl);
    prog.appendChild(stat);
    prog.appendChild(bar);
    h.body.appendChild(prog);

    function hud() {
      stat.textContent = '已归位 ' + placed + ' / ' + cards.length + ' · 放错 ' + errs + ' / ' + maxErr;
      setW(fillEl, (cards.length ? placed / cards.length * 100 : 0).toFixed(2) + '%');
    }

    function say(text, tone) { msgEl.textContent = String(text || ''); msgEl.className = 'ix-msg' + (tone ? ' is-' + tone : ''); }

    function paintCards() {
      var desk = mk('div', 'ix-desk');
      for (var k = 0; k < cards.length; k++) desk.appendChild(cardEl(k));
      h.body.appendChild(desk);
      h.body.appendChild(mk('div', 'ix-kicker', '点击证件拿起 → 点击下面的通道放下（键盘：先按 1—9 选证，再方向键选通道、回车放下）'));
    }

    function cardEl(k) {
      var c = cards[k];
      var el = btn('', 'ix-card');
      el.setAttribute('data-idx', String(k));
      el.setAttribute('aria-pressed', 'false');
      var inner = mk('div', 'ix-card-illu');
      inner.appendChild(fillPaintSvg(c.cat));
      el.appendChild(inner);
      el.appendChild(mk('div', 'ix-card-t', c.cat === 'P' ? 'PRESS' : c.cat));
      el.appendChild(mk('div', 'ix-card-n', cardLabel(c, k)));
      el.setAttribute('aria-label', '第 ' + (k + 1) + ' 张，' + cardLabel(c, k) + '；点击拿起');
      el.addEventListener('click', function () { select(k); });
      el.draggable = true;
      el.addEventListener('dragstart', function (e) {
        if (h.final || el.classList.contains('ix-queued')) { if (e.preventDefault) e.preventDefault(); return; }
        try { e.dataTransfer.setData('text/plain', String(k)); e.dataTransfer.effectAllowed = 'move'; } catch (err) { /* 忽略 */ }
        select(k);
      });
      cardEls[k] = { el: el, queued: false, slot: mk('div', 'ix-slot') };
      cardEls[k].slot.appendChild(mk('span', null, c.cat === 'P' ? 'PRESS' : c.cat));
      cardEls[k].slot.appendChild(mk('span', null, c.no || ('#' + (k + 1))));
      return el;
    }

    function select(k) {
      if (h.final || cardEls[k].queued) return;
      sel = (sel === k) ? null : k;
      for (var i2 = 0; i2 < cardEls.length; i2++) {
        var ce = cardEls[i2].el;
        ce.className = 'ix-card' + (cardEls[i2].queued ? ' ix-queued' : '') + (i2 === sel ? ' is-focus' : '');
        ce.setAttribute('aria-pressed', i2 === sel ? 'true' : 'false');
      }
      if (sel !== null) say('已拿起「' + cardLabel(cards[sel], sel) + '」，现在点一个通道放下。', null);
    }

    function paintTargets() {
      var need = needExplain(targets);
      var wrap = mk('div');
      var row = mk('div', 'ix-targets');
      for (var k = 0; k < targets.length; k++) row.appendChild(targetEl(targets[k]));
      wrap.appendChild(row);
      if (need) {
        wrap.appendChild(mk('div', 'ix-kicker', '颜色对照（A/B 同为深藏蓝，但 A 走主席台、B 走贵宾区）：'));
        var chips = mk('div', 'ix-cor');
        for (var u = 0; u < URNS.length; u++) {
          var ch = mk('div', 'ix-cor-chip');
          var sw = mk('span', 'ix-cat', CATS[URNS[u]].press ? 'PRESS' : CATS[URNS[u]].label);
          sw.setAttribute('data-cat', URNS[u]);
          ch.appendChild(sw);
          ch.appendChild(mk('span', null, '→ ' + CATS[URNS[u]].seat.replace('CATE · ', '')));
          chips.appendChild(ch);
        }
        wrap.appendChild(chips);
      }
      h.body.appendChild(wrap);
      h.body.appendChild(msgEl);
    }

    var msgEl = mk('p', 'ix-msg');

    function targetEl(tg) {
      var el = mk('div', 'ix-drop');
      el.setAttribute('tabindex', '0');
      el.setAttribute('role', 'button');
      el.setAttribute('aria-label', (tg.label || tg.id) + '，点此放入已拿起的证件');
      var hd = mk('div', 'ix-drop-head');
      if (CATS[tg.cat]) {
        var sw = mk('span', 'ix-cat', CATS[tg.cat].press ? 'PRESS' : CATS[tg.cat].label);
        sw.setAttribute('data-cat', tg.cat);
        hd.appendChild(sw);
      }
      hd.appendChild(mk('span', 'ix-drop-name', tg.label || tg.id));
      el.appendChild(hd);
      el.appendChild(mk('div', 'ix-drop-seat', tg.seat || (CATS[tg.cat] && CATS[tg.cat].seat.replace('CATE · ', '')) || ''));
      el.appendChild(mk('div', 'ix-slots'));
      el.addEventListener('click', function () {
        if (h.final) return;
        if (sel === null) { say('先从桌面点一张证件拿起，再点这个通道。', 'warn'); return; }
        drop(sel, tg);
      });
      el.addEventListener('dragover', function (e) {
        if (e.preventDefault) e.preventDefault();
        if (e.dataTransfer) { try { e.dataTransfer.dropEffect = 'move'; } catch (err) { /* 忽略 */ } }
        el.classList.add('is-over');
      });
      el.addEventListener('dragleave', function () { el.classList.remove('is-over'); });
      el.addEventListener('drop', function (e) {
        if (e.preventDefault) e.preventDefault();
        el.classList.remove('is-over');
        var k = -1;
        try { k = parseInt(e.dataTransfer.getData('text/plain'), 10); } catch (err) { k = -1; }
        if (!(k >= 0 && k < cards.length)) k = sel === null ? -1 : sel;
        if (k >= 0) drop(k, tg);
      });
      el.addEventListener('keydown', function (e) {
        if (e.key !== 'Enter' && e.key !== ' ' && e.key !== 'Spacebar') return;
        shift(e);
        if (h.final) return;
        if (sel === null) { say('先按 1—9 选择证件，再回车放进这个通道。', 'warn'); return; }
        drop(sel, tg);
      });
      targetEls[tg.id] = el;
      return el;
    }

    function flashBad(el) {
      if (!el) return;
      el.classList.add('is-bad');
      later(h, function () { if (el.classList) el.classList.remove('is-bad'); }, 260);
    }

    function drop(k, tg) {
      if (h.final || k < 0 || k >= cards.length || cardEls[k].queued) return;
      var cd = cards[k];
      if (cd.cat !== tg.cat) {
        errs++;
        flashBad(cardEls[k].el);
        flashBad(targetEls[tg.id]);
        say('「' + cardLabel(cd, k) + '」不属于「' + (tg.label || tg.id) + '」。正确去处是 ' +
          (CATS[cd.cat] ? CATS[cd.cat].seat : '对应通道') + '。还剩 ' + Math.max(0, maxErr - errs) + ' 次机会。', 'warn');
        sel = null;
        select(-1);
        sel = null;
        hud();
        if (errs >= maxErr) {
          h.score0 = 0;
          h.stats.errs = errs; h.stats.cards = cards.length; h.stats.placed = placed;
          finalBox(h, 'lose', '本轮作废 · 放错过多',
            '分流失败：累计放错 ' + errs + ' 次，证件发错会给代表添麻烦。可在本轮重来。',
            ['已归位 ' + placed + ' / ' + cards.length, '放错 ' + errs + ' / ' + maxErr, '本环节得分 0']);
        }
        return;
      }
      cardEls[k].queued = true;
      cardEls[k].el.className = 'ix-card ix-queued';
      cardEls[k].el.disabled = true;
      var slots = targetEls[tg.id].children[2];
      slots.appendChild(cardEls[k].slot);
      var cap = Math.round(num(tg.cap, 0));
      if (cap > 0 && slots.children.length >= cap) targetEls[tg.id].classList.add('is-full');
      placed++;
      sel = null;
      for (var i2 = 0; i2 < cardEls.length; i2++) if (!cardEls[i2].queued) cardEls[i2].el.classList.remove('is-focus');
      hud();
      say('「' + cardLabel(cd, k) + '」已送入「' + (tg.label || tg.id) + '」。', 'ok');
      for (var f = 0; f < cardEls.length; f++) {
        if (!cardEls[f].queued) { try { cardEls[f].el.focus(); } catch (e) { /* 忽略 */ } break; }
      }
      if (placed >= cards.length) {
        h.score0 = Math.round(10 * (maxErr - errs) / maxErr);
        h.stats.errs = errs; h.stats.cards = cards.length; h.stats.placed = placed;
        finalBox(h, 'win', '分流完成 · ' + cards.length + ' 张全部归位',
          '放错 ' + errs + ' 次。证件类别与通道一一对应，代表不用来回折返。',
          ['放错 ' + errs + ' / ' + maxErr, '本环节得分 ' + h.score0]);
      }
    }

    var cursor = 0;
    KEYHANDLERS.sort = function (key, hh) {
      var d = key.length === 1 ? key.charCodeAt(0) - 48 : -1;
      if (d >= 1 && d <= 9) {
        if (d <= cards.length && !cardEls[d - 1].queued) select(d - 1);
        return true;
      }
      if (key === 'ArrowRight' || key === 'ArrowLeft' || key === 'ArrowDown' || key === 'ArrowUp') {
        for (var t2 = 0; t2 < targets.length; t2++) targetEls[targets[t2].id].classList.remove('is-over');
        cursor = (cursor + ((key === 'ArrowRight' || key === 'ArrowDown') ? 1 : -1) + targets.length) % targets.length;
        targetEls[targets[cursor].id].classList.add('is-over');
        var tg = targets[cursor];
        say('通道：' + (tg.label || tg.id) + (sel === null ? '（先按 1—9 选证）' : '（回车放入）'), null);
        return true;
      }
      return false;
    };

    paintCards();
    paintTargets();
    hud();
    for (var z = 0; z < cardEls.length; z++) if (!cardEls[z].queued) { h.firstFocus = cardEls[z].el; break; }
    function needExplain(list) {
      for (var q = 0; q < list.length; q++) if (list[q].cat === 'S' || list[q].cat === 'P') return true;
      return false;
    }
  }

  /* ==========================================================================
   * 三、order —— 顺序点选（1—9 号贵宾按座次依次落座）
   *   必须按 1→2→…→N 点座位号；点座号 ≠ 下一位编号即失误（座位不放人）。
   *   顺序失误超过 maxErr（默认 0）→ 失败（可重来）；全部落座 → 成功。
   *   写入：Game.setFlag('ixOrder', 1|0) 与 Game.setFlag('ixOrderTry', n)。
   * ========================================================================== */

  function mount_order(h) {
    var o = h.opt;
    var maxErr = Math.max(0, Math.round(num(o.maxErr, 0)));
    var guests = Array.isArray(o.guests) && o.guests.length ? o.guests.slice() :
      GUESTS.map(function (nm, i) { return { no: i + 1, name: nm }; });
    var n = guests.length, next = 1, errs = 0, seatEls = [], rowEls = [], i;

    h.body.appendChild(mk('p', 'ix-brief', String(o.copy ||
      '贵宾已到齐。按 1—' + n + ' 号的座次顺序依次把人引到第一排；顺序错了就得重来。')));

    var prog = mk('div', 'ix-progress');
    var countEl = mk('span', 'ix-count');
    var bar = mk('div', 'ix-bar');
    var fillEl = mk('div', 'ix-bar-fill');
    setW(fillEl, '0%');
    bar.appendChild(fillEl);
    prog.appendChild(countEl);
    prog.appendChild(bar);
    h.body.appendChild(prog);

    var msgEl = mk('p', 'ix-msg');
    function say(text, tone) { msgEl.textContent = String(text || ''); msgEl.className = 'ix-msg' + (tone ? ' is-' + tone : ''); }
    function hud() {
      countEl.textContent = '已落座 ' + (next - 1) + ' / ' + n + ' · 顺序失误 ' + errs + ' / ' + maxErr;
      setW(fillEl, ((next - 1) / n * 100).toFixed(2) + '%');
    }

    h.body.appendChild(mk('div', 'ix-kicker', '第一排 · 主席台（点座位号，把下一位贵宾引过去）'));
    var seats = mk('div', 'ix-seats');
    for (i = 1; i <= n; i++) seats.appendChild(seatEl(i));
    h.body.appendChild(seats);
    h.body.appendChild(mk('div', 'ix-kicker', '待入场贵宾（按编号依次）'));
    var list = mk('div', 'ix-guests');
    for (i = 0; i < guests.length; i++) list.appendChild(guestEl(guests[i], i === 0));
    h.body.appendChild(list);
    h.body.appendChild(msgEl);

    function seatEl(no) {
      var b = btn(no + ' 号座', 'ix-seat');
      b.setAttribute('data-seat', String(no));
      b.setAttribute('aria-label', no + ' 号座，空位');
      b.addEventListener('click', function () { occupy(no); });
      seatEls[no] = b;
      return b;
    }

    function guestEl(g, pending) {
      var row = mk('div', pending ? 'ix-guest is-pending' : 'ix-guest');
      row.setAttribute('data-no', String(g.no));
      var hd = mk('div', 'ix-guest-head');
      hd.appendChild(mk('span', 'ix-guest-no', String(g.no)));
      hd.appendChild(mk('span', 'ix-guest-name', g.name || ('贵宾 ' + g.no)));
      hd.appendChild(mk('span', 'ix-guest-seat', '待落座'));
      row.appendChild(hd);
      rowEls[g.no] = row;
      return row;
    }

    function guestOf(no) {
      for (var k = 0; k < guests.length; k++) if (guests[k].no === no) return guests[k];
      return null;
    }

    function occupy(no) {
      if (h.final) return;
      var gu = guestOf(next);
      if (!gu) return;
      if (no !== gu.no) {
        errs++;
        var se = seatEls[no];
        if (se && !se.disabled) {
          se.classList.add('is-bad');
          later(h, function () { if (se.classList) se.classList.remove('is-bad'); }, 260);
        }
        var why = no < next ? '「' + no + ' 号座」已经坐人了，' : '顺序反了：' + no + ' 号不能先于 ' + gu.no + ' 号落座，';
        say(why + '下一位是 ' + gu.no + ' 号 ' + (gu.name || '') + '。再试一次。', 'warn');
        hud();
        if (errs > maxErr) fail();
        return;
      }
      var el = seatEls[no];
      el.textContent = no + ' · ' + (gu.name || '贵宾');
      el.className = 'ix-seat is-filled';
      el.disabled = true;
      el.setAttribute('aria-label', no + ' 号座，' + (gu.name || '') + '，已落座');
      if (rowEls[no]) {
        rowEls[no].className = 'ix-guest is-done';
        rowEls[no].children[0].children[2].textContent = no + ' 号座';
      }
      var doneNo = next;
      next++;
      if (next <= n && rowEls[next]) {
        rowEls[next].className = 'ix-guest is-pending';
        try { seatEls[next].focus(); } catch (e) { /* 忽略 */ }
      }
      hud();
      if (next > n) {
        var score = Math.max(2, Math.round(10 * (n - errs) / n) - (errs > 0 ? 1 : 0));
        h.score0 = score;
        h.stats.orderErrs = errs; h.stats.guests = n;
        finalBox(h, 'win', '落座完成 · 1—' + n + ' 号到位',
          '贵宾按编号顺序引至第一排，致辞不会因错位中断。',
          ['顺序失误 ' + errs + ' / ' + maxErr, '本环节得分 ' + score]);
        return;
      }
      say((gu.name || '贵宾') + ' 已在 ' + doneNo + ' 号座。下一位：' + next + ' 号。', 'ok');
    }

    function fail() {
      h.score0 = 0;
      h.stats.orderErrs = errs; h.stats.guests = n; h.stats.seated = next - 1;
      finalBox(h, 'lose', '顺序错位 · 本轮作废',
        '引导失败：顺序失误 ' + errs + ' 次超过允许的 ' + maxErr + ' 次。可在本轮重来。',
        ['已落座 ' + (next - 1) + ' / ' + n, '顺序失误 ' + errs + ' 次', '本环节得分 0']);
    }

    h.firstFocus = seatEls[1];
    KEYHANDLERS.order = function (k, hh) {
      var d = k.length === 1 ? k.charCodeAt(0) - 48 : -1;
      if (d >= 1 && d <= n && seatEls[d] && !seatEls[d].disabled) { occupy(d); return true; }
      return false;
    };
    hud();
  }

  /* ------------------------------------------------------------ 入口 */

  function run(kind, opts, onDone) {
    if (KINDS.indexOf(kind) < 0) {
      if (window.console) window.console.warn('[interact] 未知 kind：' + kind);
      return null;
    }
    if (!document.body) {
      if (window.console) window.console.warn('[interact] document.body 尚未就绪');
      return null;
    }
    if (S.active) closeNow('skip', 'superseded');   // 上一轮没收口先安全收口，绝不留悬挂
    var o = opts || {};
    var id = String(o.id || (DEFAULTS[kind] && DEFAULTS[kind].id) || kind);
    if (S.seen[id] && !o.force) {
      if (window.console) window.console.info('[interact] 已结束过的交互，跳过重复触发：' + id);
      return null;
    }
    var cb = typeof onDone === 'function' ? onDone : (typeof o.onDone === 'function' ? o.onDone : null);
    var h = build(kind, o, cb);
    S.active = h;
    mountAll(h);
    return {
      kind: h.kind,
      id: h.id,
      close: function () { return closeNow('skip', 'api-close'); },
      get done() { return !!h.done; },
      get cancelled() { return !!h.cancelled; },
      get result() { return h.res; }
    };
  }

  function close() { return closeNow('skip', 'api-close'); }

  window.Interact = {
    run: run,
    close: close,
    isOpen: function () { return !!S.active; },
    active: function () { var h = S.active; return h ? { kind: h.kind, id: h.id } : null; },
    KINDS: KINDS.slice(),
    FLAGS: FLAGS,
    version: VERSION,
    _reset: function () { S.seen = {}; }
  };
})(window, document);