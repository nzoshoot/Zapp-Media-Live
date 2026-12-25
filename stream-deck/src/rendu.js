'use strict';
// Transforme le dessin d'une touche en image. Si le moteur de dessin ne démarre pas, la touche part en SVG : le logiciel sait aussi le lire.
let moteur = null, pret = null;
function demarre(wasm) {
  if (pret) return pret;
  const resvg = require('@resvg/resvg-wasm');
  pret = resvg.initWasm(wasm).then(() => { moteur = resvg.Resvg; }, () => { moteur = null; });
  return pret;
}
function png(svg, taille = 144) {
  const r = new moteur(svg, { fitTo: { mode: 'width', value: taille }, font: { loadSystemFonts: false } }), i = r.render(), b = Buffer.from(i.asPng());
  i.free(); r.free(); return b;
}
function uri(svg, taille) {
  if (moteur) try { return 'data:image/png;base64,' + png(svg, taille).toString('base64'); } catch (e) { /* en SVG */ }
  return 'data:image/svg+xml;base64,' + Buffer.from(svg).toString('base64');
}
// Un logo clair sur fond transparent disparaît sur du blanc : on le regarde en tout petit pour savoir sur quoi le poser.
function clair({ href, w, h }) {
  if (!moteur) return false;
  try {
    const r = new moteur(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="48" height="48"><image width="48" height="48" preserveAspectRatio="none" xlink:href="${href}"/></svg>`), i = r.render(), p = i.pixels;
    let plein = 0, blanc = 0; for (let k = 0; k < p.length; k += 4) if (p[k + 3] > 60) { plein++; const a = p[k + 3] / 255; if ((0.21 * p[k] + 0.72 * p[k + 1] + 0.07 * p[k + 2]) / a > 214) blanc++; }
    i.free(); r.free(); return plein > 20 && plein < 48 * 48 * 0.97 && blanc / plein > 0.72;
  } catch (e) { return false; }
}
module.exports = { demarre, png, uri, clair, get marche() { return !!moteur; } };
