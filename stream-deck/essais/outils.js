'use strict';
// Le squelette commun des essais : compte les réussites, garde des photos du Stream Deck, écrit un bilan court.
const { decor, dodo, attends } = require('./scene'), { photo } = require('./photo'), V = require('./ou').VUES;
async function essai(nom, base, options, corps) {
  let bon = 0; const rates = [], vues = [], debut = Date.now();
  const dit = (ok, n, plus = '') => { if (ok) bon++; else rates.push(n + '  ' + plus); };
  const voit = async (n, f, ms = 4000) => { try { await attends(f, ms, n); dit(true, n); await dodo(50); } catch (e) { dit(false, n, e.message); } };
  const D = await decor({ base, node: process.env.NODE24 || process.execPath, ...options }), E = () => D.E, garde = async (n, ms = 300) => { await dodo(ms); vues.push([n, D.touches.slice()]); };
  if (!options.ferme) await D.ouvreAppli(); await D.lance(); if (!options.sansProfil) { D.profil(); await attends(() => D.touches.every(Boolean) && (options.ferme || D.images.get('c0').n > 1), 6000, 'images'); await dodo(400); }
  try { await corps({ D, E, dit, voit, garde, dodo, attends }); } catch (e) { rates.push('arrêt : ' + e.stack); }
  const err = D.journal.filter((m) => !(options.attendus || []).some((r) => r.test(m))).concat(D.sortie ? [D.sortie] : []); dit(!err.length, 'aucune erreur dans l’extension', err.join(' | ').slice(0, 1500));
  if (vues.length && !process.env.SANS_PHOTO) await photo(vues, V + nom + '.png', { colonnes: 3 }); await D.arrete();
  console.log(`ESSAI ${nom} : ${bon} ok, ${rates.length} ko, ${Math.round((Date.now() - debut) / 1000)} s`); for (const r of rates) console.log('  KO  ' + r); process.exit(rates.length ? 1 : 0);
}
module.exports = { essai, dodo, attends, NOIR: null };
