# Zapp Media Live — le direct sport de Zapp Media dans OBS

Zapp Media Live lit le tableau officiel du gymnase ou du stade à partir d'une caméra branchée dans OBS. Il transforme les chiffres en un tableau des scores propre, style TV, incrusté dans ton direct. Depuis ton iPhone, tu changes de scène, tu corriges le score, tu gères le chrono et tu lances les sponsors.

Tout fonctionne en local : PC, OBS et iPhone sur le même Wi-Fi. Aucune connexion internet n'est nécessaire dans la salle.

---

## 1. Installation (une seule fois)

1. Copie le dossier `ZappMediaLive` sur ton PC Windows 11, par exemple dans `Documents\ZappMediaLive`. (Tu avais l’ancienne version TABLO ? Recopie son dossier `donnees` à côté du nouvel exe : équipes, salles et réglages sont repris, et tes scènes OBS sont renommées toutes seules.)
2. Double-clique sur **`ZappMediaLive.exe`**.
   - **Windows SmartScreen** (« Windows a protégé votre ordinateur ») : clique **Informations complémentaires**, puis **Exécuter quand même**. Ça arrive parce que le logiciel n'est pas signé par un éditeur connu.
   - **Pare-feu Windows** : coche **Réseaux privés** et clique **Autoriser**. Sans ça, l'iPhone ne pourra pas se connecter.
3. Une fenêtre noire s'ouvre (le serveur Zapp Media Live), puis la page **Zapp Media Live — Poste PC** dans ton navigateur.
   - Laisse la fenêtre noire ouverte pendant tout le direct.
   - Tes réglages, équipes, sponsors et salles sont enregistrés dans le dossier `donnees`, à côté de l'exe. Sauvegarde ce dossier de temps en temps.

### OBS : rien à taper

Ouvre OBS sur le même PC. Zapp Media Live lit tout seul les réglages WebSocket d'OBS et s'y connecte en quelques secondes, sans mot de passe à recopier.

- Si la page PC dit « Active le serveur WebSocket » : dans OBS, **Outils → Paramètres du serveur WebSocket** → coche **Activer le serveur WebSocket**. Zapp Media Live se connecte dans les 4 secondes qui suivent.
- Ensuite, clique **Installer dans OBS** sur la page PC : Zapp Media Live ajoute l'habillage (score + chrono) dans **toutes tes scènes**, au premier plan, à la bonne taille. Un deuxième clic ne crée pas de doublon.
- OBS sur un autre PC ? Réglages de l'iPhone → **Avancé** → désactive « Connexion OBS automatique » et saisis l'adresse et le mot de passe.

La page PC est une **liste de contrôle** : chaque étape passe au vert toute seule (OBS, habillage, iPhone, replays). Quand les 4 barres du haut sont vertes, tu es prêt.

### Installer l'appli sur l'iPhone

1. Scanne le QR code de la page PC avec l'appareil photo de l'iPhone.
2. Ouvre la page dans **Safari**. Si l'iPhone l'ouvre dans Google ou Chrome, tape plutôt l'adresse écrite sous le QR code directement dans Safari.
   Touche **Partager**, puis **Sur l'écran d'accueil**.
   - Le QR code ne mène nulle part ? Sous le code, la page PC propose les autres adresses du PC : touche-en une, puis rescanne.
3. Ouvre Zapp Media Live depuis l'écran d'accueil : elle s'affiche en plein écran, comme une appli. Au premier lancement, 3 écrans te présentent l'appli, puis Nouveau match.

> Si l'adresse IP du PC change (autre Wi-Fi, partage de connexion), rescanne le QR code et refais « Sur l'écran d'accueil ». Astuce : dans ta box, réserve une adresse IP fixe pour ton PC.

### Ajouter un téléphone, un ordinateur ou un Stream Deck

Ton direct n'obéit qu'aux appareils que tu as acceptés. Les autres personnes du même Wi-Fi ne voient qu'une page d'attente.

- **Avec le QR code** : scanne celui de la page du PC, l'appareil entre tout de suite. Le même code s'affiche aussi sur ton téléphone : **Réglages → Appareils → Ajouter un téléphone**.
- **Sans le scanner** : l'appareil affiche un code à 4 chiffres. Le même code apparaît sur la page du PC et sur ton téléphone : touche **Autoriser**.
- **Stream Deck sur un autre ordinateur** : pareil, le code s'affiche sur ses touches. Sur le PC du direct, il n'y a rien à faire.
- L'accord est demandé une seule fois par appareil. **Réglages → Appareils** montre la liste, et **Retirer** en enlève un.
- Chrono en marche, aucune demande ne passe devant tes boutons : une pastille t'attend sur les réglages.

> Sur un Wi-Fi ouvert à tous (hôtel, salle), ce que le téléphone et le PC se disent n'est pas chiffré. Préfère le partage de connexion de ton iPhone, ou l'adresse sécurisée : **Réglages → Partage en 1 geste**.

### Activer les replays dans OBS (une fois)

Dans OBS : **Paramètres → Sortie → Tampon de relecture**.

1. Coche **Activer le tampon de relecture**.
2. Mets la **durée maximale à 30 s**.
3. Valide.

Zapp Media Live démarre tout seul le tampon et crée dans OBS les scènes **ZAPP LIVE · Replay** et **ZAPP LIVE · Pub**. N'y touche pas : elles sont gérées automatiquement et n'apparaissent pas dans les boutons de l'iPhone.

> Le tampon enregistre ce qui passe à l'antenne. Le replay montre donc l'action telle que le public l'a vue.
>
> OBS laisse aussi un fichier de 30 s dans ton dossier d'enregistrement pour chaque replay, clip et moment fort. Garde ceux qui t'intéressent pour tes montages, efface les autres de temps en temps, mais jamais pendant un match : la mi-temps s'en sert pour rejouer tes actions.

---

## 2. Régler une salle (3 gestes, une seule fois par salle)

Chaque salle a son tableau. Règle chacune une fois : les fois suivantes, l'appli la reconnaît toute seule.

Sur la page PC, clique **Régler une salle**.

