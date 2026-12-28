'use strict';
// Les salles réglées. Chacune garde la photo de son réglage : avant chaque lecture, le tableau est suivi dans l'image ; s'il n'est plus là, il est cherché partout,
// d'abord celui de la salle choisie, puis celui des autres. La caméra peut donc prendre un coup, être posée ailleurs, ou filmer une autre salle : rien à refaire.
// Tant qu'on n'est pas sûr de l'avoir retrouvé, rien n'est lu.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), ocr = require('./ocr'), rep = require('./reperage');

const SURS = ['home', 'away', 'clock']; // les nombres toujours allumés pendant un match
const MUET = 10000, PAUSE = 5000; // plus rien ne se lit depuis si longtemps : est-ce une autre salle ? ; et après avoir cherché partout pour rien, on souffle
const souffle = () => new Promise((r) => setImmediate(r)); // entre deux morceaux de la recherche, le direct passe

// Une salle : { id, name, corners : où est son tableau en ce moment, zones, repere : { corners, at : sur la photo, chargee : photo prise au téléphone, aveugle : rien sur ce tableau ne permet de le reconnaître } }
class Salles {
  // liste() : toutes les salles ; choisie() : celle du match ; choisit(salle) : c'est une autre ; garde() : à écrire sur le disque
  constructor({ dossier, liste, choisie, choisit, garde }) { Object.assign(this, { dossier, liste, choisie, choisit, garde }); this.modeles = new Map(); this.ecrit = 0; this.oublie(); }
  // perdu : { depuis, images, file : salles à essayer, apres : pas de recherche avant, tours, faute : trouvé, sans la preuve des nombres } ; essai : trouvé une fois, à confirmer { salle, coins }
  // muet : depuis quand on n'y lit presque rien ; manque : depuis quand il manque un nombre
  oublie() { this.perdu = this.essai = null; this.muet = this.manque = this.tente = this.appris = 0; this.lignes = {}; }

