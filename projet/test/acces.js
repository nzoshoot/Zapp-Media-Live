'use strict';
// Qui peut piloter le direct : le PC lui-même, les appareils autorisés une fois, et personne d'autre.
// « Inconnu » : tout ce qui arrive par l'adresse réseau du PC, comme un téléphone sur le même Wi-Fi (voir voisin.js).
const fs = require('fs'), os = require('os'), path = require('path'), http = require('http'), { spawn } = require('child_process');
const WS = require('ws'), { createMock } = require('./mock-obs'), { chromium, devices } = require('playwright');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), until = async (f, ms = 5000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { let v; try { v = await f(); } catch (e) { v = false; } if (v) return v; await sleep(40); } return false; };
const RACINE = path.join(__dirname, '..'), VERSION = require('../src/version').build, IP = (Object.values(os.networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal) || {}).address;
const IPHONE = devices['iPhone 13'].userAgent, tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zapp-acces-')), PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
if (!IP) { console.log('✗ Pas de réseau sur cet ordinateur : essai impossible'); process.exit(1); }

const lancees = [];
function appli(port, prepare, seul) { // une appli par situation, chacune avec ses données ; seul : rien ne vient d'un autre appareil
  const data = path.join(tmp, String(port)), a = { port, data, pc: `http://localhost:${port}`, la: `http://${IP}:${port}`, sortie: '' }; fs.mkdirSync(data, { recursive: true });
  for (const [f, t] of [['clips/clip-prive.mp4', 'video'], ['images/logo.png', PNG], ['images/dessin.svg', '<svg xmlns="http://www.w3.org/2000/svg"/>'], ['pubs/spot.jpg', 'image'], ['bilans/123/bilan.pdf', 'pdf']]) { fs.mkdirSync(path.dirname(path.join(data, f)), { recursive: true }); fs.writeFileSync(path.join(data, f), t); }
  fs.writeFileSync(path.join(data, 'interviews.json'), JSON.stringify({ people: [{ id: 'x', name: 'Personne Privée', role: 'coach' }], live: null }));
  fs.writeFileSync(path.join(data, 'clips.json'), JSON.stringify([{ id: 'c1', file: 'clip-prive.mp4', thumb: 'clip-prive.jpg', label: 'REPLAY', score: '2 - 0', at: Date.now(), status: 'prêt' }]));
  if (prepare) prepare(data);
  a.ouvre = async () => {
    a.p = spawn(process.execPath, [...(seul ? [] : ['-r', path.join(__dirname, 'voisin.js')]), path.join(RACINE, 'src', 'main.js')], { env: { ...process.env, TABLO_DATA: data, TABLO_PORT: String(port), TABLO_OBS_CONFIG: path.join(tmp, 'obs.json'), TABLO_NO_BROWSER: '1' } }); lancees.push(a.p);
    a.p.stdout.on('data', (d) => { a.sortie += d; }); a.p.stderr.on('data', (d) => { a.sortie += d; });
    if (!await until(() => fetch(a.pc + '/api/info').then((r) => r.ok), 15000)) throw new Error('L’appli ne démarre pas : ' + a.sortie.slice(-600));
    a.poste = await relie(a.pc); await until(() => a.poste.S); return a;
  };
  a.ferme = () => new Promise((ok) => { a.p.once('exit', ok); a.p.kill('SIGKILL'); });
  a.cmd = (o) => va(a.pc, '/api/cmd', { method: 'POST', body: JSON.stringify(o) });
  return a;
}
const va = (base, p, { method = 'GET', headers = {}, body } = {}) => new Promise((ok) => {
  const r = http.request(base + p, { method, headers: { 'User-Agent': IPHONE, ...headers } }, (res) => { const l = []; res.on('data', (d) => l.push(d)); res.on('end', () => { const t = Buffer.concat(l).toString(); ok({ code: res.statusCode, t, h: res.headers, cookie: ((res.headers['set-cookie'] || []).find((c) => c.startsWith('zapp=')) || '').split(';')[0], appli: /id="bReplay"/.test(t) }); }); });
  r.on('error', (e) => ok({ code: e.code, t: '', h: {} })); r.end(body);
});
// une liaison en direct ; web : ouverte par une page (le navigateur dit toujours d'où il vient, et nos pages présentent leur clé dans l'adresse) ; avant : par une page d'une version sans clé
async function relie(base, { web = true, headers = {}, avant = false, q = web && !avant && headers.Cookie ? '?cle=' + headers.Cookie.slice(5) : '' } = {}) {
  const w = new WS(base.replace('http', 'ws') + '/ws' + q, { headers: { 'User-Agent': IPHONE, ...(web ? { Origin: base } : {}), ...headers } }), c = { w, S: null, acces: null, builds: [], pong: 0, fini: false };
  w.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'state') { if (m.state.match) c.S = m.state; else c.builds.push(m.state.build); } if (m.type === 'acces') c.acces = m; if (m.type === 'pong') c.pong++; });
  w.on('close', () => { c.fini = true; }); w.on('error', () => { c.fini = true; }); await new Promise((r) => { w.on('open', r); w.on('error', r); setTimeout(r, 1500); });
  c.dit = (o) => { if (w.readyState === 1) w.send(JSON.stringify(o)); }; return c;
}
// une liaison trafiquée : elle ignore la demande de fermeture et continue d'envoyer
const relieSourd = (a, headers) => new Promise((ok) => { http.request(a.la + '/ws', { headers: { ...headers, 'User-Agent': IPHONE, Connection: 'Upgrade', Upgrade: 'websocket', 'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': 'AAAAAAAAAAAAAAAAAAAAAA==' } }).on('upgrade', (r, w) => { w.on('error', () => {}); w.resume(); ok({ w, dit: (o) => { const b = Buffer.from(JSON.stringify(o)); w.write(Buffer.concat([Buffer.from([0x81, 0x80 | b.length, 0, 0, 0, 0]), b])); } }); }).end(); });
const cle = (r) => ({ Cookie: r.cookie }), clef = (r) => (r.cookie || '').slice(5);
const lit = (a) => JSON.parse(fs.readFileSync(path.join(a.data, 'appareils.json'), 'utf8'));

