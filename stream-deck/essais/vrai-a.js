'use strict';
// Essai A : la page DIRECT, touche par touche. Chaque appui est vérifié dans l'état de la vraie appli.
const { decor, dodo, attends } = require('./scene'), { photo } = require('./photo'), V = require('./ou').VUES;
let bon = 0, ko = 0; const dit = (ok, n, plus = '') => { ok ? bon++ : ko++; console.log((ok ? '  ok   ' : '  KO   ') + n + (ok ? '' : '  ' + plus)); };
const voit = async (n, f, ms = 4000) => { try { await attends(f, ms, n); dit(true, n); await dodo(50); } catch (e) { dit(false, n, e.message); } };
(async () => {
  const D = await decor({ base: Number(process.env.BASE) || 8973, node: process.env.NODE24 || process.execPath }), vues = [], E = () => D.E, garde = async (n) => { await dodo(300); vues.push([n, D.touches.slice()]); };
  await D.ouvreAppli(); await D.lance(); D.profil(); await attends(() => D.touches.every(Boolean) && D.images.get('c0').n > 1, 6000, 'images'); await dodo(500);
  try {
    for (const [i, s] of [[1, 'Cam 2 — Banc'], [2, 'Cam 3 — Tableau'], [0, 'Plan large']]) { await D.appuie(i); await voit('caméra ' + (i + 1), () => E().obs.current === s && D.obs.st.current === s); }
    for (const [i, l] of [[3, 'TEMPS MORT'], [4, 'MI-TEMPS']]) { await D.appuie(i); await voit(l + ' à l’antenne', () => E().match.overlay.mode === 'full' && E().match.overlay.label === l); if (i === 4) await garde('Mi-temps'); await D.appuie(i); await voit(l + ' enlevé', () => E().match.overlay.mode === 'bar'); }
    const sc = () => [E().match.home.score, E().match.away.score].join('-');
    for (const [i, v] of [[16, '43-38'], [17, '45-38'], [18, '48-38'], [10, '47-38'], [21, '47-39'], [22, '47-41'], [23, '47-44'], [15, '47-43']]) { await D.appuie(i, 30); await voit(`touche ${i} : score ${v}`, () => sc() === v); }
    await D.appuie(30); await voit('ANNULER rend le point', () => sc() === '47-44'); await garde('Annuler');
    for (let k = 0; k < 10; k++) { await D.appuie(16, 12); await dodo(18); } await voit('10 appuis rapides : +10 exactement', () => sc() === '57-44'); await dodo(400); dit(sc() === '57-44', 'pas un point de trop', sc());
    await D.appuie(17, 1700); await dodo(300); dit(sc() === '59-44', 'touche +2 gardée enfoncée : une seule fois', sc());
    const av = JSON.stringify(E().match.home) + sc(); for (const i of [8, 9, 13, 14, 24]) await D.appuie(i); await dodo(300); dit(JSON.stringify(E().match.home) + sc() === av, 'logos, scores et onglet DIRECT : rien ne bouge à l’antenne');
    await D.appuie(11); await voit('chrono lancé', () => E().match.clock.running); await dodo(1300); await garde('Chrono'); await D.appuie(11); await voit('chrono arrêté', () => !E().match.clock.running && E().match.clock.seconds < 267.5 && E().match.clock.seconds > 264);
    await D.appuie(12, 120); await dodo(200); await garde('Appui trop court sur QT2'); dit(E().match.period === 2, 'appui court sur la période : rien ne change');
    D.bas(12); await dodo(420); await garde('Appui long en cours'); await dodo(500); D.haut(12); await voit('appui long : 3e quart-temps', () => E().match.period === 3 && E().match.clock.seconds === 600); await garde('Période suivante');
    await D.appuie(5); await voit('REPLAY part', () => E().playback.kind === 'replay' && !E().playback.slow); await voit('REPLAY joue', () => E().playback.phase === 'play', 7000); await garde('Replay à l’antenne'); await D.appuie(5); await voit('STOP : retour au direct', () => !E().playback.kind && D.obs.st.current === 'Plan large', 6000);
    await D.appuie(6); await voit('RALENTI part', () => E().playback.kind === 'replay' && E().playback.slow); await voit('RALENTI joue', () => E().playback.phase === 'play', 7000); await garde('Ralenti'); await D.appuie(31); await voit('RETOUR AU JEU arrête le ralenti', () => !E().playback.kind, 6000);
    const n = E().clipsTotal; await dodo(800); await D.appuie(7); await dodo(120); await garde('Clip'); await voit('CLIP : un clip de plus', () => E().clipsTotal > n, 9000);
    await D.appuie(19); await voit('bandeau 1 : Boulangerie', () => E().match.banner.sponsorId === 'p1'); await garde('Bandeau'); await D.appuie(19); await voit('bandeau enlevé', () => !E().match.banner.sponsorId);
    await D.appuie(19); await voit('bandeau 2 : Garage', () => E().match.banner.sponsorId === 'p2'); await D.appuie(19); await voit('enlevé', () => !E().match.banner.sponsorId); await D.appuie(19); await voit('et on revient au premier', () => E().match.banner.sponsorId === 'p1'); await D.appuie(19); await dodo(200);
    await D.appuie(20); await voit('pub 1 part', () => E().playback.kind === 'ad' && E().playback.label === 'Garage Dupont'); await voit('pub 1 joue', () => E().playback.phase === 'play', 7000); await garde('Pub à l’antenne'); await D.appuie(20); await voit('pub arrêtée par sa touche', () => !E().playback.kind, 6000);
    await D.appuie(20); await voit('pub 2 part', () => E().playback.label === 'Boulangerie Martin'); await dodo(300); await D.appuie(5); await voit('STOP à la place de REPLAY arrête la pub', () => !E().playback.kind, 6000);
    await D.appuie(3); await voit('temps mort', () => E().match.overlay.mode === 'full'); await D.appuie(31); await voit('RETOUR AU JEU enlève l’écran', () => E().match.overlay.mode === 'bar');
  } catch (e) { ko++; console.log('  KO   arrêt : ' + e.stack); }
  const err = D.journal.concat(D.sortie ? [D.sortie] : []); dit(!err.length, 'aucune erreur dans l’extension', err.join(' | '));
  await photo(vues, V + 'va.png', { colonnes: 3 }); await D.arrete(); console.log(`ESSAI A : ${bon} ok, ${ko} ko`); process.exit(ko ? 1 : 0);
})();
