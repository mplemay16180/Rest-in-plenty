// Simulation du village : grille, batiments, residents, livraisons, journees, besoins, pollution,
// foret, chantiers, sommeil, saisons, voyageurs et enfants.
// Aucun lien avec l'affichage : ce fichier tourne aussi dans Node pour les tests.
// Tout l'etat du jeu est dans `sim.s` (un objet JSON simple) ; c'est ce qui est sauvegarde.

import { findPath } from './path.js?v=202612201445';

export const SAVE_VERSION = 4;
export const GROUNDS = ['forest', 'grass', 'dirt', 'meadow', 'ochre', 'sand', 'asphalt']; // les sols qu'on peut peindre (sa demande : les 7)
export const GROUND_LETTERS = { g: 'grass', d: 'dirt', m: 'meadow', o: 'ochre', s: 'sand', a: 'asphalt' }; // l'editeur note le sol en lettres (f = sous-bois, la valeur par defaut)
export const TICKS_PER_SECOND = 10;
const DT = 1 / TICKS_PER_SECOND;
const CARRY = 2;                         // un porteur transporte 2 unites a la fois
const SPEED = { grass: 1.2, path: 2.4 }; // cases par seconde
const BRIDGE_MAX = 8;                    // (sa demande) un pont enjambe 2 a 8 cases d'eau
const RETRY_TICKS = 20;                  // un porteur bloque reessaie aux 2 secondes
const IDLE_TICKS = 5;
const ALERT_TICKS = 30;

export class Sim {
  constructor(defs, state) {
    this.defs = defs; // { buildings, goods, rules, story }
    this.rules = defs.rules;
    this.story = defs.story || { cast: [], beats: [] };
    this.s = state;
    this.look = 0; // compteur de changements du sol et des batiments (pas sauvegarde)
    this.rebuild();
  }

  // ---------- creation, sauvegarde, chargement ----------

  // lenient (editeur) : un batiment qui ne tient pas n'arrete pas tout, il va dans s.unplaced
  static newGame(defs, map, lenient = false) {
    const s = {
      version: SAVE_VERSION, tick: 0, nextId: 1,
      width: map.width, height: map.height, terrain: map.terrain.slice(),
      start: map.start, paths: {}, buildings: [], residents: [],
      stats: {}, day: map.start.day, dayTick: 0,
      pollution: {}, graves: [], trader: null, report: null, over: false,
      trees: {}, ruins: [], story: {}, register: [], dayMark: {}, madeYesterday: null, dug: {}, bodies: [],
      entry: map.entry || [0, 0], nameIndex: 0, familyJoined: false, ground: {}, painted: {}, traces: [], obstacles: (map.obstacles || []).map(o => o.slice())
    };
    // les obstacles (rocher, epave, gouffre...) : des cases ou on ne bat ni ne marche
    for (const [, ox, oy, ow] of map.obstacles || []) for (let x = ox; x < ox + ow; x++) {
      if (s.terrain[oy] && s.terrain[oy][x] === '.') s.terrain[oy] = s.terrain[oy].slice(0, x) + '#' + s.terrain[oy].slice(x + 1);
    }
    // le sol de depart : des taches rondes (le reste est du sous-bois)
    for (const [kind, cx, cy, rx, ry] of map.ground || []) {
      for (let y = Math.floor(cy - ry); y <= cy + ry; y++) for (let x = Math.floor(cx - rx); x <= cx + rx; x++) {
        if (x >= 0 && y >= 0 && x < map.width && y < map.height && ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) s.ground[x + ',' + y] = kind;
      }
    }
    // la carte faite dans l'editeur : le sol case par case (f sous-bois, g herbe, d terre)
    if (map.groundRows) map.groundRows.forEach((row, y) => [...row].forEach((c, x) => { if (GROUND_LETTERS[c]) s.ground[x + ',' + y] = GROUND_LETTERS[c]; }));
    const sim = new Sim(defs, s);
    const unplaced = [];
    const ids = map.buildings.map((b, i) => {
      const r = sim.place(b.type, b.x, b.y);
      if (!r.ok && lenient) { unplaced.push({ i, type: b.type, x: b.x, y: b.y, reason: r.reason }); return null; }
      if (!r.ok) throw new Error(`Carte invalide : ${b.type} en ${b.x},${b.y} (${r.reason})`);
      if (b.inv) Object.assign(sim.byId.get(r.id).inv, b.inv); // provisions de depart
      if (b.owner) sim.byId.get(r.id).owner = b.owner; // la maison d'un personnage
      if (b.crop === 'herbs') sim.byId.get(r.id).crop = 'herbs'; // un champ d'herbes des le depart (pour l'infirmerie)
      if (b.tree) Object.assign(sim.byId.get(r.id), { tree: b.tree, past: true }); // l'arbre d'un proche mort avant l'histoire
      // (sa demande) delabre au depart : il est la, mais ne sert a rien tant que le joueur n'a pas demande la reparation
      if (b.derelict && !b.owner && b.type !== 'memorial') Object.assign(sim.byId.get(r.id), { site: true, hold: true, derelict: true, build: 0, overtime: false });
      return r.id;
    });
    sim.unplaced = unplaced;
    sim.plantForest(map.forest || []);
    // les arbres poses un a un dans l'editeur (T)
    if (map.treeRows) map.treeRows.forEach((row, y) => [...row].forEach((c, x) => {
      if (c === 'T' && sim.inBounds(x, y) && sim.terrain(x, y) === '.' && !sim.buildingAt(x, y)) s.trees[x + ',' + y] = 0;
    }));
    // les chemins traces dans l'editeur
    for (const [x, y] of map.paths || []) {
      if (sim.inBounds(x, y) && sim.terrain(x, y) === '.' && !sim.buildingAt(x, y) && !((x + ',' + y) in s.trees)) s.paths[x + ',' + y] = 1;
    }
    for (const r of map.residents) {
      const x = Math.min(r.x, map.width - 1), y = Math.min(r.y, map.height - 1);
      sim.addResident(r.name, r.job, r.work != null ? ids[r.work] ?? null : null, x, y, 'villager', !!r.child);
    }
    if (map.shed === 'random') sim.placeShed(); // (sa demande) le vieux cabanon, a une place differente a chaque partie
    return sim;
  }

  // Le vieux cabanon (ou les Lifted graveront leur main) : sur l'herbe libre, ni foret ni chemin,
  // avec une case de marge autour (il ne bouche aucun passage), a 5-14 cases du coeur du village.
  // Le coeur du village : la mediane des batiments (hors arbres du souvenir).
  heart() {
    const bs = this.s.buildings.filter(b => b.type !== 'memorial' && b.type !== 'shed');
    const mid = a => a.slice().sort((p, q) => p - q)[a.length >> 1];
    return bs.length ? [mid(bs.map(b => b.x)), mid(bs.map(b => b.y))] : [this.s.width >> 1, this.s.height >> 1];
  }

