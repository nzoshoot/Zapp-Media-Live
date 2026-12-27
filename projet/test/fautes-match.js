// Les fautes d'équipe lues toutes seules pendant un match : trouvées, confirmées d'un doigt, puis suivies. Faux OBS, gymnase dessiné, vraie appli.
const { salle, sleep, VIDE } = require('./salle'), fs = require('fs'), path = require('path');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
(async () => {
  const s = await salle(8901, 4541), { cmd, montre, attend, tient, score, fautes } = s, prop = () => s.S.ocr.fautes, suite = (t) => (t ? `en ${t.toFixed(1)} s` : 'jamais');
  const n = await s.regle('a'); await cmd('newMatch', { sport: 'basket', profileId: 'a' });
  await cmd('config', { patch: { ocr: { source: 'Cam Tableau', enabled: true, fps: 4 } } });
  check('Salle réglée à 0-0 : score, chrono et période, pas encore de fautes', n === 4 && await attend(() => s.S.ocr.status === 'actif', 5000), `${n} cadres`);

  // ---------- L'appli trouve les fautes toute seule, et demande une seule fois ----------
  montre({ home: '2', clock: '9:30', homeFouls: '1', awayFouls: '1' }); let t = await attend(prop, 25000);
  check('Les deux compteurs du tableau sont trouvés pendant le match', t && prop().home === 1 && prop().away === 1, `${suite(t)} ${JSON.stringify(prop())}`);
  check('… rien n\'est compté avant ta réponse', fautes() === '0-0', fautes());
  montre({ homeFouls: '2', awayFouls: '4' }); t = await attend(() => prop() && prop().home === 2 && prop().away === 4, 6000); check('Tant que tu n\'as pas répondu, la question suit le tableau', t && fautes() === '0-0', `${suite(t)} ${JSON.stringify(prop())}`);
  montre({ homeFouls: '', awayFouls: '' }); t = await attend(() => !prop(), 12000); check('Compteurs éteints : rien à vérifier, la question se retire', t, suite(t)); montre({ homeFouls: '1', awayFouls: '4' }); t = await attend(() => prop() && prop().away === 4, 6000); check('… et revient quand ils s\'allument', t, `${suite(t)} ${JSON.stringify(prop())}`);
  await cmd('foulsZone', { ok: true }); t = await attend(() => fautes() === '1-4', 1000); check('« Oui » : les fautes affichées sont reprises aussitôt', t && !prop(), `${suite(t)}, ${fautes()}`); await cmd('foul', { side: 'away', value: 1 }); montre({ awayFouls: '1' }); await sleep(3000);
  const gardee = JSON.parse(fs.readFileSync(path.join(s.dir, 'salles.json'), 'utf8')).find((p) => p.id === 'a'); check('… et la salle s\'en souvient', gardee.zones.filter((z) => /Fouls$/.test(z.field)).length === 2, `${gardee.zones.length} cadres`);

  // ---------- Pendant le match ----------
  montre({ homeFouls: '2' }); t = await attend(() => fautes() === '2-1', 5000); check('Une faute de plus au tableau : notée', t && t < 3.5, suite(t));
  check('… et lue dans l\'appli', s.S.ocr.last.homeFouls === '2' && s.S.ocr.last.awayFouls === '1', JSON.stringify(s.S.ocr.last));
  await cmd('foul', { side: 'home', value: 4 }); check('Compte corrigé à la main : il reste', await tient(() => fautes() === '4-1' || fautes() === '2-1', 300) && await tient(() => fautes() === '4-1', 4000), fautes());
  montre({ homeFouls: '3' }); t = await attend(() => fautes() === '3-1', 5000); check('… jusqu\'au prochain changement du tableau', t, `${suite(t)}, ${fautes()}`);
  await cmd('ocrPause', { paused: true }); montre({ homeFouls: '4' }); check('Lecture en pause : rien ne bouge', await tient(() => fautes() === '3-1', 3500), fautes());
  await cmd('ocrPause', { paused: false }); check('… ni à la reprise', await tient(() => fautes() === '3-1', 2500), fautes());
  montre({ homeFouls: '5' }); t = await attend(() => fautes() === '5-1', 5000); check('… puis le tableau est suivi', t, `${suite(t)}, ${fautes()}`);

  // ---------- Nouvelle période ----------
  montre({ period: '2', clock: '10:00', homeFouls: '', awayFouls: '' }); t = await attend(() => s.S.match.period === 2, 4000); check('Nouvelle période au tableau : les fautes repartent à zéro', t && await tient(() => fautes() === '0-0', 6500), `${suite(t)}, ${fautes()}`);
  check('… et celles du quart-temps passé sont gardées', s.S.match.home.fouls[0] === 5 && s.S.match.away.fouls[0] === 1, JSON.stringify([s.S.match.home.fouls, s.S.match.away.fouls]));
  montre({ clock: '9:41', awayFouls: '1' }); t = await attend(() => fautes() === '0-1', 5000); check('Première faute de la période : notée', t, `${suite(t)}, ${fautes()}`);

  // ---------- Couper la lecture des fautes, inverser les équipes ----------
  await cmd('config', { patch: { foulsAuto: false } }); await sleep(1300); montre({ awayFouls: '2' }); check('Lecture des fautes coupée : rien ne bouge, le score continue', await tient(() => fautes() === '0-1', 3000) && s.S.ocr.last.awayFouls === undefined && s.S.config.foulsAuto === false, JSON.stringify(s.S.ocr.last));
  await cmd('config', { patch: { foulsAuto: true } }); t = await attend(() => fautes() === '0-2', 12000); check('… remise : le tableau est repris', t, `${suite(t)}, ${fautes()}`);
  montre({ home: '4', away: '3' }); await attend(() => score() === '4-3', 4000); const noms = () => [s.S.match.home.name, s.S.match.away.name].join(), avant = noms();
  await cmd('swapTeams'); await attend(() => noms() !== avant, 3000); check('Équipes inversées : les noms changent de côté, pas les chiffres du tableau', noms() === avant.split(',').reverse().join() && score() === '4-3' && fautes() === '0-2' && await tient(() => score() === '4-3' && fautes() === '0-2', 2500), `${noms()} ${score()}, fautes ${fautes()}`);
  await cmd('undo'); await attend(() => noms() === avant, 3000); check('… et Annuler les remet', noms() === avant && score() === '4-3' && fautes() === '0-2', `${noms()} ${score()}, fautes ${fautes()}`);

  // ---------- Sport sans fautes, salle où la réponse est non ----------
  await cmd('sport', { sport: 'hand' }); await sleep(1200); check('Sport sans fautes d\'équipe : elles ne sont plus lues', s.S.ocr.last.awayFouls === undefined && s.S.fouls === null && s.S.ocr.last.home === '4', JSON.stringify(s.S.ocr.last));
  montre(VIDE); await s.regle('b'); await cmd('newMatch', { sport: 'basket', profileId: 'b' }); montre({ home: '2', homeFouls: '2', awayFouls: '3' }); t = await attend(prop, 25000); check('Autre salle : la question est posée', t && prop().home === 2 && prop().away === 3, suite(t));
  await cmd('foulsZone', { ok: false }); await attend(() => !prop(), 3000); check('« Non » : la question ne revient plus dans cette salle', !prop() && await tient(() => !prop() && fautes() === '0-0', 14000), JSON.stringify(prop()));

  const ok = results.every(Boolean); console.log(ok ? `\nFAUTES LUES EN MATCH OK (${results.length} vérifications)` : '\nFAUTES LUES EN MATCH KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
