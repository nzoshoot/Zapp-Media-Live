'use strict';
// Chargé avant l'appli par test/acces.js (node -r) : ce qui arrive par l'adresse réseau de cet ordinateur semble venir d'un autre appareil du même Wi-Fi.
// Un seul ordinateur joue ainsi les deux rôles : le PC (localhost) et l'inconnu (192.168.x.x).
const P = require('net').Socket.prototype, vrai = P._getpeername;
P._getpeername = function () { const a = vrai.call(this); return a.address && !/^(::ffff:)?127\.|^::1$/.test(a.address) ? { ...a, address: '::ffff:192.0.2.77' } : a; };