1. **Photo** : choisis la caméra OBS qui filme le tableau. Pas encore sur place ? Charge une photo du tableau.
2. **4 coins** : clique les 4 coins du tableau, dans n'importe quel ordre. Zapp Media Live le redresse, même filmé de biais.
3. **Nombres** : l'appli trouve toute seule les scores, le chrono, le quart-temps et les fautes. Chacun a son **cadre** sur le tableau et sa **case** à côté, avec ce qu'elle y lit. Vérifie, donne un nom à la salle, **Enregistrer la salle**. C'est actif tout de suite pour le direct.

**Elle s'est trompée ? Place les cadres toi-même :**

- **Déplacer** un cadre : fais-le glisser.
- **Agrandir ou réduire** un cadre : clique dessus, puis tire un de ses coins.
- **Enlever** un cadre posé sur autre chose qu'un nombre : ✕ dans sa case.
- **Placer** un nombre qui manque : clique sa case, puis touche le nombre sur l'image, ou trace un cadre autour.
- **Un nombre est mal lu** : tape dans sa case celui que tu vois. L'appli apprend comme ça les chiffres de ce tableau.
- **« c'est ça ? »** s'affiche dans une case : l'appli a lu un nombre sans en être sûre. C'est le bon ? Touche « c'est ça ? », ou appuie sur Entrée. Sinon, tape celui que tu vois.

Les fautes sont éteintes ? Laisse leurs cases vides, ou place leurs cadres quand même : elles seront lues dès qu'elles s'allument.

**Corriger une salle déjà réglée** : à la première étape, choisis-la dans « Corriger une salle… ». Tu arrives directement sur ses cadres, sans refaire les coins.

**Une autre salle** enchaîne avec la suivante. Pour refaire une salle, redonne-lui le même nom : elle est remplacée.

**Un vieux tableau, aux chiffres pâles** ? L'appli le lit trait par trait, même si les chiffres éteints se voient, ou si une corde passe devant. Rapproche ou zoome la caméra : plus il est grand dans l'image, plus elle est sûre d'elle.

**Préparer une salle chez toi, avec une photo de ton téléphone** :

- Tout le tableau dans l'image, ses 4 coins compris.
- Allumé, et personne devant.
- « Prête pour le jour du match » s'affiche : sur place, tu n'as plus rien à régler.

**Le jour du match, l'appli se débrouille** :

- **Elle reconnaît la salle** et te l'annonce : « Salle reconnue : Gymnase Jean Moulin ».
- **La caméra a bougé**, ou n'est pas posée comme la dernière fois ? Elle retrouve le tableau.
- **Quelqu'un passe devant** ? « Je ne vois pas le tableau » s'affiche en orange. Note le score à la main. Le chrono continue tout seul : arrête-le si la table l'arrête. La lecture reprend dès que le tableau revient.
- **Au moindre doute, elle ne lit rien** plutôt que de se tromper. Ouverte en plein match, elle regarde le tableau quelques secondes avant de prendre le score.

**Les fautes d'équipe** (basket et futsal) sont souvent éteintes sur le tableau avant le match. Tu n'as rien à faire : l'appli les cherche pendant le jeu, puis te pose une seule question par salle, même si la salle était déjà réglée : « Fautes au tableau : 1 et 4, c'est bien ça ? »
- **Oui** : elle les suit toute seule, à chaque match dans cette salle.
- **Non** : tu les comptes à la main. Pour changer d'avis : appui long sur la plaque **Fautes**, puis **Lire sur le tableau**.

**Mode expert** (en bas de la première étape) : couleur des LED, sensibilité, fusion des points, et **Apprentissage** pour les tableaux qui ne sont pas à segments (écran vidéo, police spéciale).

**Un score mal lu ? Corrige-le, l'appli garde l'image** du tableau à cet instant, avec ce qu'elle a lu et ce que tu as mis.
- Rien ne s'affiche pendant le match. Après **FIN DU MATCH**, touche **erreurs de lecture** ; plus tard, **Réglages → Lecture auto du tableau**.
- **Envoyer** réunit tout en une seule image. Mets-la dans ta conversation avec Claude : la lecture sera corrigée sur ton vrai tableau. Le petit carré noir et blanc contient le réglage de la salle, ne le coupe pas.
- Seul le tableau est gardé : l'image s'arrête à ses bords. Cinq au plus, les dernières. Rien ne part tout seul, et **Tout effacer** vide la liste.
- La table était simplement en retard, et le tableau affiche ensuite ton score ? L'image s'efface toute seule : ce n'était pas une erreur.

**Conditions pour une lecture fiable :**
- Caméra du tableau **sur trépied**. Un coup dedans n'est pas grave, mais rien n'est lu pendant que l'appli cherche le tableau.
- Tableau assez grand dans l'image : idéalement au moins 1/3 de la largeur.
- Mise au point et exposition fixes, sans exposition auto qui « pompe ».

**« Vérifie ses 4 coins sur le PC »** s'affiche ? La salle a été réglée avec une ancienne version et la caméra a bougé depuis, ou sa photo était trop difficile. Refais ses 3 gestes sur place, avec le même nom.

---

## 3. Pendant le direct (sur l'iPhone)

L'appli suit les trois moments de ta soirée.

**Avant** : l'écran **Nouveau match** (sport, équipes, salle) montre aussi ce qui est prêt et ce qui manque : OBS, caméras, replays, son. Touche une ligne pour voir comment la régler.

**La couleur de chaque équipe** : touche **Couleur**, en bas de sa carte.

- Quinze couleurs, **Club** pour revenir à la couleur exacte du club, ou **Autre couleur** pour n'importe quelle teinte.
- Tout change en même temps : l'antenne, tes téléphones, l'ordinateur et le Stream Deck. Même pendant le match.
- L'équipe garde sa couleur pour ses prochains matchs.
- Deux couleurs trop proches ? L'appli te prévient, parce qu'on confondrait les équipes à l'antenne.

**Pendant** : tout tient sur un seul écran, du haut vers le bas :

