// Affichage du village sur un canvas 2D, vue 3/4 fixe.
// Formes simples en attendant l'art peint : chaque batiment est une boite (toit + facade).
// Ce fichier ne change jamais l'etat du jeu.

import { t } from './text.js?v=202612201445';

export const TW = 48; // largeur d'une case en pixels
export const TH = 32; // profondeur d'une case (ecrasee pour donner la vue de 3/4)

const JOB_COLOR = { healer: '#d8d2c4', farmer: '#c9a24a', miller: '#d9824b', hauler: '#7fb8ad', woodcutter: '#8fae5a', child: '#e58fb0' };
// Ou chaque batiment peint a ete pose (a l'image d'avant) et la carte de transparence de ses images :
// un batiment ne devient transparent que si un villageois est VRAIMENT cache par les pixels de l'image.
const drawnArt = new WeakMap();
const alphaMaps = new Map();
function opaqueAt(art, x, y) {
  let m = alphaMaps.get(art.img);
  if (!m) {
    const w = 96, h = Math.max(1, Math.round(w * art.img.height / art.img.width));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(art.img, 0, 0, w, h);
    m = { w, h, a: g.getImageData(0, 0, w, h).data };
    alphaMaps.set(art.img, m);
  }
  let u = (x - art.x) / art.w;
  const v = (y - art.y) / art.h;
  if (u < 0 || u >= 1 || v < 0 || v >= 1) return false;
  if (art.flip) u = 1 - u;
  return m.a[(Math.floor(v * m.h) * m.w + Math.floor(u * m.w)) * 4 + 3] > 200;
}
function hides(b, box, p) {
  if (p.y >= box.base - 4) return false; // devant le batiment : rien a cacher
  const art = drawnArt.get(b);
  if (!art) return p.x > box.x && p.x < box.x + box.w && p.y > box.y; // la boite simple, sans image
  return opaqueAt(art, p.x, p.y - 10) && opaqueAt(art, p.x, p.y - 30); // le corps ET la tete
}
// ceux qui dorment ou sont alites ne bougent pas : un batiment devant eux ne devient pas transparent pour eux
const RESTING = new Set(['res.asleep', 'res.bedridden', 'res.dozing']);
// l'icone au-dessus de la tete : 'job' = celle de son metier
const WORK_ICON = { 'res.working': 'job', 'res.building': 'woodcutter', 'res.playing': 'child' };
const JOB_ICON = { farmer: 'farmer', miller: 'miller', woodcutter: 'woodcutter', healer: 'herbs', quarrier: 'quarrier', digger: 'digger' };
const PROBLEM = new Set(['status.dozing', 'status.no_worker', 'status.waiting_input', 'status.output_full', 'status.storage_full', 'status.no_trees']);

// Les images des batiments : chargees une fois ; tant qu'une image n'est pas prete, on dessine la boite.
const sprites = new Map();
function spriteOf(src) {
  if (!src || typeof Image === 'undefined') return null;
  let img = sprites.get(src);
  if (!img) { img = new Image(); img.src = src; sprites.set(src, img); }
  return img.complete && img.naturalWidth ? img : null;
}

// Le decor peint : textures du sol (en motif qui se repete) et arbres.
const GROUND = { water: ['art/ground/water_shallow.jpg', 0.4], deep: ['art/ground/water_deep.jpg', 0.4], meadow: ['art/ground/meadow.jpg', 0.5, 'saturate(0.6) brightness(0.86) hue-rotate(6deg)'], forest: ['art/ground/forest.jpg', 0.4], grass: ['art/ground/grass.jpg', 0.4], dirt: ['art/ground/dirt.jpg', 0.4], ochre: ['art/ground/ochre.jpg', 0.45], asphalt: ['art/ground/asphalt.jpg', 0.45], sand: ['art/ground/sand.jpg', 0.4] };
const TREES = { spruce: ['art/trees/spruce.webp', 60] };
// les feuillus peints a chaque saison (printemps = ete) : largeur en px et point de pose (le pied du tronc)
const LEAFY = { maple: [100, [0.481, 0.909]], birch: [103, [0.498, 0.956]], willow: [129, [0.494, 0.915]] };
const LEAFY_SEASON = ['summer', 'summer', 'autumn', 'winter'];
const patterns = new Map();
function patternOf(ctx, key) {
  const [src, scale, tone] = GROUND[key]; // tone : (sa remarque) la prairie etait trop lime, on l'eteint
  const img = tone ? filtered(src, tone) : spriteOf(src);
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
// (sa demande) des teintes de vert differentes dans la foret : jaune-vert, bleu fonce, gris-vert
const TONES = [null, 'hue-rotate(-14deg) saturate(1.15) brightness(1.1)', 'hue-rotate(16deg) saturate(0.85) brightness(0.85)', 'saturate(0.6) brightness(1.04)'];
function treeImage(kind, season, tone = 0) {
  const img = spriteOf(TREES[kind][0]);
  if (!img) return null;
  const f = [TONES[tone], SEASON_FILTER[kind === 'spruce' ? 'evergreen' : 'leafy'][season]].filter(Boolean).join(' ');
  if (!f || typeof document === 'undefined') return img;
  const key = kind + season + ':' + tone;
  if (!tinted.has(key)) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = img.naturalHeight;
    const g = c.getContext('2d');
    g.filter = f; g.drawImage(img, 0, 0);
    tinted.set(key, c);
  }
  return tinted.get(key);
}
const RUIN = { sprite: 'art/buildings/hut_ruins.webp', anchor: [0.5, 0.893], width: 2.16 }; // les huttes brulees
let scenery = { asphalt: [], decor: [], width: 0 };
export function setScenery(map) { scenery = { asphalt: map.asphalt || [], decor: map.decor || [], borders: map.borders || [], autoBorder: map.autoBorder !== false, width: map.width }; }
export const BORDER_KINDS = ['north', 'spruce', 'overpass', 'landfill', 'cars', 'dead'];
// le decor de la carte ne va qu'avec une partie sur la meme carte (une vieille sauvegarde de la petite carte n'en a pas)
const sceneryOf = sim => sim.s.width === scenery.width ? scenery : { asphalt: [], decor: [], borders: [], autoBorder: true };

