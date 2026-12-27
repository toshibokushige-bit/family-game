/* ひがしやまシリーズ共通の 演出（画面に かさねて かく）。
   見た目だけ。ゲームの 乱数(Math.random)は つかわないので、ゲームの 計算は 変わらない。
   座標は すべて 画面(クライアント)座標。 */
var HGJuice = (function () {
  'use strict';
  var seed = 20261227;
  function rnd() {
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  function rand(a, b) { return a + rnd() * (b - a); }
  var MAX = 260, items = [], cv = null, cx = null, running = false, last = 0, dead = false;

  function reduced() {
    try { return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches); }
    catch (e) { return false; }
  }
  function ready() {
    if (dead) return false;
    if (cx) return true;
    try {
      if (typeof window === 'undefined' || typeof document === 'undefined' || !document.body ||
          typeof requestAnimationFrame !== 'function') return false;
      var c = document.createElement('canvas');
      var x = c.getContext && c.getContext('2d');
      if (!x || !x.arc || !x.save || !c.style) { dead = true; return false; }
      c.setAttribute('aria-hidden', 'true');
      c.style.cssText = 'position:fixed;left:0;top:0;width:100%;height:100%;pointer-events:none;z-index:99990;display:none';
      document.body.appendChild(c);
      cv = c; cx = x;
      return true;
    } catch (e) { dead = true; return false; }
  }
  function add(o) {
    if (items.length >= MAX) items.shift();
    o.max = o.t; o.age = 0; o.delay = o.delay || 0;
    items.push(o);
    if (!running) {
      running = true; last = 0;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      cv.width = Math.round(window.innerWidth * dpr); cv.height = Math.round(window.innerHeight * dpr);
      cx.setTransform(dpr, 0, 0, dpr, 0, 0);
      cv.style.display = 'block';
      requestAnimationFrame(frame);
    }
  }
  function frame(now) {
    var dt = last ? Math.min(0.05, (now - last) / 1000) : 0.016;
    last = now;
    cx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    for (var i = items.length - 1; i >= 0; i--) {
      var p = items[i];
      if (p.delay > 0) { p.delay -= dt; continue; }
      p.age += dt; p.t -= dt;
      if (p.t <= 0) { items.splice(i, 1); if (p.done) p.done(); continue; }
      DRAW[p.kind](p, dt);
    }
    cx.globalAlpha = 1;
    if (items.length) requestAnimationFrame(frame);
    else { running = false; cv.style.display = 'none'; }
  }
  function outlined(text, x, y, size, color) {
    cx.font = 'bold ' + Math.round(size) + "px 'DotGothic16','Hiragino Maru Gothic ProN',sans-serif";
    cx.textAlign = 'center'; cx.textBaseline = 'middle'; cx.lineJoin = 'round';
    cx.lineWidth = Math.max(3, size / 7); cx.strokeStyle = 'rgba(30,10,40,.85)';
    cx.strokeText(text, x, y); cx.fillStyle = color; cx.fillText(text, x, y);
  }
  var DRAW = {
    bit: function (p, dt) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += p.g * dt; p.rot += p.vr * dt;
      cx.globalAlpha = Math.min(1, p.t / p.max * 1.7); cx.fillStyle = p.color;
      cx.save(); cx.translate(p.x, p.y); cx.rotate(p.rot);
      var s = p.size;
      if (p.shape === 'star') { cx.fillRect(-s, -s / 6, s * 2, s / 3); cx.fillRect(-s / 6, -s, s / 3, s * 2); }
      else cx.fillRect(-s / 2, -s / 2, s, s);
      cx.restore();
    },
    dust: function (p, dt) {
      p.x += p.vx * dt; p.y += p.vy * dt;
      cx.globalAlpha = p.t / p.max * 0.7; cx.fillStyle = 'rgb(232,222,200)';
      cx.beginPath(); cx.arc(p.x, p.y, p.size * (1.6 - p.t / p.max), 0, 7); cx.fill();
    },
    ring: function (p) {
      var k = 1 - p.t / p.max;
      cx.globalAlpha = 1 - k; cx.strokeStyle = p.color; cx.lineWidth = 2 + 8 * (1 - k);
      cx.beginPath(); cx.arc(p.x, p.y, 6 + p.r * k, 0, 7); cx.stroke();
    },
    pillar: function (p) {
      var a = Math.min(1, p.t / p.max * 2), top = p.y - p.h;
      cx.fillStyle = p.color;
      [[1, 0.14], [0.6, 0.2], [0.22, 0.34]].forEach(function (l) {
        cx.globalAlpha = a * l[1]; cx.fillRect(p.x - p.w * l[0] / 2, top, p.w * l[0], p.h);
      });
    },
    pop: function (p, dt) {
      p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 620 * dt;
      cx.globalAlpha = Math.min(1, p.t / p.max * 3);
      outlined(p.text, p.x, p.y, p.size * (1 + Math.max(0, 0.16 - p.age) * 3), p.color);
    },
    word: function (p) {
      cx.globalAlpha = Math.min(1, p.t / p.max * 3);
      var size = Math.min(p.size, window.innerWidth * 0.9 / Math.max(4, p.text.length));
      outlined(p.text, p.x, p.y, size * (1 + Math.max(0, 0.18 - p.age) * 3.4), p.color);
    },
    coin: function (p) {
      var k = Math.min(1, p.age / p.max), e = k * k;
      var x = p.x + (p.tx - p.x) * e + Math.sin(k * Math.PI) * p.bend;
      var y = p.y + (p.ty - p.y) * e - Math.sin(k * Math.PI) * 30;
      cx.globalAlpha = 1; cx.fillStyle = p.color; cx.beginPath(); cx.arc(x, y, 7, 0, 7); cx.fill();
      cx.fillStyle = '#fff'; cx.beginPath(); cx.arc(x - 2, y - 2, 2.5, 0, 7); cx.fill();
    },
    flash: function (p) {
      cx.globalAlpha = p.alpha * (p.t / p.max); cx.fillStyle = p.color;
      cx.fillRect(0, 0, window.innerWidth, window.innerHeight);
    },
  };

  var api = {
    reduced: reduced,
    // 要素の 中の 位置（fx, fy は 0〜1）
    at: function (el, fx, fy) {
      var r = el && el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if (!r || (!r.width && !r.height)) return null;
      return { x: r.left + r.width * (fx == null ? 0.5 : fx), y: r.top + r.height * (fy == null ? 0.5 : fy), w: r.width, h: r.height };
    },
    // W×H の ゲーム座標を もつ canvas の 中の 点を 画面座標に する
    map: function (canvas, x, y, W, H) {
      var r = canvas && canvas.getBoundingClientRect ? canvas.getBoundingClientRect() : null;
      if (!r || !r.width) return null;
      var sx = r.width / W, sy = r.height / H, fit = '';
      try { fit = window.getComputedStyle(canvas).objectFit; } catch (e) {}
      if (fit === 'contain') sx = sy = Math.min(sx, sy);
      return { x: r.left + (r.width - W * sx) / 2 + x * sx, y: r.top + (r.height - H * sy) / 2 + y * sy, s: sx };
    },
    burst: function (p, o) {
      if (!p || !ready()) return;
      o = o || {};
      var n = o.n || 12, colors = o.colors || ['#ffd94d', '#fff', '#ff7aa8', '#7be0ff'];
      var speed = o.speed || 260, size = o.size || 8, grav = o.gravity == null ? 700 : o.gravity;
      if (reduced()) n = Math.ceil(n / 3);
      for (var i = 0; i < n; i++) {
        var a = rand(0, 6.283), v = rand(speed * 0.4, speed);
        add({ kind: 'bit', x: p.x, y: p.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, g: grav,
          t: rand(0.35, 0.7), size: rand(size * 0.6, size), color: colors[i % colors.length],
          rot: rand(0, 6), vr: rand(-9, 9), shape: o.shape });
      }
    },
    dust: function (p, n, spread) {
      if (!p || !ready() || reduced()) return;
      for (var i = 0; i < (n || 6); i++) add({ kind: 'dust', x: p.x + rand(-(spread || 20), spread || 20), y: p.y + rand(-3, 3),
        vx: rand(-50, 50), vy: rand(-45, -8), t: rand(0.25, 0.45), size: rand(5, 11) });
    },
    ring: function (p, color, r) {
      if (!p || !ready()) return;
      add({ kind: 'ring', x: p.x, y: p.y, color: color || '#fff', r: r || 60, t: 0.35 });
    },
    pillar: function (p, o) {
      if (!p || !ready()) return;
      o = o || {};
      add({ kind: 'pillar', x: p.x, y: p.y, color: o.color || '#fff3a0', w: o.w || 110, h: o.h || 260, t: o.t || 0.8 });
    },
    pop: function (p, text, o) {
      if (!p || !ready()) return;
      o = o || {};
      add({ kind: 'pop', x: p.x + rand(-14, 14), y: p.y, vx: rand(-30, 30), vy: -rand(190, 260), text: String(text),
        color: o.color || '#fff', size: o.size || 24, t: 0.75 });
    },
    word: function (p, text, o) {
      if (!ready()) return;
      o = o || {};
      items = items.filter(function (q) { return !(q.kind === 'word' && q.slot === (o.slot || 'main')); });
      add({ kind: 'word', slot: o.slot || 'main', x: p ? p.x : window.innerWidth / 2, y: p ? p.y : window.innerHeight * 0.3,
        text: String(text), color: o.color || '#fff27a', size: o.size || 44, t: o.t || 1 });
    },
    // コインや 光が to へ すいこまれる。とどく たびに onArrive
    coins: function (from, to, n, o) {
      if (!from || !to || !ready()) return;
      o = o || {};
      var count = Math.max(1, Math.min(14, n || 6));
      if (reduced()) count = Math.min(3, count);
      for (var i = 0; i < count; i++) add({ kind: 'coin', x: from.x + rand(-18, 18), y: from.y + rand(-14, 14), tx: to.x, ty: to.y,
        bend: rand(-90, 90), t: 0.55, delay: i * 0.045, color: o.color || '#ffc928', done: o.onArrive });
    },
    confetti: function (n) {
      if (!ready() || reduced()) return;
      var colors = ['#ff8a3d', '#ff8fb8', '#54e8ff', '#ffe66b', '#7ee87e'];
      for (var i = 0; i < (n || 60); i++) add({ kind: 'bit', x: rand(0, window.innerWidth), y: rand(-80, 0), vx: rand(-40, 40),
        vy: rand(60, 200), g: 120, t: rand(1.2, 2.2), size: rand(6, 11), color: colors[i % 5], rot: rand(0, 6), vr: rand(-8, 8) });
    },
    flash: function (color, alpha) {
      if (!ready() || reduced()) return;
      add({ kind: 'flash', color: color || '#fff', alpha: alpha || 0.35, t: 0.18 });
    },
    shake: function (el, px, ms) {
      if (!el || !el.animate || reduced()) return;
      var a = px || 6;
      el.animate([{ translate: '0 0' }, { translate: -a + 'px ' + a / 2 + 'px' }, { translate: a + 'px ' + -a / 2 + 'px' },
        { translate: -a / 2 + 'px ' + a / 3 + 'px' }, { translate: '0 0' }], { duration: ms || 260 });
    },
    // 数字や ボタンを ぽんっと はねさせる
    punch: function (el, k) {
      if (!el || !el.animate || reduced()) return;
      el.animate([{ scale: '1' }, { scale: String(k || 1.3) }, { scale: '1' }], { duration: 220, easing: 'ease-out' });
    },
  };
  return api;
})();
