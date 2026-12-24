'use strict';
// ZAPP MEDIA LIVE — clips verticaux automatiques.
// À chaque replay ou ralenti, l'appli découpe l'action dans le fichier d'OBS et fabrique
// un clip 9:16 prêt pour TikTok / Reels / Shorts : vidéo au centre, fond flouté,
// score du moment en grand et ta signature (@) en bas.
const fs = require('fs');
const path = require('path');
const { frDate } = require('./fr');
const os = require('os');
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
    this.queue = []; this.busy = false;
    this.ffmpeg = findFfmpeg();
    this.ensureWork();
    process.on('exit', () => { if (this.child) try { this.child.kill(); } catch (e) { /* déjà fini */ } }); // appli fermée : ffmpeg ne reste pas derrière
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
  publicList(n = 60) { let own = 0, auto = 0; return this.list.filter((c) => (c.auto ? auto++ < 40 : own++ < n)).map(({ src, ...c }) => c); }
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
    const clip = { id: Math.random().toString(16).slice(2, 10), file: base + '.mp4', thumb: base + '.jpg', label, score: `${job.home.short} ${job.home.score} – ${job.away.score} ${job.away.short}`, meta: job.meta || '', at: Date.now(), status: 'en cours', error: '', seconds: Math.round(job.durSec * (job.speed ? 100 / job.speed : 1)) };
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
    const picked = all.filter((c) => c.type !== 'image' && !ASSEMBLED.includes(c.label)), card = all.filter((c) => c.type === 'image').pop();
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
    return this.assemble('RÉSUMÉ', picked, card, `${job.home.short} ${job.home.score} – ${job.away.score} ${job.away.short}`, `${clean(job.home.short)}-${job.home.score}-${job.away.score}-${clean(job.away.short)}`);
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
    await this.run(['-hide_banner', '-y', '-ss', '1', '-i', out, '-frames:v', '1', '-vf', 'scale=270:-2', path.join(this.dir, clip.thumb)]).catch(() => {});
  }

  run(args, timeoutMs = 180000) {
    return new Promise((resolve, reject) => {
      const p = this.child = spawn(this.ffmpeg, args, { cwd: this.work, windowsHide: true });
      // le direct passe avant : ffmpeg tourne en priorité basse
      // (« en dessous de la normale » plutôt que « basse » : sous Windows, « basse » peut être étouffée par OBS)
      try { os.setPriority(p.pid, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch (e) { /* non autorisé */ }
      let err = '';
      p.stderr.on('data', (d) => { err = (err + d).slice(-3000); });
      const t = setTimeout(() => { p.kill(); reject(new Error('Fabrication trop longue')); }, timeoutMs);
      p.on('error', (e) => { clearTimeout(t); reject(e); });
      p.on('close', (code) => { clearTimeout(t); code === 0 ? resolve() : reject(new Error((err.trim().split('\n').pop() || 'ffmpeg a échoué'))); });
    });
  }

  // Carte de score dessinée avec ffmpeg (logos ou pastilles couleur, scores, noms).
  // Retourne { inputs: [...args -i], chain: 'filtres', files: [à effacer] } pour l'entrée [base].
  scoreCard(id, job, y, big, firstInput, files) {
    const W = 1080, X = 60, CW = 960, H = big ? 300 : 236, logo = big ? 160 : 128;
    const cxH = big ? 170 : 160, cxA = W - cxH, ns = big ? 46 : 40;
    // au-delà de 99 points, chiffres plus petits sur la carte de fin : jamais sur les logos
    const long = Math.max(String(job.home.score).length, String(job.away.score).length) > 2;
    const sc = big ? (long ? 150 : 210) : 164, gap = 50, cy = y + H / 2 - 1;
    const inputs = [], pre = [];
    const txt = (name, value) => { const f = `${id}-${name}.txt`; fs.writeFileSync(path.join(this.work, f), String(value)); files.push(f); return f; };
    const col = (c, d) => /^#[0-9a-f]{6}$/i.test(c || '') ? '0x' + c.slice(1) : d;
    const D = (f, file, size, color, x, yy, extra = '') => `drawtext=fontfile=${FONTS[f]}:textfile=${file}:expansion=none:fontsize=${size}:fontcolor=${color}:x=${x}:y=${yy}${extra}`; // expansion=none : un « % » dans un nom reste un « % »
    const draws = [
      `drawbox=x=${X}:y=${y}:w=${CW}:h=${H}:color=0x081226@0.95:t=fill`,
      `drawbox=x=${X}:y=${y}:w=${CW}:h=8:color=0x2E7BFF:t=fill`,
      `drawbox=x=${X}:y=${y + H - 10}:w=${CW / 2}:h=10:color=${col(job.home.color, '0x2E7BFF')}:t=fill`,
      `drawbox=x=${X + CW / 2}:y=${y + H - 10}:w=${CW / 2}:h=10:color=${col(job.away.color, '0xFFD43B')}:t=fill`,
    ];
    const ly = y + 28, ny = ly + logo + 12;
    let n = firstInput; const logos = [];
    for (const [side, cx] of [['home', cxH], ['away', cxA]]) {
      const t = job[side];
      draws.push(`drawbox=x=${cx - logo / 2}:y=${ly}:w=${logo}:h=${logo}:color=${t.logoFile ? 'white' : col(t.color, '0x2E7BFF')}:t=fill`);
      if (t.logoFile) { inputs.push('-i', t.logoFile); logos.push({ n: n++, cx }); }
      else draws.push(D(0, txt(side + 'i', t.short), Math.round(logo * 0.42), '0x081226', `${cx}-text_w/2`, `${ly + logo / 2}-text_h/2`));
      draws.push(D(0, txt(side + 'n', t.short), ns, 'white', `${cx}-text_w/2`, ny));
    }
    draws.push(D(0, txt('hs', job.home.score), sc, 'white', `${W / 2 - gap}-text_w`, `${cy}-text_h/2`));
    draws.push(D(0, txt('as', job.away.score), sc, 'white', `${W / 2 + gap}`, `${cy}-text_h/2`));
    draws.push(`drawbox=x=${W / 2 - 18}:y=${cy - 6}:w=36:h=12:color=white@0.4:t=fill`);
    // vainqueur souligné (carte de fin)
    if (job.final && job.home.score !== job.away.score) {
      const home = job.home.score > job.away.score, w = Math.round(sc * [...String((home ? job.home : job.away).score)].reduce((t, ch) => t + (ch === '1' ? 0.27 : 0.47), 0));
      draws.push(`drawbox=x=${home ? W / 2 - gap - w : W / 2 + gap}:y=${y + H - 46}:w=${w}:h=8:color=0xFFD43B:t=fill`);
    }
    let chain = `[base]${draws.join(',')}[c0]`, last = 'c0';
    logos.forEach((l, i) => {
      pre.push(`[${l.n}:v]scale=${logo - 16}:${logo - 16}:force_original_aspect_ratio=decrease,format=rgba[lg${i}]`);
      chain += `;[${last}][lg${i}]overlay=x=${l.cx}-w/2:y=${ly + logo / 2}-h/2:eof_action=repeat[c${i + 1}]`; last = `c${i + 1}`;
    });
    return { inputs, chain: (pre.length ? pre.join(';') + ';' : '') + chain, out: last, files, bottom: y + H, txt, D };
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
    // Mise en page 1080 × 1920 (zones sûres TikTok / Reels : rien d'important en bas ni à droite)
    //  ~170 : étiquette REPLAY / RALENTI · 250 : carte de score · 520 : sport, période, chrono
    //  ~620 : la vidéo 16:9 en entier (aucune action coupée) · dessous : ton @
    const card = this.scoreCard(id, job, 250, false, 1, files);
    const { txt, D } = card;
    const sig = String(job.signature || '').trim();
    const after = [
      D(0, txt('tag', ' ' + clip.label + ' '), 50, '0x081226', '(w-text_w)/2', 160, ':box=1:boxcolor=0xFFD43B:boxborderw=16'),
      D(1, txt('meta', job.meta || ' '), 40, 'white@0.85', '(w-text_w)/2', card.bottom + 26, ':shadowcolor=black@0.6:shadowx=0:shadowy=3'),
      'drawbox=x=0:y=636:w=1080:h=4:color=0x2E7BFF@0.95:t=fill',
      'drawbox=x=0:y=1252:w=1080:h=4:color=0x2E7BFF@0.95:t=fill',
    ];
    if (sig) {
      after.push(D(0, txt('sig', sig), 74, 'white', '(w-text_w)/2', 1318, ':shadowcolor=black@0.6:shadowx=0:shadowy=5'));
      after.push(D(1, txt('cta', 'Tous les matchs en direct'), 36, '0xFFD43B', '(w-text_w)/2', 1412, ':shadowcolor=black@0.6:shadowx=0:shadowy=3'));
    }
    const fc = `[0:v]setpts=(PTS-STARTPTS)*${k.toFixed(4)},fps=30,split=2[a][b];`
      + '[a]scale=270:480:force_original_aspect_ratio=increase,crop=270:480,boxblur=14:3,scale=1080:1920,eq=brightness=-0.34:saturation=1.1[bg];'
      + '[b]scale=1080:608[fg];[bg][fg]overlay=0:640[base];'
      + card.chain + `;[${card.out}]` + after.join(',') + '[pre];'
      + `[${1 + card.inputs.length / 2}:v]format=rgba[zl];[pre][zl]overlay=x=(W-w)/2:y=44:shortest=1[v]`; // shortest : sans piste son, la ligne de marque (image fixe) ferait un clip sans fin
    const tempo = [];
    for (let s = 1 / k; s < 0.999;) { const step = Math.max(0.5, s); tempo.push(`atempo=${step.toFixed(3)}`); s /= step; }
    const out = path.join(this.dir, clip.file);
    const seek = job.fromEnd ? ['-sseof', String(-job.fromEnd)] : ['-ss', String(Math.max(0, job.startSec))];
    await this.run(['-hide_banner', '-y', ...seek, '-t', String(job.durSec), '-i', job.src, ...card.inputs, '-loop', '1', '-i', BRAND_LINE,
      '-filter_complex', fc, '-map', '[v]', '-map', '0:a:0?', ...(tempo.length ? ['-af', tempo.join(',')] : []),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-threads', '2',
      '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', '-shortest', out]);
    await this.run(['-hide_banner', '-y', '-ss', '0.8', '-i', out, '-frames:v', '1', '-vf', 'scale=270:-2', path.join(this.dir, clip.thumb)]).catch(() => {});
  }

  // Carte « score final » : une image verticale à poster en story après le match
  finalCard(job) {
    const d = new Date();
    const base = this.unique(`${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}h${pad(d.getMinutes())}-${pad(d.getSeconds())}_${clean(job.home.short)}-${job.home.score}-${job.away.score}-${clean(job.away.short)}_score-final`);
    const clip = { id: Math.random().toString(16).slice(2, 10), type: 'image', file: base + '.png', thumb: base + '.jpg', label: 'SCORE FINAL', score: `${job.home.short} ${job.home.score} – ${job.away.score} ${job.away.short}`, meta: job.meta || '', at: Date.now(), status: 'en cours', error: '', seconds: 0 };
    if (!this.ffmpeg) { clip.status = 'erreur'; clip.error = 'ffmpeg.exe introuvable : il doit être à côté de ZappMediaLive.exe'; }
    this.list.unshift(clip); this.save(); this.onChange();
    // fabriquée à la suite des clips (jamais deux ffmpeg en même temps pendant le direct)
    if (this.ffmpeg) { this.queue.push({ clip, run: () => this.cardRender(clip, job, d) }); this.next(); }
    return clip;
  }

  async cardRender(clip, job, d) {
    const id = clip.id, files = [];
    try { await this.cardRenderIn(clip, job, d, id, files); } finally {
      for (const f of files) { try { fs.unlinkSync(path.join(this.work, f)); } catch (e) { /* rien */ } }
    }
  }

  async cardRenderIn(clip, job, d, id, files) {
    // les noms longs débordent : on les coupe proprement
    job = { ...job, home: { ...job.home, name: String(job.home.name || job.home.short).slice(0, 18) }, away: { ...job.away, name: String(job.away.name || job.away.short).slice(0, 18) } };
    const card = this.scoreCard(id, { ...job, final: true }, 760, true, 0, files);
    const { txt, D } = card;
    const sig = String(job.signature || '').trim();
    const date = frDate(d);
    const after = [
      D(0, txt('tag', ' SCORE FINAL '), 64, '0x081226', '(w-text_w)/2', 540, ':box=1:boxcolor=0xFFD43B:boxborderw=20'),
      D(1, txt('date', `${job.sport || ''} · ${date}`.replace(/^ · /, '')), 40, 'white@0.75', '(w-text_w)/2', 666),
    ];
    // nom complet sous la carte, seulement s'il apporte quelque chose de plus que le nom court
    const full = (t) => t.name && t.name.toUpperCase() !== String(t.short || '').toUpperCase();
    if (full(job.home)) after.push(D(0, txt('hname', job.home.name), 44, 'white', "'max(60,170-text_w/2)'", card.bottom + 36));
    if (full(job.away)) after.push(D(0, txt('aname', job.away.name), 44, 'white', "'min(1020-text_w,910-text_w/2)'", card.bottom + 36));
    if (sig) after.push(D(0, txt('sig', sig), 80, 'white', '(w-text_w)/2', 1250), D(1, txt('cta', 'Revis le match et tous les replays'), 38, '0xFFD43B', '(w-text_w)/2', 1350));
    let inputs = [...card.inputs], sponsorChain = '', last = '';
    if (job.sponsorFile) {
      const n = card.inputs.length / 2;
      inputs.push('-i', job.sponsorFile);
      after.push('drawbox=x=290:y=1500:w=500:h=150:color=white@0.96:t=fill', D(1, txt('spt', 'PARTENAIRE DU MATCH'), 26, 'white@0.6', '(w-text_w)/2', 1460));
      sponsorChain = `;[${n}:v]scale=440:120:force_original_aspect_ratio=decrease,format=rgba[sp];[t1][sp]overlay=x=(W-w)/2:y=1575-h/2[v]`;
      last = 't1';
    }
    const nBg = inputs.length / 2; inputs.push('-i', BRAND_BG);
    const bg = `[${nBg}:v]scale=1080:1920,format=rgb24[base]`;
    const nBrand = inputs.length / 2; inputs.push('-i', BRAND_FULL);
    const brand = `;[${nBrand}:v]format=rgba[zb];[pre][zb]overlay=x=(W-w)/2:y=250[v]`;
    const fc = bg + ';' + card.chain + `;[${card.out}]` + after.join(',') + (last ? `[${last}]` + sponsorChain.replace('[v]', '[pre]') : '[pre]') + brand;
    await this.run(['-hide_banner', '-y', ...inputs, '-filter_complex', fc, '-map', '[v]', '-frames:v', '1', path.join(this.dir, clip.file)], 60000);
    await this.run(['-hide_banner', '-y', '-i', path.join(this.dir, clip.file), '-vf', 'scale=270:-2', path.join(this.dir, clip.thumb)]).catch(() => {});
  }
}

module.exports = { ASSEMBLED, Clips, findFfmpeg };
