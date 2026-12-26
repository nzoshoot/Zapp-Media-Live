'use strict';
// Les mêmes essais, avec les boutons lancés par le vrai Node pour Windows, sous Wine (Linux seulement) :
//   WINEPREFIX=<dossier Wine> NODE_WIN=<node.exe> node essais/windows.js vrai-a vrai-maj vrai-maj-direct
// Avec l'appli sur un autre PC : ip netns exec zmac-a node essais/windows.js vrai-acces (voir petit-reseau.sh)
// Les boutons sont installés là où le fait le logiciel Stream Deck, dans un compte Windows dont le nom a un espace et un accent.
const fs = require('fs'), path = require('path'), { spawn } = require('child_process'), { EXT } = require('./scene'), { NODE_WIN, WINEPREFIX } = process.env, noms = process.argv.slice(2);
if (!NODE_WIN || !WINEPREFIX || !noms.length) { console.error('Il manque WINEPREFIX, NODE_WIN ou le nom d’un essai'); process.exit(1); }
const C = path.join(WINEPREFIX, 'drive_c'), compte = path.join(C, 'users/Zapp Média'), ext = path.join(compte, 'AppData/Roaming/Elgato/StreamDeck/Plugins/com.zappmedia.live.sdPlugin'), la = path.join(compte, 'Essais'), sorties = path.join(la, 'sorties');
for (const d of [ext, la]) fs.rmSync(d, { recursive: true, force: true }); fs.cpSync(EXT, ext, { recursive: true }); fs.mkdirSync(sorties, { recursive: true });
fs.writeFileSync(path.join(la, 'wine.js'), 'require("net").Socket.prototype.setKeepAlive = function () { return this; };'); // Wine 9 ne connaît pas ce réglage, Windows 10 et 11 si
const lance = path.join(la, 'node.sh'); fs.writeFileSync(lance, `#!/bin/sh
f="$1"; shift; case "$f" in "${C}"/*) f="C:\${f#${C}}";; *) f="Z:$f";; esac
export WINEPREFIX="${WINEPREFIX}" WINEDEBUG=-all HOME="${process.env.HOME}"; exec wine "${path.resolve(NODE_WIN)}" --require "Z:${la}/wine.js" "$f" "$@" > "${sorties}/$$.txt" 2>&1
`, { mode: 0o755 });
let rates = 0; const essai = (n) => new Promise((ok) => { const p = spawn(process.execPath, [path.join(__dirname, n + '.js')], { env: { ...process.env, EXT: ext, NODE24: lance, DECK: 'windows', TMPDIR: la }, stdio: 'inherit' }); p.on('exit', (c) => { if (c) rates++; ok(); }); });
(async () => {
  await Promise.all([0, 1, 2].map(async () => { while (noms.length) await essai(noms.shift()); }));
  for (const f of fs.readdirSync(sorties)) { const t = fs.readFileSync(path.join(sorties, f), 'utf8'); if (t.trim()) { rates++; console.log('  KO  les boutons ont écrit : ' + t.slice(0, 600)); } }
  console.log(rates ? `WINDOWS : ${rates} à revoir` : `WINDOWS : tout est bon, ${fs.readdirSync(sorties).length} lancements`); process.exit(rates ? 1 : 0);
})();
