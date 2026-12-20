# Rest in Plenty · État du jeu

*Mis à jour le 19 décembre 2026, 21 h 45 (heure de Montréal). Ce qui est codé et en ligne. Les décisions sont dans `Decisions_et_histoire.md`, l'histoire dans `Histoire_complete.md`.*

## En ligne

- **Le jeu** : https://mplemay16180.github.io/Rest-in-plenty/. Après une mise à jour, fais Ctrl+F5 : le navigateur garde l'ancienne version 10 minutes.
- **Le code** : https://github.com/mplemay16180/Rest-in-plenty (public, branche `main`).
- **Le prototype dans Claude** : https://claude.ai/artifact/Dqhx8gnnL9MRSMa1YDRGzu
- **Les images** sont servies en WebP (27,5 Mo → 15,5 Mo au démarrage). Les PNG d'origine restent dans le repo. Toute nouvelle image est convertie en .webp.

## Ce qui est codé

### Démarrer
- **Écran titre** : **Continue** (seulement s'il y a une partie sauvegardée) ou **New game**.
- **Ouverture** : la voix de Mortimer sur le panorama, 3 images, puis l'écran « Act I ».
- **Caméra** : au début, au chargement et après chaque cinématique, elle se place près du cœur du village. Elle reste dans l'univers : on ne voit jamais au-delà des forêts, du ciel ou du lac.

### La carte et le décor
- **Carte de départ = ta map 21.** Elle comprend un 2ᵉ champ délabré et une hutte délabrée à réparer.
- **Paysage autour de la carte** (ton art de la suite 12) : collines au nord, murs de forêt à l'ouest et à l'est, lac au sud avec embouchures et ponton. Le ciel change selon l'heure (jour, crépuscule, nuit).
- Sols peints, rivière, berges, sable et roches. Forêt abattable, arbres morts, buissons et 16 petits décors.
- **Vieux cabanon** : il est placé au hasard sur l'herbe libre près du village, à chaque **nouvelle** partie. On ne peut ni le déplacer ni le démolir. La main des Lifted apparaît sur sa porte après sa scène. L'image est temporaire (prompt 20).

### Le menu Build
- **Buildings** : field 2 bois, well 4, woodcutter 4, food store 6, granary 8, mill 10 bois + 4 paille, hutte 6 bois + 4 paille, infirmerie 8 bois + 4 paille, pont 1 bois par case.
- **Terrain** : chemins, effacer, pont, et 7 sols à peindre (gratuits). Les outils Water et Land ont été retirés.
- **Decor** : **Remove decor** en premier. Érable, bouleau et saule coûtent 2 bois ; les buissons et petits décors, 1 bois. Le bois est pris tout de suite.
- **Fiche d'un bâtiment** :
  - **Worker** pour choisir qui y travaille ;
  - **Growing** (menu déroulant Grain / Herbs) pour un champ ;
  - **Move** (le bâtiment redevient un chantier du soir) ;
  - **Demolish** (2ᵉ clic pour confirmer, on récupère la moitié du prix et le contenu ; pas pour le moulin, les maisons des personnages ni les arbres du souvenir) ;
  - **Repair** pour un bâtiment délabré (moitié du prix, ou 2 bois s'il était gratuit) ;
  - **Upgrade** au palier 2.
- **Bâtiments délabrés** peints (champ, hutte, grenier, puits, bûcheron, garde-manger, infirmerie, hutte-caisse). Les autres sont grisés par un filtre.

### Le palier 2 (pierre et argile)
- Débloqué après le rêve du moulin, ou à l'an 2.
- Carrière contre les tas de roches (ils s'épuisent), glaisière au bord de l'eau.
- **Upgrade** des huttes sur place : elles ne brûlent plus et demandent moitié moins de bois l'hiver. Le puits en pierre abreuve 14 personnes au lieu de 8.

### Les gens
- **Départ** : Juniper aux champs, Marta au moulin, Agatha à l'infirmerie, Barnaby bûcheron, Mortimer porteur. Muchu dort (« Nothing to do »), Pip joue.
- **Changer de métier** : glisser le villageois avec la main, choisir dans la liste Worker du bâtiment, ou utiliser le menu Job (fiche du villageois ou tableau Villagers).
- **Le pouvoir de Muchu** : une fois sur cinq qu'on dépose quelqu'un sur un poste, il se demande d'où lui vient l'idée (« instinct »). Il y a une phrase par personnage et par acte. Pip et Mortimer se tournent vers la maison de Muchu.
- **Au-dessus des têtes** : les Zzz pour qui dort, et une icône de ce que les autres font (travail, chantier, jeu). Immobiles, ils se tournent de temps en temps.
- **Démarche** : le pas continue d'une case à l'autre, sans à-coups. Les sprites sont retournés quand ils marchent vers la gauche.
- Voyageurs, famille d'opossums l'été, hirondelles du printemps à l'hiver. Les nouveaux arrivent par le bord ouest ; un enfant vient jouer au cœur du village.

### La survie
- Journée de 6 h à 20 h. Vitesses : Pause, Play, Fast (1 h par seconde ; un 2ᵉ clic saute au bilan de la nuit).
- Bilan de nuit et sauvegarde du matin.
- **Eau** : un puits abreuve 8 personnes (14 en pierre). Les autres ont soif et perdent 35 de santé. Le bilan dit combien ont eu soif.
- **Nourriture** : chacun mange 1 farine par nuit. Le moulin prend 2 grains pour 1 farine. Un garde-manger tient 30 farines.
- Saisons de 5 jours. En hiver, les champs gèlent et les huttes brûlent du bois.
- Le feu à la fin de la soirée de la nuit 3 (cinématique). Les maisons brûlées attendent ton ordre de réparation.
- **Flour à 0 vers le jour 4 avec un seul champ : voulu.**

### Les indicateurs du Village (ta règle : ce qu'on a / ce qu'il faut par jour)
- **Beds 12/11** : lits pour les dormeurs de ce soir.
- **Water 16/13** : places aux puits pour les villageois.
- **Food 19/13** : repas en réserve (farine, plus le grain à 2 pour 1) pour les bouches par jour. En automne et en hiver, la ligne passe au rouge si la réserve ne couvre pas l'hiver, avec « more fields » ou « build another foodstore ».
- **Winter in 2 days · wood 22/5** : bois en stock pour le bois brûlé par nuit (automne et hiver).
- **Sick: 0** : simple compte.
- Un clic sur une ligne ouvre sa fiche. Le X ferme la fiche (réparé : il réagit dès l'appui).
- Villagers et Register sont dans la barre du haut, à gauche du Menu. Les boutons Select et Move du panneau ont été retirés : on clique pour sélectionner.

### L'histoire (acte 1 complet)
- Ouverture, feu, main gravée des Lifted, 3 scènes du matin (le concours de tartes est passé à l'acte 2, pendant l'abondance des barils), traces de nuit (le bilan dit où regarder, un clic y amène).
- Panne du moulin au jour 20 → **mini-jeu du rêve** → bol de soupe → écran de fin d'acte.
- **Register** de Mortimer (7 archives d'avant le jour 1, puis les notes des jours).
- Phrases signatures quand on soulève un personnage. Musique *The Meter Still Turns*.

### Retiré de la version des joueurs
- **L'éditeur de carte** (F9 et le bouton Map editor). Il reste dans l'historique de git avant le commit `2d50985` si jamais on en a besoin.

## Les prompts d'art (`01_Doc\Prompts_art\`)

| Prompt | Sujet | État |
|---|---|---|
| 9 | Cadre de la vallée | Remplacé par le 12 |
| 10 | Histoire de l'acte 1 | Fait, dans le jeu |
| 11 | Palier 2 (pierre et argile) | Fait, dans le jeu |
| 12 | Autour de la carte | Fait, dans le jeu |
| 13 | Bâtiments délabrés | Fait, dans le jeu (8 images) |
| 14 | Exploration de l'acte 2 | À faire (dossier `02_Art\15_Exploration\`) |
| 15 | Histoire de l'acte 2 | Préparé d'avance (`16_Acte_2`) |
| 16 | Petits bonheurs et fêtes | Préparé d'avance (`17_Bonheurs`) |
| 17 | Acte 3, sous la colline | Préparé d'avance (`18_Acte_3`) |
| 18 | Palier 3, ferraille et électricité | Préparé d'avance (`19_Palier_3`), à faire en dernier |
| 19 | La finale | Préparé d'avance (`20_Finale`) |
| 20 | Le vieux cabanon (avec et sans la main) | À faire (`21_Cabanon`) |

Ordre conseillé : 20 (court), 14, 15, 16, 17, 19, puis 18.

## En attente

| Quoi | Attend |
|---|---|
| Vraie image du cabanon | Prompt 20 |
| Acte 2 (exploration, barils, division du village) | Prompts 14 et 15, puis le code |
| Phrase de Muchu qui marmonne (« ...not there... the mill needs you... ») | Mise de côté (elle révèle trop tôt) : ta décision |
| Chiffres du palier 2, de l'eau (8 par puits) et de l'hiver | Ton prochain playtest |
