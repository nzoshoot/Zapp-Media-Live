# Reprendre le projet Zapp Media Live

Ce dossier est la copie de secours du projet : le code, les tests et les outils. Il suffit pour repartir de zéro sur un autre ordinateur. Le mode d'emploi de l'appli est dans `README.md`.

## Ce qui n'est pas dans cette copie

L'espace en ligne est public, donc trois choses restent en dehors :

- la vraie photo de tableau de marque. Les tests se servent d'un tableau dessiné à la place, `test/tableau-dessine.jpg`. Si la vraie photo est remise dans `test/tableau-basket.jpg`, ils l'utilisent toute seule ;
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

- `npm test` lance toute la série, plusieurs tests à la fois, en 3 minutes environ. Chaque test a ses propres ports : un nouveau test doit en prendre d'autres.
- Un seul test : `node test/photo.js`, par exemple.
- `test:ui` est le parcours complet de l'appli. Il dure 3 à 4 minutes.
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
- Les clips sont fabriqués par `ffmpeg` : OBS peut enregistrer sans son, les commandes doivent l'accepter.
- Une commande perdue pendant une coupure de Wi-Fi est renvoyée au retour, avec l'heure du toucher. L'appli n'annonce « enregistré » qu'après la réponse du PC.
- Sur le téléphone, un second toucher trop rapide est ignoré, sauf sur le score.
- OBS enregistre ce qui passe à l'antenne : la barre de score est donc dans la vidéo d'un replay. Le badge REPLAY doit rester opaque et au moins aussi large qu'elle.
- Actions rejouées à la mi-temps (`best` dans `src/playback.js`) : une seule source vidéo, dont le fichier change pendant que le balayage couvre l'image. Les micros à couper sont notés dans les réglages (`hushed`) avant d'être coupés, puis rouverts quoi qu'il arrive. Ne jamais couper un micro autrement.

## Règles de design à garder

- Fond `#050C1A` et marine `#081226`, bleu `#2E7BFF`, jaune `#FFD43B`, blanc `#F4F7FF`, rouge `#FF3B4E`, vert `#2BD97C`. Polices Barlow Condensed et Barlow.
- Rouge : à l'antenne. Jaune : une étiquette. Bleu : une action.
- Logo : le rectangle « LIVE » ne touche jamais l'écriture blanche. Prendre les fichiers fournis.
- Barre à l'antenne : seulement le score, le temps et la période, en cases diagonales aux couleurs des équipes. Rien ne bouge quand le score change. Elle disparaît pendant une interview.
- Écrans du centre (avant-match, mi-temps, fin) : toujours la même disposition, le terrain visible et assombri derrière.
- Animations courtes, en diagonale, jamais avant une commande. Rien ne bouge si l'appareil demande moins d'animations.
- L'appli tutoie. Les chemins de menu s'écrivent « Paramètres, puis Sortie », sans flèches.