1. **La vraie image de ton direct**, prise dans OBS et rafraîchie environ chaque seconde (c'est un aperçu, pas une vidéo fluide). En haut à gauche, **DIRECT** et sa durée en rouge, ou **PAS EN DIRECT** si OBS ne diffuse et n'enregistre rien.
2. **Tes 3 caméras en images** : touche une vignette, elle passe à l'antenne (contour rouge). **CAM 1** : plan large. **CAM 2** : équipe à domicile. **CAM 3** : équipe extérieure. Les noms et les couleurs suivent les équipes du match. Le bouton **…** ouvre tes autres scènes OBS.
3. **Le score** aux couleurs des équipes, puis **le chrono**. Au basket et au futsal, la plaque **Fautes** est sous le nom de chaque équipe.
4. **REPLAY**, **RALENTI** et **CLIP**, côte à côte, sous ton pouce. **CLIP** garde la dernière action sans la repasser à l'antenne.
5. **La barre du bas** : Direct, Interview, Pub, Écran, Clips. Une plaque bleue montre la page ouverte.

**Après** : touche **Fin du match** (ou **Écran → FIN DU MATCH**). Le résumé, la carte score final, les clips, le bilan des partenaires et le match suivant sont réunis au même endroit.

Les réglages sont derrière la roue dentée, en haut à droite.

### Piloter depuis l'ordinateur

C'est la même appli, avec les mêmes boutons, rangée pour un grand écran.

- Sur la page du PC, clique **Piloter depuis cet ordinateur** (ou ouvre `http://localhost:8787`). Depuis un autre ordinateur du même réseau, tape l'adresse écrite sous le QR code.
- À gauche les pages, au centre l'image et les 3 caméras, à droite le score, le chrono, **REPLAY**, **RALENTI** et **CLIP**, toujours visibles.
- Sous le chrono (ou sous les caméras, si ta fenêtre est haute), le panneau à onglets lance tout en un clic, sans cacher l'image : **Pubs** (bandeau ou spot), **Écrans** (temps mort, mi-temps…), **Interviews** (noms préparés), **Clips** (les derniers). Si le chrono tourne, un spot ou un écran demande un second clic, pour ne pas couper le jeu par accident.
- En direct, l'état de la connexion s'affiche en haut. Clique dessus pour le détail.
- Fenêtre très basse (moins de 620 points) : le panneau disparaît, **Pub** et **Écran** reviennent dans le menu de gauche.
- Le téléphone et l'ordinateur marchent en même temps : ce que fait l'un se voit sur l'autre.
- L'affichage ordinateur apparaît dès que la fenêtre fait 1000 points de large. Plus étroite, elle reprend l'affichage du téléphone.

| Touche | Action |
|---|---|
| Espace | Lancer ou arrêter le chrono |
| 1 · 2 · 3 | Caméra à l'antenne |
| R · S | Replay · Ralenti |
| C | Clip de la dernière action |
| A · Z · E | Domicile : +1, puis les autres points du sport (+2, +3 au basket) |
| I · O · P | Extérieur : pareil |
| Q · K | Faute d'équipe : domicile, extérieur (basket, futsal) |
| Maj + A, I, Q ou K | Retirer un point, une faute |
| Ctrl + Z | Annuler |
| Échap | Fermer une fenêtre, arrêter un replay, les actions de la mi-temps ou une pub |

Les touches sont en pause quand tu écris dans un champ ou qu'une fenêtre est ouverte. Pour les couper : **Raccourcis clavier**, en haut à droite. Elles ne marchent que si la fenêtre de l'appli est au premier plan : quand tu cliques dans OBS, elles s'arrêtent.

### Lancer, surveiller et arrêter le direct

- Touche **PAS EN DIRECT** (en haut à gauche), puis **Lancer le direct**. Il part vers la plateforme réglée dans OBS (Paramètres → Stream), avec, si tu veux, un enregistrement sur le PC. **Enregistrer sans diffuser** sert aux répétitions et aux captations.
- Sur YouTube, un direct programmé peut attendre ton « Passer en direct » dans YouTube Studio si le démarrage automatique n'est pas coché : vérifie une fois.
- Pour arrêter : touche **DIRECT**, puis **maintiens** le bouton. Un simple toucher n'arrête rien.
- **La jauge** sur l'image montre le son que le public entend.
- **Place sur le PC** : s'il en reste trop peu pour enregistrer le match, la fenêtre du direct le dit avant que tu lances.
- **Alertes** en haut de l'écran : caméra figée ou noire, connexion faible ou coupée, direct arrêté, aucun son, son saturé, PC à la peine, disque presque plein. L'iPhone ne vibre pas (Safari ne le permet pas) : garde l'appli à l'écran.

**Régler tes 3 caméras (une fois, OBS ouvert)**
- Touche un bouton **CAM** vide, choisis la caméra dans la liste, **Enregistrer**. Le nom se remplit tout seul ; tu peux en taper un autre.
- La liste propose les caméras branchées au PC, celles déjà présentes dans OBS et tes scènes OBS. L'appli crée la scène « Caméra 1, 2 ou 3 » dans OBS, habillage compris. Elle ne modifie jamais tes scènes à toi.
- Sans OBS ouvert, les 3 boutons restent visibles mais grisés : ouvre OBS et ils s'activent.
- Pour changer plus tard : **appui long** sur le bouton, ou **Réglages → Mes 3 caméras**.
- Les équipes changent de côté à la mi-temps ? **Réglages → Mes 3 caméras → Inverser CAM 2 et CAM 3**.

**Une caméra lâche ? Tu le sais tout de suite**
- L'appli surveille tes 3 caméras et celle du tableau, **même hors antenne**. Pendant le direct, une alerte te dit laquelle et quoi faire : « CAM 2 est figée ».
- **Figée** : le plus souvent un câble débranché ou un boîtier USB qui a lâché. **Noire** : une batterie vide, un cache ou une caméra éteinte.
- Son bouton passe en gris avec le mot en orange : tu ne la mets pas à l'antenne par erreur. Elle revient ? L'appli te le dit aussi.
- La caméra du tableau est figée ? L'appli arrête de lire le score, plutôt que de garder un vieux nombre. Note-le à la main.
- Une photo, un écran d'ordinateur ou un logo ne déclenchent rien : ils ont le droit de ne pas bouger.

**Nouveau quart-temps, nouvelle mi-temps, nouvelle période, nouveau set**
- À la fin du temps, chrono arrêté, un bouton **Passer à : 3e quart-temps** apparaît sous le chrono, avec le bon mot selon le sport. À tout autre moment, touche la **pastille de période** à côté du chrono. Il passe à la période suivante, prépare le chrono (à l'arrêt) et l'annonce 6 secondes sur le direct.
- Chrono qui descend (basket, handball…) : il repart plein. Football : il repart de 45:00. Volley : les points repartent à 0. Les prolongations sont gérées.
- Touché par erreur : **Annuler**.

**Les gestes du score**
- **Toucher le score** = +1.
- **Touche −1**, sous le score de chaque équipe : enlève un point. Glisser le score vers le bas fait la même chose.
- À côté : **+2 / +3** au basket, **+2 / +3 / +5** au rugby, **+1** dans les autres sports.
- **Appui long** sur le score = corriger (valeur exacte).
- Après chaque action, **Annuler** reste 5 secondes. Il ne remet que cette action : équipes, bandeau et interview ne bougent pas.
- **Double toucher** : sur le score, chaque toucher compte. Ailleurs (REPLAY, période, chrono, fenêtres), le second toucher est ignoré s'il suit de moins d'une demi-seconde. L'astuce sous le score disparaît une fois les gestes appris.

**Les fautes d'équipe** (basket et futsal)
- **Toucher la plaque Fautes** = une de plus. **Glisser vers le bas** = une de moins. **Appui long** = corriger.
- **Elles repartent à 0 toutes seules** à chaque quart-temps ou mi-temps. En prolongation, celles de la dernière période continuent.
- **La plaque passe en jaune à la limite** : 4 au basket, 5 au futsal. À partir de là, chaque faute en défense donne deux lancers francs au basket, et chaque faute un coup franc sans mur au futsal. C'est la règle du basket à cinq et du futsal adulte : certaines catégories de jeunes ont une autre limite.
- **Sur le direct**, elles s'affichent sous le nom des équipes dès la première faute, et disparaissent au changement de période. Pour ne pas les montrer : appui long sur la plaque, puis **Montrer sur le direct**.
- **Le tableau les compte pour toi** si la salle est réglée (partie 2). Ta correction à la main reste jusqu'au prochain changement du tableau.
- Dans les autres sports, rien ne s'affiche.

**REPLAY et RALENTI : un bouton chacun**
- **REPLAY** : l'action en vitesse normale.
- **RALENTI** : l'action au ralenti. Un simple toucher suffit, plus d'appui long.
- Pendant la lecture, l'image s'entoure de rouge et les deux boutons deviennent un seul **STOP**, avec un **compte à rebours** qui indique dans combien de secondes Zapp Media Live revient au direct tout seul. Touche-le pour revenir tout de suite.
- Si tu changes de caméra toi-même pendant un replay, Zapp Media Live s'efface et garde ton choix.
- **RALENTI juste après un REPLAY** : il repasse la même action. Quelques secondes plus tard, il prend la nouvelle.
- Les durées s'adaptent au sport :

| Sport | Replay | Ralenti | Vitesse |
|---|---|---|---|
| Basket, futsal, handball | 8 s | 4 s | 50 % |
| Football | 12 s | 5 s | 50 % |
| Rugby | 15 s | 5 s | 50 % |
| Volley | 10 s | 4 s | 50 % |
| Hockey / roller | 8 s | 4 s | 50 % |
| Water-polo, hockey sur gazon | 10 s | 4 s | 50 % |

  Tu peux les retoucher dans **Réglages → Replays et clips** : chaque sport garde tes propres durées, et « Revenir aux durées conseillées » annule tes retouches.

  **Page de transition REPLAY** : elle reste 3 secondes à l'écran avant l'action. Tu peux la régler de 1 à 4 secondes au même endroit.

**PUB : tes partenaires**
- **Bandeau 10 s** : touche un logo, il passe en bas de l'image **sans couper le jeu**.
- **Spots plein écran** (PUB 1, PUB 2…) : une vidéo est jouée en entier, une image reste le temps choisi, puis Zapp Media Live revient au direct. Si le chrono tourne, l'appli te conseille d'attendre un arrêt de jeu.

**ÉCRAN : avant-match, mi-temps, fin de match**
- **AVANT-MATCH** : note l'**heure du match** et le **gymnase ou terrain**, puis **Afficher sur le live**. Ils prennent la place du score, entre les deux équipes. Dans la dernière heure, un compte à rebours s'ajoute sous l'heure.
  - **Garder pour plus tard** prépare l'écran sans l'afficher.
  - Une erreur, un match décalé ? Pendant que l'écran est à l'antenne, touche **Modifier** sur la ligne « Heure et lieu », sous les caméras : le live se corrige aussitôt.
  - Le lieu est retenu pour l'équipe à domicile. À son prochain match, il est déjà rempli.
- **MI-TEMPS, TEMPS MORT, FIN DU MATCH**… ou ton propre texte : score, équipes et partenaire principal au centre, **le terrain reste visible derrière, un peu assombri**, avec un contour bleu autour de l'image pour te rappeler que c'est à l'antenne. Touche **Retour** pour revenir au match.
- **Masquer le score** : image seule (cérémonies, hommages).
- Après **FIN DU MATCH**, l'appli te propose la **carte « score final »** pour ta story (voir section 4).

**MI-TEMPS : tes actions repassent à l'antenne**
- Affiche **Écran → MI-TEMPS** : une ligne apparaît sous les caméras, avec le temps avant la reprise et le bouton **Rejouer** suivi du nombre d'actions.
- **Rejouer** repasse en plein écran tout ce que tu as gardé pendant le match, dans l'ordre : **REPLAY**, **RALENTI**, **Clip**, et les moments forts que tu as choisi de garder. À la fin, l'écran MI-TEMPS revient tout seul.
- **Suivante** passe à l'action d'après, **STOP** arrête tout. Changer de caméra ou relancer le chrono arrête aussi la série.
- En bas de l'image, le public voit le score, le temps avant la reprise et ton **partenaire principal**, du début à la fin.
- **Le son** : on entend celui de chaque action. Tes micros se coupent pendant la série, pour que la musique de la salle ne passe pas dans le direct, puis ils reviennent tout seuls. Un micro que tu avais coupé reste coupé. Tu veux commenter tes actions ? Rouvre ton micro dans OBS : l'appli n'y touche plus.
- **Le temps avant la reprise** démarre avec l'écran MI-TEMPS. Touche-le pour le corriger ou le masquer. Pour tomber juste, touche 8 quand le tableau affiche 8:00. Si tu le choisis dans les 2 premières minutes, il est retenu pour ce sport.
- Durées de départ : 10 minutes au basket, au handball, au rugby et au hockey sur gazon ; 15 minutes au football, au futsal et au hockey ; 3 minutes au volley et au water-polo.
- Le bouton **Rejouer** est aussi là sur **PAUSE**, **PROLONGATION**, **FIN DU MATCH** et avec ton propre texte.

**INTERVIEW**
- Écris le **nom**, et si tu veux la fonction ou le club, puis **Afficher sur le direct** : le nom apparaît en bas à gauche avec le mot **INTERVIEW**. Il reste jusqu'à ce que tu touches **Retirer** (aussi disponible sur l'écran Direct).
- **La barre du score et du temps se cache toute seule** pendant l'interview, avec les logos partenaires qui y sont accrochés, et revient dès que tu touches **Retirer**. Le score et le chrono continuent de tourner. Pour montrer un partenaire pendant l'interview, lance son **bandeau** : il passe au-dessus du nom.
- **Préparer pour plus tard** : saisis tes invités avant le match, ils s'affichent ensuite en un geste. Vérifie l'orthographe avec la personne.
- Les 3 caméras sont aussi sur cette page. Pendant un replay ou une pub, le nom se cache et revient tout seul.

**Le reste**
- **Pastille d'alerte en haut** (OBS ?, À régler, Son coupé) : elle n'apparaît que s'il y a un souci. Touche-la pour voir ce qui cloche et le réparer.
- **🔒 Verrou** : bloque l'écran contre les fausses manipulations. Maintiens le cadenas pour déverrouiller.
- L'écran de l'iPhone **ne se met pas en veille** pendant que l'appli est ouverte (sauf iPhone en iOS antérieur à 18.4, en mode appli d'écran d'accueil).
- **Nouveau match** : bouton **+ Nouveau** en haut de l'écran (un simple **+** pendant le match, pour ne pas le toucher par erreur). Les scores et les fautes repartent à zéro, tes clips sont gardés, et **Annuler** reste proposé quelques secondes.
- **Lecture auto du tableau** : la ligne du tableau lu n'apparaît que si elle est réglée. Un nombre passe à l'antenne après au moins 3 lectures identiques. S'il surprend (score qui recule, chiffre à moitié caché), l'appli attend d'être sûre. Avec l'écran FIN DU MATCH, le score final reste affiché même si la table remet le tableau à zéro. La caméra est bousculée ? L'appli retrouve le tableau toute seule. **Pause** pour noter à la main : tes corrections sont gardées.
- **Chrono** : lu sur le tableau officiel ou à la main. Touche-le pour le régler : `1234` ou `12,34` valent 12:34, pas besoin des deux-points. Il passe au jaune dans la dernière minute, au rouge dans les 10 dernières secondes.
- **Animations** : elles montrent ce qui vient de se passer (le point qui tombe, la caméra qui part à l'antenne, le clip qui se fabrique) et ne retardent jamais une commande. Tu n'en vois aucune ? Sur l'iPhone : **Réglages → Accessibilité → Mouvement**, « Réduire les animations » doit être désactivé.

## 4. Clips verticaux pour tes réseaux (automatique)

Chaque **REPLAY** et **RALENTI** devient tout seul une vidéo **verticale 9:16**, prête pour TikTok, Reels et Shorts :
- l'action au centre, sur un fond flouté ;
- en haut : REPLAY / RALENTI, le score du moment en grand, le sport, la période et le chrono ;
- en bas : **ton @** ;
- le son suit, ralenti lui aussi pour les ralentis.

Tu n'as rien à faire pendant le match. Le clip se fabrique en quelques secondes, en priorité basse, pour ne pas ralentir ton direct.

- **Le rendu** : en haut, le **score en très grand**, une moitié par équipe, à ses couleurs et avec son logo ; au milieu, l'action en entier (rien n'est coupé sur les côtés) ; en bas, **ton @** et « Tous les matchs en direct ». Tout est placé hors des zones cachées par les boutons de TikTok et Instagram.
- **Carte « score final »** : une image verticale (une ligne par équipe avec logo, nom entier et score, la case du vainqueur en jaune, la date, ton @, ton partenaire principal) pour ta story. Proposée après FIN DU MATCH, ou bouton **Score final** dans l'onglet Clips. Pour l'enregistrer : appui long sur l'image → Ajouter à Photos.
- **Score final avec ta photo** : ta plus belle photo du match derrière le score, avec les logos, ton @ et ton partenaire principal. Après FIN DU MATCH, touche **Score final avec ta photo**, ou **Score final** dans l'onglet Clips. Pour un match plus ancien, ouvre sa carte dans l'onglet Clips, puis **Mettre ma photo derrière**.
  - Glisse pour cadrer, écarte deux doigts pour agrandir. Le texte ne bouge pas : tu vois exactement ce qui sera publié.
  - Deux images sortent d'un coup : une **story** (9:16) et une **publication** (4:5), chacune avec son cadrage.
  - Ta photo reste sur ton téléphone : seules les deux images arrivent dans tes clips. **Sans photo** fait la carte habituelle.
- **CLIP** (à côté de RALENTI) : garde la dernière action en clip **sans la repasser à l'antenne**. Juste après un replay ou une pub, il attend 4 secondes de direct pour ne garder que du jeu.
- **Onglet Clips** sur l'iPhone : regarde, enregistre ou supprime chaque clip. Le clip arrive dans Fichiers → Téléchargements ; de là, Partager → **Enregistrer la vidéo** pour l'avoir dans Photos.
- **Sur le PC** : tous les clips sont dans `donnees\clips` (bouton **Ouvrir le dossier** sur la page PC). Les noms sont lisibles : `2026-12-23_21h04-12_ASM-66-73-VBC_ralenti.mp4`.
- Pour couper les clips automatiques : **Réglages → Replays et clips** → « Un clip à chaque replay ».

> Les clips sont fabriqués par **ffmpeg.exe**, livré dans le dossier de l'appli. Laisse-le à côté de ZappMediaLive.exe.

### Moments forts

- L'appli repère les actions importantes d'après le score et le chrono : 3 points au basket, buts, essais, égalités et changements de leader en deuxième moitié de match, fins serrées, points au buzzer, sets gagnés.
- Ils sont rangés **à part** : Clips → **Moments forts**. **Garder** les met dans **Mes clips** ; supprime le reste.
- Le bouton **Clip** et les replays marchent comme avant. Si tu gardes toi-même une action, l'appli ne la garde pas en double.
- Le résumé du match utilise tes clips ; les moments forts seulement si tu n'en as gardé aucun.
- Il faut noter les points au bon moment : l'appli garde les secondes d'avant. Pour couper : **Réglages → Replays et clips**.

### Plusieurs clips à la fois

Onglet **Clips → Sélectionner** (ou appui long sur un clip), puis touche les clips voulus. **Tout**, **Ce match** et **Anciens matchs** cochent d'un coup.

- **Partager** : jusqu'à 10 clips ensemble. Dans le menu de l'iPhone, « Enregistrer » les met tous dans Photos.
- **Enregistrer** : un seul fichier zip, pratique pour livrer un club.
- **Montage** : 2 à 12 clips assemblés à la suite (les 7 dernières secondes de chacun). Ajoute une carte « score final » à la sélection pour la mettre à la fin.
- **Supprimer** : efface aussi les fichiers du PC, sans retour possible.

## 5. Ton @ sur les réseaux

Dans **Réglages → Ton @ sur les réseaux** (ou au premier lancement), tape par exemple `@toncompte`. Il apparaît :
- dans l'habillage, collé sous la barre du score, sur tout le direct ;
- sur les écrans du centre (avant-match, mi-temps, fin de match) et pendant les replays ;
- en bas de chaque clip vertical.

Chaque spectateur qui partage ton direct ou un clip fait connaître ton compte. Laisse vide pour ne rien afficher.

## 6. Si quelque chose coupe pendant le direct

- **Zapp Media Live plante ou est fermé par erreur** : il redémarre tout seul en 1 seconde. Le score, le chrono (qui a continué dans la salle), les équipes et l'habillage reprennent tels quels. L'iPhone affiche « Zapp Media Live a redémarré tout seul : match repris ».
- **Coupure en plein replay ou en pleine pub** : OBS revient tout seul sur la caméra d'avant, il ne reste pas bloqué sur l'image du replay.
- **Coupure pendant les actions de la mi-temps** : pareil, et tes micros sont rouverts dès que l'appli retrouve OBS.
- **Wi-Fi qui coupe** : un bandeau rouge « Connexion au PC perdue » s'affiche sur l'iPhone. Continue à noter le score : tes points sont gardés et envoyés dès le retour du Wi-Fi (jusqu'à 30 secondes), et un **Stop** du chrono compte à l'heure où tu l'as touché. L'iPhone se reconnecte tout seul, même après l'avoir verrouillé.
- **OBS fermé puis rouvert** : Zapp Media Live s'y reconnecte seul et relance le tampon de relecture.
- Si le PC lui-même redémarre et que tu relances Zapp Media Live dans les 10 minutes, le match reprend aussi. Au-delà, le score est gardé mais le chrono est mis à l'arrêt.

## 7. Ajouter des pubs

- **Depuis la page PC**, carte **Pubs de tes partenaires** : glisse tes fichiers MP4, MOV, JPG ou PNG n'importe où sur la page. C'est le plus rapide pour les grosses vidéos.
- **Depuis l'iPhone**, **Pub → Gérer pubs, partenaires et bilans** : « + Ajouter une pub » (photos et vidéos de la pellicule).
- Au même endroit, tu peux renommer une pub, régler la durée d'une image, changer l'ordre (flèche) ou la supprimer. Il n'y a pas de limite de nombre. Un fichier pèse 1,5 Go au plus.
- L'appli garde toujours 2 Go libres sur le PC, pour que l'enregistrement du match ne s'arrête pas. S'il n'y a plus la place, elle le dit au lieu de remplir le disque.

## 8. La visibilité des partenaires

Zapp Media Live propose quatre niveaux d'affichage :

| Formule | Ce que voit le public |
|---|---|
| Logo tournant | Dans la barre, sous le score, en continu (rotation réglable) |
| Bandeau | 10 secondes en bas de l'écran, à chaque temps mort |
| Sponsor principal | En grand sur l'écran mi-temps et sous les actions rejouées, plus le logo tournant |
| Spot vidéo | Plein écran à chaque temps mort ou à la mi-temps (PUB 1 à PUB 5…) |

### Le bilan à envoyer à chaque partenaire

Dès qu'OBS **diffuse ou enregistre**, l'appli mesure le temps où chaque partenaire est vraiment à l'écran, et garde quelques captures de l'antenne. Rien à lancer.

1. Après le match : **Réglages → Pubs, partenaires et bilans → Bilans à envoyer → Voir** (ou la page PC, carte **Bilans pour tes partenaires**).
2. Facultatif : tape le nombre de **vues du direct**, il s'ajoute au bilan.
3. Touche **Créer** en face d'un partenaire : son document A4 se fabrique en quelques secondes. Tu l'enregistres en PDF, ou tu l'envoies directement si le partage en 1 geste est activé.

Bon à savoir :
- Seul le temps réellement visible compte. Pendant un replay, ce temps n'est pas compté. Pendant les actions rejouées à la mi-temps, celui du partenaire principal est compté à part. Un bandeau et le logo sous le score en même temps ne comptent qu'une fois.
- Une pub est rattachée au partenaire qui porte le même nom. Sinon, choisis-le dans la page des pubs, **Modifier → Partenaire**.
- Lance bien **Nouveau match** avant chaque rencontre : chaque match a son propre bilan.
- Les fichiers sont aussi sur le PC, dans `donnees\bilans`.

Ta signature (ton @) se change dans **Réglages → Ton @ sur les réseaux**. Mets ton nom de marque : chaque spectateur la voit.

---

## 9. Checklist avant le premier vrai direct (10 minutes)

1. [ ] `ZappMediaLive.exe` lancé, la page PC s'ouvre, le pare-feu est autorisé.
2. [ ] OBS ouvert : la page PC affiche **OBS connecté** en vert, sans rien taper.
3. [ ] **Installer dans OBS** cliqué : l'habillage apparaît dans toutes tes scènes.
4. [ ] L'iPhone ouvre l'appli depuis l'écran d'accueil : aucune pastille d'alerte en haut, l'image du direct s'affiche, les 4 barres de la page PC sont vertes.
5. [ ] Toucher une caméra sur l'iPhone change bien la scène dans OBS, et toucher un score l'affiche à l'antenne.
5 bis. [ ] Enregistrement lancé, débranche une caméra 15 secondes : l'appli dit laquelle est figée ou noire, puis qu'elle est revenue.
6. [ ] Salle réglée en 3 gestes : l'écran « C'est réglé » affiche les bonnes valeurs. Pousse un peu la caméra du tableau : la lecture reprend toute seule.
7. [ ] Un point marqué sur le tableau officiel apparaît dans l'habillage en moins d'une seconde.
7 bis. [ ] Au basket ou au futsal : réponds **Oui** à la question sur les fautes, puis vérifie qu'une faute de plus au tableau s'ajoute sur la plaque **Fautes**.
8. [ ] Le chrono de l'overlay suit le tableau, s'arrête et repart avec lui.
9. [ ] Pause de la lecture auto, +1 manuel, **Annuler**, puis reprise : tout fonctionne.
10. [ ] ÉCRAN (AVANT-MATCH avec l'heure et le lieu, MI-TEMPS, Masquer le score) et PUB → bandeau partenaire fonctionnent.
11. [ ] Tampon de relecture activé dans OBS : la ligne « Replays et ralentis » est verte.
12. [ ] REPLAY, puis RALENTI : l’action est rejouée, puis retour automatique à la bonne caméra.
12 bis. [ ] Écran → MI-TEMPS, puis Rejouer : les actions passent, STOP revient à l'écran, et ton micro bouge de nouveau dans OBS.
13. [ ] Une pub vidéo et une pub image passent à l'antenne puis reviennent au direct. Le bouton STOP coupe tout de suite.
13 bis. [ ] Lance un enregistrement OBS de 2 minutes avec un partenaire actif : son bilan apparaît dans la page des pubs.
14. [ ] Après un REPLAY, un clip vertical apparaît dans l'onglet Clips en quelques secondes, avec le score et ton @.
14 bis. [ ] Clips → **Score final** : choisis une photo dans ton téléphone, cadre-la, touche **Créer les deux images**. La story et la publication arrivent dans tes clips.
15. [ ] (Facultatif) Pendant un essai, débranche le Wi-Fi 10 secondes en notant 2 points : le bandeau rouge apparaît, puis les points arrivent au retour.

## 10. La marque Zapp Media Live (kit livré)

Tout l'habillage suit la charte Zapp Media Live : **marine #081226**, **bleu électrique #2E7BFF**, **jaune éclair #FFD43B**, police **Barlow Condensed**, monogramme **ZM plein**.

- **Proportions** : toutes les tailles et tous les espaces, de l'appli à l'antenne, viennent de la suite de Fibonacci (5, 8, 13, 21, 34, 55, 89, 144…). Chaque taille vaut environ 1,618 fois la précédente, le nombre d'or : l'œil trouve l'essentiel tout seul.
- **De l'air** : dans l'appli, un bloc par sujet, 21 entre deux blocs, 55 entre deux sujets. Pas de cadre dans un cadre, pas de trait quand un vide suffit. Le direct tient toujours sur un écran, sans défiler.
- **Barre de score** : symbole ZM, équipe à domicile, score, chrono au milieu, score, équipe extérieure. Cases coupées en diagonale, aux couleurs des équipes ; période en jaune. Au basket et au futsal, les fautes d'équipe s'ajoutent sous les noms, sans agrandir la barre.
- **Avant-match, mi-temps, fin** : au centre, les deux équipes dans leurs couleurs et, au milieu, l'heure ou le score géant. Le terrain reste visible derrière, assombri.
- **Transition replay** : trois bandes balaient lentement l'écran à 45° ; la dernière amène le ZM avec REPLAY ou RALENTI, puis tout repart. Automatique à chaque replay.
- **Temps forts** : même badge que le replay, avec le numéro de l'action et le moment du match ; en bas, un bandeau avec le score, la reprise et le partenaire principal.
- **Clips et carte de fin** : les mêmes cases qu'à l'antenne, et le logo « ZAPP MEDIA LIVE » en haut de chaque vidéo. Chaque partage fait connaître le média.
- **Écrans pour OBS** (dossier `marque/3-Images-JPEG`, fichiers `ecran-…`) : « Le direct commence bientôt », « Pause », « Mi-temps », « Fin du direct ». Dans OBS : crée une scène, ajoute une source **Image**, choisis l'image.
- **Kit complet** (dossier `marque`) : logos en PNG transparents et en SVG (vectoriel), écrans, stories, fonds, photos de profil, et la **charte graphique** en PDF.

> Après la mise à jour, supprime l'ancienne icône TABLO de l'écran d'accueil de l'iPhone et ajoute à nouveau l'appli (Partager → Sur l'écran d'accueil) pour avoir l'icône Zapp Live.

## Mises à jour

- Au lancement sur le PC, l'appli cherche une nouvelle version sur internet, la télécharge et redémarre dessus toute seule. Plus de zip à remplacer.
- **Jamais pendant un direct**, un chrono qui tourne, un replay ou une interview : la mise à jour attend.
- L'iPhone, la page PC et l'habillage OBS se rechargent seuls.
- Pas d'internet : l'appli marche normalement. Une version qui ne démarre pas est écartée, l'appli revient à la précédente.
- Venant d'une version d'avant la 3.6, tes appareils ouverts pendant la mise à jour sont reconnus tout seuls. Ensuite, le premier téléphone ou ordinateur qui revient l'est aussi, les suivants demandent ton accord une fois.
- État et bouton « Vérifier maintenant » : **Réglages → Mises à jour**.

## Dépannage

| Problème | Solution |
|---|---|
| Écran entièrement noir en ouvrant l'icône | L'iPhone ne trouve pas le PC : mets-les sur le même Wi-Fi (ou le PC sur le partage de connexion de l'iPhone), ouvre Zapp Media Live sur le PC. Si le réseau a changé, rescanne le QR code. |
| « OBS envoie une image noire » | OBS est connecté mais la scène n'affiche rien : caméra éteinte, débranchée, ou scène vide. |
| L'iPhone n'ouvre pas la page | Même Wi-Fi que le PC ? Pare-feu autorisé (relance Zapp Media Live) ? Essaie les autres adresses affichées sur la page PC. |
| Un code à 4 chiffres s'affiche à la place de l'appli | Cet appareil n'est pas encore accepté : touche **Autoriser** sur la page du PC ou sur ton téléphone, ou scanne le QR code du PC. |
| « Accès refusé » | Scanne le QR code affiché sur le PC : tu entres tout de suite. Sur un Stream Deck, relance Zapp Media Live sur le PC, puis touche **Autoriser**. |
| Les textes sont trop petits | Écarte deux doigts sur l'écran pour agrandir. |
| « Mot de passe OBS incorrect » | Réglages de l'iPhone → Avancé → réactive « Connexion OBS automatique ». |
| OBS injoignable | OBS est-il ouvert ? Serveur WebSocket coché ? Port 4455 ? |
| « Je ne vois pas le tableau » | Quelqu'un est devant, le tableau est éteint, ou la caméra ne le filme plus en entier. Tout revient seul dès qu'il est visible. |
| « Vérifie ses 4 coins sur le PC » | Page PC → **Régler une salle** : refais les 3 gestes avec le même nom. |
| Un nombre est mal lu, ou l'appli lit autre chose qu'un nombre | Page PC → **Régler une salle** → « Corriger une salle… » : replace son cadre, ou tape dans sa case le nombre que tu vois. |
| Un nombre n'est presque jamais lu | Le tableau est trop petit dans l'image : zoome, ou rapproche la caméra. Il doit faire au moins 1/3 de la largeur. |
| « Active le tampon de relecture » | OBS → Paramètres → Sortie → Tampon de relecture → Activer, 30 s. |
| Le replay est noir ou ne se lance pas | Le tampon vient de démarrer et il est vide : attends 10 à 30 s de direct avant le premier replay. |
| « Rien à rejouer » à la mi-temps | Aucune action gardée depuis **Nouveau match**, ou leurs vidéos ont été effacées du dossier d'enregistrement d'OBS. Les clips d'avant la version 3.2 ne peuvent pas repasser. |
| La pub vidéo ne se lance pas | Le fichier doit être lisible par OBS (MP4 H.264 conseillé). Convertis-le si besoin. |
| « Zapp Media Live est déjà lancé » | Une fenêtre Zapp Media Live tourne déjà : utilise-la, ou ferme-la avant de relancer. |
| « Le disque du PC est presque plein » | Efface d'anciens enregistrements d'OBS ou de vieux clips, vide la corbeille, puis recommence. |
| Pas de clip / « ffmpeg.exe introuvable » | Remets `ffmpeg.exe` dans le même dossier que `ZappMediaLive.exe` (il est dans le zip). |
| Bandeau rouge « Connexion au PC perdue » | Le Wi-Fi a coupé : continue, tes points partent dès le retour. S'il reste, vérifie que la fenêtre Zapp Media Live est ouverte sur le PC. |

---

## Pour les développeurs

```
src/ocr.js       moteur de lecture (redressement, segments, apprentissage, recherche des nombres et des fautes)
src/traits.js    lire trait par trait : tableaux de mauvaise qualité, et cadres posés à la main
src/reperage.js  retrouver le tableau dans l'image de la caméra, d'après la photo de son réglage
src/salles.js    les salles : suivre le tableau, reconnaître une autre salle, ne rien lire tant qu'on n'est pas sûr
src/suivi.js     quand croire ce qui est lu : panier, correction, chiffre caché, remise à zéro, nouveau match
src/obs.js       client OBS WebSocket v5
src/acces.js     qui peut piloter : appareils acceptés, demandes, codes
src/server.js    serveur local : état du match, commandes, boucle OCR, API calibrage
src/playback.js  replays, ralentis, temps forts et pubs dans OBS (scènes ZAPP LIVE · Replay / ZAPP LIVE · Pub)
src/cameras.js   les 3 caméras (sources et scènes OBS)
src/direct.js    lancer et arrêter le direct, santé de la diffusion, niveau du son
src/moments.js   moments forts repérés d'après le score
src/update.js    mises à jour directes (vérification, installation, retour arrière)
outils/publier.js prépare une mise à jour à mettre en ligne
outils/sauvegarder.js copie de secours du projet dans l'espace en ligne
public/          appli (app.html, téléphone et ordinateur), overlay, page PC, calibrage ; pages.css : style commun des pages du PC
test/            tests : simulations, tableau en photo, matchs entiers, apprentissage, synchro chrono, faux OBS
```

- Reprendre le projet à zéro : `REPRENDRE.md`.
- Lancer depuis les sources : `npm install`, puis `npm start`.
- Tests : `npm test`.
- Publier une mise à jour : augmenter `build` et écrire les nouveautés dans `src/version.js`, puis `node outils/publier.js <dossier>`.
- Compiler l'exe Windows : `npm run build:win` (produit `dist/ZappMediaLive.exe`).
- Tester sans OBS : `node test/mock-obs.js` démarre un faux OBS (mot de passe `secret123`) qui renvoie l'image d'un tableau de marque.

---

`ffmpeg.exe` est un logiciel libre (licence GPL) : https://ffmpeg.org
