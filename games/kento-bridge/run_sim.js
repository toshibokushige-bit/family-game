// 検証ゲート: index.html の ゲームを ヘッドレスで 自動プレイする
'use strict';
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, (require.main === module && process.argv[2]) || 'index.html'), 'utf8');
const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];

const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
const canvas = { getContext: () => ctx2d, addEventListener() {}, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 540, height: 960 }) };
// vm より new Function の ほうが ずっと はやい
const G = new Function('document', 'window', 'Image', 'requestAnimationFrame',
  code + '\n;return {newState,step,draw,updateJuice,resetJuice,J,drawTitle,drawSelect,drawResult,newProgress,validProgress,STAGES,FAMILY_IDS,HGSave:globalThis.HGSave};')(
  { getElementById: () => canvas },
  { addEventListener() {}, innerWidth: 540, innerHeight: 960 },
  class { constructor() { this.width = 10; this.height = 10; } },
  () => {});

/* ---- ボット ---- */
// 板の ねうち（ぶんしん何人ぶんか の 目安）
function value(s, clones) {
  if (s.k === 'x') return Math.max(1, clones) * (s.n - 1);
  if (s.k === '+') return s.n;
  return (clones + 1) * s.n / (s.k === 'pow' ? 110 : 140);
}

/* opt: noBoard 板を 撃たない / badGate 悪いほうを えらぶ / noCrate 宝を 取らない
        normal ふつうの 人（少し おくれる・1割 まちがえる） / clumsy のんびりした 子ども */
function makeBot(opt = {}) {
  let cache = null, next = 0, coin = false, seen = null, held = null, pick = true;
  return S => {
    const lag = opt.clumsy ? 0.55 : opt.normal ? 0.25 : 0;   // 反応の おくれ
    const miss = opt.clumsy ? 3 : opt.normal ? 1 : 0;       // 板を まちがえる 割合（10回中）
    if (lag) {
      if (S.t < next && cache) return cache;
      next = S.t + lag;
    }
    let target = S.px;
    const threats = S.enemies.filter(e => e.y > 520).sort((a, b) => b.y - a.y);
    const gate = S.gates.slice().sort((a, b) => b.y - a.y)[0];
    const crate = opt.noCrate ? null : S.crates.filter(c => c.y < 660).sort((a, b) => (b.kind === 'gold') - (a.kind === 'gold'))[0];
    let best = null;
    if (gate) {
      // 一度 えらんだ 板は、はっきり 得に ならない かぎり 変えない（弾を 分けない）
      const lv = value(gate.l, S.clones), rv = value(gate.r, S.clones);
      if (held !== gate) { held = gate; pick = lv >= rv; }
      else if (pick ? rv > lv * 1.3 + 3 : lv > rv * 1.3 + 3) pick = !pick;
      let left = pick;
      if (opt.badGate) left = !left;
      if (miss) {
        if (seen !== gate) { seen = gate; coin = ((S.seed >>> 7) % 10) < miss; }
        if (coin) left = !left;
      }
      best = left ? 160 : 380;
    }
    if (threats.length) target = threats[0].x;
    else if (crate && crate.kind === 'gold') target = crate.x;
    else if (gate && gate.y > 60) target = opt.noBoard ? 540 - best : best;
    else if (crate) target = crate.x;
    else if (S.boss) target = S.boss.x;
    else if (S.enemies.length) target = S.enemies[0].x;
    if (gate && gate.y > (opt.noBoard ? 700 : 620)) target = best;
    if (opt.noCrate) for (const c of S.crates) if (c.y > 620 && Math.abs(c.x - target) < 140) target = c.x < 270 ? 380 : 160;
    for (const w of S.warns) {
      if (Math.abs(target - w.x) < w.w / 2 + 6 && !(opt.clumsy && w.t > 0.8)) {
        target = w.x > 270 ? w.x - w.w / 2 - 20 : w.x + w.w / 2 + 20;
      }
    }
    cache = { target, dir: 0 };
    return cache;
  };
}

function play(seed, stage, bot, opt = {}, onStep) {
  const S = G.newState(seed, { stage, family: opt.family || [], gold: opt.gold });
  const dt = 1 / 60;
  let peak = 0;
  while (S.mode === 'play' && S.t < 300) {
    G.step(S, dt, bot(S));
    peak = Math.max(peak, S.clones);
    S.events.length = 0;
    if (onStep) onStep(S);
  }
  return { mode: S.mode, t: S.t, clones: S.clones, peak, candy: S.candy, reason: S.reason, stars: S.stars, joined: S.joined, boss: S.boss ? S.boss.hp / S.boss.max : 1 };
}

const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 13);
const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length) : 0;
function run(label, stage, botOpt, opt) {
  const rs = SEEDS.map(s => play(s, stage, botOpt ? makeBot(botOpt) : () => ({ target: null, dir: 0 }), opt));
  const wins = rs.filter(r => r.mode === 'win');
  const out = {
    rate: wins.length / rs.length, time: avg(wins.map(r => r.t)), peak: avg(rs.map(r => r.peak)),
    left: avg(rs.filter(r => r.mode !== 'win').map(r => r.boss)), joined: rs.filter(r => r.joined).length / rs.length,
    stars: avg(wins.map(r => r.stars)),
  };
  console.log(`${stage}めん ${label.padEnd(10, '　')} かち ${String(wins.length).padStart(2)}/${rs.length}  じかん ${out.time.toFixed(0).padStart(3)}s  `
    + `さいだい ${out.peak.toFixed(0).padStart(3)}  ★${out.stars.toFixed(1)}  まけ時ボス残 ${(out.left * 100).toFixed(0)}%` + (opt && opt.gold ? `  なかま獲得 ${(out.joined * 100).toFixed(0)}%` : ''));
  return out;
}