// Les obstacles peints : point de pose (au sol) et largeur en cases (Placement_vallee.json de son art)
const OBSTACLES = {
  boulder: [0.4997, 0.9805, 1.5536], rocks: [0.5004, 0.9466, 2.0086], mound: [0.4955, 0.8546, 2.4074],
  car: [0.4967, 0.9727, 2.1304], slab: [0.4932, 0.8701, 1.6011], pylon: [0.5023, 0.959, 2.357],
  brambles: [0.5006, 0.9222, 2.0556], sinkhole: [0.4986, 0.8219, 1.6642], log: [0.5003, 0.8613, 3.0852], tyres: [0.4974, 0.9414, 2.2688]
};
// Le cadre de la vallee : des morceaux larges poses bout a bout autour de la carte (hors de la zone de jeu)
const BORDER = { width: 9, anchor: 0.942 }; // largeur d'un morceau en cases
const BORDER_SIDES = {
  north: ['north', 'spruce', 'north', 'overpass', 'spruce', 'north'],
  south: ['landfill', 'cars', 'dead', 'landfill', 'overpass', 'cars'],
  side: ['spruce', 'spruce', 'spruce', 'dead', 'spruce', 'north']
};
function borderPieces(sim) {
  const { width, height } = sim.s, out = [];
  const step = BORDER.width * 0.78;
  let i = 0;
  for (let cx = -2; cx < width + 3; cx += step, i++) {
    out.push({ kind: BORDER_SIDES.north[i % 6], cx, base: 0.35 * TH });
    out.push({ kind: BORDER_SIDES.south[(i * 5 + 2) % 6], cx: cx + step / 2, base: (height + 2.2) * TH });
  }
  i = 0;
  for (let y = -0.5; y < height + 2; y += 1.6, i++) {
    out.push({ kind: BORDER_SIDES.side[i % 6], cx: -3.6 - (i % 2) * 0.8, base: (y + 1) * TH });
    out.push({ kind: BORDER_SIDES.side[(i + 3) % 6], cx: width + 3.6 + (i % 2) * 0.8, base: (y + 1) * TH });
  }
  return out;
}
const halfBorders = new Map();
let smallView = false; // la vue est assez loin pour les copies reduites
function drawBorderPiece(ctx, p) {
  const img = spriteOf(`art/borders/${p.kind}.webp`);
  if (!img) return;
  // (sa demande) chaque morceau a sa teinte, sa taille (0,9 a 1,1) et parfois son miroir, tires de sa place
  const n = hash(Math.round(p.cx * 2) + 13, Math.round(p.base) + 5);
  const tone = BORDER_TONES[Math.floor(n * BORDER_TONES.length)];
  let art = tone ? filtered(`art/borders/${p.kind}.webp`, tone) : img;
  // (optimisation) vue de loin : une copie deux fois plus petite suffit, et se pose bien plus vite
  if (smallView && typeof document !== 'undefined') {
    const key = p.kind + '|' + (tone || '');
    if (!halfBorders.has(key)) {
      const c = document.createElement('canvas'); c.width = Math.ceil(img.width / 2); c.height = Math.ceil(img.height / 2);
      c.getContext('2d').drawImage(art, 0, 0, c.width, c.height);
      halfBorders.set(key, c);
    }
    art = halfBorders.get(key);
  }
  const w = BORDER.width * TW * (0.9 + 0.2 * hash(Math.round(p.cx * 2), 3)), h = w * img.height / img.width * (0.85 + 0.3 * hash(Math.round(p.base) + 2, Math.round(p.cx * 2) + 7)); // aussi plus haut ou plus bas
  drawFlip(ctx, art, p.cx * TW - w / 2, p.base - BORDER.anchor * h, w, h, hash(Math.round(p.cx * 2) + 1, Math.round(p.base) + 9) < 0.5);
}
// Une trace de la nuit : un petit objet peint, et une petite lueur qui attire l'oeil
const TRACE = { width: 0.62, anchor: [0.5, 0.975] };
function drawTrace(ctx, tr, time) {
  const cx = (tr.x + 0.5) * TW, cy = (tr.y + 1) * TH - 6;
  if (!tr.found) { // tant qu'on ne l'a pas trouvee : un halo dore qui respire, visible de loin
    const pulse = 0.5 + 0.5 * Math.sin(time / 420);
    const g = ctx.createRadialGradient(cx, cy - 10, 2, cx, cy - 10, 34 + 10 * pulse);
    g.addColorStop(0, `rgba(255, 236, 160, ${0.75 + 0.25 * pulse})`);
    g.addColorStop(0.45, `rgba(255, 220, 120, ${0.35 + 0.2 * pulse})`);
    g.addColorStop(1, 'rgba(255, 232, 150, 0)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy - 10, 44, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = `rgba(255, 236, 170, ${0.7 * (1 - pulse)})`; ctx.lineWidth = 2; // un anneau qui s'elargit
    ctx.beginPath(); ctx.ellipse(cx, cy, 14 + 22 * pulse, 6 + 9 * pulse, 0, 0, Math.PI * 2); ctx.stroke();
  }
  const img = spriteOf(`art/traces/${tr.kind}.webp`);
  if (img) {
    const w = TRACE.width * TW, h = w * img.height / img.width;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.42, 4, 0, 0, Math.PI * 2); ctx.fill();
    ctx.drawImage(img, cx - TRACE.anchor[0] * w, cy - TRACE.anchor[1] * h, w, h);
  }
  if (!tr.found) {
    for (let i = 0; i < 3; i++) { // trois etincelles au lieu d'une
      const k = (time / 1300 + i / 3 + tr.x * 0.37) % 1;
      ctx.fillStyle = `rgba(255, 240, 190, ${0.9 * Math.sin(k * Math.PI)})`;
      ctx.beginPath(); ctx.arc(cx + 12 * Math.sin(k * 5 + i * 2), cy - 14 - k * 26, 2.6, 0, Math.PI * 2); ctx.fill();
    }
    return;
  }
  const k = (time / 1600 + tr.x * 0.37) % 1; // une etincelle qui monte doucement
  ctx.fillStyle = `rgba(255, 236, 170, ${0.8 * Math.sin(k * Math.PI)})`;
  ctx.beginPath(); ctx.arc(cx + 8 * Math.sin(k * 5), cy - 18 - k * 18, 2.2, 0, Math.PI * 2); ctx.fill();
}
// les bases de terre, un peu plus foncees que les chemins (calculees une seule fois : un filtre a chaque image coute cher)
const darkBases = new Map();
function darkBase(src) {
  if (darkBases.has(src)) return darkBases.get(src);
  const img = spriteOf(src);
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.filter = 'brightness(0.72) saturate(0.85)';
  g.drawImage(img, 0, 0);
  darkBases.set(src, c);
  return c;
}
// (sa demande) une image retournee en miroir au besoin, autour de son milieu
function drawFlip(ctx, img, x, y, w, h, flip) {
  if (!flip) return ctx.drawImage(img, x, y, w, h);
  ctx.save(); ctx.translate(x + w / 2, 0); ctx.scale(-1, 1); ctx.drawImage(img, -w / 2, y, w, h); ctx.restore();
}
// teintes des arbres de decor : tel quel, plus sombre, plus jaune, plus eteint
const DECOR_TONES = [null, 'brightness(0.85) saturate(0.9)', 'hue-rotate(-10deg) saturate(1.05) brightness(1.04)', 'saturate(0.7) brightness(0.92)'];
// (sa demande : moins copier-coller) des teintes bien visibles pour les bordures : rouille, bleu-gris, delave, sombre, mousse
const BORDER_TONES = [null, 'hue-rotate(-8deg) saturate(1.05) brightness(0.95)', 'hue-rotate(28deg) saturate(0.75) brightness(0.86)', 'saturate(0.45) sepia(0.2) brightness(1.06)', 'brightness(0.74) saturate(1.1)', 'hue-rotate(30deg) saturate(0.9) brightness(0.92)'];
// teintes des obstacles : tel quel, plus chaud, plus froid et sombre, delave et moussu
const OBSTACLE_TONES = [null, 'sepia(0.3) saturate(1.2) brightness(1.06)', 'hue-rotate(22deg) saturate(0.75) brightness(0.8)', 'saturate(0.45) brightness(0.98) hue-rotate(-14deg)', 'brightness(0.78) saturate(1.1)'];
// (sa demande, 2026-12-19) les images sont 1,25 fois plus grosses qu'avant sur les memes cases ; la foret 1,1 seulement
const ART = 1.25, FOREST = 1.1, HOME = 1.15; // (sa demande) les maisons un peu plus encore
function drawObstacle(ctx, o) {
  const [kind, x, y, w] = o, spec = OBSTACLES[kind];
  // (sa demande) comme les arbres : chaque obstacle a sa taille (0,8 a 1,2) et sa teinte, tirees de sa place
  const tone = OBSTACLE_TONES[Math.floor(hash(x * 11 + 7, y * 13 + 2) * OBSTACLE_TONES.length)];
  const img = spec && (tone ? filtered(`art/obstacles/${kind}.webp`, tone) : spriteOf(`art/obstacles/${kind}.webp`));
  const size = 0.8 + 0.4 * hash(y * 7 + 3, x * 5 + 9);
  const cx = (x + w / 2) * TW, cy = (y + 1) * TH - 5;
  if (!img) { ctx.fillStyle = '#55514a'; ctx.beginPath(); ctx.ellipse(cx, cy - 8, w * TW * 0.4, 12, 0, 0, Math.PI * 2); ctx.fill(); return; }
  const sw = spec[2] * TW * size * ART, sh = sw * img.height / img.width;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  ctx.beginPath(); ctx.ellipse(cx, cy, sw * 0.4, 7, 0, 0, Math.PI * 2); ctx.fill();
  drawFlip(ctx, img, cx - spec[0] * sw, cy - spec[1] * sh, sw, sh, hash(x * 3 + 1, y * 9 + 4) < 0.5);
}

// Le sol peint : sous-bois partout, herbe et terre par-dessus, aux bords ronds (masques flous, comme la berge).
// La terre battue se fait seule autour des batiments ; ce que le joueur a peint a le dernier mot.
// Tout est peint une fois dans une grande image, refaite seulement quand le sol ou les batiments changent.
const GROUND_SCALE = 4, GROUND_PAD = 2;
const GROUND_LAYERS = [['grass', 9, 0.42], ['meadow', 9, 0.42], ['ochre', 8, 0.45], ['sand', 8, 0.45], ['asphalt', 7, 0.46], ['dirt', 6, 0.47]]; // sol, flou en px (masque), seuil
let groundCache = null;
function autoDirt(sim) {
  const near = new Set();
  for (const b of sim.s.buildings) {
    const d = sim.def(b);
    if (d.walkable || d.farm || b.type === 'memorial') continue;
    const [w, h] = d.size;
    for (let y = b.y; y < b.y + h; y++) for (let x = b.x; x < b.x + w; x++) near.add(x + ',' + y); // (sa demande) juste sous la maison, plus d'anneau autour
    const door = sim.doorOf(b);
    if (door) near.add(door[0] + ',' + (door[1] + 1));
  }
  return near;
}
// un masque doux : les cases choisies en blanc, floutees, coupees a un seuil qui ondule avec le bruit
function softMask(sim, keep, blur, cut, lump, soft = 0) {
  const { width, height } = sim.s;
  const W = Math.ceil((width + 2 * GROUND_PAD) * TW / GROUND_SCALE), H = Math.ceil((height + 2 * GROUND_PAD) * TH / GROUND_SCALE);
  const tw = TW / GROUND_SCALE, th = TH / GROUND_SCALE;
  const tiles = document.createElement('canvas'); tiles.width = W; tiles.height = H;
  const t = tiles.getContext('2d');
  t.fillStyle = '#fff';
  let any = false;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    if (!keep(x, y)) continue;
    any = true;
    // au bord de la carte, le sol continue hors champ
    const ex0 = x === 0 ? -GROUND_PAD : x, ex1 = x === width - 1 ? width + GROUND_PAD : x + 1;
    const ey0 = y === 0 ? -GROUND_PAD : y, ey1 = y === height - 1 ? height + GROUND_PAD : y + 1;
    t.fillRect((ex0 + GROUND_PAD) * tw, (ey0 + GROUND_PAD) * th, (ex1 - ex0) * tw, (ey1 - ey0) * th);
  }
  if (!any) return null;
  const mask = document.createElement('canvas'); mask.width = W; mask.height = H;
  const mg = mask.getContext('2d', { willReadFrequently: true });
  mg.filter = `blur(${blur}px)`; mg.drawImage(tiles, 0, 0); mg.filter = 'none';
  const data = mg.getImageData(0, 0, W, H), p = data.data;
  for (let i = 0; i < p.length; i += 4) {
    // soft : un bord plus large et grenu (deux sols se melangent au lieu de se toucher) ; 0 = net (les chemins)
    const grain = soft ? (hash(i >> 2, 7) - 0.5) * 0.3 * soft : 0;
    const v = p[i + 3] / 255, jitter = (lump[i + 3] / 255 - 0.5) * 0.34 + grain;
    const a = Math.max(0, Math.min(1, (v - cut - jitter) / (0.12 + 0.3 * soft) + 0.5));
    p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = Math.round(a * 255);
  }
  mg.putImageData(data, 0, 0);
  return mask;
}
// un bruit grossier (graine fixe), le meme pour tout le sol, pour que les bords ondulent
let lumpCache = null;
function lumpNoise(sim) {
  const W = Math.ceil((sim.s.width + 2 * GROUND_PAD) * TW / GROUND_SCALE), H = Math.ceil((sim.s.height + 2 * GROUND_PAD) * TH / GROUND_SCALE);
  if (lumpCache && lumpCache.W === W && lumpCache.H === H) return lumpCache.data;
  const cw = Math.ceil(W / 6), ch = Math.ceil(H / 6);
  const coarse = document.createElement('canvas'); coarse.width = cw; coarse.height = ch;
  const cg = coarse.getContext('2d'), craw = cg.createImageData(cw, ch);
  for (let i = 0; i < cw * ch; i++) craw.data[i * 4 + 3] = Math.floor(hash(i % cw + 17, Math.floor(i / cw) * 11 + 3) * 255);
  cg.putImageData(craw, 0, 0);
  const big = document.createElement('canvas'); big.width = W; big.height = H;
  const bg = big.getContext('2d', { willReadFrequently: true });
  bg.filter = 'blur(5px)'; bg.drawImage(coarse, 0, 0, W, H);
  lumpCache = { W, H, data: bg.getImageData(0, 0, W, H).data };
  return lumpCache.data;
}
// une texture, gardee seulement dans la forme du masque, posee sur l'image g
function paintMasked(g, pattern, mask) {
  const layer = document.createElement('canvas'); layer.width = g.canvas.width; layer.height = g.canvas.height;
  const lg = layer.getContext('2d');
  lg.fillStyle = pattern; lg.fillRect(0, 0, layer.width, layer.height);
  lg.globalCompositeOperation = 'destination-in';
  lg.imageSmoothingEnabled = true;
  lg.drawImage(mask, 0, 0, layer.width, layer.height);
  g.drawImage(layer, 0, 0);
}
function groundImage(ctx, sim) {
  const pats = Object.fromEntries(['forest', 'grass', 'dirt', 'meadow', 'ochre', 'sand', 'asphalt'].map(k => [k, patternOf(ctx, k)]));
  if (Object.values(pats).some(p => !p)) return null;
  const { width, height } = sim.s;
  const key = sim.look + ':' + width + 'x' + height;
  if (groundCache && groundCache.key === key && groundCache.sim === sim) return groundCache;
  const near = autoDirt(sim), lump = lumpNoise(sim);
  const kindAt = (x, y) => {
    const k = x + ',' + y;
    return sim.s.painted[k] || (near.has(k) ? 'dirt' : sim.s.ground[k] || 'forest');
  };
  const make = () => {
    const c = document.createElement('canvas');
    c.width = (width + 2 * GROUND_PAD) * TW; c.height = (height + 2 * GROUND_PAD) * TH;
    return c;
  };
  const img = make(), g = img.getContext('2d');
  g.fillStyle = pats.forest; g.fillRect(0, 0, img.width, img.height);
  GROUND_LAYERS.forEach(([name, blur, cut], li) => {
    const higher = GROUND_LAYERS.slice(li).map(l => l[0]); // la terre compte aussi dans le masque de l'herbe : pas de trou entre les deux
    const mask = softMask(sim, (x, y) => higher.includes(kindAt(x, y)), blur * 1.4, cut, lump, 1);
    if (mask) paintMasked(g, pats[name], mask);
  });
  // les chemins : meme rondeur que l'eau, dans une image a part (ils passent par-dessus l'asphalte)
  const paths = make();
  // (sa remarque : « un fil sombre ») un sentier de terre tassee plus pale que le sol, aux bords fondus,
  // avec une bande d'herbe usee/poussiere autour et quelques cailloux
  const onPath = (x, y) => sim.hasPath(x, y);
  const halo = softMask(sim, onPath, 6, 0.2, lump, 1), pmask = halo && softMask(sim, onPath, 4, 0.36, lump, 0.5);
  if (pmask) {
    const pg = paths.getContext('2d');
    paintMasked(pg, 'rgba(190, 160, 110, 0.22)', halo); // la poussiere et l'herbe pietinee
    paintMasked(pg, pats.dirt, pmask);
    paintMasked(pg, 'rgba(238, 218, 182, 0.38)', pmask); // tassee : plus pale que la terre
    for (const k of Object.keys(sim.s.paths)) { // quelques cailloux
      const [x, y] = k.split(',').map(Number), n = hash(x * 19 + 3, y * 23 + 5);
      if (n > 0.3) continue;
      const px = (x + GROUND_PAD + 0.2 + 0.6 * hash(x + 1, y + 9)) * TW, py = (y + GROUND_PAD + 0.3 + 0.5 * hash(y + 4, x + 2)) * TH;
      pg.fillStyle = 'rgba(40, 30, 20, 0.25)'; pg.beginPath(); pg.ellipse(px + 1, py + 2, 4, 2.2, 0, 0, Math.PI * 2); pg.fill();
      pg.fillStyle = n < 0.15 ? '#9a9286' : '#b5ab98'; pg.beginPath(); pg.ellipse(px, py, 3.5, 2.2, 0, 0, Math.PI * 2); pg.fill();
    }
  }
  groundCache = { key, sim, img, paths, hasPaths: !!pmask };
  return groundCache;
}

