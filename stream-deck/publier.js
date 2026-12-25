'use strict';
// Met une version des boutons en ligne : node publier.js <dossier du dépôt>, après node construis.js
// Les Stream Deck déjà installés la prennent tout seuls. Le lanceur (bin/plugin.js) n'en fait pas partie : il ne change qu'avec le fichier à double-cliquer.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { createHash } = require('crypto');
function fabrique(fichiers, { version, lanceur }) {
  const paquet = zlib.gzipSync(JSON.stringify({ files: Object.fromEntries(Object.entries(fichiers).map(([n, b]) => [n, b.toString('base64')])) }), { level: 9 });
  return { paquet, annonce: { version, lanceur, sha256: createHash('sha256').update(paquet).digest('hex') } };
}
module.exports = { fabrique };
if (require.main === module) {
  const [out] = process.argv.slice(2), bin = path.join(__dirname, 'dist/com.zappmedia.live.sdPlugin/bin'), stop = (m) => { console.error(m); process.exit(1); };
  if (!out || !fs.existsSync(path.join(out, 'stream-deck'))) stop('Dossier du dépôt manquant');
  const v = JSON.parse(fs.readFileSync(path.join(bin, 'version.json'))); if (v.version !== require('./package.json').version) stop('Refabrique d’abord les boutons : node construis.js');
  const noms = fs.readdirSync(bin).filter((n) => !['plugin.js', 'version.json'].includes(n)), { annonce, paquet } = fabrique(Object.fromEntries(noms.map((n) => [n, fs.readFileSync(path.join(bin, n))])), v);
  const maj = path.join(out, 'stream-deck/maj'), f = path.join(maj, `boutons-${v.version}.gz`);
  if (fs.existsSync(f)) { if (zlib.gunzipSync(fs.readFileSync(f)).equals(zlib.gunzipSync(paquet))) { console.log(`Version ${v.version} : déjà là, rien ne change`); process.exit(0); } stop(`La version ${v.version} existe déjà avec un autre contenu : change le numéro dans package.json`); }
  fs.mkdirSync(maj, { recursive: true }); fs.writeFileSync(f, paquet); fs.writeFileSync(path.join(maj, 'version.json'), JSON.stringify(annonce, null, 2));
  console.log(`Version ${v.version} : ${Math.round(paquet.length / 1024)} Ko, ${noms.length} fichiers`);
}
