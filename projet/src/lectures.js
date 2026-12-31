'use strict';
// ZAPP MEDIA LIVE — les erreurs de lecture. Tu corriges à la main un nombre que l'appli lisait sur le tableau : elle garde
// l'image de ce moment, ce qu'elle a lu et ce que tu as mis. Rien ne s'affiche pendant le direct, et rien ne part tout seul.
// Une image n'est gardée que si l'appli s'est vraiment trompée : souvent, tu notes un panier avant la table, et c'est normal.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), QRCode = require('qrcode'), ocr = require('./ocr');
const MAX = 5; // images gardées : elles tiennent sur une seule planche, le tableau à sa taille
const CALME = 8, RETARD = 45, SUITE = 300; // secondes : tu as fini de toucher ; la table a eu le temps de noter ; après, une image gardée ne se discute plus
const TROU = 5000, PANIER = 7, PHI = 1.618; // plus d'image depuis ce temps : on ne sait plus ce que montre le tableau ; points marqués d'un coup, au plus
const borne = (v, a, b) => Math.max(a, Math.min(b, v)), entre = (v, a, b) => v >= Math.min(a, b) && v <= Math.max(a, b);
// Chiffres différents entre deux nombres, calés à droite : une erreur de lecture n'en change en général qu'un
const ecart = (a, b) => { const n = Math.max(String(a).length, String(b).length), [x, y] = [a, b].map((v) => String(v).padStart(n)); return [...x].filter((c, i) => c !== y[i]).length; };

class Lectures {
  // place() : le disque du PC a-t-il de la place ? garde() : la liste a changé ; infos(champ) → { nom, quand, match, version }
  constructor({ dossier, liste, place, garde, infos }) {
    Object.assign(this, { dossier, place, garde, infos }); this.u = Number(process.env.TABLO_LECT_MS) || 1000; this.file = Promise.resolve();
    this.liste = (liste || []).filter((e) => fs.existsSync(path.join(dossier, e.id + '.jpg'))); this.oublie();
  }
  // vue : la dernière image lue ; suites : pour chaque nombre, ce que l'appli y lit, depuis combien d'images, la première et la dernière ; pris : la dernière lecture passée à l'antenne ; cours : tes corrections, le temps d'en juger
  oublie() { this.vue = null; this.suites = {}; this.pris = {}; this.cours = new Map(); }
  fais(f) { this.file = this.file.then(f).catch((e) => console.log('  [erreur] image du tableau : ' + e.message)); return this.file; } // une chose à la fois ; un disque plein ou une image abîmée ne gêne jamais le direct
  pret() { return this.file; }

