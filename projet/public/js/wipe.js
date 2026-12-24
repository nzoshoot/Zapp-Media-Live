// Volet Zapp Media Live (REPLAY / RALENTI). L'habillage du direct est aussi posé dans la scène replay : une seule page,
// toujours affichée, donc jamais effacée par OBS au changement de scène (OBS détruit l'image d'une page cachée : écran noir).
(function () {
  const LOGO = 'M634.5 0.0 L36.6 0.0 L109.9 88.0 L446.7 88.0 L327.5 230.9 L390.0 293.4 Z M187.9 536.0 L274.3 432.3 L211.8 369.8 L-0.0 624.0 L466.0 624.0 L378.0 536.0 Z M785.5 714.0 L785.5 182.0 L499.6 468.0 L213.6 182.0 L213.6 306.5 L499.6 592.5 L697.5 394.5 L697.5 714.0 Z';
  const css = document.createElement('style');
  css.textContent = `
  /* Trois bandes à 45° (les diagonales du logo) balaient l'écran du bas-gauche vers le haut-droit. La dernière porte
     déjà la page avec le logo : l'écran n'est jamais vide. Couvre en 1,9 s (COVER_MS dans playback.js).
     2200 px = juste la distance pour traverser un écran 1920 × 1080 en diagonale : tout le mouvement se voit. */
  .wipe { position: absolute; inset: 0; overflow: hidden; pointer-events: none; z-index: 50; font-family: 'Barlow Condensed', sans-serif; }
  .wipe .band { position: absolute; left: 50%; top: 50%; width: 2400px; height: 2200px; margin: -1100px 0 0 -1200px; overflow: hidden; transform: rotate(45deg) translateY(2200px); will-change: transform; }
  .wipe .b1 { background: #2E7BFF; } .wipe .b2 { background: #FFD43B; } .wipe .b3 { background: #0F2654; }
  .wipe .back { position: absolute; inset: 0; transform: translateY(-2200px); will-change: transform; } /* annule le mouvement de la bande : la page, elle, ne bouge pas */
  .wipe .wcontent { position: absolute; left: 50%; top: 50%; width: 1920px; height: 1080px; margin: -540px 0 0 -960px; transform: rotate(-45deg); background: #081226 url(/marque/fond-16x9.svg) center / cover no-repeat; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 30px; }
  .wipe .wcontent svg { width: 340px; height: auto; fill: #2E7BFF; }
  .wipe .t { font-weight: 800; font-size: 150px; letter-spacing: 26px; line-height: 1; padding-left: 26px; color: #F4F7FF; }
  .wipe .u { width: 520px; height: 14px; background: rgba(244,247,255,.16); clip-path: polygon(12px 0, 100% 0, calc(100% - 12px) 100%, 0 100%); }
  .wipe .u i { display: block; height: 100%; width: 0; background: #FFD43B; }
  .wipe.cover .band, .wipe.reveal .band, .wipe.cover .back, .wipe.reveal .back { transition: transform 1.4s cubic-bezier(.4,.1,.4,1); }
  .wipe.cover .band { transform: rotate(45deg) translateY(0); } .wipe.cover .back, .wipe.now.cover .back { transform: none; }
  .wipe.cover .b2 { transition-delay: .25s; } .wipe.cover .b3, .wipe.cover .back { transition-delay: .5s; }
  .wipe.reveal .band { transform: rotate(45deg) translateY(-2200px); } .wipe.reveal .back { transform: translateY(2200px); }
  .wipe.reveal .b2 { transition-delay: .25s; } .wipe.reveal .b1 { transition-delay: .5s; }
  .wipe .t.long { font-size: 128px; letter-spacing: 16px; padding-left: 16px; }
  .wipe.cut { z-index: 1; } .wipe.cut .wcontent svg { width: 420px; }
  .wipe.cut.cover .band, .wipe.cut.reveal .band, .wipe.cut.cover .back, .wipe.cut.reveal .back { transition-duration: .42s; }
  .wipe.cut.cover .b2, .wipe.cut.reveal .b2 { transition-delay: .06s; } .wipe.cut.cover .b3, .wipe.cut.cover .back, .wipe.cut.reveal .b1 { transition-delay: .12s; }
  .wipe.now, .wipe.now * { transition: none !important; }`;
  document.head.append(css);

  function volet(cls, covered, plus) {
    const w = document.createElement('div'); let on = !!covered;
    w.innerHTML = `<div class="band b1"></div><div class="band b2"></div><div class="band b3"><div class="back"><div class="wcontent"><svg viewBox="0 0 786 714"><path d="${LOGO}"/></svg>${plus}</div></div></div>`;
    w.className = cls + (on ? ' cover now' : ''); document.body.append(w);
    return {
      w, get on() { return on; },
      set(v, animate) {
        if (v === on) return; on = v;
        if (!v) { w.className = cls + ' reveal'; return; }
        if (!animate) { w.className = cls + ' cover now'; return; }
        w.className = cls + ' now'; void w.offsetWidth; // repart toujours du bas-gauche, hors écran
        w.className = cls + ' cover';
      },
    };
  }

  window.zappWipe = function (covered) {
    const v = volet('wipe', covered, '<div class="t">REPLAY</div><div class="u"><i></i></div>'), t = v.w.querySelector('.t'), line = v.w.querySelector('.u i');
    let pb = null;
    // la ligne jaune avance avec l'heure de l'appli : identique dans les deux scènes OBS
    (function tick() {
      if (v.on && pb) line.style.width = `${Math.max(0, Math.min(1, pb.wipeMs ? (TABLO.now() - pb.wipeAt) / pb.wipeMs : 0)) * 100}%`;
      requestAnimationFrame(tick);
    })();
    return {
      text(p) { if (p.kind !== 'replay') return; pb = p; t.textContent = p.best ? 'LES TEMPS FORTS' : p.slow ? 'RALENTI' : 'REPLAY'; t.classList.toggle('long', !!p.best); }, // lecture finie : la page garde son texte en se retirant
      set: v.set,
    };
  };
  // Entre deux temps forts : les mêmes bandes en un éclair, juste le logo, sous le badge et le bandeau. Couvre en 0,54 s (CUT_MS dans playback.js).
  window.zappCut = () => volet('wipe cut', false, '');
})();
