'use strict';
// ZAPP MEDIA LIVE — bilans partenaires.
// Pendant le match, l'appli mesure le temps où chaque partenaire est VRAIMENT visible par le public
// (OBS diffuse ou enregistre, et son logo est à l'image), garde quelques captures de l'antenne,
// puis fabrique un document A4 (PDF + image) à envoyer au partenaire.
const fs = require('fs');
const path = require('path');
const { frDate, frNumber } = require('./fr');

const MAX_REPORTS = 60;
const STALE_MS = 3 * 3600 * 1000; // match fini depuis longtemps : l'antenne d'aujourd'hui n'est pas pour lui
const SHOT_AFTER = { bar: 1500, banner: 1500, full: 1500, best: 2500, ad: 2000 };
const SHOT_GAP = Number(process.env.TABLO_SHOT_GAP_MS) || 5 * 60 * 1000, SHOTS_PER_KIND = 2;
const KINDS = ['ad', 'best', 'full', 'banner', 'bar']; // du plus fort au plus discret
const LABEL = { bar: 'Logo sous le score', banner: 'Bandeau « Partenaire officiel »', full: 'Écran plein (mi-temps, fin du match…)', best: 'Temps forts rejoués en plein écran', ad: 'Spot plein écran' };
const SHORT = { bar: 'Sous le score', banner: 'Bandeau', full: 'Écran plein', best: 'Temps forts', ad: 'Spot' };
const BOLD = 'BarlowCondensed-800.ttf', TEXT = 'Barlow-600.ttf';

const cleanName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'Partenaire';
const pad = (n) => String(n).padStart(2, '0');

function duration(ms) {
  const s = Math.round(ms / 1000);
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 ? `${m} min ${pad(s % 60)}` : `${m} min`;
  return m % 60 ? `${Math.floor(m / 60)} h ${pad(m % 60)}` : `${m / 60} h`;
}

// dimensions d'un JPEG (en-tête SOF)
function jpegSize(b) {
  for (let i = 2; i + 9 < b.length;) {
    if (b[i] !== 0xff) { i++; continue; }
    const m = b[i + 1]; if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) return { h: b.readUInt16BE(i + 5), w: b.readUInt16BE(i + 7) };
    if (m === 0xff || (m >= 0xd0 && m <= 0xd8)) { i += m === 0xff ? 1 : 2; continue; }
    i += 2 + b.readUInt16BE(i + 2);
  }
  return { w: 16, h: 9 };
}

