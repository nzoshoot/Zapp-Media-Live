'use strict';
// Le lanceur : il tient la liaison avec le logiciel Stream Deck, qui le démarre tout seul, et fait tourner les boutons (moteur.js) à côté.
// Il les remplace par une version plus récente sans couper cette liaison. Lui ne change qu'avec le fichier à double-cliquer : il doit rester simple.
//
// Ce qu'ils se disent. Un texte est un message du logiciel Stream Deck, passé tel quel dans les deux sens. Un objet est entre eux :
//   lanceur → boutons   { bat } es-tu là ?   { enPlace } à toi, redessine tout   { maj } où en sont les mises à jour
//   boutons → lanceur   { bat } oui          { pret } tout est dessiné           { libre } on peut me remplacer maintenant, ou non
//                       { erreur } quelque chose a cassé                         { cherche } l'appli vient de s'ouvrir, c'est le moment de vérifier
const path = require('path'), { Worker, MessageChannel } = require('worker_threads'), WebSocket = require('ws'), { Versions, EN_LIGNE } = require('./versions');
const args = {}; for (let i = 2; i < process.argv.length - 1; i += 2) args[process.argv[i].replace(/^-+/, '')] = process.argv[i + 1];
const ESSAI = !!process.env.ZAPP_MAJ_ESSAI, MIN = 60000;
const BATTEMENT = ESSAI ? 400 : 3000, COULISSES = ESSAI ? 3000 : 15000, EPREUVE = ESSAI ? 1500 : MIN, SOUVENT = ESSAI ? 400 : 10 * MIN, RAREMENT = ESSAI ? 400 : 180 * MIN;

let actif = null, candidat = null, chutes = [], prochaine = Date.now() + (ESSAI ? 300 : 5000), derniere = 0, inscrit = false;
const avant = [], affiche = new Map(); // ce que les boutons ont dit avant que la liaison soit ouverte ; les appareils et les touches affichées
const versions = new Versions(__dirname, () => { if (actif) actif.dis({ maj: { etat: versions.etat, suivante: versions.suivante } }); });
if (EN_LIGNE === 'non') prochaine = Infinity;

const envoie = (t) => { if (!inscrit) avant.push(t); else if (deck.readyState === WebSocket.OPEN) deck.send(t); };
const journal = (m) => envoie(JSON.stringify({ event: 'logMessage', payload: { message: `[Zapp Media Live] ${m}` } }));

process.on('uncaughtException', (e) => journal(`lanceur : ${e.stack || e}`)); process.on('unhandledRejection', (e) => journal(`lanceur : ${(e && e.stack) || e}`)); // il ne s'arrête jamais de lui-même