// ---------- 1. Installation neuve : l'inconnu, le PC, le QR code, l'autorisation ----------
async function neuve() {
  const a = await appli(8941).ouvre(), pc = a.poste;
  await until(() => pc.S.obs.connected, 8000);
  let r = await va(a.la, '/'); check('Un inconnu n’ouvre pas la télécommande', r.code === 403 && !r.appli, String(r.code));
  const autres = await Promise.all(['/pc', '/calibrage', '/overlay', '/overlay/vertical', '/overlay/replay', '/app.html', '/pc.html'].map((p) => va(a.la, p))); check('Ni la page du PC, ni l’habillage, ni la calibration', autres.every((x) => x.code === 403 || x.code === 404), autres.map((x) => x.code).join(' '));
  const inconnu = await relie(a.la); inconnu.dit({ type: 'cmd', cmd: 'score', side: 'home', delta: 3 }); inconnu.dit({ type: 'cmd', cmd: 'interviewSave', name: 'Pirate', role: 'x' }); await sleep(400);
  check('Il ne reçoit rien du match ni des interviews', !inconnu.S); check('Ses commandes sont ignorées', pc.S.match.home.score === 0 && pc.S.people.length === 1, `score ${pc.S.match.home.score}`);
  const ENVOIS = [['/api/cmd', JSON.stringify({ cmd: 'score', side: 'home', delta: 3 })], ['/api/ad/upload?ext=mp4&name=x', Buffer.alloc(5000)], ['/api/upload', JSON.stringify({ dataUrl: 'data:image/png;base64,' + PNG.toString('base64') })], ['/api/ocr/test-image', JSON.stringify({ dataUrl: 'data:image/jpeg;base64,eA==' })], ['/api/ocr/analyze', '{}'], ['/api/ocr/autodetect', '{}'], ['/api/clips/open', '']];
  const compte = () => ['pubs', 'images', 'clips'].map((d) => fs.readdirSync(path.join(a.data, d)).length).join('/'), avant = compte();
  let l = await Promise.all(ENVOIS.map(([p, body]) => va(a.la, p, { method: 'POST', body }))); await sleep(200);
  check('Il n’envoie rien : ni commande, ni vidéo, ni image', l.every((x) => x.code === 403) && compte() === avant && pc.S.match.home.score === 0, l.map((x) => x.code).join(' '));
  const LIRE = ['/clips/clip-prive.mp4', '/images/logo.png', '/pubs/spot.jpg', '/bilans/123/bilan.pdf', '/api/vue/direct', '/api/vue/0', '/api/cameras', '/api/ocr/source.jpg', '/api/clips/zip?ids=a', '/api/profile?id=a', '/api/qr?u=a', '/api/carte', '/api/lectures', '/api/lectures/abc.jpg'];
  l = await Promise.all(LIRE.map((p) => va(a.la, p))); check('Il ne voit ni caméras, ni clips, ni bilans', l.every((x) => x.code === 403), l.map((x) => x.code).join(' '));
  r = await va(a.la, '/api/info'); check('Il ne lit pas les adresses du PC', r.code === 200 && !/qr|links|pid/.test(r.t), r.t.slice(0, 90));
  l = await Promise.all(['/fonts/fonts.css', '/js/client.js', '/pages.css', '/icon-180.png', '/marque/logo-ligne.svg', '/sw.js', '/hors-ligne.html', '/certificat', '/tablo-certificat.cer', '/api/secure-ping', '/manifest.webmanifest'].map((p) => va(a.la, p))); check('Les pages d’aide et les images de l’appli restent servies', l.every((x) => x.code === 200), l.map((x) => x.code).join(' '));

  // le PC lui-même : rien ne change
  l = await Promise.all(['/', '/pc', '/overlay', '/overlay/replay', '/calibrage', '/clips/clip-prive.mp4', '/images/logo.png', '/bilans/123/bilan.pdf', '/api/vue/direct'].map((p) => va(a.pc, p))); check('Sur le PC, tout s’ouvre comme avant', l.every((x) => x.code === 200) && l[0].appli, l.map((x) => x.code).join(' '));
  r = await a.cmd({ cmd: 'score', side: 'home', delta: 2 }); await until(() => pc.S.match.home.score === 2); check('Et il commande', r.code === 200 && pc.S.match.home.score === 2);
  // un site web ouvert sur le PC, ou une adresse détournée vers lui
  l = await Promise.all(ENVOIS.map(([p, body]) => va(a.pc, p, { method: 'POST', body, headers: { Origin: 'https://pirate.example' } }))); check('Un site web ouvert sur le PC n’envoie rien', l.every((x) => x.code === 403), l.map((x) => x.code).join(' '));
  const H = { Host: `pirate.example:${a.port}`, Origin: `http://pirate.example:${a.port}` }; r = await va(a.pc, '/api/cmd', { method: 'POST', body: ENVOIS[0][1], headers: H }); const page = await va(a.pc, '/', { headers: H }), det = await relie(a.pc, { headers: H }); await sleep(200);
  check('Une adresse détournée non plus', r.code === 403 && !page.appli && !det.S && pc.S.match.home.score === 2, `${r.code} ${page.code}`);
  r = await va(a.pc, '/'); check('L’appli ne se laisse pas cacher dans un autre site', r.h['x-frame-options'] === 'SAMEORIGIN' && r.h['cross-origin-resource-policy'] === 'same-origin');
  r = await va(a.pc, '/images/dessin.svg'); check('Un logo dessiné ne peut rien exécuter', /sandbox/.test(r.h['content-security-policy'] || ''));

  // le QR code du PC : accès immédiat
  const info = JSON.parse((await va(a.pc, '/api/info')).t), lien = info.links.find((x) => x.ip === IP), ajout = new URL(lien.ajout || lien.url), secret = ajout.searchParams.get('cle');
  check('Le QR code contient une clé, l’adresse affichée reste courte', !!secret && lien.url === a.la + '/' && lien.qr.startsWith('data:image/png'), lien.url);
  r = await va(a.la, '/?cle=pasLaBonneCle'); check('Une mauvaise clé n’ouvre rien', r.code === 403 && !r.appli);
  const tel = await va(a.la, '/?cle=' + secret); check('Scanner ouvre l’appli tout de suite', tel.code === 200 && tel.appli && /HttpOnly/i.test((tel.h['set-cookie'] || []).join()) && /SameSite=Lax/i.test((tel.h['set-cookie'] || []).join()), String(tel.code));
  check('La clé du QR code n’est pas celle du téléphone', !!clef(tel) && clef(tel) !== secret);
  let t = await relie(a.la, { headers: cle(tel) }); await until(() => t.S, 1500); t.dit({ type: 'cmd', cmd: 'score', side: 'away', delta: 3 }); check('Le téléphone reçoit le match et commande', await until(() => pc.S.match.away.score === 3, 1500));
  l = await Promise.all(LIRE.slice(0, 5).map((p) => va(a.la, p, { headers: cle(tel) }))); check('Il voit les caméras et les clips', l.every((x) => x.code === 200), l.map((x) => x.code).join(' '));
  t = await relie(a.la, { q: '?cle=' + clef(tel) }); check('Même si le téléphone garde ses cookies pour lui', await until(() => t.S, 1500));
  r = await va(a.la, '/?cle=' + secret, { headers: cle(tel) }); check('Rescanner ne crée pas un deuxième appareil', r.appli && (await until(() => (pc.S.acces || {}).appareils)).length === 1);
  const vol = await va(a.la, '/api/cmd', { method: 'POST', body: ENVOIS[0][1], headers: { ...cle(tel), Origin: 'https://pirate.example' } }); check('Un site ouvert sur le téléphone ne commande rien non plus', vol.code === 403);
  // l'icône de l'écran d'accueil : iOS lui donne sa propre mémoire, vide
  const lm = /<link rel="manifest" href="([^"]+)"/.exec(tel.t)[1].replace(/&amp;/g, '&'), icone = JSON.parse((await va(a.la, lm)).t); r = await va(a.la, icone.start_url); check('L’icône de l’écran d’accueil s’ouvre sans rien redemander', r.appli && clef(r) === clef(tel) && icone.id === '/' && pc.S.acces.appareils.length === 1, icone.start_url.replace(/=.*/, '=…'));
  check('Le fichier du PC ne contient aucune clé, seulement son empreinte', await until(() => { const f = fs.readFileSync(path.join(a.data, 'appareils.json'), 'utf8'); return /iPhone/.test(f) && !f.includes(clef(tel)) && !f.includes(secret); }, 2000));

  // sans QR code : une page d'attente, un code, un toucher
  const att = await va(a.la, '/', { headers: { 'User-Agent': devices['Desktop Safari'].userAgent } }), dem = await relie(a.la, { headers: { ...cle(att), 'User-Agent': devices['Desktop Safari'].userAgent } }); dem.dit({ type: 'ping', t: 1 });
  const d = await until(() => (pc.S.acces.demandes || [])[0], 1500) || {}; check('Une demande s’affiche sur le PC, avec le même code des deux côtés', /^\d{4}$/.test(d.code || '') && dem.acces && dem.acces.etat === 'attente' && dem.acces.code === d.code && d.nom === 'Mac' && d.dans === 'Safari', `${d.nom} ${d.dans} ${d.code}`);
  check('En attendant, la liaison reste vivante, sans rien du match', dem.pong > 0 && !dem.S);
  t = await relie(a.la, { headers: cle(tel) }); await until(() => t.S); dem.dit({ type: 'cmd', cmd: 'accesOui', id: d.id }); await sleep(250); check('L’inconnu ne peut pas s’autoriser lui-même', pc.S.acces.appareils.length === 1);
  t.dit({ type: 'cmd', cmd: 'accesOui', id: d.id }); check('Un téléphone déjà relié peut l’autoriser', await until(() => dem.acces.etat === 'ok' && pc.S.acces.appareils.length === 2 && !pc.S.acces.demandes.length, 1500));
  r = await va(a.la, '/', { headers: cle(att) }); check('L’appareil autorisé entre', r.appli);
  // la demande s'en va avec l'appareil
  const passe = await va(a.la, '/'), p1 = await relie(a.la, { headers: cle(passe) }); await until(() => pc.S.acces.demandes.length === 1, 1500); p1.w.close(); check('Il renonce : sa demande disparaît', await until(() => !pc.S.acces.demandes.length, 12000));

  // redémarrage : tout le monde garde sa place, le QR code change
  await a.ferme(); await a.ouvre(); r = await va(a.la, '/', { headers: cle(tel) }); const vieux = await va(a.la, '/?cle=' + secret); check('L’appli redémarre : le téléphone reste autorisé, l’ancien QR code ne marche plus', r.appli && !vieux.appli);
  // retirer un appareil
  t = await relie(a.la, { headers: cle(tel) }); const ici = await until(() => a.poste.S.acces.appareils.find((x) => x.la), 1500) || {}; check('La liste dit qui est relié', ici.nom === 'iPhone' && a.poste.S.acces.appareils.length === 2);
  await a.cmd({ cmd: 'accesRetire', id: ici.id }); check('Retirer un appareil coupe sa liaison', await until(() => t.fini && t.acces && t.acces.etat !== 'ok', 1500));
  const sourd = await relieSourd(a, cle(att)), score = a.poste.S.match.home.score; const seul = () => { const l = a.poste.S.acces.appareils; return l.length === 1 && l[0].la && l[0].id !== ici.id && l[0]; }, lui = await until(seul, 3000) || {}; await a.cmd({ cmd: 'accesRetire', id: lui.id }); sourd.dit({ type: 'cmd', cmd: 'score', side: 'home', delta: 3 }); await sleep(300); check('Même s’il ne raccroche pas, il ne commande plus rien', a.poste.S.match.home.score === score, `${score}, ${a.poste.S.match.home.score}`); sourd.w.destroy();
  const apres = await Promise.all([va(a.la, '/', { headers: cle(tel) }), va(a.la, '/api/cmd', { method: 'POST', body: ENVOIS[0][1], headers: cle(tel) })]); check('Il ne voit plus rien, ne commande plus rien', !apres[0].appli && apres[1].code === 403);
  await relie(a.la, { headers: cle(tel) }); await sleep(300); check('Et il n’insiste pas avec une nouvelle demande', !a.poste.S.acces.demandes.length);
}

