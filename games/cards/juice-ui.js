  // ==== 演出（見た目だけ。ルール・通信・乱数は 変えない） ====
  var cardFx = { anim: null, ghost: null, turn: null, attacks: 0, over: false, mons: [] };
  function juiceRender() {
    if (typeof HGJuice === 'undefined' || !gameState) return;
    var anim = ui.anim;
    if (gameState.acting !== cardFx.turn) { cardFx.turn = gameState.acting; cardFx.attacks = 0; }
    var fresh = anim && anim !== cardFx.anim;
    cardFx.anim = anim;
    cardFx.mons.forEach(function (e) {
      var at = HGJuice.at(e.div);
      if (ui.deadGhost && e.m === ui.deadGhost.mon && cardFx.ghost !== e.m) {   // たおれた どうぶつは 後ろへ ふっとぶ
        cardFx.ghost = e.m;
        HGJuice.burst(at, { n: 26, speed: 380, size: 11 });
        HGJuice.ring(at, '#fff', 110);
        flingCard(e.div, ui.deadGhost.ownerIdx === selfIndex() ? 1 : -1);
      }
      if (!fresh) return;
      if (anim.summonedCard === e.m) {
        var foot = HGJuice.at(e.div, 0.5, 0.95);
        HGJuice.dust(foot, 16, 40);
        HGJuice.ring(at, '#ffe9a8', 80);
        HGJuice.burst(at, { n: 10, shape: 'star', gravity: 100, speed: 220, colors: ['#fff27a', '#fff'] });
      }
      if (anim.hitCard === e.m) {
        HGJuice.burst(at, { n: 14, speed: 300, colors: ['#ffd94d', '#ff8a70', '#fff'] });
        HGJuice.ring(at, '#fff', 70);
        HGJuice.shake($('app'), 5);
      }
    });
    if (fresh && anim.attackerCard) {
      cardFx.attacks += 1;
      if (cardFx.attacks >= 2) HGJuice.word(null, cardFx.attacks + 'れんぞく こうげき!', { size: 30, slot: 'combo', t: 0.9 });
    }
    if (fresh && anim.bodyDmg) {
      var bar = document.querySelector('.player-life.hp-hit');
      var p = HGJuice.at(bar);
      HGJuice.burst(p, { n: 18, speed: 320, colors: ['#ff6b6b', '#ffd94d', '#fff'] });
      HGJuice.shake($('app'), 9, 320);
      HGJuice.flash('#ff3030', 0.22);
    }
    if (gameState.phase === 'gameover' && !cardFx.over) {
      cardFx.over = true;
      HGJuice.flash('#fff', 0.5);
      HGJuice.confetti(80);
      HGJuice.word(null, 'けっちゃく!', { size: 56, t: 1.2 });
    } else if (gameState.phase !== 'gameover') cardFx.over = false;
  }
  function flingCard(div, dir) {
    if (!div.animate || !div.cloneNode || HGJuice.reduced()) return;
    var r = div.getBoundingClientRect(), c = div.cloneNode(true);
    c.style.cssText += ';position:fixed;margin:0;pointer-events:none;z-index:9000;left:' + r.left + 'px;top:' + r.top + 'px;width:' + r.width + 'px;height:' + r.height + 'px';
    c.className = c.className.replace('anim-dead', '');
    c.removeAttribute('id');
    document.body.appendChild(c);
    var a = c.animate([{ transform: 'none', opacity: 1, filter: 'brightness(3)' }, { transform: 'scale(1.12,.88)', opacity: 1, filter: 'brightness(2.4)', offset: 0.22 },
      { transform: 'translate(' + dir * 140 + 'px,' + dir * 180 + 'px) rotate(' + dir * 220 + 'deg) scale(.3)', opacity: 0, filter: 'brightness(1)' }], { duration: 560, easing: 'ease-in', fill: 'forwards' });
    a.onfinish = function () { c.remove(); };
  }
  render = (function (orig) {
    return function () { cardFx.mons = []; var v = orig.apply(this, arguments); juiceRender(); return v; };
  })(render);

