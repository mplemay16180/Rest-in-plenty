// Tests de la simulation (node --test tests/)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim.js';

const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
const defs = { buildings: read('data/buildings.json'), goods: read('data/goods.json'), rules: read('data/rules.json') };
const map = read('data/map.json');
const run = (sim, ticks) => { for (let i = 0; i < ticks; i++) sim.tick(); };
const find = (sim, type) => sim.s.buildings.find(b => b.type === type);
// grain en circulation, en comptant la farine (1 farine = 2 grains), celle qui a ete mangee,
// et sans compter les provisions de depart : on doit retrouver exactement le grain recolte.
const START = map.buildings.reduce((n, b) => n + 2 * ((b.inv && b.inv.flour) || 0), 0);
const grainEquivalent = sim => sim.totalGoods('grain') + 2 * (sim.totalGoods('flour') + (sim.s.stats.eaten || 0)) - START;

test('la carte de depart est valide et la chaine produit de la farine', () => {
  const sim = Sim.newGame(defs, map);
  run(sim, 10 * 60 * 5); // 5 minutes
  assert.ok((sim.s.stats.grain || 0) > 6, 'le champ produit du grain');
  assert.ok((sim.s.stats.flour || 0) > 2, 'le moulin produit de la farine');
  assert.ok((find(sim, 'foodstore').inv.flour || 0) > 0, 'la farine arrive au magasin');
});

test('aucun grain ne se perd ni ne se cree en route', () => {
  const sim = Sim.newGame(defs, map);
  run(sim, 3000);
  const produced = sim.s.stats.grain || 0;
  assert.equal(grainEquivalent(sim), produced);
});

test('deplacer le moulin pendant une livraison garde le grain', () => {
  const sim = Sim.newGame(defs, map);
  let carrier;
  for (let i = 0; i < 6000 && !carrier; i++) {
    sim.tick();
    carrier = sim.s.residents.find(r => r.carry && r.task && sim.byId.get(r.task.dst).type === 'mill');
  }
  assert.ok(carrier, 'un porteur apporte du grain au moulin');
  const mill = find(sim, 'mill');
  const before = grainEquivalent(sim) - (sim.s.stats.grain || 0);
  const r = sim.move(mill.id, 17, 12);
  assert.ok(r.ok, 'le moulin peut aller plus bas sur la rive : ' + r.reason);
  assert.equal(mill.x, 17);
  run(sim, 600);
  assert.equal(grainEquivalent(sim) - (sim.s.stats.grain || 0), before);
  assert.ok(!carrier.carry || carrier.task.dst === mill.id, 'le porteur a livre ou va au nouveau moulin');
});

test('si la destination devient inaccessible, le porteur depose ailleurs ou garde ses grains', () => {
  // petite ile : le moulin est entoure d'eau apres le retrait du pont
  const island = {
    width: 12, height: 6, start: { day: 1, hour: 6 },
    terrain: ['....~~......', '....~~......', '....~~......', '....~~......', '....~~......', '....~~......'],
    buildings: [{ type: 'granary', x: 0, y: 0 }, { type: 'bridge', x: 4, y: 3 }, { type: 'mill', x: 6, y: 0 }],
    residents: [{ name: 'Isa', job: 'hauler', x: 2, y: 4 }]
  };
  const sim = Sim.newGame(defs, island);
  const granary = find(sim, 'granary'), bridge = find(sim, 'bridge');
  granary.inv.grain = 4;
  const isa = sim.s.residents[0];
  for (let i = 0; i < 400 && !isa.carry; i++) sim.tick();
  assert.ok(isa.carry, 'Isa a pris du grain');
  // on retire le pont : le moulin devient inaccessible pendant la livraison
  sim.s.buildings = sim.s.buildings.filter(b => b !== bridge);
  sim.changed();
  run(sim, 300);
  assert.equal(sim.totalGoods('grain') + 2 * sim.totalGoods('flour'), 4);
  assert.equal(granary.inv.grain, 4, 'le grain est retourne au grenier');
  assert.equal(isa.carry, null);
});

test('sauvegarder puis recharger donne exactement la meme suite', () => {
  const a = Sim.newGame(defs, map);
  run(a, 1234);
  const b = Sim.load(defs, a.save());
  run(a, 2000); run(b, 2000);
  assert.equal(b.save(), a.save());
});

test('placement : le moulin doit toucher l eau, le pont doit traverser', () => {
  const sim = Sim.newGame(defs, map);
  assert.equal(sim.canPlace('mill', 3, 12).reason, 'place.needs_water_edge');
  assert.equal(sim.canPlace('bridge', 14, 12).reason, 'place.needs_water');
  assert.ok(sim.canPlace('bridge', 15, 12).ok);
  assert.equal(sim.canPlace('granary', 14, 2).reason, 'place.needs_land');
  assert.equal(sim.canPlace('granary', 3, 3).reason, 'place.blocked');
});

