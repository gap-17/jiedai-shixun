/* report.js —— 右上角实时成绩面板 + 结算五维能力雷达图
 * 依赖：window.GAME_DATA（只读结构）、window.Game（只读快照）
 * 约束：纯 ES2018，无 import/export/fetch；全部 DOM 由 createElement + textContent 构建；
 *       样式由本文件注入 <style>（类名统一 rp- 前缀）；不读写任何其它文件。
 *
 * 对外 API：window.Report = { mount(opts), update(gameState), panelToggle(force), radarSVG(stats), destroy(), stats(gameState), analyze() }
 * 维度分数归属：每道已作答决策点的档位分，同时计入它所属的一个或多个维度（权重之和为 1）。
 *   流程规范 ← 决策点所在地的编号主体（1 / 2 / 3 / 4 / 5 / 2X / 3X / 4X / 5X，共 10 个）
 *   应变处置 ← 追加卡（X 场）与情境题（含 callDesk 闸门、时间压力）
 *   沟通礼仪 ← 人际题（对话对象为来宾 / 主持人 / 媒体）
 *   协同调度 ← 需同步其他岗位或流程的题（总值班台、签到组、引导组、统筹）
 *   风险意识 ← 需先确认或先上报再动的题，外加「先问您是哪位」的扣分
 */