// ---------- 2. Refus, demandes en trop ----------
async function refus() {
  const ANCIEN = 'a'.repeat(32), a = await appli(8943, (d) => fs.writeFileSync(path.join(d, 'appareils.json'), JSON.stringify({ neuf: 0, liste: [{ id: 'vieux', h: require('crypto').createHash('sha256').update(ANCIEN).digest('hex'), nom: 'iPhone', web: true, le: 0, vu: 0 }] }))).ouvre(), pc = a.poste; check('L’horloge du PC s’est déréglée : personne n’est oublié', (await va(a.la, '/', { headers: { Cookie: 'zapp=' + ANCIEN } })).appli);
  const entre = async () => { const r = await va(a.la, '/'), w = await relie(a.la, { headers: cle(r) }); await until(() => w.acces, 1500); return Object.assign(w, { r }); };
  const l = []; for (let i = 0; i < 5; i++) l.push(await entre()); await sleep(200); check('Trois demandes à la fois, pas plus', pc.S.acces.demandes.length === 3 && l[4].acces.etat === 'plein', `${pc.S.acces.demandes.length}, ${l[4].acces.etat}`);
  await a.cmd({ cmd: 'accesNon', id: pc.S.acces.demandes[0].id }); check('Refuser : l’appareil le sait', await until(() => l[0].acces.etat === 'refus', 1500) && !(await va(a.la, '/', { headers: cle(l[0].r) })).appli);
  for (const w of l) w.w.close(); await until(() => !pc.S.acces.demandes.length, 12000); const w = await entre(); await sleep(250); check('Ses nouvelles demandes ne dérangent plus personne', w.acces.etat === 'refus' && !pc.S.acces.demandes.length);
  const q = new URL(JSON.parse((await va(a.pc, '/api/info')).t).links.find((x) => x.ip === IP).ajout); check('Refusé par erreur : le QR code marche toujours', (await va(a.la, q.pathname + q.search, { headers: cle(l[0].r) })).appli);
}

