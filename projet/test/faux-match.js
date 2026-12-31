'use strict';
// Un match entier sous l'œil d'une caméra, avec la vraie chaîne : la salle, la lecture, ce qu'elle apprend, et les garde-fous de l'antenne. Un outil des tests.
const fs = require('fs'), os = require('os'), path = require('path'), o = require('../src/ocr'), g = require('./gymnase'), { Tableau } = require('../src/suivi'), { Salles } = require('../src/salles');
const nu = (t) => String(t === undefined ? '' : t).replace(/[:.]/, ''), PAS = 500, COTES = ['home', 'away'];
const heure = (s, dixiemes) => (dixiemes && s < 60 ? `${Math.floor(s)}.${Math.floor(s * 10) % 10}` : `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`);
// Ce que montre le tableau, deux fois par seconde : des paniers, des fautes, un chrono qui s'arrête, une nouvelle période. Un match en accéléré
function* partie(r, { duree, score = [0, 0], dixiemes, eteintes }) {
  const e = { home: score[0], away: score[1], homeFouls: 0, awayFouls: 0, period: 1 }; let sec = 600, arret = 0, pause = 6;
  for (let t = 0; t < duree * 1000; t += PAS) {
    const joue = t > 3000 && t > arret && sec > 0; if (joue) sec = Math.max(0, sec - PAS / 1000);
    if (pause > 0) pause -= PAS / 1000; else if (joue && r() < 0.13) { const c = COTES[r() * 2 | 0]; e[c] = Math.min(199, e[c] + 1 + (r() * 3 | 0)); pause = 3.5; } else if (joue && r() < 0.05) { const c = COTES[r() * 2 | 0] + 'Fouls'; e[c] = Math.min(5, e[c] + 1); arret = t + 3000 + r() * 3000; pause = 3.5; }
    if (joue && r() < 0.012) sec = Math.max(20, sec - 60 - r() * 200); // le temps passe sans qu'on regarde
    if (sec <= 0 && e.period < 4) { e.period++; e.homeFouls = e.awayFouls = 0; sec = 600; arret = t + 6000; }
    const f = (v) => (eteintes && !v ? '' : String(v)); yield { t, joue, vrai: { ...e, sec }, texte: { home: String(e.home), away: String(e.away), period: String(e.period), clock: heure(sec, dixiemes), homeFouls: f(e.homeFouls), awayFouls: f(e.awayFouls) } };
  }
}
// La salle est réglée par l'assistant sur la première image, puis le match se joue. vue(textes, k) → { buf, coins } : ce que voit la caméra, à l'image k ; reglage(board) : les cadres, quand ils sont posés autrement
// → { lu, rien, faux : ce que dit le lecteur ; antenne : ce qui est passé de faux ; retards : images où l'antenne a plus de dix secondes de retard ; tiers : part de lu au début, au milieu, à la fin ; zones }
async function joue(vue, { graine = 1, reglage, chaque, sansApprendre, ...plus } = {}) {
  const r = g.hasard(graine * 7919 + 11), dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'match-')), s = { id: 'a', name: 'a' }, S = new Salles({ dossier, liste: () => [s], choisie: () => s, choisit() {}, garde() {} }), T = new Tableau(), n = { lu: 0, rien: 0, faux: [], antenne: [], retards: 0, tiers: [[0, 0], [0, 0], [0, 0]], images: 0, ms: 0 };
  const app = { home: 0, away: 0, period: 1, homeFouls: 0, awayFouls: 0 }, chrono = { v: 600, at: 0, joue: false }, passe = Object.fromEntries(Object.keys(app).map((k) => [k, new Map([[app[k], 0]])])); let k = 1;
  for (const { t, joue, vrai, texte } of partie(r, { duree: 60, ...plus })) {
    const now = 1e6 + t, { buf, coins } = vue(texte, k++), img = o.decodeJpeg(buf);
    if (!s.zones) { const b = o.warp(img, coins); s.corners = coins; s.zones = reglage ? reglage(b) : o.autoDetect(b, { fouls: true }).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone, samples: [] })); n.reglage = Object.fromEntries(s.zones.map((z) => [z.id, z.mode || 'couleur'])); await S.regle(s, { buf }); }
    const t0 = performance.now(), ou = await S.regarde(buf, img, now); if (!ou) { n.perdu = (n.perdu || 0) + 1; continue; } const { board, results } = o.readBoard(img, s); if (!S.lit(s, buf, img, board, results, now)) continue;
    const lu = {}, sec = () => (chrono.joue ? chrono.v - (now - chrono.at) / 1000 : chrono.v); for (const z of s.zones) lu[z.field] = results[z.id];
    const x = T.lu(lu, now, { home: app.home, away: app.away, period: app.period, sec: sec(), joue, fini: 0, pause: false, fautes: () => ({ slot: app.period - 1, home: app.homeFouls, away: app.awayFouls }) });
    if (x.clock) { chrono.v = x.clock.seconds; chrono.at = now; chrono.joue = joue; if (Math.abs(x.clock.seconds - vrai.sec) > 1.6) n.antenne.push(`${t / 1000} s : chrono ${texte.clock} affiché ${x.clock.seconds}`); }
    if (x.period !== undefined && x.period !== app.period) app.homeFouls = app.awayFouls = 0;
    for (const f of [...COTES, 'period']) if (x[f] !== undefined) app[f] = x[f]; for (const f of COTES) if (x.fautes[f] !== undefined) app[f + 'Fouls'] = x.fautes[f];
    if (!sansApprendre) { S.retient(s, board, results, { ...app, clock: sec() }, now); await S.fouille(s, board, now); } n.ms += performance.now() - t0; n.images++;
    // ce que dit le lecteur, puis ce que montre l'antenne : la bonne valeur, ou celle d'avant ; jamais une autre
    const noires = lu.homeFouls && lu.awayFouls && lu.homeFouls.off && lu.awayFouls.off;
    for (const z of s.zones) { const y = results[z.id], v = texte[z.field], juste = y.off ? !v || (noires && v === '0') : y.ok && y.text === nu(v), q = n.tiers[Math.min(2, Math.floor(t / 1000 / (plus.duree || 60) * 3))]; q[1]++; if (juste) { n.lu++; q[0]++; } else if (y.ok) n.faux.push(`${t / 1000} s : ${z.field} ${v} lu ${y.text} (${y.conf})`); else n.rien++; }
    for (const f of Object.keys(app)) { if (!passe[f].has(vrai[f])) passe[f].set(vrai[f], t); if (!passe[f].has(app[f])) n.antenne.push(`${t / 1000} s : ${f} ${vrai[f]} affiché ${app[f]}`); else if (app[f] !== vrai[f] && t - passe[f].get(vrai[f]) > 10000) n.retards++; }
    if (chaque) chaque({ t, texte, lu, app, x, s, board, results });
  }
  for (const f of fs.readdirSync(dossier)) fs.unlinkSync(path.join(dossier, f)); fs.rmdirSync(dossier); n.antenne = [...new Set(n.antenne.map((a) => a.replace(/^.*? s : /, '')))]; n.tiers = n.tiers.map(([a, b]) => Math.round(1000 * a / b) / 10); n.zones = s.zones; return n;
}
// la petite caméra, sur un tableau de mauvaise qualité ; une bonne caméra, sur un tableau de forme connue, neuf ou usé
const mauvais = (large, graine, dur = graine % 2) => { const cam = g.petiteCamera(large, graine, { dur }); return (e, k) => ({ buf: Buffer.from(o.encodeJpeg(cam.image(e, { k, jour: 1 + 0.08 * Math.sin(k / 23) }), 80)), coins: cam.coins }); };
const beau = (nom, graine, plus = {}, voir = {}) => { const coins = g.place({ angle: 14 - 9 * (graine % 4), haut: 9, large: 0.55, roulis: 1 }), mur = g.mur(graine + 3); return (e, k) => ({ buf: Buffer.from(o.encodeJpeg(g.camera(g.tableau(e, { ...g.FORMES[nom], graine, ...plus }), { coins, mur, flou: 1, grain: 9, graine: k, lumiere: 1.5 * (1 + 0.08 * Math.sin(k / 23)), ...voir }), 88)), coins }); };
module.exports = { joue, partie, mauvais, beau };
