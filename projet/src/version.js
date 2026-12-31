'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270205, name: '4.1',
  news: [
    ['Ta photo sur le score final', 'Ta plus belle photo du match derrière le score, en story et en publication.'],
    ['Une caméra lâche ?', 'Figée ou noire, même hors antenne : l’appli te dit laquelle.'],
    ['Un score mal lu ?', 'Corrige-le : l’image du tableau est gardée, à envoyer après le match.'],
  ],
};
