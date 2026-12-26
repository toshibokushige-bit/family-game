// 検証ゲート: index.html の ゲームを ヘッドレスで 自動プレイする
'use strict';
const fs = require('fs');
const path = require('path');

const html = fs.readFileSync(path.join(__dirname, (require.main === module && process.argv[2]) || 'index.html'), 'utf8');
const code = html.match(/<script>([\s\S]*?)<\/script>/)[1];

const ctx2d = new Proxy({}, { get: (t, k) => k in t ? t[k] : () => {}, set: (t, k, v) => { t[k] = v; return true; } });
const canvas = { getContext: () => ctx2d, addEventListener() {}, style: {}, getBoundingClientRect: () => ({ left: 0, top: 0, width: 540, height: 960 }) };
const NAMES = 'newState,step,choose,makeCards,applyItem,draw,drawChoice,updateJuice,resetJuice,J,drawTitle,drawSelect,drawResult,'
  + 'newProgress,validProgress,STAGES,FAMILY_IDS,ITEMS,TIER,WEAPON,ENEMY,cellValue,isTrap,makeCell,moveShot,bossAttack,spawnBoss,'
  + 'updateShots,updateAllies,ally,hurtBoss,BL,BR,PY,MAX_ALLY';
// vm より new Function の ほうが ずっと はやい
const G = new Function('document', 'window', 'Image', 'requestAnimationFrame',
  code + `\n;return {${NAMES},HGSave:globalThis.HGSave};`)(
  { getElementById: () => canvas },
  { addEventListener() {}, innerWidth: 540, innerHeight: 960 },
  class { constructor() { this.width = 10; this.height = 10; } },
  () => {});
const { BL, BR, PY } = G;

/* ---- ボット ---- */
// 板の ねうち（ぶんしん何人ぶんか の 目安）
function value(S, c, v) {
  const clones = S.clones;
  if (c.k === 'x') return Math.max(1, clones) * (v - 1);
  if (c.k === '+') return Math.max(v, -clones);
  if (c.k === 'heal') return v > 0 && S.hp < 3 ? 60 : 0;
  return (clones + 25) * v / (c.k === 'pow' ? 100 : 130);
}
// カードの ねうち
function cardValue(S, it) {
  if (it.type === 'ally') { const a = G.ally(S, it.ally); return (a ? 62 : 92) + (it.ally === 'yushi' ? 8 : it.ally === 'taichi' ? 4 : 0); }
  if (it.type === 'weapon') {
    const base = { shuriken: 50, big: 58, bow: 62, spear: 66, kusari: 68, bomb: 70 }[it.weapon];
    return base + (S.weapons[it.weapon] ? -4 : 14) + (it.lv - 1) * 16;
  }
  if (it.type === 'mul') return 20 + Math.min(70, S.clones);
  if (it.type === 'clones') return it.n * 2.2;
  if (it.type === 'pow') return it.n * 1.1 + 10;
  if (it.type === 'rate') return it.n * 1.5 + 8;
  if (it.type === 'heart') return S.hp < 2 ? 100 : 45;
  return { ult: 25, guard: 40, crit: 60, pierce: 50, blast: (S.weapons.bomb || G.ally(S, 'taichi')) ? 55 : 15 }[it.type];
}

// x に むかったら ボスの 弾に 何回 当たりそうか
function dangerMap(S, shots) {
  const paths = shots.filter(s => s.y > 380).map(s => {
    const c = Object.assign({}, s), pts = [];
    for (let i = 1; i <= 12; i++) { G.moveShot(c, 0.07); if (Math.abs(c.y - (PY - 44)) < c.r + 30) pts.push([i * 0.07, c.x, c.r]); }
    return pts;
  }).filter(p => p.length);
  return x => {
    let n = 0;
    for (const pts of paths) {
      for (const [t, sx, r] of pts) {
        const px = S.px + Math.max(-520 * t, Math.min(520 * t, x - S.px));
        if (Math.abs(sx - px) < r + 17) { n++; break; }
      }
    }
    return n;
  };
}

/* opt: badGate 悪い板を えらぶ / noCrate 宝を 取らない / noAlly 家族を えらばない / randomCard カードを てきとうに
        normal ふつうの 人（少し おくれる・ときどき まちがえる） / clumsy のんびりした 子ども */
