// L'editeur de carte (cache, touche F9) : on modifie la carte de depart elle-meme,
// puis le jeu la reconstruit avec Sim.newGame. Ce qu'on voit = ce que le jeu fera.
// Ici : seulement les operations sur la carte (testables sans navigateur).

import { Sim } from './sim.js?v=202612200023';

// la place au sol des obstacles peints, en cases (comme dans data/map.json)
export const OBSTACLE_WIDTH = { boulder: 1, rocks: 2, mound: 2, car: 2, slab: 1, pylon: 2, brambles: 2, sinkhole: 1, log: 3, tyres: 2 };
export const DECOR_KINDS = ['maple', 'birch', 'willow'];
const LETTER = { forest: 'f', grass: 'g', dirt: 'd', meadow: 'm', ochre: 'o', sand: 's', asphalt: 'a' };

// Une copie de la carte ou le sol et les arbres sont notes case par case (groundRows, treeRows) :
// les taches et les rectangles de foret du depart deviennent des cases qu'on peut peindre.
// Une carte toute vide (sous-bois, ni eau ni arbres) ; les batiments et les villageois restent, a replacer
export function blankMap(m, width, height) {
  const b = JSON.parse(JSON.stringify(m));
  Object.assign(b, { width, height, entry: [0, Math.floor(height / 2)], asphalt: [], decor: [], obstacles: [], borders: [], autoBorder: false });
  // (sa demande) des coins arrondis de base : les coins sont du vide ('V'), qu'on peut repeindre
  // (une case est plus large que haute : 48 x 32 px, donc l'arrondi prend 1,5 fois plus de rangees que de colonnes)
  const rx = Math.max(3, Math.round(Math.min(width, height / 1.5) * 0.18)), ry = Math.round(rx * 1.5);
  const cut = (x, y) => {
    const dx = Math.max(0, rx - x - 0.5, x + 0.5 - (width - rx)) / rx, dy = Math.max(0, ry - y - 0.5, y + 0.5 - (height - ry)) / ry;
    return dx > 0 && dy > 0 && dx * dx + dy * dy > 1;
  };
  b.terrain = Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => cut(x, y) ? 'V' : '.').join(''));
  b.groundRows = Array.from({ length: height }, () => 'f'.repeat(width));
  b.treeRows = Array.from({ length: height }, () => '.'.repeat(width));
  // (sa demande) aucun batiment : la carte part de rien ; les villageois restent, sans poste, au centre
  b.buildings = [];
  for (const r of b.residents) { r.work = null; r.x = Math.floor(width / 2); r.y = Math.floor(height / 2); }
  return b;
}

// Le batiment de la carte sous une case (le plus recent d'abord), selon sa taille
export function mapBuildingAt(m, defs, x, y) {
  for (let i = m.buildings.length - 1; i >= 0; i--) {
    const b = m.buildings[i], d = defs.buildings[b.type], [w0, h] = (d && d.size) || [1, 1], w = b.len || w0;
    if (x >= b.x && x < b.x + w && y >= b.y && y < b.y + h) return i;
  }
  return -1;
}
export function addBuilding(m, type, x, y) { m.buildings.push({ type, x, y }); }
// enlever un batiment : les villageois qui y travaillaient n'ont plus de poste, les numeros suivants reculent
export function removeBuilding(m, i) {
  m.buildings.splice(i, 1);
  for (const r of m.residents) {
    if (r.work === i) r.work = null;
    else if (r.work != null && r.work > i) r.work--;
  }
}

export function editableMap(defs, map) {
  const m = JSON.parse(JSON.stringify(map));
  if (m.groundRows && m.treeRows) return m;
  const sim = Sim.newGame(defs, map, true);
  m.groundRows = []; m.treeRows = [];
  for (let y = 0; y < m.height; y++) {
    let g = '', tr = '';
    for (let x = 0; x < m.width; x++) {
      g += LETTER[sim.s.ground[x + ',' + y]] || 'f';
      tr += sim.s.trees[x + ',' + y] != null ? 'T' : '.';
    }
    m.groundRows.push(g); m.treeRows.push(tr);
  }
  delete m.ground; delete m.forest;
  return m;
}

