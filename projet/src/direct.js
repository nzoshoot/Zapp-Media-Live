'use strict';
// ZAPP MEDIA LIVE — direct sécurisé : lancer et arrêter la diffusion ou l'enregistrement d'OBS depuis
// l'iPhone, surveiller la connexion, le PC, le disque et le son, et prévenir avant que le public ne s'en rende compte.
const TICK = Number(process.env.TABLO_HEALTH_MS) || 2000;
const SILENCE_MS = Number(process.env.TABLO_SILENCE_MS) || 15000;
const WINDOW = 5;          // mesures gardées : environ 10 s
const SILENCE_DB = -60;    // une salle, même calme, est au-dessus dès qu'un micro est ouvert
const DISK_MB = 5000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const db = (mul) => (mul > 0.00001 ? 20 * Math.log10(mul) : -100);

class Direct {
  constructor({ obs, onChange, onLevel, inPlayback, place, cameras }) {
    this.cameras = cameras || (() => []); this.obs = obs; this.onChange = onChange; this.place = place; this.onLevel = onLevel || (() => {}); this.inPlayback = inPlayback || (() => false);
    this.state = { stream: false, record: false, busy: '', service: '', net: '', pc: '', disk: 0, diskLow: false, kbps: 0, lost: 0, sound: '', stopped: 0 };
    this.samples = []; this.bad = {}; this.asked = 0; this.reset();
    obs.on('event', (type, d) => {
      if (type === 'StreamStateChanged' || type === 'RecordStateChanged') this.tick();
      if (type === 'StreamStateChanged' && /STOPPED/.test(d.outputState || '')) this.streamStopped();
    });
    obs.on('meters', (inputs) => this.meters(inputs));
    obs.on('connected', () => { this.reset(); this.readService(); this.tick(); });
    obs.on('status', () => { if (!obs.connected) { this.reset(); this.set({ stream: false, record: false, net: '', pc: '', sound: '', kbps: 0, lost: 0 }); } });
    setInterval(() => { if (obs.connected) this.tick(); }, TICK).unref();
    setInterval(() => this.soundTick(), 200).unref();
  }

  reset() { this.diskAt = 0; this.samples = []; this.bad = {}; this.peak = -100; this.heardAt = Date.now(); this.metersAt = 0; this.hot = []; this.sent = null; }
  set(patch) {
    let dirty = false;
    for (const k of Object.keys(patch)) if (this.state[k] !== patch[k]) { this.state[k] = patch[k]; dirty = true; }
    if (dirty) this.onChange();
  }

  // ---------- Lancer, arrêter ----------
  // Nom de la plateforme réglée dans OBS. La clé de diffusion n'est jamais gardée ni envoyée aux téléphones.
  async readService() {
    let service = '', key = false;
    try {
      const r = await this.obs.call('GetStreamServiceSettings'), s = r.streamServiceSettings || {};
      service = /custom/.test(r.streamServiceType || '') ? 'Serveur personnalisé' : String(s.service || '').slice(0, 40); key = !!s.key;
    } catch (e) { /* OBS occupé */ }
    this.set({ service }); return key;
  }

  async start({ stream, record }) {
    if (!this.obs.connected) throw new Error('OBS n’est pas ouvert sur le PC');
    if (this.state.busy) throw new Error('Déjà en cours, patiente quelques secondes');
    this.set({ busy: stream ? 'start' : 'record', stopped: 0 });
    try {
      if (stream) {
        const on = await this.obs.call('GetStreamStatus');
        if (!on.outputActive) await this.startStream();
      }
      if (record) {
        const r = await this.obs.call('GetRecordStatus');
        if (!r.outputActive) {
          let ok = true; try { await this.obs.call('StartRecord'); ok = await this.wait('GetRecordStatus', true, 5000); } catch (e) { ok = false; }
          if (!ok) throw new Error((stream ? 'Le direct est lancé, mais ' : '') + 'OBS n’a pas pu enregistrer : vérifie le dossier dans Paramètres, puis Sortie');
        }
      }
    } finally { this.set({ busy: '' }); this.tick(); }
  }

