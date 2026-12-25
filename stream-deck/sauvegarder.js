'use strict';
// Copie de secours des boutons dans l'espace en ligne : node sauvegarder.js <dossier du dépôt> (tout va dans <dossier>/stream-deck)
// L'espace est public : ni donnée personnelle, ni fichier de travail. Le dossier maj (les versions en ligne) est tenu par publier.js : ici on n'y touche pas.
const fs = require('fs'), path = require('path'), ICI = __dirname, [out] = process.argv.slice(2);
if (!out || !fs.existsSync(path.join(out, 'version.json'))) { console.error('Dossier du dépôt manquant'); process.exit(1); }
const lister = (base, r, l = []) => { const p = path.join(base, r); if (!fs.existsSync(p)) return l; if (fs.statSync(p).isDirectory()) fs.readdirSync(p).sort().forEach((n) => lister(base, r ? r + '/' + n : n, l)); else l.push(r); return l; };
const files = ['.gitignore', 'README.md', 'package.json', 'package-lock.json', 'construis.js', 'publier.js', 'sauvegarder.js', 'src', 'essais'].flatMap((r) => lister(ICI, r)).filter((f) => !f.includes('/brouillons/')).map((f) => [f, f]);
for (const f of ['com.zappmedia.live.streamDeckPlugin', 'Profil-32-touches.streamDeckProfile']) files.push(['livraison/' + f, 'a-installer/' + f]);
const TEXTE = /\.(js|html|json|md|txt)$|gitignore$/, PERSO = [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i, /(?<![\d.])0[1-9](?:[ .-]?\d{2}){4}(?![\d.])/, /\/home\/|\/tmp\/|\/Users\//];
const louches = files.filter(([f]) => TEXTE.test(f) && f !== 'sauvegarder.js').flatMap(([f]) => { const t = fs.readFileSync(path.join(ICI, f), 'utf8').replace(/@2x\.png/g, '').replace('0123456789ABCDEF', ''); return PERSO.map((r) => (t.match(r) || [])[0]).filter(Boolean).map((x) => f + ' : ' + x); });
if (louches.length) { console.error('Arrêt, données personnelles possibles :\n' + louches.join('\n')); process.exit(1); }
const cible = path.join(out, 'stream-deck'), garde = new Set(files.map((f) => f[1])); lister(cible, '').filter((f) => !garde.has(f) && !/^(maj|node_modules|dist|livraison)\//.test(f)).forEach((f) => fs.unlinkSync(path.join(cible, f)));
let poids = 0; for (const [f, d] of files) { const b = fs.readFileSync(path.join(ICI, f)); poids += b.length; fs.mkdirSync(path.dirname(path.join(cible, d)), { recursive: true }); fs.writeFileSync(path.join(cible, d), b); }
console.log(`Boutons copiés : ${files.length} fichiers, ${(poids / 1048576).toFixed(1)} Mo`);