  // ---------- Les photos ----------
  fichier(id) { return path.join(this.dossier, crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 20) + '.jpg'); }
  photo(s, buf, img, coins, chargee, at = Date.now()) {
    const m = rep.modele(img, coins, s.zones), vu = rep.suit(m, rep.vue(img, 480), coins, true); s.repere = { corners: coins, at, ...(chargee && { chargee }), ...(!vu && { aveugle: true }) };
    if (vu) this.modeles.set(s.id, m); else this.modeles.delete(s.id);
    try { fs.mkdirSync(this.dossier, { recursive: true }); fs.writeFileSync(this.fichier(s.id), buf); } catch (e) { /* disque plein : elle sera reprise au prochain démarrage */ }
  }
  modele(s) {
    const m = this.modeles.get(s.id); if (m || !s.repere || s.repere.aveugle) return m;
    try { this.modeles.set(s.id, rep.modele(ocr.decodeJpeg(fs.readFileSync(this.fichier(s.id))), s.repere.corners, s.zones)); } catch (e) { delete s.repere; } // photo abîmée ou effacée : comme une salle sans photo
    return this.modeles.get(s.id);
  }
  supprime(id) { this.modeles.delete(id); this.oublie(); try { fs.unlinkSync(this.fichier(id)); } catch (e) { /* pas de photo */ } }

  // Au réglage : la photo de la salle, la lumière et la place de chaque chiffre
  regle(s, { buf, coins = s.corners, chargee, at, avant }) {
    const img = ocr.decodeJpeg(buf), board = ocr.warp(img, coins); s.zones = Salles.connues(s.zones, avant); const appris = ocr.apprend(board, s.zones), lu = ocr.readZones(board, s.zones);
    for (const z of s.zones) { Object.assign(z, appris[z.id]); if (z.field === 'clock') z.dixiemes = (lu[z.id].ok && lu[z.id].value.format === 'tenths') || undefined; }
    this.photo(s, buf, img, coins, chargee, at);
  }
  // avant : la salle telle qu'elle était. Ses coins n'ont pas été touchés (la page rend son repère) : sa photo sert toujours, et son tableau est là où la caméra l'a suivi depuis. Sinon, ou si la photo a disparu : null
  gardee(s, avant) {
    if (!Salles.meme(s, avant)) return null; s.corners = avant.corners;
    try { const { corners: coins, ...repere } = avant.repere; return { ...repere, coins, avant, buf: fs.readFileSync(this.fichier(s.id)) }; } catch (e) { return null; }
  }
  static meme(s, avant) { return !!(avant && avant.repere && s.repere && s.repere.at === avant.repere.at); }
  // Un cadre retouché oublie ce qui avait été appris de ses chiffres
  static connues(zones, s) {
    const cadre = (z) => JSON.stringify(['x', 'y', 'w', 'h', 'color', 'minBrightness'].map((k) => z[k])), l = (s && s.zones) || [];
    return zones.map(({ clarte, lignes, ...z }) => { const a = l.find((a) => a.id === z.id && cadre(a) === cadre(z)); return a ? { ...z, clarte: a.clarte, lignes: a.lignes } : z; });
  }

  // ---------- Avant chaque lecture : où est le tableau ? ----------
  // → la salle à lire, ses coins à jour, ou null : ne rien lire
  async regarde(buf, img, now) {
    const s = this.choisie(), m = s && this.modele(s), v = rep.vue(img, 480), x = m ? rep.suit(m, v, s.corners) : s && { coins: s.corners }; if (x) this.place(s, x, now); // sans photo : là où elle a été réglée
    if (x && !(this.muet && now - this.muet > MUET)) { this.perdu = this.essai = null; return s; }
    const p = this.perdu = this.perdu || { depuis: x ? this.muet : now, images: 0, file: null, apres: x ? 0 : now + 600, tours: 0 }, e = this.essai; p.images++; this.essai = null;
    if (e && this.confirme(e, buf, img, v, now)) return e.salle;
    if (now < p.apres || p.images < 3) return x ? s : null;
    p.file = p.file || [...(m && !x ? [s] : []), ...this.liste().filter((q) => q !== s && q.repere && !q.repere.aveugle)]; // celle du match d'abord
    const q = p.file.shift(), mq = q && this.modele(q), coins = mq && await this.cherche(mq, img); if (this.perdu !== p) return null; // pendant la recherche, la salle a changé
    if (coins) { if (ocr.preuve(ocr.warp(img, coins), q.zones, { place: mq.lettre })) this.essai = { salle: q, coins }; else if (q === s && mq.lettre) p.faute = coins; }
    if (!p.file.length) { if (!this.essai && p.faute) this.essai = { salle: s, coins: p.faute }; Object.assign(p, { file: null, faute: null, apres: now + PAUSE, tours: p.tours + 1 }); } // aucune autre salle ne convient mieux
    return x ? s : null;
  }
  async cherche(m, img) { const g = rep.cherche(m, rep.vue(img)); for (;;) { const r = g.next(); if (r.done) return r.value && r.value.coins; await souffle(); } }
  // Trouvé sur l'image d'avant : l'est-il encore sur celle-ci ? Un tableau avec des inscriptions doit se voir en entier, ou être prouvé par ses nombres. Tout nu, il ressemble à tous les tableaux nus : il faut la preuve, deux fois.
  confirme({ salle: s, coins }, buf, img, v, now) {
    const m = this.modele(s); if (!m) return false; const y = rep.suit(m, v, coins, true), c = y ? y.coins : coins, sur = ocr.preuve(ocr.warp(img, c), s.zones, { place: m.lettre }); if (!sur && !(y && m.lettre)) return false;
    if (s !== this.choisie()) this.choisit(s); this.oublie(); this.place(s, { coins: c, bouge: true }, now);
    if (sur && !m.lettre) for (const z of s.zones) Object.assign(z, sur[z.id] || { lignes: undefined }); // retrouvé d'un peu moins près : la place des chiffres est reprise ici
    if (sur && !y && (!m.lettre || s.repere.chargee)) this.photo(s, buf, img, c); return true;
  }
  place(s, { coins, bouge }, now) { s.corners = coins; if (bouge) this.neuf = true; if (this.neuf && now - this.ecrit > 10000) { this.neuf = false; this.ecrit = now; this.garde(); } }

  // ---------- Après chaque lecture : que nous apprend-elle ? ----------
  // → false : ne pas s'y fier
  lit(s, buf, img, board, lu, now) {
    const surs = s.zones.filter((z) => SURS.includes(z.field)), ok = (z) => lu[z.id] && lu[z.id].ok, lus = surs.filter(ok).length, { repere } = s, nullePart = Salles.nullePart(s); if (!surs.length || (repere && repere.aveugle && !nullePart)) return !nullePart;
    // Réglée avant que l'appli garde des photos : tant que rien ne prouve qu'elle est bien placée, la caméra a pu bouger depuis, et elle lirait à côté
    const neuve = !repere || repere.chargee, placee = !nullePart && (!!repere || surs.some((z) => !z.color));
    this.muet = placee && lus >= Math.min(2, surs.length) ? 0 : this.muet || now; this.manque = lus === surs.length ? 0 : this.manque || now;
    if (!neuve && !this.muet) this.complete(s, board, now);
    if ((!neuve && !this.manque) || now - this.tente < (this.manque && now - this.manque > MUET ? PAUSE : 1000)) return placee; this.tente = now;
    const sur = ocr.preuve(board, s.zones, { place: placee }); if (!sur) return placee;
    if (neuve) { for (const z of s.zones) Object.assign(z, sur[z.id]); this.photo(s, buf, img, s.corners); this.garde(); } // cette image de la caméra devient sa photo
    else if (now - this.manque > 2000 && s.zones.some((z) => sur[z.id] && !ok(z))) { const nue = !this.modele(s).lettre; for (const z of s.zones) if (sur[z.id]) { const { lignes, ...lumiere } = sur[z.id]; Object.assign(z, lumiere, nue && { lignes }); } this.garde(); } // l'image est bien plus sombre, ou plus claire, qu'au réglage
    return true;
  }
  // Préparée sur une photo chargée où rien ne permet de reconnaître son tableau : on ne sait pas où il est dans l'image de la caméra
  static nullePart(s) { return !!(s.repere && s.repere.chargee && s.repere.aveugle); }
  // Les chiffres qui ne disaient pas encore où ils sont (éteints au réglage, ou un « 1 ») : appris pendant le match, s'ils le redisent quatre secondes plus tard
  complete(s, board, now) {
    const manque = s.zones.filter((z) => !z.lignes); if (!manque.length || now - this.appris < 4000) return; this.appris = now;
    const a = ocr.apprend(board, s.zones); for (const z of manque) { const l = (a[z.id] || {}).lignes, v = this.lignes[z.id]; this.lignes[z.id] = l; if (l && v && l.every((y, i) => Math.abs(y - v[i]) < 0.02 * (l[1] - l[0]))) { z.lignes = l; this.garde(); } }
  }

  // Ce qu'il faut faire quand le tableau manque depuis un moment. main : en plein match, ce qui se note à la main en attendant
  dit(now, main) {
    const s = this.choisie(), p = this.perdu, depuis = p ? p.depuis : this.muet; if (!depuis || now - depuis < 3000) return '';
    return s && (!s.repere || Salles.nullePart(s)) ? 'Vérifie ses 4 coins sur le PC' : p && !p.tours ? 'Je le cherche…' : main || 'Salle à régler sur le PC ?';
  }
}
module.exports = { Salles };
