'use strict';
// ZAPP MEDIA LIVE — l'image « score final » avec ta photo.
// Le PC dessine tout sauf la photo, sur un fond transparent : le « calque ». Le téléphone le pose sur la photo, et renvoie l'image finie : ce que tu vois est ce que tu publies.
//  - story, 9:16 : le tableau de la carte de fin, une ligne par équipe. Rien d'écrit dans les 233 px du haut ni les 144 du bas : Instagram y pose ses boutons.
//  - publication, 4:5 : le même tableau en une seule ligne, 0,618 fois plus petit (55 et 144 px au lieu de 89 et 233).
// La photo ne couvre que le haut (« zone ») : une photo prise en largeur est bien moins coupée. Dessous, elle se fond dans la nuit, sous le score.
const fs = require('fs'), path = require('path');
const { frDate } = require('./fr');
const { Toile, teinte, largeur, ajuste, lignes, hexa, NAVY, JAUNE, BLANC } = require('./formes');

const X0 = 46, LARGE = 987, NUIT = [5, 12, 26], LOGO = [377, 95];
// haut : le tableau · ecart : entre le tableau et ce qui suit · fondu : la photo finit autant de pixels sous le haut du tableau · rang : la ligne du partenaire
const FORMATS = {
  story: { w: 1080, h: 1920, logo: 233, bas: 144, haut: 565, ecart: 55, fondu: 144, rang: 144, plaque: 377, coupe: 34, tailles: [89, 55, 34] },
  post: { w: 1080, h: 1350, logo: 46, bas: 55, haut: 202, ecart: 34, fondu: 89, rang: 89, plaque: 233, coupe: 21, tailles: [55, 34, 21] },
};

// Le tableau en une ligne : [équipe][score][score][équipe], la case du vainqueur en jaune (mêmes règles que la carte de fin)
function ligne(P0, job, y, titre, infos, { txt, D, base, forme }) {
  const H = 144, S = 34, h0 = 55, bord = 21, r = 55, eq = [job.home, job.away], y1 = y + h0 + 3, tons = [teinte(eq[0].color), teinte(eq[1].color, '#FFD43B')];
  const t = new Toile(LARGE, h0 + 3 + H), draws = [], logos = [], milieu = (haut, h, taille) => base(haut + h / 2 + taille * 0.35);
  const l = Math.round(largeur(P0, titre, 34)) + 55, inf = ajuste(P0, infos, LARGE - l - 34, [34, 21]);
  t.case(0, 0, l, h0, JAUNE, { d: 13 }).case(l - 10, 0, LARGE - l + 10, h0, NAVY, { g: 13, a: 0.95 });
  draws.push(D(0, txt('tag', titre), 34, hexa(NAVY), `${X0 + Math.round(l / 2 - 3)}-text_w/2`, milieu(y, h0, 34)), D(0, txt('infos', inf.texte), inf.taille, 'white', `${X0 + Math.round((l + LARGE) / 2)}-text_w/2`, milieu(y, h0, inf.taille)));
  const B = Math.round(largeur(P0, '0'.repeat(Math.max(2, ...eq.map((e) => String(e.score).length))), 144)) + 34, A = Math.round((LARGE - 2 * B - 10) / 2) + S / 2, x1 = A - S + 5, x2 = x1 + 2 * (B + 5);
  const ecart = eq[0].score - eq[1].score, gagnant = ecart > 0 ? 0 : ecart < 0 ? 1 : -1, dore = gagnant >= 0 && Math.hypot(...tons[gagnant].c.map((v, k) => v - JAUNE[k])) < 89;
  t.case(0, h0 + 3, A, H, [tons[0].c1, tons[0].c2, 165], { d: S }).case(x2, h0 + 3, LARGE - x2, H, [tons[1].c1, tons[1].c2, 195], { g: S });
  // les deux noms à la même taille ; un nom qui ne tient pas, à côté d'un logo par exemple : les deux noms courts
  const place = eq.map((e) => A - S - 8 - bord - (e.logoFile ? 2 * r + 13 : 0)), essais = [[55, 2], [34, 3]], range = (noms, ts) => noms.map((n, i) => lignes(P0, n, place[i], ts));
  let noms = eq.map((e) => String(e.name || e.short || '').toUpperCase()), L = range(noms, essais); if (L.some((x) => x.lignes.join('').includes('…'))) { noms = eq.map((e) => String(e.short || e.name || '').toUpperCase()); L = range(noms, essais); }
  const taille = Math.min(...L.map((x) => x.taille)), pas = taille + (taille < 55 ? 5 : 0); L = range(noms, essais.filter((x) => x[0] === taille));
  eq.forEach((e, i) => {
    const c = i === gagnant ? (dore ? BLANC : JAUNE) : dore ? NAVY : BLANC, x = x1 + i * (B + 5), cote = bord + (e.logoFile ? 2 * r + 13 : 0);
    t.case(x, h0 + 3, B + S, H, c === BLANC ? [BLANC, [223, 231, 251], 180] : c, { g: S, d: S });
    draws.push(D(0, txt('score' + i, e.score), 144, hexa(c === NAVY ? BLANC : NAVY), `${X0 + x + Math.round((B + S) / 2)}-text_w/2`, `${y1 + H / 2}-text_h/2`));
    if (e.logoFile) { const cx = i ? LARGE - bord - r : bord + r; t.rond(cx, h0 + 3 + H / 2, r, BLANC); logos.push({ file: e.logoFile, cx: X0 + cx, cy: y1 + H / 2, d: Math.round(r * 1.528) }); }
    L[i].lignes.forEach((m, k) => draws.push(D(0, txt(`nom${i}${k}`, m), taille, hexa(tons[i].encre), i ? `${X0 + LARGE - cote}-text_w` : X0 + cote, base(y1 + H / 2 + taille * 0.35 + (k - (L[i].lignes.length - 1) / 2) * pas))));
  });
  const inputs = ['-i', forme('tableau', t)]; let chain = `[1:v]format=rgba[fm];[base][fm]overlay=format=rgb:x=${X0}:y=${y},${draws.join(',')}[c0]`;
  logos.forEach((g, i) => { inputs.push('-i', g.file); chain += `;[${2 + i}:v]scale=${g.d}:${g.d}:force_original_aspect_ratio=decrease,format=rgba[lg${i}];[c${i}][lg${i}]overlay=format=rgb:x=${g.cx}-w/2:y=${g.cy}-h/2[c${i + 1}]`; });
  return { inputs, chain, out: `c${logos.length}`, bottom: y + t.h };
}

