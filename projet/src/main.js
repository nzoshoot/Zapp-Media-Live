'use strict';
// Point d'entrée : lance le serveur Zapp Media Live et ouvre la page de contrôle sur le PC.
// Dans le .exe, un petit « gardien » relance l'appli toute seule s'il plante : le match reprend
// là où il en était (score, chrono, équipes), sans rien ressaisir.
const { exec, spawn } = require('child_process');

const WATCH = !process.env.TABLO_CHILD && (process.pkg || process.env.TABLO_WATCHDOG) && !process.env.TABLO_NO_WATCHDOG;
const EXIT_ALREADY = 3;
const path = require('path');
const { pickRoot, reject, EXIT_UPDATE } = require('./update');

if (WATCH) {
  let restarts = [], child = null, firstRun = true, updated = false;
  const launch = () => {
    const args = process.pkg ? [] : [__filename];
    child = spawn(process.execPath, args, { stdio: 'inherit', env: { ...process.env, TABLO_CHILD: '1', ...(firstRun ? {} : { TABLO_NO_BROWSER: '1', TABLO_RESTARTED: updated ? 'maj' : '1' }) } });
    firstRun = false;
    child.on('exit', (code, signal) => {
      if (code === 0 || code === EXIT_ALREADY) process.exit(0);
      updated = code === EXIT_UPDATE;
      if (updated) return setTimeout(launch, 300);
      const now = Date.now(); restarts = restarts.filter((t) => now - t < 60000); restarts.push(now);
      if (restarts.length > 8) { console.error('\n  Zapp Media Live plante en boucle : arrêt. Relance ZappMediaLive.exe.\n'); return setTimeout(() => process.exit(1), 15000); }
      console.log(`\n  ⚠ Zapp Media Live s'est arrêté (${signal || 'code ' + code}). Redémarrage automatique… le match reprend tel quel.\n`);
      setTimeout(launch, 800);
    });
  };
  const quit = () => { if (child) child.kill(); process.exit(0); };
  process.on('SIGINT', quit); process.on('SIGTERM', quit);
  launch();
} else {
  // une erreur inattendue ne doit jamais couper le direct : on la note et on continue
  process.on('uncaughtException', (e) => console.error('  [erreur]', e && e.stack || e));
  process.on('unhandledRejection', (e) => console.error('  [erreur]', e && e.message || e));

  // Version embarquée dans l'exe, ou mise à jour téléchargée si elle est plus récente
  const HOME = path.join(__dirname, '..');
  const MAJ = path.join(process.env.TABLO_DATA || (process.pkg ? path.join(path.dirname(process.execPath), 'donnees') : path.join(HOME, 'donnees')), 'maj');
  const embedded = require('./version').build;
  let { root, build } = process.pkg || process.env.TABLO_UPDATE_URL ? pickRoot(MAJ, HOME, embedded) : { root: HOME, build: embedded };
  let server;
  if (root !== HOME) {
    // les bibliothèques (ws, qrcode…) restent celles de l'exe
    const Module = require('module'), paths = Module._nodeModulePaths;
    Module._nodeModulePaths = (from) => paths(from).concat(path.join(HOME, 'node_modules'));
    try { server = require(path.join(root, 'src', 'server.js')); }
    catch (e) { console.error(`  [mise à jour ${build} écartée]`, e.message); reject(MAJ, build); process.exit(1); } // le gardien relance la version précédente
  } else server = require('./server');
  const { start, DATA } = server;
  const openBrowser = (url) => {
    if (process.env.TABLO_NO_BROWSER) return;
    const cmd = process.platform === 'win32' ? `start "" "${url}"` : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
    exec(cmd, () => {});
  };

  start().then(({ port, links }) => {
    const line = '─'.repeat(56);
    if (process.env.TABLO_RESTARTED === 'maj') { console.log('   ✓ Mise à jour installée. iPhone, OBS et page PC se rechargent seuls.\n'); return; }
    if (process.env.TABLO_RESTARTED) { console.log(`   ✓ Zapp Media Live a redémarré, match repris. iPhone et OBS se reconnectent seuls.\n`); return; }
    console.log(`\n  ${line}\n   ZAPP MEDIA LIVE — direct sport pour OBS\n  ${line}`);
    console.log(`   Page PC (calibrage, liens OBS) : http://localhost:${port}/pc`);
    for (const l of links) console.log(`   iPhone (${l.name}) : http://${l.ip}:${port}/`);
    console.log(`   Données enregistrées dans : ${DATA}`);
    console.log(`  ${line}\n   Laisse cette fenêtre ouverte pendant le direct.\n   Pour arrêter Zapp Media Live : ferme cette fenêtre.\n`);
    openBrowser(`http://localhost:${port}/pc`);
  }).catch((e) => {
    if (e.code === 'EADDRINUSE') {
      if (process.env.TABLO_RESTARTED) { console.log('  Port encore occupé, nouvel essai…'); return setTimeout(() => process.exit(1), 1500); }
      console.log('\n  Zapp Media Live est déjà lancé. Ouverture de la page PC...\n');
      openBrowser(`http://localhost:${process.env.TABLO_PORT || 8787}/pc`);
      setTimeout(() => process.exit(EXIT_ALREADY), 1500);
    } else {
      console.error('Erreur au démarrage :', e.message);
      setTimeout(() => process.exit(1), 10000);
    }
  });
}