export function buildingBox(sim, b) {
  const d = sim.def(b);
  const [w, h] = sim.sizeOf(b);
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
// (sa remarque) flous plus larges : les berges suivent une courbe au lieu des marches des cases
const SHORE_LAYERS = { bank: [18, 0.04], sand: [14, 0.1], wet: [11, 0.27], water: [9, 0.42], deep: [12, 0.7], foam: [8, 0.38, 0.5] };
let shore = null; // { key, masks: { bank, sand, water }, layer }

function shoreMasks(sim) {
  const { width, height } = sim.s;
  // (sa remarque) la berge sombre ne passe pas sur le sable peint : il se fond avec le sable de la rive
  const sandTiles = [];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) if (sim.groundAt(x, y) === 'sand') sandTiles.push(x + y * width);
  const key = sim.s.terrain.join('') + '|' + sandTiles.join(',');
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
  // (sa remarque : berges en escalier) d'abord on arrondit la forme de l'eau elle-meme : floue puis coupee a mi-hauteur,
  // une diagonale de cases devient une ligne lisse ; toutes les couches partent de cette forme
  {
    const sm = document.createElement('canvas'); sm.width = W; sm.height = H;
    const smg = sm.getContext('2d', { willReadFrequently: true });
    smg.filter = 'blur(5px)'; smg.drawImage(tiles, 0, 0); smg.filter = 'none';
    const d = smg.getImageData(0, 0, W, H), q = d.data;
    for (let i = 0; i < q.length; i += 4) { const a = Math.max(0, Math.min(1, (q[i + 3] / 255 - 0.5) / 0.1 + 0.5)); q[i] = q[i + 1] = q[i + 2] = 255; q[i + 3] = Math.round(a * 255); }
    t.clearRect(0, 0, W, H); smg.putImageData(d, 0, 0); t.drawImage(sm, 0, 0);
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
  bg.imageSmoothingEnabled = true; bg.filter = 'blur(7px)'; bg.drawImage(coarse, 0, 0, W, H); // assez flou pour ne pas faire de marches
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
      a *= Math.min(1, v * 40); // loin de l'eau, rien : le bruit faisait des taches de sable floues en pleine foret (vu par elle)
      p[i] = p[i + 1] = p[i + 2] = 255; p[i + 3] = Math.round(a * 255);
    }
    if (name === 'bank' && sandTiles.length) { // on retire la berge la ou le sol est du sable (bord doux)
      const st = document.createElement('canvas'); st.width = W; st.height = H;
      const sg2 = st.getContext('2d', { willReadFrequently: true });
      sg2.filter = 'blur(6px)'; sg2.fillStyle = '#fff';
      for (const i of sandTiles) sg2.fillRect((i % width + SHORE_PAD) * tw, (Math.floor(i / width) + SHORE_PAD) * th, tw, th);
      const sp = sg2.getImageData(0, 0, W, H).data;
      for (let i = 0; i < p.length; i += 4) p[i + 3] = Math.round(p[i + 3] * (1 - Math.min(1, sp[i + 3] / 255 * 1.6)));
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
function shoreLayer(ctx, sh, mask, paint, r = null) {
  const L = sh.layer, g = L.getContext('2d');
  // r : le morceau a refaire (coordonnees de la couche) ; sans r, toute la couche
  const { x, y, w, h } = r || { x: 0, y: 0, w: L.width, h: L.height };
  g.save();
  g.beginPath(); g.rect(x, y, w, h); g.clip();
  g.globalCompositeOperation = 'source-over';
  g.clearRect(x, y, w, h);
  g.save(); g.translate(SHORE_PAD * TW, SHORE_PAD * TH); paint(g); g.restore();
  g.globalCompositeOperation = 'destination-in';
  g.imageSmoothingEnabled = true;
  const k = mask.width / L.width;
  g.drawImage(mask, x * k, y * k, w * k, h * k, x, y, w, h);
  g.restore();
  ctx.drawImage(L, x, y, w, h, x - SHORE_PAD * TW, y - SHORE_PAD * TH, w, h);
}

// le morceau visible d'une image de la taille de la carte (avec sa marge), en coordonnees de l'image
function visibleRect(img, view, padX, padY) {
  const x = Math.max(0, Math.floor(view.camX + padX)), y = Math.max(0, Math.floor(view.camY + padY));
  const w = Math.min(img.width - x, Math.ceil(view.cssW / view.zoom) + 2), h = Math.min(img.height - y, Math.ceil(view.cssH / view.zoom) + 2);
  return w > 0 && h > 0 ? { x, y, w, h } : null;
}
function blitVisible(ctx, img, view, padX, padY) {
  const r = visibleRect(img, view, padX, padY);
  if (r) ctx.drawImage(img, r.x, r.y, r.w, r.h, r.x - padX, r.y - padY, r.w, r.h);
}

function drawShore(ctx, sim, waterAll, time, view, ground) {
  // (sa demande, 2026-12-19) l'eau est fixe : animee 10 fois par seconde, elle paraissait saccadee.
  // L'image n'est refaite que toutes les 2 s, pour suivre la pollution.
  const clock = time; time = 0;
  const sh = shoreMasks(sim), { width, height } = sim.s;
  const all = g => g.fillRect(-SHORE_PAD * TW, -SHORE_PAD * TH, (width + 2 * SHORE_PAD) * TW, (height + 2 * SHORE_PAD) * TH);
  if (!sh.still && patternOf(ctx, 'sand')) { // la berge et le sable ne bougent pas : peints une fois, sa texture chargee
    sh.still = document.createElement('canvas');
    sh.still.width = sh.layer.width; sh.still.height = sh.layer.height;
    const s = sh.still.getContext('2d');
    s.translate(SHORE_PAD * TW, SHORE_PAD * TH);
    drawStill(s, sh, all, width, height);
  }
  const P = [SHORE_PAD * TW, SHORE_PAD * TH], vr = visibleRect(sh.layer, view, ...P);
  if (!vr) return;
  if (!sh.over && patternOf(ctx, 'deep')) { // par-dessus l'eau, fixe : l'eau profonde peinte au milieu et l'ecume des rives
    sh.over = document.createElement('canvas');
    sh.over.width = sh.layer.width; sh.over.height = sh.layer.height;
    const o = sh.over.getContext('2d');
    o.translate(SHORE_PAD * TW, SHORE_PAD * TH);
    shoreLayer(o, sh, sh.masks.deep, g => { // sa texture d'eau profonde, a moitie transparente : le courant passe dessous
      g.globalAlpha = 0.6; g.fillStyle = patternOf(o, 'deep'); all(g);
      g.globalAlpha = 1; g.fillStyle = 'rgba(4, 28, 42, 0.15)'; all(g);
    });
    shoreLayer(o, sh, sh.masks.foam, g => { g.fillStyle = 'rgba(232, 244, 238, 0.6)'; all(g); });
  }
  // (optimisation) sol + chemins + berge + eau + ecume assembles dans UNE image, refaite 10 fois par seconde seulement
  // (le courant est lent) ou des que la vue sort du morceau deja pret ; a chaque image on ne pose que celle-la.
  if (!sh.comp) { sh.comp = document.createElement('canvas'); sh.comp.width = sh.layer.width; sh.comp.height = sh.layer.height; sh.compRect = null; }
  const cr = sh.compRect, inside = cr && vr.x >= cr.x && vr.y >= cr.y && vr.x + vr.w <= cr.x + cr.w && vr.y + vr.h <= cr.y + cr.h;
  sh.compAge = (sh.compAge || 0) + 1; // et jamais plus d'une image sur trois : sur un PC lent, l'eau ne doit pas tout ralentir
  if (!inside || clock - sh.compTime > 2000 || sh.compParts !== (sh.still ? 1 : 0) + (sh.over ? 2 : 0) || sh.compGround !== ground.img) {
    const M = 96; // une marge : on peut se promener un peu sans tout refaire
    const r = { x: Math.max(0, vr.x - M), y: Math.max(0, vr.y - M) };
    r.w = Math.min(sh.comp.width, vr.x + vr.w + M) - r.x; r.h = Math.min(sh.comp.height, vr.y + vr.h + M) - r.y;
    const c = sh.comp.getContext('2d');
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(r.x, r.y, r.w, r.h);
    c.drawImage(ground.img, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h); // meme taille et meme marge que la berge
    c.save(); c.beginPath(); c.rect(r.x, r.y, r.w, r.h); c.clip(); c.translate(P[0], P[1]); drawAsphalt(c, sim); c.restore();
    if (ground.hasPaths) c.drawImage(ground.paths, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    c.save();
    c.beginPath(); c.rect(Math.max(r.x, P[0]), Math.max(r.y, P[1]), Math.min(r.x + r.w, P[0] + width * TW) - Math.max(r.x, P[0]), Math.min(r.y + r.h, P[1] + height * TH) - Math.max(r.y, P[1])); c.clip(); // la berge ne deborde pas de la carte
    if (sh.still) c.drawImage(sh.still, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
    c.translate(P[0], P[1]);
    drawWater(c, sh, all, sim, waterAll, time, width, height, r);
    c.setTransform(1, 0, 0, 1, 0, 0);
    if (sh.over) {
      c.globalAlpha = 0.85 + 0.15 * Math.sin(time / 700); // l'ecume respire un peu
      c.drawImage(sh.over, r.x, r.y, r.w, r.h, r.x, r.y, r.w, r.h);
      c.globalAlpha = 1;
    }
    c.restore();
    sh.compGround = ground.img;
    sh.compRect = r; sh.compTime = clock; sh.compAge = 0; sh.compParts = (sh.still ? 1 : 0) + (sh.over ? 2 : 0);
  }
  blitVisible(ctx, sh.comp, view, ...P);
  ctx.save();
  ctx.beginPath(); ctx.rect(0, 0, width * TW, height * TH); ctx.clip(); // rien ne deborde de la carte
  drawGlints(ctx, sim, clock, width, height, view); // les reflets, eux, bougent a chaque image : legers et fluides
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
function drawGlints(ctx, sim, time, width, height, view) {
  ctx.fillStyle = 'rgba(235, 250, 245, 0.7)';
  // (optimisation) seulement les cases a l'ecran
  const gx0 = Math.max(0, Math.floor(view.camX / TW)), gx1 = Math.min(width - 1, Math.ceil((view.camX + view.cssW / view.zoom) / TW));
  const gy0 = Math.max(0, Math.floor(view.camY / TH)), gy1 = Math.min(height - 1, Math.ceil((view.camY + view.cssH / view.zoom) / TH));
  // (optimisation) 4 forces de brillance, un seul trace par force (changer la transparence a chaque reflet coute cher)
  const lots = [[], [], [], []];
  for (let y = gy0; y <= gy1; y++) for (let x = gx0; x <= gx1; x++) {
    if (sim.terrain(x, y) !== '~') continue;
    for (let i = 0; i < 2; i++) {
      const n = hash(x * 5 + i, y * 3 - i);
      const life = (time / (2600 + n * 1800) + n) % 1; // chaque reflet nait, brille, puis s'efface
      const a = Math.sin(life * Math.PI);
      if (a < 0.35) continue;
      lots[Math.min(3, Math.floor((a - 0.35) / 0.65 * 4))].push(x * TW + 10 + n * (TW - 20), y * TH + 6 + ((n * 7 + life * 0.6) % 1) * (TH - 12), 5 + n * 5);
    }
  }
  lots.forEach((lot, k) => {
    if (!lot.length) return;
    ctx.globalAlpha = (k + 0.5) / 4 * 0.65 * 0.9;
    ctx.beginPath();
    for (let i = 0; i < lot.length; i += 3) ctx.rect(lot[i], lot[i + 1], lot[i + 2], 1.5);
    ctx.fill();
  });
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
    const img = fadedRock(r.kind);
    if (!img) continue;
    const w = ROCKS[r.kind][0], h = w * img.height / img.width;
    ctx.globalAlpha = 0.85; // (sa demande) les roches se fondent mieux dans la berge
    ctx.drawImage(img, r.px - w / 2, r.py - h, w, h);
    ctx.globalAlpha = 1;
  }
}
// une copie grisee de chaque roche, faite une seule fois (un filtre a chaque image serait lent)
const fadedRocks = {};
function fadedRock(kind) {
  if (fadedRocks[kind]) return fadedRocks[kind];
  const img = spriteOf(`art/shore/rock${kind}.webp`);
  if (!img) return null;
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  g.filter = 'saturate(0.45) sepia(0.2) brightness(0.95)';
  g.drawImage(img, 0, 0);
  return (fadedRocks[kind] = c);
}

function drawWater(ctx, sh, all, sim, waterAll, time, width, height, vr) {
  // l'eau qui coule, et qui vire au vert jaunatre quand elle est polluee
  shoreLayer(ctx, sh, sh.masks.water, g => {
    waterAll.setTransform(new DOMMatrix().translate(0, (time / 40) % 256).scale(0.5)); // le courant descend
    g.fillStyle = waterAll; all(g);
    // la pollution se fond dans l'eau, sans cases visibles ; (optimisation) seulement les cases du morceau refait
    const cx0 = Math.max(0, Math.floor(vr.x / TW) - SHORE_PAD - 1), cx1 = Math.min(width - 1, Math.ceil((vr.x + vr.w) / TW) - SHORE_PAD + 1);
    const cy0 = Math.max(0, Math.floor(vr.y / TH) - SHORE_PAD - 1), cy1 = Math.min(height - 1, Math.ceil((vr.y + vr.h) / TH) - SHORE_PAD + 1);
    let blurred = false;
    for (let y = cy0; y <= cy1; y++) for (let x = cx0; x <= cx1; x++) {
      const dirt = sim.terrain(x, y) === '~' ? Math.min(1, sim.pollutionAt(x, y) / 40) : 0;
      if (dirt <= 0.02) continue;
      if (!blurred) { g.filter = 'blur(12px)'; blurred = true; }
      g.fillStyle = `rgba(150, 160, 40, ${0.6 * dirt})`; g.fillRect(x * TW - 4, y * TH - 4, TW + 8, TH + 8);
    }
    if (blurred) g.filter = 'none';
  }, vr);
}

// des bouts de vieille route humaine sous la mousse, et sous les cendres du feu (sous l'eau et le sable)
function drawAsphalt(ctx, sim) {
  const asphalt = patternOf(ctx, 'asphalt');
  if (!asphalt) return;
  ctx.fillStyle = asphalt;
  const blob = (cx, cy, rx, ry) => { ctx.beginPath(); ctx.ellipse(cx * TW, cy * TH, rx * TW, ry * TH, 0, 0, Math.PI * 2); ctx.fill(); };
  ctx.globalAlpha = 0.75;
  for (const [cx, cy, rx, ry] of sceneryOf(sim).asphalt) blob(cx, cy, rx, ry);
  for (const r of sim.s.ruins) blob(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.75, r.h * 0.75);
  ctx.globalAlpha = 1;
}

const VOID_COLOR = '#0b1013';
let voidCache = null;
function drawVoid(ctx, sim) {
  const { width, height } = sim.s;
  const key = sim.s.terrain.join('');
  if (!key.includes('V')) return;
  if (width >= 40) return; // avec le cadre peint, les bords sont caches par les paysages : pas de vide sombre
  if (!voidCache || voidCache.key !== key) {
    const k = 4, pad = 5; // petite image : les cases, puis floutees et coupees a mi-hauteur = un contour rond et lisse
    const tiles = document.createElement('canvas');
    tiles.width = Math.ceil((width + 2 * pad) * TW / k); tiles.height = Math.ceil((height + 2 * pad) * TH / k);
    const tg = tiles.getContext('2d');
    tg.fillStyle = '#fff';
    // le dehors de la carte compte comme du vide : les coins coupes se fondent dans le bord, en une seule courbe
    tg.fillRect(0, 0, tiles.width, tiles.height);
    tg.clearRect(pad * TW / k, pad * TH / k, width * TW / k, height * TH / k);
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      if (sim.terrain(x, y) !== 'V') continue;
      // au bord de la carte, le vide continue dehors (pas de liseré)
      const ex0 = x === 0 ? -pad : x, ex1 = x === width - 1 ? width + pad : x + 1;
      const ey0 = y === 0 ? -pad : y, ey1 = y === height - 1 ? height + pad : y + 1;
      tg.fillRect((ex0 + pad) * TW / k, (ey0 + pad) * TH / k, (ex1 - ex0) * TW / k, (ey1 - ey0) * TH / k);
    }
    const c = document.createElement('canvas'); c.width = tiles.width; c.height = tiles.height;
    const g = c.getContext('2d', { willReadFrequently: true });
    g.filter = 'blur(8px)'; g.drawImage(tiles, 0, 0); g.filter = 'none';
    const img = g.getImageData(0, 0, c.width, c.height), p = img.data;
    const [vr, vg, vb] = [0x0b, 0x10, 0x13];
    for (let i = 0; i < p.length; i += 4) {
      const a = Math.max(0, Math.min(1, (p[i + 3] / 255 - 0.45) / 0.2 + 0.5));
      p[i] = vr; p[i + 1] = vg; p[i + 2] = vb; p[i + 3] = Math.round(a * 255);
    }
    g.putImageData(img, 0, 0);
    voidCache = { key, c, pad };
  }
  const { c, pad } = voidCache;
  ctx.drawImage(c, -pad * TW, -pad * TH, (width + 2 * pad) * TW, (height + 2 * pad) * TH);
}

// (son art, suite 12) le paysage autour de la carte, a l'echelle du jeu (1 px d'image = 1 px du monde) :
// le ciel selon l'heure et les collines au nord, le mur de foret sur les cotes, le lac au sud, les coins.
const F2 = 'art/frame2/', STRIP = 2172, BAND = 724;
// (sa demande) la camera reste dans l'univers : rien au-dela du mur de foret, du ciel et du lac
export function cameraBounds(sim) {
  if (sim.s.width < 40) return null;
  const f = frameBox(sim);
  return { x0: f.inSide - BAND * 0.82, x1: f.MW - f.inSide + BAND * 0.82, y0: f.northY - 350, y1: f.southY + BAND * 0.85 };
}
function frameBox(sim) {
  const MW = sim.s.width * TW, MH = sim.s.height * TH;
  const inN = 90, inS = 200, inSide = 330; // cotes : le fondu de la foret (55-92 % de la bande) tombe tout entier sur la carte // le lac : sa berge (y 135-230 de l'image) cache le bas de la carte // ce qui mord sur la carte (bords irreguliers transparents)
  const northY = inN - BAND, southY = MH - inS;
  return { MW, MH, inSide, northY, southY, left: inSide - BAND, right: MW - inSide + BAND };
}
const seen = (view, x, y, w, h) => x < view.camX + view.cssW / view.zoom && x + w > view.camX && y < view.camY + view.cssH / view.zoom && y + h > view.camY;
// une bande qui se repete a l'horizontale, seulement les morceaux visibles
function tileRow(ctx, view, img, x0, x1, y, w, h) {
  if (!img) return;
  const vx0 = Math.max(x0, view.camX), vx1 = Math.min(x1, view.camX + view.cssW / view.zoom);
  if (vx1 <= vx0 || !seen(view, vx0, y, vx1 - vx0, h)) return;
  for (let x = x0 + Math.floor((vx0 - x0) / w) * w; x < vx1; x += w) {
    const cw = Math.min(w, x1 - x); // le dernier morceau est coupe net au bout
    ctx.drawImage(img, 0, 0, img.width * cw / w, img.height, x, y, cw, h);
  }
}
// le ciel : jour, puis crepuscule (16 h - 18 h), puis nuit (18 h 30 - 19 h 30) ; nuit au bilan
function skyMix(sim) {
  if (sim.s.report || sim.s.over) return [0, 0, 1];
  const c = sim.clock(), h = c.hour + c.minute / 60, k = (a, b) => Math.max(0, Math.min(1, (h - a) / (b - a)));
  const dusk = k(16, 18), night = k(18.5, 19.5);
  return [1 - dusk, dusk * (1 - night), night];
}
function drawFrameBack(ctx, sim, view) { // derriere tout : le ciel, haut de 1,5 bande, pose derriere les collines
  const f = frameBox(sim), skyH = BAND * 1.5, skyY = f.northY + BAND * 0.42 - skyH;
  if (!seen(view, view.camX, skyY - 4000, 1, f.northY + BAND - skyY + 4000)) return;
  const x0 = Math.min(f.left, view.camX) - STRIP * 1.5, x1 = Math.max(f.right, view.camX + view.cssW / view.zoom) + STRIP * 1.5;
  const mix = skyMix(sim);
  ['sky_day', 'sky_dusk', 'sky_night'].forEach((n, i) => {
    if (mix[i] <= 0.001) return;
    const img = spriteOf(F2 + n + '.jpg');
    if (!img) return;
    ctx.globalAlpha = i === 0 ? 1 : mix[i] / Math.max(0.001, mix.slice(0, i + 1).reduce((a, b) => a + b, 0)); // fondu par-dessus
    // au-dessus du ciel peint : la couleur de son bord du haut, si la camera monte plus haut
    ctx.drawImage(img, 0, 0, img.width, 2, x0, skyY - 4000, x1 - x0, 4000);
    tileRow(ctx, view, img, x0, x1, skyY, STRIP * 1.5, skyH);
  });
  // (son art 14) la nuit, a partir de l'acte 2 : l'etoile qui grossit (la meteorite qui approche), une seule fois
  const act = sim.s.story.act3 != null ? 3 : sim.s.story.mill_dream != null ? 2 : 0;
  const star = act && mix[2] > 0.01 && spriteOf(F2 + 'star_act' + act + '.webp');
  if (star) {
    const k = STRIP * 1.5 / 2172, size = star.width * k * 1.4;
    const sx = f.left + (f.right - f.left) * 0.62, sy = skyY + skyH * 0.62;
    ctx.globalAlpha = mix[2];
    ctx.drawImage(star, sx - size / 2, sy - size / 2, size, size);
  }
  ctx.globalAlpha = 1;
}
// les bras de riviere qui sortent par le bas de la carte : [debut, fin[ en cases
function riverExits(sim) {
  const out = [], y = sim.s.height - 1; let run = null;
  for (let x = 0; x <= sim.s.width; x++) {
    const wet = x < sim.s.width && sim.terrain(x, y) === '~';
    if (wet && run === null) run = x;
    if (!wet && run !== null) { out.push([run, x]); run = null; }
  }
  return out;
}
function longestShore(sim) { // le plus long bout de rive sans eau ni vide : la place du ponton
  const y = sim.s.height - 1; let best = null, land = null;
  for (let x = 0; x <= sim.s.width; x++) {
    const dry = x < sim.s.width && !'~V'.includes(sim.terrain(x, y));
    if (dry && land === null) land = x;
    if (!dry && land !== null) { if (!best || x - land > best[1] - best[0]) best = [land, x]; land = null; }
  }
  return best;
}
// la bande du lac, posee une fois dans une image : a chaque sortie de riviere, l'eau du lac remonte dans la berge
let lakeCache = null;
function lakeStrip(sim, f, img) {
  if (!img) return null;
  const exits = riverExits(sim), key = `${f.left},${f.right},${JSON.stringify(exits)}`;
  if (lakeCache && lakeCache.key === key) return lakeCache.c;
  const W = Math.ceil(f.right - f.left), c = document.createElement('canvas');
  c.width = W; c.height = BAND;
  const g = c.getContext('2d');
  for (let x = 0; x < W; x += STRIP) g.drawImage(img, x, 0, STRIP, BAND);
  for (const [a, b] of exits) {
    const cx = (a + b) / 2 * TW - f.left, w = (b - a + 2) * TW, x0 = Math.round(cx - w / 2);
    const t = document.createElement('canvas'); t.width = w; t.height = 140;
    const tg = t.getContext('2d');
    tg.drawImage(c, x0, 290, w, 140, 0, 0, w, 140); // de l'eau du lac, prise plus bas au meme endroit
    tg.globalCompositeOperation = 'destination-in';
    const v = tg.createLinearGradient(0, 0, 0, 140); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(0.55, 'rgba(0,0,0,1)');
    tg.fillStyle = v; tg.fillRect(0, 0, w, 140);
    const h = tg.createLinearGradient(0, 0, w, 0);
    h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.25, 'rgba(0,0,0,1)'); h.addColorStop(0.75, 'rgba(0,0,0,1)'); h.addColorStop(1, 'rgba(0,0,0,0)');
    tg.fillStyle = h; tg.fillRect(0, 0, w, 140);
    g.drawImage(t, x0, 110);
  }
  lakeCache = { key, c };
  return c;
}
function drawFrameFront(ctx, sim, view) { // par-dessus les bords de la carte
  const f = frameBox(sim), sp = n => spriteOf(F2 + n + '.webp');
  // les collines du nord, d'un coin a l'autre (les coins les recouvrent)
  tileRow(ctx, view, sp('frame_north'), f.left - BAND * 1.4, f.right + BAND * 1.4, f.northY, STRIP, BAND);
  // le lac au sud (berge ouverte la ou la riviere sort), l'embouchure, et un vieux ponton
  const lake = lakeStrip(sim, f, sp('frame_south'));
  if (lake && seen(view, f.left, f.southY, f.right - f.left, BAND)) ctx.drawImage(lake, f.left, f.southY);
  const mouth = sp('river_mouth'), dock = sp('dock');
  for (const [a, b] of riverExits(sim)) {
    const w = Math.max(3, b - a) * TW * 1.5, h = w * 320 / 480, cx = (a + b) / 2 * TW;
    if (mouth && seen(view, cx - w / 2, f.MH - h * 0.45, w, h)) ctx.drawImage(mouth, cx - w / 2, f.MH - h * 0.45, w, h);
  }
  const land = longestShore(sim);
  if (dock && land) {
    const w = 128 * 0.9, h = 192 * 0.9, cx = (land[0] + land[1]) / 2 * TW;
    if (seen(view, cx - w / 2, f.MH - 40, w, h)) ctx.drawImage(dock, cx - w / 2, f.MH - 40, w, h);
  }
  // le mur de foret : a l'ouest les deux bandes en alternance, a l'est les memes en miroir
  const y0 = f.northY + BAND * 0.6, y1 = f.southY + BAND * 0.4; // les coins, fondus, recouvrent les bouts
  for (const east of [false, true]) {
    const x = east ? f.MW - f.inSide + BAND : f.inSide - BAND; // bord exterieur
    if (!seen(view, Math.min(x, x + (east ? -BAND : BAND)), y0, BAND, y1 - y0)) continue;
    ctx.save();
    if (east) { ctx.translate(f.MW, 0); ctx.scale(-1, 1); } // miroir autour du milieu de la carte
    // deux rangees : une plus loin (si la camera s'eloigne), puis celle qui touche la carte
    for (const [dx, k] of [[-BAND * 1.4, 0], [-BAND * 0.7, 1], [0, 0]])
      for (let y = y0, i = k; y < y1; y += STRIP, i++) {
        const img = sp(i % 2 ? 'frame_west_2' : 'frame_west_1'), ch = Math.min(STRIP, y1 - y);
        if (img) ctx.drawImage(img, 0, 0, img.width, img.height * ch / STRIP, f.inSide - BAND + dx, y, BAND, ch);
      }
    // les coins
    const nw = sp('corner_north_west'), sw = sp('corner_south_west');
    if (nw) ctx.drawImage(nw, f.inSide - BAND, f.northY, BAND, BAND);
    if (sw) ctx.drawImage(sw, f.inSide - BAND, f.southY, BAND, BAND);
    ctx.restore();
  }
}

let bubbleView = null; // pour garder les bulles hors des panneaux
export function drawWorld(ctx, sim, view, ui, time) {
  bubbleView = view;
  smallView = view.zoom * (view.dpr || 1) <= 0.85; // une bordure fait 432 px a l'echelle 1, sa copie reduite 450 px
  const { width, height } = sim.s;
  ctx.fillStyle = '#0b1013';
  ctx.fillRect(view.camX, view.camY, view.cssW / view.zoom, view.cssH / view.zoom);

  // ---- le sol ----
  const x0 = Math.max(0, Math.floor(view.camX / TW) - 1), y0 = Math.max(0, Math.floor(view.camY / TH) - 1);
  const x1 = Math.min(width - 1, Math.ceil((view.camX + view.cssW / view.zoom) / TW) + 1);
  const y1 = Math.min(height - 1, Math.ceil((view.camY + view.cssH / view.zoom) / TH) + 3);
  // hors de la vallee : du sous-bois dans l'ombre, sous le cadre
  const forestAll = patternOf(ctx, 'forest');
  const outside = view.camX < 0 || view.camY < 0 || view.camX + view.cssW / view.zoom > width * TW || view.camY + view.cssH / view.zoom > height * TH;
  if (forestAll && outside && (sceneryOf(sim).autoBorder || width >= 40)) { // sans cadre automatique : le dehors reste sombre
    ctx.fillStyle = forestAll;
    ctx.fillRect(view.camX, view.camY, view.cssW / view.zoom, view.cssH / view.zoom);
    ctx.fillStyle = 'rgba(8, 12, 10, 0.45)';
    ctx.fillRect(view.camX, view.camY, view.cssW / view.zoom, view.cssH / view.zoom);
  }
  if (sim.s.width >= 40) drawFrameBack(ctx, sim, view); // pas autour de la petite carte des essais
  // le sol et l'eau peints : poses d'un seul coup, sinon de fines lignes apparaissent entre les cases
  const groundAll = groundImage(ctx, sim), waterAll = patternOf(ctx, 'water');
  const meadowAll = groundAll; // le sol peint est pret (sinon : les cases de couleur)
  if (groundAll && waterAll) {
    // seulement le morceau visible de la grande image (la poser en entier a chaque image est lent)
    drawShore(ctx, sim, waterAll, time, view, groundAll); // le sol, les chemins et la riviere : une seule image a poser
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
  if (!groundAll) for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) if (sim.hasPath(x, y)) drawPathTile(ctx, sim, x, y, hash(x, y));

  // la saison teinte le sol : herbe seche l'ete, rousse l'automne, neige l'hiver
  const season = sim.season().index;
  const TINT = [null, 'rgba(210, 190, 80, 0.10)', 'rgba(200, 110, 40, 0.16)', 'rgba(235, 240, 245, 0.55)'];
  if (TINT[season]) {
    ctx.fillStyle = TINT[season];
    ctx.fillRect(x0 * TW, y0 * TH, (x1 - x0 + 1) * TW, (y1 - y0 + 1) * TH);
  }

  // le vide (pinceau Void de l'editeur) : des cases retirees de la carte, aux bords adoucis
  drawVoid(ctx, sim);

  // les ruines du feu : de la cendre et des poutres noircies
  const ruinImg = spriteOf(RUIN.sprite);
  for (const r of sim.s.ruins) {
    const px = r.x * TW, py = r.y * TH, W = r.w * TW, D = r.h * TH;
    if (ruinImg) { // la hutte brulee peinte, posee comme la hutte ; la fumee monte encore
      const sw = RUIN.width * TW * ART, sh = sw * ruinImg.height / ruinImg.width;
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

  // ---- les objets, du fond vers l'avant ----
  const items = [];
  for (const b of sim.s.buildings) items.push({ base: buildingBox(sim, b).base, b });
  for (const k of Object.keys(sim.s.trees)) {
    const [x, y] = k.split(',').map(Number);
    if (x < x0 || x > x1 || y < y0 || y > y1) continue;
    items.push({ base: (y + 1) * TH - 2, tree: [x, y], up: sim.treeStanding(k), edge: !((x + ',' + (y + 1)) in sim.s.trees), around: [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dy]) => ((x + dx) + ',' + (y + dy)) in sim.s.trees).length });
  }
  for (const o of sim.s.obstacles || []) {
    if (o[1] + o[3] < x0 - 2 || o[1] > x1 + 2 || o[2] < y0 || o[2] > y1 + 2) continue;
    items.push({ base: (o[2] + 1) * TH - 3, obstacle: o });
  }
  const vx0 = view.camX - BORDER.width * TW, vx1 = view.camX + view.cssW / view.zoom + BORDER.width * TW;
  const vy0 = view.camY, vy1 = view.camY + view.cssH / view.zoom + 5 * TH;
  // le cadre automatique autour de la vallee (on peut l'enlever dans l'editeur), puis les morceaux poses a la main
  const sc = sceneryOf(sim);
  const pieces = (sc.autoBorder ? borderPieces(sim) : []).concat(sc.borders.map(([kind, cx, by]) => ({ kind, cx, base: by * TH })));
  for (const p of pieces) if (p.cx * TW > vx0 && p.cx * TW < vx1 && p.base > vy0 && p.base < vy1) items.push({ base: p.base, border: p });
  for (const [kind, x, y] of sceneryOf(sim).decor.concat(sim.s.decor || [])) { // (sa demande) + le decor pose en jeu
    if (x < x0 - 2 || x > x1 + 2 || y < y0 || y > y1 + 2) continue;
    const flat = RIVER[kind] && RIVER[kind][1]; // les bancs de gravier et les rapides sont a plat : derriere tout le reste
    items.push({ base: flat ? y * TH - 30 : (y + 1) * TH - 2, decor: kind, at: [x, y] });
  }
  for (const r of sim.s.residents) {
    if (r.held) continue;
    const p = ui.positions.get(r.id) || r;
    items.push({ base: (p.y + 0.5) * TH + 0.1, r, p });
  }
  items.sort((a, b) => a.base - b.base);
  const residentPts = sim.s.residents.map(r => ({ r, ...residentPoint(r, ui.positions.get(r.id)) }));
  // (sa demande) rien ne depasse des cotes ni du bas de la carte (le haut reste ouvert : les cimes et le cadre du fond y montent)
  ctx.save();
  if (!sc.autoBorder) { ctx.beginPath(); ctx.rect(0, -50 * TH, sim.s.width * TW, (sim.s.height + 50) * TH); ctx.clip(); } // le cadre auto, lui, est dehors expres
  for (const it of items) {
    if (it.border) drawBorderPiece(ctx, it.border);
    else if (it.obstacle) drawObstacle(ctx, it.obstacle);
    else if (it.decor && (RIVER[it.decor] || SMALL[it.decor])) drawRiverPiece(ctx, it.decor, ...it.at);
    else if (it.decor) {
      const hidden = residentPts.some(p => Math.abs(p.x - (it.at[0] + 0.5) * TW) < 40 && p.y < it.base && p.y > it.base - 90);
      ctx.globalAlpha = hidden ? 0.5 : 1;
      // (sa demande) les arbres de decor varient aussi : taille et teinte tirees de leur place (le miroir est deja la)
      const [dx, dy] = it.at, tn = DECOR_TONES[Math.floor(hash(dx * 9 + 4, dy * 7 + 1) * DECOR_TONES.length)];
      drawSpriteTree(ctx, it.decor, dx, dy, season, (0.85 + 0.3 * hash(dy * 3 + 8, dx * 11 + 2)) * ART, tn);
      ctx.globalAlpha = 1;
    } else if (it.tree) {
      const hidden = it.up && residentPts.some(p => Math.abs(p.x - (it.tree[0] + 0.5) * TW) < 22 && p.y < it.base && p.y > it.base - 60);
      ctx.globalAlpha = hidden ? 0.45 : 1;
      drawTree(ctx, it.tree[0], it.tree[1], it.up, season, it.edge, it.around);
      ctx.globalAlpha = 1;
    } else if (it.b) {
      const box = buildingBox(sim, it.b);
      // transparence quand un resident marche derriere
      const hidden = box.H > 10 && residentPts.some(p => !RESTING.has(p.r.status) && hides(it.b, box, p));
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
  ctx.restore();
  // (sa demande : indice plus clair) les traces passent devant le decor, sinon un buisson les cache
  for (const tr of sim.s.traces || []) drawTrace(ctx, tr, time);
  if (sim.s.width >= 40) drawFrameFront(ctx, sim, view);

  // ---- bulles : pourquoi ca bloque ----
  for (const b of sim.s.buildings) {
    if (ui.moving === b.id) continue;
    const key = b.alert ? b.alert.key : b.status;
    if (!b.alert && !PROBLEM.has(key)) continue;
    const box = buildingBox(sim, b);
    bubble(ctx, box.x + box.w / 2, box.y - 6, t(key, b.vars), b.alert || key === 'status.output_full' || key === 'status.storage_full' ? '#e0705a' : '#e0a95a', view.zoom);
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
  // (sa demande) au-dessus de la tete : l'icone de ce qu'il fait (son metier au poste, le chantier du soir, le jeu)
  for (const r of sim.s.residents) {
    if (r.held || r.carry) continue;
    const key = WORK_ICON[r.status] === 'job' ? JOB_ICON[r.job] : WORK_ICON[r.status];
    const img = key && spriteOf(`art/icons/${key}.webp`);
    if (!img) continue;
    const p = residentPoint(r, ui.positions.get(r.id)), s = 22, bob = Math.sin(time / 600 + r.id) * 1.5;
    const cx = p.x, cy = p.y - LOOK_H - 14 + bob;
    // (sa demande) comme les icones du transport : sans rond noir, juste une ombre douce pour qu'on la lise
    ctx.save(); ctx.shadowColor = 'rgba(0, 0, 0, 0.55)'; ctx.shadowBlur = 3; ctx.shadowOffsetY = 1;
    ctx.drawImage(img, cx - s / 2, cy - s / 2, s, s);
    ctx.restore();
  }
  for (const r of sim.s.residents) {
    if (r.status !== 'res.stuck' && r.status !== 'res.no_path') continue;
    const p = residentPoint(r, ui.positions.get(r.id));
    bubble(ctx, p.x, p.y - 34, t(r.status, r.vars), '#e0705a', view.zoom);
  }

  // ---- (le pouvoir de Muchu) la petite phrase du villageois qu'on vient de deposer ----
  if (ui.musing && time < ui.musing.until) {
    const r = sim.s.residents.find(x => x.id === ui.musing.id);
    if (r) { const p = residentPoint(r, ui.positions.get(r.id)); bubble(ctx, p.x, p.y - LOOK_H - 6, ui.musing.text, '#b9a7e0', view.zoom); }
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
  if (ui.hoverTile && ['forest', 'grass', 'dirt'].includes(ui.tool)) { // le pinceau du sol : 3 x 3 cases
    const [hx, hy] = ui.hoverTile;
    ctx.strokeStyle = 'rgba(240, 230, 200, 0.85)';
    ctx.lineWidth = 2 / view.zoom;
    ctx.beginPath(); ctx.ellipse((hx + 0.5) * TW, (hy + 0.5) * TH, 1.5 * TW, 1.5 * TH, 0, 0, Math.PI * 2); ctx.stroke();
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

const STONE_LOOK = 'saturate(0.3) brightness(0.95) contrast(1.08)';
const DERELICT_LOOK = 'grayscale(0.7) sepia(0.35) brightness(0.55) contrast(0.9)';
// (son art, suite 13) les versions delabrees peintes : <image>_derelict.webp ; les autres gardent le filtre gris
const DERELICT_ART = new Set(['field', 'foodstore', 'granary', 'hut', 'infirmary', 'well', 'woodcutter', 'hut_crate', 'hut_billboard', 'hut_car_door', 'hut_thatch']);
function derelictOf(src) {
  const name = src.split('/').pop().replace(/\.webp$/, '');
  return (DERELICT_ART.has(name) && spriteOf(src.replace(/\.webp$/, '_derelict.webp'))) || filtered(src, DERELICT_LOOK);
}
export function drawBuilding(ctx, sim, b, time, tint) {
  const d = sim.def(b);
  const box = buildingBox(sim, b);
  const { x, H } = box;
  const top = b.y * TH, [w, h] = sim.sizeOf(b);
  const W = w * TW, D = h * TH;
  const color = tint || d.look.color;

  // l'art peint : le point de pose de l'image (anchor) va au milieu du devant de l'emprise,
  // ou au milieu de l'emprise pour un pont ; l'image peut deborder (toits, feuillage)
  if (b.type === 'memorial' && !tint) return drawMemorial(ctx, sim, b, x, top, W, D);
  if (b.burnt && b.site && !tint) { // la maison brulee, noircie, avec la barre de la reparation
    const ruin = spriteOf(RUIN.sprite);
    if (ruin) {
      const sw = RUIN.width * TW * ART, sh = sw * ruin.height / ruin.width;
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
  // (sa demande) le vieux cabanon : la main gravee apparait apres sa scene (image provisoire : la porte posee dessus)
  const hand = b.type === 'shed' && sim.s.story && 'lifted_hand' in sim.s.story;
  const pick = own || variant || herbs || d.look.sprite;
  const art = typeof pick === 'string' ? { sprite: pick } : pick || {}; // (palier 2) la carriere et la glaisiere n'ont pas encore d'image
  const img = !tint && b.derelict && b.site ? derelictOf(art.sprite) // (sa demande) delabre : son image peinte, sinon grise et sombre
    : !tint && !b.site && (b.tier === 2 ? spriteOf(art.sprite.replace(/\.webp$/, '_stone.webp')) || filtered(art.sprite, STONE_LOOK) : spriteOf(art.sprite)); // (palier 2, son art) la version pierre et argile ; grisee le temps qu'elle charge
  if (img && b.len) { // le pont qui s'allonge : les deux bouts tels quels, les planches du milieu repetees
    drawLongBridge(ctx, img, x + W / 2, top + D / 2, b.len, d.look);
    drawnArt.delete(b);
    return;
  }
  if (img) {
    const [ax, ay] = art.anchor || d.look.anchor || [0.5, 1];
    const sw = (art.width || d.look.width || 1.4 * w) * TW * ART * (b.type === 'hut' ? HOME : 1), sh = sw * img.height / img.width;
    const px = x + W / 2, py = d.walkable ? top + D / 2 : top + D;
    if (!d.walkable && !d.farm) {
      // (son art, suite 6) une base de terre peinte sous le batiment : petite, moyenne ou grande selon l'emprise, 3 variantes
      const size = w <= 1 ? 'small' : w <= 2 ? 'medium' : 'large';
      const base = darkBase(`art/bases/base_${size}_${1 + Math.floor(hash(b.x * 3 + 1, b.y * 5 + 2) * 3)}.webp`);
      if (base) {
        const bw = Math.max(W, sw * 0.7), bh = bw * base.height / base.width * 0.8;
        drawFlip(ctx, base, px - bw / 2, py - bh * 0.6, bw, bh, hash(b.x + 7, b.y + 3) < 0.5);
      }
      // (retour de jeu : les batiments se fondaient dans les chemins) une ombre de contact au pied des murs
      ctx.fillStyle = 'rgba(10, 8, 20, 0.22)';
      ctx.beginPath(); ctx.ellipse(px, py - 2, sw * 0.46, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(10, 8, 20, 0.42)';
      ctx.beginPath(); ctx.ellipse(px, py - 3, sw * 0.38, 5, 0, 0, Math.PI * 2); ctx.fill();
    }
    // le moulin peint a sa roue a droite : s'il est sur la rive droite, on le retourne
    const flip = b.type === 'mill' && b.x > 0 && sim.terrain(b.x - 1, b.y + h - 1) === '~';
    ctx.save();
    ctx.translate(px, py);
    if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, -ax * sw, -ay * sh, sw, sh);
    ctx.restore();
    drawnArt.set(b, { img, x: px - ax * sw, y: py - ay * sh, w: sw, h: sh, flip });
    if (hand) { // en attendant son image : la porte a la main, petite, sur la facade
      const door = spriteOf('art/story/lifted_hand_prop.webp');
      if (door) { const dw = sw * 0.2, dh = dw * door.height / door.width; ctx.drawImage(door, px - dw / 2, py - dh - sh * 0.05, dw, dh); }
    }
    if (b.derelict && b.site) { // la barre de la reparation, une fois demandee
      if (!b.hold) {
        const done = Math.min(1, b.build / (sim.siteSeconds(b) * 10));
        ctx.fillStyle = 'rgba(14, 20, 22, 0.8)'; ctx.fillRect(x + 8, top + D + 2, W - 16, 5);
        ctx.fillStyle = '#f8b579'; ctx.fillRect(x + 9, top + D + 3, (W - 18) * done, 3);
      }
      return;
    }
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
    const sw = (d.look.width || 1.4 * w) * TW * ART, sh = sw * siteImg.height / siteImg.width;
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
    const w = wTiles * TW * ART, h = w * img.height / img.width;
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
  if (spec && put(`art/memorials/${name}.webp`, spec[0], spec[1], spec[2])) return;
  const img = spriteOf(`art/trees/maple_${LEAFY_SEASON[sim.season().index]}.webp`);
  if (img) { const w = 84 * ART, h = w * img.height / img.width; ctx.drawImage(img, cx - 0.481 * w, cy - 0.909 * h, w, h); }
}

// Le pont de n cases : l'image fait 350 px pour 2 cases ; bout gauche 0-100, motif repete 100-168, bout droit 168-350.
const BRIDGE_CUT = [100, 168, 350];
function drawLongBridge(ctx, img, cx, cy, len, look) {
  const k = img.width / 350, s = look.width * TW * ART / img.width; // meme hauteur qu'un pont de 2 cases
  const sh = img.height * s, total = Math.max(look.width * TW * ART, (len + 2.4) * TW); // (sa remarque) plus d'une case sur chaque rive : sur une riviere en biais, l'eau dessinee deborde des cases
  const [a, b, c] = BRIDGE_CUT.map(v => v * k), left = a * s, right = (img.width - b) * s, unit = (b - a) * s;
  const width = Math.max(total, left + right), x0 = cx - width / 2, y0 = cy - look.anchor[1] * sh;
  ctx.drawImage(img, 0, 0, a, img.height, x0, y0, left, sh);
  let x = x0 + left;
  const end = x0 + width - right;
  while (x < end - 0.5) {
    const part = Math.min(unit, end - x);
    ctx.drawImage(img, a, 0, (b - a) * part / unit, img.height, x, y0, part, sh);
    x += part;
  }
  ctx.drawImage(img, b, 0, img.width - b, img.height, end, y0, right, sh);
}

// Un arbre peint pose sur sa case ; renvoie false si l'image n'est pas encore chargee.
// (son art, suite 7) les morceaux de riviere : [largeur en cases, a plat ?]
export const RIVER = {
  reeds_1: [1.4, false], reeds_2: [1.5, false], reeds_3: [1.4, false], reeds_4: [1.4, false],
  driftwood_1: [2.4, true], driftwood_2: [2.4, true], culvert: [2.4, false],
  gravel_bar_1: [3.2, true], gravel_bar_2: [3.2, true], gravel_bar_3: [3.2, true],
  rapids_1: [3.4, true], rapids_2: [3.4, true], rapids_3: [3.4, true]
};
// (son art, suite 8) les petits decors a semer : fleurs, champignons, buissons, dechets ; on marche dessus
export const SMALL = Object.fromEntries([...Array.from({ length: 20 }, (_, i) => 'small_' + String(i + 1).padStart(2, '0')), 'bush_1', 'bush_2', 'bush_3', 'bush_4'].map(k => [k, [0, false]]));
export const smallSrc = k => k.startsWith('bush') ? `art/forest/${k}.webp` : `art/small/${k}.webp`;
function drawRiverPiece(ctx, kind, x, y) {
  const small = SMALL[kind], img = spriteOf(small ? smallSrc(kind) : `art/river/${kind}.webp`);
  if (!img) return;
  const [w0, flat] = small || RIVER[kind], k = 0.85 + 0.3 * hash(x * 13 + 5, y * 7 + 9);
  const w = small ? img.width * 0.22 * ART * k : w0 * TW * ART * k, h = w * img.height / img.width;
  const cx = (x + 0.5) * TW, cy = flat ? (y + 0.5) * TH : (y + 1) * TH - 2; // a plat : centre sur la case ; debout : pied sur la case
  drawFlip(ctx, img, cx - w / 2, flat ? cy - h / 2 : cy - h * 0.95, w, h, hash(x * 3 + 11, y * 17 + 4) < 0.5);
}

function drawSpriteTree(ctx, kind, x, y, season, size = 1, tone = null) {
  if (LEAFY[kind]) {
    const src = `art/trees/${kind}_${LEAFY_SEASON[season]}.webp`, img = tone ? filtered(src, tone) : spriteOf(src);
    if (!img) return false;
    const [w0, [ax, ay]] = LEAFY[kind], w = w0 * size, h = w * img.height / img.width;
    const cx = (x + 0.5) * TW, cy = (y + 1) * TH - 4;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.25, 5, 0, 0, Math.PI * 2); ctx.fill();
    drawFlip(ctx, img, cx - ax * w, cy - ay * h, w, h, hash(x * 5 + 2, y * 3 + 7) < 0.5);
    return true;
  }
  const img = treeImage(kind, season, Math.floor(hash(x * 7 + 3, y * 5 + 1) * TONES.length));
  if (!img) return false;
  const w = TREES[kind][1] * size, h = w * img.height / img.width;
  const cx = (x + 0.5) * TW + (hash(x, y) - 0.5) * 10, cy = (y + 1) * TH - 4;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.32, 5, 0, 0, Math.PI * 2); ctx.fill();
  drawFlip(ctx, img, cx - w / 2, cy - h, w, h, hash(x * 5 + 2, y * 3 + 7) < 0.5);
  return true;
}

// (son echantillon, 2026-12-19) la foret alterne deux motifs par zones : A aere, B dense.
// Surtout des epinettes ; quelques feuillus aux verts eteints, des arbres morts, des buissons en lisiere.
const FADED = { leafy: 'saturate(0.65) brightness(0.82)', dead: 'grayscale(0.75) brightness(0.75)', bush: 'saturate(0.7) brightness(0.75)' };
function filtered(src, f, crop = 1) {
  const img = spriteOf(src);
  if (!img || typeof document === 'undefined') return img;
  const key = src + f + crop;
  if (!tinted.has(key)) {
    const c = document.createElement('canvas');
    c.width = img.naturalWidth; c.height = Math.round(img.naturalHeight * crop);
    const g = c.getContext('2d');
    g.filter = f; g.drawImage(img, 0, 0);
    tinted.set(key, c);
  }
  return tinted.get(key);
}
function forestKind(x, y) {
  const dense = hash(Math.floor(x / 6) + 40, Math.floor(y / 6) + 70) < 0.5; // motif B
  const r = hash(x * 13 + 5, y * 17 + 3);
  return { dense, kind: r < 0.07 ? 'dead' : r < (dense ? 0.19 : 0.17) ? 'leafy' : 'spruce', pick: hash(y * 3 + 1, x * 5 + 2) };
}
const CONIFERS = ['forest_01', 'forest_02', 'forest_03', 'forest_04', 'forest_05', 'forest_06', 'forest_07', 'forest_08', 'forest_10'];
const DEAD = ['dead_1', 'dead_2', 'dead_3', 'forest_09'];
function drawForestTree(ctx, x, y, season, edge, around = 4) {
  // (sa demande) les arbres de lisiere et les isoles sont plus petits : la foret s'etale en douceur
  const young = around >= 4 ? 1 : around === 3 ? 0.85 : around === 2 ? 0.72 : 0.6;
  const { dense, kind, pick } = forestKind(x, y);
  const sp = pick < 0.5 ? 'maple' : 'birch';
  const cx = (x + 0.5) * TW + (hash(x, y) - 0.5) * 12, cy = (y + 1) * TH - 4;
  const put = (img, w, ax, ay) => {
    if (!img) return false;
    const h = w * img.height / img.width;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.beginPath(); ctx.ellipse(cx, cy, w * 0.27, 5, 0, 0, Math.PI * 2); ctx.fill();
    drawFlip(ctx, img, cx - ax * w, cy - ay * h, w, h, pick > 0.5);
    return true;
  };
  let ok;
  const conifer = Math.floor(hash(x * 11 + 7, y * 13 + 2) * (CONIFERS.length + 1)); // (son art, suite 8) 10 arbres + l'epinette
  if (kind === 'dead') ok = put(spriteOf(`art/forest/${DEAD[Math.floor(pick * DEAD.length)]}.webp`), 72 * (0.8 + 0.4 * hash(x + 9, y + 4)) * young * FOREST, 0.5, 0.986);
  else if (kind === 'spruce' && conifer < CONIFERS.length) {
    const src = `art/forest/${CONIFERS[conifer]}.webp`, f = SEASON_FILTER.evergreen[season];
    ok = put(f ? filtered(src, f) : spriteOf(src), 72 * (0.7 + 0.65 * hash(y, x) ** 1.5) * (dense ? 1 : 0.9) * young * FOREST, 0.5, 0.986);
  }
  else if (kind === 'leafy') ok = put(filtered(`art/trees/${sp}_${LEAFY_SEASON[season]}.webp`, season < 2 ? FADED.leafy : 'none'), LEAFY[sp][0] * (0.85 + 0.35 * pick) * young * FOREST, ...LEAFY[sp][1]);
  else ok = drawSpriteTree(ctx, 'spruce', x, y, season, (0.7 + 0.65 * hash(y, x) ** 1.5) * (dense ? 1 : 0.9) * young * FOREST);
  // un buisson devant les arbres de lisiere (plus souvent dans le motif aere)
  if (ok && edge && hash(x * 7 + 11, y * 3 + 9) < (dense ? 0.3 : 0.6)) {
    const src = `art/forest/bush_${1 + Math.floor(hash(x * 3 + 1, y * 7 + 5) * 4)}.webp`, f = SEASON_FILTER.leafy[season];
    const b = f ? filtered(src, f) : spriteOf(src); // (son art, suite 8) les vrais buissons de lisiere
    if (b) {
      const w = (30 + 16 * hash(x + 3, y + 8)) * FOREST, h = w * b.height / b.width, bx = cx + (hash(y + 5, x) - 0.5) * 26, by = cy + 6;
      ctx.drawImage(b, bx - w / 2, by - h * 0.95, w, h);
    }
  }
  return ok;
}

function drawTree(ctx, x, y, up, season, edge = false, around = 4) {
  const cx = (x + 0.5) * TW + (hash(x, y) - 0.5) * 12, cy = (y + 1) * TH - 6;
  if (up && drawForestTree(ctx, x, y, season, edge, around)) return;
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
const LOOK_H = Math.round(42 * 1.25); // hauteur de la case du personnage, en px
export function lookOf(r) {
  const name = (r.name || '').toLowerCase();
  if (CAST.has(name)) return name;
  if (r.kind === 'opossum') return r.child ? 'opossum_child' : 'opossum_adult';
  if (r.kind === 'swallow') return 'swallow';
  return 'mouse';
}
export const ownSize = r => ['pip', 'opossum_child'].includes(lookOf(r)); // deja dessines petits

function drawPainted(ctx, sim, r, x, y, pose) {
  const img = spriteOf(`art/villagers/${pose}/${lookOf(r)}.webp`);
  if (!img) return false;
  const sick = r.health < sim.rules.needs.sickBelow;
  if (sick) ctx.filter = 'sepia(0.45) hue-rotate(35deg) saturate(1.3)'; // un malade a le teint verdatre
  ctx.drawImage(img, x - LOOK_H / 2, y + 4 - LOOK_H, LOOK_H, LOOK_H);
  if (sick) ctx.filter = 'none';
  return true;
}

const facing = new Map(); // id -> true quand il regarde a gauche (pas sauvegarde : c'est seulement l'image)
function drawAdult(ctx, sim, r, p, ui, time) {
  const { x, y } = residentPoint(r, p);
  if (spriteOf(`art/villagers/idle/${lookOf(r)}.webp`)) {
    const moving = r.route && r.route.length;
    const pose = moving ? WALK[Math.floor(time / 200 + r.id) % 4] : 'idle';
    ctx.fillStyle = 'rgba(0, 0, 0, 0.3)';
    ctx.beginPath(); ctx.ellipse(x, y + 4, 9, 3.5, 0, 0, Math.PI * 2); ctx.fill();
    const mu = ui.musing && ui.musing.id === r.id && time < ui.musing.until ? ui.musing : null;
    // (sa remarque) les images regardent vers la droite : vers la gauche, on les retourne, sinon il marche a reculons.
    // En montant ou en descendant tout droit, il garde le dernier sens.
    if (moving) { const dx = r.route[0][0] - r.x; if (Math.abs(dx) > 0.05) facing.set(r.id, dx < 0); }
    // (sa demande) immobile et eveille : il se retourne de temps en temps (toutes les 5 a 7 s, pas tous en meme temps)
    const turn = !moving && !RESTING.has(r.status) && Math.floor(time / 1000 / (5 + r.id % 3) + r.id * 0.37) % 2 === 1;
    const left = mu && mu.faceX != null ? mu.faceX < x : !!facing.get(r.id) !== turn;
    if (left) { // vers la gauche (ou vers la maison de Muchu)
      ctx.save(); ctx.translate(2 * x, 0); ctx.scale(-1, 1); drawPainted(ctx, sim, r, x, y, pose); ctx.restore();
    } else drawPainted(ctx, sim, r, x, y, pose);
    if (r.carry) drawCarry(ctx, sim, r.carry.good, x, y - LOOK_H - 8, 22);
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
  if (r.carry) drawCarry(ctx, sim, r.carry.good, x, y - 35 - bob, 20);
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
  if (spriteOf(`art/villagers/idle/${lookOf(r)}.webp`)) { // le personnage peint se balance dans la main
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
  if (r.carry) drawCarry(ctx, sim, r.carry.good, x + 13, y - 2, 16);
  bubble(ctx, x, y - 30, h.cry, '#f8b579', zoom);
}

// (sa demande) ce qu'on porte : l'icone peinte de la ressource, au-dessus de la tete (centree sur x, y)
const CARRY_ICONS = new Set(['grain', 'flour', 'wood', 'straw', 'barrel', 'herbs']);
function drawCarry(ctx, sim, good, x, y, size) {
  const img = CARRY_ICONS.has(good) && spriteOf(`art/icons/${good}.webp`);
  if (img) { ctx.drawImage(img, x - size / 2, y - size / 2, size, size); return; }
  const g = sim.defs.goods[good];
  ctx.fillStyle = g ? g.color : '#fff';
  ctx.strokeStyle = '#3b2a1c'; ctx.lineWidth = 1.5;
  ctx.fillRect(x - 6, y - 4, 12, 9); ctx.strokeRect(x - 6, y - 4, 12, 9);
}

function drawGhost(ctx, sim, g, zoom) {
  const d = sim.defs.buildings[g.type];
  const [w, h] = g.len ? [g.len, d.size[1]] : d.size;
  ctx.globalAlpha = 0.7;
  drawBuilding(ctx, sim, { id: -1, type: g.type, x: g.x, y: g.y, len: g.len, inv: {}, status: '' }, 0, g.ok ? null : '#8a3b30');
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
  // decale la bulle (pas la pointe) pour qu'elle reste dans la partie visible
  let dx = 0;
  const v = bubbleView;
  if (v && v.cssW) {
    const left = v.camX + (v.safeL || 0) / v.zoom + 4 / v.zoom, right = v.camX + (v.cssW - (v.safeR || 0)) / v.zoom - 4 / v.zoom;
    const half = w / 2 * s;
    if (x + half > right) dx = (right - half - x) / s;
    if (x - half + dx * s < left) dx = (left + half - x) / s;
  }
  ctx.translate(dx, 0);
  ctx.fillStyle = 'rgba(14, 20, 22, 0.92)';
  roundRect(ctx, -w / 2, -24, w, 20, 6); ctx.fill();
  ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke();
  ctx.beginPath(); ctx.moveTo(-5 - dx, -4); ctx.lineTo(-dx, 2); ctx.lineTo(5 - dx, -4); ctx.fillStyle = 'rgba(14, 20, 22, 0.92)'; ctx.fill();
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
