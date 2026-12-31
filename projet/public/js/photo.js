'use strict';
// ZAPP MEDIA LIVE — le score final avec ta photo : la photo, cadrée, puis ce que le PC pose dessus.
// L'aperçu et l'image finale sortent de la même fonction : ce que tu vois est ce que tu publies.
//  f, un format : { w, h, zone : la photo la couvre toujours, vu : le haut du tableau, logo : [x, y, largeur, hauteur], img : ce que le PC a dessiné }
//  c, un cadrage : { x, y } le point de la photo, de 0 à 1, posé au milieu de ce qui s'en voit ; z l'agrandissement, à partir de 1 : la photo remplit juste sa place
window.zappPhoto = (() => {
  const borne = (v, a, b) => Math.max(a, Math.min(b, v)), GRAND = 5, NET = 1597, CLAIR = 144, toile = (w, h, o) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); const g = c.getContext('2d', o); g.imageSmoothingQuality = 'high'; return [c, g]; };
  const echelle = (f, ph, c) => Math.max(f.w / ph.w, f.zone / ph.h) * c.z; // pixels de l'image finale pour un pixel de la photo
  // jamais de vide : la photo s'arrête à son bord
  const cale = (f, ph, c) => { const z = borne(c.z, 1, GRAND), s = echelle(f, ph, { z }), l = f.w / 2 / s / ph.w; return { z, x: borne(c.x, l, 1 - l), y: borne(c.y, f.vu / 2 / s / ph.h, 1 - (f.zone - f.vu / 2) / s / ph.h) }; };
  const glisse = (f, ph, c, dx, dy) => { const s = echelle(f, ph, c); return cale(f, ph, { z: c.z, x: c.x - dx / s / ph.w, y: c.y - dy / s / ph.h }); };
  // agrandit autour d'un point de l'image, qui reste en place
  const zoome = (f, ph, c, z, px, py) => { z = borne(z, 1, GRAND); const d = 1 / echelle(f, ph, c) - 1 / echelle(f, ph, { z }); return cale(f, ph, { z, x: c.x + (px - f.w / 2) * d / ph.w, y: c.y + (py - f.vu / 2) * d / ph.h }); };
  // le point de la photo sous un point de l'image
  const sous = (f, ph, c, px, py) => { const s = echelle(f, ph, c); return { x: c.x + (px - f.w / 2) / s / ph.w, y: c.y + (py - f.vu / 2) / s / ph.h }; };

  // le logo se lit partout : la photo n'est assombrie, au ras des lettres, que si elle est claire à cet endroit
  const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const clarte = (f, ph, x, y, s) => { const [lx, ly, lw, lh] = f.logo, l = []; for (let j = 0.5; j < 8; j++) for (let i = 0.5; i < 21; i++) l.push(ph.clair[borne(Math.floor((y + (ly + lh * j / 8) / s) / ph.h * ph.ch), 0, ph.ch - 1) * ph.cw + borne(Math.floor((x + (lx + lw * i / 21) / s) / ph.w * ph.cw), 0, ph.cw - 1)]); return l.sort((a, b) => a - b)[134]; };
  // cette ombre est préparée une fois par taille : au doigt, elle ne coûte rien. Le logo est dessiné hors de la toile, seule son ombre y tombe.
  const ombre = (f, e) => { if (f.ombre && f.ombre.e === e) return f.ombre; const [lx, ly, lw, lh] = f.logo, m = Math.ceil(89 * e), [c, g] = toile(lw * e + 2 * m, lh * e + 2 * m), loin = 2 * c.width; g.shadowColor = '#050C1A'; g.shadowBlur = 42 * e; g.shadowOffsetX = loin; for (let i = 0; i < 3; i++) g.drawImage(f.img, lx, ly, lw, lh, m - loin, m, lw * e, lh * e); return f.ombre = Object.assign(c, { e, m }); };

  // net : avec la vraie photo, pas sa copie légère ; voile : ce qui la cache encore quand elle arrive, de 1 à 0
  function dessine(cv, f, ph, c, { net, voile = 0 } = {}) {
    const g = cv.getContext('2d'), W = cv.width, H = cv.height, e = W / f.w; g.imageSmoothingQuality = 'high'; g.fillStyle = '#050C1A'; g.fillRect(0, 0, W, H);
    if (!ph) { const d = g.createLinearGradient(0, 0, 0, f.zone * e); d.addColorStop(0, '#21396F'); d.addColorStop(1, '#0C1831'); g.fillStyle = d; g.fillRect(0, 0, W, f.zone * e); } else {
      const s = echelle(f, ph, c), x = c.x * ph.w - f.w / 2 / s, y = c.y * ph.h - f.vu / 2 / s, q = net ? 1 : ph.q, k = borne((clarte(f, ph, x, y, s) - 0.055) / 0.144, 0, 1);
      g.drawImage(net ? ph.img : ph.petit, x * q, y * q, f.w / s * q, f.zone / s * q, 0, 0, W, f.zone * e);
      if (k) { const o = ombre(f, e); g.globalAlpha = k; g.drawImage(o, f.logo[0] * e - o.m, f.logo[1] * e - o.m); g.globalAlpha = 1; }
      if (voile) { g.globalAlpha = voile; g.fillRect(0, 0, W, f.zone * e); g.globalAlpha = 1; }
    }
    g.drawImage(f.img, 0, 0, W, H);
  }
  // ouvre la photo choisie ; en garde une copie légère pour la suivre au doigt, et une toute petite pour savoir où elle est claire
  async function ouvre(file) {
    const img = new Image(), url = URL.createObjectURL(file); try { await new Promise((ok, non) => { img.onload = ok; img.onerror = non; img.src = url; }); } finally { URL.revokeObjectURL(url); }
    const w = img.naturalWidth, h = img.naturalHeight; if (!w || !h) throw new Error('vide'); const q = Math.min(1, NET / Math.max(w, h)), [petit, g] = toile(w * q, h * q), k = Math.min(1, CLAIR / Math.max(w, h)), [m, mg] = toile(w * k, h * k, { willReadFrequently: true });
    g.drawImage(img, 0, 0, petit.width, petit.height); mg.drawImage(petit, 0, 0, m.width, m.height); const p = mg.getImageData(0, 0, m.width, m.height).data, clair = new Float32Array(m.width * m.height); for (let i = 0; i < clair.length; i++) clair[i] = 0.2126 * lin(p[4 * i]) + 0.7152 * lin(p[4 * i + 1]) + 0.0722 * lin(p[4 * i + 2]);
    return { img, petit, w, h, q, clair, cw: m.width, ch: m.height };
  }
  const fabrique = (f, ph, c) => new Promise((ok, non) => { const [cv] = toile(f.w, f.h); dessine(cv, f, ph, c, { net: true }); cv.toBlob((b) => (b ? ok(b) : non(new Error('Image impossible à fabriquer sur cet appareil'))), 'image/jpeg', 0.92); });
  return { cale, glisse, zoome, sous, dessine, ouvre, fabrique, floue: (f, ph, c) => echelle(f, ph, c) > 1.618 };
})();