// ---------- Faire tourner une version ----------
function demarre(version, neuve = false) {
  const b = { version, neuve, depuis: Date.now(), attend: 0, libre: false, pret: false, fini: false }, fichier = path.join(versions.dossier(version), 'moteur.js'), donnees = { args, version };
  try {
    const w = new Worker(fichier, { workerData: donnees }); b.dis = (m) => w.postMessage(m); b.arrete = () => { b.fini = true; w.terminate(); };
    w.on('message', (m) => ecoute(b, m)); w.on('error', (e) => tombe(b, e.stack || e)); w.on('exit', () => tombe(b, 'elle s’est arrêtée'));
  } catch (e) { if (neuve) throw e; // programme parallèle interdit sur cet ordinateur : les boutons tournent ici même, sans mise à jour possible
    const { port1, port2 } = new MessageChannel(); globalThis.zappDirect = { parentPort: port2, workerData: donnees }; b.dis = (m) => port1.postMessage(m); b.arrete = () => {};
    port1.on('message', (m) => ecoute(b, m)); prochaine = Infinity; versions.prete = null; versions.dit('inactive'); require(fichier);
  }
  affiche.forEach(b.dis); b.dis({ maj: { etat: versions.etat, suivante: versions.suivante } }); return b;
}
function ecoute(b, m) {
  if (b.fini) return;
  if (typeof m === 'string') { if (b === actif || /^\{"event":"(getGlobalSettings|logMessage)"/.test(m)) envoie(m); return; } // en coulisses, elle peut lire les réglages, rien d'autre
  if (m.bat) b.attend = 0;
  if (m.erreur) { if (b.neuve) return tombe(b, m.erreur); journal(m.erreur); }
  if ('libre' in m) { b.libre = m.libre; regarde(); }
  if (m.pret) { b.pret = true; if (b === candidat) prendPlace(); }
  if (m.cherche && b === actif && prochaine !== Infinity && Date.now() - derniere > SOUVENT) prochaine = 0;
}

// ---------- Changer de version ----------
// La nouvelle démarre en coulisses et dessine tout pendant que l'ancienne reste en place. Elle ne la remplace que si tout va bien et si rien n'est en cours.
function regarde() {
  if (candidat) { if (!actif || !actif.libre) interromps(); return; }
  if (!versions.prete || !actif || !actif.libre || actif.neuve) return;
  const v = versions.prete; versions.essaie(v); candidat = demarre(v, true);
}
function interromps() { const c = candidat; if (!c) return; candidat = null; c.arrete(); versions.remets(c.version); versions.prete = c.version; }
function prendPlace() {
  const b = candidat; candidat = null; versions.prete = null; actif.arrete(); actif = b; b.depuis = Date.now(); b.dis({ enPlace: true });
}
function tombe(b, pourquoi) {
  if (b.fini) return; b.arrete(); journal(`version ${b.version} ${b.neuve ? 'écartée' : 'relancée'} : ${pourquoi}`);
  if (b === candidat) { candidat = null; return; } // personne n'a rien vu
  interromps(); actif = null; let d = 0;
  if (!b.neuve) { const t = Date.now(); chutes = chutes.filter((x) => t - x < MIN); d = [0, 0, 2000, 10000][Math.min(chutes.push(t), 3)]; if (chutes.length >= 3 && b.version !== versions.livree) { versions.refuse(b.version); chutes = []; d = 0; } }
  setTimeout(() => { actif = demarre(versions.depart(true)); }, d);
}
async function verifie() {
  prochaine = Infinity; await versions.cherche(actif ? actif.version : versions.livree); const ok = !/ligne|bloquée/.test(versions.etat);
  if (ok) derniere = Date.now(); prochaine = Date.now() + (ok ? RAREMENT : SOUVENT); regarde();
}
setInterval(() => {
  const t = Date.now(); if (t >= prochaine) verifie();
  for (const b of [actif, candidat]) {
    if (!b) continue; const vit = !b.attend++;
    if (b.attend > 5) tombe(b, 'elle ne répond plus'); else if (b.neuve && !b.pret && t - b.depuis > COULISSES) tombe(b, 'elle n’a rien dessiné'); else b.dis({ bat: true });
    if (b === actif && b.neuve && b.pret && vit && t - b.depuis > EPREUVE) { b.neuve = false; versions.adopte(b.version); } // tout est dessiné, et une minute sans souci : elle est adoptée
  }
}, BATTEMENT);

// ---------- Le logiciel Stream Deck ----------
const premiere = versions.depart(), aEssayer = premiere === versions.prete; if (aEssayer) versions.essaie(premiere); actif = demarre(premiere, aEssayer);
const deck = new WebSocket(`ws://127.0.0.1:${args.port}`);
deck.on('open', () => { deck.send(JSON.stringify({ event: args.registerEvent, uuid: args.pluginUUID })); inscrit = true; avant.splice(0).forEach(envoie); });
deck.on('message', (d) => {
  const t = String(d), m = JSON.parse(t), e = m.event;
  if (e === 'willAppear') affiche.set(m.context, t); else if (e === 'willDisappear') affiche.delete(m.context);
  else if (e === 'deviceDidConnect') affiche.set('appareil ' + m.device, t); else if (e === 'deviceDidDisconnect') affiche.forEach((x, k) => { if (JSON.parse(x).device === m.device) affiche.delete(k); });
  if (e === 'keyDown' && actif) { actif.libre = false; interromps(); } // tout de suite, sans attendre que les boutons le disent : sur un ordinateur qui rame, l'appui se perdrait dans le changement
  if (actif) actif.dis(t); if (candidat && /^(will|device|didReceiveGlobal)/.test(e)) candidat.dis(t); // un appui ne va jamais à deux versions à la fois
});
const quitte = (code) => { const b = candidat || actif; if (b && b.neuve && !b.fini) versions.remets(b.version); process.exit(code); }; // éteindre l'ordinateur n'est pas une panne
deck.on('close', () => quitte(0)); deck.on('error', () => quitte(1)); process.on('SIGTERM', () => quitte(0));
