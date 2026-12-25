'use strict';
// Fabrique l'extension à double-cliquer : node construis.js
const fs = require('fs'), path = require('path'), zlib = require('zlib'), { createHash } = require('crypto'), { execFileSync } = require('child_process');
const { touche, equipe, NUIT, BLEU, JAUNE, ROUGE, VERT } = require('./src/touches'), ICONES = require('./src/icones'), LOGO = require('./src/logo'), rendu = require('./src/rendu');
const PAQUET = require('./package.json'), ID = 'com.zappmedia.live', NOM = 'Zapp Media Live', VERSION = PAQUET.version + '.0', ICI = __dirname, SORTIE = path.join(ICI, 'dist'), EXT = path.join(SORTIE, ID + '.sdPlugin');
const ecris = (f, d) => { const p = path.join(EXT, f); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, d); };

// ---------- Les boutons proposés dans la liste du logiciel ----------
const R = equipe('#C8102E'), V = equipe('#0B6E4F'), pts = (nom, cle, f) => [[`${cle}-score`, `${nom} : score`, 'Affiche le score', { fond: f, score: 42 }, 'equipe'], ...[1, 2, 3, 5].map((n) => [`${cle}-plus${n}`, `${nom} : +${n}`, `Ajoute ${n} point${n > 1 ? 's' : ''}`, { fond: f, gros: '+' + n }, 'plus']), [`${cle}-moins1`, `${nom} : −1`, 'Retire un point', { fond: f, gros: '−1' }, 'moins']];
const symbole = { fond: 'nuit', dessin: `<g transform="translate(22 27) scale(${(100 / LOGO.symbole.w).toFixed(4)}) translate(${-LOGO.symbole.x} ${-LOGO.symbole.y})" fill="${BLEU}">${LOGO.symbole.d}</g>` };
const ACTIONS = [
  ['ouvrir', 'Ouvrir la régie', 'À poser dans ton profil habituel : affiche les 32 touches Zapp Media Live', { fond: 'bleu', icone: 'match', titre: 'OUVRIR LA RÉGIE' }, 'match'],
  ...[1, 2, 3].map((n) => [`cam${n}`, `Caméra ${n}`, 'Passe cette caméra à l’antenne', { cam: n, titre: ['Plan large', 'Domicile', 'Extérieur'][n - 1] }, 'cam']),
  ['replay', 'Replay', 'Rejoue l’action à l’antenne', { fond: 'jaune', icone: 'replay', titre: 'REPLAY' }], ['ralenti', 'Ralenti', 'Rejoue l’action au ralenti', { fond: 'jaune', icone: 'ralenti', titre: 'RALENTI' }], ['clip', 'Clip', 'Garde l’action pour les réseaux', { fond: 'jaune', icone: 'clip', titre: 'CLIP' }],
  ...[['avant-match', 'Avant-match', 'avant'], ['temps-mort', 'Temps mort', 'tempsmort'], ['mi-temps', 'Mi-temps', 'mitemps'], ['pause', 'Pause', 'pause'], ['prolongation', 'Prolongation', 'prolong'], ['fin-du-match', 'Fin du match', 'fin']].map(([id, n, ic]) => [id, `Écran : ${n}`, 'Affiche ou enlève cet écran', { fond: 'blanc', icone: ic, titre: n }, ic]),
  ['score-visible', 'Montrer ou cacher le score', 'La barre du score à l’antenne', { fond: 'blanc', icone: 'oeil', titre: 'SCORE AFFICHÉ' }, 'oeil'],
  ...pts('Domicile', 'domicile', R), ...pts('Extérieur', 'exterieur', V),
  ['chrono', 'Chrono', 'Lance ou arrête le chrono', { fond: 'vert', gros: '10:00', tailles: [56], sous: 'LANCER', plaque: NUIT, plaqueC: '#FFFFFF' }, 'lecture'], ['periode', 'Période suivante', 'Reste appuyé pour passer à la suivante', { fond: 'nuit', gros: 'QT1', grosC: JAUNE, tailles: [68], sous: 'SUIVANT ›' }, 'suite'],
  ['bandeau', 'Bandeau partenaire', 'Le partenaire suivant passe 10 secondes', { fond: 'blanc', icone: 'pub', titre: 'BANDEAU' }, 'pub'], ['pub', 'Pub suivante', 'Lance le spot suivant', { fond: 'nuit', icone: 'ecran', titre: 'PUB' }, 'ecran'],
  ['direct', 'Lancer ou arrêter le direct', 'Reste appuyé pour confirmer', { fond: 'nuit', icone: 'direct', iconeC: ROUGE, titre: 'LANCER LE DIRECT' }, 'direct'], ['enregistrer', 'Enregistrer le match', 'Reste appuyé pour confirmer', { fond: 'nuit', icone: 'enreg', iconeC: ROUGE, titre: 'ENREGISTRER' }, 'enreg'],
  ['annuler', 'Annuler', 'Défait la dernière action', { fond: 'nuit', icone: 'annuler', titre: 'ANNULER' }], ['retour', 'Retour au jeu', 'Enlève tout ce qui cache le match', { fond: 'vert', icone: 'jeu', titre: 'RETOUR AU JEU' }, 'jeu'],
  ['regie', 'Touche automatique de la régie', 'Se remplit toute seule selon sa place. C’est celle du profil Zapp Media Live', symbole, 'grille'],
];
const AUTO = ACTIONS.find((a) => a[0] === 'regie')[1];
const pictoListe = (nom) => `<svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#FFFFFF" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${(nom === 'moins' ? '<path d="M4 12h16" stroke-width="3.4"/>' : ICONES[nom]).replace(/§/g, '#FFFFFF')}</svg>`;

