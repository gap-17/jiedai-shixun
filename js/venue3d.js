/* 三维会场：把《02 第二次小组作业 会场布置 · 3D会场云览》的 three.js 模型
   以独立页面 assets/3d/index.html 打开，游戏内用 iframe 弹层嵌入，避免与
   主游戏的 Canvas 2D 渲染抢 GPU / 抢样式。 */
(function () {
  'use strict';

  var doc = typeof document !== 'undefined' ? document : null;
  var S = {
    layer: null,
    frame: null,
    target: 'assets/3d/index.html',
    loaded: false,
    opened: false,
    styleDone: false,
    lastFocus: null
  };

  var TEXT = {
    title: '三维会场',
    sub: '作业二《会场布置方案》的 three.js 实时场景 · 可拖拽旋转、滚轮缩放',
    open: '新窗口打开',
    close: '返回流程'
  };

  function mk(tag, cls, text) {
    var el = doc.createElement(tag);
    if (cls) el.className = cls;
    if (text !== undefined && text !== null) el.textContent = text;
    return el;
  }

  function injectStyle() {
    if (S.styleDone || !doc) return;
    S.styleDone = true;
    var css = [
      '.v3-layer{position:fixed;inset:0;z-index:62;display:flex;flex-direction:column;',
      'background:rgba(8,16,32,.94);padding:16px}',
      '.v3-head{display:flex;align-items:center;gap:14px;padding:0 4px 12px;color:#fff;flex:none}',
      '.v3-titles{flex:1 1 auto;min-width:0}',
      '.v3-title{font-size:16px;font-weight:700;letter-spacing:.04em}',
      '.v3-sub{font-size:12px;opacity:.76;margin-top:3px}',
      '.v3-head button{flex:none;border:1px solid rgba(255,255,255,.42);background:transparent;',
      'color:#fff;border-radius:8px;padding:7px 14px;font-size:13px;cursor:pointer}',
      '.v3-head button:hover{background:rgba(255,255,255,.14)}',
      '.v3-body{flex:1 1 auto;position:relative;border-radius:12px;overflow:hidden;background:#0C1A33}',
      '.v3-frame{width:100%;height:100%;border:0;display:block;background:#0C1A33}',
      '.v3-tip{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);',
      'color:#C3C9D1;font-size:13px;text-align:center;line-height:1.7}',
      '@media (max-width:900px){.v3-layer{padding:8px}.v3-sub{display:none}}'
    ].join('');
    var st = mk('style');
    st.setAttribute('data-v3-style', '1');
    st.textContent = css;
    (doc.head || doc.documentElement).appendChild(st);
  }

  function build() {
    injectStyle();
    var layer = mk('div', 'v3-layer');
    layer.setAttribute('role', 'dialog');
    layer.setAttribute('aria-modal', 'true');
    layer.setAttribute('aria-label', TEXT.title);

    var head = mk('div', 'v3-head');
    var titles = mk('div', 'v3-titles');
    titles.appendChild(mk('div', 'v3-title', TEXT.title));
    titles.appendChild(mk('div', 'v3-sub', TEXT.sub));
    head.appendChild(titles);

    var pop = mk('button', null, TEXT.open);
    pop.type = 'button';
    pop.addEventListener('click', function () {
      if (typeof window !== 'undefined' && window.open) window.open(S.target, '_blank');
    });
    head.appendChild(pop);

    var closeBtn = mk('button', null, TEXT.close);
    closeBtn.type = 'button';
    closeBtn.addEventListener('click', function () { close(); });
    head.appendChild(closeBtn);

    layer.appendChild(head);

    var body = mk('div', 'v3-body');
    layer.appendChild(body);
    S.body = body;

    if (doc.body) doc.body.appendChild(layer);
    S.layer = layer;
  }

  function ensureFrame() {
    if (S.frame || !S.body) return;
    var f = doc.createElement('iframe');
    f.className = 'v3-frame';
    f.setAttribute('title', TEXT.title);
    f.setAttribute('loading', 'lazy');
    f.src = S.target;
    S.body.appendChild(f);
    S.frame = f;
    S.loaded = true;
  }

  function open() {
    if (!doc || !doc.body) return { ok: false, error: 'no-body' };
    if (S.opened) close();
    if (!S.layer) build();
    S.lastFocus = doc.activeElement || null;
    S.layer.style.display = 'flex';
    S.opened = true;
    ensureFrame();
    return { ok: true, src: S.target };
  }

  function close() {
    if (!S.layer) return { ok: true };
    /* 卸载 iframe，停掉 three.js 的 raf 循环，避免后台持续占用 GPU */
    if (S.frame && S.frame.parentNode) {
      S.frame.parentNode.removeChild(S.frame);
      S.frame = null;
      S.loaded = false;
    }
    S.layer.style.display = 'none';
    S.opened = false;
    try { if (S.lastFocus && S.lastFocus.focus) S.lastFocus.focus(); } catch (e) { }
    return { ok: true };
  }

  function isOpen() { return !!S.opened; }

  function mount(opts) {
    if (opts && opts.src) S.target = opts.src;
    if (!doc || !doc.body) return { ok: false, error: 'no-body' };
    if (!S.layer) build();
    S.layer.style.display = 'none';
    if (!S.bound) {
      S.bound = true;
      doc.addEventListener('keydown', function (e) {
        if (!S.opened) return;
        if (e.key === 'Escape') { close(); e.preventDefault(); }
      }, true);
    }
    return { ok: true, src: S.target };
  }

  var API = {
    mount: mount,
    open: open,
    close: close,
    isOpen: isOpen,
    src: function () { return S.target; },
    version: '1.0'
  };

  if (typeof window !== 'undefined') window.Venue3D = API;
})();