function makeBot(opt = {}) {
  let cache = null, next = 0, seen = null, coin = false, held = null, pick = 0, choices = 0;
  const lag = opt.clumsy ? 0.45 : opt.normal ? 0.22 : 0.05;   // 反応の おくれ
  const miss = opt.clumsy ? 3 : opt.normal ? 1 : 0;           // 板を まちがえる 割合（10回中）
  const bot = S => {
    if (S.t < next && cache) return cache;
    next = S.t + lag;
    let target = S.px;
    const threats = S.enemies.filter(e => e.y > 520 && e.y < PY).sort((a, b) => b.y - a.y);
    const gate = S.gates.slice().sort((a, b) => b.y - a.y)[0];
    const crate = opt.noCrate ? null : S.crates.filter(c => c.y > 0).sort((a, b) => b.y - a.y)[0];
    let gateX = null;
    if (gate) {
      const n = gate.cells.length, w = (BR - BL) / n;
      const worth = gate.cells.map(c => value(S, c, G.isTrap(c) ? G.cellValue(c) : c.to));
      // 一度 えらんだ 板は、はっきり 得に ならない かぎり 変えない
      let bestI = 0; worth.forEach((v, i) => { if (v > worth[bestI]) bestI = i; });
      if (held !== gate) { held = gate; pick = bestI; }
      else if (worth[bestI] > worth[pick] * 1.25 + 4) pick = bestI;
      let i = pick;
      if (opt.badGate) worth.forEach((v, k) => { if (v < worth[i]) i = k; });
      if (miss) {
        if (seen !== gate) { seen = gate; coin = ((S.seed >>> 7) % 10) < miss; }
        if (coin) i = (i + 1) % n;
      }
      gateX = BL + w * (i + 0.5);
      // ▼の板は 撃つと へるので、となりで まってから すべりこむ
      if (G.isTrap(gate.cells[i]) && gate.y < PY - 200 && !opt.clumsy) {
        const j = gate.cells.findIndex((c, k) => k !== i && !G.isTrap(c));
        gateX = BL + w * ((j >= 0 ? j : i) + 0.5);
      }
    }
    if (threats.length) target = threats[0].x;
    else if (gate && gate.y > 360) target = gateX;
    else if (crate) target = crate.x;
    else if (gate && gate.y > 40) target = gateX;
    else if (S.boss) target = S.boss.x;
    else if (S.enemies.length) target = S.enemies.slice().sort((a, b) => b.y - a.y)[0].x;
    if (gate && gate.y > PY - 170) target = gateX;
    if (opt.noCrate) for (const c of S.crates) if (c.y > 620 && Math.abs(c.x - target) < 140) target = c.x < 270 ? 380 : 160;
    if (S.shots.length) {
      const danger = dangerMap(S, opt.clumsy ? S.shots.filter(s => s.y > 600) : S.shots);
      let best = null, score = Infinity;
      for (let x = BL + 24; x <= BR - 24; x += 14) {
        const s = danger(x) * 10000 + Math.abs(x - target) + Math.abs(x - S.px) * 0.1;
        if (s < score) { score = s; best = x; }
      }
      if (danger(target) > 0) target = best;
    }
    cache = { target, dir: 0 };
    return cache;
  };
  // カードを えらぶ
  bot.pick = S => {
    const cards = S.cards.map((it, i) => ({ it, i, v: cardValue(S, it) }));
    let pool = cards;
    if (opt.noAlly) { const p = cards.filter(c => c.it.type !== 'ally'); if (p.length) pool = p; }
    const r = ((S.seed >>> 9) + (choices++) * 7) % 10;
    const loose = opt.clumsy ? 8 : opt.normal ? 4 : 0;       // てきとうに えらぶ 割合
    if (opt.randomCard || r < loose) return pool[((S.seed >>> 3) + choices) % pool.length].i;
    return pool.slice().sort((a, b) => b.v - a.v)[0].i;
  };
  return bot;
}
const stillBot = () => { const b = () => ({ target: null, dir: 0 }); b.pick = () => 0; return b; };

function play(seed, stage, bot, onStep) {
  const S = G.newState(seed, { stage });
  const dt = 1 / 60;
  let peak = 0, guard = 0;
  while ((S.mode === 'play' || S.mode === 'choose') && S.t < 300 && guard++ < 30000) {
    if (S.mode === 'choose') { if (onStep) onStep(S); G.choose(S, bot.pick(S)); }
    else G.step(S, dt, bot(S));
    peak = Math.max(peak, S.clones);
    S.events.length = 0;
    if (onStep) onStep(S);
  }
  return {
    mode: S.mode, t: S.t, clones: S.clones, peak, candy: S.candy, hp: S.hp, reason: S.reason, stars: S.stars,
    allies: S.allies.map(a => a.id), weapons: Object.keys(S.weapons).length, chests: S.chests, boss: S.boss ? S.boss.hp / S.boss.max : 1,
  };
}

