// Tu corriges un nombre que l'appli lisait : elle garde l'image du tableau. D'abord les règles seules (horloge accélérée), puis la vraie appli, un faux OBS et un gymnase dessiné.
const fs = require('fs'), os = require('os'), path = require('path');
process.env.TABLO_LECT_MS = '1000';
const g = require('./gymnase'), o = require('../src/ocr'), { Lectures, planche, dessineCode } = require('../src/lectures');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const CHAMPS = ['home', 'away', 'period', 'homeFouls', 'awayFouls'], TOUT = { home: '31', away: '40', period: '3', clock: '4:12', homeFouls: '3', awayFouls: '2', homeNum: '', awayNum: '' };
const photo = (tab, k = 3) => Buffer.from(o.encodeJpeg(g.camera(g.tableau({ ...TOUT, ...tab }, g.FORMES.gymnase), { coins: g.COINS, w: 1280, h: 720, graine: k, mur: g.mur(4) }), 90));
const BUF = photo({}), IMG = o.decodeJpeg(BUF), ZONES = o.autoDetect(o.warp(IMG, g.COINS), { fouls: true }).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', ...f.zone, samples: [] }));

// Un match en accéléré : deux images par seconde. lit : ce que l'appli lit ; air : ce qu'elle affiche ; null : illisible ; 'off' : éteint
function match(plus = {}) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'lectures-')), m = { dossier, now: 1e6, id: 1, lit: { home: 31, away: 40, period: 3, homeFouls: 3, awayFouls: 2, clock: 252 }, air: { home: 31, away: 40, period: 3, homeFouls: 3, awayFouls: 2 }, sauve: 0, image: { buf: BUF } };
  m.l = new Lectures({ dossier, liste: [], place: async () => true, garde: () => m.sauve++, infos: (c) => ({ nom: c === 'home' ? 'Score de VBC' : c, quand: 'Q3 · 4:12', match: m.id, version: '4.1' }), ...plus });
  const lu = () => Object.fromEntries(Object.entries(m.lit).map(([c, v]) => [c, v === null ? { ok: false, off: false, text: '', value: null } : v === 'off' ? { ok: false, off: true, text: '', value: null } : { ok: true, off: false, text: String(v), value: v }]));
  m.passe = async (s, lit = {}, neuf) => { Object.assign(m.lit, lit); for (let t = 0; t < s; t += 0.5) { m.now += 500; m.l.vu({ buf: m.image.buf, coins: g.COINS, zones: ZONES, salle: 'Gymnase' }, lu(), { ...m.air }, m.now, neuf); neuf = undefined; } await m.l.pret(); return m; };
  m.tape = (c, v) => { const a = m.air[c]; m.air[c] = v; m.l.corrige(c, a, v, m.now); return m; };
  m.lecture = (c, v) => { m.air[c] = v; return m.passe(0.5, { [c]: v }, { [c]: v }); }; // la lecture passe à l'antenne
  m.dit = () => m.l.liste.map((e) => `${e.champ} ${e.lu === null ? 'pas lu' : 'lu ' + e.lu} mis ${e.mis}`).join(', ') || 'rien'; return m;
}
const images = (m) => fs.readdirSync(m.dossier).filter((f) => f.endsWith('.jpg'));

