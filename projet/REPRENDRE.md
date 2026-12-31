# Reprendre le projet Zapp Media Live

Ce dossier est la copie de secours du projet : le code, les tests et les outils. Il suffit pour repartir de zéro sur un autre ordinateur. Le mode d'emploi de l'appli est dans `README.md`.

## Ce qui n'est pas dans cette copie

L'espace en ligne est public, donc trois choses restent en dehors :

- les deux vraies photos de tableaux de marque. Les tests se servent de tableaux dessinés à la place (`test/tableau-dessine.jpg`, `test/gymnase.js`). Si les vraies photos sont remises dans `test/tableau-basket.jpg` et `test/tableau-cordes.jpg`, ils les utilisent toutes seules ;
- le kit de marque (dossier `marque`), qui part seulement dans le dossier d'installation ;
- `ZappMediaLive.exe` et `ffmpeg.exe`, trop lourds. La suite explique comment les refaire.

## Démarrer

Il faut Node.js 22 ou plus récent.

```bash
npm ci
npm start
```

L'appli s'ouvre sur `http://localhost:8787`, la page du PC sur `http://localhost:8787/pc`. Sans OBS, `node test/mock-obs.js` en lance un faux (mot de passe `secret123`).

Réglages utiles pour travailler (variables d'environnement) :

| Variable | Effet |
|---|---|
| `TABLO_PORT` | change le port |
| `TABLO_DATA` | dossier des données (match, équipes, clips) |
| `TABLO_NO_BROWSER=1` | n'ouvre pas le navigateur |
| `TABLO_OBS_CONFIG` | fichier de réglages OBS à lire (`/nulle` : aucun) |
| `TABLO_UPDATE_URL` | autre adresse pour les mises à jour, pour répéter une publication en local |

## Tester

Il faut `ffmpeg` et Playwright avec Chromium (`npm install --no-save playwright`, puis `npx playwright install chromium`).

```bash
npm test
npm run test:ui
```

- `npm test` lance toute la série, plusieurs tests à la fois, en une dizaine de minutes. Chaque test a ses propres ports : un nouveau test doit en prendre d'autres.
- Un seul test : `node test/photo.js`, par exemple. `node test/fibonacci.js` donne en une seconde la liste des mesures qui sortent de l'échelle.
- `test:ui` est le parcours complet de l'appli. Il dure 3 à 4 minutes.
- `test/acces.js` joue un inconnu du même Wi-Fi : `test/voisin.js`, chargé avant l'appli, fait passer l'adresse réseau de l'ordinateur pour celle d'un autre. `test/lisible.js` ouvre tous les écrans et mesure les contrastes, les tailles et les textes qui se chevauchent. `test/disque.js` remplit un faux disque. `test/fautes.js` et `test/fautes-antenne.js` comptent les fautes d'équipe sur tous les écrans et à l'antenne.
- La lecture du tableau a ses propres tests. `test/zones.js` et `test/lire-fautes.js` lisent des images dessinées par `test/gymnase.js` : de biais, floues, avec des reflets. `test/suivi.js` rejoue un par un les cas difficiles. `test/score-final.js`, `test/fautes-match.js` et `test/fautes-ecrans.js` font tourner l'appli entière devant ce gymnase (`test/salle.js`).
- Plusieurs salles : `test/reperage.js` (retrouver le tableau), `test/coups.js` (caméra bousculée), `test/preuve.js` (la preuve par les nombres), `test/lumiere.js` (image plus sombre ou plus claire), `test/formes.js` (huit sortes de tableaux), puis `test/salles.js`, `test/salles-autres.js` et `test/salles-ecrans.js` avec l'appli entière. À relancer après toute retouche de `src/reperage.js`, de `src/salles.js` ou de `preuve` dans `src/ocr.js`.
- Tableaux de mauvaise qualité : `test/traits.js` (trouver, lire, cadres posés à la main), `test/coupes.js` et `test/coupes-beaux.js` (cadres trop petits), `test/avant-match.js` (réglage à 0-0), `test/formes-cachees.js` (un score caché au réglage), `test/confusions.js` (un nombre pris pour un autre : période, voyants, fautes aussi grandes que le score), `test/rouvrir.js` (une salle réglée à 0-0, rouverte pendant le match), `test/mauvais-tableau.js` (des matchs entiers, `test/faux-match.js`), puis `test/cadres.js` avec l'appli entière. L'écran où l'on place les cadres : `test/cadres-ecrans.js`. À relancer après toute retouche de `src/traits.js`, ou de `detecte` et `cale` dans `src/ocr.js`.
- `test/matchs.js` joue des matchs de basket entiers devant `src/suivi.js` : la table se trompe, des gens passent, l'image scintille. À lancer après toute retouche de ce fichier : `node test/matchs.js 200 5000` joue 200 autres matchs et donne les pires erreurs, `node test/matchs.js film 62 2690 2832` montre le match 62 entre ces deux instants.
- Score final avec une photo : `test/carte-photo.js` (ce que fait le PC) et `test/carte-ecran.js` (le cadrage au doigt, le partage). Caméras surveillées : `test/veille.js`, `test/veille-tableau.js` et `test/veille-ecran.js`. Erreurs de lecture : `test/lectures.js` et `test/lectures-ecran.js`, qui relit l'image envoyée et vérifie qu'elle donne les mêmes nombres.
- Tout est simulé : faux OBS, fausses caméras. Un essai avec le vrai matériel reste nécessaire.

## Fabriquer le dossier d'installation Windows

```bash
npm run build:win
```

1. Le programme arrive dans `dist/ZappMediaLive.exe`.
2. Créer un dossier `ZappMediaLive` avec ce programme, le `README.md` renommé `LISEZ-MOI.md`, le dossier `marque` et `ffmpeg.exe`.
3. `ffmpeg.exe` : décompresser `https://github.com/eugeneware/ffmpeg-static/releases/download/b6.0/ffmpeg-win32-x64.gz` et le renommer. Empreinte SHA-256 attendue : `e9fd5e711debab9d680955fc1e38a2c1160fd280b144476cc3f62bc43ef49db1`.
4. Compresser le dossier en zip.

Ce zip ne sert qu'à une première installation. Ensuite, l'appli se met à jour seule.

## Publier une mise à jour

1. Dans `src/version.js`, augmenter `build` (il doit toujours monter) et écrire les nouveautés.
2. Lancer tous les tests.
3. `node outils/publier.js <dossier du dépôt>` écrit `version.json` et `maj-<build>.gz` à la racine du dépôt.
4. `node outils/sauvegarder.js <dossier du dépôt>` remet à jour cette copie, dans `projet`.
5. Envoyer le tout sur la branche `main`. GitHub garde l'ancien `version.json` jusqu'à 5 minutes.
6. Vérifier avec une ancienne version de l'appli qu'elle reçoit bien la nouvelle.

Les fichiers `version.json` et `maj-….gz` doivent rester à la racine de la branche `main` : c'est là que l'appli déjà installée les cherche.

## À savoir avant de modifier

- `src/main.js` est figé dans le programme installé : une mise à jour ne le remplace pas. Une correction utile aux installations existantes se fait dans `src/server.js` ou dans ce qu'il charge.
- Le Node embarqué dans le programme ne connaît que le format anglais pour les nombres et les dates : passer par `src/fr.js` côté serveur.
- **Accès** (`src/acces.js`) : toute nouvelle adresse du serveur est fermée d'office, sauf si elle passe avant `acces.sait` dans `src/server.js`. Le PC se reconnaît à son adresse, les autres à une clé (cookie, ou `?cle=`), dont seule l'empreinte est gardée dans `appareils.json`. Rien ne doit jamais être servi à un inconnu : ni noms, ni score, ni image. La liaison `/ws` ne porte que de petits messages (256 Ko, images et vidéos ont leurs propres adresses), et un inconnu n'en garde que douze ouvertes : il ne peut pas étouffer l'appli. La carte « Nouvel appareil » (`renderAcces` dans `app.html`) ne vient jamais pendant le jeu, et ne cache ni un message, ni une alerte, ni, sur l'ordinateur, le menu et le score.
  - Un message `acces` fait recharger une page : ne jamais en envoyer à une page déjà entrée.
  - Une page d'une version sans clé (avant la 3.6) se recharge quand le numéro de version change. Une seule annonce à la fois, sinon elle se présente deux fois.
  - Le Stream Deck ne donne sa clé qu'à un PC qui prouve la connaître (`preuves`) : la même formule est dans `src/cles.js` des boutons.
- **Fautes d'équipe** : un sport les compte s'il a `fouls` dans `src/sports.js`, c'est-à-dire le nombre à partir duquel la faute suivante est sanctionnée. L'appli, l'antenne et le Stream Deck lisent `fouls` dans l'état (`max`, `home`, `away`, ou `null`) et ne connaissent aucun sport. Le compte est gardé par période (`match.home.fouls`), la prolongation continue celui de la dernière : changer de période suffit à repartir de zéro, et revenir en arrière rend l'ancien compte.
- **Lecture du tableau** : `src/ocr.js` lit une image et ne se souvient de rien ; `src/suivi.js` décide si un nombre lu peut passer à l'antenne. La règle : un nombre faux à l'antenne est pire qu'un nombre en retard, donc au moindre doute rien ne bouge. Une correction à la main reste jusqu'au prochain changement du tableau.
  - Une salle est une liste de cadres (`zones`), un par nombre : `home`, `away`, `clock`, `period`, `homeFouls`, `awayFouls`. Un compteur de fautes éteint vaut 0, pour les autres nombres c'est « rien de lu ».
  - Deux façons de lire un nombre. Par la **couleur** (`src/ocr.js`) : la meilleure sur un beau tableau. **Trait par trait** (`src/traits.js`, cadres avec `mode: 'traits'`) : pour les tableaux de mauvaise qualité et pour les cadres posés à la main. Au réglage, `detecte` fait les deux, puis relit la même image six fois, un peu abîmée. La couleur se relit toujours pareil : on la croit, sauf si les traits lisent les mêmes nombres avec un autre rôle et expliquent davantage du tableau (`autreRole` : elle prenait les fautes pour le score). Sinon, la lecture qui tient le mieux l'emporte. Quand les deux sont d'accord, elles ne se sont jamais trompées.
  - Trait par trait, chaque nombre a une `grille` : la place exacte de ses cases, et ce que vaut chacun de leurs traits, éteint et allumé. Elle apprend pendant le match (`retient` dans `src/salles.js`), et un cadre encore éteint reçoit la sienne quand il s'allume (`fouille`). `grille.dit` : elle est posée sur ce que l'utilisateur a tapé, aucune recherche ne la remplace. `conf` à 1 : tout est sûr. En dessous, un trait n'a encore jamais été vu éteint ou allumé : `src/suivi.js` demande plus de lectures.
  - Un cadre posé à la main reste où il a été mis, sauf s'il coupe un chiffre : il s'agrandit. Quand une salle se rouvre, un cadre va aussi jusqu'au bout du nombre qu'on y lit (`jusquAuBout`) : réglé à 0-0, il n'entourait que le « 4 » de « 14 ».
  - Ce que la couleur ne doit pas confondre (`findNumbers`, `nombre`) : des ronds l'un sous l'autre sont des voyants de temps morts, pas un « 1 » (`voyants`). Un chiffre seul au milieu du tableau, loin de ses voisins, est la période, pas la fin du score (`seule`) : « 12 », période 2, n'est pas « 122 ». Chaque chiffre ne compte que ses points à lui (`sien`), et un chiffre à cheval sur le bord de son cadre se relit en entier (`cut`).
  - Une recherche dure une à deux secondes. Elle se fait par petits morceaux (`doucement`) : le direct passe entre deux.
  - Une salle garde la photo de son réglage (`photos-salles` dans les données, `repere` dans la salle : `chargee` si elle vient d'un téléphone, `aveugle` si rien ne permet d'y reconnaître le tableau). `src/reperage.js` en retient ce qui ne change pas, les inscriptions et le cadre, suit le tableau d'une image à l'autre (`suit`) et le cherche partout s'il n'y est plus (`cherche`). `src/salles.js` décide : d'abord la salle du match, puis les autres. Tant que la place n'est pas sûre, rien n'est lu.
  - Un tableau sans inscriptions ressemble à tous les autres : il faut en plus la preuve par les nombres (`preuve` dans `src/ocr.js`). Chaque nombre trouvé sans rien savoir de la salle doit tomber dans son cadre et finir au même endroit. Les témoins sont la période et le chrono en minutes : ils finissent toujours à la même place. Un chrono en dixièmes se décale, il ne témoigne pas.
  - Le réglage apprend aussi `clarte` (la lumière des LED, pour suivre une image plus sombre ou plus claire) et `lignes` (le haut et le bas des chiffres ; un « 1 » n'en donne pas, il attend un autre chiffre).
  - Premier regard (`src/suivi.js`) : tant que rien n'a été lu, une valeur inattendue doit durer. Cinq secondes pour un score, quarante-cinq pour un chrono qui n'est peut-être qu'un morceau de l'heure (« 15 » au lieu de « 9:15 »). Ne pas étendre cette règle au match en cours : un tableau qui compte un temps mort (« 60 », « 59 ») bloquerait le chrono.
  - L'assistant (`autoDetect`) laisse vide la place d'un score caché. Les deux scores sont sur la même ligne, de la même taille, et jamais au milieu quand le chrono y est.
  - Une salle sans cadre de fautes les fait chercher pendant le match (`searchFouls` dans `src/server.js`). L'état porte alors `ocr.fautes`, et l'appli pose sa question. La réponse (`foulsZone`) ajoute les deux cadres à la salle, ou la marque `noFouls`.
- **Erreurs de lecture** (`src/lectures.js`) : une correction à la main garde l'image du tableau, s'il montrait autre chose. Le tableau seul, avec 3 % de marge ; cinq au plus. Souvent, l'utilisateur note un panier avant la table : elle a 45 secondes pour le faire (`RETARD`). Si le tableau finit par rejoindre la correction dans les cinq minutes (`SUITE`), l'image s'efface : ce n'était pas une erreur.
  - L'utilisateur envoie une seule image, `erreurs-de-lecture.jpg`, faite par `public/js/lectures.js`. Son code carré porte le réglage de la salle et la place de chaque tableau.
  - Pour refaire les lectures : `node outils/relire.js <image> <dossier>`. Il affiche ce qui a été lu, ce qui est relu avec le code d'aujourd'hui et ce qui était vrai, puis range chaque tableau avec son réglage dans le dossier. Corriger `src/ocr.js` ou `src/traits.js` jusqu'à ce que « relu » soit égal à « vrai », ou vide ; puis relancer tous les tests de lecture.
  - Une image réduite par une messagerie se relit encore à 1600 points de large.
- **Veille des caméras** (`src/veille.js`) : toutes les deux secondes, une petite image sans perte de chaque caméra, prise dans la file de `src/vue.js`. Deux fois exactement la même pendant plusieurs secondes : figée, parce que le grain d'un vrai capteur bouge toujours. On regarde la source et jamais la scène : l'habillage, lui, bouge. Une photo, un écran d'ordinateur ou un média ont le droit de ne pas bouger (`IMMOBILE`).
- **Score final avec une photo** (`src/carte.js`, `public/js/photo.js`) : le PC dessine le calque (score, logos, @, partenaire), l'écran pose la photo dessous et renvoie l'image finie. La photo elle-même ne quitte pas le téléphone.
- **Disque** : tout envoi de fichier passe par la même réserve (`RESERVE`, `AD_MAX` dans `src/server.js`).
- Les clips sont fabriqués par `ffmpeg` : OBS peut enregistrer sans son, les commandes doivent l'accepter.
- Une commande perdue pendant une coupure de Wi-Fi est renvoyée au retour, avec l'heure du toucher. L'appli n'annonce « enregistré » qu'après la réponse du PC.
- Sur le téléphone, un second toucher trop rapide est ignoré, sauf sur le score.
- OBS enregistre ce qui passe à l'antenne : la barre de score est donc dans la vidéo d'un replay. Le badge REPLAY doit rester opaque et au moins aussi large qu'elle.
- Actions rejouées à la mi-temps (`best` dans `src/playback.js`) : une seule source vidéo, dont le fichier change pendant que le balayage couvre l'image. Les micros à couper sont notés dans les réglages (`hushed`) avant d'être coupés, puis rouverts quoi qu'il arrive. Ne jamais couper un micro autrement.

## Règles de design à garder

- **Toutes les mesures viennent de la suite de Fibonacci** : 1, 2, 3, 5, 8, 13, 21, 34, 55, 89, 144, 233, 377, 610, 987, 1597. Textes, espaces, arrondis, hauteurs, traits et durées. `test/fibonacci.js` refuse une mesure hors de l'échelle ; un calcul entre deux pas (`calc(55px - 13px)`) est permis.
  - Textes : 13, 17, 21, 34, 55, 89, 144, 233. Le 17 (la moitié de 34) est la taille de lecture : 13 est trop petit, 21 trop grand pour une liste.
  - Arrondis : un bloc de 21 contient des boutons de 13 à 8 px du bord, les courbes restent parallèles.
  - Coupes en diagonale : elles reculent de 13, 21, 34 ou 55 pour 55, 89, 144 ou 233 de haut. C'est toujours le même angle, 13,3°.
  - Partages de l'écran : 38,2 % et 61,8 %. Une zone de toucher vise 44 points de haut, même si le bouton dessiné est plus petit (elle est agrandie par `::after`).
  - Les clips et la carte de fin sont dessinés par `src/formes.js` et `src/clips.js`, sur la même échelle et avec les mêmes couleurs que l'antenne (`teinte` est le même calcul que `paint` dans `overlay.html`).
- **De l'air, pas de cadres** (depuis la 3.4). `--m` est la marge de page (21, 13 sur un petit téléphone, 34 sur ordinateur), `--g` l'écart entre deux boutons voisins (8). 21 entre deux blocs (13 sur le direct), 55 entre deux sujets.
  - Un seul fond par groupe : pas de carte dans une carte, pas de trait entre deux lignes si un vide suffit, pas de pastille derrière une icône. « Modifier », « Voir » et « Afficher » sont du texte bleu.
  - Le direct tient sans défiler sur tous les téléphones. Quand quelque chose s'ajoute dessous (interview, scènes OBS, tableau lu, plaques « Fautes »), l'image rétrécit en gardant son format 16:9 : c'est `--hs` dans `app.html`. L'interview prend la place de la ligne du tableau lu ; OBS éteint, son message prend la place de l'image : le score et le chrono ne bougent pas. Le score (`.tabl > .board`) prend toute la place qui reste : jamais de vide dessous. `test/telephones.js` le vérifie sur les vrais formats d'iPhone, avec l'encoche (`VUES=<dossier>` garde les images) : à relancer dès qu'on touche à cet écran.
  - Les touches de points forment la même rangée partout : −1, puis les points du sport (`STEPS` dans `app.html`), +1 quand il n'y en a pas d'autre.
  - Sur ordinateur, rien ne se déplace sous la souris : « Retour au match » se pose à droite des onglets.
- **Lisible par tous** : 4,5 de contraste pour un texte, 3 à partir de 21 en gras. Les couleurs de la charte ne changent pas : c'est le texte qui grossit, ou un voile sombre qui se pose dessous. Un bouton sans texte porte un `aria-label`, l'écran s'agrandit avec deux doigts.
- Fond `#050C1A` et marine `#081226`, bleu `#2E7BFF`, jaune `#FFD43B`, blanc `#F4F7FF`, rouge `#FF3B4E`, vert `#2BD97C`. Polices Barlow Condensed et Barlow.
- Rouge : à l'antenne. Jaune : une étiquette. Bleu : une action. Orange : attention, avec le texte en `#1B1200`.
- Petit texte blanc sur du rouge : prendre `--rouge` (`#CB3143`), le rouge de la charte n'est pas assez contrasté en dessous de 21 en gras.
- `hidden` cache toujours : une règle le garantit en tête de `app.html`, même pour un bouton qui a son propre `display`.
- Logo : le rectangle « LIVE » ne touche jamais l'écriture blanche. Prendre les fichiers fournis.
- Couleurs des équipes : la liste proposée est dans `src/couleurs.js`, envoyée à l'appli et au Stream Deck (`palette` dans l'état). `test/couleurs.js` vérifie que le nom de l'équipe se lit sur chacune. La commande `teamColor` change la couleur partout ; `own` garde la couleur exacte du club.
- Barre à l'antenne : le score, le temps et la période, en cases diagonales aux couleurs des équipes. Seuls les sports qui comptent les fautes d'équipe ajoutent une plaque marine au pied des deux noms, dès la première faute de la période : la barre garde sa taille. Rien ne bouge quand le score change. Elle disparaît pendant une interview.
- Écrans du centre (avant-match, mi-temps, fin) : toujours la même disposition, le terrain visible et assombri derrière.
- Animations courtes, en diagonale, jamais avant une commande. Rien ne bouge si l'appareil demande moins d'animations.
- L'appli tutoie. Les chemins de menu s'écrivent « Paramètres, puis Sortie », sans flèches.
