// Plusieurs clips à la fois : suppression, zip, montage.
const fs = require('fs'), os = require('os'), path = require('path');
const { execFileSync, spawnSync } = require('child_process');
const results = [], check = (n, ok, d = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const data = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-sel-')); process.env.TABLO_PORT = '8831'; process.env.TABLO_OBS_CONFIG = '/nulle/part';
  const dir = path.join(data, 'clips'); fs.mkdirSync(dir);
  const now = Date.now(), list = [];
  for (let i = 0; i < 5; i++) {
    const base = `2026-12-2${i}_20h00-00_ASM-${i}-0-VBC_replay`;
    execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `testsrc=s=270x480:d=${i ? 2 : 9}`, '-pix_fmt', 'yuv420p', path.join(dir, base + '.mp4')]); fs.writeFileSync(path.join(dir, base + '.jpg'), 'x');
    list.unshift({ id: 'c' + i, file: base + '.mp4', thumb: base + '.jpg', label: 'REPLAY', score: `ASM ${i} – 0 VBC`, at: now + i, status: 'prêt', seconds: i ? 2 : 9 });
  }
  fs.writeFileSync(path.join(data, 'clips.json'), JSON.stringify(list));
  await require('../src/server').start();
  const base = 'http://localhost:8831', state = () => new Promise((ok) => { const w = new (require('ws'))('ws://localhost:8831/ws'); w.on('message', (m) => { const x = JSON.parse(m); if (x.state) { w.close(); ok(x.state); } }); });
  const post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  const z = await fetch(base + '/api/clips/zip?ids=c0,c2,c3,nexiste'), zf = path.join(data, 'x.zip'); fs.writeFileSync(zf, Buffer.from(await z.arrayBuffer()));
  const t = spawnSync('unzip', ['-t', zf]).stdout.toString();
  check('Zip de 3 clips, lisible et sans erreur', /No errors/.test(t) && (t.match(/OK/g) || []).length === 3, z.headers.get('content-disposition'));
  spawnSync('unzip', ['-q', zf, '-d', path.join(data, 'x')]);
  check('Vidéo du zip identique à l’originale', fs.readFileSync(path.join(data, 'x', list[4].file)).equals(fs.readFileSync(path.join(dir, list[4].file))));
  check('Zip vide refusé', (await fetch(base + '/api/clips/zip?ids=rien')).status === 404);
  check('Montage d’un seul clip refusé', !(await post({ cmd: 'clipMontage', ids: ['c1'] })).ok);
  const m = await post({ cmd: 'clipMontage', ids: ['c3', 'c0', 'c1'] });
  const d = await post({ cmd: 'clipDelete', ids: ['c0', 'c4'] });
  check('Pendant le montage, ses clips sont protégés, les autres partent', m.ok && !d.ok && fs.existsSync(path.join(dir, list[4].file)) && !fs.existsSync(path.join(dir, list[0].file)), d.j.error);
  let s; for (let i = 0; i < 80; i++) { s = await state(); if (s.clips[0].status !== 'en cours') break; await sleep(300); }
  const c = s.clips[0], probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', path.join(dir, c.file)]).stdout.toString();
  check('Montage prêt : 7 + 2 + 2 s', c.label === 'MONTAGE' && c.status === 'prêt' && Math.abs(Number(probe) - 11) < 0.6, `${c.file} · ${probe.trim()} s ${c.error}`);
  const r = await post({ cmd: 'clipDelete', ids: ['c0', 'c1', 'c2', 'c3'] }); s = await state();
  check('Suppression groupée : fichiers et miniatures effacés, montage gardé', r.ok && s.clips.length === 1 && fs.readdirSync(dir).filter((f) => /replay/.test(f)).length === 0);
  await post({ cmd: 'clipDelete', id: c.id }); check('Suppression d’un seul clip', (await state()).clips.length === 0);
  const ok = results.every(Boolean); console.log(ok ? `\nSÉLECTION DE CLIPS OK (${results.length} vérifications)` : '\nSÉLECTION DE CLIPS KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
