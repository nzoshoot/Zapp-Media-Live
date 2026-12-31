'use strict';
// ZAPP MEDIA LIVE — serveur local : appli iPhone, overlays OBS, calibrage OCR, pont vers OBS.
const http = require('http');
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
const https = require('https');
const { ensureCerts } = require('./certs');
const QRCode = require('qrcode');
const OBS = require('./obs');
const ocr = require('./ocr');
const { Salles } = require('./salles');
const { Tableau } = require('./suivi');
const { Lectures, planche, dessineCode } = require('./lectures');
const { SPORTS, periodLabel, periodName } = require('./sports');
const { sendZip } = require('./zip');
const { Updater } = require('./update');
const VERSION = require('./version');
const { Cameras } = require('./cameras');
const { Vue } = require('./vue');
const { Veille } = require('./veille');
const { Playback, IN_OVERLAY, SOUND_IN, CUT_GAP_MS, isInternalName, migrateNames } = require('./playback');
const { ASSEMBLED, Clips } = require('./clips');
const { Direct } = require('./direct');
const { Moments, SETTLE_MS } = require('./moments');
const { Bilans } = require('./bilans');
const { Acces, BIENVENUE, machine, CLE, COOKIE } = require('./acces');
const { PALETTE, LOCAUX, VISITEURS, propre, teinter } = require('./couleurs');

const ROOT = path.join(__dirname, '..');
const PUBLIC = path.join(ROOT, 'public');
const DATA = process.env.TABLO_DATA || (process.pkg ? path.join(path.dirname(process.execPath), 'donnees') : path.join(ROOT, 'donnees'));
const UPLOADS = path.join(DATA, 'images');
const ADS_DIR = path.join(DATA, 'pubs');
fs.mkdirSync(UPLOADS, { recursive: true });
fs.mkdirSync(ADS_DIR, { recursive: true });

// Empreinte des pages : quand elle change (nouvel exe), les pages ouvertes se rechargent toutes seules
const BUILD = (() => {
  const h = crypto.createHash('sha1');
  const walk = (d) => { for (const n of fs.readdirSync(d).sort()) { const f = path.join(d, n); if (fs.statSync(f).isDirectory()) walk(f); else h.update(f.slice(PUBLIC.length)).update(fs.readFileSync(f)); } };
  try { walk(PUBLIC); } catch (e) { h.update(String(Date.now())); }
  return process.env.TABLO_BUILD || h.digest('hex').slice(0, 12);
})();

// ---------- Persistance ----------
function load(name, def) {
  const f = path.join(DATA, name + '.json');
  for (const x of [f, f + '.bak']) {
    if (!fs.existsSync(x)) continue;
    try { return JSON.parse(fs.readFileSync(x, 'utf8')); } catch (e) { console.log('  [erreur] fichier abîmé : ' + x); try { fs.copyFileSync(x, x + '.abime'); } catch (e2) { /* rien */ } }
  }
  return def;
}
const saveTimers = {};
function save(name, value) {
  clearTimeout(saveTimers[name]);
  saveTimers[name] = setTimeout(() => {
    if (name === 'match') value.savedAt = Date.now();
    const f = path.join(DATA, name + '.json');
    const data = JSON.stringify(value, null, 2);
    try {
      const fd = fs.openSync(f + '.tmp', 'w');
      try { fs.writeFileSync(fd, data); if (name !== 'match') fs.fsyncSync(fd); } finally { fs.closeSync(fd); } // une coupure de courant ne laisse pas un fichier vide
      if (name !== 'match' && fs.existsSync(f)) try { fs.copyFileSync(f, f + '.bak'); } catch (e) { /* disque plein : l'ancienne copie suffit */ }
      fs.renameSync(f + '.tmp', f);
    } catch (e) {
      // écriture directe seulement si c'est le remplacement qui est refusé (antivirus) : disque plein, elle détruirait le bon fichier
      if (e.syscall === 'rename') try { return fs.writeFileSync(f, data); } catch (e2) { /* nouvel essai plus bas */ }
      console.log('  [erreur] sauvegarde ' + name + ' : ' + e.message);
      saveTimers[name] = setTimeout(() => save(name, value), 5000);
    }
  }, 120);
}
const uid = () => crypto.randomBytes(5).toString('hex');

// Qui a le droit de piloter : à créer avant d'écrire quoi que ce soit, pour savoir si l'appli servait déjà
const acces = new Acces({ lit: load, ecrit: save, change: () => broadcast(), build: BUILD, ancien: ['reglages', 'match'].some((n) => fs.existsSync(path.join(DATA, n + '.json'))) });

const config = Object.assign({
  port: 8787,
  obs: { host: '127.0.0.1', port: 4455, password: '' },
  signature: '',
  clips: { enabled: true, auto: true },
  favorites: [],
  sponsorInterval: 8,
  foulsOnAir: true,
  foulsAuto: true, // les fautes d'équipe sont lues sur le tableau, dans les salles où l'appli sait où elles sont
  ocr: { source: '', enabled: false, fps: 4, profileId: '', useTestImage: false },
  replay: { normalSeconds: 10, slowSeconds: 4, slowSpeed: 50, autoStart: true, wipe: 3 },
}, load('reglages', {}));
config.replay = Object.assign({ normalSeconds: 10, slowSeconds: 4, slowSpeed: 50, autoStart: true, wipe: 3 }, config.replay);
// Durées de replay : préréglage du sport, puis tes retouches pour ce sport (Réglages → Replays)
config.replayBySport = config.replayBySport || {};
// 2.4 : ralentis plus courts et page de transition plus longue, une seule fois (tes réglages suivants sont gardés)
if (!config.replay.v24) {
  config.replay.v24 = true; config.replay.wipe = Math.max(3, Number(config.replay.wipe) || 3);
  for (const k of Object.keys(config.replayBySport)) { const o = config.replayBySport[k]; delete o.slowSeconds; if (!Object.keys(o).length) delete config.replayBySport[k]; }
}
function effectiveReplay(sport = match.sport) {
  const base = (SPORTS[sport] && SPORTS[sport].replay) || {};
  return Object.assign({ normalSeconds: 10, slowSeconds: 4, slowSpeed: 50 }, base, config.replayBySport[sport] || {}, { autoStart: config.replay.autoStart, wipe: config.replay.wipe });
}
if (config.signature === 'Réalisé par TABLO') config.signature = ''; // ancienne valeur par défaut
config.clips = Object.assign({ enabled: true, auto: true }, config.clips);
config.noName = Object.assign({ home: '', away: '' }, config.noName); // couleurs des LOCAUX et des VISITEURS, sans équipe choisie
config.ocr = Object.assign({ source: '', enabled: false, fps: 4, profileId: '', useTestImage: false }, config.ocr);
if (process.env.TABLO_PORT) config.port = Number(process.env.TABLO_PORT);
let teams = load('equipes', []);
let sponsors = load('sponsors', []);
let profiles = load('salles', []);
let ads = load('pubs', []);
// Interviews : personnes préparées, et celle affichée sur le direct (hors du match : « Annuler » n'y touche pas)
// Mises à jour directes (dans l'exe seulement). Jamais pendant un direct, un chrono, une lecture ou un clip en fabrication.
const updater = new Updater({
  dir: path.join(DATA, 'maj'), version: VERSION, enabled: !!(process.pkg || process.env.TABLO_UPDATE_URL), onChange: () => broadcast(),
  idle: () => !onAir.live && !match.clock.running && !playback.state.kind && !playback.starting && !clips.busy && !clips.queue.length && !direct.state.busy && !interviews.live && !cameraBusy && !uploads,
});
const interviews = Object.assign({ people: [], live: null }, load('interviews', {}));
const endInterview = () => { if (interviews.live) { interviews.live = null; save('interviews', interviews); } };
let uploads = 0;

function freshSide(side) {
  return side === 'home'
    ? { teamId: '', name: 'LOCAUX', short: 'LOC', color: config.noName.home || LOCAUX, logo: '', score: 0 }
    : { teamId: '', name: 'VISITEURS', short: 'VIS', color: config.noName.away || VISITEURS, logo: '', score: 0 };
}
const match = Object.assign({
  sport: 'basket',
  home: freshSide('home'),
  away: freshSide('away'),
  period: 1,
  clock: { seconds: 600, running: false, at: Date.now(), source: 'manuel' },
  overlay: { mode: 'bar', label: 'MI-TEMPS' },
  pause: null, // { at, until } : reprise annoncée sur l'écran MI-TEMPS (until 0 : pas affichée)
  pre: { time: '', place: '', auto: true }, // écran d'avant-match : heure « 20:00 » et lieu ; auto = lieu retrouvé tout seul, pas écrit pour ce match
  banner: { until: 0, sponsorId: '' },
  ocrPaused: false,
  fini: 0, // heure de FIN DU MATCH : le tableau peut être remis à zéro, le score final ne bouge plus
  avantZero: null, // { home, away, at, jeu } : le score juste avant la dernière remise à zéro du tableau. jeu : le chrono a tourné depuis (ms)
  startedAt: 0,
}, load('match', {}));
// anciennes couleurs par défaut (TABLO) sur les équipes « LOCAUX / VISITEURS » : nouvelles couleurs Zapp Media
for (const [side, old, neu] of [['home', '#E8FF3A', '#2E7BFF'], ['away', '#3AA0FF', '#FFD43B']]) {
  if (match[side] && !match[side].teamId && String(match[side].color).toUpperCase() === old) match[side].color = neu;
}
// Reprise après une coupure (plantage, PC redémarré) : si le match a été enregistré il y a
// moins de 10 minutes, on reprend tout tel quel, chrono compris (il a continué dans la salle).
const RESUME_MS = 10 * 60 * 1000;
// chrono qui tourne sans autre action (foot à 0-0) : on resauvegarde régulièrement pour que la reprise reste possible
setInterval(() => { if (match.clock && match.clock.running) save('match', match); }, Number(process.env.TABLO_HEARTBEAT_MS) || 20000).unref();
let resumeInfo = null;
if (match.savedAt && Date.now() - match.savedAt < RESUME_MS && match.startedAt) {
  resumeInfo = { at: Date.now(), home: match.home.score, away: match.away.score, running: !!match.clock.running };
} else { match.clock.running = false; interviews.live = null; } // vieux match : chrono arrêté

// ---------- Connexion OBS automatique ----------
// OBS 28+ range son mot de passe WebSocket dans un fichier : l'appli le lit, plus rien à recopier.
function obsConfigPaths() {
  if (process.env.TABLO_OBS_CONFIG) return [process.env.TABLO_OBS_CONFIG];
  const home = os.homedir(), rel = path.join('obs-studio', 'plugin_config', 'obs-websocket', 'config.json');
  return [
    process.env.APPDATA && path.join(process.env.APPDATA, rel),
    path.join(home, 'AppData', 'Roaming', rel),
    path.join(home, 'Library', 'Application Support', rel),
    path.join(home, '.config', rel),
  ].filter(Boolean);
}
function readObsAuto() {
  for (const f of obsConfigPaths()) {
    try {
      const j = JSON.parse(fs.readFileSync(f, 'utf8'));
      return { found: true, enabled: j.server_enabled !== false, port: Number(j.server_port) || 4455, password: j.auth_required === false ? '' : String(j.server_password || '') };
    } catch (e) { /* fichier absent : on essaie le suivant */ }
  }
  return { found: false, enabled: false };
}
let obsAuto = { found: false, enabled: false };
function applyObsAuto(force) {
  if (config.obs.manual) return false; // réglage manuel dans Réglages → Avancé
  const a = readObsAuto(); obsAuto = { found: a.found, enabled: a.enabled };
  if (!a.found) return false;
  const want = { host: '127.0.0.1', port: a.port, password: a.password };
  const same = config.obs.host === want.host && config.obs.port === want.port && config.obs.password === want.password;
  if (same && !force) return false;
  Object.assign(config.obs, want); changed('config');
  return true;
}
function obsFriendlyError() {
  if (obs.connected) return '';
  if (!config.obs.manual && obsAuto.found && !obsAuto.enabled) return 'Dans OBS : Outils, puis Paramètres du serveur WebSocket. Coche « Activer le serveur WebSocket ».';
  if (/Mot de passe/.test(obs.lastError)) return config.obs.manual ? 'Mot de passe OBS incorrect : corrige-le dans Réglages, puis Avancé.' : 'Mot de passe OBS refusé : dans OBS, ouvre puis ferme Outils, Paramètres du serveur WebSocket. L’appli le relira.';
  return 'Ouvre OBS sur ce PC : Zapp Media Live s’y connecte tout seul.';
}

