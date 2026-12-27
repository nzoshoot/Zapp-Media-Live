'use strict';
// Les boutons : ils dessinent les touches et traitent les appuis. Le lanceur (lanceur.js) les fait tourner et leur passe tout ce que dit le logiciel Stream Deck.
// C'est cette partie qui se met à jour toute seule.
const fs = require('fs'), path = require('path'), { parentPort: lanceur, workerData } = globalThis.zappDirect || require('worker_threads');
const { grille, seule, phrase, ferme, dixiemes, COLS, LIGNES } = require('./pages'), { touche } = require('./touches'), { Images } = require('./images'), { Appli } = require('./appli'), rendu = require('./rendu');

const ID = 'com.zappmedia.live', PROFIL = 'Zapp Media Live';
const { args, version } = workerData, ESSAI = !!process.env.ZAPP_MAJ_ESSAI, MIN = 60000;

const MAC = (() => { if (process.platform === 'darwin') return true; try { return JSON.parse(args.info).application.platform === 'mac'; } catch (e) { return false; } })(); // sur un Mac, l'appli est forcément sur un autre ordinateur

const cases = new Map();     // contexte -> { nom, appareil, i, enMulti, envoye }
const vues = new Map();      // appareil -> page affichée
const tenues = new Map();    // contexte -> appui long en cours
const eclats = new Map();    // contexte -> { genre, fin } : coche ou « RESTE APPUYÉ » pendant un instant
const cache = new Map();     // touche déjà dessinée -> image
const dernier = { bandeau: null, pub: null }; // pour faire tourner les partenaires et les spots
let alerte = '', S = null, message = null, minuterie = null, sale = true, touchee = null, memoire = {}, appris = {}, parti = false, montre = false, maj = {};
let appuye = Date.now(), perdu = Date.now(), enDirect = false, libre = false; // de quoi savoir si on peut être remplacé

const dis = (o) => lanceur.postMessage(JSON.stringify(o));
const journal = (m) => dis({ event: 'logMessage', payload: { message: `[Zapp Media Live] ${m}` } });
const casse = (m) => lanceur.postMessage({ erreur: m });
const vueDe = (appareil) => { if (!vues.has(appareil)) vues.set(appareil, { page: 'direct', rang: 0, choix: new Set(), neuf: {} }); return vues.get(appareil); };

const images = new Images(() => reveille(), () => appli.ou);
const appli = new Appli({
  etat(s) {
    if (!s && S) { perdu = Date.now(); enDirect = !!occupe(); } if (s && !S) { commence(); lanceur.postMessage({ cherche: true }); }
    S = s; if (!s) { images.vide(); signale(); return reveille(); }
    const b = s.match.banner || {}, pb = s.playback || {}, al = ((s.direct || {}).alert || {}).key || '';
    if (al !== alerte || (message && message.maj && occupe())) { alerte = al; message = null; } // une alerte arrive ou se termine : l'ancien message laisse la place
    if (b.sponsorId && b.until > appli.heure()) dernier.bandeau = b.sponsorId;
    if (pb.kind === 'ad') { const p = (s.ads || []).find((a) => a.name === pb.label); if (p) dernier.pub = p.id; }
    const la = new Set((s.clips || []).map((c) => c.id)); for (const v of vues.values()) for (const id of v.choix) if (!la.has(id)) v.choix.delete(id);
    signale(); reveille();
  },
  message: (t) => { eclats.delete(touchee); dire(t); }, // l'appli a dit non : pas de coche
  retiens, // l'adresse du PC et la clé qu'il connaît, pour la prochaine fois
  bouge: () => reveille(), actif: () => cases.size > 0, mac: MAC,
});
// Les réglages gardés par le logiciel Stream Deck. Tant qu'on ne les a pas lus, on n'écrit rien : on effacerait ce qui s'y trouve.
function retiens(o = {}) { appris = { ...appris, ...o }; if (!appli.lu || !Object.keys(appris).length) return; memoire = { ...memoire, ...appris }; appris = {}; dis({ event: 'setGlobalSettings', context: args.pluginUUID, payload: memoire }); }
function dire(t, ton) {
  const c = cases.get(touchee); if (c && c.nom !== 'regie') { journal(t); return dis({ event: 'showAlert', context: touchee }); }
  message = { texte: String(t), ton, fin: Date.now() + Math.min(9000, 2600 + String(t).length * 55) }; reveille();
}

