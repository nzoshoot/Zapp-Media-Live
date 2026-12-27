'use strict';
// Essai F : l'appli lit les fautes d'équipe sur le tableau (à partir de la 3.8). Les touches suivent sans rien faire, et un appui corrige toujours.
const { APPLI } = require('./ou'), { essai, pixel, loin } = require('./outils'), g = require(APPLI + '/test/gymnase'), o = require(APPLI + '/src/ocr');
const H = 8, A = 13, NUIT = '#081226', BLANC = '#FFFFFF';
essai('vf', Number(process.env.BASE || 9333), {}, async ({ D, E, voit, dit, garde, dodo }) => {
  const f = () => (E().fouls ? `${E().fouls.home}-${E().fouls.away}` : 'aucune'), n = (i) => D.images.get('c' + i).n, plaque = (i) => { const p = pixel(D.touches[i], 12, 117); return [['nuit', NUIT], ['blanche', BLANC]].find(([, h]) => loin(p, h) <= 6)?.[0] || 'aucune'; };
  // un tableau dessiné, filmé de biais, à la place de la caméra « Cam Tableau »
  let tab = { home: '12', away: '9', period: '1', clock: '7:41', homeFouls: '1', awayFouls: '2', homeNum: '', awayNum: '' }; const vues = new Map(), avant = D.obs.st.onShot;
  const vue = () => { const k = JSON.stringify(tab); if (!vues.has(k)) vues.set(k, Buffer.from(o.encodeJpeg(g.camera(g.tableau(tab), { graine: 1, coins: g.COINS, w: 960, h: 540 }), 88))); return vues.get(k); }; D.obs.st.onShot = (q, ok) => (q.sourceName === 'Cam Tableau' ? ok(vue()) : avant(q, ok));
  const zones = o.autoDetect(o.warp(o.decodeJpeg(vue()), g.COINS)).filter((z) => ['home', 'away', 'clock', 'period'].includes(z.guess)).map((z) => ({ id: z.guess, field: z.guess, kind: z.guess === 'clock' ? 'clock' : 'score', ...z.zone, samples: [] }));
  await D.poste('profileSave', { profile: { id: 'gym', name: 'Gymnase', corners: g.COINS, zones } }); await D.poste('newMatch', { sport: 'basket', home: 't1', away: 't2', profileId: 'gym' }); await D.poste('config', { patch: { ocr: { profileId: 'gym', source: 'Cam Tableau', fps: 4, enabled: true } } });

  await voit('l’appli lit le score, trouve les fautes et pose sa question', () => E().match.home.score === 12 && E().match.away.score === 9 && E().ocr.fautes, 25000); dit(f() === '0-0', 'avant la réponse, rien ne change', f());
  let i = [n(H), n(A)]; await D.poste('foulsZone', { ok: true }); await voit('« Oui » : les fautes lues arrivent sur les deux touches', () => f() === '1-2' && n(H) > i[0] && n(A) > i[1]); await garde('Fautes lues : 1 et 2');
  tab = { ...tab, clock: '7:12', awayFouls: '3' }; i = n(A); await voit('une faute de plus au tableau : la touche suit', () => f() === '1-3' && n(A) > i, 12000);
  tab = { ...tab, clock: '6:58', awayFouls: '4' }; await voit('la quatrième : la plaque passe en bleu nuit', () => f() === '1-4' && plaque(A) === 'nuit' && plaque(H) === 'blanche', 12000); await garde('Quatre fautes lues');
  await D.appuie(H, 900); await voit('un appui long corrige, même en lecture automatique', () => f() === '0-4'); await dodo(4000); dit(f() === '0-4', 'et la correction tient', f());
});
