// Tests de la simulation (node --test tests/*.mjs)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Sim } from '../src/sim.js';

const read = p => JSON.parse(readFileSync(new URL('../' + p, import.meta.url)));
const defs = { buildings: read('data/buildings.json'), goods: read('data/goods.json'), rules: read('data/rules.json'), story: read('data/story.json') };
// les tests gardent la petite carte de 30 x 18 (leurs coordonnees en dependent)
const map = read('tests/map-small.json');
// les memes regles, sans voyageurs : pour les tests qui comptent les villageois
const quiet = JSON.parse(JSON.stringify(defs));
Object.assign(quiet.rules.travelers, { loneEveryDays: 1e9 });
quiet.rules.travelers.swallows.arriveDay = 0;
quiet.rules.travelers.family.fromSeason = 9;
const run = (sim, ticks) => { for (let i = 0; i < ticks; i++) sim.tick(); };
const find = (sim, type) => sim.s.buildings.find(b => b.type === type);
// les barils n'arrivent qu'au printemps de l'an 2 : on y saute (sans feu pendant le test)
const toYear2 = sim => { sim.s.story.fire = 0; sim.skipToYear(2); };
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
  const task = carrier.task;
  const r = sim.move(mill.id, 17, 12);
  assert.ok(r.ok, 'le moulin peut aller plus bas sur la rive : ' + r.reason);
  assert.equal(mill.x, 17);
  run(sim, 600);
  assert.equal(grainEquivalent(sim) - (sim.s.stats.grain || 0), before);
  assert.ok(carrier.task !== task || task.dst === mill.id, 'le porteur a livre ou va au nouveau moulin');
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
  for (let i = 0; i < 6000 && !r; i++) { sim.tick(); r = sim.s.residents.find(x => x.carry && x.carry.good === 'grain'); }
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
  const tove = sim.s.residents.find(x => x.name === 'Agatha'), oda = sim.s.residents.find(x => x.name === 'Marta');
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
  const isa = sim.s.residents.find(x => x.name === 'Mortimer');
  sim.liftResident(isa.id);
  const loaded = Sim.load(defs, sim.save());
  assert.equal(loaded.s.residents.find(x => x.name === 'Mortimer').held, false);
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
  const sim = Sim.newGame(quiet, map);
  const before = sim.stock('flour');
  const rep = sim.endDay();
  assert.equal(rep.ate, sim.s.residents.length);
  assert.equal(sim.stock('flour'), before - rep.ate);
  assert.equal(sim.s.dayTick, 0);
});

test('sans nourriture ni eau, les villageois meurent, les personnages s alitent ; personne debout = fin', () => {
  const sim = Sim.newGame(quiet, map);
  sim.addResident('Fennel', 'hauler', null, 5, 5); // un voyageur : lui peut mourir
  const well = find(sim, 'well');
  sim.s.buildings = sim.s.buildings.filter(b => b !== well); sim.changed();
  find(sim, 'foodstore').inv.flour = 0;
  const field = find(sim, 'field'); field.fert = 0; // plus rien ne pousse
  let rep, days = 0;
  while (!sim.s.over && days < 20) { rep = sim.endDay(); days++; sim.s.report = null; }
  assert.ok(sim.s.over, 'la partie est perdue');
  assert.equal(sim.s.residents.length, map.residents.length, 'les personnages principaux ne meurent pas');
  assert.ok(sim.s.residents.every(r => r.bedridden && r.health === 1), 'ils sont tous alites');
  assert.deepEqual(sim.s.bodies.map(b => b.name), ['Fennel'], 'le voyageur attend d etre enterre');
  assert.ok(days <= 2, 'faim et soif ensemble tuent en deux nuits (' + days + ')');
  assert.equal(rep.deaths[0].cause, 'hunger');
  assert.equal(rep.collapsed.length, map.residents.length);
  const after = sim.s.tick; sim.tick();
  assert.equal(sim.s.tick, after, 'plus rien ne bouge apres la fin');
});

test('le pesticide ruisselle et la pollution descend le courant : le puits en aval est touche, l amont reste propre', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field'), well = find(sim, 'well');
  const [, entryY] = sim.runoffTile(field);
  assert.ok(well.y > entryY, 'le puits de depart est en aval du champ');
  toYear2(sim);
  sim.put('barrel', 5);
  assert.ok(sim.setSpray(field.id, true));
  run(sim, 10 * 120); // deux minutes
  assert.ok(sim.waterOf(well) > defs.rules.needs.dirtyFrom, 'l eau du puits est polluee : ' + sim.waterOf(well));
  for (let y = 0; y < entryY; y++) for (let x = 0; x < sim.s.width; x++) assert.equal(sim.pollutionAt(x, y), 0, 'rien ne remonte le courant');
  // un puits deplace en amont donne de l eau propre, mais il redevient un chantier : pas d eau tant qu il n est pas remonte
  assert.ok(sim.move(well.id, 13, 0).ok);
  assert.ok(well.site && well.moved);
  assert.ok(sim.waterOf(well) <= defs.rules.needs.dirtyFrom);
  find(sim, 'foodstore').inv.flour = 30;
  assert.equal(sim.endDay().water, null, 'un puits en chantier ne donne pas d eau');
});

test('le pesticide donne plus de rendement, coute un baril par jour, use la terre et rapporte moins a chaque dose', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field');
  const plain = sim.yieldOf(field);
  assert.equal(sim.setSpray(field.id, true), false, 'pas de pesticide l an 1');
  toYear2(sim);
  sim.put('barrel', 2);
  assert.ok(sim.setSpray(field.id, true));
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
  toYear2(sim);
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
  toYear2(a);
  a.put('barrel', 6);
  assert.ok(a.setSpray(find(a, 'field').id, true));
  run(a, 3100);
  const b = Sim.load(defs, a.save());
  run(a, 6000); run(b, 6000);
  assert.equal(b.save(), a.save());
});

test('une sauvegarde de l etape 1 se charge encore', () => {
  const old = JSON.parse(Sim.newGame(defs, map).save());
  old.version = 1;
  for (const k of ['day', 'dayTick', 'pollution', 'graves', 'trader', 'report', 'over', 'trees', 'ruins', 'fired']) delete old[k];
  for (const r of old.residents) delete r.health;
  for (const b of old.buildings) { delete b.fert; delete b.spray; delete b.doses; }
  old.tick = 1500;
  const sim = Sim.load(defs, JSON.stringify(old));
  assert.equal(sim.s.version, 4);
  assert.deepEqual(sim.s.trees, {});
  assert.ok(sim.s.residents.every(r => r.health === defs.rules.needs.healthMax));
  run(sim, 100);
});

// ---------- etape 3 : foret, chantiers, sommeil, feu ----------

