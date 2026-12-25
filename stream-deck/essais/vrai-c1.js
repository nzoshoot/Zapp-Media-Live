'use strict';
// Essai C1 : les pannes. Appli fermée puis rouverte, OBS fermé, refus de l'appli, alertes du direct, Stream Deck fermé.
require('./outils').essai('vc1', 9093, { clips: 0, forts: 0 }, async ({ D, E, voit, dit, garde, dodo, attends }) => {
  // refus de l'appli : le message s'affiche, pas de coche
  await D.appuie(28); await dodo(300); await garde('Aucun clip'); await D.appuie(0); await garde('Refus expliqué', 500); dit(!E().clips.length, 'RÉSUMÉ sans clip : rien n’est fabriqué'); await dodo(300);
  // OBS fermé
  await D.appuie(24); await dodo(200); await D.fermeObs(); await voit('OBS fermé : vu', () => !E().obs.connected, 8000); await garde('OBS fermé'); const s = E().match.home.score; await D.appuie(1); await garde('Explication OBS', 200); await D.appuie(16); await voit('le score marche sans OBS', () => E().match.home.score === s + 1);
  D.ouvreObs(); await voit('OBS rouvert : tout revient', () => E().obs.connected, 15000); await dodo(1200); await D.appuie(1); await voit('caméra 2 après la panne', () => E().obs.current === 'Cam 2 — Banc', 6000); await garde('OBS revenu', 900);
  // l'appli se ferme en plein milieu d'une page
  await D.appuie(29); await dodo(250); await D.fermeAppli(); await dodo(300); await garde('Appli fermée'); const p = E().match.home.score; for (const i of [0, 16, 24, 31]) await D.appuie(i); await dodo(200); dit(D.fini === null && E().match.home.score === p, 'appuis pendant que l’appli est fermée : rien, et pas de plantage');
  const t = Date.now(); await D.ouvreAppli(); await attends(() => D.images.get('c19').t > t, 6000, 'retour'); dit(Date.now() - t < 3000, 'l’appli revient : les touches aussi en moins de 3 s', String(Date.now() - t)); await dodo(300); await garde('Appli revenue, même page'); await D.appuie(19); await voit('la page MATCH est toujours là', () => E().match.period === 4);
  // direct lancé puis connexion coupée et arrêt inattendu
  await D.appuie(0, 1700); await voit('direct lancé', () => E().direct.stream, 9000); D.obs.st.net.reco = true; await voit('alerte : connexion coupée', () => E().direct.alert && E().direct.alert.key === 'coupe', 12000); await garde('Alerte : connexion coupée'); await D.appuie(24); await garde('Alerte expliquée', 400);
  D.obs.st.net.reco = false; await voit('alerte finie', () => !E().direct.alert, 15000); D.obs.stopOutput(true); await voit('arrêt inattendu signalé', () => E().direct.alert && E().direct.alert.key === 'arret', 9000); await garde('Le direct s’est arrêté'); await D.appuie(24); await voit('l’alerte est lue', () => !E().direct.alert);
  // réveil du PC : tout est renvoyé
  await dodo(400); const n = D.compte; D.envoie({ event: 'systemDidWakeUp' }); await attends(() => D.compte >= n + 32, 2000, 'réveil'); dit(true, 'réveil du PC : 32 touches renvoyées');
  for (let i = 0; i < 32; i++) D.envoie({ event: 'willDisappear', action: 'com.zappmedia.live.regie', context: 'c' + i, device: 'XL1', payload: {} }); await dodo(300); const m = D.compte; await dodo(1500); dit(D.compte === m, 'autre profil affiché : plus rien n’est envoyé'); D.profil(); await attends(() => D.compte >= m + 32, 2000, 'retour au profil'); dit(true, 'retour au profil : 32 touches');
  D.coupeDeck(); await voit('le logiciel Stream Deck se ferme : l’extension aussi', () => D.fini === 0, 3000);
});
