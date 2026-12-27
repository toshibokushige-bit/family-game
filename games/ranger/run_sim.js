#!/usr/bin/env node
/* ひがしやまレンジャー 検証ゲート
   index.html の <script> を DOM/Canvas の スタブ上で うごかし、ボットに あそばせる。
     node run_sim.js
   ぜんこうもく PASS でないと exit code 1（= push 禁止）。 */
'use strict';
const fs = require('fs');
const path = require('path');

// なにを よんでも こわれない にせものの DOM
function stub() {
  const store = {};
  const f = function () {};
  return new Proxy(f, {
    get(_, k) {
      if (k in store) return store[k];
      if (k === Symbol.toPrimitive) return () => 0;
      if (k === 'then') return () => {};
      if (k === 'length') return 0;
      if (k === 'width' || k === 'offsetWidth') return 960;
      if (k === 'height') return 460;
      if (k === 'forEach') return () => {};
      return (store[k] = stub());
    },
    set(_, k, v) { store[k] = v; return true; },
    apply() { return stub(); },
    construct() { return stub(); },
  });
}

function load(htmlPath) {
  const html = fs.readFileSync(htmlPath, 'utf8');
  const src = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]).join('\n');
  const env = { seed: 1, timers: [], now: 0 };
  const math = Object.create(Math);
  math.random = () => {
    env.seed = (env.seed + 0x6D2B79F5) | 0;
    let t = Math.imul(env.seed ^ (env.seed >>> 15), 1 | env.seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const doc = stub();
  const names = ['document', 'window', 'navigator', 'localStorage', 'requestAnimationFrame', 'setTimeout', 'setInterval',
    'clearInterval', 'clearTimeout', 'Math', 'screen', 'location', 'AudioContext'];
  const values = [doc, stub(), { userAgent: 'node' }, { getItem: () => null, setItem() {}, removeItem() {} }, () => 0,
    (fn, ms) => { env.timers.push({ at: env.now + (ms || 0) / 1000, fn }); return 0; }, () => 0, () => {}, () => {}, math,
    stub(), { hash: '', href: '' }, undefined];
  const api = new Function(...names, src + '\nreturn {Battle, STAGES, Save, render, J: typeof J === "undefined" ? null : J};')(...values);
  return Object.assign(api, { env });
}

// ボット: おかねUPと しゅつげきを くりかえす
function play(G, stage, seed, { draw = false, limit = 420 } = {}) {
  const B = G.Battle, env = G.env;
  env.seed = seed; env.timers = []; env.now = 0;
  G.Save.cleared = stage; G.Save.lv = [8, 8, 8, 8, 8];
  B.start(stage);
  const dt = 1 / 30;
  let prev = 0, turn = 0, frames = 0, peak = 0, next = 0;
  while (!B.result && B.time < limit && frames < limit * 60) {
    if (B.time >= next) {               // 操作は ゲームの 時間で（演出の 一時停止に 左右されない）
      next = B.time + 0.26;
      if (B.walletLv < 4 && B.energy >= B.walletCost()) B.upWallet();
      else B.spawnHero(turn++ % 5);
    }
    B.update(dt);
    frames++;
    env.now += B.time - prev; prev = B.time;       // タイマーは ゲームの 時間で すすむ
    const due = env.timers.filter(t => t.at <= env.now);
    env.timers = env.timers.filter(t => t.at > env.now);
    due.forEach(t => t.fn());
    if (draw && frames % 3 === 0) G.render();
    if (G.J) peak = Math.max(peak, G.J.ghosts.length);
  }
  return { result: B.result, time: +B.time.toFixed(3), p: Math.round(B.pBaseHp), e: Math.round(B.eBaseHp), foes: B.foes.length, peak };
}

module.exports = { load, play };

if (require.main === module) {
  const checks = [];
  const ok = (name, pass, detail) => checks.push({ name, pass: !!pass, detail });
  const G = load(path.join(__dirname, 'index.html'));
  ok('ステージが そろっている', G.STAGES.length >= 10, G.STAGES.length);
  let error = null, peak = 0, finished = 0;
  const wins = [];
  for (let s = 0; s < G.STAGES.length; s++) {
    try {
      const r = play(G, s, 100 + s, { draw: true });
      peak = Math.max(peak, r.peak);
      if (r.result) finished++;
      if (r.result === 'win') wins.push(s + 1);
    } catch (e) { error = 'stage ' + (s + 1) + ': ' + e.stack.split('\n').slice(0, 3).join(' | '); break; }
  }
  ok('ぜんステージが れいがいなく うごく（描画ふくむ）', !error, error);
  ok('1めんは ボットでも かてる', wins.includes(1), 'かち ' + wins.join(','));
  ok('けっちゃくが つく ステージが ある', finished > 0, finished);
  ok('演出の 数が ふえすぎない', peak <= 30, peak);
  ok('ゲームセンターへの ボタンが ある', fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8').includes('<!-- HOME_BUTTON -->'));
  for (const c of checks) console.log((c.pass ? 'PASS ' : 'FAIL ') + c.name + (c.detail == null ? '' : '  (' + c.detail + ')'));
  process.exit(checks.every(c => c.pass) ? 0 : 1);
}
