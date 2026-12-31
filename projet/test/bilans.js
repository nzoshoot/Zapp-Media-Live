// Bilans partenaires : le temps d'antenne doit être juste (rien hors diffusion, pas de double compte),
// et le document PDF doit sortir. 1re partie : temps simulé. 2e partie : vrai serveur + faux OBS.
const fs = require('fs'), os = require('os'), path = require('path');
const { spawnSync } = require('child_process');
const { createMock } = require('./mock-obs');
const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail !== '' ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const near = (a, b, tol) => Math.abs(a - b) <= tol;

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-bilans-'));
  // ---------- Temps simulé ----------
  const { Bilans, duration } = require('../src/bilans');
  const mk = (n) => { const d = path.join(dir, n); fs.mkdirSync(d, { recursive: true }); return new Bilans({ dataDir: d, clips: {} }); };
  const match = { sport: 'Basket', home: { name: 'A', short: 'A', score: 1 }, away: { name: 'B', short: 'B', score: 0 } };
  const A = { key: 'a', name: 'Alpha', kind: 'bar' }, B = { key: 'b', name: 'Beta', kind: 'bar' };
  const T0 = 1.8e12, run = (b, from, ms, view) => { for (let t = from; t < from + ms; t += 250) b.tick(t, typeof view === 'function' ? view(t) : { match, ...view }); return from + ms; };
  let b = mk('s1'), t = T0 + 1000;
  t = run(b, t, 60000, { matchId: T0, live: '', items: [A] });
  check('Hors diffusion : rien n’est compté', b.publicList().length === 0);
  t = run(b, t, 3600e3, (x) => ({ match, matchId: T0, live: 'stream', items: [Math.floor(x / 8000) % 2 ? A : B] }));
  let r = b.find(T0);
  check('1 h en rotation à deux : 30 min chacun', near(r.partners.a.ms, 1800e3, 9000) && near(r.partners.b.ms, 1800e3, 9000), `${duration(r.partners.a.ms)} / ${duration(r.partners.b.ms)}`);
  check('Passages comptés un par un', near(r.partners.a.n, 225, 1), r.partners.a.n);
  const avant = r.partners.a.ms;
  t = run(b, t, 10000, { matchId: T0, live: 'stream', items: [A, { ...A, kind: 'banner' }] });
  check('Bandeau + logo en même temps : le total ne compte qu’une fois', near(r.partners.a.ms - avant, 10000, 300) && near(r.partners.a.kinds.banner.ms, 10000, 300));
  b.tick(t + 600e3, { match, matchId: T0, live: 'stream', items: [A] });
  check('PC en veille 10 min : pas de temps inventé', r.partners.a.ms - avant < 12000);
  // lendemain : l'écran d'attente compte pour le match d'après, pas pour celui d'hier
  const T1 = T0 + 86400e3; const hier = r.partners.a.ms;
  t = run(b, T1 - 60000, 60000, { matchId: T0, live: 'stream', items: [{ ...A, kind: 'full' }] });
  run(b, T1, 10000, { matchId: T1, live: 'stream', items: [A] });
  check('Attente d’avant-match rattachée au bon match', r.partners.a.ms === hier && near(b.find(T1).partners.a.ms, 70000, 1000), duration(b.find(T1).partners.a.ms));
  b.save(); const relu = new Bilans({ dataDir: path.join(dir, 's1'), clips: {} });
  check('Bilans retrouvés après redémarrage', relu.publicList().length === 2);

  // ---------- Serveur réel ----------
  const png = (f, c, s) => spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'lavfi', '-i', `color=c=${c}:s=${s}`, '-frames:v', '1', f]);
  const logo = path.join(dir, 'logo.png'), logo2 = path.join(dir, 'logo2.png'); png(logo, '0xE5223A', '300x120'); png(logo2, '0x0B6E4F', '200x200');
  const mock = createMock({ port: 4496, password: '', quiet: true, adMs: 3000 });
  process.env.TABLO_DATA = path.join(dir, 'donnees'); process.env.TABLO_PORT = '8821'; process.env.TABLO_NO_BROWSER = '1';
  process.env.TABLO_OBS_CONFIG = path.join(dir, 'aucun.json');
  const { start } = require('../src/server'); await start();
  const base = 'http://localhost:8821';
  const post = (o) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then(async (x) => ({ ok: x.ok, j: await x.json() }));
  const state = () => new Promise((ok) => { const W = require('ws'); const w = new W('ws://localhost:8821/ws'); w.on('message', (m) => { ok(JSON.parse(m).state); w.close(); }); });
  const up = (f) => fetch(base + '/api/upload', { method: 'POST', body: JSON.stringify({ dataUrl: 'data:image/png;base64,' + fs.readFileSync(f).toString('base64') }) }).then((x) => x.json()).then((x) => x.url);
  try {
    await post({ cmd: 'config', patch: { signature: '@test', sponsorInterval: 3, obs: { host: '127.0.0.1', port: 4496, password: '' } } }); await sleep(1200);
    await post({ cmd: 'sponsorSave', sponsor: { id: 's1', name: 'Boulangerie 100 % L’Été', logo: await up(logo), main: true } });
    await post({ cmd: 'sponsorSave', sponsor: { id: 's2', name: 'Garage: Dupont & Fils', logo: await up(logo2) } });
    await fetch(base + '/api/ad/upload?ext=png&name=' + encodeURIComponent('Garage Dupont et fils'), { method: 'POST', body: fs.readFileSync(logo2) });
    const ad = (await state()).ads[0]; await post({ cmd: 'adSave', ad: { id: ad.id, duration: 3, sponsorId: 's2' } });
    await post({ cmd: 'newMatch', sport: 'basket' });
    mock.output(['rtmp_output']); await sleep(2500);
    check('Habillage absent de la scène : rien n’est compté', (await state()).bilans.length === 0);
    await post({ cmd: 'installOverlay' }); await sleep(7000);
    await post({ cmd: 'banner', sponsorId: 's1', seconds: 4 }); await sleep(4500);
    await post({ cmd: 'adPlay', id: ad.id }); await sleep(4500);
    await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await sleep(4000);
    await post({ cmd: 'overlay', mode: 'bar' });
    mock.output([]); await sleep(1200);
    const f = path.join(process.env.TABLO_DATA, 'bilans.json'), rd = () => JSON.parse(fs.readFileSync(f))[0];
    let x = rd(); const k = (s, kind) => ((x.partners[s] || { kinds: {} }).kinds[kind] || { ms: 0, n: 0 });
    check('Bandeau 4 s mesuré', near(k('s1', 'banner').ms, 4000, 600), k('s1', 'banner').ms);
    check('Spot 3 s compté pour le bon partenaire', near(k('s2', 'ad').ms, 3000, 700), k('s2', 'ad').ms);
    check('Écran plein : partenaire principal seulement', near(k('s1', 'full').ms, 4000, 600) && !k('s2', 'full').ms, k('s1', 'full').ms);
    check('Les deux logos tournent sous le score', k('s1', 'bar').ms > 2000 && k('s2', 'bar').ms > 2000);
    // pendant une interview la barre du score est cachée : ses logos ne doivent pas être comptés
    const barre = () => k('s1', 'bar').ms + k('s2', 'bar').ms, b0 = barre(), d0 = x.streamMs;
    await post({ cmd: 'interviewShow', name: 'Camille Durand' }); mock.output(['rtmp_output']); await sleep(4000); mock.output([]); await sleep(1200); x = rd();
    check('Interview : direct mesuré, logos de la barre non comptés', x.streamMs - d0 > 3000 && barre() === b0, `direct +${x.streamMs - d0} ms, logos +${barre() - b0} ms`);
    await post({ cmd: 'interviewHide' }); mock.output(['rtmp_output']); await sleep(4000); mock.output([]); await sleep(1200); x = rd();
    check('Interview retirée : les logos comptent à nouveau', barre() - b0 > 2500, `+${barre() - b0} ms`);
    check('Total jamais supérieur au direct', Object.values(x.partners).every((p) => p.ms <= x.streamMs + 1) && x.streamMs > 15000);
    check('Captures de l’antenne gardées', ['banner', 'full', 'bar'].every((q) => x.partners.s1.shots.some((s) => s.kind === q)) && x.partners.s2.shots.some((s) => s.kind === 'ad'), x.partners.s1.shots.map((s) => s.kind).join());
    const ms = x.streamMs; await sleep(2000); x = rd();
    check('Direct coupé : le compteur s’arrête', x.streamMs === ms);
    mock.output(['ffmpeg_muxer']); await sleep(6500); mock.output([]); await sleep(800); x = rd();
    check('Enregistrement seul : compté à part', x.recordMs > 4000 && x.streamMs === ms, x.recordMs);
    // la photo derrière le score final porte aussi le logo du partenaire : son bilan le dit
    const sans = rd().partners.s1.card, { cle } = await (await fetch(base + '/api/carte')).json(), jpg = require('child_process').execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'color=red:s=1080x1920', '-frames:v', '1', '-f', 'mjpeg', '-']);
    const envoi = await fetch(`${base}/api/carte?f=story&cle=${cle}`, { method: 'POST', body: jpg }); await sleep(300); check('Score final avec une photo : le partenaire l’a dans son bilan', envoi.ok && !sans && rd().partners.s1.card === true, `${envoi.status}, avant ${!!sans}, après ${rd().partners.s1.card}`);
    await post({ cmd: 'finalCard' });
    // documents
    await post({ cmd: 'bilanViews', id: x.id, views: 1240 });
    for (const key of ['s1', 's2']) await post({ cmd: 'bilanMake', id: x.id, key });
    let s; for (let i = 0; i < 60; i++) { await sleep(400); s = await state(); if (s.bilans[0].partners.every((p) => p.doc && p.doc.status !== 'en cours')) break; }
    const docs = s.bilans[0].partners.map((p) => p.doc);
    check('Deux documents fabriqués', docs.every((d) => d && d.status === 'prêt'), docs.map((d) => d && (d.error || d.status)).join(' | '));
    const pdf = await fetch(`${base}/bilans/${x.id}/${encodeURIComponent(docs[0].pdf)}?dl`), buf = Buffer.from(await pdf.arrayBuffer());
    check('PDF téléchargeable', pdf.ok && pdf.headers.get('content-type') === 'application/pdf' && /attachment/.test(pdf.headers.get('content-disposition')) && buf.slice(0, 5).toString() === '%PDF-', `${Math.round(buf.length / 1024)} Ko`);
    check('Nom de fichier propre', docs.every((d) => /^Bilan_[\w-]+\.pdf$/.test(d.pdf)), docs[0].pdf);
    if (process.env.BILAN_OUT) for (const d of docs) for (const q of [d.pdf, d.image]) fs.copyFileSync(path.join(process.env.TABLO_DATA, 'bilans', String(x.id), q), path.join(process.env.BILAN_OUT, q));
    check('Rien en dehors du dossier des bilans', !(await fetch(`${base}/bilans/${x.id}/..%2F..%2Freglages.json`)).ok);
    check('Bilan inconnu refusé', !(await post({ cmd: 'bilanMake', id: 1, key: 's1' })).ok);
    await post({ cmd: 'bilanDelete', id: x.id }); s = await state();
    check('Bilan supprimé avec ses fichiers', s.bilans.length === 0 && !fs.existsSync(path.join(process.env.TABLO_DATA, 'bilans', String(x.id))));
  } finally { await mock.close(); }
  const bad = results.filter((x) => !x).length;
  console.log(bad ? `\n${bad} PROBLÈME(S)` : `\nBILANS PARTENAIRES OK (${results.length} vérifications)`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
