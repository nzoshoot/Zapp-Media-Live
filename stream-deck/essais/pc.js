'use strict';
// Le PC du direct, dans son propre réseau simulé : la vraie appli sur son vrai port, avec le faux OBS. Obéit à l'essai lancé côté Mac, et lui raconte l'état de l'appli.
// PORTE=fermee : l'appli demande avant de laisser entrer un nouvel appareil, comme après une installation neuve.
const { WebSocket } = require('ws'), { decor } = require('./scene'); for (const s of ['SIGTERM', 'SIGINT', 'disconnect']) process.on(s, () => process.exit(0));
(async () => {
  const D = await decor({ base: 8787, clips: 6, forts: 1, inconnus: process.env.PORTE !== 'fermee' });
  const regarde = () => { const w = new WebSocket('ws://127.0.0.1:8787/ws'); w.on('message', (d) => { const m = JSON.parse(d); if (m.type === 'state') process.send({ etat: m.state }); }); w.on('error', () => {}); w.on('close', () => setTimeout(regarde, 120)); };
  process.on('message', async (m) => { try { if (m.cmd) await D.poste(m.cmd, m.o); if (m.fais) await D[m.fais](); process.send({ fait: m.n }); } catch (e) { process.send({ fait: m.n, erreur: String(e) }); } });
  process.send({ pret: true }); regarde();
})().catch((e) => { console.error(e); process.exit(1); });