// ---------- Un zip simple, toujours identique ----------
const CRC = Uint32Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xFFFFFFFF; for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; };
function zip(entrees) {
  const A = [], C = []; let pos = 0;
  for (const [nom, contenu] of entrees) {
    const n = Buffer.from(nom), d = Buffer.from(contenu || ''), s = crc(d), t = Buffer.alloc(30), c = Buffer.alloc(46);
    t.writeUInt32LE(0x04034B50, 0); t.writeUInt16LE(20, 4); t.writeUInt16LE(0x800, 6); t.writeUInt16LE(0x5A21, 12); t.writeUInt32LE(s, 14); t.writeUInt32LE(d.length, 18); t.writeUInt32LE(d.length, 22); t.writeUInt16LE(n.length, 26);
    c.writeUInt32LE(0x02014B50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x800, 8); c.writeUInt16LE(0x5A21, 14); c.writeUInt32LE(s, 16); c.writeUInt32LE(d.length, 20); c.writeUInt32LE(d.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(nom.endsWith('/') ? 0x10 : 0, 38); c.writeUInt32LE(pos, 42);
    A.push(t, n, d); C.push(c, n); pos += 30 + n.length + d.length;
  }
  const cd = Buffer.concat(C), f = Buffer.alloc(22); f.writeUInt32LE(0x06054B50, 0); f.writeUInt16LE(entrees.length, 8); f.writeUInt16LE(entrees.length, 10); f.writeUInt32LE(cd.length, 12); f.writeUInt32LE(pos, 16);
  return Buffer.concat([...A, cd, f]);
}

// ---------- Le profil : les 32 touches déjà rangées ----------
const uuid = (nom) => { const h = createHash('sha1').update('zapp-media-live/' + nom).digest('hex').slice(0, 32).split(''); h[12] = '5'; h[16] = ((parseInt(h[16], 16) & 3) | 8).toString(16); return h.join('').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-'); };
const base32 = (u) => { const b = [...Buffer.from(u.replace(/-/g, ''), 'hex')].map((x) => x.toString(2).padStart(8, '0')).join('').padEnd(130, '0'); let s = ''; for (let i = 0; i < 130; i += 5) s += '0123456789ABCDEFGHIJKLMNOPQRSTVW'[parseInt(b.slice(i, i + 5), 2)]; return s + 'Z'; };
const XL = '20GAT9901';
function actions() {
  const a = {};
  for (let l = 0; l < 4; l++) for (let c = 0; c < 8; c++) a[`${c},${l}`] = { ActionID: uuid(`touche ${c},${l}`), LinkedTitle: true, Name: AUTO, Settings: {}, State: 0,
    States: [{ FontFamily: '', FontSize: 12, FontStyle: '', FontUnderline: false, OutlineThickness: 2, ShowTitle: false, TitleAlignment: 'middle', TitleColor: '#ffffff' }], UUID: `${ID}.regie` };
  return a;
}
const page = (a) => JSON.stringify({ Controllers: [{ Actions: a, Type: 'Keypad' }], Icon: '', Name: '' });
const P = uuid('profil').toUpperCase(), TOUCHES = uuid('page'), BLANCHE = uuid('page vide');
function profilLivre() { // comme les profils livrés dans les extensions d'Elgato : le même fichier sur Mac et sur Windows
  const r = `${P}.sdProfile/`, d = (u) => `${r}Profiles/${base32(u)}/`;
  return zip([[r], [r + 'Images/'], [r + 'manifest.json', JSON.stringify({ Device: { Model: XL, UUID: '' }, Name: NOM, Pages: { Current: TOUCHES, Default: BLANCHE, Pages: [TOUCHES] }, Version: '2.0' })], [r + 'Profiles/'],
    [d(TOUCHES)], [d(TOUCHES) + 'Images/'], [d(TOUCHES) + 'manifest.json', page(actions())], [d(BLANCHE)], [d(BLANCHE) + 'Images/'], [d(BLANCHE) + 'manifest.json', page(null)]]);
}
(async () => {
  if (fs.existsSync(EXT)) fs.renameSync(EXT, path.join(SORTIE, `avant-${Date.now()}`));
  fs.mkdirSync(EXT, { recursive: true });
  await rendu.demarre(fs.readFileSync(path.join(ICI, 'node_modules/@resvg/resvg-wasm/index_bg.wasm')));
  for (const [de, vers] of [['lanceur', 'plugin'], ['moteur', 'moteur']]) require('esbuild').buildSync({ entryPoints: [path.join(ICI, `src/${de}.js`)], bundle: true, platform: 'node', target: 'node20', minify: true, legalComments: 'none', outfile: path.join(EXT, `bin/${vers}.js`), logLevel: 'error', external: ['bufferutil', 'utf-8-validate'] });
  fs.copyFileSync(path.join(ICI, 'node_modules/@resvg/resvg-wasm/index_bg.wasm'), path.join(EXT, 'bin/dessin.wasm'));
  ecris('bin/version.json', JSON.stringify({ version: PAQUET.version, lanceur: PAQUET.lanceur })); // la version des boutons, et le numéro du lanceur dont ils ont besoin
  for (const [id, , , k, ic] of ACTIONS) { ecris(`imgs/liste/${id}.svg`, pictoListe(ic || id)); const s = touche(k); ecris(`imgs/touches/${id}.png`, rendu.png(s, 72)); ecris(`imgs/touches/${id}@2x.png`, rendu.png(s, 144)); }
  const icone = touche({ fond: 'vide', dessin: symbole.dessin }); ecris('imgs/extension.png', rendu.png(icone, 256)); ecris('imgs/extension@2x.png', rendu.png(icone, 512));
  ecris('imgs/categorie.svg', `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="${LOGO.symbole.x - 10} ${LOGO.symbole.y - 24} ${LOGO.symbole.w + 20} ${LOGO.symbole.w + 20}"><g fill="#FFFFFF">${LOGO.symbole.d}</g></svg>`);
  ecris('ui/aide.html', fs.readFileSync(path.join(ICI, 'src/aide.html'))); ecris('LICENCES.txt', fs.readFileSync(path.join(ICI, 'src/LICENCES.txt')));
  ecris('manifest.json', JSON.stringify({
    $schema: 'https://schemas.elgato.com/streamdeck/plugins/manifest.json', UUID: ID, Name: NOM, Version: VERSION, Author: 'Zapp Media', Description: 'Toute la régie Zapp Media Live sur le Stream Deck : caméras, score, chrono, replays, écrans, interviews, pubs et clips.',
    Category: NOM, CategoryIcon: 'imgs/categorie', Icon: 'imgs/extension', CodePath: 'bin/plugin.js', Nodejs: { Version: '24' }, SDKVersion: 2, Software: { MinimumVersion: '7.1' }, OS: [{ Platform: 'mac', MinimumVersion: '10.15' }, { Platform: 'windows', MinimumVersion: '10' }], PropertyInspectorPath: 'ui/aide.html',
    Profiles: [{ Name: NOM, DeviceType: 2, Readonly: false, DontAutoSwitchWhenInstalled: false, AutoInstall: true }],
    Actions: ACTIONS.map(([id, nom, aide]) => ({ UUID: `${ID}.${id}`, Name: nom, Tooltip: aide, Icon: `imgs/liste/${id}`, Controllers: ['Keypad'], DisableCaching: true, UserTitleEnabled: false, SupportedInMultiActions: !['regie', 'ouvrir'].includes(id), States: [{ Image: `imgs/touches/${id}`, ShowTitle: false }] })),
  }, null, 2));
  fs.writeFileSync(path.join(EXT, NOM + '.streamDeckProfile'), profilLivre()); fs.writeFileSync(path.join(SORTIE, 'Profil-32-touches.streamDeckProfile'), profilLivre());
  console.log(`${ACTIONS.length} boutons, version ${VERSION}`);
})().catch((e) => { console.error(e); process.exit(1); });
module.exports = { ACTIONS };
