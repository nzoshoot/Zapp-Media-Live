'use strict';
// Se faire reconnaître du PC du direct, et reconnaître le bon PC.
// Chaque PC qui accepte ces boutons retient une clé, faite pour lui seul. Avant de la redonner, on lui demande de prouver qu'il la connaît : un curieux du même Wi-Fi qui se fait passer pour l'appli ne reçoit qu'une clé neuve, qui n'ouvre rien.
const http = require('http'), crypto = require('crypto');
const neuve = () => crypto.randomBytes(24).toString('base64url');
const preuve = (cle, question, ip) => crypto.createHmac('sha256', crypto.createHash('sha256').update(cle).digest('hex')).update(`${question}|${ip}`).digest('base64url'); // l'adresse du PC compte : personne ne peut faire suivre la question
const range = (...l) => [...new Set(l.flat().filter((c) => /^[\w-]{32}$/.test(c)))].slice(0, 6); // la plus récente d'abord, sans doublon

// la clé que ce PC connaît, « rien » s'il n'en connaît aucune, null s'il ne répond pas
function connue(hote, port, cles) {
  return new Promise((ok) => {
    const question = neuve(), r = http.get({ host: hote, port, path: '/api/info?defi=' + question, timeout: 2500 }, (res) => {
      const ip = String(res.socket.remoteAddress || '').replace(/^::ffff:/, ''); let t = ''; res.setEncoding('utf8');
      res.on('data', (d) => { t += d; if (t.length > 1e6) r.destroy(); });
      res.on('end', () => { let l = []; try { l = JSON.parse(t).preuves; } catch (e) { /* ce n'est pas l'appli */ } ok((Array.isArray(l) && cles.find((c) => l.includes(preuve(c, question, ip)))) || ''); });
    });
    r.on('timeout', () => r.destroy()); r.on('error', () => ok(null)); r.on('close', () => ok(null)); // la première réponse compte
  });
}
module.exports = { neuve, range, connue };
