'use strict';
// Les couleurs proposées pour une équipe. L'appli et le Stream Deck lisent la même liste, dans l'état envoyé par le PC.
// Le nom de l'équipe se lit sur chacune (blanc ou marine, voir « paint »), et deux d'entre elles ne se confondent jamais à l'antenne.
const PALETTE = [
  ['Blanc', '#FFFFFF'], ['Gris', '#9AA3B2'], ['Noir', '#16181D'], ['Rouge', '#E0182D'], ['Bordeaux', '#7D1128'],
  ['Orange', '#FF7A1A'], ['Jaune', '#FFD43B'], ['Vert', '#1FA54A'], ['Sapin', '#0B5D3B'], ['Turquoise', '#14B8B0'],
  ['Ciel', '#6EC1FF'], ['Bleu', '#2E7BFF'], ['Marine', '#12265C'], ['Violet', '#6B2FB8'], ['Rose', '#FF6FAE'],
];
const LOCAUX = '#2E7BFF', VISITEURS = '#FFD43B'; // sans équipe choisie
const propre = (c) => (/^#[0-9a-f]{6}$/i.test(c || '') ? c.toUpperCase() : '');
// « own » : la dernière teinte hors de la liste, donc celle du club. Elle reste à un toucher quand l'équipe joue un soir dans une autre couleur.
function teinter(t, color) {
  for (const c of [propre(t.color), color]) if (c && !PALETTE.some((p) => p[1] === c)) t.own = c;
  t.color = color; return t;
}
module.exports = { PALETTE, LOCAUX, VISITEURS, propre, teinter };
