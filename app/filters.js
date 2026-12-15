/* لمحة — تعريف الفلاتر ومحرّك المعالجة */
(function (global) {
  'use strict';

  // كل فلتر: f = عوامل CSS filter، tint = طبقة لون، grain/vignette/fade/bloom = شدة 0..1
  var FILTERS = [
    { id: 'none',    name: 'أصلي',        f: {}, tint: null, tintA: 0, grain: 0,    vignette: 0,    fade: 0,    bloom: 0 },
    { id: 'k400',    name: 'فيلم ٤٠٠',   f: { brightness: 1.02, contrast: 1.12, saturate: 1.18 }, tint: '#ffd9a0', tintA: .10, grain: .28, vignette: .22, fade: 0,    bloom: .14 },
    { id: 'portra',  name: 'بورتريه',     f: { brightness: 1.06, contrast: .96,  saturate: .92 },  tint: '#ffcdb0', tintA: .14, grain: .16, vignette: .18, fade: .06,  bloom: .10 },
    { id: 'bw',      name: 'أبيض وأسود',  f: { grayscale: 1, brightness: 1.02, contrast: 1.18 },   tint: null,      tintA: 0,   grain: .42, vignette: .30, fade: 0,    bloom: .06 },
    { id: 'cinema',  name: 'سينما',       f: { contrast: 1.10, saturate: .95 },                   tint: '#9fd0e0', tintA: .12, grain: .20, vignette: .35, fade: .08,  bloom: .18 },
    { id: 'salma75', name: 'سبعينات',     f: { brightness: 1.04, contrast: .88, saturate: .82 },  tint: '#ffe0a8', tintA: .20, grain: .30, vignette: .25, fade: .22,  bloom: .12 },
    { id: 'night',   name: 'ليلي',        f: { brightness: 1.12, contrast: 1.05, saturate: .80 }, tint: '#7aa8ff', tintA: .14, grain: .34, vignette: .45, fade: .05,  bloom: .20 },
    { id: 'old',     name: 'قديم',        f: { sepia: .55, contrast: 1.08, saturate: .70 },       tint: '#e8c89a', tintA: .18, grain: .50, vignette: .50, fade: .20,  bloom: .08 },
    { id: 'pastel',  name: 'باستيل',      f: { brightness: 1.10, contrast: .90, saturate: 1.05 }, tint: '#ffd7ee', tintA: .12, grain: .12, vignette: .10, fade: .18,  bloom: .14 },
    { id: 'sharp',   name: 'حاد',         f: { brightness: .98, contrast: 1.22, saturate: 1.10 }, tint: null,      tintA: 0,   grain: .10, vignette: .12, fade: 0,    bloom: 0 },
    { id: 'warm',    name: 'دافئ',        f: { brightness: 1.04, contrast: 1.05, saturate: 1.12 }, tint: '#ffb85c', tintA: .16, grain: .20, vignette: .20, fade: .04,  bloom: .12 },
    { id: 'cool',    name: 'بارد',        f: { contrast: 1.08, saturate: .90 },                   tint: '#6f8fff', tintA: .16, grain: .20, vignette: .25, fade: .04,  bloom: .10 }
  ];

  function lerp(a, b, k) { return a + (b - a) * k; }

  // يبني نص CSS filter من الفلتر مع شدة k (0..1)
  function cssFilter(filter, k) {
    if (!filter || k <= 0) return 'none';
    var f = filter.f || {};
    var parts = [];
    var def = { grayscale: 0, sepia: 0, brightness: 1, contrast: 1, saturate: 1, hueRotate: 0 };
    var order = ['grayscale', 'sepia', 'brightness', 'contrast', 'saturate', 'hueRotate'];
    for (var i = 0; i < order.length; i++) {
      var key = order[i];
      if (f[key] === undefined) continue;
      var v = lerp(def[key], f[key], k);
      var unit = (key === 'hueRotate') ? 'deg' : '';
      parts.push(key.replace('Rotate', '-rotate') + '(' + (Math.round(v * 1000) / 1000) + unit + ')');
    }
    return parts.length ? parts.join(' ') : 'none';
  }

  // طبقات الشدة (لون/حبيبات/فينييت/بهتان/هالة) مع شدة k
  function layers(filter, k) {
    var b = filter || { tint: null, tintA: 0, grain: 0, vignette: 0, fade: 0, bloom: 0 };
    return {
      tint: b.tint,
      tintA: (b.tintA || 0) * k,
      grain: (b.grain || 0) * k,
      vignette: (b.vignette || 0) * k,
      fade: (b.fade || 0) * k,
      bloom: (b.bloom || 0) * k
    };
  }

  // نسيج حبيبات فيلم كـ data URL
  var grainCache = null;
  function grainUrl() {
    if (grainCache) return grainCache;
    var size = 180;
    var c = document.createElement('canvas');
    c.width = c.height = size;
    var ctx = c.getContext('2d');
    var img = ctx.createImageData(size, size);
    for (var i = 0; i < img.data.length; i += 4) {
      var v = 128 + (Math.random() - 0.5) * 255;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    grainCache = c.toDataURL('image/png');
    return grainCache;
  }

  var grainImg = null;
  function grainImage() {
    if (grainImg) return grainImg;
    grainImg = new Image();
    grainImg.src = grainUrl();
    return grainImg;
  }

  var supportsCtxFilter = (function () {
    try {
      var c = document.createElement('canvas').getContext('2d');
      c.filter = 'grayscale(1)';
      return c.filter === 'grayscale(1)';
    } catch (e) { return false; }
  })();

  // بديل حسابي لما المتصفح ميدعمش ctx.filter (Safari القديم)
  function pixelFallback(ctx, w, h, f, k) {
    var o = f.f || {};
    var b = lerp(1, o.brightness || 1, k), c = lerp(1, o.contrast || 1, k);
    var s = lerp(1, o.saturate || 1, k), sep = lerp(0, o.sepia || 0, k), gs = lerp(0, o.grayscale || 0, k);
    if (b === 1 && c === 1 && s === 1 && sep === 0 && gs === 0) return;
    var d = ctx.getImageData(0, 0, w, h), p = d.data;
    for (var i = 0; i < p.length; i += 4) {
      var r = (p[i] - 128) * c + 128, g = (p[i + 1] - 128) * c + 128, bl = (p[i + 2] - 128) * c + 128;
      r *= b; g *= b; bl *= b;
      if (gs > 0) { var l = .2126 * r + .7152 * g + .0722 * bl; r += (l - r) * gs; g += (l - g) * gs; bl += (l - bl) * gs; }
      if (s !== 1) { var gr = .2126 * r + .7152 * g + .0722 * bl; r = gr + (r - gr) * s; g = gr + (g - gr) * s; bl = gr + (bl - gr) * s; }
      if (sep > 0) {
        var sr = .393 * r + .769 * g + .189 * bl, sg = .349 * r + .686 * g + .168 * bl, sb = .272 * r + .534 * g + .131 * bl;
        r += (sr - r) * sep; g += (sg - g) * sep; bl += (sb - bl) * sep;
      }
      p[i] = r < 0 ? 0 : r > 255 ? 255 : r;
      p[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
      p[i + 2] = bl < 0 ? 0 : bl > 255 ? 255 : bl;
    }
    ctx.putImageData(d, 0, 0);
  }

  // المعالجة الكاملة: يرسم المصدر (فيديو/صورة) على الكانفس بالفلاتر والطبقات
  function renderFiltered(ctx, src, w, h, filter, k, opts) {
    opts = opts || {};
    var L = layers(filter, k);
    var canFilter = supportsCtxFilter && !opts.forceFallback;
    var cr = opts.crop;
    function drawSrc(c, dx, dy, dw, dh) {
      if (cr) c.drawImage(src, cr.sx, cr.sy, cr.sw, cr.sh, dx, dy, dw, dh);
      else c.drawImage(src, dx, dy, dw, dh);
    }

    if (canFilter && L.bloom > 0) {
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(.7, L.bloom * .6);
      ctx.filter = 'blur(' + Math.max(3, Math.round(Math.max(w, h) * .012)) + 'px) brightness(1.12)';
      drawSrc(ctx, 0, 0, w, h);
      ctx.filter = 'none';
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    if (canFilter) ctx.filter = cssFilter(filter, k);
    ctx.save();
    if (opts.mirror) { ctx.translate(w, 0); ctx.scale(-1, 1); }
    drawSrc(ctx, 0, 0, w, h);
    ctx.restore();
    if (canFilter) ctx.filter = 'none';
    else pixelFallback(ctx, w, h, filter, k);

    if (L.tint && L.tintA > 0) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = Math.min(.9, L.tintA + L.fade);
      ctx.fillStyle = L.tint; ctx.fillRect(0, 0, w, h);
    } else if (L.fade > 0) {
      ctx.globalCompositeOperation = 'soft-light';
      ctx.globalAlpha = L.fade;
      ctx.fillStyle = '#f6e7c8'; ctx.fillRect(0, 0, w, h);
    }
    if (L.grain > 0) {
      var gi = grainImage();
      if (gi.complete && gi.naturalWidth) {
        var pat = ctx.createPattern(gi, 'repeat');
        if (pat) {
          ctx.globalCompositeOperation = 'overlay';
          ctx.globalAlpha = Math.min(.8, L.grain * .55);
          ctx.fillStyle = pat; ctx.fillRect(0, 0, w, h);
        }
      }
    }
    if (L.vignette > 0) {
      var rg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * .32, w / 2, h / 2, Math.max(w, h) * .72);
      rg.addColorStop(0, 'rgba(0,0,0,0)');
      rg.addColorStop(1, 'rgba(0,0,0,' + (.85 * L.vignette) + ')');
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1; ctx.fillStyle = rg; ctx.fillRect(0, 0, w, h);
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  global.LamhaFilters = {
    list: FILTERS, cssFilter: cssFilter, layers: layers,
    grainUrl: grainUrl, grainImage: grainImage,
    renderFiltered: renderFiltered, supportsCtxFilter: supportsCtxFilter, pixelFallback: pixelFallback
  };
})(window);
