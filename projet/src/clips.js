'use strict';
// ZAPP MEDIA LIVE — clips verticaux automatiques.
// À chaque replay ou ralenti, l'appli découpe l'action dans le fichier d'OBS et fabrique
// un clip 9:16 prêt pour TikTok / Reels / Shorts : vidéo au centre, fond flouté,
// score du moment en grand et ta signature (@) en bas.
const fs = require('fs');
const path = require('path');
const { frDate } = require('./fr');
const { Toile, teinte, largeur, ajuste, lignes, hexa, NAVY, JAUNE, BLANC } = require('./formes');
const { FORMATS, calque, taille } = require('./carte');
const os = require('os'), crypto = require('crypto');
const { spawn, spawnSync } = require('child_process');

const ASSETS = path.join(__dirname, '..', 'assets');
const FONTS = ['BarlowCondensed-800.ttf', 'Barlow-600.ttf'];
// Logos Zapp Media incrustés sur les clips et la carte de fin. Comme les polices, ils sont recopiés
// dans le dossier de travail : ffmpeg ne sait pas lire les fichiers rangés à l'intérieur du .exe.
const BRAND_LINE = 'zapp-ligne.png';
const BRAND_FULL = 'zapp-horizontal.png';
const BRAND_BG = 'zapp-fond-story.png'; // fond épuré de la carte de fin (marine, trame de petits ZM)
const WORK_FILES = [...FONTS, BRAND_LINE, BRAND_FULL, BRAND_BG];
const MAX_CLIPS = 400;
const X0 = 46, LARGE = 987; // le tableau de score : 987 px de large, centré dans les 1080
const ASSEMBLED = ['RÉSUMÉ', 'MONTAGE'];
const RECAP_SEG = 7, RECAP_CARD = 4; // résumé : secondes par action, secondes de carte finale

function findFfmpeg() {
  const exe = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg';
  const candidates = [
    process.env.TABLO_FFMPEG,
    process.pkg && path.join(path.dirname(process.execPath), exe),
    path.join(__dirname, '..', 'dist', 'ZappMediaLive', exe),
    path.join(__dirname, '..', 'dist', 'TABLO', exe),
    exe, // dans le PATH
  ].filter(Boolean);
  for (const c of candidates) {
    if (c !== exe && !fs.existsSync(c)) continue;
    try { const r = spawnSync(c, ['-hide_banner', '-version'], { timeout: 8000, windowsHide: true }); if (r.status === 0 || (r.error && r.error.code === 'ETIMEDOUT')) return c; } catch (e) { /* suivant */ } // trop lent au premier lancement (antivirus) : il est bien là
  }
  return '';
}

const clean = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Za-z0-9-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24) || 'X';
const pad = (n) => String(n).padStart(2, '0');
const score = ({ home, away }) => `${home.short} ${home.score} – ${away.score} ${away.short}`;

class Clips {
  constructor({ dataDir, onChange, hold }) {
    this.hold = hold || (() => false); // vrai : le PC peine, les clips automatiques attendent
    this.dir = path.join(dataDir, 'clips');
    this.work = path.join(this.dir, '.travail');
    fs.mkdirSync(this.work, { recursive: true });
    this.onChange = onChange || (() => {});
    this.listFile = path.join(dataDir, 'clips.json');
    try { this.list = JSON.parse(fs.readFileSync(this.listFile, 'utf8')); } catch (e) { this.list = []; }
    // un clip resté « en cours » vient d'un arrêt brutal : on le marque en erreur
    for (const c of this.list) if (c.status === 'en cours') { c.status = 'erreur'; c.error = 'L’appli a été arrêtée pendant la fabrication'; }
    this.queue = []; this.busy = false; this.children = new Set();
    this.cartes = new Map(); // les dernières images « score final » préparées pour une photo, par clé
    this.ffmpeg = findFfmpeg();
    this.ensureWork();
    process.on('exit', () => { for (const p of this.children) try { p.kill(); } catch (e) { /* déjà fini */ } }); // appli fermée : ffmpeg ne reste pas derrière
  }