const setChar = (rows, x, y, c) => { rows[y] = rows[y].slice(0, x) + c + rows[y].slice(x + 1); };

// les cases d'un pinceau rond (rayon 0 = une case)
export function brushCells(m, cx, cy, radius) {
  const out = [];
  for (let y = cy - radius; y <= cy + radius; y++) for (let x = cx - radius; x <= cx + radius; x++) {
    if (x < 0 || y < 0 || x >= m.width || y >= m.height) continue;
    if ((x - cx) ** 2 + (y - cy) ** 2 <= radius * radius + radius) out.push([x, y]);
  }
  return out;
}

// sous un batiment (selon la partie construite), on ne peint ni eau ni arbre
const underBuilding = (sim, x, y) => !!(sim && sim.buildingAt(x, y));
const underObstacle = (m, x, y) => (m.obstacles || []).some(([, ox, oy, ow]) => oy === y && x >= ox && x < ox + ow);

// Un coup de pinceau : water, land, forest, grass, dirt, trees, cut
export function paint(m, sim, tool, cx, cy, radius) {
  let changed = false;
  for (const [x, y] of brushCells(m, cx, cy, radius)) {
    const was = m.terrain[y][x];
    if (tool === 'water' || tool === 'land') {
      if (underBuilding(sim, x, y) || underObstacle(m, x, y)) continue;
      const c = tool === 'water' ? '~' : '.';
      if (was !== c) { setChar(m.terrain, x, y, c); changed = true; }
      if (c === '~' && m.treeRows[y][x] === 'T') setChar(m.treeRows, x, y, '.');
    } else if (tool === 'void') {
      // une case retiree de la carte : rien n'y pousse, rien ne s'y pose
      if (was === 'V' || underBuilding(sim, x, y) || underObstacle(m, x, y)) continue;
      setChar(m.terrain, x, y, 'V'); changed = true;
      if (m.treeRows[y][x] === 'T') setChar(m.treeRows, x, y, '.');
    } else if (tool === 'block') {
      // une case ou l'on ne batit ni ne marche (comme un rocher, mais sans image)
      if (was !== '.' || underBuilding(sim, x, y) || underObstacle(m, x, y)) continue;
      setChar(m.terrain, x, y, '#'); changed = true;
      if (m.treeRows[y][x] === 'T') setChar(m.treeRows, x, y, '.');
    } else if (LETTER[tool]) {
      if (m.groundRows[y][x] !== LETTER[tool]) { setChar(m.groundRows, x, y, LETTER[tool]); changed = true; }
    } else if (tool === 'path' || tool === 'unpath') {
      // (sa demande) les chemins de depart : une liste de cases [x, y]
      m.paths = m.paths || [];
      const i = m.paths.findIndex(p => p[0] === x && p[1] === y);
      if (tool === 'unpath') { if (i >= 0) { m.paths.splice(i, 1); changed = true; } continue; }
      if (i >= 0 || was !== '.' || underBuilding(sim, x, y) || underObstacle(m, x, y)) continue;
      m.paths.push([x, y]); changed = true;
      if (m.treeRows[y][x] === 'T') setChar(m.treeRows, x, y, '.'); // pas de chemin dans la foret
    } else if (tool === 'trees' || tool === 'cut') {
      if (tool === 'trees' && (was !== '.' || underBuilding(sim, x, y) || underObstacle(m, x, y))) continue;
      const c = tool === 'trees' ? 'T' : '.';
      if (m.treeRows[y][x] !== c) { setChar(m.treeRows, x, y, c); changed = true; }
    }
  }
  return changed;
}

