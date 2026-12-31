// Copie de secours du projet dans l'espace en ligne : node outils/sauvegarder.js <dossier du dépôt> (tout va dans <dossier>/projet)
// L'espace est public : la vraie photo du tableau, le kit de marque, les données et les programmes fabriqués n'y vont jamais.
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '..'), [out] = process.argv.slice(2);
if (!out || !fs.existsSync(out)) { console.error('Dossier du dépôt manquant'); process.exit(1); }
const PRIS = ['src', 'public', 'assets', 'test', 'outils', 'package.json', 'package-lock.json', 'README.md', 'REPRENDRE.md', '.gitignore'], EXCLUS = ['test/tableau-basket.jpg', 'test/tableau-cordes.jpg'];
const lister = (base, r, l = []) => { const p = path.join(base, r); if (!fs.existsSync(p)) return l; if (fs.statSync(p).isDirectory()) fs.readdirSync(p).sort().forEach((n) => lister(base, r ? r + '/' + n : n, l)); else l.push(r); return l; };
const files = PRIS.flatMap((r) => lister(ROOT, r)).filter((f) => !EXCLUS.includes(f));
// garde-fou : ni adresse e-mail ni numéro de téléphone dans les textes (« 0123456789 » d'un trait : la liste des dix chiffres, pas un numéro)
const TEXTE = /\.(js|html|css|json|md|svg|webmanifest|txt)$|gitignore$/, PERSO = [/[\w.+-]+@[\w-]+(?:\.[\w-]+)*\.[a-z]{2,}/i, /(?<![\d.])(?!0123456789)0[1-9](?:[ .-]?\d{2}){4}(?![\d.])/];
const louches = files.filter((f) => TEXTE.test(f)).flatMap((f) => { const t = fs.readFileSync(path.join(ROOT, f), 'utf8'); return PERSO.map((r) => (t.match(r) || [])[0]).filter(Boolean).map((x) => f + ' : ' + x); });
if (louches.length) { console.error('Arrêt, données personnelles possibles :\n' + louches.join('\n')); process.exit(1); }
const cible = path.join(out, 'projet'), garde = new Set(files);
lister(cible, '').filter((f) => !garde.has(f)).forEach((f) => fs.unlinkSync(path.join(cible, f)));
let poids = 0; files.forEach((f) => { const d = path.join(cible, f), b = fs.readFileSync(path.join(ROOT, f)); poids += b.length; fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, b); });
console.log(`Projet copié : ${files.length} fichiers, ${(poids / 1048576).toFixed(1)} Mo`);
