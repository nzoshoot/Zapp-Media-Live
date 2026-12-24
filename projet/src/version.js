'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication).
module.exports = {
  build: 20270101, name: '3.0',
  news: [
    ['Nouveau look partout', 'Téléphone, ordinateur et pages du PC ont été redessinés, aux angles du logo. Mêmes boutons, mêmes gestes.'],
    ['Des animations', 'Face-à-face des équipes au coup d’envoi, points qui roulent, caméra qui s’envole vers l’antenne.'],
    ['REPLAY et RALENTI séparés', 'Un bouton chacun, un seul toucher : plus d’appui long pour le ralenti.'],
    ['Plus solide', 'Plus de 30 bugs corrigés : ralenti juste après un replay, chrono du foot en temps additionnel, doubles touchers, coupures de Wi-Fi.'],
  ],
};
