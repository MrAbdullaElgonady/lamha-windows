/* لمحة — منطق الكاميرا والواجهة */
(function () {
  'use strict';
  var F = window.LamhaFilters, Store = window.LamhaStore;
  var $ = function (id) { return document.getElementById(id); };
  var cam = $('cam');
  var btnShutter = $('btnShutter'), btnFlip = $('btnFlip'), btnGallery = $('btnGallery'), btnGrid = $('btnGrid');
  var btnTimer = $('btnTimer'), galGrid = $('galGrid'), galEmpty = $('galEmpty'), galleryThumb = $('galleryThumb');
  var galGlyph = $('galGlyph'), viewerImg = $('viewerImg'), viewerDate = $('viewerDate');
  var intensityEl = $('intensity'), toastEl = $('toast'), permEl = $('perm'), permNote = $('permNote');
  var hintEl = $('hint'), countdownEl = $('countdown'), flashEl = $('flash'), installBtn = $('installBtn');

  var ua = navigator.userAgent || '';
  var isIOS = /iPad|iPhone|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  var isStandalone = !!(navigator.standalone || (window.matchMedia && window.matchMedia('(display-mode: standalone)').matches));

  var state = {
    filterId: 'k400', intensity: 1, timer: 0, grid: false,
    theme: 'auto', quality: 'high',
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
      if (p.theme === 'auto' || p.theme === 'light' || p.theme === 'dark') state.theme = p.theme;
      if (p.quality === 'high' || p.quality === 'mid') state.quality = p.quality;
      if (p.facing === 'user' || p.facing === 'environment') state.facing = p.facing;
    } catch (e) {}
  }
  function savePrefs() {
    try {
      localStorage.setItem('lamha-prefs', JSON.stringify({
        filterId: state.filterId, intensity: state.intensity,
        timer: state.timer, grid: state.grid, facing: state.facing,
        theme: state.theme, quality: state.quality
      }));
    } catch (e) {}
  }

  /* ---------- الثيم والإعدادات ---------- */
  function applyTheme() {
    var root = document.documentElement;
    if (state.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', state.theme);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) {
      var dark = state.theme === 'dark' ||
        (state.theme === 'auto' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches);
      meta.setAttribute('content', dark ? '#0B0B0D' : '#FAF8F3');
    }
    syncSeg('segTheme', state.theme);
  }
  function syncSeg(id, value) {
    var wrap = $(id);
    if (!wrap) return;
    Array.prototype.forEach.call(wrap.children, function (b) {
      b.classList.toggle('on', b.getAttribute('data-v') === value);
    });
  }
  function bindSeg(id, onPick) {
    var wrap = $(id);
    if (!wrap) return;
    Array.prototype.forEach.call(wrap.children, function (b) {
      b.addEventListener('click', function () {
        onPick(b.getAttribute('data-v'));
        savePrefs();
      });
    });
  }
  function arNum(n) {
    return String(n).replace(/[0-9]/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; });
  }
  function syncIntensityLabel() {
    var el = $('intensityVal');
    if (el) el.textContent = arNum(Math.round(state.intensity * 100)) + '٪';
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
    // المعاينة بتترسم بنفس محرّك الفلتر اللي بيرسم الصورة المحفوظة — مش CSS فوق الفيديو
    cam.classList.toggle('mirror', state.facing === 'user');
    var prev = $('preview');
    if (!prev) return;
    prev.classList.add('live');
    F.startPreview(cam, prev, {
      cap: 900,
      filter: function () { return filter; },
      intensity: function () { return state.intensity; },
      mirror: function () { return state.facing === 'user'; }
    });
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
    if (cam.readyState >= 2 && cam.videoWidth) {
      var vw = cam.videoWidth, vh = cam.videoHeight;
      var sc = Math.max(size / vw, size / vh);
      var cw = size / sc, ch = size / sc;
      F.renderFiltered(ctx, cam, size, size, f, 1, {
        crop: { sx: (vw - cw) / 2, sy: (vh - ch) / 2, sw: cw, sh: ch }
      });
    } else {
      placeholderSource(ctx, size);
      var img = ctx.getImageData(0, 0, size, size);
      F.grade(img.data, size, size, f, 1);
      ctx.putImageData(img, 0, 0);
    }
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
    var prev = $('preview');
    if (prev) prev.classList.remove('live');
    F.stopPreview();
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
        applyPreview();
        if (isIOS) {
          setTimeout(function () {
            if (!cam.videoWidth) showPerm('دوس «افتح الكاميرا» عشان iOS يسمح بالكاميرا.');
          }, 1500);
        }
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
    var q = state.quality === 'mid' ? 0.8 : 0.92;
    if (canvas.toBlob) canvas.toBlob(done, 'image/jpeg', q);
    else {
      var data = canvas.toDataURL('image/jpeg', q);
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
      navigator.share({ files: [file], title: 'لمحة' }).catch(function () {
        if (isIOS) iosSaveHint(s); else downloadFallback(s);
      });
      return;
    }
    if (isIOS) { iosSaveHint(s); return; }
    downloadFallback(s);
  }
  function iosSaveHint(s) {
    // آيفون: مفيش تنزيل مباشر للمعرض — بنفتح الصورة في تاب ونقولله اضغط مطوّلاً
    var u = URL.createObjectURL(s.blob);
    var w = window.open(u, '_blank');
    if (!w) {
      var a = document.createElement('a');
      a.href = u; a.target = '_blank'; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    }
    toast('اضغط مطوّلاً على الصورة واختار «حفظ في الصور»', 5200);
    setTimeout(function () { URL.revokeObjectURL(u); }, 60000);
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
      syncSeg('segGrid', state.grid ? 'on' : 'off');
      savePrefs();
    });
    var btnSettings = $('btnSettings');
    if (btnSettings) btnSettings.addEventListener('click', function () {
      $('settings').classList.remove('hidden');
    });
    bindSeg('segTheme', function (v) { state.theme = v; applyTheme(); });
    bindSeg('segQuality', function (v) {
      state.quality = v;
      syncSeg('segQuality', v);
      toast(v === 'mid' ? 'جودة الحفظ: متوسطة' : 'جودة الحفظ: عالية', 1400);
    });
    bindSeg('segGrid', function (v) {
      state.grid = (v === 'on');
      $('grid3').classList.toggle('hidden', !state.grid);
      btnGrid.classList.toggle('on', state.grid);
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
      syncIntensityLabel();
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
    if (window.matchMedia) {
      try {
        window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', function () {
          if (state.theme === 'auto') applyTheme();
        });
      } catch (e) {}
    }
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
    applyTheme();
    syncSeg('segQuality', state.quality);
    syncSeg('segGrid', state.grid ? 'on' : 'off');
    syncIntensityLabel();
    filter = F.list.filter(function (f) { return f.id === state.filterId; })[0] || F.list[1];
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
    if (isIOS && !isStandalone) {
      var hintBar = $('iosHint');
      try {
        if (hintBar && !localStorage.getItem('lamha-ios-hint')) {
          hintBar.classList.remove('hidden');
          $('iosHintClose').addEventListener('click', function () {
            hintBar.classList.add('hidden');
            try { localStorage.setItem('lamha-ios-hint', '1'); } catch (e) {}
          });
        }
      } catch (e) {}
    }
    var splash = $('splash');
    if (splash) {
      setTimeout(function () {
        splash.classList.add('gone');
        setTimeout(function () { splash.remove(); }, 500);
      }, 420);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
