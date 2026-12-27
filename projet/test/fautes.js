'use strict';
// Fautes d'équipe (basket, futsal) : le compte par période, « Annuler », les équipes, la reprise après une coupure, puis le doigt et le clavier.
const fs = require('fs'), os = require('os'), path = require('path'), net = require('net'), { spawn } = require('child_process'), WS = require('ws'), { chromium } = require('playwright'), { createMock } = require('./mock-obs');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const NEWS = String(require('../src/version').build), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 6000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(40); } return false; };
const PORT = 8961, RELAIS = 8963, SUITE = 8965, B = `http://localhost:${PORT}`;
const T1 = { id: 't1', name: 'AS Saint-Martin', short: 'ASM', color: '#C8102E' }, T2 = { id: 't2', name: 'Vendée Basket Club', short: 'VBC', color: '#FFD43B' }, T3 = { id: 't3', name: 'Jarville Union', short: 'JAU', color: '#0B6E4F' };
// un PC : ses commandes, et l'état qu'il envoie aux écrans
function pc(base) {
  const x = { S: null, post: (o) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(o) }).then((r) => r.json()) };
  const lie = () => { const ws = x.ws = new WS(base.replace('http', 'ws') + '/ws'); ws.on('message', (m) => { const v = JSON.parse(m); if (v.state) x.S = v.state; }); ws.on('error', () => {}); ws.on('close', () => { if (!x.fini) setTimeout(lie, 200); }); }; lie();
  x.faute = (side, delta = 1) => x.post({ cmd: 'foul', side, delta });
  x.lu = async () => { await sleep(90); const f = x.S.fouls; return f ? `${f.home}-${f.away}` : 'aucune'; }; // l'état part 40 ms après la commande
  return x;
}

