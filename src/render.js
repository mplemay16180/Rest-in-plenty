// Affichage du village sur un canvas 2D, vue 3/4 fixe.
// Formes simples en attendant l'art peint : chaque batiment est une boite (toit + facade).
// Ce fichier ne change jamais l'etat du jeu.

import { t } from './text.js';

export const TW = 48; // largeur d'une case en pixels
export const TH = 32; // profondeur d'une case (ecrasee pour donner la vue de 3/4)

const JOB_COLOR = { healer: '#d8d2c4', farmer: '#c9a24a', miller: '#d9824b', hauler: '#7fb8ad', woodcutter: '#8fae5a', child: '#e58fb0' };
const PROBLEM = new Set(['status.dozing', 'status.no_worker', 'status.waiting_input', 'status.output_full', 'status.no_trees']);

// Les images des batiments : chargees une fois ; tant qu'une image n'est pas prete, on dessine la boite.
const sprites = new Map();
function spriteOf(src) {
  if (!src || typeof Image === 'undefined') return null;
  let img = sprites.get(src);
  if (!img) { img = new Image(); img.src = src; sprites.set(src, img); }
  return img.complete && img.naturalWidth ? img : null;
}

// Le decor peint : textures du sol (en motif qui se repete) et arbres.
const GROUND = { water: ['art/ground/water.jpg', 0.5], meadow: ['art/ground/meadow.jpg', 0.5], ochre: ['art/ground/ochre.jpg', 0.45], asphalt: ['art/ground/asphalt.jpg', 0.45], sand: ['art/ground/sand.jpg', 0.4] };
const TREES = { spruce: ['art/trees/spruce.png', 60] };
// les feuillus peints a chaque saison (printemps = ete) : largeur en px et point de pose (le pied du tronc)
const LEAFY = { maple: [100, [0.481, 0.909]], birch: [103, [0.498, 0.956]], willow: [129, [0.494, 0.915]] };
const LEAFY_SEASON = ['summer', 'summer', 'autumn', 'winter'];
const patterns = new Map();
function patternOf(ctx, key) {
  const [src, scale] = GROUND[key];
  const img = spriteOf(src);
  if (!img) return null;
  let p = patterns.get(key);
  if (!p) { p = ctx.createPattern(img, 'repeat'); p.setTransform(new DOMMatrix().scale(scale)); patterns.set(key, p); }
  return p;
}
// Une version teintee par saison, preparee une seule fois (un filtre par arbre a chaque image serait trop lent).
const SEASON_FILTER = {
  leafy: [null, 'saturate(0.9) sepia(0.15)', 'sepia(0.55) saturate(1.9) hue-rotate(-28deg)', 'grayscale(0.75) brightness(1.3)'],
  evergreen: [null, null, 'saturate(0.85)', 'saturate(0.45) brightness(1.25)']
};
const tinted = new Map();
function treeImage(kind, season) {
  const img = spriteOf(TREES[kind][0]);
  if (!img) return null;
  const f = SEASON_FILTER[kind === 'spruce' ? 'evergreen' : 'leafy'][season];
  if (!f || typeof document === 'undefined') return img;
  const key = kind + season;
  if (!tinted.has(key)) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.filter = f; g.drawImage(img, 0, 0);
    tinted.set(key, c);
  }
  return tinted.get(key);
}
const RUIN = { sprite: 'art/buildings/hut_ruins.png', anchor: [0.5, 0.893], width: 2.16 }; // les huttes brulees
let scenery = { asphalt: [], decor: [] };
export function setScenery(map) { scenery = { asphalt: map.asphalt || [], decor: map.decor || [] }; }

export function buildingBox(sim, b) {
  const d = sim.def(b);
  const [w, h] = d.size;
  const H = d.look.height;
  return { x: b.x * TW, y: b.y * TH - H, w: w * TW, h: h * TH + H, base: (b.y + h) * TH, H };
}

export function residentPoint(r, pos) {
  const p = pos || r;
  return { x: (p.x + 0.5) * TW, y: (p.y + 0.5) * TH };
}

// ---- l'eau, le sable et la berge aux contours arrondis ----
// On peint les cases d'eau en petit, on les floute, puis on garde ce qui depasse un seuil :
// un seuil haut donne l'eau, un plus bas le sable autour, un encore plus bas la berge.
// Refait seulement quand le terrain change (creuser, remblayer, charger une partie).
const SHORE_SCALE = 4, SHORE_PAD = 2; // masques 4 fois plus petits que la carte ; 2 cases de marge
// flou en px, seuil (et un 2e seuil pour une bande : l'ecume au ras de l'eau)
const SHORE_LAYERS = { bank: [15, 0.04], sand: [11, 0.1], wet: [8, 0.27], water: [6, 0.42], deep: [10, 0.7], foam: [5, 0.38, 0.5] };
let shore = null; // { key, masks: { bank, sand, water }, layer }

function shoreMasks(sim) {
  const { width, height } = sim.s;
  const key = sim.s.terrain.join('');
  if (shore && shore.key === key) return shore;
  const W = Math.ceil((width + 2 * SHORE_PAD) * TW / SHORE_SCALE), H = Math.ceil((height + 2 * SHORE_PAD) * TH / SHORE_SCALE);
  const tw = TW / SHORE_SCALE, th = TH / SHORE_SCALE;
  const tiles = document.createElement('canvas'); tiles.width = W; tiles.height = H;
  const t = tiles.getContext('2d');
  t.fillStyle = '#fff';
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (sim.terrain(x, y) !== '~') continue;
    // au bord de la carte, l'eau continue hors champ (sinon le flou l'arrondit au bord)
    const ex0 = x === 0 ? -SHORE_PAD : x, ex1 = x === width - 1 ? width + SHORE_PAD : x + 1;
    const ey0 = y === 0 ? -SHORE_PAD : y, ey1 = y === height - 1 ? height + SHORE_PAD : y + 1;
    t.fillRect((ex0 + SHORE_PAD) * tw, (ey0 + SHORE_PAD) * th, (ex1 - ex0) * tw, (ey1 - ey0) * th);
  }
  // un bruit doux (graine fixe) pour que le bord du sable et de la berge ne soit pas trop regulier
  const noise = document.createElement('canvas'); noise.width = W; noise.height = H;
  const ng = noise.getContext('2d', { willReadFrequently: true });
  const raw = ng.createImageData(W, H);
  for (let i = 0; i < W * H; i++) raw.data[i * 4 + 3] = Math.floor(hash(i % W, Math.floor(i / W) * 7) * 255);
  ng.putImageData(raw, 0, 0);
  const soft = document.createElement('canvas'); soft.width = W; soft.height = H;
  const sg = soft.getContext('2d', { willReadFrequently: true });
  sg.filter = 'blur(2px)'; sg.drawImage(noise, 0, 0);
  const wob = sg.getImageData(0, 0, W, H).data;
  const cw = Math.ceil(W / 7), ch = Math.ceil(H / 7);
  const coarse = document.createElement('canvas'); coarse.width = cw; coarse.height = ch;
  const cg = coarse.getContext('2d'), craw = cg.createImageData(cw, ch);
  for (let i = 0; i < cw * ch; i++) craw.data[i * 4 + 3] = Math.floor(hash(i % cw + 91, Math.floor(i / cw) * 13 + 5) * 255);
  cg.putImageData(craw, 0, 0);
  const big = document.createElement('canvas'); big.width = W; big.height = H;
  const bg = big.getContext('2d', { willReadFrequently: true });
  bg.imageSmoothingEnabled = true; bg.filter = 'blur(3px)'; bg.drawImage(coarse, 0, 0, W, H);
  const lump = bg.getImageData(0, 0, W, H).data;
  const masks = {};
  for (const [name, [blur, cut, high]] of Object.entries(SHORE_LAYERS)) {
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.filter = `blur(${blur}px)`;
    g.drawImage(tiles, 0, 0);
    g.filter = 'none';
    const img = g.getImageData(0, 0, W, H), p = img.data;
    for (let i = 0; i < p.length; i += 4) {
      const v = p[i + 3] / 255; // bord doux de 0,06 autour du seuil
      const fine = name === 'bank' || name === 'sand' || name === 'wet' ? (wob[i + 3] / 255 - 0.5) * cut * 3 : 0;
      const jitter = fine + (lump[i + 3] / 255 - 0.5) * 0.3; // toutes les couches suivent les memes bosses
      let a = Math.max(0, Math.min(1, (v - cut - jitter) / 0.06 + 0.5));
      if (high) a *= 1 - Math.max(0, Math.min(1, (v - high) / 0.08 + 0.5));
      p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
    masks[name] = c;
  }
  const layer = document.createElement('canvas');
  layer.width = (width + 2 * SHORE_PAD) * TW; layer.height = (height + 2 * SHORE_PAD) * TH;
  shore = { key, masks, layer };
  return shore;
}

