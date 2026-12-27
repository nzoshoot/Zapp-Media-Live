'use strict';
// Ce que montre et ce que fait chaque touche, d'après l'état envoyé par Zapp Media Live.
// Les 32 touches forment une page ; la rangée du bas ne bouge jamais : les onglets, ANNULER et RETOUR AU JEU.
const { equipe, proches, largeur, capitales, icone, JAUNE, BLEU, VERT, NUIT, ROUGE } = require('./touches'), LOGO = require('./logo');

const COLS = 8, LIGNES = 4;
const ECRANS = [['AVANT-MATCH', 'avant'], ['TEMPS MORT', 'tempsmort'], ['MI-TEMPS', 'mitemps'], ['PAUSE', 'pause'], ['PROLONGATION', 'prolong'], ['FIN DU MATCH', 'fin']];
const POINTS = { basket: [1, 2, 3], rugby: [2, 3, 5] };
const SPORT = { basket: 'basket', foot: 'foot', futsal: 'foot', hand: 'hand', rugby: 'rugby', volley: 'volley', hockey: 'hockey', waterpolo: 'waterpolo', hockeygazon: 'gazon' };
const INTERNE = /^(ZAPP LIVE · |TABLO )/; // scènes fabriquées par l'appli
// les couleurs d'équipe : l'appli envoie sa liste ; celle-ci sert avec une appli plus ancienne
const TEINTES = [['Blanc', '#FFFFFF'], ['Gris', '#9AA3B2'], ['Noir', '#16181D'], ['Rouge', '#E0182D'], ['Bordeaux', '#7D1128'], ['Orange', '#FF7A1A'], ['Jaune', '#FFD43B'], ['Vert', '#1FA54A'], ['Sapin', '#0B5D3B'], ['Turquoise', '#14B8B0'], ['Ciel', '#6EC1FF'], ['Bleu', '#2E7BFF'], ['Marine', '#12265C'], ['Violet', '#6B2FB8'], ['Rose', '#FF6FAE']];
const TENIR = 700, TENIR_LONG = 1500; // appuis longs : ce qui ne doit pas partir par erreur
const PARTI = 'C’EST PARTI'; // un travail qui prend quelques secondes
const SANS_OBS = 'OBS est fermé. Ouvre OBS sur le PC', OCCUPE = 'Une lecture passe déjà à l’antenne';

// ---------- Temps ----------
const mmss = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
function secondes(S, t) {
  const c = S.match.clock, sp = S.sports[S.match.sport]; if (!c.running) return c.seconds;
  const dt = Math.max(0, t - c.at) / 1000; return sp.direction === 'down' ? Math.max(0, c.seconds - dt) : c.seconds + dt;
}
const dixiemes = (S, t) => S.sports[S.match.sport].direction === 'down' && S.match.clock.format !== 'mmss' && secondes(S, t) < 60;
function chrono(S, t) { // la même écriture que la barre à l'antenne
  const down = S.sports[S.match.sport].direction === 'down', s = secondes(S, t);
  return dixiemes(S, t) ? (Math.floor(s * 10) / 10).toFixed(1) : mmss(down ? Math.ceil(s - 0.0001) : Math.floor(s));
}
function finie(S, t) { // le temps de la période est écoulé
  const m = S.match, sp = S.sports[m.sport], s = secondes(S, t); if (sp.direction === 'none') return false;
  if (sp.direction === 'down') return s <= 0;
  const plus = Math.max(0, m.period - sp.periods); return s >= sp.length * Math.min(m.period, sp.periods) + plus * (sp.overtimeLength || sp.length);
}
function court(S, n) { // la même écriture que la barre à l'antenne : QT2, 1re MT, SET 3, PROL.
  const s = S.sports[S.match.sport]; if (n === S.match.period && S.periodText) return S.periodText;
  if (s.label === 'SET') return `SET ${n}`; if (s.label === 'MT' && n <= s.periods) return n === 1 ? '1re MT' : `${n}e MT`;
  return n > s.periods ? (n - s.periods > 1 ? `${s.overtime.replace(/\.$/, '')} ${n - s.periods}` : s.overtime) : s.label + n;
}
const nomDe = (e) => (e && (e.short || e.name)) || '';
const nomSport = (s) => ((s || {}).name || '').split(' / ')[0];

