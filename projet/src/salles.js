'use strict';
// Les salles réglées. Chacune garde la photo de son réglage : avant chaque lecture, le tableau est suivi dans l'image ; s'il n'est plus là, il est cherché partout,
// d'abord celui de la salle choisie, puis celui des autres. La caméra peut donc prendre un coup, être posée ailleurs, ou filmer une autre salle : rien à refaire.
// Tant qu'on n'est pas sûr de l'avoir retrouvé, rien n'est lu.
const fs = require('fs'), path = require('path'), crypto = require('crypto'), ocr = require('./ocr'), rep = require('./reperage');

const SURS = ['home', 'away', 'clock']; // les nombres toujours allumés pendant un match
const MUET = 10000, PAUSE = 5000; // plus rien ne se lit depuis si longtemps : est-ce une autre salle ? ; et après avoir cherché partout pour rien, on souffle

// Une salle : { id, name, corners : où est son tableau en ce moment, zones, repere : { corners, at : sur la photo, chargee : photo prise au téléphone, aveugle : rien sur ce tableau ne permet de le reconnaître } }
class Salles {
  // liste() : toutes les salles ; choisie() : celle du match ; choisit(salle) : c'est une autre ; garde() : à écrire sur le disque
  constructor({ dossier, liste, choisie, choisit, garde }) { Object.assign(this, { dossier, liste, choisie, choisit, garde }); this.modeles = new Map(); this.ecrit = 0; this.oublie(); }
  // perdu : { depuis, images, file : salles à essayer, apres : pas de recherche avant, tours, faute : trouvé, sans la preuve des nombres } ; essai : trouvé une fois, à confirmer { salle, coins }
  // muet : depuis quand on n'y lit presque rien ; manque : depuis quand il manque un nombre
  // vus : ce que chaque nombre lu trait par trait vient de montrer, pour qu'il apprenne
  // vide : la recherche des cadres encore éteints { apres : pas avant, tour, occupe }
  oublie() { this.perdu = this.essai = null; this.muet = this.manque = this.tente = this.appris = 0; this.lignes = {}; this.vus = {}; this.vide = { apres: 0, tour: 0 }; }