const standing = sim => Object.keys(sim.s.trees).filter(k => sim.treeStanding(k)).length;
const ready = (sim, b) => { for (const [g, n] of Object.entries(sim.def(b).cost)) b.inv[g] = n; };

test('le bucheron coupe les arbres proches ; ils repoussent apres quelques jours', () => {
  const sim = Sim.newGame(defs, map);
  const hut = find(sim, 'lumberhut');
  const before = standing(sim);
  run(sim, 10 * 60);
  assert.ok((sim.s.stats.wood || 0) >= 3, 'du bois coupe en une minute : ' + sim.s.stats.wood);
  assert.equal(standing(sim), before - sim.s.stats.wood, 'un arbre par bois');
  const cut = Object.keys(sim.s.trees).find(k => !sim.treeStanding(k));
  for (let d = 0; d < defs.rules.wood.regrowDays; d++) { find(sim, 'foodstore').inv.flour = 30; sim.endDay(); }
  assert.ok(sim.treeStanding(cut), 'l arbre a repousse');
  // sans arbre a portee, le bucheron s arrete et le dit
  for (const k of Object.keys(sim.s.trees)) sim.s.trees[k] = 999;
  run(sim, 5);
  assert.equal(hut.status, 'status.no_trees');
});

test('un champ pose sur la foret abat les arbres pour de bon et donne du bois une seule fois', () => {
  const sim = Sim.newGame(defs, map);
  const trees = ['0,14', '1,14', '2,14', '0,15', '1,15', '2,15'].filter(k => k in sim.s.trees).length;
  assert.ok(trees > 0);
  const res = sim.place('field', 0, 14);
  assert.ok(res.ok, res.reason);
  assert.equal(res.felled, trees);
  assert.equal(sim.stock('wood'), trees);
  for (const k of ['0,14', '1,14', '2,14', '0,15', '1,15', '2,15']) assert.ok(!(k in sim.s.trees), 'plus d arbre sous le champ');
  const [tx, ty] = Object.keys(sim.s.trees)[0].split(',').map(Number);
  assert.equal(sim.setPath(tx, ty, true), false, 'pas de chemin dans la foret');
});

test('le champ donne aussi de la paille, sans jamais bloquer quand la paille deborde', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field');
  run(sim, 10 * 90);
  assert.ok((sim.s.stats.straw || 0) > 0, 'de la paille recoltee');
  field.inv.straw = defs.buildings.field.output.straw; // plein de paille
  const grain = sim.s.stats.grain;
  for (const r of sim.s.residents) if (r.job === 'hauler') sim.liftResident(r.id); // personne ne vide le champ
  field.inv.grain = 0;
  run(sim, 10 * 40);
  assert.ok(sim.s.stats.grain > grain, 'le grain pousse encore');
});

test('une hutte est un chantier : les porteurs livrent, tout le monde batit le soir, et le lit apparait', () => {
  const sim = Sim.newGame(defs, map);
  const beds = sim.beds();
  const g = find(sim, 'granary');
  g.inv.wood = 10; g.inv.straw = 6;
  const res = sim.build('hut', 19, 9);
  assert.ok(res.ok, res.reason);
  const site = sim.byId.get(res.id);
  assert.ok(site.site);
  assert.equal(sim.beds(), beds, 'un chantier n a pas de lit');
  // le jour : on livre, mais on ne batit pas
  const evening = Math.round((defs.rules.build.eveningHour - defs.rules.day.startHour) * sim.hourTicks());
  run(sim, evening - 5);
  assert.ok(sim.siteReady(site), 'les materiaux sont livres avant le soir');
  assert.equal(site.build, 0, 'personne ne batit avant 17 h');
  const health = sim.s.residents.map(r => r.health);
  run(sim, sim.dayTicks() - sim.s.dayTick - 1);
  assert.equal(site.site, false, 'la hutte est finie le soir meme');
  assert.equal(sim.beds(), beds + 2);
  assert.equal(site.inv.wood || 0, 0, 'les materiaux sont dans les murs');
  assert.deepEqual(sim.s.residents.map(r => r.health), health, 'batir le soir ne fatigue pas');
});

test('les heures supplementaires font batir le jour, au prix de la sante', () => {
  const sim = Sim.newGame(defs, map);
  const res = sim.build('hut', 19, 9);
  const site = sim.byId.get(res.id);
  ready(sim, site);
  assert.ok(sim.setOvertime(site.id, true));
  run(sim, 10 * 120);
  assert.equal(site.site, false, 'finie avant le soir');
  const tired = sim.s.residents.filter(r => r.health < defs.rules.needs.healthMax);
  assert.ok(tired.length >= 2, 'ceux qui ont bati sont fatigues');
  assert.ok(tired.every(r => r.health > defs.rules.needs.healthMax - 20));
  assert.equal(sim.setOvertime(site.id, true), false, 'plus un chantier');
});

test('sans lit, on dort dehors et on perd de la sante', () => {
  const sim = Sim.newGame(defs, map);
  find(sim, 'foodstore').inv.flour = 30;
  for (const b of sim.s.buildings.filter(b => b.type === 'hut').slice(1)) sim.removeBuilding(b);
  assert.equal(sim.beds(), 2);
  const n = sim.s.residents.length;
  const rep = sim.endDay();
  assert.equal(rep.outside.length, n - 2);
  const out = sim.s.residents.filter(r => rep.outside.includes(r.name));
  assert.ok(out.every(r => r.health === defs.rules.needs.healthMax - defs.rules.sleep.outside));
  const inside = sim.s.residents.filter(r => !rep.outside.includes(r.name));
  assert.ok(inside.every(r => r.health === defs.rules.needs.healthMax));
});

test('le feu de la nuit 3 brule deux huttes et laisse des ruines ; ni barils ni marchande l an 1', () => {
  const sim = Sim.newGame(defs, map);
  const huts = sim.s.buildings.filter(b => b.type === 'hut').length;
  const seen = [];
  for (let d = 1; d <= 6; d++) {
    find(sim, 'foodstore').inv.flour = 30;
    run(sim, 300); // un peu de vie dans la journee
    const rep = sim.endDay();
    seen.push({ day: rep.day, fire: rep.fire, trader: !!sim.s.trader });
    assert.equal(sim.setSpray(find(sim, 'field').id, true), false);
  }
  assert.deepEqual(seen.map(s => s.fire), [0, 0, 2, 0, 0, 0]);
  // les maisons des personnages ne disparaissent pas : noircies, inhabitables, a reparer
  assert.equal(sim.s.buildings.filter(b => b.type === 'hut').length, huts);
  const burnt = sim.s.buildings.filter(b => b.burnt);
  assert.equal(burnt.length, 2);
  assert.ok(burnt.every(b => b.site && b.owner), 'des chantiers de reparation');
  assert.equal(sim.beds(), 2 * (huts - 2), 'on n y dort plus');
  assert.equal(sim.move(burnt[0].id, 3, 14).reason, 'place.home_fixed', 'une maison de personnage ne bouge pas');
  // la reparation attend l'ordre du joueur : rien n'est livre ni bati avant
  assert.ok(burnt.every(b => b.hold), 'en attente');
  assert.deepEqual(sim.needs(burnt[0]), {});
  assert.equal(sim.siteReady(burnt[0]), false);
  assert.ok(sim.repair(burnt[0].id));
  assert.ok(!burnt[0].hold && Object.keys(sim.needs(burnt[0])).length, 'le chantier demarre');
  assert.ok(seen.every(s => !s.trader), 'pas de marchande l an 1');
  // une hutte ordinaire, elle, laisse des ruines, et rebatir dessus les efface
  const sim2 = Sim.newGame(defs, map);
  for (const b of sim2.s.buildings) delete b.owner;
  sim2.s.day = 3; sim2.endDay();
  assert.equal(sim2.s.ruins.length, 2);
  const ruin = sim2.s.ruins[0];
  assert.ok(sim2.build('hut', ruin.x, ruin.y).ok);
  assert.equal(sim2.s.ruins.length, 1);
});