  async startStream() {
    this.failed = false; this.starting = true;
    try {
      await this.obs.call('StartStream', {}, 15000);
      for (const end = Date.now() + 15000; Date.now() < end && !this.failed; await sleep(300)) {
        const s = await this.obs.call('GetStreamStatus').catch(() => ({}));
        if (s.outputActive && !s.outputReconnecting) return;
      }
    } catch (e) { /* expliqué juste après */ } finally { this.starting = false; }
    const key = await this.readService();
    throw new Error(key ? 'OBS n’a pas confirmé le direct : regarde le message affiché sur le PC'
      : 'OBS n’a pas pu lancer le direct : règle ta plateforme dans OBS, Paramètres, puis Stream');
  }

  async stop(what) {
    if (!this.obs.connected) throw new Error('OBS n’est pas ouvert sur le PC');
    if (this.state.busy) throw new Error('Déjà en cours, patiente quelques secondes');
    const [ask, status] = what === 'record' ? ['StopRecord', 'GetRecordStatus'] : ['StopStream', 'GetStreamStatus'];
    this.asked = Date.now(); this.set({ busy: 'stop' });
    try {
      const on = await this.obs.call(status); if (!on.outputActive) return;
      await this.obs.call(ask, {}, 15000);
      if (!await this.wait(status, false, 15000)) throw new Error('OBS n’a pas confirmé l’arrêt : vérifie sur le PC');
    } finally { this.asked = Date.now(); this.set({ busy: '' }); this.tick(); }
  }

  async wait(status, want, ms) {
    for (const end = Date.now() + ms; Date.now() < end; await sleep(250)) {
      const s = await this.obs.call(status).catch(() => null); if (s && !!s.outputActive === want) return true;
    }
    return false;
  }

  // Arrêt que personne n'a demandé depuis l'appli : coupure définitive, ou bouton d'OBS touché sur le PC
  streamStopped() {
    if (this.starting) { this.failed = true; return; }
    if (this.state.busy === 'stop' || Date.now() - this.asked < 5000) return;
    this.set({ stopped: Date.now() });
  }
  ack() { this.set({ stopped: 0 }); }

  // ---------- Santé de la diffusion ----------
  async tick() {
    if (this.reading) { this.again = true; return; } this.reading = true;
    try {
      const s = await this.obs.call('GetStreamStatus'), r = await this.obs.call('GetRecordStatus');
      const stream = !!s.outputActive, record = !!r.outputActive;
      if (!stream && !record) {
        this.samples = []; this.bad = {}; this.set({ stream, record, net: '', pc: '', kbps: 0, lost: 0 });
        if (Date.now() - this.diskAt > 10 * TICK) { this.diskAt = Date.now(); await this.disk(await this.obs.call('GetStats').catch(() => ({}))); } // le savoir avant de lancer
        return;
      }
      if (stream && this.state.stopped) this.state.stopped = 0;
      const g = await this.obs.call('GetStats').catch(() => ({}));
      const now = { t: Date.now(), bytes: s.outputBytes || 0, skip: s.outputSkippedFrames || 0, total: s.outputTotalFrames || 0, enc: g.outputSkippedFrames || 0, encT: g.outputTotalFrames || 0, ren: g.renderSkippedFrames || 0, renT: g.renderTotalFrames || 0 };
      const last = this.samples[this.samples.length - 1];
      if (last && (now.bytes < last.bytes || now.total < last.total)) this.samples = []; // nouveau direct
      if (last && now.t - last.t < TICK / 2) { this.set({ stream, record }); return; }   // appel rapproché : pas une mesure
      this.samples.push(now); if (this.samples.length > WINDOW + 1) this.samples.shift();
      const a = this.samples[0], pct = (n, t) => (now[t] > a[t] ? (100 * (now[n] - a[n])) / (now[t] - a[t]) : 0), full = this.samples.length >= 3;
      const kbps = now.t > a.t ? Math.round((8 * (now.bytes - a.bytes)) / (now.t - a.t) / 50) * 50 : 0, lost = Math.round(pct('skip', 'total') * 10) / 10;
      const stuck = stream && full && now.bytes === this.samples[this.samples.length - 3].bytes; // plus rien ne part depuis deux mesures
      const net = !stream ? '' : s.outputReconnecting || stuck ? 'coupé' : this.hold('net', full && (lost >= 1 || s.outputCongestion > 0.7)) ? 'faible' : 'ok';
      const pc = this.hold('pc', full && (pct('enc', 'encT') >= 2 || pct('ren', 'renT') >= 3)) ? 'lent' : 'ok';
      this.set({ stream, record, net, pc, kbps: stream ? kbps : 0, lost: stream ? lost : 0 }); await this.disk(g);
    } catch (e) { /* OBS occupé : prochaine mesure */ } finally {
      this.reading = false; if (this.again) { this.again = false; setTimeout(() => this.obs.connected && this.tick(), 60); }
    }
  }

