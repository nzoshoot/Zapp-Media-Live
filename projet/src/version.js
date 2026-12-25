'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270128, name: '3.5',
  news: [
    ['La couleur des équipes', 'Nouveau match, puis « Couleur » : l’antenne, tes téléphones et le Stream Deck suivent tout de suite.'],
    ['Couleurs trop proches', 'L’appli te prévient si on risque de confondre les deux équipes.'],
    ['La couleur du club', 'Elle reste gardée : touche « Club » et elle revient.'],
  ],
};
