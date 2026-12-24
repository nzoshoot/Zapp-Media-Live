'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication).
module.exports = {
  build: 20270110, name: '3.1',
  news: [
    ['Nouvelle barre de score', 'Les équipes dans leurs couleurs, le score en grand sur fond clair, le temps au milieu.'],
    ['AVANT-MATCH : l’heure et le lieu', 'Écran, puis AVANT-MATCH : note l’heure et le gymnase, ils remplacent le score. Un compte à rebours s’ajoute dans la dernière heure.'],
    ['Le gymnase est retenu', 'Au prochain match à domicile de la même équipe, le lieu est déjà rempli.'],
    ['Mi-temps et fin de match assortis', 'Même disposition, terrain toujours visible, aux couleurs des deux équipes.'],
  ],
};
