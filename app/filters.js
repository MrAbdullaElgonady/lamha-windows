/* لمحة — محرّك الفلاتر: تدريج لوني حقيقي على البكسل (مصفوفة 4×5 + حبيبات + فينييت).
   نفس المحرّك بيرسم المعاينة والصورة المحفوظة، فاللي بتشوفه هو اللي بيتحفظ بالظبط. */
(function (global) {
  'use strict';

  var DATA = global.LamhaFilterData || [];
  var FILTERS = DATA.map(function (f) {
    return { id: f.id, name: f.name, m: f.m, grain: f.grain || 0, vignette: f.vignette || 0 };
  });

  var IDENT = [1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 1, 0];

  /* ---------- المصفوفة بعد خلطها بالشدة (0..1) ---------- */
  function matrixFor(filter, k) {
    if (!filter || k === undefined || k === null) k = 1;
    if (k >= 1) return filter.m;
    if (k <= 0) return IDENT;
    var a = filter.m, out = new Array(20);
    for (var i = 0; i < 20; i++) out[i] = IDENT[i] + (a[i] - IDENT[i]) * k;
    return out;
  }

  /* ---------- حبيبات ثابتة (نفس النمط كل مرة) ---------- */
  var GRAIN_TILE = 128;
  var grainTile = null;
  function grainTable() {
    if (grainTile) return grainTile;
    var n = GRAIN_TILE * GRAIN_TILE;
    var t = new Float32Array(n);
    var seed = 20260117;
    for (var i = 0; i < n; i++) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      t[i] = (seed / 0x7fffffff) * 2 - 1;
    }
    grainTile = t;
    return t;
  }

  /* ---------- فينييت: جدول قيم حسب نصف القطر ---------- */
  var VIG_N = 512;
  var vigTable = null;
  function vignetteTable() {
    if (vigTable) return vigTable;
    var t = new Float32Array(VIG_N);
    for (var i = 0; i < VIG_N; i++) {
      var r = i / (VIG_N - 1);
      // من 0.32 (جوّه، من غير تأثير) لـ0.72 (برّه، أقوى حاجة)
      var a = (r - 0.32) / (0.72 - 0.32);
      if (a <= 0) t[i] = 0;
      else if (a >= 1) t[i] = 1;
      else t[i] = a * a * (3 - 2 * a);
    }
    vigTable = t;
    return t;
  }

  /* ---------- التدريج على البكسل ---------- */
  function grade(data, w, h, filter, k) {
    var m = matrixFor(filter, k);
    var m0 = m[0], m1 = m[1], m2 = m[2], m4 = m[4];
    var m5 = m[5], m6 = m[6], m7 = m[7], m9 = m[9];
    var m10 = m[10], m11 = m[11], m12 = m[12], m14 = m[14];
    var grain = (filter ? filter.grain : 0) * k;
    var vig = (filter ? filter.vignette : 0) * k;
    var grainAmp = grain > 0 ? grain * 34 : 0;
    var vigAmp = vig > 0 ? vig * 0.85 : 0;

    var plain = (m0 === 1 && m1 === 0 && m2 === 0 && m4 === 0 &&
                 m5 === 0 && m6 === 1 && m7 === 0 && m9 === 0 &&
                 m10 === 0 && m11 === 0 && m12 === 1 && m14 === 0);

    var gt = grainAmp > 0 ? grainTable() : null;
    var vt = vigAmp > 0 ? vignetteTable() : null;

    var cx = w / 2, cy = h / 2;
    var maxR = Math.max(w, h) * 0.72;
    var invMaxR2 = 1 / (maxR * maxR);
    var T = GRAIN_TILE, TM = T - 1;
    // حجم الحبيبات يتحجّم مع الصورة، فشكلها يبقى واحد في المعاينة والصورة المحفوظة
    var gs = Math.max(1, Math.round(Math.max(w, h) / 720));
    var gsInv = 1 / gs;

    for (var y = 0; y < h; y++) {
      var rowBase = y * w * 4;
      var dy = y - cy;
      var dy2 = dy * dy;
      var gRow = gt ? ((((y * gsInv) | 0) & TM) << 7) : 0;
      var rowVig = 0;
      if (vt) {
        var t2 = (dy2) * invMaxR2;
        var ti = (t2 * (VIG_N - 1)) | 0;
        if (ti > VIG_N - 1) ti = VIG_N - 1;
        rowVig = vt[ti];
      }
      for (var x = 0; x < w; x++) {
        var i = rowBase + x * 4;
        var r = data[i], g = data[i + 1], b = data[i + 2];

        if (!plain) {
          var nr = m0 * r + m1 * g + m2 * b + m4;
          var ng = m5 * r + m6 * g + m7 * b + m9;
          var nb = m10 * r + m11 * g + m12 * b + m14;
          r = nr; g = ng; b = nb;
        }

        if (gt) {
          var noise = gt[gRow + (((x * gsInv) | 0) & TM)] * grainAmp;
          r += noise; g += noise; b += noise;
        }

        if (vt) {
          var dx = x - cx;
          var rr = (dy2 + dx * dx) * invMaxR2;
          var idx = (rr * (VIG_N - 1)) | 0;
          if (idx > VIG_N - 1) idx = VIG_N - 1;
          var f = 1 - vigAmp * vt[idx];
          r *= f; g *= f; b *= f;
        }

        data[i] = r; data[i + 1] = g; data[i + 2] = b;
      }
    }
  }

  /* ---------- رسم المصدر مع الفلتر (نفس المسار للمعاينة والالتقاط) ---------- */
  function renderFiltered(ctx, src, w, h, filter, k, opts) {
    opts = opts || {};
    var sw = src.videoWidth || src.naturalWidth || src.width;
    var sh = src.videoHeight || src.naturalHeight || src.height;
    var crop = opts.crop;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    if (opts.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    if (crop) ctx.drawImage(src, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, w, h);
    else ctx.drawImage(src, 0, 0, w, h);
    ctx.restore();
    var img = ctx.getImageData(0, 0, w, h);
    grade(img.data, w, h, filter, k);
    ctx.putImageData(img, 0, 0);
    return ctx;
  }

  /* ---------- معاينة حيّة ---------- */
  var preview = { raf: 0, canvas: null, video: null, opts: null, frames: 0, ms: 0, fps: 0 };

  function fitCanvas(canvas, cap) {
    var r = canvas.getBoundingClientRect();
    var dpr = Math.min(global.devicePixelRatio || 1, 2);
    var w = Math.max(1, Math.round((r.width || 360) * dpr));
    var h = Math.max(1, Math.round((r.height || 480) * dpr));
    var s = Math.min(1, cap / Math.max(w, h));
    w = Math.max(1, Math.round(w * s));
    h = Math.max(1, Math.round(h * s));
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    return { w: w, h: h };
  }

  function startPreview(video, canvas, opts) {
    preview.video = video;
    preview.canvas = canvas;
    preview.opts = opts || {};
    if (preview.raf) return;
    var ctx = canvas.getContext('2d', { willReadFrequently: true });
    var last = 0;
    function frame(now) {
      preview.raf = requestAnimationFrame(frame);
      if (!video || video.readyState < 2 || !video.videoWidth) return;
      var size = fitCanvas(canvas, preview.opts.cap || 900);
      var vw = video.videoWidth, vh = video.videoHeight;
      var scale = Math.max(size.w / vw, size.h / vh);
      var dw = vw * scale, dh = vh * scale;
      var crop = {
        sx: Math.max(0, (vw - size.w / scale) / 2),
        sy: Math.max(0, (vh - size.h / scale) / 2),
        sw: Math.min(vw, size.w / scale),
        sh: Math.min(vh, size.h / scale)
      };
      var t0 = now || 0;
      ctx.save();
      if (preview.opts.mirror && preview.opts.mirror()) { ctx.translate(size.w, 0); ctx.scale(-1, 1); }
      ctx.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, size.w, size.h);
      ctx.restore();
      var img = ctx.getImageData(0, 0, size.w, size.h);
      var f = preview.opts.filter ? preview.opts.filter() : null;
      var k = preview.opts.intensity ? preview.opts.intensity() : 1;
      grade(img.data, size.w, size.h, f, k);
      ctx.putImageData(img, 0, 0);
      if (last) {
        var dt = (now || 0) - last;
        preview.ms = preview.ms * 0.9 + dt * 0.1;
        preview.fps = preview.ms > 0 ? Math.round(1000 / preview.ms) : 0;
      }
      last = now || 0;
      preview.frames++;
      if (preview.opts.onFrame) preview.opts.onFrame();
      void dw; void dh;
    }
    preview.raf = requestAnimationFrame(frame);
  }

  function stopPreview() {
    if (preview.raf) cancelAnimationFrame(preview.raf);
    preview.raf = 0;
  }

  global.LamhaFilters = {
    list: FILTERS,
    matrixFor: matrixFor,
    grade: grade,
    renderFiltered: renderFiltered,
    startPreview: startPreview,
    stopPreview: stopPreview,
    previewStats: preview,
    byId: function (id) {
      for (var i = 0; i < FILTERS.length; i++) if (FILTERS[i].id === id) return FILTERS[i];
      return FILTERS[0];
    }
  };
})(window);
