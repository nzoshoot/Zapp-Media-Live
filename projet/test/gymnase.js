// Un gymnase en miniature pour les tests : un tableau de marque à LED dessiné chiffre par chiffre, éteints compris,
// puis vu par une caméra (de biais, un peu floue, avec du grain). Rien ici ne vient d'une vraie photo.
const SEG = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', ' ': '' };
const ROUGE = [255, 45, 80], JAUNE = [255, 170, 40], VERT = [70, 255, 60], BLEU = [120, 200, 255], BLANC = [240, 240, 240];
const LARGE = 900, HAUT = 506;
// tirage au hasard toujours identique : une erreur se retrouve à chaque lancement
function hasard(g) { return () => { g = (g + 0x6D2B79F5) | 0; let t = Math.imul(g ^ g >>> 15, 1 | g); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }

// Le vrai tableau des gymnases français : [x, largeur] de chaque case, sur 900 x 506
const CASES = {
  home: { y: 30, h: 112, col: ROUGE, x: [[-10, 70], [104, 70], [218, 70]], un: true }, // les centaines ne savent afficher que 1
  away: { y: 30, h: 112, col: ROUGE, x: [[566, 70], [680, 70], [794, 70]], un: true },
  period: { y: 45, h: 88, col: VERT, x: [[419, 62]] },
  clock: { y: 245, h: 118, col: BLEU, x: [[224, 74], [337, 74], [471, 74], [593, 74]], points: [441, 312, 332] },
  homeFouls: { y: 380, h: 86, col: JAUNE, x: [[50, 56]] }, homeNum: { y: 380, h: 86, col: JAUNE, x: [[162, 54], [252, 54]] },
  awayFouls: { y: 380, h: 86, col: JAUNE, x: [[794, 56]] }, awayNum: { y: 380, h: 86, col: JAUNE, x: [[594, 54], [684, 54]] },
};
// D'autres tableaux : petits chiffres serrés, tout sur une ligne, chiffres étroits au plus serré, chiffres penchés, trois vrais chiffres au score, chiffres calés à gauche
const C = (y, h, col, x, plus = {}) => ({ y, h, col, x, ...plus }), nu = { lettres: false, tempsMorts: [] };
const chronoBas = C(300, 130, ROUGE, [[190, 75], [290, 75], [430, 75], [530, 75]], { points: [397, 340, 390] });
const FORMES = {
  gymnase: { cases: CASES },
  compact: { cases: { home: C(60, 160, ROUGE, [[40, 90], [155, 90]]), period: C(60, 160, ROUGE, [[405, 90]]), away: C(60, 160, ROUGE, [[655, 90], [770, 90]]), clock: chronoBas }, ...nu },
  serre: { cases: { home: C(60, 160, ROUGE, [[120, 90], [235, 90]]), period: C(60, 160, ROUGE, [[421, 90]]), away: C(60, 160, ROUGE, [[607, 90], [722, 90]]), clock: chronoBas }, ...nu },
  ligne: { cases: { home: C(200, 110, JAUNE, [[30, 62], [108, 62]]), clock: C(200, 110, JAUNE, [[262, 62], [340, 62], [456, 62], [534, 62]], { points: [429, 235, 275] }), away: C(200, 110, JAUNE, [[700, 62], [778, 62]]), period: C(380, 90, VERT, [[420, 50]]) }, ...nu },
  etroit: { cases: { home: C(60, 160, JAUNE, [[60, 74], [153, 74]]), period: C(60, 160, VERT, [[413, 74]]), away: C(60, 160, JAUNE, [[673, 74], [766, 74]]), clock: C(300, 130, ROUGE, [[196, 60], [272, 60], [388, 60], [464, 60]], { points: [360, 340, 390] }) }, ...nu },
  penche: { cases: CASES, penche: 0.2 },
  trois: { cases: { ...CASES, home: C(30, 112, ROUGE, [[20, 62], [104, 62], [188, 62]]), away: C(30, 112, ROUGE, [[610, 62], [694, 62], [778, 62]]) } },
  gauche: { cases: { ...CASES, home: C(30, 112, ROUGE, [[20, 62], [104, 62], [188, 62]], { gauche: true }), away: C(30, 112, ROUGE, [[610, 62], [694, 62], [778, 62]], { gauche: true }) } },
};
// Un tableau d'entrée de gamme, le score en bas et les fautes en haut : grosses pastilles, éteintes bien visibles, une corde devant, des chiffres peints
const PALE = [255, 225, 165], AMBRE = [255, 205, 140], VIF = [255, 80, 80]; // de près, une LED éblouit : elle paraît presque blanche
FORMES.basdegamme = { haut: 382, pastilles: true, eteint: 0.31, fond: [47, 43, 36], lettres: false, tempsMorts: [], corde: 105, fleche: '<',
  cases: { homeFouls: C(54, 75, AMBRE, [[125, 40]]), clock: C(54, 75, VIF, [[340, 40], [391, 40], [460, 40], [512, 40]], { points: [445, 62, 98, 120] }), awayFouls: C(53, 75, AMBRE, [[725, 40]]), period: C(200, 73, VIF, [[423, 40]]), home: C(253, 75, PALE, [[96, 40], [157, 40], [219, 40]]), away: C(252, 75, PALE, [[629, 40], [692, 40], [753, 40]]) },
  mots: [['LOCAUX', 55, 166, 49, BLANC], ['VISITEURS', 540, 166, 49, BLANC], ['SPORT', 352, 3, 33, [240, 215, 40]], ['TABLEAU', 385, 341, 27, [240, 215, 40]], ...[[25, 0], [869, 1]].flatMap(([x, q]) => [['1', x, 32, 28, BLANC], ['2', x, 79, 28, BLANC], ['3', x, 127, 28, BLANC], ['S', q ? 814 : 70, 127, 28, BLANC]])] };
const TEINTE = new Map([[ROUGE, 350], [JAUNE, 36], [VERT, 114], [BLEU, 204]]);
const pose = (c, t) => { const s = String(t ?? '').slice(-c.x.length); return c.gauche ? s.padEnd(c.x.length, ' ') : s.padStart(c.x.length, ' '); }; // calé à droite, comme un vrai tableau
const dixiemes = (t) => (t.replace('.', '').padStart(3, ' ') + ' ').slice(0, 4); // dernière minute : les secondes à gauche des points, les dixièmes juste après
// Les cadres que donne l'assistant pour ce tableau : autour des seuls chiffres allumés, avec 12 % de marge
function cadres(forme, textes) {
  const HAUT = forme.haut ?? 506;
  return Object.entries(forme.cases).filter(([n]) => ['home', 'away', 'period', 'clock'].includes(n) && textes[n]).map(([n, c]) => {
    const t = String(textes[n]), s = t.includes('.') ? dixiemes(t) : pose(c, t.replace(':', '')), m = 0.12 * c.h, p = (forme.penche ?? 0.1) * c.h / 2; let x0 = 1e9, x1 = 0;
    c.x.forEach(([x, w], i) => { if (s[i] === ' ') return; x0 = Math.min(x0, s[i] === '1' ? x + w - c.h * 0.1 : x); x1 = Math.max(x1, x + w); });
    x0 = Math.max(0, x0 - m - p); x1 = Math.min(LARGE, x1 + m + p); const y0 = Math.max(0, c.y - m);
    return { id: n, field: n, kind: n === 'clock' ? 'clock' : 'score', x: x0 / LARGE, y: y0 / HAUT, w: (x1 - x0) / LARGE, h: (c.y + c.h + m - y0) / HAUT, color: TEINTE.get(c.col), minBrightness: 150 };
  });
}

// Des lettres en gros carrés, 7 rangées de haut
const LETTRE = Object.fromEntries(Object.entries({ A: ' ### |#   #|#   #|#####|#   #|#   #|#   #', B: '#### |#   #|#   #|#### |#   #|#   #|#### ', C: ' ####|#    |#    |#    |#    |#    | ####', E: '#####|#    |#    |#### |#    |#    |#####', I: '#|#|#|#|#|#|#', L: '#    |#    |#    |#    |#    |#    |#####', O: ' ### |#   #|#   #|#   #|#   #|#   #| ### ', P: '#### |#   #|#   #|#### |#    |#    |#    ', R: '#### |#   #|#   #|#### |#  # |#   #|#   #', S: ' ####|#    |#    | ### |    #|    #|#### ', T: '#####|  #  |  #  |  #  |  #  |  #  |  #  ', U: '#   #|#   #|#   #|#   #|#   #|#   #| ### ', V: '#   #|#   #|#   #|#   #|#   #| # # |  #  ', X: '#   #|#   #| # # |  #  | # # |#   #|#   #', 1: ' #|##| #| #| #| #| #', 2: ' ### |#   #|    #|   # |  #  | #   |#####', 3: ' ### |#   #|    #|  ## |    #|#   #| ### ' }).map(([k, v]) => [k, v.split('|')]));
// Dessine un tableau droit. textes : { home: '66', clock: '10:00', ... } ; un nom absent ou '' = éteint
function tableau(textes, { cases = CASES, eteint = 0.13, penche = 0.1, fond = [22, 26, 34], lettres = true, tempsMorts = [2, 1], cable = 0, usure = 0, graine = 1, haut = HAUT, largeur = LARGE, hauteur = haut, pastilles = false, mots = [], corde = 0, fleche = '', ronds = [] } = {}) {
  const sort = hasard(graine), W = largeur, H = hauteur, d = new Float32Array(W * H * 3), kx = W / LARGE, ky = H / haut;
  for (let i = 0; i < W * H; i++) { d[i * 3] = fond[0]; d[i * 3 + 1] = fond[1]; d[i * 3 + 2] = fond[2]; }
  const led = (cx, cy, r, col, f) => { // un point de lumière, plein au centre
    const X = cx * kx, Y = cy * ky, R = r * ky;
    for (let y = Math.max(0, Math.floor(Y - R - 1)); y <= Math.min(H - 1, Y + R + 1); y++) for (let x = Math.max(0, Math.floor(X - R - 1)); x <= Math.min(W - 1, X + R + 1); x++) {
      const w = Math.min(1, Math.max(0, R + 0.5 - Math.hypot(x - X, y - Y))) * f, i = (y * W + x) * 3; for (let c = 0; c < 3; c++) d[i + c] = Math.max(d[i + c], col[c] * w);
    }
  };
  const pastille = (ch, x, y, w, h, col) => { // tableau d'entrée de gamme : trois grosses pastilles par trait
    const r = 0.055 * h, l = w - 2 * r, allume = SEG[ch], D = { a: [[0.26, 0.05], [0.5, 0.05], [0.74, 0.05]], b: [[1, 0.115], [1, 0.265], [1, 0.41]], c: [[1, 0.59], [1, 0.735], [1, 0.885]], d: [[0.26, 0.95], [0.5, 0.95], [0.74, 0.95]], e: [[0, 0.59], [0, 0.735], [0, 0.885]], f: [[0, 0.115], [0, 0.265], [0, 0.41]], g: [[0.24, 0.5], [0.5, 0.5], [0.76, 0.5]] };
    for (const s in D) for (const [u, v] of D[s]) led(x + r + u * l + penche * h * (0.5 - v), y + v * h, r, col, allume.includes(s) ? 1 - usure * sort() : eteint * (0.6 + 0.8 * sort()));
  };
  const chiffre = (ch, x, y, w, h, col, un) => {
    if (pastilles) return pastille(ch, x, y, w, h, col);
    const e = h / 21, r = e * 0.42, allume = SEG[ch], P = (u, v) => [x + u + penche * (h / 2 - v), y + v];
    const trait = (s, pts) => { if (un && !'bc'.includes(s)) return; const f = allume.includes(s) ? 1 - usure * sort() : eteint; for (const [u, v] of pts) { const [a, b] = P(u, v); led(a, b, r, col, f); } }; // usure : des traits plus faibles que d'autres
    const hor = (v) => { const l = []; for (let u = e * 1.6; u <= w - e * 1.6; u += e) l.push([u, v], [u, v + e]); return l; }, ver = (u, v0, v1) => { const l = []; for (let v = v0; v <= v1; v += e) l.push([u, v], [u + e, v]); return l; };
    const m = h / 2; trait('a', hor(0)); trait('g', hor(m - e / 2)); trait('d', hor(h - e)); trait('f', ver(0, e, m - e)); trait('e', ver(0, m + e, h - e * 1.5)); trait('b', ver(w - e, e, m - e)); trait('c', ver(w - e, m + e, h - e * 1.5));
  };
  for (const [nom, c] of Object.entries(cases)) {
    const t = String(textes[nom] ?? ''), virgule = t.includes('.');
    const s = virgule ? dixiemes(t) : pose(c, t.replace(':', ''));
    c.x.forEach(([x, w], i) => chiffre(s[i], x, c.y, w, c.h, c.col, c.un && i === 0));
    if (c.points && c.points.length > 3) for (const y of c.points.slice(1)) led(c.points[0] + penche * (c.y + c.h / 2 - y), y, 0.07 * c.h, c.col, t.includes(':') || (virgule && y === c.points[3]) ? 1 : eteint);
    else if (c.points) { const [x, y1, y2] = c.points; led(x, y1, 5.5, c.col, t.includes(':') ? 1 : eteint); led(x, y2, 5.5, c.col, t.includes(':') ? 1 : eteint); led(x, c.y + c.h - 6, 5.5, c.col, virgule ? 1 : eteint); }
  }
  if (lettres) { // LOCAUX, VISITEURS, la marque et le logo : du blanc peint et une étiquette orange
    const bloc = (x0, y0, w, h, col) => { for (let y = Math.round(y0 * ky); y < (y0 + h) * ky; y++) for (let x = Math.round(x0 * kx); x < (x0 + w) * kx; x++) { const i = (y * W + x) * 3; for (let c = 0; c < 3; c++) d[i + c] = col[c]; } };
    for (let i = 0; i < 6; i++) { bloc(55 + i * 41, 165, 8, 60, BLANC); bloc(55 + i * 41, i % 2 ? 165 : 217, 30, 8, BLANC); }
    for (let i = 0; i < 9; i++) { bloc(580 + i * 35, 172, 7, 60, BLANC); bloc(580 + i * 35, i % 2 ? 172 : 225, 25, 7, BLANC); }
    for (let i = 0; i < 9; i++) bloc(335 + i * 25, 465, 17, 25, [200, 200, 200]);
    bloc(710, 306, 58, 58, [235, 110, 40]); bloc(720, 316, 38, 14, BLANC);
  }
  for (const [mot, x, y, h, col] of mots) { let X = x; for (const ch of mot) { const e = h / 7, l = LETTRE[ch] || []; l.forEach((rang, j) => [...rang].forEach((c, i) => { if (c === '#') for (let b = Math.floor((y + j * e) * ky); b < (y + (j + 1) * e) * ky; b++) for (let a = Math.floor((X + i * e) * kx); a < (X + (i + 1.25) * e) * kx; a++) if (a >= 0 && b >= 0 && a < W && b < H) for (let q = 0; q < 3; q++) d[(b * W + a) * 3 + q] = col[q]; })); X += ((l[0] || '').length + 1) * e; } }
  for (const [s, x] of fleche ? [['<', 376], ['>', 509]] : []) for (const [u, v] of [[0, 0], [0.5, -0.5], [1, -1], [0.5, 0.5], [1, 1]]) led(x + (s === '<' ? u : -u) * 12, 277 + v * 14, 4, JAUNE, s === fleche ? 1 : eteint);
  // une corde tressée, tendue devant le tableau d'un bord à l'autre
  if (corde) for (let x = 0; x < W; x++) { const y = (0.81 - 0.065 * x / W) * H, f = corde * (0.8 + 0.3 * Math.sin(x / W * 900 * 0.9)); for (let j = Math.floor(y - 1.2 * ky); j <= y + 1.2 * ky; j++) for (let q = 0; q < 3; q++) { const i = (j * W + x) * 3 + q; d[i] = Math.max(d[i], f * [1, 0.93, 0.87][q]); } }
  // un câble qui pend devant le tableau et frôle les dizaines de secondes, plus ou moins clair
  if (cable) for (let y = 0; y < H; y++) { const x = (556 - 40 * y / H) * kx; for (let u = Math.round(x - 2 * kx); u <= x + 2 * kx; u++) { const i = (y * W + u) * 3; [0.56, 0.87, 1].forEach((k, c) => { d[i + c] = Math.max(d[i + c], cable * k); }); } }
  tempsMorts.forEach((n, k) => { for (let i = 0; i < 3; i++) led(k ? 814 : 82, 271 + i * 27, 7, VERT, i < n ? 1 : eteint); });
  for (const [x, y, r, col, allume] of ronds) led(x, y, r, col, allume ? 1 : eteint); // d'autres voyants : x, y, rayon, couleur, allumé ou non
  const data = new Uint8ClampedArray(W * H * 4); for (let i = 0; i < W * H; i++) { data[i * 4] = d[i * 3]; data[i * 4 + 1] = d[i * 3 + 1]; data[i * 4 + 2] = d[i * 3 + 2]; data[i * 4 + 3] = 255; }
  return { w: W, h: H, data };
}

// Ce que voit la caméra : le tableau de biais dans l'image, du flou, du grain. coins : là où il se trouve, de 0 à 1
const COINS = [[0.14, 0.13], [0.77, 0.21], [0.8, 0.84], [0.135, 0.78]];
// la mise en perspective qui envoie 4 points sur 4 autres
function perspective(de, vers) {
  const A = []; de.forEach(([x, y], i) => { const [u, v] = vers[i]; A.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u], [0, 0, 0, x, y, 1, -v * x, -v * y, v]); });
  for (let c = 0; c < 8; c++) { let p = c; for (let r = c + 1; r < 8; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r; [A[c], A[p]] = [A[p], A[c]]; for (let r = 0; r < 8; r++) if (r !== c) { const f = A[r][c] / A[c][c]; for (let k = c; k < 9; k++) A[r][k] -= f * A[c][k]; } }
  return [...A.map((l, i) => l[8] / l[i]), 1];
}
// mur : celui de la salle (voir « mur »), sinon un mur uni ; parallaxe : il est un peu derrière le tableau ; voile : de la lumière sur toute l'image ; devant : ce qui cache la vue, [x, y, largeur, hauteur, couleur] de 0 à 1
function camera(tab, { w = 1280, h = 720, coins = COINS, flou = 1, grain = 10, graine = 7, lumiere = 1.5, bave = 0, mur, parallaxe = [0, 0], voile = 0, devant = [], capteur = false, net = 0 } = {}) {
  const r = hasard(graine), out = new Uint8ClampedArray(w * h * 4), px = coins.map(([x, y]) => [x * w, y * h]);
  const m = perspective(px, [[0, 0], [tab.w, 0], [tab.w, tab.h], [0, tab.h]]);
  const buf = new Float32Array(w * h * 3), s = tab.data;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const z = m[6] * x + m[7] * y + m[8], u = (m[0] * x + m[1] * y + m[2]) / z, v = (m[3] * x + m[4] * y + m[5]) / z, i = (y * w + x) * 3;
    if (u < 0 || v < 0 || u >= tab.w - 1 || v >= tab.h - 1) { // le mur du gymnase
      if (!mur) { buf[i] = 120; buf[i + 1] = 98; buf[i + 2] = 78; continue; }
      const X = Math.max(0, Math.min(MUR.w - 1, (u / tab.w + MUR.x + parallaxe[0]) / (1 + 2 * MUR.x) * MUR.w | 0)), Y = Math.max(0, Math.min(MUR.h - 1, (v / tab.h + MUR.y + parallaxe[1]) / (1 + 2 * MUR.y) * MUR.h | 0)), k = (Y * MUR.w + X) * 3; for (let c = 0; c < 3; c++) buf[i + c] = mur[k + c]; continue;
    }
    const x0 = u | 0, y0 = v | 0, fx = u - x0, fy = v - y0, p = (y0 * tab.w + x0) * 4, q = p + tab.w * 4;
    for (let c = 0; c < 3; c++) buf[i + c] = (s[p + c] * (1 - fx) + s[p + 4 + c] * fx) * (1 - fy) + (s[q + c] * (1 - fx) + s[q + 4 + c] * fx) * fy;
  }
  for (const [x0, y0, l, t, col] of devant) for (let y = Math.max(0, Math.round(y0 * h)); y < Math.min(h, (y0 + t) * h); y++) for (let x = Math.max(0, Math.round(x0 * w)); x < Math.min(w, (x0 + l) * w); x++) for (let c = 0; c < 3; c++) buf[(y * w + x) * 3 + c] = col[c];
  let a = buf; for (let k = 0; k < flou; k++) { const b = new Float32Array(a); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = (y * w + x) * 3; for (let c = 0; c < 3; c++) { const j = i + c; b[j] = (a[j] * 4 + (a[j - 3] + a[j + 3] + a[j - w * 3] + a[j + w * 3]) * 2 + a[j - 3 - w * 3] + a[j + 3 - w * 3] + a[j - 3 + w * 3] + a[j + 3 + w * 3]) / 16; } } a = b; }
  if (bave) a = etale(a, w, h, bave);
  if (capteur) a = mosaique(a.map((v) => Math.min(255, v * lumiere + voile)), w, h, net, () => (r() - 0.5) * grain);
  for (let i = 0; i < w * h; i++) { const n = capteur ? 0 : (r() - 0.5) * grain; for (let c = 0; c < 3; c++) out[i * 4 + c] = capteur ? a[i * 3 + c] : a[i * 3 + c] * lumiere + voile + n; out[i * 4 + 3] = 255; } // les LED éblouissent un peu : leur centre sature
  return { w, h, data: out };
}
// Un petit capteur : chaque point ne voit qu'une couleur sur trois, les deux autres sont devinées chez ses voisins. De petites LED y prennent toutes les couleurs. Puis l'image est rendue plus nette, et sa couleur gardée par carrés de 2 x 2, comme dans une vidéo
function mosaique(a, w, h, net, bruit) {
  const m = new Float32Array(w * h), b = new Float32Array(w * h * 3), qui = (x, y) => (y & 1 ? (x & 1 ? 2 : 1) : x & 1 ? 1 : 0);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) m[y * w + x] = a[(y * w + x) * 3 + qui(x, y)] + bruit();
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const s = [0, 0, 0], n = [0, 0, 0]; for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const X = x + i, Y = y + j; if (X < 0 || Y < 0 || X >= w || Y >= h) continue; const c = qui(X, Y), p = c === qui(x, y) ? (i || j ? 0 : 1) : 1; s[c] += p * m[Y * w + X]; n[c] += p; } for (let c = 0; c < 3; c++) b[(y * w + x) * 3 + c] = s[c] / n[c]; }
  if (net) { const c = new Float32Array(b); for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let q = 0; q < 3; q++) { const i = (y * w + x) * 3 + q; b[i] = Math.max(0, Math.min(255, c[i] + net * (c[i] - (c[i - 3] + c[i + 3] + c[i - 3 * w] + c[i + 3 * w]) / 4))); } }
  for (let y = 0; y < h - 1; y += 2) for (let x = 0; x < w - 1; x += 2) { const p = [0, 3, 3 * w, 3 * w + 3].map((o) => (y * w + x) * 3 + o), Y = p.map((i) => 0.3 * b[i] + 0.59 * b[i + 1] + 0.11 * b[i + 2]); for (let q = 0; q < 3; q++) { const t = p.reduce((s, i, k) => s + b[i + q] - Y[k], 0) / 4; p.forEach((i, k) => { b[i + q] = Y[k] + t; }); } }
  return b;
}
// Dans une salle sombre, les LED bavent : une part de leur lumière s'étale autour, avant que l'image sature
function etale(a, w, h, part) {
  const R = Math.round(0.0125 * h), T = 2 * R + 1; let l = a;
  for (let k = 0; k < 2; k++) for (const [n, m, pas, saut] of [[h, w, 3, w * 3], [w, h, w * 3, 3]]) {
    const b = new Float32Array(l.length); for (let j = 0; j < n; j++) for (let c = 0; c < 3; c++) { const o = j * saut + c; let s = 0; for (let i = -R; i < m; i++) { if (i + R < m) s += l[o + (i + R) * pas]; if (i - R > 0) s -= l[o + (i - R - 1) * pas]; if (i >= 0) b[o + i * pas] = s / T; } } l = b;
  }
  return a.map((v, i) => v + part * l[i]);
}
// Le mur derrière le tableau : briques, portes, panneaux, publicités. Il dépasse de 80 % sur les côtés, de 90 % en haut et en bas
const MUR = { w: 1200, h: 750, x: 0.8, y: 0.9 };
function mur(graine) {
  const r = hasard(graine * 101 + 7), { w: W, h: H } = MUR, d = new Float32Array(W * H * 3), base = [63 + r() * 63, 56 + r() * 56, 49 + r() * 56];
  const bloc = (x0, y0, w, h, col) => { for (let y = Math.max(0, y0 | 0); y < Math.min(H, y0 + h); y++) for (let x = Math.max(0, x0 | 0); x < Math.min(W, x0 + w); x++) for (let c = 0; c < 3; c++) d[(y * W + x) * 3 + c] = col[c]; };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const o = 1 + 0.15 * Math.sin(x / 311 + graine) + 0.1 * Math.sin(y / 173); for (let c = 0; c < 3; c++) d[(y * W + x) * 3 + c] = base[c] * o; }
  if (r() < 0.6) { const bw = 36 + r() * 40, bh = 16 + r() * 16, joint = base.map((v) => v * 0.8); for (let y = 0; y < H; y += bh) { bloc(0, y, W, 1.5, joint); for (let x = (Math.round(y / bh) % 2) * bw / 2; x < W; x += bw) bloc(x, y, 1.5, bh, joint); } }
  for (let k = 5 + r() * 6; k > 0; k--) { const w = 40 + r() * 260, h = 25 + r() * 160, x = r() * W, y = r() * H, col = [r() * 178, r() * 178, r() * 178]; bloc(x, y, w, h, col); if (r() < 0.6) for (let i = 0; i < 6; i++) bloc(x + w * (0.1 + i * 0.13), y + h * 0.3, w * 0.07, h * (0.2 + r() * 0.3), col.map((v) => 178 - v)); }
  return d;
}
// Une caméra posée quelque part dans la salle : où tombent les 4 coins du tableau dans son image (de 0 à 1) ?
// angle : de côté, en degrés ; haut : en contre-plongée ; large : largeur du tableau, en part de l'image ; cx, cy : son centre ; roulis : caméra pas tout à fait droite ; format : largeur/hauteur de l'image
function place({ angle = 0, haut = 8, large = 0.5, cx = 0.5, cy = 0.45, roulis = 0, format = 16 / 9, plat = HAUT / LARGE } = {}) {
  const [a, b, q] = [angle, haut, roulis].map((v) => v * Math.PI / 180), dy = 0.5 * plat, d = (p, k) => Math.hypot(p[0] - k[0], p[1] - k[1]);
  const P = [[-0.5, -dy], [0.5, -dy], [0.5, dy], [-0.5, dy]].map(([x, y]) => { const X = x * Math.cos(a), Z = x * Math.sin(a), z = 3 + y * Math.sin(b) + Z * Math.cos(b); return [X / z, (y * Math.cos(b) - Z * Math.sin(b)) / z]; });
  const k = large / ((d(P[0], P[1]) + d(P[3], P[2])) / 2), mx = P.reduce((s, p) => s + p[0], 0) / 4, my = P.reduce((s, p) => s + p[1], 0) / 4;
  return P.map(([x, y]) => { const X = (x - mx) * k, Y = (y - my) * k; return [cx + X * Math.cos(q) - Y * Math.sin(q), cy + (X * Math.sin(q) + Y * Math.cos(q)) * format]; });
}
// Le tableau d'entrée de gamme vu de loin et de biais par une petite caméra. large : sa largeur dans l'image, en points
// → { coins : posés à la main, à peu près, image(textes, plus) : ce que voit la caméra, chaque fois un peu différent, k : son numéro }
function petiteCamera(large, graine, { textes = {}, dur = 0, forme } = {}) { // forme : les nombres d'un autre tableau, rangés autrement, avec les mêmes défauts
  const r = hasard(large * 131 + graine * 7717), a = (x, y) => x + r() * (y - x), w = Math.round(large * 1.35), h = Math.round(large * 0.9), vrais = place({ angle: a(-25, 25), haut: a(4, 18), large: large / w, cx: 0.5, cy: 0.5, roulis: a(-8, 8), plat: (forme ? forme.haut || HAUT : 382) / 900, format: w / h });
  const cam = { w, h, capteur: true, net: a(0.5, 1.8), flou: r() * 1.4 | 0, grain: a(8, 26), lumiere: a(1.3, 1.8), bave: a(0, 0.5) }, tab = { ...FORMES.basdegamme, ...(forme && { haut: HAUT, mots: [], ...forme }), graine, eteint: a(0.22, 0.34 + 0.1 * dur), corde: a(105, 130 + 60 * dur), ...textes }, coup = (k) => vrais.map(([x, y]) => [x + (r() - 0.5) * k, y + (r() - 0.5) * k * w / h]);
  const image = (e, { k = 1, jour = 0, ...plus } = {}) => camera(tableau(e, tab), { ...cam, coins: coup(0.004), graine: k * 31 + graine, lumiere: cam.lumiere * (jour || 1), ...plus });
  return { coins: coup(0.004), vrais, image };
}
const { basdegamme, ...BEAUX } = FORMES; // les tableaux nets, qui se lisent par la couleur
module.exports = { petiteCamera, mur, place, tableau, camera, hasard, cadres, FORMES, BEAUX, CASES, COINS, LARGE, HAUT, ROUGE, JAUNE, VERT, BLEU, BLANC, SEG };