(function () {
  'use strict';

  var GAME_KEY = 'yyzs-jiedai-v1';
  var ACH_KEY = 'yyzs-jiedai-ach-v1';
  var RANK_BASE = { S: 285, A: 240, B: 180, C: 120 };
  var RANK_FULL = 320;
  var TIER_NAME = { correct: '处置得当', plausible: '差一步', wrong: '这样不行' };
  var TIER_DELTA = { correct: 10, plausible: 0, wrong: -8 };
  var TIER_KEY = { correct: 'ok', plausible: 'warn', wrong: 'bad' };
  var DIMS = [
    { code: 'proc', name: '流程规范', w: 'PRC' },
    { code: 'flex', name: '应变处置', w: 'FLX' },
    { code: 'comm', name: '沟通礼仪', w: 'COM' },
    { code: 'coop', name: '协同调度', w: 'OPS' },
    { code: 'risk', name: '风险意识', w: 'RSK' }
  ];

  function dimDefs() {
    return DIMS.map(function (d) { return { code: d.code, name: d.name, w: d.w }; });
  }

  /* 每题的维度权重：五维之和恒为 1（同一档位分被分摊，不重复计算）。
   * key 为题号，value 为 { proc, flex, comm, coop, risk } 中的若干项。
   * 依据的是该题在 data.js 中的情境（见文件头注释与报告第 3 节）。 */
  var DIM_MAP = {
    '1-1': { comm: 1 },                                        // 开场自报身份：话术礼序
    '1-2': { comm: 0.5, risk: 0.5 },                           // 雨天接站：体贴 + 现场隐患
    '1-3': { proc: 0.5, coop: 0.5 },                           // 接站交接：流程 + 与司机协同
    '2-1': { proc: 0.4, coop: 0.3, comm: 0.3 },                // 三通道分流
    '2-2': { proc: 0.5, risk: 0.5 },                           // 名单背对对方：规范 + 信息保护
    '2-3': { proc: 0.4, risk: 0.4, coop: 0.2 },                // 断网零杠：先报总值班台
    '2-4': { comm: 0.5, proc: 0.5 },                           // 签到环节的对接
    '2X-1': { flex: 0.7, proc: 0.3 },                          // 临时换人
    '2X-2': { flex: 0.5, proc: 0.3, comm: 0.2 },               // 名单查无：侧厅等候 + 现场补录
    '3-1': { comm: 0.4, proc: 0.3, risk: 0.3 },                // 贵宾引领尺度
    '3-2': { coop: 1 },                                        // 九张沙发：调度调配
    '3-3': { proc: 0.6, comm: 0.4 },                           // 引领路线与介绍
    '3X-1': { flex: 0.8, comm: 0.2 },                          // 临时换人不说为什么
    '4-1': { proc: 0.7, flex: 0.3 },                           // 打断掌声的时机
    '4-2': { proc: 1 },                                        // 台上五件事
    '4-3': { proc: 0.5, risk: 0.3, comm: 0.2 },                // 不站在画面里
    '4-4': { proc: 0.7, coop: 0.3 },                           // 表决五件事
    '4X-1': { flex: 0.5, risk: 0.5 },                          // 三成留白
    '5-1': { flex: 0.3, coop: 0.4, risk: 0.3 },                // 二十四小时（callDesk）
    '5-2': { flex: 0.6, proc: 0.4 },                           // 突发处置主体
    '5-3': { flex: 0.5, coop: 0.5 },                           // 超员三十分钟
    '5X-1': { flex: 1 },                                        // 追加卡：临场应对
    '5X-2': { flex: 0.5, comm: 0.5 }                            // 追加卡收尾
  };

  // 追加卡一律额外计入「应变处置」，保证出现 X 场时该维度不为 0
  var BONUS_DIM = { flex: 0.35, proc: 0.65 };
  // 「先问您是哪位」——反序问话：直接扣沟通礼仪（F18 的扣分来源）
  var ASKED_WHO = { comm: 3 };

  var st = {
    mounted: false,
    root: null,
    game: null,
    doc: null,
    styleEl: null,
    panel: null,
    scoreEl: null,
    rankEl: null,
    achEl: null,
    achNamesEl: null,
    toggleEl: null,
    logEl: null,
    logHeadEl: null,
    logListEl: null,
    radarWrap: null,
    radarSvg: null,
    radarPoly: null,
    radarDots: [],
    radarVals: [],
    radarComment: null,
    collapsed: true,
    logShown: true,
    logUser: false,
    modalHidden: false,
    collapsedBeforeModal: true,
    warnedRoot: false,
    last: null,
    offs: []
  };

  /* ------------------------------------------------------------------ 工具 */

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  function safe(fn, d) { try { return fn(); } catch (e) { return d; } }

  function data() {
    try { if (typeof window !== 'undefined' && window.GAME_DATA) return window.GAME_DATA; } catch (e) {}
    return null;
  }

  function scenes() { var d = data(); return (d && d.scenes) || []; }

  function achDefs() { var d = data(); return (d && d.achievements) || []; }

  function route() {
    var d = data(), r = d && d.meta && d.meta.route, i, out = [];
    if (r && r.length) return r.slice();
    var arr = scenes();
    for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id) out.push(arr[i].id);
    return out;
  }

  function findScene(id) {
    var arr = scenes(), i;
    for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) return arr[i];
    return null;
  }

  // 1 基定位：每一步属于哪个场（主场景或追加卡）
  function locate(stepId) {
    var arr = scenes(), i, j, steps;
    for (i = 0; i < arr.length; i++) {
      var sc = arr[i];
      if (!sc) continue;
      steps = sc.steps || [];
      for (j = 0; j < steps.length; j++) {
        if (steps[j] && steps[j].id === stepId) return { scene: sc, bonus: null, step: steps[j] };
      }
      if (sc.bonus && sc.bonus.steps) {
        for (j = 0; j < sc.bonus.steps.length; j++) {
          if (sc.bonus.steps[j] && sc.bonus.steps[j].id === stepId) return { scene: sc, bonus: sc.bonus, step: sc.bonus.steps[j] };
        }
      }
    }
    return null;
  }

  function rankScale() {
    var d = data(), max = d && d.meta ? num(d.meta.maxScore) : 0;
    if (!max || max >= RANK_FULL) return 1;
    return max / RANK_FULL;
  }

  function thresholds() {
    var f = rankScale();
    return {
      S: Math.ceil(RANK_BASE.S * f),
      A: Math.ceil(RANK_BASE.A * f),
      B: Math.ceil(RANK_BASE.B * f),
      C: Math.ceil(RANK_BASE.C * f)
    };
  }

  // 优先用 core.js 的实现，取不到时按同一公式本地重算
  function rank(score) {
    var g = st.game;
    if (g && typeof g.rank === 'function') {
      var r = safe(function () { return g.rank(score); }, null);
      if (typeof r === 'string' && r) return r;
    }
    var t = thresholds(), s = num(score);
    if (s >= t.S) return 'S';
    if (s >= t.A) return 'A';
    if (s >= t.B) return 'B';
    if (s >= t.C) return 'C';
    return 'D';
  }

  // 总分为 0 时评级仍按阈值给 D，保持与 core.js 一致
  function clamp100(v) { return Math.max(0, Math.min(100, Math.round(num(v) * 10) / 10)); }

  function mk(doc, tag, cls, text) {
    var n = doc.createElement(tag);
    if (cls) n.className = cls;
    // 只写文字、绝不保留空字符串：真实 DOM 里空 textContent 也会生成文本节点
    if (text !== undefined && text !== null) setText(n, text);
    return n;
  }

  function clear(n) { if (!n) return; while (n.firstChild) n.removeChild(n.firstChild); }

  function setText(n, text) {
    if (!n) return;
    var v = String(text);
    n.textContent = v;
    if (n.textContent !== v) n.textContent = v;   // 兼容「写空串但未清子节点」的实现
  }

  function setAttr(n, k, v) {
    if (!n) return;
    if (v === null || v === undefined || v === '') { if (n.removeAttribute) n.removeAttribute(k); return; }
    n.setAttribute(k, String(v));
  }

  /* ------------------------------------------------------- 状态归一化 */

  function memGet(key) {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage.getItem(key);
    } catch (e) {}
    return null;
  }

  function memParse(raw, fallback) {
    if (!raw) return fallback;
    try { var v = JSON.parse(raw); return v && typeof v === 'object' ? v : fallback; } catch (e) { return fallback; }
  }

  function normalize(input) {
    var g = st.game;
    var live = null;
    if (g && typeof g.state === 'object' && g.state) live = safe(function () { return g.state; }, null);

    var a = input && typeof input === 'object' ? input : null;
    var sa = (a && a.state && typeof a.state === 'object') ? a.state : (a || {});
    if (!sa.answers && live && live.answers) sa = live;

    var liveAch = live && live.achievements && live.achievements.length ? live.achievements : [];
    var ach = sa.achievements || a && a.achievements || liveAch || [];

    var out = {
      phase: String(sa.phase || (a && a.phase) || 'idle'),
      sceneId: sa.sceneId || null,
      score: Math.max(0, num(sa.score)),
      answers: (sa.answers && typeof sa.answers === 'object') ? sa.answers : {},
      flags: (sa.flags && typeof sa.flags === 'object') ? sa.flags : {},
      seen: Array.isArray(sa.seen) ? sa.seen.slice() : [],
      sceneScores: (sa.sceneScores && typeof sa.sceneScores === 'object') ? sa.sceneScores : {},
      achievements: Array.isArray(ach) ? ach.slice() : [],
      calledDesk: !!sa.calledDesk
    };

    if (!input) {
      // 未传参：先读存档，再叠加快照（快照在 idle 时不会主动读存档）
      var saved = memParse(memGet(GAME_KEY), null);
      if (saved && typeof saved === 'object' && !(out.answers && Object.keys(out.answers).length)) {
        out.answers = (saved.answers && typeof saved.answers === 'object') ? saved.answers : {};
        out.flags = (saved.flags && typeof saved.flags === 'object') ? saved.flags : {};
        out.seen = Array.isArray(saved.seen) ? saved.seen : out.seen;
        out.sceneScores = (saved.sceneScores && typeof saved.sceneScores === 'object') ? saved.sceneScores : {};
        out.score = Math.max(0, num(saved.score));
        out.phase = String(saved.phase || out.phase);
        out.calledDesk = !!saved.calledDesk;
      }
      if (!out.achievements.length) {
        var achRaw = memParse(memGet(ACH_KEY), null);
        if (Array.isArray(achRaw)) out.achievements = achRaw.slice();
      }
    }
    return out;
  }

  /* ----------------------------------------------- 作答明细（供面板与雷达图共用） */

  function answerList(s) {
    var out = [], arr = route(), i;
    for (i = 0; i < arr.length; i++) {
      var sc = findScene(arr[i]);
      if (!sc) continue;
      stepIds(sc, arr[i], sc.steps, s, out, false);
      if (sc.bonus) stepIds(sc, sc.bonus.id, sc.bonus.steps, s, out, true);
    }
    // 数据里找不到的题（理论上不会出现）按 id 顺序补在末尾
    var extra = Object.keys(s.answers || {}), j;
    for (j = 0; j < extra.length; j++) {
      if (!locate(extra[j]) && TIER_DELTA.hasOwnProperty(s.answers[extra[j]])) {
        out.push({ stepId: extra[j], tier: s.answers[extra[j]], sceneId: null, sceneName: '', isBonus: false });
      }
    }
    return out;
  }

  function stepIds(sc, sceneId, list, s, out, isBonus) {
    var i;
    list = list || [];
    for (i = 0; i < list.length; i++) {
      var stp = list[i];
      if (!stp || !stp.id) continue;
      var tier = s.answers[stp.id];
      if (!TIER_DELTA.hasOwnProperty(tier)) continue;
      out.push({ stepId: stp.id, tier: tier, sceneId: sceneId, sceneName: (sc && sc.name) || sceneId, isBonus: !!isBonus });
    }
  }

  /* --------------------------------------------------------- 五维计算 */

  function weightsOf(stepId, isBonus) {
    var base = DIM_MAP[stepId], out = {}, k;
    if (!base) base = isBonus ? BONUS_DIM : { proc: 0.5, flex: 0.5 };
    var sum = 0;
    for (k in base) if (base.hasOwnProperty(k)) sum += base[k];
    if (sum <= 0) return { proc: 1 };
    for (k in base) if (base.hasOwnProperty(k)) out[k] = base[k] / sum;
    return out;
  }

  // 无参调用时取本地缓存：优先 st.state（上一次 update 归一化的结果），其次读存档
  function stats(input) {
    var s, avg = 0, i, k, list, acc = {}, scores = [], total, d;
    if (input && input.answers && input.flags) s = input;
    else if (!input && st.state && st.state.answers && Object.keys(st.state.answers).length) s = st.state;
    else s = normalize(input || null);
    list = answerList(s);
    if (s.flags && s.flags.askedWho) {
      for (k in ASKED_WHO) if (ASKED_WHO.hasOwnProperty(k)) acc[k] = num(acc[k]) - ASKED_WHO[k];
    }
    var correct = 0, plausible = 0, wrong = 0, bonusTotal = 0, bonusDone = 0;
    var touched = {};   // 该维是否有过实际参与（决定是「基线 50」还是「待作答」）
    for (i = 0; i < list.length; i++) {
      var it = list[i];
      var delta = TIER_DELTA[it.tier];
      var w = weightsOf(it.stepId, it.isBonus);
      for (k in w) if (w.hasOwnProperty(k)) { acc[k] = num(acc[k]) + w[k] * delta; touched[k] = true; }
      if (it.tier === 'correct') correct++;
      else if (it.tier === 'plausible') plausible++;
      else wrong++;
      if (it.isBonus) { bonusTotal++; bonusDone++; }
    }
    total = s.score;
    for (i = 0; i < DIMS.length; i++) {
      d = DIMS[i];
      scores.push({ code: d.code, name: d.name, w: d.w, value: clamp100(50 + num(acc[d.code])), touched: !!touched[d.code] });
      avg += scores[i].value;
    }
    avg = Math.round((avg / DIMS.length) * 10) / 10;

    return {
      total: total,
      rank: rank(total),
      dims: scores,
      avg: avg,
      answered: list.length,
      untouched: scores.every(function (x) { return !x.touched; }),
      correct: correct,
      plausible: plausible,
      wrong: wrong,
      bonusDone: bonusDone,
      bonusTotal: bonusTotal,
      achievements: s.achievements || [],
      achTotal: achDefs().length,
      answers: list,
      comment: commentOf(total, scores, { bonusDone: bonusDone, bonusTotal: bonusTotal })
    };
  }

  function commentOf(total, d, s) {
    var weak = null, i;
    for (i = 0; i < d.length; i++) if (!weak || d[i].value < weak.value) weak = d[i];
    var bonusTail = s.bonusTotal > 0 ? '追加情境共 ' + s.bonusDone + ' / ' + s.bonusTotal + ' 次被触发，' : '';
    if (total >= 285) return '全流程几无偏差：先报身份、先核名单、先报总值班台，每一步都踩在流程上。' + bonusTail + '接待组的标准动作已经养成，接下来可以把这份稳当带到带新人上。';
    if (total >= 240) return '整体规范到位，个别环节还差半步：' + weak.name + '是最薄弱的一项。' + bonusTail + '把这一项的标准话术背熟、动作再往前一步，就能摸到优秀。';
    if (total >= 180) return '流程大方向正确，但在几个关键时刻判断偏了：' + weak.name + '明显低于其他维度。' + bonusTail + '建议回看扣分明细里每一处「这样不行」，把当时该做的第一步补回来。';
    if (total >= 120) return '出现了多处偏差，主要问题集中在' + weak.name + '。' + bonusTail + '接待不是靠临场发挥，而是把「先报自己、再问对方；不知道就报总值班台」变成条件反射。';
    return '大量环节偏离了接待规范，' + weak.name + '尤其薄弱。' + bonusTail + '请先回到开场三句：报身份、问来意、不承诺；再逐步补齐每一场的动作顺序。';
  }

  /* ------------------------------------------------------------ 样式 */

  var CSS = [
    // 让开 .ach-toasts（fixed，top:calc(56px + 12px)，高约 96px）：面板从弹窗下沿起算，
    // 成就弹窗出现 3 秒内也不会盖住面板头部；窄屏另见 @media 分支改为「弹窗右移让位」。
    '.rp-layer{position:fixed;top:calc(56px + 12px + 96px);right:12px;z-index:3;pointer-events:none;',
    'font-family:"Source Han Sans SC","Noto Sans CJK SC","Microsoft YaHei","PingFang SC",sans-serif;font-size:13px;line-height:20px;}',
    '.rp-panel{pointer-events:auto;display:flex;flex-direction:column;width:252px;max-height:calc(100vh - 56px - 108px - 210px);',
    'background:#183159;border:1px solid rgba(195,201,209,.42);border-left:3px solid #2E6BA8;border-radius:6px;',
    'color:#FFFFFF;overflow:hidden;box-shadow:0 6px 18px rgba(20,26,34,.32);}',
    '.rp-panel.is-collapsed{width:auto;}',
    '.rp-head{display:flex;align-items:center;gap:8px;width:100%;padding:6px 8px;border:0;margin:0;',
    'background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;}',
    '.rp-head:hover{background:rgba(46,107,168,.18);}',
    '.rp-head:focus-visible{outline:2px solid #2E6BA8;outline-offset:-2px;}',
    '.rp-title{flex:none;font-size:11px;font-weight:600;line-height:16px;letter-spacing:.08em;color:#C3C9D1;}',
    '.rp-score{flex:none;font-size:15px;font-weight:600;line-height:20px;color:#FFFFFF;font-variant-numeric:tabular-nums;}',
    '.rp-rank{flex:none;font-size:11px;font-weight:600;line-height:16px;padding:0 5px;border-radius:3px;',
    'border:1px solid rgba(195,201,209,.42);color:#2E6BA8;font-variant-numeric:tabular-nums;}',
    '.rp-rank[data-rank="S"]{color:#2F7D5B;border-color:#2F7D5B;}',
    '.rp-rank[data-rank="B"],.rp-rank[data-rank="C"],.rp-rank[data-rank="D"]{color:#C3C9D1;}',
    '.rp-ach{flex:none;margin-left:auto;font-size:11px;line-height:16px;color:#C3C9D1;font-variant-numeric:tabular-nums;}',
    '.rp-arrow{flex:none;font-size:10px;line-height:16px;color:#2E6BA8;transform:rotate(180deg);transition:transform 200ms cubic-bezier(.2,0,.2,1);}',
    '.rp-panel:not(.is-collapsed) .rp-arrow{transform:rotate(0deg);}',
    '.rp-body{display:flex;flex-direction:column;gap:6px;padding:0 8px 8px;min-height:0;overflow-y:auto;',
    'border-top:1px solid rgba(195,201,209,.22);padding-top:6px;}',
    '.rp-sub{display:flex;align-items:baseline;gap:6px;font-size:11px;line-height:16px;color:#C3C9D1;}',
    '.rp-sub b{font-weight:600;color:#FFFFFF;font-variant-numeric:tabular-nums;}',
    '.rp-latest{display:flex;flex-wrap:wrap;gap:4px;}',
    '.rp-chip{display:inline-flex;align-items:center;gap:4px;padding:1px 6px;border-radius:3px;font-size:11px;line-height:16px;',
    'border:1px solid rgba(195,201,209,.42);color:#FFFFFF;white-space:nowrap;}',
    '.rp-chip code{font-family:inherit;font-size:10px;letter-spacing:.06em;color:#C3C9D1;}',
    '.rp-row{display:flex;align-items:baseline;gap:6px;font-size:12px;line-height:18px;color:#FFFFFF;}',
    '.rp-row code{flex:none;font-family:inherit;font-size:11px;letter-spacing:.04em;color:#C3C9D1;font-variant-numeric:tabular-nums;}',
    '.rp-tag{flex:none;padding:0 4px;border-radius:2px;font-size:11px;line-height:16px;}',
    '.rp-tag.is-ok{color:#2F7D5B;border:1px solid #2F7D5B;}',
    '.rp-tag.is-warn{color:#B8782A;border:1px solid #B8782A;}',
    '.rp-tag.is-bad{color:#A33A3A;border:1px solid #A33A3A;}',
    '.rp-d{flex:none;font-size:11px;line-height:16px;font-variant-numeric:tabular-nums;}',
    '.rp-d.is-ok{color:#2F7D5B;}',
    '.rp-d.is-warn{color:#B8782A;}',
    '.rp-d.is-bad{color:#A33A3A;}',
    '.rp-net{margin-left:auto;flex:none;font-size:11px;line-height:16px;color:#C3C9D1;font-variant-numeric:tabular-nums;}',
    '.rp-empty{margin:0;font-size:11px;line-height:16px;color:#C3C9D1;}',
    'svg .rp-empty{fill:#C3C9D1;font-size:9px;letter-spacing:1px;}',
    'svg .rp-empty-off{display:none;}',
    'svg .rp-hint{fill:#C3C9D1;font-size:7px;opacity:.82;}',
    'svg .rp-hint-off{display:none;}',
    'svg .rp-poly.is-empty{stroke:#C3C9D1;stroke-width:1.2;}',
    '.rp-toggle{pointer-events:auto;align-self:flex-start;margin-top:4px;padding:2px 8px;border-radius:3px;',
    'border:1px solid rgba(195,201,209,.42);background:transparent;color:#FFFFFF;font:inherit;font-size:11px;line-height:16px;cursor:pointer;}',
    '.rp-toggle:hover{border-color:#2E6BA8;color:#2E6BA8;}',
    '.rp-toggle:focus-visible{outline:2px solid #2E6BA8;outline-offset:1px;}',
    '.rp-log{display:flex;flex-direction:column;gap:6px;padding-top:6px;border-top:1px solid rgba(195,201,209,.22);}',
    '.rp-log-head{display:flex;align-items:baseline;justify-content:space-between;gap:8px;font-size:11px;line-height:16px;color:#C3C9D1;}',
    '.rp-log-head b{font-weight:600;color:#FFFFFF;font-variant-numeric:tabular-nums;}',
    '.rp-log-list{margin:0;padding:0;list-style:none;display:flex;flex-direction:column;gap:2px;}',
    '.rp-grp{display:flex;align-items:baseline;gap:6px;margin-top:2px;font-size:11px;line-height:16px;color:#2E6BA8;}',
    '.rp-grp b{font-weight:600;}',
    '.rp-grp .rp-net{color:#2E6BA8;}',
    '.rp-panel.is-hidden-by-layer{display:none;}',
    '.rp-panel.is-modal-hidden{display:none;}',
    '.rp-radar{margin-top:12px;padding:12px;background:#183159;border:1px solid rgba(195,201,209,.42);border-left:3px solid #2E6BA8;',
    'border-radius:6px;pointer-events:auto;}',
    // 嵌进结算页既有布局：跟着容器宽度铺开，不再有浮层外边距
    '.rp-radar.is-embedded{margin-top:0;width:100%;box-sizing:border-box;}',
    '.rp-radar.is-embedded .rp-svg{max-width:420px;margin:0 auto;display:block;}',
    '.rp-radar-head{display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;color:#FFFFFF;}',
    '.rp-radar-title{font-size:15px;font-weight:600;line-height:22px;}',
    '.rp-radar-sub{font-size:11px;line-height:16px;letter-spacing:.08em;color:#C3C9D1;}',
    '.rp-svg{display:block;width:100%;max-width:360px;height:auto;margin:4px auto 0;overflow:visible;}',
    '.rp-ring{fill:none;stroke:rgba(195,201,209,.38);stroke-width:1;}',
    '.rp-axis{stroke:rgba(195,201,209,.3);stroke-width:1;}',
    '.rp-poly{fill:rgba(46,107,168,.32);stroke:#2E6BA8;stroke-width:2;stroke-linejoin:round;',
    'transition:points 360ms cubic-bezier(.2,0,.2,1);}',
    '.rp-dot{fill:#FFFFFF;stroke:#2E6BA8;stroke-width:1.5;transition:cx 360ms cubic-bezier(.2,0,.2,1),cy 360ms cubic-bezier(.2,0,.2,1);}',
    '.rp-lab{fill:#FFFFFF;font-family:inherit;font-size:11px;dominant-baseline:middle;}',
    '.rp-num{fill:#2E6BA8;font-family:inherit;font-size:10px;font-weight:600;dominant-baseline:middle;font-variant-numeric:tabular-nums;}',
    '.rp-comment{margin:8px 0 0;font-size:13px;line-height:22px;color:#C3C9D1;}',
    // 窄屏（<900px）：竖向可用高度不足以再让出 96px，故改回贴着 HUD 下沿，
    // 同时把 max-height 收紧到 46vh，保证面板与底部台词框之间仍留出安全间距；
    // 该分支下若成就弹窗正在显示，弹窗会压住折叠态头部最多 3 秒，但面板本体不遮挡选项区。
    '@media (max-width:900px){.rp-layer{top:calc(56px + 8px);}',
    '.rp-panel{width:220px;max-height:46vh;}}',
    '@media (max-width:720px){.rp-layer{right:8px;}.rp-panel{width:196px;max-height:42vh;}}',
    '@media (prefers-reduced-motion:reduce){.rp-poly,.rp-dot,.rp-arrow{transition:none;}}'
  ].join('');

  function injectStyle(doc) {
    var el = mk(doc, 'style');
    el.setAttribute('data-rp-style', '1');
    el.textContent = CSS;
    (doc.head || doc.documentElement).appendChild(el);
    return el;
  }

  /* ----------------------------------------------------------- 面板构建 */

  // 点表头切换折叠/展开；展开明细由「明细」「收起明细」按钮单独控制
  function onHeadClick() {
    var panel = st.panel;
    if (!panel) return;
    togglePanel(panel, panel.getAttribute('data-rp-collapsed') !== 'true');
  }

  function onToggleClick() {
    if (!st.panel) return;
    if (st.panel.getAttribute('data-rp-collapsed') === 'true') togglePanel(st.panel, false);
    toggleLog(st.panel);
  }

  function buildPanel(doc, root) {
    var layer = mk(doc, 'div', 'rp-layer');
    var panel = mk(doc, 'div', 'rp-panel is-collapsed');
    panel.setAttribute('role', 'region');
    panel.setAttribute('aria-label', '实时成绩');

    panel._head = mk(doc, 'button', 'rp-head');
    panel._head.type = 'button';
    panel._head.setAttribute('aria-expanded', 'false');
    panel._title = mk(doc, 'span', 'rp-title', '实时成绩');
    panel._score = mk(doc, 'span', 'rp-score', '0');
    panel._rank = mk(doc, 'span', 'rp-rank', 'D');
    panel._ach = mk(doc, 'span', 'rp-ach', '成就 0/0');
    panel._arrow = mk(doc, 'span', 'rp-arrow', '▾');
    panel._arrow.setAttribute('aria-hidden', 'true');
    panel._head.appendChild(panel._title);
    panel._head.appendChild(panel._score);
    panel._head.appendChild(panel._rank);
    panel._head.appendChild(panel._ach);
    panel._head.appendChild(panel._arrow);

    panel._body = mk(doc, 'div', 'rp-body');
    panel._body.setAttribute('hidden', '');

    var sub = mk(doc, 'div', 'rp-sub');
    panel._achLabel = mk(doc, 'span', null, '已解锁成就');
    panel._achCount = mk(doc, 'b', null, '0 / 0');
    sub.appendChild(panel._achLabel);
    sub.appendChild(panel._achCount);
    panel._body.appendChild(sub);

    panel._latest = mk(doc, 'div', 'rp-latest');
    panel._latest.setAttribute('aria-label', '最近解锁');
    panel._body.appendChild(panel._latest);

    panel._logHead = mk(doc, 'div', 'rp-log-head');
    panel._logTitle = mk(doc, 'span', null, '全流程加减分明细');
    panel._logSum = mk(doc, 'b', null, '净分 0');
    panel._logHead.appendChild(panel._logTitle);
    panel._logHead.appendChild(panel._logSum);
    panel._body.appendChild(panel._logHead);

    panel._log = mk(doc, 'ol', 'rp-log-list');
    panel._log.setAttribute('aria-label', '加减分明细');
    panel._body.appendChild(panel._log);

    panel._toggle = mk(doc, 'button', 'rp-toggle', '展开明细');
    panel._toggle.type = 'button';
    panel._toggle.setAttribute('aria-expanded', 'false');
    panel._body.appendChild(panel._toggle);

    panel.appendChild(panel._head);
    panel.appendChild(panel._body);
    layer.appendChild(panel);
    root.appendChild(layer);

    panel._head.addEventListener('click', onHeadClick);
    panel._toggle.addEventListener('click', onToggleClick);

    panel.setAttribute('data-rp-collapsed', 'true');
    st.panel = panel;
    st.scoreEl = panel._score;
    st.rankEl = panel._rank;
    st.achEl = panel._ach;
    st.achNamesEl = panel._latest;
    st.toggleEl = panel._toggle;
    st.logEl = panel._log;
    st.logHeadEl = panel._logHead;
    st.logTitle = panel._logTitle;
    st.logSum = panel._logSum;
    st.achCount = panel._achCount;
    st.layer = layer;
    return panel;
  }

  function togglePanel(panel, collapse) {
    panel = panel || st.panel;
    if (!panel) return;
    var c = collapse === undefined ? panel.getAttribute('data-rp-collapsed') !== 'true' : !!collapse;
    panel.setAttribute('data-rp-collapsed', c ? 'true' : 'false');
    if (c) panel.classList.add('is-collapsed'); else panel.classList.remove('is-collapsed');
    if (c) panel._body.setAttribute('hidden', ''); else panel._body.removeAttribute('hidden');
    panel._head.setAttribute('aria-expanded', c ? 'false' : 'true');
    st.collapsed = c;
  }

  function toggleLog(panel) {
    panel = panel || st.panel;
    if (!panel) return;
    st.logShown = !st.logShown;
    st.logUser = !st.logShown;
    panel._toggle.textContent = st.logShown ? '收起明细' : '展开明细';
    panel._toggle.setAttribute('aria-expanded', st.logShown ? 'true' : 'false');
    renderLog();
  }

  function toggle(force) {
    var panel = st.panel;
    if (!panel) return st.collapsed;
    var collapsed = panel.getAttribute('data-rp-collapsed') === 'true';
    if (force === undefined) togglePanel(panel, !collapsed);
    else togglePanel(panel, !force);
    return st.collapsed;
  }

  function sceneLabel(sceneId, sceneName) {
    var arr = route(), i;
    for (i = 0; i < arr.length; i++) if (arr[i] === sceneId) return '第 ' + (i + 1) + ' 场';
    if (sceneName) return sceneName;
    return sceneId || '—';
  }

  function renderLog() {
    var panel = st.panel, s = st.last;
    if (!panel || !s) return;
    var list = s.answers;
    // 每次都换一个新列表节点：不清空旧节点，就杜绝了上一轮残余与重复追加重叠
    var ol = mk(st.doc, 'ol', 'rp-log-list');
    ol.setAttribute('aria-label', '加减分明细');
    var old = panel._log;
    if (old && old.parentNode) old.parentNode.replaceChild ? old.parentNode.replaceChild(ol, old) : panel._body.appendChild(ol);
    else panel._body.appendChild(ol);
    panel._log = ol;
    st.logEl = ol;
    if (!st.logShown) {
      ol.setAttribute('hidden', '');
      return;
    }
    ol.removeAttribute('hidden');
    if (!list || !list.length) {
      ol.appendChild(mk(st.doc, 'li', 'rp-empty', '尚无作答记录。'));
      return;
    }
    var groups = {}, order = [], i, j, k;
    for (i = 0; i < list.length; i++) {
      k = list[i].sceneId || '?';
      if (!groups[k]) { groups[k] = []; order.push(k); }
      groups[k].push(list[i]);
    }
    var cum = 0;
    for (i = 0; i < order.length; i++) {
      k = order[i];
      var gl = mk(st.doc, 'li', 'rp-grp');
      var sum = 0;
      for (j = 0; j < groups[k].length; j++) sum += TIER_DELTA[groups[k][j].tier];
      cum += sum;
      gl.appendChild(mk(st.doc, 'b', null, sceneLabel(k, groups[k][0].sceneName)));
      gl.appendChild(mk(st.doc, 'span', 'rp-net', '本场 ' + signed(sum) + ' · 累计 ' + signed(cum)));
      ol.appendChild(gl);
      for (j = 0; j < groups[k].length; j++) {
        var it = groups[k][j];
        var row = mk(st.doc, 'li', 'rp-row');
        row.appendChild(mk(st.doc, 'code', null, it.stepId));
        row.appendChild(mk(st.doc, 'span', 'rp-tag is-' + TIER_KEY[it.tier], TIER_NAME[it.tier]));
        row.appendChild(mk(st.doc, 'span', 'rp-d is-' + TIER_KEY[it.tier], signed(TIER_DELTA[it.tier])));
        row.setAttribute('data-scene', k);
        ol.appendChild(row);
      }
    }
  }

  function signed(n) { return (n > 0 ? '+' : n < 0 ? '−' : '±') + Math.abs(n); }

  function renderPanel(s) {
    var panel = st.panel;
    if (!panel) return;
    var stt = stats(s || null);          // 面板与雷达共用同一份统计，避免两处口径不一致
    st.last = stt;
    s = stt;
    // 明细只累计决策档位（+10 / 0 / −8）；总分另含成就加分，故名「明细合计」
    setText(panel._logSum, '明细合计 ' + signed(sumTier(s.answers)));
    var total = s.total, rankName = s.rank, achTotal = s.achTotal;
    setText(panel._score, total);
    setText(panel._rank, rankName);
    setAttr(panel._rank, 'data-rank', rankName);
    setText(panel._ach, '成就 ' + s.achievements.length + '/' + achTotal);
    setText(panel._achCount, s.achievements.length + ' / ' + achTotal);
    setAttr(panel._score, 'title', '总分 ' + total + ' · 评级 ' + rankName);

    clear(panel._latest);
    var recent = recentAchievements(s.achievements);
    if (!recent.length) {
      panel._latest.appendChild(mk(st.doc, 'span', 'rp-empty', '还没有解锁成就'));
    }
    for (var i = 0; i < recent.length; i++) {
      var c = mk(st.doc, 'span', 'rp-chip');
      c.appendChild(mk(st.doc, 'code', null, recent[i].code));
      c.appendChild(mk(st.doc, 'span', null, recent[i].name));
      panel._latest.appendChild(c);
    }
    renderLog();
  }

  function sumTier(list) {
    var t = 0, i;
    for (i = 0; i < list.length; i++) t += TIER_DELTA[list[i].tier];
    return t;
  }

  // core.js 的 achievements() 按解锁先后追加，所以 codes 的末尾即最近解锁；倒序取前 3 个
  function recentAchievements(codes) {
    var out = [], i, j, k, n = 0;
    for (i = codes.length - 1; i >= 0 && n < 3; i--) {
      k = codes[i];
      for (j = 0; j < achDefs().length; j++) {
        if (achDefs()[j] && achDefs()[j].code === k) {
          out.push({ code: k, name: achDefs()[j].name || k });
          n++;
          break;
        }
      }
    }
    return out;
  }

  /* --------------------------------------------------------- 雷达图渲染 */

  var R_C = 100;      // 中心
  var R_MAX = 74;     // 最长环半径
  var RINGS = 3;
  var LAB_R = 1.26;   // 标签环半径倍数

  function angleOf(i) { return -Math.PI / 2 + (Math.PI * 2 * i) / DIMS.length; }

  function pointAt(i, ratio) {
    var a = angleOf(i);
    return { x: R_C + Math.cos(a) * R_MAX * ratio, y: R_C + Math.sin(a) * R_MAX * ratio };
  }

  function ringPoints(ratio) {
    var out = [], i;
    for (i = 0; i < DIMS.length; i++) {
      var p = pointAt(i, ratio);
      out.push(fmt(p.x) + ',' + fmt(p.y));
    }
    return out.join(' ');
  }

  function fmt(n) { return String(Math.round(n * 100) / 100); }

  function polyPoints(values) {
    var out = [], i;
    for (i = 0; i < DIMS.length; i++) {
      var ratio = Math.max(0.02, Math.min(1, num(values[i]) / 100));
      var p = pointAt(i, ratio);
      out.push(fmt(p.x) + ',' + fmt(p.y));
    }
    return out.join(' ');
  }

  function svgEl(doc, tag, attrs, cls) {
    var n = doc.createElementNS('http://www.w3.org/2000/svg', tag);
    if (cls) n.setAttribute('class', cls);
    for (var k in attrs) if (attrs.hasOwnProperty(k)) n.setAttribute(k, attrs[k]);
    return n;
  }

  function buildRadar(doc) {
    var svg = svgEl(doc, 'svg', {
      viewBox: '0 0 240 200',
      width: '100%',
      role: 'img',
      'aria-label': '五维能力雷达图',
      preserveAspectRatio: 'xMidYMid meet'
    }, 'rp-svg');
    var i, r;
    for (r = RINGS; r >= 1; r--) {
      svg.appendChild(svgEl(doc, 'polygon', { points: ringPoints(r / RINGS) }, 'rp-ring'));
    }
    for (i = 0; i < DIMS.length; i++) {
      var p1 = pointAt(i, 1);
      svg.appendChild(svgEl(doc, 'line', {
        x1: R_C, y1: R_C, x2: fmt(p1.x), y2: fmt(p1.y)
      }, 'rp-axis'));
    }
    svg._poly = svgEl(doc, 'polygon', { points: polyPoints([0, 0, 0, 0, 0]) }, 'rp-poly');
    svg.appendChild(svg._poly);
    svg._dots = [];
    svg._labs = [];
    svg._nums = [];
    svg._hints = [];
    for (i = 0; i < DIMS.length; i++) {
      var d = svgEl(doc, 'circle', { cx: R_C, cy: R_C, r: 3 }, 'rp-dot');
      svg.appendChild(d);
      svg._dots.push(d);

      var lp = pointAt(i, LAB_R);
      var a = angleOf(i), cosA = Math.cos(a);
      var anchor = Math.abs(cosA) < 0.2 ? 'middle' : (cosA > 0 ? 'start' : 'end');
      var lab = svgEl(doc, 'text', { x: fmt(lp.x), y: fmt(lp.y - 5), 'text-anchor': anchor }, 'rp-lab');
      lab.textContent = DIMS[i].name;
      svg.appendChild(lab);
      svg._labs.push(lab);

      var vn = svgEl(doc, 'text', { x: fmt(lp.x), y: fmt(lp.y + 8), 'text-anchor': anchor }, 'rp-num');
      vn.textContent = '—';
      svg.appendChild(vn);
      svg._nums.push(vn);

      // 该维「待作答」提示：首次 paintRadar 后按 dims[i].touched 决定是否显示
      var hint = svgEl(doc, 'text', {
        x: fmt(lp.x), y: fmt(lp.y + 19), 'text-anchor': anchor
      }, 'rp-hint rp-hint-off');
      hint.textContent = '· 待作答';
      svg.appendChild(hint);
      svg._hints.push(hint);
    }
    // 零作答时居中提示，避免把全 50 的正五边形误读成「很均衡、五维都及格」
    svg._empty = svgEl(doc, 'text', { x: R_C, y: R_C + 4, 'text-anchor': 'middle' }, 'rp-empty rp-empty-off');
    svg._empty.textContent = '尚未作答';
    svg.appendChild(svg._empty);
    return svg;
  }

  function paintRadar(svg, values, animate, touched) {
    if (!svg) return;
    var vals = [], i;
    for (i = 0; i < DIMS.length; i++) vals.push(clamp100(values && values[i] !== undefined ? values[i] : 0));
    // 零作答：虚线描边 + 不填充 + 居中「尚未作答」，与「基线 50」在视觉上彻底分开
    var empty = Array.isArray(touched) ? !touched.some(Boolean) : false;
    if (empty) {
      svg._poly.setAttribute('class', 'rp-poly is-empty');
      svg._poly.setAttribute('fill', 'none');
      svg._poly.setAttribute('stroke-dasharray', '4 3');
    } else {
      svg._poly.setAttribute('class', 'rp-poly');
      svg._poly.removeAttribute('fill');
      svg._poly.removeAttribute('stroke-dasharray');
    }
    if (svg._empty) svg._empty.setAttribute('class', empty ? 'rp-empty' : 'rp-empty rp-empty-off');
    svg._poly.setAttribute('points', polyPoints(vals));
    for (i = 0; i < DIMS.length; i++) {
      var ratio = Math.max(0.02, Math.min(1, vals[i] / 100));
      var p = pointAt(i, ratio);
      var dot = svg._dots[i];
      if (animate && !dot._first) {
        dot._first = true;
        dot.setAttribute('cx', fmt(R_C));
        dot.setAttribute('cy', fmt(R_C));
      }
      dot.setAttribute('cx', fmt(p.x));
      dot.setAttribute('cy', fmt(p.y));
      if (svg._nums[i]) svg._nums[i].textContent = String(vals[i]);
      if (svg._hints && svg._hints[i]) {
        var off = Array.isArray(touched) ? !!touched[i] : true;
        svg._hints[i].setAttribute('class', off ? 'rp-hint rp-hint-off' : 'rp-hint');
      }
    }
    svg._vals = vals;
  }

  // radarSVG(stats) —— 传入 stats() 的返回值（{dims:[{name,value}...]}）或直接 [v1..v5]
  function radarSVG(input, opts) {
    var doc = (st.doc) || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    var values = toValues(input);
    var touched = toTouched(input);
    var svg = buildRadar(doc);
    paintRadar(svg, values, false, touched);
    if (opts && opts.withComment) {
      var wrap = mk(doc, 'div', 'rp-radar');
      var head = mk(doc, 'div', 'rp-radar-head');
      head.appendChild(mk(doc, 'span', 'rp-radar-title', '五项能力分析'));
      head.appendChild(mk(doc, 'span', 'rp-radar-sub', opts.sub || '本局作答 · 0—100'));
      wrap.appendChild(head);
      wrap.appendChild(svg);
      wrap.appendChild(mk(doc, 'p', 'rp-comment', opts.comment || ''));
      return wrap;
    }
    return svg;
  }

  function toValues(input) {
    var out = [], i;
    if (!input) return [0, 0, 0, 0, 0];
    if (Array.isArray(input)) {
      for (i = 0; i < DIMS.length; i++) out.push(num(input[i]));
      return out;
    }
    if (Array.isArray(input.dims)) {
      for (i = 0; i < DIMS.length; i++) {
        var hit = null, j;
        for (j = 0; j < input.dims.length; j++) {
          if (input.dims[j] && (input.dims[j].code === DIMS[i].code || input.dims[j].name === DIMS[i].name)) { hit = input.dims[j]; break; }
        }
        out.push(hit ? num(hit.value) : 0);
      }
      return out;
    }
    return [0, 0, 0, 0, 0];
  }

  // 维度是否有过实际作答（dims[].touched）；也接受裸 state / 裸数组
  function toTouched(input) {
    var out = [], i;
    if (!input) return [false, false, false, false, false];
    if (Array.isArray(input.dims)) {
      for (i = 0; i < DIMS.length; i++) {
        var hit = null, j;
        for (j = 0; j < input.dims.length; j++) {
          if (input.dims[j] && (input.dims[j].code === DIMS[i].code || input.dims[j].name === DIMS[i].name)) { hit = input.dims[j]; break; }
        }
        out.push(hit ? !!hit.touched : true);
      }
      return out;
    }
    if (Array.isArray(input)) return [true, true, true, true, true];
    var stt = stats(input);
    return toTouched(stt);
  }

  /* --------------------------------------------------------- 结算雷达区 */

  function buildRadarBlock(doc) {
    var wrap = mk(doc, 'div', 'rp-radar');
    var head = mk(doc, 'div', 'rp-radar-head');
    var title = mk(doc, 'span', 'rp-radar-title', '五项能力分析');
    var sub = mk(doc, 'span', 'rp-radar-sub', '本局作答 · 0—100');
    head.appendChild(title);
    head.appendChild(sub);
    wrap.appendChild(head);
    wrap._svg = buildRadar(doc);
    wrap.appendChild(wrap._svg);
    wrap._comment = mk(doc, 'p', 'rp-comment', '');
    wrap.appendChild(wrap._comment);
    return wrap;
  }

  /* ------------------------------------------------------------- 生命周期 */

  // root 回落链：opts.root → #app（本项目真正的游戏挂载点）→ body → documentElement
  // 绝不默认 body：.rp-layer 是 fixed + z-index:3，挂 body 会压住 .layer.summary / .layer.wall
  function resolveRoot(doc, opts) {
    if (opts && opts.root && opts.root.appendChild) return opts.root;
    var app = null;
    if (doc && typeof doc.getElementById === 'function') app = safe(function () { return doc.getElementById('app'); }, null);
    if (app && app.appendChild) return app;
    if (st.warnedRoot) return (doc && (doc.body || doc.documentElement)) || null;
    st.warnedRoot = true;
    safe(function () { if (typeof console !== 'undefined' && console.warn) console.warn('[Report] 未找到 #app，面板回落到 document.body；建议 mount({ root: document.getElementById("app") })'); }, null);
    return (doc && (doc.body || doc.documentElement)) || null;
  }

  function mount(opts) {
    opts = opts || {};
    var doc = opts.document || (typeof document !== 'undefined' ? document : null);
    if (!doc) return { ok: false, reason: 'no-document' };
    if (st.mounted) destroy();
    st.doc = doc;
    st.game = opts.game || (typeof window !== 'undefined' ? window.Game : null) || null;
    st.root = resolveRoot(doc, opts);
    if (!st.root) return { ok: false, reason: 'no-root' };

    st.styleEl = injectStyle(doc);
    buildPanel(doc, st.root);

    var g = st.game;
    if (g && typeof g.on === 'function') {
      var push = function (evt) {
        var off = safe(function () { return g.on(evt, function () { update(); }); }, null);
        if (typeof off === 'function') st.offs.push(off);
      };
      ['answered', 'stepShow', 'sceneStart', 'sceneEnd', 'bonusStart', 'gameEnd', 'achievement', 'callDesk', 'reset', 'load'].forEach(push);
    } else {
      st.offs.push(timerLoop());
    }
    st.mounted = true;
    st.collapsed = true;
    update();
    return { ok: true };
  }

  // 没有 Game.on 时的兜底：常驻面板保持与被监测状态同步（每秒一次，开销可忽略）
  function timerLoop() {
    var t = safe(function () { return window.setInterval(function () { update(); }, 1000); }, null);
    return function () { if (t !== null) safe(function () { window.clearInterval(t); }, null); };
  }

  function syncLayerVisibility(s) {
    var panel = st.panel;
    if (!panel) return;
    var hide = !!(s && (s.phase === 'ended' || s.phase === 'idle'));
    // 只在状态真的翻转时写 class：外部可能用 MutationObserver 观察 class，
    // 无脑 add/remove 会形成「改 class → 回调 → 再改 class」的自激循环。
    if (st.hiddenByLayer === hide) return;
    st.hiddenByLayer = hide;
    if (hide) panel.classList.add('is-hidden-by-layer');
    else panel.classList.remove('is-hidden-by-layer');
  }

  function update(input) {
    try {
      var s = normalize(input && input.state ? input.state : input);
      st.state = s;
      if (st.panel) {
        renderPanel(s);
        syncLayerVisibility(s);
      }
      // 结算页出现时雷达区才挂上；之后每次更新都跟随刷新
      if (s.phase === 'ended') showRadar({ state: s });
      else if (st.radarWrap) renderRadar(s);
      return s;
    } catch (e) {
      return null;   // update 必须是「永不抛错」的
    }
  }

  // 主动查看：构建（或刷新）结算雷达区并返回其 DOM
  // opts.container：传了就嵌进该容器（结算页既有布局）；不传则落到默认浮层 .rp-layer
  function showRadar(opts) {
    opts = opts || {};
    var doc = st.doc || (typeof document !== 'undefined' ? document : null);
    if (!doc) return null;
    var s = opts.state && opts.state.answers ? opts.state : (st.state || normalize(null));
    if (!st.radarWrap) st.radarWrap = buildRadarBlock(doc);
    var host = opts.container && opts.container.appendChild ? opts.container : null;
    // update(ended) 内部调用不带 container：沿用上一次的宿主，避免把已嵌入的图挪回浮层
    if (!host) host = st.radarHost || null;
    if (!host) host = (st.panel && st.panel.parentNode) || st.root || null;
    if (host && st.radarWrap.parentNode !== host) {
      // 换挂载点时先摘下来，避免同一节点出现两份
      if (st.radarWrap.parentNode) st.radarWrap.parentNode.removeChild(st.radarWrap);
      host.appendChild(st.radarWrap);
    }
    st.radarHost = host;
    // 嵌入容器时去掉浮层定位，跟随容器流式排版
    if (host && host !== (st.panel && st.panel.parentNode)) st.radarWrap.classList.add('is-embedded');
    else st.radarWrap.classList.remove('is-embedded');
    renderRadar(s);
    return st.radarWrap;
  }

  function renderRadar(s) {
    if (!st.radarWrap) return;
    var stt = s && s.dims ? s : stats(s || null);
    paintRadar(st.radarWrap._svg, stt.dims.map(function (d) { return d.value; }), true,
      stt.dims.map(function (d) { return !!d.touched; }));
    st.radarWrap._comment.textContent = stt.comment;
    setAttr(st.radarWrap, 'data-total', stt.total);
    setAttr(st.radarWrap, 'data-rank', stt.rank);
    st.radarStats = stt;
  }

  function panelToggle(force) {
    var panel = st.panel;
    if (!panel) return false;
    // 带参：force=false 折叠；force=true 展开并同时展开明细。不带参：在折叠/展开之间切换
    var collapsed = panel.getAttribute('data-rp-collapsed') === 'true';
    if (force === undefined) { togglePanel(panel, !collapsed); return true; }
    togglePanel(panel, !force);
    if (force && !st.logShown) toggleLog(panel);
    return true;
  }

  // 外部强制隐藏/显示（成就墙 .layer.wall 打开、结算页 .layer.summary 显示时由 app.js 调用）
  // 隐藏用 display:none，恢复时回到用户上一次的折叠/展开状态（st.collapsed 不会被本方法改动）
  function hideForModal(on) {
    var panel = st.panel;
    if (!panel || !panel.style) return false;
    var hide = !!on;
    if (hide) {
      if (!st.modalHidden) {
        // 记录隐藏前的可见态，避免连续两次 hide(true) 覆盖用户偏好
        st.collapsedBeforeModal = panel.getAttribute('data-rp-collapsed') === 'true';
        st.modalHidden = true;
      }
      panel.style.display = 'none';
      panel.classList.add('is-modal-hidden');
    } else {
      panel.style.display = '';
      panel.classList.remove('is-modal-hidden');
      if (st.modalHidden) {
        st.modalHidden = false;
        togglePanel(panel, !!st.collapsedBeforeModal);
      }
    }
    return true;
  }

  function destroy() {
    var i;
    for (i = 0; i < st.offs.length; i++) safe(st.offs[i], null);
    st.offs = [];
    if (st.panel && st.panel.parentNode) st.panel.parentNode.removeChild(st.panel);
    if (st.radarWrap && st.radarWrap.parentNode) st.radarWrap.parentNode.removeChild(st.radarWrap);
    if (st.styleEl && st.styleEl.parentNode) st.styleEl.parentNode.removeChild(st.styleEl);
    st.panel = st.radarWrap = st.styleEl = st.layer = st.root = st.doc = null;
    st.scoreEl = st.rankEl = st.achEl = st.toggleEl = st.logEl = null;
    st.last = null;
    st.mounted = false;
    st.logShown = true;
    st.logUser = false;
    st.modalHidden = false;
    st.collapsedBeforeModal = true;
    st.warnedRoot = false;
    return true;
  }

  // 供外部（app.js）判断是否已在结算阶段
  function phaseOf(input) {
    var s = normalize(input || null);
    return s.phase;
  }

  window.Report = {
    mount: mount,
    update: update,
    panelToggle: panelToggle,
    hideForModal: hideForModal,
    radarSVG: radarSVG,
    showRadar: showRadar,
    stats: function (input) { return stats(input || null); },
    dimensions: function () { return dimDefs(); },
    destroy: destroy,
    phase: phaseOf,
    version: '1.0.0'
  };
})();