// ---------- Se laisser remplacer par une version plus récente ----------
// Jamais pendant un direct, un enregistrement, un chrono, une lecture ou une interview, ni quand on se sert des touches.
const occupe = () => { const d = S.direct || {}; return S.bilanLive || d.stream || d.record || d.busy || S.interview || S.match.clock.running || (S.playback || {}).kind; };
function signale() {
  const t = Date.now(), repos = t - appuye, l = repos > (ESSAI ? 300 : MIN) && !tenues.size && (S ? !occupe() : t - perdu > (enDirect ? 180 * MIN : ESSAI ? 300 : 10 * MIN)) // liaison perdue en plein direct : elle va revenir
    && (repos > 10 * MIN || [...vues.values()].every((v) => v.page === 'direct' && !v.choix.size)); // une page ouverte : on la laisse un moment
  if (l !== libre) { libre = l; lanceur.postMessage({ libre }); }
}
// Rien n'est dessiné avant de savoir si l'appli est là : au démarrage, les touches gardent leur image au lieu d'afficher « OUVRE ZAPP MEDIA LIVE » un instant.
function commence() { if (montre) return; montre = true; reveille(); setTimeout(() => lanceur.postMessage({ pret: true }), ESSAI ? 400 : 1000); }
const ORDRES = {
  bat() { lanceur.postMessage({ bat: true }); signale(); }, maj(m) { maj = m; },
  enPlace() { for (const c of cases.values()) c.envoye = null; message = { texte: `Boutons mis à jour version ${version}`, ton: 'vert', fin: Infinity, maj: true }; reveille(); }, // jusqu'au premier appui
};

// ---------- Ce qu'une touche peut demander ----------
function gestes(ctx) {
  const c = cases.get(ctx), v = vueDe(c.appareil);
  return {
    cmd: (nom, donnees) => appli.cmd(nom, donnees), poster: (chemin) => appli.poste(chemin), dire,
    fait: (mot = 'C’EST FAIT') => { eclats.set(ctx, { genre: 'coche', mot, page: v.page, fin: Date.now() + 900 }); },
    aller: (page, rang = 0) => { if (v.page !== page) { v.choix = new Set(); v.forts = false; } v.page = page; v.rang = rang; }, forts: (oui) => { v.forts = oui; v.rang = 0; v.choix = new Set(); },
    neuf: (o) => { v.neuf = o ? { ...v.neuf, ...o } : {}; },
    cocher: (id) => { if (!v.choix.delete(id)) v.choix.add(id); }, decocher: () => v.choix.clear(),
    ouvrir: (p) => dis({ event: 'openUrl', payload: { url: appli.adresse(p) } }),
    profil: (oui) => dis({ event: 'switchToProfile', context: args.pluginUUID, device: c.appareil, payload: oui ? { profile: PROFIL } : {} }),
  };
}

