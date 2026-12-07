/* 会场实录：把作业二的 36 张方案实景图做成游戏内可随时翻阅的图集弹层。
   数据来自 js/gallery.js（window.Gallery），图片取自 assets/gallery/thumb/*.webp。
   入口：HUD 的「会场实录」按钮 / 按 G 键；打开时可看到当前所在场景的对应图片。 */
(function () {
  'use strict';

  var doc = typeof document !== 'undefined' ? document : null;

  var S = {
    layer: null,
    grid: null,
    tabs: null,
    viewer: null,
    viewerImg: null,
    viewerTitle: null,
    viewerDesc: null,
    current: null,
    filter: 'all',
    opened: false,
    lastFocus: null,
    game: null,
    styleDone: false
  };

  var TEXT = {
    title: '会场实录',
    sub: '来自《会场布置方案》的 36 张实景图 · 对照你正在服务的会场',
    all: '全部',
    empty: '此分类暂无图片',
    close: '返回流程',
    prev: '上一张',
    next: '下一张'
  };

  function mk(tag, cls, text) {
    var el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function data() {
    return (typeof window !== 'undefined' && window.Gallery) || null;
  }

  function sceneName(sceneId) {
    var g = data();
    if (!g) return '';
    var map = {
      station: '济南西站接站', lobby: '前厅报到签到', foyer: '通道与导视',
      hall: '主会场济南厅', lounge: '休息与采访区', backstage: '后台物料区'
    };
    return map[sceneId] || '';
  }

  /* ---------------- 样式 ---------------- */

  function injectStyle() {
    if (S.styleDone || !doc) return;
    S.styleDone = true;
    var css = [
      '.gl-layer{position:fixed;inset:0;z-index:60;display:flex;align-items:center;justify-content:center;',
      'background:rgba(12,26,51,.82);backdrop-filter:blur(6px);padding:24px}',
      '.gl-panel{width:min(1080px,100%);max-height:100%;display:flex;flex-direction:column;',
      'background:#fff;border-radius:14px;overflow:hidden;box-shadow:0 24px 60px rgba(0,0,0,.45)}',
      '.gl-head{display:flex;align-items:center;gap:14px;padding:16px 20px;background:#12305C;color:#fff;flex:none}',
      '.gl-titles{flex:1 1 auto;min-width:0}',
      '.gl-title{font-size:17px;font-weight:700;letter-spacing:.04em}',
      '.gl-sub{font-size:12px;opacity:.78;margin-top:3px}',
      '.gl-close{flex:none;border:1px solid rgba(255,255,255,.45);background:transparent;color:#fff;',
      'border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer}',
      '.gl-close:hover{background:rgba(255,255,255,.14)}',
      '.gl-tabs{display:flex;flex-wrap:wrap;gap:8px;padding:12px 20px;border-bottom:1px solid #E3E7EC;flex:none}',
      '.gl-tab{border:1px solid #C3C9D1;background:#fff;color:#12305C;border-radius:16px;',
      'padding:5px 13px;font-size:12.5px;cursor:pointer}',
      '.gl-tab:hover{border-color:#2E6BA8}',
      '.gl-tab.is-on{background:#12305C;border-color:#12305C;color:#fff}',
      '.gl-body{flex:1 1 auto;overflow-y:auto;padding:16px 20px 20px}',
      '.gl-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:12px}',
      '.gl-card{border:1px solid #E3E7EC;border-radius:10px;overflow:hidden;background:#F7F9FB;',
      'cursor:pointer;text-align:left;padding:0;display:flex;flex-direction:column}',
      '.gl-card:hover{border-color:#2E6BA8;box-shadow:0 4px 14px rgba(18,48,92,.14)}',
      '.gl-card img{width:100%;aspect-ratio:4/3;object-fit:cover;display:block;background:#12305C}',
      '.gl-card-cap{padding:8px 10px 10px}',
      '.gl-card-t{font-size:12.5px;color:#141A22;font-weight:600;line-height:1.35}',
      '.gl-card-c{font-size:11px;color:#6B7480;margin-top:3px}',
      '.gl-empty{padding:40px 0;text-align:center;color:#6B7480;font-size:13px}',
      '.gl-viewer{position:absolute;inset:0;z-index:2;display:flex;flex-direction:column;',
      'align-items:center;justify-content:center;background:rgba(8,16,32,.94);padding:20px}',
      '.gl-viewer img{max-width:100%;max-height:calc(100% - 130px);object-fit:contain;border-radius:8px}',
      '.gl-viewer-t{color:#fff;font-size:15px;font-weight:600;margin-top:14px}',
      '.gl-viewer-d{color:#C3C9D1;font-size:12.5px;margin-top:6px;max-width:720px;text-align:center;line-height:1.6}',
      '.gl-nav{display:flex;gap:12px;margin-top:14px}',
      '.gl-nav button{border:1px solid rgba(255,255,255,.4);background:transparent;color:#fff;',
      'border-radius:8px;padding:6px 16px;font-size:13px;cursor:pointer}',
      '.gl-nav button:hover{background:rgba(255,255,255,.14)}',
      '@media (max-width:900px){.gl-layer{padding:10px}.gl-grid{grid-template-columns:repeat(auto-fill,minmax(118px,1fr))}}'
    ].join('');
    var st = mk('style');
    st.setAttribute('data-gl-style', '1');
    st.textContent = css;
    (doc.head || doc.documentElement).appendChild(st);
  }

  /* ---------------- 构建 ---------------- */

  function build() {
    injectStyle();
    var layer = mk('div', 'gl-layer');
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', TEXT.title);

    var panel = mk('div', 'gl-panel');

    var head = mk('div', 'gl-head');
    var titles = mk('div', 'gl-titles');
    titles.appendChild(mk('div', 'gl-title', TEXT.title));
    titles.appendChild(mk('div', 'gl-sub', TEXT.sub));
    head.appendChild(titles);
    var closeBtn = mk('button', 'gl-close', TEXT.close);
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', function () { close(); });
    head.appendChild(closeBtn);
    panel.appendChild(head);

    var tabs = mk('div', 'gl-tabs');
    panel.appendChild(tabs);

    var body = mk('div', 'gl-body');
    var grid = mk('div', 'gl-grid');
    body.appendChild(grid);
    panel.appendChild(body);

    layer.appendChild(panel);
    S.layer = layer; S.grid = grid; S.tabs = tabs; S.panel = panel;

    doc.body.appendChild(layer);
    layer.addEventListener('click', function (e) {
      if (e.target === layer) close();
    });
  }

  /* ---------------- 渲染 ---------------- */

  function tabsData() {
    var g = data();
    if (!g) return [];
    var out = [{ id: 'all', name: TEXT.all }];
    var order = ['brand', 'stage', 'signin', 'way', 'expo', 'interact', 'material', 'aux', 'mood'];
    for (var i = 0; i < order.length; i++) {
      var c = g.cats[order[i]];
      if (c) out.push({ id: order[i], name: c.name });
    }
    return out;
  }

  function renderTabs() {
    var g = data();
    if (!g || !S.tabs) return;
    S.tabs.textContent = '';
    var list = tabsData();
    for (var i = 0; i < list.length; i++) {
      (function (t) {
        var b = mk('button', 'gl-tab' + (S.filter === t.id ? ' is-on' : ''), t.name);
        b.type = 'button';
        b.addEventListener('click', function () {
          S.filter = t.id;
          renderTabs();
          renderGrid();
        });
        S.tabs.appendChild(b);
      })(list[i]);
    }
  }

  function visibleItems() {
    var g = data();
    if (!g) return [];
    if (S.filter !== 'all') return g.items.filter(function (it) { return it.cat === S.filter; });
    var sc = S.current;
    if (!sc) return g.items;
    /* 全部模式下把当前场景的图排在前面 */
    var mine = g.items.filter(function (it) { return it.scene === sc; });
    var rest = g.items.filter(function (it) { return it.scene !== sc; });
    return mine.concat(rest);
  }

  function renderGrid() {
    var g = data();
    if (!g || !S.grid) return;
    S.grid.textContent = '';
    var items = visibleItems();
    if (!items.length) {
      S.grid.appendChild(mk('div', 'gl-empty', TEXT.empty));
      return;
    }
    var sceneTag = S.filter === 'all' ? sceneName(S.current) : '';
    for (var i = 0; i < items.length; i++) {
      (function (it) {
        var card = mk('button', 'gl-card');
        card.type = 'button';
        var img = doc.createElement('img');
        img.src = it.file;
        img.alt = it.title;
        img.loading = 'lazy';
        img.decoding = 'async';
        card.appendChild(img);
        var cap = mk('div', 'gl-card-cap');
        cap.appendChild(mk('div', 'gl-card-t', it.title));
        var meta = g.cats[it.cat] ? g.cats[it.cat].short : it.cat;
        if (sceneTag && it.scene === S.current) meta += ' · 当前场景';
        cap.appendChild(mk('div', 'gl-card-c', meta));
        card.appendChild(cap);
        card.addEventListener('click', function () { openViewer(it); });
        S.grid.appendChild(card);
      })(items[i]);
    }
  }

  function openViewer(item) {
    var g = data();
    if (!g || !S.panel) return;
    closeViewer();
    var list = visibleItems();
    var idx = -1;
    for (var i = 0; i < list.length; i++) if (list[i].n === item.n) { idx = i; break; }

    var v = mk('div', 'gl-viewer');
    var img = doc.createElement('img');
    img.src = item.file;
    img.alt = item.title;
    v.appendChild(img);
    var t = mk('div', 'gl-viewer-t', item.title + '（' + item.n + ' / ' + g.total + '）');
    v.appendChild(t);
    var d = mk('div', 'gl-viewer-d', item.desc);
    v.appendChild(d);

    var nav = mk('div', 'gl-nav');
    var prev = mk('button', null, TEXT.prev);
    prev.type = 'button';
    prev.addEventListener('click', function () {
      if (idx > 0) openViewer(list[idx - 1]);
    });
    var next = mk('button', null, TEXT.next);
    next.type = 'button';
    next.addEventListener('click', function () {
      if (idx >= 0 && idx < list.length - 1) openViewer(list[idx + 1]);
    });
    var back = mk('button', null, '关闭大图');
    back.type = 'button';
    back.addEventListener('click', function () { closeViewer(); });
    nav.appendChild(prev); nav.appendChild(next); nav.appendChild(back);
    v.appendChild(nav);

    v.addEventListener('click', function (e) {
      if (e.target === v) closeViewer();
    });

    S.panel.style.position = 'relative';
    S.panel.appendChild(v);
    S.viewer = v;
  }

  function closeViewer() {
    if (S.viewer && S.viewer.parentNode) S.viewer.parentNode.removeChild(S.viewer);
    S.viewer = null;
  }

  /* ---------------- 开关 ---------------- */

  function open(opts) {
    if (!data()) return { ok: false, error: 'no-data' };
    if (!doc || !doc.body) return { ok: false, error: 'no-body' };
    if (S.opened) { close(); }
    if (!S.layer) build();
    S.current = (opts && opts.sceneId) || (S.game && S.game.state && S.game.state.sceneId) || null;
    S.filter = 'all';
    S.opened = true;
    S.lastFocus = doc.activeElement || null;
    renderTabs();
    renderGrid();
    S.layer.style.display = 'flex';
    try { var f = S.layer.querySelector('.gl-close'); if (f && f.focus) f.focus(); } catch (e) { }
    return { ok: true, sceneId: S.current, shown: visibleItems().length };
  }

  function close() {
    closeViewer();
    if (S.layer) S.layer.style.display = 'none';
    S.opened = false;
    try { if (S.lastFocus && S.lastFocus.focus) S.lastFocus.focus(); } catch (e) { }
    return { ok: true };
  }

  function isOpen() { return !!S.opened; }

  function mount(opts) {
    if (!doc || !doc.body) return { ok: false, error: 'no-body' };
    if (!data()) return { ok: false, error: 'no-data' };
    if (opts && opts.game) S.game = opts.game;
    if (!S.layer) build();
    S.layer.style.display = 'none';
    if (!S.bound) {
      S.bound = true;
      doc.addEventListener('keydown', function (e) {
        if (!S.opened) return;
        if (e.key === 'Escape') {
          if (S.viewer) { closeViewer(); e.preventDefault(); return; }
          close(); e.preventDefault(); return;
        }
        if (e.key === 'ArrowLeft' || e.key === 'a') {
          var cur = S.viewer;
          if (cur) {
            var btns = cur.querySelectorAll('.gl-nav button');
            if (btns && btns[0]) { btns[0].click(); e.preventDefault(); }
          }
          return;
        }
        if (e.key === 'ArrowRight' || e.key === 'd') {
          var cur2 = S.viewer;
          if (cur2) {
            var b2 = cur2.querySelectorAll('.gl-nav button');
            if (b2 && b2[1]) { b2[1].click(); e.preventDefault(); }
          }
          return;
        }
      }, true);
    }
    return { ok: true, total: data().total };
  }

  var API = {
    mount: mount,
    open: open,
    close: close,
    isOpen: isOpen,
    count: function () { return data() ? data().total : 0; },
    sceneOf: function (s) { return data() ? data().sceneOf(s) : []; },
    version: '1.0'
  };

  if (typeof window !== 'undefined') window.GalleryUI = API;
})();