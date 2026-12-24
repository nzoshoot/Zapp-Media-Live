// Prépare une mise à jour directe : node outils/publier.js <dossier de sortie> (nouveautés : dans src/version.js)
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const ROOT = path.join(__dirname, '..'), [out] = process.argv.slice(2);
if (!out) { console.error('Dossier de sortie manquant'); process.exit(1); }
const v = require('../src/version'), files = {}, notes = (v.news || []).map((x) => x[0]);
const walk = (d) => { for (const n of fs.readdirSync(path.join(ROOT, d)).sort()) { const r = d + '/' + n; if (fs.statSync(path.join(ROOT, r)).isDirectory()) walk(r); else files[r] = fs.readFileSync(path.join(ROOT, r)).toString('base64'); } };
['src', 'public', 'assets'].forEach(walk);
const buf = zlib.gzipSync(JSON.stringify({ files }), { level: 9 });
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, `maj-${v.build}.gz`), buf);
fs.writeFileSync(path.join(out, 'version.json'), JSON.stringify({ build: v.build, name: v.name, sha256: crypto.createHash('sha256').update(buf).digest('hex'), notes }, null, 2));
console.log(`Version ${v.name} (${v.build}) : ${Math.round(buf.length / 1024)} Ko, ${Object.keys(files).length} fichiers`);