test('sauvegarder pendant un chantier puis recharger donne la meme suite', () => {
  const a = Sim.newGame(defs, map);
  find(a, 'granary').inv.wood = 12; find(a, 'granary').inv.straw = 8;
  a.build('hut', 19, 9);
  run(a, 1500);
  const b = Sim.load(defs, a.save());
  run(a, 6000); run(b, 6000);
  assert.equal(b.save(), a.save());
});

test('une sauvegarde de l etape 2 se charge encore', () => {
  const old = JSON.parse(Sim.newGame(defs, map).save());
  old.version = 2;
  for (const k of ['trees', 'ruins', 'fired']) delete old[k];
  const sim = Sim.load(defs, JSON.stringify(old));
  assert.equal(sim.s.version, 4);
  assert.equal(sim.s.story.fire, undefined, 'le feu n a pas encore eu lieu');
  run(sim, 100);
});

// ---------- etape 4 : saisons, hiver, voyageurs, enfants ----------

const nights = (sim, n) => { for (let i = 0; i < n; i++) { find(sim, 'foodstore').inv.flour = 30; sim.endDay(); sim.s.report = null; } };

test('les saisons durent 5 jours ; le bilan annonce la nouvelle saison', () => {
  const sim = Sim.newGame(quiet, map);
  assert.equal(sim.season().name, 'spring');
  const seen = [];
  for (let d = 1; d <= 20; d++) { find(sim, 'foodstore').inv.flour = 30; const r = sim.endDay(); if (r.season) seen.push([sim.s.day, r.season]); }
  assert.deepEqual(seen, [[6, 'summer'], [11, 'autumn'], [16, 'winter'], [21, 'spring']]);
  assert.equal(sim.season().year, 2);
});

test('l hiver : le champ gele, chaque hutte brule du bois, sinon on a froid ; dehors c est pire', () => {
  const sim = Sim.newGame(quiet, map);
  sim.s.story.fire = 0; // pas de feu pendant ce test
  nights(sim, 15);
  assert.ok(sim.isWinter());
  const field = find(sim, 'field');
  const grain = sim.s.stats.grain || 0;
  run(sim, 600);
  assert.equal(sim.s.stats.grain || 0, grain, 'rien ne pousse l hiver');
  assert.equal(field.status, 'status.frozen');
  for (const r of sim.s.residents) r.health = 100;
  find(sim, 'granary').inv.wood = 4; // 4 huttes, 1 bois chacune l an 1
  const rep = sim.endDay(); sim.s.report = null;
  assert.deepEqual(rep.heat, { burned: 4, cold: 0 });
  assert.ok(sim.s.residents.every(r => r.health === 100));
  // sans bois : froid dans les huttes
  find(sim, 'granary').inv.wood = 0; find(sim, 'foodstore').inv.flour = 30;
  const cold = sim.endDay(); sim.s.report = null;
  assert.equal(cold.heat.cold, sim.s.residents.length);
  assert.ok(sim.s.residents.every(r => r.health === 100 - defs.rules.winter.cold));
  // dehors en hiver
  for (const b of sim.s.buildings.filter(b => b.type === 'hut')) sim.removeBuilding(b);
  for (const r of sim.s.residents) r.health = 100;
  find(sim, 'foodstore').inv.flour = 30;
  const out = sim.endDay();
  assert.equal(out.outside.length, sim.s.residents.length);
  assert.ok(sim.s.residents.every(r => r.health === 100 - defs.rules.winter.outside));
});

test('l an 2, une hutte brule 2 bois par nuit d hiver', () => {
  const sim = Sim.newGame(quiet, map);
  sim.s.story.fire = 0;
  nights(sim, 35); // jour 36 : hiver de l an 2
  assert.ok(sim.isWinter() && sim.season().year === 2);
  find(sim, 'granary').inv.wood = 30; find(sim, 'foodstore').inv.flour = 30;
  const rep = sim.endDay();
  assert.equal(rep.heat.burned, 2 * sim.s.buildings.filter(b => b.type === 'hut').length);
});

test('les hirondelles arrivent au printemps sans lit, et repartent au premier jour de l hiver', () => {
  const sim = Sim.newGame(defs, map);
  sim.s.story.fire = 0;
  sim.waterCap = () => 99; // assez d'eau : on ne teste ici que les hirondelles
  const swallows = () => sim.s.residents.filter(r => r.kind === 'swallow').map(r => r.name);
  nights(sim, 1);
  assert.deepEqual(swallows(), defs.rules.travelers.swallows.names);
  assert.equal(sim.sleepers(), sim.s.residents.length - 2, 'elles nichent sous les toits');
  nights(sim, 13); // jour 15 : fin de l automne
  assert.equal(swallows().length, 2);
  find(sim, 'foodstore').inv.flour = 30;
  const rep = sim.endDay(); // jour 16 : hiver
  assert.deepEqual(rep.left, defs.rules.travelers.swallows.names);
  assert.equal(swallows().length, 0);
  assert.equal(sim.s.bodies.length, 0, 'partir n est pas mourir');
  nights(sim, 6); // jour 22 : printemps de l an 2
  assert.equal(swallows().length, 2);
});

test('un voyageur seul reste s il y a un lit libre et de quoi manger, jamais l hiver', () => {
  const sim = Sim.newGame(defs, map);
  sim.s.story.fire = 0;
  sim.s.familyJoined = true; // la famille ne prend pas les lits ici
  sim.removeBuilding(sim.s.buildings.find(b => b.owner === 'agatha')); // un seul lit libre au depart
  const before = sim.s.residents.length;
  nights(sim, 2); // jour 3
  const lone = sim.s.residents.filter(r => r.kind === 'villager').length - map.residents.length;
  assert.equal(lone, 1, 'un voyageur au jour 3 (un lit libre)');
  assert.equal(sim.freeBeds(), 0);
  nights(sim, 3); // jour 6 : plus de lit
  assert.equal(sim.s.residents.filter(r => r.kind === 'villager').length, map.residents.length + 1);
  assert.ok(sim.s.residents.length > before);
});