  placeShed() {
    const s = this.s, [w, h] = this.def({ type: 'shed' }).size;
    const [cx, cy] = this.heart();
    const free = (x, y) => this.inBounds(x, y) && this.terrain(x, y) === '.' && !this.buildingAt(x, y) && !((x + ',' + y) in s.trees) && !s.paths[x + ',' + y];
    const spots = [];
    for (let y = 1; y < s.height - h - 1; y++) for (let x = 1; x < s.width - w - 1; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d < 5 || d > 14 || !this.canPlace('shed', x, y).ok) continue;
      let ok = true;
      for (let yy = y - 1; ok && yy <= y + h; yy++) for (let xx = x - 1; ok && xx <= x + w; xx++) ok = free(xx, yy);
      if (ok) spots.push([x, y]);
    }
    if (!spots.length) return null;
    const [x, y] = spots[Math.floor(Math.random() * spots.length)];
    return this.place('shed', x, y);
  }

  addResident(name, job, work, x, y, kind = 'villager', child = false) {
    const r = {
      id: this.s.nextId++, name, job: child ? 'child' : job, work, x, y,
      route: null, goal: null, task: null, carry: null,
      atWork: false, held: false, wait: 0, status: 'res.idle', vars: {},
      health: this.rules.needs.healthMax, kind, child, workedYoung: 0
    };
    this.s.residents.push(r);
    return r;
  }

  // La foret de depart : des rectangles d'arbres, avec quelques trous pour faire naturel.
  plantForest(rects) {
    for (const [x0, y0, w, h] of rects) {
      for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) {
        if (!this.inBounds(x, y) || this.terrain(x, y) !== '.' || this.buildingAt(x, y)) continue;
        if ((x * 7 + y * 3) % 5 === 0) continue;
        this.s.trees[x + ',' + y] = 0;
      }
    }
  }

  save() { return JSON.stringify(this.s); }

  static load(defs, json) {
    const s = JSON.parse(json);
    if (s.version === 1) migrateV1(s, defs);
    if (s.version === 2) migrateV2(s);
    if (s.version === 3) migrateV3(s);
    if (s.version !== SAVE_VERSION) throw new Error('save.bad_version');
    // un type de batiment retire des donnees : on l'enleve et on libere ce qui y etait lie
    const gone = new Set(s.buildings.filter(b => !defs.buildings[b.type]).map(b => b.id));
    if (gone.size) {
      s.buildings = s.buildings.filter(b => !gone.has(b.id));
      for (const r of s.residents) {
        if (gone.has(r.work)) { r.work = null; r.atWork = false; }
        if (r.task && (gone.has(r.task.src) || gone.has(r.task.dst))) { r.task = null; r.route = null; }
      }
    }
    if (s.dayMark == null) s.dayMark = { ...s.stats }; // sauvegarde d'avant les indicateurs
    if (s.dug == null) s.dug = {}; // sauvegarde d'avant les outils Dig et Fill
    if (s.bodies == null) s.bodies = []; // sauvegarde d'avant l'enterrement
    if (s.story == null) { s.story = {}; if (s.fired) s.story.fire = s.day; } // sauvegarde d'avant le scenario
    if (s.register == null) s.register = [];
    if (s.painted == null) s.painted = {};
    if (s.traces == null) s.traces = [];
    if (s.obstacles == null) s.obstacles = [];
    if (s.ground == null) { // sauvegarde d'avant la peinture du sol : tout en herbe, comme avant
      s.ground = {};
      for (let y = 0; y < s.height; y++) for (let x = 0; x < s.width; x++) s.ground[x + ',' + y] = 'grass';
    }
    delete s.fired;
    delete s.flourMark; delete s.flourYesterday;
    const sim = new Sim(defs, s);
    for (const r of s.residents) if (r.held) sim.dropResident(r.id, Math.round(r.x), Math.round(r.y));
    return sim;
  }

  // ---------- grille ----------

  rebuild() {
    const { width, height } = this.s;
    this.occ = new Int32Array(width * height);
    this.byId = new Map();
    for (const b of this.s.buildings) {
      this.byId.set(b.id, b);
      this.forFootprint(b.type, b.x, b.y, (x, y) => { this.occ[y * width + x] = b.id; }, b.len);
    }
    this.routeCache = new Map();
  }

  // Un champ d'herbes garde tout du champ, sauf ce qu'il produit.
  def(b) {
    const d = this.defs.buildings[b.type];
    if (b.crop !== 'herbs' || !d.herbs) return d;
    if (!d._herbs) Object.defineProperty(d, '_herbs', { value: { ...d, ...d.herbs } }); // pas sauvegarde
    return d._herbs;
  }
  terrain(x, y) { return this.s.terrain[y][x]; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.s.width && y < this.s.height; }
  buildingAt(x, y) { return this.inBounds(x, y) ? this.byId.get(this.occ[y * this.s.width + x]) || null : null; }
  hasPath(x, y) { return !!this.s.paths[x + ',' + y]; }

  // un pont a sa propre longueur (b.len) : il va d'une rive a l'autre
  sizeOf(b) { const s = this.defs.buildings[b.type].size; return b.len ? [b.len, s[1]] : s; }
  forFootprint(type, x, y, fn, len = 0) {
    const [w0, h] = this.defs.buildings[type].size, w = len || w0;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) fn(x + i, y + j);
  }

  doorOf(b) {
    const d = this.def(b);
    if (d.earthwork || d.sideDoor) { // on creuse, remblaie ou enterre depuis une case de terre voisine
      for (const [x, y] of [[b.x, b.y + 1], [b.x - 1, b.y], [b.x + 1, b.y], [b.x, b.y - 1]]) {
        if (!this.inBounds(x, y) || this.terrain(x, y) !== '.') continue;
        const o = this.buildingAt(x, y);
        if (!o || this.def(o).walkable) return [x, y];
      }
      return [b.x, b.y + 1];
    }
    return d.door ? [b.x + d.door[0], b.y + d.door[1]] : null;
  }

  // temps pour entrer dans une case (Infinity = impossible)
  cost(x, y) {
    const b = this.buildingAt(x, y);
    if (b) return this.def(b).walkable ? 1 / SPEED.path : Infinity;
    if (this.terrain(x, y) !== '.') return Infinity;
    return this.hasPath(x, y) ? 1 / SPEED.path : 1 / SPEED.grass;
  }

  findRoute(from, to) {
    const key = from + '>' + to;
    if (!this.routeCache.has(key)) {
      this.routeCache.set(key, findPath(this.s.width, this.s.height, (x, y) => this.cost(x, y),
        from[0], from[1], to[0], to[1], 1 / SPEED.path));
    }
    return this.routeCache.get(key);
  }

  distance(from, to) {
    const p = this.findRoute(from, to);
    return p ? (p.cost || 0) : null;
  }

  // ---------- construction ----------

  // (sa demande) le pont s'allonge tout seul : de la case d'eau visee, il va jusqu'aux deux rives (2 a 8 cases)
  bridgeSpan(x, y) {
    if (!this.inBounds(x, y) || this.terrain(x, y) !== '~') return null;
    let x0 = x, x1 = x;
    while (x0 > 0 && this.terrain(x0 - 1, y) === '~') x0--;
    while (x1 < this.s.width - 1 && this.terrain(x1 + 1, y) === '~') x1++;
    const len = x1 - x0 + 1;
    return len >= 2 && len <= BRIDGE_MAX ? { x: x0, len } : { x: x0, len, tooLong: len > BRIDGE_MAX };
  }

  canPlace(type, x, y, ignoreId = 0, len = 0) {
    const d = this.defs.buildings[type];
    if (!d) return { ok: false, reason: 'place.unknown' };
    if (d.spansWater && !len) {
      const sp = this.bridgeSpan(x, y);
      if (!sp) return { ok: false, reason: 'place.needs_water' };
      if (sp.tooLong) return { ok: false, reason: 'place.bridge_long' };
      x = sp.x; len = sp.len;
    }
    const h = d.size[1], w = len || d.size[0];
    let reason = null;
    const doors = this.s.buildings.filter(b => b.id !== ignoreId).map(b => this.doorOf(b)).filter(Boolean);
    this.forFootprint(type, x, y, (cx, cy) => {
      if (reason) return;
      if (!this.inBounds(cx, cy)) { reason = 'place.out_of_bounds'; return; }
      const t = this.terrain(cx, cy);
      if (d.on === 'land' && t !== '.') reason = 'place.needs_land';
      else if (d.on === 'water' && t !== '~') reason = 'place.needs_water';
      else {
        const other = this.occ[cy * this.s.width + cx];
        if (other && other !== ignoreId) reason = 'place.blocked';
        else if (doors.some(([dx, dy]) => dx === cx && dy === cy)) reason = 'place.blocks_door';
      }
    }, len);
    if (reason) return { ok: false, reason };
    if (d.door) {
      const dx = x + d.door[0], dy = y + d.door[1];
      const other = this.inBounds(dx, dy) ? this.occ[dy * this.s.width + dx] : 0;
      const otherDef = other && other !== ignoreId ? this.def(this.byId.get(other)) : null;
      if (!this.inBounds(dx, dy) || (otherDef && !otherDef.walkable) || (!otherDef && this.terrain(dx, dy) !== '.')) {
        return { ok: false, reason: 'place.door_blocked' };
      }
    }
    if (d.tier && d.tier > this.tier()) return { ok: false, reason: 'place.locked' };
    if (d.nearRocks && !this.rockPileNear(type, x, y)) return { ok: false, reason: 'place.needs_rocks' };
    if (d.touchWater) {
      let wet = false;
      this.forFootprint(type, x, y, (cx, cy) => {
        for (const [ax, ay] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
          if (this.inBounds(ax, ay) && this.terrain(ax, ay) === '~') wet = true;
        }
      });
      if (!wet) return { ok: false, reason: 'place.needs_water_edge' };
    }
    if (d.earthwork) {
      const r = this.earthworkProblem(d.earthwork, x, y);
      if (r) return { ok: false, reason: r };
    }
    if (d.spansWater) {
      for (let j = 0; j < h; j++) {
        const l = [x - 1, y + j], r = [x + w, y + j];
        if (!this.inBounds(...l) || !this.inBounds(...r) || this.terrain(...l) !== '.' || this.terrain(...r) !== '.') {
          return { ok: false, reason: 'place.must_span' };
        }
      }
    }
    return len ? { ok: true, x, len } : { ok: true };
  }

  // Creuser ne doit pas casser un pont ; remblayer ne touche que l'eau creusee
  // et ne doit pas laisser un moulin ou un puits sans eau.
  earthworkProblem(kind, x, y) {
    if (kind === 'dig') {
      for (const nx of [x - 1, x + 1]) {
        const o = this.buildingAt(nx, y);
        if (o && this.def(o).spansWater) return 'place.bridge_end';
      }
      return null;
    }
    if (!this.s.dug[x + ',' + y]) return 'place.only_dug';
    for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
      const o = this.buildingAt(nx, ny);
      if (!o || !this.def(o).touchWater) continue;
      let wet = 0;
      this.forFootprint(o.type, o.x, o.y, (cx, cy) => {
        for (const [ax, ay] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
          if ((ax !== x || ay !== y) && this.inBounds(ax, ay) && this.terrain(ax, ay) === '~') wet++;
        }
      });
      if (!wet) return 'place.keeps_water';
    }
    return null;
  }

  // Enlever un chantier de terrassement pas encore fini (outil Erase).
  cancelEarthwork(x, y) {
    const b = this.buildingAt(x, y);
    if (!b || !b.site || !(this.def(b).earthwork || b.type === 'memorial')) return false;
    for (const body of this.s.bodies) if (body.site === b.id) body.site = null;
    this.removeBuilding(b);
    return true;
  }

  // Peindre le sol (sous-bois, herbe, terre) : gratuit et tout de suite ; un pinceau de 3 x 3 cases.
  // Ce qui est peint a le dernier mot, meme sur la terre battue qui se fait seule autour des batiments.
  paintGround(x, y, kind) {
    if (!GROUNDS.includes(kind)) return false;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (this.inBounds(x + dx, y + dy)) this.s.painted[(x + dx) + ',' + (y + dy)] = kind;
    }
    this.look++;
    return true;
  }
  // le sol d'une case, sans la terre autour des batiments (ca, c'est l'affichage qui l'ajoute)
  groundAt(x, y) { const k = x + ',' + y; return this.s.painted[k] || this.s.ground[k] || 'forest'; }

  setTerrain(x, y, t) {
    const row = this.s.terrain[y];
    this.s.terrain[y] = row.slice(0, x) + t + row.slice(x + 1);
  }

  place(type, x, y) {
    const check = this.canPlace(type, x, y);
    if (!check.ok) return check;
    if (check.len) x = check.x;
    const b = { id: this.s.nextId++, type, x, y, inv: {}, resIn: {}, resOut: {}, prog: 0, status: '', vars: {}, alert: null };
    if (check.len) b.len = check.len;
    if (this.defs.buildings[type].farm) { b.fert = this.rules.field.fertility; b.spray = false; b.doses = 0; }
    this.s.buildings.push(b);
    this.clearPaths(b);
    const felled = this.clearGround(b);
    this.changed();
    if (felled) this.put('wood', felled); // les arbres abattus pour faire de la place : du bois, une seule fois
    return { ok: true, id: b.id, felled };
  }

  // Poser un batiment depuis le menu : s'il coute des materiaux, c'est d'abord un chantier.
  build(type, x, y) {
    const res = this.place(type, x, y);
    if (res.ok) this.s.placed = (this.s.placed || 0) + 1; // (depart guide) le joueur a pose un batiment
    if (!res.ok || !this.defs.buildings[type].cost) return res;
    const b = this.byId.get(res.id);
    b.site = true; b.build = 0; b.overtime = false;
    return res;
  }

  // Sous un batiment, la foret disparait pour de bon (elle ne repoussera pas) et les ruines aussi.
  clearGround(b) {
    let felled = 0;
    this.forFootprint(b.type, b.x, b.y, (x, y) => {
      const k = x + ',' + y;
      if (k in this.s.trees) { if (this.treeStanding(k)) felled++; delete this.s.trees[k]; }
    }, b.len);
    const [w, h] = this.sizeOf(b);
    this.s.ruins = this.s.ruins.filter(r => r.x >= b.x + w || r.x + r.w <= b.x || r.y >= b.y + h || r.y + r.h <= b.y);
    return felled;
  }

  // Enlever un batiment (le feu) : les livraisons en cours trouvent un autre endroit.
  removeBuilding(b) {
    this.dropTasks(b);
    for (const r of this.s.residents) if (r.work === b.id) { r.work = null; r.job = this.restJob(r); r.atWork = false; }
    this.s.buildings = this.s.buildings.filter(o => o !== b);
    this.changed();
  }

  // Les livraisons vers ou depuis ce batiment s'annulent ; ce qui est deja en main trouve un autre endroit.
  dropTasks(b) {
    for (const r of this.s.residents) {
      const t = r.task;
      if (t && t.phase === 'pickup' && (t.src === b.id || t.dst === b.id)) { this.release(t); r.task = null; r.route = null; }
      else if (t && t.phase === 'deliver' && t.dst === b.id) { b.resIn[t.good] -= t.qty; t.dst = null; t.lostType = b.type; r.route = null; }
    }
  }

  // Deplacer ne coute pas de materiaux, mais le batiment redevient un chantier : il faut le remonter
  // le soir (la moitie du temps de construction) et il ne sert a rien pendant ce temps.
  // Il garde son identite, son inventaire et ses travailleurs. Le bois des arbres abattus arrive a la fin.
  move(id, x, y) {
    const b = this.byId.get(id);
    if (!b) return { ok: false, reason: 'place.unknown' };
    if (b.owner || b.type === 'memorial' || b.type === 'shed') return { ok: false, reason: 'place.home_fixed' }; // une maison de personnage ne bouge pas
    const check = this.canPlace(b.type, x, y, id);
    if (!check.ok) return check;
    this.dropTasks(b);
    if (check.len) { x = check.x; b.len = check.len; }
    b.x = x; b.y = y;
    this.clearPaths(b);
    for (const r of this.s.residents) if (r.work === id) r.atWork = false;
    b.felled = (b.felled || 0) + this.clearGround(b);
    if (!b.site) { b.site = true; b.moved = true; b.overtime = false; b.prog = 0; }
    b.build = 0;
    this.changed();
    return { ok: true, id };
  }

  setPath(x, y, on) {
    if (!this.inBounds(x, y) || this.terrain(x, y) !== '.' || this.buildingAt(x, y)) return false;
    const k = x + ',' + y;
    if (on && k in this.s.trees) return false; // pas de chemin dans la foret
    if (!!this.s.paths[k] === on) return false;
    if (on) this.s.paths[k] = 1; else delete this.s.paths[k];
    this.changed();
    return true;
  }

  clearPaths(b) {
    if (this.def(b).on !== 'land') return;
    this.forFootprint(b.type, b.x, b.y, (x, y) => { delete this.s.paths[x + ',' + y]; }, b.len);
  }

  // Le terrain a change : on recalcule la grille et chacun recalculera son trajet.
  changed() {
    this.look++; // l'affichage refait ses masques du sol
    this.rebuild();
    for (const r of this.s.residents) {
      r.route = null;
      const t = tileOf(r);
      if (this.cost(t[0], t[1]) === Infinity) {
        const free = this.nearestWalkable(t);
        if (free) { r.x = free[0]; r.y = free[1]; }
      }
    }
  }

  nearestWalkable([sx, sy]) {
    const seen = new Set([sx + ',' + sy]);
    const queue = [[sx, sy]];
    while (queue.length) {
      const [x, y] = queue.shift();
      if (this.inBounds(x, y) && this.cost(x, y) !== Infinity) return [x, y];
      for (const [nx, ny] of [[x, y - 1], [x + 1, y], [x, y + 1], [x - 1, y]]) {
        const k = nx + ',' + ny;
        if (!seen.has(k) && this.inBounds(nx, ny)) { seen.add(k); queue.push([nx, ny]); }
      }
    }
    return null;
  }

  // ---------- la main : soulever, deposer, affecter ----------

  // Soulever un resident : il arrete de marcher. S'il allait chercher quelque chose, la reservation
  // est liberee ; s'il porte deja des marchandises, il les garde et finira sa livraison.
  liftResident(id) {
    const r = this.s.residents.find(x => x.id === id);
    if (!r || r.held) return false;
    if (r.task && r.task.phase === 'pickup') { this.release(r.task); r.task = null; }
    r.held = true; r.atWork = false; r.route = null; r.wait = 0;
    say(r, 'res.held', {});
    return true;
  }

  // Deposer sur une case ; si on ne peut pas s'y tenir (eau, batiment), la plus proche qui va.
  dropResident(id, x, y) {
    const r = this.s.residents.find(x => x.id === id);
    if (!r) return false;
    x = Math.max(0, Math.min(this.s.width - 1, x)); y = Math.max(0, Math.min(this.s.height - 1, y));
    const spot = this.cost(x, y) === Infinity ? this.nearestWalkable([x, y]) : [x, y];
    if (spot) { r.x = spot[0]; r.y = spot[1]; }
    r.held = false; r.route = null; r.goal = null;
    return true;
  }

  // Affecter un resident a un batiment : un poste (champ, moulin) ou un entrepot (il devient porteur).
  // Un seul travailleur par poste : celui qui y etait devient porteur.
  assignResident(id, buildingId) {
    const r = this.s.residents.find(x => x.id === id);
    const b = this.byId.get(buildingId);
    if (!r || !b) return { ok: false };
    const d = this.def(b);
    // deposer un enfant sur une hutte : il retourne jouer
    if (d.beds && r.child) {
      if (r.task) return { ok: false };
      r.job = 'child'; r.work = null; r.atWork = false;
      return { ok: true, job: 'child', replaced: null };
    }
    if (d.worker) {
      const before = this.s.residents.find(x => x.work === b.id && x !== r) || null;
      if (before) { before.job = this.restJob(before); before.work = null; before.atWork = false; }
      r.job = d.worker; r.work = b.id; r.atWork = false;
      return { ok: true, job: d.worker, replaced: before ? before.id : null };
    }
    if (d.storage) {
      r.job = this.restJob(r); r.work = null; r.atWork = false;
      return { ok: true, job: r.job, replaced: null };
    }
    return { ok: false };
  }

  // retirer quelqu'un de son poste (menu Job de sa fiche) : il redevient porteur, ou enfant qui joue
  restResident(id) {
    const r = this.s.residents.find(x => x.id === id);
    if (!r) return { ok: false };
    r.job = this.restJob(r); r.work = null; r.atWork = false;
    return { ok: true, job: r.job, replaced: null };
  }

  // ---------- inventaires ----------

  // Ce qu'un batiment attend qu'on lui livre : les materiaux d'un chantier, ou les ingredients d'une recette.
  needs(b) { if (b.hold) return {};
    return b.site ? this.siteCost(b) : (this.def(b).input || {}); }
  capacity(b, g) {
    const d = this.def(b);
    if (b.site) return b.hold ? 0 : this.siteCost(b)[g] || 0;
    return (d.input && d.input[g]) || (d.output && d.output[g]) || (d.storage && d.storage[g]) || 0;
  }
  accepts(b, g) { const d = this.def(b); return !!(this.needs(b)[g] || (!b.site && d.storage && d.storage[g])); }
  supplies(b, g) { const d = this.def(b); return !b.site && !!((d.output && d.output[g]) || (d.storage && d.storage[g])); }
  space(b, g) { return this.capacity(b, g) - (b.inv[g] || 0) - (b.resIn[g] || 0); }
  available(b, g) { return (b.inv[g] || 0) - (b.resOut[g] || 0); }

  totalGoods(g) {
    let n = 0;
    for (const b of this.s.buildings) n += b.inv[g] || 0;
    for (const r of this.s.residents) if (r.carry && r.carry.good === g) n += r.carry.qty;
    return n;
  }

  // ---------- le temps ----------

  tick() {
    if (this.s.over) return;
    this.s.tick++;
    this.s.dayTick++;
    for (const b of this.s.buildings) this.produce(b);
    for (const r of this.s.residents) {
      if (r.held) continue;
      if (r.bedridden) { r.route = null; r.atWork = false; say(r, 'res.bedridden', {}); continue; } // alite : il attend de guerir
      // le soir (ou en heures supplementaires), ceux qui n'ont rien en main vont batir
      if (r.child && r.job !== 'child') r.workedYoung++;
      const site = r.task || r.job === 'child' || r.job === 'sleeper' ? null : this.siteFor(r);
      if (site) this.construct(r, site);
      // une livraison commencee se termine, meme si le resident vient de changer de metier
      else if (r.task || r.job === 'hauler') this.haul(r);
      else if (r.job === 'child') this.play(r);
      else if (r.job === 'sleeper') this.doze(r);
      else this.work(r);
      this.walk(r);
    }
    if (this.s.tick % TICKS_PER_SECOND === 0) this.flow();
    if (this.s.dayTick >= this.dayTicks()) this.endDay();
  }

  // Une journee de travail (6 h a 20 h) dure quelques minutes reelles ; la nuit passe d'un coup.
  dayTicks() { return Math.round(this.rules.day.realSeconds * TICKS_PER_SECOND); }
  hourTicks() { return this.dayTicks() / (this.rules.day.endHour - this.rules.day.startHour); }
  isEvening() { return this.clock().hour >= this.rules.build.eveningHour; }

  // Les saisons : quelques jours chacune ; l'annee recommence apres l'hiver.
  seasonOf(day) {
    const n = this.rules.seasons.days, i = Math.floor((day - 1) / n);
    return { index: i % 4, name: this.rules.seasons.names[i % 4], dayIn: (day - 1) % n + 1, year: Math.floor(i / 4) + 1 };
  }
  season() { return this.seasonOf(this.s.day); }

  // ---------- la fete (son idee, son oui) ----------
  // Une fois par saison, jamais l'hiver : 1 farine de plus par villageois, pas de chantier ce soir-la,
  // tout le monde regagne de la sante pendant la nuit.
  seasonNo(day = this.s.day) { return Math.floor((day - 1) / this.rules.seasons.days); }
  feastTonight() { return this.s.feast === this.s.day; }
  feastCost() { return this.rules.feast.flourEach * this.s.residents.length; }
  // null si on peut, sinon la raison (cle de texte)
  feastBlock() {
    const s = this.s;
    if (this.feastTonight()) return 'feast.tonight';
    if (this.isWinter()) return 'feast.no_winter';
    if (s.feastSeason === this.seasonNo()) return 'feast.done_season';
    // le souper de ce soir + la farine de la fete
    if (this.stock(this.rules.needs.food) < s.residents.length + this.feastCost()) return 'feast.no_flour';
    return null;
  }
  holdFeast() {
    if (this.feastBlock()) return false;
    this.take(this.rules.needs.food, this.feastCost()); // la farine part tout de suite dans les plats
    this.s.feast = this.s.day;
    this.s.feastSeason = this.seasonNo();
    return true;
  }
  isWinter(day = this.s.day) { return this.seasonOf(day).index === 3; }
  speedOf(r) { return r.child && r.job !== 'child' ? this.rules.child.workSpeed : 1; }

  clock() {
    const d = this.rules.day;
    const span = (d.endHour - d.startHour) * 60;
    const minutes = d.startHour * 60 + Math.floor(Math.min(this.s.dayTick, this.dayTicks()) * span / this.dayTicks());
    return { day: this.s.day, hour: Math.floor(minutes / 60), minute: minutes % 60 };
  }

  produce(b) {
    const d = this.def(b);
    if (b.alert && b.alert.until < this.s.tick) b.alert = null;
    if (b.hold) return setStatus(b, b.derelict ? 'status.derelict' : 'status.site_hold', {}); // brulee : attend que le joueur demande la reparation
    if (b.site) {
      const missing = Object.entries(this.siteCost(b)).find(([g, n]) => (b.inv[g] || 0) < n);
      return missing ? setStatus(b, 'status.site_waiting', { good: missing[0] }) : setStatus(b, b.moved ? 'status.site_moving' : 'status.site_ready', {});
    }
    if (d.farm && this.isWinter()) return setStatus(b, 'status.frozen', {});
    if (this.s.millBroken && d.worker === 'miller') return setStatus(b, 'status.broken', {}); // la panne de la fin de l'acte 1
    if (d.care) { // l'infirmerie soigne la nuit, si quelqu'un y travaille et s'il y a des herbes
      const healer = this.s.residents.some(r => r.work === b.id);
      return setStatus(b, !healer ? 'status.no_worker' : (b.inv.herbs || 0) ? 'status.caring' : 'status.waiting_input', { job: d.worker, good: 'herbs' });
    }
    if (!d.recipe) { setStatus(b, d.storage ? 'status.storing' : '', {}); return; }
    const worker = d.worker ? this.s.residents.find(r => r.work === b.id && r.atWork) : null;
    if (d.worker && !worker) {
      const coming = this.s.residents.find(r => r.work === b.id && !r.bedridden);
      return coming ? setStatus(b, 'status.worker_coming', { name: coming.name }) : setStatus(b, 'status.no_worker', { job: d.worker });
    }
    if (worker && this.isSleeper(worker)) { // elle s'endort au poste : rien ne se fait
      say(worker, 'res.dozing', { building: b.type });
      return setStatus(b, 'status.dozing', { name: worker.name });
    }
    for (const [g, n] of Object.entries(d.recipe.in)) {
      if ((b.inv[g] || 0) < n) return setStatus(b, 'status.waiting_input', { good: g });
    }
    for (const [g, n] of Object.entries(d.recipe.out)) {
      if ((b.inv[g] || 0) + n > d.output[g]) {
        // plein : soit personne ne passe, soit il n'y a plus de place nulle part pour cette ressource
        const room = this.s.buildings.some(o => o !== b && !o.site && this.space(o, g) > 0 && ((this.def(o).storage || {})[g] || this.needs(o)[g]));
        return setStatus(b, room ? 'status.output_full' : 'status.storage_full', { good: g });
      }
    }
    if (d.chops && !this.nearestTree(b)) return setStatus(b, 'status.no_trees', {});
    if (d.nearRocks && !this.rockPileNear(b.type, b.x, b.y)) return setStatus(b, 'status.rocks_gone', {});
    setStatus(b, 'status.working', {});
    // la progression compte en centiemes de tick : un champ fatigue avance moins vite
    const pace = worker ? this.speedOf(worker) : 1; // un enfant au travail va moitie moins vite
    b.prog += Math.round(100 * pace * (d.farm ? this.yieldOf(b) : 1));
    if (b.prog >= Math.round(d.recipe.seconds * TICKS_PER_SECOND) * 100) {
      b.prog = 0;
      for (const [g, n] of Object.entries(d.recipe.in)) b.inv[g] -= n;
      for (const [g, n] of Object.entries(d.recipe.out)) {
        b.inv[g] = (b.inv[g] || 0) + n;
        this.s.stats[g] = (this.s.stats[g] || 0) + n;
      }
      // un sous-produit (la paille) : ajoute s'il reste de la place, sans jamais bloquer le batiment
      for (const [g, n] of Object.entries(d.recipe.extra || {})) {
        const k = Math.min(n, (d.output[g] || 0) - (b.inv[g] || 0));
        if (k > 0) { b.inv[g] = (b.inv[g] || 0) + k; this.s.stats[g] = (this.s.stats[g] || 0) + k; }
      }
      if (d.chops) this.chop(this.nearestTree(b));
      if (d.nearRocks) this.quarry(this.rockPileNear(b.type, b.x, b.y));
    }
  }

  // ---------- la foret ----------

  // Un arbre coupe repousse apres quelques jours ; s.trees garde le jour ou il sera de nouveau debout.
  treeStanding(k) { return k in this.s.trees && this.s.trees[k] <= this.s.day; }

  nearestTree(b) {
    const [w, h] = this.sizeOf(b);
    const cx = b.x + (w - 1) / 2, cy = b.y + (h - 1) / 2;
    let best = null, bestD = Infinity;
    for (const k of Object.keys(this.s.trees).sort()) {
      if (!this.treeStanding(k)) continue;
      const [x, y] = k.split(',').map(Number);
      const dist = Math.abs(x - cx) + Math.abs(y - cy);
      if (dist <= this.rules.wood.radius && dist < bestD) { bestD = dist; best = k; }
    }
    return best;
  }

  chop(k) { if (k) this.s.trees[k] = this.s.day + this.rules.wood.regrowDays; }

  // ---------- chantiers ----------

  // Un chantier deplace ne demande aucun materiau ; il se remonte en la moitie du temps.
  siteCost(b) { return b.moved ? {} : b.upgrading ? this.rules.tier2.upgrade : b.derelict ? this.repairCost(b) : this.def(b).spansWater && b.len ? Object.fromEntries(Object.entries(this.def(b).cost).map(([g, n]) => [g, n * b.len])) : this.def(b).cost; } // un pont : le prix par case
  // un batiment delabre : la moitie de son prix (arrondie vers le haut), ou 2 bois s'il etait gratuit
  repairCost(b) {
    const c = Object.entries(this.def(b).cost || {}).filter(([, n]) => n > 0);
    return c.length ? Object.fromEntries(c.map(([g, n]) => [g, Math.ceil(n / 2)])) : { wood: 2 };
  }
  siteSeconds(b) {
    const M = this.rules.move, d = this.def(b);
    return b.moved || b.derelict ? (d.build || M.baseSeconds) * M.factor : d.build;
  }
  siteReady(b) { return b.site && !b.hold && Object.entries(this.siteCost(b)).every(([g, n]) => (b.inv[g] || 0) >= n); }

  // Le chantier pret le plus proche, si c'est le soir ou s'il est en heures supplementaires.
  siteFor(r) {
    const evening = this.isEvening();
    let best = null, bestCost = Infinity;
    for (const b of this.s.buildings) {
      if (!this.siteReady(b) || !(evening || b.overtime) || this.feastTonight()) continue; // soir de fete : personne ne batit
      const c = this.distance(tileOf(r), this.doorOf(b));
      if (c != null && c < bestCost) { best = b; bestCost = c; }
    }
    return best;
  }

  construct(r, b) {
    r.atWork = false;
    const res = this.goTo(r, this.doorOf(b));
    if (res === 'blocked') { this.alert(b, 'alert.no_path'); return say(r, 'res.no_path', { building: b.type }); }
    if (res === 'walking') return say(r, 'res.going_to_build', { building: b.type });
    say(r, 'res.building', { building: b.type });
    b.build += this.speedOf(r);
    // batir en plein jour, en plus de son travail, use la sante
    if (!this.isEvening()) r.health = Math.max(0, r.health - this.rules.build.overtimeHealthPerHour / this.hourTicks());
    if (b.build >= this.siteSeconds(b) * TICKS_PER_SECOND) this.finishSite(b);
  }

  // Un enfant qui ne travaille pas joue autour de l'endroit ou il est.
  play(r) {
    say(r, 'res.playing', {});
    if (r.route && r.route.length) return;
    if ((this.s.tick + r.id * 7) % 60 !== 0) return;
    const [x, y] = tileOf(r);
    // (bogue vu par elle) un enfant arrive au bord de la carte : il vient d'abord jouer au village
    const [hx, hy] = this.heart();
    if (Math.hypot(x - hx, y - hy) > 8) {
      const spot = this.nearestWalkable([hx, hy]);
      if (spot && this.goTo(r, spot) !== 'blocked') return;
    }
    const k = this.s.tick + r.id * 13;
    const target = [x + (k % 3) - 1, y + (Math.floor(k / 3) % 3) - 1];
    if (this.inBounds(...target) && this.cost(...target) !== Infinity) this.goTo(r, target);
  }

  finishSite(b) {
    if (b.type === 'memorial') { // enterre : il ne pese plus sur le village
      this.s.bodies = this.s.bodies.filter(d => d.site !== b.id);
      b.site = false; b.overtime = false; delete b.build; b.planted = this.s.day;
      return;
    }
    const work = this.def(b).earthwork;
    if (work) { // la case change de nature, et le chantier disparait
      const k = b.x + ',' + b.y;
      this.removeBuilding(b);
      if (work === 'dig') { this.setTerrain(b.x, b.y, '~'); this.s.dug[k] = 1; }
      else { this.setTerrain(b.x, b.y, '.'); delete this.s.dug[k]; delete this.s.pollution[k]; }
      this.changed();
      return;
    }
    for (const [g, n] of Object.entries(this.siteCost(b))) b.inv[g] -= n;
    if (!b.moved && !b.burnt && !b.derelict) this.s.stats.built = (this.s.stats.built || 0) + 1;
    if (b.upgrading) { b.tier = 2; delete b.upgrading; } // la hutte est maintenant en pierre et argile
    b.site = false; b.overtime = false; delete b.build; delete b.moved; delete b.burnt; delete b.derelict;
    if (b.felled) { this.put('wood', b.felled); delete b.felled; } // les arbres abattus pour faire de la place
  }

  // Ce qui pousse dans un champ : du grain ou des herbes. Ce qui est deja recolte reste a emporter.
  setCrop(id, crop) {
    const b = this.byId.get(id);
    if (!b || !this.defs.buildings[b.type].herbs || b.site) return false;
    if (crop === 'herbs') b.crop = 'herbs'; else delete b.crop;
    b.prog = 0;
    return true;
  }

  // Enterrer un mort qui attend : un petit chantier du soir sur une case libre ; un arbre y poussera.
  waitingBodies() { return this.s.bodies.filter(d => !d.site); }
  plantMemorial(x, y) {
    const body = this.waitingBodies()[0];
    if (!body) return { ok: false, reason: 'place.no_body' };
    const res = this.build('memorial', x, y);
    if (!res.ok) return res;
    this.byId.get(res.id).name = body.name;
    body.site = res.id;
    return res;
  }

  // Le joueur decide de reparer une maison brulee : le chantier demarre.
  repair(id) {
    const b = this.byId.get(id);
    if (!b || !b.hold) return false;
    delete b.hold;
    this.produce(b); // (retour de jeu) le statut suit tout de suite, meme en pause
    this.changed();
    return true;
  }

  // (sa demande) demolir : le batiment disparait tout de suite. On recupere ce qu'il contenait et la moitie
  // de son prix (un chantier pas fini rend ce qui a ete livre). Les maisons des personnages, les arbres
  // du souvenir et le moulin restent (l'histoire en a besoin).
  canDemolish(b) {
    if (!b) return 'place.unknown';
    if (b.owner) return 'demolish.home';
    if (b.type === 'memorial') return 'demolish.memorial';
    if (b.type === 'mill') return 'demolish.mill';
    if (b.type === 'shed') return 'demolish.shed'; // l'histoire en a besoin
    if (this.def(b).earthwork) return 'demolish.earthwork';
    return null;
  }
  demolish(id) {
    const b = this.byId.get(id);
    const no = this.canDemolish(b);
    if (no) return { ok: false, reason: no };
    const back = { ...b.inv };
    if (!b.site) for (const [g, n] of Object.entries(this.def(b).cost || {})) back[g] = (back[g] || 0) + Math.floor(n / 2);
    this.removeBuilding(b);
    let lost = 0;
    for (const [g, n] of Object.entries(back)) if (n > 0) lost += n - this.put(g, n);
    return { ok: true, back, lost };
  }

  // (sa demande) le decor pose par le joueur : arbres, buissons, petits decors. Il coute du bois, pris tout de
  // suite dans les entrepots ; on marche a travers (il ne sert qu'a embellir) ; Erase l'enleve, sans rembourser.
  decorCost(kind) { const c = this.rules.decor; return /^(maple|birch|willow)$/.test(kind) ? c.tree : kind.startsWith('bush') ? c.bush : c.small; }
  placeDecor(kind, x, y) {
    if (!this.inBounds(x, y) || this.terrain(x, y) !== '.' || this.buildingAt(x, y)) return { ok: false, reason: 'place.blocked' };
    const list = this.s.decor || (this.s.decor = []);
    if (list.some(d => d[1] === x && d[2] === y)) return { ok: false, reason: 'place.blocked' };
    const cost = this.decorCost(kind);
    if (this.stock('wood') < cost) return { ok: false, reason: 'decor.no_wood' };
    this.take('wood', cost);
    list.push([kind, x, y]);
    return { ok: true };
  }
  eraseDecor(x, y) {
    const list = this.s.decor || [], n = list.length;
    this.s.decor = list.filter(d => d[1] !== x || d[2] !== y);
    return this.s.decor.length !== n;
  }

  setOvertime(id, on) {
    const b = this.byId.get(id);
    if (!b || !b.site) return false;
    b.overtime = !!on;
    return true;
  }

  beds() { return this.s.buildings.reduce((n, b) => n + (b.site ? 0 : this.def(b).beds || 0), 0); }
  sleepers() { return this.s.residents.filter(r => r.kind !== 'swallow').length; } // les hirondelles nichent sous les toits
  freeBeds() { return this.beds() - this.sleepers(); }

  alert(b, key) { b.alert = { key, until: this.s.tick + ALERT_TICKS }; }

  // ---------- residents ----------

  // Avance d'un pas vers une case. Retourne 'arrived', 'walking' ou 'blocked'.
  goTo(r, target) {
    if (!r.route || !r.goal || r.goal[0] !== target[0] || r.goal[1] !== target[1]) {
      const path = this.findRoute(tileOf(r), target);
      r.goal = target.slice();
      if (!path) { r.route = null; return 'blocked'; }
      r.route = path.slice();
      if (!r.route.length && (r.x !== target[0] || r.y !== target[1])) r.route.push(target.slice());
    }
    if (!r.route.length && r.x === target[0] && r.y === target[1]) return 'arrived';
    return 'walking';
  }

  walk(r) {
    if (!r.route || !r.route.length) return;
    // (sa remarque : la demarche saccadait) le reste du pas continue vers la case suivante,
    // au lieu de s'arreter net sur chaque case (un pas presque perdu a chaque case)
    const sick = r.health < this.rules.needs.sickBelow;
    let left = DT * (sick ? this.rules.needs.sickSpeed : 1) * this.speedOf(r); // en temps : la vitesse depend du sol de chaque case
    while (left > 1e-9 && r.route && r.route.length) {
      const [tx, ty] = r.route[0];
      const c = this.cost(tx, ty);
      if (c === Infinity) { r.route = null; return; }
      const step = left / c;
      const dx = tx - r.x, dy = ty - r.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= step) { r.x = tx; r.y = ty; r.route.shift(); left -= dist * c; }
      else { r.x += dx / dist * step; r.y += dy / dist * step; left = 0; }
    }
  }

  // (sa demande) ou rentre quelqu'un qui n'a rien a faire : sa maison de personnage, sinon le lit que
  // la nuit lui donnerait (memes regles que endDay), sinon le coeur du village.
  homeOf(r) {
    const s = this.s;
    const own = s.buildings.find(b => b.owner === r.name.toLowerCase() && !b.site && !b.hold);
    if (own) return own;
    if (r.kind === 'swallow') return null;
    const huts = s.buildings.filter(b => this.def(b).beds && !b.site).sort((a, b) => a.id - b.id);
    const beds = [];
    for (const h of huts) for (let i = 0; i < this.def(h).beds; i++) beds.push(h);
    let i = 0;
    for (const x of s.residents.slice().sort((a, b) => a.id - b.id)) {
      if (x.kind === 'swallow') continue;
      if (x === r) return beds[i] || null;
      i++;
    }
    return null;
  }
  goHome(r) {
    const h = this.homeOf(r);
    const spot = h ? this.doorOf(h) : this.nearestWalkable(this.heart());
    if (!spot) return;
    if (Math.hypot(r.x - spot[0], r.y - spot[1]) < 1.5 || (r.homeWait || 0) > this.s.tick) return; // deja rendu, ou chemin bloque tout a l'heure
    if (this.goTo(r, spot) === 'blocked') r.homeWait = this.s.tick + 300;
  }

  work(r) {
    const b = this.byId.get(r.work);
    if (!b) { r.atWork = false; this.goHome(r); return say(r, 'res.no_job', {}); }
    const res = this.goTo(r, this.doorOf(b));
    r.atWork = res === 'arrived';
    if (res === 'arrived') say(r, 'res.working', { building: b.type });
    else if (res === 'walking') say(r, 'res.going_to_work', { building: b.type });
    else { this.alert(b, 'alert.no_path'); say(r, 'res.no_path', { building: b.type }); }
  }

  haul(r) {
    if (r.wait > 0) { r.wait--; if (r.status === 'res.idle' && !r.task) this.goHome(r); return; }
    if (!r.task) {
      if (!this.pickTask(r)) { r.wait = IDLE_TICKS; say(r, 'res.idle', {}); this.goHome(r); }
      return;
    }
    const t = r.task;
    if (t.phase === 'pickup' && r.job !== 'hauler') { this.release(t); r.task = null; return; }
    if (t.phase === 'pickup') {
      const src = this.byId.get(t.src);
      const res = this.goTo(r, this.doorOf(src));
      if (res === 'blocked') {
        this.release(t);
        r.task = null; r.wait = RETRY_TICKS;
        this.alert(src, 'alert.no_path');
        return say(r, 'res.no_path', { building: src.type });
      }
      if (res === 'walking') return say(r, 'res.fetching', { qty: t.qty, good: t.good, building: src.type });
      const take = Math.min(t.qty, src.inv[t.good] || 0);
      src.resOut[t.good] -= t.qty;
      src.inv[t.good] = (src.inv[t.good] || 0) - take;
      const dst = this.byId.get(t.dst);
      if (dst && take < t.qty) dst.resIn[t.good] -= t.qty - take;
      if (take === 0) { r.task = null; return; }
      t.qty = take;
      r.carry = { good: t.good, qty: take };
      t.phase = 'deliver';
      return;
    }
    // phase de livraison : le porteur a les marchandises en main
    let dst = t.dst != null ? this.byId.get(t.dst) : null;
    let res = dst ? this.goTo(r, this.doorOf(dst)) : 'blocked';
    if (res === 'blocked') {
      if (dst) { dst.resIn[t.good] -= t.qty; this.alert(dst, 'alert.no_path'); }
      const lost = dst ? dst.type : t.lostType;
      dst = this.findDropOff(r, t.good, t.qty);
      if (!dst) {
        t.dst = null; t.lostType = lost; r.wait = RETRY_TICKS;
        return say(r, 'res.stuck', { qty: t.qty, good: t.good, building: lost });
      }
      dst.resIn[t.good] = (dst.resIn[t.good] || 0) + t.qty;
      t.dst = dst.id;
      res = this.goTo(r, this.doorOf(dst));
    }
    if (res === 'walking') return say(r, 'res.delivering', { qty: t.qty, good: t.good, building: dst.type });
    dst.inv[t.good] = (dst.inv[t.good] || 0) + t.qty;
    dst.resIn[t.good] -= t.qty;
    // le premier sac de grain qui arrive au moulin (le mini tutoriel le suit)
    if (!this.s.firstGrain && t.good === 'grain' && this.def(dst).recipe?.in?.grain) this.s.firstGrain = { name: r.name, day: this.s.day, qty: t.qty };
    r.carry = null; r.task = null;
  }

  release(t) {
    const src = this.byId.get(t.src), dst = this.byId.get(t.dst);
    if (t.phase === 'pickup' && src) src.resOut[t.good] -= t.qty;
    if (dst) dst.resIn[t.good] -= t.qty;
  }

  // Le plus proche batiment accessible qui peut recevoir ce que le porteur tient.
  findDropOff(r, g, qty) {
    let best = null, bestCost = Infinity;
    for (const b of this.s.buildings) {
      if (!this.accepts(b, g) || this.space(b, g) < qty) continue;
      const c = this.distance(tileOf(r), this.doorOf(b));
      if (c != null && c < bestCost) { best = b; bestCost = c; }
    }
    return best;
  }

  // ---------- l'inventaire central : la somme des entrepots ----------

  stores() { return this.s.buildings.filter(b => this.def(b).storage).sort((a, b) => a.id - b.id); }
  stock(g) { return this.stores().reduce((n, b) => n + Math.max(0, this.available(b, g)), 0); }
  storeSpace(g) { return this.stores().reduce((n, b) => n + Math.max(0, this.space(b, g)), 0); }

  // Retire n unites des entrepots (sans toucher a ce que les porteurs ont reserve). Retourne ce qui a ete pris.
  take(g, n) {
    let got = 0;
    for (const b of this.stores()) {
      const k = Math.min(n - got, Math.max(0, this.available(b, g)));
      if (k > 0) { b.inv[g] -= k; got += k; }
      if (got === n) break;
    }
    return got;
  }

  put(g, n) {
    let left = n;
    for (const b of this.stores()) {
      const k = Math.min(left, Math.max(0, this.space(b, g)));
      if (k > 0) { b.inv[g] = (b.inv[g] || 0) + k; left -= k; }
    }
    return n - left;
  }

  // ---------- champs, pesticide, riviere ----------

  // Rendement d'un champ : sa fertilite, plus un bonus de pesticide qui s'use a chaque dose.
  yieldOf(b) {
    const f = this.rules.field;
    const bonus = b.spray ? f.sprayBonus * Math.pow(f.resistance, b.doses) : 0;
    return (b.fert / 100) * (1 + bonus);
  }

  // Les barils de pesticide : la marchande les apporte a partir du printemps de l'annee 2.
  barrelsOpen() { return !!this.s.story.barrels; } // un moment du scenario (data/story.json) les debloque

  // Raccourci de test (cache) : sauter a l'aube d'une annee, sans bilan des jours sautes.
  skipToYear(y) {
    const s = this.s;
    s.day = (y - 1) * 4 * this.rules.seasons.days + 1;
    s.dayTick = 0;
    this.runStory('dawn', {});
    s.trader = this.barrelsOpen() && s.day % this.rules.trader.everyDays === 0 ? { day: s.day } : null;
    return s.day;
  }

  // ---------- les indicateurs : des tendances, pas seulement des stocks ----------

  // Production par jour : la journee en cours projetee, ou hier tant que la journee vient de commencer.
  madePerDay(g) {
    const s = this.s, made = (s.stats[g] || 0) - (s.dayMark[g] || 0);
    const part = s.dayTick / this.dayTicks();
    if (part < 0.25 && s.madeYesterday) return s.madeYesterday[g] || 0;
    return part > 0 ? Math.round(made / part) : 0;
  }
  // La place totale dans les entrepots pour une marchandise.
  storeCapacity(g) { return this.stores().reduce((n, b) => n + this.capacity(b, g), 0); }

  // combien de grains le moulin prend pour une farine
  grainPerFlour() {
    const food = this.rules.needs.food;
    const mill = Object.values(this.defs.buildings).find(d => d.recipe && d.recipe.out && d.recipe.out[food]);
    return mill ? (mill.recipe.in.grain || 1) / mill.recipe.out[food] : 1;
  }
  // les repas en reserve : la farine, plus le grain qui deviendra de la farine
  foodStock() { return this.totalGoods(this.rules.needs.food) + Math.floor(this.totalGoods('grain') / this.grainPerFlour()); }

  kpis() {
    const s = this.s, R = this.rules;
    const eat = s.residents.length;
    const flour = { stock: this.stock(R.needs.food), made: this.madePerDay(R.needs.food), eat };
    // l'hiver : a l'automne, combien de nuits le bois tiendra ; en hiver, ce qu'il reste a tenir
    let winter = null;
    const sea = this.season();
    if (sea.index >= 2) {
      const huts = s.buildings.filter(b => this.def(b).beds && !b.site).length;
      const per = huts * R.winter.heatPerHutByYear[Math.min(sea.year, R.winter.heatPerHutByYear.length) - 1];
      const wood = this.stock('wood');
      const left = R.seasons.days - sea.dayIn + 1;
      winter = sea.index === 2
        ? { in: left, nights: per ? Math.floor(wood / per) : null, need: R.seasons.days, wood, per, huts }
        : { in: 0, nights: per ? Math.floor(wood / per) : null, need: left, wood, per, huts };
      // la nourriture pour l'hiver : la reserve (farine + grain) contre ce qu'il faut manger jusqu'au printemps
      const nights = sea.index === 2 ? R.seasons.days : left;
      const per2 = this.grainPerFlour();
      winter.food = {
        have: this.foodStock(),
        need: s.residents.length * nights,
        room: this.storeCapacity(R.needs.food) + Math.floor(this.storeCapacity('grain') / per2),
      };
    }
    const idle = s.residents.filter(r => this.isIdle(r));
    return { flour, winter, beds: { beds: this.beds(), n: this.sleepers() }, idle: idle.length };
  }

  setSpray(id, on) {
    const b = this.byId.get(id);
    if (!b || !this.def(b).farm) return false;
    if (on && !this.barrelsOpen()) return false; // les barils arrivent au printemps de l'annee 2 (acte 2)
    b.spray = !!on;
    return true;
  }

  // La case de riviere ou ruisselle un champ : l'eau la plus proche de son centre.
  runoffTile(b) {
    const [w, h] = this.sizeOf(b);
    const cx = b.x + (w - 1) / 2, cy = b.y + (h - 1) / 2;
    let best = null, bestD = Infinity;
    for (let y = 0; y < this.s.height; y++) for (let x = 0; x < this.s.width; x++) {
      if (this.terrain(x, y) !== '~') continue;
      const d = Math.abs(x - cx) + Math.abs(y - cy);
      if (d < bestD) { bestD = d; best = [x, y]; }
    }
    return best;
  }

  pollutionAt(x, y) { return this.s.pollution[x + ',' + y] || 0; }

  // L'eau d'un puits : la pire case de riviere qui le touche.
  waterOf(well) {
    let worst = 0, touches = false;
    this.forFootprint(well.type, well.x, well.y, (cx, cy) => {
      for (const [ax, ay] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
        if (this.inBounds(ax, ay) && this.terrain(ax, ay) === '~') { touches = true; worst = Math.max(worst, this.pollutionAt(ax, ay)); }
      }
    });
    // (sa demande) un puits loin de l'eau puise dans la nappe souterraine, contaminee comme l'eau creusee
    return touches ? worst : this.s.groundwater || 0;
  }

  // Une fois par seconde : les champs traites ruissellent, et la pollution descend le courant (vers le bas de la carte).
  flow() {
    const R = this.rules, P = this.s.pollution;
    for (const b of this.s.buildings) {
      if (!b.spray) continue;
      const tile = this.runoffTile(b);
      if (!tile) continue;
      const k = tile[0] + ',' + tile[1];
      P[k] = Math.min(R.river.max, (P[k] || 0) + R.field.runoffPerDay / R.day.realSeconds);
    }
    const next = {};
    for (const k of Object.keys(P).sort()) {
      const [x, y] = k.split(',').map(Number);
      const p = P[k];
      const down = [];
      for (let dx = -1; dx <= 1; dx++) if (this.inBounds(x + dx, y + 1) && this.terrain(x + dx, y + 1) === '~') down.push((x + dx) + ',' + (y + 1));
      const moving = p * R.river.flow;
      next[k] = (next[k] || 0) + (p - moving) * (1 - R.river.decay);
      for (const d of down) next[d] = (next[d] || 0) + moving / down.length;
    }
    // l'eau creusee vient de la nappe souterraine, contaminee elle aussi : au moins la moyenne de la riviere
    // (les puits loin de l'eau y puisent aussi)
    const dug = Object.keys(this.s.dug);
    let sum = 0, n = 0;
    for (let y = 0; y < this.s.height; y++) for (let x = 0; x < this.s.width; x++) {
      const k = x + ',' + y;
      if (this.terrain(x, y) === '~' && !this.s.dug[k]) { sum += next[k] || 0; n++; }
    }
    const ground = n ? sum / n : 0;
    this.s.groundwater = Math.round(ground * 1000) / 1000;
    for (const k of dug) next[k] = Math.max(next[k] || 0, ground);
    this.s.pollution = {};
    for (const k of Object.keys(next).sort()) {
      const v = Math.min(R.river.max, next[k]);
      if (v >= 0.05) this.s.pollution[k] = Math.round(v * 1000) / 1000;
    }
  }

  // ---------- la nuit : le bilan ----------

  // Fin de journee : pesticide paye, repas, eau, sante, morts, marchande. Retourne le bilan (aussi dans s.report).
  endDay() {
    const R = this.rules, s = this.s;
    const rep = { day: s.day, sprayed: 0, stopped: [], ate: 0, hungry: 0, water: null, sick: 0, deaths: [], outside: [], fire: 0, collapsed: [] };
    rep.margins = []; rep.waiting = [];
    this.runStory('night', rep);
    for (const b of s.buildings) {
      if (!this.def(b).farm) continue;
      if (b.spray) {
        if (this.take('barrel', 1) === 1) {
          b.doses++; rep.sprayed++;
          b.fert = Math.max(0, b.fert - R.field.sprayFertilityLoss);
        } else { b.spray = false; rep.stopped.push(b.id); }
      } else if (b.fert < R.field.fertility) {
        b.fert = Math.min(R.field.fertility, b.fert + R.field.recover);
      }
    }
    const wells = s.buildings.filter(b => this.def(b).well && !b.site); // un puits en chantier ne donne pas d'eau
    const water = wells.length ? Math.min(...wells.map(w => this.waterOf(w))) : null;
    rep.water = water == null ? null : Math.round(water);
    const N = R.needs;
    let cups = this.waterCap(); // (sa demande) un puits ne sert qu'un certain nombre de gens : les derniers arrives ont soif
    rep.thirsty = 0;
    const winter = this.isWinter(), sea = this.season();
    // le chauffage : en hiver, chaque hutte brule du bois ; sans bois, on y a froid
    const huts = s.buildings.filter(b => this.def(b).beds && !b.site).sort((a, b) => a.id - b.id);
    const warm = new Map();
    rep.heat = null;
    if (winter) {
      const need = R.winter.heatPerHutByYear[Math.min(sea.year, R.winter.heatPerHutByYear.length) - 1];
      rep.heat = { burned: 0, cold: 0 };
      for (const h of huts) {
        const want = h.tier === 2 ? Math.ceil(need / 2) : need; // la pierre et l'argile gardent la chaleur : moitie moins de bois
        const got = this.take('wood', want);
        if (got < want) this.put('wood', got); // pas assez pour la nuit : on garde le bois
        else rep.heat.burned += got;
        warm.set(h.id, got === want);
      }
    }
    // l'infirmerie : les plus malades y dorment, une herbe chacun, s'il y a quelqu'un pour soigner
    const cared = new Set();
    rep.cared = [];
    const wards = s.buildings.filter(b => this.def(b).care && !b.site && s.residents.some(r => r.work === b.id));
    const sickest = s.residents.filter(r => r.health < N.sickBelow).sort((a, b) => a.health - b.health || a.id - b.id);
    for (const w of wards) {
      let places = this.def(w).care;
      while (places > 0 && (w.inv.herbs || 0) > 0 && sickest.length) {
        const r = sickest.shift();
        w.inv.herbs--; places--;
        cared.add(r.id); rep.cared.push(r.name);
      }
    }
    // un mort qui attend d'etre enterre rend le village malade
    rep.unburied = s.bodies.map(d => d.name);
    const grief = s.bodies.length ? R.burial.sickPerNight : 0;
    const beds = [];
    for (const h of huts) for (let i = 0; i < this.def(h).beds; i++) beds.push(h.id);
    for (const r of s.residents.slice().sort((a, b) => a.id - b.id)) {
      const ate = this.take(N.food, 1) === 1;
      const dirty = water != null && water > N.dirtyFrom;
      const nest = r.kind === 'swallow', ward = cared.has(r.id);
      const hut = nest || ward ? null : beds.shift();
      const inside = nest || ward || hut != null;
      const cold = winter && hut != null && !warm.get(hut);
      if (!inside) rep.outside.push(r.name);
      if (cold) rep.heat.cold++;
      let delta = 0;
      const drank = water != null && cups-- > 0;
      if (water != null && !drank) rep.thirsty++;
      if (ate) rep.ate++; else { rep.hungry++; delta -= N.hunger; }
      if (!drank) delta -= N.thirst;
      else if (dirty) delta -= Math.round(water * N.dirtyFactor);
      if (!inside) delta -= winter ? R.winter.outside : R.sleep.outside;
      if (cold) delta -= R.winter.cold;
      delta -= grief;
      if (ward) delta += R.care.heal;
      else if (ate && drank && !dirty && inside && !cold) delta += N.recover;
      r.health = Math.round(Math.max(0, Math.min(N.healthMax, r.health + delta)));
      const cause = !ate ? 'hunger' : !drank ? 'thirst' : dirty ? 'water' : !inside ? 'cold' : grief ? 'grief' : 'tired';
      if (r.health <= 0 && this.isCast(r)) { r.health = 1; r.bedridden = true; rep.collapsed.push(r.name); } // un personnage principal ne meurt pas : il s'alite
      else if (r.health <= 0) rep.deaths.push({ id: r.id, name: r.name, cause });
      else if (r.health < N.sickBelow) rep.sick++;
      if (r.bedridden && r.health >= N.sickBelow) r.bedridden = false; // gueri : il se releve
    }
    if (this.feastTonight()) { // la fete : tout le monde regagne de la sante, et la scene passe avant les autres
      rep.feast = true;
      for (const r of s.residents) if (r.health > 0) r.health = Math.min(N.healthMax, r.health + R.feast.health);
      if (rep.cutscene) (s.cutQueue = s.cutQueue || []).unshift(rep.cutscene);
      rep.cutscene = 'feast';
    }
    s.stats.eaten = (s.stats.eaten || 0) + rep.ate;
    for (const d of rep.deaths) this.bury(s.residents.find(r => r.id === d.id));
    if (!s.residents.some(r => !r.bedridden)) { s.over = true; s.report = rep; return rep; } // plus personne debout
    // ce qui a ete produit aujourd'hui, pour les tendances du lendemain matin
    s.madeYesterday = {};
    for (const g of Object.keys(this.defs.goods)) s.madeYesterday[g] = (s.stats[g] || 0) - (s.dayMark[g] || 0);
    s.dayMark = { ...s.stats };
    s.day++;
    s.dayTick = 0;
    this.runStory('dawn', rep);
    s.trader = this.barrelsOpen() && s.day % R.trader.everyDays === 0 ? { day: s.day } : null;
    this.dawn(rep);
    this.leaveTraces(rep);
    s.report = rep;
    return rep;
  }

  // ---------- les traces de la nuit ----------
  // Pendant que le joueur dort, Muchu vit : au matin, une petite chose que personne n'a demandee.
  // Une trace par matin (a partir du jour 2), pres d'un endroit qui a du sens ; elle s'efface le soir suivant.
  leaveTraces(rep) {
    const s = this.s;
    s.traces = [];
    if (s.day < 2 || !this.s.residents.some(r => this.isSleeper(r))) return;
    const homeOf = name => s.buildings.find(b => b.owner === name.toLowerCase() && !b.site);
    const doorNear = b => b && (this.doorOf(b) || [b.x, b.y + 1]);
    // ou chercher, sans dire quoi (sa demande : un indice plus clair)
    const placeOf = b => b.owner ? { key: 'trace.near_home', name: b.owner[0].toUpperCase() + b.owner.slice(1) } : { key: 'trace.near_hut' };
    const options = [];
    for (const b of s.buildings) if (b.type === 'memorial' && !b.site) options.push(['grave_flowers', [b.x, b.y + 1], b.name && !b.past ? { key: 'trace.near_grave', name: b.name } : { key: 'trace.near_tree' }]);
    const pip = s.residents.find(r => r.name === 'Pip');
    if (pip) options.push(['toy_truck', [Math.round(pip.x), Math.round(pip.y)], { key: 'trace.near_pip' }]);
    for (const r of s.residents) if (r.bedridden || r.health < this.rules.needs.sickBelow) {
      const home = homeOf(r.name) || s.buildings.find(b => this.def(b).beds && !b.site);
      if (home) options.push(['blanket', doorNear(home), placeOf(home)]);
    }
    const homes = s.buildings.filter(b => b.owner && !b.site);
    const sea = this.season().index;
    for (const [i, kind] of (sea >= 2 ? ['firewood', 'bucket', 'bench', 'teacup', 'cairn'] : ['bucket', 'bench', 'teacup', 'cairn']).entries()) {
      const home = homes[(s.day + i) % Math.max(1, homes.length)];
      if (home) options.push([kind, doorNear(home), placeOf(home)]);
    }
    if (!options.length) return;
    const [kind, near, place] = options[(s.day * 7 + 3) % options.length];
    // une case libre a cote (pas sur un chemin ni devant une porte)
    const doors = s.buildings.map(b => this.doorOf(b)).filter(Boolean).map(d => d.join(','));
    for (let r = 1; r <= 3; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = near[0] + dx, y = near[1] + dy;
      if (s.traces.length || !this.inBounds(x, y) || this.terrain(x, y) !== '.' || this.buildingAt(x, y) || this.hasPath(x, y) || doors.includes(x + ',' + y) || (x + ',' + y) in s.trees) continue;
      s.traces.push({ kind, x, y, day: s.day, place });
    }
    if (s.traces.length && rep) rep.trace = kind;
  }

  // ---------- l'aube : saisons, arbres, voyageurs ----------

  dawn(rep) {
    const s = this.s, T = this.rules.travelers;
    const sea = this.season(), before = this.seasonOf(s.day - 1);
    rep.arrived = []; rep.left = []; rep.familyWaiting = false;
    s.familyWaiting = false;
    if (sea.index !== before.index) rep.season = sea.name;
    if (sea.index === 3) for (const k of Object.keys(s.trees)) if (s.trees[k] > s.day - 1) s.trees[k]++; // l'hiver, rien ne repousse
    // les hirondelles repartent au premier jour de l'hiver, et reviennent au printemps
    if (sea.index === 3 && sea.dayIn === 1) {
      for (const r of s.residents.filter(r => r.kind === 'swallow')) { rep.left.push(r.name); this.removeResident(r, false); }
    }
    if (sea.index === 0 && sea.dayIn === T.swallows.arriveDay && !s.residents.some(r => r.kind === 'swallow')) {
      for (const name of T.swallows.names) this.arrive(rep, name, 'swallow', false);
    }
    if (sea.index === 3) return; // personne ne voyage l'hiver
    const food = n => this.stock(this.rules.needs.food) >= s.residents.length + n;
    const fam = T.family.members;
    if (!s.familyJoined && sea.index >= T.family.fromSeason) {
      if (this.freeBeds() >= fam.length && food(fam.length)) {
        s.familyJoined = true;
        for (const m of fam) this.arrive(rep, m.name, 'opossum', !!m.child);
      } else rep.familyWaiting = { beds: this.freeBeds(), n: fam.length, flour: this.stock(this.rules.needs.food), need: s.residents.length + fam.length };
    }
    s.familyWaiting = rep.familyWaiting;
    if (s.day % T.loneEveryDays === 0 && this.freeBeds() >= 1 && food(1)) {
      this.arrive(rep, T.lone[s.nameIndex % T.lone.length], 'villager', false);
      s.nameIndex++;
    }
  }

  arrive(rep, name, kind, child) {
    const spot = this.nearestWalkable(this.s.entry) || this.s.entry;
    this.addResident(name, 'hauler', null, spot[0], spot[1], kind, child);
    rep.arrived.push(name);
  }

  // Un villageois meurt : ce qu'il portait finit sa route, sa tache est liberee, une tombe reste.
  bury(r) { this.removeResident(r, true); }

  // Un resident quitte le village (mort ou depart) : ses livraisons ne se perdent pas.
  removeResident(r, grave) {
    if (!r) return;
    const t = r.task;
    if (t && t.phase === 'pickup') this.release(t);
    if (t && t.phase === 'deliver') {
      const dst = t.dst != null ? this.byId.get(t.dst) : null;
      if (dst) { dst.inv[t.good] = (dst.inv[t.good] || 0) + t.qty; dst.resIn[t.good] -= t.qty; }
      else this.s.stats.lost = (this.s.stats.lost || 0) + t.qty;
    }
    if (grave) this.s.bodies.push({ name: r.name, day: this.s.day, site: null }); // le village demande de l'enterrer
    this.s.residents = this.s.residents.filter(o => o !== r);
  }

  // ---------- le scenario (data/story.json) ----------

  isCast(r) { return this.story.cast.includes(r.name); }
  // sans rien a faire : un porteur desoeuvre, ou Muchu (sa demande : elle compte comme les autres, pas a part)
  isIdle(r) { return (r.job === 'hauler' && r.status === 'res.idle') || r.job === 'sleeper'; }
  isSleeper(r) { return r.name === this.story.sleeper; }
  // le metier quand on n'a pas de poste : l'enfant joue, la dormeuse dort, les autres portent
  restJob(r) { return r.child ? 'child' : this.isSleeper(r) ? 'sleeper' : 'hauler'; }
  act() { return Math.min(3, this.season().year); } // un acte = une annee

  // Muchu rentre chez elle et dort.
  doze(r) {
    const home = this.s.buildings.find(b => b.owner === r.name.toLowerCase() && !b.site);
    const res = home ? this.goTo(r, this.doorOf(home)) : 'arrived';
    say(r, res === 'walking' ? 'res.going_home' : 'res.asleep', {});
  }

  // Les moments de l'histoire. `moment` : 'night' (bilan), 'dawn' (aube) ou 'lift' (la main souleve quelqu'un).
  // Un moment arrive une seule fois. S'il a besoin d'un personnage malade ou absent, il attend.
  // Retourne les moments joues (pour l'affichage : phrase, note du registre).
  runStory(moment, rep, extra = {}) {
    const s = this.s, done = [];
    for (const beat of this.story.beats) {
      if (beat.id in s.story || !this.storyWhen(beat.when, moment, extra)) continue;
      const missing = (beat.needs || []).filter(name => {
        const r = s.residents.find(x => x.name === name);
        return !r || r.bedridden || r.health < this.rules.needs.sickBelow;
      });
      if (missing.length) { if (rep && rep.waiting) rep.waiting.push(...missing); continue; }
      s.story[beat.id] = s.day;
      const doIt = beat.do || {};
      if (doIt.burnHuts) this.burnHuts(rep || {}, doIt.burnHuts);
      if (doIt.breakMill) s.millBroken = true; // le moulin s'arrete
      if (doIt.dream && rep) rep.dream = beat.id; // la nuit, le mini-jeu du reve (le moulin est repare au matin)
      if (doIt.fixMill) s.millBroken = false;
      if (doIt.act && rep) rep.act = doIt.act; // l'ecran du nouvel acte, apres la cinematique
      if (beat.cutscene && rep) { // la cinematique passe avant le bilan ; une seule par nuit, les autres attendent
        if (rep.cutscene) (s.cutQueue = s.cutQueue || []).push(beat.cutscene); else rep.cutscene = beat.cutscene;
      }
      if (beat.margin) {
        s.register.push({ day: s.day, key: beat.margin });
        if (rep && rep.margins) rep.margins.push(beat.margin);
      }
      done.push(beat);
    }
    if (rep && !rep.cutscene && s.cutQueue && s.cutQueue.length && moment !== 'lift') rep.cutscene = s.cutQueue.shift(); // celle qui attendait
    return done;
  }

  storyWhen(w, moment, extra) {
    if (!w) return false;
    if (w.after != null && this.s.story[w.after] == null) return false; // seulement apres un autre moment
    if (w.night != null) return moment === 'night' && this.s.day >= w.night;
    if (w.dawn != null) return moment === 'dawn' && this.s.day >= w.dawn; // l'aube de ce jour (ou apres)
    if (w.year != null) return moment === 'dawn' && this.season().year >= w.year;
    if (w.lift != null) return moment === 'lift' && extra.name === w.lift;
    // (sa decision) l'abondance des barils : un champ arrose depuis N nuits
    if (w.sprayed != null) return moment === 'dawn' && this.s.buildings.some(b => (b.doses || 0) >= w.sprayed);
    // (son art 15) la suite plenty : la riviere qui change de couleur, le sol epuise ; et les malades
    if (w.groundwater != null) return moment === 'dawn' && (this.s.groundwater || 0) >= w.groundwater;
    if (w.soilBelow != null) return moment === 'dawn' && this.s.buildings.some(b => (b.doses || 0) > 0 && b.fert != null && b.fert < w.soilBelow);
    if (w.sick != null) return moment === 'dawn' && this.s.residents.filter(r => r.health < this.rules.needs.sickBelow).length >= w.sick;
    return false;
  }

  // ---------- le palier 2 : pierre et argile ----------

  // Debloque apres le reve du moulin (debut de l'acte 2), ou des l'annee 2.
  tier() { return this.s.story.mill_dream != null || this.season().year >= 2 ? 2 : 1; }

  // La pile de roches qui touche l'emprise (une carriere se pose contre elle).
  rockPileNear(type, x, y) {
    const kinds = this.rules.tier2.quarry.kinds;
    const cells = new Set();
    this.forFootprint(type, x, y, (cx, cy) => { for (const [ax, ay] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) cells.add(ax + ',' + ay); });
    return this.s.obstacles.find(o => kinds.includes(o[0]) && Array.from({ length: o[3] }, (_, i) => (o[1] + i) + ',' + o[2]).some(k => cells.has(k))) || null;
  }

  // Une pierre de moins dans la pile ; vide, elle disparait et la case redevient du sol.
  quarry(o) {
    if (!o) return;
    if (o[4] == null) o[4] = this.rules.tier2.quarry.perTile * o[3];
    o[4]--;
    if (o[4] > 0) return;
    for (let i = 0; i < o[3]; i++) if (this.terrain(o[1] + i, o[2]) === '#') this.setTerrain(o[1] + i, o[2], '.');
    this.s.obstacles = this.s.obstacles.filter(x => x !== o);
    this.changed();
  }

  // Ameliorer une hutte sur place : un chantier du soir (pierre + argile) ; on n'y dort pas pendant les travaux.
  // (sa demande) combien de gens les puits abreuvent : 8 par puits de bois, 14 en pierre
  wellServes(b) { return b.tier === 2 ? this.rules.needs.wellServesStone : this.rules.needs.wellServes; }
  waterCap() { return this.s.buildings.filter(b => this.def(b).well && !b.site).reduce((n, b) => n + this.wellServes(b), 0); }

  upgrade(id) {
    const b = this.byId.get(id);
    if (!b || (b.type !== 'hut' && b.type !== 'well') || b.site || b.tier === 2 || this.tier() < 2) return false;
    b.site = true; b.upgrading = true; b.build = 0; b.overtime = false;
    this.changed();
    return true;
  }

  // Le feu : il brule les premieres huttes. La maison d'un personnage reste, noircie, a reparer.
  burnHuts(rep, n) {
    const s = this.s;
    const huts = s.buildings.filter(b => this.def(b).beds && !b.site && b.tier !== 2).sort((a, b) => a.id - b.id).slice(0, n); // la pierre ne brule pas
    for (const b of huts) {
      if (b.owner) {
        this.dropTasks(b);
        b.inv = {}; b.resIn = {}; b.site = true; b.burnt = true; b.hold = true; b.build = 0; b.overtime = false;
        continue;
      }
      const [w, h] = this.sizeOf(b);
      s.ruins.push({ x: b.x, y: b.y, w, h, day: s.day });
      this.removeBuilding(b);
    }
    this.changed();
    rep.fire = huts.length;
  }

  // ---------- la marchande taupe ----------

  // Une seule offre : de la farine contre des barils. Refusee s'il manque de farine ou de place.
  trade() {
    const T = this.rules.trader;
    if (!this.s.trader) return { ok: false, reason: 'trade.gone' };
    for (const [g, n] of Object.entries(T.give)) if (this.stock(g) < n) return { ok: false, reason: 'trade.not_enough' };
    for (const [g, n] of Object.entries(T.get)) if (this.storeSpace(g) < n) return { ok: false, reason: 'trade.no_room' };
    for (const [g, n] of Object.entries(T.give)) { this.take(g, n); this.s.stats['traded_' + g] = (this.s.stats['traded_' + g] || 0) + n; }
    for (const [g, n] of Object.entries(T.get)) { this.put(g, n); this.s.stats['bought_' + g] = (this.s.stats['bought_' + g] || 0) + n; }
    this.s.trader = null;
    return { ok: true };
  }

  refuseTrade() { this.s.trader = null; }

  // Choisit la livraison la plus utile : d'abord nourrir une recette (ex. grain vers le moulin),
  // ensuite vider une production vers un entrepot (aussi urgent si la sortie est a moitie pleine). A egalite, le trajet le plus court.
  pickTask(r) {
    const from = tileOf(r);
    let best = null;
    const consider = (tier, s, d, g) => {
      const qty = Math.min(CARRY, this.available(s, g), this.space(d, g));
      if (qty <= 0) return;
      const a = this.distance(from, this.doorOf(s));
      if (a == null) { this.alert(s, 'alert.no_path'); return; }
      const b = this.distance(this.doorOf(s), this.doorOf(d));
      if (b == null) { this.alert(d, 'alert.no_path'); return; }
      if (!best || tier < best.tier || (tier === best.tier && a + b < best.cost)) best = { tier, cost: a + b, s, d, g, qty };
    };
    const list = this.s.buildings;
    for (const d of list) {
      for (const g of Object.keys(this.needs(d))) {
        if (this.space(d, g) <= 0) continue;
        for (const s of list) if (s !== d && this.supplies(s, g)) consider(0, s, d, g);
      }
    }
    for (const s of list) {
      const output = this.def(s).output || {};
      for (const g of Object.keys(output)) {
        if (this.available(s, g) <= 0) continue;
        // une sortie a moitie pleine devient urgente : sinon le batiment s'arreterait
        const tier = this.available(s, g) * 2 >= output[g] ? 0 : 1;
        for (const d of list) if (d !== s && (this.def(d).storage || {})[g]) consider(tier, s, d, g);
      }
    }
    if (!best) return false;
    const { s, d, g, qty } = best;
    s.resOut[g] = (s.resOut[g] || 0) + qty;
    d.resIn[g] = (d.resIn[g] || 0) + qty;
    r.task = { src: s.id, dst: d.id, good: g, qty, phase: 'pickup' };
    say(r, 'res.fetching', { qty, good: g, building: s.type });
    return true;
  }
}