// Un PDF d'une page A4 qui contient l'image JPEG (aucun logiciel à installer)
function jpegToPdf(jpg, w, h, title) {
  const parts = [], offs = []; let len = 0;
  const push = (b) => { const x = Buffer.isBuffer(b) ? b : Buffer.from(b, 'latin1'); parts.push(x); len += x.length; };
  const obj = (n, head, stream) => { offs[n] = len; push(`${n} 0 obj\n${head}\n`); if (stream) { push('stream\n'); push(stream); push('\nendstream\n'); } push('endobj\n'); };
  const PW = 595.28, PH = 841.89, content = Buffer.from(`q ${PW} 0 0 ${PH} 0 0 cm /I Do Q`);
  const t = Buffer.from('\ufeff' + title, 'utf16le').swap16().toString('hex').toUpperCase();
  push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  obj(3, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] /Resources << /XObject << /I 4 0 R >> >> /Contents 5 0 R >>`);
  obj(4, `<< /Type /XObject /Subtype /Image /Width ${w} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  obj(5, `<< /Length ${content.length} >>`, content);
  obj(6, `<< /Title <${t}> >>`);
  const xref = len;
  push(`xref\n0 7\n0000000000 65535 f \n${[1, 2, 3, 4, 5, 6].map((n) => String(offs[n]).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size 7 /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(parts);
}

class Bilans {
  constructor({ dataDir, clips, onChange, logoFile }) {
    this.dir = path.join(dataDir, 'bilans');
    this.file = path.join(dataDir, 'bilans.json');
    this.clips = clips; this.onChange = onChange || (() => {}); this.logoFile = logoFile || (() => '');
    try { this.list = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { this.list = []; }
    if (!Array.isArray(this.list)) this.list = [];
    for (const r of this.list) for (const p of Object.values(r.partners || {})) if (p.doc && p.doc.status === 'en cours') p.doc = null; // coupé pendant la fabrication
    this.pending = null;     // antenne d'avant « Nouveau match » (écran d'attente) : rattachée au match suivant
    this.visible = new Map(); // « partenaire/format » → { since, item }
    this.lastTick = 0; this.lastSave = Date.now(); this.dirty = false; this.current = null;
  }

  save() {
    this.dirty = false; this.lastSave = Date.now();
    // les matchs sans aucune antenne ne servent à rien, sauf celui en cours
    this.list = this.list.filter((r) => r === this.current || Object.keys(r.partners).length).slice(0, MAX_REPORTS);
    try { fs.writeFileSync(this.file + '.tmp', JSON.stringify(this.list, null, 1)); fs.renameSync(this.file + '.tmp', this.file); }
    catch (e) { console.log('  [erreur] sauvegarde des bilans : ' + e.message); }
  }

  fresh(id) { return { id, lastAt: 0, streamMs: 0, recordMs: 0, views: 0, partners: {} }; }
  find(id) { return this.list.find((r) => r.id === Number(id)); }

  // Le bilan où compter en ce moment : celui du match lancé, ou l'attente d'avant-match
  target(matchId, now) {
    if (!matchId) return (this.pending = this.pending || this.fresh(0));
    let r = this.find(matchId);
    const last = Math.max(matchId, r ? r.lastAt : 0);
    if (now - last > STALE_MS) { if (this.pending && now - this.pending.lastAt > STALE_MS) this.pending = null; return (this.pending = this.pending || this.fresh(0)); }
    if (!r) {
      r = this.fresh(matchId);
      if (this.pending && matchId > this.pending.lastAt - 1000 && now - this.pending.lastAt < STALE_MS) { r = Object.assign(this.pending, { id: matchId }); this.moveShots(r); }
      this.pending = null;
      this.list.unshift(r); this.list.sort((a, b) => b.id - a.id);
    }
    return r;
  }
  moveShots(r) { const from = path.join(this.dir, '0'), to = path.join(this.dir, String(r.id)); try { if (fs.existsSync(from)) fs.renameSync(from, to); } catch (e) { for (const p of Object.values(r.partners)) p.shots = []; } }

  partner(r, it) {
    const p = r.partners[it.key] = r.partners[it.key] || { name: it.name, logo: it.logo || '', ms: 0, n: 0, kinds: {}, shots: [], doc: null };
    p.name = it.name; if (it.logo) p.logo = it.logo;
    return p;
  }

  // view : { matchId, match:{sport,home,away}, live:'stream'|'record'|'', items:[{key,name,logo,kind}] }
  tick(now, view) {
    const dt = this.lastTick ? Math.min(1000, Math.max(0, now - this.lastTick)) : 0;
    this.lastTick = now;
    if (!view.live) { this.visible.clear(); if (this.dirty) this.flush(now, true); return; }
    const r = this.target(view.matchId, now); this.current = r;
    Object.assign(r, view.match);
    r.lastAt = now; r[view.live === 'stream' ? 'streamMs' : 'recordMs'] += dt; this.dirty = true;
    const keys = new Set(), seen = new Map();
    for (const it of view.items) {
      const id = it.key + '/' + it.kind; if (seen.has(id)) continue;
      const old = this.visible.get(id), p = this.partner(r, it), k = p.kinds[it.kind] = p.kinds[it.kind] || { ms: 0, n: 0 };
      k.ms += dt; if (!old) { k.n++; p.n++; }
      // deux formats en même temps (bandeau + logo sous le score) : le temps total ne compte qu'une fois
      if (!keys.has(it.key)) { keys.add(it.key); p.ms += dt; }
      seen.set(id, { since: old ? old.since : now, item: it });
    }
    this.visible = seen;
    this.flush(now);
  }
  flush(now, force) { if (this.dirty && (force || now - this.lastSave > 5000)) { this.save(); this.onChange(); } }

  // ---------- Captures de l'antenne ----------
  wantShot(now) {
    if (!this.current) return null;
    for (const kind of KINDS) for (const { since, item } of this.visible.values()) {
      if (item.kind !== kind || now - since < SHOT_AFTER[kind]) continue;
      const p = this.current.partners[item.key]; if (!p) continue;
      const mine = p.shots.filter((s) => s.kind === kind);
      if (mine.length >= SHOTS_PER_KIND || (mine.length && now - mine[mine.length - 1].at < SHOT_GAP)) continue;
      return { report: this.current, key: item.key, kind, since };
    }
    return null;
  }
  // la capture a pris quelques dixièmes de seconde : on ne la garde que si le partenaire est encore à l'image
  addShot(w, buf, now) {
    const v = this.visible.get(w.key + '/' + w.kind);
    if (!v || v.since !== w.since || !buf || buf.length < 1000) return false;
    const p = w.report.partners[w.key]; if (!p) return false;
    const d = path.join(this.dir, String(w.report.id)); fs.mkdirSync(d, { recursive: true });
    const file = `antenne-${cleanName(w.key)}-${w.kind}-${now}.jpg`;
    fs.writeFileSync(path.join(d, file), buf);
    p.shots.push({ kind: w.kind, file, at: now }); this.dirty = true;
    return true;
  }

  // logo du partenaire principal sur l'image de score final
  addCard(matchId, it) { const r = this.find(matchId); if (!r || !it) return; const p = this.partner(r, it); if (!p.card && p.doc && p.doc.status === 'prêt') p.doc = null; p.card = true; this.dirty = true; this.flush(Date.now(), true); }

  // ---------- Pour l'iPhone et la page PC ----------
  // document encore juste ? (le match a pu continuer après sa fabrication)
  docOf(r, p) { const d = p.doc; return d && d.status === 'prêt' && (p.ms - d.ms > 30000 || d.score !== this.score(r)) ? null : d; }
  score(r) { return `${r.home.score}-${r.away.score}`; }
  publicList(n = 12) {
    return this.list.filter((r) => r.id && Object.values(r.partners).some((p) => p.ms >= 1000)).slice(0, n).map((r) => ({
      id: r.id, sport: r.sport, home: r.home, away: r.away, views: r.views || 0, ms: r.streamMs + r.recordMs,
      partners: Object.entries(r.partners).filter(([, p]) => p.ms >= 1000).sort((a, b) => b[1].ms - a[1].ms).map(([key, p]) => ({ key, name: p.name, logo: p.logo, time: duration(p.ms), n: p.n, doc: this.docOf(r, p) })),
    }));
  }
  setViews(id, v) { const r = this.find(id); if (!r) return; r.views = Math.max(0, Math.min(1e9, Math.round(Number(v) || 0))); for (const p of Object.values(r.partners)) if (p.doc && p.doc.status !== 'en cours') p.doc = null; this.save(); this.onChange(); }
  remove(id) {
    const r = this.find(id); if (!r) return;
    this.list = this.list.filter((x) => x !== r); if (this.current === r) { this.current = null; this.visible.clear(); }
    fs.rmSync(path.join(this.dir, String(r.id)), { recursive: true, force: true });
    this.save(); this.onChange();
  }

  // ---------- Document ----------
  make(id, key, signature) {
    const r = this.find(id), p = r && r.partners[key];
    if (!p) throw new Error('Bilan introuvable');
    if (!this.clips.ffmpeg) throw new Error('ffmpeg.exe introuvable : il doit être à côté de ZappMediaLive.exe');
    if (p.doc && p.doc.status === 'en cours') return;
    const d = new Date(r.id), base = `Bilan_${cleanName(p.name)}_${cleanName(r.home.short)}-${r.home.score}-${r.away.score}-${cleanName(r.away.short)}_${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}h${pad(d.getMinutes())}`;
    const doc = p.doc = { status: 'en cours', error: '', image: base + '.jpg', pdf: base + '.pdf', at: Date.now(), ms: p.ms, score: this.score(r) };
    this.save(); this.onChange();
    // même file d'attente que les clips : jamais deux fabrications en même temps pendant le direct
    const job = { status: '', error: '', file: '' };
    this.clips.queue.push({ clip: job, run: async () => {
      try { await this.render(r, p, doc, signature); doc.status = 'prêt'; }
      catch (e) { doc.status = 'erreur'; doc.error = String(e.message || e).slice(0, 200); }
      this.save(); this.onChange();
    } });
    this.clips.next();
  }

  async render(r, p, doc, signature) {
    const W = 1654, H = 2339, X = 110, CW = W - 2 * X, dir = path.join(this.dir, String(r.id));
    fs.mkdirSync(dir, { recursive: true });
    const files = [], inputs = ['-f', 'lavfi', '-i', `color=c=white:s=${W}x${H}:d=1`], pics = [], draws = [];
    const tag = `bilan-${Date.now()}`;
    const T = (font, text, size, color, x, y) => {
      const f = `${tag}-${files.length}.txt`; fs.writeFileSync(path.join(this.clips.work, f), String(text)); files.push(f);
      draws.push(`drawtext=fontfile=${font}:textfile=${f}:expansion=none:fontsize=${size}:fontcolor=${color}:x=${x}:y=${y}`);
    };
    const box = (x, y, w, h, c) => draws.push(`drawbox=x=${x}:y=${y}:w=${w}:h=${h}:color=${c}:t=fill`);
    const pic = (file, x, y, w, h, pre) => { pics.push({ file, x, y, w, h, pre }); };
    // texte posé sur une ligne commune, quelle que soit la forme des lettres
    const base = (y) => `${y}-ascent`;
    const NAVY = '0x081226', BLUE = '0x2E7BFF', YEL = '0xFFD43B', GREY = '0x5B6884', RULE = '0xDCE3F0';
    const total = r.streamMs + r.recordMs, live = r.streamMs > 0;

    // En-tête
    box(0, 0, W, 220, NAVY); box(0, 220, W, 8, BLUE);
    pic(path.join(this.clips.work, 'zapp-ligne.png'), X, 79, 680, 63);
    T(BOLD, 'BILAN PARTENAIRE', 60, YEL, `${W - X}-text_w`, base(131));

    // Partenaire + match
    const logo = this.logoFile(p.logo), tx = logo ? X + 400 : X, tw = W - X - tx;
    if (logo) { box(X, 300, 360, 240, RULE); box(X + 2, 302, 356, 236, 'white'); pic(logo, X + 24, 324, 312, 192); }
    const name = p.name.length > 40 ? p.name.slice(0, 39) + '…' : p.name;
    T(BOLD, name, Math.min(96, Math.floor(tw / (name.length * 0.47))), NAVY, tx, base(390));
    const vs = `${r.home.name} ${r.home.score} – ${r.away.score} ${r.away.name}`;
    T(TEXT, vs, Math.min(38, Math.floor(tw / (vs.length * 0.56))), NAVY, tx, base(462));
    const date = frDate(new Date(r.id), true);
    T(TEXT, `${r.sport} · ${date}`, 32, GREY, tx, base(518));

    // Chiffres clés
    const share = total ? Math.min(100, Math.round((p.ms / total) * 100)) : 0;
    const tiles = [[duration(p.ms), 'visible à l’écran'], [String(p.n), p.n > 1 ? 'passages' : 'passage']];
    if (share >= 5) tiles.push([`${share} %`, live ? 'du temps de direct' : 'du match filmé']);
    if (r.views) tiles.push([frNumber(r.views), live ? 'vues du direct' : 'vues']);
    const gap = 24, w = Math.floor((CW - gap * (tiles.length - 1)) / tiles.length);
    const bigSize = Math.min(112, ...tiles.map(([t]) => Math.floor((w - 40) / (t.length * 0.43))));
    tiles.forEach(([big, small], i) => {
      const x = X + i * (w + gap); box(x, 610, w, 230, i ? NAVY : BLUE);
      T(BOLD, big, bigSize, 'white', `${x + w / 2}-text_w/2`, base(746));
      T(TEXT, small, Math.min(30, Math.floor((w - 30) / (small.length * 0.5))), 'white@0.88', `${x + w / 2}-text_w/2`, base(802));
    });

    // Détail par format
    let y = 930; T(BOLD, 'DÉTAIL DE VOTRE VISIBILITÉ', 44, NAVY, X, base(y)); y += 28;
    const row = (a, b, c) => { box(X, y, CW, 2, RULE); T(TEXT, a, 34, NAVY, X, base(y + 50)); if (b) T(TEXT, b, 34, GREY, `1190-text_w`, base(y + 50)); T(BOLD, c, 42, BLUE, `${W - X}-text_w`, base(y + 52)); y += 74; };
    for (const k of KINDS) { const v = p.kinds[k]; if (v && v.ms >= 500) row(LABEL[k], `${v.n} passage${v.n > 1 ? 's' : ''}`, duration(v.ms)); }
    if (p.card) row('Image de score final', '', 'Votre logo');
    box(X, y, CW, 2, RULE);

    // Captures de l'antenne : une par format d'abord, puis les suivantes
    const shots = []; const ok = (s) => fs.existsSync(path.join(dir, s.file));
    for (let i = 0; i < SHOTS_PER_KIND; i++) for (const k of KINDS) { const s = p.shots.filter((x) => x.kind === k && ok(x))[i]; if (s) shots.push(s); }
    const top = y + 104, room = H - 150 - 70 - top;
    if (shots.length) {
      T(BOLD, live ? 'À L’ANTENNE' : 'À L’IMAGE', 44, NAVY, X, base(y + 76));
      const cells = [], CAP = 46; // hauteur de la légende sous chaque image
// toujours en 16:9 : une image rognée pourrait couper le logo du partenaire
      const grid = (cols, n) => { const bw = (CW - 24 * (cols - 1)) / cols, bh = Math.round(bw * 9 / 32) * 2; for (let i = 0; i < n; i++) cells.push([X + (i % cols) * (bw + 24), top + Math.floor(i / cols) * (bh + CAP + 20), bw, bh]); };
      if (shots.length >= 4 && room >= 904) grid(2, 4);
      else if (shots.length >= 6 && room >= 632) grid(3, 6);
      else if (shots.length >= 3) { const bw = 950, sw = CW - bw - 24, sh = 258; cells.push([X, top, bw, 534], [X + bw + 24, top, sw, sh], [X + bw + 24, top + sh + CAP + 10, sw, sh]); }
      else if (shots.length === 2) { grid(2, 2); }
      else { const bh = Math.min(room - CAP, 700), bw = Math.round(bh * 16 / 9 / 2) * 2; cells.push([X, top, Math.min(CW, bw), bh]); }
      cells.forEach(([cx, cy, cw, ch], i) => {
        const s = shots[i], d = new Date(s.at), file = path.join(dir, s.file), z = jpegSize(fs.readFileSync(file)), tall = z.h > z.w;
        // logo sous le score : on zoome sur le haut gauche de l'image, sinon il est trop petit pour être lu. 61,8 % : la barre y tient en entier
        const zoom = s.kind === 'bar' && !tall ? 'crop=trunc(iw*0.309)*2:trunc(ih*0.309)*2:0:0,' : '';
        box(cx, cy, cw, ch, NAVY);
        pic(file, cx, cy, cw, ch, tall ? `scale=${cw}:${ch}:force_original_aspect_ratio=decrease` : `${zoom}scale=${cw}:${ch}:force_original_aspect_ratio=increase,crop=${cw}:${ch}:0:${s.kind === 'bar' ? 0 : '(ih-oh)/2'}`);
        T(TEXT, `${SHORT[s.kind]} · ${pad(d.getHours())}h${pad(d.getMinutes())}`, 28, GREY, cx, base(cy + ch + 34));
      });
    }

    // Pied de page
    box(0, H - 150, W, 150, NAVY);
    if (signature) T(BOLD, signature, 60, 'white', X, base(H - 55));
    T(TEXT, live ? 'Temps mesuré automatiquement pendant le direct' : 'Temps mesuré automatiquement pendant le match filmé', 28, 'white@0.75', `${W - X}-text_w`, base(H - 62));

    // Assemblage : fonds et textes, puis les images par-dessus
    let chain = `[0:v]format=rgb24,${draws.join(',')}[l0]`, last = 'l0', pre = '';
    pics.forEach((q, i) => {
      inputs.push('-i', q.file);
      pre += `[${i + 1}:v]${q.pre || `scale=${q.w}:${q.h}:force_original_aspect_ratio=decrease`},format=rgba[p${i}];`;
      chain += `;[${last}][p${i}]overlay=x=${q.x}+(${q.w}-w)/2:y=${q.y}+(${q.h}-h)/2:format=rgb[l${i + 1}]`; last = `l${i + 1}`;
    });
    const fc = pre + chain + `;[${last}]null[out]`;
    const img = path.join(dir, doc.image);
    try { await this.clips.run(['-hide_banner', '-y', ...inputs, '-filter_complex', fc, '-map', '[out]', '-frames:v', '1', '-pix_fmt', 'yuvj444p', '-q:v', '2', img], 60000); }
    finally { for (const f of files) { try { fs.unlinkSync(path.join(this.clips.work, f)); } catch (e) { /* rien */ } } }
    fs.writeFileSync(path.join(dir, doc.pdf), jpegToPdf(fs.readFileSync(img), W, H, `Bilan partenaire ${p.name} – ${vs}`));
  }
}

module.exports = { Bilans, duration, jpegToPdf };