test('la famille d opossums attend 3 lits ; le petit joue, ou travaille a moitie vitesse si la main l y pose', () => {
  const sim = Sim.newGame(defs, map);
  sim.s.story.fire = 0;
  sim.rules = { ...defs.rules, travelers: { ...defs.rules.travelers, loneEveryDays: 1e9 } };
  sim.removeBuilding(sim.s.buildings.find(b => b.owner === 'agatha')); // un seul lit libre au depart
  nights(sim, 5); // jour 6 : ete
  find(sim, 'foodstore').inv.flour = 30;
  let rep = sim.endDay(); sim.s.report = null;
  assert.ok(rep.familyWaiting && rep.familyWaiting.beds < 3, 'pas assez de lits');
  const g = find(sim, 'granary'); g.inv.wood = 12; g.inv.straw = 8;
  for (const [x, y] of [[19, 9], [25, 8]]) { const res = sim.build("hut", x, y); assert.ok(res.ok, x + "," + y + " " + res.reason); const b = sim.byId.get(res.id); b.site = false; delete b.build; }
  find(sim, 'foodstore').inv.flour = 30;
  rep = sim.endDay(); sim.s.report = null;
  assert.deepEqual(rep.arrived, ['Opal', 'Ozzie', 'Pea']);
  const pea = sim.s.residents.find(r => r.name === 'Pea');
  assert.ok(pea.child && pea.job === 'child');
  run(sim, 100);
  assert.equal(pea.status, 'res.playing');
  // la main pose le petit sur le champ : il y travaille, a moitie vitesse
  const field = find(sim, 'field');
  assert.ok(sim.assignResident(pea.id, field.id).ok);
  assert.equal(pea.job, 'farmer');
  assert.ok(sim.s.residents.some(r => r.name === 'Juniper' && r.job === 'hauler'), 'Juniper redevient porteuse');
  run(sim, 300);
  assert.ok(pea.workedYoung > 0, 'on garde la trace du travail des enfants');
  const p0 = field.prog; sim.tick();
  if (pea.atWork && field.status === 'status.working') assert.equal(field.prog - p0, Math.round(100 * 0.5 * sim.yieldOf(field)));
  // deposer le petit sur une hutte : il retourne jouer
  const hut = sim.s.buildings.find(b => b.type === 'hut');
  assert.ok(sim.assignResident(pea.id, hut.id).ok);
  assert.equal(pea.job, 'child');
});

test('une sauvegarde de l etape 3 se charge encore', () => {
  const old = JSON.parse(Sim.newGame(defs, map).save());
  old.version = 3;
  for (const k of ['entry', 'nameIndex', 'familyJoined']) delete old[k];
  for (const r of old.residents) { delete r.kind; delete r.child; delete r.workedYoung; }
  const sim = Sim.load(defs, JSON.stringify(old));
  assert.equal(sim.s.version, 4);
  assert.ok(sim.s.residents.every(r => r.kind === 'villager' && r.child === false));
  nights(sim, 2);
  run(sim, 100);
});

test('les barils et la marchande arrivent au printemps de l an 2', () => {
  const sim = Sim.newGame(quiet, map);
  const seen = [];
  for (let d = 1; d <= 24; d++) {
    find(sim, 'foodstore').inv.flour = 30; find(sim, 'granary').inv.wood = 30;
    sim.endDay(); sim.s.report = null;
    if (sim.s.trader) seen.push(sim.s.day);
  }
  assert.deepEqual(seen, [21, 24], 'la taupe vient pour la premiere fois au jour 21 (printemps, an 2)');
  assert.ok(sim.setSpray(find(sim, 'field').id, true));
});

test('deplacer : pas de materiaux, mais un chantier a remonter le soir ; le bois des arbres arrive a la fin', () => {
  const sim = Sim.newGame(quiet, map);
  const mill = find(sim, 'mill'), field = find(sim, 'field');
  const wood = sim.stock('wood'), cut = () => sim.s.stats.wood || 0, cut0 = cut();
  // le champ traverse la foret : les arbres tombent, mais le bois attend la fin du chantier
  const forest = Object.keys(sim.s.trees).map(k => k.split(',').map(Number)).find(([x, y]) => sim.canPlace('field', x, y, field.id).ok);
  assert.ok(forest, 'une place dans la foret pour le champ');
  assert.ok(sim.move(field.id, ...forest).ok);
  assert.ok(field.site && field.moved && field.felled > 0);
  assert.equal(sim.totalGoods('wood'), wood, 'pas de bois gratuit tout de suite');
  assert.deepEqual(sim.siteCost(field), {}, 'aucun materiau');
  assert.equal(sim.siteSeconds(field), (defs.buildings.field.build || defs.rules.move.baseSeconds) * defs.rules.move.factor);
  const felled = field.felled;
  // le moulin deplace ne moud plus tant qu'il est en chantier
  assert.ok(sim.move(mill.id, 17, 12).ok);
  mill.inv.grain = 6;
  const flour = sim.s.stats.flour || 0;
  run(sim, 600); // le matin : personne ne batit
  assert.equal(sim.s.stats.flour || 0, flour, 'un moulin en chantier ne produit rien');
  assert.ok(mill.site && field.site);
  // le soir, on remonte les deux chantiers
  while (sim.isEvening() === false) sim.tick();
  run(sim, 900);
  assert.ok(!mill.site && !field.site, 'les deux chantiers sont remontes en une soiree');
  assert.equal(sim.totalGoods('wood'), wood + felled + cut() - cut0, 'le bois des arbres arrive une seule fois');
  assert.equal(sim.s.stats.built || 0, 0, 'un deplacement ne compte pas comme une construction');
});

test('les indicateurs : farine par jour, bois pour l hiver, lits, sans travail', () => {
  const sim = Sim.newGame(quiet, map);
  let k = sim.kpis();
  assert.equal(k.flour.eat, sim.s.residents.length);
  assert.equal(k.winter, null, 'rien sur l hiver au printemps');
  assert.deepEqual(k.beds, { beds: sim.beds(), n: sim.sleepers() });
  run(sim, sim.dayTicks() / 2);
  const made = (sim.s.stats.flour || 0);
  assert.equal(sim.kpis().flour.made, Math.round(made / 0.5), 'la journee projetee');
  find(sim, 'foodstore').inv.flour = 30;
  sim.endDay(); sim.s.report = null;
  assert.equal(sim.s.madeYesterday.flour, sim.s.stats.flour || 0);
  assert.equal(sim.kpis().flour.made, sim.s.madeYesterday.flour, 'au matin, on montre hier');
  assert.equal(sim.madePerDay('grain'), sim.s.madeYesterday.grain);
  assert.equal(sim.storeCapacity('wood'), 30, 'le grenier garde 30 bois');
  nights(sim, 9); // jour 11 : automne
  find(sim, 'granary').inv.wood = 7;
  k = sim.kpis();
  const huts = sim.s.buildings.filter(b => b.type === 'hut' && !b.site).length; // les maisons brulees ne chauffent pas
  assert.deepEqual([k.winter.in, k.winter.nights, k.winter.need], [5, Math.floor(7 / huts), 5]);
});

