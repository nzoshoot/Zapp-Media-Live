'use strict';
// ZAPP MEDIA LIVE — replays, ralentis et pubs pilotés dans OBS.
// L'appli crée elle-même dans OBS deux scènes (« ZAPP LIVE · Replay », « ZAPP LIVE · Pub ») et leurs sources,
// joue le média demandé puis revient tout seul à la scène d'avant.
const path = require('path');
const fs = require('fs');

const P = 'ZAPP LIVE · ';
const SC_REPLAY = P + 'Replay';
const SC_AD = P + 'Pub';
const IN_REPLAY = P + 'Média replay';
const IN_REPLAY_OV = P + 'Habillage replay';
const IN_AD_VIDEO = P + 'Pub vidéo';
const IN_AD_IMAGE = P + 'Pub image';
const IN_OVERLAY = P + 'Habillage';
const INTERNAL = [SC_REPLAY, SC_AD];
// Ancien nom de l'appli (TABLO) : les scènes et sources déjà créées dans OBS sont renommées, rien n'est recréé.
const LEGACY = (n) => n.replace(/^TABLO /, P);
const isInternalName = (n) => /^(ZAPP LIVE · |TABLO )/.test(n || '');
async function migrateNames(obs) {
  try {
    const { scenes } = await obs.call('GetSceneList');
    const names = scenes.map((x) => x.sceneName);
    for (const old of ['TABLO Replay', 'TABLO Pub']) {
      if (names.includes(old) && !names.includes(LEGACY(old))) await obs.call('SetSceneName', { sceneName: old, newSceneName: LEGACY(old) }).catch(() => {});
    }
    const { inputs } = await obs.call('GetInputList');
    const have = inputs.map((i) => i.inputName);
    for (const old of ['TABLO Média replay', 'TABLO Habillage replay', 'TABLO Pub vidéo', 'TABLO Pub image', 'TABLO Habillage']) {
      if (have.includes(old) && !have.includes(LEGACY(old))) await obs.call('SetInputName', { inputName: old, newInputName: LEGACY(old) }).catch(() => {});
    }
  } catch (e) { /* OBS indisponible : on réessaiera à la prochaine connexion */ }
}
const COVER_MS = 1900; // temps que met le volet à couvrir l'écran (public/js/wipe.js)
const LEAD_MS = 1300; // le volet met ce temps à découvrir l'image : l'action démarre un peu avant, rien n'est caché

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Playback {
  constructor({ obs, config, port, onChange, getReplay, overlayName }) {
    this.overlayName = overlayName || (() => IN_OVERLAY);
    this.getReplay = getReplay || (() => config.replay);
    this.obs = obs; this.config = config; this.port = port; this.onChange = onChange;
    this.state = { kind: '', label: '', phase: '', startedAt: 0, endsAt: 0, error: '' };
    this.returnScene = ''; this.timer = null; this.token = 0; this.ready = false;
    this.replayBuffer = { active: false, error: '' };
    obs.on('event', (type, data) => this.onEvent(type, data));
    obs.on('connected', () => { this.ready = false; this.ensureSetup().catch(() => {}); });
    // OBS coupé : on libère tout de suite la lecture en cours
    obs.on('status', () => {
      if (!obs.connected) { this.ready = false; this.replayBuffer.active = false; if (this.state.kind) { clearTimeout(this.timer); this.token++; this.set({ kind: '', label: '', phase: '', startedAt: 0, endsAt: 0, error: 'Connexion OBS perdue pendant la lecture' }); } }
    });
  }

  set(patch) {
    if (patch.kind === '' && this.aired) { this.aired = false; this.endedAt = Date.now(); if (this.state.kind === 'ad') this.lastFile = ''; }
    Object.assign(this.state, patch); this.onChange();
  }

  // ---------- Mise en place dans OBS ----------
  async ensureSetup() {
    const obs = this.obs;
    await migrateNames(obs);
    const video = await obs.call('GetVideoSettings');
    const W = video.baseWidth || 1920, H = video.baseHeight || 1080;
    const { scenes } = await obs.call('GetSceneList');
    const names = scenes.map((s) => s.sceneName);
    for (const sc of INTERNAL) if (!names.includes(sc)) await obs.call('CreateScene', { sceneName: sc });
    const { inputs } = await obs.call('GetInputList');
    const have = inputs.map((i) => i.inputName);
    const mediaSettings = { is_local_file: true, local_file: '', looping: false, restart_on_activate: false, close_when_inactive: false, hw_decode: true, clear_on_media_end: false, speed_percent: 100 };
    const add = async (sceneName, inputName, inputKind, inputSettings) => {
      if (have.includes(inputName)) return;
      await obs.call('CreateInput', { sceneName, inputName, inputKind, inputSettings, sceneItemEnabled: true });
      have.push(inputName);
    };
    await add(SC_REPLAY, IN_REPLAY, 'ffmpeg_source', mediaSettings);
    await add(SC_REPLAY, IN_REPLAY_OV, 'browser_source', { url: `http://localhost:${this.port}/overlay/replay`, width: W, height: H, shutdown: false, restart_when_active: false, reroute_audio: false });
    await add(SC_AD, IN_AD_VIDEO, 'ffmpeg_source', mediaSettings);
    await add(SC_AD, IN_AD_IMAGE, 'image_source', { file: '', unload: false });
    // Plein écran pour chaque média, habillage au-dessus
    for (const [sc, src] of [[SC_REPLAY, IN_REPLAY], [SC_AD, IN_AD_VIDEO], [SC_AD, IN_AD_IMAGE], [SC_REPLAY, IN_REPLAY_OV]]) {
      const id = await this.itemId(sc, src);
      if (id === null) continue;
      await obs.call('SetSceneItemTransform', { sceneName: sc, sceneItemId: id, sceneItemTransform: { positionX: 0, positionY: 0, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: W, boundsHeight: H } });
    }
    const ov = await this.itemId(SC_REPLAY, IN_REPLAY_OV);
    if (ov !== null) await obs.call('SetSceneItemIndex', { sceneName: SC_REPLAY, sceneItemId: ov, sceneItemIndex: 1 }).catch(() => {});
    await this.shareOverlay(W, H);
    await this.checkReplayBuffer(true);
    this.ready = true;
  }

  // L'habillage du direct est posé aussi dans la scène replay. Il ne quitte donc jamais l'antenne : OBS efface l'image des
  // pages cachées, et l'ancienne page « Habillage replay » laissait voir du noir le temps d'être redessinée.
  async shareOverlay(W, H) {
    const obs = this.obs, name = this.overlayName();
    const { inputs } = await obs.call('GetInputList');
    const shared = !!name && inputs.some((i) => i.inputName === name), old = await this.itemId(SC_REPLAY, IN_REPLAY_OV);
    if (shared) {
      let id = await this.itemId(SC_REPLAY, name);
      if (id === null) id = (await obs.call('CreateSceneItem', { sceneName: SC_REPLAY, sourceName: name, sceneItemEnabled: true })).sceneItemId;
      await obs.call('SetSceneItemTransform', { sceneName: SC_REPLAY, sceneItemId: id, sceneItemTransform: { positionX: 0, positionY: 0, alignment: 5, boundsType: 'OBS_BOUNDS_SCALE_INNER', boundsAlignment: 0, boundsWidth: W, boundsHeight: H } }).catch(() => {});
      const { sceneItems } = await obs.call('GetSceneItemList', { sceneName: SC_REPLAY });
      await obs.call('SetSceneItemIndex', { sceneName: SC_REPLAY, sceneItemId: id, sceneItemIndex: Math.max(0, sceneItems.length - 1) }).catch(() => {});
    }
    // l'ancienne page ne sert plus que si l'habillage n'est pas installé
    if (old !== null) await obs.call('SetSceneItemEnabled', { sceneName: SC_REPLAY, sceneItemId: old, sceneItemEnabled: !shared }).catch(() => {});
    this.shared = shared ? name : '';
  }

  async itemId(sceneName, sourceName) {
    try { return (await this.obs.call('GetSceneItemId', { sceneName, sourceName })).sceneItemId; } catch (e) { return null; }
  }

  async checkReplayBuffer(autoStart) {
    try {
      const st = await this.obs.call('GetReplayBufferStatus');
      if (!st.outputActive && autoStart && this.config.replay.autoStart) {
        await this.obs.call('StartReplayBuffer');
        this.replayBuffer = { active: true, error: '', startedAt: Date.now() };
      } else this.replayBuffer = { active: !!st.outputActive, error: '', startedAt: this.replayBuffer.startedAt || (st.outputActive ? Date.now() - 60000 : 0) };
    } catch (e) {
      this.replayBuffer = { active: false, error: 'Active le tampon de relecture dans OBS : Paramètres, puis Sortie, puis Tampon de relecture (durée 30 s).' };
    }
    this.onChange();
  }

  // ---------- Retour à la scène d'avant ----------
  async rememberScene() {
    const { currentProgramSceneName } = await this.obs.call('GetCurrentProgramScene');
    if (!INTERNAL.includes(currentProgramSceneName)) this.returnScene = currentProgramSceneName;
    if (!this.returnScene) this.returnScene = currentProgramSceneName;
  }

  // Durée de la transition réglée dans OBS (fondu…) : l'image ne se dévoile qu'une fois le changement de scène fini
  async sceneFadeMs() {
    try {
      const t = await this.obs.call('GetCurrentSceneTransition');
      if (/cut/i.test(t.transitionKind || '')) return 100;
      return Math.min(2500, (Number(t.transitionDuration) || 800) + 150);
    } catch (e) { return 450; }
  }

  // OBS peut refuser ou tarder une fois (occupé, disque lent) : on insiste, sinon l'antenne reste sur notre scène
  async goBack() {
    const t = this.token;
    for (let i = 0; i < 6 && this.obs.connected && this.returnScene; i++) {
      if (i) await sleep(400);
      if (t !== this.token) return; // une autre lecture a commencé
      try {
        const cur = (await this.obs.call('GetCurrentProgramScene')).currentProgramSceneName;
        if (INTERNAL.includes(cur)) await this.obs.call('SetCurrentProgramScene', { sceneName: this.returnScene });
        return;
      } catch (e) { /* nouvel essai */ }
    }
  }

  async finish(token, reason) {
    if (token !== this.token || !this.state.kind || ['out', 'back'].includes(this.state.phase)) return;
    // nouveau jeton : une préparation encore en cours (sauvegarde, chargement) s'arrête d'elle-même
    const t = ++this.token;
    clearTimeout(this.timer);
    // volet de retour, sauf si rien n'est encore passé à l'antenne (action en cours d'enregistrement)
    const wipe = this.state.kind === 'replay' && this.state.phase !== 'save' && this.obs.connected;
    // fin normale : la page reste moitié moins longtemps qu'à l'aller. Stop : retour au plus vite.
    const hold = reason === 'end' || reason === 'timeout' ? this.wipeHold() / 2 : 0;
    let fade = 0;
    if (wipe) {
      const covered = this.state.phase === 'in' ? this.state.wipeAt : Date.now();
      fade = await this.sceneFadeMs(); if (t !== this.token) return;
      this.set({ phase: 'out', wipeAt: covered, wipeMs: COVER_MS + Math.max(hold, fade) });
      await sleep(Math.max(0, covered + COVER_MS - Date.now()));
      if (t !== this.token) return;
      this.media('STOP', IN_REPLAY); // plus de son sous la page
      await sleep(Math.max(0, hold - fade));
    } else this.set({ phase: 'out' });
    if (t !== this.token) return;
    await this.goBack(); // rien à faire si l'antenne n'est pas sur une scène de l'appli (Stop avant l'antenne)
    if (wipe) {
      // la caméra est revenue sous la page : on laisse finir la transition d'OBS, puis le volet se retire
      if (t !== this.token) return;
      this.set({ phase: 'back' });
      await sleep(fade); if (t !== this.token) return;
    } else this.media('STOP', this.state.kind === 'replay' ? IN_REPLAY : IN_AD_VIDEO);
    this.set({ kind: '', label: '', phase: '', startedAt: 0, endsAt: 0, error: reason === 'error' ? this.state.error : '' });
  }

  media(action, inputName) { return this.obs.call('TriggerMediaInputAction', { inputName, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_' + action }).catch(() => {}); }
  wipeHold() { return (Number(this.getReplay().wipe) || 3) * 1000; }

  // Stop sans lecture en cours : sert aussi à sortir d'une scène de l'appli restée à l'antenne
  stop() { return this.state.kind ? this.finish(this.token, 'stop') : this.starting ? undefined : this.goBack(); }

  // Préparation annulée (Stop, coupure manuelle) : si elle a eu le temps de passer sur la scène
  // interne, on revient sur la caméra d'avant. Jamais pendant une autre lecture.
  async cancelled() {
    if (this.state.kind || this.starting) return;
    await this.goBack();
  }

  onEvent(type, data) {
    // tu as changé de caméra toi-même pendant un replay ou une pub : l'appli s'efface sans revenir en arrière
    // OBS annonce un changement de caméra à la fin de sa transition : celui d'avant le replay n'est pas une coupure (this.from)
    if (type === 'CurrentProgramSceneChanged' && this.state.kind && !['out', 'back'].includes(this.state.phase) && !INTERNAL.includes(data.sceneName) && data.sceneName !== this.from) {
      this.token++; clearTimeout(this.timer);
      this.obs.call('TriggerMediaInputAction', { inputName: this.state.kind === 'replay' ? IN_REPLAY : IN_AD_VIDEO, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP' }).catch(() => {});
      this.returnScene = data.sceneName;
      this.set({ kind: '', label: '', phase: '', startedAt: 0, endsAt: 0, error: '' });
    }
    // OBS figé : notre demande de scène, abandonnée après 5 s, est exécutée en retard
    if (type === 'CurrentProgramSceneChanged' && INTERNAL.includes(data.sceneName) && !this.state.kind && !this.starting && Date.now() - (this.askedAt || 0) < 60000) this.goBack();
    if (type === 'MediaInputPlaybackEnded' && this.state.kind) {
      const mine = this.state.kind === 'replay' ? IN_REPLAY : (this.state.media === 'video' ? IN_AD_VIDEO : null);
      if (data.inputName === mine && (this.state.kind !== 'replay' || this.state.phase === 'play')) this.finish(this.token, 'end');
    }
    if (type === 'ReplayBufferStateChanged') { this.replayBuffer.active = !!data.outputActive; if (data.outputActive) this.replayBuffer.startedAt = Date.now(); this.onChange(); }
    if (type === 'ReplayBufferSaved') { const w = this.waiters || []; this.waiters = []; w.forEach((f) => f(data.savedReplayPath)); }
  }

  // ---------- Lecture d'un fichier dans une source média ----------
  async loadMedia(inputName, file, speed) {
    await this.obs.call('SetInputSettings', { inputName, inputSettings: { local_file: file, speed_percent: speed, is_local_file: true, looping: false }, overlay: true });
    // attendre que le fichier soit ouvert (durée connue)
    for (let i = 0; i < 40; i++) {
      await sleep(75);
      const st = await this.obs.call('GetMediaInputStatus', { inputName }).catch(() => null);
      if (st && st.mediaDuration > 0) return st;
    }
    throw new Error('OBS n’arrive pas à lire le fichier');
  }

  // ---------- Tampon de relecture → fichier ----------
  async saveBuffer() {
    // plusieurs sauvegardes en même temps (clip + replay) : chacune reçoit le fichier
    const saved = new Promise((resolve) => { (this.waiters = this.waiters || []).push(resolve); setTimeout(() => resolve(null), 6000); });
    await this.obs.call('SaveReplayBuffer');
    let file = await saved;
    if (!file) file = (await this.obs.call('GetLastReplayBufferReplay')).savedReplayPath;
    if (!file) throw new Error('OBS n’a pas enregistré le replay');
    return file;
  }

  // Garder l'action en clip sans la repasser à l'antenne
  async saveForClip() {
    if (!this.obs.connected) throw new Error('OBS non connecté');
    await this.checkReplayBuffer(true);
    if (!this.replayBuffer.active) throw new Error(this.replayBuffer.error || 'Tampon de relecture inactif dans OBS');
    return this.saveBuffer();
  }

  // ---------- Replay / ralenti ----------
  async replay(slow) {
    if (!this.obs.connected) throw new Error('OBS non connecté');
    if (this.state.kind || this.starting) throw new Error('Une lecture est déjà en cours');
    this.starting = true; // double appui ou deux téléphones : un seul replay
    try { await this.replayRun(slow); } finally { this.starting = false; }
  }

  async replayRun(slow) {
    // (autre collection de scènes ouverte dans OBS : nos scènes n'y sont pas encore)
    if (!this.ready || this.shared !== this.overlayName() || (await this.itemId(SC_REPLAY, IN_REPLAY)) === null) await this.ensureSetup();
    const rc = this.getReplay();
    let secs = slow ? rc.slowSeconds : rc.normalSeconds;
    const speed = slow ? rc.slowSpeed : 100;
    await this.checkReplayBuffer(true);
    if (!this.replayBuffer.active) throw new Error(this.replayBuffer.error || 'Tampon de relecture inactif dans OBS');
    // Le tampon enregistre ce qui passe à l'antenne : juste après un replay il contient la rediffusion et sa page.
    // Trop peu de direct depuis : on rejoue la même action. Sinon on raccourcit pour ne montrer que du direct.
    const lead = (LEAD_MS * speed) / 1e5, fresh = (Date.now() - (this.endedAt || 0)) / 1000 - 0.5 - lead;
    const again = fresh < Math.min(secs, 4) && this.lastFile && fs.existsSync(this.lastFile) ? this.lastFile : '';
    if (!again) { this.lastFile = ''; secs = Math.min(secs, Math.max(3, fresh)); }
    await this.rememberScene(); this.from = this.returnScene;
    const token = ++this.token;
    this.set({ kind: 'replay', media: 'video', label: slow ? `RALENTI ×${(speed / 100).toFixed(2).replace(/0$/, '')}` : 'REPLAY', phase: 'save', startedAt: Date.now(), endsAt: 0, error: '', slow });
    const alive = () => { if (token !== this.token) throw CANCEL; };
    try {
      // 1. sauvegarde des dernières secondes
      const file = again || await this.saveBuffer(); alive(); this.lastFile = file;
      // 2. le volet couvre le direct pendant que l'action se charge, en pause, hors antenne
      const hold = this.wipeHold(), covered = Date.now() + COVER_MS;
      this.aired = true; this.set({ phase: 'in', wipeAt: Date.now(), wipeMs: COVER_MS + hold });
      const loading = this.loadMedia(IN_REPLAY, file, speed).then(async (x) => {
        if (again) await this.media('RESTART', IN_REPLAY); // même fichier : OBS ne le rouvre pas de lui-même
        await this.media('PAUSE', IN_REPLAY);
        // le clip part dès maintenant : il existe même si on touche Stop pendant la page de transition
        const from = Math.max(0, x.mediaDuration - secs * 1000);
        if (this.onReplay) { try { this.onReplay({ file, startMs: from, durMs: x.mediaDuration - from, speed, slow }); } catch (e) { /* le clip ne doit jamais gêner le direct */ } }
        return x;
      });
      loading.catch(() => {}); // l'erreur est traitée plus bas
      const fade = await this.sceneFadeMs(); alive();
      await sleep(Math.max(0, covered - Date.now())); alive();
      // 3. changement de scène, invisible : la même page est affichée des deux côtés
      await this.rememberScene(); alive(); this.from = ''; this.askedAt = Date.now();
      await this.obs.call('SetCurrentProgramScene', { sceneName: SC_REPLAY }); alive();
      const st = await loading; alive();
      await sleep(Math.max(fade, covered + hold - Date.now())); alive();
      // 4. on ne garde que les X dernières secondes
      const startMs = Math.max(0, st.mediaDuration - secs * 1000 - (LEAD_MS * speed) / 100);
      await this.obs.call('SetMediaInputCursor', { inputName: IN_REPLAY, mediaCursor: startMs });
      await this.obs.call('TriggerMediaInputAction', { inputName: IN_REPLAY, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PLAY' }).catch(() => {});
      alive();
      const playMs = ((st.mediaDuration - startMs) * 100) / speed;
      this.set({ phase: 'play', playAt: Date.now(), endsAt: Date.now() + playMs });
      // filet de sécurité si OBS n'envoie pas la fin de lecture
      this.timer = setTimeout(() => this.finish(token, 'timeout'), playMs + 2500);
    } catch (e) {
      if (e === CANCEL) { this.starting = false; return this.cancelled(); }
      this.state.error = e.message;
      await this.finish(token, 'error');
      throw e;
    }
  }

  // ---------- Pubs ----------
  async playAd(ad, dataDir) {
    if (!this.obs.connected) throw new Error('OBS non connecté');
    if (this.state.kind || this.starting) throw new Error('Une lecture est déjà en cours');
    this.starting = true;
    try { await this.adRun(ad, dataDir); } finally { this.starting = false; }
  }

  async adRun(ad, dataDir) {
    if (!this.ready || (await this.itemId(SC_AD, IN_AD_VIDEO)) === null) await this.ensureSetup();
    const file = path.resolve(dataDir, 'pubs', ad.file);
    if (!fs.existsSync(file)) throw new Error('Fichier de pub introuvable sur le PC');
    await this.rememberScene(); this.from = this.returnScene;
    const token = ++this.token;
    this.set({ kind: 'ad', media: ad.type, label: ad.name, phase: 'in', startedAt: Date.now(), endsAt: 0, error: '' });
    const alive = () => { if (token !== this.token) throw CANCEL; };
    try {
      const vid = await this.itemId(SC_AD, IN_AD_VIDEO), img = await this.itemId(SC_AD, IN_AD_IMAGE);
      await this.rememberScene(); alive();
      if (ad.type === 'video') {
        await this.obs.call('SetSceneItemEnabled', { sceneName: SC_AD, sceneItemId: img, sceneItemEnabled: false });
        await this.obs.call('SetSceneItemEnabled', { sceneName: SC_AD, sceneItemId: vid, sceneItemEnabled: true });
        const st = await this.loadMedia(IN_AD_VIDEO, file, 100); alive();
        await this.obs.call('SetMediaInputCursor', { inputName: IN_AD_VIDEO, mediaCursor: 0 }); this.from = ''; this.askedAt = Date.now(); this.aired = true;
        await this.obs.call('SetCurrentProgramScene', { sceneName: SC_AD }); alive();
        await this.obs.call('TriggerMediaInputAction', { inputName: IN_AD_VIDEO, mediaAction: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART' });
        alive();
        this.set({ phase: 'play', playAt: Date.now(), endsAt: Date.now() + st.mediaDuration });
        this.timer = setTimeout(() => this.finish(token, 'timeout'), st.mediaDuration + 2500);
      } else {
        await this.obs.call('SetInputSettings', { inputName: IN_AD_IMAGE, inputSettings: { file }, overlay: true });
        await this.obs.call('SetSceneItemEnabled', { sceneName: SC_AD, sceneItemId: vid, sceneItemEnabled: false });
        await this.obs.call('SetSceneItemEnabled', { sceneName: SC_AD, sceneItemId: img, sceneItemEnabled: true });
        await sleep(150); alive(); this.from = ''; this.askedAt = Date.now(); this.aired = true;
        await this.obs.call('SetCurrentProgramScene', { sceneName: SC_AD }); alive();
        const ms = (Number(ad.duration) || 10) * 1000;
        this.set({ phase: 'play', playAt: Date.now(), endsAt: Date.now() + ms });
        this.timer = setTimeout(() => this.finish(token, 'end'), ms);
      }
    } catch (e) {
      if (e === CANCEL) { this.starting = false; return this.cancelled(); }
      this.state.error = e.message;
      await this.finish(token, 'error');
      throw e;
    }
  }
}

const CANCEL = new Error('annulé');
module.exports = { Playback, INTERNAL, IN_OVERLAY, isInternalName, migrateNames };
