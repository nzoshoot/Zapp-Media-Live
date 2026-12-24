'use strict';
// Mises à jour directes : l'appli regarde s'il existe une version plus récente en ligne, la télécharge,
// la vérifie puis redémarre dessus. L'exe ne change pas : seuls le code et les pages (environ 1 Mo) sont remplacés,
// rangés dans donnees/maj/<build>. Jamais pendant un direct ; sans internet, l'appli marche comme avant.
const fs = require('fs'), path = require('path'), zlib = require('zlib'), crypto = require('crypto');
const URL_BASE = process.env.TABLO_UPDATE_URL || 'https://raw.githubusercontent.com/nzoshoot/zapp-media-live/main/';
const EXIT_UPDATE = 75;
const MAX = 60e6;

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return null; } };

// ---------- Au démarrage (appelé par main.js) ----------
// La version la plus récente entre l'exe et les mises à jour. Une version qui n'arrive pas à démarrer trois fois est écartée.
function pickRoot(dir, embeddedRoot, embeddedBuild) {
  let list = [];
  try { list = fs.readdirSync(dir).filter((n) => /^\d+$/.test(n)).map(Number).filter((b) => b > embeddedBuild && fs.existsSync(path.join(dir, String(b), 'src', 'server.js'))).sort((a, b) => b - a); } catch (e) { /* aucune mise à jour */ }
  const essai = path.join(dir, 'essai.json'), bad = readJson(path.join(dir, 'refusees.json')) || [];
  for (const build of list) {
    if (bad.includes(build)) continue;
    const t = readJson(essai), n = t && t.build === build ? t.n + 1 : 1;
    if (n > 3) { reject(dir, build); continue; }
    try { fs.writeFileSync(essai, JSON.stringify({ build, n })); } catch (e) { return { root: embeddedRoot, build: embeddedBuild }; }
    return { root: path.join(dir, String(build)), build };
  }
  return { root: embeddedRoot, build: embeddedBuild };
}
function reject(dir, build) {
  const f = path.join(dir, 'refusees.json'), bad = readJson(f) || [];
  if (!bad.includes(build)) { bad.push(build); try { fs.writeFileSync(f, JSON.stringify(bad)); } catch (e) { /* rien */ } }
}
function confirmStart(dir) { try { fs.unlinkSync(path.join(dir, 'essai.json')); } catch (e) { /* déjà fait */ } }

// ---------- Pendant que l'appli tourne ----------
class Updater {
  // idle() : vrai si rien n'est à l'antenne ni en cours (on peut redémarrer sans gêner)
  constructor({ dir, version, enabled, idle, onChange }) {
    Object.assign(this, { dir, idle, onChange, enabled });
    this.state = { name: version.name, build: version.build, status: enabled ? '' : 'inactif', next: '', notes: [], error: '' };
  }
  set(p) { Object.assign(this.state, p); this.onChange(); }
  // Cette version marche (page connectée, 10 s sans souci, ou appli déjà lancée) : elle est adoptée. Sans ça, l'exe relancé
  // quatre fois de suite la croirait en panne et reviendrait pour toujours à l'ancienne.
  works() { if (!this.enabled || this.adopted) return; this.adopted = true; confirmStart(this.dir); }
  start(fresh) {
    if (!this.enabled) return;
    setTimeout(() => this.works(), 10000).unref(); // ouverte depuis 10 s sans souci
    // au lancement (pas après un redémarrage en plein match) : installation automatique si rien n'est en cours
    const until = fresh ? Date.now() + (Number(process.env.TABLO_UPDATE_AUTO_MS) || 120000) : 0;
    const go = async () => { await this.check(); if (this.state.status === 'prête') this.autoApply(until); };
    setTimeout(go, Number(process.env.TABLO_UPDATE_DELAY_MS) || 8000).unref();
    setInterval(() => { if (this.state.status !== 'prête') this.check(); }, 60 * 60 * 1000).unref();
  }
  autoApply(until) { if (Date.now() > until) return; if (this.idle()) return this.apply(); setTimeout(() => this.autoApply(until), 3000).unref(); }

  async get(name) {
    const r = await fetch(URL_BASE + name, { cache: 'no-store', signal: AbortSignal.timeout(60000) });
    if (!r.ok) throw Object.assign(new Error('HTTP ' + r.status), { status: r.status });
    if (Number(r.headers.get('content-length')) > MAX) throw new Error('fichier trop lourd');
    return Buffer.from(await r.arrayBuffer());
  }

  async check() {
    if (!this.enabled || this.checking) return;
    this.checking = true;
    try {
      let v; try { v = JSON.parse((await this.get('version.json')).toString()); } catch (e) { if (e.status === 404) return this.set({ status: 'pas activée', error: '' }); throw e; }
      const build = Number(v.build), bad = readJson(path.join(this.dir, 'refusees.json')) || [];
      if (!Number.isInteger(build) || build <= this.state.build || bad.includes(build)) return this.set({ status: 'à jour', error: '' });
      const notes = (Array.isArray(v.notes) ? v.notes : []).slice(0, 8).map((x) => String(x).slice(0, 140));
      if (!fs.existsSync(path.join(this.dir, String(build), 'src', 'server.js'))) {
        this.set({ status: 'téléchargement', next: String(v.name || ''), notes, error: '' });
        const buf = await this.get('maj-' + build + '.gz');
        if (crypto.createHash('sha256').update(buf).digest('hex') !== v.sha256) throw new Error('fichier incomplet');
        this.unpack(buf, build);
      }
      this.set({ status: 'prête', next: String(v.name || ''), notes, error: '' });
    } catch (e) { this.set({ status: 'hors ligne', error: e.message }); }
    finally { this.checking = false; }
  }

  unpack(buf, build) {
    const { files } = JSON.parse(zlib.gunzipSync(buf, { maxOutputLength: MAX * 2 }).toString());
    const tmp = path.join(this.dir, 'tmp-' + Date.now()), final = path.join(this.dir, String(build));
    for (const [name, data] of Object.entries(files)) {
      const f = path.resolve(tmp, name);
      if (!f.startsWith(path.resolve(tmp) + path.sep)) throw new Error('fichier refusé : ' + name);
      fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(data, 'base64'));
    }
    for (const need of ['src/server.js', 'src/version.js', 'public/app.html', 'public/overlay.html']) if (!fs.existsSync(path.join(tmp, need))) throw new Error('mise à jour incomplète');
    // en une fois : jamais de version à moitié écrite
    // (sous Windows, l'antivirus peut tenir le dossier un instant : on réessaie)
    for (let n = 0; ; n++) { try { fs.renameSync(tmp, final); break; } catch (e) { if (n >= 10) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 100); } }
  }

  apply() {
    if (this.state.status !== 'prête') throw new Error('Aucune mise à jour à installer');
    if (!this.idle()) throw new Error('Un direct, un chrono ou une lecture est en cours : la mise à jour attendra le prochain lancement');
    this.set({ status: 'installation' });
    console.log(`\n   ↻ Mise à jour ${this.state.next} : redémarrage…\n`);
    setTimeout(() => process.exit(EXIT_UPDATE), 400);
  }
}
module.exports = { Updater, pickRoot, reject, EXIT_UPDATE };