// ---------- 3. Arrivée de la mise à jour chez quelqu'un qui se sert déjà de l'appli ----------
async function miseAJour() {
  const a = await appli(8945, (d) => fs.writeFileSync(path.join(d, 'reglages.json'), '{}')).ouvre();
  // une page d'avant se recharge dès que la version change : deux annonces de suite, et sa première visite serait acceptée puis abandonnée, la seconde prise pour une inconnue
  const vieille = await relie(a.la), sonApercu = await relie(a.la); vieille.dit({ type: 'hello', role: 'app' }); await until(() => vieille.builds.length, 1500); await sleep(1200); check('Une page restée ouverte se recharge toute seule, une seule fois', vieille.builds.length === 1 && !vieille.S, vieille.builds.join()); const encore = until(() => vieille.builds.length === 2 && vieille.builds[0] !== vieille.builds[1], 6000);
  // l'aperçu qu'elle contient ne se recharge pas de son côté : il frapperait à la porte en même temps qu'elle, et l'appareil serait compté deux fois. Il s'en va avec elle ; un habillage ouvert seul sur un autre ordinateur, lui, finit par l'apprendre
  const seul = until(() => sonApercu.builds.length, 12000);
  const tel = await va(a.la, '/'), ordi = await va(a.la, '/', { headers: { 'User-Agent': devices['Desktop Chrome'].userAgent } }), deck = await relie(a.la, { web: false, headers: { 'User-Agent': '' } });
  check('Juste après, les appareils déjà utilisés sont reconnus tout seuls', tel.appli && ordi.appli && clef(tel) !== clef(ordi)); check('Le Stream Deck d’un autre ordinateur aussi', await until(() => deck.S, 1500));
  check('Une page ouverte juste avant la mise à jour aussi', await encore, vieille.builds.join()); check('L’aperçu qu’elle contient la laisse passer devant', !sonApercu.builds.length, sonApercu.builds.join()); check('Un habillage ouvert seul se recharge aussi, un peu après', await seul); await until(() => lit(a).liste.length === 3, 2000); await a.ferme(); const f = lit(a); check('Ces trois minutes ne se rallongent pas', f.neuf > Date.now() - 6e4 && f.neuf - Date.now() <= 180000); f.neuf = Date.now() - 1000; fs.writeFileSync(path.join(a.data, 'appareils.json'), JSON.stringify(f));
  await a.ouvre(); check('Ensuite, la porte est fermée', !(await va(a.la, '/')).appli && (await va(a.la, '/', { headers: cle(tel) })).appli);
}
async function plusTard() { // le téléphone n'a pas été ouvert le jour de la mise à jour
  const a = await appli(8947, (d) => fs.writeFileSync(path.join(d, 'appareils.json'), JSON.stringify({ neuf: Date.now() - 864e5, liste: [] }))).ouvre();
  const obs = await va(a.la, '/overlay', { headers: { 'User-Agent': 'Mozilla/5.0 Chrome/127 Safari/537.36 OBS/31.0.0' } }), tel = await va(a.la, '/'), autre = await va(a.la, '/'); check('Le premier téléphone est reconnu, même des jours après', obs.code === 403 && tel.appli); check('Le deuxième doit demander', !autre.appli);
  const id = (await until(() => a.poste.S.acces.appareils.length === 1 && a.poste.S.acces.appareils, 1500))[0].id; await a.cmd({ cmd: 'accesRetire', id }); check('Le retirer ne rouvre pas la porte', !(await va(a.la, '/')).appli && !(await va(a.la, '/', { headers: cle(tel) })).appli);
}

