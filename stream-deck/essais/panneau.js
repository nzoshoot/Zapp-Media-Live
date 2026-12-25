'use strict';
// Essai du panneau d'aide (celui qui s'ouvre sous les touches dans le logiciel) dans un vrai navigateur, avec un faux logiciel Stream Deck.
const path = require('path'), { WebSocketServer } = require('ws'), { chromium } = require('playwright'), { EXT, attends, dodo } = require('./scene');
let bon = 0; const rates = [], dit = (ok, n, p = '') => { if (ok) bon++; else rates.push(n + '  ' + p); };
(async () => {
  let reponse = {}, memoire = { connu: '192.168.1.20' }; const recu = [], wss = new WebSocketServer({ port: 9560, host: '127.0.0.1' });
  wss.on('connection', (ws) => ws.on('message', (d) => { const m = JSON.parse(d); recu.push(m); const dis = (o) => ws.send(JSON.stringify(o)); if (m.event === 'getGlobalSettings') dis({ event: 'didReceiveGlobalSettings', payload: { settings: memoire } }); if (m.event === 'setGlobalSettings') memoire = m.payload; if (m.event === 'sendToPlugin') dis({ event: 'sendToPropertyInspector', action: m.action, context: m.context, payload: reponse }); }));
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 420, height: 470 } }), err = []; p.on('pageerror', (e) => err.push(String(e))); p.on('console', (m) => { if (m.type() === 'error') err.push(m.text()); });
  await p.goto('file://' + path.join(EXT, 'ui/aide.html')); await p.evaluate(() => connectElgatoStreamDeckSocket(9560, 'PI-1', 'registerPropertyInspector', '{}', JSON.stringify({ action: 'com.zappmedia.live.regie', context: 'c9' })));
  await attends(() => recu.some((m) => m.event === 'registerPropertyInspector' && m.uuid === 'PI-1'), 3000, 'inscription'); dit(true, 'inscrit');
  const lu = () => p.textContent('#etat span'), S = require('./ou').VUES;
  for (const [r, attendu] of [[{ relie: true, loin: true, ou: '192.168.1.20' }, 'Relié au PC du direct (192.168.1.20)'], [{ relie: true, loin: false, ou: '127.0.0.1' }, 'Relié à Zapp Media Live'], [{ loin: true, cherche: true }, 'Je cherche le PC du direct…'], [{ loin: true }, 'PC du direct pas trouvé, je cherche encore'], [{ loin: false }, 'Zapp Media Live est fermé'], [{ loin: true, bloque: true }, 'Le Mac bloque le réseau local']]) {
    reponse = r; await attends(async () => (await lu()) === attendu, 2500, attendu).then(() => dit(true, attendu), async () => dit(false, attendu, await lu()));
    if (r.ou === '192.168.1.20') await p.screenshot({ path: S + 'panneau1.png' });
  }
  for (const [maj, suivante, attendu] of [['', '', 'Version 1.3.0'], ['à jour', '', 'Version 1.3.0, à jour'], ['téléchargement', '1.4.0', 'Version 1.3.0, la 1.4.0 arrive…'], ['prête', '1.4.0', 'Version 1.3.0, la 1.4.0 s’installera toute seule hors direct'], ['hors ligne', '', 'Version 1.3.0, pas d’internet pour chercher plus récent'],
    ['fichier', '2.0.0', 'Version 1.3.0, la 2.0.0 demande un nouveau fichier à double-cliquer'], ['bloquée', '', 'Version 1.3.0, mise à jour impossible : dossier protégé ou disque plein'], ['inactive', '', 'Version 1.3.0, sans mise à jour automatique sur cet ordinateur']]) {
    reponse = { relie: true, version: '1.3.0', maj, suivante }; const l = () => p.textContent('#version'); await attends(async () => (await l()) === attendu, 2500, attendu).then(() => dit(true, attendu), async () => dit(false, attendu, await l())); if (maj === 'à jour') await p.screenshot({ path: S + 'panneau3.png' });
  }
  reponse = { loin: true, bloque: true }; await dodo(1700); dit((await p.textContent('#version')) === '', 'version inconnue : rien d’écrit'); dit(await p.evaluate(() => document.querySelector('details').open), 'réseau bloqué : l’aide s’ouvre toute seule'); await p.setViewportSize({ width: 420, height: 640 }); await p.screenshot({ path: S + 'panneau2.png' });
  await p.fill('#adresse', ' http://192.168.1.33:8787/ '); await p.press('#adresse', 'Tab'); await attends(() => memoire.adresse, 2000, 'adresse envoyée').catch(() => {}); dit(memoire.adresse === 'http://192.168.1.33:8787/' && memoire.connu === '192.168.1.20', 'adresse écrite à la main : enregistrée, le reste est gardé', JSON.stringify(memoire));
  await p.fill('#adresse', ''); await p.press('#adresse', 'Tab'); await attends(() => memoire.adresse === '', 2000, 'vidée').catch(() => {}); dit(memoire.adresse === '', 'adresse vidée : retour à l’automatique');
  dit(!err.length, 'aucune erreur', err.join(' | ')); await b.close(); wss.close(); console.log(`PANNEAU : ${bon} ok, ${rates.length} ko`); rates.forEach((r) => console.log('  KO  ' + r)); process.exit(rates.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
