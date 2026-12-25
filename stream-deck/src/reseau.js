'use strict';
// Trouver Zapp Media Live quand il tourne sur un autre ordinateur : le Stream Deck est branché sur un Mac, l'appli sur le PC du direct.
// On frappe à la porte de l'appli chez les voisins du petit réseau local, et nulle part ailleurs.
const os = require('os'), net = require('net');
const nombre = (ip) => ip.split('.').reduce((n, x) => n * 256 + Number(x), 0), adresse = (n) => [24, 16, 8, 0].map((d) => Math.floor(n / 2 ** d) % 256).join('.');
const PRIVE = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;
const rang = (nom) => (/^(en|eth|wl)|wi-?fi|ethernet/i.test(nom) && !/vethernet|virtual|vmware|vbox/i.test(nom) ? 0 : 1); // la vraie carte d'abord

function voisins(cartes = os.networkInterfaces()) {
  const l = [], vus = new Set(), moi = new Set(Object.values(cartes).flat().map((a) => a && a.address));
  for (const [nom, adresses] of Object.entries(cartes).sort((a, b) => rang(a[0]) - rang(b[0]))) for (const a of adresses || []) {
    if (a.internal || !(a.family === 'IPv4' || a.family === 4) || !PRIVE.test(a.address) || /^(utun|tun|tap|ppp|ipsec)/.test(nom)) continue;
    const ip = nombre(a.address), taille = 2 ** 32 - nombre(a.netmask || '255.255.255.0'), large = taille > 1024 ? 256 : taille; if (large < 4) continue;
    const debut = Math.floor(ip / large) * large, ici = [];
    for (let n = debut + 1; n < debut + large - 1; n++) { const x = adresse(n); if (!moi.has(x) && !vus.has(x)) { vus.add(x); ici.push([Math.abs(n - ip), x]); } }
    for (const [, x] of ici.sort((p, q) => p[0] - q[0])) l.push(x); // les plus proches d'abord : la box donne des adresses qui se suivent
  }
  return l.slice(0, 2048);
}
function frappe(hote, port, ms) { // ouvert, refus (il y a quelqu'un, pas l'appli), muet (personne) ou bloque (le Mac interdit le réseau local)
  return new Promise((ok) => {
    const t = Date.now(), s = net.connect({ host: hote, port }); let fait = false, m = null;
    const fin = (r) => { if (fait) return; fait = true; clearTimeout(m); s.destroy(); ok(r); };
    m = setTimeout(() => fin('muet'), ms); s.on('connect', () => fin('ouvert'));
    s.on('error', (e) => fin(e.code === 'ECONNREFUSED' ? 'refus' : /EHOSTUNREACH|EPERM|EACCES/.test(e.code) && Date.now() - t < 150 ? 'bloque' : 'muet'));
  });
}
// frappe chez tout le monde, 96 à la fois ; « est-ce lui ? » décide si la bonne appli a répondu
async function balaie(port, estCeLui, { hotes = voisins(), ensemble = 96, ms = 700 } = {}) {
  let i = 0, trouve = null, bloques = 0;
  await Promise.all(Array.from({ length: Math.min(ensemble, hotes.length) }, async () => {
    while (i < hotes.length && !trouve) { const h = hotes[i++], r = await frappe(h, port, ms); if (r === 'bloque') bloques++; else if (r === 'ouvert' && !trouve && await estCeLui(h)) trouve = h; }
  }));
  return { trouve, bloque: !trouve && hotes.length > 5 && bloques === hotes.length }; // la box, elle, existe toujours : si même elle est injoignable, c'est le Mac qui interdit
}
module.exports = { voisins, frappe, balaie };
