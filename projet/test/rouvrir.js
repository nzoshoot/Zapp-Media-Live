// Une salle réglée avant le match, puis rouverte pour la corriger : le score a un chiffre de plus, le chrono aussi. Le cadre qu'on montre entoure tout le nombre qu'on y lit, pas seulement le chiffre du réglage
const g = require('./gymnase'), o = require('../src/ocr'), results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const T0 = Date.now(), RIEN = { period: '1', homeFouls: '0', awayFouls: '0', homeNum: '', awayNum: '' }, E = (home, away, clock) => ({ ...RIEN, home, away, clock }), nu = (t) => String(t).replace(/\D/g, ''), tout = (it) => { let n; do n = it.next(); while (!n.done); return n.value; };
const regle = (b) => o.autoDetect(b, { fouls: true }).filter((f) => f.guess !== 'none').map((f) => ({ id: f.guess, field: f.guess, kind: f.guess === 'clock' ? 'clock' : 'score', samples: [], ...f.zone })), ROLES = ['home', 'away', 'clock'];
// Un tableau de cette forme, vu par la caméra : chaque appel est une nouvelle image
const devant = (F, s) => {
  if (F === g.FORMES.basdegamme) { const cam = g.petiteCamera(410, s, { dur: 0 }); return (t, k) => o.warp(o.decodeJpeg(Buffer.from(o.encodeJpeg(cam.image(t, { k }), 82))), cam.coins); }
  const r = g.hasard(s * 97 + 3), al = (a, b) => a + (b - a) * r(), coins = g.place({ angle: al(-16, 16), haut: al(2, 10), large: al(0.5, 0.75) }), mur = g.mur(s); return (t, k) => o.warp(o.decodeJpeg(o.encodeJpeg(g.camera(g.tableau(t, F), { graine: s * 50 + k, coins, w: 960, h: 540, mur }), 88)), coins);
};
const rates = [], bouges = [], pires = []; let n = 0, m = 0, lus = 0, avant = 0, faux = 0, fixes = 0;
for (const [nom, F] of Object.entries(g.FORMES)) for (const s of [1, 2, 3]) {
  const voir = devant(F, s), ici = `${nom} ${s}`, dit = (z) => `${z.x.toFixed(3)} à ${(z.x + z.w).toFixed(3)}`, zones = regle(voir(E('0', '8', '9:41'), 1)), neufs = zones.map((z) => ({ ...z }));
  // À 14-27 : les cadres doivent aller jusqu'au bout des chiffres. Les vrais sont connus, avec un peu de marge autour (0,02 : cette marge)
  const t = E('14', '27', '10:00'), l = tout(o.relit(voir(t, 2), zones)), vrais = Object.fromEntries(g.cadres(F, t).map((z) => [z.field, z]));
  // Calés à gauche, « 8 » et « 27 » ne sont pas au même endroit : le cadre garde les deux places. À gauche d'un « 1 », sa case est vide (0,04)
  for (const r of ROLES) { const c = l[r], v = vrais[r], q = zones.find((z) => z.id === r); if (!c || !c.ok) continue; n++; const a = Math.min(v.x, q.x), b = Math.max(v.x + v.w, q.x + q.w); Object.assign(neufs.find((z) => z.id === r), c.zone); if (nu(c.text) !== nu(t[r])) rates.push(`${ici} ${r} lu ${c.text}`); else if (c.zone.x > v.x + 0.02 || c.zone.x + c.zone.w < v.x + v.w - 0.02) rates.push(`${ici} ${r} ${c.text} : ${dit(c.zone)} pour ${dit(v)}`); else if (c.zone.x < a - 0.04 || c.zone.x + c.zone.w > b + 0.02) rates.push(`${ici} ${r} trop large : ${dit(c.zone)} pour ${a.toFixed(3)} à ${b.toFixed(3)}`); }
  // Ces cadres-là lisent la suite du match, ni plus mal ni moins bien
  for (const [k, e] of [E('0', '0', '10:00'), E('8', '9', '8:32'), E('21', '47', '7:06'), E('66', '71', '0:58'), E('10', '4', '9:59')].entries()) { const b = voir(e, k + 3), a = o.readZones(b, zones), c = o.readZones(b, neufs); for (const r of ROLES) { if (!a[r] || !c[r]) continue; m++; if (a[r].ok && nu(a[r].text) === nu(e[r])) avant++; if (!c[r].ok) continue; if (nu(c[r].text) === nu(e[r])) lus++; else { faux++; pires.push(`${ici} ${r} ${e[r]} lu ${c[r].text}`); } } }
  // Un cadre déjà bien posé ne bouge pas, même quand le score redevient petit
  const t0 = E('0', '8', '9:41'), larges = regle(voir(t, 8)), z = tout(o.relit(voir(t0, 9), larges)), ou = Object.fromEntries(g.cadres(F, t0).map((z) => [z.field, z])), dedans = (v, q) => v && v.x > q.x - 0.01 && v.x + v.w < q.x + q.w + 0.01; for (const q of larges) if (ROLES.includes(q.id) && z[q.id].ok && dedans(ou[q.id], q) && ++fixes && ['x', 'y', 'w', 'h'].some((k) => Math.abs(z[q.id].zone[k] - q[k]) > 1e-9)) bouges.push(`${ici} ${q.id} : ${dit(q)} devient ${dit(z[q.id].zone)}`);
}
check('Salle réglée à 0-8, rouverte à 14-27 : chaque cadre entoure tout son nombre', n > 70 && !rates.length, `${n - rates.length}/${n}${rates.length ? ' · ' + rates.slice(0, 6).join(' · ') : ''}`);
check('… et avec ces cadres-là, la suite du match se lit aussi bien', !faux && lus >= avant, `${lus}/${m}, avant ${avant}, ${faux} faux${pires.length ? ' · ' + pires.slice(0, 6).join(' · ') : ''}`);
check('Un cadre qui entoure déjà son nombre ne bouge pas', fixes > 60 && !bouges.length, `${fixes - bouges.length}/${fixes}${bouges.length ? ' · ' + bouges.slice(0, 6).join(' · ') : ''}`);
console.log(results.every(Boolean) ? `SALLE ROUVERTE OK (${results.length} vérifications)` : 'SALLE ROUVERTE KO', Math.round((Date.now() - T0) / 1000) + ' s'); process.exit(results.every(Boolean) ? 0 : 1);
