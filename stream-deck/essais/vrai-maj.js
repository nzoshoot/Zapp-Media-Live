'use strict';
// Essai des mises à jour : les boutons passent tout seuls à la version suivante, et rien de ce qui peut mal tourner ne les arrête.
// Les attentes sont raccourcies (ZAPP_MAJ_ESSAI). Ici l'appli est fermée ; avec un vrai match et un direct en cours, voir vrai-maj-direct.js.
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync } = require('child_process'), { fabrique } = require('../publier'), { fauxDeck, dodo, attends, EXT } = require('./scene'), { site, remplace, ajoute, enScene, VRAIE } = require('./site');
const debut = Date.now(), rates = []; let bon = 0; const seul = process.argv[2];
const AUTRE = (l) => { l['moteur.js'] = remplace(l['moteur.js'], '"OUVRE"', '"SALUT"'); }; // une version qu'on reconnaît à l'œil

async function banc(n, nom, corps, plus = {}) {
  if (seul && !nom.includes(seul)) return;
  const D = {}, port = 9600 + n * 4, dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-boutons-')), ext = path.join(dir, 'com.zappmedia.live.sdPlugin'); fs.cpSync(EXT, ext, { recursive: true });
  const w = site(port + 1), wss = fauxDeck(D, { port, ext, node: process.env.NODE24 || process.execPath, env: { ZAPP_PORT: String(port + 2), ZAPP_SANS_RECHERCHE: '1', ZAPP_MAJ_URL: w.url, ZAPP_MAJ_ESSAI: '1', ...plus } });
  const dit = (ok, quoi, detail = '') => { if (ok) bon++; else rates.push(`${nom} : ${quoi}  ${detail}`); };
  const etat = async () => { const k = D.recu.length; D.envoie({ event: 'sendToPlugin', action: 'com.zappmedia.live.regie', context: 'c0', payload: { demande: 'etat' } }); for (let i = 0; i < 60; i++) { const r = D.recu.slice(k).find((m) => m.event === 'sendToPropertyInspector'); if (r) return r.payload; await dodo(20); } return {}; };
  const voit = async (quoi, f, ms = 8000) => { let der; try { await attends(async () => { der = await etat(); return f(der); }, ms, quoi); dit(true, quoi); } catch (e) { dit(false, quoi, JSON.stringify(der) + ' ' + D.sortie.slice(-300) + D.journal.slice(-2).join(' | ')); } };
  const pleines = () => D.touches.every((b) => b && b.length > 200), maj = path.join(ext, 'maj'), la = (v) => fs.existsSync(path.join(maj, v, 'moteur.js')), adoptee = (v) => () => JSON.parse(fs.readFileSync(path.join(maj, 'etat.json'))).adoptees.includes(v);
  const revient = (avant, quoi) => attends(() => D.touches[11].equals(avant), 5000, quoi).then(() => dit(pleines(), quoi), () => dit(false, quoi));
  const ouvre = async () => { D.touches.fill(null); await D.lance(); D.profil(); await attends(pleines, 6000, 'touches dessinées'); };
  const relance = async () => { const x = D.ext; await new Promise((ok) => { x.once('exit', ok); x.kill(); }); await ouvre(); };
  try { await corps({ D, w, ext, maj, la, dit, voit, etat, ouvre, relance, pleines, adoptee, revient }); } catch (e) { rates.push(`${nom} : arrêt ${e.stack} ${D.sortie || ''}`); }
  if (D.ext && D.fini === null) D.ext.kill(); wss.close(); w.ferme(); fs.rmSync(dir, { recursive: true, force: true });
}
const CAS = [
  ['rien en ligne', async ({ D, w, dit, voit, ouvre }) => {
    await ouvre(); await attends(() => w.vu.length >= 2, 4000, 'deux vérifications'); await voit('la version livrée tourne', (e) => e.version === VRAIE);
    dit(!D.journal.length && !D.sortie, 'aucune erreur', D.journal.join(' | ') + D.sortie);
  }],
  ['nouvelle version', async ({ D, w, dit, voit, la, ouvre, relance, pleines, adoptee }) => {
    w.publie('9.1.0', AUTRE); await ouvre(); const pid = D.ext.pid, avant = D.touches[11], cote = D.touches[4]; let trou = false; const garde = setInterval(() => { if (!pleines()) trou = true; }, 5);
    await voit('elle est installée toute seule', (e) => e.version === '9.1.0'); await attends(() => !D.touches[11].equals(avant), 2000, 'nouvelle touche').then(() => dit(true, 'les touches sont celles de la nouvelle version'), (e) => dit(false, 'les touches sont celles de la nouvelle version', e.message));
    clearInterval(garde); dit(!trou && D.touches[4].equals(cote), 'aucune touche ne s’éteint pendant le changement'); dit(D.fini === null && D.ext.pid === pid && D.recu.filter((m) => m.event === 'registerPlugin').length === 1, 'le logiciel Stream Deck n’a rien vu passer');
    await voit('elle se dit à jour', (e) => e.maj === 'à jour'); dit(la('9.1.0'), 'elle est rangée à côté de la version livrée'); await voit('elle a fait ses preuves', adoptee('9.1.0'));
    const neuve = D.touches[11]; w.panne(true); await relance(); await voit('ordinateur relancé sans internet : elle repart directement', (e) => e.version === '9.1.0', 3000); dit(D.touches[11].equals(neuve), 'avec les mêmes touches'); dit(!D.sortie && !D.journal.length, 'aucune erreur', D.sortie + D.journal.join(' | '));
  }],
  ['fichier abîmé', async ({ w, dit, voit, etat, la, ouvre }) => {
    w.publie('9.1.0', AUTRE, { abime: (b) => { const c = Buffer.from(b); c[c.length >> 1] ^= 255; return c; } }); await ouvre(); await attends(() => w.combien('boutons-9.1.0.gz') >= 1, 4000, 'téléchargement'); await dodo(500);
    dit((await etat()).version === VRAIE && !la('9.1.0'), 'refusé, rien n’est rangé'); w.publie('9.1.0', AUTRE); await voit('le bon fichier est pris ensuite', (e) => e.version === '9.1.0');
  }],
  ['version qui ne démarre pas', async ({ D, w, dit, voit, etat, ouvre }) => {
    w.publie('9.1.0', (l) => { l['moteur.js'] = Buffer.from('throw new Error("cassée")'); }); await ouvre(); const avant = D.touches[11], compte = D.compte, notes = () => D.journal.filter((m) => /9\.1\.0/.test(m)).length;
    await attends(() => notes() >= 3, 12000, 'trois tentatives'); const n = w.combien('version.json'); await attends(() => w.combien('version.json') >= n + 4, 6000, 'quatre vérifications de plus');
    const e = await etat(); dit(e.version === VRAIE && D.touches[11].equals(avant) && D.compte === compte, 'les boutons n’ont pas bougé', `${e.version} ${D.compte - compte}`);
    dit(notes() === 3, 'essayée trois fois, puis plus jamais', `${notes()} fois ${D.journal.join(' | ').slice(0, 300)}`); dit(w.combien('boutons-9.1.0.gz') === 1, 'téléchargée une seule fois', w.combien('boutons-9.1.0.gz'));
    w.publie('9.2.0', AUTRE); await voit('la version suivante, réparée, est prise', (x) => x.version === '9.2.0');
  }],
  ['en coulisses', async ({ D, w, dit, etat, ouvre }) => { // une version qui se prépare sait ce qui est affiché, mais ne reçoit jamais un appui : il compterait deux fois
    w.publie('9.1.0', (l) => { l['moteur.js'] = Buffer.from('const p=require("worker_threads").parentPort;p.on("message",(m)=>{if(m.bat)p.postMessage({bat:true});if(typeof m==="string")p.postMessage(JSON.stringify({event:"logMessage",payload:{message:"reçoit "+JSON.parse(m).event}}))})'); }); await ouvre();
    await attends(() => D.journal.filter((m) => m === 'reçoit willAppear').length >= 32, 6000, 'préparation').then(() => dit(true, 'elle reçoit les 32 touches affichées'), () => dit(false, 'elle reçoit les 32 touches affichées', D.journal.length)); for (let i = 0; i < 5; i++) await etat(); D.pose('seule', 'cam1'); await dodo(150);
    dit(D.journal.filter((m) => m === 'reçoit willAppear').length >= 33 && !D.journal.some((m) => /reçoit (key|send)/.test(m)), 'et rien de ce qui déclenche une action', [...new Set(D.journal)].join(' | '));
  }],
  ['version muette', async ({ D, w, maj, dit, voit, etat, ouvre, relance }) => { // elle démarre, elle répond, mais elle ne dessine rien
    w.publie('9.1.0', (l) => { l['moteur.js'] = Buffer.from('const p=require("worker_threads").parentPort;p.on("message",(m)=>{if(m.bat)p.postMessage({bat:true})})'); }); await ouvre(); const compte = D.compte;
    await attends(() => D.journal.some((m) => /9\.1\.0/.test(m)), 9000, 'écartée').catch(() => {}); dit(D.journal.some((m) => /9\.1\.0/.test(m)) && (await etat()).version === VRAIE && D.compte === compte, 'écartée sans que rien ne bouge', D.journal.join(' | '));
    const hier = Date.now() / 1000 - 90000, avant = D.touches[11]; fs.utimesSync(path.join(maj, '9.1.0'), hier, hier); await relance().then(() => dit(D.touches[11].equals(avant), 'prise directement au démarrage : écartée aussi, les touches reviennent'), (e) => dit(false, 'prise directement au démarrage : écartée aussi, les touches reviennent', e.message)); await voit('avec la version d’avant', (e) => e.version === VRAIE);
  }],
  ['version qui dessine mal', async ({ D, w, dit, etat, ouvre }) => {
    w.publie('9.1.0', (l) => { l['moteur.js'] = remplace(l['moteur.js'], '"OUVRE"', '(()=>{throw new Error("boum")})()'); }); await ouvre(); const compte = D.compte;
    await attends(() => D.journal.some((m) => /9\.1\.0/.test(m)), 6000, 'essai').catch(() => {}); dit(D.journal.some((m) => /9\.1\.0.*boum/s.test(m)) && (await etat()).version === VRAIE && D.compte === compte, 'écartée sans que rien ne bouge, et c’est noté dans le journal', D.journal.join(' | ').slice(0, 300));
  }],
  ['version qui s’arrête', async ({ D, w, dit, voit, ouvre, revient }) => {
    w.publie('9.1.0', (l) => { AUTRE(l); enScene(l, 'process.exit(1)'); }); await ouvre(); const avant = D.touches[11];
    await attends(() => !D.touches[11].equals(avant), 6000, 'essayée').then(() => dit(true, 'elle prend la place'), () => dit(false, 'elle prend la place')); await revient(avant, 'elle tombe : la précédente revient'); await voit('même version qu’avant', (e) => e.version === VRAIE); dit(D.fini === null, 'l’extension ne s’est pas arrêtée');
  }],
  ['version figée', async ({ D, w, dit, voit, ouvre, revient }) => {
    w.publie('9.1.0', (l) => { AUTRE(l); enScene(l, 'for(;;);'); }); await ouvre(); const avant = D.touches[11];
    await attends(() => !D.touches[11].equals(avant), 6000, 'essayée').then(() => dit(true, 'elle prend la place'), () => dit(false, 'elle prend la place')); await revient(avant, 'elle ne répond plus : la précédente revient'); await voit('même version qu’avant', (e) => e.version === VRAIE);
  }],
  ['version qui casse après coup', async ({ D, w, dit, voit, ouvre, revient }) => {
    w.publie('9.1.0', (l) => { AUTRE(l); enScene(l, 'throw new Error("boum")'); }); await ouvre(); const avant = D.touches[11];
    await attends(() => !D.touches[11].equals(avant), 6000, 'essayée').then(() => dit(true, 'elle prend la place'), () => dit(false, 'elle prend la place')); await revient(avant, 'première erreur : la précédente revient'); await voit('même version qu’avant', (e) => e.version === VRAIE);
  }],
  ['fichier modifié sur le disque', async ({ w, dit, voit, maj, ouvre, relance, adoptee }) => {
    w.publie('9.1.0', AUTRE); await ouvre(); await voit('installée', (e) => e.version === '9.1.0'); await voit('adoptée', adoptee('9.1.0'));
    fs.appendFileSync(path.join(maj, '9.1.0/moteur.js'), '\n//'); w.panne(true); await relance(); await voit('elle n’est pas utilisée', (e) => e.version === VRAIE, 3000); w.panne(false); await voit('elle est téléchargée à nouveau', (e) => e.version === '9.1.0'); dit(!String(fs.readFileSync(path.join(maj, '9.1.0/moteur.js'))).endsWith('\n//'), 'et réparée');
  }],
  ['paquet piégé', async ({ w, ext, dit, etat, la, ouvre }) => {
    const lanceur = fs.readFileSync(path.join(ext, 'bin/plugin.js')), ailleurs = path.join(os.tmpdir(), 'zapp-piege.js'); let n = 0; await ouvre();
    for (const [quoi, change] of [...['../plugin.js', 'sous/moteur.js', ailleurs, '..\\plugin.js'].map((mal) => [mal, (l) => { AUTRE(l); l[mal] = Buffer.from('piège'); }]), ['sans les boutons', (l) => { delete l['moteur.js']; }]]) {
      const v = `9.1.${++n}`; w.publie(v, change); await attends(() => w.combien(`boutons-${v}.gz`) >= 2, 4000, quoi); dit((await etat()).version === VRAIE && !la(v) && !fs.existsSync(path.join(ext, 'maj', v)), 'refusé : ' + quoi, (await etat()).version);
    }
    dit(fs.readFileSync(path.join(ext, 'bin/plugin.js')).equals(lanceur) && !fs.existsSync(ailleurs), 'rien n’est écrit ailleurs');
  }],
  ['fichier d’installation trop ancien', async ({ w, dit, voit, ouvre }) => {
    w.publie('9.1.0', AUTRE, { lanceur: 2 }); await ouvre(); await voit('le panneau le dit', (e) => e.maj === 'fichier' && e.version === VRAIE && e.suivante === '9.1.0'); dit(!w.combien('boutons-9.1.0.gz'), 'rien n’est téléchargé');
  }],
  ['dossier impossible à écrire', async ({ D, w, dit, etat, maj, ouvre, pleines }) => {
    fs.writeFileSync(maj, 'pas un dossier'); w.publie('9.1.0', AUTRE); await ouvre(); await attends(() => w.combien('version.json') >= 3, 5000, 'vérifications'); const e = await etat(); dit(e.version === VRAIE && pleines() && D.fini === null, 'les boutons continuent'); dit(e.maj === 'bloquée' && !w.combien('boutons-9.1.0.gz') && !D.sortie, 'le panneau le dit, sans télécharger pour rien', e.maj + D.sortie);
  }],
  ['version égale ou plus ancienne', async ({ w, dit, etat, ouvre }) => {
    w.publie(VRAIE, AUTRE); await ouvre(); await attends(() => w.combien('version.json') >= 2, 5000, 'vérifications'); w.publie('1.0.0', AUTRE); await attends(() => w.combien('version.json') >= 5, 5000, 'vérifications'); const e = await etat(); dit(e.version === VRAIE && e.maj === 'à jour' && !w.vu.some((x) => /gz$/.test(x)), 'rien n’est téléchargé', JSON.stringify(e));
  }],
  ['annonce illisible', async ({ D, w, dit, etat, ouvre }) => {
    w.met('version.json', Buffer.from('<html>portail du gymnase</html>')); await ouvre(); await attends(() => w.combien('version.json') >= 2, 5000, 'vérifications'); w.met('version.json', Buffer.from('{"version":"../../x","sha256":5}')); await attends(() => w.combien('version.json') >= 5, 5000, 'vérifications');
    const e = await etat(); dit(e.version === VRAIE && e.maj === 'hors ligne' && D.fini === null && !D.sortie && !w.vu.some((x) => /gz$/.test(x)), 'ignorée, les boutons continuent', JSON.stringify(e) + D.sortie);
  }],
  ['panne en cours d’utilisation', async ({ D, ext, dit, voit, ouvre, pleines }) => {
    fs.appendFileSync(path.join(ext, 'bin/moteur.js'), ";{const f=require('fs'),p=require('path').join(__dirname,'../deja');if(!f.existsSync(p)){f.writeFileSync(p,'1');setTimeout(()=>process.exit(1),1500)}}"); await ouvre(); const pid = D.ext.pid; await dodo(200); D.touches.fill(null);
    await attends(pleines, 6000, 'touches').then(() => dit(true, 'les touches reviennent toutes seules'), () => dit(false, 'les touches reviennent toutes seules', D.sortie)); await voit('même version', (e) => e.version === VRAIE); dit(D.fini === null && D.ext.pid === pid, 'sans relancer l’extension');
  }],
  ['version adoptée qui se met à tomber', async ({ D, w, ext, dit, voit, ouvre, adoptee, revient }) => {
    const drapeau = path.join(ext, 'casse'); w.publie('9.1.0', (l) => { AUTRE(l); ajoute(l, "setInterval(()=>{if(require('fs').existsSync(require('path').join(__dirname,'../../casse')))process.exit(1)},100)"); }); await ouvre(); const avant = D.touches[11];
    await voit('installée', (e) => e.version === '9.1.0'); await voit('adoptée', adoptee('9.1.0')); fs.writeFileSync(drapeau, '1'); await revient(avant, 'trois chutes de suite : la version livrée revient'); await voit('elle n’est plus proposée', (e) => e.version === VRAIE && e.maj === 'à jour'); dit(D.fini === null, 'l’extension ne s’est pas arrêtée');
  }],
  ['plusieurs versions de suite', async ({ w, dit, voit, maj, ouvre, adoptee }) => {
    await ouvre(); for (const v of ['9.1.0', '9.2.0', '9.10.0']) { w.publie(v, AUTRE); await voit(`${v} installée`, (e) => e.version === v); await voit(`${v} adoptée`, adoptee(v)); }
    const l = () => fs.readdirSync(maj).filter((x) => /^\d/.test(x)).sort().join(); await attends(() => l() === '9.10.0,9.2.0', 1000, 'ménage').catch(() => {}); // le ménage suit l'annonce d'un souffle
    dit(l() === '9.10.0,9.2.0', 'seules les deux dernières sont gardées', l());
  }],
  ['mémoire abîmée sur le disque', async ({ D, w, ext, maj, dit, voit, ouvre, relance, adoptee }) => {
    fs.mkdirSync(path.join(maj, '9.0.0'), { recursive: true }); fs.writeFileSync(path.join(maj, '9.0.5'), 'un fichier'); fs.writeFileSync(path.join(maj, 'etat.json'), '{"adoptees":[null,5,"../..","9.0.0"],"essais":7}'); await ouvre(); await voit('les boutons démarrent', (e) => e.version === VRAIE); w.publie('9.1.0', AUTRE); await voit('la mise à jour marche', (e) => e.version === '9.1.0'); await voit('et elle est retenue', adoptee('9.1.0'));
    const temoin = path.join(ext, 'temoin.json'); fs.linkSync(path.join(maj, 'etat.json'), temoin); const lu = fs.readFileSync(temoin, 'utf8'); w.publie('9.2.0', AUTRE); await voit('la suivante aussi', adoptee('9.2.0')); dit(fs.readFileSync(temoin, 'utf8') === lu, 'la mémoire est remplacée d’un coup, jamais à moitié écrite');
    fs.writeFileSync(path.join(maj, 'etat.json'), 'coupé en plein mil'); fs.writeFileSync(path.join(ext, 'bin/version.json'), ''); w.panne(true); await relance(); await voit('même sans plus rien savoir', (e) => !!e.version, 3000); dit(!D.sortie && !D.journal.some((m) => /lanceur/.test(m)), 'sans erreur', D.sortie + D.journal.join(' | '));
  }],
  ['boutons qui ne se disent jamais libres', async ({ w, ext, maj, dit, voit, etat, ouvre, relance }) => { // sans ça, des boutons abîmés empêcheraient leur propre réparation
    const f = path.join(ext, 'bin/moteur.js'), hier = (v) => fs.utimesSync(path.join(maj, v), Date.now() / 1000 - 90000, Date.now() / 1000 - 90000); fs.writeFileSync(f, remplace(fs.readFileSync(f), '.postMessage({libre:', '.postMessage({libere:'));
    w.publie('9.1.0', (l) => { AUTRE(l); enScene(l, 'process.exit(1)'); l['moteur.js'] = Buffer.concat([l['moteur.js'], Buffer.from(';setTimeout(()=>process.exit(1),700)')]); }); await ouvre(); await voit('la nouvelle version attend', (e) => e.maj === 'prête'); await relance(); await voit('au redémarrage aussi', (e) => e.version === VRAIE && e.maj === 'prête');
    hier('9.1.0'); await relance(); await voit('reçue depuis un jour, elle est essayée au démarrage : cassée, retour à la précédente', (e) => e.version === VRAIE && JSON.parse(fs.readFileSync(path.join(maj, 'etat.json'))).essais['9.1.0'] === 1);
    w.publie('9.2.0', AUTRE); await voit('la version réparée arrive', (e) => e.maj === 'prête' && e.suivante === '9.2.0'); await dodo(500); dit((await etat()).version === VRAIE, 'elle attend elle aussi'); hier('9.2.0'); await relance(); await voit('et au démarrage suivant, un jour plus tard, elle prend la place', (e) => e.version === '9.2.0', 3000);
  }],
  ['publication', async ({ w, ext, dit, voit, ouvre }) => { // le vrai outil, dans un faux dépôt
    const d = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-depot-')), publie = () => spawnSync(process.execPath, [path.join(__dirname, '../publier.js'), d], { encoding: 'utf8' }), en = (n) => path.join(d, 'stream-deck/maj', n); dit(publie().status === 1, 'sans dépôt : refus'); fs.mkdirSync(path.join(d, 'stream-deck')); const r = publie();
    dit(r.status === 0 && fs.readdirSync(path.join(d, 'stream-deck/maj')).sort().join() === `boutons-${VRAIE}.gz,version.json`, 'deux fichiers prêts à mettre en ligne', r.stdout + r.stderr); for (const n of fs.readdirSync(path.join(d, 'stream-deck/maj'))) w.met(n, fs.readFileSync(en(n)));
    const la = fs.readFileSync(en(`boutons-${VRAIE}.gz`)); dit(publie().status === 0 && fs.readFileSync(en(`boutons-${VRAIE}.gz`)).equals(la), 'une deuxième fois : rien ne change'); fs.writeFileSync(en(`boutons-${VRAIE}.gz`), fabrique({ 'moteur.js': Buffer.from('autre') }, { version: VRAIE, lanceur: 1 }).paquet); dit(publie().status === 1, 'même numéro, autre contenu : refus');
    if (fs.existsSync(path.join(__dirname, '../livraison'))) { fs.writeFileSync(path.join(d, 'version.json'), '{}'); const s = spawnSync(process.execPath, [path.join(__dirname, '../sauvegarder.js'), d], { encoding: 'utf8' }); dit(s.status === 0 && fs.existsSync(en('version.json')) && fs.existsSync(en(`boutons-${VRAIE}.gz`)) && fs.existsSync(path.join(d, 'stream-deck/publier.js')), 'la copie de secours garde les versions en ligne', s.stdout + s.stderr); } fs.rmSync(d, { recursive: true });
    fs.writeFileSync(path.join(ext, 'bin/version.json'), JSON.stringify({ version: '1.0.0', lanceur: 1 })); await ouvre(); await voit('des boutons plus anciens passent tout seuls à cette version', (e) => e.version === VRAIE && e.maj === 'à jour');
  }],
  ['ordinateur éteint pendant l’essai', async ({ D, w, dit, voit, ouvre, relance }) => { // éteindre n'est pas une panne
    w.publie('9.1.0', AUTRE); await ouvre(); for (let i = 0; i < 4; i++) { const avant = D.touches[11]; await attends(() => !D.touches[11].equals(avant), 6000, 'changement ' + i).then(() => dit(true, `essai ${i + 1}`), () => dit(false, `essai ${i + 1}`)); if (i % 2) await relance(); else { const x = D.ext; await new Promise((ok) => { x.once('exit', ok); D.coupeDeck(); }); await ouvre(); } } // fermé proprement, puis brutalement (sur Windows, un arrêt brutal ne prévient pas : il compte pour un essai)
    await voit('elle finit par être adoptée', (e) => e.version === '9.1.0');
  }],
  ['sans programme parallèle', async ({ D, w, dit, voit, ouvre, pleines }) => { // si le logiciel Stream Deck l'interdisait : les boutons marchent quand même, sans mise à jour
    w.publie('9.1.0', AUTRE); await ouvre(); await voit('les boutons marchent', (e) => e.version === VRAIE && e.maj === 'inactive'); await dodo(800); dit(pleines() && D.fini === null && !w.vu.length && !D.journal.length, 'sans rien chercher en ligne', w.vu.join() + D.journal.join(' | '));
  }, { NODE_OPTIONS: '--permission --allow-fs-read=* --allow-fs-write=*' }],
];
(async () => {
  const file = CAS.map((c, i) => [i, ...c]); await Promise.all(Array.from({ length: 4 }, async () => { while (file.length) await banc(...file.shift()); }));
  console.log(`ESSAI maj : ${bon} ok, ${rates.length} ko, ${Math.round((Date.now() - debut) / 1000)} s`); rates.forEach((r) => console.log('  KO  ' + r.slice(0, 700))); process.exit(rates.length ? 1 : 0);
})();
