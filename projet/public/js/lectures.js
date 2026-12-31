'use strict';
// ZAPP MEDIA LIVE — les erreurs de lecture réunies en une seule image, à envoyer : chaque tableau à sa taille, ce que l'appli y a lu,
// ce que tu as mis, et un code carré : le réglage de la salle. Avec lui, la même lecture se refait ailleurs (outils/relire.js).
// La place de chaque chose vient du PC (src/lectures.js) : le code carré la dit aussi.
window.zappLectures = (() => {
  const ouvre = async (src) => { const i = new Image(); i.src = src; await i.decode(); return i; }, GROS = "800 34px 'Barlow Condensed'", FIN = "500 21px 'Barlow'", BLANC = '#F4F7FF', GRIS = '#9DADCF';
  async function image() {
    const r = await fetch('/api/lectures').catch(() => null), p = r && r.ok && await r.json().catch(() => null); if (!p) throw new Error('Pas de connexion au PC : réessaie dans un instant');
    const [logo, code, ...vues] = await Promise.all(['/marque/logo-ligne.svg', p.code.src, ...p.images.map((i) => i.src)].map(ouvre)); await Promise.all([GROS, FIN].map((f) => document.fonts.load(f)));
    const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = p.w; c.height = p.h; g.fillStyle = '#081226'; g.fillRect(0, 0, p.w, p.h);
    const ecris = (x, y, ...mots) => { for (const [t, f, coul] of mots) { g.font = f; g.fillStyle = coul; g.fillText(t, x, y); x += g.measureText(t).width + 8; } return x; };
    const y = p.tete / 2 + 12, l = 34 * logo.naturalWidth / logo.naturalHeight, n = p.images.length; g.drawImage(logo, p.bord, p.tete / 2 - 17, l, 34); ecris(p.bord + l + 34, y, [`${n} erreur${n > 1 ? 's' : ''} de lecture`, GROS, BLANC]);
    g.textAlign = 'right'; ecris(p.w - p.bord, y, [`${new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })} · version ${p.version}`, FIN, GRIS]); g.textAlign = 'left';
    p.images.forEach((i, k) => { g.drawImage(vues[k], i.x, i.y, i.w, i.h); const bas = i.y + i.h + 42, x = i.lu === null ? ecris(i.x, bas, ['Pas lu', FIN, GRIS]) : ecris(i.x, bas, ['Lu', FIN, GRIS], [i.lu, GROS, '#FF97A2']); ecris(ecris(x + 13, bas, ['mis', FIN, GRIS], [i.mis, GROS, '#2BD97C']) + 13, bas, [`${i.nom} · ${i.quand}`, FIN, BLANC]); });
    g.drawImage(code, p.code.x, p.code.y, p.code.w, p.code.h); ecris(p.code.x, p.code.y + p.code.h + 42, ['Le réglage de la salle, pour refaire la même lecture', FIN, GRIS]);
    const b = await new Promise((ok) => c.toBlob(ok, 'image/jpeg', 0.94)); if (!b) throw new Error('Image impossible à fabriquer sur cet appareil'); return new File([b], 'erreurs-de-lecture.jpg', { type: 'image/jpeg' });
  }
  return { image };
})();
