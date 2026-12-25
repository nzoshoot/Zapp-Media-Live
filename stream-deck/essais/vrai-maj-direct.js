'use strict';
// Essai des mises à jour avec un vrai match : jamais pendant un direct, un enregistrement, un chrono ou un appui. Et quand les boutons changent de version, rien ne clignote.
const fs = require('fs'), os = require('os'), path = require('path'), { EXT } = require('./scene'), { site, ajoute, VRAIE } = require('./site');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-boutons-')), ext = path.join(dir, 'com.zappmedia.live.sdPlugin'), BASE = Number(process.env.BASE) || 9413, w = site(BASE + 17);
fs.cpSync(EXT, ext, { recursive: true }); process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
require('./outils').essai('vmaj', BASE, { ext, attendus: [/relancée : elle s’est arrêtée/], env: { ZAPP_MAJ_URL: w.url, ZAPP_MAJ_ESSAI: '1' } }, async ({ D, E, dit, voit, garde, dodo, attends }) => {
  const etat = async () => { const k = D.recu.length; D.envoie({ event: 'sendToPlugin', action: 'com.zappmedia.live.regie', context: 'c0', payload: {} }); for (let i = 0; i < 80; i++) { const r = D.recu.slice(k).find((m) => m.event === 'sendToPropertyInspector'); if (r) return r.payload; await dodo(15); } return {}; };
  const prepare = () => D.recu.filter((m) => m.event === 'getGlobalSettings').length, version = async (v) => (await etat()).version === v; // une demande de plus à chaque version qui se prépare
  const attend = async (quoi, v = VRAIE, ms = 1800) => { const n = prepare(); await dodo(ms); const e = await etat(); dit(e.version === v && e.maj === 'prête' && prepare() === n, quoi, JSON.stringify(e)); };
  const points = () => E().match.home.score, bas = () => D.touches.slice(24), pareil = (a, b) => a.every((x, i) => x.equals(b[i]));

  await D.poste('liveStart', { record: false }); await voit('en direct', () => E().direct.stream && E().bilanLive && !E().direct.busy, 9000); w.publie('9.1.0');
  await voit('une nouvelle version arrive pendant le direct', async () => (await etat()).maj === 'prête', 6000); await attend('elle attend');
  const x = D.ext; await new Promise((ok) => { x.once('exit', ok); x.kill(); }); D.touches.fill(null); await D.lance(); D.profil(); await voit('logiciel Stream Deck relancé en plein direct : les touches reviennent', async () => D.touches.every(Boolean) && (await etat()).relie, 6000); await voit('la nouvelle version est toujours là', async () => (await etat()).maj === 'prête'); await attend('et elle attend toujours');
  await D.fermeAppli(); await voit('liaison coupée en plein direct', async () => !(await etat()).relie); await attend('elle attend encore'); const fermes = D.touches.slice(); await D.ouvreAppli(); await voit('liaison revenue', async () => (await etat()).relie, 6000);
  await D.poste('clockStart'); await D.poste('liveStop'); await voit('direct arrêté, chrono lancé', () => !E().direct.stream && !E().bilanLive && !E().direct.busy && E().match.clock.running, 9000); await attend('elle attend la fin du chrono');
  await D.poste('liveStart', { stream: false, record: true }); await D.poste('clockStop'); await voit('chrono arrêté, enregistrement en cours', () => E().direct.record && !E().direct.busy && !E().match.clock.running, 9000); await attend('elle attend la fin de l’enregistrement');
  await D.appuie(28); await dodo(150); await D.poste('liveStop', { what: 'record' }); await voit('plus rien en cours, mais la page des clips est ouverte', () => !E().direct.record && !E().direct.busy, 9000); await attend('elle attend qu’on ait fini');

  let n = prepare(), avant = points(); await D.appuie(24);
  for (const ms of [0, 170]) { // un appui au tout début de la préparation, puis un autre quand la nouvelle version est déjà reliée à l'appli
    const p = prepare(), s = points(); await attends(() => prepare() > p, 6000, 'préparation'); await dodo(ms); await D.appuie(17, 30); await dodo(250); dit(points() === s + 2, `appui pendant la préparation, ${ms} ms : +2, une seule fois`, `${s} → ${points()}`); dit(await version(VRAIE), 'et le changement est remis à plus tard');
  }
  await dodo(60); const image = D.touches.slice(); D.suite = []; await voit('puis elle prend la place', () => version('9.1.0'), 6000); await dodo(900);
  dit(D.suite.length >= 24 && D.suite.every(([i, b]) => i > 23 || b.equals(image[i])), 'aucune touche ne change, ni les scores ni les caméras', D.suite.filter(([i, b]) => i < 24 && !b.equals(image[i])).map(([i]) => i).join()); D.suite = null; dit(points() === avant + 4 && prepare() === n + 3, 'le match non plus', points() + ' ' + (prepare() - n));
  dit(bas().every((b, i) => !b.equals(image[24 + i])), 'la rangée du bas le dit'); await garde('Boutons mis à jour');
  await D.appuie(30); await dodo(300); dit(points() === avant + 4 && pareil(bas(), image.slice(24)), 'le premier appui enlève le message, sans rien faire d’autre', String(points())); await D.appuie(30); await voit('le suivant marche : ANNULER', () => points() === avant + 2); await D.appuie(17); await voit('et +2 aussi', () => points() === avant + 4); await dodo(300); dit(points() === avant + 4, 'une seule fois', String(points()));

  const panne = path.join(dir, 'panne'); w.publie('9.2.0', (l) => ajoute(l, `setInterval(()=>{const f=require('fs'),p=require('path').join(__dirname,'../../../panne');if(f.existsSync(p)){f.unlinkSync(p);process.exit(1)}},50)`)); await voit('une deuxième version', () => version('9.2.0'), 9000); await dodo(300); dit(!bas()[1].equals(image[25]), 'elle le dit aussi'); await D.poste('clockStart'); await voit('le match commence sur le téléphone : le message s’efface tout seul', () => bas()[1].equals(image[25]), 2000);
  await voit('elle a fait ses preuves', () => JSON.parse(fs.readFileSync(path.join(ext, 'maj/etat.json'))).adoptees.includes('9.2.0'), 5000); D.retard = 150; D.suite = []; fs.writeFileSync(panne, '1');
  await voit('panne en plein match : les touches reviennent toutes seules', () => new Set(D.suite.map(([i]) => i)).size === 32, 3000); await dodo(600);
  dit(!D.suite.some(([i, b]) => b.equals(fermes[i])), 'sans afficher un instant que l’appli est fermée', D.suite.filter(([i, b]) => b.equals(fermes[i])).map(([i]) => i).join()); D.suite = null; await D.appuie(17); await voit('et elles marchent', () => points() === avant + 6);

  // un ordinateur qui rame : l'appui est encore en route quand la version suivante est prête
  const adoptee = (v) => () => JSON.parse(fs.readFileSync(path.join(ext, 'maj/etat.json'))).adoptees.includes(v), lent = 'require("worker_threads").parentPort.on=((p,on)=>(n,f)=>on.call(p,n,(m)=>{if(/"keyDown"/.test(m)){const t=Date.now();while(Date.now()-t<1200);}f(m)}))(require("worker_threads").parentPort,require("worker_threads").parentPort.on);';
  await D.poste('clockStop'); w.publie('9.3.0', (l) => { l['moteur.js'] = Buffer.concat([Buffer.from(lent), l['moteur.js']]); }); await voit('une troisième version', () => version('9.3.0'), 9000); await voit('elle aussi a fait ses preuves', adoptee('9.3.0'), 5000);
  const p = prepare(), s = points(); w.publie('9.4.0'); await attends(() => prepare() > p, 9000, 'préparation'); await D.appuie(17); await dodo(2000); dit(points() === s + 2, 'appui sur un ordinateur qui rame, pendant la préparation : rien ne se perd', `${s} → ${points()}`); await voit('la suivante prend la place après', () => version('9.4.0'), 6000); dit(points() === s + 2, 'et l’appui n’est compté qu’une fois', String(points()));
});
