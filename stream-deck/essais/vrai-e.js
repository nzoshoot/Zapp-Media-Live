'use strict';
// Essai E : les fautes d'équipe. Un appui sur le logo : une de plus ; un appui long : une de moins. L'appli, l'antenne et la touche changent ensemble.
// Avec une appli plus ancienne (APPLI=<dossier>), le logo reste un simple logo.
const { APPLI } = require('./ou'), { equipe } = require('../src/touches'), { essai, pixel, loin } = require('./outils'), ANCIENNE = !/fouls/.test(require('fs').readFileSync(APPLI + '/src/server.js', 'utf8'));
const LOGO = { home: 8, away: 13 }, NUIT = '#081226', BLANC = '#FFFFFF', JAUNE = '#FFD43B';
essai(ANCIENNE ? 've-ancienne' : 've', Number(process.env.BASE || 9313), {}, async ({ D, E, voit, dit, garde, dodo }) => {
  const H = LOGO.home, A = LOGO.away, f = () => (E().fouls ? `${E().fouls.home}-${E().fouls.away}` : 'aucune'), n = (i) => D.images.get('c' + i).n;
  const plaque = (i) => { const p = pixel(D.touches[i], 12, 117); return [['nuit', NUIT], ['blanche', BLANC]].find(([, h]) => loin(p, h) <= 6)?.[0] || 'aucune'; };
  const jaune = (i) => { for (let x = 20; x < 126; x += 2) if (loin(pixel(D.touches[i], x, 117), JAUNE) <= 12) return true; return false; }; // le texte de la plaque
  const teinte = (i, h) => loin(pixel(D.touches[i], 20, 3), equipe(h)[0]) <= 6, jauge = (i) => loin(pixel(D.touches[i], 6, 139), BLANC) <= 6;
  const zero = async () => { for (const side of ['home', 'away']) await D.poste('foul', { side, value: 0 }); await voit('remise à zéro', () => f() === '0-0'); await dodo(150); };

  if (ANCIENNE) {
    dit(plaque(H) === 'aucune' && plaque(A) === 'aucune' && teinte(H, '#C8102E') && teinte(A, '#0B6E4F'), 'appli plus ancienne : le logo et le nom, comme avant', `${plaque(H)} ${plaque(A)}`); await garde('Appli plus ancienne');
    const avant = JSON.stringify(E().match), i0 = [n(H), n(A)]; for (const i of [H, A]) { await D.appuie(i); await dodo(120); await D.appuie(i, 900); } await dodo(500);
    dit(JSON.stringify(E().match) === avant && n(H) === i0[0] && n(A) === i0[1], 'appuyer dessus ne fait rien et n’affiche rien'); return;
  }

  dit(f() === '0-0' && plaque(H) === 'blanche' && plaque(A) === 'blanche', 'au départ : le logo, et une plaque « FAUTES 0 » pour chaque équipe', `${f()} ${plaque(H)} ${plaque(A)}`); await garde('Aucune faute');
  // ----- un appui : une de plus -----
  let i0 = n(H), t0 = Date.now(); await D.appuie(H); await voit('un appui sur le logo de l’équipe à domicile : une faute pour elle', () => f() === '1-0'); await voit('la touche change aussitôt', () => n(H) > i0); dit(Date.now() - t0 < 700, 'en moins d’une seconde', `${Date.now() - t0} ms`);
  i0 = n(A); await D.appuie(A); await voit('un appui sur l’autre logo : une faute pour l’autre équipe', () => f() === '1-1' && n(A) > i0);
  dit(E().match.home.score === 42 && E().match.away.score === 38, 'le score ne bouge pas'); await dodo(200);
  await zero(); for (let k = 0; k < 8; k++) { await D.appuie(H, 12); await dodo(18); } await voit('huit appuis très rapides : huit fautes exactement', () => f() === '8-0'); await dodo(400); dit(f() === '8-0', 'pas une de trop', f());
  await zero(); D.bas(H); D.bas(A); await dodo(60); D.haut(A); D.haut(H); await voit('les deux logos en même temps : une faute chacun', () => f() === '1-1');
  // ----- un appui qui traîne : une de plus aussi, sans reproche -----
  await zero(); D.bas(A); await dodo(130); const tot = jauge(A), pendant = f(); await dodo(370); const tard = jauge(A), encore = f(); D.haut(A);
  dit(pendant === '0-0' && encore === '0-0', 'rien ne part tant que le doigt est dessus', `${pendant} ${encore}`); dit(!tot && tard, 'la jauge n’arrive que si l’appui se prolonge', `${tot} ${tard}`);
  await voit('relâché avant la fin de la jauge : une faute de plus', () => f() === '0-1'); let sombre = false; for (let k = 0; k < 14; k++) { sombre = sombre || !teinte(A, '#0B6E4F'); await dodo(100); } dit(!sombre, 'et jamais « RESTE APPUYÉ »');
  // ----- un appui long : une de moins -----
  await D.poste('foul', { side: 'home', value: 3 }); await voit('trois fautes', () => f() === '3-1'); await dodo(150); D.bas(H); await dodo(480); await garde('Appui long en cours', 0); await voit('un appui long : une de moins', () => f() === '2-1', 1500); await garde('Une de moins', 120); await dodo(1500); D.haut(H); await dodo(400);
  dit(f() === '2-1', 'gardé enfoncé deux secondes : une seule, et rien au relâchement', f()); dit(teinte(H, '#C8102E') && plaque(H) === 'blanche', 'la touche retrouve son logo');
  await zero(); i0 = n(24); await D.appuie(H, 900); await dodo(300); dit(f() === '0-0' && n(24) > i0, 'à zéro : rien à enlever, et la touche le dit', `${f()} ${n(24) - i0}`); await garde('Rien à enlever', 0); await D.appuie(24); await dodo(200);
  // ----- la limite -----
  await D.poste('foul', { side: 'away', value: 3 }); await voit('trois', () => f() === '0-3' && plaque(A) === 'blanche'); await D.appuie(A); await voit('à la quatrième, la plaque passe en bleu nuit et jaune', () => f() === '0-4' && plaque(A) === 'nuit' && jaune(A)); dit(plaque(H) === 'blanche' && !jaune(H), 'l’autre équipe reste comme elle était'); await garde('À la limite');
  await D.appuie(A); await voit('elle continue de compter', () => f() === '0-5' && jaune(A)); await D.appuie(30); await voit('ANNULER enlève la dernière', () => f() === '0-4'); await D.appuie(A, 900); await voit('sous la limite, la plaque redevient blanche', () => f() === '0-3' && plaque(A) === 'blanche', 2500); await dodo(300);
  // ----- une touche qui disparaît sous le doigt -----
  D.bas(H); await dodo(80); D.retire('c' + H, 'regie'); await dodo(80); D.haut(H); await dodo(400); dit(f() === '0-3', 'la page change pendant l’appui : rien n’est compté', f()); D.profil(); await dodo(500);
  // ----- les périodes, les autres sports, les autres équipes -----
  await D.poste('period', { value: 3 }); await voit('quart-temps suivant : les plaques repartent à zéro', () => f() === '0-0' && plaque(A) === 'blanche'); await dodo(200);
  await D.poste('sport', { sport: 'foot' }); await voit('au football : plus de plaque, le logo et le nom', () => f() === 'aucune' && plaque(H) === 'aucune' && plaque(A) === 'aucune'); await garde('Football'); const av = JSON.stringify(E().match); for (const i of [H, A]) { await D.appuie(i); await D.appuie(i, 900); } await dodo(400); dit(JSON.stringify(E().match) === av, 'et le logo ne fait rien');
  await D.poste('newMatch', { sport: 'futsal', home: 't1', away: 't2' }); await voit('nouveau match au futsal : elle est là', () => f() === '0-0' && plaque(H) === 'blanche'); await D.poste('foul', { side: 'home', value: 4 }); await voit('quatre fautes : pas encore la limite', () => f() === '4-0' && !jaune(H)); await dodo(200); await D.appuie(H); await voit('cinq : la limite du futsal', () => f() === '5-0' && plaque(H) === 'nuit' && jaune(H)); await garde('Futsal');
  await D.poste('newMatch', { sport: 'basket', home: 't3', away: 't4' }); await D.poste('foul', { side: 'home', value: 2 }); await D.poste('foul', { side: 'away', value: 12 }); await voit('équipe sans logo, équipe blanche', () => f() === '2-12' && teinte(H, '#FFD43B') && teinte(A, '#FFFFFF')); await garde('Sans logo, et une équipe blanche');
  await D.poste('setTeam', { side: 'home', teamId: 't5' }); await D.poste('setTeam', { side: 'away', teamId: 't6' }); await D.poste('foul', { side: 'home', value: 4 }); await D.poste('foul', { side: 'away', value: 0 }); await voit('équipes très sombres', () => f() === '4-0' && jaune(H)); await garde('Équipes très sombres');
});