const SEEDS = Array.from({ length: 30 }, (_, i) => i * 7919 + 13);
const avg = a => a.length ? (a.reduce((x, y) => x + y, 0) / a.length) : 0;
function run(label, stage, botOpt, seeds = SEEDS, quiet) {
  const rs = seeds.map(s => play(s, stage, botOpt ? makeBot(botOpt) : stillBot()));
  const wins = rs.filter(r => r.mode === 'win');
  const out = {
    rate: wins.length / rs.length, time: avg(wins.map(r => r.t)), peak: avg(rs.map(r => r.peak)), stars: avg(wins.map(r => r.stars)),
    left: avg(rs.filter(r => r.mode !== 'win' && r.boss < 1).map(r => r.boss)), chests: avg(rs.map(r => r.chests)),
    weapons: avg(rs.map(r => r.weapons)), allies: avg(rs.map(r => r.allies.length)),
  };
  const why = {};
  for (const r of rs) if (r.mode !== 'win') { const k = r.reason.slice(0, 4); why[k] = (why[k] || 0) + 1; }
  if (!quiet) console.log(`${stage}めん ${label.padEnd(9, '　')} かち ${String(wins.length).padStart(2)}/${rs.length}  ${out.time.toFixed(0).padStart(3)}s  `
    + `分身${out.peak.toFixed(0).padStart(3)} 宝${out.chests.toFixed(1)} 武器${out.weapons.toFixed(1)} 仲間${out.allies.toFixed(1)} ★${out.stars.toFixed(1)} 残${(out.left * 100).toFixed(0)}%  ${JSON.stringify(why)}`);
  return out;
}

if (require.main !== module) { module.exports = { G, play, makeBot, stillBot, run, SEEDS }; return; }

const checks = [];
const check = (name, pass) => checks.push([name, !!pass]);

// MAXの 板は 弾が 通るので、よけても たからばこが ひらく。台本から 消して 測る
function noChest(stage, fn) {
  const def = G.STAGES[stage - 1], script = def.script;
  def.script = script.filter(r => r[1] !== 'chest');
  const out = fn();
  def.script = script;
  return out;
}

const res = G.STAGES.map((_, i) => {
  const stage = i + 1;
  return {
    good: run('じょうず', stage, {}),
    normal: run('ふつう', stage, { normal: true }),
    clumsy: run('のんびり', stage, { clumsy: true }),
    still: run('うごかない', stage, null),
    bad: run('わるい板', stage, { normal: true, badGate: true }),
    noAlly: run('家族なし', stage, { noAlly: true }),
    noCrate: noChest(stage, () => run('宝なし', stage, { noCrate: true })),
  };
});

// ねらい: むずかしめ。板と カードを うまく えらべば 勝てる
res.forEach((r, i) => {
  const n = i + 1;
  check(`${n}めん: うまく えらべば 勝てる (じょうず ${n === 1 ? 80 : 55}%以上)`, r.good.rate >= (n === 1 ? 0.8 : 0.55));
  check(`${n}めん: ふつうに あそぶと かんたんには 勝てない (${n === 1 ? '40〜85' : '15〜65'}%)`, r.normal.rate >= (n === 1 ? 0.4 : 0.15) && r.normal.rate <= (n === 1 ? 0.85 : 0.65));
  check(`${n}めん: 悪い板ばかりだと ほぼ 勝てない (20%以下)`, r.bad.rate <= 0.2);
  check(`${n}めん: うごかないと 勝てない`, r.still.rate === 0);
  check(`${n}めん: たからばこを 取らないと ほぼ 勝てない (20%以下)`, r.noCrate.rate <= 0.2);
  if (n >= 2) check(`${n}めん: 家族を 使わないと ボス攻略が むずかしい`, r.noAlly.rate <= r.good.rate - 0.15);
  check(`${n}めん: クリアは 55〜160びょう`, r.good.time >= 55 && r.good.time <= 160);
});
check('5めんは 1めんより むずかしい', res[4].good.rate < res[0].good.rate && res[4].normal.rate < res[0].normal.rate);

