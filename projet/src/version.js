'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270204, name: '4.0',
  news: [
    ['Place les cadres toi-même', 'Score, temps, quart-temps, fautes : fais-les glisser, tire leurs coins.'],
    ['Les vieux tableaux se lisent', 'Chiffres pâles, corde devant, petite caméra : l’appli les lit trait par trait.'],
    ['Dis ce que tu vois', 'Un nombre mal lu ? Tape le bon dans sa case, l’appli l’apprend.'],
    ['Corrige une salle', 'Sur le PC : Régler une salle, puis choisis-la. Rien à refaire.'],
  ],
};