// Le calque d'un format. clips : ffmpeg, le dossier de travail et le tableau de la carte de fin (src/clips.js)
async function calque(clips, job, format, { assets, police, logo }) {
  const f = FORMATS[format], id = 'k' + Math.random().toString(16).slice(2, 10), files = [], out = path.join(clips.work, id + '.png'), P0 = path.join(assets, police);
  try {
    clips.ensureWork(); const e = { ...clips.encre(id, files), net: true }, { txt, D, base, forme } = e, part = job.sponsorFile, sig = String(job.signature || '').trim(), infos = `${job.sport || ''} · ${frDate(new Date(job.date))}`.replace(/^ · /, '');
    // de bas en haut : la marge, puis ton @ (ou la ligne du partenaire), puis le tableau
    const fin = part ? f.rang + Math.round(f.ecart * 0.618) : sig ? Math.round(f.tailles[0] * 0.94) + f.ecart : 0, y = f.h - f.bas - fin - f.haut, zone = y + f.fondu, debut = y - (f.fondu + 89);
    const fond = new Toile(f.w, f.h); for (let j = 0; j < f.h; j++) { const k = Math.max(0, Math.min(1, (j - debut) / (zone - 1 - debut))); fond.px.fill(Buffer.from([...NUIT, Math.round(255 * k * k * (3 - 2 * k))]), j * f.w * 4, (j + 1) * f.w * 4); }
    const tab = format === 'story' ? clips.tableau({ ...job, final: true }, y, 'SCORE FINAL', infos, 1, e) : ligne(P0, job, y, 'SCORE FINAL', infos, e);
    const inputs = ['-i', forme('fond', fond), ...tab.inputs], apres = ['null'], px = X0 + LARGE - f.plaque, py = tab.bottom + Math.round(f.ecart * 0.618); let n = inputs.length / 2, plus = '', sortie = 't0';
    if (sig) { const s = ajuste(P0, sig, part ? px - X0 - 233 : LARGE, part ? [55, 34, 21] : f.tailles); apres.push(D(0, txt('sig', s.texte), s.taille, 'white', part ? X0 : '(w-text_w)/2', base(part ? py + f.rang / 2 + s.taille * 0.35 : tab.bottom + f.ecart + f.tailles[0] * 0.7))); }
    if (part) {
      ['PARTENAIRE', 'DU MATCH'].forEach((m, k) => apres.push(D(0, txt('part' + k, m), 34, '0xC3CFE9', `${px - 21}-text_w`, base(py + f.rang / 2 + 12 + (k - 0.5) * 39))));
      inputs.push('-i', forme('plaque', new Toile(f.plaque, f.rang).case(0, 0, f.plaque, f.rang, BLANC, { g: f.coupe })), '-i', part); sortie = 't2';
      plus = `;[${n}:v]format=rgba[pl];[t0][pl]overlay=format=rgb:x=${px}:y=${py}[t1];[${n + 1}:v]scale=${Math.round(f.plaque * 0.764)}:${Math.round(f.rang * 0.71)}:force_original_aspect_ratio=decrease,format=rgba[sp];[t1][sp]overlay=format=rgb:x=${px + Math.round(f.plaque / 2 + f.coupe / 4)}-w/2:y=${py + f.rang / 2}-h/2[t2]`; n += 2;
    }
    inputs.push('-i', logo);
    await clips.run(['-hide_banner', '-y', ...inputs, '-filter_complex', `[0:v]null[base];${tab.chain};[${tab.out}]${apres.join(',')}[t0]${plus};[${n}:v]scale=${LOGO.join(':')}:flags=lanczos,format=rgba[zb];[${sortie}][zb]overlay=format=rgb:x=${X0}:y=${f.logo}[v]`, '-map', '[v]', '-frames:v', '1', '-pix_fmt', 'rgba', out], 60000);
    return { w: f.w, h: f.h, zone, vu: y, logo: [X0, f.logo, ...LOGO], calque: 'data:image/png;base64,' + fs.readFileSync(out).toString('base64') };
  } finally { for (const x of [...files, id + '.png']) try { fs.unlinkSync(path.join(clips.work, x)); } catch (e) { /* déjà parti */ } }
}

// largeur et hauteur d'un JPEG, lues dans son en-tête ; rien si ce n'en est pas un
function taille(b) {
  if (b.length < 4 || b.readUInt16BE(0) !== 0xFFD8) return '';
  for (let i = 2; i + 9 < b.length && b[i] === 0xFF; i += 2 + b.readUInt16BE(i + 2)) { const m = b[i + 1]; if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return `${b.readUInt16BE(i + 7)}x${b.readUInt16BE(i + 5)}`; }
  return '';
}

module.exports = { FORMATS, calque, taille };