// ---------- Le contenu de chaque touche ----------
const monde = () => ({ t: appli.heure(), heure: () => appli.heure(), loin: appli.loin, img: (u, direct) => images.prend(u, direct), ...dernier }); // les heures de l'appli sont celles de son ordinateur
function contenu(c, t, pages) {
  if (c.nom === 'ouvrir') return { fond: 'bleu', icone: 'match', titre: 'OUVRIR LA RÉGIE', appui: (a) => a.profil(true) };
  if (c.nom === 'regie') {
    let g = pages.get(c.appareil);
    if (!g) {
      const v = vueDe(c.appareil);
      g = S ? grille(S, v, monde()) : ferme(appli.situation());
      if (message && message.fin > t && S) phrase(message.texte, message.ton).forEach((k, i) => { const vrai = g[(LIGNES - 1) * COLS + i] || {}; g[(LIGNES - 1) * COLS + i] = message.maj ? { ...k, appui: () => {} } : { ...k, appui: vrai.appui, tenir: vrai.tenir, tenu: vrai.tenu, pourquoi: vrai.pourquoi, muet: vrai.eteint }; });
      pages.set(c.appareil, g);
    }
    return c.i < 0 ? null : g[c.i];
  }
  if (!S) { const o = appli.situation(); return { fond: 'vide', lignes: o.acces === 'refus' ? ['ACCÈS', 'REFUSÉ'] : o.acces ? ['AUTORISER', o.code && 'CODE ' + o.code].filter(Boolean) : o.bloque ? ['RÉSEAU LOCAL', 'À AUTORISER'] : o.loin && o.cherche ? ['JE CHERCHE', 'LE PC'] : ['OUVRE ZAPP', 'MEDIA LIVE'] }; }
  return seule(c.nom, S, vueDe(c.appareil), monde());
}
function habille(ctx, k, t) { // l'appui long en cours, la coche, « maintiens »
  const h = tenues.get(ctx), e = eclats.get(ctx);
  if (h && (!h.court || t - h.depuis > 250)) return { ...(k || {}), eteint: false, jauge: (t - h.depuis) / h.duree };
  if (e && e.fin > t && (!e.page || cases.get(ctx).nom !== 'regie' || vueDe(cases.get(ctx).appareil).page === e.page)) return e.genre === 'coche' ? { fond: 'vert', icone: 'coche', titre: e.mot } : { fond: 'nuit', icone: 'doigt', titre: 'RESTE APPUYÉ' };
  if (e) eclats.delete(ctx);
  return k;
}
const marque = (k) => JSON.stringify(k, (n, x) => (typeof x === 'function' || n === 'pourquoi' ? undefined : n === 'jauge' ? Math.round(x * 72) / 72 : x && x.href ? `${x.cle}#${x.v}` : x));
const fixe = (k) => !k || (!k.cam && k.jauge === undefined && !/:|\./.test(k.gros || '')); // à garder en mémoire : ni caméra, ni jauge, ni chrono

// ---------- Dessiner ce qui a changé ----------
function peint() {
  minuterie = null; sale = false; const t = Date.now(), pages = new Map(); images.voulues.clear();
  for (const [ctx, c] of cases) {
    if (c.enMulti) continue;
    let k; try { k = habille(ctx, contenu(c, t, pages), t); } catch (e) { casse(`${c.nom} : ${e.stack || e}`); k = { fond: 'vide' }; }
    const m = k ? marque(k) : ''; if (m === c.envoye) continue; c.envoye = m;
    let u = cache.get(m);
    if (u) cache.delete(m); else try { u = rendu.uri(touche(k)); } catch (e) { casse(`dessin : ${e.stack || e}`); continue; }
    if (fixe(k)) cache.set(m, u); if (cache.size > 420) cache.delete(cache.keys().next().value);
    dis({ event: 'setImage', context: ctx, payload: { image: u, target: 0 } });
  }
  programme(t);
}
function programme(t) { // la prochaine fois où quelque chose bougera tout seul
  if (minuterie || !cases.size) return; let d = 60000;
  if (tenues.size) d = 70;
  else if (S) {
    const pb = S.playback || {}, b = S.match.banner || {}, z = S.match.pause, la = appli.heure();
    if (S.match.clock.running) d = dixiemes(S, la) ? 100 : 200;
    if (pb.kind || b.until > la) d = Math.min(d, 200);
    if ((S.direct || {}).stream || (z && z.until)) d = Math.min(d, 250);
  }
  for (const e of eclats.values()) d = Math.min(d, Math.max(20, e.fin - t + 5));
  if (message) { if (message.fin > t) d = Math.min(d, Math.max(20, message.fin - t + 5)); else message = null; }
  minuterie = setTimeout(peint, d);
}
function reveille() { if (!montre || (sale && minuterie)) return; sale = true; clearTimeout(minuterie); minuterie = setTimeout(peint, 8); }

