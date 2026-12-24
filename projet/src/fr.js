'use strict';
// Dates et nombres en français, sans toLocaleString : le Node embarqué dans l'exe ne connaît que l'anglais.
const DAYS = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const frDate = (d, year) => `${DAYS[d.getDay()]} ${d.getDate() === 1 ? '1er' : d.getDate()} ${MONTHS[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`;
const frNumber = (n) => String(Math.round(n)).replace(/\B(?=(\d{3})+$)/g, ' ');
module.exports = { frDate, frNumber };
