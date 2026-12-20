# Rest in Plenty · Décisions et histoire

*Mis à jour le 19 décembre 2026, 21 h 45 (carte 21, paysage, palier 2, démolir, prix, décor, eau, indicateurs, cabanon, éditeur retiré). Ce qui est décidé est marqué comme tel ; le reste est une piste. Ce qui est codé : `Etat_du_jeu.md`.*

**L'histoire complète est maintenant dans `01_Doc\Histoire_complete.md`** (et la structure dans `Structure_3_actes.md`). Ce fichier garde les décisions de conception.

## Décisions prises

| Sujet | Décision |
|---|---|
| Titre | **_Rest in Plenty_** (choisi le 18 décembre 2026 ; *After Us* était déjà pris). Slogan du village : *We're Only Gonna Grow*. |
| Plateforme | Ordi seulement, dans le navigateur. Pas de version téléphone prévue. |
| Placement | Sur une grille. Les décorations pourront se poser librement. |
| Caméra | Angle fixe en vue 3/4 ; on déplace et on zoome, sans rotation. |
| Contrôle | On gère le village d'en haut, sans avatar, à la façon de Frostpunk. |
| Villageois | On peut les prendre et les déposer (ils crient un peu, sans conséquence). Les déposer sur un poste leur donne ce travail. On change aussi le métier avec le menu Job (fiche ou tableau Villagers), ou avec la liste **Worker** dans la fiche du bâtiment. |
| Échec | La partie est perdue si tous les villageois meurent, de faim ou de maladie (élargi le 18 décembre : « le fun d'un jeu de survie, c'est le danger »). Recommandé : une sauvegarde automatique chaque matin. |
| Logement | Chaque hutte a 2 lits ; sans lit, on dort dehors et on perd de la santé. Enseigne la santé à l'acte 1, avant les pesticides. |
| Ressources | Par paliers : bois et paille d'abord, pierre et argile ensuite (maisons qui ne brûlent pas, meilleures l'hiver). Les hivers deviennent plus durs. |
| Construction | Un bâtiment posé est un chantier ; les porteurs livrent, tout le monde bâtit après le travail. Overtime = bâtir le jour, au prix de la santé (comme Frostpunk). |
| Terre | Champs et forêt prennent la même terre : un champ sur la forêt l'abat pour de bon. |
| Le feu | La nuit 3, une batterie humaine explose ; 2 huttes brûlent ; on soupçonne Muchu. Le pesticide et la taupe arrivent seulement après. |
| La secte | ***The Lifted***. Naît de la main du joueur (« j'ai volé », « le dieu m'a choisi »). Secrète à l'acte 1 (ils se croient meilleurs), recrute à l'acte 2 quand la maladie arrive. Histoire seulement, aucune mécanique. |
| Exploration | Hors écran, à la *Fallout Shelter* / éclaireurs de *Frostpunk* : on envoie 1 à 3 habitants vers un lieu, ils reviennent avec butin, blessures et une scène à choix. Débloquée au début de l'acte 2. |
| Cinématiques | Comme les quêtes de Kweri : 3 à 6 images de la même scène en fondu, animées par le code, texte court. Narration parlée par Mortimer (voix grave). |
| Voix | Pas de répliques doublées en jeu : des phrases signatures par personnage, dont le ton évolue d'un acte à l'autre (tableau dans l'histoire complète). |
| Pesticides | **Optionnels.** Les barils tentent (hiver dur, récoltes qui montent) mais ne sont jamais imposés. La maladie vient aussi de la colline (les déchets remontent) ; les pesticides l'aggravent. Une seule histoire : seules les notes de Mortimer et quelques répliques changent selon ce que le joueur a fait. Les hivers de plus en plus durs font la pression. |
| Bonheur | Des **petites scènes du matin**, gratuites, sans décision (une image, 2 répliques, une note de Mortimer). Les **fêtes** sont une action du joueur : elles coûtent de la farine et une soirée sans chantier, et tout le monde regagne de la santé. La fête finale (la météorite) est une fête que le joueur a choisi de faire. |
| Maisons des personnages | Chaque personnage principal a **sa maison, qui lui ressemble** et ne peut pas être détruite ni déplacée. Le feu la noircit : elle reste là, **inhabitable tant qu'on ne la répare pas** (chantier du soir, bois et paille). Les autres villageois ont des huttes génériques (quelques modèles peints). Codé. |
| Infirmerie | **Le poste d'Agatha.** La nuit, elle soigne les 3 plus malades, 1 herbe chacun, +30 de santé. Les herbes poussent **dans les champs** (bouton Grain / Herbes), pas dans un jardin à part. Codé. |
| Les morts | **Pas de cimetière** (« trop humain »). Le village demande d'enterrer chaque mort, et un **arbre** pousse sur la tombe (un arbre personnalisé par personnage). Un mort qui attend rend tout le village malade (-8 de santé par nuit). Codé, en attendant les images. |
| L'eau creusée | ~~Creuser et remblayer l'eau~~ : outils Water et Land **retirés du menu** le 19 décembre (le code reste). Un puits loin de l'eau puise la **nappe souterraine, contaminée par les galeries**. |
| Acte 3 | **Sans combat.** Une crise de gestion : sceller les galeries pendant que *The Lifted* les rouvrent la nuit (détails dans la structure). |
| Variantes | Bâtiments : seulement des **modèles peints**. Exception demandée le 19 décembre : arbres, décors, obstacles et bordures varient en teinte, taille et miroir par le code. |
| Technique | JavaScript simple + canvas 2D, sans outil à installer. Contenu (bâtiments, textes) séparé du code. En ligne sur GitHub Pages. |
| Repo | **Public** : `mplemay16180/Rest-in-plenty` (rendu public le 19 décembre pour le montrer à ChatGPT). |
| Carte | Carte de départ : **ta map 21** (72 × 72), avec un champ et une hutte délabrés. L'**éditeur est retiré** de la version des joueurs (19 décembre) ; il reste dans l'historique de git. |
| Début de partie | La farine tombe à 0 vers le jour 4 avec un seul champ : **voulu**, c'est la pression du début. |
| Panne du moulin | **Mini-jeu de gestion joué la nuit, comme un rêve** (panneau de la machine, réglages dans l'ordre, minuterie). Remplace le combat contre l'automate. Au matin, c'est réparé, puis le bol de soupe. |
| Personnages principaux | Ne meurent pas : ils s'**alitent**. L'histoire attend qu'ils guérissent. |
| Interface | Thème **sombre et chaud** (bruns, rouille, rivets). Pas de papier clair, sauf le Register (c'est un livre). |
| Eau | Fixe, seuls les reflets bougent (l'animation complète paraissait saccadée). |
| Register | Commence avec **7 archives** de Mortimer d'avant le jour 1 (fondation, panneaux, hiver de famine, l'accident de Muchu, départ des parents, ses renvois, le moulin). |
| Paysage autour | Ton art (suite 12) : collines, murs de forêt, lac et ponton, ciel selon l'heure. La **caméra reste dans l'univers** au lieu de raccommoder les raccords lointains. Au début et après une cinématique, elle se place près du cœur du village. |
| Écran titre | **Continue** (s'il y a une sauvegarde) ou **New game**. |
| Prix (acte 1) | Field 2 bois, well 4, woodcutter 4, food store 6, granary 8, mill 10 bois + 4 paille, pont 1 bois par case. Le menu Build garde tout. |
| Décor | Il **coûte du bois** (arbres 2, buissons et petits décors 1), pris tout de suite. **Remove decor** l'enlève sans rembourser. Les 7 sols se peignent gratuitement. |
| Démolir | Bouton **Demolish** (2ᵉ clic pour confirmer) : moitié du prix et le contenu reviennent. Impossible pour le moulin, les maisons des personnages et les arbres du souvenir. |
| Délabrés | Des bâtiments délabrés au départ (images peintes, sinon un filtre gris). **Repair** coûte la moitié du prix (2 bois s'il était gratuit). |
| Palier 2 | Pierre et argile, débloqués après le rêve du moulin ou à l'an 2 : carrière contre les tas de roches, glaisière au bord de l'eau, **Upgrade** des huttes et du puits sur place. |
| Eau | **Un puits abreuve 8 personnes, 14 en pierre.** Les autres ont soif (−35 de santé). |
| Indicateurs du Village | **Ta règle : ce qu'on a / ce qu'il faut par jour.** Beds (lits / dormeurs), Water (places / villageois), Food (repas en réserve, farine + grain à 2 pour 1 / bouches), wood (bois / bois brûlé par nuit), Sick (un compte). |
| Hiver et nourriture | L'hiver reste dur. **Aucun chiffre adouci** après ton village mort de faim, mais la ligne Food passe au rouge dès l'automne si la réserve ne couvre pas l'hiver, avec « more fields » ou « build another foodstore ». |
| Pouvoir de Muchu | Une fois sur cinq qu'on dépose quelqu'un sur un poste, il se demande d'où vient l'idée (« instinct »). Muchu ne dit rien ; Pip et Mortimer se tournent vers sa maison ; Mortimer sans « ! ». La phrase où Muchu marmonne « ...not there... the mill needs you... » est **mise de côté** (elle révèle trop avant la fin de l'acte 2). |
| Vieux cabanon | Bâtiment obligatoire, **placé au hasard** à chaque nouvelle partie, ni déplaçable ni démolissable. La main des Lifted apparaît sur sa porte après sa scène. |
| Barre du haut | Pas de boutons Select et Move : on clique pour sélectionner, on déplace avec Move dans la fiche. Villagers et Register sont à côté du Menu. |
| Villageois à l'écran | Une icône au-dessus de la tête dit ce qu'ils font ; ils se tournent de temps en temps et sont retournés quand ils marchent vers la gauche. |
| Images | Le jeu sert des **WebP** (deux fois plus léger). Les PNG restent dans le repo. |
| Prompts d'avance | Tu veux **tous les prompts d'avance** pour profiter de chaque fenêtre de ChatGPT : prompts 14 à 20 prêts. |
| Concours de tartes | **Déplacé à l'acte 2**, pendant l'abondance : il arrive quand un champ est arrosé aux barils depuis 3 nuits, juste avant que la rivière se salisse. À l'acte 1, il ne cadrait pas avec la famine. Pas de barils, pas de concours. Codé (`sprayed` dans `data/story.json`). |

## Le joueur : le dormeur

**Fiche complète : `01_Doc\Personnages\Muchu.md`.** En bref : Muchu, une jeune tanuki qui a échoué dans tous les métiers. Au début, elle croit rêver ; peu à peu, elle comprend que ses rêves se réalisent et a peur de devenir folle. Ses parents, chercheurs absents, sont le premier antagoniste qu'on croit avoir. Autour d'elle : Marta la blaireau (cheffe du moulin, la méprise), Pip le levraut (croit en elle), Mortimer (observe).

- Le joueur est un esprit doté d'une compétence magique. Il quitte son corps pour guider le village d'en haut.
- **Son corps est un des villageois**, fixé par l'histoire : quelqu'un de mal compris, que les autres trouvent paresseux parce qu'il dort tout le temps, et qui aide en secret, en toute humilité.
- **Double secret** : ni les villageois ni le joueur ne le savent au départ.
- *Pendant que tu joues, il dort. Pendant que tu dors, il vit.*

### Quand l'esprit retourne dans son corps

Le joueur perd le contrôle pendant : la nuit (transition et bilan), les fêtes du village, un brouillard mystique, les changements de saison, et quand il quitte la partie.

Au retour, de petites choses jamais ordonnées : un banc réparé, des fleurs sur une tombe, une couverture apportée à un malade, un jouet en bois pour un enfant. Personne ne sait qui s'en est occupé.

*Note technique : ces traces sont du contenu prévu par l'histoire, pas une vraie simulation pendant l'absence (sinon les réserves pourraient fondre sans que le joueur puisse réagir).*

### Les indices de Mortimer

> "Curious. Our most productive days seem to coincide with her longest naps."

### La révélation

Comme chaque soir, le joueur clique sur **Call It a Night**. La musique ralentit, le curseur disparaît. Mais cette fois, l'écran ne devient pas noir. Le village s'endort, et le personnage que tout le monde trouve paresseux ouvre les yeux, s'étire et sort de chez elle. Mortimer l'attend sur un banc, deux tasses de thé à côté de lui.

> "There you are. I was beginning to think you'd work through the night again."

## Questions encore ouvertes

- La révélation : réglée, à la fin de l'acte 2. Le premier désaccord : les pesticides (voir l'histoire complète).
- Les règles de survie : nourriture, eau, santé retenues ; le froid devient une saison (hiver), à la *Medieval Dynasty*. La taille du village.
- ~~Le combat contre l'automate du moulin~~ : réglé, c'est un mini-jeu de rêve (voir le tableau).
- L'ouverture (💡) : le joueur dépose Muchu sur des postes, elle s'endort, il la juge inutile. Il participe au préjugé sans le savoir. À protéger : ne pas lui donner de vrai métier au départ.
