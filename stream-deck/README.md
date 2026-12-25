# Boutons Stream Deck pour Zapp Media Live

Une extension pour le Stream Deck XL (32 touches). Elle dessine les touches aux couleurs de Zapp Media Live, suit le match en direct et envoie les commandes à l'appli. Rien à installer dans l'appli.

## Installer

1. Double-clique sur `a-installer/com.zappmedia.live.streamDeckPlugin`, sur le Mac ou le PC où le Stream Deck est branché. Il faut le logiciel Stream Deck 7.1 ou plus récent.
2. Si le Mac demande l'accès au réseau local, clique sur **Autoriser**.
3. Ouvre Zapp Media Live sur le PC du direct. Si le Stream Deck est branché sur un autre ordinateur, les deux doivent être sur le même Wi-Fi : le PC est trouvé tout seul.

Si les 32 touches ne s'affichent pas toutes seules, double-clique aussi sur `a-installer/Profil-32-touches.streamDeckProfile`.

## Reprendre le code

Il faut Node.js 22 ou plus récent.

```bash
npm ci
node construis.js
```

L'extension est fabriquée dans `dist/com.zappmedia.live.sdPlugin`. L'outil d'Elgato la vérifie puis en fait le fichier à double-cliquer :

```bash
npx @elgato/cli validate dist/com.zappmedia.live.sdPlugin
npx @elgato/cli pack -f -o livraison dist/com.zappmedia.live.sdPlugin
```

| Fichier | Rôle |
|---|---|
| `src/plugin.js` | reçoit les appuis et envoie les images au logiciel Stream Deck |
| `src/appli.js`, `src/reseau.js` | trouvent Zapp Media Live, sur le même ordinateur ou sur le réseau, et gardent la liaison |
| `src/pages.js` | ce que montre chaque touche, page par page |
| `src/touches.js`, `src/icones.js`, `src/lettres.js`, `src/logo.js` | le dessin des touches |
| `src/aide.html` | le panneau affiché sous une touche dans le logiciel |
| `construis.js` | fabrique l'extension, la liste des boutons et le profil de 32 touches |
| `sauvegarder.js` | remet cette copie à jour : `node sauvegarder.js <dossier du dépôt>` |

## Essais

Les essais lancent la vraie appli avec un faux OBS et un faux Stream Deck, puis vérifient chaque appui. Il faut avoir fait `npm ci` dans `../projet`, et avoir Playwright pour les photos.

```bash
node essais/vrai-a.js
```

Les autres : `vrai-b1`, `vrai-b2`, `vrai-c1` à `vrai-c4`, `vrai-d` (couleurs des équipes), `panneau`, `textes-difficiles`. `vrai-mac.js` simule un Mac et un PC sur deux réseaux reliés (Linux seulement, voir le début du fichier).
