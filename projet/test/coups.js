// Pendant le match, la caméra du tableau peut recevoir un coup, ou quelqu'un passer devant. L'appli suit le tableau, image après image ;
// si elle le perd, elle le cherche partout. Elle ne doit jamais le croire où il n'est pas : des cadres décalés liraient n'importe quoi.
const g = require('./gymnase'), rep = require('../src/reperage'), c = require('./camera'), { MATCH, photo, ecart, dedans, lit, jour, pousse, tout } = c;
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const SALLES = c.quatre();
{ // pendant le match : à chaque image, le tableau est-il toujours là ?
  const t = { n: 0, suivi: 0, pire: 0, juste: 0, faux: 0, dit: [] }, u = { n: 0, faux: 0, revu: 0, dit: [] };
  SALLES.forEach((s, k) => { for (let i = 0; i < 6; i++) {
    const r = g.hasard(7000 + k * 100 + i), e = MATCH[(i + k) % MATCH.length], c = pousse(s.coins, r, 1), j = jour(r), ims = [0, 1].map((n) => photo(s.nom, e, c, s.salle, { ...j, graine: i + 100 * n })), x0 = rep.suit(s.modele, rep.vue(ims[0], 480), s.coins), x = x0 && rep.suit(s.modele, rep.vue(ims[1], 480), x0.coins), limite = k < 2 ? 0.7 : 2.2; t.n++; // deux images de suite
    if (x) { const l = lit(ims[1], x.coins, s, e); t.juste += l.juste; t.faux += l.faux; }
    const d = x ? ecart(x.coins, c) : 0; t.pire = Math.max(t.pire, d); if (x && d < limite) t.suivi++; else t.dit.push(`${s.nom} ${i} ${x ? `à ${d.toFixed(1)} %` : 'perdu'}`);
    // un grand coup : il peut perdre le tableau, jamais le croire ailleurs. Et en cherchant partout, il le retrouve.
    let c2; do c2 = pousse(s.coins, r, 4); while (!dedans(c2)); u.n++;
    const im = photo(s.nom, e, c2, s.salle, { ...jour(r), graine: i }), y = rep.suit(s.modele, rep.vue(im, 480), s.coins), z = tout(rep.cherche(s.modele, rep.vue(im)));
    if (y && ecart(y.coins, c2) > limite) { u.faux++; u.dit.push(`${s.nom} ${i} cru à ${ecart(y.coins, c2).toFixed(1)} %`); } if (z && ecart(z.coins, c2) < limite) u.revu++; else u.dit.push(`${s.nom} ${i} pas retrouvé`);
  } });
  check('La caméra reçoit un coup : le tableau est suivi', t.suivi === t.n, `${t.suivi}/${t.n}, au pire à ${t.pire.toFixed(2)} % · ${t.dit.join(' · ')}`);
  check('… et ses nombres se lisent aussitôt', !t.faux && t.juste >= 0.95 * 4 * t.n, `${t.juste}/${4 * t.n}, ${t.faux} faux`);
  check('Un très grand coup : jamais cru au mauvais endroit, et retrouvé en cherchant partout', !u.faux && u.revu === u.n, `${u.revu}/${u.n} · ${u.dit.join(' · ')}`);
}
{ // quelqu'un devant : tant qu'on en voit assez, il est toujours là ; sinon on attend
  const t = { n: 0, vu: 0, faux: 0, dit: [] }; let cache = 0;
  SALLES.slice(0, 2).forEach((s, k) => { const [g0, , d1] = s.coins, L = d1[0] - g0[0]; for (let i = 0; i < 6; i++) {
    const r = g.hasard(9000 + k * 100 + i), part = 0.15 + 0.05 * i, im = photo(s.nom, MATCH[i % 5], s.coins, s.salle, { ...jour(r), devant: [[g0[0] + r() * (1 - part) * L, 0.1, part * L, 0.9, [90 * r(), 80 * r(), 90 * r()]]], graine: i }), x = rep.suit(s.modele, rep.vue(im, 480), s.coins); t.n++;
    if (x && ecart(x.coins, s.coins) > 0.7) { t.faux++; t.dit.push(`${s.nom} ${Math.round(part * 100)} % caché, cru à ${ecart(x.coins, s.coins).toFixed(1)} %`); } else if (x) t.vu++; else t.dit.push(`${s.nom} ${Math.round(part * 100)} % caché : attend`);
  }
    const tout2 = photo(s.nom, MATCH[0], s.coins, s.salle, { devant: [[g0[0] - 0.03, 0, L + 0.06, 1, [60, 55, 50]]] }), noir = photo(s.nom, MATCH[0], s.coins, s.salle, { lumiere: 0.02 }); for (const im of [tout2, noir]) { if (!rep.suit(s.modele, rep.vue(im, 480), s.coins) && !tout(rep.cherche(s.modele, rep.vue(im)))) cache++; } });
  check('Quelqu\'un passe devant : jamais cru ailleurs, et toujours vu tant que les deux tiers dépassent', !t.faux && t.vu >= 8, `vu ${t.vu}/${t.n} · ${t.dit.join(' · ')}`);
  check('Tout est caché, ou l\'image est noire : pas trouvé', cache === 4, `${cache}/4`);
}
const ok = results.every(Boolean); console.log(ok ? `\nCOUPS OK (${results.length} vérifications)` : '\nCOUPS KO'); process.exitCode = ok ? 0 : 1;