export function tileOf(r) { return [Math.round(r.x), Math.round(r.y)]; }

// Une sauvegarde de l'etape 1 : on ajoute ce qui manque (journee, sante, fertilite).
function migrateV1(s, defs) {
  const R = defs.rules;
  const minutes = s.start.hour * 60 + Math.floor(s.tick / TICKS_PER_SECOND);
  Object.assign(s, { version: 2, day: s.start.day + Math.floor(minutes / 1440), dayTick: 0,
    pollution: {}, graves: [], trader: null, report: null, over: false });
  for (const r of s.residents) r.health = R.needs.healthMax;
  for (const b of s.buildings) {
    b.prog = (b.prog || 0) * 100;
    if (defs.buildings[b.type] && defs.buildings[b.type].farm) { b.fert = R.field.fertility; b.spray = false; b.doses = 0; }
  }
}
// Une sauvegarde de l'etape 2 : pas encore de foret, de ruines ni de feu.
function migrateV2(s) {
  Object.assign(s, { version: 3, trees: {}, ruins: [], fired: false }); // fired devient s.story.fire au chargement
}
// Une sauvegarde de l'etape 3 : pas encore d'especes, d'enfants ni de voyageurs.
function migrateV3(s) {
  Object.assign(s, { version: 4, entry: [0, 0], nameIndex: 0, familyJoined: false });
  for (const r of s.residents) Object.assign(r, { kind: 'villager', child: false, workedYoung: 0 });
}
function setStatus(b, key, vars) { b.status = key; b.vars = vars; }
function say(r, key, vars) { r.status = key; r.vars = vars; }
