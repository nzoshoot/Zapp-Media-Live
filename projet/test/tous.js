// Lance tous les tests, quelques-uns à la fois (chacun a ses propres ports) : node test/tous.js [nombre à la fois]
// Avec « ui » en plus : node test/tous.js 4 ui
const { spawn } = require('child_process'), fs = require('fs'), os = require('os'), path = require('path');
const args = process.argv.slice(2), n = Math.max(1, Number(args.find((a) => /^\d+$/.test(a))) || Math.min(4, Math.max(1, os.cpus().length - 1)));
// les plus longs d'abord
const liste = [...(args.includes('ui') ? ['ui'] : []), 'coupes', 'coupes-beaux', 'traits', 'avant-match', 'formes-cachees', 'formes', 'confusions', 'rouvrir', 'mauvais-tableau', 'fautes-match', 'score-final', 'telephones', 'fautes-ecrans', 'ordinateur', 'playback', 'pages', 'direct', 'solidite', 'gestes', 'cameras', 'resilience', 'mi-temps', 'volet', 'selection', 'ouverture', 'bilans', 'courses', 'photo', 'setup', 'clock-sync', 'maj', 'synthetic', 'learned'];
// un fichier de test oublié dans la liste passe quand même
for (const f of fs.readdirSync(__dirname)) { const t = f.replace('.js', ''); if (f.endsWith('.js') && !['tous', 'ui', 'mock-obs', 'image-tableau', 'voisin', 'gymnase', 'salle', 'camera', 'faux-match'].includes(t) && !liste.includes(t)) liste.push(t); }
const debut = Date.now(), rates = [], file = [...liste], enCours = new Set();
const suivant = () => {
  const t = file.shift(); if (!t) { if (!enCours.size) fin(); return; }
  const t0 = Date.now(); let sortie = ''; enCours.add(t);
  const p = spawn(process.execPath, [path.join(__dirname, t + '.js')], { cwd: path.join(__dirname, '..') }), garde = setTimeout(() => { sortie += '\nTrop long : arrêté'; p.kill('SIGKILL'); }, t === 'ui' ? 480000 : 360000);
  p.stdout.on('data', (d) => { sortie += d; }); p.stderr.on('data', (d) => { sortie += d; });
  p.on('close', (code) => {
    clearTimeout(garde); enCours.delete(t); console.log(`${code === 0 ? '✓' : '✗'} ${t} (${Math.round((Date.now() - t0) / 1000)} s)`);
    if (code !== 0) { rates.push(t); console.log(sortie.split('\n').filter((l) => /✗|ÉCHEC|KO|Error|Trop long|^ {4,}\S/.test(l)).slice(0, 24).map((l) => '    ' + l.slice(0, 300)).join('\n')); }
    suivant();
  });
};
const fin = () => { if (fin.fait) return; fin.fait = 1; console.log(rates.length ? `KO : ${rates.join(', ')}` : `TOUT PASSE (${liste.length} tests en ${Math.round((Date.now() - debut) / 1000)} s)`); process.exitCode = rates.length ? 1 : 0; };
for (let i = 0; i < n; i++) suivant();