// Poser un obstacle ou un arbre de decor (clic)
export function placeObstacle(m, kind, x, y) {
  const w = OBSTACLE_WIDTH[kind] || 1;
  const x0 = Math.max(0, Math.min(m.width - w, x - Math.floor((w - 1) / 2)));
  m.obstacles = m.obstacles || [];
  m.obstacles.push([kind, x0, y, w]);
  for (let i = x0; i < x0 + w; i++) if (m.treeRows[y][i] === 'T') setChar(m.treeRows, i, y, '.');
}
// un morceau de bordure (9 cases de large) : centre et pied, en cases
export function placeBorder(m, kind, x, y) { (m.borders = m.borders || []).push([kind, x + 0.5, y + 1]); }
const borderAt = (m, x, y) => (m.borders || []).findIndex(([, cx, by]) => Math.abs(cx - (x + 0.5)) < 4 && y + 1 <= by && y + 1 > by - 3);
export function placeDecor(m, kind, x, y) {
  m.decor = m.decor || [];
  m.decor.push([kind, x, y]);
}

// Effacer ce qui est sur la case : obstacle, arbre de decor, tache d'asphalte, epinette ; sinon le batiment
export function eraseAt(m, x, y, defs = null) {
  const before = JSON.stringify([m.obstacles, m.decor, m.asphalt, m.treeRows[y], m.terrain[y]]);
  m.obstacles = (m.obstacles || []).filter(([, ox, oy, ow]) => !(oy === y && x >= ox && x < ox + ow));
  m.decor = (m.decor || []).filter(([, dx, dy]) => !(dx === x && dy === y));
  m.asphalt = (m.asphalt || []).filter(([ax, ay, rx, ry]) => ((x + 0.5 - ax) / rx) ** 2 + ((y + 0.5 - ay) / ry) ** 2 > 1);
  if (m.treeRows[y][x] === 'T') setChar(m.treeRows, x, y, '.');
  if (m.terrain[y][x] === '#') setChar(m.terrain, x, y, '.');
  if (before !== JSON.stringify([m.obstacles, m.decor, m.asphalt, m.treeRows[y], m.terrain[y]])) return true;
  const bi = borderAt(m, x, y);
  if (bi >= 0) { m.borders.splice(bi, 1); return true; }
  const i = defs ? mapBuildingAt(m, defs, x, y) : -1;
  if (i >= 0) { removeBuilding(m, i); return true; }
  return false;
}

// Ce qu'on attrape pour le deplacer : un batiment de la carte (meme mal place), un obstacle ou un arbre de decor
export function grabAt(m, defs, x, y) {
  const i = mapBuildingAt(m, defs, x, y);
  if (i >= 0) return { kind: 'building', i, dx: x - m.buildings[i].x, dy: y - m.buildings[i].y };
  const oi = (m.obstacles || []).findIndex(([, ox, oy, ow]) => oy === y && x >= ox && x < ox + ow);
  if (oi >= 0) return { kind: 'obstacle', i: oi, dx: x - m.obstacles[oi][1], dy: 0 };
  const di = (m.decor || []).findIndex(([, dx, dy]) => dx === x && dy === y);
  if (di >= 0) return { kind: 'decor', i: di, dx: 0, dy: 0 };
  const bi = borderAt(m, x, y);
  if (bi >= 0) return { kind: 'border', i: bi, dx: Math.round(x + 0.5 - m.borders[bi][1]), dy: Math.round(y + 1 - m.borders[bi][2]) };
  return null;
}
export function moveGrabbed(m, g, x, y) {
  const nx = x - g.dx, ny = y - g.dy;
  if (g.kind === 'building') { m.buildings[g.i].x = nx; m.buildings[g.i].y = ny; }
  if (g.kind === 'obstacle') { m.obstacles[g.i][1] = nx; m.obstacles[g.i][2] = ny; }
  if (g.kind === 'decor') { m.decor[g.i][1] = nx; m.decor[g.i][2] = ny; }
  if (g.kind === 'border') { m.borders[g.i][1] = nx + 0.5; m.borders[g.i][2] = ny + 1; }
}

// Le fichier map.json : une ligne par cle, et une ligne par rangee de cases (lisible et comparable)
export function mapToJson(m) {
  const rows = ['terrain', 'groundRows', 'treeRows'];
  const parts = Object.keys(m).map(k => rows.includes(k)
    ? `  "${k}": [\n${m[k].map(r => '    ' + JSON.stringify(r)).join(',\n')}\n  ]`
    : `  "${k}": ${JSON.stringify(m[k])}`);
  return '{\n' + parts.join(',\n') + '\n}\n';
}