// une couche : on peint la couleur ou la texture, puis on ne garde que la forme du masque
function shoreLayer(ctx, sh, mask, paint) {
  const L = sh.layer, g = L.getContext('2d');
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, L.width, L.height);
  g.save(); g.translate(SHORE_PAD * TW, SHORE_PAD * TH); paint(g); g.restore();
  g.globalCompositeOperation = 'destination-in';
  g.imageSmoothingEnabled = true;
  g.drawImage(mask, 0, 0, L.width, L.height);
  g.globalCompositeOperation = 'source-over';
  ctx.drawImage(L, -SHORE_PAD * TW, -SHORE_PAD * TH);
}

function drawShore(ctx, sim, waterAll, time) {
  const sh = shoreMasks(sim), { width, height } = sim.s;
  const all = g => g.fillRect(-SHORE_PAD * TW, -SHORE_PAD * TH, (width + 2 * SHORE_PAD) * TW, (height + 2 * SHORE_PAD) * TH);
  if (!sh.still && patternOf(ctx, 'sand')) { // la berge et le sable ne bougent pas : peints une fois, sa texture chargee
    sh.still = document.createElement('canvas');
    sh.still.width = sh.layer.width; sh.still.height = sh.layer.height;
    const s = sh.still.getContext('2d');
    s.translate(SHORE_PAD * TW, SHORE_PAD * TH);
    drawStill(s, sh, all, width, height);
  }
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, width * TW, height * TH); ctx.clip(); // rien ne deborde de la carte
  if (sh.still) ctx.drawImage(sh.still, -SHORE_PAD * TW, -SHORE_PAD * TH);
  drawWater(ctx, sh, all, sim, waterAll, time, width, height);
  if (!sh.over) { // par-dessus l'eau, fixe : le fond plus sombre au milieu et l'ecume des rives
    sh.over = document.createElement('canvas');
    sh.over.width = sh.layer.width; sh.over.height = sh.layer.height;
    const o = sh.over.getContext('2d');
    o.translate(SHORE_PAD * TW, SHORE_PAD * TH);
    shoreLayer(o, sh, sh.masks.deep, g => { g.fillStyle = 'rgba(4, 28, 42, 0.42)'; all(g); });
    shoreLayer(o, sh, sh.masks.foam, g => { g.fillStyle = 'rgba(232, 244, 238, 0.6)'; all(g); });
  }
  ctx.globalAlpha = 0.85 + 0.15 * Math.sin(time / 700); // l'ecume respire un peu
  ctx.drawImage(sh.over, -SHORE_PAD * TW, -SHORE_PAD * TH);
  ctx.globalAlpha = 1;
  drawGlints(ctx, sim, time, width, height);
  drawRocks(ctx, sim, sh);
  ctx.restore();
}

function drawStill(ctx, sh, all, width, height) {
  // la berge : herbe plus sombre et humide
  shoreLayer(ctx, sh, sh.masks.bank, g => { g.fillStyle = 'rgba(46, 64, 22, 0.55)'; all(g); });
  // le sable
  const sand = patternOf(ctx, 'sand');
  shoreLayer(ctx, sh, sh.masks.sand, g => {
    g.fillStyle = sand || '#b9a272'; all(g);
    if (sand) return;
    g.fillStyle = 'rgba(90, 70, 40, 0.18)'; // quelques grains plus sombres
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const n = hash(x, y);
      g.fillRect(x * TW + n * 40, y * TH + ((n * 97) % 1) * 26, 3, 2);
      g.fillRect(x * TW + ((n * 53) % 1) * 40, y * TH + n * 26, 2, 2);
    }
  });
  // le sable mouille, plus sombre, au ras de l'eau
  shoreLayer(ctx, sh, sh.masks.wet, g => { g.fillStyle = 'rgba(62, 44, 24, 0.45)'; all(g); });
}

// Des reflets qui scintillent et descendent avec le courant, au milieu des cases d'eau seulement.
function drawGlints(ctx, sim, time, width, height) {
  ctx.fillStyle = 'rgba(235, 250, 245, 0.7)';
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (sim.terrain(x, y) !== '~') continue;
    for (let i = 0; i < 2; i++) {
      const n = hash(x * 5 + i, y * 3 - i);
      const life = (time / (2600 + n * 1800) + n) % 1; // chaque reflet nait, brille, puis s'efface
      const a = Math.sin(life * Math.PI);
      if (a < 0.35) continue;
      const px = x * TW + 10 + n * (TW - 20), py = y * TH + 6 + ((n * 7 + life * 0.6) % 1) * (TH - 12);
      ctx.globalAlpha = (a - 0.35) * 0.9;
      ctx.fillRect(px, py, 5 + n * 5, 1.5);
    }
  }
  ctx.globalAlpha = 1;
}

// Des roches le long de l'eau : choisies une fois par forme du terrain, jamais sous un batiment.
const ROCKS = [[22], [24], [20], [32], [32], [30], [46], [46]]; // largeur, chance
function shoreRocks(sim) {
  const list = [], { width, height } = sim.s;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (sim.terrain(x, y) !== '.') continue;
    const side = [[-1, 0], [1, 0], [0, -1], [0, 1]].find(([dx, dy]) => sim.inBounds(x + dx, y + dy) && sim.terrain(x + dx, y + dy) === '~');
    if (!side || hash(x * 3, y * 5) > 0.45) continue;
    const n = hash(y * 11, x * 13), big = n > 0.93 ? 6 + Math.floor(n * 100) % 2 : n > 0.68 ? 3 + Math.floor(n * 100) % 3 : Math.floor(n * 100) % 3;
    const t = hash(x + 9, y + 4);
    // pres du bord de l'eau, un peu au hasard le long de la case
    const px = (x + 0.5 + side[0] * 0.42 + (side[0] ? 0 : (t - 0.5) * 0.6)) * TW;
    const py = (y + 0.75 + side[1] * 0.25 + (side[1] ? 0 : (t - 0.5) * 0.4)) * TH;
    list.push({ x, y, kind: big, px, py });
  }
  return list;
}
function drawRocks(ctx, sim, sh) {
  if (!sh.rocks) sh.rocks = shoreRocks(sim);
  for (const r of sh.rocks) {
    if (sim.buildingAt(r.x, r.y) || sim.hasPath(r.x, r.y)) continue;
    const img = spriteOf(`art/shore/rock${r.kind}.png`);
    if (!img) continue;
    const w = ROCKS[r.kind][0], h = w * img.height / img.width;
    ctx.drawImage(img, r.px - w / 2, r.py - h, w, h);
  }
}

