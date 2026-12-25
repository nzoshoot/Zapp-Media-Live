'use strict';
// Les images de l'appli (caméras, logos, vignettes) : téléchargées une fois, gardées, mesurées, puis glissées dans les touches.
const http = require('http'), rendu = require('./rendu');
const ICI = { host: '127.0.0.1', port: Number(process.env.ZAPP_PORT) || 8787 };

function mesure(b) { // largeur et hauteur d'un PNG ou d'un JPEG
  if (b.length > 24 && b.readUInt32BE(0) === 0x89504E47) return { type: 'png', w: b.readUInt32BE(16), h: b.readUInt32BE(20) };
  if (b.length > 4 && b.readUInt16BE(0) === 0xFFD8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xFF) { i++; continue; }
      const m = b[i + 1]; if (m === 0xFF) { i++; continue; }
      if (m >= 0xC0 && m <= 0xCF && ![0xC4, 0xC8, 0xCC].includes(m)) return { type: 'jpeg', h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
      if (m === 0xD8 || m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { i += 2; continue; }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return null;
}
function telecharge(chemin, ou = ICI) {
  return new Promise((ok) => {
    const r = http.get({ ...ou, path: chemin, timeout: 4000 }, (res) => {
      if (res.statusCode !== 200) { res.resume(); return ok(null); }
      const l = []; let n = 0;
      res.on('data', (c) => { n += c.length; if (n > 6e6) { r.destroy(); ok(null); } else l.push(c); });
      res.on('end', () => { const b = Buffer.concat(l), m = mesure(b); ok(m && m.w && m.h ? { href: `data:image/${m.type};base64,${b.toString('base64')}`, w: m.w, h: m.h, cle: chemin } : null); });
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => ok(null));
  });
}

class Images {
  constructor(change, ou = () => ICI) { this.change = change; this.ou = ou; this.garde = new Map(); this.voulues = new Set(); this.minuterie = null; }
  // rend l'image si elle est là, sinon la demande et rend « rien » en attendant
  prend(chemin, direct) {
    if (!chemin || !String(chemin).startsWith('/')) return null;
    if (direct) this.voulues.add(chemin);
    const g = this.garde.get(chemin);
    if (g) { if (g.img || g.enCours) return g.img || null; if (Date.now() - g.a < 15000) return null; }
    this.cherche(chemin); return null;
  }
  async cherche(chemin) {
    const g = this.garde.get(chemin) || { img: null, a: 0 }; if (g.enCours) return; g.enCours = true; this.garde.set(chemin, g);
    const img = await telecharge(chemin, this.ou()); g.enCours = false; g.a = Date.now();
    const neuf = (img && img.href) !== (g.img && g.img.href); if (img) { img.v = neuf ? (g.v = (g.v || 0) + 1) : g.v; img.clair = chemin.startsWith('/images/') && (neuf ? rendu.clair(img) : g.img.clair); } g.img = img;
    if (this.garde.size > 160) for (const k of this.garde.keys()) { if (this.garde.size <= 120) break; if (!this.voulues.has(k)) this.garde.delete(k); }
    if (neuf) this.change(chemin);
  }
  // les caméras se rafraîchissent tant que leurs touches sont affichées
  tourne(chemins) { for (const c of chemins) { const g = this.garde.get(c); if (!g || (!g.enCours && Date.now() - g.a > 1800)) this.cherche(c); } }
  vide() { this.garde.clear(); this.voulues.clear(); }
}

module.exports = { Images, telecharge, mesure };