(async () => {
  const dir = process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-fautes-')); Object.assign(process.env, { TABLO_PORT: String(PORT), TABLO_OBS_CONFIG: '/nulle' });
  createMock({ port: 4601, password: '', quiet: true }); await require('../src/server').start();
  const x = pc(B), { post, faute, lu } = x; await until(() => x.S);
  try {
    for (const team of [T1, T2, T3]) await post({ cmd: 'teamSave', team });
    const match = async (sport) => { await post({ cmd: 'newMatch', sport, home: 't1', away: 't2' }); return lu(); };

    // ----- Le compte -----
    const debut = await match('basket'); check('Nouveau match de basket : aucune faute, limite à 4', debut === '0-0' && x.S.fouls.max === 4, `${debut}, limite ${(x.S.fouls || {}).max}`);
    for (let i = 0; i < 3; i++) await faute('home'); await faute('away'); check('Chaque équipe a son compte', await lu() === '3-1', await lu());
    await faute('away', -1); await faute('away', -1); await faute('away', -1); check('Jamais sous zéro', await lu() === '3-0', await lu());
    await post({ cmd: 'foul', side: 'home', value: 7 }); const v = [await lu()]; await post({ cmd: 'foul', side: 'home', value: 'x' }); v.push(await lu()); await post({ cmd: 'foul', side: 'home', value: 1e9 }); v.push(await lu()); await post({ cmd: 'foul', side: 'home', value: -4 }); v.push(await lu()); await post({ cmd: 'foul', delta: 1 }); await post({ cmd: 'foul', side: '__proto__', delta: 1 }); v.push(await lu());
    check('Valeur écrite : gardée si elle a un sens, bornée entre 0 et 99', v.join(' ') === '7-0 7-0 99-0 0-0 0-0', v.join(' · '));
    check('Le score et le chrono ne bougent pas', x.S.match.home.score === 0 && x.S.match.away.score === 0 && !x.S.match.clock.running);

    // ----- Quart-temps, mi-temps, prolongations -----
    await match('basket'); await post({ cmd: 'foul', side: 'home', value: 4 }); await post({ cmd: 'foul', side: 'away', value: 2 }); await post({ cmd: 'nextPeriod' }); const q2 = await lu(); await faute('away'); const q2b = await lu(); await post({ cmd: 'period', value: 1 }); const q1 = await lu(); await post({ cmd: 'period', value: 2 });
    check('Nouveau quart-temps : le compte repart à zéro', q2 === '0-0' && q2b === '0-1', `${q2}, puis ${q2b}`); check('Retour au quart-temps d’avant : son compte est toujours là', q1 === '4-2' && await lu() === '0-1', `${q1}, puis ${await lu()}`);
    await post({ cmd: 'period', value: 4 }); for (let i = 0; i < 3; i++) await faute('home'); const q4 = await lu(); await post({ cmd: 'nextPeriod' }); const p1 = await lu(); await faute('home'); await post({ cmd: 'nextPeriod' }); const p2 = await lu(); await post({ cmd: 'period', value: 3 }); const q3 = await lu();
    check('Basket : la prolongation continue le compte du 4e quart-temps', [q4, p1, p2, q3].join(' ') === '3-0 3-0 4-0 0-0', [q4, p1, p2, q3].join(' · '));
    await match('futsal'); const max = x.S.fouls && x.S.fouls.max; await faute('home'); await post({ cmd: 'nextPeriod' }); const m2 = await lu(); for (let i = 0; i < 5; i++) await faute('away'); await post({ cmd: 'nextPeriod' }); const pr = await lu();
    check('Futsal : limite à 5, compte par mi-temps, gardé en prolongation', max === 5 && m2 === '0-0' && pr === '0-5', `limite ${max} · ${m2} · ${pr}`);

    // ----- Les autres sports n'en ont pas -----
    const sans = []; for (const [sport, sp] of Object.entries(x.S.sports)) if (!sp.fouls) { await match(sport); await post({ cmd: 'score', side: 'home', value: 5 }); await faute('home'); const f = await lu(); await post({ cmd: 'undo' }); await sleep(90); sans.push([sport, f, x.S.match.home.score]); }
    check('Autres sports : rien à compter, et « Annuler » ne tombe pas sur une faute fantôme', sans.length === 7 && sans.every(([, f, s]) => f === 'aucune' && s === 0), sans.map((l) => l.join(' ')).join(' · '));

    // ----- Annuler -----
    await match('basket'); await faute('home'); await post({ cmd: 'score', side: 'home', delta: 2 }); await faute('away'); await faute('home'); const a = [await lu()]; for (let i = 0; i < 2; i++) { await post({ cmd: 'undo' }); a.push(await lu()); } const pts = x.S.match.home.score; for (let i = 0; i < 2; i++) { await post({ cmd: 'undo' }); a.push(await lu()); }
    check('Annuler enlève la dernière faute, une par une, sans toucher au score', a.join(' ') === '2-1 1-1 1-0 1-0 0-0' && pts === 2 && x.S.match.home.score === 0, `${a.join(' · ')}, ${pts} points gardés`);
    await faute('home'); await faute('home', -1); await faute('home', -1); await faute('home', -1); await post({ cmd: 'undo' }); check('« −1 » à zéro ne compte pas comme une action à annuler', await lu() === '1-0', await lu());
    await match('basket'); await post({ cmd: 'foul', side: 'home', value: 3 }); await post({ cmd: 'nextPeriod' }); await post({ cmd: 'undo' }); const n = await lu(); await post({ cmd: 'newMatch', sport: 'basket', home: 't1', away: 't2' }); const z = await lu(); await post({ cmd: 'undo' });
    check('Annuler « quart-temps suivant » ou « nouveau match » rend les fautes', n === '3-0' && z === '0-0' && await lu() === '3-0', `${n} · ${z} · ${await lu()}`);

    // ----- Les équipes -----
    await match('basket'); await post({ cmd: 'foul', side: 'home', value: 3 }); await faute('away'); await post({ cmd: 'setTeam', side: 'home', teamId: 't3' }); const c1 = await lu(); await post({ cmd: 'undo' }); const c2 = await lu(); await post({ cmd: 'teamSave', team: { ...T1, name: 'AS Saint-Martin 2' } }); const c3 = await lu(); await post({ cmd: 'swapTeams' }); const c4 = await lu(); await post({ cmd: 'undo' });
    check('Équipe corrigée en plein match : le compte reste ; équipes inversées : il les suit', [c1, c2, c3, c4, await lu()].join(' ') === '3-1 3-1 3-1 1-3 3-1', [c1, c2, c3, c4, await lu()].join(' · '));

    // ----- PC relancé, et match d'une version sans les fautes -----
    const data = path.join(dir, 'suite'), fichier = path.join(data, 'match.json'), B2 = `http://localhost:${SUITE}`, lance = async () => { const p = spawn(process.execPath, [path.join(__dirname, '..', 'src', 'main.js')], { env: { ...process.env, TABLO_DATA: data, TABLO_PORT: String(SUITE), TABLO_NO_BROWSER: '1' }, stdio: 'ignore' }); process.on('exit', () => p.kill()); await until(() => fetch(B2 + '/api/info').then((r) => r.ok, () => false), 12000); return p; }, arrete = (p) => new Promise((r) => { p.on('close', r); p.kill(); });
    let s = await lance(); const y = pc(B2); await until(() => y.S); await y.post({ cmd: 'newMatch', sport: 'basket' }); await y.faute('home'); await y.post({ cmd: 'period', value: 3 }); await y.faute('away'); await y.faute('away'); await sleep(700); await arrete(s); y.S = null; s = await lance(); await until(() => y.S); const r3 = await y.lu(); await y.post({ cmd: 'period', value: 1 });
    check('PC relancé en plein match : tous les comptes sont là', r3 === '0-2' && await y.lu() === '1-0', `${r3} au 3e, ${await y.lu()} au 1er`);
    await arrete(s); const vieux = JSON.parse(fs.readFileSync(fichier, 'utf8')); delete vieux.home.fouls; delete vieux.away.fouls; vieux.home.score = 12; fs.writeFileSync(fichier, JSON.stringify(vieux)); y.S = null; s = await lance(); await until(() => y.S); const v0 = await y.lu(); await y.faute('away');
    check('Match commencé avec la version d’avant : il reprend, à zéro faute', v0 === '0-0' && await y.lu() === '0-1' && y.S.match.home.score === 12, `${v0} · ${await y.lu()} · ${y.S.match.home.score} points`); y.fini = true; y.ws.close(); await arrete(s);

    // ================= Le téléphone =================
    const errs = [], b = await chromium.launch(), OBS = { obs: { host: '127.0.0.1', port: 4601, password: '' } }; await post({ cmd: 'config', patch: OBS }); await match('basket'); await until(() => x.S.obs.connected); for (const [i, s2] of ['Plan large', 'Cam 2 — Banc', 'Cam 3 — Tableau'].entries()) await post({ cmd: 'cameraSet', i, src: 'scene:' + s2 });
    let coupe = false; const fils = new Set(), relais = net.createServer((q) => { if (coupe) return q.destroy(); const z2 = net.connect(PORT, '127.0.0.1'); for (const k of [q, z2]) { fils.add(k); k.on('error', () => {}); } q.pipe(z2); z2.pipe(q); }).listen(RELAIS), wifi = (on) => { coupe = !on; if (!on) { for (const k of fils) k.destroy(); fils.clear(); } };
    const ouvre = async (o, url = B) => { const c = await b.newContext({ reducedMotion: 'reduce', ...o }), q = await c.newPage(); q.setDefaultTimeout(6000); q.on('pageerror', (e) => errs.push(e.message)); await q.addInitScript((k) => { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', k); localStorage.setItem('tablo-taps', '9'); }, NEWS); await q.goto(url); await q.waitForSelector('#intro.gone', { state: 'attached', timeout: 15000 }); await sleep(250); return q; };
    const tel = (w, h) => ({ viewport: { width: w, height: h }, hasTouch: true, isMobile: true }), p = await ouvre({ ...tel(390, 844), reducedMotion: 'no-preference' }, `http://localhost:${RELAIS}`), c = await p.context().newCDPSession(p), T = (type, pts) => c.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
    const lis = (q = p) => q.evaluate(() => { const e = (id) => document.getElementById(id), f = ['fH', 'fA'].map(e), t = e('toast'); return { n: f.map((v) => (v && v.offsetParent ? v.querySelector('b').textContent : '-')).join(''), max: f.map((v) => (v && v.classList.contains('max') ? 1 : 0)).join(''), dit: f.map((v) => (v ? v.getAttribute('aria-label') : '')), toast: t.classList.contains('on') ? e('toastT').textContent : '', feuille: e('sheet').classList.contains('on'), points: e('sH').textContent + e('sA').textContent, etapes: !!document.querySelector('#stepsH').offsetParent }; });
    const milieu = async (sel) => { const r = await p.locator(sel).first().boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; }, touche = async ([X, Y], ms = 30) => { await T('touchStart', [{ x: X, y: Y, id: 1 }]); await sleep(ms); await T('touchEnd', []); };
    const glisse = async ([X, Y], dy) => { await T('touchStart', [{ x: X, y: Y, id: 1 }]); for (const k of [0.4, 0.7, 1]) { await sleep(25); await T('touchMove', [{ x: X, y: Y + dy * k, id: 1 }]); } await sleep(30); await T('touchEnd', []); };
    let e = await lis(); check('Téléphone : « Fautes 0 » sous chaque équipe, lu à voix haute', e.n === '00' && e.dit.join() === 'Fautes 0, ASM,Fautes 0, VBC', JSON.stringify([e.n, e.dit]));
    if (e.n !== '--') {
      const fH = await milieu('#fH'), fA = await milieu('#fA'), sH = await milieu('#scH');
      await touche(fA); await sleep(350); e = await lis(); check('Un toucher : une faute, avec Annuler', e.n === '01' && e.toast === '+1 faute pour VBC' && e.points === '00', `${e.n} · ${e.toast}`); await p.click('#toastB'); await sleep(300); check('« Annuler » l’enlève', (await lis()).n === '00');
      for (let i = 0; i < 8; i++) { await touche(fH); await sleep(70); } await sleep(300); e = await lis(); check('Touchers très rapides : aucune faute perdue', e.n === '80', e.n); await post({ cmd: 'foul', side: 'home', value: 0 }); await sleep(200);
      await T('touchStart', [{ x: fH[0], y: fH[1], id: 1 }]); await sleep(50); await T('touchStart', [{ x: fH[0], y: fH[1], id: 1 }, { x: fA[0], y: fA[1], id: 2 }]); await sleep(50); await T('touchEnd', [{ x: fA[0], y: fA[1], id: 2 }]); await sleep(30); await T('touchEnd', []); await sleep(700); e = await lis(); check('Une faute de chaque côté en même temps : deux fautes, aucune fenêtre', e.n === '11' && !e.feuille, e.n);
      await glisse(fH, 40); await sleep(300); e = await lis(); const g = [e.n, e.toast]; await glisse(fH, 40); await sleep(300); g.push((await lis()).n); await glisse(fA, 26); await sleep(300); g.push((await lis()).n); check('Glisser vers le bas : une de moins, jamais sous zéro ; geste hésitant : rien', g.join('|') === '01|−1 faute pour ASM|01|01', g.join(' · '));
      await touche(sH); await sleep(250); e = await lis(); check('Le score a toujours son toucher à lui', e.points === '10' && e.n === '01', `${e.points} · ${e.n}`);
      await post({ cmd: 'foul', side: 'away', value: 3 }); await sleep(200); const av = (await lis()).max; await touche(fA); await sleep(300); e = await lis(); let jaune = ''; await until(async () => (jaune = await p.evaluate(() => { const o = getComputedStyle(document.getElementById('fA')); return [o.backgroundColor, o.color].join(' '); })) === 'rgb(8, 18, 38) rgb(255, 212, 59)', 2000); /* la couleur arrive en fondu */ await touche(fA); await sleep(300); const ap = await lis();
      check('À la limite : la plaque change de couleur et le message le dit', av === '00' && e.max === '01' && e.toast === '+1 faute pour VBC : limite atteinte' && jaune === 'rgb(8, 18, 38) rgb(255, 212, 59)' && ap.n === '05' && ap.max === '01' && ap.toast === '+1 faute pour VBC', `${av} → ${e.max} · ${e.toast} · ${jaune}`);

      // la feuille : corriger, montrer ou non aux spectateurs
      await touche(fA, 680); await sleep(500); e = await lis(); const h3 = await p.locator('#sheetBox h3').textContent().catch(() => ''), aide = await p.locator('#sheetBox .lead').textContent().catch(() => ''); check('Appui long : la feuille « Fautes VBC », sans faute en plus', e.feuille && h3 === 'Fautes VBC' && /quart-temps/.test(aide) && e.n === '05', `${h3} · ${aide} · ${e.n}`);
      const antenne = () => x.S.config.foulsOnAir, sw = '#sheetBox .sw', depart = antenne(); await p.click(sw).catch(() => {}); await sleep(250); const non = [antenne(), await p.locator(sw).getAttribute('class').catch(() => '')]; const garde = JSON.parse(fs.readFileSync(path.join(dir, 'reglages.json'), 'utf8')).foulsOnAir; await p.click(sw).catch(() => {}); await sleep(250);
      check('« Montrer sur le direct » : oui au départ, éteint puis rallumé, gardé sur le PC', depart === true && non[0] === false && non[1] === 'sw' && garde === false && antenne() === true, JSON.stringify([depart, ...non, garde, antenne()]));
      await p.click('#cMinus').catch(() => {}); await p.click('#cMinus').catch(() => {}); await p.click('#cMinus').catch(() => {}); await p.click('#cPlus').catch(() => {}); const ok = await milieu('#cOk').catch(() => [0, 0]); await touche(ok); await sleep(140); await touche(ok); await sleep(600); e = await lis(); check('« Valider » : le nombre corrigé, et rien ne part dessous', e.n === '03' && !e.feuille && e.points === '10' && !x.S.match.clock.running && x.S.match.period === 1, `${e.n} · ${e.toast}`);
      await touche(fA, 680); await sleep(400); await p.fill('#cVal', '').catch(() => {}); await p.click('#cOk').catch(() => {}); await sleep(250); e = await lis(); check('Champ vide : on le dit, rien ne change', e.feuille && /entre 0 et 99/.test(e.toast) && e.n === '03', e.toast); await p.evaluate(() => closeSheet()); await sleep(300);

      await post({ cmd: 'nextPeriod' }); await sleep(300); const q2n = (await lis()).n; await post({ cmd: 'undo' }); await sleep(300); check('Quart-temps suivant : les deux plaques repartent à zéro', q2n === '00' && (await lis()).n === '03', q2n);
      await post({ cmd: 'overlay', mode: 'full', label: 'MI-TEMPS' }); await sleep(400); const mt = await lis(); await post({ cmd: 'overlay', mode: 'bar' }); await sleep(400); check('Mi-temps : la plaque laisse la place, comme les touches de points, puis revient', mt.n === '--' && !mt.etapes && (await lis()).n === '03', `${mt.n} · ${(await lis()).n}`);
      const pose = []; for (const sport of ['foot', 'futsal', 'rugby', 'basket']) { await match(sport); await sleep(250); pose.push((await lis()).n); } check('Foot et rugby : aucune plaque ; futsal et basket : elle est là', pose.join(' ') === '-- 00 -- 00', pose.join(' '));
      wifi(false); await until(() => p.evaluate(() => !TABLO.connected), 3000); await touche(fH); await sleep(200); await touche(fH); await sleep(400); wifi(true); await until(() => p.evaluate(() => TABLO.connected), 6000); await sleep(500); e = await lis(); check('Wi-Fi coupé : les fautes touchées pendant la coupure arrivent au retour', e.n === '20' && await lu() === '2-0', e.n);
    }

    // ================= Toutes les tailles =================
    await match('basket'); await post({ cmd: 'score', side: 'home', value: 45 }); await post({ cmd: 'score', side: 'away', value: 108 }); await post({ cmd: 'foul', side: 'home', value: 3 }); await post({ cmd: 'foul', side: 'away', value: 12 });
    const tailles = [[320, 568], [360, 560], [360, 640], [375, 553], [375, 667], [390, 664], [390, 844], [393, 660], [430, 739], [430, 932], [844, 390], [844, 340], [667, 375], [667, 331], [932, 430], [568, 320], [768, 1024], [810, 1080], [1000, 600], [1280, 590], [1280, 660], [1280, 720], [1366, 768], [1440, 900], [1920, 1080]], vus = [], reste = [...tailles];
    const regarde = async () => { for (let t; (t = reste.shift());) { const [w, h] = t, q = await ouvre(w < 1000 ? tel(w, h) : { viewport: { width: w, height: h } }); if (process.env.SHOTS) await q.screenshot({ path: path.join(process.env.SHOTS, `fautes-${w}x${h}.png`) });
      vus.push({ t: t.join('x'), bas: h < (w < 1000 ? 621 : 800), ...await q.evaluate(() => {
        const bad = [], r = (e) => e.getBoundingClientRect(), zone = (sel) => { const k = r(document.querySelector(sel)), X = k.left + k.width / 2; let n = 0; for (let Y = k.top - 34; Y < k.bottom + 34; Y++) { const e = document.elementFromPoint(X, Y); if (e && e.closest(sel)) n++; } return n; };
        const encre = (e) => { const g = document.createRange(); g.selectNodeContents(e); const k = g.getBoundingClientRect(), px = parseFloat(getComputedStyle(e).fontSize), m = k.top + k.height / 2 + px * 0.05; return { n: e.textContent, l: k.left, r: k.right, t: m - px * 0.36, b: m + px * 0.36 }; }; // le corps des lettres
        if (document.scrollingElement.scrollHeight > innerHeight) bad.push(`défile de ${document.scrollingElement.scrollHeight - innerHeight}`);
        for (const [pn, sc] of [['pH', 'scH'], ['pA', 'scA']]) { const carte = document.getElementById(pn), f = carte.querySelector('.fouls'); if (!f || !f.offsetParent) { bad.push('pas de plaque'); continue; } const k = r(carte);
          if (carte.scrollHeight > carte.clientHeight + 1) bad.push(`${pn} déborde de ${carte.scrollHeight - carte.clientHeight}`); for (const e of [f, carte.querySelector('.steps')]) if (r(e).left < k.left || r(e).right > k.right || r(e).bottom > k.bottom - 3 || r(e).top < k.top) bad.push(`${pn} : ${e.className} sort de la carte`);
          const mots = [carte.querySelector('.tname span'), ...f.children, document.querySelector(`#${sc} b`), carte.querySelector('.steps button')].map(encre); mots.forEach((a, i) => mots.slice(i + 1).forEach((z) => { if (a.l < z.r && z.l < a.r && a.t < z.b && z.t < a.b) bad.push(`${pn} : « ${a.n} » touche « ${z.n} »`); }));
          const s = r(document.getElementById(sc)), d = mots[3]; if (d.t < s.top - 1 || d.b > s.bottom + 1 || d.l < s.left || d.r > s.right) bad.push(`${pn} : score coupé`); const pf = r(f), nb = mots[2]; if (Math.abs((nb.t + nb.b) / 2 - (pf.top + pf.bottom) / 2) > 1.6) bad.push(`${pn} : nombre mal centré (${((nb.t + nb.b) / 2 - (pf.top + pf.bottom) / 2).toFixed(1)})`); }
        return { bad: [...new Set(bad)], doigt: document.querySelector('#fH') ? zone('#fH') : 0, score: zone('#scH'), chiffre: getComputedStyle(document.getElementById('sH')).fontSize }; }) }); await q.context().close(); } };
    await Promise.all([regarde(), regarde(), regarde(), regarde()]); vus.sort((a, z2) => tailles.findIndex((t) => t.join('x') === a.t) - tailles.findIndex((t) => t.join('x') === z2.t)); if (process.env.VOIR) for (const v2 of vus) console.log('   ', v2.t.padEnd(10), `score ${v2.score} px (${v2.chiffre}) · fautes ${v2.doigt} px`, v2.bad.join(' | '));
    check(`${vus.length} tailles d’écran : rien ne défile, rien ne se touche, rien n’est coupé`, vus.every((v2) => !v2.bad.length), vus.filter((v2) => v2.bad.length).map((v2) => `${v2.t} : ${v2.bad.join(', ')}`).join(' | '));
    check('Téléphone : la plaque se touche sur 44 points de haut, le score sur 34 au moins', vus.filter((v2) => parseInt(v2.t, 10) < 1000).every((v2) => v2.doigt >= 43 && v2.score >= 34), vus.map((v2) => `${v2.t} ${v2.doigt}/${v2.score}`).join(' · '));

    // ================= L'ordinateur =================
    const d = await ouvre({ viewport: { width: 1440, height: 900 } }), T0 = async (k) => { await d.keyboard.press(k); await sleep(220); return (await lis(d)).n; }; await match('basket'); await sleep(200);
    const kl = [await T0('q'), await T0('q'), await T0('k'), await T0('Shift+Q'), await T0('Shift+K'), await T0('Shift+K')]; check('Clavier : Q et K ajoutent, avec Maj ils retirent', kl.join(' ') === '10 20 21 11 10 10', kl.join(' '));
    await d.click('#fA').catch(() => {}); await sleep(250); const clic = (await lis(d)).n; await d.focus('#fA').catch(() => {}); await d.keyboard.press('Enter'); await sleep(250); const entree = (await lis(d)).n; check('Un clic compte une faute, la touche Entrée aussi', clic === '11' && entree === '12', `${clic} · ${entree}`); await d.evaluate(() => document.activeElement.blur());
    const tourne = x.S.match.clock.running; await d.click('#fH').catch(() => {}); await sleep(200); await d.keyboard.press('Space'); await sleep(300); const esp = (await lis(d)).n, parti = x.S.match.clock.running; await d.keyboard.press('Space'); await sleep(200); await T0('Shift+Q'); check('Juste après un clic, Espace lance le chrono et n’ajoute pas de faute', esp === '22' && parti !== tourne, `${esp} · ${tourne} puis ${parti}`);
    await d.evaluate(() => $('lock').classList.add('on')); const verrou = await T0('q'); await d.evaluate(() => $('lock').classList.remove('on')); check('Écran verrouillé : les touches des fautes dorment', verrou === '12', verrou);
    await d.click('#bKeys'); await sleep(300); const liste = await d.locator('#sheetBox .keys').textContent(); await d.keyboard.press('q'); await d.evaluate(() => closeSheet()); await sleep(300); check('Les raccourcis sont dans la liste, et dorment quand une feuille est ouverte', /QK.*[Ff]aute/.test(liste) && (await lis(d)).n === '12', liste.slice(0, 400));
    await match('foot'); await T0('q'); await T0('k'); check('Foot : Q et K ne font rien', (await lis(d)).n === '--' && x.S.fouls === null, (await lis(d)).n);

    // ================= Lisible sur toutes les couleurs d'équipe =================
    await match('basket'); await sleep(250); const jpeg = require('jpeg-js'), lin = (k) => ((k /= 255) <= 0.03928 ? k / 12.92 : ((k + 0.055) / 1.055) ** 2.4), lum = (l) => 0.2126 * lin(l[0]) + 0.7152 * lin(l[1]) + 0.0722 * lin(l[2]), ratio = (a, z2) => (Math.max(a, z2) + 0.05) / (Math.min(a, z2) + 0.05), lisible = [];
    if (await d.locator('#fH').isVisible().catch(() => false)) for (const [nom, hex] of [...x.S.palette, ['gris moyen', '#888888'], ['gris foncé', '#868686'], ['orange vif', '#F05A00'], ['vert vif', '#009A44']]) {
      const encre = await d.evaluate((k) => { paint(document.getElementById('pH'), k); return getComputedStyle(document.getElementById('fH')).color.match(/\d+/g).map(Number); }, hex); const st = await d.addStyleTag({ content: '#fH, #fH * { color: transparent !important; transition: none !important; }' }), img = jpeg.decode(await d.locator('#fH').screenshot({ type: 'jpeg', quality: 100 }), { useTArray: true }); await st.evaluate((q) => q.remove());
      const l = []; for (let Y = 8; Y < img.height - 8; Y += 3) for (let X = 13; X < img.width - 13; X += 5) { const i = 4 * (Y * img.width + X); l.push(ratio(lum(img.data.subarray(i, i + 3)), lum(encre))); } lisible.push([nom, Math.min(...l)]);
    }
    check(`« Fautes » se lit sur ${lisible.length} couleurs d’équipe (4,5 au moins)`, lisible.length >= 19 && lisible.every(([, k]) => k >= 4.45), lisible.sort((a, z2) => a[1] - z2[1]).slice(0, 4).map(([n2, k]) => `${n2} ${k.toFixed(2)}`).join(' · '));
    check('Aucune erreur dans les pages', !errs.length, [...new Set(errs)].join(' / ').slice(0, 300)); relais.close(); await b.close();
  } catch (e) { check('Exception', false, String(e.stack).slice(0, 700)); }
  x.fini = true;
  const ko = results.filter((v) => !v).length; console.log(ko ? `\nÉCHEC (${ko}/${results.length})` : `\nFAUTES OK (${results.length} vérifications)`); fs.rmSync(dir, { recursive: true, force: true }); process.exit(ko ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