// une caméra à la fois, seulement si sa touche est affichée ; moins souvent quand le PC peine
let tour = 0;
setInterval(() => {
  if (!S || !S.obs.connected || !images.voulues.size) return; tour++;
  if ((S.direct || {}).pc === 'lent' && tour % 6) return;
  const l = [...images.voulues]; images.tourne([l[tour % l.length]]);
}, 900).unref();

// ---------- Les appuis ----------
function baisse(ctx) {
  const c = cases.get(ctx), t = Date.now(); if (!c) return; touchee = ctx; appuye = t; signale(); if (!S && c.nom !== 'ouvrir') return appli.maintenant(); const k = contenu(c, t, new Map()); if (!k) return; const a = gestes(ctx);
  if (k.eteint || k.muet) { if (k.pourquoi) dire(k.pourquoi); return; }
  if (c.nom === 'regie') message = null; // un vrai appui : l'explication d'avant ne sert plus
  if (k.tenir && !c.enMulti) {
    const h = { depuis: t, duree: k.tenir, faire: k.tenu, court: k.appui }; tenues.set(ctx, h);
    h.fin = setTimeout(() => { if (tenues.get(ctx) !== h) return; tenues.delete(ctx); h.faire(a); reveille(); }, k.tenir); return reveille();
  }
  const f = k.appui || k.tenu; if (f) { f(a); reveille(); }
}
function leve(ctx, doigt) { // doigt : la touche a vraiment été relâchée ; une touche qui disparaît ne déclenche rien
  const h = tenues.get(ctx); if (!h) return; clearTimeout(h.fin); tenues.delete(ctx);
  if (!h.court) eclats.set(ctx, { genre: 'maintiens', fin: Date.now() + 1300 }); else if (doigt) { touchee = ctx; h.court(gestes(ctx)); } // relâchée avant la fin : c'est l'appui court
  reveille();
}

// ---------- Le logiciel Stream Deck ----------
const RECUS = {
  willAppear(m) {
    const p = m.payload || {}, q = p.coordinates;
    cases.set(m.context, { nom: m.action.slice(ID.length + 1), appareil: m.device, i: q && q.column < COLS && q.row < LIGNES ? q.row * COLS + q.column : -1, enMulti: !!p.isInMultiAction, envoye: null }); reveille();
  },
  willDisappear(m) { leve(m.context); cases.delete(m.context); eclats.delete(m.context); },
  keyDown(m) { baisse(m.context); }, keyUp(m) { leve(m.context, true); },
  deviceDidDisconnect(m) { for (const [ctx, c] of cases) if (c.appareil === m.device) { leve(ctx); cases.delete(ctx); } },
  systemDidWakeUp() { for (const c of cases.values()) c.envoye = null; appli.verifie(); reveille(); },
  didReceiveGlobalSettings(m) { memoire = (m.payload && m.payload.settings) || {}; retiens(appli.regle(memoire) ? { cles: appli.cles } : {}); debute(); },
  sendToPlugin(m) { dis({ event: 'sendToPropertyInspector', action: m.action, context: m.context, payload: { relie: !!S, ou: appli.ou.host, ...appli.situation(), version, maj: maj.etat, suivante: maj.suivante } }); }, // le panneau d'aide demande où on en est
};
function debute() { if (parti) return; parti = true; appli.demarre(); setTimeout(commence, ESSAI ? 300 : 1500); }
async function lance() {
  await rendu.demarre(fs.readFileSync(path.join(__dirname, 'dessin.wasm'))); if (!rendu.marche) casse('moteur de dessin absent : touches envoyées en SVG');
  lanceur.on('message', (d) => {
    if (typeof d === 'object') { for (const o in d) if (ORDRES[o]) ORDRES[o](d[o]); return; }
    const m = JSON.parse(d), f = RECUS[m.event]; if (f) try { f(m); } catch (e) { casse(`${m.event} : ${e.stack || e}`); }
  });
  dis({ event: 'getGlobalSettings', context: args.pluginUUID }); setTimeout(debute, 700);
}
process.on('uncaughtException', (e) => casse(`erreur : ${e.stack || e}`)); process.on('unhandledRejection', (e) => casse(`erreur : ${(e && e.stack) || e}`));
lance();
