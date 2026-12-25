// Textes difficiles : noms longs, alertes du direct, messages longs
const fs = require('fs'), path = require('path'), { touche } = require('../src/touches'), { demarre, png } = require('../src/rendu'), { photo } = require('./photo'), { phrase } = require('../src/pages');
const V = require('./ou').VUES;
(async () => {
  await demarre(fs.readFileSync(path.join(__dirname, '../node_modules/@resvg/resvg-wasm/index_bg.wasm')));
  const dessine = (l) => [...l, ...Array(32).fill(null)].slice(0, 32).map((k) => png(touche(k), 144));
  const noms = ['Jean-Christophe Delahaye-Montagné', 'Maximilien de Saint-Exupéry', 'Ana Li', 'Léa Roux', 'Emma Lefèvre', 'Marie-Laure Petit', 'Jean-Pierre Papin', 'Oumou Traoré', 'Abdoulaye Diakité', 'Élise N’Diaye', 'Anne-Sophie Vandenbroucke', 'Christophe', 'Marguerite', 'Constantinopoulos', 'Jean-Marc de la Villardière-Montagné', 'Giannis Antetokounmpo'].map((nom, i) => ({ fond: 'bleu', nom, sous: i % 3 ? 'Capitaine' : 'Meilleure marqueuse' }));
  const scenes = ['Plan large', 'Cam 4 — Tribune nord', 'Écran partenaires', 'Mi-temps', 'Fin', 'Interview bord terrain', 'Menuiserie des Trois Rivières', 'Scène 2'].map((nom) => ({ fond: 'bleu', nom }));
  const alertes = ['Connexion coupée', 'DIRECT ARRÊTÉ', 'AUCUN SON', 'CONNEXION FAIBLE', 'PC TROP LENT', 'DISQUE À VIDER', 'Le son sature'].map((titre) => ({ fond: 'jaune', icone: 'attention', iconeC: '#081226', encre: '#081226', titre }));
  const M = ['Connexion coupée. OBS essaie de se reconnecter tout seul. Vérifie le Wi-Fi ou le partage de connexion du PC.', 'Le direct s’est arrêté. Personne ne l’a arrêté depuis l’appli. Vérifie internet sur le PC, puis relance-le.', 'Aucun son dans le direct. Vérifie que le micro est branché, allumé, et qu’il n’est pas coupé dans OBS.', 'OBS n’a pas pu lancer le direct : règle ta plateforme dans OBS, Paramètres, puis Stream'];
  await photo([['Noms et scènes', dessine([...noms, ...scenes, ...alertes])], ['Messages longs', M.flatMap((m) => phrase(m)).map((k) => png(touche(k), 144))]], V + 'p4.png', { colonnes: 2 });
})();
