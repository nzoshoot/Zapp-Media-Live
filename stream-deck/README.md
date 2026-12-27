# Boutons Stream Deck pour Zapp Media Live

Une extension pour le Stream Deck XL (32 touches). Elle dessine les touches aux couleurs de Zapp Media Live, suit le match en direct et envoie les commandes à l'appli. Rien à installer dans l'appli.

## Installer

1. Double-clique sur `a-installer/com.zappmedia.live.streamDeckPlugin`, sur le Mac ou le PC où le Stream Deck est branché. Il faut le logiciel Stream Deck 7.1 ou plus récent.
2. Si le Mac demande l'accès au réseau local, clique sur **Autoriser**.
3. Ouvre Zapp Media Live sur le PC du direct. Si le Stream Deck est branché sur un autre ordinateur, les deux doivent être sur le même Wi-Fi : le PC est trouvé tout seul.
4. La première fois, sur un autre ordinateur que le direct, un code s'affiche sur les touches. Touche **Autoriser** sur ton téléphone ou sur la page du PC : c'est à faire une seule fois.

Si les 32 touches ne s'affichent pas toutes seules, double-clique aussi sur `a-installer/Profil-32-touches.streamDeckProfile`.

## Compter les fautes d'équipe

Au basket et au futsal, la touche au logo de chaque équipe compte ses fautes : un appui en ajoute une, un appui long en enlève une. Le nombre passe en jaune à la limite et repart à 0 à chaque période. Il faut les boutons 1.5 et l'appli 3.7, qui arrivent tout seuls. Dans les autres sports, la touche montre simplement le logo.

## Mises à jour

Les boutons se mettent à jour tout seuls depuis la version 1.3 : il n'y a plus de fichier à double-cliquer. Ils regardent dans `maj/` à l'ouverture du logiciel Stream Deck, à l'ouverture de l'appli, puis toutes les trois heures. La nouvelle version s'installe quand rien n'est en cours, jamais pendant un direct, un enregistrement ou un chrono. Si elle a un défaut, la précédente revient toute seule.

La version en place est écrite sous les réglages de chaque touche, dans le logiciel Stream Deck.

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
| `src/lanceur.js` | tient la liaison avec le logiciel Stream Deck, fait tourner les boutons et les remplace par une version plus récente. Il ne change qu'avec le fichier à double-cliquer |
| `src/versions.js` | cherche, vérifie et range les versions reçues |
| `src/moteur.js` | les boutons : reçoit les appuis, envoie les images, dit quand il peut être remplacé |
| `src/appli.js`, `src/reseau.js` | trouvent Zapp Media Live, sur le même ordinateur ou sur le réseau, et gardent la liaison |
| `src/cles.js` | la clé qui fait reconnaître ces boutons, donnée seulement à un PC qui prouve la connaître |
| `src/pages.js` | ce que montre chaque touche, page par page |
| `src/touches.js`, `src/icones.js`, `src/lettres.js`, `src/logo.js` | le dessin des touches |
| `src/aide.html` | le panneau affiché sous une touche dans le logiciel |
| `construis.js` | fabrique l'extension, la liste des boutons et le profil de 32 touches |
| `publier.js` | met une version en ligne pour les Stream Deck déjà installés |
| `sauvegarder.js` | remet cette copie à jour : `node sauvegarder.js <dossier du dépôt>` |

## Publier une version

1. Augmente `version` dans `package.json` et `package-lock.json`, puis lance les essais.
2. Fabrique l'extension et le fichier à double-cliquer, comme ci-dessus.
3. Remplis `maj/`, remets la copie à jour, puis envoie le tout sur GitHub :

```bash
node construis.js
node publier.js <dossier du dépôt>
node sauvegarder.js <dossier du dépôt>
```

Un numéro déjà en ligne ne peut pas être publié avec un autre contenu. Si `src/lanceur.js`, `src/versions.js`, `src/aide.html`, les actions ou le profil changent, il faut refaire le fichier à double-cliquer. Si les nouveaux boutons ont besoin d'un nouveau lanceur, augmente aussi `lanceur` dans `package.json` : les anciens ne prendront pas cette version et le panneau dira qu'il faut le nouveau fichier.

## Essais

Les essais lancent la vraie appli avec un faux OBS et un faux Stream Deck, puis vérifient chaque appui. Il faut avoir fait `npm ci` dans `../projet`, et avoir Playwright pour les photos.

```bash
node essais/vrai-a.js
```

Les autres : `vrai-b1`, `vrai-b2`, `vrai-c1` à `vrai-c4`, `vrai-d` (couleurs des équipes), `vrai-e` (fautes d'équipe), `vrai-f` (fautes lues sur le tableau), `vrai-maj` et `vrai-maj-direct` (mises à jour), `panneau`, `textes-difficiles`. `vrai-mac.js` et `vrai-acces.js` simulent un Mac, le PC du direct et un curieux sur le même Wi-Fi (Linux seulement) : `petit-reseau.sh` monte ce petit réseau, le début de chaque fichier donne la commande. `windows.js` refait n'importe lequel de ces essais avec le vrai Node pour Windows, sous Wine : à passer avant chaque version, comme `vrai-mac`.
