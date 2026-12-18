// Simulation du village : grille, batiments, residents, livraisons.
// Aucun lien avec l'affichage : ce fichier tourne aussi dans Node pour les tests.
// Tout l'etat du jeu est dans `sim.s` (un objet JSON simple) ; c'est ce qui est sauvegarde.

import { findPath } from './path.js';

export const SAVE_VERSION = 1;
export const TICKS_PER_SECOND = 10;
const DT = 1 / TICKS_PER_SECOND;
const CARRY = 2;                         // un porteur transporte 2 unites a la fois
const SPEED = { grass: 1.2, path: 2.4 }; // cases par seconde
const RETRY_TICKS = 20;                  // un porteur bloque reessaie aux 2 secondes
const IDLE_TICKS = 5;
const ALERT_TICKS = 30;

export class Sim {
  constructor(defs, state) {
    this.defs = defs; // { buildings, goods }
    this.s = state;
    this.rebuild();
  }

  // ---------- creation, sauvegarde, chargement ----------

  static newGame(defs, map) {
    const s = {
      version: SAVE_VERSION, tick: 0, nextId: 1,
      width: map.width, height: map.height, terrain: map.terrain.slice(),
      start: map.start, paths: {}, buildings: [], residents: [],
      stats: {}
    };
    const sim = new Sim(defs, s);
    const ids = map.buildings.map(b => {
      const r = sim.place(b.type, b.x, b.y);
      if (!r.ok) throw new Error(`Carte invalide : ${b.type} en ${b.x},${b.y} (${r.reason})`);
      return r.id;
    });
    for (const r of map.residents) sim.addResident(r.name, r.job, r.work != null ? ids[r.work] : null, r.x, r.y);
    return sim;
  }

  addResident(name, job, work, x, y) {
    const r = {
      id: this.s.nextId++, name, job, work, x, y,
      route: null, goal: null, task: null, carry: null,
      atWork: false, held: false, wait: 0, status: 'res.idle', vars: {}
    };
    this.s.residents.push(r);
    return r;
  }

  save() { return JSON.stringify(this.s); }