function drawWater(ctx, sh, all, sim, waterAll, time, width, height) {
  // l'eau qui coule, et qui vire au vert jaunatre quand elle est polluee
  shoreLayer(ctx, sh, sh.masks.water, g => {
    waterAll.setTransform(new DOMMatrix().translate(0, (time / 40) % 256).scale(0.5)); // le courant descend
    g.fillStyle = waterAll; all(g);
    g.filter = 'blur(12px)'; // la pollution se fond dans l'eau, sans cases visibles
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const dirt = sim.terrain(x, y) === '~' ? Math.min(1, sim.pollutionAt(x, y) / 40) : 0;
      if (dirt > 0.02) { g.fillStyle = `rgba(150, 160, 40, ${0.6 * dirt})`; g.fillRect(x * TW - 4, y * TH - 4, TW + 8, TH + 8); }
    }
    g.filter = 'none';
  });
}

// des bouts de vieille route humaine sous la mousse, et sous les cendres du feu (sous l'eau et le sable)
function drawAsphalt(ctx, sim) {
  const asphalt = patternOf(ctx, 'asphalt');
  if (!asphalt) return;
  ctx.fillStyle = asphalt;
  const blob = (cx, cy, rx, ry) => { ctx.beginPath(); ctx.ellipse(cx * TW, cy * TH, rx * TW, ry * TH, 0, 0, Math.PI * 2); ctx.fill(); };
  ctx.globalAlpha = 0.75;
  for (const [cx, cy, rx, ry] of scenery.asphalt) blob(cx, cy, rx, ry);
  for (const r of sim.s.ruins) blob(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.75, r.h * 0.75);
  ctx.globalAlpha = 1;
}

