'use strict';
// La liaison avec Zapp Media Live : on écoute l'état du match, on envoie les commandes.
// L'appli n'est pas modifiée : le Stream Deck lui parle comme le fait déjà la page du téléphone.
// Elle tourne sur ce même ordinateur, ou sur un autre du même réseau : dans ce cas on la cherche, puis on retient son adresse.
const http = require('http'), WebSocket = require('ws'), { balaie } = require('./reseau');
const ICI = '127.0.0.1', PORT = Number(process.env.ZAPP_PORT) || 8787, ATTENTES = [4000, 8000, 15000, 30000, 60000];
const lit = (t) => { const m = /^\s*(?:https?:\/\/)?([a-z0-9][a-z0-9.-]*)(?::(\d{2,5}))?/i.exec(t || ''); return m ? [m[1], (!/^\s*https/i.test(t) && Number(m[2])) || PORT] : null; };

class Appli {
  constructor({ etat, message, retiens = () => {}, bouge = () => {}, actif = () => true, mac = false }) {
    Object.assign(this, { etat, message, retiens, bouge, actif, mac, attente: new Map(), S: null, ws: null, hote: ICI, port: PORT, saisie: null, connu: '', ecart: 0, cherche: false, bloque: false, rates: 0, prochaine: 0, fini: false, n: 0 });
  }
  heure() { return Date.now() + this.ecart; } // l'heure de l'ordinateur où tourne l'appli
  get ou() { return { host: this.hote, port: this.port }; }
  get loin() { return this.ws ? this.hote !== ICI : this.mac || !!(this.connu && this.connu !== ICI); } // l'appli est sur un autre ordinateur que le Stream Deck
  situation() { return { loin: this.loin, cherche: !this.rates, bloque: this.bloque, mac: this.mac }; }
  adresse(p) { return `http://${this.hote === ICI ? 'localhost' : this.hote}:${this.port}${p}`; }
  regle({ adresse, connu } = {}) { this.saisie = lit(adresse); if (typeof connu === 'string') this.connu = connu; }
  change(adresse) { // l'adresse écrite à la main vient de changer
    const a = lit(adresse); if (String(a) === String(this.saisie)) return; this.saisie = a;
    if (a && !(this.ws && this.hote === a[0] && this.port === a[1])) this.ws ? this.coupeNet() : this.maintenant();
  }
  demarre() { if (!this.lance) this.lance = this.tourne(); }
  async tourne() {
    while (!this.fini) {
      let ok = false; const l = [this.saisie, [ICI, PORT], this.connu && this.connu !== ICI ? [this.connu, PORT] : null].filter(Boolean);
      for (const [h, p] of l) { ok = await this.essaie(h, p); if (ok || this.fini) break; }
      if (!ok && !this.fini && this.aChercher()) ok = await this.balaie();
      if (ok) { this.rates = 0; this.prochaine = 0; this.bloque = false; if (this.port === PORT && this.connu !== this.hote) { this.connu = this.hote; this.retiens({ connu: this.hote }); } await this.coupure; }
      if (!this.fini) await new Promise((r) => { this.reprends = r; setTimeout(r, 1200); });
    }
  }
  // l'appli a déjà tourné ici : inutile d'aller voir chez les voisins, sauf si on le demande
  aChercher() { return !process.env.ZAPP_SANS_RECHERCHE && this.actif() && Date.now() >= this.prochaine && (this.demande || this.mac || this.connu !== ICI); }
  async balaie() {
    this.cherche = true; this.demande = false; this.bouge();
    const r = await balaie(PORT, (h) => this.essaie(h, PORT), { ms: this.rates ? 1400 : 700 }).catch(() => ({})); this.cherche = false; this.bloque = this.mac && !!r.bloque;
    this.prochaine = Date.now() + ATTENTES[Math.min(this.rates++, ATTENTES.length - 1)]; this.bouge(); return !!r.trouve;
  }
  coupeNet() { // couper en jetant ce qui n'est pas encore parti : un appui ne doit jamais arriver en retard
    const ws = this.ws, s = ws && ws._socket; if (!ws) return; if (s && s.resetAndDestroy) s.resetAndDestroy(); ws.terminate();
  }
  verifie() { // l'ordinateur sort de veille : la liaison est-elle encore vivante ?
    const ws = this.ws; if (!ws) return this.maintenant(); const t = Date.now(); if (ws.demande) ws.demande(); setTimeout(() => { if (this.ws === ws && ws.vu < t) this.coupeNet(); }, 2500);
  }
  maintenant() { if (this.ws || this.cherche) return; this.demande = true; this.prochaine = 0; this.rates = 0; this.bouge(); if (this.reprends) this.reprends(); }
  essaie(hote, port) { // vrai seulement si c'est bien Zapp Media Live qui répond
    return new Promise((ok) => {
      const ws = new WebSocket(`ws://${hote}:${port}/ws`, { handshakeTimeout: 2500 }), trop = setTimeout(() => ws.terminate(), 4000); let bon = false, garde = null, mieux = Infinity; ws.vu = Date.now();
      const ping = ws.demande = () => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); };
      ws.on('open', ping);
      ws.on('message', (d) => {
        const vu = ws.vu = Date.now(); let m; try { m = JSON.parse(d); } catch (e) { return; }
        if (m.type === 'ack') { const a = this.attente.get(m.msgId); if (a) { a.forEach(clearTimeout); this.attente.delete(m.msgId); } return; }
        if (m.type === 'pong' && m.now && m.t) { const dur = vu - m.t; if (dur <= mieux) { mieux = dur; const e = Math.round(m.now - (m.t + dur / 2)); if (bon && this.ws === ws) this.ecart = e; else ws.ecart = e; } mieux += 2; return; } // deux ordinateurs n'ont jamais exactement la même heure
        if (m.type === 'state' && m.state && m.state.match) {
          if (!bon) {
            if (this.ws || this.fini) return ws.terminate(); // un autre a répondu avant
            bon = true; clearTimeout(trop); Object.assign(this, { ws, hote, port, ecart: ws.ecart !== undefined ? ws.ecart : m.state.now ? m.state.now - vu : 0 }); this.coupure = new Promise((r) => { this.coupe = r; });
            const autre = hote !== ICI, silence = autre ? 9000 : 25000; // une liaison morte ne le dit pas toujours : Wi-Fi perdu, ordinateur en veille
            garde = setInterval(() => { if (Date.now() - ws.vu > silence) return this.coupeNet(); ping(); }, autre ? 3000 : 10000); ok(true);
          }
          this.S = m.state; this.etat(this.S); if (this.perdu) { this.perdu = false; this.message('Liaison revenue. Vérifie le score avant de continuer'); }
        } else if (bon && m.type === 'error') this.message(String(m.message || 'Ça n’a pas marché'));
      });
      ws.on('error', () => { /* « close » suit toujours */ });
      ws.on('close', () => { clearTimeout(trop); clearInterval(garde); if (!bon) return ok(false); if (this.ws !== ws) return; this.ws = null; this.S = null; this.rates = 0; this.prochaine = 0;
        if (this.attente.size) this.perdu = true; for (const a of this.attente.values()) a.forEach(clearTimeout); this.attente.clear();
        this.etat(null); this.coupe();
      });
    });
  }
  cmd(nom, donnees) {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) return this.message('Zapp Media Live est fermé. Ouvre-le sur le PC');
    const ws = this.ws, msgId = `deck-${process.pid}-${Date.now()}-${++this.n}`; ws.send(JSON.stringify({ ...donnees, type: 'cmd', msgId, cmd: nom }));
    if (this.hote === ICI) return; // sur un autre ordinateur, on vérifie que chaque appui est bien arrivé
    this.attente.set(msgId, [setTimeout(() => this.message('Le PC répond lentement. Attends un instant'), 1000), setTimeout(() => { if (this.ws === ws) this.coupeNet(); }, 4000)]);
  }
  poste(chemin, bien) {
    const r = http.request({ ...this.ou, path: chemin, method: 'POST', timeout: 5000, headers: { 'Content-Length': 0 } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { if (res.statusCode < 400) return bien && bien(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* rien */ } this.message(j.error || 'Ça n’a pas marché'); });
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => this.message('Zapp Media Live ne répond pas')); r.end();
  }
  arrete() { this.fini = true; if (this.reprends) this.reprends(); for (const a of this.attente.values()) a.forEach(clearTimeout); if (this.ws) this.ws.terminate(); }
}
module.exports = { Appli, ICI, PORT };
