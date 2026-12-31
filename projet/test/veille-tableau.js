// La veille, côté tableau : quand la caméra qui lit le score se fige, la lecture s'arrête, le dit, et ne touche plus à ce qui est noté à la main.
process.env.TABLO_CAM_MS = '200'; process.env.TABLO_HEALTH_MS = '250';
const { salle, sleep } = require('./salle'), { Toile } = require('../src/formes');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const petite = (vit) => { const t = new Toile(160, 90); for (let i = 0; i < t.px.length; i += 4) { t.px[i] = t.px[i + 1] = t.px[i + 2] = 90 + (vit && Math.random() < 0.03 ? 1 : 0); t.px[i + 3] = 255; } return t.png(); };
const VIT = Array.from({ length: 16 }, () => petite(true)), FIGEE = petite(false);

(async () => {
  const s = await salle(9005, 4635), st = s.mock.st, cmd = s.cmd, MUR = 'Cam 4 Mur', fige = {}; let k = 0, sec = 451, gele = null;
  // le tableau du mur : son chrono descend, une seconde par seconde ; figée, la caméra rend toujours la même image
  const chrono = () => { const r = Math.max(0, sec - Math.floor((Date.now() - depart) / 1000)); return `${Math.floor(r / 60)}:${String(r % 60).padStart(2, '0')}`; }; let depart = Date.now(); const images = new Map();
  const mur = () => { const c = chrono(); if (!images.has(c)) images.set(c, s.vue({ home: '12', away: '9', clock: c }, {})); return images.get(c); };
  st.inputs[MUR] = { kind: 'dshow_input', settings: {} }; const S = () => s.S, al = () => S().direct.alert || {}, dit = () => `${al().level || ''} ${al().text || ''} / ${al().help || ''}`;
  await cmd('newMatch', { sport: 'basket' }); await cmd('config', { patch: { ocr: { source: MUR } } }); await s.regle('Mur');
  st.onShot = (q, cb) => (q.imageFormat === 'png' ? cb(fige[q.sourceName] ? FIGEE : VIT[++k % 16]) : cb(fige[q.sourceName] ? gele : mur()));
  const gel = (nom, oui) => { gele = mur(); fige[nom] = oui; };
  await cmd('cameraSet', { i: 0, src: 'input:Cam 1 Sony' }); await cmd('cameraSet', { i: 2, src: 'input:Cam Tableau' }); await s.attend(() => S().config.cameras[0].scene && S().config.cameras[2].scene, 4000); await cmd('scene', { name: S().config.cameras[0].scene });
  await cmd('config', { patch: { ocr: { source: MUR, enabled: true } } }); s.ws.send('{"type":"hello","role":"app"}');
  check('Lecture automatique : la caméra du tableau est regardée aussi', await s.attend(() => (S().veille.tableau || {}).etat === 'ok', 8000), JSON.stringify(S().veille.tableau));
  await s.attend(() => s.score() === '12-9' && S().match.clock.running, 15000); check('Le score et le chrono sont lus', s.score() === '12-9' && S().match.clock.running, `${s.score()}, chrono ${Math.round(S().match.clock.seconds)}`);
  st.key = 'x'; await cmd('liveStart', { stream: true }); await s.attend(() => S().direct.stream, 4000); gel(MUR, true); await s.attend(() => al().key, 8000);
  check('Tableau figé : le score affiché ne suit plus, alerte rouge', dit() === 'ko La caméra du tableau est figée / Le score ne suit plus : note-le à la main, puis vérifie sa batterie et son câble.', dit());
  await s.attend(() => S().ocr.status === 'erreur', 4000); check('La lecture s’arrête, et dit pourquoi', S().ocr.status === 'erreur' && /figée/.test(S().ocr.error), `${S().ocr.status} : ${S().ocr.error}`);
  await cmd('clockSet', { seconds: 300 }); await cmd('clockStart'); await cmd('score', { side: 'home', delta: 2 }); await s.attend(() => s.score() === '14-9' && S().match.clock.running, 2000);
  check('Le chrono lancé et le score noté à la main ne sont plus touchés', await s.tient(() => S().match.clock.running && s.score() === '14-9', 3000), `${s.score()}, chrono ${S().match.clock.running ? 'en marche' : 'arrêté'}`);
  gel(MUR, false); check('L’image revient : la lecture reprend toute seule', await s.attend(() => S().ocr.status === 'actif' && !al().key, 8000), `${S().ocr.status} ${dit()}`);
  check('Le score noté à la main reste, tant que le tableau montre l’ancien', await s.tient(() => s.score() === '14-9', 2000), s.score());
  await cmd('config', { patch: { ocr: { source: 'Cam Tableau' } } }); await s.attend(() => (S().veille.cams[2] || {}).etat === 'ok', 6000); gel('Cam Tableau', true); await s.attend(() => /CAM 3/.test(al().text || ''), 8000); check('… comptée une seule fois : ce n’est pas une caméra en plus', S().veille.tableau === null && S().veille.cams[2].etat === 'figee', JSON.stringify(S().veille));
  check('Si c’est CAM 3 qui lit le tableau, une seule alerte dit les deux', dit() === 'ko CAM 3 est figée / Elle lit le tableau : note le score à la main, puis vérifie sa batterie et son câble.' && S().direct.alerts.length === 1, `${dit()} (${S().direct.alerts.length})`);
  await cmd('scene', { name: S().config.cameras[2].scene }); await s.attend(() => /antenne/.test(al().text || ''), 5000);
  check('Et si elle est à l’antenne : où aller, et le score à la main', dit() === 'ko CAM 3 est figée à l’antenne / Passe sur CAM 1 et note le score à la main : c’est elle qui lit le tableau.', dit());
  await cmd('config', { patch: { ocr: { enabled: false } } }); await s.attend(() => !/tableau/.test(al().help || ''), 4000); check('Lecture éteinte : on ne parle plus du tableau', dit() === 'ko CAM 3 est figée à l’antenne / Passe sur CAM 1, puis vérifie sa batterie et son câble.' && !S().veille.tableau, dit());
  await sleep(50); const ok = results.every(Boolean); console.log(ok ? `\nVEILLE DU TABLEAU OK (${results.length} vérifications)` : '\nVEILLE DU TABLEAU KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
