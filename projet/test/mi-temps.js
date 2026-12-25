// Mi-temps : les actions gardées repassent en plein écran, le micro se coupe puis revient, la reprise est annoncée
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium, devices } = require('playwright');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const NEWS = String(require('../src/version').build); // nouveautés déjà vues
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(40); } return false; };
const R = 'ZAPP LIVE · Média replay', SC = 'ZAPP LIVE · Replay', min = 60000;
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zml-mitemps-')), cfg = path.join(dir, 'obs.json'), data = path.join(dir, 'donnees'); fs.mkdirSync(data);
  fs.writeFileSync(cfg, JSON.stringify({ server_enabled: true, server_port: 4521, auth_required: true, server_password: 'p' }));
  const video = (n) => { const f = path.join(dir, `Replay ${n}.mkv`); fs.writeFileSync(f, 'x'); return f; }, nom = (f) => path.basename(f, '.mkv').replace('Replay ', '');
  const obs = () => createMock({ port: 4521, password: 'p', quiet: true, replayMs: 6000, saveDelayMs: 60 });
  let mock = obs(), st = mock.st;
  st.inputs['Micro salle'] = { kind: 'wasapi_input_capture', settings: {} }; st.inputs['Micro commentateur'] = { kind: 'wasapi_input_capture', settings: {}, muted: true }; st.inputs['Son du PC'] = { kind: 'wasapi_output_capture', settings: {} };
  // match repris après une coupure du PC, en pleine pause ; les clips d'avant cette version n'ont pas gardé leur vidéo d'origine
  const t0 = Date.now(), clip = (id, ago, x) => ({ id, file: id + '.mp4', thumb: id + '.jpg', label: 'REPLAY', score: `ASM ${50 - ago} – 18 VBC`, meta: `Basket · QT2 · ${ago}:28`, at: t0 - ago * min, status: 'prêt', error: '', seconds: 2, ...x });
  const a = (n, x = {}) => ({ src: { file: video(n), dur: 1.6, speed: 100, slow: false, fromEnd: 1.6, ...x } });
  fs.writeFileSync(path.join(data, 'clips.json'), JSON.stringify([
    clip('g', 1, { type: 'image', label: 'SCORE FINAL' }), clip('f', 2, { ...a('F', { dur: 4.5, fromEnd: 4.5 }), auto: true, label: '3 POINTS' }), clip('e', 3, a('illisible')), clip('d2', 4, { ...a('D2'), at: t0 - 4 * min + 500 }), clip('d', 4, a('D')),
    clip('c2', 5, { src: { file: video('C'), dur: 0.8, speed: 50, slow: true, start: 5.2 }, label: 'RALENTI' }), clip('c', 6, a('C')), clip('b', 7, {}), clip('a', 8, a('A')), clip('z', 200, a('Z')),
  ]));
  fs.writeFileSync(path.join(data, 'match.json'), JSON.stringify({ sport: 'basket', startedAt: t0 - 60 * min, savedAt: t0, period: 2, clock: { seconds: 0, running: false, at: t0 }, overlay: { mode: 'full', label: 'MI-TEMPS' }, pause: { at: t0 - 3 * min, until: t0 + 9 * min }, home: { teamId: '', name: 'AS Saint-Martin', short: 'ASM', color: '#C8102E', logo: '', score: 42 }, away: { teamId: '', name: 'Vendée Basket Club', short: 'VBC', color: '#0B6E4F', logo: '', score: 38 } }));
  fs.writeFileSync(path.join(data, 'reglages.json'), JSON.stringify({ port: 8921, replay: { wipe: 1, v24: true, autoStart: true }, signature: '@ma-chaine' }));
  fs.writeFileSync(path.join(data, 'sponsors.json'), JSON.stringify([{ id: 's1', name: 'Boulangerie Martin', logo: '', main: true, active: true }, { id: 's2', name: 'Garage Leroy', logo: '', main: false, active: true }]));
  Object.assign(process.env, { TABLO_DATA: data, TABLO_PORT: '8921', TABLO_OBS_CONFIG: cfg, TABLO_NO_BROWSER: '1' });
  require('../src/main.js'); await sleep(2000);
  const B = 'http://localhost:8921', post = (o) => fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
  const b = await chromium.launch(), errs = [];
  const open = async (o, url, sel) => {
    const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(url + ' : ' + e.message));
    await p.addInitScript((v) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); localStorage.setItem('zapp-lancer', 'ecrans'); }, NEWS);
    await p.goto(B + url); await until(() => p.evaluate(() => !!(window.TABLO && TABLO.state)));
    if (sel) { await until(() => p.evaluate(() => { const i = document.getElementById('intro'); return !i || i.classList.contains('gone'); })); if (await p.isVisible('#stCont')) await p.click('#stCont'); }
    return p;
  };
  try {
    const h = await open({ viewport: { width: 1920, height: 1080 } }, '/overlay');
    const S = () => h.evaluate(() => TABLO.state), pb = async () => (await S()).playback, muets = () => Object.keys(st.inputs).filter((n) => st.inputs[n].muted).join(', ');
    const fini = () => until(async () => !(await pb()).kind, 9000), passees = (n) => st.log.slice(n).filter((x) => x[0] === 'SetInputSettings' && x[1].inputName === R).map((x) => nom(x[1].inputSettings.local_file));
    await until(async () => (await S()).obs.connected);
    check('Avec le vrai habillage dans OBS', (await post({ cmd: 'installOverlay' })).ok);

    // ---------- Les actions proposées ----------
    let s = await S();
    check('Seules les actions de ce match sont proposées : ni les moments forts non gardés, ni les doublons, ni les anciens clips', s.best.n === 5, JSON.stringify(s.best));
    check('L’emplacement des vidéos sur le PC ne part pas vers les téléphones', s.clips.length === 10 && !JSON.stringify(s).includes(dir), `${s.clips.length} clips`);
    await post({ cmd: 'clipKeep', id: 'f' }); await until(async () => (await S()).best.n === 6); const avecF = (await S()).best.n;
    fs.renameSync(path.join(dir, 'Replay A.mkv'), path.join(dir, 'ailleurs.mkv')); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' });
    check('Un moment fort « Gardé » s’ajoute, une vidéo effacée du PC disparaît', avecF === 6 && await until(async () => (await S()).best.n === 5), String((await S()).best.n));

    // ---------- Reprise dans… ----------
    s = await S(); check('PC redémarré pendant la pause : le compte à rebours continue', s.match.pause.until === t0 + 9 * min);
    await post({ cmd: 'interviewShow', name: 'Coach' }); await sleep(120); const itw = (await S()).match; await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await sleep(120);
    check('Une interview pendant la pause : la reprise ne bouge pas', itw.overlay.mode === 'bar' && (await S()).match.pause.until === t0 + 9 * min);
    await post({ cmd: 'pauseSet', minutes: 5 }); await sleep(120); s = await S(); const cinq = s.match.pause.until - s.now;
    check('Reprise corrigée en cours de pause : elle vaut pour cette fois seulement', Math.abs(cinq - 5 * min) < 1500 && !(s.config.halfBySport || {}).basket, String(cinq));
    await post({ cmd: 'nextPeriod' }); await sleep(120); const np = (await S()).match; await post({ cmd: 'undo' }); await sleep(120); const un = (await S()).match;
    check('Période suivante : fini ; « Annuler » la rend', !np.pause && un.pause && un.pause.until === s.match.pause.until && un.overlay.mode === 'full');
    await post({ cmd: 'clockStart' }); await sleep(120); const cs = (await S()).match.pause; await post({ cmd: 'clockStop' });
    await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await sleep(120); s = await S(); const dix = s.match.pause.until - s.now;
    check('Le chrono repart : fini. Nouvelle pause : 10 minutes au basket', !cs && Math.abs(dix - 10 * min) < 1500, String(dix));
    await post({ cmd: 'pauseSet', minutes: 12 }); await post({ cmd: 'overlay', mode: 'bar' }); await sleep(120); const vite = (await S()).match.pause; await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await sleep(120); s = await S(); const douze = s.match.pause.until - s.now;
    check('Écran mis par erreur : la pause ne compte pas. Durée choisie au début : retenue pour ce sport', !vite && Math.abs(douze - 12 * min) < 1500 && s.config.halfBySport.basket === 12, String(douze));
    await post({ cmd: 'pauseSet', minutes: 0 }); await sleep(120); check('« Masquer » : rien n’est annoncé', (await S()).match.pause.until === 0); await post({ cmd: 'pauseSet', minutes: 10 });
    await post({ cmd: 'overlay', mode: 'full', label: 'TEMPS MORT' }); await sleep(120); check('Un temps mort n’annonce pas de reprise', !(await S()).match.pause); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' });

    // ---------- La série ----------
    await post({ cmd: 'overlay', mode: 'bar' }); const sans = await post({ cmd: 'bestPlay' }); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' });
    check('Sans écran MI-TEMPS : refusé avec une explication', /MI-TEMPS/.test(sans.error || ''), sans.error);
    let n0 = st.log.length, disque = ''; const t1 = Date.now();
    const lance = post({ cmd: 'bestPlay' }), quandCoupe = until(() => st.inputs['Micro salle'].muted, 5000).then(() => { disque = fs.readFileSync(path.join(data, 'reglages.json'), 'utf8'); return st.current; });
    await sleep(500); const debut = await pb(), avant = [st.current, muets()].join(' / ');
    check('Le volet couvre d’abord : la caméra et le micro sont encore là', debut.phase === 'in' && debut.label === 'LES TEMPS FORTS' && avant === 'Plan large / Micro commentateur', avant);
    const sceneCoupe = await quandCoupe; check('Micros coupés pendant les actions, notés d’abord sur le disque ; le son du PC n’est pas touché', muets().split(', ').length === 4 && !st.inputs['Son du PC'].muted && /"hushed": \[\s*"/.test(disque), `${muets()} (${sceneCoupe})`);
    check('La série démarre', (await lance).ok, `${Date.now() - t1} ms`);
    await until(async () => (await pb()).phase === 'play', 1000); let p = await pb(); check('Première action : la plus ancienne, 1 sur 5', st.current === SC && p.phase === 'play' && p.best.i === 0 && p.best.n === 5 && passees(n0).join() === 'C', JSON.stringify(p.best));
    const cl = await post({ cmd: 'clip' }), rp = await post({ cmd: 'replay' }); check('CLIP et REPLAY pendant la série : refusés clairement', /repassent/.test(cl.error || '') && /déjà en cours/.test(rp.error || ''), cl.error);
    check('L’appli ne prend pas ce micro coupé pour un oubli', (await S()).mic === 'ok');
    await until(async () => (await pb()).cutAt); const c1 = passees(n0).length; await until(async () => (await pb()).best.i === 1); p = await pb();
    check('Entre deux actions, la vidéo change une fois l’image couverte', c1 === 1 && passees(n0).join() === 'C,C' && st.inputs[R].settings.speed_percent === 50 && !p.cutAt, passees(n0).join());
    await post({ cmd: 'bestNext', i: 1 }); await post({ cmd: 'bestNext', i: 1 }); await until(async () => (await pb()).best.i === 2, 3000); await sleep(150); await post({ cmd: 'bestNext', i: 1 }); await sleep(300); p = await pb();
    check('« Suivante » : une seule action sautée, même en touchant deux fois', p.best.i === 2 && p.phase === 'play' && !p.cutAt && passees(n0).join() === 'C,C,D2', JSON.stringify(p.best));
    await post({ cmd: 'bestNext', i: 2 }); await until(async () => (await pb()).best && (await pb()).best.i === 3, 9000); p = await pb();
    check('Une vidéo illisible est sautée sans rien dire au public', p.best && p.best.n === 4 && passees(n0).join() === 'C,C,D2,illisible,F', JSON.stringify(p.best));
    check('Fin de la dernière action : retour tout seul à la caméra et à l’écran MI-TEMPS', await fini() && st.current === 'Plan large' && (await S()).match.overlay.mode === 'full');
    check('Le micro de la salle revient ; celui que tu avais coupé reste coupé', await until(() => muets() === 'Micro commentateur', 3000) && !(await S()).config.hushed.length, muets());

    // ---------- Arrêts ----------
    fs.renameSync(path.join(dir, 'Replay illisible.mkv'), path.join(dir, 'parti.mkv'));
    const jouer = async () => { const r = await post({ cmd: 'bestPlay' }); if (!r.ok) throw new Error('bestPlay : ' + r.error); };
    await jouer(); st.refuse = { SetInputMute: 2 }; const ts = Date.now(); await post({ cmd: 'playbackStop' }); await fini(); const duree = Date.now() - ts;
    check('STOP : retour en 3 secondes, et le micro revient même si OBS refuse d’abord', st.current === 'Plan large' && duree < 3600 && await until(() => muets() === 'Micro commentateur', 5000), `${duree} ms · ${muets()}`); st.refuse = null;
    await jouer(); st.refuse = { SetInputMute: 999 }; await post({ cmd: 'playbackStop' }); await fini(); const demandes = () => st.log.filter((l) => l[0] === 'SetInputMute').length;
    for (let n = -1; n !== demandes();) { n = demandes(); await sleep(1500); } st.refuse = null; const coupes = muets().split(', ').length; // l'appli a cessé d'insister : il reste le contrôle régulier du son
    mock.emit('InputCreated', { inputName: 'Autre source' }); check('OBS refuse encore : l’appli y revient jusqu’à ce que chaque micro soit rouvert', coupes === 4 && await until(() => muets() === 'Micro commentateur', 5000), `${coupes} coupés, puis ${muets()}`);
    await jouer(); await post({ cmd: 'nextPeriod' }); await fini(); s = await S();
    check('Période suivante pendant la série : elle s’arrête toute seule, la barre revient', st.current === 'Plan large' && s.match.overlay.mode === 'bar' && muets() === 'Micro commentateur');
    await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await jouer(); await post({ cmd: 'scene', name: 'Cam 2 — Banc' }); await fini(); await until(() => muets() === 'Micro commentateur', 3000);
    check('Caméra touchée pendant la série : elle passe tout de suite, l’appli s’efface', st.current === 'Cam 2 — Banc' && muets() === 'Micro commentateur');

    // ---------- Ce que voient le public, le téléphone et l'ordinateur ----------
    const tx = (q, sel) => q.evaluate((x) => { const e = document.querySelector(x), r = e && e.getBoundingClientRect(); return e && r.width ? e.innerText.replace(/\s+/g, ' ').trim() : ''; }, sel);
    const [v, tel, pc] = await Promise.all([open({ viewport: { width: 1080, height: 1920 } }, '/overlay/vertical'), open({ ...devices['iPhone 13'], locale: 'fr-FR' }, '/', true), open({ viewport: { width: 1440, height: 860 }, locale: 'fr-FR' }, '/', true)]);
    const LIGNE = '.mon [data-itw]', ligne = (q = tel) => tx(q, LIGNE), sur = (re, f = ligne, ms) => until(async () => re.test(await f()), ms);
    await post({ cmd: 'overlay', mode: 'bar' }); await sleep(300); const large = await h.evaluate(() => document.getElementById('row').offsetWidth); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await post({ cmd: 'pauseSet', minutes: 10 });
    check('Écran MI-TEMPS : « Reprise dans » sous le score, à l’horizontale et à la verticale', await sur(/^Reprise dans (10:00|9:5\d)$/, () => tx(h, '#fRep')) && await sur(/^Reprise dans (10:00|9:5\d)$/, () => tx(v, '#fRep')), await tx(v, '#fRep'));
    check('Téléphone et ordinateur : le temps avant la reprise, et un bouton pour rejouer', await sur(/^REPRISE DANS (10:00|9:5\d) Rejouer 4 actions 1[56] s en plein écran$/) && await until(async () => await ligne(pc) === await ligne()), await ligne());
    await h.evaluate(() => { const n = TABLO.now; window.rendre = () => { TABLO.now = n; }; TABLO.now = () => n() + 11 * 60000; }); const tard = await sur(/^Reprise imminente$/, () => tx(h, '#fRep'), 1500);
    await h.evaluate(() => { TABLO.now = () => Date.now() + 30 * 60000; }); check('Pause plus longue que prévu : « Reprise imminente », puis plus rien. Jamais un retard affiché', tard && await sur(/^$/, () => tx(h, '#fRep'), 1500)); await h.evaluate(() => window.rendre());
    await tel.click(LIGNE + ' [data-mth]'); await tel.click('[data-min="5"]'); check('Le crayon ouvre le réglage : 5 minutes en deux touchers', await sur(/^REPRISE DANS (5:00|4:5\d) /) && await sur(/^Reprise dans (5:00|4:5\d)$/, () => tx(h, '#fRep')), await ligne());
    await post({ cmd: 'overlay', mode: 'full', label: 'TEMPS MORT' }); const tm = await sur(/^$/) && await sur(/^$/, () => tx(h, '#fRep')); await post({ cmd: 'overlay', mode: 'full', label: 'AVANT-MATCH' }); const am = await sur(/HEURE ET LIEU/); await post({ cmd: 'overlay', mode: 'full', label: 'FIN DU MATCH' });
    check('Rien de plus sur un temps mort ni avant le match ; à la fin du match, le bouton seul', tm && am && await sur(/^Rejouer 4 actions 1[56] s en plein écran$/), await ligne()); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await sur(/REPRISE/);

    mock.output(['rtmp_output']); await until(async () => (await S()).bilanLive); // en direct : le temps du partenaire se mesure
    const air = () => h.evaluate(() => { const $ = (i) => document.getElementById(i), t = (i) => $(i).innerText.replace(/\s+/g, ' ').trim(), z = (i) => { const q = $(i).getBoundingClientRect(); return { g: q.left, d: q.right, l: q.width }; }; return { on: $('rbadge').className, badge: t('rbadge'), bas: $('hl').className, bande: t('hl'), seg: [...$('hlSeg').children].map((e) => e.className || '-').join(' '), zb: z('rbadge'), zh: z('hl'), barre: getComputedStyle($('rBar')).width, cut: document.querySelector('.wipe.cut').className, volet: document.querySelector('.wipe .t').textContent, plein: getComputedStyle($('full')).display }; });
    await tel.click(LIGNE + ' [data-mtp]'); check('Un toucher sur « Rejouer » : la série part', await sur(/Ça commence…/) && await sur(/^TEMPS FORTS$/, () => tx(tel, '#airT')), await ligne());
    const volet = (await air()).volet; await sur(/Action 1 sur 4/, ligne, 5000); await sleep(420); let x = await air();
    check('Volet et badge : « LES TEMPS FORTS », le numéro et le moment du match', volet === 'LES TEMPS FORTS' && x.on === 'rbadge best on' && x.badge === 'LES TEMPS FORTS 1 / 4 QT2 · 6:28 · ASM 44 – 18 VBC @ma-chaine', x.badge);
    check('En bas : MI-TEMPS, le score, la reprise et le partenaire principal', x.bas === 'hl on' && /^MI-TEMPS ASM 42 – 38 VBC REPRISE DANS (5:00|4:[45]\d) PRÉSENTÉ PAR Boulangerie Martin$/.test(x.bande) && x.plein === 'none', x.bande);
    check('Le badge cache entièrement l’ancienne barre enregistrée dans la vidéo', x.zb.l > large, `${Math.round(x.zb.l)} px pour ${large} px`);
    await until(async () => (await pb()).cutAt); let couvre = ''; await until(async () => { couvre = await h.evaluate(() => { const c = document.querySelector('.wipe.cut'); return c.className + ' ' + Math.abs(new DOMMatrix(getComputedStyle(c.querySelector('.b3')).transform).e).toFixed(0) + ' z' + getComputedStyle(c).zIndex; }); return / 0 z/.test(couvre); }, 1100);
    check('Entre deux actions : le balayage couvre tout, sous le badge et le bandeau', couvre === 'wipe cut cover 0 z1', couvre);
    await sur(/Action 2 sur 4/, ligne, 5000); await sleep(200); x = await air(); check('L’action suivante est découverte ; la ligne montre où on en est', x.cut === 'wipe cut reveal' && x.seg === 'vu - - -' && /2 \/ 4 QT2 · 5:28/.test(x.badge), `${x.seg} · ${x.badge}`);
    await tel.click(LIGNE + ' [data-mtn]'); const trois = await sur(/Action 3 sur 4/, ligne, 5000); await tel.click(LIGNE + ' [data-mtn]'); const quatre = await sur(/Action 4 sur 4/, ligne, 5000);
    check('« Suivante » sur le téléphone ; il disparaît à la dernière', trois && quatre && !/Suivante/.test(await ligne()), await ligne());
    const temoin = (q) => q.evaluate(() => { const v = document.getElementById('vu'), a = v.getBoundingClientRect(), e = document.getElementById('screen').getBoundingClientRect(); return v.classList.contains('hush') && a.width > 0 && a.left > e.left + e.width / 2 && a.right <= e.right && a.bottom < e.top + e.height * 0.45; });
    check('Le micro coupé est signalé, en haut à droite : il ne cache ni le badge ni le bandeau', await until(() => temoin(tel)) && await until(() => temoin(pc)));
    await sleep(300); await pc.keyboard.press('Escape'); await until(async () => (await pb()).phase !== 'play', 2000); await sleep(200); x = await air();
    check('Échap sur l’ordinateur : la série s’arrête, le volet garde son texte', await fini() && x.volet === 'LES TEMPS FORTS' && await sur(/^REPRISE DANS 4:\d\d Rejouer 4 actions/), await ligne());
    check('Retour à l’écran MI-TEMPS, plus rien des temps forts', await until(async () => { const y = await air(); return y.on.indexOf('on') < 0 && y.bas === 'hl' && y.plein !== 'none'; }));
    await until(() => muets() === 'Micro commentateur', 3000); check('Le micro n’est plus marqué coupé', await until(() => tel.evaluate(() => !document.getElementById('vu').classList.contains('hush'))));
    // noms, scores et partenaire à rallonge ; REPLAY ordinaire
    await post({ cmd: 'teamText', side: 'home', name: 'Union Sportive de Montmorency-Enghien', short: 'WMWM', color: '#0A1C54' }); await post({ cmd: 'score', side: 'home', value: 128 }); await post({ cmd: 'score', side: 'away', value: 131 });
    await post({ cmd: 'sponsorSave', sponsor: { id: 's1', name: 'Établissements Montgolfier, Père, Fils et Petits-Enfants', main: true } });
    await jouer(); await sleep(300); await until(() => h.evaluate(() => document.getElementById('hl').classList.contains('on') && !document.getElementById('hl').getAnimations().length), 4000); x = await air(); check('Nom, score et partenaire très longs : rien ne sort de l’image', x.zh.g === 55 && x.zh.d <= 1920 - 55 + 1 && x.zb.d < 1400, `bande ${x.zh.g.toFixed(2)} à ${x.zh.d.toFixed(2)}, badge jusqu’à ${x.zb.d.toFixed(2)}`); await post({ cmd: 'playbackStop' }); await fini(); await until(() => muets() === 'Micro commentateur', 3000);
    await post({ cmd: 'overlay', mode: 'bar' }); await sleep(300); const large2 = await h.evaluate(() => { const q = document.getElementById('bar').getBoundingClientRect(); return document.getElementById('row').offsetWidth * parseFloat(getComputedStyle(document.getElementById('bar')).getPropertyValue('--k')); });
    await post({ cmd: 'replay' }); await until(async () => (await pb()).phase === 'play'); await sleep(420); x = await air(); check('REPLAY ordinaire : l’ancienne barre est cachée aussi, sans répéter la signature', x.on === 'rbadge on' && x.badge === 'REPLAY WMWM 128 – 131 VBC' && x.zb.l > large2 && x.bas === 'hl' && muets() === 'Micro commentateur', `${x.badge} · ${Math.round(x.zb.l)} px pour ${Math.round(large2)} px`);
    await post({ cmd: 'playbackStop' }); await fini();
    let bilan; await until(() => { try { bilan = JSON.parse(fs.readFileSync(path.join(data, 'bilans.json'), 'utf8')).flatMap((q) => Object.values(q.partners)).map((q) => q.kinds.best).find(Boolean); } catch (e) { /* pas encore écrit */ } return bilan && bilan.n > 1; }, 7000);
    check('Bilan du partenaire principal : le temps des actions est compté à part', bilan && bilan.ms > 5000 && bilan.ms < 16000 && bilan.n === 2, JSON.stringify(bilan));
    const petit = await open({ ...devices['iPhone 13'], viewport: { width: 320, height: 568 }, locale: 'fr-FR' }, '/', true); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' });
    check('Petit téléphone : tout tient', await sur(/Rejouer/, () => ligne(petit)) && await petit.evaluate(() => [...document.querySelectorAll('.mon [data-itw], .mon [data-itw] button, .mon [data-itw] span')].every((e) => e.scrollWidth <= e.clientWidth + 1 || getComputedStyle(e).display === 'inline') && document.documentElement.scrollWidth <= innerWidth));

    await jouer(); st.inputs['Micro salle'].muted = false; mock.emit('InputMuteStateChanged', { inputName: 'Micro salle', inputMuted: false }); await sleep(200); const gardes = (await S()).config.hushed;
    check('Micro rouvert à la main pendant la série : l’appli n’y touche plus', !gardes.includes('Micro salle') && gardes.length === 2, gardes.join());
    // OBS plante au milieu : à son retour, les micros sont rouverts
    const garde = JSON.parse(JSON.stringify(st.inputs)); await mock.close(); await until(async () => !(await S()).obs.connected); const coupe = await pb(); await sleep(300);
    mock = obs(); st = mock.st; Object.assign(st.inputs, garde); await until(async () => (await S()).obs.connected, 8000);
    check('OBS planté pendant la série : à son retour, chaque micro est rouvert', !coupe.kind && await until(() => muets() === 'Micro commentateur', 5000), muets());
    // nouveau match, rien de gardé : on dit quoi faire
    await post({ cmd: 'newMatch', sport: 'basket' }); await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); const vide = /^REPRISE DANS (5:00|4:5\d) Rien à rejouer Touche REPLAY ou Clip pendant le jeu$/;
    check('Aucune action gardée : le téléphone dit quoi faire', await sur(vide) && await sur(vide, () => ligne(petit)) && await petit.evaluate(() => { const l = document.querySelector('.mon [data-itw]'); return l.scrollWidth <= l.clientWidth + 1 && l.offsetHeight < 72; }), await ligne(petit));
  } catch (e) { check('Aucun blocage pendant le test', false, e.stack); }
  check('Aucune erreur dans les pages', !errs.length, errs.slice(0, 3).join(' | '));
  await b.close();
  const ko = results.filter((x) => !x).length; console.log(ko ? `KO : ${ko} échec(s)` : `OK : ${results.length} vérifications`); process.exit(ko ? 1 : 0);
})();