(async () => {
  // ---------- L'appli lit de travers ----------
  let m = match(); await m.passe(3); m.tape('home', 81); await m.passe(5); check('Tu corriges : tant que tu viens de toucher, elle attend', m.dit() === 'rien', m.dit());
  await m.passe(5); check('Elle lisait 31, tu as mis 81 : l’image est gardée', m.dit() === 'home lu 31 mis 81', m.dit());
  await m.passe(200); check('… une seule fois', m.dit() === 'home lu 31 mis 81' && images(m).length === 2, `${m.dit()}, ${images(m).length} fichiers`);
  const e = m.l.liste[0]; check('… avec de quoi s’y retrouver', e.nom === 'Score de VBC' && e.quand === 'Q3 · 4:12' && e.salle === 'Gymnase' && e.version === '4.1' && e.at > 0, JSON.stringify([e.nom, e.quand, e.salle, e.version]));
  const im = o.decodeJpeg(fs.readFileSync(path.join(m.dossier, e.id + '.jpg'))), n = o.decodeJpeg(fs.readFileSync(path.join(m.dossier, e.id + '-n.jpg'))), X = g.COINS.map((c) => c[0] * 1280), Y = g.COINS.map((c) => c[1] * 720), large = Math.max(...X) - Math.min(...X), haut = Math.max(...Y) - Math.min(...Y);
  check('L’image s’arrête au bord du tableau : personne autour', im.w === e.w && im.h === e.h && im.w >= large && im.w < 1.1 * large && im.h >= haut && im.h < 1.1 * haut, `${im.w} × ${im.h} pour un tableau de ${Math.round(large)} × ${Math.round(haut)}`);
  const relu = o.readBoard(im, { corners: e.coins, zones: e.zones }).results; check('… et tout y est pour refaire la lecture', relu.home.text === '31' && relu.away.text === '40' && relu.clock.text === '412', Object.entries(relu).map(([k, r]) => `${k} ${r.text}`).join(', '));
  check('Le nombre, en gros plan', Math.abs(n.w / n.h - 1.618) < 0.05 && n.w > 0.25 * 900 && n.w < 0.6 * 900, `${n.w} × ${n.h}`);

  m = match(); await m.passe(3); m.tape('home', 32); await m.passe(1); m.tape('home', 33); await m.passe(1); m.tape('home', 81); await m.passe(12); check('Plusieurs touches de suite : une seule image, avec le dernier nombre', m.dit() === 'home lu 31 mis 81', m.dit());
  m = match(); await m.passe(3); m.tape('home', 81); await m.passe(4); m.air.home = 33; await m.passe(20, { home: 33 }); check('La lecture remet un nombre faux juste après : l’image est celle de ta correction', m.dit() === 'home lu 31 mis 81', m.dit());
  m = match(); await m.passe(3); await m.passe(0.5, { home: null }); m.tape('home', 81); await m.passe(12, { home: 31 }); check('Quelqu’un passe devant le nombre au moment où tu corriges : l’image d’avant, où il se lisait', m.dit() === 'home lu 31 mis 81' && m.l.liste[0].lus.home === '31', `${m.dit()}, sur l’image « ${m.l.liste.length && m.l.liste[0].lus.home} »`);
  m = match(); await m.passe(3); m.tape('home', 81); await m.passe(12); m.tape('home', 83); await m.passe(12, { home: 33 }); m.tape('home', 81); await m.passe(12, { home: 31 }); check('Le même défaut sur un autre nombre : gardé aussi, mais jamais deux fois le même', m.dit() === 'home lu 31 mis 81, home lu 33 mis 83', m.dit());
  m = match(); await m.lecture('home', 72); await m.passe(3, { home: 12 }); m.tape('home', 12); await m.passe(3); check('Un nombre faux est passé à l’antenne, puis elle s’est reprise : l’image de ce moment-là', m.dit() === 'home lu 72 mis 12', m.dit());
  m = match(); await m.passe(3); for (let k = 0; k < 30; k++) await m.passe(0.5, { home: [31, 37, 91][k % 3] }); m.tape('home', 81); for (let k = 0; k < 100; k++) await m.passe(0.5, { home: [31, 37, 91][k % 3] }); check('Une lecture qui change sans arrêt : une image aussi', m.l.liste.length === 1 && m.l.liste[0].mis === 81, m.dit());

  // ---------- Elle ne s'est pas trompée ----------
  m = match(); await m.passe(3, { home: 81 }); m.tape('home', 81); await m.passe(60); check('Elle lisait déjà ce que tu as mis : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('home', 33); await m.passe(20); await m.passe(60, { home: 33 }); check('Tu notes le panier avant la table : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('home', 33); await m.passe(40); check('… elle laisse 45 secondes à la table', m.dit() === 'rien', m.dit()); await m.passe(10); check('… le tableau n’a toujours pas bougé : gardée', m.dit() === 'home lu 31 mis 33', m.dit());
  await m.passe(5, { home: 33 }); check('… la table finit par le noter : l’image repart', m.dit() === 'rien' && !images(m).length, `${m.dit()}, ${images(m).length} fichier`);
  m = match(); await m.passe(3); m.tape('home', 33); await m.passe(20); m.air.home = 36; await m.passe(60, { home: 36 }); check('Le tableau est déjà plus loin que toi : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('home', 29); await m.passe(20); await m.passe(60, { home: 29 }); check('Panier refusé, tu l’enlèves avant la table : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('home', 33); await m.passe(2); m.tape('home', 31); await m.passe(90); check('Touche par erreur, vite reprise : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('home', 13); await m.passe(12); const avant = m.dit(); m.tape('home', 31); await m.passe(2); check('… ou plus tard : c’est elle qui avait raison, l’image repart', avant === 'home lu 31 mis 13' && m.dit() === 'rien' && !images(m).length, `${avant}, puis ${m.dit()}`);
  m = match(); await m.passe(3); m.tape('period', 4); await m.passe(200); check('Période suivante avant la table : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('homeFouls', 4); await m.passe(200); check('Une faute que la table n’affiche pas : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3, { homeFouls: 1 }); m.tape('homeFouls', 4); await m.passe(12); check('… lue de travers : gardée', m.dit() === 'homeFouls lu 1 mis 4', m.dit());
  m = match(); await m.passe(3, { homeFouls: 'off' }); m.tape('homeFouls', 4); await m.passe(200); check('La table ne se sert pas des fautes, leurs cases sont éteintes : rien', m.dit() === 'rien', m.dit());
  m = match(); m.air.home = 64; await m.passe(3, { home: 0, away: 0 }); m.tape('home', 66); await m.passe(90); check('Le tableau est déjà remis à zéro, tu corriges le score final : rien', m.dit() === 'rien', m.dit());

  // ---------- Elle n'arrive pas à lire ----------
  m = match(); await m.passe(3, { home: null }); m.tape('home', 33); await m.passe(40); check('Nombre illisible : elle attend que quelqu’un qui passe s’en aille', m.dit() === 'rien', m.dit());
  m.tape('home', 35); await m.passe(8); check('… toujours illisible, même si tu continues de noter : gardée', m.dit() === 'home pas lu mis 35', m.dit());
  await m.passe(60); m.tape('home', 38); await m.passe(90); check('… une seule par match', m.dit() === 'home pas lu mis 35', m.dit());
  m = match(); await m.passe(3, { home: null, away: null, period: null, homeFouls: null }); m.tape('home', 33); m.tape('away', 42); m.tape('homeFouls', 4); await m.passe(90); check('Rien ne se lit sur ce tableau : deux images suffisent', m.l.liste.length === 2, m.dit());
  m = match(); await m.passe(3, { home: null, away: null, period: null, homeFouls: 'off', awayFouls: 'off', clock: null }); m.tape('home', 33); await m.passe(90); check('Tableau éteint : rien', m.dit() === 'rien', m.dit());
  m = match(); m.tape('home', 81); await m.passe(60); check('Lecture pas encore lancée : rien', m.dit() === 'rien', m.dit());
  m = match(); await m.passe(3); m.tape('home', 81); await m.passe(3); m.now += 30000; await m.passe(30); check('Plus d’image pendant trente secondes : elle n’en tire rien', m.dit() === 'rien', m.dit());

  // ---------- Cinq images au plus ----------
  m = match(); await m.passe(3, { away: null }); m.tape('away', 42); await m.passe(60); for (let k = 0; k < 4; k++) { m.tape('home', 81 + k); await m.passe(12, { home: 31 + k }); }
  check('Cinq images au plus', m.l.liste.length === 5 && images(m).length === 10, `${m.l.liste.length} images, ${images(m).length} fichiers`); m.tape('home', 86); await m.passe(12, { home: 36 });
  check('… la suivante prend la place de celle où rien n’était lu', m.l.liste.length === 5 && !/pas lu/.test(m.dit()) && /lu 36 mis 86/.test(m.dit()) && images(m).length === 10, m.dit());
  m.tape('home', 88); await m.passe(12, { home: 38 }); check('… puis de la plus ancienne', m.l.liste.length === 5 && m.l.liste[0].lu === 32 && m.l.liste[4].lu === 38, m.dit());
  m.l.envoyees(); check('Envoyées : elles restent là', m.l.liste.length === 5 && m.l.liste.every((x) => x.envoyee), m.dit()); m.tape('home', 90); await m.passe(12, { home: 30 }); check('… jusqu’à la prochaine erreur', m.dit() === 'home lu 30 mis 90' && images(m).length === 2, `${m.dit()}, ${images(m).length} fichiers`);
  m.l.efface(m.l.liste[0].id); await m.l.pret(); check('En enlever une efface ses fichiers', m.dit() === 'rien' && !images(m).length);
  m = match({ place: async () => false }); await m.passe(3); m.tape('home', 81); await m.passe(12); check('Disque du PC presque plein : rien n’est écrit', m.dit() === 'rien' && !images(m).length);
  m = match(); await m.passe(3); m.l.dossier = path.join(m.dossier, 'a', '\0'); m.tape('home', 81); await m.passe(12); check('Écriture refusée : le direct continue', m.dit() === 'rien');
  m = match(); m.image.buf = Buffer.from('pas une image'); await m.passe(3); m.tape('home', 81); await m.passe(12); check('Image abîmée : le direct continue', m.dit() === 'rien' && !images(m).length);

  // ---------- L'image à envoyer ----------
  const QR = require('qrcode'); let p = planche([]); check('Rien à envoyer : pas de planche', p === null);
  m = match(); await m.passe(3); for (let k = 0; k < 5; k++) { m.tape('home', 81 + k); await m.passe(12, { home: 31 + k }); } const dehors = [];
  for (let k = 1; k <= 5; k++) { p = planche(m.l.liste.slice(0, k)); const l = [...p.images, p.code]; l.forEach((a, i) => { if (a.x < 0 || a.y < 0 || a.x + a.w > p.w || a.y + a.h > p.h) dehors.push(`${k} : ${i} dépasse`); l.slice(i + 1).forEach((b) => { if (a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h) dehors.push(`${k} : ${i} chevauche`); }); }); if (Math.max(p.w, p.h) > 2000) dehors.push(`${k} : ${p.w} × ${p.h}`); }
  check('De une à cinq images : rien ne se chevauche, 2000 points au plus', !dehors.length, dehors.join(', ') || `cinq images : ${p.w} × ${p.h}`);
  check('… le tableau y reste à sa taille', p.images.every((x, i) => x.w === m.l.liste[i].w), p.images.map((x, i) => `${x.w} sur ${m.l.liste[i].w}`).join(', '));
  check('Le réglage de la salle tient dans le carré', p.donnees.length < 2900 && QR.create([{ data: p.donnees, mode: 'byte' }], { errorCorrectionLevel: 'L' }).modules.size * p.code.point <= p.code.w, `${p.donnees.length} octets, ${p.code.w} points`);
  const lourdes = m.l.liste.map((x, i) => ({ ...x, zones: x.zones.map((z) => ({ ...z, x: z.x + i / 1000, samples: Array.from({ length: 20 }, () => Array.from({ length: 40 }, Math.random)) })) })); p = planche(lourdes); check('Réglage trop lourd (cinq salles, chiffres appris) : la planche se fait quand même', p.images.length === 5 && p.donnees.length < 2900, `${p.donnees.length} octets`);

  // Le code carré, tel qu'il arrive : dessiné par l'appli à la taille qu'il a sous cinq tableaux, passé en JPEG, parfois réduit de 2000 à 1600 points par une messagerie. Une par une, toutes les tailles qu'il peut prendre
  const { PNG } = require('pngjs'), { code } = require('../outils/relire'), hasard = g.hasard(7), rates = []; let codes = 0;
  for (const octets of [271, 321, 367, 425, 458, 520, 586, 644, 718, 792, 858, 929, 1003, 1091, 1171, 1273, 1367, 1465, 1528, 1628, 1732, 1840, 1952, 2068, 2188, 2303, 2431, 2500]) {
    const b = Buffer.from(Array.from({ length: octets }, () => hasard() * 256 | 0)), cases = QR.create([{ data: b, mode: 'byte' }], { errorCorrectionLevel: 'L' }).modules.size + 8, q = PNG.sync.read(Buffer.from((await dessineCode({ donnees: b, code: { point: Math.min(6, Math.floor(549 / cases)) } })).split(',')[1], 'base64'));
    for (const [k, qualite] of [[1, 94], [0.8, 75]]) {
      const C = Math.round((q.width + 90) * k), d = Buffer.alloc(4 * C * C, 255), ton = (x, y) => { x = Math.floor(x) - 60; y = Math.floor(y) - 30; return x < 0 || y < 0 || x >= q.width || y >= q.height ? 20 : q.data[4 * (y * q.width + x)]; };
      for (let y = 0; y < C; y++) for (let x = 0; x < C; x++) d.fill(k === 1 ? ton(x, y) : (ton((x + 0.25) / k, (y + 0.25) / k) + ton((x + 0.75) / k, (y + 0.25) / k) + ton((x + 0.25) / k, (y + 0.75) / k) + ton((x + 0.75) / k, (y + 0.75) / k)) / 4, 4 * (y * C + x), 4 * (y * C + x) + 3);
      codes++; let r = null; try { r = code(o.decodeJpeg(o.encodeJpeg({ w: C, h: C, data: d }, qualite))); } catch (e) { /* introuvable */ } if (!r || !b.equals(r)) rates.push(`${octets} octets${k < 1 ? ' réduit' : ''}`);
    }
  }
  check('Le code carré se relit à toutes ses tailles, même réduit par une messagerie', !rates.length, rates.length ? `${rates.length} ratés sur ${codes} : ${rates.join(', ')}` : `${codes} codes`);

  // ---------- La vraie appli ----------
  process.env.TABLO_LECT_MS = '100'; const { salle, sleep } = require('./salle'); // dix fois plus vite
  const s = await salle(9011, 4641), { cmd, montre, attend, tient } = s, L = () => s.S.lectures.map((x) => `${x.champ} ${x.lu === null ? 'pas lu' : 'lu ' + x.lu} mis ${x.mis}`).join(', ') || 'rien';
  await s.regle('a'); await cmd('newMatch', { sport: 'basket', profileId: 'a' }); await cmd('config', { patch: { ocr: { source: 'Cam Tableau', enabled: true, fps: 4 } } }); await attend(() => s.S.ocr.status === 'actif', 6000);
  montre({ home: '31', away: '40', clock: '9:12' }); await attend(() => s.score() === '31-40', 12000); check('Le vrai tableau est lu', s.score() === '31-40' && L() === 'rien', `${s.score()}, ${L()}`);
  await cmd('score', { side: 'home', value: 81 }); let t = await attend(() => s.S.lectures.length, 8000); check('Score corrigé à la main : l’image du tableau est gardée', t && L() === 'home lu 31 mis 81' && s.score() === '81-40', `${L()}, ${s.score()}`);
  const x = s.S.lectures[0] || {}, va = (u) => fetch(s.base + u).then(async (r) => ({ code: r.status, type: r.headers.get('content-type'), b: Buffer.from(await r.arrayBuffer()) })), l1 = await va(`/api/lectures/${x.id}.jpg`), l2 = await va(`/api/lectures/${x.id}-n.jpg`), l3 = await va('/api/lectures/..%2Freglages.json'), l4 = await va('/api/lectures/zzz.jpg');
  check('… elle s’ouvre dans l’appli, et rien d’autre par cette adresse', l1.code === 200 && l1.type === 'image/jpeg' && l2.code === 200 && l3.code === 404 && l4.code === 404 && o.decodeJpeg(l1.b).w > 300, [l1, l2, l3, l4].map((r) => r.code).join(' '));
  check('… avec le nom de l’équipe, et sans les réglages, inutiles au téléphone', x.nom && x.quand && !x.zones && !x.coins, JSON.stringify(x));
  await cmd('score', { side: 'home', delta: -1 }); await cmd('undo'); check('Annuler : rien de plus', await tient(() => s.S.lectures.length === 1, 2500), L());
  await cmd('foul', { side: 'away', value: 3 }); await cmd('period', { value: 5 }); check('Faute et période en avance sur la table : rien de plus', await tient(() => s.S.lectures.length === 1, 3000), L()); await cmd('period', { value: 1 });
  await cmd('ocrPause', { paused: true }); await cmd('score', { side: 'away', value: 94 }); t = await attend(() => s.S.lectures.length === 2, 8000); check('Lecture en pause parce qu’elle se trompe : elle retient quand même', t && /away lu 40 mis 94/.test(L()), L()); await cmd('ocrPause', { paused: false });
  const r = JSON.parse((await va('/api/lectures')).b); check('De quoi fabriquer l’image à envoyer', r.images.length === 2 && r.images.every((i) => i.src && i.nom && i.w) && /^data:image\/png/.test(r.code.src) && r.w <= 2000 && r.h <= 2000, `${r.images.length} tableaux, ${r.w} × ${r.h}`);
  await sleep(400); const disque = JSON.parse(fs.readFileSync(path.join(s.dir, 'lectures.json'), 'utf8')), la = () => fs.readdirSync(path.join(s.dir, 'lectures')).filter((f) => f.endsWith('.jpg')).length; check('Gardées sur le PC : elles seront là au prochain lancement', disque.length === 2 && disque[0].zones.length >= 4 && la() === 4, `${disque.length} dans la liste, ${la()} fichiers`);
  await cmd('lectures', { envoyees: true }); await attend(() => s.S.lectures.every((e) => e.envoyee), 2000); check('Envoyées : c’est noté', s.S.lectures.length === 2 && s.S.lectures.every((e) => e.envoyee));
  await cmd('lectures', { efface: s.S.lectures[1].id }); await attend(() => s.S.lectures.length === 1, 2000); check('Une image de trop : enlevée', L() === 'home lu 31 mis 81', L());
  await cmd('lectures', { efface: true }); await attend(() => !s.S.lectures.length, 2000); await sleep(200); check('Tout effacer : plus aucun fichier', L() === 'rien' && la() === 0, `${L()}, ${la()} fichier`);
  await cmd('score', { side: 'home', value: 31 }); await sleep(600); await cmd('newMatch', { sport: 'basket', profileId: 'a' }); check('Nouveau match : le tableau montre encore l’ancien score, rien n’est gardé', await tient(() => !s.S.lectures.length, 5000), L());

  const ok = results.every(Boolean); console.log(ok ? `\nERREURS DE LECTURE OK (${results.length} vérifications)` : '\nERREURS DE LECTURE KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
