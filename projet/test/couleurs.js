// Couleurs des équipes : choisies en préparant le match, elles changent partout à la fois (téléphones, ordinateur, antenne, état lu par le Stream Deck)
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium, devices } = require('playwright');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const NEWS = String(require('../src/version').build); // nouveautés déjà vues
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 4000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(40); } return false; };
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)), lum = (c) => { const [r, g, b] = c.map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
const contraste = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zml-couleurs-')), cfg = path.join(dir, 'obs.json'), data = path.join(dir, 'donnees'); fs.mkdirSync(data);
  fs.writeFileSync(cfg, JSON.stringify({ server_enabled: true, server_port: 4531, auth_required: true, server_password: 'p' }));
  createMock({ port: 4531, password: 'p', quiet: true });
  // des équipes créées avec une version précédente : couleur en minuscules, rien d'autre
  fs.writeFileSync(path.join(data, 'equipes.json'), JSON.stringify([['t1', 'AS Saint-Martin', 'ASM', '#c8102e'], ['t2', 'Vendée Basket Club', 'VBC', '#0b6e4f'], ['t3', 'Union Sportive de Montmorency-Enghien', 'USME', '#FFD43B'], ['t4', 'Étoile', 'ETO', '#2E7BFF']].map(([id, name, short, color]) => ({ id, name, short, color, logo: '', place: '' }))));
  Object.assign(process.env, { TABLO_DATA: data, TABLO_PORT: '8931', TABLO_OBS_CONFIG: cfg, TABLO_NO_BROWSER: '1' });
  require('../src/main.js'); await sleep(2300);
  const B = 'http://localhost:8931', post = (o) => fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
  const b = await chromium.launch(), errs = [];
  const open = async (o, url, start) => {
    const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(url + ' : ' + e.message));
    await p.addInitScript((v) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); window.CHARGE = Math.random(); }, NEWS);
    await p.goto(B + url); await until(() => p.evaluate(() => !!(window.TABLO && TABLO.state)));
    if (start) { await until(() => p.evaluate(() => document.getElementById('intro').classList.contains('gone')), 9000); await p.evaluate(() => { if (!document.getElementById('start').classList.contains('on')) openStart(); }); }
    return p;
  };
  const tel = (w, h, plus) => ({ ...devices['iPhone 13'], viewport: { width: w, height: h }, screen: { width: w, height: h }, ...plus });
  try {
    await post({ cmd: 'newMatch', sport: 'basket', home: 't1', away: 't2' });
    const [air, vert, p, p2, pc] = await Promise.all([open({ viewport: { width: 1920, height: 1080 } }, '/overlay'), open({ viewport: { width: 1080, height: 1920 } }, '/overlay/vertical'), open(tel(390, 844), '/', true), open(tel(375, 667), '/', true), open({ viewport: { width: 1440, height: 800 } }, '/', true)]);
    const st = () => air.evaluate(() => TABLO.state), team = async (id) => (await st()).teams.find((t) => t.id === id);
    const fond = (pg, q) => pg.evaluate((s) => { const e = document.querySelector(s); return e ? getComputedStyle(e).getPropertyValue('--c1').replace(/\s/g, '') : ''; }, q), css = (h) => `rgb(${rgb(h).join()})`;
    const antenne = (pg, i) => pg.evaluate((n) => document.querySelectorAll('#row .team, .bar .team')[n].dataset.c.toUpperCase(), i);
    const charge = await Promise.all([air, vert, p, p2, pc].map((x) => x.evaluate(() => window.CHARGE)));

    // ---------- La liste proposée ----------
    const pal = (await st()).palette || [];
    check('Quinze couleurs proposées, avec leur nom', pal.length === 15 && pal.every(([n, c]) => n && /^#[0-9A-F]{6}$/.test(c)) && new Set(pal.map((x) => x[1])).size === 15, pal.map((x) => x[0]).join(' '));
    const lisible = pal.map(([, c]) => { const l = lum(rgb(c)); return 1.05 / (l + 0.05) < 3.6 ? contraste(l, lum([8, 18, 38])) : contraste(l, 1); });
    check('Le nom de l’équipe se lit sur chacune', pal.length > 0 && Math.min(...lisible) >= 3.5, lisible.map((x) => x.toFixed(1)).join(' '));

    // ---------- Sur le téléphone ----------
    check('« Couleur » sous chaque équipe', await p.isVisible('#tcH') && await p.isVisible('#tcA') && /couleur/i.test(await p.textContent('#tcH')));
    await p.click('#tcH').catch(() => {}); const ouverte = await until(() => p.isVisible('#teintes'));
    check('Elle ouvre les couleurs, sur la bonne équipe, avec les deux équipes face à face', ouverte && await p.evaluate(() => document.querySelector('#tcCamps [aria-pressed=true]').textContent.trim() === 'ASM' && document.querySelectorAll('#tcCamps button').length === 2));
    check('La couleur exacte du club reste proposée', await p.isVisible('#tcClub') && await p.getAttribute('#tcClub', 'aria-pressed') === 'true');
    const choisir = (pg, c) => pg.click(`#teintes [data-c="${c}"]`), t0 = Date.now(); await choisir(p, '#FFFFFF');
    const partout = await until(async () => (await antenne(air, 0)) === '#FFFFFF' && (await antenne(vert, 0)) === '#FFFFFF' && (await fond(p2, '#stH')) === css('#FFFFFF') && (await fond(pc, '#stH')) === css('#FFFFFF') && (await fond(p, '#stH')) === css('#FFFFFF'));
    check('Une couleur touchée change tout de suite partout : téléphones, ordinateur, antenne large et verticale', partout, `${Date.now() - t0} ms`);
    check('… sans recharger une seule page', JSON.stringify(charge) === JSON.stringify(await Promise.all([air, vert, p, p2, pc].map((x) => x.evaluate(() => window.CHARGE)))));
    check('Équipe blanche : son nom passe en marine, partout', (await p.evaluate(() => getComputedStyle(document.querySelector('#stH')).color)) === 'rgb(8, 18, 38)' && (await p.evaluate(() => getComputedStyle(document.querySelector('#tcH')).color)) === 'rgb(8, 18, 38)' && (await air.evaluate(() => getComputedStyle(document.querySelectorAll('#row .team, .bar .team')[0]).getPropertyValue('--ink').trim())) === '#081226');
    check('La couleur choisie est cochée, la feuille reste ouverte pour comparer', await p.getAttribute('#teintes [data-c="#FFFFFF"]', 'aria-pressed') === 'true' && await p.getAttribute('#tcClub', 'aria-pressed') === 'false' && await p.isVisible('#tcOk'));
    await p.click('#tcClub'); check('La couleur exacte du club revient d’un toucher', await until(async () => (await antenne(air, 0)) === '#C8102E'));

    await p.click('#tcCamps button:nth-child(2)'); await choisir(p, '#E0182D');
    check('L’autre équipe se règle dans la même feuille', await until(async () => (await team('t2')).color === '#E0182D') && (await team('t1')).color === '#C8102E');
    check('Deux couleurs qui se ressemblent : l’appli prévient', await until(() => p.isVisible('#tcProche')), await p.textContent('#tcProche').catch(() => ''));
    check('… et le dit aussi sur « Nouveau match », avant de commencer', await until(() => p2.evaluate(() => /ressemblent/i.test(document.getElementById('stReady').textContent))));
    await p2.click('#stReady .ko:has-text("ressemblent")').catch(() => {}); check('Toucher ce rappel ouvre les couleurs', await until(() => p2.isVisible('#teintes'))); await p2.click('#tcOk').catch(() => {});
    await choisir(p, '#6EC1FF'); check('Couleurs bien différentes : plus de rappel', await until(async () => !(await p.isVisible('#tcProche')) && !(await p2.evaluate(() => /ressemblent/i.test(document.getElementById('stReady').textContent)))));

    // « Autre couleur » : le sélecteur du téléphone
    await p.evaluate(() => { const i = document.getElementById('tcAutre'); i.value = '#123abc'; i.dispatchEvent(new Event('input', { bubbles: true })); i.dispatchEvent(new Event('change', { bubbles: true })); });
    check('« Autre couleur » : n’importe quelle teinte', await until(async () => (await team('t2')).color === '#123ABC') && await until(async () => (await p.getAttribute('#tcClub', 'aria-pressed')) === 'true'));
    await p.click('#tcOk'); check('« C’est bon » referme la feuille', await until(() => p.evaluate(() => !sheetOn())));
    check('Chaque équipe garde sa couleur, même après un redémarrage', await until(() => { const l = JSON.parse(fs.readFileSync(path.join(data, 'equipes.json'))); return l.find((t) => t.id === 't2').color === '#123ABC'; }));

    // ---------- Le match commence avec ces couleurs ----------
    await p.click('#stGo'); await until(() => p.evaluate(() => !document.getElementById('start').classList.contains('on')), 5000);
    check('Match commencé : le score du téléphone est à ces couleurs', await until(async () => (await fond(p, '#pA')) === css('#123ABC') && (await fond(p, '#pH')) === css('#C8102E')));
    await p2.evaluate(() => { if (!document.getElementById('start').classList.contains('on')) openStart(); }); await p2.click('#tcA'); await choisir(p2, '#FF7A1A');
    check('Changée pendant le match : l’antenne et le score suivent', await until(async () => (await antenne(air, 1)) === '#FF7A1A' && (await fond(p, '#pA')) === css('#FF7A1A')));
    const s1 = (await st()).match; check('Rien d’autre ne bouge dans le match', s1.away.teamId === 't2' && s1.away.name === 'Vendée Basket Club' && s1.period === 1 && !s1.clock.running);
    await p2.click('#tcOk');

    // ---------- Côté PC : refus, mémoire, « Annuler » ----------
    const non = [await post({ cmd: 'teamColor', id: 't1', color: 'rouge' }), await post({ cmd: 'teamColor', id: 'inconnue', color: '#FFFFFF' }), await post({ cmd: 'teamColor', color: '#FFFFFF' })];
    check('Couleur illisible, équipe effacée : refusé avec une explication, rien ne change', non.every((r) => /couleur|équipe/i.test(r.error || '')) && (await team('t1')).color === '#C8102E', non.map((r) => r.error).join(' / '));
    await post({ cmd: 'teamSave', team: { id: 't2', name: 'Vendée Basket', short: 'VBC', color: '#FF7A1A', logo: '' } }); await sleep(120);
    check('Modifier l’équipe n’oublie pas la couleur exacte du club', (await team('t2')).own === '#123ABC' && (await team('t2')).color === '#FF7A1A');
    await post({ cmd: 'newMatch', sport: 'basket', home: 't2', away: 't1' }); await post({ cmd: 'teamColor', id: 't1', color: '#FFFFFF' }); await post({ cmd: 'undo' }); await sleep(150);
    const u = (await st()).match; check('« Annuler » le nouveau match garde la nouvelle couleur, du bon côté', u.home.teamId === 't1' && u.home.color === '#FFFFFF' && u.away.color === '#FF7A1A', JSON.stringify([u.home.color, u.away.color]));
    await post({ cmd: 'teamText', side: 'home', name: 'Lions' }); await post({ cmd: 'teamColor', id: 't2', color: '#0B5D3B' }); await sleep(120);
    check('Un nom changé pour ce match seulement n’est pas perdu', (await st()).match.home.name === 'Lions');

    // ---------- Sans équipe choisie ----------
    await post({ cmd: 'newMatch', sport: 'basket', home: '', away: '' }); await until(() => p.evaluate(() => !TABLO.state.match.home.teamId)); await p.evaluate(() => openStart()); await sleep(300);
    check('Sans équipe choisie : « Couleur » est là aussi', await p.isVisible('#tcH')); await p.click('#tcH'); await until(() => p.isVisible('#teintes')); await choisir(p, '#6B2FB8');
    check('… et change les locaux tout de suite à l’antenne', await until(async () => (await antenne(air, 0)) === '#6B2FB8') && (await antenne(air, 1)) === '#FFD43B');
    await p.click('#tcOk'); await post({ cmd: 'swapTeams' }); await sleep(100); await post({ cmd: 'teamColor', side: 'home', color: '#1FA54A' }); await sleep(120);
    const w = (await st()).match; check('Équipes inversées : la couleur suit les locaux', w.away.name === 'LOCAUX' && w.away.color === '#1FA54A' && w.home.color === '#FFD43B', JSON.stringify([w.home.name, w.home.color, w.away.name, w.away.color]));
    await post({ cmd: 'newMatch', sport: 'foot', home: '', away: '' }); await sleep(120); check('Gardée pour le prochain match sans équipe', (await st()).match.home.color === '#1FA54A');

    // une équipe toute neuve ne prend pas la couleur de l'autre
    await post({ cmd: 'teamColor', id: 't1', color: '#2E7BFF' }); await until(() => p.evaluate(() => TABLO.state.match.sport === 'foot')); await p.evaluate(() => { openStart(); st.home = 't1'; st.away = ''; renderStart(); }); await p.click('#stA'); await p.click('#pNew'); await p.waitForSelector('#fColor'); await sleep(200);
    const neuve = await p.inputValue('#fColor'); check('Nouvelle équipe face à une équipe bleue : pas bleue par défaut', neuve.toUpperCase() !== '#2E7BFF', neuve); await p.evaluate(() => closeSheet());

    // ---------- Rien ne dépasse, tout se touche ----------
    await post({ cmd: 'newMatch', sport: 'basket', home: 't3', away: 't2' }); await sleep(100);
    const tailles = [[320, 568], [375, 667], [390, 664], [393, 852], [430, 932], [852, 393], [1024, 700], [1366, 640], [1920, 950]];
    const vus = await Promise.all(tailles.map(async ([w1, h1]) => {
      const q = await open(w1 < 1000 ? tel(w1, h1) : { viewport: { width: w1, height: h1 } }, '/', true); await sleep(300); await until(() => q.evaluate(() => ['stH', 'stA'].every((id) => !document.getElementById(id).parentNode.getAnimations().length)), 6000); // les deux équipes ont fini d'entrer
      const page = await q.evaluate(() => { const V = document.documentElement.clientWidth, bad = []; for (const id of ['tcH', 'tcA', 'stH', 'stA']) { const r = document.getElementById(id).getBoundingClientRect(); if (r.left < 0 || r.right > V + 0.5 || r.width < 34) bad.push(id); }
        for (const [c, t] of [['stH', 'tcH'], ['stA', 'tcA']]) { const carte = document.getElementById(c), k = carte.getBoundingClientRect(), r = document.getElementById(t).getBoundingClientRect(); if (r.left < k.left || r.right > k.right || r.bottom > k.bottom || r.top < k.top) bad.push(t + ' hors de la carte'); for (const e of carte.children) { const x = document.createRange(); x.selectNodeContents(e); for (const z of [e.classList.contains('crest') ? e.getBoundingClientRect() : x.getBoundingClientRect()]) if (z.width && z.bottom > r.top + 1 && z.top < r.bottom - 1 && z.right > r.left + 1 && z.left < r.right - 1) bad.push(`${t} touche ${e.className || e.tagName}`); } const s = document.getElementById('stSwap').getBoundingClientRect(); if (s.right > r.left && s.left < r.right && s.bottom > r.top && s.top < r.bottom) bad.push(t + ' sous Inverser'); }
        return bad; });
      const zone = await q.evaluate(() => { const r = document.getElementById('tcH').getBoundingClientRect(), x = r.left + r.width / 2; let n = 0; for (let y = r.top - 13; y < r.bottom + 13; y++) if ((document.elementFromPoint(x, y) || {}).closest && document.elementFromPoint(x, y).closest('#tcH')) n++; return n; });
      await q.click('#tcH'); await until(() => q.isVisible('#teintes')); await sleep(1000);
      const feuille = await q.evaluate(() => { const box = document.querySelector('#sheet .box'), B0 = box.getBoundingClientRect(), bad = []; if (box.scrollWidth > box.clientWidth + 1) bad.push('largeur'); for (const e of document.querySelectorAll('#teintes button, #tcCamps button, #tcOk, #sheetBox label')) { const r = e.getBoundingClientRect(); if (r.left < B0.left || r.right > B0.right + 0.5) bad.push(e.id || e.dataset.c); if (r.height < 34 || r.width < 44) bad.push(`petit ${e.id || e.dataset.c} ${Math.round(r.width)}x${Math.round(r.height)}`); } for (const e of document.querySelectorAll('#tcCamps button span')) if (e.scrollWidth > e.clientWidth + 1) bad.push('nom coupé'); return { bad, cache: Math.max(0, box.scrollHeight - box.clientHeight) }; });
      await q.context().close(); return { t: `${w1}x${h1}`, page, zone, ...feuille };
    }));
    check('Nouveau match : « Couleur » tient dans chaque carte, sans rien toucher, sur neuf tailles d’écran', vus.every((x) => !x.page.length), vus.filter((x) => x.page.length).map((x) => `${x.t} : ${x.page.join(', ')}`).join(' | '));
    check('« Couleur » se touche sur 44 points de haut', vus.every((x) => x.zone >= 43), vus.map((x) => x.zone).join(' '));
    check('La feuille : rien ne dépasse, tout se touche', vus.every((x) => !x.bad.length), vus.filter((x) => x.bad.length).map((x) => `${x.t} : ${x.bad.join(', ')}`).join(' | '));
    check('La feuille tient sans défiler, téléphone debout et ordinateur', vus.filter((x) => x.t !== '852x393').every((x) => x.cache <= 1), vus.map((x) => `${x.t} ${x.cache}`).join(' · '));
    check('Aucune erreur dans les pages', !errs.length, errs.slice(0, 3).join(' | '));
  } catch (e) { check('Essai interrompu', false, e.stack.split('\n').slice(0, 3).join(' ')); }
  await b.close(); const ok = results.filter(Boolean).length; console.log(`\nCOULEURS ${ok === results.length ? 'OK' : 'KO'} (${ok}/${results.length})`); process.exit(ok === results.length ? 0 : 1);
})();
