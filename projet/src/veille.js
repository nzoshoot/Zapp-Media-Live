'use strict';
// ZAPP MEDIA LIVE — la veille des caméras : une image figée ou noire se voit tout de suite, même hors antenne.
// Une vraie caméra ne donne jamais deux fois exactement la même image : le grain du capteur bouge toujours, même sur un
// terrain vide filmé sur pied. Les mêmes pixels, au point près, pendant plusieurs secondes : elle est figée.
// On regarde la source (la caméra seule) et pas la scène : l'habillage posé par-dessus, lui, bouge.
const zlib = require('zlib');
const { isInternalName } = require('./playback');
const PAS = Number(process.env.TABLO_CAM_MS) || 2000; // une prise par caméra ; deux fois plus souvent à l'antenne, ou quand quelque chose cloche
const LARGE = 160, SOMBRE = 24, PART = 0.98;
const CAMERA = /dshow|decklink|aja|ndi|v4l2|av_?capture|droidcam|camera/i; // webcam, boîtier HDMI, téléphone : ça bouge toujours
const IMMOBILE = /audio|wasapi|pulse|text|color_|image|slideshow|monitor|window|game|screen|display|vlc/i; // une photo ou un écran d'ordinateur a le droit de ne pas bouger
const MOT = { figee: 'figée', noire: 'noire' };

