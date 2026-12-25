'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270126, name: '3.4',
  news: [
    ['Une touche −1 sous le score', 'Un point en trop ? Elle l’enlève, dans tous les sports.'],
    ['Plus d’air partout', 'Moins de cadres et de traits, plus de vide autour des boutons.'],
    ['Tes 3 caméras séparées', 'Trois images arrondies, plus faciles à viser du pouce.'],
    ['Sur l’ordinateur aussi', 'Les boutons ne bougent plus quand un écran passe à l’antenne.'],
  ],
};
