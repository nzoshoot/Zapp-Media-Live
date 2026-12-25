'use strict';
// Le PC du direct, dans son propre réseau simulé : la vraie appli sur son vrai port, avec le faux OBS. Obéit à l'essai lancé côté Mac.
const { decor } = require('./scene'); for (const s of ['SIGTERM', 'SIGINT', 'disconnect']) process.on(s, () => process.exit(0));
(async () => {
  const D = await decor({ base: 8787, clips: 6, forts: 1 }); process.send({ pret: true });
  process.on('message', async (m) => { try { if (m.cmd) await D.poste(m.cmd, m.o); if (m.fais) await D[m.fais](); process.send({ fait: m.n }); } catch (e) { process.send({ fait: m.n, erreur: String(e) }); } });
})().catch((e) => { console.error(e); process.exit(1); });