/* ---- しくみの テスト ---- */
const boss = (stage, y = 300) => { const S = G.newState(3, { stage }); G.spawnBoss(S); S.boss.y = y; S.boss.landed = true; return S; };
const addAlly = (S, id) => G.applyItem(S, G.ITEMS.find(it => it.ally === id));

check('はじめの ハートは 2つ', G.newState(1).hp === 2);
check('はじめの ぶきは 手裏剣だけ', JSON.stringify(G.newState(1).weapons) === '{"shuriken":1}');
check('たからばこの 中身は 30こで かぶりが ない', G.ITEMS.length === 30 && new Set(G.ITEMS.map(i => i.id)).size === 30);
check('ぶきは 6しゅるい', Object.keys(G.WEAPON).length === 6);

{ // カード: 3まい・かぶりなし・レアほど 出にくい
  const count = [0, 0, 0, 0], per = [0, 0, 0, 0];
  for (const it of G.ITEMS) per[it.tier]++;
  let ok = true;
  for (let i = 1; i <= 3000; i++) {
    const S = G.newState(i * 977);
    const cards = G.makeCards(S);
    ok = ok && cards.length === 3 && new Set(cards.map(c => c.id)).size === 3;
    for (const c of cards) count[c.tier]++;
  }
  const each = count.map((c, t) => c / per[t]);
  console.log('レア度ごとの 出やすさ（1こ あたり）', each.map(v => v.toFixed(0)).join(' / '));
  check('カードは いつも ちがう 3まい', ok);
  check('効果の 高いもの ほど 出にくい', each[0] > each[1] && each[1] > each[2] && each[2] > each[3]);
}
{ // 同じ ぶきは レベルアップ、ちがう ぶきは 同時に 持てる
  const S = G.newState(5);
  for (const id of ['w_bow1', 'w_bow1', 'w_spr1', 'w_bom1', 'w_kus1', 'w_big1']) G.applyItem(S, G.ITEMS.find(i => i.id === id));
  check('同じ ぶきは レベルアップ', S.weapons.bow === 2);
  check('ぶきは ふえて 同時に 持てる', Object.keys(S.weapons).length === 6);
  const seen = new Set();
  for (let i = 0; i < 180; i++) { G.step(S, 1 / 60, { target: null, dir: 0 }); for (const b of S.bullets) seen.add(b.w); }
  check('持っている ぶきが ぜんぶ 出る', seen.size === 6);
}
{ // 家族は 2人まで
  const S = G.newState(7);
  addAlly(S, 'taichi'); addAlly(S, 'nozomi');
  let extra = false;
  for (let i = 1; i <= 400; i++) { S.seed = i * 31; extra = extra || G.makeCards(S).some(c => c.type === 'ally' && c.ally !== 'taichi' && c.ally !== 'nozomi'); }
  check('仲間は 2人まで', !extra && S.allies.length === G.MAX_ALLY);
}
{ // それぞれの 家族の はたらき
  const tick = (S, sec) => { for (let i = 0; i < sec * 60; i++) { S.t += 1 / 60; G.updateAllies(S, 1 / 60); } };
  let S = boss(2); addAlly(S, 'taichi');
  const hp0 = S.boss.hp, x0 = S.allies[0].x;
  let placed = false, cleared = false, far = 0;
  for (let i = 0; i < 600; i++) {
    S.t += 1 / 60;
    for (const b of S.bombs) if (b.fuse < 0.02) S.shots.push({ x: b.x, y: b.y, r: 14, vx: 0, vy: 0, t: 0 });
    const had = S.shots.length;
    G.updateAllies(S, 1 / 60);
    placed = placed || S.bombs.length > 0;
    cleared = cleared || (had > 0 && S.shots.length === 0);
    far = Math.max(far, Math.abs(S.allies[0].x - x0));
  }
  check('たいち: うごきながら ばくだんを おき、爆発は ボスと 弾にも きく', placed && cleared && far > 60 && S.boss.hp < hp0);
  S = boss(2); addAlly(S, 'nozomi'); tick(S, 3);
  check('のぞみ: ときどき ゆっくりに する', S.slowT > 0);
  S = boss(2, 480); addAlly(S, 'erika'); tick(S, 1);
  const pushed = S.boss.y; S.boss.y = 500; tick(S, 1);
  check('えりか: ボスを 1回だけ 押しもどす', pushed < 260 && S.boss.y === 500);
  S = boss(2); addAlly(S, 'yushi');
  S.enemies.push({ type: 'mouse', x: 200, y: 300, hp: 5, max: 5 }, { type: 'mouse', x: 400, y: 600, hp: 5, max: 5 });
  S.shots.push({ x: 100, y: 300, r: 14 });
  const h = S.boss.hp; tick(S, 3);
  check('ゆうし: 画面ぜんぶを 攻撃', S.enemies.every(e => e.hp <= 0) && !S.shots.length && S.boss.hp < h);
}
{ // バリア: けんとの 弾は ほとんど きかず、家族の こうげきで われる
  const S = boss(2), B = S.boss;
  B.bar = 4;
  const h0 = B.hp; G.hurtBoss(S, 100); const cut = h0 - B.hp;
  addAlly(S, 'yushi'); S.allies[0].cd = 0; G.updateAllies(S, 1 / 60);
  check('ボスの バリアは けんとの 弾を ふせぎ、家族の こうげきで われる', cut < 30 && B.bar === 0 && B.weak > 0);
}
{ // ボスの こうげきは 面ごとに ちがう
  const sig = G.STAGES.map((_, i) => {
    const S = boss(i + 1), kinds = new Set();
    for (let t = 0; t < 4; t++) G.bossAttack(S, S.boss);
    S.t = 10; G.updateShots(S, 1 / 60);
    for (const s of S.shots) kinds.add(s.curve ? 'curve' : s.bounce ? 'bounce' : s.vx ? 'aim' : 'wave');
    return [...kinds].sort().join('+');
  });
  console.log('ボスの こうげき', sig.join(' | '));
  check('ボスの こうげきは 面ごとに ちがう', new Set(sig).size === 5 && sig[4].split('+').length >= 3);
  check('面ごとに ボスの 絵が ちがう', new Set(G.STAGES.map(s => s.boss.sprite)).size === 5);
}
{ // ▼の板は 撃つと へる、ふつうの板は ふえる
  const up = G.makeCell(['+', 4, 30]), down = G.makeCell(['+', 40, -20]);
  const S = G.newState(9);
  S.gates.push({ y: 300, cells: [up, down] });
  for (let i = 0; i < 90; i++) { up.hitT = down.hitT = 0.3; G.step(S, 1 / 60, { target: null, dir: 0 }); }
  const mid = [G.cellValue(up), G.cellValue(down)];
  check('板は ゆっくり 上がり、▼の板は へっていく', mid[0] > 4 && mid[0] < 30 && mid[1] < 40 && mid[1] > -20);
  check('ステージの 板は 2めんから 3〜4たく', G.STAGES.slice(1).every(s => s.script.filter(r => r[1] === 'gate').every(r => r[2].length >= 3))
    && G.STAGES.slice(3).some(s => s.script.some(r => r[1] === 'gate' && r[2].length === 4)));
}

