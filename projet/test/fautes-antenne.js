// Fautes d'équipe à l'antenne : une plaque sous chaque nom dès la première faute de la période, et une barre qui garde exactement sa taille.
const fs = require('fs'), os = require('os'), path = require('path');
const res = [], check = (n, ok, d = '') => { res.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const LOGO = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="60"><circle cx="30" cy="30" r="28" fill="#0a7"/></svg>').toString('base64');
const NUIT = '8,18,38', JAUNE = 'rgb(255, 212, 59)', BLANC = 'rgb(244, 247, 255)';
(async () => {
  process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-fa-')); process.env.TABLO_PORT = '8967'; process.env.TABLO_OBS_CONFIG = '/nulle'; process.env.TABLO_NO_BROWSER = '1';
  const equipes = [['asm', 'ASM', '#E0182D', LOGO], ['vbc', 'VBC', '#FFD43B', ''], ['qc', 'QÇ', '#1E63D6', LOGO], ['i', 'I', '#F4F7FF', ''], ['long', 'ÉTÉ-ÇA', '#2BD97C', LOGO]].map(([id, short, color, logo]) => ({ id, name: `Équipe ${short}`, short, color, logo }));
  fs.writeFileSync(path.join(process.env.TABLO_DATA, 'equipes.json'), JSON.stringify(equipes));
  await require('../src/server').start();
  const base = 'http://localhost:8967', dodo = (ms) => new Promise((r) => setTimeout(r, ms));
  const b = await require('playwright').chromium.launch(), erreurs = [], P = {};
  for (const [nom, url, w, h] of [['paysage', '/overlay', 1920, 1080], ['vertical', '/overlay/vertical', 1080, 1920]]) {
    const p = P[nom] = await b.newPage({ viewport: { width: w, height: h } }); p.on('pageerror', (e) => erreurs.push(`${nom} : ${e.message}`)); await p.goto(base + url); await p.waitForFunction(() => document.fonts.status === 'loaded' && document.querySelector('#tHome .name').textContent);
  }
  const O = process.env.SHOTS; if (O) fs.mkdirSync(O, { recursive: true });
  const envoie = async (...l) => { for (const c of l) await fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(c) }); await dodo(700); }; // le temps que la plaque se pose
  const faute = (h, a) => [['home', h], ['away', a]].map(([side, value]) => ({ cmd: 'foul', side, value }));
  // ce que le public voit : la couleur au pied de chaque nom, le texte, et la place de chacun
  const vue = async (p) => {
    const v = await p.evaluate(() => {
      const r = (e) => { const x = e.getBoundingClientRect(); return { x: x.x, y: x.y, d: x.right, b: x.bottom, w: x.width, h: x.height }; }, row = r(document.querySelector('#row')), k = row.h / 89;
      return { k, row, bar: getComputedStyle(document.querySelector('#bar')).opacity, badge: parseFloat(getComputedStyle(document.querySelector('#rbadge')).getPropertyValue('--w')), eq: ['#tHome', '#tAway'].map((id) => {
        const who = document.querySelector(id + ' .who'), nom = who.querySelector('.name'), logo = who.querySelector('.logo'), fx = who.querySelector('.fx'), c = r(who);
        const t = nom.textContent.toUpperCase(), g = document.createElement('canvas').getContext('2d'), z = document.createElement('i'); z.style.cssText = 'display:inline-block;width:0;height:0'; nom.append(z); const pied = r(z).b; z.remove();
        g.font = '800 55px "Barlow Condensed"'; const m = g.measureText(t), encre = { y: pied - m.actualBoundingBoxAscent * k, b: pied + m.actualBoundingBoxDescent * k };
        const o = { cell: c, encre, nom: r(nom), logo: logo.firstChild ? r(logo) : null, fx: null };
        if (fx) { const R = document.createRange(); R.selectNodeContents(fx); o.fx = { ...r(fx), texte: fx.innerText.replace(/\s+/g, ' ').trim(), encre: r(R), couleur: getComputedStyle(fx).color, opacite: Number(getComputedStyle(fx).opacity) }; }
        return o;
      }) };
    });
    const img = await p.screenshot({ clip: { x: Math.floor(v.row.x), y: Math.floor(v.row.y), width: Math.ceil(v.row.w), height: Math.ceil(v.row.h) } });
    const px = await p.evaluate(async ([d, pts]) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return pts.map(([x, y]) => [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data].slice(0, 3).join()); },
      [img.toString('base64'), v.eq.map((e) => [e.cell.x - v.row.x + 5 * v.k, e.cell.b - v.row.y - 3 * v.k])]); // tout en bas à gauche de la case : jamais de texte là
    v.eq.forEach((e, i) => { e.pied = px[i]; e.plaque = px[i] === NUIT && !!e.fx && e.fx.opacite === 1; }); v.img = img; return v;
  };
  // deux photos pareilles à l'œil : le navigateur arrondit parfois une couleur d'un cran, invisible
  const ecart = (p, x, y) => p.evaluate(async ([a, z]) => { const px = async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height).data; }; const A = await px(a), Z = await px(z); return A.length !== Z.length ? 255 : A.reduce((m, v, i) => Math.max(m, Math.abs(v - Z[i])), 0); }, [x.toString('base64'), y.toString('base64')]);
  const dit = (v) => v.eq.map((e) => (e.plaque ? e.fx.texte + (e.fx.couleur === JAUNE ? ' (jaune)' : e.fx.couleur === BLANC ? '' : ' ' + e.fx.couleur) : '-')).join(' · ');
  const photo = async (n) => { if (O) for (const [nom, p] of Object.entries(P)) await p.screenshot({ path: path.join(O, `${n}-${nom}.png`) }); };
  const match = (sport, h, a) => ({ cmd: 'newMatch', sport, home: h, away: a });

  // ----- une barre inchangée tant qu'aucune faute n'est comptée -----
  await envoie(match('basket', 'asm', 'vbc'), { cmd: 'overlay', mode: 'bar' }, { cmd: 'period', value: 1 }, { cmd: 'score', side: 'home', value: 45 }, { cmd: 'score', side: 'away', value: 38 });
  for (const [nom, p] of Object.entries(P)) {
    await envoie(...faute(0, 0), { cmd: 'config', patch: { foulsOnAir: true } }); const a = await vue(p);
    await envoie({ cmd: 'config', patch: { foulsOnAir: false } }); const z = await vue(p); await envoie({ cmd: 'config', patch: { foulsOnAir: true } });
    check(`${nom} : sans faute, la barre est exactement celle d’avant`, dit(a) === '- · -' && await ecart(p, a.img, z.img) <= 1, dit(a));

    await envoie(...faute(1, 0)); const un = await vue(p); await photo('1');
    check(`${nom} : à la première faute, une plaque sous chaque nom`, dit(un) === 'FAUTES 1 · FAUTES 0', dit(un));
    check(`${nom} : la barre garde sa largeur et sa hauteur, le badge REPLAY la couvre toujours`, a.row.w === un.row.w && a.row.h === un.row.h && a.k === un.k && un.badge >= un.row.w, `${Math.round(un.row.w)} × ${Math.round(un.row.h)}`);
    await envoie(...faute(3, 4)); const lim = await vue(p); await photo('2');
    check(`${nom} : à la limite, la plaque de l’équipe passe en jaune, l’autre reste blanche`, dit(lim) === 'FAUTES 3 · FAUTES 4 (jaune)', dit(lim));
    check(`${nom} : une faute de plus ne fait rien bouger d’autre`, un.eq.every((e, i) => e.nom.x === lim.eq[i].nom.x && e.nom.y === lim.eq[i].nom.y && e.cell.w === lim.eq[i].cell.w && e.fx && e.fx.h === lim.eq[i].fx.h));
    await envoie(...faute(5, 6)); const plus = await vue(p); check(`${nom} : au-delà de la limite, elles restent jaunes`, dit(plus) === 'FAUTES 5 (jaune) · FAUTES 6 (jaune)', dit(plus));
  }
  const p = P.paysage, etat = async (...l) => { await envoie(...l); return vue(p); };

  // ----- les périodes -----
  let v = await etat({ cmd: 'period', value: 2 }); check('Quart-temps suivant : plus de plaque, jusqu’à la prochaine faute', dit(v) === '- · -', dit(v));
  v = await etat({ cmd: 'foul', side: 'away', delta: 1 }); check('Prochaine faute : elles reviennent', dit(v) === 'FAUTES 0 · FAUTES 1', dit(v));
  v = await etat({ cmd: 'undo' }); check('« Annuler » la seule faute : elles repartent', dit(v) === '- · -', dit(v));
  await envoie({ cmd: 'period', value: 4 }, ...faute(4, 2)); v = await etat({ cmd: 'period', value: 5 }); check('Prolongation : les fautes du dernier quart-temps restent', dit(v) === 'FAUTES 4 (jaune) · FAUTES 2', dit(v));
  await p.reload(); await p.waitForFunction(() => document.fonts.status === 'loaded' && document.querySelector('#tHome .name').textContent); await dodo(700); v = await vue(p); check('Page rechargée dans OBS : tout est à sa place', dit(v) === 'FAUTES 4 (jaune) · FAUTES 2', dit(v));

  // ----- le réglage, les autres sports, les autres écrans -----
  v = await etat({ cmd: 'config', patch: { foulsOnAir: false } }); const cachees = dit(v); v = await etat({ cmd: 'config', patch: { foulsOnAir: true } });
  check('« Montrer sur le direct » éteint : cachées ; rallumé : revenues', cachees === '- · -' && dit(v) === 'FAUTES 4 (jaune) · FAUTES 2', `${cachees} puis ${dit(v)}`);
  for (const [nom, avant, apres] of [['interview', { cmd: 'interviewShow', name: 'Camille Martin', role: 'Coach' }, { cmd: 'interviewHide' }], ['écran', { cmd: 'overlay', mode: 'full', label: 'TEMPS MORT' }, { cmd: 'overlay', mode: 'bar' }]]) {
    await envoie(avant); const c = await vue(p); await envoie(apres); v = await vue(p); check(`Pendant ${nom === 'écran' ? 'un écran' : 'une interview'} : elles partent avec la barre, puis reviennent`, c.bar === '0' && v.bar === '1' && dit(v) === 'FAUTES 4 (jaune) · FAUTES 2', `${c.bar} puis ${v.bar} · ${dit(v)}`);
  }
  await envoie(match('foot', 'asm', 'vbc'), { cmd: 'overlay', mode: 'bar' }, { cmd: 'period', value: 1 }, ...faute(3, 3)); v = await vue(p); check('Football : jamais de plaque', dit(v) === '- · -', dit(v));
  await envoie(match('futsal', 'asm', 'vbc'), { cmd: 'overlay', mode: 'bar' }, { cmd: 'period', value: 1 }, ...faute(4, 5)); v = await vue(p); check('Futsal : la limite est à 5', dit(v) === 'FAUTES 4 · FAUTES 5 (jaune)', dit(v));

  // ----- rien ne se touche, rien n'est coupé : noms courts, longs, accents, logos, deux chiffres -----
  const mal = [], sorti = (f, c, k) => { const pente = 21 * k, g = c.x + pente * (c.b - f.encre.y) / c.h, d = c.d - pente * (f.encre.b - c.y) / c.h; return f.encre.x < g || f.encre.d > d; }; // la case est coupée en diagonale
  for (const [h, a, fh, fa] of [['asm', 'vbc', 2, 4], ['qc', 'i', 12, 34], ['long', 'qc', 1, 10], ['i', 'long', 99, 88]]) {
    await envoie(match('basket', h, a), { cmd: 'overlay', mode: 'bar' }, { cmd: 'period', value: 1 }, ...faute(fh, fa)); await photo(`noms-${h}-${a}`);
    for (const [nom, q] of Object.entries(P)) { const w = await vue(q); w.eq.forEach((e, i) => { const qui = `${nom} ${[h, a][i]} ${[fh, fa][i]}`;
      if (!e.plaque) mal.push(`${qui} : pas de plaque`); else {
        if (e.encre.b > e.fx.y + .5) mal.push(`${qui} : le nom descend sur la plaque (${(e.encre.b - e.fx.y).toFixed(1)})`);
        if (e.encre.y < e.cell.y) mal.push(`${qui} : le nom sort en haut (${(e.cell.y - e.encre.y).toFixed(1)})`);
        if (e.logo && (e.logo.b > e.fx.y || e.logo.y < e.cell.y)) mal.push(`${qui} : le logo touche (${e.logo.y.toFixed(1)}–${e.logo.b.toFixed(1)} dans ${e.cell.y.toFixed(1)}–${e.fx.y.toFixed(1)})`);
        if (sorti(e.fx, e.cell, w.k)) mal.push(`${qui} : « ${e.fx.texte} » est coupé`);
        if (Math.abs(e.fx.h - 21 * w.k) > .6) mal.push(`${qui} : plaque de ${e.fx.h.toFixed(1)} px`);
      } }); }
  }
  check('Quatre affiches, en paysage et en vertical : rien ne se touche, rien n’est coupé', !mal.length, mal.slice(0, 6).join(' | '));
  const duree = await p.evaluate(() => { const f = document.querySelector('.team .fx'); return f ? Math.max(...getComputedStyle(f).transitionDuration.split(',').map(parseFloat)) : 0; });
  check('Elle arrive en douceur, en moins d’une demi-seconde', duree > .2 && duree < .5, `${duree} s`);
  check('Aucune erreur dans les pages', !erreurs.length, erreurs.join(' | '));
  await b.close(); const ok = res.every(Boolean); console.log(ok ? `\nFAUTES À L’ANTENNE OK (${res.length} vérifications)` : `\nFAUTES À L’ANTENNE KO (${res.filter((x) => !x).length})`); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error('KO', e); process.exit(1); });
