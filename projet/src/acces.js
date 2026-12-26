'use strict';
// Qui peut piloter le direct ? Le PC lui-même, et les appareils autorisés une fois : en scannant le QR code du PC, ou d'un toucher sur « Autoriser ».
// Chaque appareil garde sa clé secrète dans un cookie ; ici, on n'en retient que l'empreinte. Un inconnu du même Wi-Fi n'obtient qu'une page d'attente.
const crypto = require('crypto'), net = require('net');
const MIN = 60000, ACCUEIL = 3 * MIN, SILENCE = 10 * MIN, EN_ATTENTE = 3, LIAISONS = 12, MAX = 40; // LIAISONS : par appareil inconnu
const CLE = /^[\w-]{32}$/, hasard = (n) => crypto.randomBytes(n).toString('base64url'), empreinte = (k) => crypto.createHash('sha256').update(k).digest('hex');
const adresse = (req) => String(req.socket.remoteAddress || '').replace(/^::ffff:/, '');
const navigateur = (req) => String(req.headers['user-agent'] || ''), obs = (req) => /OBS\//.test(navigateur(req));
// Les boutons Stream Deck ne disent ni d'où ils viennent, ni quel navigateur ils sont. Une page web le dit toujours : elle ne peut pas se faire passer pour eux.
const machine = (req) => !req.headers.origin && !navigateur(req);