// ---------- Tout ce que les touches savent faire ----------
// S : état de l'appli · v : page affichée { page, rang, choix, neuf, forts } · x : { t, img(adresse, direct), bandeau, pub }
function monde(S, v, x) {
  const t = x.t, m = S.match, o = m.overlay, pb = S.playback || {}, d = S.direct || {}, obs = S.obs || {}, sp = S.sports[m.sport], z = m.pause;
  const plein = o.mode === 'full', lit = !!pb.kind, cams = S.config.cameras || [];
  const reprise = plein && o.label === 'MI-TEMPS' && z && z.until && z.until - t > -600000 ? Math.max(0, Math.ceil((z.until - t) / 1000)) : null;
  const partenaires = (S.sponsors || []).filter((s) => s.active !== false).sort((a, b) => (b.main ? 1 : 0) - (a.main ? 1 : 0)), pubs = S.ads || [];
  const suivant = (l, dernier) => l[(l.findIndex((e) => e.id === dernier) + 1) % (l.length || 1)];
  const dansObs = obs.connected ? null : SANS_OBS;

  const cam = (i) => {
    const c = cams[i] || {}, ok = obs.connected && !!c.scene;
    return { cam: i + 1, titre: c.name || ['Plan large', nomDe(m.home), nomDe(m.away)][i], image: ok ? x.img('/api/vue/' + i, true) : null, antenne: ok && !lit && obs.current === c.scene,
      eteint: !ok, pourquoi: dansObs || 'Choisis d’abord cette caméra dans l’appli', appui: (a) => a.cmd('scene', { name: c.scene }) };
  };
  const ecran = (nom, ic) => {
    const la = plein && o.label === nom, k = { fond: 'blanc', icone: ic, titre: nom, antenne: la, appui: (a) => a.cmd('overlay', la ? { mode: 'bar' } : { mode: 'full', label: nom }) };
    return la && nom === 'MI-TEMPS' && reprise !== null ? { ...k, gros: mmss(reprise), tailles: [62, 58, 54], sous: nom } : k;
  };
  const stop = () => {
    const joue = pb.phase === 'play' && pb.endsAt, n = joue ? Math.max(0, Math.ceil((pb.endsAt - t) / 1000)) : 0, de = pb.playAt || pb.startedAt;
    return { fond: 'rouge', appui: (a) => a.cmd('playbackStop'), ...(joue ? { gros: n < 60 ? String(n) : mmss(n), tailles: [68, 60, 55], sous: 'STOP', plaque: '#FFFFFF', plaqueC: '#E32B40', jauge: (pb.endsAt - t) / Math.max(1, pb.endsAt - de) } : { icone: 'stop', titre: 'STOP' }) };
  };
  const relecture = (slow) => {
    if (lit && pb.kind === 'replay' && !pb.best && !!pb.slow === slow) return stop();
    const pret = (pb.replayBuffer || {}).active;
    return { fond: 'jaune', icone: slow ? 'ralenti' : 'replay', titre: slow ? 'RALENTI' : 'REPLAY', eteint: lit || !obs.connected || !pret, pourquoi: dansObs || (lit ? OCCUPE : 'Les replays sont éteints. Regarde l’état dans l’appli'), appui: (a) => a.cmd('replay', { slow }) };
  };
  const clip = () => ({ fond: 'jaune', icone: 'clip', titre: 'CLIP', eteint: lit || !obs.connected, pourquoi: dansObs || OCCUPE, appui: (a) => { a.cmd('clip'); a.fait(PARTI); } });
  const embleme = (e) => { const l = e.logo && x.img(e.logo); return l ? { logo: l, rond: true, logoSombre: l.clair } : { icone: 'equipe' }; };
  const logo = (c) => { // au basket et au futsal, le logo compte les fautes de l'équipe : un appui, une de plus ; un appui long, une de moins
    const k = { fond: equipe(m[c].color), ...embleme(m[c]), titre: nomDe(m[c]) }, f = S.fouls; if (!f) return k;
    return { ...k, fautes: f[c], limite: f[c] >= f.max, appui: (a) => a.cmd('foul', { side: c, delta: 1 }), tenir: TENIR, tenu: (a) => { if (!f[c]) return a.dire('Aucune faute à enlever'); a.cmd('foul', { side: c, delta: -1 }); a.fait('−1 FAUTE'); } };
  };
  const score = (c) => ({ fond: equipe(m[c].color), score: m[c].score });
  const points = (c, n) => ({ fond: equipe(m[c].color), gros: n > 0 ? '+' + n : '−1', eteint: n < 0 && !m[c].score, pourquoi: 'Le score est déjà à zéro', appui: (a) => a.cmd('score', { side: c, delta: n }) });
  const temps = () => {
    if (sp.direction === 'none') return null; const run = m.clock.running;
    return { fond: run ? 'nuit' : 'vert', gros: chrono(S, t), grosC: run ? VERT : undefined, tailles: [68, 62, 56, 50], sous: run ? 'ARRÊTER' : 'LANCER', plaque: run ? '#FFFFFF' : NUIT, plaqueC: run ? NUIT : '#FFFFFF', appui: (a) => a.cmd(run ? 'clockStop' : 'clockStart') };
  };
  const suivante = () => {
    const passe = (a) => { a.cmd('nextPeriod', { to: m.period + 1 }); a.fait(); };
    if (!m.clock.running && finie(S, t)) {
      if (m.period >= sp.periods && m.home.score !== m.away.score) return { ...ecran('FIN DU MATCH', 'fin'), fond: 'jaune' };
      return { fond: 'jaune', haut: 'PASSER À', gros: court(S, m.period + 1), tailles: [68, 60, 55, 48, 42], appui: passe };
    }
    return { fond: 'nuit', gros: court(S, m.period), grosC: JAUNE, tailles: [68, 60, 55, 48, 42], sous: 'SUIVANT ›', tenir: TENIR, tenu: passe };
  };
  const bandeau = (s) => {
    const b = m.banner || {}, la = b.sponsorId === s.id && b.until > t, l = s.logo && x.img(s.logo), dit = la ? 'À L’ANTENNE' : 'BANDEAU';
    return { fond: la ? 'rouge' : l && l.clair ? 'nuit' : 'blanc', ...(l ? { logo: l, plaqueLogo: la, logoSombre: l.clair, titre: dit, uneLigne: true } : { nom: s.name, sous: dit }), jauge: la ? (b.until - t) / 10000 : undefined, appui: (a) => a.cmd('banner', la ? { sponsorId: '' } : { sponsorId: s.id, seconds: 10 }) };
  };
  const pub = (p) => (lit && pb.kind === 'ad' && pb.label === p.name ? stop() : { fond: 'nuit', image: p.thumb ? x.img(p.thumb) : null, icone: 'pub', titre: p.name || 'PUB', eteint: lit || !obs.connected, pourquoi: dansObs || OCCUPE, appui: (a) => a.cmd('adPlay', { id: p.id }) });
  const bandeauSuivant = () => {
    const b = m.banner || {}, s = partenaires.find((e) => e.id === b.sponsorId && b.until > t) || suivant(partenaires, x.bandeau);
    return s ? bandeau(s) : { fond: 'vide', icone: 'pub', titre: 'PAS DE PARTENAIRE', pourquoi: 'Ajoute tes partenaires dans l’appli, page Pubs', eteint: true };
  };
  const pubSuivante = () => { if (lit && pb.kind === 'ad') return stop(); const p = suivant(pubs, x.pub); return p ? pub(p) : { fond: 'vide', icone: 'ecran', titre: 'PAS DE PUB', pourquoi: 'Ajoute tes spots dans l’appli, page Pubs', eteint: true }; };
  const prise = (quoi) => {
    const flux = quoi === 'stream', on = d[quoi], ic = flux ? 'direct' : 'enreg';
    if (d.busy) return { fond: 'nuit', icone: ic, titre: 'UN INSTANT…' };
    if (on) return { fond: 'rouge', icone: 'stop', titre: flux ? 'ARRÊTER LE DIRECT' : 'ARRÊTER L’ENREG.', tenir: TENIR_LONG, tenu: (a) => { a.cmd('liveStop', { what: quoi }); } };
    return { fond: 'nuit', icone: ic, iconeC: ROUGE, titre: flux ? 'LANCER LE DIRECT' : 'ENREGISTRER', eteint: !obs.connected, pourquoi: SANS_OBS, tenir: flux ? TENIR_LONG : TENIR, tenu: (a) => { a.cmd('liveStart', flux ? { record: false } : { stream: false, record: true }); } };
  };
  const annuler = () => ({ fond: 'nuit', icone: 'annuler', titre: 'ANNULER', eteint: !S.canUndo, pourquoi: 'Rien à annuler', appui: (a) => { a.cmd('undo'); a.fait(); } });
  const couvert = lit || o.mode !== 'bar' || !!S.interview;
  const retour = () => ({ fond: couvert ? 'vert' : 'menu', icone: 'jeu', titre: 'RETOUR AU JEU', appui: (a) => {
    if (lit) a.cmd('playbackStop'); if (S.interview) a.cmd('interviewHide'); if (o.mode !== 'bar') a.cmd('overlay', { mode: 'bar' }); a.aller('direct');
  } });
  const visible = () => (o.mode === 'hidden' ? { fond: 'jaune', icone: 'cache', titre: 'SCORE MASQUÉ', appui: (a) => a.cmd('overlay', { mode: 'bar' }) }
    : { fond: 'blanc', icone: 'oeil', titre: 'SCORE AFFICHÉ', eteint: plein, pourquoi: 'Un écran est à l’antenne : le score est déjà dessus', appui: (a) => a.cmd('overlay', { mode: 'hidden' }) });

  // ---------- Les pages ----------
  const g = new Array(COLS * LIGNES).fill(null), pose = (l, c, k) => { if (k) g[l * COLS + c] = k; };
  const vide = (l, c, titre, ic) => pose(l, c, { fond: 'vide', icone: ic, titre });
  const liste = (l, de, a) => { // remplit une zone, avec une touche « suite » si tout ne tient pas
    const n = a - de, pages = l.length <= n ? 1 : Math.ceil(l.length / (n - 1)), r = pages > 1 ? v.rang % pages : 0, par = pages > 1 ? n - 1 : n;
    l.slice(r * par, r * par + par).forEach((k, i) => { g[de + i] = k; });
    if (pages > 1) g[a - 1] = { fond: 'nuit', icone: 'suite', titre: `${r + 1} SUR ${pages}`, appui: (y) => y.aller(v.page, r + 1) };
  };
  const etape = (titre) => {
    const E = ['SPORT', 'DOMICILE', 'EXTÉRIEUR', 'C’EST PRÊT'], n = E.indexOf(titre);
    E.forEach((e, i) => pose(0, i + 2, { fond: i === n ? 'bleu' : 'vide', gros: String(i + 1), sous: e, tailles: [60] }));
    pose(0, 0, { fond: 'nuit', icone: 'avantp', titre: 'RETOUR', appui: (a) => a.aller(n ? ['sport', 'domicile', 'exterieur'][n - 1] : 'match') });
  };
  const equipeDe = (id) => (S.teams || []).find((e) => e.id === id) || { name: '?' }, carte = (e) => ({ fond: equipe(e.color), ...embleme(e), titre: nomDe(e) });
  const choixEquipe = (cote, apres) => {
    const l = (S.teams || []).filter((e) => cote === 'home' || e.id !== v.neuf.home);
    liste(l.map((e) => ({ ...carte(e), appui: (a) => { a.neuf({ [cote]: e.id }); a.aller(apres); } })), 8, 24);
    if (!l.length) vide(1, 3, 'ÉQUIPES À AJOUTER DANS L’APPLI', 'equipe');
  };
  const PAGES = {
    direct() {
      [0, 1, 2].forEach((i) => pose(0, i, cam(i)));
      pose(0, 3, ecran(...ECRANS[1])); pose(0, 4, ecran(...ECRANS[2]));
      pose(0, 5, lit && (pb.kind !== 'replay' || pb.best) ? stop() : relecture(false)); pose(0, 6, relecture(true)); pose(0, 7, clip());
      const pts = POINTS[m.sport] || [1];
      [['home', 0], ['away', 5]].forEach(([c, x0]) => { pose(1, x0, logo(c)); pose(1, x0 + 1, score(c)); pose(1, x0 + 2, points(c, -1)); pts.forEach((n, i) => pose(2, x0 + (pts.length > 1 ? i : 1), points(c, n))); });
      pose(1, 3, temps() || { fond: 'nuit', icone: 'inverser', titre: 'INVERSER LES ÉQUIPES', appui: (a) => a.cmd('swapTeams') }); pose(1, 4, suivante());
      pose(2, 3, bandeauSuivant()); pose(2, 4, pubSuivante());
    },
    ecrans() {
      ECRANS.forEach((e, i) => pose(0, i, ecran(...e)));
      if (plein && !ECRANS.some((e) => e[0] === o.label)) pose(0, 6, ecran(o.label, 'ecran')); // un texte écrit dans l'appli
      pose(0, 7, visible());
      const min = reprise !== null ? Math.round((z.until - z.at) / 60000) : 0, mt = plein && o.label === 'MI-TEMPS', pourquoi = 'Affiche d’abord MI-TEMPS';
      [3, 5, 8, 10, 12, 15, 20].forEach((n, i) => pose(1, i, min === n ? { fond: 'vert', haut: 'REPRISE', gros: mmss(reprise), tailles: [64, 58, 52], appui: (a) => a.cmd('pauseSet', { minutes: n }) }
        : { fond: 'nuit', haut: 'REPRISE', gros: String(n), sous: 'MIN', eteint: !mt, pourquoi, appui: (a) => a.cmd('pauseSet', { minutes: n }) }));
      pose(1, 7, { fond: 'nuit', icone: 'cache', titre: 'SANS REPRISE', eteint: !mt || reprise === null, pourquoi: mt ? 'La reprise n’est pas affichée' : pourquoi, appui: (a) => a.cmd('pauseSet', { minutes: 0 }) });
      const n = (S.best || {}).n || 0, k = pb.best, peut = plein && !['AVANT-MATCH', 'TEMPS MORT'].includes(o.label);
      pose(2, 0, k ? stop() : { fond: 'jaune', icone: 'replay', titre: n ? `REVOIR ${n} ACTION${n > 1 ? 'S' : ''}` : 'REVOIR LES ACTIONS', eteint: !n || !peut || lit, pourquoi: !n ? 'Rien à revoir : fais des replays ou des clips pendant le jeu' : lit ? OCCUPE : pourquoi, appui: (a) => a.cmd('bestPlay') });
      pose(2, 1, { fond: 'jaune', icone: 'suite', titre: k && k.i + 1 < k.n ? `ACTION ${k.i + 2} SUR ${k.n}` : 'ACTION SUIVANTE', eteint: !k || pb.phase !== 'play' || k.i + 1 >= k.n || !!pb.cutAt, pourquoi: k ? 'C’est la dernière action' : 'Lance d’abord REVOIR LES ACTIONS', appui: (a) => a.cmd('bestNext', { i: k.i }) });
    },
    interview() {
      const l = S.people || [], live = S.interview;
      liste(l.map((p) => { const la = !!live && live.id === p.id; return { fond: 'bleu', nom: p.name, sous: la ? 'À L’ANTENNE' : p.role, antenne: la, appui: (a) => (la ? a.cmd('interviewHide') : a.cmd('interviewShow', { id: p.id, name: p.name, role: p.role })) }; }), 0, 23);
      if (!l.length) vide(1, 3, 'NOMS À ÉCRIRE DANS L’APPLI', 'micro');
      pose(2, 7, { fond: live ? 'rouge' : 'nuit', icone: 'fermer', titre: 'ENLEVER LE NOM', eteint: !live, pourquoi: 'Aucun nom à l’antenne', appui: (a) => a.cmd('interviewHide') });
    },
    pubs() {
      const A = pubs.map(pub), B = partenaires.map(bandeau);
      if (A.length <= 8 && B.length <= 16) { const de = A.length ? 8 : 0; A.forEach((k, i) => { g[i] = k; }); B.forEach((k, i) => { g[de + i] = k; }); } else liste([...A, ...B], 0, 24);
      if (!A.length && !B.length) vide(1, 3, 'PUBS À AJOUTER DANS L’APPLI', 'pub');
    },
    clips() { // comme dans l'appli : MES CLIPS d'un côté, les MOMENTS FORTS gardés tout seuls de l'autre
      const tous = S.clips || [], forts = tous.filter((c) => c.auto), l = v.forts ? forts : tous.filter((c) => !c.auto), ids = l.filter((c) => v.choix.has(c.id)).map((c) => c.id), n = ids.length;
      const envoie = (nom, mot) => (a) => { a.cmd(nom, { ids }); a.decocher(); a.fait(mot); }, choisis = 'Choisis d’abord des clips juste en dessous';
      pose(0, 0, { fond: 'jaune', icone: 'film', titre: 'RÉSUMÉ DU MATCH', appui: (a) => { a.cmd('recap'); a.fait(PARTI); } });
      pose(0, 1, { fond: 'jaune', icone: 'trophee', titre: 'SCORE FINAL', appui: (a) => { a.cmd('finalCard'); a.fait(PARTI); } });
      pose(0, 2, { fond: 'nuit', icone: 'clip', titre: 'MONTAGE', pastille: n > 1 ? n : 0, eteint: n < 2, pourquoi: 'Choisis au moins 2 clips juste en dessous', appui: envoie('clipMontage', PARTI) });
      pose(0, 3, { fond: 'nuit', icone: 'poubelle', titre: 'SUPPRIMER', pastille: n, eteint: !n, pourquoi: choisis, tenir: TENIR_LONG, tenu: envoie('clipDelete') });
      pose(0, 4, { fond: 'nuit', icone: 'fermer', titre: 'DÉCOCHER', eteint: !n, pourquoi: 'Aucun clip choisi', appui: (a) => a.decocher() });
      if (v.forts) pose(0, 5, { fond: 'nuit', icone: 'garder', titre: 'GARDER', pastille: n, eteint: !n, pourquoi: choisis, appui: envoie('clipKeep') });
      pose(0, 6, { fond: 'nuit', icone: 'dossier', titre: 'DOSSIER', appui: (a) => { a.poster('/api/clips/open'); a.fait(x.loin ? 'OUVERT SUR LE PC' : undefined); } });
      pose(0, 7, v.forts ? { fond: 'bleu', icone: 'clips', titre: 'MES CLIPS', appui: (a) => a.forts(false) } : { fond: 'bleu', icone: 'eclair', titre: 'MOMENTS FORTS', pastille: forts.length, appui: (a) => a.forts(true) });
      liste(l.map((c) => {
        const [, sc] = /(\d+ [–-] \d+)/.exec(c.score || '') || [], pret = c.status === 'prêt';
        return { fond: 'nuit', image: pret && c.thumb ? x.img('/clips/' + encodeURIComponent(c.thumb)) : null, icone: c.status === 'erreur' ? 'attention' : 'clips', titre: c.status === 'en cours' ? 'EN COURS…' : c.status === 'erreur' ? 'RATÉ' : `${c.label || 'CLIP'} ${(sc || '').replace(/ /g, '')}`.trim(), coche: v.choix.has(c.id), appui: (a) => a.cocher(c.id) };
      }), 8, 24);
      if (!l.length) vide(1, 3, v.forts ? 'AUCUN MOMENT FORT' : 'AUCUN CLIP', v.forts ? 'eclair' : 'clips');
    },
    match() {
      pose(0, 0, prise('stream')); pose(0, 1, prise('record'));
      pose(0, 2, { fond: 'bleu', icone: 'plus', titre: 'NOUVEAU MATCH', appui: (a) => { a.neuf(null); a.aller('sport'); } });
      pose(0, 3, { fond: 'nuit', icone: 'inverser', titre: 'INVERSER LES ÉQUIPES', appui: (a) => { a.cmd('swapTeams'); a.fait(); } });
      const deux = !!((cams[1] || {}).scene && (cams[2] || {}).scene); pose(0, 4, { fond: 'nuit', icone: 'cam', titre: 'INVERSER CAM 2-3', eteint: !deux, pourquoi: 'Choisis d’abord les caméras 2 et 3 dans l’appli', appui: (a) => { a.cmd('cameraSwap'); a.fait(); } });
      const auto = !!(S.config.ocr || {}).enabled; pose(0, 5, { fond: auto && !m.ocrPaused ? 'vert' : 'nuit', icone: 'tableau', titre: !auto ? 'LECTURE DU TABLEAU' : m.ocrPaused ? 'LECTURE EN PAUSE' : 'LECTURE ACTIVE', eteint: !auto, pourquoi: 'La lecture du tableau s’active dans l’appli', appui: (a) => a.cmd('ocrPause', { paused: !m.ocrPaused }) });
      pose(0, 6, { fond: 'nuit', icone: 'scenes', titre: 'AUTRES SCÈNES', eteint: !obs.connected, pourquoi: SANS_OBS, appui: (a) => a.aller('scenes') });
      pose(0, 7, { fond: 'nuit', icone: 'ordi', titre: 'OUVRIR L’APPLI', appui: (a) => a.ouvrir('/') });
      if (sp.direction !== 'none') {
        const s = secondes(S, t), regle = (n, haut, bas) => ({ fond: 'nuit', gros: haut, sous: bas, tailles: [68, 60, 55], appui: (a) => a.cmd('clockSet', { seconds: Math.max(0, Math.round((secondes(S, x.heure()) + n) * 10) / 10), keepRunning: true }) });
        [[-60, '−1', 'MIN'], [-10, '−10', 'SEC'], [-1, '−1', 'SEC']].forEach((r, i) => pose(1, i, { ...regle(...r), eteint: s <= 0, pourquoi: 'Le chrono est déjà à zéro' })); pose(1, 3, temps());
        [[1, '+1', 'SEC'], [10, '+10', 'SEC'], [60, '+1', 'MIN']].forEach((r, i) => pose(1, 4 + i, regle(...r)));
        pose(1, 7, { fond: 'nuit', icone: 'remise', titre: 'CHRONO AU DÉBUT', tenir: TENIR, tenu: (a) => { a.cmd('clockReset'); a.fait(); } });
      }
      const n = Math.max(sp.periods + (sp.label === 'SET' ? 0 : 2), m.period + 1), de = Math.max(0, Math.min(n - 6, m.period - 4));
      for (let i = 0; i < Math.min(6, n); i++) { const q = de + i + 1; pose(2, i, { fond: q === m.period ? 'jaune' : 'nuit', gros: court(S, q), tailles: [60, 55, 48, 42, 38], appui: q === m.period ? null : (a) => a.cmd('period', { value: q }) }); }
      pose(2, 6, { fond: 'nuit', icone: 'grille', titre: 'MES AUTRES TOUCHES', appui: (a) => a.profil(false) }); pose(2, 7, suivante());
    },
    sport() { etape('SPORT'); liste(Object.entries(S.sports).map(([id, s]) => ({ fond: id === m.sport ? 'jaune' : 'nuit', icone: SPORT[id] || 'match', titre: nomSport(s), appui: (a) => { a.neuf({ sport: id }); a.aller('domicile'); } })), 8, 24); },
    domicile() { etape('DOMICILE'); choixEquipe('home', 'exterieur'); },
    exterieur() { etape('EXTÉRIEUR'); choixEquipe('away', 'pret'); },
    pret() {
      etape('C’EST PRÊT'); const A = equipeDe(v.neuf.home), B = equipeDe(v.neuf.away), choisit = (cote) => (a) => { a.neuf({ cote }); a.aller('couleur'); };
      pose(1, 2, carte(A)); pose(1, 3, { fond: 'nuit', icone: SPORT[v.neuf.sport] || 'match', titre: nomSport(S.sports[v.neuf.sport]) }); pose(1, 4, carte(B));
      [[2, A, 'home'], [4, B, 'away']].forEach(([c, e, cote]) => pose(2, c, { fond: equipe(e.color), icone: 'couleur', titre: 'COULEUR', eteint: !e.id, pourquoi: 'Cette équipe n’existe plus. Choisis-la à nouveau', appui: choisit(cote) }));
      if (proches(A.color, B.color)) pose(2, 3, { fond: 'jaune', icone: 'attention', titre: 'COULEURS TROP PROCHES', appui: choisit('away') });
      pose(1, 5, { fond: 'vert', icone: 'lecture', titre: 'COMMENCER', appui: (a) => { a.cmd('newMatch', { sport: v.neuf.sport, home: v.neuf.home, away: v.neuf.away, profileId: (S.config.ocr || {}).profileId }); a.neuf(null); a.aller('direct'); } });
    },
    couleur() { // un appui suffit : l'équipe garde cette couleur, l'antenne et les téléphones suivent
      const cote = v.neuf.cote === 'away' ? 'away' : 'home', E = equipeDe(v.neuf[cote]), c = String(E.color || '').toUpperCase(), teintes = S.palette || TEINTES, club = E.own || (!c || teintes.some((x) => x[1] === c) ? '' : c);
      pose(0, 0, { fond: 'nuit', icone: 'avantp', titre: 'RETOUR', appui: (a) => a.aller('pret') });
      pose(0, 2, { fond: 'bleu', icone: 'couleur', titre: `COULEUR ${nomDe(E)}` }); // l'équipe qu'on change
      [['home', 3], ['away', 4]].forEach(([q, n]) => pose(0, n, { ...carte(equipeDe(v.neuf[q])), appui: (a) => a.neuf({ cote: q }) }));
      [...teintes, ...(club ? [['Club', club]] : [])].forEach(([nom, t], i) => {
        g[8 + i] = { fond: equipe(t), nom, coche: t === c, appui: (a) => { if (t !== c) { if (S.palette) a.cmd('teamColor', { id: E.id, side: cote, color: t }); else a.cmd('teamSave', { team: { ...E, color: t } }); } a.aller('pret'); } };
      });
    },
    scenes() {
      const miennes = cams.map((c) => c.scene), l = (obs.scenes || []).filter((n) => !miennes.includes(n) && !INTERNE.test(n));
      liste(l.map((n) => ({ fond: 'bleu', nom: n, antenne: !lit && obs.current === n, appui: (a) => a.cmd('scene', { name: n }) })), 0, 24);
      if (!l.length) vide(1, 3, 'PAS D’AUTRE SCÈNE', 'scenes');
    },
  };

  // ---------- La rangée du bas ----------
  const barre = () => {
    const groupe = { sport: 'match', domicile: 'match', exterieur: 'match', pret: 'match', couleur: 'match', scenes: 'match' }[v.page] || v.page;
    const onglet = (c, page, ic, titre, teinte, plus) => { const la = groupe === page; pose(3, c, { fond: la ? 'nuit' : 'menu', icone: ic, titre, onglet: la ? teinte : null, iconeC: la ? teinte : undefined, encre: la ? '#FFFFFF' : undefined, appui: (a) => a.aller(page), ...plus }); };
    const al = d.alert, bref = { arret: 'DIRECT ARRÊTÉ', muet: 'AUCUN SON', faible: 'CONNEXION FAIBLE', pc: 'PC TROP LENT', disque: 'DISQUE À VIDER' }, depuis = d.stream && S.liveSince ? Math.max(0, Math.floor((t - S.liveSince) / 1000)) : null;
    onglet(0, 'direct', 'direct', 'DIRECT', BLEU, al ? { fond: 'jaune', icone: 'attention', iconeC: NUIT, encre: NUIT, onglet: null, titre: bref[al.key] || al.text, appui: (a) => { a.dire(`${al.text}. ${al.help || ''}`); a.cmd('liveAck'); a.aller('direct'); } }
      : depuis !== null ? { fond: 'rouge', iconeC: '#FFFFFF', encre: '#FFFFFF', onglet: groupe === 'direct' ? '#FFFFFF' : null, titre: depuis < 3600 ? mmss(depuis) : `${Math.floor(depuis / 3600)}H${String(Math.floor(depuis / 60) % 60).padStart(2, '0')}` } : null);
    onglet(1, 'ecrans', 'ecran', 'ÉCRANS', '#FFFFFF', plein && groupe !== 'ecrans' ? { pastille: true } : null);
    onglet(2, 'interview', 'micro', 'INTERVIEW', BLEU, S.interview && groupe !== 'interview' ? { pastille: true } : null);
    onglet(3, 'pubs', 'pub', 'PUBS', '#FFFFFF'); onglet(4, 'clips', 'clips', 'CLIPS', JAUNE); onglet(5, 'match', 'match', 'MATCH', VERT);
    pose(3, 6, annuler()); pose(3, 7, retour());
  };
  const cote = (c, nom) => Object.fromEntries([[`${nom}-score`, () => score(c)], [`${nom}-moins1`, () => points(c, -1)], ...[1, 2, 3, 5].map((n) => [`${nom}-plus${n}`, () => points(c, n)])]);
  return {
    page() { (PAGES[v.page] || PAGES.direct)(); barre(); return g; },
    seules: {
      cam1: () => cam(0), cam2: () => cam(1), cam3: () => cam(2), replay: () => (lit && (pb.kind !== 'replay' || pb.best) ? stop() : relecture(false)), ralenti: () => relecture(true), clip,
      'avant-match': () => ecran(...ECRANS[0]), 'temps-mort': () => ecran(...ECRANS[1]), 'mi-temps': () => ecran(...ECRANS[2]), pause: () => ecran(...ECRANS[3]), prolongation: () => ecran(...ECRANS[4]), 'fin-du-match': () => ecran(...ECRANS[5]), 'score-visible': visible,
      ...cote('home', 'domicile'), ...cote('away', 'exterieur'), chrono: () => temps() || { fond: 'vide', icone: 'remise', titre: 'PAS DE CHRONO' }, periode: suivante, bandeau: bandeauSuivant, pub: pubSuivante,
      direct: () => prise('stream'), enregistrer: () => prise('record'), annuler, retour,
    },
  };
}

