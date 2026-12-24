// L'animation du replay et les écrans, vus image par image dans la vraie page de l'habillage.
const fs = require('fs'), os = require('os'), path = require('path');
const res = [], check = (n, ok, d = '') => { res.push(ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
(async () => {
  process.env.TABLO_DATA = fs.mkdtempSync(path.join(os.tmpdir(), 'tablo-vo-')); process.env.TABLO_PORT = '8862'; process.env.TABLO_OBS_CONFIG = '/nulle'; process.env.TABLO_NO_BROWSER = '1';
  // réglages d'une version précédente : ralenti long, page courte
  fs.writeFileSync(path.join(process.env.TABLO_DATA, 'reglages.json'), JSON.stringify({ replay: { normalSeconds: 10, slowSeconds: 8, slowSpeed: 50, autoStart: true, wipe: 2 }, replayBySport: { basket: { normalSeconds: 9, slowSeconds: 10, slowSpeed: 75 } } }));
  await require('../src/server').start();
  const base = 'http://localhost:8862', post = (b) => fetch(base + '/api/cmd', { method: 'POST', body: JSON.stringify(b) });
  const st = await new Promise((ok) => { const w = new (require('ws'))('ws://localhost:8862/ws'); w.on('message', (m) => { const x = JSON.parse(m); if (x.state) { ok(x.state); w.close(); } }); });
  check('Anciens réglages : ralenti raccourci, page allongée, le reste gardé', st.config.replay.slowSeconds === 4 && st.config.replay.wipe === 3 && st.config.replay.normalSeconds === 9 && st.config.replay.slowSpeed === 75, JSON.stringify(st.config.replay));
  const b = await require('playwright').chromium.launch(), p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); await p.goto(base + '/overlay'); await p.waitForTimeout(900);
  const O = process.env.SHOTS; if (O) fs.mkdirSync(O, { recursive: true });
  // « terrain » vert vif derrière la page ; à chaque instant, on mesure le vert restant et la part d'écran sombre et vide
  await p.evaluate(() => { document.documentElement.style.background = '#3fae5c'; window.W = null; document.querySelector('.wipe').remove(); W = zappWipe(false); W.text({ slow: true, wipeAt: TABLO.now(), wipeMs: 4500 }); });
  const film = async (nom, from, times) => {
    await p.evaluate((f) => { if (f === 'in') W.set(true, true); else W.set(false); document.getAnimations().forEach((a) => a.pause()); }, from);
    const out = [];
    for (const t of times) {
      await p.evaluate((x) => document.getAnimations().forEach((a) => { a.currentTime = x; }), t);
      const buf = await p.screenshot(O ? { path: path.join(O, `${nom}-${String(t).padStart(4, '0')}.png`) } : {});
      out.push(await p.evaluate(async (d) => {
        const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = 192; c.height = 108; const g = c.getContext('2d'); g.drawImage(i, 0, 0, 192, 108); const q = g.getImageData(0, 0, 192, 108).data;
        let green = 0, dark = 0, logo = 0; for (let k = 0; k < q.length; k += 4) { const [r, v, bl] = [q[k], q[k + 1], q[k + 2]]; if (v > 140 && r < 110 && bl < 130) green++; if (r + v + bl < 160) dark++; const x = (k / 4) % 192, y = Math.floor(k / 4 / 192); if (x > 74 && x < 118 && y > 24 && y < 80 && (r + v + bl > 330)) logo++; }
        return { green: green / 20736, dark: dark / 20736, logo };
      }, buf.toString('base64')));
    }
    await p.evaluate(() => document.getAnimations().forEach((a) => { try { a.finish(); } catch (e) { /* clignotant sans fin */ } })); return out.map((x, i) => ({ t: times[i], ...x }));
  };
  const T = [0, 200, 400, 600, 800, 1000, 1200, 1400, 1600, 1900], a = await film('in', 'in', T), z = await film('out', 'play', T);
  const vis = (l) => l.filter((x) => x.green > 0.02 && x.green < 0.98).length * 200;
  check('Au départ, rien ne cache le terrain ; à 1,9 s, il est entièrement couvert', a[0].green > 0.9 && a[a.length - 1].green === 0, `${Math.round(a[0].green * 100)} % → 0 %`);
  check('Jamais d’écran sombre sans le logo', a.every((x) => x.dark < 0.55 || x.logo > 150), a.map((x) => `${x.t}:${Math.round(x.dark * 100)}%/${x.logo}`).join(' '));
  check('Le terrain se découvre entièrement ensuite', z[0].green === 0 && z[z.length - 1].green > 0.9);
  check('Le balayage se voit au moins 0,8 s', vis(a) >= 800 && vis(z) >= 800, `${vis(a)} ms / ${vis(z)} ms`);
  // ----- Écrans transparents -----
  const px = async (n) => { const buf = await p.screenshot(O ? { path: path.join(O, n + '.png') } : {}); return p.evaluate(async (d) => { const i = new Image(); i.src = 'data:image/png;base64,' + d; await i.decode(); const c = document.createElement('canvas'); c.width = 1920; c.height = 1080; const g = c.getContext('2d'); g.drawImage(i, 0, 0); return [...g.getImageData(60, 1000, 1, 1).data].slice(0, 3); }, buf.toString('base64')); };
  for (const l of ['MI-TEMPS', 'TEMPS MORT', 'FIN DU MATCH']) { await post({ cmd: 'overlay', mode: 'full', label: l }); await p.waitForTimeout(900); const c = await px('ecran-' + l.replace(/ /g, '-')); check(`${l} : terrain visible derrière, assombri`, c[1] > c[0] + 25 && c[1] > c[2] + 15 && c[1] < 120, c.join()); }
  await post({ cmd: 'overlay', mode: 'bar' }); await b.close();
  const ok = res.every(Boolean); console.log(ok ? `\nVOLET ET ÉCRANS OK (${res.length} vérifications)` : '\nVOLET ET ÉCRANS KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
