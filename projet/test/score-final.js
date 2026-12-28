// Le score ne se trompe pas quand le tableau est remis à zéro : fin de match, nouveau match, chiffre caché. Faux OBS, gymnase dessiné, vraie appli.
const { salle, sleep, VIDE } = require('./salle');
const results = [], check = (n, ok, d = '') => { results.push(!!ok); console.log(`${ok ? '✓' : '✗'} ${n}${d ? ' — ' + d : ''}`); };
(async () => {
  const s = await salle(8903, 4543), { cmd, montre, attend, tient, score } = s, suite = (t) => (t ? `en ${t.toFixed(1)} s` : 'jamais');
  await s.regle('a'); montre({ home: '66', away: '73', period: '4', clock: '0:40' }); await cmd('newMatch', { sport: 'basket', profileId: 'a' });
  await cmd('config', { patch: { ocr: { source: 'Cam Tableau', enabled: true, fps: 4 } } });
  let t = await attend(() => score() === '66-73' && s.S.match.period === 4, 12000); check('Appli lancée en plein match : elle regarde le tableau cinq secondes, puis reprend score et période', t >= 4.5, `${suite(t)}, ${score()}`);
  montre({ home: '6' }); check('Une dizaine cachée quelques secondes : le score ne bouge pas', await tient(() => score() === '66-73', 5000), score()); montre({ home: '66', clock: '0:00' }); await sleep(800);
  await cmd('score', { side: 'home', value: 67 }); await cmd('overlay', { mode: 'hidden' }); await cmd('undo'); await sleep(300); check('Score corrigé à la main, puis « Annuler » sur autre chose : la correction tient', await tient(() => score() === '67-73', 3000), score()); await cmd('undo'); await sleep(300);

  // ---------- FIN DU MATCH ----------
  await cmd('overlay', { mode: 'full', label: 'FIN DU MATCH' }); await sleep(500);
  montre({ home: '68' }); t = await attend(() => score() === '68-73', 3000); check('Dernier panier validé après le buzzer : il compte', t, `${suite(t)}, ${score()}`);
  montre({ away: '70' }); t = await attend(() => score() === '68-70', 12000); check('Dernier panier refusé par l\'arbitre : le score final suit', t, `${suite(t)}, ${score()}`);
  montre(VIDE); check('Tableau remis à zéro pendant l\'écran FIN DU MATCH : le score final reste à l\'antenne', await tient(() => score() === '68-70' && s.S.match.period === 4, 6500), `${score()}, période ${s.S.match.period}`);
  await cmd('overlay', { mode: 'bar' }); check('… et après, pour l\'image du score final', await tient(() => score() === '68-70', 5500), score());
  await cmd('newMatch', { sport: 'basket', profileId: 'a' }); await sleep(1500); check('Nouveau match : 0-0', score() === '0-0', score());

  // ---------- Nouveau match créé pendant que le tableau montre encore l'ancien ----------
  montre({ home: '21', away: '18', period: '2', clock: '3:33' }); await attend(() => score() === '21-18', 8000); await cmd('newMatch', { sport: 'basket', profileId: 'a' }); await attend(() => score() === '0-0', 3000);
  check('Ancien score encore affiché : le nouveau match reste à 0-0', await tient(() => score() === '0-0' && s.S.match.period === 1, 5000), `${score()}, période ${s.S.match.period}`);
  montre(VIDE); await sleep(5000); montre({ away: '3', clock: '9:40' }); t = await attend(() => score() === '0-3', 3000); check('… et le premier panier est noté tout de suite', t, `${suite(t)}, ${score()}`);

  // ---------- La table a été plus rapide que toi ----------
  montre({ home: '50', away: '40', period: '4', clock: '0:00' }); await attend(() => score() === '50-40', 8000); montre(VIDE); t = await attend(() => score() === '0-0', 8000); check('Tableau remis à zéro : l\'appli suit', t, `${suite(t)}, ${score()}`);
  await cmd('overlay', { mode: 'full', label: 'FIN DU MATCH' }); await attend(() => score() === '50-40', 3000); check('FIN DU MATCH appuyé après la remise à zéro : le vrai score final revient', score() === '50-40', score());
  check('… et il reste', await tient(() => score() === '50-40', 5500), score());
  // un match suivant, sans passer par « Nouveau match » : son score à lui
  await cmd('overlay', { mode: 'bar' }); for (let i = 0; i < 13; i++) { montre({ home: '2', clock: `9:${59 - i}` }); await sleep(1000); }
  check('Le jeu repart au tableau : le match suivant est suivi', score() === '2-0', score()); await cmd('overlay', { mode: 'full', label: 'FIN DU MATCH' }); await sleep(150); check('… et FIN DU MATCH garde son score à lui', score() === '2-0', score());
  // la table remet à zéro, puis essaie son tableau
  await cmd('newMatch', { sport: 'basket', profileId: 'a' }); montre({ home: '31', away: '29', period: '4', clock: '0:00' }); await attend(() => score() === '31-29', 25000); montre(VIDE); await attend(() => score() === '0-0', 8000); montre({ home: '1' }); await attend(() => score() === '1-0', 6000);
  await cmd('overlay', { mode: 'full', label: 'FIN DU MATCH' }); await attend(() => score() === '31-29', 3000); check('Tableau remis à zéro puis essayé avant FIN DU MATCH : le vrai score final revient', score() === '31-29', score());
  // … mais un score tapé à la main a toujours raison
  await cmd('overlay', { mode: 'bar' }); await cmd('score', { side: 'home', value: 33 }); await cmd('overlay', { mode: 'full', label: 'FIN DU MATCH' }); await attend(() => score() === '33-29', 3000); await sleep(300); check('Score final corrigé à la main : il reste', score() === '33-29', score());
  const ok = results.every(Boolean); console.log(ok ? `\nSCORE FINAL OK (${results.length} vérifications)` : '\nSCORE FINAL KO'); process.exit(ok ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