  // dossier de travail + polices (en vrai fichier pour ffmpeg, pas dans l'exe) ; recréés s'ils ont été effacés
  ensureWork() {
    fs.mkdirSync(this.work, { recursive: true });
    for (const f of WORK_FILES) { const dst = path.join(this.work, f); if (!fs.existsSync(dst) || f.endsWith('.png')) { try { fs.writeFileSync(dst, fs.readFileSync(path.join(ASSETS, f))); } catch (e) { /* police absente */ } } }
  }

  // ne lance jamais d'erreur : un fichier tenu un instant par l'antivirus ne doit pas bloquer la fabrication
  save() {
    clearTimeout(this.again);
    try { fs.writeFileSync(this.listFile + '.tmp', JSON.stringify(this.list.slice(0, MAX_CLIPS), null, 2)); fs.renameSync(this.listFile + '.tmp', this.listFile); }
    catch (e) { console.log('  [erreur] sauvegarde des clips : ' + e.message); this.again = setTimeout(() => this.save(), 3000); }
  }
  // deux clips dans la même seconde (double appui) : jamais le même fichier
  unique(base) { let b = base; for (let n = 2; this.list.some((c) => c.file.startsWith(b + '.')); n++) b = `${base}-${n}`; return b; }
  get available() { return !!this.ffmpeg; }
  // les moments forts ne poussent jamais tes propres clips hors de la liste
  publicList(n = 60) { let own = 0, auto = 0; return this.list.filter((c) => (c.auto ? auto++ < 40 : own++ < n)).map(({ src, job, ...c }) => (job ? { ...c, photo: true } : c)); } // photo : on sait encore de quel match il s'agit, une photo peut s'y mettre
  // « Garder » : le moment fort rejoint tes clips
  keep(ids) {
    const want = new Set([].concat(ids).map(String)); let n = 0;
    for (const c of this.list) if (c.auto && want.has(c.id)) { delete c.auto; n++; }
    if (n) { this.save(); this.onChange(); }
  }