// Le PC lui-même, par localhost ou par sa propre adresse réseau (lien d'habillage copié dans OBS) : il se parle alors de lui à lui. Un site web peut détourner son adresse vers ce PC, mais il garde son nom dans « Host » : on n'accepte qu'une adresse chiffrée ou un nom sans point (localhost, le nom du PC).
function local(req) {
  const ip = adresse(req); if (ip !== '::1' && !ip.startsWith('127.') && req.socket.remoteAddress !== req.socket.localAddress) return false;
  const h = String(req.headers.host || '').replace(/:\d+$/, '').replace(/^\[|\]$/g, ''); return !!net.isIP(h) || !h.includes('.');
}
function nomDe(req) {
  const ua = navigateur(req), n = String(req.headers['x-zapp-nom'] || '');
  if (machine(req)) return /^[\p{L}\d ()-]{2,34}$/u.test(n) ? n : 'Stream Deck';
  return obs(req) ? 'OBS d’un autre PC' : /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Téléphone Android' : /Macintosh/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'PC Windows' : 'Ordinateur';
}
const dansQuoi = (req) => { const ua = navigateur(req); return obs(req) ? '' : (/Edg|OPR\/|Firefox|FxiOS|Chrome|CriOS|Safari\//.exec(ua) || [''])[0].replace(/^Edg$/, 'Edge').replace('OPR/', 'Opera').replace('FxiOS', 'Firefox').replace('CriOS', 'Chrome').replace('/', '') || (/iPhone|iPad/.test(ua) ? 'Icône de l’accueil' : ''); }; // deux entrées « iPhone » : on sait laquelle est laquelle
// L'antenne montrée dans un cadre de l'appli : c'est à la page autour d'entrer, le cadre suivra.
const cadre = (req) => { try { const u = new URL(req.headers.referer); return u.host === req.headers.host && !u.pathname.startsWith('/overlay'); } catch (e) { return false; } };
const cookie = (req) => (/(?:^|;\s*)zapp=([\w-]{32})(?:;|$)/.exec(req.headers.cookie || '') || [])[1];

const BIENVENUE = { type: 'acces', etat: 'ok' }; // aux boutons : votre clé est retenue

class Acces {
  // ancien : l'appli servait déjà avant d'avoir cette protection ; build : l'empreinte des pages, pour recharger celles restées ouvertes
  constructor({ lit, ecrit, change, ancien, build }) {
    const d = lit('appareils', null), t = Date.now();
    this.d = d && Array.isArray(d.liste) ? d : { neuf: ancien ? t + ACCUEIL : 0, liste: [] };
    Object.assign(this, { ecrit, change, build, qr: hasard(9), demandes: new Map(), silences: new Map(), inconnus: new Map() }); if (!d) ecrit('appareils', this.d);
  }
  garde() { this.ecrit('appareils', this.d); this.change(); }

  // ---------- Reconnaître ----------
  cles(req) { const q = /[?&]cle=([\w-]+)/.exec(req.url); return [cookie(req), q && q[1]].filter(Boolean); } // l'adresse sert à l'icône de l'écran d'accueil et à la liaison en direct
  // rend l'appareil, ou rien pour un inconnu
  sait(req) {
    if (local(req)) return { id: '' };
    const l = this.cles(req).filter((k) => CLE.test(k)); for (const cle of l) { const h = empreinte(cle), x = this.d.liste.find((y) => y.h === h); if (x) return { id: x.id, x, cle }; }
    if (!machine(req)) return null; const x = this.d.liste.find((y) => y.adresse === adresse(req)); if (!x) return null; // anciens boutons Stream Deck : reconnus à leur adresse
    if (l[0]) { Object.assign(x, { h: empreinte(l[0]), nom: nomDe(req) }); delete x.adresse; this.garde(); } // ils viennent de se mettre à jour : leur clé remplace l'adresse
    return { id: x.id, x };
  }
  // Avant de donner leur clé, les boutons Stream Deck demandent au PC de prouver qu'il la connaît. Il répond sans la dire, et son adresse compte dans le calcul : un faux serveur du même Wi-Fi ne peut ni répondre, ni faire suivre la question.
  preuves(req) {
    const q = (/[?&]defi=([\w-]{32})(?:&|$)/.exec(req.url) || [])[1], ici = String(req.socket.localAddress || '').replace(/^::ffff:/, '');
    return q && this.d.liste.filter((x) => x.h && !x.web).map((x) => crypto.createHmac('sha256', x.h).update(`${q}|${ici}`).digest('base64url'));
  }
  // Juste après la mise à jour, les appareils déjà utilisés sont reconnus tout seuls ; passé trois minutes, seulement le premier téléphone ou ordinateur.
  libre(web) { const n = this.d.neuf, t = Date.now(); return !!n && ((t < n && n - t <= ACCUEIL) || (web && !this.d.liste.some((x) => x.web))); }
  // Une page demandée : { ok, cle, id }, sans clé pour un cadre inconnu. Jamais une clé proposée par l'adresse si elle n'est pas déjà connue : quelqu'un d'autre pourrait l'avoir choisie.
  page(req, antenne) {
    const s = this.sait(req); if (s) return { ok: true, cle: s.cle, id: s.id }; if (antenne && cadre(req)) return { ok: false };
    if (!this.cles(req).includes(this.qr) && !this.libre(!antenne)) return { ok: false, cle: cookie(req) || hasard(24) };
    const cle = hasard(24), x = this.ajoute({ h: empreinte(cle), nom: nomDe(req), dans: dansQuoi(req), web: !obs(req) }), l = this.cles(req).map(empreinte);
    for (const d of [...this.demandes.values()]) if (l.includes(d.h)) { this.prend(d.id); d.liaisons.forEach((entre) => entre(x)); this.change(); } // il attendait déjà : plus besoin de répondre
    return { ok: true, cle, id: x.id };
  }
  vu(x) { const t = Date.now(); if (x && t - x.vu > SILENCE) { x.vu = t; this.garde(); } }

  // ---------- Ajouter, retirer ----------
  ajoute({ h, nom, dans, web, ip }) {
    const t = Date.now(), x = { id: hasard(6), nom, dans: dans || '', web: !!web, le: t, vu: t, ...(h ? { h } : { adresse: ip }) }, l = this.d.liste;
    l.push(x); if (l.length > MAX) l.splice(l.reduce((a, y, i) => (y.vu < l[a].vu ? i : a), 0), 1);
    if (web && t > this.d.neuf) this.d.neuf = 0; this.garde(); return x;
  }
  retire(id) {
    const x = this.d.liste.find((y) => y.id === id); if (!x) throw new Error('Cet appareil n’est plus dans la liste');
    this.d.liste = this.d.liste.filter((y) => y !== x); this.d.neuf = 0; this.silences.set(x.h || x.adresse, x.h ? Infinity : Date.now() + SILENCE); this.garde();
  }
  tait(k) { return this.silences.get(k) > Date.now(); }

  // ---------- Demander ----------
  // Un inconnu ouvre une liaison : il attend, avec un code affiché chez lui et chez nous. entre() l'accueille si on dit oui.
  attend(ws, req, entre) {
    const m = machine(req), k = this.cles(req).find((x) => CLE.test(x)), h = k && empreinte(k), ip = adresse(req), dis = (o) => { if (ws.readyState === 1) ws.send(JSON.stringify(o)); };
    const n = (this.inconnus.get(ip) || 0) + 1; if (n > LIAISONS) return ws.terminate(); // des centaines de liaisons étoufferaient l'appli
    this.inconnus.set(ip, n); ws.on('close', () => { const r = this.inconnus.get(ip) - 1; if (r) this.inconnus.set(ip, r); else this.inconnus.delete(ip); });
    if (!m && !/[?&]cle=/.test(req.url)) { // page ouverte avant la mise à jour, elle ne présente pas de clé : dès qu'elle voit la version changer, elle se recharge
      const annonces = [], annonce = (build, ms) => annonces.push(setTimeout(() => dis({ type: 'state', state: { build } }), ms).unref()), recharge = (ms) => { annonces.splice(0).forEach(clearTimeout); annonce(this.build, ms); annonce('avant', ms + 5000); }; // la seconde annonce ne sert qu'à une page qui n'avait encore reçu aucune version
      // L'appli d'abord (elle se présente en arrivant) : l'aperçu qu'elle contient s'en va avec elle. Rechargé de son côté, il frapperait à la porte en même temps, et l'appareil serait compté deux fois.
      let appli = false; recharge(8000); ws.on('message', (b) => { if (appli || !/"role":"app"/.test(b)) return; appli = true; recharge(0); }); return;
    }
    if (m && this.libre(false)) { dis(BIENVENUE); return entre(this.ajoute({ h, ip, nom: nomDe(req) })); }
    const ping = (b) => { let o; try { o = JSON.parse(b); } catch (e) { return; } if (o && o.type === 'ping') dis({ type: 'pong', t: o.t, now: Date.now() }); }; ws.on('message', ping);
    if (this.tait(h) || this.tait(ip)) return dis({ type: 'acces', etat: 'refus' });
    const qui = h || ip; let d = [...this.demandes.values()].find((x) => x.qui === qui);
    if (!d) {
      if (this.demandes.size >= EN_ATTENTE) return dis({ type: 'acces', etat: 'plein' });
      d = { id: hasard(6), qui, h, ip, m, nom: nomDe(req), dans: dansQuoi(req), web: !m && !obs(req), code: String(crypto.randomInt(1000, 10000)), liaisons: new Map() }; this.demandes.set(d.id, d); this.change();
      console.log(`   • ${d.nom} veut se connecter${h ? ` (code ${d.code})` : ''} : réponds sur la page du PC ou sur ton téléphone.`);
    }
    clearTimeout(d.fin); d.liaisons.set(ws, (x) => { ws.off('message', ping); dis(BIENVENUE); if (m) entre(x); }); dis({ type: 'acces', etat: 'attente', code: d.code });
    ws.on('close', () => { d.liaisons.delete(ws); if (!d.liaisons.size && this.demandes.has(d.id)) d.fin = setTimeout(() => { this.demandes.delete(d.id); this.change(); }, h ? 8000 : 90000); }); // d'anciens boutons ne se représentent que toutes les minutes
  }
  prend(id) { const d = this.demandes.get(id); if (!d) throw new Error('Cette demande n’est plus là'); this.demandes.delete(id); clearTimeout(d.fin); return d; }
  oui(id) { const d = this.prend(id), x = this.ajoute(d); for (const entre of d.liaisons.values()) entre(x); }
  non(id) { const d = this.prend(id); const t = Date.now() + SILENCE; this.silences.set(d.qui, d.m ? t : Infinity); this.silences.set(d.ip, t); for (const ws of d.liaisons.keys()) if (ws.readyState === 1) ws.send('{"type":"acces","etat":"refus"}'); this.change(); }

  etat(la) { return { demandes: [...this.demandes.values()].map((d) => ({ id: d.id, nom: d.nom, dans: d.dans, code: d.h ? d.code : '', adresse: d.ip })), appareils: this.d.liste.map((x) => ({ id: x.id, nom: x.nom, dans: x.dans, vu: x.vu, la: la.has(x.id) })) }; }
}
module.exports = { Acces, BIENVENUE, machine, CLE, COOKIE: (k) => `zapp=${k}; Path=/; Max-Age=34560000; HttpOnly; SameSite=Lax` }; // 400 jours : le plus long qu'un navigateur accepte, renouvelé à chaque ouverture
