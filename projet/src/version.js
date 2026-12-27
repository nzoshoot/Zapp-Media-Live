'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270202, name: '3.8',
  news: [
    ['Les fautes se comptent seules', 'Basket et futsal : lues sur le tableau, comme le score. Réponds Oui une fois par salle.'],
    ['Un score plus sûr', 'Chiffre à moitié caché ? L’appli attend d’être sûre.'],
    ['Le score final reste affiché', 'Avec FIN DU MATCH, même si la table remet le tableau à zéro.'],
  ],
};
