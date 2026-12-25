'use strict';
// Premier contact : 32 images, appli fermée puis ouverte, quelques appuis.
const { decor, dodo, attends } = require('./scene'), { photo } = require('./photo'), V = require('./ou').VUES;
(async () => {
  const D = await decor(), vues = []; const garde = async (n) => { await dodo(350); vues.push([n, D.touches.slice()]); };
  try {
    await D.lance(); D.profil(); await attends(() => D.touches.every(Boolean), 4000, '32 images'); console.log('appli fermée : 32 images,', D.images.get('c0').type, D.touches[0].length, 'octets'); await garde('Appli fermée');
    const t = Date.now(); await D.ouvreAppli(); const n = D.compte; await attends(() => D.compte >= n + 32, 5000, 'pages après ouverture'); console.log('appli ouverte : touches remplies en', Date.now() - t, 'ms'); await dodo(3200); await garde('Direct');
    await D.appuie(16); await attends(() => D.E.match.home.score === 43); console.log('+1 domicile : ok'); await D.appuie(23); await attends(() => D.E.match.away.score === 41); console.log('+3 extérieur : ok'); await garde('Après les points');
    await D.appuie(1); await attends(() => D.E.obs.current === 'Cam 2 — Banc'); console.log('caméra 2 : ok'); await D.appuie(11); await attends(() => D.E.match.clock.running); console.log('chrono lancé : ok'); await dodo(600); await garde('Caméra 2, chrono lancé');
    console.log('journal :', D.journal, 'sortie :', D.sortie);
  } catch (e) { console.log('ECHEC', e.message, D.journal, D.sortie); }
  await photo(vues, V + 'v1.png', { colonnes: 2 }); await D.arrete(); process.exit(0);
})();
