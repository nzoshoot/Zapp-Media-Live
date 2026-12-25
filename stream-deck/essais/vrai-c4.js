'use strict';
// Essai C4 : lecture du tableau, dossier des clips, résumé, et les boutons seuls qui demandent un appui long.
require('./outils').essai('vc4', 9253, { attendus: [/dossier|explor|xdg|Ça n’a pas marché/i] }, async ({ D, E, voit, dit, garde, dodo }) => {
  await D.appuie(29); await dodo(250); await D.appuie(5); await dodo(200); dit(!E().match.ocrPaused, 'LECTURE DU TABLEAU sans réglage : rien ne part'); await garde('Lecture pas réglée', 150);
  await D.poste('config', { patch: { ocr: { enabled: true } } }); await dodo(400); dit(E().config.ocr.enabled === true, 'lecture activée dans l’appli'); await garde('Lecture active');
  await D.appuie(5); await voit('lecture en pause', () => E().match.ocrPaused === true); await garde('Lecture en pause'); await D.appuie(5); await voit('lecture reprise', () => E().match.ocrPaused === false); await D.poste('config', { patch: { ocr: { enabled: false } } });
  await D.appuie(28); await dodo(600); const n = E().clips.length; await D.appuie(0); await voit('RÉSUMÉ DU MATCH : une vidéo de plus', () => E().clips.length > n, 8000); await garde('Résumé parti', 200); await D.appuie(6); await dodo(500); dit(D.fini === null, 'DOSSIER : pas de plantage'); await D.appuie(24);
  for (const b of ['ralenti', 'direct', 'enregistrer']) D.pose('b-' + b, b); await dodo(400);
  await D.appuie('b-ralenti'); await voit('bouton ralenti', () => E().playback.kind === 'slow' || (E().playback.kind === 'replay' && E().playback.slow) || /ralenti/i.test(E().playback.label || ''), 6000); await voit('ralenti joue', () => E().playback.phase === 'play', 8000); dit(E().playback.kind, 'il joue encore'); await D.appuie(6); await voit('STOP, sur la touche RALENTI', () => !E().playback.kind, 3000);
  await D.appuie('b-direct', 200); await dodo(400); dit(!E().direct.stream, 'bouton direct, appui court : rien'); await D.appuie('b-direct', 1700); await voit('bouton direct, appui long : en direct', () => E().direct.stream && !E().direct.busy, 9000); await dodo(200); await D.appuie('b-direct', 1700); await voit('direct arrêté', () => !E().direct.stream && !E().direct.busy, 9000); await dodo(200);
  await D.appuie('b-enregistrer', 1700); await voit('bouton enregistrer', () => E().direct.record && !E().direct.busy, 9000); await dodo(200); await D.appuie('b-enregistrer', 1700); await voit('enregistrement arrêté', () => !E().direct.record, 9000);
});