test('les reservations correspondent toujours aux taches en cours', () => {
  const sim = Sim.newGame(defs, map);
  const mill = find(sim, 'mill'), granary = find(sim, 'granary');
  for (let i = 0; i < 8000; i++) {
    sim.tick();
    if (i === 2000) assert.ok(sim.move(mill.id, 17, 12).ok);
    if (i === 4000) assert.ok(sim.move(granary.id, 20, 2).ok);
    if (i === 5000) assert.ok(sim.move(mill.id, 13, 15).ok);
    if (i % 100 !== 0) continue;
    for (const b of sim.s.buildings) {
      for (const g of ['grain', 'flour']) {
        const tasks = sim.s.residents.map(r => r.task).filter(Boolean);
        const inn = tasks.filter(t => t.dst === b.id && t.good === g).reduce((n, t) => n + t.qty, 0);
        const out = tasks.filter(t => t.src === b.id && t.good === g && t.phase === 'pickup').reduce((n, t) => n + t.qty, 0);
        assert.equal(b.resIn[g] || 0, inn, `resIn ${b.type} ${g} au tick ${i}`);
        assert.equal(b.resOut[g] || 0, out, `resOut ${b.type} ${g} au tick ${i}`);
      }
    }
  }
  assert.equal(grainEquivalent(sim), sim.s.stats.grain);
});

test('soulever un porteur garde ses grains, et il finit sa livraison une fois depose', () => {
  const sim = Sim.newGame(defs, map);
  let r;
  for (let i = 0; i < 6000 && !r; i++) { sim.tick(); r = sim.s.residents.find(x => x.carry); }
  assert.ok(r);
  const before = grainEquivalent(sim) - sim.s.stats.grain;
  assert.ok(sim.liftResident(r.id));
  run(sim, 50);
  assert.ok(r.carry, 'toujours en main pendant qu il est souleve');
  sim.dropResident(r.id, 15, 10); // dans la riviere : il atterrit sur la berge la plus proche
  assert.notEqual(sim.terrain(r.x, r.y), '~');
  run(sim, 800);
  assert.equal(grainEquivalent(sim) - sim.s.stats.grain, before);
});

test('deposer un porteur sur le moulin en fait le meunier ; l ancien devient porteur', () => {
  const sim = Sim.newGame(defs, map);
  run(sim, 200);
  const mill = find(sim, 'mill');
  const tove = sim.s.residents.find(x => x.name === 'Tove'), oda = sim.s.residents.find(x => x.name === 'Oda');
  sim.liftResident(tove.id);
  const res = sim.assignResident(tove.id, mill.id);
  sim.dropResident(tove.id, ...sim.doorOf(mill));
  assert.ok(res.ok);
  assert.equal(tove.job, 'miller'); assert.equal(tove.work, mill.id);
  assert.equal(oda.job, 'hauler'); assert.equal(oda.work, null);
  run(sim, 3000);
  assert.ok(sim.s.stats.flour > 0);
  assert.equal(grainEquivalent(sim), sim.s.stats.grain);
});

test('une sauvegarde faite pendant qu un resident est souleve le repose au chargement', () => {
  const sim = Sim.newGame(defs, map);
  run(sim, 100);
  const isa = sim.s.residents.find(x => x.name === 'Isa');
  sim.liftResident(isa.id);
  const loaded = Sim.load(defs, sim.save());
  assert.equal(loaded.s.residents.find(x => x.name === 'Isa').held, false);
});

// ---------- etape 2 : journees, besoins, pesticide, riviere, marchande ----------

const untilNight = sim => { while (!sim.s.report && !sim.s.over) sim.tick(); const r = sim.s.report; sim.s.report = null; return r; };

test('une journee dure le temps prevu, puis le bilan du soir arrive et le jour suivant commence', () => {
  const sim = Sim.newGame(defs, map);
  const ticks = defs.rules.day.realSeconds * 10;
  run(sim, ticks - 1);
  assert.equal(sim.s.report, null);
  assert.equal(sim.clock().day, 1);
  sim.tick();
  assert.ok(sim.s.report, 'le bilan est pret');
  assert.equal(sim.s.report.day, 1);
  assert.equal(sim.clock().day, 2);
  assert.equal(sim.clock().hour, defs.rules.day.startHour);
});

test('Call It a Night termine la journee tout de suite ; chacun mange dans l inventaire central', () => {
  const sim = Sim.newGame(defs, map);
  const before = sim.stock('flour');
  const rep = sim.endDay();
  assert.equal(rep.ate, sim.s.residents.length);
  assert.equal(sim.stock('flour'), before - rep.ate);
  assert.equal(sim.s.dayTick, 0);
});

