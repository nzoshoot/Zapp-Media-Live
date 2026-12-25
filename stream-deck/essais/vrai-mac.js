'use strict';
// Essai Mac : le Stream Deck est branché sur un Mac, Zapp Media Live tourne sur un PC du même réseau.
// ip netns exec essaimac node essais/vrai-mac.js 1        (trouver, piloter, horloges, appli fermée)
// ip netns exec essaimac2 node essais/vrai-mac.js 2       (réseau bloqué, adresse qui change, Wi-Fi coupé, adresse écrite à la main)
const fs = require('fs'), path = require('path'), { spawn, execFileSync } = require('child_process'), { WebSocket } = require('ws'), { fauxDeck, dodo, attends, EXT } = require('./scene'), { photo } = require('./photo');
const { ferme, grille, phrase } = require('../src/pages'), { touche } = require('../src/touches'), rendu = require('../src/rendu');
const PARTIE = process.argv[2] || '1', B2 = PARTIE === '2', RES = B2 ? '192.168.51.' : '192.168.50.', SPC = 'essaipc' + (B2 ? '2' : ''), VPC = 'vpc' + (B2 ? '2' : ''), VMAC = 'vmac' + (B2 ? '2' : '');
let bon = 0; const rates = [], vues = [], debut = Date.now(), dit = (ok, n, p = '') => { if (ok) { bon++; console.log('  ok   ' + n + (p ? '  ' + p : '')); } else { rates.push(n); console.log('  KO   ' + n + '  ' + p); } };
const voit = async (n, f, ms = 4000) => { const t = Date.now(); try { await attends(f, ms, n); dit(true, n, ((Date.now() - t) / 1000).toFixed(1) + ' s'); return true; } catch (e) { dit(false, n, e.message.slice(0, 160)); return false; } };
const ip = (...a) => execFileSync('ip', a, { stdio: ['ignore', 'pipe', 'inherit'] }), ipPC = (...a) => ip('netns', 'exec', SPC, 'ip', ...a), adresse = (quoi, n) => ipPC('addr', quoi, `${RES}${n}/24`, 'dev', VPC);
(async () => {
  await rendu.demarre(fs.readFileSync(path.join(__dirname, '../node_modules/@resvg/resvg-wasm/index_bg.wasm'))); const image = (k) => Buffer.from(rendu.uri(touche(k)).split(',')[1], 'base64'), pareil = (i, k) => D.touches[i] && D.touches[i].equals(image(k));
  const pc = spawn('ip', ['netns', 'exec', SPC, process.execPath, path.join(__dirname, 'pc.js')], { stdio: ['ignore', 'pipe', 'inherit', 'ipc'] }); await new Promise((r) => pc.once('message', r));
  let n = 0; const PC = (m) => new Promise((ok, ko) => { const moi = ++n, f = (x) => { if (x.fait !== moi) return; pc.off('message', f); x.erreur ? ko(new Error(x.erreur)) : ok(); }; pc.on('message', f); pc.send({ ...m, n: moi }); }), cmd = (c, o) => PC({ cmd: c, o });
  let E = null, yeux; const regarde = async (d) => { E = null; if (yeux) yeux.terminate(); yeux = new WebSocket(`ws://${RES}${d}:8787/ws`); yeux.on('error', () => {}); yeux.on('message', (m) => { const o = JSON.parse(m); if (o.type === 'state') E = o.state; }); await attends(() => E, 5000, 'état du PC'); }; await regarde(10);
  const D = {}, garde = async (nom, ms = 250) => { await dodo(ms); vues.push([nom, D.touches.slice()]); }, plein = () => D.images.has('c9') && D.images.get('c9').b.length > 700 && !(D.touches[9] || VIDE9).equals(VIDE9) && D.images.get('c0').n > 1;
  const ecran = (o) => { const g = ferme({ mac: true, loin: true, ...o }).map(image); return () => g.every((b, i) => D.touches[i] && D.touches[i].equals(b)); }, texte = (t) => { const p = phrase(t).map(image); return () => p.every((b, i) => D.touches[24 + i] && D.touches[24 + i].equals(b)); }, CHERCHE = ecran({ cherche: true }), QUOI = ecran({}), VIDE9 = image(ferme({})[9]);
  const DECALAGE = 7300, faux = fauxDeck(D, { port: 9400, node: process.env.NODE24, mac: true, env: { NODE_OPTIONS: '--require ' + path.join(__dirname, 'horloge.js'), DECALAGE: String(DECALAGE) } }); process.on('exit', () => { if (D.ext) D.ext.kill(); pc.kill(); });
  if (!B2) {
    const man = JSON.parse(fs.readFileSync(path.join(EXT, 'manifest.json'))); dit(man.OS.some((o) => o.Platform === 'mac') && man.OS.some((o) => o.Platform === 'windows'), 'l’extension s’installe sur Mac et sur Windows');
    await PC({ fais: 'eteint' }); await D.lance(); D.profil(); await voit('appli pas encore ouverte : l’écran dit « je cherche le PC »', CHERCHE, 3500); await garde('Mac : il cherche', 0); await PC({ fais: 'rallume' }); await regarde(10);
    await voit('appli ouverte : le PC est trouvé tout seul, les touches se remplissent', plein, 9000); await dodo(1200); await garde('Trouvé');
    dit(D.memoire.connu === RES + '10', 'l’adresse du PC est retenue', JSON.stringify(D.memoire));
    // --- logiciel Stream Deck relancé, l'appli déjà ouverte : les touches arrivent pleines, sans passer par « je cherche le PC »
    const x = D.ext, cherche = ferme({ mac: true, loin: true, cherche: true }).map(image); await new Promise((ok) => { x.once('exit', ok); x.kill(); }); D.touches.fill(null); D.suite = []; await D.lance(); D.profil(); await voit('logiciel relancé : les touches reviennent', () => D.touches.every(Boolean), 5000); await dodo(900);
    dit(!D.suite.some(([i, b]) => b.equals(cherche[i])), 'directement pleines', D.suite.filter(([i, b]) => b.equals(cherche[i])).map(([i]) => i).join()); D.suite = null;
    const s = E.match.home.score; await D.appuie(16); await voit('+1 arrive sur le PC', () => E.match.home.score === s + 1); for (let i = 0; i < 6; i++) await D.appuie(18, 15); await voit('six appuis rapides sur +3 : 18 points, pas un de plus', () => E.match.home.score === s + 19); await dodo(500); dit(E.match.home.score === s + 19, 'et le score ne bouge plus');
    await D.appuie(0); await voit('caméra 1 à l’antenne, demandée depuis le Mac', () => /Plan large/.test(JSON.stringify(E.obs.current)));
    // --- les horloges : celle du « Mac » avance de 7,3 secondes
    await cmd('clockSet', { seconds: 268 }); await D.appuie(11); await attends(() => E.match.clock.running, 3000, 'chrono lancé'); let justes = 0, vus = 0;
    for (let i = 0; i < 24; i++) { await dodo(110); const la = Date.now(); vus++; for (let d = -450; d <= 150; d += 50) { const t = la + d; if (pareil(11, grille(E, { page: 'direct', rang: 0, choix: new Set(), neuf: {} }, { t, heure: () => t, loin: true, img: () => null, bandeau: null, pub: null })[11])) { justes++; break; } } }
    dit(justes === vus, 'le chrono du Stream Deck est celui du PC, malgré 7,3 s d’écart entre les deux horloges', `${justes}/${vus}`); await D.appuie(11); await attends(() => !E.match.clock.running, 3000, 'chrono arrêté');
    await D.appuie(29); await dodo(300); await garde('Page Match'); D.recu.length = 0; await D.appuie(7); await voit('« Ouvrir l’appli » ouvre la page du PC sur le Mac', () => D.recu.some((m) => m.event === 'openUrl' && m.payload.url === `http://${RES}10:8787/`));
    await D.appuie(28); await dodo(700); await garde('Page Clips, vignettes venues du PC'); await D.appuie(24);
    // --- le panneau d'aide demande où on en est
    D.recu.length = 0; D.envoie({ event: 'sendToPlugin', action: 'com.zappmedia.live.regie', context: 'c9', payload: { demande: 'etat' } }); await voit('le panneau d’aide reçoit l’état', () => D.recu.some((m) => m.event === 'sendToPropertyInspector' && m.payload.relie && m.payload.loin && m.payload.ou === RES + '10'));
    // --- l'appli est fermée sur le PC, puis rouverte
    await PC({ fais: 'eteint' }); await voit('appli fermée : l’écran le dit tout de suite', CHERCHE, 1500); await voit('puis il dit quoi faire', QUOI, 12000); await garde('Appli fermée sur le PC'); await PC({ fais: 'rallume' });
    await voit('appli rouverte : les touches reviennent sans rien toucher', () => !(D.touches[9] || VIDE9).equals(VIDE9) && !QUOI(), 9000); await regarde(10); await dodo(900); await garde('Appli rouverte');
  } else {
    // --- le Mac interdit le réseau local (macOS 15 et plus) : tout est injoignable d'un coup
    const bloque = (quoi) => { for (const m of ['0/25', '128/25']) ip('route', quoi, 'unreachable', RES + m); }; bloque('add'); await D.lance(); D.profil(); await voit('Mac qui bloque le réseau : l’écran le dit', ecran({ bloque: true }), 5000); await garde('Mac : réseau local bloqué'); bloque('del');
    await voit('autorisé : le PC est trouvé tout seul', plein, 9000);
    // --- la box donne une autre adresse au PC
    adresse('del', 10); adresse('add', 77); await regarde(77); await voit('le PC a changé d’adresse : retrouvé tout seul', () => D.memoire.connu === RES + '77', 25000); await voit('les touches sont pleines', plein); await dodo(500);
    // --- le Wi-Fi coupe pendant un appui
    const s = E.match.home.score; adresse('del', 77); await dodo(200); await D.appuie(16); await voit('Wi-Fi coupé : le Stream Deck prévient', texte('Le PC répond lentement. Attends un instant'), 2500); await garde('Wi-Fi coupé pendant un appui', 0); await voit('puis il cherche le PC', CHERCHE, 6000); adresse('add', 77);
    await voit('Wi-Fi revenu : relié à nouveau', () => !CHERCHE() && !QUOI() && plein(), 15000); await voit('il demande de vérifier le score', texte('Liaison revenue. Vérifie le score avant de continuer'), 2500); await garde('Wi-Fi revenu', 0); await regarde(77); await dodo(2500); dit(E.match.home.score === s, 'l’appui perdu n’arrive pas en retard', `${s} -> ${E.match.home.score}`);
    await dodo(3500); await D.appuie(16); await voit('l’appui suivant compte une seule fois', () => E.match.home.score === s + 1);
    // --- le Mac n'est plus sur le même réseau
    ip('addr', 'del', `${RES}20/24`, 'dev', VMAC); await voit('Mac sur un autre Wi-Fi : l’écran dit quoi faire', QUOI, 20000); await garde('Mac sur un autre Wi-Fi'); ip('addr', 'add', `${RES}20/24`, 'dev', VMAC); await D.appuie(12); await voit('un appui relance la recherche', plein, 6000);
    // --- l'adresse écrite à la main, quand la recherche ne trouve pas
    D.ext.kill(); await dodo(300); const M = {}; D.memoire = {}; faux.close(); const f2 = fauxDeck(M, { port: 9401, node: process.env.NODE24, mac: true, env: { ZAPP_SANS_RECHERCHE: '1' } }); process.on('exit', () => { if (M.ext) M.ext.kill(); }); await M.lance(); M.profil(); await dodo(1500); dit(!M.memoire.connu, 'sans recherche, rien n’est trouvé');
    M.memoire = { adresse: `http://${RES}77:8787/` }; M.envoie({ event: 'didReceiveGlobalSettings', payload: { settings: M.memoire } }); await voit('adresse écrite à la main : relié', () => M.memoire.connu === RES + '77' && (M.images.get('c0') || {}).n > 1 && M.images.get('c9').b.length > 700, 4000); f2.close();
  }
  const err = D.journal.concat(D.sortie ? [D.sortie] : []); dit(!err.length, 'aucune erreur dans l’extension', err.join(' | ').slice(0, 900));
  await photo(vues, require('./ou').VUES + `vmac${PARTIE}.png`, { colonnes: 3 }); console.log(`ESSAI MAC ${PARTIE} : ${bon} ok, ${rates.length} ko, ${Math.round((Date.now() - debut) / 1000)} s`); process.exit(rates.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