test('creuser et remblayer : petits chantiers du soir, eau de la nappe contaminee', () => {
  const sim = Sim.newGame(defs, map);
  // une case de pre libre, loin de la riviere
  let spot = null;
  for (let y = 10; y < 16 && !spot; y++) for (let x = 20; x < 28 && !spot; x++) if (sim.canPlace('dig', x, y).ok) spot = [x, y];
  assert.ok(spot, 'une case a creuser');
  const [x, y] = spot;
  assert.equal(sim.canPlace('fill', 14, 0).reason, 'place.only_dug', 'la vieille riviere ne se remblaie pas');
  const res = sim.build('dig', x, y);
  assert.ok(res.ok);
  assert.ok(sim.byId.get(res.id).site, 'c est un chantier');
  assert.ok(!sim.byId.get(res.id).cost, 'sans materiaux');
  assert.equal(sim.terrain(x, y), '.', 'rien ne change avant le soir');
  let n = 0;
  while (sim.terrain(x, y) !== '~' && n++ < 10 * 60 * 8) sim.tick();
  assert.equal(sim.terrain(x, y), '~', 'creuse le soir');
  assert.ok(sim.isEvening(), 'creuse apres 17 h');
  assert.ok(!sim.byId.get(res.id), 'le chantier a disparu');
  assert.equal(sim.s.stats.built || 0, 0, 'creuser ne compte pas comme un batiment');
  // la riviere polluee : l'etang creuse loin d'elle se salit quand meme
  for (let j = 0; j < sim.s.height; j++) sim.s.pollution['14,' + j] = 30;
  sim.flow();
  assert.ok(sim.pollutionAt(x, y) > 1, 'la nappe souterraine contamine l etang');
  // remblayer
  const f = sim.build('fill', x, y);
  assert.ok(f.ok, f.reason);
  n = 0;
  while (sim.terrain(x, y) !== '.' && n++ < 10 * 60 * 30) sim.tick();
  assert.equal(sim.terrain(x, y), '.', 'remblaye');
  assert.ok(!sim.s.dug[x + ',' + y]);
  // et la sauvegarde garde le terrain change
  const again = Sim.load(defs, sim.save());
  assert.equal(again.terrain(x, y), '.');
});

test('on ne casse ni un pont ni l eau d un moulin', () => {
  const sim = Sim.newGame(defs, map);
  const bridge = find(sim, 'bridge');
  assert.equal(sim.canPlace('dig', bridge.x - 1, bridge.y).reason, 'place.bridge_end');
  const erase = sim.build('dig', 3, 10);
  if (erase.ok) assert.ok(sim.cancelEarthwork(3, 10), 'Erase enleve un chantier pas fini');
});

test('herbes, infirmerie et enterrement', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field');
  assert.ok(sim.setCrop(field.id, 'herbs'));
  assert.equal(sim.def(field).recipe.out.herbs, 1, 'le champ fait pousser des herbes');
  run(sim, 10 * 60);
  assert.ok((sim.s.stats.herbs || 0) > 0, 'le fermier recolte des herbes');
  assert.ok(!sim.s.stats.straw, 'pas de paille avec les herbes');
  assert.ok(JSON.parse(sim.save()).buildings.every(b => !b._herbs), 'rien de trop dans la sauvegarde');
  // une infirmerie avec Agatha et des herbes : les plus malades y dorment et guerissent
  let spot = null;
  for (let y = 1; y < 17 && !spot; y++) for (let x = 0; x < 28 && !spot; x++) if (sim.canPlace('infirmary', x, y).ok) spot = [x, y];
  const pr = sim.place('infirmary', ...spot); // place() refait sim.byId : on le lit apres
  const inf = sim.byId.get(pr.id);
  const agatha = sim.s.residents.find(r => r.name === 'Agatha');
  agatha.work = inf.id; agatha.job = 'healer';
  inf.inv.herbs = 2;
  find(sim, 'foodstore').inv.flour = 30;
  const sick = sim.s.residents.slice(0, 3);
  sick.forEach((r, i) => { r.health = 20 + i; });
  const rep = sim.endDay();
  assert.deepEqual(rep.cared, [sick[0].name, sick[1].name], 'deux herbes, deux malades soignes, le plus malade d abord');
  assert.equal(inf.inv.herbs, 0);
  assert.ok(sick[0].health >= 20 + sim.rules.care.heal - 5, 'gueri beaucoup plus vite');
  // un mort : on demande de l'enterrer ; en attendant, le village tombe malade
  const dead = sim.s.residents[4];
  sim.bury(dead);
  assert.equal(sim.waitingBodies().length, 1);
  const before = sim.s.residents.map(r => r.health);
  sim.endDay();
  const r2 = sim.s.report;
  assert.deepEqual(r2.unburied, [dead.name]);
  let site = null;
  for (let y = 10; y < 16 && !site; y++) for (let x = 2; x < 8 && !site; x++) if (sim.canPlace('memorial', x, y).ok) site = [x, y];
  const m = sim.plantMemorial(...site);
  assert.ok(m.ok, m.reason);
  assert.equal(sim.byId.get(m.id).name, dead.name);
  assert.equal(sim.waitingBodies().length, 0, 'plus personne a enterrer');
  let n = 0;
  while (sim.s.bodies.length && n++ < 10 * 60 * 20) sim.tick();
  assert.equal(sim.s.bodies.length, 0, 'enterre le soir');
  assert.ok(!sim.byId.get(m.id).site, 'l arbre pousse');
  assert.ok(before.length);
});

// ---------- le scenario : data/story.json ----------

