/* 入口路由、三维查看器、点击说明、视角预设与讲解模式 */
(function () {
  'use strict';
  var V = window.Venue;

  var host = document.getElementById('canvas-host');
  var viewer = document.getElementById('viewer');
  var loading = document.getElementById('loading');
  var infoPanel = document.getElementById('infoPanel');
  var infoTag = document.getElementById('infoTag');
  var infoTitle = document.getElementById('infoTitle');
  var infoRows = document.getElementById('infoRows');
  var infoNote = document.getElementById('infoNote');
  var presetBar = document.getElementById('presetBar');
  var viewTitle = document.getElementById('viewTitle');
  var viewSub = document.getElementById('viewSub');
  var tabs = document.getElementById('sceneTabs');
  var labelBtn = document.getElementById('labelBtn');
  var orbitBtn = document.getElementById('orbitBtn');
  var tourBtn = document.getElementById('tourBtn');
  var roundBtn = document.getElementById('roundBtn');
  var tourCaption = document.getElementById('tourCaption');
  var tourStep = document.getElementById('tourStep');
  var tourTitle = document.getElementById('tourTitle');
  var tourDesc = document.getElementById('tourDesc');
  var hint = document.getElementById('hint');
  var planModal = document.getElementById('planModal');

  /* ---------------- 渲染器 ---------------- */
  var renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.04;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  host.appendChild(renderer.domElement);

  var camera = new THREE.PerspectiveCamera(45, 1, 0.1, 500);
  camera.position.set(0, 16, 26);

  var controls = new THREE.OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.075;
  controls.screenSpacePanning = true;
  controls.minDistance = 1.6;
  controls.maxDistance = 120;
  controls.maxPolarAngle = Math.PI / 2 - 0.025;
  controls.target.set(0, 1.2, 0);
  controls.autoRotateSpeed = 0.45;

  var state = {
    built: {},
    current: null,
    sceneId: null,
    labelsOn: true,
    orbit: false,
    round: false,
    tween: null,
    tourIndex: -1,
    tourTimer: null,
    pending: null
  };

  /* ---------------- 尺寸 ---------------- */
  function resize() {
    var w = host.clientWidth || window.innerWidth;
    var h = host.clientHeight || window.innerHeight;
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    renderer.domElement.style.width = w + 'px';
    renderer.domElement.style.height = h + 'px';
  }
  window.addEventListener('resize', resize);

  /* ---------------- 相机缓动 ---------------- */
  var easeInOut = function (t) {
    return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  };

  function moveCamera(pos, target, duration) {
    var fromPos = camera.position.clone();
    var fromTarget = controls.target.clone();
    var toPos = new THREE.Vector3(pos[0], pos[1], pos[2]);
    var toTarget = new THREE.Vector3(target[0], target[1], target[2]);
    if (!duration) {
      camera.position.copy(toPos);
      controls.target.copy(toTarget);
      controls.update();
      state.tween = null;
      return;
    }
    state.tween = {
      start: performance.now(),
      dur: duration * 1000,
      fromPos: fromPos,
      fromTarget: fromTarget,
      toPos: toPos,
      toTarget: toTarget
    };
    controls.enabled = false;
  }

  function stepTween(now) {
    var tw = state.tween;
    if (!tw) return;
    var t = Math.min(1, (now - tw.start) / tw.dur);
    var e = easeInOut(t);
    camera.position.lerpVectors(tw.fromPos, tw.toPos, e);
    controls.target.lerpVectors(tw.fromTarget, tw.toTarget, e);
    if (t >= 1) {
      state.tween = null;
      controls.enabled = true;
    }
  }

  controls.addEventListener('start', function () {
    state.tween = null;
    controls.enabled = true;
    if (state.orbit) setOrbit(false);
  });

  /* ---------------- 信息面板 ---------------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  function renderInfo(info) {
    if (!info) return;
    infoTag.textContent = info.tag || '说明';
    infoTitle.textContent = info.title || '';
    var html = '';
    (info.rows || []).forEach(function (r) {
      html += '<dt>' + esc(r[0]) + '</dt><dd>' + esc(r[1]) + '</dd>';
    });
    infoRows.innerHTML = html;
    infoNote.textContent = info.note || '';
    var oldLink = infoPanel.querySelector('.info-gallery');
    if (oldLink) oldLink.parentNode.removeChild(oldLink);
    if (info.cat && V.gallery) {
      var gl = document.createElement('button');
      gl.type = 'button';
      gl.className = 'info-gallery';
      gl.innerHTML = '查看该类实例图 <i>→</i>';
      gl.addEventListener('click', function () { V.gallery.open(info.cat); });
      infoPanel.appendChild(gl);
    }
    infoPanel.classList.remove('hidden');
    infoPanel.scrollTop = 0;
  }

  function hideInfo() {
    infoPanel.classList.add('hidden');
  }

  /* ---------------- 场景 ---------------- */
  function sceneById(id) {
    return V.builders[id] ? V.builders[id]() : null;
  }

  function buildPresetBar(cur) {
    presetBar.innerHTML = '';
    cur.presets.forEach(function (p, i) {
      var b = document.createElement('button');
      b.type = 'button';
      b.textContent = p.name;
      b.addEventListener('click', function () {
        stopTour();
        applyPreset(i, false);
      });
      presetBar.appendChild(b);
    });
  }

  function markPreset(i) {
    var list = presetBar.querySelectorAll('button');
    for (var k = 0; k < list.length; k++) {
      list[k].classList.toggle('active', k === i);
    }
  }

  function applyPreset(i, instant) {
    var cur = state.current;
    if (!cur || !cur.presets[i]) return;
    setOrbit(false);
    moveCamera(cur.presets[i].pos, cur.presets[i].target, instant ? 0 : 1.15);
    markPreset(i);
  }

  function setTabs(id) {
    var links = tabs.querySelectorAll('a');
    for (var i = 0; i < links.length; i++) {
      links[i].classList.toggle('active', links[i].getAttribute('data-scene') === id);
    }
  }

  function openScene(id) {
    if (!V.builders[id]) return;
    document.body.classList.add('in-viewer');
    viewer.setAttribute('aria-hidden', 'false');
    setTabs(id);

    if (state.sceneId === id) {
      resize();
      return;
    }

    var finish = function () {
      var cur = state.built[id];
      if (state.round) setRound(false);
      state.current = cur;
      state.sceneId = id;

      cur.labels.visible = state.labelsOn;
      viewTitle.textContent = cur.title;
      viewSub.textContent = cur.sub;
      document.title = cur.title + ' · 会场云览';

      buildPresetBar(cur);
      stopTour();
      setOrbit(false);
      resize();
      setRound(false);
      roundBtn.disabled = typeof cur.setRoundtable !== 'function';
      applyPreset(0, false);

      if (window.innerWidth > 900) renderInfo(cur.summary);
      else hideInfo();

      renderer.render(cur.scene, camera);
      requestAnimationFrame(function () {
        loading.classList.add('done');
        hint.classList.remove('fade');
        clearTimeout(hint._t);
        hint._t = setTimeout(function () { hint.classList.add('fade'); }, 7000);
      });
    };

    if (state.built[id]) {
      finish();
      return;
    }

    if (state.pending === id) return;
    state.pending = id;
    loading.classList.remove('done');
    setTimeout(function () {
      state.built[id] = sceneById(id);
      state.pending = null;
      finish();
    }, 60);
  }

  function closeViewer() {
    document.body.classList.remove('in-viewer');
    viewer.setAttribute('aria-hidden', 'true');
    stopTour();
    setOrbit(false);
    if (state.round) setRound(false);
    hideInfo();
    closePlan();
    document.title = '会场云览 · 2026 农文旅融合高质量发展学术研讨会';
  }

  /* ---------------- 自动巡览 ---------------- */
  function setOrbit(on) {
    state.orbit = on;
    controls.autoRotate = on;
    orbitBtn.classList.toggle('active', on);
  }

  /* ---------------- 圆桌研讨 ---------------- */
  function setRound(on) {
    state.round = on;
    roundBtn.classList.toggle('active', on);
    if (state.current && typeof state.current.setRoundtable === 'function') {
      state.current.setRoundtable(on);
    }
  }

  roundBtn.addEventListener('click', function () {
    if (!state.current || typeof state.current.setRoundtable !== 'function') return;
    stopTour();
    setRound(!state.round);
    if (state.round) renderInfo(state.current.roundInfo);
    else renderInfo(state.current.summary);
  });

  /* ---------------- 讲解模式 ---------------- */
  function tourGo(i, silent) {
    var cur = state.current;
    if (!cur || !cur.tour || !cur.tour.length) return;
    if (i < 0) i = 0;
    if (i >= cur.tour.length) i = cur.tour.length - 1;
    state.tourIndex = i;
    var s = cur.tour[i];
    applyPreset(s.preset, false);
    tourStep.textContent = ('0' + (i + 1)).slice(-2) + ' / ' + ('0' + cur.tour.length).slice(-2);
    tourTitle.textContent = s.title;
    tourDesc.textContent = s.desc;
    tourCaption.classList.add('open');
    tourBtn.classList.add('active');

    clearTimeout(state.tourTimer);
    if (!silent) {
      state.tourTimer = setTimeout(function () {
        if (state.tourIndex < cur.tour.length - 1) tourGo(state.tourIndex + 1);
      }, 13000);
    }
  }

  function startTour() {
    if (!state.current) return;
    setOrbit(false);
    hideInfo();
    tourGo(0);
  }

  function stopTour() {
    clearTimeout(state.tourTimer);
    state.tourTimer = null;
    state.tourIndex = -1;
    tourCaption.classList.remove('open');
    tourBtn.classList.remove('active');
  }

  tourBtn.addEventListener('click', function () {
    if (state.tourIndex >= 0) stopTour();
    else startTour();
  });
  document.getElementById('tourPrev').addEventListener('click', function () { tourGo(state.tourIndex - 1); });
  document.getElementById('tourNext').addEventListener('click', function () { tourGo(state.tourIndex + 1); });
  document.getElementById('tourExit').addEventListener('click', stopTour);

  /* ---------------- 工具栏 ---------------- */
  labelBtn.addEventListener('click', function () {
    state.labelsOn = !state.labelsOn;
    labelBtn.classList.toggle('active', state.labelsOn);
    if (state.current) state.current.labels.visible = state.labelsOn;
  });

  orbitBtn.addEventListener('click', function () {
    setOrbit(!state.orbit);
  });

  document.getElementById('infoOpen').addEventListener('click', function () {
    if (!state.current) return;
    if (infoPanel.classList.contains('hidden')) renderInfo(state.current.summary);
    else hideInfo();
  });
  document.getElementById('infoClose').addEventListener('click', hideInfo);

  document.getElementById('fullBtn').addEventListener('click', function () {
    var el = document.documentElement;
    if (!document.fullscreenElement && el.requestFullscreen) {
      el.requestFullscreen();
    } else if (document.exitFullscreen) {
      document.exitFullscreen();
    }
  });

  /* ---------------- 平面图 ---------------- */
  function openPlan() {
    planModal.classList.add('open');
    planModal.setAttribute('aria-hidden', 'false');
  }
  function closePlan() {
    planModal.classList.remove('open');
    planModal.setAttribute('aria-hidden', 'true');
  }
  document.getElementById('planBtn').addEventListener('click', openPlan);
  document.getElementById('planClose').addEventListener('click', closePlan);
  planModal.addEventListener('click', function (e) {
    if (e.target === planModal) closePlan();
  });

  /* ---------------- 实例图集 ---------------- */
  document.getElementById('galleryBtn').addEventListener('click', function () {
    if (!V.gallery) return;
    var map = V.gallery.sceneCategory || { main: 'stage', sub: 'aux', expo: 'expo' };
    V.gallery.open(map[state.sceneId] || 'all');
  });
  document.addEventListener('venue:gallery-open', function () {
    stopTour();
    setOrbit(false);
  });

  /* ---------------- 点击拾取 ---------------- */
  var raycaster = new THREE.Raycaster();
  var ndc = new THREE.Vector2();
  var down = null;

  renderer.domElement.addEventListener('pointerdown', function (e) {
    down = { x: e.clientX, y: e.clientY, t: performance.now() };
  });

  renderer.domElement.addEventListener('pointerup', function (e) {
    if (!down) return;
    var moved = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y);
    var dt = performance.now() - down.t;
    down = null;
    if (moved > 8 || dt > 1200 || e.button !== 0) return;
    pick(e.clientX, e.clientY);
  });

  function pick(clientX, clientY) {
    var cur = state.current;
    if (!cur) return;
    var r = renderer.domElement.getBoundingClientRect();
    ndc.x = ((clientX - r.left) / r.width) * 2 - 1;
    ndc.y = -((clientY - r.top) / r.height) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);

    var hits = [];
    if (state.labelsOn) {
      hits = raycaster.intersectObjects(cur.labels.children, false);
      if (hits.length) {
        renderInfo(hits[0].object.userData.info);
        return;
      }
    }
    hits = raycaster.intersectObjects(cur.hotspots, false);
    if (hits.length) {
      var info = hits[0].object.userData.info;
      if (info) renderInfo(info);
    }
  }

  /* ---------------- 键盘 ---------------- */
  document.addEventListener('keydown', function (e) {
    if (V.gallery && V.gallery.isOpen()) return;
    if (e.key === 'Escape') {
      if (planModal.classList.contains('open')) { closePlan(); return; }
      if (state.tourIndex >= 0) { stopTour(); return; }
      if (!document.body.classList.contains('in-viewer')) return;
      if (document.fullscreenElement) return;
      location.hash = '#home';
      return;
    }
    if (!document.body.classList.contains('in-viewer')) return;
    if (state.tourIndex >= 0) {
      if (e.key === 'ArrowRight') { tourGo(state.tourIndex + 1); return; }
      if (e.key === 'ArrowLeft') { tourGo(state.tourIndex - 1); return; }
    }
    if (e.key === '1') location.hash = '#main';
    if (e.key === '2') location.hash = '#sub';
    if (e.key === '3') location.hash = '#expo';
    if (e.key === 'l' || e.key === 'L') labelBtn.click();
    if (e.key === 'p' || e.key === 'P') openPlan();
  });

  /* ---------------- 路由 ---------------- */
  function route() {
    var h = (location.hash || '#home').replace(/^#/, '');
    if (h === 'main' || h === 'sub' || h === 'expo') {
      openScene(h);
    } else {
      closeViewer();
    }
  }
  window.addEventListener('hashchange', route);

  document.getElementById('landing').addEventListener('click', function (e) {
    var card = e.target.closest ? e.target.closest('.scene-card') : null;
    if (!card) return;
    var href = card.getAttribute('href') || '';
    if (href.charAt(0) === '#' && location.hash === href) {
      e.preventDefault();
      route();
    }
  });

  /* ---------------- 主循环 ---------------- */
  var lblPos = new THREE.Vector3();

  function fitLabels() {
    var list = state.current.labels.children;
    for (var i = 0; i < list.length; i++) {
      var sp = list[i];
      var bw = sp.userData.baseW;
      if (!bw) continue;
      sp.getWorldPosition(lblPos);
      var d = lblPos.distanceTo(camera.position);
      var f = Math.max(0.45, Math.min(1, d / 15));
      sp.scale.set(bw * f, sp.userData.baseH * f, 1);
    }
  }

  function animate(now) {
    requestAnimationFrame(animate);
    if (!document.body.classList.contains('in-viewer')) return;
    stepTween(now);
    controls.update();
    if (state.current) {
      if (state.labelsOn) fitLabels();
      renderer.render(state.current.scene, camera);
    }
  }

  resize();
  requestAnimationFrame(animate);
  route();
})();