// ---------- Un message sur la rangée du bas ----------
function phrase(texte, ton = 'jaune') {
  const mots = capitales(texte).split(' ');
  const range = (n, taille) => { // les mots coulent d'une touche à l'autre, n lignes par touche
    const l = ['']; for (const w of mots) { const e = l[l.length - 1] ? l[l.length - 1] + ' ' + w : w; if (largeur(e, taille) <= 134) l[l.length - 1] = e; else l.push(w); }
    const c = []; for (let i = 0; i < l.length; i += n) c.push(l.slice(i, i + n)); return c;
  };
  const taille = [27, 26, 25, 24, 23, 22].find((n) => mots.every((w) => largeur(w, n) <= 134)) || 21;
  let c = range(2, taille); if (c.length > 7) c = range(3, taille); if (c.length > 7) { c.length = 7; c[6][2] = '…'; }
  return [{ fond: ton, icone: ton === 'vert' ? 'coche' : 'attention' }, ...Array.from({ length: 7 }, (_, i) => ({ fond: 'nuit', lignes: c[i] || [], taille }))];
}

// ---------- L'appli est fermée : le logo, quoi faire, et les bandes de la marque dans deux coins ----------
const PAS = 144 + 54, HAUT = LIGNES * PAS - 54; // une touche et l'espace jusqu'à la suivante
// loin : l'appli est sur un autre ordinateur que le Stream Deck ; acces : elle attend qu'on nous autorise (avec un code), ou nous a refusés
function ferme({ loin = false, cherche = false, bloque = false, mac = false, acces = '', code = '' } = {}) {
  // chaque bande à 45° passe pile au milieu des touches d'une diagonale
  const bande = (d, e, c) => { const s = d * PAS + 144; return `<path d="M${s - e} 0L${s + e} 0L${s + e - HAUT} ${HAUT}L${s - e - HAUT} ${HAUT}Z" fill="${c}"/>`; };
  const fresque = bande(1, 54, BLEU) + bande(2, 24, JAUNE) + bande(8, 24, JAUNE) + bande(9, 54, BLEU);
  const g = Array.from({ length: COLS * LIGNES }, (_, i) => ({ fond: 'vide', dessin: `<g transform="translate(${-(i % COLS) * PAS} ${-Math.floor(i / COLS) * PAS})">${fresque}</g>` }));
  const f = LOGO.complet, r = 124 / f.h, uni = { fond: 'vide' };
  g[COLS + 2] = { ...uni, dessin: `<g transform="translate(${((144 - f.w * r) / 2).toFixed(1)} 10) scale(${r.toFixed(4)})">${f.d}</g>` };
  const dit = acces === 'refus' ? [['ACCÈS'], ['REFUSÉ']] : acces ? [['AUTORISE'], ['CE', 'STREAM', 'DECK']] : bloque ? [['LE MAC'], ['BLOQUE'], ['LE', 'RÉSEAU']] : loin && cherche ? [['JE'], ['CHERCHE'], ['LE PC']] : [['OUVRE'], ['ZAPP', 'MEDIA', 'LIVE'], ['SUR', 'LE PC']];
  dit.forEach((lignes, i) => { g[COLS + 3 + i] = { ...uni, encre: '#FFFFFF', lignes, grand: true }; });
  if (acces === 'attente' && code) g[COLS + 5] = { fond: 'jaune', gros: code, sous: 'CODE' };
  const consigne = acces === 'refus' ? [['POUR'], ['REVENIR,'], ['RELANCE'], ['ZAPP', 'MEDIA', 'LIVE'], ['SUR', 'LE PC']] : acces ? [['SUR TON'], ['TÉLÉPHONE'], ['OU SUR'], ['LE PC'], ['DU DIRECT']] : bloque ? [['RÉGLAGES', 'DU MAC,'], ['CHERCHE'], ['RÉSEAU', 'LOCAL,'], ['ACTIVE'], ['STREAM', 'DECK']] : loin && !cherche ? [['MÊME', 'WI-FI'], ['POUR', ...(mac ? ['LE MAC'] : ['LES'])], [mac ? 'ET LE PC,' : 'DEUX PC,'], ['PUIS'], ['APPUIE', 'ICI']] : null;
  if (consigne) {
    const taille = [36, 34, 32, 30, 28].find((n) => consigne.flat().every((l) => largeur(l, n) <= 128)) || 26, de = (LIGNES - 1) * COLS;
    g[de] = acces === 'refus' || (bloque && !acces) ? { fond: 'jaune', icone: 'attention' } : acces ? { fond: 'bleu', icone: 'doigt' } : { fond: 'bleu', icone: 'ordi' }; consigne.forEach((lignes, i) => { g[de + 1 + i] = { fond: 'nuit', lignes, taille }; });
  }
  return g;
}

const grille = (S, v, x) => monde(S, v, x).page();
const seule = (nom, S, v, x) => { const f = monde(S, v, x).seules[nom]; return f ? f() : null; };
module.exports = { grille, seule, phrase, ferme, chrono, dixiemes, secondes, COLS, LIGNES, icone };
