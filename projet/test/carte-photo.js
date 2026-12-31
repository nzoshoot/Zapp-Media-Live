'use strict';
// Score final avec ta photo : le PC dessine le score sur une image transparente (story et publication), le téléphone la pose sur la photo et renvoie le résultat.
// Ici, côté PC : ce que dit l'image transparente, ce qui est gardé, ce qui est refusé. L'écran a son propre test (carte-ecran.js).
const fs = require('fs'), os = require('os'), path = require('path'), { spawnSync, execFileSync } = require('child_process'), WS = require('ws');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d !== '' ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 9000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(40)) if (await f()) return true; return false; };
const IP = (Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal) || {}).address, PORT = 8995, base = `http://localhost:${PORT}`;
const brut = (args) => spawnSync('ffmpeg', ['-v', 'error', ...args, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 64e6 }).stdout;
require('./voisin'); // l'adresse du réseau compte comme un autre appareil
(async () => {
  const data = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-carte-')), dir = path.join(data, 'clips'), up = path.join(data, 'images'); Object.assign(process.env, { TABLO_PORT: String(PORT), TABLO_OBS_CONFIG: '/nulle/part' });
  fs.mkdirSync(dir); fs.mkdirSync(up, { recursive: true }); const T = Date.now(), couleur = (f, c, s, plus = []) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', `color=${c}:s=${s}${plus.length ? ':d=2' : ''}`, ...(plus.length ? plus : ['-frames:v', '1']), f]);
  couleur(path.join(up, 'logo.png'), '0xE4572E', '300x120');
  const liste = [1, 2].map((i) => { const b = `2026-12-2${i}_20h00-00_ASM-${i}-0-VBC_replay`; couleur(path.join(dir, b + '.mp4'), '0x101010', '270x480', ['-pix_fmt', 'yuv420p']); fs.writeFileSync(path.join(dir, b + '.jpg'), 'x'); return { id: 'c' + i, file: b + '.mp4', thumb: b + '.jpg', label: 'REPLAY', score: '', at: T + 5000 + i, status: 'prêt', seconds: 2 }; }).reverse();
  // une carte faite avec une ancienne version : on ne sait plus quelles équipes jouaient
  fs.writeFileSync(path.join(data, 'clips.json'), JSON.stringify([...liste, { id: 'vieille', type: 'image', file: 'v.png', thumb: 'v.jpg', label: 'SCORE FINAL', score: 'A 1 – 0 B', at: T - 9e8, status: 'prêt', seconds: 0 }]));
  fs.writeFileSync(path.join(data, 'sponsors.json'), JSON.stringify([]));
  let libre = 500e9; fs.promises.statfs = async () => ({ bsize: 4096, bavail: Math.floor(libre / 4096) });
  await require('../src/server').start(); let S = null; const ws = new WS(`ws://localhost:${PORT}/ws`); ws.on('message', (m) => { const x = JSON.parse(m); if (x.state) S = x.state; }); await until(() => S);
  const cmd = (c, p = {}) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify({ cmd: c, ...p }) }).then(async (r) => ({ ok: r.ok, ...(await r.json()) }));
  const carte = async (q = '') => { const r = await fetch(`${base}/api/carte${q}`), j = await r.json(); return { code: r.status, ...j }; };
  const pixels = (c) => { const f = path.join(data, 'x.png'); fs.writeFileSync(f, Buffer.from(c.calque.split(',')[1], 'base64')); const px = brut(['-i', f]), at = (x, y) => [...px.subarray((y * c.w + x) * 4, (y * c.w + x) * 4 + 4)]; return { px, at, taille: px.length === c.w * c.h * 4 }; };
  const jaune = (v) => v[3] > 250 && Math.abs(v[0] - 255) + Math.abs(v[1] - 212) + Math.abs(v[2] - 59) < 24;

  await cmd('teamSave', { team: { name: 'AS Saint-Martin', short: 'ASSM', color: '#C8102E' } }); await cmd('teamSave', { team: { name: 'Vendée Basket Club', short: 'VBC', color: '#0B6E4F' } }); await until(() => S.teams.length === 2);
  const [h, a] = S.teams; await cmd('newMatch', { sport: 'basket', home: h.id, away: a.id }); await cmd('score', { side: 'home', value: 71 }); await cmd('score', { side: 'away', value: 68 }); await cmd('config', { patch: { signature: '@monclub' } });

  // ---------- L'image transparente ----------
  let c = await carte(); check('Les deux formats arrivent ensemble : story 1080×1920, publication 1080×1350', c.code === 200 && c.cle && c.story && c.post && [c.story.w, c.story.h, c.post.w, c.post.h].join() === '1080,1920,1080,1350', JSON.stringify({ ...c, story: undefined, post: undefined }));
  if (!c.story) throw new Error('pas d’image transparente');
  for (const [nom, k, haut, bas] of [['Story', 'story', 233, 144], ['Publication', 'post', 46, 34]]) {
    const f = c[k], p = pixels(f), [lx, ly, lw, lh] = f.logo, plein = (y) => { for (let x = 0; x < f.w; x += 7) if (p.at(x, y)[3] < 255) return false; return true; };
    check(`${nom} : une vraie image de la bonne taille`, p.taille);
    let voile = 0; for (let y = 0; y < f.zone - 400; y += 9) for (let x = 0; x < f.w; x += 9) if (p.at(x, y)[3] && !(x >= lx - 2 && x <= lx + lw + 2 && y >= ly - 2 && y <= ly + lh + 2)) voile++;
    check(`${nom} : la photo reste intacte autour du logo`, !voile, `${voile} points voilés`);
    let logo = 0; for (let y = ly; y < ly + lh; y += 3) for (let x = lx; x < lx + lw; x += 3) if (p.at(x, y)[3] > 200) logo++; check(`${nom} : le logo est là où c’est dit`, logo > 900, `${logo} points`);
    check(`${nom} : sous la photo, un fond plein`, [f.zone - 1, f.zone + 40, f.h - 1].every(plein) && !plein(f.zone - 400), `zone ${f.zone}`);
    let bord = 0; for (let y = 0; y < haut; y++) for (let x = 0; x < f.w; x += 5) if (p.at(x, y)[3]) bord++; for (let y = f.h - bas; y < f.h; y++) for (let x = 0; x < f.w; x += 5) if (p.at(x, y).slice(0, 3).join() !== '5,12,26') bord++;
    check(`${nom} : rien d’écrit là où Instagram pose ses boutons`, !bord, `${bord} points`);
    let cotes = 0; for (let y = 0; y < f.h; y += 3) for (let x = 0; x < 40; x += 3) for (const X of [x, f.w - 1 - x]) { const v = p.at(X, y); if (v[3] && v.slice(0, 3).join() !== '5,12,26') cotes++; } check(`${nom} : rien ne touche les côtés`, !cotes, `${cotes} points`);
  }
  // la case du vainqueur est en jaune : sa moitié en publication, sa ligne en story
  const gagne = (c) => { const p = pixels(c.post), s = pixels(c.story); let g = 0, d = 0, h = 0, b = 0; for (let y = c.post.zone - 20; y < c.post.h; y += 3) for (let x = 330; x < 750; x += 3) if (jaune(p.at(x, y))) x < 540 ? g++ : d++; for (let y = 1000; y < 1800; y += 3) for (let x = 760; x < 1020; x += 3) if (jaune(s.at(x, y))) y < c.story.zone + 180 ? h++ : b++; return { g, d, h, b }; };
  let g = gagne(c); check('Domicile gagne : sa case est jaune dans les deux formats', g.g > 500 && g.d < g.g / 9 && g.h > 500 && g.b < g.h / 9, JSON.stringify(g)); // les cases sont en biais : un coin dépasse du milieu
  const t0 = Date.now(), c2 = await carte(); check('Rien n’a changé : la même image, tout de suite', c2.cle === c.cle && c2.story.calque === c.story.calque && Date.now() - t0 < 150, `${Date.now() - t0} ms`);
  await cmd('score', { side: 'away', value: 74 }); const c3 = await carte(); g = gagne(c3); check('Le score change : une autre image, avec le bon vainqueur', c3.cle !== c.cle && g.g < g.d / 9 && g.d > 500 && g.h < g.b / 9 && g.b > 500, JSON.stringify(g));
  await cmd('teamText', { side: 'home', color: '#2E7BFF' }); check('Une couleur change : une autre image', (await carte()).cle !== c3.cle);
  await cmd('config', { patch: { signature: '' } }); const sans = await carte(); check('Pas encore de @ : le score descend un peu, rien ne casse', sans.code === 200 && sans.story.zone > c3.story.zone && sans.post.zone > c3.post.zone, `${sans.story.zone} / ${sans.post.zone}`); await cmd('config', { patch: { signature: '@monclub' } });

  // ---------- L'image finie revient du téléphone ----------
  const jpg = (c, s) => brutJpeg(c, s), brutJpeg = (c, s) => spawnSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', `color=${c}:s=${s}`, '-frames:v', '1', '-q:v', '2', '-f', 'mjpeg', '-']).stdout;
  const envoie = async (q, corps, adresse = base) => { const r = await fetch(`${adresse}/api/carte?${q}`, { method: 'POST', body: corps }); return { code: r.status, ...(await r.json().catch(() => ({}))) }; };
  c = await carte(); const story = jpg('0xD01CC0', '1080x1920'), post = jpg('0x18B040', '1080x1350');
  let r = await envoie(`f=story&cle=${c.cle}`, story), s = S.clips[0]; await until(() => S.clips[0].id === r.id); s = S.clips[0];
  check('Story reçue : dans Clips, prête, avec le bon score', r.code === 200 && s.type === 'image' && s.format === 'story' && s.label === 'SCORE FINAL' && s.status === 'prêt' && s.score === 'ASSM 71 – 74 VBC', `${r.code} ${r.error || ''} ${s.score}`);
  check('… le fichier est exactement celui du téléphone', s.file && /\.jpg$/.test(s.file) && fs.readFileSync(path.join(dir, s.file)).equals(story), s.file);
  const mini = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', path.join(dir, s.thumb || 'x')]).stdout.toString().trim(); check('… avec sa miniature', s.thumb !== s.file && mini === '377,670', mini);
  check('… et rien d’intime n’est envoyé aux téléphones', !('job' in s) && !('src' in s), Object.keys(s).join());
  const p = await envoie(`f=post&cle=${c.cle}`, post); await until(() => S.clips[0].id === p.id); check('Publication reçue', p.code === 200 && S.clips[0].format === 'post' && S.clips[0].file !== s.file, S.clips[0].file);
  const dl = await fetch(`${base}/clips/${encodeURIComponent(s.file)}?dl`); check('… et elle se télécharge', dl.ok && dl.headers.get('content-type') === 'image/jpeg' && /attachment/.test(dl.headers.get('content-disposition')));

  // le score bouge pendant qu'il choisit sa photo : l'image garde le score qu'elle montre
  const avant = c; await cmd('score', { side: 'home', value: 75 }); r = await envoie(`f=story&cle=${avant.cle}`, story); await until(() => S.clips[0].id === r.id); check('Score changé entre-temps : l’image est rangée avec le score qu’elle montre', r.code === 200 && S.clips[0].score === 'ASSM 71 – 74 VBC', S.clips[0].score);
  const n0 = S.clips.length, vieux = S.clips[0], f0 = path.join(dir, vieux.file); r = await envoie(`f=story&cle=${avant.cle}&remplace=${vieux.id}`, story); await until(() => S.clips[0].id === r.id); check('Cadrage repris : la nouvelle image remplace l’ancienne', r.code === 200 && S.clips.length === n0 && !fs.existsSync(f0) && !S.clips.some((x) => x.id === vieux.id), `${S.clips.length} au lieu de ${n0}`);

  // ---------- Ce qui est refusé ----------
  const n = () => fs.readdirSync(dir).filter((f) => /\.(jpg|png|mp4)$/.test(f)).length, n1 = n();
  r = await envoie(`f=story&cle=inconnue`, story); check('Image d’un autre lancement de l’appli : refusée, avec quoi faire', r.code === 409 && /recommence/i.test(r.error || ''), `${r.code} ${r.error}`);
  r = await envoie(`f=story&cle=${c.cle}`, Buffer.from('<html>pas une photo</html>')); check('Autre chose qu’une image : refusé', r.code === 400 && !!r.error, `${r.code} ${r.error}`);
  r = await envoie(`f=story&cle=${c.cle}`, post); check('Une image aux mauvaises dimensions : refusée', r.code === 400 && !!r.error, `${r.code} ${r.error}`);
  r = await envoie(`f=carre&cle=${c.cle}`, story); check('Un format inconnu : refusé', r.code === 400, `${r.code} ${r.error}`);
  r = await envoie(`f=story&cle=${c.cle}`, Buffer.concat([story, Buffer.alloc(13e6)])).catch((e) => ({ code: 0, error: e.message })); check('Trop lourde : refusée', r.code === 413, `${r.code} ${r.error}`);
  libre = 2e9 + 4096; r = await envoie(`f=story&cle=${c.cle}`, story); check('Disque presque plein : refusée, et c’est dit', r.code === 507 && /libère de la place/.test(r.error || ''), `${r.code} ${r.error}`); libre = 500e9;
  if (IP) { const x = await fetch(`http://${IP}:${PORT}/api/carte`), y = await envoie(`f=story&cle=${c.cle}`, story, `http://${IP}:${PORT}`); check('Un inconnu du Wi-Fi : ni lecture, ni envoi', x.status === 403 && y.code === 403, `${x.status} ${y.code}`); }
  check('Aucun fichier ne traîne après un refus', n() === n1 && !fs.readdirSync(path.join(dir, '.travail')).some((f) => /\.(txt|jpg)$/.test(f)), `${n()} au lieu de ${n1}`);

  // ---------- Le résumé finit sur la story, jamais sur la publication ----------
  await cmd('score', { side: 'home', value: 71 }); await until(() => S.match.home.score === 71); const fin = (f) => { const px = brut(['-sseof', '-0.3', '-i', path.join(dir, f), '-frames:v', '1', '-vf', 'scale=9:16']); return [...px.subarray(4 * 76, 4 * 76 + 3)]; }, prochain = async (l) => { await until(() => S.clips[0].label === l && S.clips[0].status !== 'en cours', 30000); return S.clips[0]; };
  await cmd('recap'); let v = await prochain('RÉSUMÉ'), k = v.status === 'prêt' ? fin(v.file) : []; check('Le résumé se termine sur ta story', v.status === 'prêt' && k[0] > 170 && k[1] < 70 && k[2] > 150, `${v.status} ${v.error} ${k.join()}`);
  await cmd('clipMontage', { ids: ['c1', 'c2', p.id] }); v = await prochain('MONTAGE'); k = v.status === 'prêt' ? fin(v.file) : []; check('Un montage avec la publication cochée : elle n’est pas étirée dedans', v.status === 'prêt' && v.seconds === 4 && k[1] < 60, `${v.status} ${v.error} ${v.seconds} s ${k.join()}`);
  await cmd('clipDelete', { ids: S.clips.filter((x) => x.format).map((x) => x.id) }); const pub = await envoie(`f=post&cle=${avant.cle}`, post); await until(() => S.clips[0].id === pub.id); await cmd('recap'); v = await prochain('RÉSUMÉ'); k = fin(v.file); check('Seulement une publication : le résumé fait sa propre carte', v.status === 'prêt' && !(k[1] > 120 && k[0] < 90) && S.clips.some((x) => x.type === 'image' && !x.format), `${v.status} ${k.join()}`);

  // ---------- Plus tard : un match passé, sa date, son partenaire ----------
  const auto = S.clips.find((x) => x.type === 'image' && !x.format); check('La carte sans photo dit qu’on peut y mettre une photo', auto.photo === true && !('job' in auto), Object.keys(auto).join());
  await cmd('sponsorSave', { sponsor: { name: 'Garage Morel', logo: '/images/logo.png', main: true } }); await until(() => S.sponsors.length === 1); const ap = await carte(); let orange = 0; const pp = pixels(ap.post), ps = pixels(ap.story), or = (v) => v[3] > 250 && Math.abs(v[0] - 228) + Math.abs(v[1] - 87) + Math.abs(v[2] - 46) < 30; for (const [q, o] of [[pp, ap.post], [ps, ap.story]]) { let m = 0; for (let y = 900; y < o.h; y += 3) for (let x = 600; x < 1060; x += 3) if (or(q.at(x, y))) m++; if (m > 300) orange++; } check('Le partenaire du match est sur les deux images', orange === 2, `${orange} sur 2`);
  await cmd('newMatch', { sport: 'basket', home: a.id, away: h.id }); await cmd('score', { side: 'home', value: 2 }); const passe = await carte('?id=' + auto.id), neuf = await carte(); check('Match suivant commencé : la carte d’avant garde ses équipes et son score', passe.code === 200 && passe.score === 'ASSM 71 – 74 VBC' && neuf.score === 'VBC 2 – 0 ASSM', `${passe.score} / ${neuf.score}`);
  r = await envoie(`f=story&cle=${passe.cle}`, story); await until(() => S.clips[0].id === r.id); check('… et sa photo est rangée sous ce match-là', r.code === 200 && S.clips[0].score === 'ASSM 71 – 74 VBC', S.clips[0].score);
  check('Carte d’une ancienne version : on le dit', (await carte('?id=vieille')).code === 404 && !S.clips.find((x) => x.id === 'vieille').photo);
  const ok = results.every(Boolean); console.log(ok ? `\nPHOTO DU SCORE FINAL OK (${results.length} vérifications)` : '\nPHOTO DU SCORE FINAL KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
