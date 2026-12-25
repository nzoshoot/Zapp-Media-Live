'use strict';
// Sonde : deux appuis qui se suivent sur TEMPS MORT (affiche, puis enlève). À quel délai le second est-il compris ?
const { decor, dodo, attends } = require('./scene');
(async () => {
  const D = await decor({ base: 9293, node: process.env.NODE24 }), E = () => D.E; await D.ouvreAppli(); await D.lance(); D.profil(); await attends(() => D.touches.every(Boolean) && D.images.get('c0').n > 1, 6000, 'images'); await dodo(400);
  // charge comparable à trois essais en même temps
  const { Worker } = require('worker_threads'), W = Array.from({ length: 2 }, () => new Worker('for(;;){}', { eval: true })); W.forEach((w) => w.unref());
  for (const pause of [0, 40, 100]) {
    let rates = 0, renvoie = 0; const N = 40;
    for (let i = 0; i < N; i++) {
      D.appuie(3, 5); for (;;) { if (E().match.overlay.mode === 'full') break; await new Promise((r) => setImmediate(r)); } if (pause) await dodo(pause);
      D.appuie(3, 5); try { await attends(() => E().match.overlay.mode === 'bar', 500, 'bar'); } catch (e) { rates++; await D.poste('overlay', { mode: 'bar' }); await attends(() => E().match.overlay.mode === 'bar', 2000, 'remise'); renvoie++; } await dodo(60);
    }
    console.log(`second appui ${pause} ms après l’affichage : ${N - rates}/${N} compris`);
  }
  process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
