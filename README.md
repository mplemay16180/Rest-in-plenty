# After Us · Plenty Hill

Prototype d'un jeu de construction de village (vue 3/4 fixe, sur une grille), pour l'ordi, dans le navigateur. Le texte du jeu est en anglais.

**Étape 1 : la berge.** Formes simples à la place de l'art. Une rivière, un champ, un grenier, un moulin, un magasin de nourriture, des ponts et quatre résidents (Bram le fermier, Oda la meunière, Isa et Tove les porteurs).

## Jouer

- **1 Select** : cliquer un bâtiment ou un résident pour voir ce qu'il fait et pourquoi il attend.
- **2 Move** : cliquer un bâtiment, puis l'endroit où le poser. Clic droit ou Échap pour annuler.
- **3 Path / 4 Erase path** : glisser pour tracer ou effacer un chemin. On y marche deux fois plus vite.
- **Prendre un villageois** (outil Select) : le glisser avec la souris. Il crie un peu. Le déposer sur le champ ou le moulin lui donne ce poste (l'ancien travailleur redevient porteur), sur le grenier ou le magasin il devient porteur, ailleurs on le pose simplement. S'il portait du grain, il le garde et finit sa livraison.
- **Build** : poser un bâtiment. Maj pour en poser plusieurs.
- Caméra : clic droit glissé ou WASD, molette pour zoomer, Espace pour la pause.
- **Save / Load** : une sauvegarde dans le navigateur.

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
| `data/buildings.json` | Les bâtiments : taille, porte, recettes, capacités |
| `data/goods.json`, `data/map.json` | Les marchandises et la carte de départ |
| `text/en.json` | Tout le texte que le joueur lit |
| `tests/sim.test.mjs` | Les tests de la simulation |

### Règles qui comptent

- Un porteur **réserve** les marchandises à la source et la place à la destination avant de partir.
- Ce qu'il transporte est dans sa main, pas dans un bâtiment. Si on déplace un bâtiment, il garde son identité, son inventaire et ses réservations, et les porteurs recalculent leur trajet.
- Si la destination devient inaccessible, le porteur dépose ailleurs ; s'il n'y a nulle part où aller, il garde ses marchandises. Rien ne se perd.
- La sauvegarde contient l'état du monde, jamais les règles : changer un chiffre dans `data/` s'applique aux parties existantes.

## Tester

```
node --test tests/
```

Pour jouer en local, il faut un petit serveur (les modules ne marchent pas en double-cliquant `index.html`), par exemple `python -m http.server` dans le dossier, puis http://localhost:8000.