export function drawWorld(ctx, sim, view, ui, time) {
  const { width, height } = sim.s;
  ctx.fillStyle = '#0b1013';
  ctx.fillRect(view.camX, view.camY, view.cssW / view.zoom, view.cssH / view.zoom);

  // ---- le sol ----
  const x0 = Math.max(0, Math.floor(view.camX / TW) - 1), y0 = Math.max(0, Math.floor(view.camY / TH) - 1);
  const x1 = Math.min(width - 1, Math.ceil((view.camX + view.cssW / view.zoom) / TW) + 1);
  const y1 = Math.min(height - 1, Math.ceil((view.camY + view.cssH / view.zoom) / TH) + 3);
  // le pre et l'eau peints : remplis d'un seul coup, sinon de fines lignes apparaissent entre les cases
  const meadowAll = patternOf(ctx, 'meadow'), waterAll = patternOf(ctx, 'water');
  if (meadowAll && waterAll) {
    ctx.fillStyle = meadowAll;
    ctx.fillRect(x0 * TW, y0 * TH, (x1 - x0 + 1) * TW, (y1 - y0 + 1) * TH);
    drawAsphalt(ctx, sim);
    drawShore(ctx, sim, waterAll, time);
  }
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const px = x * TW, py = y * TH, n = hash(x, y);
      if (sim.terrain(x, y) === '~') {
        const water = waterAll && meadowAll;
        if (!water) { ctx.fillStyle = n < 0.5 ? '#1f4b57' : '#22515d'; ctx.fillRect(px, py, TW, TH); }
        // l'eau polluee vire au vert jaunatre
        const dirt = water ? 0 : Math.min(1, sim.pollutionAt(x, y) / 40);
        if (dirt > 0.02) { ctx.fillStyle = `rgba(150, 160, 40, ${0.6 * dirt})`; ctx.fillRect(px, py, TW, TH); }
        if (!water) {
          const wave = (time / 900 + n * 6 + y * 0.35) % 1;
          ctx.fillStyle = 'rgba(160, 220, 215, 0.18)';
          ctx.fillRect(px + 6 + wave * 28, py + 8 + n * 14, 12, 2);
        }
      } else {
        const meadow = waterAll && meadowAll;
        if (!meadow) { ctx.fillStyle = n < 0.33 ? '#3e5a34' : n < 0.66 ? '#42603a' : '#3a5531'; ctx.fillRect(px, py, TW, TH); }
        if (!meadow && n > 0.85) { ctx.fillStyle = 'rgba(200, 220, 140, 0.25)'; ctx.fillRect(px + n * 30, py + 10, 2, 5); }
        // berge : une bordure plus sombre du cote de l'eau
        ctx.fillStyle = 'rgba(20, 30, 20, 0.55)';
        if (!meadow && x > 0 && sim.terrain(x - 1, y) === '~') ctx.fillRect(px, py, 3, TH);
        if (!meadow && x < width - 1 && sim.terrain(x + 1, y) === '~') ctx.fillRect(px + TW - 3, py, 3, TH);
      }
    }
  }

  // les chemins de terre, par-dessus
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (sim.hasPath(x, y)) drawPathTile(ctx, sim, x, y, hash(x, y));

  // la saison teinte le sol : herbe seche l'ete, rousse l'automne, neige l'hiver
  const season = sim.season().index;
  const TINT = [null, 'rgba(210, 190, 80, 0.10)', 'rgba(200, 110, 40, 0.16)', 'rgba(235, 240, 245, 0.55)'];
  if (TINT[season]) {
    ctx.fillStyle = TINT[season];
    ctx.fillRect(x0 * TW, y0 * TH, (x1 - x0 + 1) * TW, (y1 - y0 + 1) * TH);
  }

  // les ruines du feu : de la cendre et des poutres noircies
  const ruinImg = spriteOf(RUIN.sprite);
  for (const r of sim.s.ruins) {
    const px = r.x * TW, py = r.y * TH, W = r.w * TW, D = r.h * TH;
    if (ruinImg) { // la hutte brulee peinte, posee comme la hutte ; la fumee monte encore
      const sw = RUIN.width * TW, sh = sw * ruinImg.height / ruinImg.width;
      ctx.drawImage(ruinImg, px + W / 2 - RUIN.anchor[0] * sw, py + D - RUIN.anchor[1] * sh, sw, sh);
      const k = (time / 2400 + r.x * 0.1) % 1;
      ctx.fillStyle = `rgba(150, 150, 150, ${0.25 * (1 - k)})`;
      ctx.beginPath(); ctx.ellipse(px + W / 2, py + D / 2 - 10 - k * 30, 6 + k * 8, 4 + k * 5, 0, 0, Math.PI * 2); ctx.fill();
      continue;
    }
    ctx.fillStyle = '#2b2623';
    ctx.fillRect(px + 3, py + 3, W - 6, D - 6);
    ctx.fillStyle = 'rgba(120, 110, 100, 0.35)';
    for (let i = 0; i < 7; i++) { const n = hash(r.x + i, r.y - i); ctx.fillRect(px + 6 + n * (W - 20), py + 6 + ((n * 7) % 1) * (D - 14), 8, 3); }
    ctx.strokeStyle = '#141110'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(px + 8, py + D - 8); ctx.lineTo(px + W - 14, py + 10);
    ctx.moveTo(px + 14, py + 10); ctx.lineTo(px + W - 10, py + D - 14); ctx.stroke();
    // une petite fumee qui monte encore
    const k = (time / 2400 + r.x * 0.1) % 1;
    ctx.fillStyle = `rgba(150, 150, 150, ${0.25 * (1 - k)})`;
    ctx.beginPath(); ctx.ellipse(px + W / 2, py + D / 2 - k * 30, 6 + k * 8, 4 + k * 5, 0, 0, Math.PI * 2); ctx.fill();
  }

  // les tombes
  for (const g of sim.s.graves) {
    const gx = (g.x + 0.5) * TW, gy = (g.y + 0.5) * TH;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.fillRect(gx - 9, gy + 2, 18, 4);
    ctx.fillStyle = '#8b8f8a';
    roundRect(ctx, gx - 6, gy - 12, 12, 15, 5); ctx.fill();
    ctx.fillStyle = '#5f635e';
    ctx.fillRect(gx - 1, gy - 9, 2, 8); ctx.fillRect(gx - 3.5, gy - 7, 7, 2);
  }

  // portes : un petit seuil devant chaque batiment
  for (const b of sim.s.buildings) {
    const door = sim.doorOf(b);
    if (!door) continue;
    ctx.fillStyle = 'rgba(30, 22, 15, 0.45)';
    ctx.fillRect(door[0] * TW + 10, door[1] * TH + 2, TW - 20, 8);
  }

  // ---- les objets, du fond vers l'avant ----
  const items = [];
  for (const b of sim.s.buildings) items.push({ base: buildingBox(sim, b).base, b });
  for (const k of Object.keys(sim.s.trees)) {
    const [x, y] = k.split(',').map(Number);
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    items.push({ base: (y + 1) * TH - 2, tree: [x, y], up: sim.treeStanding(k) });
  }
  for (const [kind, x, y] of scenery.decor) {
    if (x < x0 - 2 || x > x1 + 2 || y < y0 || y > y1 + 2) continue;
    items.push({ base: (y + 1) * TH - 2, decor: kind, at: [x, y] });
  }
  for (const r of sim.s.residents) {
    if (r.held) continue;
    const p = ui.positions.get(r.id) || r;
    items.push({ base: (p.y + 0.5) * TH + 0.1, r, p });
  }
  items.sort((a, b) => a.base - b.base);
  const residentPts = sim.s.residents.map(r => ({ r, ...residentPoint(r, ui.positions.get(r.id)) }));
  for (const it of items) {
    if (it.decor) {
      const hidden = residentPts.some(p => Math.abs(p.x - (it.at[0] + 0.5) * TW) < 40 && p.y < it.base && p.y > it.base - 90);
      ctx.globalAlpha = hidden ? 0.5 : 1;
      drawSpriteTree(ctx, it.decor, it.at[0], it.at[1], season);
      ctx.globalAlpha = 1;
    } else if (it.tree) {
      const hidden = it.up && residentPts.some(p => Math.abs(p.x - (it.tree[0] + 0.5) * TW) < 22 && p.y < it.base && p.y > it.base - 60);
      ctx.globalAlpha = hidden ? 0.45 : 1;
      drawTree(ctx, it.tree[0], it.tree[1], it.up, season);
      ctx.globalAlpha = 1;
    } else if (it.b) {
      const box = buildingBox(sim, it.b);
      // transparence quand un resident marche derriere
      const hidden = box.H > 10 && residentPts.some(p => p.x > box.x && p.x < box.x + box.w && p.y > box.y && p.y < box.base - 4);
      const ghosted = ui.moving === it.b.id;
      ctx.globalAlpha = ghosted ? 0.25 : hidden ? 0.45 : 1;
      drawBuilding(ctx, sim, it.b, time);
      ctx.globalAlpha = 1;
      if (ui.selected && ui.selected.kind === 'b' && ui.selected.id === it.b.id) outline(ctx, box);
      if (ui.dropTarget === it.b.id) outline(ctx, box, '#81d9cf');
    } else {
      drawResident(ctx, sim, it.r, it.p, ui, time);
    }
  }

  // ---- bulles : pourquoi ca bloque ----
  for (const b of sim.s.buildings) {
    if (ui.moving === b.id) continue;
    const key = b.alert ? b.alert.key : b.status;
    if (!b.alert && !PROBLEM.has(key)) continue;
    const box = buildingBox(sim, b);
    bubble(ctx, box.x + box.w / 2, box.y - 6, t(key, b.vars), b.alert || key === 'status.output_full' ? '#e0705a' : '#e0a95a', view.zoom);
  }
  // ceux qui dorment : des Z qui montent doucement
  ctx.font = '600 13px "Share Tech", system-ui, sans-serif'; ctx.textAlign = 'center';
  for (const r of sim.s.residents) {
    if (r.held || (r.status !== 'res.asleep' && r.status !== 'res.dozing' && r.status !== 'res.bedridden')) continue;
    const p = residentPoint(r, ui.positions.get(r.id));
    for (let i = 0; i < 3; i++) {
      const k = (time / 1800 + i / 3 + r.id * 0.17) % 1;
      ctx.globalAlpha = Math.sin(k * Math.PI) * 0.9;
      ctx.fillStyle = r.status === 'res.bedridden' ? '#e0a95a' : '#dfe9ff';
      ctx.font = `700 ${13 + k * 10}px "Share Tech", system-ui, sans-serif`;
      const zx = p.x + 8 + k * 12 + Math.sin(k * 6) * 2, zy = p.y - 30 - k * 24;
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(12, 18, 30, 0.8)'; ctx.strokeText('z', zx, zy);
      ctx.fillText('z', zx, zy);
    }
    ctx.globalAlpha = 1;
  }
  for (const r of sim.s.residents) {
    if (r.status !== 'res.stuck' && r.status !== 'res.no_path') continue;
    const p = residentPoint(r, ui.positions.get(r.id));
    bubble(ctx, p.x, p.y - 34, t(r.status, r.vars), '#e0705a', view.zoom);
  }

  // ---- le villageois dans la main, par-dessus tout ----
  if (ui.held) {
    const r = sim.s.residents.find(x => x.id === ui.held.id);
    if (r) drawHeld(ctx, r, ui.held, time, view.zoom, sim);
  }

  // ---- outils : apercu du placement, case survolee ----
  if (ui.ghost) drawGhost(ctx, sim, ui.ghost, view.zoom);
  if (ui.hoverTile && (ui.tool === 'path' || ui.tool === 'erase')) {
    const [hx, hy] = ui.hoverTile;
    ctx.strokeStyle = ui.tool === 'path' ? 'rgba(248, 181, 121, 0.9)' : 'rgba(224, 112, 90, 0.9)';
    ctx.lineWidth = 2 / view.zoom;
    ctx.strokeRect(hx * TW + 1, hy * TH + 1, TW - 2, TH - 2);
  }
}

