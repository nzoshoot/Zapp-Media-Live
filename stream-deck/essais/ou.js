'use strict';
// Où sont les choses : l'appli à essayer, les images d'essai, et l'endroit où ranger les photos du Stream Deck.
const fs = require('fs'), os = require('os'), path = require('path');
const APPLI = process.env.APPLI || ['../../projet', '../../tablo'].map((d) => path.join(__dirname, d)).find((d) => fs.existsSync(path.join(d, 'src/main.js')));
const SORTIE = process.env.SORTIE || path.join(os.tmpdir(), 'zapp-stream-deck'), VUES = SORTIE + '/vues/', IMG = path.join(__dirname, 'images') + '/'; fs.mkdirSync(VUES, { recursive: true });
module.exports = { APPLI, SORTIE, VUES, IMG };