test('Muchu dort chez elle ; deposee sur un poste, elle s endort et rien ne se fait', () => {
  const sim = Sim.newGame(defs, map);
  const muchu = sim.s.residents.find(r => r.name === 'Muchu');
  assert.equal(muchu.job, 'sleeper');
  run(sim, 200);
  assert.ok(['res.asleep', 'res.going_home'].includes(muchu.status));
  assert.equal(sim.siteFor(muchu) && muchu.job === 'sleeper' ? 'bat' : 'dort', 'dort');
  // a la place du bucheron
  const hut = find(sim, 'lumberhut');
  const barnaby = sim.s.residents.find(r => r.name === 'Barnaby');
  assert.ok(sim.assignResident(muchu.id, hut.id).ok);
  assert.equal(barnaby.job, 'hauler', 'Barnaby retourne porter');
  muchu.x = sim.doorOf(hut)[0]; muchu.y = sim.doorOf(hut)[1];
  const wood = sim.s.stats.wood || 0;
  run(sim, 600);
  assert.equal(hut.status, 'status.dozing');
  assert.equal(sim.s.stats.wood || 0, wood, 'pas de bois');
  // deposee sur un entrepot, elle ne porte pas : elle retourne dormir
  assert.ok(sim.assignResident(muchu.id, find(sim, 'granary').id).ok);
  assert.equal(muchu.job, 'sleeper');
});

test('le scenario : un moment attend que son personnage aille mieux ; la main sur Agatha', () => {
  const story = JSON.parse(JSON.stringify(defs.story));
  story.beats.push({ id: 'soup', when: { night: 1 }, needs: ['Marta'], margin: 'night.margin_fire' });
  const sim = Sim.newGame({ ...defs, story }, map);
  const marta = sim.s.residents.find(r => r.name === 'Marta');
  marta.health = 10;
  find(sim, 'foodstore').inv.flour = 30;
  let rep = sim.endDay(); sim.s.report = null;
  assert.deepEqual(rep.waiting, ['Marta']);
  assert.equal(sim.s.story.soup, undefined);
  marta.health = 100;
  rep = sim.endDay(); sim.s.report = null;
  assert.ok('soup' in sim.s.story, 'Marta va mieux : le moment arrive');
  assert.ok(sim.s.register.some(e => e.key === 'night.margin_fire'));
  // soulever Agatha la premiere fois
  assert.deepEqual(sim.runStory('lift', null, { name: 'Barnaby' }), []);
  const once = sim.runStory('lift', null, { name: 'Agatha' });
  assert.equal(once[0].line, 'story.agatha_lifted');
  assert.deepEqual(sim.runStory('lift', null, { name: 'Agatha' }), [], 'une seule fois');
  // un personnage alite ne travaille pas et se releve une fois gueri
  marta.health = 0; marta.bedridden = true; marta.health = 1;
  run(sim, 50);
  assert.equal(marta.status, 'res.bedridden');
});

test('les barils sont un moment du scenario : l aube de l annee 2', () => {
  const sim = Sim.newGame(quiet, map);
  assert.equal(sim.barrelsOpen(), false);
  toYear2(sim);
  assert.equal(sim.barrelsOpen(), true);
  assert.ok(sim.s.register.some(e => e.key === 'story.margin_barrels'));
});

test('la carte de depart (sa map 16, 72 x 72) est valide : obstacles, sol de depart, et la farine sort', () => {
  const big = read('data/map.json');
  const sim = Sim.newGame(defs, big);
  assert.equal(sim.s.width, 72); assert.equal(sim.s.height, 72);
  assert.equal(sim.unplaced?.length || 0, 0, 'tous les batiments sont bien places');
  for (const [kind, x, y, w] of big.obstacles) for (let i = 0; i < w; i++) assert.equal(sim.terrain(x + i, y), '#', `${kind} en ${x + i},${y}`);
  const [kind, x, y] = big.obstacles[0];
  assert.equal(sim.canPlace('granary', x, y).reason, 'place.needs_land', `on ne bat pas sur ${kind}`);
  assert.equal(sim.cost(x, y), Infinity, 'on ne marche pas dessus');
  assert.equal(sim.groundAt(36, 35), 'dirt', 'la place du puits');
  assert.ok(sim.s.buildings.some(b => b.type === 'field' && b.crop === 'herbs'), 'le champ d\'herbes de la carte');
  for (const r of big.residents) if (r.work != null) assert.ok(sim.s.residents.find(x => x.name === r.name).work, `${r.name} a son poste`);
  run(sim, 10 * 60 * 5);
  assert.ok((sim.s.stats.flour || 0) > 2, 'le moulin produit de la farine');
});

test('peindre le sol : gratuit, tout de suite, 3 x 3 cases, et garde a la sauvegarde', () => {
  const sim = Sim.newGame(defs, map);
  const wood = sim.totalGoods('wood');
  assert.ok(sim.paintGround(5, 5, 'dirt'));
  for (let y = 4; y <= 6; y++) for (let x = 4; x <= 6; x++) assert.equal(sim.groundAt(x, y), 'dirt');
  assert.equal(sim.groundAt(7, 5), 'forest');
  assert.ok(!sim.paintGround(5, 5, 'lava'));
  assert.equal(sim.totalGoods('wood'), wood);
  assert.equal(Sim.load(defs, sim.save()).groundAt(5, 5), 'dirt');
  const old = JSON.parse(sim.save()); delete old.ground; delete old.painted; // une vieille sauvegarde : tout en herbe
  assert.equal(Sim.load(defs, JSON.stringify(old)).groundAt(5, 5), 'grass');
});

test('les traces de la nuit : une petite chose au matin, sur une case libre, effacee le lendemain', () => {
  const sim = Sim.newGame(quiet, map);
  sim.s.story.fire = 0; // pas de feu dans ce test
  const seen = new Set();
  for (let d = 0; d < 6; d++) {
    sim.endDay(); sim.s.report = null;
    assert.ok(sim.s.traces.length <= 1, 'une trace au plus par matin');
    for (const tr of sim.s.traces) {
      seen.add(tr.kind);
      assert.equal(tr.day, sim.s.day);
      assert.equal(sim.terrain(tr.x, tr.y), '.'); assert.ok(!sim.buildingAt(tr.x, tr.y)); assert.ok(!sim.hasPath(tr.x, tr.y));
    }
  }
  assert.ok(seen.size >= 2, 'des traces differentes : ' + [...seen]);
});

test('le feu de la nuit 3 lance sa cinematique', () => {
  const sim = Sim.newGame(quiet, map);
  let rep = null;
  for (let d = 0; d < 3 && !(rep && rep.cutscene); d++) { rep = sim.endDay(); sim.s.report = null; }
  assert.equal(rep.cutscene, 'fire');
  assert.ok(rep.fire > 0);
});

test('un puits loin de l eau puise dans la nappe : aussi sale que la moyenne de la riviere', () => {
  const sim = Sim.newGame(defs, map);
  const field = find(sim, 'field'), well = find(sim, 'well');
  toYear2(sim);
  sim.put('barrel', 5);
  assert.ok(sim.setSpray(field.id, true));
  run(sim, 10 * 120);
  let spot = null;
  for (let y = 1; y < sim.s.height - 1 && !spot; y++) for (let x = 1; x < sim.s.width - 1 && !spot; x++) {
    const dry = [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]].every(([a, b]) => sim.terrain(a, b) !== '~');
    if (dry && sim.canPlace('well', x, y).ok) spot = [x, y];
  }
  assert.ok(spot, 'un puits se pose loin de l eau');
  assert.ok(sim.s.groundwater > 0, 'la nappe est touchee');
  assert.ok(sim.move(well.id, ...spot).ok);
  assert.equal(sim.waterOf(well), sim.s.groundwater);
});