  // ---------- Les photos ----------
  fichier(id) { return path.join(this.dossier, crypto.createHash('sha1').update(String(id)).digest('hex').slice(0, 20) + '.jpg'); }
  photo(s, buf, img, coins, chargee, at = Date.now()) {
    const m = rep.modele(img, coins, s.zones), vu = rep.suit(m, img, coins, true); s.repere = { corners: coins, at, ...(chargee && { chargee }), ...(!vu && { aveugle: true }) };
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
  async regle(s, { buf, coins = s.corners, chargee, at, avant }) {
    const img = ocr.decodeJpeg(buf), board = ocr.warp(img, coins); s.zones = Salles.connues(s.zones, avant); const appris = ocr.apprend(board, s.zones), lu = ocr.readZones(board, s.zones);
    for (const z of s.zones) {
      if (ocr.parTraits(z)) { const { sur, off } = lu[z.id], d = !(z.grille && (z.grille.dit || sur || off)) && await ocr.doucement(ocr.cale(board, z, z.field, s.zones)); if (d && d.ok) z.grille = d.zone.grille; } // rien ne s'y lit encore, ou les coins ont bougé : ses chiffres sont cherchés dans son cadre. Sauf si tu as dit toi-même ce qu'il affiche
      else { Object.assign(z, appris[z.id]); if (z.field === 'clock') z.dixiemes = (lu[z.id].ok && lu[z.id].value.format === 'tenths') || undefined; }
    }
    if (this.liste().includes(s)) this.photo(s, buf, img, coins, chargee, at); // réglée une deuxième fois entre-temps : cette image n'est plus la bonne
  }
  // avant : la salle telle qu'elle était. Ses coins n'ont pas été touchés (la page rend son repère) : sa photo sert toujours, et son tableau est là où la caméra l'a suivi depuis. Sinon, ou si la photo a disparu : null
  gardee(s, avant) {
    if (!Salles.meme(s, avant)) return null; s.corners = avant.corners;
    try { return { ...this.photoDe(avant), avant }; } catch (e) { return null; }
  }
  photoDe({ id, repere: { corners: coins, ...repere } }) { return { ...repere, coins, buf: fs.readFileSync(this.fichier(id)) }; }
  // Où est son tableau dans cette image ? → ses coins, ou null. Pas de photo, ou rien pour le reconnaître : là où il était, si des nombres s'y lisent
  async retrouve(s, img) {
    const m = this.modele(s); if (!m) return Object.values(ocr.readZones(ocr.warp(img, s.corners), s.zones)).some((r) => r.ok) ? s.corners : null;
    const x = rep.suit(m, img, s.corners); if (x) return x.coins; const coins = await this.cherche(m, img), y = coins && rep.suit(m, img, coins, true); return y ? y.coins : coins && ocr.preuve(ocr.warp(img, coins), s.zones, { place: m.lettre }) ? coins : null;
  }
  // Ses coins ont été repris (de → vers) : chaque cadre reste sur son nombre, là où il est dans l'image. Les quatre ont bougé : c'est la caméra, il reste à sa place sur le tableau. La place des chiffres, elle, se cherche à nouveau
  static suivent(zones, de, vers) {
    const bouge = (i) => Math.hypot(vers[i][0] - de[i][0], vers[i][1] - de[i][1]) > 0.0005, combien = [0, 1, 2, 3].filter(bouge).length; if (!combien) return zones; const nues = zones.map(({ grille, lignes, ...z }) => z); if (combien > 3) return nues;
    const plan = [[0, 0], [1, 0], [1, 1], [0, 1]], va = (h, [x, y]) => { const d = h[6] * x + h[7] * y + 1; return [(h[0] * x + h[1] * y + h[2]) / d, (h[3] * x + h[4] * y + h[5]) / d]; }, image = ocr.homography(plan, de), tableau = ocr.homography(vers, plan), borne = (v) => Math.max(0, Math.min(1, v));
    return nues.map((z) => { const p = plan.map(([a, b]) => va(tableau, va(image, [z.x + a * z.w, z.y + b * z.h]))), m = (k, i, j) => borne((p[i][k] + p[j][k]) / 2), x = m(0, 0, 3), y = m(1, 0, 1); return { ...z, x, y, w: m(0, 1, 2) - x, h: m(1, 2, 3) - y }; });
  }
  static meme(s, avant) { return !!(avant && avant.repere && s.repere && s.repere.at === avant.repere.at); }
  // Un cadre retouché oublie ce qui avait été appris de ses chiffres
  static connues(zones, s) {
    const cadre = (z) => JSON.stringify(['x', 'y', 'w', 'h', 'color', 'minBrightness', 'mode'].map((k) => z[k])), l = (s && s.zones) || [], dedans = ({ grille: g, x, y, w, h }) => g.x.some((v) => v > x && v < x + w) && Math.abs(g.y - y - h / 2) < 0.3 * h;
    return zones.map(({ clarte, lignes, grille, ...z }) => { const a = l.find((a) => a.id === z.id && cadre(a) === cadre(z)), g = (a && a.grille) || grille; return { ...z, ...(a && { clarte: a.clarte, lignes: a.lignes }), ...(g && dedans({ ...z, grille: g }) && { grille: g }) }; });
  }

  // ---------- Avant chaque lecture : où est le tableau ? ----------
  // → la salle à lire, ses coins à jour, ou null : ne rien lire
  async regarde(buf, img, now) {
    const s = this.choisie(), m = s && this.modele(s), x = m ? rep.suit(m, img, s.corners) : s && { coins: s.corners }; if (x) this.place(s, x, now); // sans photo : là où elle a été réglée
    if (x && !(this.muet && now - this.muet > MUET)) { this.perdu = this.essai = null; return s; }
    const p = this.perdu = this.perdu || { depuis: x ? this.muet : now, images: 0, file: null, apres: x ? 0 : now + 600, tours: 0 }, e = this.essai; p.images++; this.essai = null;
    if (e && this.confirme(e, buf, img, now)) return e.salle;
    if (now < p.apres || p.images < 3) return x ? s : null;
    p.file = p.file || [...(m && !x ? [s] : []), ...this.liste().filter((q) => q !== s && q.repere && !q.repere.aveugle)]; // celle du match d'abord
    const q = p.file.shift(), mq = q && this.modele(q), coins = mq && await this.cherche(mq, img); if (this.perdu !== p) return null; // pendant la recherche, la salle a changé
    if (coins) { if (ocr.preuve(ocr.warp(img, coins), q.zones, { place: mq.lettre })) this.essai = { salle: q, coins }; else if (q === s && mq.lettre) p.faute = coins; }
    if (!p.file.length) { if (!this.essai && p.faute) this.essai = { salle: s, coins: p.faute }; Object.assign(p, { file: null, faute: null, apres: now + PAUSE, tours: p.tours + 1 }); } // aucune autre salle ne convient mieux
    return x ? s : null;
  }
  async cherche(m, img) { const r = await ocr.doucement(rep.cherche(m, rep.vue(img))); return r && r.coins; }
  // Trouvé sur l'image d'avant : l'est-il encore sur celle-ci ? Un tableau avec des inscriptions doit se voir en entier, ou être prouvé par ses nombres. Tout nu, il ressemble à tous les tableaux nus : il faut la preuve, deux fois.
  confirme({ salle: s, coins }, buf, img, now) {
    const m = this.modele(s); if (!m) return false; const y = rep.suit(m, img, coins, true), c = y ? y.coins : coins, sur = ocr.preuve(ocr.warp(img, c), s.zones, { place: m.lettre }); if (!sur && !(y && m.lettre)) return false;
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
    const manque = s.zones.filter((z) => !z.lignes && !ocr.parTraits(z)); if (!manque.length || now - this.appris < 4000) return; this.appris = now;
    const a = ocr.apprend(board, s.zones); for (const z of manque) { const l = (a[z.id] || {}).lignes, v = this.lignes[z.id]; this.lignes[z.id] = l; if (l && v && l.every((y, i) => Math.abs(y - v[i]) < 0.02 * (l[1] - l[0]))) { z.lignes = l; this.garde(); } }
  }
  // Un nombre lu trait par trait apprend à quoi ressemblent ses traits, allumés et éteints : seulement quand il montre bien ce que dit l'appli. vrai : { home, away, period, clock, homeFouls, awayFouls }
  // Un même nombre n'en dit pas plus au bout de dix images : il réapprend quand il change, ou toutes les dix secondes
  retient(s, board, lu, vrai, now) {
    const siens = s.zones.filter(ocr.parTraits);
    for (const z of siens.filter((z) => z.grille)) {
      const r = lu[z.id] || {}, v = vrai[z.field], m = this.vus[z.id] = this.vus[z.id] || { n: 0, at: 0 }, juste = r.ok ? (z.field === 'clock' ? Math.abs(r.value.seconds - v) <= 1 : r.value === v) : !!r.off && v === 0, t = r.off ? ' ' : r.text;
      m.n = juste && (z.field === 'clock' || t === m.t) ? m.n + 1 : juste ? 1 : 0; m.t = t; if (m.n < 2 || now - m.at < (r.neuve || t !== m.appris ? 1500 : 10000)) continue;
      m.at = now; m.appris = t; if (ocr.retient(board, z, r)) this.neuf = true;
    }
  }
  // Un cadre posé sur un nombre encore éteint : dès qu'il s'allume, trouvé deux fois au même endroit, il est à lui. Un seul à la fois, par petits morceaux, et pas plus d'un huitième du temps : le direct passe d'abord
  async fouille(s, board, now) {
    const v = this.vide, l = s.zones.filter((z) => ocr.parTraits(z) && !z.grille); if (!l.length || v.occupe || now < v.apres) return; v.occupe = true; const t0 = Date.now();
    try {
      const z = l[v.tour++ % l.length], { ok, zone } = await ocr.doucement(ocr.cale(board, z, z.field, s.zones)); if (this.vide !== v || z.grille) return; // une autre salle, entre-temps
      const a = this.vus[z.id], b = this.vus[z.id] = ok ? zone.grille : null, fin = (g) => g.x[g.x.length - 1];
      if (a && b && Math.abs(fin(a) - fin(b)) < 0.1 * b.l && Math.abs(a.y - b.y) < 0.1 * b.h && Math.abs(a.h / b.h - 1) < 0.1) { z.grille = b; delete this.vus[z.id]; this.neuf = true; }
    } finally { v.occupe = false; v.apres = now + Math.max(1000 / l.length, 8 * (Date.now() - t0)); }
  }

  // Ce qu'il faut faire quand le tableau manque depuis un moment. main : en plein match, ce qui se note à la main en attendant
  dit(now, main) {
    const s = this.choisie(), p = this.perdu, depuis = p ? p.depuis : this.muet; if (!depuis || now - depuis < 3000) return '';
    return s && (!s.repere || Salles.nullePart(s)) ? 'Vérifie ses 4 coins sur le PC' : p && !p.tours ? 'Je le cherche…' : main || 'Salle à régler sur le PC ?';
  }
}
module.exports = { Salles };