async function apercu() { // l'appli montre l'antenne dans un cadre : sur une page restée ouverte, ce cadre revient en même temps qu'elle
  const a = await appli(8959, (d) => fs.writeFileSync(path.join(d, 'reglages.json'), '{}')).ouvre(), depuis = async (f) => { await a.ferme(); fs.writeFileSync(path.join(a.data, 'appareils.json'), JSON.stringify(f)); await a.ouvre(); };
  const cadre = await va(a.la, '/overlay', { headers: { Referer: a.la + '/' } }); await sleep(150); check('Ce cadre attend que sa page soit entrée : ni clé, ni demande, ni ligne en double', cadre.code === 403 && !cadre.cookie && !/<script/.test(cadre.t) && !lit(a).liste.length, `${cadre.code} ${lit(a).liste.length}`);
  const seul = await va(a.la, '/overlay'); await until(() => lit(a).liste.length === 1, 2000); await depuis({ ...lit(a), neuf: Date.now() - 1000 }); check('Un navigateur reconnu en ouvrant l’habillage compte aussi : la porte se ferme derrière lui', seul.code === 200 && !(await va(a.la, '/')).appli);
  await depuis({ neuf: Date.now() - 864e5, liste: [] }); const c = await va(a.la, '/overlay/vertical'), w = await relie(a.la, { headers: cle(c) }), attente = await until(() => a.poste.S.acces.demandes.length === 1, 1500);
  const vieille = await relie(a.la, { headers: cle(c), avant: true }); vieille.dit({ type: 'hello', role: 'app' }); check('Une page d’avant se recharge, même si ce navigateur a déjà demandé', attente && await until(() => vieille.builds.length, 1500), vieille.builds.join());
  const p = await va(a.la, '/', { headers: cle(c) }); check('Elle est reconnue, et sa demande s’en va aussitôt', p.appli && await until(() => !a.poste.S.acces.demandes.length, 1000)); check('La page qui attendait l’apprend', await until(() => w.acces.etat === 'ok', 1000), (w.acces || {}).etat);
}

// Un inconnu ne commande rien ; il ne doit pas non plus pouvoir étouffer l'appli pendant un direct
async function foule() {
  const a = await appli(8937).ouvre(), pc = a.poste, info = JSON.parse((await va(a.pc, '/api/info')).t), lien = info.links.find((x) => x.ip === IP), secret = new URL(lien.ajout || lien.url).searchParams.get('cle');
  const bavard = await relie(a.la), sur = new WS(`wss://${IP}:${info.securePort}/ws`, { rejectUnauthorized: false }); let coupe = false; sur.on('close', () => { coupe = true; }); sur.on('error', () => {}); await until(() => sur.readyState === 1, 3000);
  for (const w of [bavard.w, sur]) w.send('x'.repeat(2e6)); check('Un message énorme n’est pas lu : la liaison est coupée, en http comme en https', await until(() => bavard.fini && coupe, 1500), `${bavard.fini} ${coupe}`);
  const casse = await relieSourd(a, {}); let ferme = false; casse.w.on('close', () => { ferme = true; }); casse.w.write(Buffer.from([0xff, 0x80, 0, 0, 0, 0])); await until(() => ferme, 700); await sleep(100); check('Un message abîmé ne provoque aucune erreur dans l’appli', !/\[erreur\]/.test(a.sortie), (/\[erreur\][^\n]*/.exec(a.sortie) || [''])[0]);
  pc.dit({ type: 'cmd', cmd: 'profileSave', profile: { name: 'Salle très détaillée', corners: [], zones: Array.from({ length: 900 }, (_, i) => ({ id: 'z' + i, field: 'home', x: i, y: i, w: 10, h: 10, note: 'x'.repeat(40) })) } }); check('Un gros réglage de salle, lui, passe', await until(() => pc.S.profiles.length === 1, 1500));
  const l = await Promise.all(Array.from({ length: 40 }, () => relie(a.la))); await sleep(300); const reste = l.filter((c) => !c.fini).length; check('Un inconnu ne garde que quelques liaisons ouvertes', reste > 4 && reste <= 12, `${reste} sur 40`);
  const tel = await va(a.la, '/?cle=' + secret), siennes = await Promise.all(Array.from({ length: 15 }, () => relie(a.la, { headers: cle(tel) }))); check('Le téléphone qui scanne le QR code entre quand même, et n’est pas compté avec lui', tel.appli && await until(() => siennes.every((c) => c.S && !c.fini), 1500), `${tel.code} ${siennes.filter((c) => c.S && !c.fini).length}`);
  l.forEach((c) => c.w.terminate()); await sleep(300); const apres = await relie(a.la); await sleep(200); check('L’inconnu parti, la place est libre', !apres.fini);
}

