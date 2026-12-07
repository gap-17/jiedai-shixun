/* core.js —— 状态机 / 计分 / 成就判定 / 存档 / 事件订阅
 * 依赖：window.GAME_DATA（js/data.js，本文件只按 05 号文档 §3 的 schema 读取，不引用具体内容）
 * 约束：纯 ES2018，无 import/export/fetch，不触碰 DOM（渲染由 scene.js / ui.js 负责）
 */
(function () {
  'use strict';

  var SAVE_KEY = 'yyzs-jiedai-v1';        // 进度（重来即清）
  var ACH_KEY = 'yyzs-jiedai-ach-v1';     // 成就（永久，重来不清）
  var TIER_DELTA = { correct: 10, plausible: 0, wrong: -8 };
  var ACH_POINT = 5;                      // 每个成就 +5
  var HIDDEN_EXTRA = { H1: 20 };          // 隐藏成就额外 +20（H1 合计 25）
  var RANK_BASE = { S: 285, A: 240, B: 180, C: 120 };  // 02 号文档，满分 320
  var RANK_FULL = 320;
  var HINT_DESK = '请先呼叫总值班台';

  // 数据未覆盖的组合成就：一律以代码判定，不读 data 里的 check 字符串
  var CODE_RULES = {
    F8: function () {   // 断网四十秒：2-2 / 2-3 连续 correct，且期间点过「切本地缓存」或呼叫过总值班台
      return (num(state.flags.localCache) > 0 || num(state.flags.deskCalls) > 0) &&
        tierOf('2-2') === 'correct' && tierOf('2-3') === 'correct';
    },
    F17: function () { return sceneAllCorrect('S1') && sceneAllCorrect('S3'); },   // 五道墙
    F18: function () { return !state.flags.askedWho; },                            // 从未先问「您是哪位」
    H1: function () { return allCorrect() && num(state.flags.plausibleUsed) === 0; } // 那年 12 月 18 日
  };
  // 只能在全流程结束时判定的成就（中途判定会把「尚未犯错」误当「从未犯错」）
  var TERMINAL_CODES = { F17: 1, F18: 1, H1: 1 };
  var TERMINAL_CHECKS = { 'none.wrong': 1, 'all.correct': 1 };

  var listeners = {};
  var achList = [];   // 永久成就代码（跨重来保留）
  var state = freshState();

  /* ---------------- 基础工具 ---------------- */

  function num(v) { var n = Number(v); return isFinite(n) ? n : 0; }

  function clone(v) {
    if (v === null || typeof v !== 'object') return v;
    try { return JSON.parse(JSON.stringify(v)); } catch (e) { return Array.isArray(v) ? v.slice() : {}; }
  }

  function freshState() {
    return {
      phase: 'idle',        // idle | scene | bonus | ended
      sceneId: null,
      bonusId: null,
      stepIndex: 0,
      score: 0,
      answers: {},          // stepId -> tier
      flags: {},            // 组合成就所需的运行期标记
      calledDesk: false,
      seen: [],             // 已展示过的决策点 id（全对/无错判定的分母）
      sceneScores: {},      // sceneId -> 本场得分（含追加卡）
      bonusUsed: {}         // sceneId -> 该场追加卡是否已出过（最多 1 张、不叠加）
    };
  }

  /* ---------------- 事件 ---------------- */

  function on(evt, fn) {
    if (typeof evt !== 'string' || typeof fn !== 'function') return function () {};
    if (!listeners[evt]) listeners[evt] = [];
    listeners[evt].push(fn);
    return function off() {
      var arr = listeners[evt] || [], i = arr.indexOf(fn);
      if (i >= 0) arr.splice(i, 1);
    };
  }

  function emit(evt, payload) {
    var arr = listeners[evt];
    if (!arr || !arr.length) return;
    var i;
    for (i = 0; i < arr.length; i++) {
      try { arr[i](payload, evt); } catch (e) { /* 单个订阅者出错不得打断状态机 */ }
    }
  }

  /* ---------------- 存储（file:// 下可能禁用，全部降级为内存） ---------------- */

  var memStore = {};

  function storage() {
    try {
      if (typeof window !== 'undefined' && window.localStorage) return window.localStorage;
    } catch (e) { /* 隐私模式/禁用时访问也会抛 */ }
    return null;
  }

  function lsGet(key) {
    var ls = storage();
    if (ls) {
      try { var v = ls.getItem(key); if (v !== null && v !== undefined) return v; } catch (e) {}
    }
    return Object.prototype.hasOwnProperty.call(memStore, key) ? memStore[key] : null;
  }

  function lsSet(key, val) {
    memStore[key] = val;
    var ls = storage();
    if (!ls) return false;
    try { ls.setItem(key, val); return true; } catch (e) { return false; }
  }

  function lsRemove(key) {
    delete memStore[key];
    var ls = storage();
    if (!ls) return false;
    try { ls.removeItem(key); return true; } catch (e) { return false; }
  }

  /* ---------------- 数据访问 ---------------- */

  function peekData() {
    try { if (typeof window !== 'undefined' && window.GAME_DATA) return window.GAME_DATA; } catch (e) {}
    return null;
  }

  function sceneList() { var d = peekData(); return (d && d.scenes) || []; }

  function findScene(id) {
    var arr = sceneList(), i;
    for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id === id) return arr[i];
    return null;
  }

  function route() {
    var d = peekData(), i, out = [];
    if (d && d.meta && d.meta.route && d.meta.route.length) return d.meta.route.slice();
    var arr = sceneList();
    for (i = 0; i < arr.length; i++) if (arr[i] && arr[i].id) out.push(arr[i].id);
    return out;
  }

  // 1 基定位：stepId 可能属于主场景，也可能属于某场的 bonus
  function locate(stepId) {
    var arr = sceneList(), i, j, steps;
    for (i = 0; i < arr.length; i++) {
      var sc = arr[i];
      if (!sc) continue;
      steps = sc.steps || [];
      for (j = 0; j < steps.length; j++) {
        if (steps[j] && steps[j].id === stepId) return { scene: sc, sceneId: sc.id, bonus: null, step: steps[j] };
      }
      if (sc.bonus && sc.bonus.steps) {
        for (j = 0; j < sc.bonus.steps.length; j++) {
          if (sc.bonus.steps[j] && sc.bonus.steps[j].id === stepId) {
            return { scene: sc, sceneId: sc.id, bonus: sc.bonus, step: sc.bonus.steps[j] };
          }
        }
      }
    }
    return null;
  }

  function currentScene() { return state.sceneId ? findScene(state.sceneId) : null; }

  function currentBonus() {
    var sc = currentScene();
    if (!sc || !state.bonusId || !sc.bonus || sc.bonus.id !== state.bonusId) return null;
    return sc.bonus;
  }

  function currentList() {
    var b = currentBonus();
    if (b) return b.steps || [];
    var sc = currentScene();
    return (sc && sc.steps) || [];
  }

  function currentStep() { return currentList()[state.stepIndex] || null; }

  /* ---------------- 判定工具 ---------------- */

  function tierOf(stepId) { return state.answers[stepId] || null; }

  function sceneAllCorrect(sceneId) {
    var sc = findScene(sceneId);
    if (!sc) return false;
    var steps = sc.steps || [], i;
    if (!steps.length) return false;
    for (i = 0; i < steps.length; i++) {
      if (!steps[i] || state.answers[steps[i].id] !== 'correct') return false;
    }
    return true;
  }

  function allCorrect() {
    var seen = state.seen, i;
    if (!seen.length) return false;
    for (i = 0; i < seen.length; i++) if (state.answers[seen[i]] !== 'correct') return false;
    return true;
  }

  function allAnswered() {
    var seen = state.seen, i;
    if (!seen.length) return false;
    for (i = 0; i < seen.length; i++) if (!state.answers[seen[i]]) return false;
    return true;
  }

  // check 语法：'1-1.correct' / '1-1.notWrong' / 'none.wrong' / 'all.correct'，支持 & 与 | 组合
  function evalCheck(chk) {
    if (!chk || typeof chk !== 'string') return false;
    var s = chk.replace(/\s+/g, '');
    if (s.indexOf('&') >= 0) {
      var ands = s.split('&'), i;
      for (i = 0; i < ands.length; i++) if (!evalCheck(ands[i])) return false;
      return true;
    }
    if (s.indexOf('|') >= 0) {
      var ors = s.split('|'), j;
      for (j = 0; j < ors.length; j++) if (evalCheck(ors[j])) return true;
      return false;
    }
    if (s === 'none.wrong') return allAnswered() && num(state.flags.wrongUsed) === 0;
    if (s === 'all.correct') return allAnswered() && allCorrect();
    var dot = s.lastIndexOf('.');
    if (dot <= 0) return false;
    var stepId = s.slice(0, dot), kind = s.slice(dot + 1), t = tierOf(stepId);
    if (!t) return false;
    if (kind === 'correct') return t === 'correct';
    if (kind === 'notWrong') return t !== 'wrong';
    if (kind === 'plausible') return t === 'plausible';
    if (kind === 'wrong') return t === 'wrong';
    return false;
  }

  function isTerminalAch(a) {
    if (TERMINAL_CODES[a.code]) return true;
    if (a.check && TERMINAL_CHECKS[a.check.replace(/\s+/g, '')]) return true;
    return false;
  }

  function evaluateAch(a) {
    if (!a || !a.code) return false;
    var rule = CODE_RULES[a.code];
    if (rule) return !!rule();                       // 组合成就以代码为准
    if (!a.check) return false;
    return evalCheck(a.check);
  }

  /* ---------------- 评级 ---------------- */

  // 数据总分不足 320 时按比例下调阈值（只降不升），保证「全会无错可 S」
  function rankScale() {
    var d = peekData();
    var max = d && d.meta ? num(d.meta.maxScore) : 0;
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

  function rank(score) {
    var s = num(score), t = thresholds();
    if (s >= t.S) return 'S';
    if (s >= t.A) return 'A';
    if (s >= t.B) return 'B';
    if (s >= t.C) return 'C';
    return 'D';
  }

  /* ---------------- 成就解锁 ---------------- */

  function loadAch() {
    var raw = lsGet(ACH_KEY);
    if (!raw) return;
    try {
      var arr = JSON.parse(raw);
      if (Array.isArray(arr)) {
        var i;
        for (i = 0; i < arr.length; i++) {
          if (typeof arr[i] === 'string' && achList.indexOf(arr[i]) < 0) achList.push(arr[i]);
        }
      }
    } catch (e) { /* 损坏的成就存档忽略，不影响启动 */ }
  }

  function persistAch() { return lsSet(ACH_KEY, JSON.stringify(achList)); }

  function achDef(code) {
    var d = peekData(), list = (d && d.achievements) || [], i;
    for (i = 0; i < list.length; i++) if (list[i] && list[i].code === code) return list[i];
    return null;
  }

  // 返回本轮新解锁的代码数组；分数加成在返回前已计入 state.score
  function collectAchievements() {
    var d = peekData(), list = (d && d.achievements) || [], out = [], i;
    var ended = state.phase === 'ended';
    for (i = 0; i < list.length; i++) {
      var a = list[i];
      if (!a || !a.code) continue;
      if (achList.indexOf(a.code) >= 0) continue;
      if (!ended && isTerminalAch(a)) continue;       // 累计型成就只在结算时判
      if (!evaluateAch(a)) continue;
      achList.push(a.code);
      state.score += ACH_POINT + (HIDDEN_EXTRA[a.code] || 0);
      out.push(a.code);
    }
    if (out.length) persistAch();
    return out;
  }

  function emitAchievements(codes) {
    var i;
    for (i = 0; i < codes.length; i++) emit('achievement', achPayload(codes[i]));
  }

  function achPayload(code) {
    var a = achDef(code) || {};
    return {
      code: code,
      name: a.name || code,
      desc: a.desc || '',
      hidden: !!a.hidden || !!HIDDEN_EXTRA[code],
      points: ACH_POINT + (HIDDEN_EXTRA[code] || 0)
    };
  }

  /* ---------------- 流程 ---------------- */

  function showStep() {
    var step = currentStep();
    if (!step) return null;
    if (state.seen.indexOf(step.id) < 0) state.seen.push(step.id);
    emit('stepShow', stepPayload());
    return step;
  }

  function stepPayload() {
    var sc = currentScene(), b = currentBonus();
    var list = currentList();
    return {
      sceneId: state.sceneId,
      scene: clone(sc),
      bonusId: state.bonusId,
      isBonus: !!b,
      stepIndex: state.stepIndex,
      total: list.length,
      step: clone(currentStep())
    };
  }

  function enterScene(sceneId) {
    state.phase = 'scene';
    state.sceneId = sceneId;
    state.bonusId = null;
    state.stepIndex = 0;
    var sc = findScene(sceneId);
    emit('sceneStart', {
      sceneId: sceneId,
      scene: clone(sc),
      index: route().indexOf(sceneId),
      score: state.score
    });
    showStep();
    save();
  }

  // 追加卡触发条件解析：'score>=30'，可用 & 连接，如 'score>=30&2-2.correct'
  function evalTrigger(trigger) {
    if (!trigger) return false;
    var parts = String(trigger).replace(/\s+/g, '').split('&'), i;
    for (i = 0; i < parts.length; i++) {
      var p = parts[i];
      if (!p) continue;
      var m = p.match(/^score(>=|<=|>|<|==)(-?\d+)$/);
      if (m) {
        var rhs = num(m[2]), lhs = state.score;
        if (m[1] === '>=' && !(lhs >= rhs)) return false;
        if (m[1] === '<=' && !(lhs <= rhs)) return false;
        if (m[1] === '>' && !(lhs > rhs)) return false;
        if (m[1] === '<' && !(lhs < rhs)) return false;
        if (m[1] === '==' && !(lhs === rhs)) return false;
        continue;
      }
      if (!evalCheck(p)) return false;
    }
    return true;
  }

  function finishScene() {
    var sc = currentScene(), sid = state.sceneId;
    emit('sceneEnd', {
      sceneId: sid,
      sceneScore: num(state.sceneScores[sid]),
      score: state.score,
      achievements: achList.slice()
    });
    if (sc && sc.bonus && !state.bonusUsed[sid] && (sc.bonus.steps || []).length && evalTrigger(sc.bonus.trigger)) {
      return enterBonus(sc.bonus);
    }
    return goNextScene();
  }

  function enterBonus(bonus) {
    state.phase = 'bonus';
    state.bonusId = bonus.id;
    state.stepIndex = 0;
    state.bonusUsed[state.sceneId] = true;
    emit('bonusStart', { bonusId: bonus.id, bonus: clone(bonus), sceneId: state.sceneId, score: state.score });
    showStep();
    save();
    return { bonusId: bonus.id, sceneId: state.sceneId, stepIndex: 0, step: clone(currentStep()), bonus: true };
  }

  function finishBonus() {
    var bid = state.bonusId, sid = state.sceneId;
    emit('sceneEnd', {
      sceneId: bid,
      sceneScore: num(state.sceneScores[bid]),
      score: state.score,
      bonus: true,
      achievements: achList.slice()
    });
    state.phase = 'scene';
    state.bonusId = null;
    return goNextScene();
  }

  function goNextScene() {
    var r = route(), idx = r.indexOf(state.sceneId), nextId = r[idx + 1];
    if (!nextId) return endGame();
    enterScene(nextId);
    return { sceneId: state.sceneId, bonusId: null, stepIndex: 0, step: clone(currentStep()), sceneStart: true };
  }

  function endGame() {
    state.phase = 'ended';
    var newA = collectAchievements();   // 结算时补判累计型成就（all.correct / none.wrong / H1 …）
    emitAchievements(newA);
    save();
    var out = {
      gameEnd: true,
      score: state.score,
      rank: rank(state.score),
      thresholds: thresholds(),
      achievements: achList.slice(),
      newAchievements: newA
    };
    emit('gameEnd', out);
    return out;
  }

  /* ---------------- 对外 API ---------------- */

  function start() {
    if (!peekData()) return { error: 'no-data', hint: '未找到 window.GAME_DATA' };
    if (state.phase === 'ended') return { error: 'ended', hint: '本局已结算，请调用 reset()' };
    if (state.phase === 'idle') {
      var r = route();
      if (!r.length) return { error: 'no-scene' };
      enterScene(r[0]);
      return { sceneId: state.sceneId, stepIndex: 0, step: clone(currentStep()) };
    }
    // 从存档续玩：重播当前决策点
    showStep();
    return { sceneId: state.sceneId, stepIndex: state.stepIndex, step: clone(currentStep()), resumed: true };
  }

  function tierOfOption(opt) {
    if (!opt) return 'plausible';
    if (opt.tier && TIER_DELTA[opt.tier] !== undefined) return opt.tier;
    if (opt.key && TIER_DELTA[opt.key] !== undefined) return opt.key;
    return 'plausible';
  }

  function answer(stepId, optionKey) {
    var loc = locate(stepId);
    if (!loc) return { error: 'unknown-step', stepId: stepId };
    var step = loc.step, opts = step.options || [], opt = null, i;

    for (i = 0; i < opts.length; i++) {
      if (opts[i] && (opts[i].key === optionKey || opts[i].id === optionKey)) { opt = opts[i]; break; }
    }
    if (!opt) {   // 也允许直接用档位名（'correct'/'plausible'/'wrong'）兜底
      for (i = 0; i < opts.length; i++) if (tierOfOption(opts[i]) === optionKey) { opt = opts[i]; break; }
    }
    if (!opt) return { error: 'unknown-option', stepId: stepId, optionKey: optionKey };

    if (state.answers[stepId]) {   // 重复提交：回放，不重复计分
      return { replay: true, tier: state.answers[stepId], delta: 0, newAchievements: [], stepId: stepId, score: state.score };
    }

    // requires='callDesk'：未呼叫总值班台 → 锁定，不扣分、不记录
    var gate = step.requires || opt.requires;
    if (gate === 'callDesk' && !state.calledDesk) {
      return { locked: true, hint: HINT_DESK, stepId: stepId };
    }

    var tier = tierOfOption(opt);
    var before = state.score;
    state.score = Math.max(0, state.score + TIER_DELTA[tier]);
    var applied = state.score - before;            // 触底后实际变化
    state.answers[stepId] = tier;
    state.sceneScores[loc.bonus ? loc.bonus.id : loc.sceneId] =
      num(state.sceneScores[loc.bonus ? loc.bonus.id : loc.sceneId]) + applied;
    if (state.seen.indexOf(stepId) < 0) state.seen.push(stepId);
    if (tier === 'wrong') state.flags.wrongUsed = num(state.flags.wrongUsed) + 1;
    if (tier === 'plausible') state.flags.plausibleUsed = num(state.flags.plausibleUsed) + 1;
    // F18：只要选过含「您是哪位」的选项，就永久失去该成就
    if (String(opt.text || '').indexOf('您是哪位') >= 0) state.flags.askedWho = true;

    var newA = collectAchievements();
    var achDelta = state.score - before - applied;
    var res = {
      tier: tier,
      delta: state.score - before,     // 总变化（含成就加成）
      tierDelta: applied,
      achDelta: achDelta,
      newAchievements: newA,
      stepId: stepId,
      optionKey: opt.key || tier,
      score: state.score,
      rank: rank(state.score)
    };
    emit('answered', res);
    emitAchievements(newA);
    save();
    return res;
  }

  function next() {
    if (!peekData()) return { error: 'no-data' };
    if (state.phase === 'idle') return { error: 'not-started', hint: '请先调用 start()' };
    if (state.phase === 'ended') return { error: 'ended' };
    var step = currentStep();
    if (!step) return { error: 'no-step' };
    if (!state.answers[step.id]) return { blocked: true, hint: '请先作答', stepId: step.id };

    state.stepIndex++;
    var list = currentList();
    if (state.stepIndex < list.length) {
      showStep();
      save();
      var p = stepPayload();
      p.advanced = true;
      return p;
    }
    if (state.bonusId) return finishBonus();
    save();
    return finishScene();
  }

  function callDesk() {
    state.calledDesk = true;
    state.flags.deskCalls = num(state.flags.deskCalls) + 1;
    var out = { ok: true, calls: state.flags.deskCalls, hint: '总值班台：这里是总值班台，请讲。' };
    emit('callDesk', out);
    save();
    return out;
  }

  // UI 记录按钮点击（F8 的「切本地缓存」等），只累加计数
  function setFlag(name, value) {
    if (typeof name !== 'string' || !name) return { error: 'bad-flag' };
    if (value === undefined) state.flags[name] = num(state.flags[name]) + 1;
    else state.flags[name] = value;
    return { ok: true, name: name, value: state.flags[name] };
  }

  function flagOf(name) { return state.flags[name]; }

  function save() {
    var payload = {
      v: 1,
      phase: state.phase,
      sceneId: state.sceneId,
      bonusId: state.bonusId,
      stepIndex: state.stepIndex,
      score: state.score,
      answers: state.answers,
      flags: state.flags,
      calledDesk: state.calledDesk,
      seen: state.seen,
      sceneScores: state.sceneScores,
      bonusUsed: state.bonusUsed
    };
    var okP = lsSet(SAVE_KEY, JSON.stringify(payload));
    var okA = persistAch();
    var out = { ok: okP, achievements: okA, memoryOnly: !okP };
    emit('saved', out);
    return out;
  }

  function load() {
    loadAch();
    var raw = lsGet(SAVE_KEY);
    if (!raw) return { ok: false, reason: 'empty' };
    var p = null;
    try { p = JSON.parse(raw); } catch (e) { return { ok: false, reason: 'bad-json' }; }
    if (!p || typeof p !== 'object') return { ok: false, reason: 'bad-data' };

    state.phase = p.phase === 'bonus' || p.phase === 'ended' ? p.phase : 'scene';
    state.sceneId = p.sceneId || route()[0] || null;
    state.bonusId = p.bonusId || null;
    state.stepIndex = num(p.stepIndex);
    state.score = Math.max(0, num(p.score));
    state.answers = p.answers && typeof p.answers === 'object' ? p.answers : {};
    state.flags = p.flags && typeof p.flags === 'object' ? p.flags : {};
    state.calledDesk = !!p.calledDesk;
    state.seen = Array.isArray(p.seen) ? p.seen : [];
    state.sceneScores = p.sceneScores && typeof p.sceneScores === 'object' ? p.sceneScores : {};
    state.bonusUsed = p.bonusUsed && typeof p.bonusUsed === 'object' ? p.bonusUsed : {};

    var out = {
      ok: true,
      phase: state.phase,
      sceneId: state.sceneId,
      bonusId: state.bonusId,
      stepIndex: state.stepIndex,
      score: state.score,
      achievements: achList.slice()
    };
    emit('load', out);
    return out;
  }

  function reset() {
    lsRemove(SAVE_KEY);           // 只清进度，成就键不动
    state = freshState();
    var r = route();
    state.sceneId = r.length ? r[0] : null;
    state.stepIndex = 0;
    var out = { ok: true, score: 0, sceneId: state.sceneId, stepIndex: 0, achievements: achList.slice() };
    emit('reset', out);
    return out;
  }

  function snapshot() {
    return {
      phase: state.phase,
      sceneId: state.sceneId,
      bonusId: state.bonusId,
      stepIndex: state.stepIndex,
      score: state.score,
      answers: clone(state.answers),
      achievements: achList.slice(),
      flags: clone(state.flags),
      calledDesk: !!state.calledDesk,
      seen: state.seen.slice(),
      sceneScores: clone(state.sceneScores),
      rank: rank(state.score)
    };
  }

  function isDebug() {
    try {
      if (typeof location === 'undefined' || !location) return false;
      return String(location.search || '').indexOf('debug=1') >= 0;
    } catch (e) { return false; }
  }

  // QA 用：?debug=1 下一次性解锁全部成就（不加分，避免污染评级）
  function debugUnlockAll() {
    if (!isDebug()) return { ok: false, reason: 'debug-off', hint: '地址栏加 ?debug=1 后重试' };
    var d = peekData(), list = (d && d.achievements) || [], out = [], i;
    for (i = 0; i < list.length; i++) {
      var a = list[i];
      if (!a || !a.code) continue;
      if (achList.indexOf(a.code) >= 0) continue;
      achList.push(a.code);
      out.push(a.code);
    }
    persistAch();
    emitAchievements(out);
    save();
    return { ok: true, unlocked: out, total: achList.length };
  }

  /* ---------------- 装配 ---------------- */

  var Game = {
    // 规格 API
    start: start,
    answer: answer,
    next: next,
    callDesk: callDesk,
    save: save,
    load: load,
    reset: reset,
    rank: rank,
    thresholds: thresholds,
    // 扩展 API（UI / QA）
    on: on,
    emit: emit,
    current: stepPayload,
    currentStep: function () { return clone(currentStep()); },
    scene: function () { return clone(currentScene()); },
    setFlag: setFlag,
    flag: flagOf,
    debugUnlockAll: debugUnlockAll,
    isDebug: isDebug,
    achievements: function () { return achList.slice(); },
    version: '1.0.0'
  };
  Object.defineProperty(Game, 'state', {
    get: snapshot,
    enumerable: true,
    configurable: false
  });

  loadAch();   // 开场页即可显示成就墙

  window.Game = Game;
})();