// ---------- État OBS / OCR ----------
const obs = new OBS();
const vue = new Vue({ obs });
const cameras = new Cameras({ obs, config, save: () => changed('config'), putOverlay: (sc) => putOverlay(sc) });
const playback = new Playback({ obs, config, port: config.port, onChange: () => broadcast(), getReplay: () => effectiveReplay(), overlayName: () => onAir.overlay || OVERLAY_INPUT, save: () => changed('config') });
// Place libre sur un disque, en octets ; impossible à mesurer : on n'empêche rien
const RESERVE = 2e9, AD_MAX = 1.5e9, CARTE_MAX = 12e6, PLEIN = 'Le disque du PC est presque plein : libère de la place, puis recommence';
const libre = (dir) => fs.promises.statfs(dir).then((s) => s.bavail * s.bsize, () => Infinity);
const veille = new Veille({
  obs, vue, config, onChange: () => broadcast(), antenne: () => obsState.current, tableau: () => (config.ocr.enabled && !config.ocr.useTestImage && !match.ocrPaused ? config.ocr.source : ''),
  active: () => direct.state.stream || direct.state.record || [...clients].some((c) => c.role === 'app'),
});
const direct = new Direct({
  obs, place: () => libre(DATA), cameras: () => veille.alertes(), onChange: () => broadcast(), inPlayback: () => !!playback.state.kind,
  onLevel: (v) => { const msg = JSON.stringify({ type: 'level', v }); for (const c of clients) if (c.role === 'app' && c.readyState === 1 && c.bufferedAmount < 20000) c.send(msg); },
});
const clips = new Clips({ dataDir: DATA, onChange: () => broadcast(), hold: () => direct.state.pc === 'lent' });
const bilans = new Bilans({ dataDir: DATA, clips, onChange: () => broadcast(), logoFile: (u) => imageFile(u) });
// fichier image utilisable par ffmpeg (PNG, JPG, WebP) pour un logo « /images/xxx.png »
function imageFile(url) {
  const m = /^\/images\/([\w.-]+\.(png|jpe?g|webp))$/i.exec(url || '');
  if (!m) return '';
  const f = path.join(UPLOADS, m[1]);
  return fs.existsSync(f) ? f : '';
}
function clipSide(t) { return { short: t.short || t.name, name: t.name, score: t.score, color: t.color, logo: t.logo || '', logoFile: imageFile(t.logo) }; }
// La carte de fin : le jour du match (même finie après minuit), son partenaire principal, et de quoi la refaire plus tard avec une photo
function finalJob() {
  const main = sponsors.find((x) => x.main && x.active !== false && imageFile(x.logo)), debut = match.startedAt || 0;
  return clipJob({ match: debut, date: Date.now() - debut < 12 * 3600e3 ? debut : Date.now(), part: main ? { key: main.id, name: main.name, logo: main.logo } : null, sponsorFile: main ? imageFile(main.logo) : '' });
}
const refaire = (job) => ({ ...job, home: { ...job.home, logoFile: imageFile(job.home.logo) }, away: { ...job.away, logoFile: imageFile(job.away.logo) }, signature: config.signature, sponsorFile: job.part ? imageFile(job.part.logo) : '' });
const compte = (job) => { if (job.part) bilans.addCard(job.match, job.part); }; // le partenaire a sa carte : son bilan le dit
function makeFinalCard() { const job = finalJob(); compte(job); return clips.finalCard(job); }
function clipJob(extra) {
  const sp = SPORTS[match.sport] || SPORTS.basket;
  const clock = sp.direction === 'none' ? '' : ` · ${clipClock(clockNow(), sp.direction)}`;
  return Object.assign({
    home: clipSide(match.home),
    away: clipSide(match.away),
    sport: sp.name,
    meta: `${sp.name} · ${periodLabel(match.sport, match.period)}${clock}`,
    signature: config.signature,
  }, extra);
}
function clipClock(sec, dir) { const s = dir === 'down' ? Math.ceil(sec - 0.0001) : Math.floor(sec); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
// Chaque replay / ralenti devient un clip vertical, sans rien toucher
playback.onReplay = (r) => {
  ownClipAt = Date.now();
  if (!config.clips.enabled) return;
  clips.enqueue(clipJob({ src: r.file, startSec: r.startMs / 1000, durSec: r.durMs / 1000, speed: r.slow ? r.speed : 100, slow: r.slow }));
};
// Moments forts : repérés d'après le score, gardés à part. Rien si tu viens de garder la même action toi-même.
let ownClipAt = 0, clipWait = false;
const scores = () => ({ home: match.home.score, away: match.away.score });
const moments = new Moments({
  read: () => ({ match: match.startedAt || 0, sport: match.sport, ...scores(), period: match.period, seconds: clockNow() }),
  capture: async (label, ctx) => {
    const rb = playback.replayBuffer;
    if (!config.clips.auto || !clips.available || !obs.connected || !rb.active || playback.state.kind || playback.starting || ownClipAt > ctx.at - 10000) return false;
    // l'action se passe avant le point noté ; jamais les images d'un replay déjà passé à l'antenne
    const want = effectiveReplay().normalSeconds + SETTLE_MS / 1000 + 2, since = (Date.now() - Math.max(playback.endedAt || 0, rb.startedAt || 0)) / 1000 - 1;
    const secs = Math.min(25, want, since); if (secs < 6) return false;
    const sp = SPORTS[match.sport], job = clipJob({ label, auto: true, fromEnd: secs, durSec: secs, speed: 100 });
    if (sp.direction !== 'none') job.meta = `${sp.name} · ${periodLabel(match.sport, ctx.period)} · ${clipClock(ctx.seconds, sp.direction)}`;
    job.src = await playback.saveForClip();
    clips.enqueue(job);
  },
});
const obsState = { connected: false, error: '', scenes: [], current: '', sources: [], overlay: { installed: 0, total: 0 } };
const ocrState = { status: 'arrêté', last: {}, lastAt: 0, ms: 0, error: '' };

// Fautes d'équipe : un compte par période ; la prolongation continue celui de la dernière période. Changer de période suffit donc à repartir de zéro, et à retrouver l'ancien compte.
const foulAt = (p = match.period) => Math.min(p, (SPORTS[match.sport] || SPORTS.basket).periods) - 1, foulsOf = (side, p) => (match[side].fouls || [])[foulAt(p)] || 0;
// auto : elles sont lues sur le tableau, sauf si tu as dit non pour cette salle
const hall = () => profiles.find((p) => p.id === config.ocr.profileId);
const salles = new Salles({ dossier: path.join(DATA, 'photos-salles'), liste: () => profiles, choisie: hall, garde: () => changed('profiles'), choisit: (p) => { config.ocr.profileId = p.id; ocrState.reconnue = { name: p.name, at: Date.now() }; resetStabilizers(); changed('config'); } });
function publicFouls() { const max = (SPORTS[match.sport] || {}).fouls; return max ? { max, home: foulsOf('home'), away: foulsOf('away'), auto: config.foulsAuto && !(hall() || {}).noFouls } : null; }
// Un nombre lu de travers, que tu corriges à la main : l'image du tableau est gardée (src/lectures.js)
const nombres = () => ({ home: match.home.score, away: match.away.score, period: match.period, homeFouls: foulsOf('home'), awayFouls: foulsOf('away') });
const lectures = new Lectures({ dossier: path.join(DATA, 'lectures'), liste: load('lectures', []), place: async () => await libre(DATA) > RESERVE, garde: () => { save('lectures', lectures.liste); broadcast(); }, infos: (c) => {
  const e = c.startsWith('home') ? match.home : match.away, sp = SPORTS[match.sport] || SPORTS.basket;
  return { nom: c === 'period' ? 'Période' : `${/Fouls/.test(c) ? 'Fautes' : 'Score'} ${e.short || e.name}`, quand: periodLabel(match.sport, match.period) + (sp.direction === 'none' ? '' : ` · ${clipClock(clockNow(), sp.direction)}`), match: match.startedAt || 0, version: VERSION.name };
} });
const setFouls = (side, n) => { const l = [...(match[side].fouls || [])]; l[foulAt()] = n; match[side].fouls = l; };
const foulAsked = (cmd) => (publicFouls() ? Math.max(0, Math.min(99, Math.round(cmd.value !== undefined ? Number(cmd.value) : foulsOf(cmd.side) + Number(cmd.delta || 0)))) : NaN);

function publicState() {
  const { obs: o, ...rest } = config;
  return {
    now: Date.now(),
    build: BUILD, update: { ...updater.state, news: VERSION.news || [] },
    interview: interviews.live, people: interviews.people,
    match, fouls: publicFouls(),
    teams, palette: PALETTE, sponsors,
    profiles: profiles.map((p) => ({ id: p.id, name: p.name, ...(p.repere && { photo: { at: p.repere.at, chargee: !!p.repere.chargee, aveugle: !!p.repere.aveugle } }) })), // photo : celle de son réglage
    config: { ...rest, replay: effectiveReplay(), replayCustom: !!config.replayBySport[match.sport], obs: { host: o.host, port: o.port, hasPassword: !!o.password, manual: !!o.manual, auto: obsAuto } },
    devices: { phones: [...clients].filter((c) => c.role === 'app').length }, acces: acces.etat(new Set([...clients].map((c) => c.appareil))),
    canUndo: undoStack.length > 0,
    resume: resumeInfo && Date.now() - resumeInfo.at < 120000 ? resumeInfo : null,
    clips: clips.publicList(), clipsTotal: clips.list.length,
    clipsReady: clips.available,
    bilans: bilans.publicList(),
    bilanLive: onAir.live, liveSince: onAir.since, mic: onAir.mic, direct: direct.publicState(), veille: veille.publicState(),
    obs: obsState,
    ocr: ocrState, lectures: lectures.publicState(),
    playback: playback ? { ...playback.state, replayBuffer: playback.replayBuffer } : {}, best: bestInfo(),
    ads,
    sports: SPORTS,
    periodText: periodLabel(match.sport, match.period),
    periodFull: periodName(match.sport, match.period), nextPeriod: periodName(match.sport, match.period + 1),
    periodNames: Array.from({ length: Math.max(6, match.period + 1) }, (_, i) => periodName(match.sport, i + 1)),
  };
}

// ---------- Diffusion temps réel ----------
const clients = new Set();
let bcTimer = null;
function broadcast() {
  if (bcTimer) return;
  bcTimer = setTimeout(() => {
    bcTimer = null;
    const msg = JSON.stringify({ type: 'state', state: publicState() });
    for (const c of clients) if (c.readyState === 1 && c.bufferedAmount < 1e6) c.send(msg); // téléphone figé : il se remettra à jour à son retour
  }, 40);
}
function changed(what) {
  if (what === 'match' || !what) save('match', match);
  if (what === 'match' && playback.state.best && match.overlay.mode !== 'full') stopBest(); // le jeu reprend, ou une interview commence
  if (what === 'teams') save('equipes', teams);
  if (what === 'sponsors') save('sponsors', sponsors);
  if (what === 'config') save('reglages', config);
  if (what === 'profiles') save('salles', profiles);
  if (what === 'ads') save('pubs', ads);
  broadcast();
}

// ---------- Chrono ----------
function clockNow(at = Date.now()) {
  const c = match.clock, s = SPORTS[match.sport] || SPORTS.basket;
  if (!c.running) return c.seconds;
  const dt = Math.max(0, at - c.at) / 1000;
  return s.direction === 'down' ? Math.max(0, c.seconds - dt) : c.seconds + dt;
}
function clockSet(seconds, running, source, format) {
  match.clock = { seconds: Math.max(0, seconds), running: !!running, at: Date.now(), source: source || 'manuel', format: format || '' };
}

// Le chrono qui descend s'arrête pour de bon à 0:00 : sinon le prochain réglage repart tout seul
setInterval(() => {
  if (!match.clock.running || (SPORTS[match.sport] || SPORTS.basket).direction !== 'down' || clockNow() > 0) return;
  clockSet(0, false, match.clock.source, match.clock.format); changed('match');
}, 250).unref();

// ---------- Commandes ----------
function applyTeam(side, teamId) {
  const t = teams.find((x) => x.id === teamId);
  const { score, fouls } = match[side];
  match[side] = { ...(t ? { teamId: t.id, name: t.name, short: t.short, color: t.color, logo: t.logo } : freshSide(side)), score, fouls };
}
// board : les chiffres viennent du tableau, seules les équipes changent de côté
function swapTeams(board) {
  [match.home, match.away] = [match.away, match.home];
  if (board) for (const k of ['score', 'fouls']) [match.home[k], match.away[k]] = [match.away[k], match.home[k]];
  else if (match.avantZero) match.avantZero = { ...match.avantZero, home: match.avantZero.away, away: match.avantZero.home };
}
// Les couleurs du match reprennent celles des équipes (les LOCAUX restent les locaux, même inversés)
function recolor() {
  for (const m of [match.home, match.away]) {
    const t = m.teamId ? teams.find((x) => x.id === m.teamId) : freshSide(m.name === 'VISITEURS' || (m.name !== 'LOCAUX' && m === match.away) ? 'away' : 'home');
    if (t) m.color = t.color;
  }
}

// Avant-match : le lieu est retenu pour chaque équipe à domicile, et revient tout seul à son prochain match
const placeOf = (side) => (teams.find((x) => x.id === side.teamId) || {}).place || '';
const tidy = (v, n) => String(v || '').replace(/\s+/g, ' ').trim().slice(0, n);
function cleanTime(v) {
  const m = /^(\d{1,2})\s*[:hH]?\s*(\d{2})?$/.exec(tidy(v, 12)); if (!m) return '';
  const h = Number(m[1]), mn = Number(m[2] || 0); return h < 24 && mn < 60 ? `${String(h).padStart(2, '0')}:${String(mn).padStart(2, '0')}` : '';
}

// ---------- Mi-temps : les actions gardées repassent en plein écran, et la reprise est annoncée ----------
const HALF = 'MI-TEMPS', finalScreen = () => match.overlay.mode === 'full' && match.overlay.label === 'FIN DU MATCH', gone = new Set(); // gone : vidéos effacées du PC
// Les actions gardées pendant ce match, de la plus ancienne à la plus récente. La même action gardée deux fois
// (REPLAY puis CLIP) ne passe qu'une fois ; un ralenti s'ajoute à la vitesse normale.
function bestList(all) {
  const since = Math.max(match.startedAt || 0, Date.now() - 6 * 3600 * 1000), out = [];
  for (const c of clips.list) { // du plus récent au plus ancien
    const a = c.src; if (c.at < since || !a || c.auto || (!all && gone.has(a.file))) continue;
    const twice = out.some((o) => o.slow === a.slow && (o.file === a.file || Math.min(o.at, c.at) - Math.max(o.at - o.dur * 1000, c.at - a.dur * 1000) > 500 * Math.min(o.dur, a.dur)));
    if (!twice) out.push({ ...a, at: c.at, text: [String(c.meta || '').split(' · ').slice(1).join(' · '), c.score].filter(Boolean).join(' · ') });
  }
  return out.reverse();
}
function bestInfo() { const l = bestList(); return { n: l.length, sec: Math.round(l.reduce((t, a) => t + (a.dur * 100) / a.speed, 0) + (Math.max(1, l.length) - 1) * (CUT_GAP_MS / 1000)) }; }
async function checkBest() { // vidéos effacées ou disque débranché : on le sait avant de les proposer
  const files = [...new Set(bestList(true).map((a) => a.file))], was = [...gone].join();
  const bad = await Promise.all(files.map((f) => fs.promises.access(f).then(() => '', () => f)));
  gone.clear(); for (const f of bad) if (f) gone.add(f);
  if ([...gone].join() !== was) broadcast();
}
function stopBest() { if (playback.state.best) Promise.resolve(playback.stop()).catch(() => {}); }
// Reprise annoncée : lancée avec l'écran MI-TEMPS, gardée si tu passes par une interview pendant la même pause
const halfMinutes = () => { const own = (config.halfBySport || {})[match.sport]; return own === undefined ? (SPORTS[match.sport] || SPORTS.basket).half : own; };
const pauseAlive = (now) => !!match.pause && now < (match.pause.until || match.pause.at + 20 * 60000) + 5 * 60000;
function updatePause(now) {
  const half = match.overlay.mode === 'full' && match.overlay.label === HALF;
  if (half && !pauseAlive(now)) match.pause = { at: now, until: halfMinutes() ? now + halfMinutes() * 60000 : 0 };
  else if (!half && match.pause && now - match.pause.at < 20000) match.pause = null; // écran mis par erreur, vite enlevé
}

// Annuler : instantanés du match avant chaque action de l'utilisateur
const UNDOABLE = { score: 'Score', foul: 'Faute', period: 'Période', nextPeriod: 'Période', clockSet: 'Chrono', clockReset: 'Chrono', swapTeams: 'Équipes inversées', setTeam: 'Équipe', overlay: 'Affichage', newMatch: 'Nouveau match', sport: 'Sport' };
let cameraBusy = false;
const undoStack = [];
// ce que chaque action change dans le match : « Annuler » ne remet que ça
const UNDO_KEYS = { period: ['period'], overlay: ['overlay', 'pause', 'fini'], clockSet: ['clock'], clockReset: ['clock'], sport: ['sport', 'clock'], nextPeriod: ['period', 'clock', 'overlay', 'pause', 'fini'], newMatch: ['sport', 'startedAt', 'home', 'away', 'period', 'clock', 'overlay', 'pre', 'pause', 'fini', 'avantZero'] };
let stoppedAt = 0; // dernier appui sur Stop
async function handle(cmd) {
  const a = cmd && (cmd.cmd === 'undo' ? undoStack[undoStack.length - 1] : cmd), c = a && (a.c || a.cmd), champ = match.fini ? '' : c === 'score' ? a.side : c === 'foul' ? a.side + 'Fouls' : c === 'period' ? c : '', avant = nombres()[champ];
  const r = await agis(cmd); if (champ) lectures.corrige(champ, avant, nombres()[champ]); return r;
}
async function agis(cmd) {
  if (!cmd || typeof cmd !== 'object') return;
  const c = cmd.cmd;
  if (['score', 'foul', 'setTeam'].includes(c) && !['home', 'away'].includes(cmd.side)) return;
  const fouls = c === 'foul' && foulAsked(cmd); if (c === 'foul' && (Number.isNaN(fouls) || fouls === foulsOf(cmd.side))) return; // rien ne change : rien à annuler
  if (c === 'nextPeriod' && cmd.to !== undefined && Number(cmd.to) !== match.period + 1) return; // double appui, deux téléphones : déjà fait
  const ago = Math.max(0, Math.min(30000, Number(cmd.ago) || 0)); // action faite pendant une coupure de Wi-Fi
  if (UNDOABLE[c]) { undoStack.push({ c, side: cmd.side, at: Date.now() - ago, m: JSON.stringify(match) }); if (undoStack.length > 30) undoStack.shift(); }
  switch (c) {
    case 'undo': {
      const prev = undoStack.pop(); if (!prev) throw new Error('Rien à annuler');
      const m = JSON.parse(prev.m), s = prev.side, keys = UNDO_KEYS[prev.c] || [];
      if (prev.c === 'score') match[s].score = m[s].score;
      else if (prev.c === 'foul') match[s].fouls = m[s].fouls;
      else if (prev.c === 'setTeam') {
        if (s === 'home' && match.pre.auto && match.pre.place === placeOf(match.home)) match.pre = { ...m.pre, time: match.pre.time }; // rien d'écrit depuis
        match[s] = { ...m[s], score: match[s].score, fouls: match[s].fouls };
      }
      else if (prev.c === 'swapTeams') swapTeams(prev.board);
      else for (const k of keys) match[k] = m[k];
      if (['newMatch', 'setTeam'].includes(prev.c)) recolor(); // une couleur changée depuis reste la bonne
      // chrono arrêté depuis cette action : il reste arrêté, à l'heure qu'il aurait eue
      if (keys.includes('clock') && match.clock.running && stoppedAt > prev.at) clockSet(clockNow(stoppedAt), false, match.clock.source, match.clock.format);
      if (prev.c === 'nextPeriod' && match.sport === 'volley') for (const x of ['home', 'away']) match[x].score = m[x].score;
      if (match.overlay.mode === 'full') endInterview();
      if (match.announce) match.announce.until = 0;
      if (prev.c === 'newMatch') tableau.revient();
      lastClockRead = null; // le tableau reprend la main sur le chrono
      return changed('match');
    }
    case 'installOverlay': return installOverlay();
    case 'obsAuto': config.obs.manual = false; applyObsAuto(true); obs.configure(config.obs); return changed('config');
    case 'score': {
      if (!['home', 'away'].includes(cmd.side)) return; const s = match[cmd.side];
      const v = cmd.value !== undefined ? Number(cmd.value) : s.score + Number(cmd.delta || 0);
      if (!Number.isFinite(v)) return;
      const before = scores(); s.score = Math.max(0, Math.round(v)); match.avantZero = null; // un score tapé à la main a toujours raison
      if (cmd.value !== undefined) moments.cancel(); else if (s.score > before[cmd.side] || moments.pending) moments.point(before);
      return changed('match');
    }
    case 'foul': setFouls(cmd.side, fouls); return changed('match');
    case 'period': {
      const v = Math.round(cmd.value !== undefined ? Number(cmd.value) : match.period + Number(cmd.delta || 0));
      if (!Number.isFinite(v)) return;
      match.period = Math.max(1, Math.min(20, v)); return changed('match');
    }
    case 'clockStart': { match.fini = 0; const run = match.clock.running; clockSet(clockNow(), true, 'manuel'); if (!run) match.clock.at -= ago; match.pause = null; stopBest(); return changed('match'); } // le jeu reprend
    case 'clockStop': stoppedAt = Date.now() - ago; clockSet(clockNow(stoppedAt), false, 'manuel'); return changed('match');
    case 'clockSet': clockSet(Number(cmd.seconds) || 0, match.clock.running && cmd.keepRunning, 'manuel'); if (match.clock.running) match.clock.at -= ago; return changed('match');
    case 'clockReset': {
      const s = SPORTS[match.sport]; clockSet(s.direction === 'down' ? s.length : 0, false, 'manuel'); return changed('match');
    }
    case 'sport': {
      if (!SPORTS[cmd.sport]) return;
      match.sport = cmd.sport; const s = SPORTS[cmd.sport];
      clockSet(s.direction === 'down' ? s.length : 0, false, 'manuel');
      return changed('match');
    }
    case 'setTeam': {
      if (!['home', 'away'].includes(cmd.side)) return;
      applyTeam(cmd.side, cmd.teamId); const p = placeOf(match.home);
      if (cmd.side === 'home' && (p || match.pre.auto)) Object.assign(match.pre, { place: p, auto: true }); // autre équipe à domicile : son gymnase, ou rien plutôt que celui d'une autre
      return changed('match');
    }
    case 'teamText': {
      const s = match[cmd.side]; if (!s) return;
      for (const k of ['name', 'short', 'color']) if (cmd[k] !== undefined) s[k] = String(cmd[k]).slice(0, 40);
      return changed('match');
    }
    case 'swapTeams': moments.cancel(); lectures.oublie(); swapTeams(undoStack[undoStack.length - 1].board = config.ocr.enabled && ocrState.status !== 'erreur'); return changed('match');
    case 'newMatch': { moments.cancel();
      match.home.score = 0; match.away.score = 0; match.period = 1;
      const s = SPORTS[match.sport]; clockSet(s.direction === 'down' ? s.length : 0, false, 'manuel');
      match.overlay.mode = 'bar'; match.pause = null; endInterview();
      match.startedAt = Date.now(); match.fini = 0; match.avantZero = null;
      if (cmd.sport && SPORTS[cmd.sport]) { match.sport = cmd.sport; const sp2 = SPORTS[cmd.sport]; clockSet(sp2.direction === 'down' ? sp2.length : 0, false, 'manuel'); }
      if (cmd.home !== undefined) applyTeam('home', cmd.home);
      if (cmd.away !== undefined) applyTeam('away', cmd.away);
      for (const s of [match.home, match.away]) { s.score = 0; s.fouls = []; }
      match.pre = { time: '', place: placeOf(match.home), auto: true };
      if (cmd.profileId !== undefined && String(cmd.profileId) !== config.ocr.profileId) { config.ocr.profileId = String(cmd.profileId); resetStabilizers(); changed('config'); }
      else newOnBoard();
      return changed('match');
    }
    case 'overlay':
      if (match.announce) match.announce.until = 0;
      if (['bar', 'full', 'hidden'].includes(cmd.mode)) match.overlay.mode = cmd.mode;
      if (cmd.mode === 'full') endInterview();
      if (cmd.label !== undefined) match.overlay.label = String(cmd.label).slice(0, 30);
      if (finalScreen()) { // la table a parfois déjà remis le tableau à zéro, ou l'essaie : tant que le jeu n'est pas reparti, le score final est celui d'avant
        const z = match.avantZero; match.fini = match.fini || Date.now();
        if (z && Date.now() - z.at < 15 * 60000 && !(z.jeu > 8000) && (match.clock.source === 'ocr' || !(match.home.score + match.away.score))) { match.home.score = z.home; match.away.score = z.away; match.avantZero = null; }
      }
      updatePause(Date.now() - ago); if (match.overlay.mode === 'full') checkBest();
      return changed('match');
    case 'pauseSet': { // « la reprise est dans… » ; 0 : ne rien annoncer
      const min = Math.max(0, Math.min(60, Math.round(Number(cmd.minutes) || 0))), now = Date.now() - ago;
      if (!pauseAlive(now)) match.pause = { at: now, until: 0 };
      match.pause.until = min ? now + min * 60000 : 0;
      if (now - match.pause.at < 120000) { config.halfBySport = { ...config.halfBySport, [match.sport]: min }; changed('config'); } // choisi au début de la pause : retenu pour ce sport
      return changed('match');
    }
    case 'bestPlay': {
      if (match.overlay.mode !== 'full') throw new Error('Affiche d’abord MI-TEMPS, puis rejoue tes actions');
      await checkBest(); const list = bestList();
      if (!list.length) throw new Error(gone.size ? 'Les vidéos de ces actions ne sont plus sur le PC' : 'Aucune action gardée dans ce match : touche REPLAY, RALENTI ou CLIP pendant le jeu');
      return playback.best(list);
    }
    case 'bestNext': return playback.next(cmd.i);
    case 'preMatch': {
      if (cmd.time !== undefined) {
        const t = cleanTime(cmd.time); if (!t && tidy(cmd.time, 12)) throw new Error('Heure pas comprise : écris par exemple 20:00');
        match.pre.time = t;
      }
      if (cmd.place !== undefined) {
        const place = tidy(cmd.place, 60); if (place !== match.pre.place) Object.assign(match.pre, { place, auto: false });
        const t = teams.find((x) => x.id === match.home.teamId); if (t && match.pre.place && t.place !== match.pre.place) { t.place = match.pre.place; changed('teams'); }
      }
      return changed('match');
    }
    case 'banner':
      match.banner = cmd.sponsorId ? { sponsorId: cmd.sponsorId, until: Date.now() + (Number(cmd.seconds) || 10) * 1000 } : { sponsorId: '', until: 0 };
      return changed('match');
    case 'foulsZone': { // « Fautes trouvées sur le tableau : 1 et 4 ? » : une seule question par salle
      const p = hall(), pair = foulSeen && foulSeen.pair, vues = ocrState.fautes; foulSeen = ocrState.fautes = null;
      if (p && cmd.ok && pair) { p.zones.push(...pair.map((z) => ({ ...z, kind: 'score', samples: [] }))); if (vues && publicFouls()) { for (const side of ['home', 'away']) setFouls(side, vues[side]); changed('match'); } } else if (p && !cmd.ok) p.noFouls = true;
      tableau.fautes.oublie(); return changed('profiles');
    }
    case 'ocrPause': match.ocrPaused = !!cmd.paused; return changed('match');
    case 'lectures': if (cmd.envoyees) lectures.envoyees(); else if (cmd.efface) await lectures.efface(cmd.efface); return;
    case 'scene':
      await obs.setScene(cmd.name);
      obsState.current = cmd.name; return broadcast();
    case 'cameraSwap': return cameras.swap();
    case 'cameraSet': {
      if (cameraBusy) throw new Error('Une caméra est déjà en cours d’installation');
      cameraBusy = true;
      try { await cameras.set(Number(cmd.i), cmd); await refreshObs(); } finally { cameraBusy = false; }
      return;
    }
    case 'interviewSave': case 'interviewShow': {
      const p = { id: '', name: String(cmd.name || '').trim().slice(0, 40), role: String(cmd.role || '').trim().slice(0, 50) };
      if (!p.name) throw new Error('Écris d’abord le nom de la personne');
      const old = interviews.people.find((x) => x.id === cmd.id) || interviews.people.find((x) => x.name.toLowerCase() === p.name.toLowerCase());
      if (old) Object.assign(old, { name: p.name, role: p.role }); else interviews.people = [{ ...p, id: uid() }, ...interviews.people].slice(0, 60);
      const id = (old || interviews.people[0]).id;
      if (c === 'interviewShow' || (interviews.live && interviews.live.id === id)) interviews.live = { ...p, id, at: Date.now() };
      save('interviews', interviews);
      if (c === 'interviewShow' && match.overlay.mode === 'full') { match.overlay.mode = 'bar'; return changed('match'); } // sinon l'écran plein cacherait la personne
      return broadcast();
    }
    case 'updateCheck': return updater.check();
    case 'updateApply': return updater.apply();
    case 'nextPeriod': {
      const s = SPORTS[match.sport]; match.period++;
      const extra = match.period - s.periods; // prolongations
      const len = extra > 0 ? s.overtimeLength || s.length : s.length;
      // chrono qui descend : il repart plein. Chrono qui monte : il reprend où la période précédente devait finir (45:00 au foot).
      clockSet(s.direction === 'down' ? len : s.direction === 'up' ? s.length * Math.min(match.period - 1, s.periods) + Math.max(0, extra - 1) * len : 0, false, 'manuel');
      if (match.sport === 'volley') { match.home.score = 0; match.away.score = 0; tableau.home.vieillit(Date.now(), 5000); tableau.away.vieillit(Date.now(), 5000); } // les points repartent à 0 à chaque set
      match.fini = 0; match.overlay.mode = 'bar'; match.pause = null; endInterview();
      match.announce = { text: periodName(match.sport, match.period), until: Date.now() + 6000 };
      return changed('match');
    }
    case 'interviewHide': interviews.live = null; save('interviews', interviews); return broadcast();
    case 'interviewDelete': interviews.people = interviews.people.filter((x) => x.id !== cmd.id); save('interviews', interviews); return broadcast();
    case 'favorites': config.favorites = (cmd.list || []).map(String); return changed('config');
    case 'teamSave': {
      const t = cmd.team || {}, i = teams.findIndex((x) => x.id === t.id), old = teams[i] || {};
      const clean = { id: t.id || uid(), name: String(t.name || 'ÉQUIPE').slice(0, 40), short: String(t.short || '').toUpperCase().slice(0, 4) || String(t.name || 'EQU').slice(0, 3).toUpperCase(), color: old.color, own: old.own || '', logo: t.logo || '', place: tidy(t.place === undefined ? old.place : t.place, 60) };
      teinter(clean, propre(t.color) || LOCAUX);
      if (i >= 0) teams[i] = clean; else teams.push(clean);
      for (const side of ['home', 'away']) if (match[side].teamId === clean.id) applyTeam(side, clean.id);
      changed('match'); return changed('teams');
    }
    case 'teamColor': { // choisie en préparant le match : l'équipe la garde, et tout ce qui la montre suit (antenne, téléphones, Stream Deck)
      const c = propre(cmd.color), t = teams.find((x) => x.id === cmd.id);
      if (!c) throw new Error('Couleur illisible : choisis-la dans la liste');
      if (t) teinter(t, c);
      else if (!cmd.id && ['home', 'away'].includes(cmd.side)) config.noName[cmd.side] = c;
      else throw new Error('Cette équipe n’existe plus : choisis-la à nouveau');
      recolor(); changed('match'); return changed(t ? 'teams' : 'config');
    }
    case 'teamDelete': teams = teams.filter((x) => x.id !== cmd.id); return changed('teams');
    case 'sponsorSave': {
      const s = cmd.sponsor || {};
      const clean = { id: s.id || uid(), name: String(s.name || 'Sponsor').slice(0, 40), logo: s.logo || '', main: !!s.main, active: s.active !== false };
      if (clean.main) sponsors.forEach((x) => { x.main = false; });
      const i = sponsors.findIndex((x) => x.id === clean.id);
      if (i >= 0) sponsors[i] = clean; else sponsors.push(clean);
      return changed('sponsors');
    }
    case 'sponsorDelete': sponsors = sponsors.filter((x) => x.id !== cmd.id); return changed('sponsors');
    case 'config': {
      const p = cmd.patch || {};
      if (p.signature !== undefined) config.signature = String(p.signature).trim().slice(0, 40);
      if (p.clips) for (const k of ['enabled', 'auto']) if (p.clips[k] !== undefined) config.clips[k] = !!p.clips[k];
      if (p.foulsOnAir !== undefined) config.foulsOnAir = !!p.foulsOnAir;
      if (p.foulsAuto !== undefined) { const h = hall(); config.foulsAuto = !!p.foulsAuto; tableau.fautes.oublie(); foulSeen = ocrState.fautes = null; if (h && h.noFouls && config.foulsAuto) { delete h.noFouls; changed('profiles'); } } // rallumé : la question revient
      if (p.sponsorInterval !== undefined) config.sponsorInterval = Math.max(3, Math.min(60, Number(p.sponsorInterval) || 8));
      if (p.obs) {
        config.obs.manual = true;
        config.obs.host = p.obs.host || config.obs.host;
        config.obs.port = Number(p.obs.port) || config.obs.port;
        if (p.obs.password !== undefined) config.obs.password = String(p.obs.password);
        obs.configure(config.obs);
      }
      if (p.ocr) {
        for (const k of ['source', 'profileId']) if (p.ocr[k] !== undefined) config.ocr[k] = String(p.ocr[k]);
        for (const k of ['enabled', 'useTestImage']) if (p.ocr[k] !== undefined) config.ocr[k] = !!p.ocr[k];
        if (p.ocr.fps !== undefined) config.ocr.fps = Math.max(1, Math.min(10, Number(p.ocr.fps) || 4));
        resetStabilizers(); scheduleOcr();
      }
      if (p.replay) {
        const r = p.replay;
        if (r.reset) delete config.replayBySport[match.sport];
        const own = config.replayBySport[match.sport] || {};
        if (r.normalSeconds !== undefined) own.normalSeconds = Math.max(3, Math.min(25, Number(r.normalSeconds) || 10));
        if (r.slowSeconds !== undefined) own.slowSeconds = Math.max(2, Math.min(15, Number(r.slowSeconds) || 4));
        if (r.slowSpeed !== undefined) own.slowSpeed = [25, 50, 75].includes(Number(r.slowSpeed)) ? Number(r.slowSpeed) : 50;
        if (!r.reset && Object.keys(own).length) config.replayBySport[match.sport] = own;
        if (r.wipe !== undefined) config.replay.wipe = Math.max(1, Math.min(5, Number(r.wipe) || 3));
        if (r.autoStart !== undefined) config.replay.autoStart = !!r.autoStart;
      }
      return changed('config');
    }
    case 'profileSave': {
      const p = cmd.profile; if (!p) return;
      p.id = p.id || uid(); p.name = String(p.name || 'Nouvelle salle').slice(0, 50);
      const i = profiles.findIndex((x) => x.id === p.id), avant = profiles[i];
      if (i >= 0) profiles[i] = p; else profiles.push(p);
      if (!config.ocr.profileId) config.ocr.profileId = p.id;
      resetStabilizers(); changed('config'); photoSalle(p, avant);
      return changed('profiles');
    }
    case 'profileDelete':
      profiles = profiles.filter((x) => x.id !== cmd.id); salles.supprime(cmd.id);
      if (config.ocr.profileId === cmd.id) { config.ocr.profileId = ''; resetStabilizers(); changed('config'); }
      return changed('profiles');
    case 'refreshObs': return refreshObs();
    case 'continueMatch': match.resumedAt = Date.now(); if (!match.startedAt) match.startedAt = match.resumedAt; return changed('match'); // match de plus de 4 h repris : on ne repropose pas « Nouveau match »
    case 'replay': return playback.replay(!!cmd.slow);
    case 'clip': {
      // OBS garde ce qui passe à l'antenne : pendant un replay ou une pub, l'action en direct n'est pas enregistrée
      const busyAir = () => { const p = playback.state; if (p.best) throw new Error('Tes actions repassent à l’antenne : rien à garder pour l’instant'); if (p.kind === 'ad') throw new Error('Une pub passe à l’antenne : rien à garder pour l’instant'); if (p.kind && (config.clips.enabled || p.phase !== 'save')) throw new Error(config.clips.enabled ? 'Ce replay est déjà gardé dans Clips' : 'Un replay passe à l’antenne : réessaie juste après'); };
      const fresh = () => (Date.now() - (playback.endedAt || 0)) / 1000 - 1; // secondes de direct depuis le dernier replay ou la dernière pub
      busyAir();
      if (clipWait || Date.now() - ownClipAt < 1000) return; // double appui, deux téléphones : un seul clip
      ownClipAt = Date.now();
      if (fresh() < 4) { clipWait = true; try { await new Promise((r) => setTimeout(r, (4 - fresh()) * 1000)); } finally { clipWait = false; } busyAir(); } // on attend d'avoir assez d'images
      const file = await playback.saveForClip();
      const secs = Math.min(Math.max(8, effectiveReplay().normalSeconds + 4), fresh());
      clips.enqueue(clipJob({ src: file, fromEnd: secs, durSec: secs, speed: 100, manual: true }));
      return;
    }
    case 'bilanMake': return bilans.make(cmd.id, String(cmd.key || ''), config.signature);
    case 'bilanViews': return bilans.setViews(cmd.id, cmd.views);
    case 'bilanDelete': return bilans.remove(cmd.id);
    case 'clipDelete': return clips.remove(cmd.ids || cmd.id || []);
    case 'clipMontage': clips.montage(cmd.ids); return;
    case 'clipKeep': return clips.keep(cmd.ids || cmd.id || []);
    // Lancer, arrêter, enregistrer dans OBS
    case 'liveStart': return direct.start({ stream: cmd.stream !== false, record: !!cmd.record });
    case 'liveStop': return direct.stop(cmd.what === 'record' ? 'record' : 'stream');
    case 'liveAck': return direct.ack();
    // ---------- Appareils ----------
    case 'accesOui': return acces.oui(String(cmd.id));
    case 'accesNon': return acces.non(String(cmd.id));
    case 'accesRetire': acces.retire(String(cmd.id)); for (const c of clients) if (c.appareil === cmd.id) { clients.delete(c); c.send('{"type":"acces","etat":"refus"}'); c.close(4401, 'Retiré'); } return broadcast();
    case 'finalCard': return makeFinalCard();
    case 'recap': {
      // les replays de CE match (depuis le coup d'envoi), du plus ancien au plus récent
      const since = match.startedAt || 0;
      const mine = clips.list.filter((c) => c.at >= since);
      const all = mine.filter((c) => c.type !== 'image' && !ASSEMBLED.includes(c.label) && c.status === 'prêt').reverse(), own = all.filter((c) => !c.auto);
      const sources = own.length ? own : all; // tes choix d'abord ; les moments forts seulement si tu n'as rien gardé
      if (!sources.length) throw new Error('Pas encore de replay dans ce match : le résumé assemble tes replays et ralentis.');
      // carte « score final » : celle du match si elle existe et donne le bon score, sinon on la fabrique d'abord
      const sc = `${match.home.short || match.home.name} ${match.home.score} – ${match.away.score} ${match.away.short || match.away.name}`;
      let card = mine.find((c) => c.type === 'image' && c.format !== 'post' && c.status !== 'erreur' && c.score === sc);
      if (!card) card = makeFinalCard();
      clips.recap(clipJob(), sources, card);
      return;
    }
    case 'adPlay': {
      const ad = ads.find((x) => x.id === cmd.id); if (!ad) throw new Error('Pub introuvable');
      if (!playback.state.kind && !playback.starting) airingAd = ad;
      return playback.playAd(ad, DATA);
    }
    case 'playbackStop': return playback.stop();
    case 'replaySetup': return playback.ensureSetup();
    case 'adSave': {
      const a = ads.find((x) => x.id === (cmd.ad && cmd.ad.id)); if (!a) throw new Error('Pub introuvable');
      if (cmd.ad.name !== undefined) a.name = String(cmd.ad.name).slice(0, 40) || a.name;
      if (cmd.ad.duration !== undefined) a.duration = Math.max(3, Math.min(120, Number(cmd.ad.duration) || 10));
      if (cmd.ad.thumb !== undefined) a.thumb = String(cmd.ad.thumb);
      if (cmd.ad.sponsorId !== undefined) a.sponsorId = String(cmd.ad.sponsorId);
      return changed('ads');
    }
    case 'adMove': {
      const i = ads.findIndex((x) => x.id === cmd.id), j = i + (cmd.dir < 0 ? -1 : 1);
      if (i < 0 || j < 0 || j >= ads.length) return;
      [ads[i], ads[j]] = [ads[j], ads[i]]; return changed('ads');
    }
    case 'adDelete': {
      const a = ads.find((x) => x.id === cmd.id); if (!a) return;
      ads = ads.filter((x) => x !== a);
      fs.unlink(path.join(ADS_DIR, a.file), () => {});
      return changed('ads');
    }
    default: throw new Error('Commande inconnue : ' + c);
  }
}

// ---------- OBS ----------
function rememberLive(name) { if (name && !isInternalScene(name) && config.lastScene !== name) { config.lastScene = name; save('reglages', config); } }
let obsMigrated = false; // anciens noms (TABLO) renommés une fois par connexion
async function refreshObs() {
  try {
    if (!obsMigrated) { obsMigrated = true; await migrateNames(obs); }
    const sc = await obs.scenes();
    obsState.scenes = sc.list; obsState.current = sc.current;
    // L'appli a redémarré pendant un replay ou une pub : OBS est resté sur une scène de l'appli, on revient au direct
    if (isInternalScene(sc.current) && !playback.state.kind && config.lastScene && sc.list.includes(config.lastScene)) {
      await obs.setScene(config.lastScene).catch(() => {}); obsState.current = config.lastScene;
    }
    rememberLive(obsState.current);
    obsState.sources = await obs.sources();
    await overlayStatus(); await findOverlays();
  } catch (e) { obsState.error = e.message; }
  broadcast();
}
obs.on('status', () => { if (!obs.connected) { obsMigrated = false; onAir.live = ''; onAir.since = 0; onAir.mic = ''; } obsState.connected = obs.connected; obsState.error = obsFriendlyError(); if (!obs.connected) obsState.current = ''; broadcast(); });
// Tant qu'OBS n'est pas connecté, on relit son fichier de réglages (OBS ouvert plus tard, serveur activé ensuite...)
setInterval(() => { if (!obs.connected && applyObsAuto()) obs.configure(config.obs); if (!obs.connected) { obsState.error = obsFriendlyError(); broadcast(); } }, 4000).unref();
obs.on('connected', () => refreshObs().then(refreshObsPages)); obs.on('connected', () => { readOutputs(); readMic(); });
obs.on('event', (type, data) => {
  if (type === 'CurrentProgramSceneChanged') { obsState.current = data.sceneName; rememberLive(data.sceneName); broadcast(); }
  if (/^SceneItem(EnableStateChanged|Created|Removed)$/.test(type) && !isInternalScene(data.sceneName)) findOverlaysSoon();
  if (/^(Stream|Record|Virtualcam)StateChanged$/.test(type)) readOutputs();
  if (/^Input(MuteStateChanged|Created|Removed)$/.test(type)) readMic();
  if (['SceneCreated', 'SceneRemoved', 'SceneNameChanged', 'SceneListChanged', 'InputCreated', 'InputRemoved', 'InputNameChanged'].includes(type)) refreshObs();
});

// OBS garde les pages de l'habillage en mémoire : après une mise à jour, on les recharge une fois
async function refreshObsPages() {
  if (config.obsBuild === BUILD || !obs.connected) return;
  try {
    const { inputs } = await obs.call('GetInputList');
    for (const i of inputs) {
      if (!/browser/i.test(i.inputKind || '')) continue;
      const r = await obs.call('GetInputSettings', { inputName: i.inputName }).catch(() => null);
      if (r && /\/overlay(\/vertical|\/replay)?\/?([?#]|$)/.test((r.inputSettings || {}).url || '')) await obs.call('PressInputPropertiesButton', { inputName: i.inputName, propertyName: 'refreshnocache' }).catch(() => {});
    }
    config.obsBuild = BUILD; save('reglages', config);
  } catch (e) { /* OBS occupé : nouvel essai à la prochaine connexion */ }
}

const OVERLAY_INPUT = IN_OVERLAY;
const isInternalScene = isInternalName;

// ---------- Ce que le public voit vraiment (bilans partenaires) ----------
const onAir = { live: '', since: 0, mic: '', scenes: new Set() }; // sortie OBS en cours, scènes où l'habillage est visible
let airingAd = null;
// OBS diffuse-t-il ou enregistre-t-il ? (toutes les sorties, y compris celles des extensions multi-diffusion ;
// le tampon de relecture et les sorties vidéo locales — NDI, DeckLink — ne vont pas au public)
async function readOutputs() {
  let live = '';
  try {
    const { outputs } = await obs.call('GetOutputList');
    const on = (outputs || []).filter((o) => o.outputActive && !/replay_buffer|ndi|decklink|aja/i.test(o.outputKind || '')).map((o) => o.outputKind || '');
    if (on.length) live = on.every((k) => /muxer|file|record|mp4|mov/i.test(k)) ? 'record' : 'stream';
  } catch (e) { if (obs.connected) live = onAir.live; }
  if (live !== onAir.live) {
    const was = onAir.live; onAir.live = live;
    if (!live) onAir.since = 0;
    else if (!was || (was === 'record' && live === 'stream')) {
      // l'appli a pu démarrer en cours de direct : la durée vient d'OBS
      const r = await obs.call(live === 'stream' ? 'GetStreamStatus' : 'GetRecordStatus').catch(() => ({}));
      onAir.since = Date.now() - (Number(r.outputDuration) || 0);
    }
    broadcast();
  }
}
// Un direct sans son, ça se voit trop tard : on regarde si au moins une entrée son d'OBS est ouverte
async function readMic() {
  let mic = '';
  if (playback.hushed().length && !playback.quiet) playback.openMics(); // OBS avait refusé de rouvrir un micro : on insiste jusqu'à ce qu'il revienne
  try {
    const { inputs } = await obs.call('GetInputList');
    const muted = [];
    for (const i of (inputs || []).filter((x) => SOUND_IN.test(x.inputKind || '') && !isInternalScene(x.inputName))) {
      const r = await obs.call('GetInputMute', { inputName: i.inputName }).catch(() => null); // refusé : la source n'a pas de son
      if (r) muted.push(!!r.inputMuted && !(playback.quiet && playback.hushed().includes(i.inputName))); // coupé par l'appli pendant les temps forts : il revient tout seul
    }
    mic = !muted.length ? 'absent' : muted.every(Boolean) ? 'coupé' : 'ok';
  } catch (e) { /* OBS occupé ou fermé : on ne dit rien */ }
  if (mic !== onAir.mic) { onAir.mic = mic; broadcast(); }
}
// Scènes où l'habillage est présent et affiché : posé par l'appli, ajouté à la main (adresse /overlay),
// ou dans une scène ou un groupe imbriqué.
async function findOverlays() {
  if (!obs.connected) return;
  try {
    const names = new Set([OVERLAY_INPUT]);
    const { inputs } = await obs.call('GetInputList');
    let mine = ''; // habillage ajouté à la main : c'est lui qu'on partage avec la scène replay
    for (const i of inputs) {
      if (i.inputName === OVERLAY_INPUT || !/browser/i.test(i.inputKind || '') || isInternalName(i.inputName)) continue;
      const r = await obs.call('GetInputSettings', { inputName: i.inputName }).catch(() => null);
      if (r && /\/overlay(\/vertical)?\/?([?#]|$)/.test((r.inputSettings || {}).url || '')) { names.add(i.inputName); if (!mine && !/vertical/.test(r.inputSettings.url)) mine = i.inputName; }
    }
    const all = new Set(obsState.scenes), memo = new Map();
    const has = async (name, group) => {
      if (memo.has(name)) return memo.get(name);
      memo.set(name, false);
      const { sceneItems } = await obs.call(group ? 'GetGroupSceneItemList' : 'GetSceneItemList', { sceneName: name }).catch(() => ({ sceneItems: [] }));
      for (const it of sceneItems || []) {
        if (it.sceneItemEnabled === false) continue;
        if (names.has(it.sourceName) || (it.isGroup && await has(it.sourceName, true)) || (!it.isGroup && all.has(it.sourceName) && await has(it.sourceName))) { memo.set(name, true); break; }
      }
      return memo.get(name);
    };
    const found = new Set();
    for (const sc of obsState.scenes) if (!isInternalScene(sc) && await has(sc)) found.add(sc);
    onAir.scenes = found; onAir.overlay = inputs.some((i) => i.inputName === OVERLAY_INPUT) ? OVERLAY_INPUT : mine;
  } catch (e) { /* OBS occupé ou déconnecté : on garde ce qu'on savait */ }
}
let foTimer = null;
function findOverlaysSoon() { clearTimeout(foTimer); foTimer = setTimeout(findOverlays, 400); }
const same = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
function adPartner(ad) {
  const s = sponsors.find((x) => x.id === ad.sponsorId) || (ad.sponsorId ? null : sponsors.find((x) => same(x.name) && same(ad.name).startsWith(same(x.name))));
  return s ? { key: s.id, name: s.name, logo: s.logo } : { key: 'pub-' + ad.id, name: ad.name, logo: '' };
}
// Partenaires visibles à cet instant, d'après ce qu'affichent l'habillage et OBS
function partnersOnAir(now) {
  if (isInternalScene(obsState.current)) {
    const pb = playback.state;
    if (pb.best) { const s = pb.phase === 'play' && playback.shared && sponsors.find((x) => x.active !== false && x.main); return s ? [{ key: s.id, name: s.name, logo: s.logo, kind: 'best' }] : []; } // « présenté par », tout le temps des actions
    return pb.kind === 'ad' && pb.phase === 'play' && airingAd ? [{ ...adPartner(airingAd), kind: 'ad' }] : [];
  }
  if (!onAir.scenes.has(obsState.current)) return [];
  if (playback.state.kind === 'replay' && ['in', 'out', 'back'].includes(playback.state.phase)) return []; // le volet cache l'habillage
  const out = [], add = (s, kind) => { if (s) out.push({ key: s.id, name: s.name, logo: s.logo, kind }); };
  const active = sponsors.filter((x) => x.active !== false), mode = match.overlay.mode;
  if (mode === 'bar' && !interviews.live && active.length) add(active[Math.floor(now / ((config.sponsorInterval || 8) * 1000)) % active.length], 'bar'); // même calcul que l'habillage (barre cachée pendant une interview)
  if (mode === 'full') add(active.find((x) => x.main), 'full');
  if (match.banner.until > now) add(sponsors.find((x) => x.id === match.banner.sponsorId), 'banner');
  return out;
}
const bilanSide = (t) => ({ name: t.name, short: t.short || t.name, score: t.score });
let shooting = false;
setInterval(async () => {
  const now = Date.now(), live = obs.connected ? onAir.live : '';
  bilans.tick(now, { matchId: match.startedAt || 0, live, items: live ? partnersOnAir(now) : [], match: { sport: (SPORTS[match.sport] || SPORTS.basket).name, home: bilanSide(match.home), away: bilanSide(match.away) } });
  const w = live && !shooting && bilans.wantShot(now); if (!w) return;
  shooting = true;
  const scene = obsState.current;
  try { const buf = await obs.screenshot(scene, 1920); if (scene === obsState.current) bilans.addShot(w, buf, Date.now()); }
  catch (e) { await new Promise((r) => setTimeout(r, 3000)); }
  finally { shooting = false; }
}, 250).unref();
setInterval(() => { if (obs.connected) readOutputs(); }, 5000).unref();
setInterval(() => { if (obs.connected) readMic(); }, 20000).unref();
async function overlayStatus() {
  const scenes = obsState.scenes.filter((n) => !isInternalScene(n));
  let installed = 0;
  for (const sc of scenes) {
    try { await obs.call('GetSceneItemId', { sceneName: sc, sourceName: OVERLAY_INPUT }); installed++; } catch (e) { /* absent */ }
  }
  obsState.overlay = { installed, total: scenes.length };
}
// Habillage dans une scène, plein écran et au premier plan (sans doublon)
async function putOverlay(sc, W, H) {
  if (!W) { const v = await obs.call('GetVideoSettings'); W = v.baseWidth || 1920; H = v.baseHeight || 1080; }
  let id = null;
  try { id = (await obs.call('GetSceneItemId', { sceneName: sc, sourceName: OVERLAY_INPUT })).sceneItemId; } catch (e) { /* à ajouter */ }
  if (id === null) {
    const { inputs } = await obs.call('GetInputList');
    if (!inputs.some((i) => i.inputName === OVERLAY_INPUT)) {
      id = (await obs.call('CreateInput', { sceneName: sc, inputName: OVERLAY_INPUT, inputKind: 'browser_source', sceneItemEnabled: true,
        inputSettings: { url: `http://localhost:${config.port}/overlay`, width: W, height: H, shutdown: false, restart_when_active: false, reroute_audio: false } })).sceneItemId;
    } else id = (await obs.call('CreateSceneItem', { sceneName: sc, sourceName: OVERLAY_INPUT, sceneItemEnabled: true })).sceneItemId;
  }
  await obs.call('SetSceneItemTransform', { sceneName: sc, sceneItemId: id, sceneItemTransform: { positionX: 0, positionY: 0, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: W, boundsHeight: H } }).catch(() => {});
  try { const { sceneItems } = await obs.call('GetSceneItemList', { sceneName: sc }); await obs.call('SetSceneItemIndex', { sceneName: sc, sceneItemId: id, sceneItemIndex: Math.max(0, sceneItems.length - 1) }); } catch (e) { /* ordre inchangé */ }
}
async function installOverlay() {
  if (!obs.connected) throw new Error('OBS n’est pas connecté');
  const video = await obs.call('GetVideoSettings');
  const W = video.baseWidth || 1920, H = video.baseHeight || 1080;
  const scenes = (await obs.scenes()).list.filter((n) => !isInternalScene(n));
  if (!scenes.length) throw new Error('Crée au moins une scène dans OBS');
  for (const sc of scenes) await putOverlay(sc, W, H);
  await playback.ensureSetup().catch(() => {});
  await refreshObs();
  return obsState.overlay;
}

// ---------- Boucle OCR ----------
const tableau = new Tableau(); // quand une lecture mérite-t-elle de passer à l'antenne ? (src/suivi.js)
let lastClockRead = null; // { seconds, at, changedAt }
let foulSeen = null, foulSearch = 0; // fautes trouvées sur le tableau { pair : leurs cadres, n : trouvées n fois, vu : dernière lecture, fois : lue autant de fois } ; dernière recherche
let ocrTimer = null, ocrBusy = false;
function resetStabilizers() { tableau.oublie(); lectures.oublie(); lastClockRead = null; foulSeen = ocrState.fautes = null; salles.oublie(); }
// Nouveau match dans la même salle : le tableau montre peut-être encore l'ancien
function newOnBoard() { tableau.nouveauMatch(Date.now()); lectures.oublie(); lastClockRead = null; }

// Une salle vient d'être réglée : garder l'image sur laquelle ses coins ont été posés. Pas d'image (OBS fermé) : la photo se fera toute seule, pendant le match.
let imageReglage = null, enReglage = 0; // la dernière image montrée dans l'assistant { id, buf, coins, chargee : une photo, pas la caméra, board : le tableau redressé } ; salles en train d'être réglées
async function photoSalle(p, avant) {
  try {
    const i = salles.gardee(p, avant) || (imageReglage && JSON.stringify(imageReglage.coins) === JSON.stringify(p.corners) ? imageReglage : { chargee: config.ocr.useTestImage, buf: await grabImage() });
    if (!profiles.includes(p)) return; enReglage++; try { await salles.regle(p, i); } finally { enReglage--; } changed('profiles'); // en attendant, rien n'est lu : ses cadres ne sont pas encore tous en place
  } catch (e) { delete p.repere; }
}
// L'image sur laquelle on règle : une fois montrée, elle ne bouge plus, et le chrono peut continuer de tourner sur le tableau. id : celle que montre la page ; si ce n'est plus la dernière (une autre page, l'appli relancée), une nouvelle est prise
async function vueReglage(coins, id) {
  const pareille = (i) => i && i.id === id && JSON.stringify(i.coins) === JSON.stringify(coins); if (pareille(imageReglage)) return imageReglage;
  const buf = await grabImage(), img = ocr.decodeJpeg(buf); return (imageReglage = { id: uid(), buf, coins, chargee: config.ocr.useTestImage, img, board: ocr.warp(img, coins) });
}
// Corriger une salle : son tableau tel que la caméra le voit maintenant, même si elle a bougé. Elle ne le voit pas (chez toi, OBS fermé) : sur la photo de son réglage
async function vueSalle(s) {
  let img = null, vue = null, pourquoi; const chargee = config.ocr.useTestImage; try { const buf = await grabImage(); img = ocr.decodeJpeg(buf); const coins = await salles.retrouve(s, img); vue = { buf, img, coins: coins || s.corners, chargee, perdue: !coins }; } catch (e) { pourquoi = e; }
  if (s.repere && (!vue || vue.perdue)) try { const p = salles.photoDe(s); vue = { ...p, img: ocr.decodeJpeg(p.buf), photo: true }; } catch (e) { /* effacée */ }
  if (!vue) throw pourquoi; return (imageReglage = { ...vue, id: uid(), board: ocr.warp(vue.img, vue.coins) });
}
const jpeg64 = (im, q) => 'data:image/jpeg;base64,' + Buffer.from(ocr.encodeJpeg(im, q)).toString('base64');
const ROLES = ['home', 'away', 'clock', 'period', 'homeFouls', 'awayFouls'];

// camera : l'image du direct, même si l'assistant travaille sur une photo chargée
async function grabImage(camera) {
  if (config.ocr.useTestImage && !camera) {
    const f = path.join(DATA, 'image-test.jpg');
    if (!fs.existsSync(f)) throw new Error('Aucune image de test chargée');
    return fs.readFileSync(f);
  }
  if (!obs.connected) throw new Error('OBS non connecté');
  if (!config.ocr.source) throw new Error('Choisis la source caméra du tableau');
  return obs.screenshot(config.ocr.source, 1920);
}

function applyField(field, value) {
  if (field === 'home' || field === 'away') {
    if (match[field].score !== value) { match[field].score = value; return true; }
  } else if (field === 'period') {
    if (value >= 1 && value <= 9 && match.period !== value) { match.period = value; return true; }
  }
  return false;
}

// Chrono lu sur le tableau : chaque changement de valeur recale le chrono interne à l'instant exact du
// changement ; entre deux changements il tourne seul (et continue si la lecture décroche).
function applyClock(sec, format) {
  const now = Date.now();
  const prev = lastClockRead;
  const sp = SPORTS[match.sport] || SPORTS.basket;
  const step = format === 'tenths' ? 0.1 : 1;
  if (!prev) { lastClockRead = { seconds: sec, changedAt: now }; }
  else if (Math.abs(sec - prev.seconds) > 0.05) {
    lastClockRead = { seconds: sec, changedAt: now };
    // le tableau vient de passer à cette valeur : c'est la valeur exacte maintenant
    const was = match.clock;
    clockSet(sec, true, 'ocr', format);
    return !was.running || Math.abs(was.seconds - sec) > 0.05 || was.format !== format;
  }
  const still = now - lastClockRead.changedAt > 1600;
  if (still) {
    if (match.clock.running || Math.abs(match.clock.seconds - sec) > 0.05 || match.clock.source !== 'ocr') { clockSet(sec, false, 'ocr', format); return true; }
    return false;
  }
  // entre deux changements : recaler seulement si le chrono interne sort de la fenêtre affichée par le tableau
  const t = clockNow();
  const lo = sp.direction === 'down' ? sec - step : sec, hi = sp.direction === 'down' ? sec : sec + step;
  if (t < lo - 0.3 || t > hi + 0.3) { clockSet(sec, match.clock.running, 'ocr', format); return true; }
  // le tableau montre encore cette seconde : on ne passe pas à la suivante avant lui, sinon on verrait 5:12, 5:11, 5:12 à chaque coup de sifflet
  // (marge : une lecture sautée ; si la lecture décroche, le chrono continue tout seul)
  const wait = Math.min(0.6, 1 / config.ocr.fps + 0.25), down = sp.direction === 'down';
  if (step === 1 && match.clock.running && match.clock.source === 'ocr' && (down ? t < lo + wait : t > hi - wait)) { clockSet(down ? lo + wait : hi - wait, true, 'ocr', format); broadcast(); }
  return false;
}

function fmtClock(v) {
  if (v.format === 'tenths') return v.seconds.toFixed(1);
  const s = Math.round(v.seconds); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

async function ocrTick() {
  if (ocrBusy || enReglage) return; ocrBusy = true;
  const t0 = Date.now();
  try {
    if (!hall() && !profiles.some((p) => p.repere)) throw new Error('Aucune salle calibrée sélectionnée');
    if (veille.figee(config.ocr.source)) throw new Error('L’image du tableau est figée : vérifie sa caméra'); // un vieux score ne doit pas effacer ce qui est noté à la main
    const buf = await grabImage(true), img = ocr.decodeJpeg(buf), profile = await salles.regarde(buf, img, Date.now());
    const etat = () => { const dit = salles.dit(Date.now(), (match.clock.running || match.home.score + match.away.score > 0) && `Score${(SPORTS[match.sport] || {}).direction === 'none' ? '' : ' et chrono'} à la main`); ocrState.status = match.ocrPaused ? 'en pause' : dit ? 'cherche' : 'actif'; ocrState.error = dit; };
    if (!profile) { ocrState.last = {}; etat(); return broadcastSoon(); } // le tableau n'est plus là : ne rien lire à côté, le chrono continue tout seul
    const foulsOn = !!publicFouls() && config.foulsAuto, zones = profile.zones.filter((z) => foulsOn || !ocr.isFoul(z));
    const { board, results } = ocr.readBoard(img, { ...profile, zones }); if (!salles.lit(profile, buf, img, board, results, Date.now())) { ocrState.last = {}; etat(); return broadcastSoon(); }
    const now = Date.now(), before = scores(), ran = match.clock.running, last = {}, lu = {}; let dirty = false;
    for (const z of zones) {
      const r = results[z.id]; if (!r) continue; lu[z.field] = r;
      last[z.field] = r.off ? '0' : r.ok ? (z.field === 'clock' && r.value ? fmtClock(r.value) : r.text) : (r.text || '—');
    }
    const live = !match.ocrPaused, neuf = tableau.lu(lu, now, { home: before.home, away: before.away, period: match.period, sec: clockNow(), joue: ran, fini: match.fini, pause: !live, fautes: (p) => foulsOn && { slot: foulAt(p), home: foulsOf('home', p), away: foulsOf('away', p) } });
    if (live) {
      if (neuf.clock && applyClock(neuf.clock.seconds, neuf.clock.format)) dirty = true;
      for (const f of ['home', 'away', 'period']) {
        if (neuf[f] === undefined) continue;
        if (f !== 'period' && neuf.zero && match[f].score && !(match.avantZero && now - match.avantZero.at < 10000)) match.avantZero = { ...before, at: now };
        if (applyField(f, neuf[f])) dirty = true;
      }
      if (neuf.repart) for (const s of [match.home, match.away]) s.fouls = (s.fouls || []).map((v, i) => (i === foulAt() ? v : 0)); // un autre match : les fautes des périodes de l'ancien n'y reviennent pas
      for (const side of Object.keys(neuf.fautes)) { setFouls(side, neuf.fautes[side]); dirty = true; }
      if (foulsOn && neuf.lisible && !zones.some(ocr.isFoul)) searchFouls(board, profile, now);
      salles.retient(profile, board, results, { home: match.home.score, away: match.away.score, period: match.period, clock: clockNow(), homeFouls: foulsOf('home'), awayFouls: foulsOf('away') }, now);
      salles.fouille({ zones }, board, now).catch(() => {});
    }
    lectures.vu({ buf, coins: profile.corners, zones, salle: profile.name }, lu, nombres(), now, live ? Object.fromEntries([...['home', 'away', 'period'].map((f) => [f, neuf[f]]), ...['home', 'away'].map((k) => [k + 'Fouls', neuf.fautes[k]])].filter(([, v]) => v !== undefined)) : {});
    const z = match.avantZero;
    if (z && ran) z.jeu = (z.jeu || 0) + Math.min(1000, now - ocrState.lastAt);
    if (z && match.home.score >= z.home && match.away.score >= z.away) match.avantZero = null; // la table a retapé le score
    if (match.fini && match.clock.running && !ran && !finalScreen()) match.fini = 0; // le chrono du tableau repart : un autre match
    ocrState.last = last; ocrState.lastAt = Date.now(); ocrState.ms = Date.now() - t0;
    etat();
    if (match.home.score > before.home || match.away.score > before.away) moments.point(before);
    if (dirty) changed('match'); else broadcastSoon();
  } catch (e) {
    ocrState.status = 'erreur'; ocrState.error = e.message; broadcastSoon();
  } finally { ocrBusy = false; }
}
// Salle réglée avant le premier panier, ou avant que l'appli sache lire les fautes : elle les cherche pendant le match, et demande une seule fois
// En attendant ta réponse, la question suit le tableau ; compteurs éteints, elle se retire : il n'y a rien à vérifier
function searchFouls(board, profile, now) {
  if (profile.noFouls) return;
  if (foulSeen && foulSeen.n >= 3) {
    const r = ocr.readZones(board, foulSeen.pair), [home, away] = foulSeen.pair.map(({ id }) => (r[id].off ? 0 : r[id].ok ? r[id].value : NaN)), vu = `${home}-${away}`; if (!(home + away >= 0)) return;
    foulSeen.fois = foulSeen.vu === vu ? foulSeen.fois + 1 : 1; foulSeen.vu = vu; if (foulSeen.fois >= (home + away ? 4 : 20)) ocrState.fautes = home + away ? { home, away } : null; return;
  }
  if (now - foulSearch < 4000) return; foulSearch = now;
  const pair = ocr.findFouls(board, profile.zones), same = pair && foulSeen && pair.every((z, i) => Math.abs(z.x + z.w / 2 - foulSeen.pair[i].x - foulSeen.pair[i].w / 2) < 0.02 && Math.abs(z.y - foulSeen.pair[i].y) < 0.03);
  foulSeen = pair && { pair: pair.map(({ text, ...z }) => ({ ...z, id: z.field })), n: same ? foulSeen.n + 1 : 1 };
}
let softTimer = null;
function broadcastSoon() { if (softTimer) return; softTimer = setTimeout(() => { softTimer = null; broadcast(); }, 1000); }

function scheduleOcr() {
  clearInterval(ocrTimer); ocrTimer = null;
  if (!config.ocr.enabled) { ocrState.status = 'arrêté'; ocrState.error = ''; return; }
  ocrTimer = setInterval(ocrTick, Math.round(1000 / config.ocr.fps));
}

// ---------- HTTP ----------
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.m4v': 'video/mp4', '.mov': 'video/quicktime', '.webm': 'video/webm', '.mkv': 'video/x-matroska', '.gif': 'image/gif', '.pdf': 'application/pdf' };

const { pipeline } = require('stream'); // ferme le fichier si le téléphone coupe la lecture
function sendFile(res, file, req, extra) {
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) { res.writeHead(404); return res.end('Introuvable'); }
    const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
    const head = Object.assign({ 'Content-Type': type, 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes' }, extra || {});
    const m = req && /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (m && (m[1] || m[2])) {
      let a = m[1] ? Number(m[1]) : Math.max(0, st.size - Number(m[2])), b = m[1] && m[2] ? Number(m[2]) : st.size - 1;
      b = Math.min(b, st.size - 1);
      if (a > b) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
      res.writeHead(206, Object.assign(head, { 'Content-Range': `bytes ${a}-${b}/${st.size}`, 'Content-Length': b - a + 1 }));
      return pipeline(fs.createReadStream(file, { start: a, end: b }), res, () => {});
    }
    res.writeHead(200, Object.assign(head, { 'Content-Length': st.size }));
    if (req && req.method === 'HEAD') return res.end();
    pipeline(fs.createReadStream(file), res, () => {});
  });
}
function json(res, code, obj) { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); }
function readBody(req, limit = 25e6) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > limit) { reject(new Error('Fichier trop lourd')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => { try { resolve(JSON.parse(Buffer.concat(chunks).toString() || '{}')); } catch (e) { reject(e); } });
  });
}
// un fichier reçu tel quel ; rien s'il est coupé en route ou s'il dépasse
const lisTout = (req, max) => new Promise((ok) => { const l = []; let n = 0; req.on('data', (c) => { n += c.length; if (n > max) { ok(null); req.destroy(); } else l.push(c); }); req.on('end', () => ok(Buffer.concat(l))); req.on('close', () => ok(null)); req.on('error', () => ok(null)); });
function dataUrlToBuffer(d) {
  const m = /^data:image\/(png|jpe?g|webp|svg\+xml);base64,(.+)$/.exec(d || '');
  if (!m) throw new Error('Image non reconnue');
  return { ext: m[1] === 'svg+xml' ? 'svg' : m[1].replace('jpeg', 'jpg'), buf: Buffer.from(m[2], 'base64') };
}

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) out.push({ name, ip: a.address });
  }
  // Les PC ont souvent des cartes réseau virtuelles (Hyper-V, WSL, VirtualBox, VMware, VPN…) que l'iPhone
  // ne peut pas joindre : on met en premier la vraie carte Wi-Fi / Ethernet.
  const VIRTUAL = /vethernet|hyper-v|wsl|virtualbox|vmware|vmnet|vbox|docker|loopback|npcap|bluetooth|tailscale|zerotier|hamachi|radmin|nordlynx|wireguard|openvpn|tap-|tun|vpn|virtual|pseudo/i;
  const rank = ({ name, ip }) => {
    let r = /wi-?fi|wlan|wireless|sans fil/i.test(name) ? 0 : /ethernet|^eth|^en/i.test(name) ? 1 : 2;
    if (VIRTUAL.test(name)) r += 10;
    if (/^192\.168\.(56|99)\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^169\.254\./.test(ip) || /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(ip) || /^25\./.test(ip)) r += 5;
    if (!/^(192\.168|10)\./.test(ip)) r += 1;
    return r;
  };
  return out.sort((a, b) => rank(a) - rank(b));
}