  static load(defs, json) {
    const s = JSON.parse(json);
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
      this.forFootprint(b.type, b.x, b.y, (x, y) => { this.occ[y * width + x] = b.id; });
    }
    this.routeCache = new Map();
  }

  def(b) { return this.defs.buildings[b.type]; }
  terrain(x, y) { return this.s.terrain[y][x]; }
  inBounds(x, y) { return x >= 0 && y >= 0 && x < this.s.width && y < this.s.height; }
  buildingAt(x, y) { return this.inBounds(x, y) ? this.byId.get(this.occ[y * this.s.width + x]) || null : null; }
  hasPath(x, y) { return !!this.s.paths[x + ',' + y]; }

  forFootprint(type, x, y, fn) {
    const [w, h] = this.defs.buildings[type].size;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) fn(x + i, y + j);
  }

  doorOf(b) {
    const d = this.def(b);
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

  canPlace(type, x, y, ignoreId = 0) {
    const d = this.defs.buildings[type];
    if (!d) return { ok: false, reason: 'place.unknown' };
    const [w, h] = d.size;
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
    });
    if (reason) return { ok: false, reason };
    if (d.door) {
      const dx = x + d.door[0], dy = y + d.door[1];
      const other = this.inBounds(dx, dy) ? this.occ[dy * this.s.width + dx] : 0;
      const otherDef = other && other !== ignoreId ? this.def(this.byId.get(other)) : null;
      if (!this.inBounds(dx, dy) || (otherDef && !otherDef.walkable) || (!otherDef && this.terrain(dx, dy) !== '.')) {
        return { ok: false, reason: 'place.door_blocked' };
      }
    }
    if (d.touchWater) {
      let wet = false;
      this.forFootprint(type, x, y, (cx, cy) => {
        for (const [ax, ay] of [[cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]]) {
          if (this.inBounds(ax, ay) && this.terrain(ax, ay) === '~') wet = true;
        }
      });
      if (!wet) return { ok: false, reason: 'place.needs_water_edge' };
    }
    if (d.spansWater) {
      for (let j = 0; j < h; j++) {
        const l = [x - 1, y + j], r = [x + w, y + j];
        if (!this.inBounds(...l) || !this.inBounds(...r) || this.terrain(...l) !== '.' || this.terrain(...r) !== '.') {
          return { ok: false, reason: 'place.must_span' };
        }
      }
    }
    return { ok: true };
  }

  place(type, x, y) {
    const check = this.canPlace(type, x, y);
    if (!check.ok) return check;
    const b = { id: this.s.nextId++, type, x, y, inv: {}, resIn: {}, resOut: {}, prog: 0, status: '', vars: {}, alert: null };
    this.s.buildings.push(b);
    this.clearPaths(b);
    this.changed();
    return { ok: true, id: b.id };
  }

  // Deplacer garde l'identite, l'inventaire et les reservations : seule la position change.
  move(id, x, y) {
    const b = this.byId.get(id);
    if (!b) return { ok: false, reason: 'place.unknown' };
    const check = this.canPlace(b.type, x, y, id);
    if (!check.ok) return check;
    b.x = x; b.y = y;
    this.clearPaths(b);
    for (const r of this.s.residents) if (r.work === id) r.atWork = false;
    this.changed();
    return { ok: true, id };
  }

  setPath(x, y, on) {
    if (!this.inBounds(x, y) || this.terrain(x, y) !== '.' || this.buildingAt(x, y)) return false;
    const k = x + ',' + y;
    if (!!this.s.paths[k] === on) return false;
    if (on) this.s.paths[k] = 1; else delete this.s.paths[k];
    this.changed();
    return true;
  }

  clearPaths(b) {
    if (this.def(b).on !== 'land') return;
    this.forFootprint(b.type, b.x, b.y, (x, y) => { delete this.s.paths[x + ',' + y]; });
  }

  // Le terrain a change : on recalcule la grille et chacun recalculera son trajet.
  changed() {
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
    if (d.worker) {
      const before = this.s.residents.find(x => x.work === b.id && x !== r) || null;
      if (before) { before.job = 'hauler'; before.work = null; before.atWork = false; }
      r.job = d.worker; r.work = b.id; r.atWork = false;
      return { ok: true, job: d.worker, replaced: before ? before.id : null };
    }
    if (d.storage) {
      r.job = 'hauler'; r.work = null; r.atWork = false;
      return { ok: true, job: 'hauler', replaced: null };
    }
    return { ok: false };
  }

  // ---------- inventaires ----------

  capacity(b, g) {
    const d = this.def(b);
    return (d.input && d.input[g]) || (d.output && d.output[g]) || (d.storage && d.storage[g]) || 0;
  }
  accepts(b, g) { const d = this.def(b); return !!((d.input && d.input[g]) || (d.storage && d.storage[g])); }
  supplies(b, g) { const d = this.def(b); return !!((d.output && d.output[g]) || (d.storage && d.storage[g])); }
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
    this.s.tick++;
    for (const b of this.s.buildings) this.produce(b);
    for (const r of this.s.residents) {
      if (r.held) continue;
      // une livraison commencee se termine, meme si le resident vient de changer de metier
      if (r.task || r.job === 'hauler') this.haul(r); else this.work(r);
      this.walk(r);
    }
  }

  clock() {
    const minutes = this.s.start.hour * 60 + Math.floor(this.s.tick / TICKS_PER_SECOND);
    return { day: this.s.start.day + Math.floor(minutes / 1440), hour: Math.floor(minutes / 60) % 24, minute: minutes % 60 };
  }

  produce(b) {
    const d = this.def(b);
    if (b.alert && b.alert.until < this.s.tick) b.alert = null;
    if (!d.recipe) { setStatus(b, d.storage ? 'status.storing' : '', {}); return; }
    if (d.worker && !this.s.residents.some(r => r.work === b.id && r.atWork)) {
      return setStatus(b, 'status.no_worker', { job: d.worker });
    }
    for (const [g, n] of Object.entries(d.recipe.in)) {
      if ((b.inv[g] || 0) < n) return setStatus(b, 'status.waiting_input', { good: g });
    }
    for (const [g, n] of Object.entries(d.recipe.out)) {
      if ((b.inv[g] || 0) + n > d.output[g]) return setStatus(b, 'status.output_full', { good: g });
    }
    setStatus(b, 'status.working', {});
    b.prog++;
    if (b.prog >= Math.round(d.recipe.seconds * TICKS_PER_SECOND)) {
      b.prog = 0;
      for (const [g, n] of Object.entries(d.recipe.in)) b.inv[g] -= n;
      for (const [g, n] of Object.entries(d.recipe.out)) {
        b.inv[g] = (b.inv[g] || 0) + n;
        this.s.stats[g] = (this.s.stats[g] || 0) + n;
      }
    }
  }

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
    const [tx, ty] = r.route[0];
    const c = this.cost(tx, ty);
    if (c === Infinity) { r.route = null; return; }
    const step = DT / c;
    const dx = tx - r.x, dy = ty - r.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= step) { r.x = tx; r.y = ty; r.route.shift(); }
    else { r.x += dx / dist * step; r.y += dy / dist * step; }
  }

  work(r) {
    const b = this.byId.get(r.work);
    if (!b) { r.atWork = false; return say(r, 'res.no_job', {}); }
    const res = this.goTo(r, this.doorOf(b));
    r.atWork = res === 'arrived';
    if (res === 'arrived') say(r, 'res.working', { building: b.type });
    else if (res === 'walking') say(r, 'res.going_to_work', { building: b.type });
    else { this.alert(b, 'alert.no_path'); say(r, 'res.no_path', { building: b.type }); }
  }

  haul(r) {
    if (r.wait > 0) { r.wait--; return; }
    if (!r.task) {
      if (!this.pickTask(r)) { r.wait = IDLE_TICKS; say(r, 'res.idle', {}); }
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
      const input = this.def(d).input || {};
      for (const g of Object.keys(input)) {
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
function setStatus(b, key, vars) { b.status = key; b.vars = vars; }
function say(r, key, vars) { r.status = key; r.vars = vars; }