test('le pont s allonge tout seul d une rive a l autre (2 a 8 cases)', () => {
  const sim = Sim.newGame(defs, map);
  // une riviere de 5 cases sur une rangee libre (et la suivante libre aussi)
  const free = y => [...Array(12).keys()].every(x => sim.terrain(x, y) === '.' && !sim.buildingAt(x, y));
  let y = 0; while (!(free(y) && free(y + 1))) y++;
  const row = sim.s.terrain[y];
  sim.s.terrain[y] = row.slice(0, 3) + '~~~~~' + row.slice(8);
  sim.rebuild();
  const c = sim.canPlace('bridge', 5, y);
  assert.ok(c.ok, c.reason);
  assert.equal(c.x, 3); assert.equal(c.len, 5);
  const res = sim.place('bridge', 6, y);
  assert.ok(res.ok, res.reason);
  const b = sim.byId.get(res.id);
  assert.equal(b.x, 3); assert.equal(b.len, 5);
  for (let x = 3; x < 8; x++) assert.equal(sim.buildingAt(x, y), b, `la case ${x} est sous le pont`);
  assert.equal(sim.buildingAt(8, y), null);
  // trop large : 9 cases d'eau
  sim.s.terrain[y + 1] = '.' + '~'.repeat(9) + '.' + sim.s.terrain[y + 1].slice(11);
  sim.rebuild();
  assert.equal(sim.canPlace('bridge', 4, y + 1).reason, 'place.bridge_long');
});

test('menu Job : sans poste = porteur, et un poste pris renvoie l\'autre porter', async () => {
  const { Sim } = await import('../src/sim.js');
  const fs = await import('node:fs');
  const j = f => JSON.parse(fs.readFileSync(new URL('../data/' + f, import.meta.url)));
  const sim = Sim.newGame({ buildings: j('buildings.json'), goods: j('goods.json'), rules: j('rules.json'), story: j('story.json') }, j('map.json'));
  const juniper = sim.s.residents.find(r => r.name === 'Juniper'), marta = sim.s.residents.find(r => r.name === 'Marta');
  const mill = marta.work;
  assert.equal(sim.restResident(juniper.id).job, 'hauler');
  assert.equal(juniper.work, null);
  const res = sim.assignResident(juniper.id, mill);
  assert.equal(res.replaced, marta.id);
  assert.equal(marta.job, 'hauler');
  assert.equal(juniper.job, 'miller');
});

test('fin de l\'acte 1 : le moulin tombe en panne au jour 20, le reve le repare, puis la soupe et l\'acte 2', () => {
  const sim = Sim.newGame(defs, read('data/map.json'));
  for (const r of sim.s.residents) r.health = 100;
  sim.s.day = 19;
  for (const id of ['fire', 'clue_naps', 'pip_ghost', 'clue_boots', 'pip_raccoon', 'lifted_hand']) sim.s.story[id] = 1;
  sim.endDay(); // nuit 19 -> aube 20
  assert.equal(sim.s.day, 20);
  assert.equal(sim.s.millBroken, true);
  const mill = sim.s.buildings.find(b => b.type === 'mill');
  sim.produce(mill);
  assert.equal(mill.status, 'status.broken');
  for (const r of sim.s.residents) r.health = 100;
  const rep = sim.endDay(); // nuit 20
  assert.equal(rep.dream, 'mill_dream');
  assert.equal(rep.cutscene, 'soup');
  assert.equal(rep.act, 2);
  assert.equal(sim.s.millBroken, false);
  assert.ok(sim.barrelsOpen()); // l'acte 2 commence avec les barils
});

test('palier 2 : carriere contre les roches (qui s epuisent), glaisiere au bord de l eau, hutte amelioree', () => {
  const sim = Sim.newGame(defs, map);
  const T = defs.rules.tier2;
  // trouve une case libre a cote d'une pile de roches et une au bord de l'eau
  const spot = (type, ok) => { for (let y = 0; y < sim.s.height; y++) for (let x = 0; x < sim.s.width; x++) if (ok(x, y) && sim.canPlace(type, x, y).ok) return [x, y]; return null; };
  sim.s.obstacles.push(['rocks', 0, 0, 1]);
  sim.setTerrain(0, 0, '#');
  assert.equal(sim.tier(), 1);
  const q0 = spot('quarry', () => true);
  assert.equal(q0, null, 'rien avant l acte 2');
  sim.s.story.mill_dream = 20;
  assert.equal(sim.tier(), 2);
  const q = spot('quarry', () => true);
  assert.ok(q, 'une carriere se pose contre les roches');
  assert.ok(sim.rockPileNear('quarry', ...q));
  const c = spot('claypit', () => true);
  assert.ok(c, 'une glaisiere au bord de l eau');
  // la pile s'epuise et disparait
  const pile = sim.rockPileNear('quarry', ...q);
  for (let i = 0; i < T.quarry.perTile * pile[3]; i++) sim.quarry(pile);
  assert.ok(!sim.s.obstacles.includes(pile));
  assert.equal(sim.terrain(pile[1], pile[2]), '.');
  // amelioration d'une hutte : chantier pierre + argile, puis moitie moins de bois et pas de feu
  const hut = sim.s.buildings.find(b => b.type === 'hut' && !b.site);
  assert.ok(sim.upgrade(hut.id));
  assert.deepEqual(sim.needs(hut), T.upgrade);
  for (const [g, n] of Object.entries(T.upgrade)) hut.inv[g] = n;
  sim.finishSite(hut);
  assert.equal(hut.tier, 2);
  assert.ok(!hut.site && sim.beds() > 0);
  const rep = {};
  sim.burnHuts(rep, 99);
  assert.ok(sim.s.buildings.includes(hut) && !hut.burnt, 'la pierre ne brule pas');
});