  // Une image du tableau vient d'être lue. lu : chaque nombre ; air : ce que l'appli affiche ; neuf : ce que cette lecture vient d'y changer
  vu(vue, lu, air, now, neuf = {}) {
    if (this.vue && now - this.vue.at > TROU) this.cours.clear();
    this.vue = { ...vue, at: now, lus: Object.fromEntries(Object.entries(lu).map(([c, r]) => [c, r.ok ? r.text : ''])) };
    for (const c in lu) { const r = lu[c], s = this.suites[c]; if (!r.ok || r.off) continue; if (s && s.v === r.value && now - s.fin < TROU) Object.assign(s, { n: s.n + 1, fin: now, der: this.vue }); else this.suites[c] = { v: r.value, n: 1, debut: now, fin: now, vue: this.vue, der: this.vue }; }
    for (const c in neuf) this.pris[c] = { v: neuf[c], vue: this.vue }; if (!this.cours.size) return;
    const sur = (c) => lu[c] && lu[c].ok, zero = sur('home') && sur('away') && !lu.home.value && !lu.away.value && air.home + air.away > 0, eteint = !Object.values(lu).some((r) => r.ok);
    for (const [c, p] of this.cours) {
      const x = this.juge(c, p, lu[c], air[c], now, zero, eteint); if (x === undefined) continue; if (!x || !x.tard) this.cours.delete(c); if (!x) continue;
      const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); if (x.tard) Object.assign(p, { garde: id, accord: 0 }); this.fais(() => this.ecris(id, c, p, x));
    }
  }
  // Tu viens de changer un nombre à la main
  corrige(c, avant, mis, now = Date.now()) {
    if (avant === mis) return; const i = this.infos(c), raison = this.liste.find((e) => e.champ === c && e.match === i.match && e.lu === mis); if (raison) this.efface(raison.id); // tu remets ce qu'elle avait lu : elle avait raison
    const s = this.suites[c], alors = s && now - s.fin < 2000 ? { s, vue: s.der } : null, p = this.cours.get(c);
    if (p && !p.garde) { if (mis === p.avant) this.cours.delete(c); else Object.assign(p, { mis, alors, touche: now, infos: i }); return; } // plusieurs touches de suite : une seule correction
    if (!this.vue || now - this.vue.at > TROU) this.cours.delete(c); else this.cours.set(c, { avant, mis, alors, infos: i, debut: now, touche: now, muet: 0, lus: 0, pris: this.pris[c] && this.pris[c].v === avant ? this.pris[c].vue : null });
  }
  // → { vue, lu } : une erreur, à garder ; false : rien à garder ; undefined : pas encore sûr. tard : gardée parce que la table n'a rien noté ; si elle finit par le faire, l'image repart
  juge(c, p, r, air, now, zero, eteint) {
    if (!r) return false; const s = this.suites[c], calme = (now - p.touche) / this.u, petit = Math.abs(p.mis - p.avant) <= PANIER, monte = p.mis > p.avant;
    if (p.garde) { if (air !== p.mis || calme > SUITE) return false; if (r.ok) p.accord = r.value === p.mis ? p.accord + 1 : 0; if (p.accord < 2) return undefined; this.efface(p.garde); return false; }
    if (zero) return calme < CALME ? undefined : false; // le tableau est déjà remis à zéro
    if (r.ok && !r.off) p.lus++; else if (!r.off) p.muet++;
    const loin = (v) => monte && v > p.mis && v <= p.mis + PANIER, attend = (v) => petit && entre(v, p.avant, p.mis); // le tableau en est déjà au panier suivant ; la table n'a peut-être pas encore tapé celui-ci
    const faux = [p.alors, s && (!p.alors || p.alors.s !== s) && { s, vue: s.vue }].filter((x) => x && x.s.n > 2 && x.s.v !== p.mis && !loin(x.s.v) && !attend(x.s.v)).sort((a, b) => ecart(a.s.v, p.mis) - ecart(b.s.v, p.mis))[0], erreur = faux && { vue: faux.vue, lu: faux.s.v };
    const vif = s && p.lus && now - s.fin < 2000;
    if (vif && s.v === p.mis && s.n > 1) return petit ? false : erreur || (p.pris ? { vue: p.pris, lu: p.avant } : false); // elle lit maintenant comme toi : s'était-elle trompée juste avant ?
    if (calme < CALME && air === p.mis) return undefined;
    if (erreur) return erreur; if (air !== p.mis || (vif && s.n > 1 && loin(s.v))) return false;
    if (vif && s.v !== p.mis && calme >= RETARD && !(attend(s.v) && (now - s.debut < RETARD * this.u || (monte && c !== 'home' && c !== 'away')))) return { vue: s.der, lu: s.v, tard: attend(s.v) }; // fautes et période : beaucoup de tables les notent bien plus tard, ou jamais
    if (!p.lus && p.muet >= 20 && now - p.debut >= RETARD * this.u) return eteint ? false : { vue: this.vue, lu: null };
    return calme > 2 * RETARD ? false : undefined;
  }

  // L'image s'arrête au bord du tableau : personne autour. À côté, le nombre en gros plan
  async ecris(id, champ, { mis, infos }, { vue, lu }) {
    const la = this.liste.filter((e) => e.match === infos.match), muettes = (l) => l.filter((e) => e.lu === null);
    if (la.some((e) => e.champ === champ && e.lu === lu && (lu === null || e.mis === mis)) || (lu === null && (muettes(la).length > 1 || this.liste.filter((e) => e.lu !== null && !e.envoyee).length >= MAX)) || !await this.place()) return;
    const img = ocr.decodeJpeg(vue.buf), X = vue.coins.map((p) => p[0] * img.w), Y = vue.coins.map((p) => p[1] * img.h), [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)], m = 0.03 * Math.min(x1 - x0, y1 - y0);
    const gx = Math.max(0, Math.floor(x0 - m)), gy = Math.max(0, Math.floor(y0 - m)), im = ocr.crop(img, { x: gx / img.w, y: gy / img.h, w: (Math.ceil(x1 + m) - gx) / img.w, h: (Math.ceil(y1 + m) - gy) / img.h });
    await fs.promises.mkdir(this.dossier, { recursive: true }); const f = (s) => path.join(this.dossier, id + s + '.jpg');
    await fs.promises.writeFile(f(''), ocr.encodeJpeg(im, 92)); await fs.promises.writeFile(f('-n'), ocr.encodeJpeg(gros(ocr.warp(img, vue.coins), vue.zones.find((z) => z.field === champ)), 88));
    for (const e of this.liste.filter((e) => e.envoyee)) await this.jette(e); while (this.liste.length >= MAX) await this.jette(muettes(this.liste)[0] || this.liste[0]);
    this.liste.push({ id, champ, lu, mis, at: Date.now(), ...infos, salle: vue.salle, w: im.w, h: im.h, coins: X.map((x, i) => [(x - gx) / im.w, (Y[i] - gy) / im.h]), zones: structuredClone(vue.zones), lus: vue.lus }); this.garde();
  }
  jette(e) { this.liste = this.liste.filter((x) => x !== e); return Promise.all(['', '-n'].map((s) => fs.promises.unlink(path.join(this.dossier, e.id + s + '.jpg')).catch(() => {}))); }
  efface(id) { return this.fais(async () => { const l = this.liste.filter((e) => id === true || e.id === id); if (!l.length) return; await Promise.all(l.map((e) => this.jette(e))); this.garde(); }); } // true : toutes
  envoyees() { for (const e of this.liste) e.envoyee = e.envoyee || Date.now(); this.garde(); }
  fichier(nom) { const m = /^([a-z0-9]+)(-n)?\.jpg$/.exec(nom); return m && this.liste.some((e) => e.id === m[1]) ? path.join(this.dossier, nom) : ''; }
  publicState() { return this.liste.map(({ id, champ, lu, mis, at, nom, quand, salle, w, h, envoyee }) => ({ id, champ, lu, mis, at, nom, quand, salle, w, h, ...(envoyee && { envoyee }) })); }
}

