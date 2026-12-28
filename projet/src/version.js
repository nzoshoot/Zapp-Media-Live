'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270203, name: '3.9',
  news: [
    ['Chaque salle est reconnue', 'Règle-la une fois. Ensuite, l’appli la choisit toute seule.'],
    ['La caméra peut bouger', 'L’appli retrouve le tableau. Au moindre doute, elle ne lit rien.'],
    ['Prépare une salle chez toi', 'Une photo du tableau suffit. Sur le PC : Régler une salle.'],
  ],
};