{ // MAXの 板は 弾が つきぬける。まだの板と、へりきった ▼の板は 止める
  const passes = (spec, full) => {
    const S = G.newState(11), a = G.makeCell(spec);
    if (full) a.step = a.total;
    S.gates.push({ y: 500, cells: [a] });
    S.enemies.push({ type: 'turtle', x: 270, y: 300, x0: 270, hp: 999, max: 999, phase: 0, dir: 1, age: 0, state: 0 });
    for (let i = 0; i < 60; i++) { a.hitT = 0; G.step(S, 1 / 60, { target: 270, dir: 0 }); }
    return S.enemies[0].hp < 999;
  };
  check('MAXの 板は 弾が つきぬける', passes(['+', 4, 30], true));
  check('MAXに なる前の 板と、へりきった▼の板は 弾を 止める', !passes(['+', 4, 30], false) && !passes(['+', 40, -20], true));
}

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
    for (const seed of [5, 13, 7932]) {
      let n = 0, fresh = true;
      play(seed, stage, makeBot(), S => {
        if (fresh) { G.resetJuice(S); fresh = false; }
        G.updateJuice(S, 1 / 60);
        peakFx = Math.max(peakFx, G.J.parts.length + G.J.nums.length + G.J.ghosts.length + G.J.orbs.length);
        if (n++ % 20 === 0 || S.mode !== 'play') {
          G.draw(S, S.t);
          if (S.mode === 'choose') G.drawChoice(S, 0, false);
          else if (S.mode !== 'play') G.drawResult(S);
        }
        if (S.mode === 'win') { winSeen = true; for (let i = 0; i < 150; i++) G.updateJuice(S, 1 / 60); G.draw(S, S.t); slowDone = slowDone && G.J.winT >= 1.8; }
      });
    }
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