const PAGES = { '/': 'app.html', '/pc': 'pc.html', '/calibrage': 'calibrage.html', '/overlay': 'overlay.html', '/overlay/vertical': 'overlay.html', '/overlay/replay': 'replay.html' };
const lisPage = (f) => fs.readFileSync(path.join(PUBLIC, f), 'utf8');
// Une page de l'appli : telle quelle sur le PC, avec sa clé sur un appareil autorisé, et la page d'attente pour un inconnu.
// La clé est aussi dans l'icône de l'écran d'accueil (iOS lui donne une mémoire à part, vide) et dans la liaison en direct.
function sendPage(req, res, p) {
  const a = acces.page(req, p.startsWith('/overlay')); if (!a.cle) return a.ok ? sendFile(res, path.join(PUBLIC, PAGES[p])) : res.writeHead(403, { 'Content-Type': MIME['.html'], 'Cache-Control': 'no-store' }).end();
  const b = Buffer.from(lisPage(a.ok ? PAGES[p] : 'acces.html').replace('<html lang="fr"', `<html lang="fr" data-cle="${a.cle}" data-moi="${a.id || ''}"`).replace('/manifest.webmanifest?v=zapp', '/manifest.webmanifest?cle=' + a.cle));
  res.writeHead(a.ok ? 200 : 403, { 'Content-Type': MIME['.html'], 'Content-Length': b.length, 'Cache-Control': 'no-store', 'Set-Cookie': COOKIE(a.cle) }); res.end(b);
}
// Styles, polices et images de l'appli : rien de secret, servis à tous
const OUVERTES = { '/certificat': 'certificat.html', '/hors-ligne.html': 'hors-ligne.html' };
function publique(p) { const f = path.normalize(path.join(PUBLIC, OUVERTES[p] || p)); return f.startsWith(PUBLIC + path.sep) && (OUVERTES[p] || !f.endsWith('.html')) && fs.existsSync(f) && fs.statSync(f).isFile() ? f : ''; }
// L'appli ne s'affiche pas dans un autre site, et ses images n'y servent pas
const GARDE = { 'X-Frame-Options': 'SAMEORIGIN', 'Cross-Origin-Resource-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' };

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  let p; try { p = decodeURIComponent(url.pathname); } catch (e) { res.writeHead(400); return res.end('Adresse invalide'); }
  for (const k in GARDE) res.setHeader(k, GARDE[k]);
  try {
    if (!/^(GET|HEAD)$/.test(req.method) && foreign(req)) return json(res, 403, { error: 'Refusé' });
    if (req.method === 'GET' && PAGES[p]) return sendPage(req, res, p);
    // certificat à installer sur l'iPhone (seulement l'autorité, jamais de clé)
    if (req.method === 'GET' && p === '/tablo-certificat.cer') {
      if (!secure) { res.writeHead(404); return res.end('Certificat pas encore prêt'); }
      res.writeHead(200, { 'Content-Type': 'application/x-x509-ca-cert', 'Content-Disposition': 'attachment; filename="ZappMediaLive-certificat.cer"', 'Content-Length': secure.caDer.length, 'Cache-Control': 'no-store' });
      return res.end(secure.caDer);
    }
    // l'iPhone teste depuis la page http si le https est déjà accepté
    if (p === '/api/secure-ping') { res.writeHead(200, { 'Access-Control-Allow-Origin': '*', 'Content-Type': 'text/plain', 'Cache-Control': 'no-store' }); return res.end('ok'); }
    // l'icône de l'écran d'accueil s'ouvre avec la clé de l'appareil
    if (req.method === 'GET' && p === '/manifest.webmanifest') { const m = JSON.parse(lisPage('manifest.webmanifest')), k = url.searchParams.get('cle') || ''; if (CLE.test(k)) m.start_url = '/?cle=' + k; res.writeHead(200, { 'Content-Type': MIME['.webmanifest'], 'Cache-Control': 'no-store' }); return res.end(JSON.stringify(m)); }
    const f = req.method === 'GET' && publique(p); if (f) return sendFile(res, f);
    const securePort = secure && !secure.failed ? secure.port : 0;
    if (!acces.sait(req)) return req.method === 'GET' && p === '/api/info' ? json(res, 200, { port: config.port, securePort, preuves: acces.preuves(req) }) : json(res, 403, { error: 'Cet appareil n’est pas autorisé' }); // de quoi savoir que le PC répond, rien de plus
    // ---------- À partir d'ici : le PC et les appareils autorisés ----------
    if (req.method === 'GET' && p.startsWith('/images/')) return sendFile(res, path.join(UPLOADS, path.basename(p)), null, p.endsWith('.svg') ? { 'Content-Security-Policy': "sandbox; default-src 'none'; style-src 'unsafe-inline'; img-src data:" } : null);
    // aperçu : seulement la scène à l'antenne ou l'une des 3 caméras
    if (req.method === 'GET' && p.startsWith('/api/vue/')) {
      const big = p.endsWith('-g'), k = p.slice(9).replace(/-g$/, ''), cam = /^[0-2]$/.test(k) ? config.cameras[k] : null, scene = k === 'direct' ? obsState.current : cam && cam.scene;
      if (!obs.connected || !scene) { res.writeHead(404, { 'Cache-Control': 'no-store' }); return res.end(); }
      try {
        const buf = await vue.get(scene, k === 'direct' ? { width: big ? 1280 : 720, quality: big ? 72 : 65, maxAge: 800 } : { width: big ? 480 : 256, quality: 60, maxAge: 1800 });
        res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Content-Length': buf.length, 'Cache-Control': 'no-store' }); return res.end(buf);
      } catch (e) { res.writeHead(503, { 'Cache-Control': 'no-store' }); return res.end(); }
    }
    if (req.method === 'GET' && p === '/api/cameras') { try { return json(res, 200, await cameras.choices()); } catch (e) { return json(res, 400, { error: e.message }); } }
    if (req.method === 'GET' && p === '/api/info') {
      const ips = lanAddresses();
      const links = ips.map((a) => ({ ...a, url: `http://${a.ip}:${config.port}/`, ajout: `http://${a.ip}:${config.port}/?cle=${acces.qr}` })); // la clé du QR code change à chaque lancement
      for (const l of links) l.qr = await QRCode.toDataURL(l.ajout, { margin: 1, width: 320, color: { dark: '#081226', light: '#FFFFFF' } });
      const qr = links.length ? links[0].qr : '';
      return json(res, 200, { port: config.port, links, qr, pid: process.pid, securePort });
    }
    if (req.method === 'GET' && p === '/api/qr') {
      return json(res, 200, { qr: await QRCode.toDataURL(url.searchParams.get('u') || '', { margin: 1, width: 320 }) });
    }
    // Les erreurs de lecture : les images du tableau, et de quoi en faire une seule à envoyer
    if (req.method === 'GET' && p === '/api/lectures') {
      const x = planche(lectures.liste); if (!x) return json(res, 404, { error: 'Aucune image gardée' }); const { donnees, ...reste } = x, l = lectures.publicState();
      return json(res, 200, { ...reste, version: VERSION.name, images: x.images.map((i) => ({ ...l.find((e) => e.id === i.id), ...i, src: `/api/lectures/${i.id}.jpg` })), code: { ...x.code, src: await dessineCode(x) } });
    }
    if (req.method === 'GET' && p.startsWith('/api/lectures/')) { const f = lectures.fichier(path.basename(p)); if (f) return sendFile(res, f); res.writeHead(404); return res.end('Introuvable'); }
    if (req.method === 'GET' && p === '/api/ocr/source.jpg') {
      const buf = await grabImage();
      res.writeHead(200, { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' });
      return res.end(buf);
    }
    if (req.method === 'POST' && p === '/api/ocr/analyze') {
      const { profile, photo } = await readBody(req), salle = profiles.find((p) => p.id === profile.id), { img } = photo && salle && salle.repere ? { img: ocr.decodeJpeg(salles.photoDe(salle).buf) } : await vueReglage(profile.corners); // photo : la caméra ne voit pas ce tableau, on lit celle de son réglage
      const { board, results } = ocr.readBoard(img, { ...profile, zones: Salles.connues(profile.zones, Salles.meme(profile, salle) && salle) }); // un coin déplacé : la place de ses chiffres a changé
      const out = {};
      for (const [id, r] of Object.entries(results)) {
        if (r.error) { out[id] = { error: r.error }; continue; }
        out[id] = { text: r.text, ok: r.ok, off: r.off, value: r.value, digits: r.digits.map((d) => ({ box: d.box, digit: d.digit, feat: d.feat })) };
        if (r.mask) Object.assign(out[id], { threshold: r.threshold, shear: r.shear, size: r.size, mask: 'data:image/jpeg;base64,' + Buffer.from(ocr.maskToJpeg(r)).toString('base64') }); else out[id].traits = true; // lu trait par trait : ni couleur, ni seuil
      }
      return json(res, 200, { board: jpeg64(board, 85), results: out });
    }
    if (req.method === 'POST' && p === '/api/ocr/autodetect') {
      const { corners } = await readBody(req), { id, board } = await vueReglage(corners);
      return json(res, 200, { image: id, board: jpeg64(board, 85), found: await ocr.doucement(ocr.detecte(board, { fouls: !!publicFouls() })) });
    }
    // Une nouvelle image du tableau (ou la même, image), sans rien chercher : les cadres sont déjà posés. zones : ce qu'on y lit maintenant ; avant : les coins d'où viennent ces cadres, s'ils ont été repris
    if (req.method === 'POST' && p === '/api/ocr/image') { const { corners, zones, image, avant } = await readBody(req), { id, board } = await vueReglage(corners, image); return json(res, 200, { image: id, board: jpeg64(board, 85), ...(zones && { lus: await ocr.doucement(ocr.relit(board, avant ? Salles.suivent(zones, avant, corners) : zones)) }) }); }
    // Une salle déjà réglée, à corriger : son tableau, où il est, et ce qu'on y lit. photo : c'est celle de son réglage, la caméra ne le voit pas
    if (req.method === 'POST' && p === '/api/ocr/salle') { const { id } = await readBody(req), salle = profiles.find((p) => p.id === id); if (!salle) return json(res, 404, { error: 'Salle introuvable' }); const v = await vueSalle(salle); return json(res, 200, { salle, image: v.id, corners: v.coins, board: jpeg64(v.board, 85), photo: v.photo, lus: await ocr.doucement(ocr.relit(v.board, salle.zones)) }); }
    // Un cadre posé à la main : qu'y lit-on ? vrai : ce que le tableau y affiche, dit par celui qui règle ; point : posé d'un simple clic, à cet endroit ; zones : les autres cadres
    if (req.method === 'POST' && p === '/api/ocr/cadre') {
      const { corners, cadre: c, role, zones, vrai, image, point } = await readBody(req), { x, y, w, h } = c || {}; if (![x, y, w, h].every(Number.isFinite) || !ROLES.includes(role)) throw new Error('Ce cadre est illisible');
      const a = Math.max(0, x), b = Math.max(0, y), ici = { x: a, y: b, w: Math.min(1, x + w) - a, h: Math.min(1, y + h) - b }; if (ici.w < 0.01 || ici.h < 0.02) throw new Error('Ce cadre est trop petit');
      const vue = await vueReglage(corners, image), d = await ocr.doucement(ocr.cale(vue.board, ici, role, (zones || []).filter((z) => z && z.grille), String(vrai || '').slice(0, 8), Array.isArray(point) && point.length === 2 && point.every(Number.isFinite) ? point : null));
      return json(res, 200, { ...d, image: vue.id, ...(vue.id !== image && { board: jpeg64(vue.board, 85) }) });
    }
    if (req.method === 'POST' && p === '/api/ocr/test-image') {
      const body = await readBody(req, 40e6);
      const { buf } = dataUrlToBuffer(body.dataUrl);
      // on réencode en JPEG pour le décodeur (PNG accepté côté navigateur via canvas)
      fs.writeFileSync(path.join(DATA, 'image-test.jpg'), buf);
      config.ocr.useTestImage = true; changed('config');
      return json(res, 200, { ok: true });
    }
    if ((req.method === 'POST' || req.method === 'GET') && p === '/api/ad/upload') {
      // GET : « peux-tu recevoir ce fichier ? », demandé avant l'envoi. POST : envoi brut (vidéos lourdes), écrit directement sur le disque
      const ext = String(url.searchParams.get('ext') || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const VIDEO = ['mp4', 'mov', 'm4v', 'webm', 'mkv'], IMAGE = ['jpg', 'jpeg', 'png', 'webp'];
      if (![...VIDEO, ...IMAGE].includes(ext)) return json(res, 400, { error: 'Format non pris en charge (MP4, MOV, WEBM, JPG, PNG)' });
      const place = await libre(ADS_DIR) - RESERVE, refus = (n) => (n > AD_MAX ? [413, { error: 'Fichier trop lourd (1,5 Go max)' }] : n > place ? [507, { error: PLEIN }] : null);
      if (req.destroyed) return; // coupé pendant la mesure
      const non = refus(Number(url.searchParams.get('taille') || req.headers['content-length']) || 0);
      if (non || req.method === 'GET') { req.resume(); return json(res, ...(non || [200, { ok: true }])); }
      const id = uid(), file = `${id}.${ext}`, dest = path.join(ADS_DIR, file);
      const out = fs.createWriteStream(dest);
      let size = 0, failed = false; uploads++; res.on('close', () => { uploads--; });
      const rate = (code, e) => { if (failed) return; failed = true; req.unpipe(out); out.destroy(); fs.unlink(dest, () => {}); req.resume(); json(res, code, e); }; // on lit la fin sans la garder : le téléphone reçoit la réponse
      req.on('data', (c) => { size += c.length; const r = refus(size); if (r) rate(...r); });
      req.pipe(out);
      // envoi coupé (Wi-Fi, Safari mis en veille) : on ferme et on efface le morceau reçu
      const abort = () => { if (failed || req.complete) return; failed = true; out.destroy(); fs.unlink(dest, () => {}); };
      req.on('aborted', abort); req.on('error', abort); res.on('close', () => { if (!res.writableEnded) abort(); });
      out.on('finish', () => {
        if (failed) return;
        const ad = { id, file, name: String(url.searchParams.get('name') || 'Pub').slice(0, 40), type: VIDEO.includes(ext) ? 'video' : 'image', duration: 10, thumb: '', size };
        if (ad.type === 'image') ad.thumb = `/pubs/${file}`;
        ads.push(ad); changed('ads');
        json(res, 200, ad);
      });
      out.on('error', (e) => rate(...(e.code === 'ENOSPC' ? [507, { error: PLEIN }] : [500, { error: e.message }])));
      return;
    }
    // Le score final avec ta photo. GET : ce qui se pose dessus, en story et en publication (id : une carte déjà faite, même d'un autre match). POST : l'image finie, telle que l'écran l'a montrée
    if (req.method === 'GET' && p === '/api/carte') {
      const id = url.searchParams.get('id'), c = clips.list.find((x) => x.id === id); if (id && !(c && c.job)) return json(res, 404, { error: 'Cette carte est trop ancienne : ses équipes ne sont plus connues' });
      return json(res, 200, await clips.carte(id ? refaire(c.job) : finalJob()));
    }
    if (req.method === 'POST' && p === '/api/carte') {
      const poids = Number(req.headers['content-length']) || CARTE_MAX, non = poids > CARTE_MAX ? [413, { error: 'Image trop lourde' }] : poids > await libre(clips.dir) - RESERVE ? [507, { error: PLEIN }] : null;
      if (non) { req.resume(); return json(res, ...non); }
      const q = (k) => url.searchParams.get(k) || '', buf = await lisTout(req, CARTE_MAX); if (!buf) return; // Wi-Fi coupé pendant l'envoi : rien n'est gardé
      try { const { clip, job } = await clips.photo(q('cle'), q('f'), buf, q('remplace')); compte(job); return json(res, 200, { id: clip.id, file: clip.file }); } catch (e) { return json(res, e.code === 'ENOSPC' ? 507 : e.code > 0 ? e.code : 500, { error: e.code === 'ENOSPC' ? PLEIN : e.message }); }
    }
    if (req.method === 'GET' && p.startsWith('/pubs/')) return sendFile(res, path.join(ADS_DIR, path.basename(p)), req);
    if ((req.method === 'GET' || req.method === 'HEAD') && p.startsWith('/clips/')) {
      const name = path.basename(decodeURIComponent(p));
      const dl = url.searchParams.has('dl') ? { 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"` } : null;
      return sendFile(res, path.join(clips.dir, name), req, dl);
    }
    if ((req.method === 'GET' || req.method === 'HEAD') && /^\/bilans\/\d+\/[^/\\]+$/.test(p)) {
      const [, , id, name] = p.split('/');
      const dl = url.searchParams.has('dl') ? { 'Content-Disposition': `attachment; filename="${name.replace(/[^\w.-]/g, '_')}"` } : null;
      return sendFile(res, path.join(bilans.dir, id, path.basename(name)), req, dl);
    }
    if (req.method === 'GET' && p === '/api/clips/zip') {
      const ids = String(url.searchParams.get('ids') || '').split(',');
      const files = clips.list.filter((c) => ids.includes(c.id) && c.status === 'prêt').map((c) => path.join(clips.dir, c.file)).filter((f) => fs.existsSync(f));
      if (!files.length) return json(res, 404, { error: 'Aucun clip à enregistrer' });
      try { await sendZip(res, `clips-${new Date().toISOString().slice(0, 10)}-${files.length}.zip`, files); } catch (e) { if (res.headersSent) res.destroy(); else json(res, 400, { error: e.message }); }
      return;
    }
    if (req.method === 'POST' && p === '/api/clips/open') {
      const cmdl = process.platform === 'win32' ? ['explorer', [clips.dir]] : process.platform === 'darwin' ? ['open', [clips.dir]] : ['xdg-open', [clips.dir]];
      try { require('child_process').spawn(cmdl[0], cmdl[1], { detached: true, stdio: 'ignore' }).unref(); } catch (e) { /* pas d'explorateur */ }
      return json(res, 200, { dir: clips.dir });
    }
    if (req.method === 'POST' && p === '/api/upload') {
      const body = await readBody(req, 15e6);
      const { ext, buf } = dataUrlToBuffer(body.dataUrl);
      const name = `${uid()}.${ext}`;
      fs.writeFileSync(path.join(UPLOADS, name), buf);
      return json(res, 200, { url: `/images/${name}` });
    }
    if (req.method === 'GET' && p === '/api/profile') {
      const pr = profiles.find((x) => x.id === url.searchParams.get('id'));
      return pr ? json(res, 200, pr) : json(res, 404, { error: 'Salle introuvable' });
    }
    if (req.method === 'POST' && p === '/api/cmd') {
      const body = await readBody(req);
      await handle(body);
      return json(res, 200, { ok: true });
    }
    res.writeHead(404); res.end('Introuvable');
  } catch (e) {
    json(res, 500, { error: e.message });
  }
});

// Un site web ouvert sur le PC ou le téléphone ne doit pas pouvoir piloter l'appli (couper un direct, changer le score)
function foreign(req) {
  const o = req.headers.origin; if (!o) return false;
  try { return new URL(o).host !== req.headers.host; } catch (e) { return true; }
}
const seen = new Set(); // actions déjà reçues (numéros donnés par les pages)
function onSocket(ws, req) {
  ws.on('error', () => ws.terminate()); // message trop gros ou abîmé : on raccroche, sans déranger le direct
  if (foreign(req)) return ws.close(4403, 'Origine refusée');
  const a = acces.sait(req); if (a) { acces.vu(a.x); if (a.x && machine(req)) ws.send(JSON.stringify(BIENVENUE)); joint(ws, a.id); } else acces.attend(ws, req, (x) => joint(ws, x.id));
}
function joint(ws, appareil) {
  ws.appareil = appareil; clients.add(ws); if (appareil) broadcast(); // la liste des appareils dit qui est là
  ws.send(JSON.stringify({ type: 'state', state: publicState() }));
  ws.on('message', async (raw) => {
    let msg; try { msg = JSON.parse(raw); } catch (e) { return; }
    if (!msg || typeof msg !== 'object' || !clients.has(ws)) return; // retiré : même s'il ne raccroche pas, on ne l'écoute plus
    if (msg.type === 'ping') return ws.send(JSON.stringify({ type: 'pong', t: msg.t, now: Date.now() }));
    if (msg.type === 'hello') { updater.works(); ws.role = String(msg.role || ''); if (ws.role === 'app') ws.send(JSON.stringify({ type: 'level', v: direct.sent })); return broadcast(); }
    if (msg.type === 'cmd') {
      if (msg.msgId) {
        ws.send(JSON.stringify({ type: 'ack', msgId: msg.msgId }));
        if (seen.has(msg.msgId)) return; seen.add(msg.msgId); if (seen.size > 2000) seen.delete(seen.values().next().value);
      }
      try { await handle(msg); } catch (e) { ws.send(JSON.stringify({ type: 'error', message: e.message })); }
    }
  });
  ws.on('close', () => { clients.delete(ws); broadcast(); });
}
// La liaison ne porte que de petits messages (images et vidéos ont leurs propres adresses). Au-delà, rien n'est lu : un inconnu ne doit pas pouvoir remplir la mémoire du PC.
const relie = (s) => new WebSocketServer({ server: s, path: '/ws', maxPayload: 256 * 1024 }).on('connection', onSocket).on('error', () => {}); // port déjà pris : traité par start()
relie(server);

// ---------- https (partage des clips en 1 geste, écran allumé) ----------
// Même appli sur le port suivant (8788), avec le certificat local de l'appli.
const CERT_DIR = path.join(DATA, 'certificat');
let secure = null, secureIps = '';
function certIps() { return lanAddresses().map((a) => a.ip); }
function startSecure() {
  try {
    const ips = certIps(), c = ensureCerts(CERT_DIR, ips);
    secureIps = JSON.stringify(ips.slice().sort());
    secure = { port: config.port + 1, caDer: c.caDer, server: https.createServer({ key: c.key, cert: c.cert }, server.listeners('request')[0]) };
    relie(secure.server);
    secure.server.on('error', (e) => { console.log('  [info] https indisponible : ' + e.message); secure.failed = true; });
    secure.server.listen(secure.port, '0.0.0.0');
    // le PC change de réseau : nouveau certificat pour la nouvelle adresse, sans redémarrer
    setInterval(() => {
      const now = JSON.stringify(certIps().sort());
      if (now === secureIps || secure.failed) return;
      try { const n = ensureCerts(CERT_DIR, certIps()); secure.server.setSecureContext({ key: n.key, cert: n.cert }); secureIps = now; } catch (e) { /* on réessaiera */ }
    }, 30000).unref();
  } catch (e) { console.log('  [info] https indisponible : ' + e.message); }
}

function start() {
  return new Promise((resolve, reject) => {
    server.once('error', (e) => { if (e.code === 'EADDRINUSE') updater.works(); reject(e); });
    server.listen(config.port, '0.0.0.0', () => {
      applyObsAuto();
      obs.configure(config.obs);
      scheduleOcr();
      startSecure();
      updater.start(!process.env.TABLO_RESTARTED);
      resolve({ port: config.port, links: lanAddresses() });
    });
  });
}

module.exports = { start, server, DATA };
