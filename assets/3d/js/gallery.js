/* 会场实例图集：分类浏览 + 大图查看 */
(function () {
  'use strict';

  var DATA = window.VenueGallery;
  if (!DATA) return;

  var overlay = document.getElementById('gallery');
  var tabsEl = document.getElementById('galleryTabs');
  var gridEl = document.getElementById('galleryGrid');
  var scrollEl = document.getElementById('galleryScroll');
  var closeBtn = document.getElementById('galleryClose');
  var stripEl = document.getElementById('galleryStrip');
  var lightbox = document.getElementById('lightbox');
  var lbImg = document.getElementById('lbImg');
  var lbTitle = document.getElementById('lbTitle');
  var lbDesc = document.getElementById('lbDesc');
  var lbCat = document.getElementById('lbCat');
  var lbCount = document.getElementById('lbCount');
  var lbPrev = document.getElementById('lbPrev');
  var lbNext = document.getElementById('lbNext');
  var lbClose = document.getElementById('lbClose');
  var lbStage = document.getElementById('lbStage');
  var lbHint = document.getElementById('lbHint');
  var lbPanoBtn = document.getElementById('lbPano');
  var lbZoomIn = document.getElementById('lbZoomIn');
  var lbZoomOut = document.getElementById('lbZoomOut');
  var lbResetPano = document.getElementById('lbResetPano');
  if (!overlay || !tabsEl || !gridEl) return;

  if (lbHint && window.matchMedia && window.matchMedia('(pointer: coarse)').matches) {
    lbHint.textContent = '拖动画面查看全景 · 双指缩放';
  }

  var catName = {};
  DATA.categories.forEach(function (c) { catName[c.id] = c.name; });

  var activeCat = 'all';
  var list = [];
  var lbIndex = -1;
  var lastFocus = null;

  function thumb(n) { return 'assets/gallery/thumb/' + ('0' + n).slice(-2) + '.webp'; }
  function full(n) { return 'assets/gallery/full/' + ('0' + n).slice(-2) + '.webp'; }
  function pad(n) { return ('0' + n).slice(-2); }

  function filtered() {
    return DATA.items.filter(function (it) {
      return activeCat === 'all' || it.cat === activeCat;
    });
  }

  function renderTabs() {
    var html = '<button type="button" class="' + (activeCat === 'all' ? 'active' : '') +
      '" data-cat="all">全部 <em>' + DATA.items.length + '</em></button>';
    DATA.categories.forEach(function (c) {
      html += '<button type="button" class="' + (activeCat === c.id ? 'active' : '') +
        '" data-cat="' + c.id + '">' + c.name + ' <em>' + c.count + '</em></button>';
    });
    tabsEl.innerHTML = html;
  }

  function renderGrid() {
    list = filtered();
    var html = '';
    list.forEach(function (it) {
      html += '<button type="button" class="g-card' + (it.wide ? ' wide' : '') + '" data-n="' + it.n + '">' +
        '<span class="g-thumb"' + (it.bg ? ' style="background:' + it.bg + '"' : '') +
        '><img src="' + thumb(it.n) + '" alt="' + esc(it.title) +
        '" loading="lazy" decoding="async"><span class="g-no">' + pad(it.n) + '</span>' +
        '<span class="g-zoom" aria-hidden="true">大图 · 全景</span></span>' +
        '<span class="g-meta"><span class="g-cat">' + esc(catName[it.cat] || '') + '</span>' +
        '<strong>' + esc(it.title) + '</strong><span class="g-desc">' + esc(it.desc) + '</span></span>' +
        '</button>';
    });
    gridEl.innerHTML = html;
    gridEl.classList.toggle('single-row', list.length <= 3);
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function open(cat) {
    activeCat = cat && (cat === 'all' || catName[cat]) ? cat : 'all';
    renderTabs();
    renderGrid();
    if (scrollEl) scrollEl.scrollTop = 0;
    overlay.classList.add('open');
    overlay.setAttribute('aria-hidden', 'false');
    document.body.classList.add('gallery-open');
    document.dispatchEvent(new CustomEvent('venue:gallery-open'));
    lastFocus = document.activeElement;
    if (closeBtn) closeBtn.focus({ preventScroll: true });
  }

  function close() {
    hideLightbox();
    overlay.classList.remove('open');
    overlay.setAttribute('aria-hidden', 'true');
    document.body.classList.remove('gallery-open');
    if (lastFocus && lastFocus.focus) lastFocus.focus({ preventScroll: true });
    lastFocus = null;
  }

  function isOpen() { return overlay.classList.contains('open'); }

  function indexOfN(n) {
    for (var i = 0; i < list.length; i++) if (list[i].n === n) return i;
    return -1;
  }

  function showLightbox(i) {
    if (!list.length) return;
    if (i < 0) i = list.length - 1;
    if (i >= list.length) i = 0;
    lbIndex = i;
    var it = list[i];
    lightbox.classList.add('open');
    lightbox.setAttribute('aria-hidden', 'false');
    if (pano.on) { pano.s = 1; pano.x = 0; pano.y = 0; }
    lbImg.classList.add('loading');
    lbImg.src = full(it.n);
    lbImg.alt = it.title;
    lbTitle.textContent = it.title;
    lbDesc.textContent = it.desc;
    lbCat.textContent = catName[it.cat] || '设计实例';
    lbCount.textContent = pad(i + 1) + ' / ' + pad(list.length);
    [list[(i + 1) % list.length], list[(i - 1 + list.length) % list.length]].forEach(function (nIt) {
      if (!nIt) return;
      var pre = new Image();
      pre.src = full(nIt.n);
    });
  }

  function hideLightbox() {
    if (pano.on) setPano(false);
    lightbox.classList.remove('open');
    lightbox.setAttribute('aria-hidden', 'true');
    lbIndex = -1;
  }

  function step(d) {
    if (lbIndex < 0) return;
    showLightbox(lbIndex + d);
  }

  /* ---------------- 全景浏览 ---------------- */
  var pano = {
    on: false, s: 1, x: 0, y: 0, w: 0, h: 0, wrapW: 0, wrapH: 0,
    pointers: [], drag: null, pinch: null, raf: 0, vx: 0, vy: 0
  };
  var hintTimer = 0;

  function panoBounds() {
    return {
      mx: Math.max(0, (pano.w * pano.s - pano.wrapW) / 2),
      my: Math.max(0, (pano.h * pano.s - pano.wrapH) / 2)
    };
  }

  function applyPano() {
    var b = panoBounds();
    pano.x = Math.max(-b.mx, Math.min(b.mx, pano.x));
    pano.y = Math.max(-b.my, Math.min(b.my, pano.y));
    lbImg.style.transform = 'translate(-50%,-50%) translate3d(' +
      pano.x.toFixed(2) + 'px,' + pano.y.toFixed(2) + 'px,0) scale(' + pano.s.toFixed(4) + ')';
  }

  function layoutPano(reset) {
    if (!pano.on) return;
    var nw = lbImg.naturalWidth, nh = lbImg.naturalHeight;
    var r = lbStage.getBoundingClientRect();
    if (!nw || !nh || !r.width || !r.height) return;
    pano.wrapW = r.width;
    pano.wrapH = r.height;
    var cover = Math.max(r.width / nw, r.height / nh);
    pano.w = nw * cover;
    pano.h = nh * cover;
    lbImg.style.width = pano.w + 'px';
    lbImg.style.height = pano.h + 'px';
    if (reset) { pano.s = 1; pano.x = 0; pano.y = 0; }
    applyPano();
  }

  function zoomPano(factor, cx, cy) {
    if (!pano.on) return;
    var ns = Math.max(1, Math.min(4, pano.s * factor));
    if (Math.abs(ns - pano.s) < 0.0005) return;
    var k = ns / pano.s;
    pano.x = cx - (cx - pano.x) * k;
    pano.y = cy - (cy - pano.y) * k;
    pano.s = ns;
    applyPano();
  }

  function resetPanoView() {
    pano.s = 1; pano.x = 0; pano.y = 0;
    if (pano.on) applyPano();
  }

  function flashHint() {
    clearTimeout(hintTimer);
    if (!lbHint) return;
    lbHint.classList.remove('hide');
    hintTimer = setTimeout(function () { lbHint.classList.add('hide'); }, 2800);
  }

  function setPano(on) {
    pano.on = !!on;
    lightbox.classList.toggle('pano', pano.on);
    lbPanoBtn.setAttribute('aria-pressed', pano.on ? 'true' : 'false');
    lbPanoBtn.textContent = pano.on ? '退出全景' : '全景浏览';
    cancelAnimationFrame(pano.raf);
    pano.pointers = [];
    pano.drag = null;
    pano.pinch = null;
    lbStage.classList.remove('dragging');
    if (pano.on) {
      pano.s = 1; pano.x = 0; pano.y = 0;
      if (lbImg.complete && lbImg.naturalWidth) layoutPano(true);
      flashHint();
    } else {
      lbImg.style.width = '';
      lbImg.style.height = '';
      lbImg.style.transform = '';
    }
  }

  function findPointer(id) {
    for (var i = 0; i < pano.pointers.length; i++) {
      if (pano.pointers[i].id === id) return pano.pointers[i];
    }
    return null;
  }
  function dropPointer(id) {
    pano.pointers = pano.pointers.filter(function (p) { return p.id !== id; });
  }

  function startInertia() {
    var vx = pano.vx, vy = pano.vy;
    cancelAnimationFrame(pano.raf);
    (function tick() {
      vx *= 0.92; vy *= 0.92;
      if (Math.abs(vx) < 0.15 && Math.abs(vy) < 0.15) return;
      pano.x += vx; pano.y += vy;
      var b = panoBounds();
      if (pano.x <= -b.mx || pano.x >= b.mx) vx = 0;
      if (pano.y <= -b.my || pano.y >= b.my) vy = 0;
      applyPano();
      pano.raf = requestAnimationFrame(tick);
    })();
  }

  function pinchMetrics() {
    if (pano.pointers.length < 2) return null;
    var a = pano.pointers[0], b = pano.pointers[1];
    var r = lbStage.getBoundingClientRect();
    return {
      d: Math.sqrt((b.x - a.x) * (b.x - a.x) + (b.y - a.y) * (b.y - a.y)) || 1,
      cx: (a.x + b.x) / 2 - r.left - r.width / 2,
      cy: (a.y + b.y) / 2 - r.top - r.height / 2
    };
  }

  if (lbStage && lbPanoBtn) {
    lbStage.addEventListener('pointerdown', function (e) {
      if (!pano.on || e.button !== 0 || e.target.closest('button')) return;
      e.preventDefault();
      try { lbStage.setPointerCapture(e.pointerId); } catch (err) {}
      dropPointer(e.pointerId);
      pano.pointers.push({ id: e.pointerId, x: e.clientX, y: e.clientY });
      cancelAnimationFrame(pano.raf);
      if (pano.pointers.length === 1) {
        pano.drag = {
          id: e.pointerId, x: e.clientX, y: e.clientY, tx: pano.x, ty: pano.y,
          lx: e.clientX, ly: e.clientY, lt: performance.now()
        };
        pano.vx = 0; pano.vy = 0;
        lbStage.classList.add('dragging');
      } else if (pano.pointers.length === 2) {
        pano.drag = null;
        var m = pinchMetrics();
        if (m) pano.pinch = { d: m.d, s: pano.s };
      }
    });

    lbStage.addEventListener('pointermove', function (e) {
      if (!pano.on) return;
      var p = findPointer(e.pointerId);
      if (!p) return;
      e.preventDefault();
      p.x = e.clientX; p.y = e.clientY;
      if (pano.pointers.length >= 2) {
        var m = pinchMetrics();
        if (m && pano.pinch) {
          var ns = Math.max(1, Math.min(4, pano.pinch.s * m.d / pano.pinch.d));
          if (Math.abs(ns - pano.s) > 0.0005) {
            var k = ns / pano.s;
            pano.x = m.cx - (m.cx - pano.x) * k;
            pano.y = m.cy - (m.cy - pano.y) * k;
            pano.s = ns;
            applyPano();
          }
        }
        return;
      }
      if (!pano.drag || pano.drag.id !== e.pointerId) return;
      var now = performance.now();
      pano.x = pano.drag.tx + (e.clientX - pano.drag.x);
      pano.y = pano.drag.ty + (e.clientY - pano.drag.y);
      applyPano();
      var dt = Math.max(8, now - pano.drag.lt);
      pano.vx = (e.clientX - pano.drag.lx) / dt * 16;
      pano.vy = (e.clientY - pano.drag.ly) / dt * 16;
      pano.drag.lx = e.clientX; pano.drag.ly = e.clientY; pano.drag.lt = now;
    });

    function endPointer(e) {
      if (!pano.on) return;
      dropPointer(e.pointerId);
      try { lbStage.releasePointerCapture(e.pointerId); } catch (err) {}
      if (pano.pointers.length === 0) {
        lbStage.classList.remove('dragging');
        if (pano.drag && Math.abs(pano.vx) + Math.abs(pano.vy) > 0.6) startInertia();
        pano.drag = null;
        pano.pinch = null;
      } else if (pano.pointers.length === 1) {
        var p = pano.pointers[0];
        pano.drag = {
          id: p.id, x: p.x, y: p.y, tx: pano.x, ty: pano.y,
          lx: p.x, ly: p.y, lt: performance.now()
        };
        pano.pinch = null;
      }
    }
    lbStage.addEventListener('pointerup', endPointer);
    lbStage.addEventListener('pointercancel', endPointer);

    lbStage.addEventListener('wheel', function (e) {
      if (!pano.on) return;
      e.preventDefault();
      var r = lbStage.getBoundingClientRect();
      zoomPano(Math.exp(-e.deltaY * 0.0015),
        e.clientX - r.left - r.width / 2,
        e.clientY - r.top - r.height / 2);
    }, { passive: false });

    lbStage.addEventListener('dblclick', function () {
      if (pano.on) resetPanoView();
    });

    /* 非全景模式下，移动端左右滑动切换图片 */
    var swipe = null;
    lbStage.addEventListener('pointerdown', function (e) {
      if (pano.on || e.pointerType !== 'touch') return;
      swipe = { x: e.clientX, y: e.clientY };
    });
    lbStage.addEventListener('pointerup', function (e) {
      if (pano.on || !swipe) return;
      var dx = e.clientX - swipe.x, dy = e.clientY - swipe.y;
      if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) * 1.4) step(dx < 0 ? 1 : -1);
      swipe = null;
    });

    lbPanoBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      setPano(!pano.on);
    });
    lbZoomIn.addEventListener('click', function () { zoomPano(1.3, 0, 0); });
    lbZoomOut.addEventListener('click', function () { zoomPano(1 / 1.3, 0, 0); });
    lbResetPano.addEventListener('click', resetPanoView);

    window.addEventListener('resize', function () { if (pano.on) layoutPano(false); });
  }

  /* ---------------- 事件 ---------------- */
  tabsEl.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-cat]');
    if (!b) return;
    activeCat = b.getAttribute('data-cat');
    renderTabs();
    renderGrid();
    if (scrollEl) scrollEl.scrollTo({ top: 0, behavior: 'smooth' });
  });

  gridEl.addEventListener('click', function (e) {
    var card = e.target.closest('.g-card');
    if (!card) return;
    showLightbox(indexOfN(parseInt(card.getAttribute('data-n'), 10)));
  });

  lbImg.addEventListener('load', function () {
    lbImg.classList.remove('loading');
    if (pano.on) layoutPano(true);
  });
  lbImg.addEventListener('error', function () { lbImg.classList.remove('loading'); });
  lbPrev.addEventListener('click', function () { step(-1); });
  lbNext.addEventListener('click', function () { step(1); });
  lbClose.addEventListener('click', hideLightbox);
  lightbox.addEventListener('click', function (e) {
    if (e.target === lightbox) hideLightbox();
  });
  closeBtn.addEventListener('click', close);
  overlay.addEventListener('click', function (e) {
    if (e.target === overlay) close();
  });

  document.addEventListener('keydown', function (e) {
    if (!isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      if (lightbox.classList.contains('open')) {
        if (pano.on) setPano(false);
        else hideLightbox();
      } else close();
      return;
    }
    if (lightbox.classList.contains('open')) {
      if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
      if (e.key === 'p' || e.key === 'P') { e.preventDefault(); setPano(!pano.on); }
      if (pano.on) {
        if (e.key === '+' || e.key === '=') { e.preventDefault(); zoomPano(1.3, 0, 0); }
        if (e.key === '-' || e.key === '_') { e.preventDefault(); zoomPano(1 / 1.3, 0, 0); }
        if (e.key === '0') { e.preventDefault(); resetPanoView(); }
      }
    }
  });

  /* ---------------- 入口页精选条 ---------------- */
  if (stripEl) {
    var html = '';
    DATA.featured.forEach(function (n) {
      var it = DATA.items.filter(function (x) { return x.n === n; })[0];
      if (!it) return;
      html += '<button type="button" class="g-feature" data-n="' + it.n + '" data-cat="' + it.cat + '">' +
        '<img src="' + thumb(it.n) + '" alt="' + esc(it.title) + '" loading="lazy" decoding="async">' +
        '<span class="g-feature-meta"><em>' + esc(catName[it.cat]) + '</em><strong>' +
        esc(it.title) + '</strong></span></button>';
    });
    stripEl.innerHTML = html;
    stripEl.addEventListener('click', function (e) {
      var b = e.target.closest('.g-feature');
      if (!b) return;
      var cat = b.getAttribute('data-cat');
      var n = parseInt(b.getAttribute('data-n'), 10);
      open(cat);
      var i = indexOfN(n);
      if (i >= 0) showLightbox(i);
    });
  }

  /* ---------------- 入口按钮 ---------------- */
  var openAllBtn = document.getElementById('galleryLink');
  var openAllBtn2 = document.getElementById('galleryOpen2');
  if (openAllBtn) openAllBtn.addEventListener('click', function () { open('all'); });
  if (openAllBtn2) openAllBtn2.addEventListener('click', function () { open('all'); });

  /* ---------------- 暴露接口 ---------------- */
  window.Venue = window.Venue || {};
  window.Venue.gallery = {
    open: open,
    close: close,
    isOpen: isOpen,
    show: function (n) {
      var it = DATA.items.filter(function (x) { return x.n === n; })[0];
      if (!it) return;
      open(it.cat);
      var i = indexOfN(n);
      if (i >= 0) showLightbox(i);
    }
  };
})();
