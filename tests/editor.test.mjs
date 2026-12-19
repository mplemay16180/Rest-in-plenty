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
  Sim.newGame(defs, m, true); // la carte se charge toujours (le champ peut etre mal place, selon la carte de depart)
});

test('une carte vide de 60 x 72 : aucun batiment, coins arrondis, et le jeu la lance', () => {
  const m = blankMap(editableMap(defs, map), 60, 72);
  assert.equal(m.terrain.length, 72);
  assert.equal(m.buildings.length, 0);
  assert.equal(m.terrain[0][0], 'V'); // un coin coupe
  assert.equal(m.terrain[36][0], '.'); // le bord, lui, reste
  assert.ok(m.residents.every(r => r.work === null));
  const sim = Sim.newGame(defs, m);
  assert.equal(sim.s.buildings.length, 0);
  // poser puis effacer une hutte ; effacer un champ libere qui y travaillait
  addBuilding(m, 'hut', 25, 30);
  assert.ok(eraseAt(m, 25, 30, defs));
  assert.equal(m.buildings.length, 0);
  addBuilding(m, 'field', 20, 20); m.residents[0].work = 0;
  eraseAt(m, 20, 20, defs);
  assert.equal(m.residents[0].work, null);
});

test('editeur : on trace un chemin, il existe dans la partie', () => {
  const m = blankMap(editableMap(defs, map), 30, 20);
  const sim0 = Sim.newGame(defs, m, true);
  assert.ok(paint(m, sim0, 'path', 10, 10, 0));
  assert.ok(paint(m, sim0, 'path', 11, 10, 0));
  const sim = Sim.newGame(defs, JSON.parse(mapToJson(m)), true);
  assert.ok(sim.hasPath(10, 10) && sim.hasPath(11, 10));
  assert.ok(paint(m, sim0, 'unpath', 10, 10, 0));
  assert.ok(!Sim.newGame(defs, m, true).hasPath(10, 10));
});
