# Rest in Plenty · Plenty Hill

(Titre de travail. Le repo s'appelle encore after-us.)

Prototype d'un jeu de construction de village (vue 3/4 fixe, sur une grille), pour l'ordi, dans le navigateur. Le texte du jeu est en anglais.

**Étape 1 : la berge.** Formes simples à la place de l'art. Une rivière, un champ, un grenier, un moulin, un magasin de nourriture, des ponts et quatre résidents (Bram le fermier, Oda la meunière, Isa et Tove les porteurs).

**Étape 2 : le prix de l'abondance.** Des journées, des besoins, la mort, et le pesticide qui pollue la rivière. Cinq résidents (Wren, porteuse, s'ajoute).

**Étape 3 : le feu.** La forêt, le bois et la paille, des huttes à bâtir, dormir dehors, et le feu de la nuit 3. Wren devient bûcheronne.

**Étape 4 : les saisons.** Printemps, été, automne, hiver ; le chauffage au bois ; les voyageurs (un voyageur seul, une famille d'opossums, deux hirondelles) ; les enfants ; le menu de population.

## Jouer

- **1 Select** : cliquer un bâtiment ou un résident pour voir ce qu'il fait et pourquoi il attend.
- **2 Move** : cliquer un bâtiment, puis l'endroit où le poser. Clic droit ou Échap pour annuler.
- **3 Path / 4 Erase path** : glisser pour tracer ou effacer un chemin. On y marche deux fois plus vite.
- **Prendre un villageois** (outil Select) : le glisser avec la souris. Il crie un peu. Le déposer sur le champ ou le moulin lui donne ce poste (l'ancien travailleur redevient porteur), sur le grenier ou le magasin il devient porteur, ailleurs on le pose simplement. S'il portait du grain, il le garde et finit sa livraison.
- **Build** : poser un bâtiment. Maj pour en poser plusieurs.
- Caméra : clic droit glissé ou WASD, molette pour zoomer, Espace pour la pause.
- **Save / Load** : une sauvegarde dans le navigateur.

### Étape 2 : survivre

- **La journée** va de 6 h à 20 h et dure 4 minutes réelles. **Call It a Night** la termine tout de suite.
- **Le soir** : chaque résident mange 1 farine et boit au puits le plus propre. Le bilan de la nuit s'affiche, avec une note de Mortimer, puis on sauvegarde le matin.
- **Santé** : faim −25, pas de puits −35, eau sale −(pollution × 0,4), nourri et eau propre +10. Sous 50, le résident est malade (marche plus lentement, visage verdâtre). À 0, il meurt et une tombe apparaît. Si tout le monde meurt, la partie est perdue : on peut recharger le matin.
- **Inventaire central** (en haut) : la somme des entrepôts, et le nombre de jours de nourriture.
- **Champs** : un sol (fertilité) de 0 à 70 %. Le bouton **Spraying** d'un champ donne +25 % de récolte, coûte 1 baril par nuit, use le sol de 2 et l'effet baisse à chaque dose. Le poison descend la rivière : un **puits** en aval boit l'eau sale, un puits en amont reste propre.
- **La marchande taupe** passe tous les 3 jours : 5 barils contre 6 farines.
- Tous les chiffres sont dans `data/rules.json`.

### Étape 3 : se loger

- **Dormir** : chaque hutte a 2 lits. Sans lit, on dort dehors : −15 de santé cette nuit-là (et pas de récupération). En haut, « Beds 4/5 ».
- **Le bûcheron** coupe l'arbre le plus proche (dans un rayon de 8 cases). Un arbre coupé repousse en 5 jours. Plus d'arbre à portée : « No trees left nearby ».
- **Champs contre forêt** : poser un bâtiment sur la forêt abat les arbres pour de bon. On récupère le bois une seule fois.
- **La paille** est un sous-produit du champ (1 par grain). Si le champ est plein de paille, le grain pousse quand même.
- **Les chantiers** : une hutte coûte 6 bois et 4 paille. Les porteurs livrent, puis tout le monde bâtit après 17 h. **Overtime** fait bâtir aussi le jour : −5 de santé par heure pour ceux qui aident, et ils arrêtent leur propre travail. Les autres bâtiments restent gratuits pour l'instant.
- **Le feu** : la nuit 3, une seule fois, les 2 premières huttes brûlent. Il reste des cendres (on peut cliquer dessus) ; rebâtir dessus les efface. On soupçonne Muchu.
- **Après le feu seulement** : le bouton de pesticide et la marchande taupe (l'acte 2 commence).

### Étape 4 : les saisons

- **Saisons** de 5 jours (une année = 20 jours). L'horloge affiche la saison ; le sol, les arbres et les champs changent de couleur.
- **L'hiver** : les champs gèlent (« Frozen ground ») et les arbres ne repoussent pas. Chaque hutte brûle 1 bois par nuit l'an 1, 2 l'an 2, 3 l'an 3 ; sans bois, −10 de santé pour ceux qui y dorment. Dehors en hiver : −30.
- **Les voyageurs** arrivent à l'aube, jamais l'hiver, seulement s'il y a des lits libres et assez de farine :
  - un voyageur seul tous les 3 jours ;
  - la famille d'opossums (2 adultes et un petit) dès l'été, quand 3 lits sont libres (le bilan dit qu'elle attend) ;
  - 2 hirondelles le 2e jour du printemps, sans lit (elles nichent sous les toits) ; elles repartent le premier jour de l'hiver.
- **Les enfants** jouent. La main peut les poser sur un poste : ils y travaillent à moitié vitesse, et Mortimer le note. Posés sur une hutte, ils retournent jouer.
- **Villagers** (touche 5) : qui travaille où, les porteurs, ceux qui n'ont rien à faire, les enfants. Cliquer un nom le sélectionne.
- Le champ pousse plus vite (15 s au lieu de 20) et le village commence avec 12 farines, sinon on ne passe pas le premier hiver.

### Étape 5 : lire le village

- **Indicateurs** en haut : des tendances, pas seulement des stocks. Rouge quand ça va mal, cliquer pour le détail.
  - **Flour 12 ▼ +4/day, eat 5** : farine en stock, farine faite par jour (la journée en cours projetée, ou hier au matin), farine mangée chaque nuit.
  - **Winter in 3 days: wood for 2/5 nights** : à l'automne et en hiver, combien de nuits le bois chauffera les huttes.
  - **Beds 6/8** et **Nothing to do: 3** ouvrent le menu Villagers.
  - Les stocks bruts (grain, bois, paille, barils) restent en petit à droite.
- **Déplacer** ne coûte pas de matériaux, mais le bâtiment redevient un chantier : on le remonte le soir en la moitié du temps de construction (30 s de travail pour ceux qui n'en ont pas), et il ne sert à rien d'ici là (un puits en chantier ne donne pas d'eau). Le bois des arbres abattus arrive à la fin, une seule fois.
- **Les barils** et la marchande taupe arrivent au **printemps de l'an 2** (jour 21), après le premier hiver. Raccourci de test caché : **Maj+Y** saute au printemps de l'an 2.

### Le décor peint

- **Barre de droite** : une jauge par ressource (stock / place dans les entrepôts, production par jour, rouge quand ça baisse), les lits, le bois pour l'hiver, et les travailleurs par métier. Les icônes sont dans `data/icons.json` : un emoji ou le chemin d'une image, un seul fichier à changer.
- **Carte d'inspection** : elle s'ouvre à côté de ce qu'on a cliqué et le suit ; × ou Échap la ferme.
- **Art de Marie-Pier** dans `art/` : grenier et garde-manger (`look.sprite` dans `data/buildings.json`), sol en pré, chemins en terre ocre, taches de vieil asphalte moussu (`asphalt` dans `data/map.json`), forêt d'épinettes, et quelques arbres isolés (`decor`). Les arbres feuillus sont teintés par code à l'automne et en hiver.

### La musique

*The Meter Still Turns* (4 pistes dans `audio/meter/`, mêmes volumes que son `Playback.txt`) : « Village » le jour, « Mill online » quand le moulin tourne (il reste 20 s après la dernière mouture), « Blackout » pendant le bilan de la nuit, où la pulsation du sous-sol domine. Les pistes jouent toujours ensemble ; seuls les volumes changent, en fondu de 2,5 s. Elle démarre au premier clic (règle des navigateurs). Bouton 🔊 ou touche **M** pour couper.

Les bulles au-dessus des bâtiments disent ce qui bloque : « Waiting for grain », « Full of flour: nobody is picking it up », « Nobody can reach the door ».

## Comment il est fait

Pas de build, pas de bibliothèque : du JavaScript en modules, un canvas 2D.

| Fichier | Rôle |
|---|---|
| `src/sim.js` | La simulation : grille, bâtiments, résidents, livraisons, réservations, sauvegarde. Ne touche jamais à l'affichage. |
| `src/path.js` | La recherche de chemin (A*) |
| `src/render.js` | Le dessin du village (formes temporaires) |
| `src/main.js` | La boucle de jeu, la souris, le clavier, les panneaux |
| `src/text.js` | Les textes du jeu |
| `data/rules.json` | Les règles : journée, besoins, champs, rivière, marchande, construction, sommeil, forêt, feu |
| `data/buildings.json` | Les bâtiments : taille, porte, recettes, capacités |
| `data/goods.json`, `data/map.json` | Les marchandises et la carte de départ |
| `text/en.json` | Tout le texte que le joueur lit |
| `tests/sim.test.mjs` | Les tests de la simulation |

### Règles qui comptent

- Un porteur **réserve** les marchandises à la source et la place à la destination avant de partir.
- Ce qu'il transporte est dans sa main, pas dans un bâtiment. Si on déplace un bâtiment, il garde son identité, son inventaire et ses travailleurs ; les livraisons en cours vers lui s'annulent et ce qui est déjà en main trouve un autre endroit.
- Si la destination devient inaccessible, le porteur dépose ailleurs ; s'il n'y a nulle part où aller, il garde ses marchandises. Rien ne se perd.
- La sauvegarde contient l'état du monde, jamais les règles : changer un chiffre dans `data/` s'applique aux parties existantes.

## Tester

```
node --test tests/*.mjs
```

Pour jouer en local, il faut un petit serveur (les modules ne marchent pas en double-cliquant `index.html`), par exemple `python -m http.server` dans le dossier, puis http://localhost:8000.

## Texte, menu Build et eau

- Police Share Tech (libre, fichier dans `fonts/`) et texte plus gros partout. Pour passer a Syntech plus tard : mettre le fichier dans `fonts/` et changer la ligne `@font-face` en haut de `style.css`.
- Menu Build : une image par batiment, avec son cout. Clic = choisir l'outil comme avant ; ou glisser le bouton jusqu'a la carte et relacher pour poser.
- Outils Water (6) et Land (7) : on glisse sur la carte ; chaque case devient un petit chantier sans materiaux, fait par tout le monde le soir. On ne remblaie que l'eau creusee (pas la vieille riviere), on ne casse pas l'appui d'un pont ni la seule eau d'un moulin ou d'un puits. Erase enleve aussi un chantier pas fini.
- L'eau creusee vient de la nappe souterraine, contaminee elle aussi : chaque case creusee est au moins aussi sale que la moyenne de la riviere (`flow()` dans `src/sim.js`).
- Berge et sable (sa texture `art/ground/sand.jpg`, bord irregulier par un bruit doux) dessines tout seuls autour de l eau, avec ses 8 roches (`art/shore/`) posees au hasard le long du bord (masques flous dans `src/render.js`, refaits quand le terrain change).

## Les villageois peints, les icones, la hutte et les saisons

- Villageois : `art/villagers/<pose>/<personnage>.png` (idle, walkA, walkB ; 96 px, reduits depuis ses planches de 256). Un personnage par nom connu (Marta, Muchu, Barnaby, Pip, Mortimer, Juniper, Agatha, taupe), sinon selon l'espece (opossum, hirondelle), sinon la souris. Marche : walkA, idle, walkB, idle, 200 ms par pose. Voir `lookOf` dans `src/render.js`.
- Icones de la barre de droite : `art/icons/*.png` (64 px), branchees dans `data/icons.json`.
- Hutte : chantier peint (`look.siteSprite`, avec une barre d'avancement) et ruines du feu peintes (`RUIN` dans `src/render.js`).
- Erable, bouleau et saule : une image par saison (printemps = ete), meme recadrage pour toutes les saisons. Les souches sont pretes dans `art/trees/*_stump.png` mais pas encore utilisees (ces arbres ne se coupent pas encore).
- Ses originaux : `02_Art\Rest_in_Plenty_Suite_Art` sur son PC (copie dans les fichiers du projet, `after-us-art/suite/`).

## Maisons, herbes, infirmerie, enterrement, riviere

- Maisons des personnages : une hutte de la carte a un `owner` (marta, juniper, mortimer). Elle ne bouge pas ; le feu la noircit (chantier de reparation, inhabitable) au lieu de la detruire. Son image viendra dans `look.homes` de la hutte ; les huttes ordinaires prendront une des `look.variants`. En attendant : un petit panneau au nom du proprietaire.
- Herbes : bouton Grain / Herbs sur un champ (`setCrop`). Un champ d'herbes ne donne ni grain ni paille.
- Infirmerie (3 x 2, poste de soigneuse) : la nuit, les plus malades y dorment, 1 herbe chacun, +30 sante (`rules.care`).
- Enterrer : un mort attend (`s.bodies`), le village demande de l'enterrer ; tant qu'il attend, tout le monde perd 8 sante par nuit (`rules.burial`). Clic sur la ligne de la barre de droite, puis sur une case : petit chantier du soir, puis un arbre du souvenir (`memorial`). Images des arbres personnalises a venir.
- Riviere : fond plus sombre au milieu, ecume claire au ras de l'eau, sable mouille, reflets qui scintillent.

## Le scénario (data/story.json)

- Les moments de l'histoire sont dans `data/story.json` : **quand** (`night`, `year`, `lift`), **ce qu'il faut** (`needs` : des personnages en santé, sinon le moment attend) et **ce qu'ils font** (`do`, `margin`, `line`).
- Le feu de la nuit 3 et l'arrivée des barils (l'aube de l'année 2) y sont maintenant.
- Les personnages principaux (`cast`) ne meurent pas : ils s'alitent jusqu'à guérir. La partie est perdue quand plus personne n'est debout.
- Muchu (`sleeper`) dort chez elle ; déposée sur un poste, elle s'endort et rien ne se fait. Pip joue.
- Chaque personnage dit sa phrase de l'acte en cours quand on le soulève ; Agatha dit « It heard me. » la première fois.
- Le registre de Mortimer (bouton Register, touche R) garde toutes les notes en marge.

## Art suite 2

- Les maisons des personnages (`look.homes` de la hutte : Marta, l'auberge-wagon des lièvres pour Juniper, Mortimer, Agatha, la roulotte de Muchu) et 4 huttes génériques (`look.variants`, choisies par numéro de bâtiment). Chaque entrée peut avoir son propre cadrage `{ sprite, anchor, width }`.
- L'infirmerie (l'ambulance, entrée à gauche), le champ d'herbes (`look.herbsSprite`), la tombe fraîche et les arbres du souvenir (`art/memorials/` : un par personnage, sinon ruban, galets ou chandelle).

## La vallée (art suite 3)

- La carte fait **60 × 36** (4 fois l'ancienne). Les tests gardent l'ancienne petite carte dans `tests/map-small.json`, parce que leurs coordonnées en dépendent ; un test vérifie la grande carte.
- **Sols** : sous-bois partout, herbe usée et terre battue par-dessus, aux bords ronds (masques flous, comme l'eau). La terre se fait seule autour des bâtiments. `data/map.json` > `ground` = taches de départ `[sol, cx, cy, rx, ry]`.
- **Peinture du sol** (onglet Terrain, touches 8, 9, 0) : gratuite et tout de suite, pinceau de 3 × 3 cases, gardée dans `s.painted` ; ce qui est peint a le dernier mot.
- **Chemins** : même rondeur que l'eau, en terre battue avec un rebord sombre.
- **Obstacles** : `obstacles` = `[sorte, x, y, largeur]` ; leurs cases deviennent `#` (ni bâtir ni marcher). Images dans `art/obstacles/`.
- **Cadre** : morceaux de `art/borders/` posés tout autour, hors de la zone de jeu.
- Un bâtiment ne devient transparent que si un villageois est vraiment caché par les pixels de son image (et jamais pour quelqu'un qui dort).

## L'acte 1 en images (art suite 4)

- **Cinématiques** : `data/cutscenes.json` (images de la même scène en fondu, lent mouvement `in` / `out` / `left`, une ligne de texte par image). Un moment de `data/story.json` avec `cutscene` la lance avant le bilan. Clic ou Espace : suivante ; Échap : passer. Le feu de la nuit 3 a la sienne ; celle du bol de soupe attend la panne du moulin.
- **Traces de la nuit** : chaque matin à partir du jour 2, une petite chose (`art/traces/`) près d'un endroit qui a du sens (fleurs aux arbres du souvenir, camion de Pip, couverture d'un malade, bois l'automne…). Un clic dessus dit ce que c'est ; elle s'efface le lendemain.
- Le panneau du moulin (mini-jeu de rêve) est gardé pour plus tard, dans `/mnt/project-files/after-us-art/suite4/mill/`.

## L'editeur de carte (cache : F9)

- F9 ouvre l'editeur : le temps s'arrete, on peint l'eau, la terre ferme, les sols et les epinettes (pinceau rond, tailles 1 a 5, touches [ et ]).
- On pose les arbres de decor et les obstacles peints, on deplace les batiments et les objets (Move), on efface (Erase), Ctrl+Z annule.
- Le jeu reconstruit la carte a chaque changement (Sim.newGame) : ce qu'on voit est la vraie carte de depart. Un coup qui casse la carte (porte noyee, pont a sec) est annule.
- Le brouillon reste dans le navigateur. Export telecharge map.json : le mettre dans data/ pour en faire la carte du jeu.
- Dans map.json, l'editeur ecrit le sol et les arbres case par case : groundRows (f sous-bois, g herbe, d terre) et treeRows (T = epinette).
- Carte vide (taille au choix, 60 x 72 par defaut) : les batiments restent ; ceux qui ne tiennent plus (moulin, pont, puits sans eau) sont en rouge et listes, a deplacer avant de jouer.
- Palette Buildings (poser), morceaux de bordure (map.borders, [sorte, centre x, pied y] en cases), cadre automatique on/off (map.autoBorder), pinceau No building (case '#').
- Avant chaque commit : python3 tools/stamp.py (numero de version sur les modules, contre le cache du navigateur).
