'use strict';
// Un faux site de versions, pour les essais de mise à jour. Les paquets sont fabriqués par le vrai outil de publication.
const fs = require('fs'), path = require('path'), http = require('http'), { fabrique } = require('../publier'), { EXT } = require('./scene');
const BIN = path.join(EXT, 'bin'), VRAIE = require('../package.json').version;
const lisBin = () => Object.fromEntries(fs.readdirSync(BIN).filter((n) => !['plugin.js', 'version.json'].includes(n)).map((n) => [n, fs.readFileSync(path.join(BIN, n))]));
function remplace(texte, a, b) { const t = String(texte); if (!t.includes(a)) throw new Error('absent des boutons fabriqués : ' + a); return Buffer.from(t.split(a).join(b)); }
const ajoute = (l, code) => { l['moteur.js'] = Buffer.concat([l['moteur.js'], Buffer.from(';' + code)]); };
const enScene = (l, code) => { l['moteur.js'] = remplace(l['moteur.js'], 'enPlace(){', `enPlace(){setTimeout(()=>{${code}},300);`); }; // une panne qui n'arrive qu'une fois la version en place
function site(port) {
  const f = new Map(), vu = []; let panne = false;
  const s = http.createServer((q, r) => { const n = path.basename(q.url); vu.push(n); if (panne) return r.destroy(); const b = f.get(n); if (!b) { r.writeHead(404); return r.end(); } r.end(b); }).listen(port, '127.0.0.1');
  return {
    url: `http://127.0.0.1:${port}/`, vu, panne: (oui) => { panne = oui; }, ferme: () => s.close(), combien: (n) => vu.filter((x) => x === n).length,
    // change(fichiers) : ce que cette version a de différent ; abime(paquet) : ce qui arrive au fichier en route
    publie(version, change, { lanceur = 1, abime } = {}) {
      const l = lisBin(); if (change) change(l); const { annonce, paquet } = fabrique(l, { version, lanceur });
      f.set(`boutons-${version}.gz`, abime ? abime(paquet) : paquet); f.set('version.json', Buffer.from(JSON.stringify(annonce)));
    },
    met: (n, b) => f.set(n, b),
  };
}
module.exports = { site, remplace, ajoute, enScene, VRAIE };
