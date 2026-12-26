'use strict';
// La liaison avec Zapp Media Live : on écoute l'état du match, on envoie les commandes.
// Elle tourne sur ce même ordinateur, ou sur un autre du même réseau : dans ce cas on la cherche, on se fait autoriser une fois, puis on retient son adresse et la clé qui nous fait reconnaître.
const http = require('http'), WebSocket = require('ws'), { balaie } = require('./reseau'), { neuve, range, connue } = require('./cles');
const ICI = '127.0.0.1', PORT = Number(process.env.ZAPP_PORT) || 8787, ATTENTES = [4000, 8000, 15000, 30000, 60000];
const lit = (t) => { const m = /^\s*(?:https?:\/\/)?([a-z0-9][a-z0-9.-]*)(?::(\d{2,5}))?/i.exec(t || ''); return m ? [m[1], (!/^\s*https/i.test(t) && Number(m[2])) || PORT] : null; };

class Appli {
  constructor({ etat, message, retiens = () => {}, bouge = () => {}, actif = () => true, mac = false }) {
    Object.assign(this, { etat, message, retiens, bouge, actif, mac, attente: new Map(), S: null, ws: null, hote: ICI, port: PORT, saisie: null, connu: '', ecart: 0, cherche: false, bloque: false, rates: 0, prochaine: 0, fini: false, n: 0, lu: false, cles: [], neuves: new Map(), portes: new Map() });
  }
  heure() { return Date.now() + this.ecart; } // l'heure de l'ordinateur où tourne l'appli
  get ou() { return { host: this.hote, port: this.port, headers: (this.ws && this.ws.tetes) || {} }; }
  get loin() { return this.ws ? this.hote !== ICI : this.mac || !!(this.connu && this.connu !== ICI); } // l'appli est sur un autre ordinateur que le Stream Deck
  // portes : les applis qui nous ont répondu « attends » ou « non »
  situation() { const l = this.ws ? [] : [...this.portes.values()], p = l.find((x) => x.etat === 'attente') || l[0] || {}; return { loin: this.loin, cherche: !this.rates, bloque: this.bloque, mac: this.mac, acces: p.etat, code: p.code }; }
  adresse(p) { const c = this.ws && this.ws.cle; return `http://${this.hote === ICI ? 'localhost' : this.hote}:${this.port}${p}${c ? '?cle=' + c : ''}`; } // avec la clé, la page s'ouvre sans rien redemander
  // Les réglages gardés par le logiciel Stream Deck. Rend vrai s'il y manque une clé : elles ne doivent jamais se perdre.
  regle({ adresse, connu, cles } = {}) {
    const la = range(cles || []); this.cles = range(this.cles, la);
    if (this.lu) this.change(adresse); else { this.lu = true; this.saisie = lit(adresse); if (typeof connu === 'string' && !this.connu) this.connu = connu; if (this.lance) this.maintenant(); }
    return this.cles.length > la.length;
  }
  change(adresse) { // l'adresse écrite à la main vient de changer
    const a = lit(adresse); if (String(a) === String(this.saisie)) return; this.saisie = a;
    if (a && !(this.ws && this.hote === a[0] && this.port === a[1])) this.ws ? this.coupeNet() : this.maintenant();
  }
  demarre() { if (!this.lance) this.lance = this.tourne(); }
  async tourne() {
    while (!this.fini) {
      const l = [this.saisie, [ICI, PORT], this.connu && this.connu !== ICI ? [this.connu, PORT] : null].filter(Boolean); let ok = !!this.ws;
      for (const [h, p] of l) { if (ok || this.fini) break; ok = await this.essaie(h, p) || !!this.ws; } // une porte peut s'ouvrir pendant qu'on frappe à une autre
      if (!ok && !this.fini && this.aChercher()) ok = await this.balaie() || !!this.ws;
      if (ok) { this.rates = 0; this.prochaine = 0; this.bloque = false; await this.coupure; }
      if (!this.fini && !this.ws) await new Promise((r) => { this.reprends = r; setTimeout(r, 1200); });
    }
  }
  // l'appli a déjà tourné ici : inutile d'aller voir chez les voisins, sauf si on le demande
  aChercher() { return !process.env.ZAPP_SANS_RECHERCHE && this.lu && this.actif() && Date.now() >= this.prochaine && (this.demande || this.mac || this.connu !== ICI); }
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
  maintenant() {
    if (this.ws) return; for (const [h, p] of this.portes) if (p.etat === 'refus') { this.portes.delete(h); p.ws.terminate(); } // un appui : on redemande
    if (this.cherche) return; this.demande = true; this.prochaine = 0; this.rates = 0; this.bouge(); if (this.reprends) this.reprends();
  }
  async essaie(hote, port) { // vrai seulement si c'est bien Zapp Media Live qui répond, et qu'elle nous laisse entrer
    if (this.portes.has(hote)) return false; let cle = '';
    if (hote !== ICI) {
      const k = this.cles.length ? await connue(hote, port, this.cles) : ''; if (k === null || this.ws || this.fini) return false;
      cle = k || this.neuves.get(hote) || neuve(); if (!k) this.neuves.set(hote, cle);
    }
    return new Promise((ok) => {
      const tetes = cle ? { Cookie: 'zapp=' + cle, 'X-Zapp-Nom': `Stream Deck (${this.mac ? 'Mac' : 'PC'})` } : {}, autre = hote !== ICI;
      const ws = new WebSocket(`ws://${hote}:${port}/ws`, { handshakeTimeout: 2500, headers: tetes }), trop = setTimeout(() => ws.terminate(), 4000); let bon = false, garde = null, mieux = Infinity; ws.vu = Date.now(); ws.tetes = tetes;
      const ping = ws.demande = () => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); };
      const surveille = () => { // une liaison morte ne le dit pas toujours : Wi-Fi perdu, ordinateur en veille
        clearTimeout(trop); if (!garde) garde = setInterval(() => { if (Date.now() - ws.vu <= (autre ? 9000 : 25000)) ping(); else if (this.ws === ws) this.coupeNet(); else ws.terminate(); }, autre ? 3000 : 10000);
      };
      ws.on('open', ping);
      ws.on('message', (d) => {
        const vu = ws.vu = Date.now(); let m; try { m = JSON.parse(d); } catch (e) { return; }
        if (m.type === 'ack') { const a = this.attente.get(m.msgId); if (a) { a.forEach(clearTimeout); this.attente.delete(m.msgId); } return; }
        if (m.type === 'pong' && m.now && m.t) { const dur = vu - m.t; if (dur <= mieux) { mieux = dur; const e = Math.round(m.now - (m.t + dur / 2)); if (bon && this.ws === ws) this.ecart = e; else ws.ecart = e; } mieux += 2; return; } // deux ordinateurs n'ont jamais exactement la même heure
        if (m.type === 'acces') {
          if (m.etat === 'ok') { ws.cle = cle; return; } if (m.etat === 'refus' && cle) this.neuves.set(hote, cle); // refusés : on ne se représente pas sous un autre nom
          if (bon) return; surveille(); if (m.etat === 'plein') setTimeout(() => ws.terminate(), 15000); // trop de monde attend déjà : on repassera
          this.portes.set(hote, { ws, etat: m.etat === 'refus' ? 'refus' : 'attente', code: /^\d{4}$/.test(m.code) ? m.code : '' }); this.bouge(); return ok(false);
        }
        if (m.type === 'state' && m.state && m.state.match) {
          if (!bon) {
            if (this.ws || this.fini) return ws.terminate(); // un autre a répondu avant
            bon = true; surveille(); Object.assign(this, { ws, hote, port, ecart: ws.ecart !== undefined ? ws.ecart : m.state.now ? m.state.now - vu : 0 }); this.coupure = new Promise((r) => { this.coupe = r; });
            for (const p of this.portes.values()) if (p.ws !== ws) p.ws.terminate(); this.portes.clear();
            const appris = {}; if (port === PORT && this.connu !== hote) appris.connu = this.connu = hote; if (ws.cle && !this.cles.includes(cle)) appris.cles = this.cles = range(cle, this.cles); if (Object.keys(appris).length) this.retiens(appris);
            ok(true); if (this.reprends) this.reprends();
          }
          this.S = m.state; this.etat(this.S); if (this.perdu) { this.perdu = false; this.message('Liaison revenue. Vérifie le score avant de continuer'); }
        } else if (bon && m.type === 'error') this.message(String(m.message || 'Ça n’a pas marché'));
      });
      ws.on('error', () => { /* « close » suit toujours */ });
      ws.on('close', () => { clearTimeout(trop); clearInterval(garde); if ((this.portes.get(hote) || {}).ws === ws) { this.portes.delete(hote); this.bouge(); } if (!bon) return ok(false); if (this.ws !== ws) return; this.ws = null; this.S = null; this.rates = 0; this.prochaine = 0;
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
    const r = http.request({ ...this.ou, path: chemin, method: 'POST', timeout: 5000, headers: { ...this.ou.headers, 'Content-Length': 0 } }, (res) => {
      let t = ''; res.on('data', (c) => { t += c; }); res.on('end', () => { if (res.statusCode < 400) return bien && bien(); let j = {}; try { j = JSON.parse(t); } catch (e) { /* rien */ } this.message(j.error || 'Ça n’a pas marché'); });
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => this.message('Zapp Media Live ne répond pas')); r.end();
  }
  arrete() { this.fini = true; if (this.reprends) this.reprends(); for (const a of this.attente.values()) a.forEach(clearTimeout); for (const p of this.portes.values()) p.ws.terminate(); if (this.ws) this.ws.terminate(); }
}
module.exports = { Appli, ICI, PORT };