test('sans nourriture ni eau, les villageois tombent malades puis meurent ; tout le monde mort = fin', () => {
  const sim = Sim.newGame(defs, map);
  const well = find(sim, 'well');
  sim.s.buildings = sim.s.buildings.filter(b => b !== well); sim.changed();
  find(sim, 'foodstore').inv.flour = 0;
  const field = find(sim, 'field'); field.fert = 0; // plus rien ne pousse
  let rep, days = 0;
  while (!sim.s.over && days < 20) { rep = sim.endDay(); days++; sim.s.report = null; }
  assert.ok(sim.s.over, 'la partie est perdue');
  assert.equal(sim.s.residents.length, 0);
  assert.equal(sim.s.graves.length, map.residents.length, 'une tombe par villageois');
  assert.ok(days <= 2, 'faim et soif ensemble tuent en deux nuits (' + days + ')');
  assert.equal(rep.deaths[0].cause, 'hunger');
  const after = sim.s.tick; sim.tick();
  assert.equal(sim.s.tick, after, 'plus rien ne bouge apres la fin');
});

test('le pesticide ruisselle et la pollution descend le courant : le puits en aval est touche, l amont reste propre', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field'), well = find(sim, 'well');
  const [, entryY] = sim.runoffTile(field);
  assert.ok(well.y > entryY, 'le puits de depart est en aval du champ');
  sim.put('barrel', 5);
  sim.setSpray(field.id, true);
  run(sim, 10 * 120); // deux minutes
  assert.ok(sim.waterOf(well) > defs.rules.needs.dirtyFrom, 'l eau du puits est polluee : ' + sim.waterOf(well));
  for (let y = 0; y < entryY; y++) for (let x = 0; x < sim.s.width; x++) assert.equal(sim.pollutionAt(x, y), 0, 'rien ne remonte le courant');
  // un puits deplace en amont donne de l eau propre
  assert.ok(sim.move(well.id, 13, 0).ok);
  assert.ok(sim.waterOf(well) <= defs.rules.needs.dirtyFrom);
});

test('le pesticide donne plus de rendement, coute un baril par jour, use la terre et rapporte moins a chaque dose', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field');
  const plain = sim.yieldOf(field);
  sim.put('barrel', 2);
  sim.setSpray(field.id, true);
  const first = sim.yieldOf(field);
  assert.ok(Math.abs(first / plain - (1 + defs.rules.field.sprayBonus)) < 1e-9, '+25 % la premiere journee');
  sim.endDay(); sim.endDay();
  assert.equal(field.doses, 2);
  assert.equal(sim.stock('barrel'), 0);
  assert.equal(field.fert, defs.rules.field.fertility - 2 * defs.rules.field.sprayFertilityLoss);
  assert.ok(sim.yieldOf(field) < first, 'chaque dose rapporte moins');
  const rep = sim.endDay(); // plus de baril : le pesticide s arrete
  assert.deepEqual(rep.stopped, [field.id]);
  assert.equal(field.spray, false);
});

test('la marchande taupe echange la farine contre des barils, ou refuse proprement', () => {
  const sim = Sim.newGame(defs, map);
  const T = defs.rules.trader;
  assert.equal(sim.trade().ok, false, 'pas de marchande le premier jour');
  sim.s.trader = { day: 1 };
  find(sim, 'foodstore').inv.flour = T.give.flour - 1;
  assert.equal(sim.trade().reason, 'trade.not_enough');
  find(sim, 'foodstore').inv.flour = T.give.flour + 2;
  assert.ok(sim.trade().ok);
  assert.equal(sim.stock('flour'), 2);
  assert.equal(sim.stock('barrel'), T.get.barrel);
  assert.equal(sim.s.trader, null, 'une seule offre');
  // elle revient tous les quelques jours
  find(sim, 'foodstore').inv.flour = 30; // assez pour que personne ne meure pendant le test
  let seen = 0;
  for (let d = 0; d < T.everyDays * 2; d++) { sim.endDay(); if (sim.s.trader) seen++; }
  assert.equal(seen, 2);
});

test('sauvegarder en pleine pollution puis recharger donne la meme suite, sur plusieurs jours', () => {
  const a = Sim.newGame(defs, map);
  a.put('barrel', 6);
  a.setSpray(find(a, 'field').id, true);
  run(a, 3100);
  const b = Sim.load(defs, a.save());
  run(a, 6000); run(b, 6000);
  assert.equal(b.save(), a.save());
});

test('une sauvegarde de l etape 1 se charge encore', () => {
  const old = JSON.parse(Sim.newGame(defs, map).save());
  old.version = 1;
  for (const k of ['day', 'dayTick', 'pollution', 'graves', 'trader', 'report', 'over']) delete old[k];
  for (const r of old.residents) delete r.health;
  for (const b of old.buildings) { delete b.fert; delete b.spray; delete b.doses; }
  old.tick = 1500;
  const sim = Sim.load(defs, JSON.stringify(old));
  assert.equal(sim.s.version, 2);
  assert.ok(sim.s.residents.every(r => r.health === defs.rules.needs.healthMax));
  run(sim, 100);
});
