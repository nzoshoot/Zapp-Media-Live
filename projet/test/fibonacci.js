// L'échelle de l'appli : toutes les mesures des pages viennent de la suite de Fibonacci.
// Textes, espaces, arrondis, hauteurs, traits, durées et coupes en diagonale : une valeur hors de l'échelle fait échouer cet essai.
// node test/fibonacci.js [page…] : la liste des valeurs à corriger, avec leur ligne.
const fs = require('fs'), path = require('path');
const P = path.join(__dirname, '..', 'public');
const SUITE = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597];
const TEXTE = [13, 17, 21, 34, 55, 89, 144, 233, 377]; // 17 = 34 / 2, la taille de lecture
const ARRONDI = [0, 1, 2, 3, 5, 8, 13, 21, 34];
const DUREE = [0.01, 0.055, 0.089, 0.144, 0.233, 0.377, 0.61, 0.987, 1.597, 2.584, 4.181, 6.765];
const PAGES = ['app.html', 'overlay.html', 'replay.html', 'pages.css', 'pc.html', 'calibrage.html', 'certificat.html', 'acces.html', 'hors-ligne.html'];

const near = (v, l) => l.some((x) => Math.abs(Math.abs(v) - x) < 0.001);
const px = (s) => [...s.matchAll(/(-?\d*\.?\d+)px/g)].map((m) => Number(m[1]));
// ce qui est calculé (calc, clamp…) additionne des pas de l'échelle : seules les valeurs écrites telles quelles sont vérifiées
function sansCalculs(s) { let o = '', d = 0; for (let i = 0; i < s.length; i++) { const f = /^(calc|clamp|min|max|url|linear-gradient|radial-gradient|polygon|inset|translate\w*|scale\w*|rotate\w*|skew\w*)\(/.exec(s.slice(i)); if (f && !/[\w-]/.test(s[i - 1] || '')) { d++; i += f[1].length; continue; } if (s[i] === '(' && d) d++; else if (s[i] === ')' && d) { d--; continue; } if (!d) o += s[i]; } return o; }

const VIDEO = [1080, 1920]; // la page posée sur le direct a la taille de l'image : ce n'est pas une mesure de design
function regle(prop, val) { // renvoie les valeurs fautives
  if (/^(width|height)$/.test(prop) && px(val).length && px(val).every((x) => VIDEO.includes(x))) return [];
  const v = sansCalculs(val), bad = [];
  const ko = (l, liste, quoi) => l.filter((x) => !near(x, liste)).forEach((x) => bad.push(`${quoi} ${x}px`));
  if (prop === 'font-size') ko(px(v), TEXTE, 'texte');
  else if (prop === 'font') ko(px(v.split('/')[0]), TEXTE, 'texte');
  else if (/^border(-(top|right|bottom|left))?(-width)?$/.test(prop)) ko(px(v), [0, 1, 2, 3, 5, 8, 13], 'trait');
  else if (/radius$/.test(prop)) ko(px(v), ARRONDI, 'arrondi');
  else if (/^(margin|padding|scroll-margin|scroll-padding|gap|row-gap|column-gap|grid-gap|inset|top|right|bottom|left|width|height|min-width|min-height|max-width|max-height|outline|outline-offset|flex|flex-basis|grid-template-columns|grid-template-rows|stroke-width|letter-spacing)(-(top|right|bottom|left))?$/.test(prop)) ko(px(v), SUITE, prop);
  else if (/^(transition|animation)(-(duration|delay))?$/.test(prop)) [...v.replace(/cubic-bezier\([^)]*\)|steps\([^)]*\)/g, '').matchAll(/(-?\d*\.?\d+)(ms|s)\b/g)].forEach((m) => { const s = Number(m[1]) / (m[2] === 'ms' ? 1000 : 1); if (s && !near(s, DUREE)) bad.push(`durée ${m[0]}`); });
  return bad;
}
function css(txt, ligne0, out, nom) {
  const net = txt.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const re = /([{;]\s*|^\s*)([a-z-]+)\s*:\s*([^;{}]+)(?=[;}]|$)/g; let m;
  while ((m = re.exec(net))) { // un sélecteur « a:hover { » n'est pas une propriété : il est suivi d'une accolade
    const at = m.index + m[1].length, l = ligne0 + net.slice(0, at).split('\n').length - 1;
    for (const b of regle(m[2], m[3])) out.push(`${nom}:${l}  ${b}  (${m[2]}: ${m[3].trim().slice(0, 60)})`);
    re.lastIndex = m.index + m[0].length;
  }
}
function lire(nom) {
  const t = fs.readFileSync(path.join(P, nom), 'utf8'), out = [];
  if (nom.endsWith('.css')) { css(t, 1, out, nom); return out; }
  let reste = t; for (const m of t.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/g)) { css(m[1], t.slice(0, m.index).split('\n').length, out, nom); reste = reste.replace(m[0], m[0].replace(/[^\n]/g, ' ')); }
  for (const m of reste.matchAll(/style="([^"]*)"/g)) css(m[1].replace(/\$\{[^}]*\}/g, '0'), reste.slice(0, m.index).split('\n').length, out, nom);
  // animations lancées par le code : { ms: 377 }
  for (const m of reste.matchAll(/\b(ms|wait|step): (\d+)\b/g)) if (Number(m[2]) >= 13 && Number(m[2]) <= 1600 && !near(Number(m[2]) / 1000, [...DUREE, 0.013, 0.021, 0.034])) out.push(`${nom}:${reste.slice(0, m.index).split('\n').length}  durée ${m[0]}`);
  return out;
}
const seul = process.argv.slice(2).filter((x) => PAGES.includes(x));
let ko = 0;
for (const nom of seul.length ? seul : PAGES) { const o = lire(nom); ko += o.length; console.log(`${o.length ? 'KO' : 'OK'} · ${nom}${o.length ? ` : ${o.length} mesure${o.length > 1 ? 's' : ''} hors de l’échelle` : ''}`); o.slice(0, Number(process.env.MAX) || 400).forEach((x) => console.log('   ' + x)); }
// la règle des arrondis : bloc 21 = bouton 13 + marge 8, les courbes restent parallèles
const app = fs.readFileSync(path.join(P, 'app.html'), 'utf8'), v = (n) => Number((new RegExp('--' + n + ': (\\d+)px').exec(app) || [])[1]);
const paralleles = v('r') === v('rb') + v('ri'); console.log(`${paralleles ? 'OK' : 'KO'} · Arrondis : ${v('r')} = ${v('rb')} + ${v('ri')}`); if (!paralleles) ko++;
console.log(ko ? `\nFIBONACCI KO (${ko})` : `\nFIBONACCI OK (${(seul.length ? seul : PAGES).length + 1} vérifications)`);
process.exit(ko ? 1 : 0);
