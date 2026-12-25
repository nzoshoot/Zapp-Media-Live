'use strict';
// Les versions des boutons : celle livrée avec le fichier d'installation (dossier bin) et celles reçues en ligne (dossier maj/<version>).
// Rien n'est utilisé sans être vérifié : à la réception, puis à chaque lancement.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { createHash } = require('crypto');
const EN_LIGNE = process.env.ZAPP_MAJ_URL || 'https://raw.githubusercontent.com/nzoshoot/zapp-media-live/main/stream-deck/maj/';
const MAX = 20e6, ESSAIS = 3, JOUR = 86400000, NUMERO = /^\d{1,4}\.\d{1,4}\.\d{1,4}$/;
const empreinte = (b) => createHash('sha256').update(b).digest('hex');
const compare = (a, b) => { const x = a.split('.'), y = b.split('.'); return x[0] - y[0] || x[1] - y[1] || x[2] - y[2]; };
const attente = (d) => { try { return Date.now() - fs.statSync(d).mtimeMs; } catch (e) { return 0; } }; // depuis quand ce dossier est là
const lis = (f) => { try { return JSON.parse(fs.readFileSync(f)); } catch (e) { return null; } };
const efface = (d) => { try { fs.rmSync(d, { recursive: true, force: true }); } catch (e) { /* fichier retenu un instant par un antivirus : ce sera pour la prochaine fois */ } };
async function prends(nom, ms) {
  const r = await fetch(EN_LIGNE + nom, { cache: 'no-store', signal: AbortSignal.timeout(ms) }); if (!r.ok) throw new Error('HTTP ' + r.status);
  const l = []; let n = 0; for await (const c of r.body) { n += c.length; if (n > MAX) throw new Error('fichier trop lourd'); l.push(c); } return Buffer.concat(l);
}

class Versions {
  constructor(bin, change) {
    const { version = '0.0.0', lanceur = 0 } = lis(path.join(bin, 'version.json')) || {}, e = lis(path.join(bin, '../maj/etat.json')) || {};
    Object.assign(this, { bin, change, livree: version, lanceur, maj: path.join(bin, '../maj'), etat: '', suivante: '', prete: null });
    this.adoptees = Array.isArray(e.adoptees) ? e.adoptees.filter((v) => NUMERO.test(v)) : []; this.essais = e.essais && typeof e.essais === 'object' ? e.essais : {};
    const v = this.recues()[0]; if (v && !this.adoptees.includes(v)) this.prete = v; // reçue la dernière fois, pas encore installée
  }
  dossier(v) { return v === this.livree ? this.bin : path.join(this.maj, v); }
  refusee(v) { return this.essais[v] >= ESSAIS; }
  saine(v) { // tous ses fichiers sont là, tels qu'ils ont été reçus
    const d = path.join(this.maj, v), l = lis(path.join(d, 'empreintes.json'));
    try { if (l && l['moteur.js'] && Object.entries(l).every(([n, x]) => empreinte(fs.readFileSync(path.join(d, n))) === x)) return true; } catch (e) { /* il en manque un */ }
    if (fs.existsSync(d)) efface(d); return false;
  }
  recues() { // de la plus récente à la plus ancienne
    let l = []; try { l = fs.readdirSync(this.maj); } catch (e) { /* rien encore */ }
    return l.filter((v) => NUMERO.test(v) && compare(v, this.livree) > 0 && !this.refusee(v)).sort((a, b) => compare(b, a)).filter((v) => this.saine(v));
  }
  depart(sure) { // au démarrage : une version qui a déjà fait ses preuves, sauf si la nouvelle attend depuis un jour (les boutons actuels n'ont jamais pu dire qu'ils étaient libres)
    const l = this.recues(), [n] = l; if (n && !sure && !this.adoptees.includes(n) && attente(path.join(this.maj, n)) > JOUR) return n;
    return l.find((v) => this.adoptees.includes(v)) || this.livree;
  }
  note() { // remplacé d'un coup : un ordinateur éteint au mauvais moment ne laisse pas une mémoire à moitié écrite
    const f = path.join(this.maj, 'etat.json'); try { fs.mkdirSync(this.maj, { recursive: true }); fs.writeFileSync(f + '.part', JSON.stringify({ adoptees: this.adoptees, essais: this.essais })); fs.renameSync(f + '.part', f); } catch (e) { /* dossier protégé : on s'en passe */ }
  }
  essaie(v) { this.prete = null; this.essais[v] = (this.essais[v] || 0) + 1; this.note(); } // compté avant : si tout s'arrête pendant l'essai, on le saura
  remets(v) { this.essais[v]--; this.note(); } // essai interrompu : ce n'est pas une panne
  refuse(v) { this.essais[v] = ESSAIS; this.adoptees = this.adoptees.filter((x) => x !== v); this.note(); }
  adopte(v) {
    delete this.essais[v]; this.adoptees = [v, ...this.adoptees.filter((x) => x !== v)].sort((a, b) => compare(b, a)).slice(0, 2); this.note(); // la nouvelle et la précédente
    try { for (const n of fs.readdirSync(this.maj)) if (n !== 'etat.json' && !this.adoptees.includes(n)) efface(path.join(this.maj, n)); } catch (e) { /* rien à ranger */ }
  }
  dit(etat, suivante = '') { Object.assign(this, { etat, suivante }); this.change(); }

  async cherche(actuelle) {
    try {
      const { version: v, lanceur, sha256 } = JSON.parse(await prends('version.json', 20000));
      if (!NUMERO.test(v) || !Number.isInteger(lanceur) || !/^[0-9a-f]{64}$/.test(sha256)) throw new Error('annonce illisible');
      if (compare(v, actuelle) <= 0 || this.refusee(v)) { this.prete = null; return this.dit('à jour'); }
      if (lanceur > this.lanceur) return this.dit('fichier', v);
      if (!this.saine(v)) { this.dit('téléchargement', v); await this.recois(v, sha256); }
      this.prete = v; this.dit('prête', v);
    } catch (e) { this.dit(e.syscall ? 'bloquée' : 'hors ligne'); }
  }
  async recois(v, sha256) {
    fs.mkdirSync(this.maj, { recursive: true });
    const b = await prends(`boutons-${v}.gz`, 120000); if (empreinte(b) !== sha256) throw new Error('fichier abîmé');
    const l = Object.entries(JSON.parse(zlib.gunzipSync(b, { maxOutputLength: MAX * 3 })).files).map(([n, x]) => [n, Buffer.from(x, 'base64')]);
    if (!l.some(([n]) => n === 'moteur.js') || l.some(([n]) => !/^[a-z0-9-]+\.(js|wasm)$/.test(n))) throw new Error('paquet refusé');
    const tmp = path.join(this.maj, `${v}.${process.pid}.part`); fs.mkdirSync(tmp, { recursive: true });
    for (const [n, d] of l) fs.writeFileSync(path.join(tmp, n), d);
    fs.writeFileSync(path.join(tmp, 'empreintes.json'), JSON.stringify(Object.fromEntries(l.map(([n, d]) => [n, empreinte(d)]))));
    for (let i = 0; ; i++) try { return fs.renameSync(tmp, path.join(this.maj, v)); } catch (e) { if (i >= 20) throw e; await new Promise((r) => setTimeout(r, 100)); } // d'un coup : jamais de version à moitié écrite
  }
}
module.exports = { Versions, EN_LIGNE };
