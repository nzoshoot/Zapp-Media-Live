'use strict';
// « build » doit augmenter à chaque version publiée : c'est lui que l'appli compare.
// « news » : montré une fois sur chaque téléphone après la mise à jour (titre, explication). Quatre au plus : la fenêtre doit tenir sur un petit iPhone.
module.exports = {
  build: 20270130, name: '3.6',
  news: [
    ['Ton direct n’obéit qu’à toi', 'Un nouvel appareil doit être accepté : touche « Autoriser », ou scanne le QR code du PC.'],
    ['Tes appareils', 'Réglages, puis « Appareils » : ajoute un téléphone, ou retire un appareil.'],
    ['Le disque du PC est protégé', 'S’il manque de la place pour enregistrer, tu le sais avant de lancer.'],
    ['Plus facile à lire', 'Des textes plus gros, et deux doigts pour agrandir l’écran.'],
  ],
};