// ---------- 4. Stream Deck branché sur un autre ordinateur ----------
async function streamDeck() {
  const a = await appli(8949).ouvre(), pc = a.poste, vieux = await relie(a.la, { web: false, headers: { 'User-Agent': '' } });
  const d = await until(() => pc.S.acces.demandes[0], 1500) || {}; check('Anciens boutons : la demande dit Stream Deck et son adresse', /Stream Deck/.test(d.nom || '') && d.adresse === '192.0.2.77' && !vieux.S, `${d.nom} ${d.adresse}`);
  await a.cmd({ cmd: 'accesOui', id: d.id }); check('Un toucher, et ils marchent sans rien réinstaller', await until(() => vieux.S, 1500)); vieux.dit({ type: 'cmd', cmd: 'score', side: 'home', delta: 1 }); check('Leurs appuis arrivent', await until(() => pc.S.match.home.score === 1, 1500));
  const img = await va(a.la, '/images/logo.png', { headers: { 'User-Agent': '' } }), web = await va(a.la, '/images/logo.png', { headers: { Origin: a.la } }); check('Ils reçoivent les images, une page web de la même adresse non', img.code === 200 && web.code === 403 && !(await va(a.la, '/')).appli, `${img.code} ${web.code}`);
  const K = require('crypto').randomBytes(24).toString('base64url'), H = { 'User-Agent': '', Cookie: 'zapp=' + K, 'X-Zapp-Nom': 'Stream Deck (Mac)' }, neuf = await relie(a.la, { web: false, headers: H }); await until(() => neuf.S, 1500); const n = lit(a).liste;
  check('Nouveaux boutons : ils reprennent l’accord déjà donné, avec leur clé', !!neuf.S && await until(() => { const x = lit(a).liste; return x.length === 1 && !x[0].adresse && x[0].nom === 'Stream Deck (Mac)'; }, 2000), JSON.stringify(n.map((x) => [x.nom, x.adresse])));
  const autre = await relie(a.la, { web: false, headers: { 'User-Agent': '' } }); await sleep(250); check('L’adresse seule ne suffit plus', !autre.S);
  check('Reconnus, l’appli le leur dit : ils peuvent retenir leur clé', (neuf.acces || {}).etat === 'ok');
  // Avant de donner leur clé, les boutons posent une question à laquelle seul leur vrai PC sait répondre ; la réponse contient l'adresse du PC, personne ne peut donc la faire suivre
  const C = require('crypto'), Q = C.randomBytes(24).toString('base64url'), attendu = (ip) => C.createHmac('sha256', C.createHash('sha256').update(K).digest('hex')).update(`${Q}|${ip}`).digest('base64url'), demande = (q) => va(a.la, '/api/info?defi=' + q, { headers: { 'User-Agent': '' } }).then((r) => JSON.parse(r.t));
  const rep = await demande(Q), nues = await demande('court'); check('Le PC prouve aux boutons que c’est bien lui, sans dire leur clé', (rep.preuves || []).length === 1 && rep.preuves[0] === attendu(IP) && !JSON.stringify(rep).includes(K) && !nues.preuves, JSON.stringify(rep).slice(0, 90));
  check('Et n’y ajoute ni nom, ni liste d’appareils', Object.keys(rep).sort().join() === 'port,preuves,securePort', Object.keys(rep).join());
  const K2 = require('crypto').randomBytes(24).toString('base64url'), n2 = await relie(a.la, { web: false, headers: { ...H, Cookie: 'zapp=' + K2, 'X-Zapp-Nom': 'Stream Deck <b>x</b>' } }); const e = await until(() => pc.S.acces.demandes.find((x) => x.code === (n2.acces || {}).code), 1500) || {}; check('Un autre Stream Deck demande, son code s’affiche des deux côtés', !!e.id && e.nom === 'Stream Deck', e.nom);
}

// ---------- 5. Le PC par sa propre adresse réseau, comme un lien d'habillage copié depuis le téléphone dans OBS ----------
async function memePC() {
  const a = await appli(8953, null, true).ouvre(); await until(() => a.poste.S.obs.connected, 6000); // avant la liaison avec OBS, il n'y a pas encore d'image à montrer (404)
  const l = await Promise.all(['/overlay', '/overlay/vertical', '/', '/api/vue/direct'].map((p) => va(a.la, p))), w = await relie(a.la); check('Le PC reste chez lui, même par son adresse réseau', l.every((x) => x.code === 200) && !!await until(() => w.S, 1500), l.map((x) => x.code).join(' '));
  const H = { Host: `pirate.example:${a.port}`, Origin: `http://pirate.example:${a.port}` }; check('Mais pas un site qui détourne cette adresse', (await va(a.la, '/api/cmd', { method: 'POST', body: '{"cmd":"undo"}', headers: H })).code === 403);
}

