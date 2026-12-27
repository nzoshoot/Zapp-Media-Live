'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270201, name: '3.7',
  news: [
    ['Les fautes d’équipe', 'Basket et futsal : touche « Fautes » sous le nom de l’équipe.'],
    ['Visibles sur le direct', 'Appui long sur la plaque pour corriger ou\u00a0cacher.'],
    ['Stream Deck et clavier', 'Le logo de l’équipe compte aussi. Au\u00a0clavier : Q et K.'],
  ],
};