  // Le plus petit des deux disques : celui où OBS enregistre, celui de l'appli (clips, pubs)
  async disk(g) {
    const mo = Math.min(g.availableDiskSpace > 0 ? g.availableDiskSpace : Infinity, await this.place() / 1e6);
    this.set(mo === Infinity ? { disk: 0, diskLow: false } : { disk: Math.round(mo / 1000), diskLow: mo < DISK_MB });
  }

  // Deux mesures mauvaises de suite pour alerter, quatre bonnes pour rassurer : pas d'alerte qui clignote
  hold(k, bad) {
    const h = this.bad[k] = this.bad[k] || { n: 0, on: false };
    h.n = bad ? Math.max(1, h.n + 1) : Math.min(-1, h.n - 1);
    if (h.n >= 2) h.on = true; if (h.n <= -4) h.on = false;
    return h.on;
  }

  // ---------- Son ----------
  // OBS envoie le niveau de chaque source à l'antenne, après volume et coupure : ce que le public entend.
  meters(inputs) {
    this.metersAt = Date.now();
    let m = 0; for (const i of inputs || []) for (const ch of i.inputLevelsMul || []) m = Math.max(m, Number(ch[1]) || 0);
    this.peak = Math.max(this.peak, db(m));
  }
  soundTick() {
    const now = Date.now();
    if (now - this.metersAt > 3000) { this.heardAt = now; if (this.sent !== null) { this.sent = null; this.onLevel(null); } return this.set({ sound: '' }); }
    const v = Math.max(-100, Math.min(6, Math.round(this.peak))), raw = this.peak; this.peak = -100;
    if (v > SILENCE_DB || this.inPlayback()) this.heardAt = now;
    if (raw >= -0.2) this.hot.push(now); this.hot = this.hot.filter((t) => now - t < 10000);
    if (v !== this.sent) { this.sent = v; this.onLevel(v); }
    this.set({ sound: now - this.heardAt > SILENCE_MS ? 'muet' : this.hot.length >= 12 ? 'sature' : 'ok' });
  }

  // Tout ce qui ne va pas, la chose la plus grave d'abord : fermer une alerte ne cache pas les suivantes
  alerts() {
    const s = this.state, live = s.stream || s.record, l = [], cams = live ? this.cameras() : [], voir = (niveau) => l.push(...cams.filter((a) => a.level === niveau));
    if (s.stream && s.net === 'coupé') l.push({ key: 'coupe', level: 'ko', text: 'Connexion coupée', help: 'OBS essaie de se reconnecter tout seul. Vérifie le Wi-Fi ou le partage de connexion du PC.' });
    if (s.stopped) l.push({ key: 'arret', level: 'ko', text: 'Le direct s’est arrêté', help: 'Personne ne l’a arrêté depuis l’appli. Vérifie internet sur le PC, puis relance-le.' });
    voir('ko');
    if (live && s.sound === 'muet') l.push({ key: 'muet', level: 'ko', text: 'Aucun son dans le direct', help: 'Vérifie que le micro est branché, allumé, et qu’il n’est pas coupé dans OBS.' });
    if (s.stream && s.net === 'faible') l.push({ key: 'faible', level: 'warn', text: 'Connexion trop faible', help: 'Des images se perdent : rapproche le PC de la box ou passe en câble.' });
    voir('warn');
    if (live && s.pc === 'lent') l.push({ key: 'pc', level: 'warn', text: 'Le PC n’arrive plus à suivre', help: 'L’image saccade. Ferme les autres logiciels ouverts sur le PC.' });
    if (live && s.diskLow) l.push({ key: 'disque', level: 'warn', text: 'Disque presque plein', help: `Il reste ${s.disk ? s.disk + ' Go' : 'moins de 1 Go'} sur le PC pour l’enregistrement et les replays.` });
    if (live && s.sound === 'sature') l.push({ key: 'sature', level: 'warn', text: 'Le son sature', help: 'Baisse un peu le volume du micro dans OBS.' });
    return l;
  }
  publicState() { const alerts = this.alerts(); return { ...this.state, alerts, alert: alerts[0] || null }; }
}

module.exports = { Direct, db };
