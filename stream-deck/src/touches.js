'use strict';
// Le dessin d'une touche : un carré de 144, aux couleurs et aux formes de Zapp Media Live
// (cases coupées en biais à 13°, étiquettes en biais, Barlow Condensed en capitales).
// Les textes sont des tracés : la même image ici et sur le Stream Deck, sans dépendre d'une police installée.
const LETTRES = require('./lettres'), ICONES = require('./icones');

const COTE = 144;
const NUIT = '#081226', BLANC = '#F4F7FF', BLEU = '#2E7BFF', JAUNE = '#FFD43B', ROUGE = '#FF3B4E', VERT = '#2BD97C', GRIS = '#9DADCF', SOMBRE = '#5A6C96';
// une famille = une couleur : [haut, bas, encre, second ton]
const FONDS = {
  bleu: ['#3C86FF', '#2168EE', '#FFFFFF', '#FFFFFF1C'],
  jaune: ['#FFDB57', '#FFCB26', NUIT, '#FFFFFF3D'],
  blanc: ['#FFFFFF', '#E3EAFB', NUIT, '#C9D6F545'],
  vert: ['#35E58A', '#22C971', NUIT, '#FFFFFF2E'],
  rouge: ['#FF4F61', '#E32B40', '#FFFFFF', '#FFFFFF1C'],
  nuit: ['#1A2F5F', '#101F41', '#FFFFFF', '#FFFFFF0B'],
  menu: ['#0F1D3B', '#0A152B', '#C3CFE9', '#FFFFFF08'],
  vide: ['#081226', '#060D1C', SOMBRE, ''],
};

