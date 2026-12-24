'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270117, name: '3.2',
  news: [
    ['Tes actions à la mi-temps', 'Écran, MI-TEMPS, puis Rejouer : elles repassent en plein écran, avec le score et ton partenaire principal.'],
    ['Le temps avant la reprise', 'Il démarre avec l’écran MI-TEMPS. Touche-le pour le corriger ou le masquer.'],
    ['Le micro se coupe, puis revient', 'Pendant tes actions, la musique de la salle ne passe pas dans le direct.'],
    ['Replays plus propres', 'L’ancienne barre de score ne dépasse plus derrière REPLAY et RALENTI.'],
  ],
};