// Par-dessus le champ peint : la terre fatiguee, la neige, le nuage de pesticide.
function drawFieldState(ctx, sim, b, x, top, W, D, time) {
  const tired = b.fert == null ? 0 : Math.max(0, 1 - b.fert / 70);
  if (tired > 0.05) { ctx.fillStyle = `rgba(138, 129, 114, ${0.6 * tired})`; ctx.fillRect(x + 4, top + 4, W - 8, D - 8); }
  if (sim.isWinter()) { ctx.fillStyle = 'rgba(235, 240, 245, 0.75)'; ctx.fillRect(x + 2, top + 2, W - 4, D - 4); }
  if (b.spray) {
    for (let i = 0; i < 5; i++) {
      const k = (time / 1800 + i / 5) % 1;
      ctx.fillStyle = `rgba(216, 224, 90, ${0.28 * (1 - k)})`;
      ctx.beginPath(); ctx.ellipse(x + W * (0.15 + 0.7 * ((i * 0.37) % 1)), top + D * 0.6 - k * 14, 10 + k * 8, 4 + k * 3, 0, 0, Math.PI * 2); ctx.fill();
    }
  }
}

function drawPathTile(ctx, sim, x, y, n) {
  const px = x * TW, py = y * TH;
  ctx.fillStyle = patternOf(ctx, 'ochre') || '#8a7556';
  const pad = 6;
  ctx.fillRect(px + pad, py + pad, TW - 2 * pad, TH - 2 * pad);
  // relier aux chemins voisins
  if (sim.hasPath(x - 1, y)) ctx.fillRect(px, py + pad, pad, TH - 2 * pad);
  if (sim.hasPath(x + 1, y)) ctx.fillRect(px + TW - pad, py + pad, pad, TH - 2 * pad);
  if (sim.hasPath(x, y - 1)) ctx.fillRect(px + pad, py, TW - 2 * pad, pad);
  if (sim.hasPath(x, y + 1)) ctx.fillRect(px + pad, py + TH - pad, TW - 2 * pad, pad);
  ctx.fillStyle = 'rgba(60, 45, 30, 0.5)';
  ctx.fillRect(px + 12 + n * 18, py + 12, 3, 2);
  ctx.fillRect(px + 30 - n * 10, py + 19, 2, 2);
}

