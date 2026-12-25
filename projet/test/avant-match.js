// Avant-match (heure et lieu à la place du score) et barre de score : à l'antenne, sur le téléphone et sur l'ordinateur
const fs = require('fs'), os = require('os'), path = require('path');
const { chromium, devices } = require('playwright');
const { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const NEWS = String(require('../src/version').build); // nouveautés déjà vues
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(60); } return false; };
const dans = (min) => { const t = new Date(Date.now() + min * 60000); return `${String(t.getHours()).padStart(2, '0')}:${String(t.getMinutes()).padStart(2, '0')}`; }; // l'heure qu'il sera dans « min » minutes
(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'zml-avant-')), cfg = path.join(dir, 'obs.json'), data = path.join(dir, 'donnees'); fs.mkdirSync(data);
  fs.writeFileSync(cfg, JSON.stringify({ server_enabled: true, server_port: 4511, auth_required: true, server_password: 'p' }));
  const mock = createMock({ port: 4511, password: 'p', quiet: true });
  // un match enregistré par une version précédente : il ne connaît ni l'heure ni le lieu
  fs.writeFileSync(path.join(data, 'match.json'), JSON.stringify({ sport: 'basket', startedAt: Date.now() - 60000, period: 2, home: { teamId: '', name: 'LOCAUX', short: 'LOC', color: '#2E7BFF', logo: '', score: 12 }, away: { teamId: '', name: 'VISITEURS', short: 'VIS', color: '#FFD43B', logo: '', score: 9 }, overlay: { mode: 'full', label: 'AVANT-MATCH' }, savedAt: Date.now() }));
  Object.assign(process.env, { TABLO_DATA: data, TABLO_PORT: '8911', TABLO_OBS_CONFIG: cfg, TABLO_NO_BROWSER: '1' });
  require('../src/main.js'); await sleep(2300);
  const B = 'http://localhost:8911', post = (o) => fetch(B + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json());
  const b = await chromium.launch(), errs = [];
  const open = async (o, url, sel) => {
    const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(url + ' : ' + e.message));
    await p.addInitScript((v) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); localStorage.setItem('zapp-lancer', 'ecrans'); }, NEWS);
    await p.goto(B + url); await until(() => p.evaluate(() => !!(window.TABLO && TABLO.state)));
    if (sel) { await until(() => p.evaluate(() => { const i = document.getElementById('intro'); return !i || i.classList.contains('gone'); })); if (await p.isVisible('#stCont')) await p.click('#stCont'); }
    return p;
  };
  try {
    const [h, v] = await Promise.all([open({ viewport: { width: 1920, height: 1080 } }, '/overlay'), open({ viewport: { width: 1080, height: 1920 } }, '/overlay/vertical')]);
    const st = () => h.evaluate(() => TABLO.state), pre = async () => (await st()).match.pre;
    // ce que le public voit au centre
    const vu = (p = h) => p.evaluate(() => { const on = (id) => { const e = document.getElementById(id), r = e.getBoundingClientRect(); return !!r.width && getComputedStyle(e).display !== 'none' && !e.closest('.off'); }; const t = (id) => (on(id) ? document.getElementById(id).innerText.replace(/\s+/g, ' ').trim() : ''); return { heure: t('fhT').replace(/ /g, ''), titre: t('fhL'), reste: t('fhD'), lieu: t('fLieu'), score: on('fsH'), barre: !document.getElementById('bar').classList.contains('off') }; });
    const voit = async (f, p = h) => { let x; const ok = await until(async () => f(x = await vu(p)), 3000); return [ok, JSON.stringify(x)]; };
    check('Match d’une version précédente : repris sans erreur, « VS » à la place du score', ...(await voit((x) => x.heure === 'VS' && !x.score && !x.lieu && !x.barre)));

    // ---------- Commande : heure, lieu, mémoire ----------
    for (const [id, name, short, color] of [['t1', 'AS Saint-Martin', 'ASM', '#C8102E'], ['t2', 'Vendée Basket Club', 'VBC', '#0B6E4F'], ['t3', 'Union Sportive de Montmorency Basket Bal', 'WMWM', '#FFD400'], ['t4', 'Blanc Club', 'BLC', '#FFFFFF']]) await post({ cmd: 'teamSave', team: { id, name, short, color, logo: '' } });
    await post({ cmd: 'newMatch', sport: 'basket', home: 't1', away: 't2' });
    const lus = []; for (const t of ['20:00', '20h30', '9h', '1815', '7:05']) { await post({ cmd: 'preMatch', time: t }); lus.push((await until(async () => (await pre()).time, 500), (await fetch(B + '/api/info'), await sleep(60), await pre()).time)); }
    check('Heure écrite de toutes les façons', lus.join() === '20:00,20:30,09:00,18:15,07:05', lus.join());
    const bad = []; for (const t of ['25:00', '20:75', 'ce soir']) bad.push((await post({ cmd: 'preMatch', time: t })).error || ''); await sleep(120);
    check('Heure impossible : refusée avec un exemple, l’ancienne est gardée', bad.every((x) => /20:00/.test(x)) && (await pre()).time === '07:05', bad[0]);
    await post({ cmd: 'preMatch', time: '20:00', place: '  Gymnase   Jean-Moulin, Saint-Martin ' }); await sleep(150);
    check('Lieu nettoyé et enregistré', (await pre()).place === 'Gymnase Jean-Moulin, Saint-Martin');
    await post({ cmd: 'newMatch', home: 't2', away: 't1' }); await sleep(150); const m2 = await pre();
    await post({ cmd: 'undo' }); await sleep(150); const mu = await pre();
    await post({ cmd: 'newMatch', home: 't1', away: 't4' }); await sleep(150); const m3 = await pre();
    check('Nouveau match : l’heure repart à zéro, le lieu suit l’équipe à domicile', !m2.time && !m2.place && !m3.time && m3.place === 'Gymnase Jean-Moulin, Saint-Martin', JSON.stringify([m2, m3]));
    check('« Annuler » un nouveau match rend l’heure et le lieu', mu.time === '20:00' && mu.place === 'Gymnase Jean-Moulin, Saint-Martin');
    await post({ cmd: 'setTeam', side: 'home', teamId: 't2' }); await sleep(120); const c1 = await pre(); await post({ cmd: 'preMatch', place: 'Complexe des Noues' }); await post({ cmd: 'setTeam', side: 'home', teamId: 't1' }); await sleep(120); const c2 = await pre(); await post({ cmd: 'undo' }); await sleep(120); const c3 = await pre();
    check('Équipe à domicile changée : son gymnase à elle, ou rien, et « Annuler » revient en arrière', !c1.place && c2.place === 'Gymnase Jean-Moulin, Saint-Martin' && c3.place === 'Complexe des Noues', JSON.stringify([c1, c2, c3]));
    await post({ cmd: 'teamSave', team: { id: 't1', name: 'AS Saint-Martin', short: 'ASM', color: '#C8102E', logo: '' } }); await post({ cmd: 'newMatch', home: 't1', away: 't2' }); await sleep(150);
    check('Modifier une équipe ne fait pas oublier son gymnase', (await pre()).place === 'Gymnase Jean-Moulin, Saint-Martin');

    // ---------- À l'antenne ----------
    await post({ cmd: 'score', side: 'home', value: 42 }); await post({ cmd: 'preMatch', time: dans(200) }); await post({ cmd: 'overlay', mode: 'full', label: 'AVANT-MATCH' });
    const H = (t) => `${+t.slice(0, 2)}h${t.slice(3)}`;
    check('AVANT-MATCH : l’heure et le lieu, jamais le score', ...(await voit((x) => x.heure === H(dans(200)) && /^coup d’envoi$/i.test(x.titre) && x.lieu === 'Gymnase Jean-Moulin, Saint-Martin' && !x.score && !x.barre && !x.reste)));
    check('Pareil sur l’habillage vertical', ...(await voit((x) => x.heure === H(dans(200)) && x.lieu === 'Gymnase Jean-Moulin, Saint-Martin' && !x.score, v)));
    await post({ cmd: 'preMatch', time: dans(43) }); check('Dernière heure : compte à rebours en minutes', ...(await voit((x) => /^dans 4[23] min$/.test(x.reste))));
    await post({ cmd: 'preMatch', time: dans(8) }); check('Dix dernières minutes : à la seconde', ...(await voit((x) => /^dans [78]:\d\d$/.test(x.reste))));
    await post({ cmd: 'preMatch', time: dans(-3) }); check('Match un peu en retard : « dans un instant », jamais un retard affiché', ...(await voit((x) => x.reste === 'dans un instant')));
    await post({ cmd: 'preMatch', place: '' }); check('Sans lieu : pas de case vide', ...(await voit((x) => !x.lieu && x.heure)));
    await post({ cmd: 'sport', sport: 'volley' }); check('Volley : « Début du match »', ...(await voit((x) => /^début du match$/i.test(x.titre)))); await post({ cmd: 'sport', sport: 'basket' });
    await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); check('MI-TEMPS garde le score', ...(await voit((x) => x.score && !x.heure)));
    // rien ne sort de l'image, même avec des noms et des scores très longs
    await post({ cmd: 'newMatch', home: 't3', away: 't4' }); await post({ cmd: 'score', side: 'home', value: 102 }); await post({ cmd: 'score', side: 'away', value: 118 }); await post({ cmd: 'preMatch', time: '20:00', place: 'Complexe sportif municipal Jean-Baptiste Clément, salle B XXX' });
    const large = (p) => p.evaluate(() => { const bad = []; for (const q of ['.fname', '#fhT', '#fLieu span', '.fscore span', '.flogo']) for (const e of document.querySelectorAll('#full ' + q)) { const r = document.createRange(); r.selectNodeContents(e); const z = r.getBoundingClientRect(), vide = parseFloat(getComputedStyle(e).fontSize) * (q === '.fscore span' ? 0.2 : 0), a = { width: z.width, left: z.left, right: z.right, top: z.top + vide, bottom: z.bottom - vide }, c = e.closest('.fteam, .fscore, .fheure, .flieu').getBoundingClientRect(); if (a.width && (a.left < c.left - 1 || a.right > c.right + 1 || a.top < c.top - 1 || a.bottom > c.bottom + 1 || c.right > innerWidth || c.left < 0 || c.bottom > innerHeight)) bad.push(q + ' ' + e.textContent.slice(0, 20)); } return bad.join(' | '); });
    const lim = []; for (const l of ['AVANT-MATCH', 'FIN DU MATCH']) { await post({ cmd: 'overlay', mode: 'full', label: l }); await sleep(700); lim.push(await large(h), await large(v)); }
    check('Noms, lieu et scores très longs : rien ne dépasse, horizontal et vertical', lim.every((x) => !x), lim.join(' / '));
    const lit = (p) => p.evaluate(() => { const L = (c) => { const [r, g, b] = c.match(/\d+/g).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; }, K = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05), rgb = (el, v) => { const d = document.createElement('i'); d.style.color = v; el.append(d); const c = getComputedStyle(d).color; d.remove(); return L(c); }; return [...document.querySelectorAll('.team, .fteam')].map((e) => { const s = getComputedStyle(e), i = rgb(e, s.getPropertyValue('--ink')); return Math.min(K(i, rgb(e, s.getPropertyValue('--c1'))), K(i, rgb(e, s.getPropertyValue('--c2')))); }); });
    const k1 = await lit(h); await post({ cmd: 'setTeam', side: 'home', teamId: 't1' }); await post({ cmd: 'setTeam', side: 'away', teamId: 't2' }); await sleep(200); const k2 = await lit(h);
    check('Noms lisibles sur toutes les couleurs (jaune, blanc, rouge, vert)', Math.min(...k1, ...k2) >= 3.5, [...k1, ...k2].map((x) => x.toFixed(1)).join(' '));

    // ---------- Barre de score ----------
    await post({ cmd: 'overlay', mode: 'bar' }); await sleep(700);
    const cases = (p) => p.evaluate(() => { const t = (q) => document.querySelector(q), box = (e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getBoundingClientRect(); }, k = t('#bar').getBoundingClientRect().width / t('#bar').offsetWidth, out = []; for (const [q, c] of [['#tHome .name', '#tHome .who'], ['#tHome .score', '#tHome .score'], ['#clock', '#clockbox'], ['#period', '#clockbox'], ['#tAway .score', '#tAway .score'], ['#tAway .name', '#tAway .who']]) { const a = box(t(q)), r = t(c).getBoundingClientRect(); if (a.width && (a.left < r.left + 14 * k || a.right > r.right - 14 * k)) out.push(q); } const w = t('#row').getBoundingClientRect(); return { out: out.join(), l: Math.round(w.width), ok: w.left >= 0 && w.right <= innerWidth }; });
    const tailles = []; for (const [hm, aw, s1, s2, sec] of [['t1', 't2', 7, 4, 268], ['t3', 't4', 102, 118, 600]]) { await post({ cmd: 'setTeam', side: 'home', teamId: hm }); await post({ cmd: 'setTeam', side: 'away', teamId: aw }); await post({ cmd: 'score', side: 'home', value: s1 }); await post({ cmd: 'score', side: 'away', value: s2 }); await post({ cmd: 'clockSet', seconds: sec }); await sleep(250); tailles.push(await cases(h), await cases(v)); }
    await post({ cmd: 'sport', sport: 'football' }); await post({ cmd: 'clockSet', seconds: 7205 }); await sleep(250); tailles.push(await cases(h), await cases(v));
    check('Barre : chaque texte reste dans sa case (scores à 3 chiffres, 120:05)', tailles.every((x) => !x.out && x.ok), JSON.stringify(tailles));
    await post({ cmd: 'sport', sport: 'volley' }); await sleep(250); check('Volley : le set à la place du chrono', await until(() => h.evaluate(() => getComputedStyle(document.getElementById('clock')).display === 'none' && /SET/i.test(document.getElementById('period').textContent))), await h.textContent('#period'));
    await post({ cmd: 'sport', sport: 'basket' }); await sleep(200);
    await post({ cmd: 'score', side: 'home', delta: 2 }); await sleep(60);
    check('Le score change sans animation', await h.evaluate(() => document.querySelector('#tHome .score').textContent === '104' && !document.getElementById('row').getAnimations({ subtree: true }).length));
    await post({ cmd: 'interviewShow', name: 'Camille Durand', role: 'Coach' }); const [i1] = await voit((x) => !x.barre); await post({ cmd: 'interviewHide' });
    check('Interview : la barre s’efface puis revient', i1 && (await voit((x) => x.barre))[0]);

    // ---------- Téléphone, puis ordinateur ----------
    await post({ cmd: 'newMatch', home: 't4', away: 't2' });
    const [p, d] = await Promise.all([open({ ...devices['iPhone 14 Pro'] }, '/', 1), open({ viewport: { width: 1440, height: 900 } }, '/', 1)]); await sleep(500);
    const tuile = () => p.evaluate(() => document.querySelector('.ecr [data-l="AVANT-MATCH"]').innerText.replace(/\s+/g, ' '));
    await p.click('#bFull'); await sleep(500); const t0 = await tuile();
    check('Téléphone : la case AVANT-MATCH invite à noter l’heure et le lieu', /VS/.test(t0) && /Heure et lieu/i.test(t0) && !/0 ?– ?0/.test(t0), t0);
    await p.click('[data-l="AVANT-MATCH"]'); await sleep(500);
    check('Toucher la case ouvre la fiche, sans rien envoyer au live', (await p.isVisible('#avT')) && (await vu()).barre);
    await p.fill('#avT', '20:30'); await p.fill('#avP', 'Stade des Noues'); const ap = await p.evaluate(() => document.querySelector('.avp').innerText.replace(/\s+/g, ''));
    check('L’aperçu suit ce qu’on écrit', /20h30/.test(ap) && /StadedesNoues/.test(ap), ap);
    await p.press('#avP', 'Enter'); await sleep(300); check('« OK » sur le clavier du téléphone ne lance rien', (await p.isVisible('#avT')) && (await vu()).barre);
    await p.click('#avKeep'); const ferme = await until(async () => !(await p.isVisible('#avT'))); check('« Garder pour plus tard » : enregistré, toujours pas à l’antenne', ferme && (await pre()).time === '20:30' && (await vu()).barre);
    await p.click('#bFull'); await sleep(500); const t1 = await tuile(); check('La case montre maintenant l’heure et le lieu', /20 ?h ?30/.test(t1) && /Stade des Noues/.test(t1), t1);
    await p.click('[data-l="AVANT-MATCH"]'); await sleep(450); await p.click('#avGo');
    check('« Afficher sur le live » : l’heure et le lieu à l’antenne', ...(await voit((x) => x.heure === '20h30' && x.lieu === 'Stade des Noues' && !x.score)));
    const rappel = (x) => until(async () => (await x.textContent('.mon .itwlive.av.on b')) === '20 h 30 · Stade des Noues'); check('Rappel sous les caméras, sur le téléphone et l’ordinateur', (await rappel(p)) && (await rappel(d)));
    await p.click('.mon [data-av]'); await sleep(450); check('« Modifier » : fiche déjà remplie', (await p.inputValue('#avT')) === '20:30' && (await p.inputValue('#avP')) === 'Stade des Noues' && /Mettre à jour/.test(await p.textContent('#avGo')) && !(await p.isVisible('#avKeep')));
    await p.fill('#avT', '20:45'); await p.click('#avGo'); check('Le live se corrige sans repasser par le match', ...(await voit((x) => x.heure === '20h45' && !x.barre)));
    await d.click('#qkB [data-l="AVANT-MATCH"]'); await sleep(450); await d.fill('#avP', 'Stade Pierre-Brossolette'); await d.press('#avP', 'Enter');
    check('Ordinateur : même fiche, « Entrée » valide', ...(await voit((x) => x.lieu === 'Stade Pierre-Brossolette')));
    await p.click('#bFull'); check('Retour au match : la barre revient, le rappel s’en va', await until(async () => (await vu()).barre && !(await p.isVisible('.mon .itwlive')) && !(await d.isVisible('.mon .itwlive'))));
    // petits téléphones : avec le rappel, le chrono reste au-dessus de REPLAY
    await post({ cmd: 'overlay', mode: 'full', label: 'AVANT-MATCH' });
    const bas = []; for (const [w, hh] of [[375, 667], [390, 664]]) { await p.setViewportSize({ width: w, height: hh }); await sleep(350); bas.push(await p.evaluate(() => Math.round(document.getElementById('bReplay').getBoundingClientRect().top - document.getElementById('clockRow').getBoundingClientRect().bottom))); }
    check('Petit iPhone : le chrono reste entier au-dessus de REPLAY', bas.every((x) => x >= 0), bas.join(' px / ') + ' px');
    await post({ cmd: 'overlay', mode: 'bar' });
    check('Aucune erreur dans les pages', !errs.length, errs.join(' | '));
  } catch (e) { check('Exception', false, e.stack); }
  await b.close(); mock.close && mock.close();
  const ok = results.every(Boolean); console.log(ok ? `\nAVANT-MATCH ET BARRE OK (${results.length} vérifications)` : '\nAVANT-MATCH ET BARRE KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
