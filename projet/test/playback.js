// Replays, ralentis et pubs de bout en bout avec le faux OBS.
const fs = require('fs'), os = require('os'), path = require('path');
const WS = require('ws');
const { createMock } = require('./mock-obs');

const results = [];
const check = (name, ok, detail = '') => { results.push(ok); console.log(`${ok ? '✓' : '✗'} ${name}${detail ? ' — ' + detail : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const mock = createMock({ port: 4477, password: 'pw', replayMs: 30000, adMs: 2500, quiet: true });
  process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-pb-'));
  process.env.TABLO_PORT = '8843';
  const { start } = require('../src/server');
  await start();
  const base = 'http://localhost:8843';
  const post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ ok: r.ok, j: await r.json() }));
  const ws = new WS(base.replace('http', 'ws') + '/ws'); let S = null;
  const phases = []; // déroulé vu par les pages : [phase, heure, scène OBS]
  ws.on('message', (m) => { const x = JSON.parse(m); if (!x.state) return; S = x.state; const p = S.playback; if (p && (!phases.length || phases[phases.length - 1][0] !== p.phase)) phases.push([p.phase, Date.now(), mock.st.current]); });

  // OBS déjà réglé par l'ancienne version (TABLO) : tout doit être renommé, rien recréé en double
  mock.st.scenes['TABLO Replay'] = [{ id: 900, source: 'TABLO Média replay', enabled: true }];
  mock.st.inputs['TABLO Média replay'] = { kind: 'ffmpeg_source', settings: {} };
  mock.st.inputs['TABLO Habillage'] = { kind: 'browser_source', settings: { url: 'http://localhost:8843/overlay' } };
  mock.st.scenes['Plan large'].push({ id: 901, source: 'TABLO Habillage', enabled: true });
  await post({ cmd: 'config', patch: { obs: { host: '127.0.0.1', port: 4477, password: 'pw' }, replay: { normalSeconds: 4, slowSeconds: 3, slowSpeed: 50 } } });
  await sleep(1500);
  check('OBS connecté', S && S.obs.connected);
  check('Anciennes scènes TABLO renommées (pas de doublon)', !mock.st.scenes['TABLO Replay'] && mock.st.scenes['ZAPP LIVE · Replay'].some((i) => i.id === 900));
  check('Anciennes sources TABLO renommées', !Object.keys(mock.st.inputs).some((n) => n.startsWith('TABLO ')) && mock.st.scenes['Plan large'].some((i) => i.source === 'ZAPP LIVE · Habillage'));
  check('Scènes de l’appli créées dans OBS', !!(mock.st.scenes['ZAPP LIVE · Replay'] && mock.st.scenes['ZAPP LIVE · Pub']));
  check('Sources replay / pub créées', ['ZAPP LIVE · Média replay', 'ZAPP LIVE · Habillage replay', 'ZAPP LIVE · Pub vidéo', 'ZAPP LIVE · Pub image'].every((n) => mock.st.inputs[n]));
  check('Tampon de relecture démarré automatiquement', mock.st.rbActive && S.playback.replayBuffer.active);

  const pressed = mock.st.log.filter(([t]) => t === 'PressInputPropertiesButton').map(([, q]) => q.inputName + '/' + q.propertyName);
  check('Mise à jour : pages de l’habillage rechargées dans OBS', pressed.includes('ZAPP LIVE · Habillage/refreshnocache') && new Set(pressed).size === pressed.length, pressed.join(', '));
  check('Version des pages envoyée aux écrans', /^[0-9a-f]{12}$/.test(S.build || ''), S.build);

  // ----- Ralenti -----
  await post({ cmd: 'scene', name: 'Cam 2 — Banc' });
  const t0 = Date.now();
  const r = await post({ cmd: 'replay', slow: true });
  check('Ralenti lancé sans erreur', r.ok, r.j.error);
  check('Passage sur la scène TABLO Replay', mock.st.current === 'ZAPP LIVE · Replay');
  const media = mock.st.inputs['ZAPP LIVE · Média replay'].settings;
  check('Vitesse 50 % appliquée', media.speed_percent === 50, `vitesse ${media.speed_percent}`);
  check('Fichier du replay chargé', /Replay 1\.mkv$/.test(media.local_file));
  const cur = mock.st.media['ZAPP LIVE · Média replay'].cursor;
  check('Les 3 dernières secondes, lancées pendant que le volet se retire', cur === 26350, `curseur ${cur} ms`);
  check('Appli : lecture « RALENTI » en cours', S.playback.kind === 'replay' && /RALENTI/.test(S.playback.label));
  const r2 = await post({ cmd: 'replay', slow: false });
  check('Double appui refusé proprement', !r2.ok && /déjà/.test(r2.j.error));
  while (mock.st.current === 'ZAPP LIVE · Replay' && Date.now() - t0 < 25000) await sleep(100);
  const dur = (Date.now() - t0) / 1000;
  check('Retour automatique à la scène d’avant', mock.st.current === 'Cam 2 — Banc', `après ${dur.toFixed(1)} s (attendu ≈ 7 s + volets)`);
  await sleep(900);
  check('Appli : plus rien en cours', !S.playback.kind);
  const at = (ph) => phases.find((x) => x[0] === ph) || ['', 0, ''], play = at('play'), inn = at('in'), out = at('out'), back = at('back');
  check('Volet : enregistrement, page, action, page, direct', phases.map((x) => x[0]).slice(-6).join('>') === 'save>in>play>out>back>', phases.map((x) => x[0]).join('>'));
  check('Page REPLAY pleine ≈ 3 s avant l’action', play[1] - inn[1] - 1900 > 2800 && play[1] - inn[1] - 1900 < 3700, `${play[1] - inn[1] - 1900} ms`);
  // écran noir : OBS efface les pages cachées, la même page doit donc rester à l'antenne dans les deux scènes
  const rs = mock.st.scenes['ZAPP LIVE · Replay'];
  check('Habillage du direct au premier plan de la scène replay, ancienne page éteinte', rs[rs.length - 1].source === 'ZAPP LIVE · Habillage' && rs.filter((i) => i.source === 'ZAPP LIVE · Habillage').length === 1 && rs.find((i) => i.source === 'ZAPP LIVE · Habillage replay').enabled === false, rs.map((i) => i.source).join(' < '));
  check('Le volet couvre le direct avant le changement de scène', inn[2] === 'Cam 2 — Banc' && play[2] === 'ZAPP LIVE · Replay');
  check('Au retour, la caméra revient sous la page', back[2] === 'Cam 2 — Banc' && back[1] - out[1] > 1200, `${back[1] - out[1]} ms`);

  // ----- Replay normal + arrêt manuel -----
  await post({ cmd: 'replay', slow: false });
  check('Replay normal : vitesse 100 %', mock.st.inputs['ZAPP LIVE · Média replay'].settings.speed_percent === 100);
  await sleep(800);
  await post({ cmd: 'playbackStop' });
  await sleep(700);
  check('Bouton Stop : retour immédiat au direct', mock.st.current === 'Cam 2 — Banc');
  await sleep(300);
  await post({ cmd: 'config', patch: { replay: { wipe: 4 } } }); await sleep(100);
  check('Durée de la page réglable', S.config.replay.wipe === 4);
  // Stop pendant la page d'entrée : pas de replay, le direct revient
  const p4 = post({ cmd: 'replay', slow: false }); await sleep(2600);
  check('Page d’entrée en cours', S.playback.phase === 'in');
  await post({ cmd: 'playbackStop' }); await p4; await sleep(700);
  check('Stop pendant la page : direct rétabli', mock.st.current === 'Cam 2 — Banc' && !S.playback.kind, `${mock.st.current} / ${S.playback.phase}`);
  // Stop pendant l'enregistrement de l'action : aucun volet à l'antenne
  phases.length = 0; const p5 = post({ cmd: 'replay', slow: false }); await sleep(90); await post({ cmd: 'playbackStop' }); await p5; await sleep(500);
  check('Stop immédiat : aucun volet à l’antenne', !phases.some((x) => x[0] === 'in') && mock.st.current === 'Cam 2 — Banc' && !S.playback.kind, phases.map((x) => x[0]).join('>'));

  // ----- Pub vidéo -----
  const up = await fetch(base + '/api/ad/upload?ext=mp4&name=Spot%20Garage', { method: 'POST', body: Buffer.alloc(200000, 1) });
  const ad = await up.json();
  check('Envoi d’une pub vidéo', up.ok && ad.type === 'video', ad.error);
  const upImg = await fetch(base + '/api/ad/upload?ext=png&name=Visuel%20Boulangerie', { method: 'POST', body: fs.readFileSync(path.join(__dirname, '..', 'public', 'icon-512.png')) });
  const adImg = await upImg.json();
  check('Envoi d’une pub image', upImg.ok && adImg.type === 'image');
  const bad = await fetch(base + '/api/ad/upload?ext=exe&name=x', { method: 'POST', body: 'x' });
  check('Fichier non vidéo/image refusé', bad.status === 400);
  await post({ cmd: 'adSave', ad: { id: adImg.id, duration: 3 } });
  await sleep(200);
  check('Pubs visibles dans l’appli', S.ads.length === 2);

  await post({ cmd: 'scene', name: 'Plan large' });
  let t1 = Date.now();
  const p1 = await post({ cmd: 'adPlay', id: ad.id });
  check('Pub vidéo lancée', p1.ok, p1.j.error);
  check('Passage sur la scène TABLO Pub', mock.st.current === 'ZAPP LIVE · Pub');
  const items = mock.st.scenes['ZAPP LIVE · Pub'];
  check('Vidéo visible, image masquée', items.find((i) => i.source === 'ZAPP LIVE · Pub vidéo').enabled && !items.find((i) => i.source === 'ZAPP LIVE · Pub image').enabled);
  while (mock.st.current === 'ZAPP LIVE · Pub' && Date.now() - t1 < 10000) await sleep(100);
  check('Retour auto au direct à la fin du spot', mock.st.current === 'Plan large', `après ${((Date.now() - t1) / 1000).toFixed(1)} s (spot de 2,5 s)`);

  // ----- Pub image -----
  t1 = Date.now();
  await post({ cmd: 'adPlay', id: adImg.id });
  check('Pub image affichée', mock.st.current === 'ZAPP LIVE · Pub' && items.find((i) => i.source === 'ZAPP LIVE · Pub image').enabled);
  check('Bon fichier image', mock.st.inputs['ZAPP LIVE · Pub image'].settings.file.endsWith(adImg.file));
  while (mock.st.current === 'ZAPP LIVE · Pub' && Date.now() - t1 < 10000) await sleep(100);
  const d2 = (Date.now() - t1) / 1000;
  check('Image affichée 3 s puis retour au direct', mock.st.current === 'Plan large' && d2 > 2.8 && d2 < 5, `${d2.toFixed(1)} s`);

  // ----- Durées par sport -----
  await post({ cmd: 'sport', sport: 'rugby' }); await sleep(200);
  check('Rugby : durées conseillées 15 s / 5 s', S.config.replay.normalSeconds === 15 && S.config.replay.slowSeconds === 5);
  await post({ cmd: 'sport', sport: 'hockey' }); await sleep(200);
  check('Hockey : ralenti 50 %, 8 s à l’antenne au plus', S.config.replay.slowSpeed === 50 && S.config.replay.slowSeconds === 4);
  await post({ cmd: 'sport', sport: 'basket' }); await sleep(200);
  check('Basket : tes retouches conservées (4 s)', S.config.replay.normalSeconds === 4 && S.config.replayCustom);
  await post({ cmd: 'config', patch: { replay: { reset: true } } }); await sleep(200);
  check('Retour aux durées conseillées du basket (8 s / 4 s)', S.config.replay.normalSeconds === 8 && S.config.replay.slowSeconds === 4 && !S.config.replayCustom);

  // ----- Pas de tampon de relecture dans OBS -----
  mock.st.rbActive = false; mock.st.rbEnabled = false;
  const r3 = await post({ cmd: 'replay', slow: false });
  check('Sans tampon OBS : message clair, pas de plantage', !r3.ok && /tampon de relecture/i.test(r3.j.error), r3.j.error);
  check('Reste sur la scène du direct', mock.st.current === 'Plan large');

  // ----- OBS coupé pendant une pub -----
  mock.st.rbEnabled = true;
  await post({ cmd: 'adPlay', id: adImg.id });
  await mock.close();
  await sleep(1500);
  check('OBS coupé pendant une lecture : TABLO ne reste pas bloqué', !S.playback.kind);
  check('Image : durée exacte', d2 > 2.8 && d2 < 3.6, `${d2.toFixed(1)} s`);

  const ok = results.every(Boolean);
  console.log(ok ? `\nREPLAYS ET PUBS OK (${results.length} vérifications)` : '\nREPLAYS ET PUBS KO');
  process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