export function drawBuilding(ctx, sim, b, time, tint) {
  const d = sim.def(b);
  const box = buildingBox(sim, b);
  const { x, H } = box;
  const top = b.y * TH, [w, h] = d.size;
  const W = w * TW, D = h * TH;
  const color = tint || d.look.color;

  // l'art peint : le point de pose de l'image (anchor) va au milieu du devant de l'emprise,
  // ou au milieu de l'emprise pour un pont ; l'image peut deborder (toits, feuillage)
  if (b.type === 'memorial' && !tint) return drawMemorial(ctx, sim, b, x, top, W, D);
  if (b.burnt && b.site && !tint) { // la maison brulee, noircie, avec la barre de la reparation
    const ruin = spriteOf(RUIN.sprite);
    if (ruin) {
      const sw = RUIN.width * TW, sh = sw * ruin.height / ruin.width;
      ctx.drawImage(ruin, x + W / 2 - RUIN.anchor[0] * sw, top + D - RUIN.anchor[1] * sh, sw, sh);
      const done = Math.min(1, b.build / (sim.siteSeconds(b) * 10));
      ctx.fillStyle = 'rgba(14, 20, 22, 0.8)'; ctx.fillRect(x + 8, top + D + 2, W - 16, 5);
      ctx.fillStyle = '#f8b579'; ctx.fillRect(x + 9, top + D + 3, (W - 18) * done, 3);
      return;
    }
  }
  // une maison de personnage a son image (quand elle existe), une hutte ordinaire prend une variante
  // (une entree de homes ou variants est un chemin, ou { sprite, anchor, width } quand l'image a son propre cadrage)
  const own = b.owner && d.look.homes && d.look.homes[b.owner];
  const variant = !b.owner && d.look.variants && d.look.variants.length ? d.look.variants[b.id % d.look.variants.length] : null;
  const herbs = b.crop === 'herbs' && d.look.herbsSprite;
  const pick = own || variant || herbs || d.look.sprite;
  const art = typeof pick === 'string' ? { sprite: pick } : pick;
  const img = !tint && !b.site && spriteOf(art.sprite);
  if (img) {
    const [ax, ay] = art.anchor || d.look.anchor || [0.5, 1];
    const sw = (art.width || d.look.width || 1.4 * w) * TW, sh = sw * img.height / img.width;
    const px = x + W / 2, py = d.walkable ? top + D / 2 : top + D;
    if (!d.walkable && !d.farm) {
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.beginPath(); ctx.ellipse(px, py - 3, W * 0.55, 7, 0, 0, Math.PI * 2); ctx.fill();
    }
    // le moulin peint a sa roue a droite : s'il est sur la rive droite, on le retourne
    const flip = b.type === 'mill' && b.x > 0 && sim.terrain(b.x - 1, b.y + h - 1) === '~';
    ctx.save();
    ctx.translate(px, py);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, -ax * sw, -ay * sh, sw, sh);
    ctx.restore();
    if (d.farm) drawFieldState(ctx, sim, b, x, top, W, D, time);
    if (b.crop === 'herbs' && !herbs) { // en attendant l'image du champ d'herbes : des rangs verts et des fleurs mauves
      ctx.fillStyle = 'rgba(70, 120, 60, 0.55)'; ctx.fillRect(x + 6, top + 6, W - 12, D - 12);
      for (let i = 0; i < 18; i++) {
        const n = hash(b.id * 7 + i, i);
        ctx.fillStyle = i % 3 ? '#9b7fc4' : '#e8e0a0';
        ctx.fillRect(x + 10 + n * (W - 20), top + 10 + ((i * 0.37) % 1) * (D - 20), 3, 3);
      }
    }
    if (b.owner && !own) { // en attendant l'image de sa maison : le nom sur un petit panneau
      const name = b.owner[0].toUpperCase() + b.owner.slice(1);
      ctx.font = '13px "Share Tech", system-ui, sans-serif';
      const w2 = ctx.measureText(name).width + 10;
      ctx.fillStyle = 'rgba(40, 30, 20, 0.85)'; ctx.fillRect(x + W / 2 - w2 / 2, top + D + 2, w2, 16);
      ctx.fillStyle = '#f4e8ce'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(name, x + W / 2, top + D + 10);
    }
    return;
  }

  if (b.type === 'field') {
    // une terre fatiguee devient grise et seche
    const tired = b.fert == null ? 0 : Math.max(0, 1 - b.fert / 70);
    const soil = tint || mix(color, '#8a8172', tired);
    ctx.fillStyle = shade(soil, -0.25);
    ctx.fillRect(x, top, W, D);
    const ripe = Math.min(1, ((b.inv.grain || 0) + 1) / 6);
    for (let i = 0; i < 6; i++) {
      ctx.fillStyle = shade(soil, -0.05 + 0.25 * ripe);
      ctx.fillRect(x + 4, top + 4 + i * (D - 8) / 6, W - 8, (D - 8) / 6 - 3);
    }
    if (!tint && sim.isWinter()) { ctx.fillStyle = 'rgba(235, 240, 245, 0.7)'; ctx.fillRect(x, top, W, D); } // champ sous la neige
    ctx.strokeStyle = '#5b4a33'; ctx.lineWidth = 2;
    ctx.strokeRect(x + 1, top + 1, W - 2, D - 2);
    if (b.spray) {
      // un nuage de pesticide qui flotte au-dessus des rangs
      for (let i = 0; i < 5; i++) {
        const k = (time / 1800 + i / 5) % 1;
        ctx.fillStyle = `rgba(216, 224, 90, ${0.28 * (1 - k)})`;
        ctx.beginPath(); ctx.ellipse(x + W * (0.15 + 0.7 * ((i * 0.37) % 1)), top + D * 0.6 - k * 14, 10 + k * 8, 4 + k * 3, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    return;
  }
  const siteImg = b.site && !tint && d.look.siteSprite && spriteOf(d.look.siteSprite);
  if (siteImg) { // le chantier peint, et une barre qui montre le travail fait
    const [ax, ay] = d.look.siteAnchor || [0.5, 1];
    const sw = (d.look.width || 1.4 * w) * TW, sh = sw * siteImg.height / siteImg.width;
    ctx.drawImage(siteImg, x + W / 2 - ax * sw, top + D - ay * sh, sw, sh);
    const done = Math.min(1, b.build / (sim.siteSeconds(b) * 10));
    ctx.fillStyle = 'rgba(14, 20, 22, 0.8)'; ctx.fillRect(x + 8, top + D + 2, W - 16, 5);
    ctx.fillStyle = '#f8b579'; ctx.fillRect(x + 9, top + D + 3, (W - 18) * done, 3);
    if (b.overtime) { ctx.font = '14px "Share Tech", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⏱', x + W - 10, top + 8); }
    return;
  }
  if (b.site) {
    // un chantier : les fondations, puis une charpente qui monte avec le travail
    const done = b.build / (sim.siteSeconds(b) * 10);
    ctx.fillStyle = 'rgba(90, 70, 45, 0.6)';
    ctx.fillRect(x + 2, top + 2, W - 4, D - 4);
    let i = 0;
    for (const [g, n] of Object.entries(sim.siteCost(b))) {
      const have = b.inv[g] || 0;
      for (let k = 0; k < have; k++) {
        ctx.fillStyle = sim.defs.goods[g].color;
        ctx.fillRect(x + 6 + (k % 6) * 6, top + D - 10 - i * 7 - Math.floor(k / 6) * 3, 5, 4);
      }
      i++;
    }
    const hgt = H * done;
    ctx.strokeStyle = '#6b4a2c'; ctx.lineWidth = 3;
    for (const px of [x + 6, x + W - 6]) { ctx.beginPath(); ctx.moveTo(px, top + D - 4); ctx.lineTo(px, top + D - 4 - Math.max(6, hgt)); ctx.stroke(); }
    if (done > 0) {
      ctx.fillStyle = shade(color, -0.1);
      ctx.fillRect(x + 6, top + D - 4 - hgt, W - 12, hgt);
    }
    if (b.overtime) { ctx.font = '14px "Share Tech", system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('⏱', x + W - 10, top + 8); }
    return;
  }
  if (b.type === 'bridge') {
    ctx.fillStyle = '#6b4a35';
    ctx.fillRect(x - 6, top + 4, W + 12, D - 8);
    ctx.fillStyle = shade('#6b4a35', 0.15);
    for (let i = 0; i < 9; i++) ctx.fillRect(x - 4 + i * (W + 8) / 9, top + 5, 3, D - 10);
    ctx.fillStyle = color;
    ctx.fillRect(x - 6, top + 1, W + 12, 4);
    ctx.fillRect(x - 6, top + D - 6, W + 12, 4);
    for (const px of [x - 6, x + W / 2 - 2, x + W + 2]) { ctx.fillRect(px, top - 4, 4, 9); ctx.fillRect(px, top + D - 11, 4, 9); }
    return;
  }
  // une boite : la facade, puis le toit
  const front = top + D - H;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.fillRect(x + 4, top + D - 2, W, 6);
  ctx.fillStyle = shade(color, -0.2);
  ctx.fillRect(x, front, W, H);
  ctx.fillStyle = shade(color, 0.12);
  ctx.fillRect(x, top - H, W, D);
  ctx.fillStyle = shade(color, 0.28);
  ctx.fillRect(x, top - H + D / 2 - 2, W, 3); // faitage
  // la porte
  if (d.door && d.door[1] === h) {
    const dx = x + d.door[0] * TW + TW * 0.3;
    const dh = Math.min(H * 0.65, 26);
    ctx.fillStyle = '#2a1d14';
    ctx.fillRect(dx, top + D - dh, TW * 0.4, dh);
    ctx.fillStyle = 'rgba(255, 190, 110, 0.35)';
    ctx.fillRect(dx + 3, top + D - dh + 3, TW * 0.4 - 6, 4);
  }
  // une fenetre
  ctx.fillStyle = 'rgba(255, 200, 120, 0.55)';
  ctx.fillRect(x + W - 22, front + 8, 12, 9);
  // la roue du moulin, du cote de l'eau
  if (b.type === 'mill') {
    const wetLeft = b.x > 0 && sim.terrain(b.x - 1, b.y + h - 1) === '~';
    const cx = wetLeft ? x - 4 : x + W + 4, cy = top + D - 18;
    const turning = b.status === 'status.working' ? time / 600 : 0;
    ctx.strokeStyle = '#5a3b25'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(cx, cy, 16, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 2;
    for (let i = 0; i < 4; i++) {
      const a = turning + i * Math.PI / 4;
      ctx.beginPath(); ctx.moveTo(cx - Math.cos(a) * 16, cy - Math.sin(a) * 16); ctx.lineTo(cx + Math.cos(a) * 16, cy + Math.sin(a) * 16); ctx.stroke();
    }
  }
  if (d.look.icon) {
    ctx.font = '18px "Share Tech", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(d.look.icon, x + W / 2, top - H + D / 2 - 6);
  }
}

// L'arbre du souvenir : une tombe fraiche avec une pousse pendant le chantier, puis l'arbre de la personne
// (un arbre a son image pour chaque personnage ; les autres prennent un des arbres generiques).
function drawMemorial(ctx, sim, b, x, top, W, D) {
  const cx = x + W / 2, cy = top + D - 6, look = sim.def(b).look;
  const put = (src, ax, ay, wTiles) => {
    const img = spriteOf(src);
    if (!img) return false;
    const w = wTiles * TW, h = w * img.height / img.width;
    ctx.drawImage(img, cx - ax * w, cy - ay * h, w, h);
    return true;
  };
  if (b.site) {
    const g = look.grave;
    if (g && put(g.sprite, g.anchor[0], g.anchor[1], g.width)) return;
    ctx.fillStyle = '#4a3826';
    ctx.beginPath(); ctx.ellipse(cx, cy, W * 0.36, 7, 0, 0, Math.PI * 2); ctx.fill();
    return;
  }
  const key = (b.tree || b.name || '').toLowerCase();
  const generic = Object.keys(look.generic || {});
  const name = look.trees && look.trees[key] ? key : generic.length ? generic[b.id % generic.length] : null;
  const spec = name && ((look.trees || {})[name] || look.generic[name]);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath(); ctx.ellipse(cx, cy, W * 0.5, 6, 0, 0, Math.PI * 2); ctx.fill();
  if (spec && put(`art/memorials/${name}.png`, spec[0], spec[1], spec[2])) return;
  const img = spriteOf(`art/trees/maple_${LEAFY_SEASON[sim.season().index]}.png`);
  if (img) { const w = 84, h = w * img.height / img.width; ctx.drawImage(img, cx - 0.481 * w, cy - 0.909 * h, w, h); }
}

// Un arbre peint pose sur sa case ; renvoie false si l'image n'est pas encore chargee.
function drawSpriteTree(ctx, kind, x, y, season, size = 1) {
  if (LEAFY[kind]) {
    const img = spriteOf(`art/trees/${kind}_${LEAFY_SEASON[season]}.png`);
    if (!img) return false;
    const [w0, [ax, ay]] = LEAFY[kind], w = w0 * size, h = w * img.height / img.width;
    const cx = (x + 0.5) * TW, cy = (y + 1) * TH - 4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.25, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(img, cx - ax * w, cy - ay * h, w, h);
    return true;
  }
  const img = treeImage(kind, season);
  if (!img) return false;
  const w = TREES[kind][1] * size, h = w * img.height / img.width;
  const cx = (x + 0.5) * TW + (hash(x, y) - 0.5) * 10, cy = (y + 1) * TH - 4;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.32, 5, 0, 0, Math.PI * 2); ctx.fill();
  ctx.drawImage(img, cx - w / 2, cy - h, w, h);
  return true;
}

function drawTree(ctx, x, y, up, season) {
  const cx = (x + 0.5) * TW + (hash(x, y) - 0.5) * 12, cy = (y + 1) * TH - 6;
  // la foret : des epinettes peintes, un peu plus ou moins grandes
  if (up && drawSpriteTree(ctx, 'spruce', x, y, season, 0.85 + 0.3 * hash(y, x))) return;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 2, 13, 4, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#5a3e27';
  if (!up) { ctx.fillRect(cx - 4, cy - 5, 8, 6); ctx.fillStyle = '#a9865c'; ctx.fillRect(cx - 4, cy - 6, 8, 2); return; } // une souche
  ctx.fillRect(cx - 3, cy - 14, 6, 15);
  const autumn = season === 2 && hash(x, y) < 0.6;
  const g = autumn ? (hash(y, x) < 0.5 ? '#8a4a24' : '#a0642a') : hash(y, x) < 0.5 ? '#2f4a2a' : '#34522c';
  ctx.fillStyle = g;
  ctx.beginPath(); ctx.moveTo(cx, cy - 50); ctx.lineTo(cx + 15, cy - 14); ctx.lineTo(cx - 15, cy - 14); ctx.closePath(); ctx.fill();
  ctx.fillStyle = shade(g, 0.12);
  ctx.beginPath(); ctx.moveTo(cx, cy - 52); ctx.lineTo(cx + 10, cy - 28); ctx.lineTo(cx - 10, cy - 28); ctx.closePath(); ctx.fill();
  if (season === 3) { // de la neige sur la cime
    ctx.fillStyle = '#eef2f4';
    ctx.beginPath(); ctx.moveTo(cx, cy - 52); ctx.lineTo(cx + 6, cy - 38); ctx.lineTo(cx - 6, cy - 38); ctx.closePath(); ctx.fill();
  }
}

const KIND = { villager: { face: '#e8d6b8' }, opossum: { face: '#d9d4cc', ears: '#2c2626' }, swallow: { face: '#f1e6dc', body: '#24324f' } };

function drawResident(ctx, sim, r, p, ui, time) {
  if (r.child && !ownSize(r)) { // un enfant : plus petit
    const { x, y } = residentPoint(r, p);
    ctx.save(); ctx.translate(x, y); ctx.scale(0.7, 0.7); ctx.translate(-x, -y);
    drawAdult(ctx, sim, r, p, ui, time);
    ctx.restore();
  } else drawAdult(ctx, sim, r, p, ui, time);
}

// Les villageois peints : un personnage par nom connu, sinon selon l'espece.
const CAST = new Set(['marta', 'muchu', 'barnaby', 'pip', 'mortimer', 'juniper', 'agatha', 'mole']);
const WALK = ['walkA', 'idle', 'walkB', 'idle']; // 200 ms par pose
const LOOK_H = 42; // hauteur de la case du personnage, en px
function lookOf(r) {
  const name = (r.name || '').toLowerCase();
  if (CAST.has(name)) return name;
  if (r.kind === 'opossum') return r.child ? 'opossum_child' : 'opossum_adult';
  if (r.kind === 'swallow') return 'swallow';
  return 'mouse';
}
export const ownSize = r => ['pip', 'opossum_child'].includes(lookOf(r)); // deja dessines petits

function drawPainted(ctx, sim, r, x, y, pose) {
  const img = spriteOf(`art/villagers/${pose}/${lookOf(r)}.png`);
  if (!img) return false;
  const sick = r.health < sim.rules.needs.sickBelow;
  if (sick) ctx.filter = 'sepia(0.45) hue-rotate(35deg) saturate(1.3)'; // un malade a le teint verdatre
  ctx.drawImage(img, x - LOOK_H / 2, y + 4 - LOOK_H, LOOK_H, LOOK_H);
  if (sick) ctx.filter = 'none';
  return true;
}

function drawAdult(ctx, sim, r, p, ui, time) {
  const { x, y } = residentPoint(r, p);
  if (spriteOf(`art/villagers/idle/${lookOf(r)}.png`)) {
    const moving = r.route && r.route.length;
    const pose = moving ? WALK[Math.floor(time / 200 + r.id) % 4] : 'idle';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 4, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    drawPainted(ctx, sim, r, x, y, pose);
    if (r.carry) {
      const g = sim.defs.goods[r.carry.good];
      ctx.fillStyle = g ? g.color : '#fff';
      ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = 1.5;
      ctx.fillRect(x - 6, y - LOOK_H - 4, 12, 9);
      ctx.strokeRect(x - 6, y - LOOK_H - 4, 12, 9);
    }
    const sel = ui.selected && ui.selected.kind === 'r' && ui.selected.id === r.id;
    if (sel || (ui.hover && ui.hover.kind === 'r' && ui.hover.id === r.id)) {
      ctx.font = '14px "Share Tech", system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillStyle = '#f4e8ce';
      ctx.fillText(r.name, x, y - LOOK_H - 6);
      if (sel) { ctx.strokeStyle = '#f8b579'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y + 4, 12, 5, 0, 0, Math.PI * 2); ctx.stroke(); }
    }
    return;
  }
  const kind = KIND[r.kind] || KIND.villager;
  const moving = r.route && r.route.length;
  const bob = moving ? Math.abs(Math.sin(time / 140 + r.id)) * 2 : 0;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.35)';
  ctx.beginPath(); ctx.ellipse(x, y + 4, 8, 3.5, 0, 0, Math.PI * 2); ctx.fill();
  const c = JOB_COLOR[r.job] || '#ccc';
  ctx.fillStyle = kind.body || shade(c, -0.25);
  roundRect(ctx, x - 6, y - 16 - bob, 12, 18, 4); ctx.fill();
  if (r.kind === 'swallow') { // des ailes pointues
    ctx.beginPath(); ctx.moveTo(x - 6, y - 12 - bob); ctx.lineTo(x - 13, y - 4 - bob); ctx.lineTo(x - 6, y - 6 - bob);
    ctx.moveTo(x + 6, y - 12 - bob); ctx.lineTo(x + 13, y - 4 - bob); ctx.lineTo(x + 6, y - 6 - bob); ctx.fill();
  }
  if (kind.ears) { ctx.fillStyle = kind.ears; ctx.beginPath(); ctx.arc(x - 5, y - 26 - bob, 2.5, 0, Math.PI * 2); ctx.arc(x + 5, y - 26 - bob, 2.5, 0, Math.PI * 2); ctx.fill(); }
  ctx.fillStyle = r.health < sim.rules.needs.sickBelow ? '#c3c98f' : kind.face; // un malade a le teint verdatre
  ctx.beginPath(); ctx.arc(x, y - 21 - bob, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c; // un chapeau, couleur du metier
  ctx.fillRect(x - 7, y - 27 - bob, 14, 3);
  if (r.carry) {
    const g = sim.defs.goods[r.carry.good];
    ctx.fillStyle = g ? g.color : '#fff';
    ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = 1.5;
    ctx.fillRect(x - 6, y - 40 - bob, 12, 9);
    ctx.strokeRect(x - 6, y - 40 - bob, 12, 9);
  }
  const sel = ui.selected && ui.selected.kind === 'r' && ui.selected.id === r.id;
  if (sel || (ui.hover && ui.hover.kind === 'r' && ui.hover.id === r.id)) {
    ctx.font = '14px "Share Tech", system-ui, sans-serif';
    ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
    ctx.fillStyle = '#f4e8ce';
    ctx.fillText(r.name, x, y - 42 - bob);
    if (sel) { ctx.strokeStyle = '#f8b579'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(x, y + 4, 11, 5, 0, 0, Math.PI * 2); ctx.stroke(); }
  }
}

function drawHeld(ctx, r, h, time, zoom, sim) {
  const x = h.wx, y = h.wy;
  const sway = Math.sin(time / 120) * 3;
  if (spriteOf(`art/villagers/idle/${lookOf(r)}.png`)) { // le personnage peint se balance dans la main
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 26, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save(); ctx.translate(x, y - 14); ctx.rotate(sway * 0.05); ctx.translate(-x, -(y - 14));
    const s = r.child && !ownSize(r) ? 0.7 : 1;
    ctx.translate(x, y + 10); ctx.scale(s, s); ctx.translate(-x, -(y + 10));
    drawPainted(ctx, sim, r, x, y + 6, sway > 0 ? 'walkA' : 'walkB');
    ctx.restore();
    bubble(ctx, x, y - 36, h.cry, '#f8b579', zoom);
    return;
  }
  // l'ombre au sol, sous la main
  ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
  ctx.beginPath(); ctx.ellipse(x, y + 26, 7, 3, 0, 0, Math.PI * 2); ctx.fill();
  const c = JOB_COLOR[r.job] || '#ccc';
  // les jambes qui gigotent
  ctx.strokeStyle = shade(c, -0.45); ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(x - 3, y + 2); ctx.lineTo(x - 4 + sway, y + 10);
  ctx.moveTo(x + 3, y + 2); ctx.lineTo(x + 4 - sway, y + 10);
  ctx.stroke();
  ctx.fillStyle = shade(c, -0.25);
  roundRect(ctx, x - 6, y - 14, 12, 17, 4); ctx.fill();
  // les bras en l'air
  ctx.beginPath();
  ctx.moveTo(x - 5, y - 10); ctx.lineTo(x - 11, y - 22 + sway);
  ctx.moveTo(x + 5, y - 10); ctx.lineTo(x + 11, y - 22 - sway);
  ctx.stroke();
  ctx.fillStyle = '#e8d6b8';
  ctx.beginPath(); ctx.arc(x, y - 19, 6, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = c;
  ctx.fillRect(x - 7, y - 25, 14, 3);
  if (r.carry) {
    const g = sim.defs.goods[r.carry.good];
    ctx.fillStyle = g ? g.color : '#fff';
    ctx.fillRect(x + 8, y - 6, 9, 7);
  }
  bubble(ctx, x, y - 30, h.cry, '#f8b579', zoom);
}

function drawGhost(ctx, sim, g, zoom) {
  const d = sim.defs.buildings[g.type];
  const [w, h] = d.size;
  ctx.globalAlpha = 0.7;
  drawBuilding(ctx, sim, { id: -1, type: g.type, x: g.x, y: g.y, inv: {}, status: '' }, 0, g.ok ? null : '#8a3b30');
  ctx.globalAlpha = 1;
  ctx.fillStyle = g.ok ? 'rgba(129, 217, 207, 0.25)' : 'rgba(224, 112, 90, 0.3)';
  ctx.fillRect(g.x * TW, g.y * TH, w * TW, h * TH);
  if (d.door) {
    ctx.strokeStyle = g.ok ? '#81d9cf' : '#e0705a'; ctx.lineWidth = 2 / zoom;
    ctx.setLineDash([4, 3]);
    ctx.strokeRect((g.x + d.door[0]) * TW + 3, (g.y + d.door[1]) * TH + 3, TW - 6, TH - 6);
    ctx.setLineDash([]);
  }
  if (!g.ok) bubble(ctx, (g.x + w / 2) * TW, g.y * TH - d.look.height - 6, t(g.reason), '#e0705a', zoom);
}

function bubble(ctx, x, y, text, color, zoom) {
  const s = 1 / Math.max(0.75, Math.min(zoom, 1.4)); // texte lisible a tous les zooms
  ctx.save();
  ctx.translate(x, y); ctx.scale(s, s);
  ctx.font = '15px "Share Tech", system-ui, sans-serif';
  const w = ctx.measureText(text).width + 22;
  ctx.fillStyle = 'rgba(14, 20, 22, 0.92)';
  roundRect(ctx, -w / 2, -24, w, 20, 6); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-5, -4); ctx.lineTo(0, 2); ctx.lineTo(5, -4); ctx.fillStyle = 'rgba(14, 20, 22, 0.92)'; ctx.fill();
  ctx.fillStyle = color;
  ctx.beginPath(); ctx.arc(-w / 2 + 10, -14, 3.5, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4e8ce';
  ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
  ctx.fillText(text, -w / 2 + 17, -14);
  ctx.restore();
}

function outline(ctx, box, color = '#f8b579') {
  ctx.strokeStyle = color; ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(box.x - 3, box.y - 3, box.w + 6, box.h + 6);
  ctx.setLineDash([]);
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function mix(a, b, k) {
  const p = h => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
  const [x, y] = [p(a), p(b)];
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('');
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = c => Math.max(0, Math.min(255, Math.round(amt < 0 ? c * (1 + amt) : c + (255 - c) * amt)));
  return `rgb(${f(n >> 16)}, ${f((n >> 8) & 255)}, ${f(n & 255)})`;
}