// ---------- 6. À l'écran ----------
async function ecran() {
  const a = await appli(8951).ouvre(), b = await chromium.launch({ env: { ...process.env, no_proxy: '*', NO_PROXY: '*' } }), errs = []; // en direct, comme sur un vrai Wi-Fi
  const ouvre = async (o, u) => { const c = await b.newContext(o), p = await c.newPage(); p.setDefaultTimeout(6000); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await p.addInitScript((v) => { try { localStorage.setItem('tablo-onb', '1'); localStorage.setItem('zapp-news', v); } catch (e) { /* rien */ } }, String(VERSION)); await p.goto(u); return p; };
  try {
    const pc = await ouvre({ viewport: { width: 1440, height: 900 } }, a.pc + '/pc'), tel = await ouvre({ ...devices['iPhone 13'] }, a.la + '/'); await tel.waitForSelector('#code:not(:empty)');
    const code = (await tel.textContent('#code')).replace(/\D/g, ''); await pc.waitForSelector('#demandes [data-oui]'); check('Le téléphone montre son code, le PC le même', /^\d{4}$/.test(code) && /Nouvel appareil : iPhone/.test(await pc.textContent('#demandes')) && (await pc.textContent('#demandes')).replace(/\s/g, '').includes(code), code);
    if (process.env.SHOTS) { await sleep(700); await tel.screenshot({ path: path.join(process.env.SHOTS, 'attente-tel.png') }); await pc.screenshot({ path: path.join(process.env.SHOTS, 'demande-pc.png') }); }
    await pc.click('#demandes [data-oui]'); await tel.waitForSelector('#intro.gone', { state: 'attached', timeout: 10000 }); check('Un clic sur Autoriser : l’appli s’ouvre seule sur le téléphone', await tel.evaluate(() => TABLO.connected && !!TABLO.state.match && !location.search)); check('Et la page du PC n’affiche plus rien', !(await pc.locator('#demandes [data-oui]').count()));
    // un deuxième appareil, autorisé depuis le téléphone
    const ordi = await ouvre({ viewport: { width: 1440, height: 900 } }, a.la + '/'); await ordi.waitForSelector('#code:not(:empty)'); await tel.evaluate(() => { document.querySelectorAll('#start.on').forEach((e) => e.classList.remove('on')); });
    await tel.waitForSelector('#demande.on [data-oui]'); if (process.env.SHOTS) { await sleep(700); await tel.screenshot({ path: path.join(process.env.SHOTS, 'demande-tel.png') }); await ordi.screenshot({ path: path.join(process.env.SHOTS, 'attente-ordi.png') }); }
    await tel.tap('#demande [data-oui]'); await ordi.waitForSelector('#intro.gone', { state: 'attached', timeout: 10000 }); check('Le téléphone autorise un autre appareil, sans passer par le PC', await ordi.evaluate(() => !!TABLO.state.match)); check('Le message s’en va', await until(() => tel.evaluate(() => !document.querySelector('#demande.on')), 2000));
    // en plein match, rien ne vient par-dessus : seulement une pastille sur les réglages
    await a.cmd({ cmd: 'newMatch', sport: 'basket' }); await a.cmd({ cmd: 'clockStart' }); await sleep(300); const autre = await ouvre({ ...devices['iPhone 13'] }, a.la + '/'); await autre.waitForSelector('#code:not(:empty)'); await until(() => a.poste.S.acces.demandes.length === 1); await sleep(400);
    check('Chrono en marche : aucun message par-dessus, une pastille sur Réglages', await tel.evaluate(() => !document.querySelector('#demande.on') && !!document.getElementById('setBadge').offsetParent) && await ordi.evaluate(() => [...document.querySelectorAll('nav [data-s=set] .badge')].some((x) => x.offsetParent))); await a.cmd({ cmd: 'clockStop' });
    // chrono arrêté : la carte vient, mais elle ne cache ni un message, ni une alerte, ni (sur l'ordinateur) le menu et le score
    const cache = (p, ...l) => p.evaluate((l) => {
      const al = document.querySelector('.alerte'), t = document.getElementById('toast'), avant = al.className, vu = new Set(), r = (q) => { const e = document.querySelector(q); e.getAnimations().forEach((x) => x.finish()); return e.getBoundingClientRect(); };
      const touche = (x, y) => { const a = r(x), b = r(y); return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom; };
      toast('Zapp Media Live a redémarré tout seul : match repris, rien n’est perdu', { good: true });
      for (const alerte of [false, true]) { al.classList.toggle('on', alerte); if (touche('#toast', '#demande b')) vu.add(alerte ? 'message (avec une alerte)' : 'message'); if (alerte && touche('.alerte', '#demande')) vu.add('alerte'); for (const q of l) if (touche(q, '#demande')) vu.add(q); }
      al.className = avant; t.classList.remove('on'); const hors = document.querySelector('.offline'); hors.classList.add('on'); if (document.getElementById('demande').checkVisibility()) vu.add('PC injoignable'); hors.classList.remove('on'); return [...vu];
    }, l);
    await Promise.all([tel, ordi].map((p) => p.waitForSelector('#demande.on'))); await sleep(500); const surTel = await cache(tel), surOrdi = await cache(ordi, 'nav', '#scH', '#scA');
    check('Sur le téléphone, la carte laisse voir les messages et les alertes', !surTel.length, surTel.join(', ')); check('Sur l’ordinateur aussi, et elle ne couvre ni le menu ni le score', !surOrdi.length, surOrdi.join(', ')); if (process.env.SHOTS) await ordi.screenshot({ path: path.join(process.env.SHOTS, 'demande-ordi.png') });
    const carte = (p, oui) => until(() => p.evaluate((o) => !!document.querySelector('#demande.on') === o, oui), 1200), suite = []; await ordi.evaluate(() => document.querySelectorAll('#start.on').forEach((e) => e.classList.remove('on')));
    for (const [p, clic] of [[tel, 'tap'], [ordi, 'click']]) { await p[clic]('[data-s=set]:visible'); await sleep(500); suite.push(await carte(p, true)); await p[clic]('summary:has-text("Appareils")'); await p.waitForSelector('#appList .dem'); suite.push(await carte(p, false)); await p[clic]('nav [data-s=live]'); suite.push(await carte(p, true)); }
    check('Dans les réglages, seule la liste ouverte remplace la carte, qui revient ensuite', suite.every(Boolean), suite.join(' '));
    await autre.close();
    // la liste des appareils
    await tel.evaluate(() => { document.querySelectorAll('#start.on').forEach((e) => e.classList.remove('on')); closeSheet(); }); await tel.tap('header [data-s=set]'); await tel.waitForSelector('#appList [data-retire]'); const t = await tel.textContent('#appList'); check('Réglages, Appareils : le téléphone lui-même et l’ordinateur', /iPhone/.test(t) && /Cet appareil/.test(t) && (await tel.locator('#appList [data-retire]').count()) === 1, t.replace(/\s+/g, ' ').slice(0, 120));
    if (process.env.SHOTS) { await tel.evaluate(() => document.getElementById('appList').closest('details').scrollIntoView({ block: 'center' })); await sleep(500); await tel.screenshot({ path: path.join(process.env.SHOTS, 'appareils-tel.png') }); }
    await tel.tap('#bAjout'); await tel.waitForSelector('#sheet.on .ajout img'); const img = await tel.getAttribute('#sheet .ajout img', 'src'); check('Ajouter un téléphone : le QR code s’affiche sur le téléphone', img.startsWith('data:image/png')); if (process.env.SHOTS) { await sleep(700); await tel.screenshot({ path: path.join(process.env.SHOTS, 'ajout-tel.png') }); } await tel.evaluate(() => closeSheet()); await sleep(500);
    await tel.tap('#appList [data-retire]'); await ordi.waitForSelector('#code', { state: 'attached', timeout: 10000 }); check('Retiré : l’ordinateur revient à la page d’attente', await until(() => ordi.evaluate(() => /retiré|refusé/i.test(document.body.innerText)), 4000)); if (process.env.SHOTS) await ordi.screenshot({ path: path.join(process.env.SHOTS, 'refus-ordi.png') });
    // ce que l'iPhone ouvre hors de l'appli n'a pas ses cookies : vidéo, téléchargement, page du certificat
    const seul = async (u) => (await va(a.la, new URL(u, a.la).pathname + new URL(u, a.la).search)).code;
    await tel.tap('nav [data-s=clips]'); await tel.tap('#clipList [data-clip]'); await tel.waitForSelector('#sheet.on video'); const film = await tel.getAttribute('#sheet video', 'src'), [dl] = await Promise.all([tel.waitForEvent('download'), tel.tap('#sheet a[download]')]); await sleep(150);
    check('Un clip se lit et s’enregistre, même sans cookies', (await seul(film)) === 200 && (await seul(dl.url())) === 200); check('Mais un lien copié ne donne pas la clé', !(await tel.getAttribute('#sheet a[download]', 'href')).includes('cle=')); await tel.evaluate(() => closeSheet()); await sleep(500);
    await tel.tap('header [data-s=set]'); await tel.tap('summary:has-text("Partage en 1 geste")'); const [cert] = await Promise.all([tel.context().waitForEvent('page'), tel.tap('#secCard a')]); await cert.waitForFunction(() => /^https/.test(document.getElementById('go').href)); const lien = await cert.getAttribute('#go', 'href'); await cert.close();
    const sur = await ouvre({ ...devices['iPhone 13'], ignoreHTTPSErrors: true }, lien); check('L’adresse sécurisée s’ouvre sans rien redemander', !!await until(() => sur.evaluate(() => !!TABLO.state && !!TABLO.state.match && !location.search), 6000), lien.replace(/cle=.*/, 'cle=…')); await sur.close();
    const confiance = await ouvre({ ...devices['iPhone 13'], ignoreHTTPSErrors: true }, a.la + '/certificat'); check('Certificat installé : la page le voit et ouvre la suite', await until(() => confiance.evaluate(() => document.getElementById('st').classList.contains('ok') && !document.getElementById('go').hasAttribute('aria-disabled')), 6000)); await confiance.close();
    // l'habillage ouvert par un OBS inconnu : rien à l'image
    const obs = await ouvre({ viewport: { width: 1280, height: 720 } }, a.la + '/overlay'); await sleep(400); const image = await obs.screenshot({ omitBackground: true }); await obs.goto('about:blank'); check('Un OBS pas encore autorisé n’affiche rien à l’antenne', image.equals(await obs.screenshot({ omitBackground: true }))); // image entièrement transparente
    check('Aucune erreur dans les pages', !errs.length, errs.slice(0, 3).join(' | '));
  } finally { await b.close(); }
}

(async () => {
  fs.writeFileSync(path.join(tmp, 'obs.json'), JSON.stringify({ server_enabled: true, server_port: 4595, auth_required: true, server_password: 'p' })); const mock = createMock({ port: 4595, password: 'p', quiet: true });
  const parties = { neuve, refus, miseAJour, plusTard, apercu, foule, streamDeck, memePC, ecran }, voulues = process.argv.slice(2).filter((x) => parties[x]);
  await Promise.all((voulues.length ? voulues : Object.keys(parties)).map((n) => parties[n]().catch((e) => check(`${n} va au bout`, false, String((e && e.message) || e).split('\n')[0]))));
  for (const p of lancees) p.kill('SIGKILL'); const ok = results.every(Boolean); console.log(ok ? `\nACCÈS OK (${results.length} vérifications)` : '\nACCÈS KO'); await mock.close(); process.exit(ok ? 0 : 1);
})();
