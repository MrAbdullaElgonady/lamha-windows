/* لمحة — منطق الكاميرا والواجهة */
(function () {
  'use strict';
  var F = window.LamhaFilters, Store = window.LamhaStore;
  var $ = function (id) { return document.getElementById(id); };
  var cam = $('cam'), grainLayer = $('grainLayer'), vigLayer = $('vignetteLayer'), fadeLayer = $('fadeLayer');
  var btnShutter = $('btnShutter'), btnFlip = $('btnFlip'), btnGallery = $('btnGallery'), btnGrid = $('btnGrid');
  var btnTimer = $('btnTimer'), galGrid = $('galGrid'), galEmpty = $('galEmpty'), galleryThumb = $('galleryThumb');
  var galGlyph = $('galGlyph'), viewerImg = $('viewerImg'), viewerDate = $('viewerDate');
  var intensityEl = $('intensity'), toastEl = $('toast'), permEl = $('perm'), permNote = $('permNote');
  var hintEl = $('hint'), countdownEl = $('countdown'), flashEl = $('flash'), installBtn = $('installBtn');

  var state = {
    filterId: 'k400', intensity: 1, timer: 0, grid: false,
    facing: 'environment', stream: null, current: null, shots: [], urls: []
  };
  var filter = F.list[1];
  /* ---------- تفضيلات ---------- */
  function loadPrefs() {
    try {
      var raw = localStorage.getItem('lamha-prefs');
      if (!raw) return;
      var p = JSON.parse(raw);
      if (p.filterId) state.filterId = p.filterId;
      if (typeof p.intensity === 'number') state.intensity = p.intensity;
      if (typeof p.timer === 'number') state.timer = p.timer;
      if (typeof p.grid === 'boolean') state.grid = p.grid;
      if (p.facing === 'user' || p.facing === 'environment') state.facing = p.facing;
    } catch (e) {}
  }
  function savePrefs() {
    try {
      localStorage.setItem('lamha-prefs', JSON.stringify({
        filterId: state.filterId, intensity: state.intensity,
        timer: state.timer, grid: state.grid, facing: state.facing
      }));
    } catch (e) {}
  }

  /* ---------- أدوات ---------- */
  function toast(msg, ms) {
    toastEl.textContent = msg;
    toastEl.classList.remove('hidden');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { toastEl.classList.add('hidden'); }, ms || 2200);
  }
  function lerp(a, b, k) { return a + (b - a) * k; }
  function stamp(d) {
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()) + p(d.getSeconds());
  }
  function humanDate(ts) {
    var d = new Date(ts);
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getDate() + '/' + (d.getMonth() + 1) + ' — ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }

  /* ---------- الفلاتر على المعاينة ---------- */
  function applyPreview() {
    var k = state.intensity;
    cam.style.filter = F.cssFilter(filter, k);
    cam.classList.toggle('mirror', state.facing === 'user');
    var L = F.layers(filter, k);
    if (L.grain > 0) {
      grainLayer.style.backgroundImage = 'url(' + F.grainUrl() + ')';
      grainLayer.style.opacity = String(Math.min(.75, L.grain * .55));
    } else {
      grainLayer.style.opacity = '0';
    }
    vigLayer.style.opacity = String(L.vignette);
    if (L.tint && L.tintA > 0) {
      fadeLayer.style.background = L.tint;
      fadeLayer.style.opacity = String(Math.min(.9, L.tintA + L.fade));
    } else if (L.fade > 0) {
      fadeLayer.style.background = '#f6e7c8';
      fadeLayer.style.opacity = String(L.fade);
    } else {
      fadeLayer.style.opacity = '0';
    }
  }

  /* ---------- شرائط الفلاتر ---------- */
  function placeholderSource(ctx, size) {
    var g = ctx.createLinearGradient(0, 0, 0, size);
    g.addColorStop(0, '#4a5a72'); g.addColorStop(.55, '#c9a184'); g.addColorStop(1, '#3a2f2c');
    ctx.fillStyle = g; ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = 'rgba(255,236,200,.85)';
    ctx.beginPath(); ctx.arc(size * .68, size * .3, size * .11, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(24,20,18,.55)';
    ctx.beginPath(); ctx.moveTo(0, size); ctx.lineTo(size * .42, size * .58); ctx.lineTo(size * .78, size); ctx.closePath(); ctx.fill();
  }
  function paintThumb(canvas, f) {
    var ctx = canvas.getContext('2d');
    var size = canvas.width;
    ctx.save();
    ctx.filter = supportsCtxFilter ? F.cssFilter(f, 1) : 'none';
    if (cam.readyState >= 2 && cam.videoWidth) {
      var vw = cam.videoWidth, vh = cam.videoHeight;
      var s = Math.max(size / vw, size / vh);
      var dw = vw * s, dh = vh * s;
      ctx.drawImage(cam, (size - dw) / 2, (size - dh) / 2, dw, dh);
    } else {
      placeholderSource(ctx, size);
    }
    ctx.restore();
    var L = F.layers(f, 1);
    if (L.tint && L.tintA > 0) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = Math.min(.9, L.tintA + L.fade);
      ctx.fillStyle = L.tint; ctx.fillRect(0, 0, size, size);
    }
    if (L.vignette > 0) {
      var rg = ctx.createRadialGradient(size / 2, size / 2, size * .3, size / 2, size / 2, size * .75);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, 'rgba(0,0,0,' + (.85 * L.vignette) + ')');
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1; ctx.fillStyle = rg; ctx.fillRect(0, 0, size, size);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }
  function buildChips() {
    var wrap = $('filters');
    wrap.innerHTML = '';
    F.list.forEach(function (f) {
      var b = document.createElement('button');
      b.className = 'chip' + (f.id === state.filterId ? ' sel' : '');
      b.setAttribute('data-id', f.id);
      b.type = 'button';
      var c = document.createElement('canvas');
      c.width = c.height = 124;
      var label = document.createElement('span');
      label.textContent = f.name;
      b.appendChild(c);
      b.appendChild(label);
      b.addEventListener('click', function () {
        state.filterId = f.id;
        filter = f;
        Array.prototype.forEach.call(wrap.children, function (el) {
          el.classList.toggle('sel', el.getAttribute('data-id') === f.id);
        });
        applyPreview();
        savePrefs();
        if (b.scrollIntoView) b.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
      });
      wrap.appendChild(b);
      paintThumb(c, f);
    });
  }
  function repaintChips() {
    Array.prototype.forEach.call($('filters').children, function (b) {
      var id = b.getAttribute('data-id');
      var f = F.list.filter(function (x) { return x.id === id; })[0];
      if (f && b.firstChild && b.firstChild.tagName === 'CANVAS') paintThumb(b.firstChild, f);
    });
  }

  /* ---------- الكاميرا ---------- */
  function stopCamera() {
    if (state.stream) {
      state.stream.getTracks().forEach(function (t) { t.stop(); });
      state.stream = null;
    }
    cam.classList.remove('live');
    btnShutter.disabled = true;
  }
  function showPerm(msg) {
    permEl.classList.remove('hidden');
    if (msg) permNote.textContent = msg;
  }
  function startCamera() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      showPerm('المتصفح ده مش بيدعم الكاميرا من الصفحة. جرّب Chrome أو Safari، أو افتح لمحة من لينك https.');
      return Promise.resolve(false);
    }
    stopCamera();
    var tries = [
      { video: { facingMode: { ideal: state.facing }, width: { ideal: 2560 }, height: { ideal: 1440 } }, audio: false },
      { video: { facingMode: { ideal: state.facing } }, audio: false },
      { video: true, audio: false }
    ];
    var i = 0;
    function attempt() {
      return navigator.mediaDevices.getUserMedia(tries[i]).then(function (s) {
        state.stream = s;
        cam.srcObject = s;
        return cam.play().catch(function () {});
      }).then(function () {
        cam.classList.add('live');
        permEl.classList.add('hidden');
        btnShutter.disabled = false;
        setTimeout(repaintChips, 260);
        return true;
      }).catch(function (err) {
        i++;
        if (i < tries.length) return attempt();
        var name = (err && err.name) || '';
        if (name === 'NotAllowedError' || name === 'SecurityError') {
          showPerm('المتصفح رفض إذن الكاميرا. افتح إعدادات الموقع في المتصفح واسمح بالكاميرا، وبعدها اضغط «افتح الكاميرا».');
        } else if (name === 'NotFoundError' || name === 'OverconstrainedError') {
          showPerm('مفيش كاميرا متاحة على الجهاز ده.');
        } else {
          showPerm('الكاميرا مش راضية تفتح (' + (name || 'خطأ غير معروف') + '). لو بتفتح الملف من الملفات، جرّب تفتحه من لينك https.');
        }
        return false;
      });
    }
    return attempt();
  }

  /* ---------- التقاط ---------- */
  var supportsCtxFilter = F.supportsCtxFilter;
  function grabFrame() {
    var vw = cam.videoWidth || 1280, vh = cam.videoHeight || 720;
    var stage = $('stage');
    var ar = (stage.clientWidth && stage.clientHeight) ? stage.clientWidth / stage.clientHeight : vw / vh;
    var crop = null, cw = vw, ch = vh;
    if (Math.abs(vw / vh - ar) > 0.01) {
      if (vw / vh > ar) cw = Math.round(vh * ar); else ch = Math.round(vw / ar);
      crop = { sx: Math.round((vw - cw) / 2), sy: Math.round((vh - ch) / 2), sw: cw, sh: ch };
    }
    var scale = Math.min(1, 2400 / Math.max(cw, ch));
    var w = Math.round(cw * scale), h = Math.round(ch * scale);
    var c = document.createElement('canvas');
    c.width = w; c.height = h;
    F.renderFiltered(c.getContext('2d'), cam, w, h, filter, state.intensity,
      { mirror: state.facing === 'user', crop: crop });
    return c;
  }
  function shoot() {
    if (!state.stream || btnShutter.disabled) return;
    btnShutter.disabled = true;
    var canvas;
    try { canvas = grabFrame(); } catch (e) {
      toast('التصوير وقع: ' + e.message); btnShutter.disabled = false; return;
    }
    flashEl.classList.remove('go');
    void flashEl.offsetWidth;
    flashEl.classList.add('go');
    var done = function (blob) {
      if (!blob) { toast('مش قادر أحفظ الصورة'); btnShutter.disabled = false; return; }
      var shot = { id: 's' + Date.now() + Math.random().toString(36).slice(2, 6), ts: Date.now(), blob: blob, filter: filter.name, w: canvas.width, h: canvas.height };
      Store.add(shot).then(function () {
        state.shots.unshift(shot);
        updateGalleryThumb(shot);
        toast('اتحفظت في صوري ✓');
      }).catch(function () { toast('مش قادر أكتب في التخزين المحلي'); });
      btnShutter.disabled = false;
    };
    if (canvas.toBlob) canvas.toBlob(done, 'image/jpeg', 0.92);
    else {
      var data = canvas.toDataURL('image/jpeg', 0.92);
      var bin = atob(data.split(',')[1]);
      var arr = new Uint8Array(bin.length);
      for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
      done(new Blob([arr], { type: 'image/jpeg' }));
    }
  }
  function shootWithTimer() {
    if (!state.timer) return shoot();
    var n = state.timer;
    countdownEl.classList.remove('hidden');
    countdownEl.textContent = String(n);
    var iv = setInterval(function () {
      n--;
      if (n <= 0) {
        clearInterval(iv);
        countdownEl.classList.add('hidden');
        shoot();
      } else countdownEl.textContent = String(n);
    }, 1000);
  }

  /* ---------- الصور ---------- */
  function updateGalleryThumb(shot) {
    if (!shot) return;
    var url = URL.createObjectURL(shot.blob);
    galleryThumb.src = url;
    galleryThumb.style.display = 'block';
    galGlyph.style.display = 'none';
    if (state.thumbUrl) URL.revokeObjectURL(state.thumbUrl);
    state.thumbUrl = url;
  }
  function renderGallery() {
    Store.all().then(function (shots) {
      state.shots = shots;
      state.urls.forEach(function (u) { URL.revokeObjectURL(u); });
      state.urls = [];
      galGrid.innerHTML = '';
      if (!shots.length) {
        galEmpty.classList.remove('hidden');
        return;
      }
      galEmpty.classList.add('hidden');
      shots.forEach(function (s) {
        var u = URL.createObjectURL(s.blob);
        state.urls.push(u);
        var img = document.createElement('img');
        img.src = u;
        img.alt = s.filter + ' — ' + humanDate(s.ts);
        img.addEventListener('click', function () { openViewer(s); });
        galGrid.appendChild(img);
      });
      updateGalleryThumb(shots[0]);
    }).catch(function () {
      galEmpty.classList.remove('hidden');
      galEmpty.textContent = 'التخزين المحلي مش متاح في المتصفح ده.';
    });
  }
  function openViewer(shot) {
    toastEl.classList.add('hidden');
    state.current = shot;
    if (state.viewerUrl) URL.revokeObjectURL(state.viewerUrl);
    state.viewerUrl = URL.createObjectURL(shot.blob);
    viewerImg.src = state.viewerUrl;
    viewerDate.textContent = humanDate(shot.ts) + ' · ' + shot.filter;
    $('viewer').classList.remove('hidden');
    var canShare = !!(navigator.canShare && navigator.share);
    $('btnShare').classList.toggle('hidden', !canShare);
  }
  function fileName(shot) {
    return 'lamha-' + stamp(new Date(shot.ts)) + '.jpg';
  }
  function saveShot() {
    var s = state.current;
    if (!s) return;
    var file = new File([s.blob], fileName(s), { type: 'image/jpeg' });
    if (navigator.canShare && navigator.canShare({ files: [file] })) {
      navigator.share({ files: [file], title: 'لمحة' }).catch(function () { downloadFallback(s); });
      return;
    }
    downloadFallback(s);
  }
  function downloadFallback(s) {
    var a = document.createElement('a');
    var u = URL.createObjectURL(s.blob);
    a.href = u; a.download = fileName(s);
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(u); a.remove(); }, 4000);
    toast('اتحمّلت — هتلاقيها في التنزيلات');
  }
  function shareShot() {
    var s = state.current;
    if (!s) return;
    var file = new File([s.blob], fileName(s), { type: 'image/jpeg' });
    navigator.share({ files: [file], title: 'لمحة' }).catch(function () {});
  }
  function deleteShot() {
    var s = state.current;
    if (!s) return;
    Store.del(s.id).then(function () {
      $('viewer').classList.add('hidden');
      state.current = null;
      renderGallery();
      toast('اتمسحت');
    });
  }

  /* ---------- ربط الأزرار ---------- */
  function wire() {
    btnShutter.addEventListener('click', shootWithTimer);
    btnFlip.addEventListener('click', function () {
      state.facing = state.facing === 'environment' ? 'user' : 'environment';
      savePrefs();
      startCamera().then(function (ok) { if (ok) toast(state.facing === 'user' ? 'الكاميرا الأمامية' : 'الكاميرا الخلفية', 1200); });
    });
    btnGallery.addEventListener('click', function () {
      toastEl.classList.add('hidden');
      $('gallery').classList.remove('hidden');
      renderGallery();
    });
    btnGrid.addEventListener('click', function () {
      state.grid = !state.grid;
      $('grid3').classList.toggle('hidden', !state.grid);
      btnGrid.classList.toggle('on', state.grid);
      savePrefs();
    });
    btnTimer.addEventListener('click', function () {
      state.timer = state.timer === 0 ? 3 : state.timer === 3 ? 10 : 0;
      btnTimer.classList.toggle('on', state.timer > 0);
      btnTimer.textContent = state.timer ? state.timer + 'ث' : '⏱';
      toast(state.timer ? 'مؤقت ' + state.timer + ' ثانية' : 'المؤقت مقفول', 1400);
      savePrefs();
    });
    intensityEl.addEventListener('input', function () {
      state.intensity = Number(intensityEl.value) / 100;
      applyPreview();
      savePrefs();
    });
    $('btnAllow').addEventListener('click', function () {
      permEl.classList.add('hidden');
      startCamera();
    });
    $('btnSave').addEventListener('click', saveShot);
    $('btnShare').addEventListener('click', shareShot);
    $('btnDelete').addEventListener('click', deleteShot);
    Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-close');
        $(id).classList.add('hidden');
        if (id === 'viewer') state.current = null;
      });
    });
    document.addEventListener('keydown', function (e) {
      if (e.code === 'Space' && !permEl.offsetParent) { e.preventDefault(); shootWithTimer(); }
      if (e.key === 'Escape') {
        $('gallery').classList.add('hidden');
        $('viewer').classList.add('hidden');
      }
    });
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) stopCamera();
      else if (permEl.classList.contains('hidden')) startCamera();
    });
    window.addEventListener('beforeinstallprompt', function (e) {
      e.preventDefault();
      state.installEvent = e;
      installBtn.classList.remove('hidden');
    });
    installBtn.addEventListener('click', function () {
      if (!state.installEvent) return;
      state.installEvent.prompt();
      state.installEvent = null;
      installBtn.classList.add('hidden');
    });
  }

  /* ---------- إقلاع ---------- */
  function boot() {
    loadPrefs();
    filter = F.list.filter(function (f) { return f.id === state.filterId; })[0] || F.list[1];
    grainLayer.style.backgroundImage = 'url(' + F.grainUrl() + ')';
    intensityEl.value = String(Math.round(state.intensity * 100));
    $('grid3').classList.toggle('hidden', !state.grid);
    btnGrid.classList.toggle('on', state.grid);
    if (state.timer) { btnTimer.classList.add('on'); btnTimer.textContent = state.timer + 'ث'; }
    buildChips();
    applyPreview();
    wire();
    renderGallery();
    startCamera();
    if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
      navigator.serviceWorker.register('sw.js').catch(function () {});
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
