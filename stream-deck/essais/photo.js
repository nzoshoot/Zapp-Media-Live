'use strict';
// Un Stream Deck XL dessiné autour des touches : page.html -> image
const { chromium } = require('playwright');
const deck = (touches, titre) => `<section>${titre ? `<h2>${titre}</h2>` : ''}<div class="deck"><div class="grille">${touches.map((b) => `<i><img src="data:image/png;base64,${b.toString('base64')}"></i>`).join('')}</div></div></section>`;
const css = `*{margin:0;box-sizing:border-box}body{background:#0b1222;font-family:'Barlow Condensed',sans-serif;color:#F4F7FF;padding:34px;width:max-content}
h2{font-size:30px;font-weight:800;text-transform:uppercase;margin:0 0 14px 6px;letter-spacing:.01em}h2 small{color:#9DADCF;font-size:22px;font-weight:600;text-transform:none;margin-left:10px}
section+section{margin-top:34px}.deck{width:max-content;padding:34px 40px;border-radius:34px;background:linear-gradient(170deg,#2b2d33,#17181c 40%,#0e0f12);box-shadow:0 26px 60px #0009,inset 0 1px 0 #ffffff24,inset 0 -2px 0 #000}
.grille{display:grid;grid-template-columns:repeat(8,112px);gap:20px}.grille i{display:block;width:112px;height:112px;border-radius:15px;background:#000;box-shadow:0 0 0 3px #050506,0 0 0 4px #ffffff12,inset 0 0 0 1px #000;overflow:hidden;position:relative;padding:4px}
.grille img{display:block;width:104px;height:104px;border-radius:12px}.grille i:after{content:'';position:absolute;inset:0;border-radius:15px;background:linear-gradient(165deg,#ffffff1c,#ffffff05 34%,transparent 46%)}`;
async function photo(sections, sortie, { echelle = 1, colonnes = 1, type = 'png' } = {}) {
  const b = await chromium.launch(), p = await b.newPage({ deviceScaleFactor: echelle, viewport: { width: 1200, height: 800 } });
  const police = require('fs').readFileSync(require('./ou').APPLI + '/assets/BarlowCondensed-800.ttf').toString('base64');
  await p.setContent(`<style>@font-face{font-family:'Barlow Condensed';src:url(data:font/ttf;base64,${police})}${css}${colonnes > 1 ? `body{display:grid;grid-template-columns:repeat(${colonnes},max-content);gap:34px}section+section{margin:0}` : ''}</style>${sections.map(([t, k]) => deck(k, t)).join('')}`);
  await p.waitForTimeout(150); const el = await p.$('body'); await el.screenshot({ path: sortie, type, ...(type === 'jpeg' ? { quality: 90 } : {}) }); await b.close();
}
module.exports = { photo, deck, css };
