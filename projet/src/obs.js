'use strict';
// Client OBS WebSocket v5 (intégré à OBS 28+). Protocole : Hello(0) -> Identify(1) -> Identified(2),
// Event(5), Request(6), RequestResponse(7).
const WebSocket = require('ws');
const crypto = require('crypto');
const { EventEmitter } = require('events');

const sha256b64 = (s) => crypto.createHash('sha256').update(s).digest('base64');

class OBS extends EventEmitter {
  constructor() {
    super();
    this.ws = null; this.connected = false; this.pending = new Map(); this.seq = 0;
    this.cfg = null; this.retryTimer = null; this.lastError = '';
  }

  configure(cfg) {
    this.cfg = { host: cfg.host || '127.0.0.1', port: Number(cfg.port) || 4455, password: cfg.password || '' };
    this.disconnect(); this.connect();
  }

  connect() {
    if (!this.cfg) return;
    clearTimeout(this.retryTimer);
    const url = `ws://${this.cfg.host}:${this.cfg.port}`;
    let ws;
    try { ws = new WebSocket(url, 'obswebsocket.json'); } catch (e) { this.fail(e.message); return; }
    this.ws = ws;
    ws.on('message', (raw) => this.onMessage(raw));
    ws.on('error', (e) => { this.lastError = e.code === 'ECONNREFUSED' ? 'OBS injoignable (OBS est-il ouvert ? serveur WebSocket activé ?)' : e.message; });
    ws.on('close', (code, reason) => {
      if (this.ws !== ws && this.ws) return; // ancien socket fermé en retard : la nouvelle connexion n'est pas concernée
      if (code === 4009) this.lastError = 'Mot de passe OBS incorrect';
      const was = this.connected;
      this.connected = false;
      for (const p of this.pending.values()) p.reject(new Error('Connexion OBS perdue'));
      this.pending.clear();
      if (was) this.emit('status');
      if (this.ws === ws) { this.ws = null; this.emit('status'); this.retryTimer = setTimeout(() => this.connect(), 3000); }
    });
  }

  fail(msg) { this.lastError = msg; this.emit('status'); this.retryTimer = setTimeout(() => this.connect(), 3000); }

  disconnect() {
    clearTimeout(this.retryTimer);
    if (this.ws) { const ws = this.ws; this.ws = null; try { ws.close(); } catch (e) { /* rien */ } }
    this.connected = false;
  }

  onMessage(raw) {
    let msg; try { msg = JSON.parse(raw); } catch (e) { return; }
    const { op, d } = msg;
    if (op === 0) {
      const ident = { rpcVersion: 1, eventSubscriptions: (1 << 2) | (1 << 3) | (1 << 6) | (1 << 7) | (1 << 8) | (1 << 16) }; // Scènes, Sources, Sorties, Éléments de scène, Médias, niveaux du son
      if (d.authentication) {
        const secret = sha256b64(this.cfg.password + d.authentication.salt);
        ident.authentication = sha256b64(secret + d.authentication.challenge);
      }
      this.ws.send(JSON.stringify({ op: 1, d: ident }));
    } else if (op === 2) {
      this.connected = true; this.lastError = '';
      this.emit('status'); this.emit('connected');
    } else if (op === 5) {
      if (d.eventType === 'InputVolumeMeters') this.emit('meters', (d.eventData || {}).inputs || []); // 20 fois par seconde : à part
      else this.emit('event', d.eventType, d.eventData || {});
    } else if (op === 7) {
      const p = this.pending.get(d.requestId);
      if (!p) return;
      this.pending.delete(d.requestId);
      if (d.requestStatus && d.requestStatus.result) p.resolve(d.responseData || {});
      else p.reject(Object.assign(new Error((d.requestStatus && d.requestStatus.comment) || 'Requête OBS refusée'), { code: d.requestStatus && d.requestStatus.code }));
    }
  }

  call(requestType, requestData = {}, timeout = 5000) {
    if (!this.connected || !this.ws) return Promise.reject(new Error('OBS non connecté'));
    const requestId = `t${++this.seq}`;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => { this.pending.delete(requestId); reject(new Error('OBS ne répond pas')); }, timeout);
      this.pending.set(requestId, { resolve: (v) => { clearTimeout(t); resolve(v); }, reject: (e) => { clearTimeout(t); reject(e); } });
      this.ws.send(JSON.stringify({ op: 6, d: { requestType, requestId, requestData } }));
    });
  }

  async scenes() {
    const r = await this.call('GetSceneList');
    // OBS renvoie les scènes dans l'ordre inverse de l'affichage
    return { current: r.currentProgramSceneName, list: (r.scenes || []).slice().sort((a, b) => b.sceneIndex - a.sceneIndex).map((s) => s.sceneName) };
  }

  setScene(name) { return this.call('SetCurrentProgramScene', { sceneName: name }); }

  async sources() {
    const r = await this.call('GetInputList');
    return (r.inputs || []).map((i) => i.inputName);
  }

  async screenshot(sourceName, width, quality = 92, imageFormat = 'jpg') {
    const data = { sourceName, imageFormat, imageCompressionQuality: quality };
    if (width) data.imageWidth = width;
    const r = await this.call('GetSourceScreenshot', data, 4000);
    const b64 = String(r.imageData || '').replace(/^data:image\/\w+;base64,/, '');
    return Buffer.from(b64, 'base64');
  }
}

module.exports = OBS;