  // job : { src, startSec, durSec, speed, slow, home:{short,score}, away:{short,score}, meta, signature }
  enqueue(job) {
    const d = new Date();
    const label = job.label ? job.label : job.slow ? 'RALENTI' : job.manual ? 'ACTION' : 'REPLAY';
    const base = this.unique(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}h${pad(d.getMinutes())}-${pad(d.getSeconds())}_${clean(job.home.short)}-${job.home.score}-${job.away.score}-${clean(job.away.short)}_${clean(label).toLowerCase()}`);
    const clip = { id: Math.random().toString(16).slice(2, 10), file: base + '.mp4', thumb: base + '.jpg', label, score: score(job), meta: job.meta || '', at: Date.now(), status: 'en cours', error: '', seconds: Math.round(job.durSec * (job.speed ? 100 / job.speed : 1)) };
    if (job.auto) clip.auto = true;
    // la vidéo d'OBS, et le passage : c'est elle qui repasse en plein écran à la mi-temps (le clip, lui, est vertical)
    clip.src = { file: job.src, dur: job.durSec, speed: job.speed || 100, slow: !!job.slow, ...(job.fromEnd !== undefined ? { fromEnd: job.fromEnd } : { start: job.startSec }) };
    if (!this.ffmpeg) { clip.status = 'erreur'; clip.error = 'ffmpeg.exe introuvable : il doit être à côté de ZappMediaLive.exe'; }
    this.list.unshift(clip); this.save(); this.onChange();
    if (this.ffmpeg) { this.queue.push({ clip, job, run: () => this.render(clip, job) }); this.next(); }
    return clip;
  }

  // un ou plusieurs clips ; jamais un clip en fabrication, ni un clip qui sert à un montage en cours
  remove(ids) {
    const want = new Set([].concat(ids).map(String));
    const used = new Set([this.now, ...this.queue].filter(Boolean).flatMap((x) => x.uses || []));
    const gone = this.list.filter((c) => want.has(c.id) && c.status !== 'en cours' && !used.has(c.id));
    const kept = this.list.filter((c) => want.has(c.id)).length - gone.length;
    for (const c of gone) for (const f of [c.file, c.thumb]) { try { fs.unlinkSync(path.join(this.dir, f)); } catch (e) { /* déjà parti */ } }
    if (gone.length) { this.list = this.list.filter((x) => !gone.includes(x)); this.save(); this.onChange(); }
    if (kept) throw new Error(kept > 1 ? `${kept} clips servent à une fabrication en cours : réessaie dans un instant` : 'Un clip sert à une fabrication en cours : réessaie dans un instant');
  }

  // Montage : les clips choisis à la suite, du plus ancien au plus récent (7 s max chacun, 90 s en tout : la limite d'un Reel classique)
  montage(ids) {
    const want = new Set((ids || []).map(String));
    const all = this.list.filter((c) => want.has(c.id) && c.status === 'prêt').sort((a, b) => a.at - b.at);
    const picked = all.filter((c) => c.type !== 'image' && !ASSEMBLED.includes(c.label)), card = all.filter((c) => c.type === 'image' && c.format !== 'post').pop();
    if (picked.length < 2) throw new Error('Choisis au moins 2 clips vidéo (les résumés et montages ne comptent pas)');
    if (picked.length > 12) throw new Error('12 clips maximum par montage');
    return this.assemble('MONTAGE', picked, card, picked[picked.length - 1].score, picked[picked.length - 1].file.replace(/^[^_]*_[^_]*_|_[^_]*$/g, ''));
  }

  async next() {
    if (this.busy) return;
    // tes clips d'abord ; les moments forts ensuite, et seulement si OBS n'est pas à la peine
    let i = this.queue.findIndex((x) => !x.clip.auto);
    if (i < 0) { if (!this.queue.length) return; if (this.hold()) { clearTimeout(this.later); this.later = setTimeout(() => this.next(), 5000); return; } i = 0; }
    const [it] = this.queue.splice(i, 1);
    this.busy = true; this.now = it;
    try {
      this.ensureWork();
      await it.run();
      it.clip.status = 'prêt';
      try { it.clip.size = fs.statSync(path.join(this.dir, it.clip.file)).size; } catch (e) { /* rien */ }
    } catch (e) {
      it.clip.status = 'erreur'; it.clip.error = String(e.message || e).slice(0, 200);
    } finally { this.busy = false; this.now = null; }
    this.save(); this.onChange(); this.next();
  }

  // Résumé du match : les replays du match à la suite (7 s max chacun), puis la carte « score final ».
  // sources : clips vidéo prêts, du plus ancien au plus récent ; card : la carte (prête ou en file).
  recap(job, sources, card) {
    // au plus 8 actions et 50 s : on garde les plus récentes
    let picked = [], total = 0;
    for (const c of [...sources].reverse()) {
      const sec = Math.min(RECAP_SEG, Math.max(1, c.seconds || RECAP_SEG));
      if (picked.length >= 8 || total + sec > 50) break;
      picked.unshift(c); total += sec;
    }
    return this.assemble('RÉSUMÉ', picked, card, score(job), `${clean(job.home.short)}-${job.home.score}-${job.away.score}-${clean(job.away.short)}`);
  }

  assemble(label, picked, card, score, match) {
    const d = new Date();
    const base = this.unique(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}h${pad(d.getMinutes())}-${pad(d.getSeconds())}_${match}_${clean(label).toLowerCase()}`);
    const total = picked.reduce((s, c) => s + Math.min(RECAP_SEG, Math.max(1, c.seconds || RECAP_SEG)), 0);
    const clip = { id: Math.random().toString(16).slice(2, 10), file: base + '.mp4', thumb: base + '.jpg', label, score, meta: `${picked.length} action${picked.length > 1 ? 's' : ''}`, at: Date.now(), status: 'en cours', error: '', seconds: Math.round(total + (card ? RECAP_CARD : 0)) };
    if (!this.ffmpeg) { clip.status = 'erreur'; clip.error = 'ffmpeg.exe introuvable : il doit être à côté de ZappMediaLive.exe'; }
    this.list.unshift(clip); this.save(); this.onChange();
    if (this.ffmpeg) this.queue.push({ clip, uses: [...picked, card].filter(Boolean).map((c) => c.id), run: () => this.recapRender(clip, picked, card) }), this.next();
    return clip;
  }

  // lit la durée et la présence de son d'une vidéo (ffmpeg -i, sans ffprobe)
  probe(file) {
    return new Promise((resolve) => {
      const p = spawn(this.ffmpeg, ['-hide_banner', '-i', file], { windowsHide: true });
      let err = ''; p.stderr.on('data', (x) => { err += x; });
      p.on('error', () => resolve({ dur: 0, audio: false }));
      p.on('close', () => {
        const m = /Duration: (\d+):(\d+):([\d.]+)/.exec(err);
        resolve({ dur: m ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : 0, audio: /Stream #.*Audio:/.test(err) });
      });
    });
  }

  async recapRender(clip, picked, card) {
    const inputs = [], parts = [];
    let n = 0, total = 0;
    for (const c of picked) {
      const file = path.join(this.dir, c.file);
      if (!fs.existsSync(file)) continue;
      const info = await this.probe(file);
      if (!info.dur) continue;
      const D = Math.min(RECAP_SEG, info.dur), S = Math.max(0, info.dur - D); // la fin du clip : l'action
      inputs.push('-ss', S.toFixed(2), '-t', D.toFixed(2), '-i', file);
      const fo = Math.max(0, D - 0.25).toFixed(2);
      parts.push(`[${n}:v]scale=1080:1920,setsar=1,fps=30,format=yuv420p,fade=t=in:st=0:d=0.2,fade=t=out:st=${fo}:d=0.25[v${n}]`);
      parts.push(info.audio
        ? `[${n}:a]aresample=48000,aformat=channel_layouts=stereo,afade=t=in:d=0.2,afade=t=out:st=${fo}:d=0.25,asetpts=PTS-STARTPTS[a${n}]`
        : `anullsrc=r=48000:cl=stereo,atrim=duration=${D.toFixed(2)}[a${n}]`);
      n++; total += D;
    }
    if (!n) throw new Error('Aucun clip à assembler');
    const cardFile = card && card.status === 'prêt' ? path.join(this.dir, card.file) : '';
    if (cardFile && fs.existsSync(cardFile)) {
      inputs.push('-loop', '1', '-t', String(RECAP_CARD), '-i', cardFile);
      parts.push(`[${n}:v]scale=1080:1920,setsar=1,fps=30,format=yuv420p,fade=t=in:st=0:d=0.4[v${n}]`);
      parts.push(`anullsrc=r=48000:cl=stereo,atrim=duration=${RECAP_CARD}[a${n}]`);
      n++; total += RECAP_CARD;
    }
    const fc = parts.join(';') + ';' + Array.from({ length: n }, (_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${n}:v=1:a=1[v][a]`;
    const out = path.join(this.dir, clip.file);
    await this.run(['-hide_banner', '-y', ...inputs, '-filter_complex', fc, '-map', '[v]', '-map', '[a]',
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-threads', '2',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], 300000);
    clip.seconds = Math.round(total);
    await this.run(['-hide_banner', '-y', '-ss', '1', '-i', out, '-frames:v', '1', '-vf', 'scale=377:-2', path.join(this.dir, clip.thumb)]).catch(() => {});
  }

  run(args, timeoutMs = 180000) {
    return new Promise((resolve, reject) => {
      const p = spawn(this.ffmpeg, args, { cwd: this.work, windowsHide: true }); this.children.add(p);
      // le direct passe avant : ffmpeg tourne en priorité basse
      // (« en dessous de la normale » plutôt que « basse » : sous Windows, « basse » peut être étouffée par OBS)
      try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* non autorisé */ }
      let err = '';
      p.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
      const t = setTimeout(() => { p.kill(); reject(new Error('Fabrication trop longue')); }, timeoutMs);
      p.on('error', (e) => { clearTimeout(t); this.children.delete(p); reject(e); });
      p.on('close', (code) => { clearTimeout(t); this.children.delete(p); code === 0 ? resolve() : reject(new Error((err.trim().split('\n').pop() || 'ffmpeg a échoué'))); });
    });
  }

  // De quoi écrire dans une image : txt() range un texte dans un fichier, D() l'écrit avec ffmpeg
  // (expansion=none : un « % » dans un nom reste un « % »), base() le pose sur sa ligne même avec un accent.
  encre(id, files) {
    const txt = (name, value) => { const f = `${id}-${name}.txt`; fs.writeFileSync(path.join(this.work, f), String(value).trim() || ' '); files.push(f); return f; };
    const D = (f, file, size, color, x, y, extra = '') => `drawtext=fontfile=${FONTS[f]}:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=${color}:x=${x}:y=${y}${extra}`;
    return { txt, D, base: (y) => `${Math.round(y)}-max_glyph_a`, forme: (name, toile) => { const f = `${id}-${name}.png`; fs.writeFileSync(path.join(this.work, f), toile.png()); files.push(f); return f; } };
  }

  // Le tableau de score, avec les cases de l'antenne ; toutes les mesures suivent la suite de Fibonacci.
  // En haut, 89 px : l'étiquette jaune et le sport. Dessous, 233 px par ligne :
  //  - un clip : une seule ligne, une moitié par équipe, les scores en très grand au milieu ;
  //  - la carte de fin : une ligne par équipe (logo, nom entier, score), la case du vainqueur en jaune
  //    (si son maillot est déjà jaune : sa case reste blanche, et c'est celle du perdant qui s'éteint).
  // Retourne { inputs: [...args -i], chain: 'filtres', out, bottom } pour l'entrée [base].
  tableau(job, y, titre, infos, entree, { txt, D, base, forme, net }) {
    const { home, away } = job, pose = `overlay=${net ? 'format=rgb:' : ''}`, // net : une image, pas une vidéo : aucune couleur n'est arrondie
      eq = [home, away], P0 = path.join(ASSETS, FONTS[0]), H = 233, S = 55, y1 = y + 89 + 5;
    const t = new Toile(LARGE, 89 + 5 + H + (job.final ? 5 + H : 0)), draws = [], logos = [];
    const tons = [teinte(home.color), teinte(away.color, '#FFD43B')], cent = Math.max(...eq.map((e) => String(e.score).length)) > 2;
    const mot = (nom, texte, max, tailles, couleur, cx, by) => { const a = ajuste(P0, texte, max, tailles); draws.push(D(0, txt(nom, a.texte), a.taille, couleur, `${X0 + Math.round(cx)}-text_w/2`, base(by(a.taille)))); };
    const milieu = (haut, h) => (taille) => haut + h / 2 + taille * 0.35; // des capitales : 0,7 de la taille
    // un logo dans son rond blanc ; rend sa place au texte quand l'équipe n'en a pas
    const rond = (e, cx, cy, r) => { if (!e.logoFile) return false; t.rond(cx, cy - y, r, BLANC); logos.push({ file: e.logoFile, cx: X0 + cx, cy, d: Math.round(r * 1.528) }); return true; };

    const l = Math.round(largeur(P0, titre, 55)) + 89;
    t.case(0, 0, l, 89, JAUNE, { d: 21 }).case(l - 16, 0, LARGE - l + 16, 89, NAVY, { g: 21, a: 0.95 });
    mot('tag', titre, l, [55], hexa(NAVY), l / 2 - 5, milieu(y, 89));
    if (infos) mot('infos', infos, LARGE - l - 34, [55, 34, 21], 'white', (l + LARGE) / 2, milieu(y, 89));

    if (!job.final) {
      t.case(0, 94, 517, H, [tons[0].c1, tons[0].c2, 165], { d: S }).case(470, 94, 517, H, [tons[1].c1, tons[1].c2, 195], { g: S });
      eq.forEach((e, i) => {
        const cx = i ? LARGE - 106 : 106, encre = hexa(tons[i].encre), nom = String(e.short || '').toUpperCase();
        if (rond(e, cx, y1 + 85, 72)) mot('nom' + i, nom, 140, [55, 34, 21], encre, cx, () => y1 + 212);
        else mot('nom' + i, nom, 170, [89, 55, 34, 21], encre, cx, milieu(y1, H));
        draws.push(D(0, txt('score' + i, e.score), cent ? 144 : 233, encre, i ? X0 + 538 : `${X0 + 449}-text_w`, `${y1 + H / 2}-text_h/2`));
      });
    } else {
      // les deux noms à la même taille, celle du plus long
      const B = cent ? 466 : 377, A = LARGE - B + S - 8, x = (e) => (e.logoFile ? 233 : 55), essais = [[89, 2], [55, 3], [34, 4], [21, 5]];
      const noms = eq.map((e) => String(e.name || e.short || '').toUpperCase()), coupe = (e, n, ts) => lignes(P0, n, A - S - 13 - x(e), ts);
      const ecart = home.score - away.score, gagnant = ecart > 0 ? 0 : ecart < 0 ? 1 : -1, dore = gagnant >= 0 && Math.hypot(...tons[gagnant].c.map((v, k) => v - JAUNE[k])) < 89;
      const taille = Math.min(...eq.map((e, i) => coupe(e, noms[i], essais).taille));
      eq.forEach((e, i) => {
        const h = y1 + i * (H + 5), c = i === gagnant ? (dore ? BLANC : JAUNE) : dore ? NAVY : BLANC, L = coupe(e, noms[i], essais.filter((z) => z[0] === taille)).lignes, pas = taille + (taille < 55 ? 8 : 0);
        t.case(0, h - y, A, H, [tons[i].c1, tons[i].c2, 165], { d: S }).case(A - S + 8, h - y, B, H, c === BLANC ? [BLANC, [223, 231, 251], 180] : c, { g: S });
        rond(e, 116, h + 116, 89);
        L.forEach((m, k) => draws.push(D(0, txt(`nom${i}${k}`, m), taille, hexa(tons[i].encre), X0 + x(e), base(h + H / 2 + taille * 0.35 + (k - (L.length - 1) / 2) * pas))));
        draws.push(D(0, txt('score' + i, e.score), 233, hexa(c === NAVY ? BLANC : NAVY), `${X0 + LARGE - Math.round((B - S / 2) / 2)}-text_w/2`, `${h + H / 2}-text_h/2`));
      });
    }
    const inputs = ['-i', forme('tableau', t)];
    let chain = `[${entree}:v]format=rgba[fm];[base][fm]${pose}x=${X0}:y=${y}:eof_action=repeat,${draws.join(',')}[c0]`;
    logos.forEach((g, i) => {
      inputs.push('-i', g.file);
      chain += `;[${entree + 1 + i}:v]scale=${g.d}:${g.d}:force_original_aspect_ratio=decrease,format=rgba[lg${i}];[c${i}][lg${i}]${pose}x=${g.cx}-w/2:y=${g.cy}-h/2:eof_action=repeat[c${i + 1}]`;
    });
    return { inputs, chain, out: `c${logos.length}`, bottom: y + t.h };
  }

  async render(clip, job) {
    if (!fs.existsSync(job.src)) throw new Error('Fichier replay d’OBS introuvable sur ce PC');
    const k = job.speed ? 100 / job.speed : 1;
    const id = clip.id;
    const files = [];
    try { await this.renderIn(clip, job, k, id, files); } finally {
      for (const f of files) { try { fs.unlinkSync(path.join(this.work, f)); } catch (e) { /* rien */ } }
    }
  }

  async renderIn(clip, job, k, id, files) {
    // Mise en page 1080 × 1920, sur la suite de Fibonacci (rien d'important tout en bas ni à droite : TikTok et Reels y posent leurs boutons)
    //    89 : la marque · 186 : le tableau de score
    //   610 : la vidéo 16:9 en entier (aucune action coupée), 608 px de haut
    //  1312 : ton @ et l'invitation à te suivre
    const e = this.encre(id, files), { txt, D } = e, P0 = path.join(ASSETS, FONTS[0]);
    const tab = this.tableau(job, 186, clip.label, job.meta || '', 1, e);
    const after = ['drawbox=x=0:y=605:w=1080:h=5:color=0x2E7BFF:t=fill', 'drawbox=x=0:y=1218:w=1080:h=5:color=0x2E7BFF:t=fill'];
    const sig = String(job.signature || '').trim();
    if (sig) {
      const s = ajuste(P0, sig, LARGE, [89, 55, 34]);
      after.push(D(0, txt('sig', s.texte), s.taille, 'white', '(w-text_w)/2', e.base(1374), ':shadowcolor=black@0.6:shadowx=0:shadowy=5'));
      after.push(D(0, txt('cta', 'Tous les matchs en direct'), 55, '0xFFD43B', '(w-text_w)/2', e.base(1450), ':shadowcolor=black@0.6:shadowx=0:shadowy=3'));
    }
    const fc = `[0:v]setpts=(PTS-STARTPTS)*${k.toFixed(4)},fps=30,split=2[a][b];`
      + '[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=13:3,scale=1080:1920,eq=brightness=-0.34:saturation=1.1[bg];'
      + '[b]scale=1080:608[fg];[bg][fg]overlay=0:610[base];'
      + tab.chain + `;[${tab.out}]` + after.join(',') + '[pre];'
      + `[${1 + tab.inputs.length / 2}:v]format=rgba[zl];[pre][zl]overlay=x=(W-w)/2:y=89:shortest=1[v]`; // shortest : sans piste son, la ligne de marque (image fixe) ferait un clip sans fin
    const tempo = [];
    for (let s = 1 / k; s < 0.999;) { const step = Math.max(0.5, s); tempo.push(`atempo=${step.toFixed(3)}`); s /= step; }
    const out = path.join(this.dir, clip.file);
    const seek = job.fromEnd ? ['-sseof', String(-job.fromEnd)] : ['-ss', String(Math.max(0, job.startSec))];
    await this.run(['-hide_banner', '-y', ...seek, '-t', String(job.durSec), '-i', job.src, ...tab.inputs, '-loop', '1', '-i', BRAND_LINE,
      '-filter_complex', fc, '-map', '[v]', '-map', '0:a:0?', ...(tempo.length ? ['-af', tempo.join(',')] : []),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-threads', '2',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', out]);
    await this.run(['-hide_banner', '-y', '-ss', '0.8', '-i', out, '-frames:v', '1', '-vf', 'scale=377:-2', path.join(this.dir, clip.thumb)]).catch(() => {});
  }

  // Carte « score final » : une image verticale à poster en story après le match
  finalCard(job) {
    const clip = this.image(job, 'score-final', '.png');
    if (!this.ffmpeg) { clip.status = 'erreur'; clip.error = 'ffmpeg.exe introuvable : il doit être à côté de ZappMediaLive.exe'; }
    this.list.unshift(clip); this.save(); this.onChange();
    // fabriquée à la suite des clips (jamais deux ffmpeg en même temps pendant le direct)
    if (this.ffmpeg) { this.queue.push({ clip, run: () => this.cardRender(clip, job) }); this.next(); }
    return clip;
  }

  // une image « score final » de plus : son nom, et de quoi la refaire plus tard avec une photo, même quand un autre match a commencé
  image(job, nom, ext, plus) {
    const d = new Date(), base = this.unique(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}h${pad(d.getMinutes())}-${pad(d.getSeconds())}_${clean(job.home.short)}-${job.home.score}-${job.away.score}-${clean(job.away.short)}_${nom}`);
    const cote = ({ logoFile, ...e }) => e, { sponsorFile, signature, home, away, ...reste } = job;
    return { id: Math.random().toString(16).slice(2, 10), type: 'image', file: base + ext, thumb: base + (ext === '.jpg' ? '-mini.jpg' : '.jpg'), label: 'SCORE FINAL', score: score(job), meta: job.meta || '', at: Date.now(), status: 'en cours', error: '', seconds: 0, ...plus, job: { ...reste, home: cote(home), away: cote(away) } };
  }

  // Avec ta photo, 1 : ce que le téléphone pose dessus, en story et en publication. Tant que rien ne change, la même image revient aussitôt.
  async carte(job) {
    if (!this.ffmpeg) throw new Error('ffmpeg.exe introuvable : il doit être à côté de ZappMediaLive.exe');
    const { home, away, sport, date, signature, sponsorFile } = job, cle = crypto.createHash('sha1').update(JSON.stringify([home, away, sport, new Date(date).toDateString(), signature, sponsorFile])).digest('hex').slice(0, 16), sur = { assets: ASSETS, police: FONTS[0], logo: BRAND_FULL };
    const c = this.cartes.get(cle) || { job, vues: (async () => ({ story: await calque(this, job, 'story', sur), post: await calque(this, job, 'post', sur) }))() }; this.cartes.delete(cle); this.cartes.set(cle, c); if (this.cartes.size > 8) this.cartes.delete(this.cartes.keys().next().value);
    try { return { cle, score: score(job), ...(await c.vues) }; } catch (e) { this.cartes.delete(cle); throw e; }
  }
  // 2 : l'image finie, telle qu'il l'a montrée, rangée avec tes clips. remplace : la même, avant de reprendre le cadrage
  async photo(cle, format, buf, remplace) {
    const c = this.cartes.get(cle), f = FORMATS[format], non = (code, m) => Object.assign(new Error(m), { code });
    if (!f || taille(buf) !== `${f.w}x${f.h}`) throw non(400, 'Cette image n’est pas au bon format'); if (!c) throw non(409, 'L’appli a redémarré sur le PC : recommence');
    const clip = this.image(c.job, `score-final-${format === 'post' ? 'publication' : 'story'}`, '.jpg', { format, status: 'prêt', size: buf.length }), ici = (x) => path.join(this.dir, x);
    fs.writeFileSync(ici(clip.file), buf); await this.run(['-hide_banner', '-y', '-i', ici(clip.file), '-vf', 'scale=377:-2', ici(clip.thumb)]).catch(() => { clip.thumb = clip.file; });
    this.list.unshift(clip); if (this.list.some((x) => x.id === remplace && x.format === format)) try { this.remove(remplace); } catch (e) { /* elle sert au résumé en cours : elle reste */ }
    this.save(); this.onChange(); return { clip, job: c.job };
  }

  async cardRender(clip, job) {
    const id = clip.id, files = [];
    try { await this.cardRenderIn(clip, job, id, files); } finally {
      for (const f of files) { try { fs.unlinkSync(path.join(this.work, f)); } catch (e) { /* rien */ } }
    }
  }

  async cardRenderIn(clip, job, id, files) {
    // Même tableau que les clips. Avec un partenaire, l'ensemble commence à 233 px ; sans, à 377 : le regard tombe au nombre d'or de l'image.
    const e = { ...this.encre(id, files), net: true }, { txt, D } = e, P0 = path.join(ASSETS, FONTS[0]), haut = job.sponsorFile ? 233 : 377;
    const tab = this.tableau({ ...job, final: true }, haut + 176 + 55, 'SCORE FINAL', `${job.sport || ''} · ${frDate(new Date(job.date || Date.now()))}`.replace(/^ · /, ''), 0, e);
    const after = ['null'], inputs = [...tab.inputs], n = inputs.length / 2, sig = String(job.signature || '').trim();
    let y = tab.bottom;
    if (sig) {
      const s = ajuste(P0, sig, LARGE, [89, 55, 34]);
      after.push(D(0, txt('sig', s.texte), s.taille, 'white', '(w-text_w)/2', e.base(y + 151)), D(0, txt('cta', 'Revivez le match et tous les replays'), 55, '0xFFD43B', '(w-text_w)/2', e.base(y + 227)));
      y += 227;
    }
    let fin = '';
    if (job.sponsorFile) {
      after.push(D(0, txt('part', 'PARTENAIRE DU MATCH'), 34, 'white', '(w-text_w)/2', e.base(y + 79)));
      inputs.push('-i', e.forme('plaque', new Toile(610, 233).case(0, 0, 610, 233, BLANC, { g: 55, d: 55 })), '-i', job.sponsorFile);
      fin = `;[${n}:v]format=rgba[pl];[t0][pl]overlay=format=rgb:x=235:y=${y + 100}[t1];[${n + 1}:v]scale=474:165:force_original_aspect_ratio=decrease,format=rgba[sp];[t1][sp]overlay=format=rgb:x=(W-w)/2:y=${y + 100 + 116}-h/2[t2]`;
    }
    const nBg = inputs.length / 2; inputs.push('-i', BRAND_BG, '-i', BRAND_FULL);
    const fc = `[${nBg}:v]scale=1080:1920,format=rgb24[base];${tab.chain};[${tab.out}]${after.join(',')}[t0]${fin};[${nBg + 1}:v]format=rgba[zb];[${fin ? 't2' : 't0'}][zb]overlay=format=rgb:x=(W-w)/2:y=${haut}[v]`;
    await this.run(['-hide_banner', '-y', ...inputs, '-filter_complex', fc, '-map', '[v]', '-frames:v', '1', path.join(this.dir, clip.file)], 60000);
    await this.run(['-hide_banner', '-y', '-i', path.join(this.dir, clip.file), '-vf', 'scale=377:-2', path.join(this.dir, clip.thumb)]).catch(() => {});
  }
}

module.exports = { ASSEMBLED, Clips, findFfmpeg };