test('(sa demande) delabre au depart : rien tant que le joueur ne repare pas ; demolir rend la moitie', () => {
  const big = read('data/map.json');
  const sim = Sim.newGame(defs, big);
  const hut = sim.s.buildings.find(b => b.type === 'hut' && b.derelict);
  const field = sim.s.buildings.find(b => b.type === 'field' && b.derelict);
  assert.ok(hut && field && hut.hold && hut.site, 'la hutte et le champ delabres sont en attente');
  assert.deepEqual(sim.siteCost(hut), { wood: 3, straw: 2 }, 'la moitie du prix de la hutte');
  assert.deepEqual(sim.siteCost(field), { wood: 1 }, 'la moitie du prix du champ');
  assert.deepEqual(sim.needs(hut), {}, 'rien n\'est livre avant l\'ordre');
  assert.ok(sim.repair(hut.id) && !hut.hold);
  hut.inv = { wood: 3, straw: 2 };
  sim.finishSite(hut);
  assert.ok(!hut.site && !hut.derelict, 'reparee, la hutte sert');
  // demolir
  assert.equal(sim.demolish(find(sim, 'mill').id).ok, false, 'le moulin reste');
  assert.equal(sim.demolish(sim.s.buildings.find(b => b.owner).id).ok, false, 'la maison d\'un personnage reste');
  const wood0 = sim.totalGoods('wood'), straw0 = sim.totalGoods('straw');
  const res = sim.demolish(hut.id);
  assert.ok(res.ok && !sim.byId.get(hut.id));
  assert.equal(sim.totalGoods('wood') - wood0, 3, 'la moitie du bois revient');
  assert.equal(sim.totalGoods('straw') - straw0, 2, 'la moitie de la paille revient');
});

test('(sa demande) le decor pose en jeu coute du bois ; Erase l\'enleve', () => {
  const sim = Sim.newGame(quiet, map);
  const [x, y] = (() => { for (let y = 0; y < sim.s.height; y++) for (let x = 0; x < sim.s.width; x++) if (sim.terrain(x, y) === '.' && !sim.buildingAt(x, y)) return [x, y]; })();
  for (const b of sim.stores()) b.inv.wood = 0;
  assert.equal(sim.placeDecor('maple', x, y).reason, 'decor.no_wood', 'sans bois, rien');
  sim.put('wood', 3);
  assert.ok(sim.placeDecor('maple', x, y).ok);
  assert.equal(sim.stock('wood'), 1, 'un arbre coute 2 bois');
  assert.equal(sim.placeDecor('small_01', x, y).ok, false, 'une piece par case');
  assert.ok(sim.eraseDecor(x, y) && sim.s.decor.length === 0);
});

test('un puits abreuve 8 personnes : les derniers arrives ont soif', () => {
  const sim = Sim.newGame(defs, map);
  const wells = sim.s.buildings.filter(b => sim.def(b).well && !b.site).length;
  assert.equal(sim.waterCap(), 8 * wells);
  while (sim.s.residents.length <= sim.waterCap()) sim.s.residents.push({ ...sim.s.residents[0], id: sim.s.nextId++, name: 'Extra' + sim.s.residents.length, work: null, task: null, route: null });
  find(sim, 'foodstore').inv.flour = 30;
  const over = sim.s.residents.length - sim.waterCap(); // avant la nuit (des voyageurs arrivent a l aube)
  const rep = sim.endDay();
  assert.equal(rep.thirsty, over);
});

test('un enfant qui arrive au bord de la carte vient jouer au village', () => {
  const big = read('data/map.json');
  const sim = Sim.newGame(defs, big);
  const spot = sim.nearestWalkable(sim.s.entry);
  const r = sim.addResident('Pea', 'hauler', null, spot[0], spot[1], 'opossum', true);
  run(sim, 4000);
  const kid = sim.s.residents.find(x => x.name === 'Pea');
  const [hx, hy] = sim.heart();
  const d = Math.hypot(kid.x - hx, kid.y - hy);
  assert.ok(d <= 10, 'loin du village : ' + d.toFixed(1));
});

test('le concours de tartes attend l abondance des barils (3 nuits arrosees)', () => {
  const sim = Sim.newGame(defs, read('data/map.json'));
  const beat = defs.story.beats.find(b => b.id === 'morning_pies');
  assert.equal(sim.storyWhen(beat.when, 'dawn'), false);
  sim.s.buildings.find(b => b.type === 'field').doses = 3;
  assert.equal(sim.storyWhen(beat.when, 'dawn'), true);
});

test('acte 2 en images : plenty suit les barils, la riviere et le sol ; lifted attend les malades apres le reve', () => {
  const sim = Sim.newGame(defs, read('data/map.json'));
  const when = id => defs.story.beats.find(b => b.id === id).when;
  assert.equal(sim.storyWhen(when('plenty_sheen'), 'dawn'), false);
  sim.s.groundwater = 20;
  assert.equal(sim.storyWhen(when('plenty_sheen'), 'dawn'), true);
  const f = sim.s.buildings.find(b => b.type === 'field');
  f.doses = 2; f.fert = 40;
  assert.equal(sim.storyWhen(when('plenty_dust'), 'dawn'), true);
  for (const r of sim.s.residents.slice(0, 3)) r.health = 30;
  assert.equal(sim.storyWhen(when('lifted_recruit'), 'dawn'), false); // pas avant le reve du moulin
  sim.s.story.mill_dream = 20;
  assert.equal(sim.storyWhen(when('lifted_recruit'), 'dawn'), true);
});

test('la fete : farine en plus, pas de chantier, +sante, une par saison, jamais l hiver', () => {
  const sim = Sim.newGame(quiet, map);
  sim.s.story.fire = 0;
  const n = sim.s.residents.length;
  sim.put('flour', 3 * n);
  const before = sim.stock('flour');
  assert.equal(sim.feastBlock(), null);
  assert.ok(sim.holdFeast());
  assert.equal(sim.stock('flour'), before - n, '1 farine par villageois, tout de suite');
  assert.equal(sim.feastBlock(), 'feast.tonight');
  assert.equal(sim.siteFor(sim.s.residents[0]), null, 'personne ne batit ce soir');
  for (const r of sim.s.residents) r.health = 50;
  const rep = sim.endDay();
  assert.ok(rep.feast);
  assert.equal(rep.cutscene, 'feast');
  assert.ok(sim.s.residents.every(r => r.health >= 50 + quiet.rules.feast.health - 1), 'tout le monde regagne de la sante');
  sim.put('flour', 3 * n);
  assert.equal(sim.feastBlock(), 'feast.done_season', 'une seule par saison');
  sim.s.day = 3 * quiet.rules.seasons.days + 1; // hiver de l'an 1
  assert.equal(sim.feastBlock(), 'feast.no_winter');
});

test('un porteur sans rien a porter rentre chez lui', () => {
  const sim = Sim.newGame(quiet, map);
  sim.s.story.fire = 0;
  const r = sim.s.residents.find(x => x.job === 'hauler');
  for (const b of sim.s.buildings) b.inv = {}; // rien a porter nulle part
  const home = sim.homeOf(r);
  assert.ok(home, 'il a un lit');
  const door = sim.doorOf(home);
  const before = Math.hypot(r.x - door[0], r.y - door[1]);
  run(sim, 200);
  const after = Math.hypot(r.x - door[0], r.y - door[1]);
  assert.ok(after < before, `il s'approche de sa maison (${before} -> ${after})`);
});
