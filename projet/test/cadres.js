// Un tableau de mauvaise qualité, du réglage à l'antenne : cadres trouvés, cadres posés à la main, chiffres dits par celui qui règle, puis le match. Jamais un faux score, et le direct ne s'arrête jamais.
const { salle, sleep, VIDE } = require('./salle'), g = require('./gymnase');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const ROLES = ['home', 'away', 'clock', 'period', 'homeFouls', 'awayFouls'], nu = (t) => String(t).replace(/\D/g, ''), F = g.FORMES.basdegamme;
const boite = (role, t, m = 0.2) => { const c = F.cases[role], s = nu(t).padStart(c.x.length), l = c.x.filter((_, i) => s[i] !== ' '), x0 = l[0][0], fin = l[l.length - 1], a = m * c.h; return { x: (x0 - a) / 900, y: (c.y - a) / 382, w: (fin[0] + fin[1] - x0 + 2 * a) / 900, h: (c.h + 2 * a) / 382 }; };

(async () => {
  const s = await salle(8979, 4611), { cmd, montre, attend, tient, score } = s, cam = g.petiteCamera(410, 2, { dur: 1 }), corners = cam.coins, suite = (t) => (t ? `en ${t.toFixed(1)} s` : 'jamais');
  const post = (u, b) => fetch(s.base + u, { method: 'POST', body: JSON.stringify(b) }).then(async (r) => ({ code: r.status, ...(await r.json()) })), pose = (role, vrai, t = vrai, plus = {}) => post('/api/ocr/cadre', { corners, cadre: boite(role, t), role, zones: [], vrai, ...plus });
  s.filme({ prise: (tab, k) => cam.image(tab, { k: 3 + (k % 7) }) }, { ...VIDE, home: '28', away: '109', period: '4', clock: '9:45', homeFouls: '3', awayFouls: '' }); await cmd('config', { patch: { ocr: { source: 'Cam Tableau', enabled: false, fps: 4 } } });

  // ---------- Le réglage ----------
  let pire = 0, fini = false; const guet = (async () => { while (!fini) { const t = Date.now(); await fetch(s.base + '/api/info').then((r) => r.text()); pire = Math.max(pire, Date.now() - t); await sleep(15); } })();
  const auto = await post('/api/ocr/autodetect', { corners }); fini = true; await guet;
  const trouve = Object.fromEntries((auto.found || []).filter((f) => f.guess !== 'none').map((f) => [f.guess, f.text])); check('Réglage : les nombres allumés sont trouvés', trouve.home === '28' && trouve.away === '109' && trouve.clock === '945' && trouve.period === '4', JSON.stringify(trouve));
  check('… et pendant qu\'il cherche, l\'appli répond toujours tout de suite', pire < 900, `au pire ${pire} ms`); // la recherche entière dure de une à deux secondes
  let p = await pose('home', '', '28'); check('Un cadre posé à la main : je dis ce que j\'y lis', p.ok === true && p.text === '28' && p.zone.mode === 'traits' && !!p.zone.grille, JSON.stringify({ ok: p.ok, text: p.text }));
  p = await pose('home', '28'); check('… tu tapes ce que le tableau affiche : il se cale dessus', p.ok === true && p.text === '28', JSON.stringify({ ok: p.ok, text: p.text }));
  p = await pose('home', '61', '28'); check('… et si ce n\'est pas ce qu\'on y voit, je le dis', p.ok === false && p.refus === '28', JSON.stringify({ ok: p.ok, refus: p.refus }));
  p = await pose('awayFouls', '', '0'); check('Un compteur encore éteint : le cadre est gardé', p.code === 200 && p.ok === false && p.zone.mode === 'traits' && !p.zone.grille, JSON.stringify({ ok: p.ok }));
  p = await post('/api/ocr/cadre', { corners, cadre: { x: 0.5, y: 0.5, w: 0, h: 'a' }, role: 'home' }); check('Un cadre impossible : une erreur claire, rien ne plante', p.code >= 400 && /cadre/i.test(p.error), `${p.code} ${p.error}`);

  // ---------- L'essai en direct, dans l'assistant ----------
  const zones = []; for (const [role, t] of [['home', '28'], ['away', '109'], ['clock', '9:45'], ['period', '4'], ['homeFouls', '3'], ['awayFouls', '']]) zones.push({ id: role, field: role, kind: role === 'clock' ? 'clock' : 'score', ...(await pose(role, t, t || '0')).zone, samples: [] });
  const essai = await post('/api/ocr/analyze', { profile: { id: 'm', name: 'Petite salle', corners, zones } }), lus = ROLES.map((r) => (essai.results && essai.results[r] ? essai.results[r].text : '?')).join(' '); check('L\'essai en direct lit les mêmes cadres', essai.code === 200 && lus.startsWith('28 109 945 4 3'), `${essai.code} ${lus}`);

  // ---------- Le match ---------- le chrono tourne pour de vrai
  const heure = (t) => `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; let sec = 600, joue = false; await cmd('profileSave', { profile: { id: 'm', name: 'Petite salle', corners, zones } });
  montre({ ...VIDE, home: '0', away: '0', clock: '10:00', period: '1', homeFouls: '0', awayFouls: '' }); const bat = setInterval(() => { if (joue) montre({ clock: heure(--sec) }); }, 1000);
  await cmd('newMatch', { sport: 'basket', profileId: 'm' }); await cmd('config', { patch: { ocr: { enabled: true } } }); await sleep(2500); s.vus = [score()]; joue = true; const bons = ['0-0'], dure = []; let derive = 0, vieux = ['0', '0'];
  for (const [home, away, homeFouls, awayFouls] of [['2', '0', '0', ''], ['2', '3', '1', ''], ['4', '3', '1', '1'], ['7', '3', '1', '1'], ['7', '5', '2', '1'], ['9', '5', '2', '2'], ['10', '5', '2', '2'], ['12', '8', '3', '2'], ['12', '10', '3', '3']]) {
    montre({ home, away, homeFouls, awayFouls }); const veut = `${home}-${away}`; bons.push(veut, `${home}-${vieux[1]}`, `${vieux[0]}-${away}`); vieux = [home, away]; /* les deux scores changent sur la même image (10-5 → 12-8) : l'un peut être lu un instant avant l'autre */ const t = await attend(() => score() === veut, 9000); dure.push(t); await sleep(2600); const c = s.S.match.clock; derive = Math.max(derive, Math.abs(c.seconds - (c.running ? (Date.now() - c.at) / 1000 : 0) - sec)); }
  const faux = s.vus.filter((x) => !bons.includes(x)); check('Neuf paniers de suite : tous à l\'antenne, aucun faux score', dure.every(Boolean) && !faux.length, `${dure.map((t) => (t ? t.toFixed(1) : 'raté')).join(' ')} s${faux.length ? ' · faux : ' + faux : ''}`);
  const dit = () => s.fautes(); let t = await attend(() => dit() === '3-3', 9000); check('Les fautes aussi, même celles du compteur éteint au réglage', t, `${dit()} ${suite(t)}`); joue = false; await sleep(5000);
  const h = s.S.match.clock; check('Le chrono est celui du tableau, et s\'arrête avec lui', derive < 2.1 && Math.abs(h.seconds - sec) < 1.1 && !h.running, `au pire à ${derive.toFixed(1)} s près, arrêté sur ${h.seconds.toFixed(1)} pour ${sec}`);
  const fiche = async () => (await fetch(`${s.base}/api/profile?id=m`)).json(), grille = (f, r) => (f.zones.find((z) => z.field === r) || {}).grille || {}, a = await fiche(); check('Pendant le match, elle apprend à quoi ressemblent les chiffres de ce tableau', ['home', 'away', 'clock'].every((r) => grille(a, r).n >= 3) && grille(a, 'awayFouls').n >= 1, ROLES.map((r) => `${r} ${grille(a, r).n}`).join(', '));
  await cmd('ocrPause', { paused: true }); await sleep(600); const n0 = grille(await fiche(), 'home').n; montre({ home: '14' }); await sleep(4000); const n1 = grille(await fiche(), 'home').n; check('Lecture en pause : rien ne change, et elle n\'apprend rien', score() === '12-10' && n1 === n0, `${score()}, ${n0} → ${n1}`);
  clearInterval(bat); const ko = results.filter((r) => !r).length; console.log(ko ? `\nCADRES KO (${ko})` : `\nCADRES OK (${results.length} vérifications)`); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); console.log('\nCADRES KO'); process.exit(1); });
