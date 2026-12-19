// L'editeur de carte (cache, touche F9) : on modifie la carte de depart elle-meme,
// puis le jeu la reconstruit avec Sim.newGame. Ce qu'on voit = ce que le jeu fera.
// Ici : seulement les operations sur la carte (testables sans navigateur).

import { Sim } from './sim.js?v=202612191442';

// la place au sol des obstacles peints, en cases (comme dans data/map.json)
export const OBSTACLE_WIDTH = { boulder: 1, rocks: 2, mound: 2, car: 2, slab: 1, pylon: 2, brambles: 2, sinkhole: 1, log: 3, tyres: 2 };
export const DECOR_KINDS = ['maple', 'birch', 'willow'];
const LETTER = { forest: 'f', grass: 'g', dirt: 'd' };

// Une copie de la carte ou le sol et les arbres sont notes case par case (groundRows, treeRows) :
// les taches et les rectangles de foret du depart deviennent des cases qu'on peut peindre.
export function editableMap(defs, map) {
  const m = JSON.parse(JSON.stringify(map));
  if (m.groundRows && m.treeRows) return m;
  const sim = Sim.newGame(defs, map);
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
    } else if (LETTER[tool]) {
      if (m.groundRows[y][x] !== LETTER[tool]) { setChar(m.groundRows, x, y, LETTER[tool]); changed = true; }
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
export function placeDecor(m, kind, x, y) {
  m.decor = m.decor || [];
  m.decor.push([kind, x, y]);
}

// Effacer ce qui est sur la case : obstacle, arbre de decor, tache d'asphalte, arbre de foret
export function eraseAt(m, x, y) {
  const before = JSON.stringify([m.obstacles, m.decor, m.asphalt, m.treeRows[y]]);
  m.obstacles = (m.obstacles || []).filter(([, ox, oy, ow]) => !(oy === y && x >= ox && x < ox + ow));
  m.decor = (m.decor || []).filter(([, dx, dy]) => !(dx === x && dy === y));
  m.asphalt = (m.asphalt || []).filter(([ax, ay, rx, ry]) => ((x + 0.5 - ax) / rx) ** 2 + ((y + 0.5 - ay) / ry) ** 2 > 1);
  if (m.treeRows[y][x] === 'T') setChar(m.treeRows, x, y, '.');
  return before !== JSON.stringify([m.obstacles, m.decor, m.asphalt, m.treeRows[y]]);
}

// Ce qu'on attrape pour le deplacer : un batiment de la carte, un obstacle ou un arbre de decor
export function grabAt(m, sim, x, y) {
  const b = sim && sim.buildingAt(x, y);
  if (b) { const i = sim.s.buildings.indexOf(b); if (i >= 0 && i < m.buildings.length) return { kind: 'building', i, dx: x - m.buildings[i].x, dy: y - m.buildings[i].y }; }
  const oi = (m.obstacles || []).findIndex(([, ox, oy, ow]) => oy === y && x >= ox && x < ox + ow);
  if (oi >= 0) return { kind: 'obstacle', i: oi, dx: x - m.obstacles[oi][1], dy: 0 };
  const di = (m.decor || []).findIndex(([, dx, dy]) => dx === x && dy === y);
  if (di >= 0) return { kind: 'decor', i: di, dx: 0, dy: 0 };
  return null;
}
export function moveGrabbed(m, g, x, y) {
  const nx = x - g.dx, ny = y - g.dy;
  if (g.kind === 'building') { m.buildings[g.i].x = nx; m.buildings[g.i].y = ny; }
  if (g.kind === 'obstacle') { m.obstacles[g.i][1] = nx; m.obstacles[g.i][2] = ny; }
  if (g.kind === 'decor') { m.decor[g.i][1] = nx; m.decor[g.i][2] = ny; }
}

// Le fichier map.json : une ligne par cle, et une ligne par rangee de cases (lisible et comparable)
export function mapToJson(m) {
  const rows = ['terrain', 'groundRows', 'treeRows'];
  const parts = Object.keys(m).map(k => rows.includes(k)
    ? `  "${k}": [\n${m[k].map(r => '    ' + JSON.stringify(r)).join(',\n')}\n  ]`
    : `  "${k}": ${JSON.stringify(m[k])}`);
  return '{\n' + parts.join(',\n') + '\n}\n';
}
