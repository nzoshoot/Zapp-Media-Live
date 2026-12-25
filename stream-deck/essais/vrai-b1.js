'use strict';
// Essai B1 : les pages ÉCRANS, INTERVIEW et PUBS.
require('./outils').essai('vb1', 9013, {}, async ({ D, E, voit, dit, garde, dodo }) => {
  const plein = (l) => E().match.overlay.mode === 'full' && E().match.overlay.label === l;
  await D.appuie(25); await dodo(200);
  for (const [i, l] of ['AVANT-MATCH', 'TEMPS MORT', 'MI-TEMPS', 'PAUSE', 'PROLONGATION', 'FIN DU MATCH'].entries()) { await D.appuie(i); await voit(l + ' affiché', () => plein(l)); }
  await garde('Fin du match à l’antenne'); await D.appuie(5); await voit('FIN DU MATCH enlevé', () => E().match.overlay.mode === 'bar');
  await D.appuie(7); await voit('score masqué', () => E().match.overlay.mode === 'hidden'); await garde('Score masqué'); await D.appuie(7); await voit('score remis', () => E().match.overlay.mode === 'bar');
  await D.appuie(12); await dodo(200); dit(!E().match.pause, 'REPRISE 12 MIN sans MI-TEMPS : rien ne part'); await garde('Explication', 150);
  await D.appuie(2); await voit('mi-temps', () => plein('MI-TEMPS')); await D.appuie(12); await voit('reprise dans 12 min', () => E().match.pause && Math.abs(E().match.pause.until - Date.now() - 720000) < 3000); await garde('Mi-temps, reprise 12 min');
  await D.appuie(9); await voit('reprise dans 5 min', () => Math.abs(E().match.pause.until - Date.now() - 300000) < 3000); await D.appuie(15); await voit('sans reprise', () => E().match.pause && !E().match.pause.until); await garde('Mi-temps sans reprise');
  dit((E().best || {}).n > 0, 'des actions à revoir', JSON.stringify(E().best)); await D.appuie(16); await voit('REVOIR LES ACTIONS part', () => E().playback.best); await voit('elles jouent', () => E().playback.phase === 'play', 7000); const i0 = E().playback.best.i; await garde('Les actions repassent');
  await D.appuie(17); await voit('ACTION SUIVANTE', () => E().playback.best && E().playback.best.i > i0, 7000); await D.appuie(16); await voit('STOP', () => !E().playback.kind, 7000); await D.appuie(31); await voit('RETOUR AU JEU', () => E().match.overlay.mode === 'bar');
  // après RETOUR AU JEU on est revenu sur la page DIRECT : la touche 17 ajoute 2 points
  await D.appuie(17); await voit('la page DIRECT est revenue', () => E().match.home.score === 44); await D.appuie(30); await voit('annulé', () => E().match.home.score === 42);
  // INTERVIEW
  await D.appuie(26); await dodo(200); const P = E().people; await D.appuie(1); await voit('nom à l’antenne', () => E().interview && E().interview.name === P[1].name && E().interview.role === P[1].role); await garde('Interview à l’antenne');
  await D.appuie(4); await voit('on change de personne', () => E().interview && E().interview.name === P[4].name); await D.appuie(4); await voit('même touche : nom enlevé', () => !E().interview);
  await D.appuie(0); await voit('première personne', () => E().interview && E().interview.name === P[0].name); await D.appuie(23); await voit('ENLEVER LE NOM', () => !E().interview); dit(E().people.length === P.length && E().people.every((x) => P.some((y) => y.id === x.id)), 'la liste des noms n’a pas bougé');
  await D.appuie(2); await dodo(250); await D.appuie(31); await voit('RETOUR AU JEU enlève aussi le nom', () => !E().interview);
  // PUBS
  await D.appuie(27); await dodo(300); await garde('Pubs'); await D.appuie(1); await voit('le 2e spot part', () => E().playback.kind === 'ad' && E().playback.label === E().ads[1].name); await voit('il joue', () => E().playback.phase === 'play', 7000); await garde('Spot à l’antenne');
  await D.appuie(1); await voit('sa touche l’arrête', () => !E().playback.kind, 7000); await D.appuie(8); await voit('bandeau partenaire 1', () => E().match.banner.sponsorId === 'p1'); await garde('Bandeau à l’antenne'); await D.appuie(9); await voit('bandeau partenaire 2', () => E().match.banner.sponsorId === 'p2'); await D.appuie(9); await voit('enlevé', () => !E().match.banner.sponsorId);
});
