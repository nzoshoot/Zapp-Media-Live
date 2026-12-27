// TABLO — connexion temps réel partagée (appli iPhone, overlays, page PC, calibrage)
(function () {
  const listeners = [];
  // La clé de cet appareil (rien sur le PC lui-même). Gardée aussi hors des cookies : s'ils se perdent, la page d'attente la retrouve.
  const { cle = '', moi = '' } = document.documentElement.dataset;
  if (cle) try { localStorage.setItem('zapp-cle', cle); } catch (e) { /* navigation privée */ }
  if (/[?&]cle=/.test(location.search)) { const q = new URLSearchParams(location.search); q.delete('cle'); history.replaceState(null, '', location.pathname + (String(q) && '?' + q)); }
  // Un téléphone ouvre certains liens hors de l'appli, donc sans ses cookies (téléchargement, certificat) : le lien emporte la clé, le temps du toucher. Copié, il ne la donne pas.
  const av = (u) => (cle && matchMedia('(pointer: coarse)').matches ? u + (u.includes('?') ? '&' : '?') + 'cle=' + cle : u);
  addEventListener('click', (e) => { const a = e.target.closest && e.target.closest('a[href^="/"]'), h = a && a.getAttribute('href'); if (!h || av(h) === h) return; a.setAttribute('href', av(h)); setTimeout(() => a.setAttribute('href', h)); }, true);
  let ws = null, state = null, offset = 0, connected = false;
  const statusListeners = [];

  let retry = 0, retryT = null, lastMsg = Date.now(), openT = null;
  function setStatus(ok) { if (connected === ok) return; connected = ok; statusListeners.forEach((f) => f(ok)); }
  function scheduleRetry() { clearTimeout(retryT); retryT = setTimeout(connect, Math.min(2000, 300 + retry++ * 300)); }
  // On abandonne un socket sans attendre le navigateur : un Wi-Fi coupé net peut laisser
  // un socket « en fermeture » pendant une minute, et les actions partiraient dans le vide.
  function drop() {
    clearTimeout(openT);
    if (ws) { const old = ws; ws = null; old.onopen = old.onclose = old.onerror = old.onmessage = null; try { old.close(); } catch (e) { /* rien */ } }
    setStatus(false); scheduleRetry();
    // actions parties sans réponse du PC (Wi-Fi mort sans prévenir) : à renvoyer, le PC écarte celles qu'il a déjà reçues
    const again = sent.filter((q) => q.keep), lost = sent.length > again.length; sent = [];
    if (again.length) { queue = again.concat(queue); window.dispatchEvent(new CustomEvent('tablo-queued', { detail: queue.length })); }
    if (lost) window.dispatchEvent(new CustomEvent('tablo-error', { detail: 'Le PC n’a pas répondu : vérifie que ton action est bien passée' }));
  }
  // Nouvelle version de l'appli sur le PC : la page se recharge toute seule (iPhone, page PC, sources OBS)
  let build = '';
  function checkBuild(s) {
    if (!s.build) return;
    if (!build) { build = s.build; return; }
    if (s.build !== build && !window.TABLO_NO_RELOAD) { build = s.build; setTimeout(() => location.reload(), 600); }
  }
  function connect() {
    clearTimeout(retryT);
    if (ws) return;
    const sock = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws${cle && '?cle=' + cle}`);
    ws = sock;
    // une tentative bloquée (changement de Wi-Fi) est relancée au bout de 5 s
    clearTimeout(openT); openT = setTimeout(() => { if (ws === sock && sock.readyState !== 1) drop(); }, 5000);
    sock.onopen = () => {
      clearTimeout(openT); retry = 0; lastMsg = Date.now();
      if (window.TABLO_ROLE) sock.send(JSON.stringify({ type: 'hello', role: window.TABLO_ROLE }));
      setStatus(true); flush(); ping();
    };
    sock.onclose = () => { if (ws === sock) drop(); };
    sock.onerror = () => { if (ws === sock) drop(); };
    sock.onmessage = (ev) => {
      lastMsg = Date.now();
      const msg = JSON.parse(ev.data);
      if (msg.type === 'state') { state = msg.state; checkBuild(state); listeners.forEach((f) => f(state)); }
      else if (msg.type === 'ack') sent = sent.filter((q) => q.msgId !== msg.msgId);
      else if (msg.type === 'acces') { sock.onclose = sock.onerror = null; setStatus(false); setTimeout(() => location.reload(), performance.now() < 5000 ? 5000 : 0); } // appareil retiré : la page d'attente prend la place
      else if (msg.type === 'level') { window.dispatchEvent(new CustomEvent('tablo-level', { detail: msg.v })); }
      else if (msg.type === 'pong') {
        const rtt = Date.now() - msg.t; offset = msg.now + rtt / 2 - Date.now();
      } else if (msg.type === 'error') { window.dispatchEvent(new CustomEvent('tablo-error', { detail: msg.message })); }
    };
  }
  const isOpen = () => connected && ws && ws.readyState === 1;
  function ping() { if (isOpen()) ws.send(JSON.stringify({ type: 'ping', t: Date.now() })); }
  setInterval(() => {
    ping();
    // connexion « fantôme » (Wi-Fi coupé sans fermeture) : plus rien reçu depuis 12 s
    if (connected && Date.now() - lastMsg > 12000) drop();
  }, 5000);
  // ou une action restée sans réponse depuis 4 s
  setInterval(() => { if (connected && sent.length && Date.now() - sent[0].at > 4000) drop(); }, 1000);
  // retour dans l'appli (iPhone verrouillé, autre appli) : on vérifie tout de suite
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    if (!connected) { if (!ws) connect(); else if (ws.readyState !== 1) drop(); }
    else if (Date.now() - lastMsg > 5000) drop(); else ping();
  });

  // Actions faites pendant une coupure : gardées et envoyées au retour (30 s max).
  // Si une seule est trop vieille, on n'envoie rien : un « Annuler » rejoué sans son action
  // annulerait un vrai point marqué avant la coupure.
  const QUEUEABLE = ['score', 'foul', 'period', 'clockStart', 'clockStop', 'clockSet', 'clockReset', 'overlay', 'pauseSet', 'preMatch', 'banner', 'undo', 'ocrPause'];
  let queue = [], sent = [], num = 0;
  const me = Math.random().toString(36).slice(2);
  // « ago » : le PC remet le chrono à l'heure du toucher, pas à celle du retour du Wi-Fi
  function send(q) { q.at = Date.now(); ws.send(JSON.stringify({ ...q.data, msgId: q.msgId, ago: q.at - q.t })); sent.push(q); }
  function flush() {
    const stale = queue.some((q) => Date.now() - q.t >= 30000);
    const go = stale ? [] : queue, lost = stale ? queue.length : 0; queue = [];
    for (const q of go) send(q);
    if (go.length || lost) window.dispatchEvent(new CustomEvent('tablo-flushed', { detail: { sent: go.length, lost } }));
  }
  function cmd(name, data) {
    const q = { t: Date.now(), msgId: `${me}-${++num}`, keep: QUEUEABLE.includes(name), data: { type: 'cmd', cmd: name, ...data } };
    if (isOpen()) return send(q);
    if (connected) drop(); // socket mort mais pas encore signalé
    if (q.keep) { queue.push(q); window.dispatchEvent(new CustomEvent('tablo-queued', { detail: queue.length })); return; }
    window.dispatchEvent(new CustomEvent('tablo-error', { detail: 'Pas de connexion au PC : réessaie dans un instant' }));
  }

  // Heure du serveur (pour un chrono identique partout)
  const now = () => Date.now() + offset;

  function clockSeconds(st) {
    const c = st.match.clock, sp = st.sports[st.match.sport];
    if (!c.running) return c.seconds;
    const dt = (now() - c.at) / 1000;
    return sp.direction === 'down' ? Math.max(0, c.seconds - dt) : c.seconds + dt;
  }
  function formatClock(sec, direction, format) {
    // dixièmes sous la dernière minute, sauf si le tableau officiel reste en mm:ss
    if (direction === 'down' && sec < 60 && format !== 'mmss') {
      // dixièmes sous la dernière minute (affichage TV)
      const t = Math.floor(sec * 10) / 10;
      return t.toFixed(1);
    }
    const s = direction === 'down' ? Math.ceil(sec - 0.0001) : Math.floor(sec);
    const m = Math.floor(s / 60), r = s % 60;
    return `${m}:${String(r).padStart(2, '0')}`;
  }

  // Secondes avant l'heure du match (« 20:00 »), négatif quand elle est passée ; un match après minuit compte pour la même nuit
  function untilStart(time) {
    const m = /^(\d{1,2}):(\d{2})$/.exec(time || ''); if (!m) return null;
    const t = new Date(now()), d = m[1] * 3600 + m[2] * 60 - (t.getHours() * 3600 + t.getMinutes() * 60 + t.getSeconds() + t.getMilliseconds() / 1000);
    return d < -43200 ? d + 86400 : d > 43200 ? d - 86400 : d;
  }

  async function upload(file, maxSize = 512) {
    const dataUrl = await resizeImage(file, maxSize);
    const r = await fetch('/api/upload', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dataUrl }) });
    const j = await r.json(); if (!r.ok) throw new Error(j.error || 'Envoi impossible');
    return j.url;
  }
  // Redimensionne et garde la transparence (PNG) pour les logos
  function resizeImage(file, max, type = 'image/png', quality) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const k = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * k)); c.height = Math.max(1, Math.round(img.height * k));
        const ctx = c.getContext('2d');
        if (type === 'image/jpeg') { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, c.width, c.height); }
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL(type, quality));
        URL.revokeObjectURL(img.src);
      };
      img.onerror = () => reject(new Error('Image illisible'));
      img.src = URL.createObjectURL(file);
    });
  }

// Miniature d'une vidéo (image à 1 s)
  function videoThumb(file) {
  return new Promise((resolve) => {
    const v = document.createElement('video'); v.muted = true; v.playsInline = true; v.preload = 'auto';
    const done = (r) => { URL.revokeObjectURL(v.src); resolve(r); };
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => { try { const c = document.createElement('canvas'); const k = 360 / Math.max(v.videoWidth, 1); c.width = 360; c.height = Math.round(v.videoHeight * k); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); done(c.toDataURL('image/jpeg', 0.8)); } catch (e) { done(''); } };
    v.onerror = () => done('');
    setTimeout(() => done(''), 8000);
    v.src = URL.createObjectURL(file);
  });
}
  async function uploadAd(file, onProgress) {
  const ext = (file.name.split('.').pop() || '').toLowerCase() || (file.type.split('/')[1] || '');
  const name = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || 'Pub', url = `/api/ad/upload?ext=${encodeURIComponent(ext === 'quicktime' ? 'mov' : ext)}&name=${encodeURIComponent(name)}`;
  const q = await fetch(`${url}&taille=${file.size}`); if (!q.ok) throw new Error((await q.json().catch(() => ({}))).error || 'Envoi impossible'); // refus connu avant d'envoyer
  const ad = await new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', url);
    x.upload.onprogress = (e) => e.lengthComputable && onProgress(e.loaded / e.total);
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText); } catch (e) { /* rien */ } x.status === 200 ? resolve(j) : reject(new Error(j.error || 'Envoi impossible')); };
    x.onerror = () => reject(new Error('Envoi interrompu'));
    x.send(file);
  });
  if (ad.type === 'video') {
    const t = await videoThumb(file);
    if (t) { const r = await fetch('/api/upload', { method: 'POST', body: JSON.stringify({ dataUrl: t }) }); const j = await r.json(); if (j.url) cmd('adSave', { ad: { id: ad.id, thumb: j.url } }); }
  }
  return ad;
}

  window.TABLO = {
    // le PC a parfois déjà répondu quand la page s'inscrit : on attend la fin de son script, sinon il s'arrête en route et la page reste figée
    onState: (f) => { listeners.push(f); if (state) queueMicrotask(() => f(state)); },
    onStatus: (f) => { statusListeners.push(f); if (connected) queueMicrotask(() => { if (connected) f(true); }); },
    get connected() { return connected; },
    get pending() { return queue.length; },
    get state() { return state; }, moi, av,
    cmd, now, clockSeconds, untilStart, formatClock, upload, resizeImage, uploadAd,
  };
  connect();
})();