if (require.main !== module) { module.exports = { G, play, makeBot, SEEDS }; return; }

const checks = [];
const check = (name, pass) => checks.push([name, !!pass]);

const res = G.STAGES.map((_, i) => {
  const stage = i + 1, gold = stage >= 2;
  return {
    good: run('じょうず', stage, {}, { gold }),
    normal: run('ふつう', stage, { normal: true }, { gold }),
    clumsy: run('のんびり', stage, { clumsy: true }, { gold }),
    still: run('うごかない', stage, null),
    noBoard: run('板を撃たない', stage, { normal: true, noBoard: true }, { gold }),
    bad: run('わるい板', stage, { normal: true, badGate: true }, { gold }),
    full: run('家族そろい', stage, { normal: true }, { family: G.FAMILY_IDS }),
  };
});

// ねらい: 少し むずかしめ。うまく 強化できれば 勝てる
res.forEach((r, i) => {
  const n = i + 1;
  check(`${n}めん: うまく 強化すれば 勝てる (じょうず 80%以上)`, r.good.rate >= 0.8);
  check(`${n}めん: ふつうに あそぶと 勝ったり 負けたり (40〜85%)`, r.normal.rate >= 0.4 && r.normal.rate <= 0.85);
  check(`${n}めん: 悪い板ばかりだと ほぼ 勝てない (30%以下)`, r.bad.rate <= 0.3);
  check(`${n}めん: うごかないと 勝てない`, r.still.rate <= 0.1);
  check(`${n}めん: 板を 撃たないと じょうずより 勝ちにくい`, r.noBoard.rate <= r.good.rate - (n === 1 ? 0.1 : 0.4));
  check(`${n}めん: 家族が そろえば ぐっと らくになる`, r.full.rate >= 0.85 && r.full.rate >= r.normal.rate);
  check(`${n}めん: クリアは 55〜150びょう`, r.good.time >= 55 && r.good.time <= 150);
  if (n >= 2) check(`${n}めん: きんの たからばこは がんばれば 取れる (70%以上)`, r.good.joined >= 0.7);
});
check('5めんは 1めんより むずかしい', res[4].normal.rate < res[0].normal.rate);
check('板を 撃つと ぶんしんが 大きく ふえる (1めんで 60人以上)', res[0].good.peak >= 60);

// あいことばの 往復
let saveOk = false;
try {
  const mem = {};
  const store = G.HGSave.create('kento-bridge', G.validProgress, () => ({ getItem: k => mem[k] || null, setItem: (k, v) => { mem[k] = v; } }));
  const d = { unlocked: 3, stars: [3, 2, 0, 0, 0], family: ['taichi', 'yushi'], gold: false };
  const back = store.decode(store.encode(d));
  store.save(d);
  let rejected = false;
  try { store.encode({ unlocked: 9, stars: [], family: [], gold: true }); } catch (e) { rejected = true; }
  saveOk = JSON.stringify(back) === JSON.stringify(d) && JSON.stringify(store.load()) === JSON.stringify(d) && rejected && G.validProgress(G.newProgress());
} catch (e) { console.log(e.stack); }
check('あいことばと じどうほぞんの 読み書きが こわれていない', saveOk);

let drawError = null, peakFx = 0, winSeen = false, slowDone = true;
try {
  G.drawTitle(1);
  G.drawSelect(G.newProgress(), 0);
  G.drawSelect({ unlocked: 5, stars: [3, 3, 3, 3, 3], family: G.FAMILY_IDS, gold: false }, 4);
  for (let stage = 1; stage <= 5; stage++) {
    let n = 0, fresh = true;
    play(5, stage, makeBot(), { gold: stage >= 2, family: stage === 5 ? ['taichi', 'nozomi', 'erika'] : [] },
      S => {
        if (fresh) { G.resetJuice(S); fresh = false; }
        G.updateJuice(S, 1 / 60);
        peakFx = Math.max(peakFx, G.J.parts.length + G.J.nums.length + G.J.ghosts.length + G.J.orbs.length);
        if (n++ % 20 === 0 || S.mode !== 'play') { G.draw(S, S.t); if (S.mode !== 'play') G.drawResult(S); }
        if (S.mode === 'win') { winSeen = true; for (let i = 0; i < 150; i++) G.updateJuice(S, 1 / 60); G.draw(S, S.t); slowDone = slowDone && G.J.winT >= 1.8; }
      });
  }
  const L = G.newState(2); L.mode = 'lose'; L.reason = 'x'; G.draw(L, 0); G.drawResult(L);
} catch (e) { drawError = e; }
check('びょうがが エラーを ださない', !drawError);
check(`演出の つぶが ふえすぎない (さいだい ${peakFx})`, peakFx > 20 && peakFx <= 420);
check('かったあとの 演出が おわって けっか画面に すすむ', winSeen && slowDone);
check('ゲームセンターへの ボタンが ある', html.includes('<!-- HOME_BUTTON -->'));

let ok = true;
for (const [name, pass] of checks) { console.log((pass ? 'PASS ' : 'FAIL ') + name); if (!pass) ok = false; }
if (drawError) console.log(drawError.stack);
process.exit(ok ? 0 : 1);
