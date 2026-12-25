'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270125, name: '3.3',
  news: [
    ['Toute l’appli redessinée', 'Chaque taille suit la suite de Fibonacci : l’essentiel ressort.'],
    ['CLIP passe sous ton pouce', 'En bas, à côté de REPLAY et RALENTI.'],
    ['À l’antenne, tout se lit de loin', 'Score, noms et partenaires plus grands.'],
    ['Des clips à partager', 'Score géant, et une nouvelle image de score final.'],
  ],
};