// ---------- Couleurs d'équipe (même calcul que l'habillage) ----------
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), hexa = (c) => '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
const lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
function equipe(couleur) {
  const c = rgb(/^#[0-9a-f]{6}$/i.test(couleur || '') ? couleur : BLEU), clair = 1.05 / (lum(c) + 0.05) < 3.6;
  return [hexa(clair ? c : mix(c, [255, 255, 255], 0.08)), hexa(mix(c, rgb(NUIT), clair ? 0.12 : 0.3)), clair ? NUIT : '#FFFFFF', clair ? '#FFFFFF33' : '#FFFFFF14'];
}

const lab = (h) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }), f = (t) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116), y = f(0.2126 * r + 0.7152 * g + 0.0722 * b); return [116 * y - 16, 500 * (f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047) - y), 200 * (y - f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883))]; };
function proches(a, b) { // deux couleurs que l'œil confondrait à l'antenne (même règle que l'appli)
  if (![a, b].every((c) => /^#[0-9a-f]{6}$/i.test(c || ''))) return false; const p = lab(a), q = lab(b); return Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 21;
}

// ---------- Textes ----------
const f1 = (n) => String(Math.round(n * 10) / 10);
const capitales = (t) => String(t == null ? '' : t).toLocaleUpperCase('fr').replace(/[’‘]/g, "'").replace(/\s+/g, ' ').trim();
const COUPES = { PROLONGATION: 'PROLON-GATION' };
const lettre = (c) => LETTRES[c] || LETTRES[c.normalize('NFD').replace(/[\u0300-\u036f]/g, '')] || null;
const lisible = (t) => [...String(t)].filter(lettre).join('');
function largeur(t, taille) { let w = 0; for (const c of t) { const l = lettre(c); if (l) w += l[0]; } return w * taille / 1000; }
function texte(t, { x = 72, y, taille, c = '#FFFFFF', ancre = 'milieu', o = 1 }) {
  let px = ancre === 'milieu' ? x - largeur(t, taille) / 2 : ancre === 'fin' ? x - largeur(t, taille) : x, s = '';
  const k = taille / 1000;
  for (const ch of t) { const l = lettre(ch); if (!l) continue; if (l[1]) s += `<path transform="translate(${f1(px)} ${f1(y)}) scale(${k})" d="${l[1]}"/>`; px += l[0] * k; }
  return `<g fill="${c}"${o < 1 ? ` opacity="${o}"` : ''}>${s}</g>`;
}
const ajuste = (t, tailles, max) => tailles.find((s) => largeur(t, s) <= max) || 0;
function coupe(t, taille, max) { if (largeur(t, taille) <= max) return t; let s = t; while (s && largeur(s + '…', taille) > max) s = s.slice(0, -1); return s.replace(/[\s'-]+$/, '') + '…'; }
// un titre sur une ligne s'il tient en grand, sinon sur deux lignes les plus égales possible
function lignes(t, max, un, deux) {
  t = lisible(capitales(t)); t = COUPES[t] || t; const s1 = ajuste(t, un, max); if (s1 && (s1 === un[0] || !/ /.test(t))) return { taille: s1, l: [t] };
  let mieux = null;
  for (let i = 1; i < t.length; i++) {
    if (t[i - 1] !== ' ' && t[i - 1] !== '-') continue;
    const a = t.slice(0, i).trim(), b = t.slice(i).trim(), s = ajuste(largeur(a, 1) > largeur(b, 1) ? a : b, deux, max), e = Math.abs(largeur(a, 1) - largeur(b, 1));
    if (s && (!mieux || s > mieux.taille || (s === mieux.taille && e < mieux.e))) mieux = { taille: s, l: [a, b], e };
  }
  if (mieux && (!s1 || mieux.taille > s1)) return mieux;
  if (s1) return { taille: s1, l: [t] };
  if (!/ /.test(t)) { const p = ajuste(t, [29, 28, 27, 26, 25, 24, 23, 22, 21], max); if (p) return { taille: p, l: [t] }; }
  const s = deux[deux.length - 1], mots = t.split(' '); let a = '', i = 0;
  while (i < mots.length && largeur((a ? a + ' ' : '') + mots[i], s) <= max) a = (a ? a + ' ' : '') + mots[i++];
  return a ? { taille: s, l: [a, coupe(mots.slice(i).join(' '), s, max)] } : { taille: s, l: [coupe(t, s, max)] };
}

// un nom en entier : sur 1 à 4 lignes, coupé aux espaces et aux traits d'union, dans la plus grande taille possible
const TAILLES = [null, [40, 36, 33, 30, 28], [40, 36, 33, 30, 28, 26, 25, 24, 23, 22], [30, 28, 26, 25, 24, 23, 22], [25, 24, 23, 22, 21]];
function nomEntier(t, max) {
  t = lisible(capitales(t)); const bouts = t.match(/[^ -]+-?|-/g) || [t];
  const colle = (l) => l.reduce((a, b) => (a === '' || a.endsWith('-') ? a + b : a + ' ' + b), '').replace(/^[—–] | [—–]$/g, ''); // pas de tiret seul au bord d'une ligne
  const large = (l) => l.reduce((a, b) => (largeur(b, 1) > largeur(a, 1) ? b : a));
  const seul = ajuste(t, TAILLES[1], max); if (seul >= 36 || (seul && !/ /.test(t))) return { taille: seul, l: [t] };
  let mieux = seul ? { taille: seul, l: [t], n: 1 } : null;
  const decoupe = (i, l, n) => { // toutes les façons de couper en n lignes
    if (l.length === n - 1) { const x = [...l, colle(bouts.slice(i))], s = ajuste(large(x), TAILLES[n], max), e = x.reduce((a, b) => a + largeur(b, 1) ** 2 + (b.endsWith('-') ? 4 : 0), 0); if (s && (!mieux || s > mieux.taille || (s === mieux.taille && n === mieux.n && e < mieux.e))) mieux = { taille: s, l: x, n, e }; return; }
    for (let j = i + 1; j <= bouts.length - (n - 1 - l.length); j++) decoupe(j, [...l, colle(bouts.slice(i, j))], n);
  };
  for (let n = 2; n <= 4 && n <= bouts.length && !(n === 4 && mieux); n++) decoupe(0, [], n);
  if (mieux) return mieux;
  const l = bouts.length > 1 ? [colle(bouts.slice(0, -1)), bouts[bouts.length - 1]] : [t], s = ajuste(large(l), [22, 21, 20, 19, 18], max); // un mot très long : plus petit, mais en entier
  return s ? { taille: s, l } : lignes(t, max, [40, 36], [30, 28, 25, 22]);
}

// ---------- Formes ----------
const icone = (nom, { x = 72, y, t, c = '#FFFFFF', e = 2.3, o = 1 }) => `<g transform="translate(${f1(x - t / 2)} ${f1(y - t / 2)}) scale(${f1(t / 24 * 100) / 100})" fill="none" stroke="${c}" stroke-width="${e}" stroke-linecap="round" stroke-linejoin="round"${o < 1 ? ` opacity="${o}"` : ''}>${(ICONES[nom] || '').replace(/§/g, c)}</g>`;
const couleur = (c) => (c.length === 9 ? `fill="${c.slice(0, 7)}" fill-opacity="${(parseInt(c.slice(7), 16) / 255).toFixed(3)}"` : `fill="${c}"`);
// case coupée en biais (13,3°), dans le sens de l'étiquette LIVE
const biais = (x, y, w, h, c) => { const d = h * 21 / 89; return `<path d="M${f1(x + d)} ${f1(y)}H${f1(x + w)}L${f1(x + w - d)} ${f1(y + h)}H${f1(x)}Z" ${couleur(c)}/>`; };
function etiquette(t, { x = 0, y, h = 29, c = ROUGE, encre = '#FFFFFF', taille = 23, bord = false }) { // collée au bord gauche si « bord »
  const w = largeur(t, taille) + (bord ? 24 : 30), x0 = bord ? -10 : x - w / 2;
  return biais(x0, y, w + (bord ? 10 : 0), h, c) + texte(t, { x: bord ? 9 : x, y: y + h / 2 + taille * 0.35, taille, c: encre, ancre: bord ? 'debut' : 'milieu' });
}
function fond(p) {
  const [a, b, , ton] = Array.isArray(p) ? p : FONDS[p] || FONDS.vide;
  return `<defs><linearGradient id="f" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs><rect width="144" height="144" fill="url(#f)"/>`
    + (ton ? `<path d="M116 0H144V144H82Z" ${couleur(ton)}/>` : '');
}
const encreDe = (p) => (Array.isArray(p) ? p : FONDS[p] || FONDS.vide)[2];

// ---------- Une touche ----------
// { fond, icone, titre, gros, haut, sous, image:{href,w,h}, logo, fautes, limite, antenne, coche, jauge, attente, eteint }
function touche(k) {
  if (!k) return svg(`<rect width="144" height="144" fill="#04080F"/>`);
  const p = k.antenne && !k.cam ? 'rouge' : k.fond || 'nuit', c = k.encre || encreDe(p); let s = '';
  if (k.brut) return svg(k.brut);
  if (k.cam) s = camera(k);
  else {
    s = fond(p);
    if (k.image) s += photo(k.image, k.titre);
    if (k.dessin) s += k.dessin;
    else if (k.lignes) { const pas = k.grand ? 42 : 34, taille = k.taille || Math.min(99, ...k.lignes.map((l) => ajuste(l, k.grand ? [44, 40, 36, 32] : [k.lignes.length > 2 ? 27 : 30, 27, 24], 134) || 22)); s += k.lignes.map((l, i) => texte(l, { x: 72, y: 72 + taille * 0.35 + (i - (k.lignes.length - 1) / 2) * pas, taille, c })).join(''); }
    else if (k.score !== undefined) s += tele(k);
    else if (k.fautes !== undefined) s += fautes(k, c);
    else if (k.gros !== undefined) s += nombre(k, c);
    else if (k.logo || k.nom) s += embleme(k, c);
    else if (k.image) s += titre(k.titre || '', c, k.jauge === undefined ? 130 : 124).s;
    else s += picto(k, c);
  }
  if (k.onglet) s += biais(47, 6, 50, 7, k.onglet === true ? '#FFFFFF' : k.onglet);
  if (k.pastille) s += `<circle cx="121" cy="23" r="${k.pastille === true ? 9 : 17}" fill="${ROUGE}"/>` + (k.pastille === true ? '' : texte(String(k.pastille), { x: 121, y: 32, taille: 26 }));
  if (k.coche) s += `<rect x="5" y="5" width="134" height="134" rx="14" fill="none" stroke="${JAUNE}" stroke-width="10"/><circle cx="117" cy="27" r="20" fill="${JAUNE}"/>` + icone('coche', { x: 117, y: 27, t: 25, c: NUIT, e: 3.2 });
  if (k.eteint) s += '<rect width="144" height="144" fill="#050C1A" opacity=".62"/>';
  if (k.jauge !== undefined) s += `<rect y="134" width="144" height="10" fill="#050C1A" opacity=".35"/><rect y="134" width="${f1(144 * Math.max(0, Math.min(1, k.jauge)))}" height="10" fill="${k.jaugeC || '#FFFFFF'}"/>`;
  return svg(s);
}
const svg = (s) => `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="144" height="144" viewBox="0 0 144 144">${s}</svg>`;
const image = (h, x, y, w, ht) => `<image x="${f1(x)}" y="${f1(y)}" width="${f1(w)}" height="${f1(ht)}" xlink:href="${h}"/>`;

function titre(t, c, bas = 131, max = 132, une = false) { // renvoie le dessin et la hauteur libre au-dessus
  const u = une && lisible(capitales(t)), r = une ? { taille: ajuste(u, [36, 33, 30, 28, 26, 25, 24], max) || 22, l: [u] } : lignes(t, max, [36, 33, 30], [31, 29, 27, 24]), pas = r.taille * 0.96;
  return { s: r.l.map((l, i) => texte(l, { y: bas - (r.l.length - 1 - i) * pas, taille: r.taille, c })).join(''), haut: bas - (r.l.length - 1) * pas - r.taille * 0.7 };
}
function picto(k, c) {
  const t = titre(k.titre || '', c, k.jauge === undefined ? 130 : 124), seul = !k.titre, h = seul ? 144 : t.haut, taille = seul ? 76 : Math.min(66, h - 26), y = seul ? 72 : (h + (k.onglet ? 13 : 2)) / 2;
  return (k.icone ? icone(k.icone, { y, t: taille, c: k.iconeC || c }) : '') + t.s;
}
function nombre(k, c) { // un grand chiffre : score, +2, chrono, QT2
  const g = lisible(String(k.gros)), haut = k.haut ? lisible(capitales(k.haut)) : '', sous = k.sous ? lisible(capitales(k.sous)) : '';
  const tailles = (k.tailles || [104, 89, 76, 68, 60, 55, 48, 40, 34]).filter((t) => !(haut && sous) || t <= 62);
  const taille = ajuste(g, tailles, 126) || 34, y = (haut && sous ? 73 : haut ? 88 : sous ? (k.jauge === undefined ? 57 : 49) : 72) + taille * 0.35;
  let s = texte(g, { y, taille, c: k.grosC || c });
  if (haut) s += texte(coupe(haut, 24, 132), { y: sous ? 32 : 36, taille: ajuste(haut, sous ? [27, 24] : [30, 27, 24], 132) || 24, c, o: sous ? 0.8 : 1 });
  if (sous) s += k.plaque ? biais(4, k.jauge === undefined ? 104 : 94, 136, 36, k.plaque) + texte(sous, { x: 72, y: k.jauge === undefined ? 131 : 121, taille: ajuste(sous, [27, 24], 112) || 22, c: k.plaqueC || NUIT }) : texte(coupe(sous, 27, 134), { y: 129, taille: ajuste(sous, [30, 27, 24], 134) || 24, c: k.sousC || c });
  return s;
}
function tele(k) { // le score dans sa case blanche en biais, comme dans la barre à l'antenne
  const g = lisible(String(k.score)), taille = [96, 92, 88, 84, 80, 76, 72, 68, 64, 60, 56].find((t) => largeur(g, t) <= 126 - 22.65 * (1 + t * 0.7 / 96)) || 50;
  const clair = Array.isArray(k.fond) && lum(rgb(k.fond[0])) > 0.8;
  return biais(4, 24, 136, 96, clair ? NUIT : '#FFFFFF') + texte(g, { y: 72 + taille * 0.35, taille, c: clair ? '#FFFFFF' : NUIT });
}
function fautes(k, c) { // l'équipe et, dessous, ses fautes ; à la limite, la plaque passe en bleu nuit et jaune, comme à l'antenne
  const nuit = k.limite || (Array.isArray(k.fond) && lum(rgb(k.fond[0])) > 0.8), y = k.jauge === undefined ? 98 : 90, t = 'FAUTES ' + k.fautes, nom = lisible(capitales(k.titre)), n = ajuste(nom, [48, 44, 40, 36, 33, 30], 130);
  const haut = k.logo ? medaillon(k.logo, 72, 46, 40, k.logoSombre) : n ? texte(nom, { y: 46 + n * 0.35, taille: n, c }) : titre(nom, c, 80, 136).s;
  return haut + biais(4, y, 136, 38, nuit ? NUIT : '#FFFFFF') + texte(t, { y: y + 28, taille: ajuste(t, [29, 27, 24], 116) || 22, c: k.limite ? JAUNE : nuit ? '#FFFFFF' : NUIT });
}
const medaillon = (l, x, y, r, sombre) => { const q = Math.min(r * 1.48 / l.w, r * 1.48 / l.h), w = l.w * q, h = l.h * q; return `<circle cx="${x}" cy="${y}" r="${r}" fill="${sombre ? NUIT : '#FFFFFF'}"/>` + image(l.href, x - w / 2, y - h / 2, w, h); };
function embleme(k, c) { // logo d'une équipe ou d'un partenaire, ou nom d'une personne
  if (k.logo) {
    const rond = k.rond, bas = k.titre ? 100 : 144, L = rond ? 74 : 122, H = rond ? 74 : bas - 26, r = Math.min(L / k.logo.w, H / k.logo.h), w = k.logo.w * r, h = k.logo.h * r, y = bas / 2 + (rond ? 2 : 3);
    return (rond ? `<circle cx="72" cy="${y}" r="46" fill="${k.logoSombre ? NUIT : '#FFFFFF'}"/>` : k.plaqueLogo ? `<rect x="7" y="9" width="130" height="${bas - 14}" rx="8" fill="${k.logoSombre ? NUIT : '#FFFFFF'}"/>` : '') + image(k.logo.href, 72 - w / 2 * (rond ? 0.92 : 1), y - h / 2 * (rond ? 0.92 : 1), w * (rond ? 0.92 : 1), h * (rond ? 0.92 : 1)) + (k.titre ? titre(k.titre, c, k.jauge === undefined ? 133 : 126, 136, k.uneLigne).s : '');
  }
  const r = nomEntier(k.nom, 132), pas = r.taille * 0.98, n = r.l.length, sous = k.sous && n < 4 ? lisible(capitales(k.sous)) : '', y0 = (sous ? (n > 2 ? 56 : 60) : 72) - (n - 1) * pas / 2 + r.taille * 0.35;
  return r.l.map((l, i) => texte(l, { y: y0 + i * pas, taille: r.taille, c })).join('') + (sous ? texte(coupe(sous, 23, 132), { y: 129, taille: 23, c, o: 0.75 }) : '');
}
function photo(i, avecTitre) { // vignette pleine touche, assombrie en bas pour lire le titre
  const r = Math.max(COTE / i.w, COTE / i.h), w = i.w * r, h = i.h * r;
  return image(i.href, (COTE - w) / 2, (COTE - h) / 2, w, h) + (avecTitre ? `<defs><linearGradient id="o" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#050C1A" stop-opacity="0"/><stop offset=".55" stop-color="#050C1A" stop-opacity=".88"/><stop offset="1" stop-color="#050C1A" stop-opacity=".97"/></linearGradient></defs><rect y="52" width="144" height="92" fill="url(#o)"/>` : '');
}
function camera(k) { // comme dans l'appli : l'image de la caméra, CAM 2 en étiquette, rouge quand elle est à l'antenne
  const c = '#FFFFFF', t = titre(k.titre, c, 128, 126);
  return fond(k.antenne ? 'rouge' : 'bleu')
    + (k.image ? photo(k.image, true) : t.haut > 84 ? icone('cam', { y: (48 + t.haut) / 2, t: Math.min(50, t.haut - 52), c }) : '')
    + t.s
    + etiquette(`CAM ${k.cam}`, { y: 9, h: 36, taille: 30, bord: true, c: k.antenne ? ROUGE : k.image ? BLEU : '#0A152B' })
    + (k.antenne ? `<rect x="5" y="5" width="134" height="134" rx="14" fill="none" stroke="${ROUGE}" stroke-width="10"/>` : '');
}

module.exports = { touche, equipe, proches, largeur, texte, capitales, icone, nomEntier, COTE, NUIT, BLANC, BLEU, JAUNE, ROUGE, VERT, GRIS, SOMBRE };
