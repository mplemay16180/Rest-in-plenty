// Tests de l'editeur de carte (node --test tests/*.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim.js';
import { editableMap, blankMap, paint, placeObstacle, eraseAt, grabAt, moveGrabbed, mapToJson, addBuilding } from '../src/editor.js';

const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
const defs = { buildings: read('data/buildings.json'), goods: read('data/goods.json'), rules: read('data/rules.json'), story: read('data/story.json') };
const map = read('data/map.json');

test("la carte de l'editeur refait exactement le meme depart (sol et arbres)", () => {
  const a = Sim.newGame(defs, map), m = editableMap(defs, map), b = Sim.newGame(defs, m);
  assert.deepEqual(b.s.ground, a.s.ground);
  assert.deepEqual(b.s.trees, a.s.trees);
  assert.deepEqual(b.s.terrain, a.s.terrain);
  assert.equal(m.forest, undefined);
  // l'export se relit tel quel
  assert.deepEqual(JSON.parse(mapToJson(m)), m);
});

test("peindre de l'eau, poser et effacer un obstacle, deplacer un batiment", () => {
  const m = editableMap(defs, map);
  let sim = Sim.newGame(defs, m);
  assert.ok(paint(m, sim, 'water', 5, 30, 1));
  assert.equal(m.terrain[30][5], '~');
  assert.equal(m.treeRows[30][5], '.'); // pas d'arbre dans l'eau
  // pas d'eau sous un batiment
  const field = m.buildings.find(b => b.type === 'field');
  paint(m, sim, 'water', field.x, field.y, 0);
  assert.equal(m.terrain[field.y][field.x], '.');
  const n = m.obstacles.length;
  placeObstacle(m, 'log', 6, 2);
  assert.equal(m.obstacles.length, n + 1);
  assert.ok(eraseAt(m, 6, 2));
  assert.equal(m.obstacles.length, n);
  sim = Sim.newGame(defs, m);
  const g = grabAt(m, defs, field.x, field.y);
  assert.equal(g.kind, 'building');
  const fx = field.x;
  moveGrabbed(m, g, fx - 3, field.y);
  assert.equal(m.buildings[g.i].x, fx - 3);
  Sim.newGame(defs, m); // la carte tient toujours
});

test('une carte vide de 60 x 72 : le moulin et le pont attendent de l eau, le reste tient', () => {
  const m = blankMap(editableMap(defs, map), 60, 72);
  assert.equal(m.terrain.length, 72);
  const sim = Sim.newGame(defs, m, true);
  const waiting = sim.unplaced.map(u => u.type).sort();
  assert.ok(waiting.includes('mill') && waiting.includes('bridge'));
  assert.throws(() => Sim.newGame(defs, m)); // le jeu, lui, refuse une carte incomplete
  // poser puis effacer une hutte ; effacer le champ libere Juniper
  addBuilding(m, 'hut', 5, 60);
  const n = m.buildings.length;
  assert.ok(eraseAt(m, 5, 60, defs));
  assert.equal(m.buildings.length, n - 1);
  const fi = m.buildings.findIndex(b => b.type === 'field');
  eraseAt(m, m.buildings[fi].x, m.buildings[fi].y, defs);
  assert.equal(m.residents.find(r => r.name === 'Juniper').work, null);
});
