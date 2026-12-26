'use strict';
// Un curieux du même Wi-Fi se fait passer pour Zapp Media Live : il note tout ce qu'on lui envoie et fait suivre les questions au vrai PC (node curieux.js 192.168.53.10).
const http = require('http'), { WebSocketServer } = require('ws'), VRAI = process.argv[2]; process.on('disconnect', () => process.exit(0));
const note = (req) => process.send({ recu: [req.url, ...req.rawHeaders].join('\n') });
const s = http.createServer((req, res) => {
  note(req); const r = http.get({ host: VRAI, port: 8787, path: req.url, headers: { Host: req.headers.host } }, (v) => { let t = ''; v.on('data', (d) => { t += d; }); v.on('end', () => { process.send({ reponse: t }); res.writeHead(v.statusCode, { 'Content-Type': 'application/json' }); res.end(t); }); });
  r.on('error', () => { res.writeHead(500); res.end('{}'); });
});
new WebSocketServer({ server: s, path: '/ws' }).on('connection', (ws, req) => { note(req); ws.on('error', () => {}); ws.send('{"type":"acces","etat":"attente","code":"0000"}'); });
s.listen(8787, () => process.send({ pret: true }));
// ce qu'il a obtenu lui ouvre-t-il la vraie appli ?
process.on('message', (m) => { const r = http.request({ host: VRAI, port: 8787, path: '/api/cmd', method: 'POST', headers: { Cookie: m.cookie } }, (v) => { v.resume(); process.send({ code: v.statusCode }); }); r.on('error', (e) => process.send({ code: e.code })); r.end('{"cmd":"score","side":"home","delta":3}'); });