function gros(board, z) {
  let w = 1.3 * z.w * board.w, h = 1.3 * z.h * board.h; if (w < PHI * h) w = PHI * h; else h = w / PHI; const k = Math.min(1, board.w / w, board.h / h); w *= k; h *= k;
  return ocr.crop(board, { x: borne((z.x + z.w / 2) * board.w - w / 2, 0, board.w - w) / board.w, y: borne((z.y + z.h / 2) * board.h - h / 2, 0, board.h - h) / board.h, w: w / board.w, h: h / board.h });
}

// ---------- L'image à envoyer ----------
// Une seule, de 2000 points au plus : au-delà, les messageries la réduisent. Deux colonnes, chaque tableau à sa taille, puis un code carré :
// le réglage de la salle. Avec lui, la lecture se refait telle qu'elle était, et se corrige sur le vrai tableau.
const COTE = 2000, BORD = 34, TETE = 89, LEGENDE = 76, LARGE = (COTE - 3 * BORD) / 2, POIDS = 2500;
// La taille 23 n'est jamais prise : le lecteur d'outils/relire.js se trompe sur celle-là, et sur elle seule (jsQR 1.4.0, une faute dans sa table)
const carre = (donnees) => [{ data: donnees, mode: 'byte' }], niveau = (donnees) => { const o = { errorCorrectionLevel: 'L' }; return QRCode.create(carre(donnees), o).version === 23 ? { ...o, version: 24 } : o; };
function planche(liste) {
  const n = liste.length, rangs = Math.ceil((n + 1) / 2), haut = Math.floor((COTE - TETE - BORD) / rangs) - LEGENDE; if (!n) return null;
  const images = liste.map((e) => { const k = Math.min(1, LARGE / e.w, haut / e.h); return { id: e.id, w: Math.round(e.w * k), h: Math.round(e.h * k) }; }), l = Math.max(610, ...images.map((i) => i.w)), x = (i) => BORD + (i % 2) * (l + BORD); let y = TETE;
  images.forEach((o, i) => { Object.assign(o, { x: x(i), y }); if (i % 2) y += Math.max(o.h, images[i - 1].h) + LEGENDE; });
  // Une salle peut avoir beaucoup appris : ses exemples de chiffres d'abord, puis les salles les plus anciennes, laissent la place aux autres
  const salles = [...new Set(liste.map((e) => JSON.stringify(e.zones)))], court = (o, sans) => JSON.stringify(o, (k, v) => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : sans && k === 'samples' ? undefined : v));
  const essai = (dehors, sans) => zlib.deflateRawSync(court({ v: 1, b: liste[n - 1].version, w: 2 * l + 3 * BORD, s: salles.slice(dehors).map((s) => JSON.parse(s)), i: liste.map((e, i) => ({ r: [images[i].x, images[i].y, images[i].w, images[i].h], c: e.coins, f: e.champ, l: e.lu, m: e.mis, s: salles.indexOf(JSON.stringify(e.zones)) - dehors, t: e.lus })) }, sans), { level: 9 });
  let donnees = essai(0); for (let d = 0; donnees.length > POIDS && d <= salles.length; d++) donnees = essai(d, true);
  const m = QRCode.create(carre(donnees), niveau(donnees)).modules.size + 8, point = Math.min(6, Math.floor(Math.min(haut, l) / m)), code = { x: x(n), y, w: point * m, h: point * m, point }, bas = Math.max(code.y + code.h, n % 2 ? images[n - 1].y + images[n - 1].h : 0);
  return { w: 2 * l + 3 * BORD, h: bas + LEGENDE + BORD, images, code, donnees, bord: BORD, tete: TETE, legende: LEGENDE };
}
const dessineCode = (p) => QRCode.toDataURL(carre(p.donnees), { ...niveau(p.donnees), margin: 4, scale: p.code.point, color: { dark: '#050C1A', light: '#FFFFFF' } });

module.exports = { Lectures, planche, dessineCode };