// Les pixels d'une image PNG telle qu'OBS l'écrit (8 bits, avec ou sans transparence) ; autre chose, ou une image abîmée : null
function pixels(buf) {
  try {
    if (buf.length < 57 || buf.readUInt32BE(0) !== 0x89504e47 || buf[24] !== 8 || (buf[25] !== 2 && buf[25] !== 6) || buf[28]) return null;
    const w = buf.readUInt32BE(16), h = buf.readUInt32BE(20), n = buf[25] === 6 ? 4 : 3, L = w * n, morceaux = []; if (w * h > 4e6) return null;
    for (let o = 8; o + 12 <= buf.length;) { const l = buf.readUInt32BE(o); if (buf.toString('latin1', o + 4, o + 8) === 'IDAT') morceaux.push(buf.subarray(o + 8, o + 8 + l)); o += l + 12; }
    const d = zlib.inflateSync(Buffer.concat(morceaux)), px = Buffer.alloc(L * h); if (d.length < (L + 1) * h) return null;
    for (let y = 0; y < h; y++) {
      const filtre = d[y * (L + 1)], de = y * (L + 1) + 1, o = y * L;
      for (let x = 0; x < L; x++) {
        const a = x >= n ? px[o + x - n] : 0, b = y ? px[o + x - L] : 0, c = x >= n && y ? px[o + x - L - n] : 0; let p = 0;
        if (filtre === 1) p = a; else if (filtre === 2) p = b; else if (filtre === 3) p = (a + b) >> 1;
        else if (filtre === 4) { const q = a + b - c, pa = Math.abs(q - a), pb = Math.abs(q - b), pc = Math.abs(q - c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        px[o + x] = d[de + x] + p;
      }
    }
    return { w, h, n, px };
  } catch (e) { return null; }
}
// Noire : presque plus un point éclairé. Une seule lampe dans une salle éteinte suffit à dire que la caméra voit encore.
function estNoire({ w, h, n, px }) {
  let noirs = 0; for (let i = 0; i < px.length; i += n) if ((0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]) * (n === 4 ? px[i + 3] / 255 : 1) <= SOMBRE) noirs++;
  return noirs >= w * h * PART;
}

class Veille {
  // active : quelqu'un regarde, ou un direct tourne ; antenne : la scène à l'antenne ; tableau : la source qui lit le score, '' si elle ne sert pas
  constructor({ obs, vue, config, active, antenne, tableau, onChange }) {
    Object.assign(this, { obs, vue, config, active, antenne, tableau, onChange });
    this.sources = new Map(); // ce que l'on sait de chaque source d'OBS, par son nom : si CAM 2 et CAM 3 sont échangées, l'alerte suit la caméra
    this.choix = new Map(); this.sur = ''; this.lu = 0; // la source derrière chaque bouton, pour quels boutons, et depuis quand
    this.actif = 0; this.libre = 0;
    obs.on('status', () => { if (!obs.connected) this.oublie(); });
    obs.on('event', (type) => { if (/^(SceneItem|SceneNameChanged|Input(Created|Removed|NameChanged|SettingsChanged))/.test(type)) this.lu = 0; }); // on garde l'ancienne réponse en attendant la nouvelle
    const suite = (ms) => setTimeout(() => this.tour().catch(() => PAS).then(suite), ms).unref(); suite(PAS / 4);
  }

  oublie() { const avant = this.etat(); this.sources.clear(); this.choix.clear(); this.sur = ''; this.lu = 0; this.dis(avant); }
  etat() { return JSON.stringify(this.publicState()); }
  dis(avant) { if (this.etat() !== avant) this.onChange(); }

  // ---------- Quelle source derrière chaque bouton ----------
  postes() { const t = this.tableau(); return [...this.config.cameras.map((c) => ({ k: c.source || c.scene ? `${c.source}\n${c.scene}` : '', source: c.source, scene: c.scene })), ...(t ? [{ k: '\t' + t, source: t, scene: '', tableau: true }] : [])]; }
  async trouve(postes) {
    const { inputs } = await this.obs.call('GetInputList'), genres = new Map(inputs.map((i) => [i.inputName, i.inputKind || ''])), neuf = new Map();
    const juge = async (nom, choisie) => {
      const g = genres.get(nom); if (g === undefined || isInternalName(nom) || IMMOBILE.test(g)) return null;
      const s = (await this.obs.call('GetInputSettings', { inputName: nom })).inputSettings || {}, sure = CAMERA.test(g), flux = /ffmpeg/.test(g);
      if (flux && s.is_local_file !== false) return null; // une vidéo du PC, pas une caméra
      return sure || flux || choisie ? { nom, sure, dort: !!s.deactivate_when_not_showing } : null; // dort : OBS l'éteint exprès hors antenne
    };
    const dans = async (scene, fond, groupe) => {
      const { sceneItems } = await this.obs.call(groupe ? 'GetGroupSceneItemList' : 'GetSceneItemList', { sceneName: scene });
      for (const it of [...sceneItems].sort((a, b) => a.sceneItemIndex - b.sceneItemIndex)) { // du fond vers l'avant : la caméra est derrière ce qu'on pose dessus
        if (it.sceneItemEnabled === false || isInternalName(it.sourceName)) continue;
        const v = genres.has(it.sourceName) ? await juge(it.sourceName) : fond ? await dans(it.sourceName, fond - 1, it.isGroup).catch(() => null) : null; if (v) return v;
      }
      return null;
    };
    for (const p of postes) if (p.k && !neuf.has(p.k)) neuf.set(p.k, await (async () => (p.source && await juge(p.source, true)) || (p.scene ? await dans(p.scene, 2) : null))().catch((e) => (e.code === 600 ? null : this.choix.get(p.k) || null)));
    this.choix = neuf; for (const nom of this.sources.keys()) if (![...neuf.values()].some((v) => v && v.nom === nom)) this.sources.delete(nom);
  }

  // ---------- Une prise à la fois ----------
  async tour() {
    const now = Date.now(); if (this.active()) this.actif = now;
    if (!this.obs.connected || now - this.actif > 5000) { if (this.choix.size) this.oublie(); return PAS / 2; } // personne ne regarde : on laisse OBS tranquille
    const avant = this.etat(), postes = this.postes(), sur = postes.map((p) => p.k).join('|');
    if (sur !== this.sur || now - this.lu > 15 * PAS) { await this.trouve(postes); this.sur = sur; this.lu = Date.now(); }
    let suivante = null; const scene = this.antenne();
    for (const p of postes) {
      const v = this.choix.get(p.k); if (!v) continue;
      const air = p.scene === scene || !!p.tableau || postes.some((q) => q !== p && q.scene === scene && (this.choix.get(q.k) || {}).nom === v.nom);
      if (v.dort && !air) { this.sources.delete(v.nom); continue; }
      const s = this.sources.get(v.nom), du = s ? s.quand + (air || s.etat ? PAS / 2 : PAS) : 0; if (!suivante || du < suivante.du) suivante = { ...v, air, du };
    }
    const attente = suivante ? Math.max(suivante.du, this.libre) - Date.now() : PAS / 2;
    if (attente <= 0) await this.regarde(suivante);
    this.dis(avant); return Math.max(PAS / 40, Math.min(attente, PAS / 4));
  }

  async regarde({ nom, sure, air }) {
    let s = this.sources.get(nom), buf = null; if (!s) this.sources.set(nom, s = { avant: null, quand: 0, vues: 0, change: 0, fixe: 0, noir: 0, bonnes: 0, etat: '', depuis: 0, mieux: 0, rechute: 0 });
    try { const r = await this.vue.sonde(nom, LARGE); buf = r.buf; this.libre = Date.now() + r.ms * 10; } catch (e) { // un dixième du temps d'OBS, jamais plus
      if (e.code === 600) { this.sources.delete(nom); this.lu = 0; return; } // effacée ou renommée dans OBS
      if (e.code !== 702) { s.quand = Date.now(); return; } // OBS occupé : ça ne dit rien de la caméra. 702 : elle n'a aucune image à montrer
    }
    const t = Date.now(), px = buf && pixels(buf); if (buf && !px) { s.quand = t; return; }
    const pareille = !!buf && !!s.avant && t - s.quand < 10 * PAS && buf.equals(s.avant), noir = !px || estNoire(px);
    s.fixe = pareille ? s.fixe || s.quand : 0; s.noir = noir ? s.noir || t : 0; if (buf && !pareille) s.change++;
    s.avant = buf; s.quand = t; s.vues++;
    const assez = air ? 2.5 * PAS : 4 * PAS, mal = !sure && s.change < 5 ? '' : s.noir && t - s.noir >= assez ? 'noire' : s.fixe && t - s.fixe >= assez ? 'figee' : ''; // source inconnue : seulement si on l'a vue bouger
    if (mal) { if (!s.etat) s.rechute = t - s.mieux < 90 * PAS ? Math.min(3, s.rechute + 1) : 0; s.depuis = s.depuis || s.noir || s.fixe; s.etat = mal; s.bonnes = 0; }
    else if (s.etat) { s.bonnes = pareille || noir ? 0 : s.bonnes + 1; if (s.bonnes >= 4 << s.rechute) { s.etat = ''; s.depuis = 0; s.mieux = t; } } // quatre bonnes images de suite pour rassurer, deux fois plus à chaque rechute : un faux contact ne clignote pas
  }

  // ---------- Ce que l'on en dit ----------
  vu(k) { const v = this.choix.get(k), s = v && this.sources.get(v.nom); return { etat: s ? s.etat || (s.vues > 1 ? 'ok' : '') : '', depuis: s ? s.depuis : 0 }; }
  publicState() { // tableau : seulement si c'est une caméra en plus des trois
    const p = this.postes(), n = this.config.cameras.length, nom = (x) => (this.choix.get(x.k) || {}).nom, l = p[n];
    return { cams: p.slice(0, n).map((x) => this.vu(x.k)), tableau: l && !(nom(l) && p.slice(0, n).some((x) => nom(x) === nom(l))) ? this.vu(l.k) : null };
  }
  figee(nom) { return (this.sources.get(nom) || {}).etat === 'figee'; }

  // Pendant un direct, le plus grave d'abord : la caméra à l'antenne, puis celle qui lit le score, puis les autres
  alertes() {
    const nomDe = (k) => (this.choix.get(k) || {}).nom, scene = this.antenne(), l = this.postes().map((p, i) => ({ ...p, i, ...this.vu(p.k) })), lit = l.find((p) => p.tableau), cams = l.filter((p) => p.scene && !p.tableau), out = [];
    const mal = cams.filter((p) => MOT[p.etat]), lectrice = (p) => !!lit && nomDe(p.k) === nomDe(lit.k), cam = (p) => `CAM ${p.i + 1}`, cle = (x) => 'cam' + x.map((p) => p.i + p.etat[0]).join(''), REVOIR = 'vérifie sa batterie et son câble';
    const air = mal.find((p) => p.scene === scene), va = cams.find((p) => p.etat === 'ok' && p !== air) || cams.find((p) => !p.etat), autres = mal.filter((p) => p !== air && !lectrice(p));
    if (air) out.push({ key: cle([air]) + 'air', level: 'ko', text: `${cam(air)} est ${MOT[air.etat]} à l’antenne`, help: !va ? 'Plus aucune caméra n’envoie d’image : vérifie les câbles et le boîtier USB du PC.' : lectrice(air) ? `Passe sur ${cam(va)} et note le score à la main : c’est elle qui lit le tableau.` : `Passe sur ${cam(va)}, puis ${REVOIR}.` });
    const elle = mal.find((p) => p !== air && lectrice(p)); if (elle) out.push({ key: cle([elle]) + 'lit', level: 'ko', text: `${cam(elle)} est ${MOT[elle.etat]}`, help: `Elle lit le tableau : note le score à la main, puis ${REVOIR}.` });
    else if (lit && MOT[lit.etat] && !(air && lectrice(air))) out.push({ key: cle([lit]), level: 'ko', text: `La caméra du tableau est ${MOT[lit.etat]}`, help: `Le score ne suit plus : note-le à la main, puis ${REVOIR}.` });
    if (autres.length === 1) out.push({ key: cle(autres), level: 'warn', text: `${cam(autres[0])} est ${MOT[autres[0].etat]}`, help: 'Vérifie sa batterie et son câble avant de la mettre à l’antenne.' });
    else if (autres.length) { const e = autres[0].etat; out.push({ key: cle(autres), level: 'warn', text: `${autres.map(cam).join(' et ')} ${autres.every((p) => p.etat === e) ? `sont ${MOT[e]}s` : 'n’ont plus d’image'}`, help: 'Vérifie leurs batteries, leurs câbles et le boîtier USB du PC.' }); }
    return out;
  }
}
module.exports = { Veille, pixels, estNoire };
