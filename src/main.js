// Demarrage, boucle de jeu, souris/clavier et panneaux.

import { Sim, TICKS_PER_SECOND, GROUNDS } from './sim.js?v=202612200127';
import { drawWorld, cameraBounds, buildingBox, residentPoint, lookOf, setScenery, BORDER_KINDS, RIVER, SMALL, smallSrc, TW, TH } from './render.js?v=202612200127';
import { loadText, t, pick as pickText, list as textList } from './text.js?v=202612200127';
const sayLines = name => textList('say.' + name);
import { createDream } from './dream.js?v=202612200127';
import { createMusic } from './music.js?v=202612200127';
import { editableMap, blankMap, addBuilding, placeBorder, paint as edPaint, placeObstacle, placeDecor, eraseAt, mapBuildingAt, grabAt, moveGrabbed, mapToJson, OBSTACLE_WIDTH, DECOR_KINDS } from './editor.js?v=202612200127';

const SAVE_KEY = 'after-us-save';
const MORNING_KEY = 'after-us-morning';
const STEP_MS = 1000 / TICKS_PER_SECOND;

const json = async p => (await fetch(p, { cache: 'no-cache' })).json(); // toujours la derniere version des donnees
const [buildings, goods, map, rules, icons, story, cutscenes] = await Promise.all([json('data/buildings.json'), json('data/goods.json'), json('data/map.json'), json('data/rules.json'), json('data/icons.json'), json('data/story.json'), json('data/cutscenes.json'), loadText('en')]);
const defs = { buildings, goods, rules, story };
let startMap = map; // la carte de depart (l'editeur peut la remplacer pour la session)

// ---------- la musique ----------
const MUSIC_KEY = 'after-us-music-off';
let musicOff = false;
try { musicOff = localStorage.getItem(MUSIC_KEY) === '1'; } catch { /* pas de stockage */ }
const music = createMusic('audio/meter', { muted: musicOff });
// le bouton Menu de la barre du haut : Save, Load, New, Map editor, son
const menuBtn = document.getElementById('menuBtn'), menuList = document.getElementById('menuList');
const showMenu = open => { menuList.hidden = !open; menuBtn.setAttribute('aria-expanded', String(open)); };
menuBtn.onclick = e => { e.stopPropagation(); showMenu(menuList.hidden); };
document.addEventListener('click', e => { if (!menuList.hidden && e.target.id !== 'new' && e.target.id !== 'sound') showMenu(false); }); // New se clique deux fois
// (sa demande) une petite fleche replie le menu Build ou la barre de droite, pour voir plus de carte
const FOLD_KEY = 'after-us-folded';
let folded = {};
try { folded = JSON.parse(localStorage.getItem(FOLD_KEY)) || {}; } catch { /* pas de stockage */ }
const showFolds = () => {
  document.body.classList.toggle('no-tools', !!folded.tools); document.body.classList.toggle('no-side', !!folded.side);
  document.getElementById('foldTools').textContent = folded.tools ? '▶' : '◀';
  document.getElementById('foldSide').textContent = folded.side ? '◀' : '▶';
};
for (const [id, key] of [['foldTools', 'tools'], ['foldSide', 'side']]) document.getElementById(id).onclick = () => {
  folded[key] = !folded[key]; showFolds();
  try { localStorage.setItem(FOLD_KEY, JSON.stringify(folded)); } catch { /* tant pis */ }
};
showFolds();
const soundBtn = document.getElementById('sound');
const showSound = () => { soundBtn.textContent = music.muted ? '🔇' : '🔊'; soundBtn.setAttribute('aria-pressed', String(!music.muted)); };
showSound();
soundBtn.onclick = () => {
  music.setMuted(!music.muted); showSound();
  try { localStorage.setItem(MUSIC_KEY, music.muted ? '1' : '0'); } catch { /* tant pis */ }
};
// le premier geste dans la page lance la musique (regle des navigateurs)
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, () => music.start(), { once: true });
let millHeard = -1e9; // le moulin reste dans la musique 20 s apres sa derniere mouture, pour ne pas clignoter
function updateMusic(now) {
  if (sim.s.buildings.some(b => b.type === 'mill' && b.status === 'status.working')) millHeard = now;
  music.setMix(sim.s.report || sim.s.over ? 'blackout' : now - millHeard < 20000 ? 'mill' : 'village');
}
setScenery(map);

let sim = Sim.newGame(defs, map);
let morning = null; // la sauvegarde du matin, gardee en memoire meme si le navigateur refuse d'ecrire
const canvas = document.getElementById('world');
const ctx = canvas.getContext('2d');
const view = { camX: 0, camY: 0, zoom: 1, cssW: 0, cssH: 0, dpr: 1 };
const ui = {
  tool: 'select', buildType: null, selected: null, hover: null, hoverTile: null,
  moving: null, grab: [0, 0], ghost: null, positions: new Map(), speed: 1,
  held: null, dropTarget: null // held : le villageois dans la main { id, wx, wy, cry }
};

// ---------- textes et boutons ----------

for (const el of document.querySelectorAll('[data-t]')) el.textContent = t(el.dataset.t);
const buildBox = document.getElementById('build');
for (const type of Object.keys(buildings)) {
  const def = buildings[type];
  if (def.earthwork || def.hidden) continue; // Water, Land et l'enterrement sont des outils, pas des batiments du menu
  const b = document.createElement('button');
  b.dataset.build = type;
  b.dataset.tab = def.menu || 'buildings';
  b.title = t('building.' + type);
  if (def.look && def.look.sprite) {
    const img = document.createElement('img');
    img.src = def.look.sprite; img.alt = ''; img.draggable = false;
    b.append(img);
  } else if (def.look && def.look.icon) { // (palier 2) en attendant l'image : l'icone
    const ico = document.createElement('i');
    ico.className = 'tempIcon'; ico.textContent = def.look.icon;
    b.append(ico);
  }
  const name = document.createElement('span');
  name.textContent = t('building.' + type);
  b.append(name);
  if (def.cost) {
    const cost = document.createElement('span');
    cost.className = 'cost';
    cost.textContent = Object.entries(def.cost).map(([g, n]) => n + ' ' + t('good.' + g)).join(' · ');
    b.append(cost);
  }
  buildBox.append(b);
}
// les outils de terrain vont dans l'onglet Terrain, avec un morceau de sol comme image
// puis les sols a peindre (gratuits et tout de suite), sur les touches 8, 9, 0
const TERRAIN_TOOLS = [['path', '3', 'art/ground/dirt.jpg', ''], ['erase', '4', 'art/ground/asphalt.jpg', '✖'], ['dig', '6', 'art/ground/water.jpg', ''], ['fill', '7', 'art/ground/grass.jpg', ''],
  ['forest', '8', 'art/ground/forest.jpg', ''], ['grass', '9', 'art/ground/grass.jpg', ''], ['dirt', '0', 'art/ground/dirt.jpg', ''],
  ['meadow', '', 'art/ground/meadow.jpg', ''], ['ochre', '', 'art/ground/ochre.jpg', ''], ['sand', '', 'art/ground/sand.jpg', ''], ['asphalt', '', 'art/ground/asphalt.jpg', '']];
for (const [tool, key, ground, mark] of TERRAIN_TOOLS.slice().reverse()) {
  const b = document.createElement('button');
  b.dataset.tool = tool; b.dataset.tab = 'terrain'; b.title = t('tool.' + tool) + (key ? ' (' + key + ')' : '');
  b.innerHTML = `<i class="swatch" style="background-image:url('${ground}')">${mark}</i><span>${key ? `<kbd>${key}</kbd> ` : ''}${t('tool.' + tool)}</span>`;
  buildBox.prepend(b);
}
// (sa demande) l'onglet Decor : arbres, buissons, petits decors ; ca coute du bois
const DECOR_MENU = [['maple', 'art/trees/maple_summer.png'], ['birch', 'art/trees/birch_summer.png'], ['willow', 'art/trees/willow_summer.png'],
  ...[1, 2, 3, 4].map(i => ['bush_' + i, `art/forest/bush_${i}.png`]),
  ...Array.from({ length: 16 }, (_, i) => 'small_' + String(i + 1).padStart(2, '0')).map(k => [k, `art/small/${k}.png`])];
{ // (sa demande) enlever le decor qu'on a pose, en premier dans l'onglet
  const b = document.createElement('button');
  b.dataset.tool = 'undecor'; b.dataset.tab = 'decor'; b.title = t('tool.undecor');
  b.innerHTML = `<i class="swatch" style="background-image:url('art/ground/asphalt.jpg')">✖</i><span>${esc(t('tool.undecor'))}</span>`;
  buildBox.append(b);
}
for (const [kind, src] of DECOR_MENU) {
  const b = document.createElement('button');
  b.dataset.tool = 'decor'; b.dataset.decor = kind; b.dataset.tab = 'decor';
  const name = t('decor.' + kind.replace(/_\d+$/, ''));
  b.title = name;
  b.innerHTML = `<img src="${src}" alt="" draggable="false"><span>${esc(name)}</span><span class="cost">${sim0Cost(kind)} ${esc(t('good.wood'))}</span>`;
  buildBox.append(b);
}
function sim0Cost(kind) { const c = rules.decor; return /^(maple|birch|willow)$/.test(kind) ? c.tree : kind.startsWith('bush') ? c.bush : c.small; }
let buildTab = 'buildings';
function showTab(tab) {
  buildTab = tab;
  for (const b of buildBox.children) b.hidden = b.dataset.tab !== tab;
  for (const b of document.querySelectorAll('#buildTabs button')) b.setAttribute('aria-selected', String(b.dataset.tab === tab));
}
document.getElementById('buildTabs').addEventListener('click', e => { const b = e.target.closest('button'); if (b) showTab(b.dataset.tab); });
showTab('buildings');
const PAINT_TOOLS = new Set(['path', 'erase', 'dig', 'fill', 'decor', 'undecor', ...GROUNDS]);
// glisser un batiment du menu jusqu'a la carte : on le pose au relachement
let buildDrag = null; // { sx, sy, moved }
buildBox.addEventListener('pointerdown', e => {
  const b = e.target.closest('button');
  if (!b || e.button !== 0 || !b.dataset.build) return; // un outil de terrain : un simple clic
  setTool('build', b.dataset.build);
  buildDrag = { sx: e.clientX, sy: e.clientY, moved: false };
});
addEventListener('pointermove', e => {
  if (!buildDrag) return;
  if (Math.hypot(e.clientX - buildDrag.sx, e.clientY - buildDrag.sy) > 6) buildDrag.moved = true;
  ui.hoverTile = toTile(...toWorld(e.clientX, e.clientY));
  updateGhost();
});
addEventListener('pointerup', e => {
  const d = buildDrag; buildDrag = null;
  if (!d || !d.moved) return; // un simple clic garde l'outil, comme avant
  if (document.elementFromPoint(e.clientX, e.clientY) !== canvas) return setTool('select');
  ui.hoverTile = toTile(...toWorld(e.clientX, e.clientY));
  updateGhost();
  click(...toWorld(e.clientX, e.clientY), e.shiftKey);
});
document.getElementById('tools').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (b.dataset.decor) { ui.decorKind = b.dataset.decor; setTool('decor'); for (const o of document.querySelectorAll('#tools button[data-decor]')) o.setAttribute('aria-pressed', String(o === b)); return; }
  if (b.dataset.tool) setTool(b.dataset.tool);
  if (b.dataset.build) setTool('build', b.dataset.build);
});
document.getElementById('people').onclick = () => { setTool('select'); ui.selected = { kind: 'pop' }; renderPanel(); };
document.getElementById('speed').addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b) return;
  if (+b.dataset.speed === FAST_SPEED) return fastClick();
  setSpeed(+b.dataset.speed);
});
document.getElementById('save').onclick = () => {
  try { localStorage.setItem(SAVE_KEY, sim.save()); toast(t('menu.saved')); } catch { toast(t('menu.no_storage')); }
};
document.getElementById('load').onclick = () => {
  let data = null;
  let key = 'menu.loaded';
  try { data = localStorage.getItem(SAVE_KEY); if (!data) { data = localStorage.getItem(MORNING_KEY); key = 'menu.loaded_morning'; } } catch { return toast(t('menu.no_storage')); }
  if (!data) return toast(t('menu.no_save'));
  try { sim = Sim.load(defs, data); } catch (err) { console.error(err); return toast(t('menu.load_failed')); }
  reportBox.hidden = true; reportShown = false;
  resetView(); toast(t(key, { day: sim.s.day }));
};
// Nouvelle partie : un deuxieme clic dans les 3 secondes confirme (pas de fenetre confirm)
let newArmed = 0;
document.getElementById('new').onclick = () => {
  if (performance.now() - newArmed > 3000) { newArmed = performance.now(); return toast(t('menu.confirm_new')); }
  newArmed = 0;
  newVillage();
};

function newVillage() {
  sim = Sim.newGame(defs, startMap); resetView(); saveMorning();
  sim.s.story.act1 = 1; startStory(); // l'histoire recommence
}

// ---------- la nuit : Call It a Night, le bilan, la sauvegarde du matin ----------

function saveMorning() {
  morning = sim.save();
  try { localStorage.setItem(MORNING_KEY, morning); } catch { /* en memoire seulement */ }
}

// (sa demande) Call It a Night devient le bouton Fast : une heure de jeu par seconde jusqu'a 20 h,
// la main et les outils bloques ; un 2e clic (Skip to the night) saute au bilan. Pause ou Play l'arretent.
const FAST_SPEED = Math.round(rules.day.realSeconds / (rules.day.endHour - rules.day.startHour));
const fastBtn = document.querySelector('#speed [data-speed="3"]');
fastBtn.dataset.speed = FAST_SPEED;
function fastClick() {
  if (sim.s.report || sim.s.over) return;
  if (ui.speed === FAST_SPEED) { setSpeed(1); sim.endDay(); return; }
  if (ui.held) dropHeld();
  cancel();
  setSpeed(FAST_SPEED);
  toast(t('night.rushing'));
}

const reportBox = document.getElementById('report');
let reportShown = false;
// ---------- les cinematiques ----------
// Les images de la meme scene en fondu enchaine, avec un lent mouvement ; une ligne de texte par image.
// Clic ou Espace : image suivante ; Echap : passer. Ensuite, la suite (le bilan).
const cutBox = document.getElementById('cutscene');
let cut = null; // { frames, i, done }
function playCutscene(name, done) {
  const all = cutscenes[name];
  if (!all || !all.length) return done();
  // chaque image est essayee ; absente (pas encore livree) : son image de rechange, sinon la ligne est sautee
  const tryImg = src => new Promise(ok => { const im = new Image(); im.onload = () => ok(true); im.onerror = () => ok(false); im.src = src; });
  Promise.all(all.map(async f => (await tryImg(f.img)) ? f : f.fallback && (await tryImg(f.fallback)) ? { ...f, img: f.fallback } : null)).then(list => {
    const frames = list.filter(Boolean);
    if (!frames.length) return done(); // aucune image : la cinematique attend ses images
    startCut(frames, done);
  });
}
function startCut(frames, done) {
  cut = { frames, i: -1, done };
  cutBox.hidden = false;
  cutBox.querySelector('.hint').textContent = t('cut.next');
  nextCut();
}
function nextCut() {
  if (!cut) return;
  cut.i++;
  if (cut.i >= cut.frames.length) return endCut();
  const f = cut.frames[cut.i];
  const img = document.createElement('img');
  img.src = f.img; img.alt = ''; img.className = 'move-' + (f.move || 'in');
  cutBox.querySelector('.frames').append(img);
  requestAnimationFrame(() => img.classList.add('shown')); // le fondu
  const old = [...cutBox.querySelectorAll('.frames img')].slice(0, -1);
  setTimeout(() => old.forEach(o => o.remove()), 1600);
  const line = cutBox.querySelector('.line');
  line.classList.remove('shown');
  setTimeout(() => { line.textContent = t(f.text); line.classList.add('shown'); }, 500);
}
function endCut() {
  const done = cut && cut.done;
  cut = null;
  cutBox.hidden = true;
  cutBox.querySelector('.frames').innerHTML = '';
  if (done) done();
}
cutBox.addEventListener('click', nextCut);

// ---------- le reve du moulin, et l'ecran d'un acte ----------
const dream = createDream({ t, music });
const actBox = document.createElement('div');
actBox.id = 'actCard'; actBox.hidden = true;
document.body.append(actBox);
function showAct(n, done) {
  actBox.innerHTML = `<small>${esc(t('act.' + n))}</small><h2>${esc(t('act.' + n + '.name'))}</h2>`;
  actBox.hidden = false; actBox.classList.remove('out');
  const close = () => { actBox.classList.add('out'); setTimeout(() => { actBox.hidden = true; if (done) done(); }, 900); actBox.onclick = null; };
  actBox.onclick = close;
  setTimeout(() => { if (!actBox.hidden && !actBox.classList.contains('out')) close(); }, 4200);
}

// le debut d'une partie : l'ouverture (la voix de Mortimer sur le panorama), puis l'ecran de l'acte 1
function startStory() { introUp = true; playCutscene('intro', () => showAct(1, () => { introUp = false; })); }
let introUp = false;

function showReport() {
  const r = sim.s.report;
  // dans l'ordre : le reve, la cinematique, l'ecran du nouvel acte, puis le bilan
  if (r && r.dream && !r.dreamSeen && !sim.s.over) {
    reportShown = true;
    return dream.play(() => { r.dreamSeen = true; reportShown = false; });
  }
  if (r && r.cutscene && !r.cutSeen && !sim.s.over) {
    reportShown = true;
    return playCutscene(r.cutscene, () => { r.cutSeen = true; reportShown = false; });
  }
  if (r && r.act && !r.actSeen && !sim.s.over) {
    reportShown = true;
    return showAct(r.act, () => { r.actSeen = true; reportShown = false; });
  }
  const card = reportBox.firstElementChild;
  if (sim.s.over) {
    card.innerHTML = `<h2 id="reportTitle">${esc(t('over.title'))}</h2><p>${esc(t('over.text'))}</p>` +
      (r ? `<ul>${r.deaths.map(d => `<li class="dead">${esc(t('night.death.' + d.cause, { name: d.name }))}</li>`).join('')}</ul>` : '') +
      `<div class="buttons"><button data-act="new">${esc(t('over.new'))}</button><button data-act="reload">${esc(t('over.reload'))}</button></div>`;
  } else {
    const lines = [];
    if (r.fire) { lines.push(['dead', t('night.fire', { n: r.fire })]); lines.push(['bad', t('night.fire_blame')]); }
    const tr = r.trace && (sim.s.traces || [])[0];
    if (tr) lines.push(['trace', tr.place ? t('night.trace_near', { place: t(tr.place.key, tr.place) }) : t('night.trace')]);
    if (r.hungry) lines.push(['bad', t('night.hungry', { n: r.hungry })]); else lines.push(['', t('night.ate')]);
    if (r.water == null) lines.push(['bad', t('night.no_well')]);
    else if (r.water > rules.needs.dirtyFrom) lines.push(['bad', t('night.water_dirty', { n: r.water })]);
    else lines.push(['', t('night.water_clean')]);
    if (r.season) lines.push(['', t('night.season.' + r.season)]);
    if (r.heat) lines.push([r.heat.cold ? 'bad' : '', r.heat.cold ? t('night.heat_cold', { n: r.heat.cold }) : t('night.heat', { n: r.heat.burned })]);
    for (const name of r.left || []) lines.push(['', t('night.left', { name })]);
    if (r.arrived && r.arrived.length) lines.push(['', t('night.arrived', { names: r.arrived.join(', ') })]);
    if (r.familyWaiting) lines.push(['', t('night.family_waiting', r.familyWaiting)]);
    if (r.outside.length) lines.push(['bad', t('night.outside', { names: r.outside.join(', '), n: rules.sleep.outside })]);
    if (r.sick) lines.push(['bad', t('night.sick', { n: r.sick })]);
    if (r.collapsed && r.collapsed.length) lines.push(['bad', t('night.collapsed', { names: r.collapsed.join(', ') })]);
    if (r.waiting && r.waiting.length) lines.push(['', t('night.story_waits', { names: [...new Set(r.waiting)].join(', ') })]);
    if (r.sprayed) lines.push(['', t('night.sprayed', { n: r.sprayed })]);
    if (r.stopped.length) lines.push(['bad', t('night.stopped')]);
    if (r.cared && r.cared.length) lines.push(['', t('night.cared', { names: r.cared.join(', ') })]);
    if (r.unburied && r.unburied.length) lines.push(['bad', t('night.unburied', { names: r.unburied.join(', '), n: rules.burial.sickPerNight })]);
    for (const d of r.deaths) { lines.push(['dead', t('night.death.' + d.cause, { name: d.name })]); lines.push(['bad', t('night.bury_ask', { name: d.name })]); }
    if (sim.s.trader) lines.push(['', t('night.trader')]);
    const minors = sim.s.residents.filter(x => x.child && x.job !== 'child').length;
    // une note du scenario passe avant tout ; sinon Mortimer note ce qu'il voit, et ca va aussi au registre
    let margin = r.margins && r.margins.length ? t(r.margins[r.margins.length - 1]) : null;
    if (margin == null) {
      margin = r.unburied && r.unburied.length ? t('night.margin_unburied') : minors ? t('night.margin_minors', { n: minors }) : pickText(r.water > rules.needs.dirtyFrom || r.sprayed ? 'night.margins_dirty' : 'night.margins');
      if (!sim.s.register.some(e => e.day === r.day)) sim.s.register.push({ day: r.day, text: margin });
    }
    card.innerHTML = `<h2 id="reportTitle">${esc(t('night.title', { day: r.day }))}</h2>` +
      `<ul>${lines.map(([c, s]) => c === 'trace' ? `<li><button class="link" data-act="trace">${esc(s)}</button></li>` : `<li class="${c}">${esc(s)}</li>`).join('')}</ul>` +
      `<p class="margin">${esc(margin)}<br>· M.</p>` +
      `<div class="buttons"><button data-act="wake">${esc(t('night.wake'))}</button></div>`;
  }
  reportBox.hidden = false;
  reportShown = true;
  const btn = card.querySelector('button:last-child');
  if (btn) btn.focus();
}
reportBox.addEventListener('click', e => {
  const act = e.target.dataset && e.target.dataset.act;
  if (!act) return;
  if (act === 'wake' || act === 'trace') { sim.s.report = null; saveMorning(); toast(t('night.saved')); }
  if (act === 'trace') { // la camera va voir la trace
    const tr = (sim.s.traces || [])[0];
    if (tr) { view.camX = (tr.x + 0.5) * TW - innerWidth / view.zoom / 2; view.camY = (tr.y + 0.5) * TH - innerHeight / view.zoom / 2; }
  }
  if (act === 'new') newVillage();
  if (act === 'reload') {
    let data = morning;
    try { data = localStorage.getItem(MORNING_KEY) || morning; } catch { /* la copie en memoire suffit */ }
    if (!data) return toast(t('over.no_morning'));
    sim = Sim.load(defs, data); resetView();
  }
  reportBox.hidden = true; reportShown = false;
});

// ---------- le registre de Mortimer ----------

const registryBox = document.getElementById('registry');
function openRegistry() {
  const list = sim.s.register.slice().reverse();
  registryBox.firstElementChild.innerHTML = `<h2 id="registryTitle">${esc(t('registry.title'))}</h2>` +
    `<div class="pages">${list.map(e => `<p><small>${esc(t('registry.day', { day: e.day }))}</small><br>${esc(e.text || t(e.key))}</p>`).join('')}` +
    // les archives d'avant le jour 1 : le passe du village, de la plus recente a la plus vieille
    textList('registry.archive').slice().reverse().map(a => { const [title, text] = a.split('|'); return `<p><small>${esc(t('registry.before'))} · ${esc(title)}</small><br>${esc(text)}</p>`; }).join('') + `</div>` +
    `<p class="sign">· M.</p><div class="buttons"><button data-act="close">${esc(t('registry.close'))}</button></div>`;
  registryBox.hidden = false;
  registryBox.querySelector('button').focus();
}
registryBox.addEventListener('click', e => { if (e.target === registryBox || (e.target.dataset && e.target.dataset.act === 'close')) registryBox.hidden = true; });
document.getElementById('registryBtn').onclick = openRegistry;

// ---------- la marchande taupe ----------

const traderBox = document.getElementById('trader');
function renderTrader() {
  const show = !!sim.s.trader && !sim.s.over;
  if (traderBox.hidden === !show && (!show || traderBox.dataset.day === String(sim.s.trader.day))) return;
  traderBox.hidden = !show;
  if (!show) return;
  traderBox.dataset.day = String(sim.s.trader.day);
  traderBox.innerHTML = `<h3>${esc(t('trader.title'))}</h3>` +
    `<p>${esc(t('trader.offer', { get: rules.trader.get.barrel, give: rules.trader.give.flour }))}</p>` +
    `<div class="buttons"><button data-act="trade">${esc(t('trader.accept'))}</button><button data-act="refuse">${esc(t('trader.refuse'))}</button></div>`;
}
traderBox.addEventListener('click', e => {
  const act = e.target.dataset && e.target.dataset.act;
  if (act === 'trade') { const res = sim.trade(); toast(t(res.ok ? 'trade.done' : res.reason)); }
  if (act === 'refuse') sim.refuseTrade();
  renderTrader();
});

// ---------- l'inventaire central ----------

// La barre de droite : une jauge par ressource, le village, les travailleurs. Un clic ouvre le detail.
const icon = key => {
  const v = icons[key] || '';
  return /\.(png|webp|jpg|svg)$/.test(v) ? `<img class="ico" src="${esc(v)}" alt="">` : `<span class="ico">${esc(v)}</span>`;
};

function renderSide() {
  // (palier 2) la carriere et la glaisiere n'apparaissent qu'a l'acte 2
  const tier = sim.tier();
  for (const btn of buildBox.querySelectorAll('[data-build]')) {
    const need = buildings[btn.dataset.build].tier || 1;
    btn.classList.toggle('locked', need > tier);
  }
  const k = sim.kpis();
  const herbs = sim.s.buildings.some(b => b.crop === 'herbs' || sim.def(b).care) || sim.stock('herbs') > 0;
  const goodsShown = ['grain', 'flour', 'wood', 'straw'].concat(herbs ? ['herbs'] : [], sim.tier() >= 2 ? ['stone', 'clay'] : [], sim.barrelsOpen() ? ['barrel'] : []);
  let html = `<h3>${esc(t('side.resources'))}</h3>`;
  for (const g of goodsShown) {
    const n = sim.stock(g), cap = Math.max(1, sim.storeCapacity(g)), made = sim.madePerDay(g);
    const eat = g === rules.needs.food ? k.flour.eat : 0;
    const bad = g === rules.needs.food ? made < eat : g === 'wood' && k.winter && k.winter.nights != null && k.winter.nights < k.winter.need;
    const trend = eat ? t('side.trend_eat', { made, eat }) : t('side.trend', { made });
    const net = made - eat; // une seule ligne : l'icone, la jauge, le stock, la tendance du jour
    html += `<button class="gauge ${bad ? 'low' : ''}" data-kpi="${g}" title="${esc(t('side.gauge_tip', { good: t('good.' + g), n, cap, trend }))}">${icon(g)}` +
      `<span class="bar"><i style="width:${Math.min(100, 100 * n / cap)}%;background:${goods[g].color}"></i></span>` +
      `<span class="num">${n}<small>/${cap}</small></span>` +
      `<span class="trend">${net < 0 ? '▼' : '▲'} ${net < 0 ? '−' + -net : '+' + net}</span></button>`;
  }
  html += `<h3>${esc(t('side.village'))}</h3>`;
  const B = k.beds;
  const burnt = sim.s.buildings.filter(b => b.hold && b.burnt).length; // maisons brulees qui attendent ton ordre
  html += `<button class="line ${B.beds < B.n || burnt ? 'low' : ''}" data-kpi="beds">${icon('beds')}<span>${esc(t('kpi.beds', B))}${burnt ? esc(t('kpi.burnt', { n: burnt })) : ''}</span></button>`;
  if (k.winter) {
    const w = k.winter, bad = w.nights != null && w.nights < w.need;
    const nights = w.nights == null ? t('kpi.no_huts') : t('kpi.wood_nights', { n: w.nights, need: w.need });
    html += `<button class="line ${bad ? 'low' : ''}" data-kpi="winter">${icon('winter')}<span>${esc(w.in ? t('kpi.winter_in', { n: w.in, nights }) : t('kpi.winter_now', { nights }))}</span></button>`;
  }
  const waiting = sim.waitingBodies();
  if (waiting.length) html += `<button class="line low" data-kpi="bury">${icon('bodies')}<span>${esc(t('side.bury', { names: waiting.map(d => d.name).join(', ') }))}</span></button>`;
  html += `<h3>${esc(t('side.workers'))} <span>· ${esc(t('side.find'))}</span></h3><div class="jobs">`;
  const all = sim.s.residents;
  const idle = all.filter(r => sim.isIdle(r)).length;
  const jobs = [['farmer'], ['miller'], ['woodcutter'], ...(sim.tier() >= 2 ? [['quarrier'], ['digger']] : []), ...(all.some(r => r.job === 'healer') || sim.s.buildings.some(b => sim.def(b).care) ? [['healer']] : []), ['hauler', all.filter(r => r.job === 'hauler' && !sim.isIdle(r)).length], ['idle', idle], ['child', all.filter(r => r.job === 'child').length]];
  for (const [job, count] of jobs) {
    const n = count != null ? count : all.filter(r => r.job === job).length;
    html += `<button class="job ${job === 'idle' && n ? 'warn' : ''}" data-job="${job}" title="${esc(t('side.job.' + job))}">${icon(job)}<b>${n}</b><small>${esc(t('side.job.' + job))}</small></button>`;
  }
  html += `</div><p class="muted">${esc(t('panel.stats', { grain: sim.s.stats.grain || 0, flour: sim.s.stats.flour || 0, eaten: sim.s.stats.eaten || 0, built: sim.s.stats.built || 0 }))}</p>`;
  const el = document.getElementById('side');
  if (el.innerHTML !== html) el.innerHTML = html;
}

// Un clic sur un metier : la camera va sur la personne et sa fiche s'ouvre ; un autre clic passe a la suivante.
let jobTurn = { job: null, i: 0 };
function findByJob(job) {
  const all = sim.s.residents;
  const list = job === 'idle' ? all.filter(r => sim.isIdle(r)) : job === 'hauler' ? all.filter(r => r.job === 'hauler' && !sim.isIdle(r)) : all.filter(r => r.job === job);
  setTool('select');
  if (!list.length) { ui.selected = { kind: 'pop' }; renderPanel(); return; } // personne : le tableau des villageois
  jobTurn = { job, i: jobTurn.job === job ? (jobTurn.i + 1) % list.length : 0 };
  goTo(list[jobTurn.i]);
}
function goTo(r) {
  const p = residentPoint(r, ui.positions.get(r.id));
  view.camX = p.x - innerWidth / view.zoom / 2; view.camY = p.y - innerHeight / view.zoom / 2;
  ui.selected = { kind: 'r', id: r.id };
  renderPanel();
}

document.getElementById('side').addEventListener('click', e => {
  const jobChip = e.target.closest && e.target.closest('[data-job]');
  if (jobChip) return findByJob(jobChip.dataset.job);
  const chip = e.target.closest && e.target.closest('[data-kpi]');
  if (!chip) return;
  if (chip.dataset.kpi === 'bury') return setTool('bury');
  setTool('select');
  const id = chip.dataset.kpi;
  ui.selected = id === 'beds' || id === 'people' ? { kind: 'pop' } : { kind: 'kpi', id };
  renderPanel();
});

function renderKpi(id) {
  const k = sim.kpis();
  const li = (b, extra = '') => `<li><button class="link" data-bid="${b.id}">${esc(t('building.' + b.type))}</button> · ${esc(t(b.status, b.vars))}${extra}</li>`;
  let html = '';
  if (id === 'flour') {
    const f = k.flour, n = sim.s.residents.length;
    html += `<h2>${esc(t('kpi.flour_title'))}</h2>`;
    // ce soir : la reserve suffit-elle ? (ce qui est en chemin compte a part)
    const onWay = sim.s.residents.reduce((m, r) => m + (r.carry && r.carry.good === 'flour' ? r.carry.qty : 0), 0);
    const left = f.stock - f.eat;
    html += `<p class="${left < 0 ? 'warn' : 'good'}"><b>${esc(left >= 0 ? t('kpi.meal_ok', { n: left }) : t('kpi.meal_short', { n: -left }))}</b>${onWay ? ' · ' + esc(t('kpi.on_way', { n: onWay })) : ''}</p>`;
    // le grain qu'il faudrait chaque jour pour que tout le monde mange
    const perFlour = (buildings.mill.recipe.in.grain || 2) / (buildings.mill.recipe.out.flour || 1);
    const early = sim.s.dayTick < sim.dayTicks() * 0.15 && !sim.s.madeYesterday;
    html += `<p class="${!early && sim.madePerDay('grain') < f.eat * perFlour ? 'warn' : ''}">${esc(early ? t('kpi.grain_estimating') : t('kpi.grain_need', { made: sim.madePerDay('grain'), need: f.eat * perFlour }))}</p>`;
    html += `<p class="muted">${esc(t('kpi.flour_line', { made: f.made, eat: f.eat }))}</p>`;
    html += `<p class="muted">${esc(t('kpi.flour_days', { n: n ? Math.floor(10 * f.stock / n) / 10 : 0, grain: sim.stock('grain') }))}</p>`;
    const makers = sim.s.buildings.filter(b => sim.def(b).farm || sim.def(b).input?.grain);
    html += `<small>${esc(t('kpi.makers'))}</small><ul>${makers.map(b => li(b)).join('')}</ul>`;
    html += `<p class="muted">${esc(t('kpi.flour_help'))}</p>`;
  } else if (goods[id]) {
    // une ressource : combien on en fait, ou on la garde, qui la produit
    html += `<h2>${esc(t('good.' + id))}</h2>`;
    html += `<p>${esc(t('kpi.good_line', { made: sim.madePerDay(id), n: sim.stock(id), cap: sim.storeCapacity(id) }))}</p>`;
    const makers = sim.s.buildings.filter(b => sim.def(b).output?.[id]);
    if (makers.length) html += `<small>${esc(t('kpi.made_by'))}</small><ul>${makers.map(b => li(b)).join('')}</ul>`;
    if (id === 'wood' && k.winter) html += `<p>${esc(t('kpi.winter_line', { huts: k.winter.huts, per: k.winter.per, wood: k.winter.wood }))}</p>`;
    html += `<p class="muted">${esc(t('kpi.help.' + id))}</p>`;
  } else if (id === 'winter' && k.winter) {
    const w = k.winter;
    html += `<h2>${esc(t('kpi.winter_title'))}</h2>`;
    html += `<p>${esc(t('kpi.winter_line', { huts: w.huts, per: w.per, wood: w.wood }))}</p>`;
    const cutters = sim.s.buildings.filter(b => sim.def(b).chops);
    html += `<small>${esc(t('kpi.cutters'))}</small><ul>${cutters.map(b => li(b)).join('')}</ul>`;
    html += `<p class="muted">${esc(t('kpi.winter_help'))}</p>`;
  } else {
    ui.selected = null;
  }
  return html;
}

function resetView() {
  ui.selected = null; ui.moving = null; ui.ghost = null; ui.positions.clear();
  setTool('select');
}

function setTool(tool, buildType = null) {
  if (tool === 'build' || PAINT_TOOLS.has(tool)) ui.selected = null; // la fiche ne cache plus l'endroit ou on batit
  if (PAINT_TOOLS.has(tool) && tool !== 'decor' && tool !== 'undecor' && buildTab !== 'terrain') showTab('terrain'); // touches 3, 4, 6, 7
  ui.tool = tool; ui.buildType = buildType; ui.moving = null; ui.ghost = null;
  for (const b of document.querySelectorAll('#tools button')) {
    b.setAttribute('aria-pressed', String(b.dataset.tool === tool || (tool === 'build' && b.dataset.build === buildType)));
  }
  updateHelp();
}

// (sa demande) la date et l'heure plus visibles, avec des icones : la saison, et le soleil ou la lune
const SEASON_ICON = { spring: '🌱', summer: '☀️', autumn: '🍂', winter: '❄️' };
let clockKey = '';
function drawClock(sea, c) {
  const h = c.hour + c.minute / 60;
  const sky = h < 7 ? '🌅' : h < 17 ? '🌞' : h < 19 ? '🌇' : '🌙';
  const time = String(c.hour).padStart(2, '0') + ':' + String(c.minute).padStart(2, '0');
  const key = sea.name + sea.dayIn + sea.year + time;
  if (key === clockKey) return;
  clockKey = key;
  const date = t(sea.year > 1 ? 'clock.date_year' : 'clock.date', { season: t('season.' + sea.name), day: sea.dayIn, year: sea.year });
  const part = Math.max(0, Math.min(1, (h - rules.day.startHour) / (rules.day.endHour - rules.day.startHour)));
  document.getElementById('clock').innerHTML =
    `<span class="date"><i>${SEASON_ICON[sea.name] || ''}</i>${esc(date)}</span>` +
    `<span class="time"><i>${sky}</i>${time}<b class="daybar"><b style="width:${Math.round(part * 100)}%"></b></b></span>`;
}

function setSpeed(s) {
  ui.speed = s;
  const fast = s === FAST_SPEED; // la course vers la nuit : outils bloques, le bouton propose de sauter au bilan
  document.body.classList.toggle('rushing', fast);
  fastBtn.textContent = t(fast ? 'night.skip' : 'speed.fast');
  for (const b of document.querySelectorAll('#speed button')) b.setAttribute('aria-pressed', String(+b.dataset.speed === s));
}

function updateHelp() {
  let text = t('tool.' + ui.tool + '.help', { hour: rules.build.eveningHour });
  if (ui.tool === 'build') {
    text = t('tool.build.help', { building: t('building.' + ui.buildType).toLowerCase() });
    const cost = buildings[ui.buildType].cost;
    if (cost) text += ' ' + t('tool.build.cost', { cost: Object.entries(cost).map(([g, n]) => n + ' ' + t('good.' + g)).join(', ') });
  }
  if (ui.moving) text = t('tool.move.carrying', { building: sim.byId.get(ui.moving).type });
  document.getElementById('toolHelp').textContent = text;
}

let toastTimer;
function toast(text) {
  const el = document.getElementById('toast');
  el.textContent = text; el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3500);
}

// ---------- camera ----------

function resize() {
  view.dpr = window.devicePixelRatio || 1;
  view.cssW = innerWidth; view.cssH = innerHeight;
  canvas.width = Math.round(view.cssW * view.dpr);
  canvas.height = Math.round(view.cssH * view.dpr);
}
function centerCamera() {
  // on regarde le village (le milieu de ses batiments), pas toute la vallee
  const bs = sim.s.buildings;
  const cx = bs.length ? (Math.min(...bs.map(b => b.x)) + Math.max(...bs.map(b => b.x)) + 2) / 2 : sim.s.width / 2;
  const cy = bs.length ? (Math.min(...bs.map(b => b.y)) + Math.max(...bs.map(b => b.y)) + 2) / 2 : sim.s.height / 2;
  const mw = Math.min(sim.s.width, 32) * TW, mh = Math.min(sim.s.height, 20) * TH;
  // la zone libre entre la barre d'outils (gauche) et le panneau (droite)
  const left = 226, right = 310;
  view.zoom = Math.max(0.6, Math.min(1.4, Math.min((view.cssW - left - right) / mw, (view.cssH - 120) / mh)));
  view.camX = cx * TW - (left + (view.cssW - left - right) / 2) / view.zoom;
  view.camY = cy * TH - view.cssH / 2 / view.zoom - 10;
}
// le zoom le plus loin : 0.6 (sa demande ; la vue de toute la carte saccadait)
const MIN_ZOOM = 0.6;
function zoomAt(sx, sy, factor) {
  const z = Math.max(MIN_ZOOM, Math.min(2.5, view.zoom * factor));
  const wx = view.camX + sx / view.zoom, wy = view.camY + sy / view.zoom;
  view.zoom = z;
  view.camX = wx - sx / z; view.camY = wy - sy / z;
}
const toWorld = (sx, sy) => [view.camX + sx / view.zoom, view.camY + sy / view.zoom];
const toTile = (wx, wy) => [Math.floor(wx / TW), Math.floor(wy / TH)];

addEventListener('resize', resize);
resize(); centerCamera();

// ---------- souris ----------

// ce qui est sous le curseur : un resident d'abord, puis le batiment le plus en avant
function pick(wx, wy) {
  for (const r of sim.s.residents) {
    const p = residentPoint(r, ui.positions.get(r.id));
    if (Math.abs(wx - p.x) < 10 && wy > p.y - 30 && wy < p.y + 6) return { kind: 'r', id: r.id };
  }
  const list = sim.s.buildings.map(b => ({ b, box: buildingBox(sim, b) })).sort((a, b) => b.box.base - a.box.base);
  for (const { b, box } of list) {
    if (wx >= box.x && wx <= box.x + box.w && wy >= box.y && wy <= box.base) return { kind: 'b', id: b.id };
  }
  const [tx, ty] = toTile(wx, wy);
  const ruin = sim.s.ruins.findIndex(r => tx >= r.x && tx < r.x + r.w && ty >= r.y && ty < r.y + r.h);
  if (ruin >= 0) return { kind: 'ruin', id: ruin };
  return null;
}

const lastPointer = { x: 0, y: 0 };
let drag = null; // { button, sx, sy, camX, camY, moved, lastTile }
canvas.addEventListener('contextmenu', e => e.preventDefault());
canvas.addEventListener('pointerdown', e => {
  canvas.setPointerCapture(e.pointerId);
  lastPointer.x = e.clientX; lastPointer.y = e.clientY;
  if (ed && e.button === 0) return edDown(e);
  // pendant l'avance rapide du soir : on peut deplacer la vue (clic droit), mais pas toucher au village
  drag = { button: ui.speed === FAST_SPEED && e.button === 0 ? -1 : e.button, sx: e.clientX, sy: e.clientY, camX: view.camX, camY: view.camY, moved: false, lastTile: null, resident: null };
  if (drag.button === 0 && PAINT_TOOLS.has(ui.tool)) paint(e);
  if (drag.button === 0 && ui.tool === 'select') {
    const hit = pick(...toWorld(e.clientX, e.clientY));
    if (hit && hit.kind === 'r') drag.resident = hit.id;
  }
});
canvas.addEventListener('pointermove', e => {
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  ui.hoverTile = toTile(wx, wy);
  if (ed) { ui.hover = null; edShowInfo(e); if (ed.down) return edMove(); } // sinon : le clic droit (ou du milieu) deplace la vue, comme en jeu
  ui.hover = pick(wx, wy);
  updateGhost();
  if (!drag) return;
  if (Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > 4) drag.moved = true;
  if (drag.resident != null && drag.moved && !ui.held) liftHeld(drag.resident, wx, wy);
  if (ui.held) { ui.held.wx = wx; ui.held.wy = wy; ui.dropTarget = dropTargetAt(wx, wy); return; }
  if (drag.button === 2 || drag.button === 1) {
    view.camX = drag.camX - (e.clientX - drag.sx) / view.zoom;
    view.camY = drag.camY - (e.clientY - drag.sy) / view.zoom;
  } else if (drag.button === 0 && PAINT_TOOLS.has(ui.tool)) paint(e);
});
canvas.addEventListener('pointerup', e => {
  if (ed && ed.down) return edUp();
  const d = drag; drag = null;
  if (ed) return; // en editeur, relacher ne fait rien d'autre
  if (!d) return;
  if (ui.held) return dropHeld();
  if (d.button === 2 && !d.moved) return cancel();
  if (d.button !== 0 || d.moved) return;
  const [wx, wy] = toWorld(e.clientX, e.clientY);
  click(wx, wy, e.shiftKey);
});
canvas.addEventListener('wheel', e => { e.preventDefault(); zoomAt(e.clientX, e.clientY, e.deltaY < 0 ? 1.1 : 1 / 1.1); }, { passive: false });

function click(wx, wy, shift) {
  const tile = toTile(wx, wy);
  if (ui.tool === 'select') {
    // une trace de la nuit : ce qu'elle raconte
    const trace = (sim.s.traces || []).find(tr => tr.x === tile[0] && tr.y === tile[1]);
    if (trace) { trace.found = true; toast(t('trace.' + trace.kind)); return; }
    ui.selected = pick(wx, wy); return;
  }
  if (ui.tool === 'move') {
    if (!ui.moving) {
      const hit = pick(wx, wy);
      if (hit && hit.kind === 'b') startMove(hit.id, tile);
      return;
    }
    const g = ui.ghost;
    const res = sim.move(ui.moving, g.x, g.y);
    if (!res.ok) return toast(t(res.reason));
    ui.selected = { kind: 'b', id: ui.moving };
    ui.moving = null; ui.ghost = null; updateHelp();
    return;
  }
  if (ui.tool === 'bury') {
    const g = ui.ghost;
    const res = sim.plantMemorial(g.x, g.y);
    if (!res.ok) return toast(t(res.reason));
    ui.selected = { kind: 'b', id: res.id };
    if (!sim.waitingBodies().length) setTool('select');
    return;
  }
  if (ui.tool === 'build') {
    const g = ui.ghost;
    const res = sim.build(ui.buildType, g.x, g.y);
    if (!res.ok) return toast(t(res.reason));
    ui.selected = { kind: 'b', id: res.id };
    if (!shift) setTool('select');
  }
}

function startMove(id, tile) {
  const b = sim.byId.get(id);
  ui.tool = 'move';
  setTool('move');
  ui.moving = id;
  ui.grab = tile ? [tile[0] - b.x, tile[1] - b.y] : [0, 0];
  updateGhost(); updateHelp();
}

function cancel() {
  if (ui.held) return dropHeld();
  if (ui.moving || ui.tool !== 'select') return setTool('select');
  ui.selected = null; renderPanel(); // Echap ferme la carte d'inspection
}

// ---------- la main : prendre et deposer un villageois ----------

function liftHeld(id, wx, wy) {
  if (!sim.liftResident(id)) return;
  // un personnage dit sa phrase (celle de l'acte en cours) ; un moment du scenario peut la remplacer
  const r = sim.s.residents.find(x => x.id === id);
  const beat = sim.runStory('lift', null, { name: r.name }).find(b => b.line);
  const lines = sim.isCast(r) ? sayLines(r.name) : null;
  const cry = beat ? t(beat.line) : lines ? lines[sim.act() - 1] : pickText('hand.cries');
  ui.held = { id, wx, wy, cry };
  ui.selected = { kind: 'r', id };
  squeak(id);
  document.getElementById('toolHelp').textContent = t('hand.help');
}

// le batiment sous la main, s'il peut recevoir ce villageois
function dropTargetAt(wx, wy) {
  const hit = pick(wx, wy);
  if (!hit || hit.kind !== 'b') return null;
  const d = sim.def(sim.byId.get(hit.id));
  const r = ui.held && sim.s.residents.find(x => x.id === ui.held.id);
  return d.worker || d.storage || (d.beds && r && r.child) ? hit.id : null;
}

function dropHeld() {
  const { id, wx, wy } = ui.held;
  const target = ui.dropTarget;
  ui.held = null; ui.dropTarget = null;
  const r = sim.s.residents.find(x => x.id === id);
  if (target != null) {
    const b = sim.byId.get(target);
    const res = sim.assignResident(id, target);
    sim.dropResident(id, ...sim.doorOf(b));
    if (res.ok) {
      let msg = res.job === 'child' ? t('hand.to_play', { name: r.name }) : t('hand.assigned', { name: r.name, job: res.job });
      const other = res.replaced != null && sim.s.residents.find(x => x.id === res.replaced);
      if (other) msg += ' ' + t('hand.replaced', { name: other.name });
      toast(msg);
      muse(r);
    }
  } else {
    sim.dropResident(id, ...toTile(wx, wy + 14));
  }
  prev.delete(id);
  updateHelp();
}

// (son idee) le pouvoir de Muchu : 1 fois sur 5, le villageois depose ne sait pas d'ou lui vient l'idee.
// Une phrase par personnage et par acte (acte 1 leger, acte 2 et plus trouble) ; Muchu ne dit rien.
// Pip et Mortimer se tournent vers la maison de Muchu.
function muse(r) {
  if (r.name === 'Muchu' || Math.random() >= 0.2) return;
  const lines = textList('muse.' + (sim.isCast(r) && textList('muse.' + r.name).length ? r.name : 'other'));
  if (!lines.length) return;
  const home = sim.s.buildings.find(b => b.owner === 'muchu');
  ui.musing = { id: r.id, text: lines[Math.min(lines.length, sim.act()) - 1], until: performance.now() + 5000,
    faceX: ['Pip', 'Mortimer'].includes(r.name) && home ? (home.x + 1) * TW : null };
}

// un petit cri, plus ou moins aigu selon le villageois
let audio = null;
function squeak(id) {
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const now = audio.currentTime, o = audio.createOscillator(), g = audio.createGain();
    const base = 620 + (id * 137) % 380;
    o.type = 'triangle';
    o.frequency.setValueAtTime(base, now);
    o.frequency.exponentialRampToValueAtTime(base * 1.9, now + 0.09);
    o.frequency.exponentialRampToValueAtTime(base * 1.3, now + 0.2);
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(0.12, now + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
    o.connect(g).connect(audio.destination);
    o.start(now); o.stop(now + 0.25);
  } catch { /* pas de son : le jeu continue */ }
}

function updateGhost() {
  if (!ui.hoverTile) return;
  const [tx, ty] = ui.hoverTile;
  if (ui.tool === 'build') {
    const [w, h] = buildings[ui.buildType].size;
    const x = tx - Math.floor((w - 1) / 2), y = ty - Math.floor((h - 1) / 2);
    const c = sim.canPlace(ui.buildType, x, y);
    ui.ghost = { type: ui.buildType, x: c.len ? c.x : x, y, len: c.len, ok: c.ok, reason: c.reason };
  } else if (ui.tool === 'bury') {
    const c = sim.canPlace('memorial', tx, ty);
    ui.ghost = { type: 'memorial', x: tx, y: ty, ok: c.ok, reason: c.reason };
  } else if (ui.tool === 'dig' || ui.tool === 'fill') {
    const c = sim.canPlace(ui.tool, tx, ty);
    ui.ghost = { type: ui.tool, x: tx, y: ty, ok: c.ok, reason: c.reason };
  } else if (ui.moving) {
    const b = sim.byId.get(ui.moving);
    const x = tx - ui.grab[0], y = ty - ui.grab[1];
    const c = sim.canPlace(b.type, x, y, b.id);
    ui.ghost = { type: b.type, x: c.len ? c.x : x, y, len: c.len, ok: c.ok, reason: c.reason };
  } else ui.ghost = null;
}

// peindre un chemin en suivant la souris, sans sauter de case
function paint(e) {
  const tile = toTile(...toWorld(e.clientX, e.clientY));
  const from = drag.lastTile || tile;
  let [x, y] = from;
  paintTile(x, y, !drag.lastTile);
  while (x !== tile[0] || y !== tile[1]) {
    if (x !== tile[0]) x += Math.sign(tile[0] - x); else y += Math.sign(tile[1] - y);
    paintTile(x, y, false);
  }
  drag.lastTile = tile;
}

// une case peinte : chemin, effacement, ou petit chantier pour creuser / remblayer
function paintTile(x, y, first) {
  if (!sim.inBounds(x, y)) return;
  if (GROUNDS.includes(ui.tool)) return sim.paintGround(x, y, ui.tool);
  if (ui.tool === 'path') return sim.setPath(x, y, true);
  if (ui.tool === 'erase') { if (!sim.cancelEarthwork(x, y) && !sim.eraseDecor(x, y)) sim.setPath(x, y, false); return; }
  if (ui.tool === 'undecor') { // la case visee, ou la case du pied d'un arbre qui la cache (un arbre deborde vers le haut)
    sim.eraseDecor(x, y) || sim.eraseDecor(x, y + 1) || sim.eraseDecor(x, y + 2);
    return;
  }
  if (ui.tool === 'decor') {
    if (!first) return; // une case par clic : chaque piece coute du bois
    const res = sim.placeDecor(ui.decorKind, x, y);
    if (!res.ok && res.reason !== 'place.blocked') toast(t(res.reason));
    return;
  }
  const res = sim.build(ui.tool, x, y);
  if (!res.ok && first && res.reason !== 'place.blocked') toast(t(res.reason)); // seulement pour la premiere case
}

// ---------- clavier ----------

const keys = new Set();
addEventListener('keydown', e => {
  if (e.target.closest && e.target.closest('input, textarea')) return;
  keys.add(e.key.toLowerCase());
  if (cut) { // une cinematique : Espace ou Entree avance, Echap passe
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); nextCut(); }
    if (e.key === 'Escape') endCut();
    return;
  }
  if (e.key === 'F9') { e.preventDefault(); return ed ? closeEditor(false) : openEditor(); }
  if (ed) return edKey(e);
  if (e.key === ' ') { e.preventDefault(); setSpeed(ui.speed ? 0 : 1); }
  if (e.key === 'Escape' && !registryBox.hidden) { registryBox.hidden = true; return; }
  if (e.key === 'Escape') cancel();
  if (e.key === 'r' || e.key === 'R') return registryBox.hidden ? openRegistry() : (registryBox.hidden = true);
  if (e.key === '1') setTool('select');
  if (e.key === '3') setTool('path');
  if (e.key === '4') setTool('erase');
  if (e.key === '6') setTool('dig');
  if (e.key === '7') setTool('fill');
  if (e.key === '8') setTool('forest');
  if (e.key === '9') setTool('grass');
  if (e.key === '0') setTool('dirt');
  if (e.key === '5') document.getElementById('people').click();
  if (e.key === 'm' || e.key === 'M') soundBtn.click(); // couper la musique, meme pendant le bilan
  // raccourci de test cache : Maj+Y saute au printemps de l'an 2 (les barils)
  if (e.key === 'Y' && e.shiftKey) { sim.skipToYear(2); toast(t('debug.year2')); }
  // raccourci cache pour essayer la fin de l'acte 1 : le soir du jour 19, tout le monde en sante
  if (e.key === 'U' && e.shiftKey && sim.s.day < 19) { sim.s.day = 19; sim.s.dayTick = Math.floor(sim.dayTicks() * 0.9); for (const r of sim.s.residents) { r.health = 100; r.bedridden = false; } toast(t('debug.day19')); }
  if (e.key === '+' || e.key === '=') zoomAt(view.cssW / 2, view.cssH / 2, 1.15);
  if (e.key === '-') zoomAt(view.cssW / 2, view.cssH / 2, 1 / 1.15);
});
addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
addEventListener('blur', () => keys.clear());

function panKeys(dt) {
  const v = 600 * dt / view.zoom;
  if (keys.has('a') || keys.has('arrowleft')) view.camX -= v;
  if (keys.has('d') || keys.has('arrowright')) view.camX += v;
  if (keys.has('w') || keys.has('arrowup')) view.camY -= v;
  if (keys.has('s') || keys.has('arrowdown')) view.camY += v;
}

// ---------- panneau d'inspection ----------

const panel = document.getElementById('panel');
panel.addEventListener('change', e => {
  if (!e.target.classList.contains('jobSel')) return;
  const id = +e.target.dataset.for, r = sim.s.residents.find(x => x.id === id), v = e.target.value;
  const res = v === 'rest' ? sim.restResident(id) : sim.assignResident(id, +v);
  e.target.blur();
  if (res.ok && r) {
    let msg = res.job === 'child' ? t('hand.to_play', { name: r.name }) : t('hand.assigned', { name: r.name, job: res.job });
    const other = res.replaced != null && sim.s.residents.find(x => x.id === res.replaced);
    if (other) msg += ' ' + t('hand.replaced', { name: other.name });
    toast(msg);
  }
  renderPanel();
});
panel.addEventListener('click', e => {
  if (e.target.classList.contains('close')) { ui.selected = null; renderPanel(); return; }
  if (e.target.id === 'moveBtn' && ui.selected) startMove(ui.selected.id, null);
  const who = e.target.closest && e.target.closest('[data-rid]');
  if (who) { const r = sim.s.residents.find(x => x.id === +who.dataset.rid); if (r) goTo(r); return; }
  const bld = e.target.closest && e.target.closest('[data-bid]');
  if (bld) { ui.selected = { kind: 'b', id: +bld.dataset.bid }; renderPanel(); return; }
  if (e.target.id === 'demolishBtn' && ui.selected) {
    if (ui.demolish !== ui.selected.id) { ui.demolish = ui.selected.id; renderPanel(); return; }
    const res = sim.demolish(ui.selected.id);
    ui.demolish = null;
    if (res.ok) { ui.selected = null; toast(t(res.lost ? 'hand.demolished_lost' : 'hand.demolished', { n: res.lost })); }
    renderPanel(); return;
  }
  if (e.target.id === 'repairBtn' && ui.selected) { sim.repair(ui.selected.id); renderPanel(); return; }
  if (e.target.id === 'upgradeBtn' && ui.selected) { sim.upgrade(ui.selected.id); renderPanel(); return; }
  if (e.target.id === 'overtimeBtn' && ui.selected) {
    const b = sim.byId.get(ui.selected.id);
    if (b) sim.setOvertime(b.id, !b.overtime);
    renderPanel();
  }
  if (e.target.id === 'cropBtn' && ui.selected) {
    const b = sim.byId.get(ui.selected.id);
    if (b) sim.setCrop(b.id, b.crop === 'herbs' ? 'grain' : 'herbs');
    renderPanel();
  }
  if (e.target.id === 'sprayBtn' && ui.selected) {
    const b = sim.byId.get(ui.selected.id);
    if (b) sim.setSpray(b.id, !b.spray);
    renderPanel();
  }
});

function esc(s) { return String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]); }

function statusColor(key, alert) {
  if (alert || key === 'status.output_full' || key === 'status.storage_full' || key === 'res.stuck' || key === 'res.no_path') return '#e0705a';
  if (key === 'status.no_worker' || key === 'status.waiting_input') return '#e0a95a';
  if (key === 'status.working' || key.startsWith('res.')) return '#81d9cf';
  return '#7d8c88';
}

// Le menu Job d'un villageois : sans poste (porteur), ou un des postes du village.
function jobSelect(r) {
  const cap = x => x[0].toUpperCase() + x.slice(1);
  const posts = sim.s.buildings.filter(x => sim.def(x).worker && !x.site);
  const tip = sim.restJob(r) === 'sleeper' ? ` title="${esc(t('job.sleeper_tip'))}"` : ''; // (retour de jeu) Muchu : voulu, pas un bogue
  return `<select class="jobSel" data-for="${r.id}" aria-label="${esc(t('panel.job'))}"${tip}>` +
    `<option value="rest"${r.work == null ? ' selected' : ''}>${esc(cap(t('job.' + sim.restJob(r))))}</option>` +
    posts.map(x => {
      const w = sim.s.residents.find(y => y.work === x.id);
      return `<option value="${x.id}"${r.work === x.id ? ' selected' : ''}>${esc(t('building.' + x.type))} · ${esc(w ? w.name : t('panel.job_free'))}</option>`;
    }).join('') + `</select>`;
}

// (sa demande) une petite icone pour ce que fait chacun ; un point rouge garde l'alerte quand ca bloque
function doingIcon(r) {
  const st = r.status || '';
  const good = r.vars && r.vars.good;
  let key = st === 'res.asleep' || st === 'res.dozing' || st === 'res.going_home' || st === 'res.bedridden' ? null
    : (st === 'res.fetching' || st === 'res.delivering' || st === 'res.stuck') && icons[good] ? good
    : st === 'res.playing' ? 'child'
    : st === 'res.idle' || st === 'res.no_job' ? 'idle'
    : st === 'res.building' || st === 'res.going_to_build' ? 'woodcutter'
    : icons[r.job] ? r.job : 'idle';
  const sleepy = key == null ? `<span class="ico">${st === 'res.bedridden' ? '🛏️' : '💤'}</span>` : icon(key);
  const red = statusColor(r.status) === '#e0705a' ? `<span class="dot" style="background:#e0705a"></span>` : '';
  return sleepy + red;
}

// Le menu de population : qui fait quoi, qui n'a rien a faire.
function renderPeople() {
  const all = sim.s.residents.slice().sort((a, b) => a.name.localeCompare(b.name));
  let html = `<h2>${esc(t('people.title', { n: all.length }))}</h2>`;
  const beds = sim.beds(), sleepers = sim.sleepers();
  html += `<p class="${beds < sleepers ? 'warn' : 'muted'}">${esc(t('people.beds', { beds, n: sleepers }))} <span class="flavor">${esc(t('people.beds_flavor'))}</span></p>`;
  // un tableau : tout le monde, sa sante, ce qu'il fait, et son metier a changer sur place
  const order = r => (sim.isIdle(r) ? 0 : r.job === 'child' ? 2 : 1);
  all.sort((a, b) => order(a) - order(b) || a.name.localeCompare(b.name));
  const sick = rules.needs.sickBelow;
  html += `<table class="people"><tr><th></th><th>${esc(t('people.col.name'))}</th><th>${esc(t('people.col.health'))}</th><th>${esc(t('people.col.doing'))}</th><th>${esc(t('people.col.job'))}</th></tr>` +
    all.map(r => `<tr class="${sim.isIdle(r) ? 'idle' : ''}"><td><img src="art/villagers/idle/${lookOf(r)}.png" alt=""></td>` +
      `<td><button class="link" data-rid="${r.id}">${esc(r.name)}</button></td>` +
      `<td><span class="bar health" title="${Math.round(r.health)}"><i style="width:${r.health}%;${r.health < sick ? 'background:#b8c43a' : ''}"></i></span></td>` +
      `<td class="doing">${doingIcon(r)}${esc(t(r.status, r.vars))}</td>` +
      `<td>${jobSelect(r)}</td></tr>`).join('') + `</table>`;
  const empty = sim.s.buildings.filter(b => sim.def(b).worker && !b.site && !all.some(r => r.work === b.id));
  if (empty.length) html += `<p class="warn">${esc(t('people.nobody', { posts: empty.map(b => t('building.' + b.type).toLowerCase()).join(t('people.nobody_join')) }))}</p>`;
  if (sim.s.familyWaiting) html += `<p class="warn">${esc(t('night.family_waiting', sim.s.familyWaiting))}</p>`;
  else if (!sim.s.familyJoined) html += `<p class="muted flavor">${esc(t('people.family_later'))}</p>`;
  html += `<p class="muted">${esc(t('people.help'))}</p>`;
  return html;
}

// La carte d'inspection s'ouvre a cote de ce qu'on a clique, et le suit quand la vue bouge.
// Le menu Villagers et les details de ressources s'ouvrent a cote de la barre de droite.
function placePanel() {
  if (panel.hidden || !ui.selected) return;
  const sel = ui.selected, side = document.getElementById('side').getBoundingClientRect();
  let anchor = null;
  if (sel.kind === 'b' && sim.byId.get(sel.id)) {
    const box = buildingBox(sim, sim.byId.get(sel.id));
    anchor = { x: box.x, y: box.y, w: box.w };
  } else if (sel.kind === 'r') {
    const r = sim.s.residents.find(x => x.id === sel.id);
    if (r) { const p = residentPoint(r, ui.positions.get(r.id)); anchor = { x: p.x - 12, y: p.y - 30, w: 24 }; }
  } else if (sel.kind === 'ruin' && sim.s.ruins[sel.id]) {
    const ru = sim.s.ruins[sel.id];
    anchor = { x: ru.x * TW, y: ru.y * TH, w: ru.w * TW };
  }
  const pw = panel.offsetWidth, ph = panel.offsetHeight;
  // (sa demande) la fiche d'un villageois reste la ou on l'a ouverte : elle ne suit pas ses pas
  if (sel.kind === 'r' && sel.at) { panel.style.left = sel.at[0] + 'px'; panel.style.top = sel.at[1] + 'px'; return; }
  let left, top;
  if (anchor) {
    const sx = (anchor.x - view.camX) * view.zoom, sy = (anchor.y - view.camY) * view.zoom, sw = anchor.w * view.zoom;
    left = sx + sw + 14;
    if (left + pw > side.left - 10) left = sx - pw - 14; // pas de place a droite : a gauche
    top = sy;
  } else {
    left = side.left - pw - 12; top = side.top;
  }
  left = Math.max(document.getElementById('tools').getBoundingClientRect().right + 10, Math.min(left, side.left - pw - 10));
  const goal = document.getElementById('goal'); // (retour de jeu) ne jamais cacher l'objectif
  const under = goal && !goal.hidden && goal.offsetHeight ? goal.getBoundingClientRect().bottom + 8 : 70;
  top = Math.max(under, Math.min(top, innerHeight - ph - 48));
  panel.style.left = Math.round(left) + 'px'; panel.style.top = Math.round(top) + 'px';
  if (sel.kind === 'r' && anchor) sel.at = [Math.round(left), Math.round(top)];
}

function renderPanel() {
  const sel = ui.selected;
  if (sel && sel.kind === 'r' && !sim.s.residents.some(x => x.id === sel.id)) ui.selected = null;
  const b = sel && sel.kind === 'b' ? sim.byId.get(sel.id) : null;
  const r = sel && sel.kind === 'r' ? sim.s.residents.find(x => x.id === sel.id) : null;
  let html = '';
  if (b) {
    const d = sim.def(b);
    const key = b.alert ? b.alert.key : b.status;
    const owner = b.owner ? b.owner[0].toUpperCase() + b.owner.slice(1) : null;
    const title = b.past ? t(`memory.${b.tree}.title`) : b.type === 'memorial' ? t('panel.memorial', { name: b.name || '?' }) : owner ? t('panel.home', { name: owner }) : t('building.' + b.type);
    html += `<h2>${esc(title)}</h2>`;
    if (b.past) html += `<p class="memory">${esc(t(`memory.${b.tree}.note`))}</p>`; // la note de Mortimer
    if (b.site) html += `<small>${esc(t(b.upgrading ? 'panel.site_upgrade' : b.burnt ? 'panel.site_burnt' : b.derelict ? 'panel.site_derelict' : b.moved ? 'panel.site_moved' : b.type === 'memorial' ? 'panel.site_memorial' : 'panel.site'))}</small>`;
    if (key) html += `<div class="status"><span class="dot" style="background:${statusColor(key, b.alert)}"></span><span>${esc(t(key, b.vars))}</span></div>`;
    const goodsList = b.hold ? {} : b.site ? sim.siteCost(b) : { ...(d.input || {}), ...(d.output || {}), ...(d.storage || {}) };
    if (Object.keys(goodsList).length) {
      html += `<small>${esc(t('panel.inventory'))}</small>`;
      for (const [g, cap] of Object.entries(goodsList)) {
        const have = b.inv[g] || 0, coming = b.resIn[g] || 0;
        html += `<div class="row"><span>${esc(t('good.' + g))}</span><span class="bar">` +
          `<i style="width:${100 * have / cap}%;background:${goods[g].color}"></i>` +
          `<i style="width:${100 * coming / cap}%;background:${goods[g].color};opacity:.35"></i></span>` +
          `<span>${have} / ${cap}</span></div>`;
        if (coming) html += `<div class="muted" style="margin:-4px 0 4px 72px">${esc(t('panel.incoming', { qty: coming }))}</div>`;
      }
    }
    if (b.hold) {
      const cost = Object.entries(sim.siteCost(b)).map(([g, n]) => `${n} ${t('good.' + g)}`).join(', ');
      html += `<button id="repairBtn" class="spray">${esc(t('panel.repair', { cost }))}</button>`;
      html += `<p class="muted">${esc(t(b.derelict ? 'panel.derelict_help' : 'panel.repair_help'))}</p>`;
    } else if (b.site) {
      const pct = Math.round(100 * b.build / (sim.siteSeconds(b) * TICKS_PER_SECOND));
      html += `<div class="row"><span>${esc(t('panel.work'))}</span><span class="bar"><i style="width:${pct}%;background:#c9a24a"></i></span><span>${pct}%</span></div>`;
      html += `<p class="muted">${esc(t(b.moved ? 'panel.site_help_moved' : 'panel.site_help', { hour: rules.build.eveningHour }))}</p>`;
      html += `<button id="overtimeBtn" class="spray" aria-pressed="${b.overtime}">${esc(t(b.overtime ? 'panel.overtime_on' : 'panel.overtime_off'))}</button>`;
      html += `<p class="muted">${esc(t('panel.overtime_help', { n: rules.build.overtimeHealthPerHour }))}</p>`;
    } else if (d.beds) {
      html += `<p>${esc(t('panel.beds', { n: d.beds }))}</p>`;
      if (b.tier === 2) html += `<p class="muted">${esc(t('panel.upgraded'))}</p>`;
      else if (b.type === 'hut' && sim.tier() >= 2) { // (palier 2) ameliorer sur place
        const cost = Object.entries(rules.tier2.upgrade).map(([g, n]) => `${n} ${t('good.' + g)}`).join(', ');
        html += `<button id="upgradeBtn" class="spray">${esc(t('panel.upgrade', { cost }))}</button>`;
        html += `<p class="muted">${esc(t('panel.upgrade_help'))}</p>`;
      }
    }
    if (d.farm && !b.site) {
      html += `<button id="cropBtn" class="spray" aria-pressed="${b.crop === 'herbs'}">${esc(t(b.crop === 'herbs' ? 'panel.crop_herbs' : 'panel.crop_grain'))}</button>`;
      html += `<p class="muted">${esc(t('panel.crop_help'))}</p>`;
    }
    if (d.care) html += `<p class="muted">${esc(t('panel.care_help', { n: d.care, heal: rules.care.heal }))}</p>`;
    if (d.farm) {
      html += `<div class="row"><span>${esc(t('panel.fertility'))}</span><span class="bar"><i style="width:${b.fert}%;background:${b.fert < 40 ? '#b39a6a' : '#7d8f3a'}"></i></span><span>${b.fert}%</span></div>`;
      html += `<p class="muted">${esc(t('panel.yield', { n: Math.round(100 * sim.yieldOf(b)) }))}</p>`;
      if (sim.barrelsOpen()) {
        html += `<button id="sprayBtn" class="spray" aria-pressed="${b.spray}">${esc(t(b.spray ? 'panel.spray_on' : 'panel.spray_off'))}</button>`;
        html += `<p class="muted">${esc(t('panel.spray_help', { bonus: Math.round(100 * rules.field.sprayBonus * Math.pow(rules.field.resistance, b.doses)) }))}</p>`;
      }
    }
    if (d.well) {
      const w = Math.round(sim.waterOf(b));
      html += `<p class="${w > rules.needs.dirtyFrom ? 'warn' : ''}">${esc(w > rules.needs.dirtyFrom ? t('panel.water', { n: w }) : t('panel.water_clean'))}</p>`;
    }
    const workers = sim.s.residents.filter(x => x.work === b.id);
    if (workers.length) html += `<small>${esc(t('panel.workers'))}</small><ul>${workers.map(w => `<li>${esc(w.name)} · ${esc(t(w.status, w.vars))}</li>`).join('')}</ul>`;
    if (!b.owner && b.type !== 'memorial') html += `<button id="moveBtn">${esc(t('panel.move'))}</button>`; // une maison de personnage et un arbre du souvenir ne bougent pas
    // (sa demande) demolir, avec un 2e clic pour confirmer
    if (!sim.canDemolish(b)) {
      const sure = ui.demolish === b.id;
      const back = b.site ? '' : Object.entries(sim.def(b).cost || {}).filter(([, n]) => n >= 2).map(([g, n]) => `${Math.floor(n / 2)} ${t('good.' + g)}`).join(', ');
      html += `<button id="demolishBtn" class="danger">${esc(t(sure ? 'panel.demolish_sure' : 'panel.demolish'))}</button>`;
      if (sure) html += `<p class="muted">${esc(t(back ? 'panel.demolish_help' : 'panel.demolish_help_free', { back }))}</p>`;
    }
  } else if (sel && sel.kind === 'kpi') {
    html += renderKpi(sel.id);
  } else if (sel && sel.kind === 'pop') {
    html += renderPeople();
  } else if (sel && sel.kind === 'ruin' && sim.s.ruins[sel.id]) {
    html += `<h2>${esc(t('ruin.title'))}</h2><p>${esc(t('ruin.text'))}</p><p class="muted">${esc(t('ruin.help'))}</p>`;
  } else if (r) {
    html += `<h2>${esc(r.name)}</h2><small>${esc(t('job.' + r.job))} · ${esc(t('kind.' + r.kind + (r.child ? '_child' : '')))}</small>`;
    html += `<div class="status"><span class="dot" style="background:${statusColor(r.status)}"></span><span>${esc(t(r.status, r.vars))}</span></div>`;
    if (r.carry) html += `<p>${esc(t('panel.carrying'))} : ${r.carry.qty} ${esc(t('good.' + r.carry.good))}</p>`;
    html += `<div class="row"><span>${esc(t('panel.health'))}</span><span class="bar health"><i style="width:${r.health}%;${r.health < rules.needs.sickBelow ? 'background:#b8c43a' : ''}"></i></span><span>${Math.round(r.health)}</span></div>`;
    if (r.health < rules.needs.sickBelow) html += `<p class="warn">${esc(t('panel.sick'))}</p>`;
    html += `<div class="row"><span>${esc(t('panel.job'))}</span>${jobSelect(r)}</div>`; // le metier, a changer a la main
  }
  if (html) html = `<button class="close" aria-label="Close">×</button>` + html;
  if (document.activeElement && document.activeElement.classList.contains('jobSel') && html.includes('jobSel')) return; // le menu Job est ouvert : on n'y touche pas
  panel.classList.toggle('wide', !!sel && sel.kind === 'pop');
  if (panel.innerHTML !== html) panel.innerHTML = html;
  panel.hidden = !html;
}

// ---------- boucle ----------

let last = performance.now(), acc = 0, panelTimer = 0;
const prev = new Map();
// ---------- l'editeur de carte (cache : F9) ----------
// On peint la carte de depart elle-meme ; le jeu la reconstruit a chaque changement, donc on voit le vrai resultat.
// Le brouillon reste dans le navigateur ; Export telecharge map.json (a m'envoyer).
const EDIT_KEY = 'after-us-editor-map';
const ED_BRUSHES = [['water', 'art/ground/water_shallow.jpg'], ['land', 'art/ground/grass.jpg'], ['forest', 'art/ground/forest.jpg'], ['grass', 'art/ground/grass.jpg'], ['dirt', 'art/ground/dirt.jpg'], ['meadow', 'art/ground/meadow.jpg'], ['ochre', 'art/ground/ochre.jpg'], ['sand', 'art/ground/sand.jpg'], ['asphalt', 'art/ground/asphalt.jpg'], ['path', 'art/ground/dirt.jpg'], ['unpath', 'art/ground/grass.jpg'], ['trees', 'art/trees/spruce.png'], ['cut', 'art/ground/dirt.jpg'], ['block', 'art/ground/asphalt.jpg'], ['void', '']];
let ed = null; // { map, tool, kind, radius, undo, back, down, dirty, built, grab, lastTile }
document.getElementById('editorBtn').onclick = () => (ed ? closeEditor(false) : openEditor());
const edBox = document.createElement('aside');
edBox.id = 'editor'; edBox.hidden = true;
document.body.append(edBox);

function openEditor() {
  let m = null;
  try { m = JSON.parse(localStorage.getItem(EDIT_KEY)); } catch { /* pas de brouillon */ }
  ed = { map: m && m.width ? m : editableMap(defs, startMap), tool: 'water', kind: null, radius: 1, undo: [], back: sim, down: false, dirty: false, built: 0, grab: null, lastTile: null };
  ui.selected = null; ui.held = null;
  document.body.classList.add('editing'); ui.editing = true;
  edRebuild(); renderEditor(); centerCamera();
  toast(t('editor.opened'));
}
function closeEditor(play) {
  if (!ed) return;
  if (play && sim.unplaced.length) return toast(t('editor.unplaced_first'));
  if (play) { startMap = ed.map; setScenery(startMap); ed = null; newVillage(); toast(t('editor.playing')); }
  else { sim = ed.back; setScenery(startMap); ed = null; resetView(); }
  document.body.classList.remove('editing'); ui.editing = false; edInfoEl.hidden = true;
  edBox.hidden = true; updateHelp();
}
// reconstruire la partie a partir de la carte ; false si la carte ne tient pas (un batiment mal place)
function edRebuild() {
  try {
    sim = Sim.newGame(defs, ed.map, true);
    setScenery(ed.map);
    ed.dirty = false; ed.built = performance.now(); ui.positions.clear();
    renderWaiting();
    try { localStorage.setItem(EDIT_KEY, JSON.stringify(ed.map)); } catch { /* en memoire seulement */ }
    return true;
  } catch (err) { return err; }
}
// la carte tient-elle ? (verifier coute 1 ms ; redessiner coute plus, on le fait moins souvent)
function edFits() { try { return Sim.newGame(defs, ed.map, true).unplaced.length <= sim.unplaced.length; } catch { return false; } }
function edSnapshot() { ed.undo.push(JSON.stringify(ed.map)); if (ed.undo.length > 60) ed.undo.shift(); }
function edUndo() {
  if (!ed.undo.length) return toast(t('editor.nothing_to_undo'));
  const size = ed.map.width + 'x' + ed.map.height;
  ed.map = JSON.parse(ed.undo.pop()); edRebuild();
  if (size !== ed.map.width + 'x' + ed.map.height) renderEditor();
}
function edTile() { return ui.hoverTile || [0, 0]; }
// un coup de pinceau suit la souris sans trous : on remplit les cases entre la derniere et la nouvelle
function edApply(first) {
  const [x, y] = edTile();
  const k = x + ',' + y;
  if (!first && k === ed.lastTile) return;
  const from = !first && ed.lastTile ? ed.lastTile.split(',').map(Number) : [x, y];
  ed.lastTile = k;
  const steps = Math.max(Math.abs(x - from[0]), Math.abs(y - from[1]), 1);
  for (let i = first ? steps : 1; i <= steps; i++) {
    edApplyAt(Math.round(from[0] + (x - from[0]) * i / steps), Math.round(from[1] + (y - from[1]) * i / steps), first);
  }
}
function edApplyAt(x, y, first) {
  if (x < 0 || y < 0 || x >= ed.map.width || y >= ed.map.height) return;
  const m = ed.map, tool = ed.tool;
  if (tool === 'water' || tool === 'land' || tool === 'block' || tool === 'void') {
    // l'eau change les chemins : un coup qui casserait un batiment (porte noyee...) est annule
    const keep = JSON.stringify(m.terrain) + '\n' + JSON.stringify(m.treeRows);
    if (edPaint(m, sim, tool, x, y, ed.radius - 1) && !edFits()) {
      const [tr, trees] = keep.split('\n');
      m.terrain = JSON.parse(tr); m.treeRows = JSON.parse(trees);
      if (first) toast(t('editor.refused'));
    } else ed.dirty = true;
    return;
  }
  if (ED_BRUSHES.some(b => b[0] === tool)) { if (edPaint(m, sim, tool, x, y, ed.radius - 1)) ed.dirty = true; return; }
  if (tool === 'erase') { if (eraseAt(m, x, y, defs)) ed.dirty = true; return; }
  if (tool === 'derelict') { // (sa demande) delabre au depart, ou plus ; pas les maisons des personnages ni les arbres
    if (!first) return;
    const i = mapBuildingAt(m, defs, x, y), mb = i >= 0 && m.buildings[i];
    if (mb && !mb.owner && mb.type !== 'memorial') { if (mb.derelict) delete mb.derelict; else mb.derelict = true; ed.dirty = true; }
    return;
  }
  if (!first) return;
  if (tool === 'obstacle') { placeObstacle(m, ed.kind, x, y); ed.dirty = true; }
  if (tool === 'decor') { placeDecor(m, ed.kind, x, y); ed.dirty = true; }
  if (tool === 'building') {
    const sp = sim.defs.buildings[ed.kind].spansWater && sim.bridgeSpan(x, y); // le pont va d'une rive a l'autre
    addBuilding(m, ed.kind, sp ? sp.x : x, y); if (sp) m.buildings[m.buildings.length - 1].len = sp.len;
    ed.dirty = true;
  }
  if (tool === 'home') { addBuilding(m, 'hut', x, y); m.buildings[m.buildings.length - 1].owner = ed.kind; ed.dirty = true; }
  if (tool === 'memorial') { addBuilding(m, 'memorial', x, y); m.buildings[m.buildings.length - 1].tree = ed.kind; ed.dirty = true; }
  if (tool === 'border') { placeBorder(m, ed.kind, x, y); ed.dirty = true; }
}
function edDown() {
  edSnapshot(); ed.down = true; ed.lastTile = null;
  if (ed.tool === 'pan') { // l'outil Look around : glisser = se promener sur la carte
    ed.undo.pop(); ed.down = false;
    drag = { button: 1, sx: lastPointer.x, sy: lastPointer.y, camX: view.camX, camY: view.camY, moved: false, lastTile: null, resident: null };
    return;
  }
  if (ed.tool === 'move') {
    const [x, y] = edTile();
    ed.grab = grabAt(ed.map, defs, x, y);
    if (!ed.grab) { // rien a attraper : la main deplace la vue
      ed.undo.pop(); ed.down = false;
      drag = { button: 1, sx: lastPointer.x, sy: lastPointer.y, camX: view.camX, camY: view.camY, moved: false, lastTile: null, resident: null };
    }
    return;
  }
  edApply(true);
}
// (sa demande) dans l'editeur, ce qui est sous la souris : quel batiment, a qui la maison, l'arbre de qui, qui y travaille
const edInfoEl = document.getElementById('edInfo');
const cap = n => n ? n[0].toUpperCase() + n.slice(1) : '';
function edInfoLines(x, y) {
  const m = ed.map, g = grabAt(m, defs, x, y);
  if (!g) return null;
  if (g.kind === 'obstacle') return [t('editor.obstacle.' + m.obstacles[g.i][0]), t('editor.info.obstacle')];
  if (g.kind === 'decor') return [t('editor.decor.' + m.decor[g.i][0]), t(RIVER[m.decor[g.i][0]] ? 'editor.info.river' : SMALL[m.decor[g.i][0]] ? 'editor.info.small' : 'editor.info.decor')];
  if (g.kind === 'border') return [t('editor.border.' + m.borders[g.i][0]), t('editor.info.border')];
  const b = m.buildings[g.i];
  if (b.type === 'memorial') return [t('building.memorial'), b.tree ? t(`memory.${b.tree}.title`) : ''].filter(Boolean);
  const lines = [t('building.' + b.type)];
  if (b.owner) lines.push(t('editor.info.home', { name: cap(b.owner) }));
  if (defs.buildings[b.type]?.worker) {
    const names = (m.residents || []).filter(r => r.work === g.i).map(r => r.name);
    lines.push(names.length ? t('editor.info.workers', { names: names.join(', ') }) : t('editor.info.nobody'));
  }
  return lines;
}
function edShowInfo(e) {
  const [x, y] = toTile(...toWorld(e.clientX, e.clientY));
  const lines = ed.down && ed.tool !== 'move' ? null : edInfoLines(x, y);
  edInfoEl.hidden = !lines;
  if (!lines) return;
  edInfoEl.replaceChildren();
  lines.forEach((l, i) => { const el = document.createElement(i ? 'div' : 'b'); el.textContent = l; edInfoEl.append(el); });
  edInfoEl.style.left = (e.clientX + 16) + 'px'; edInfoEl.style.top = (e.clientY + 16) + 'px';
}
function edMove() {
  if (ed.tool !== 'move') return edApply(false);
  const [x, y] = edTile(), k = x + ',' + y;
  if (k === ed.lastTile) return;
  ed.lastTile = k;
  moveGrabbed(ed.map, ed.grab, x, y);
  edRebuild(); // la ou il ne tient pas, il devient rouge : on voit pourquoi dans le panneau
}
function edUp() {
  ed.down = false; ed.grab = null;
  if (ed.dirty) {
    const r = edRebuild();
    if (r !== true) { toast(t('editor.refused')); edUndo(); return; }
  }
  if (ed.undo.length && ed.undo[ed.undo.length - 1] === JSON.stringify(ed.map)) ed.undo.pop(); // rien n'a change
}
function edKey(e) {
  if ((e.ctrlKey || e.metaKey) && (e.key === 'z' || e.key === 'Z')) { e.preventDefault(); return edUndo(); }
  if (e.key === '[') { ed.radius = Math.max(1, ed.radius - 1); renderEditor(); }
  if (e.key === ']') { ed.radius = Math.min(5, ed.radius + 1); renderEditor(); }
  if (e.key === '+' || e.key === '=') zoomAt(view.cssW / 2, view.cssH / 2, 1.15);
  if (e.key === '-') zoomAt(view.cssW / 2, view.cssH / 2, 1 / 1.15);
}
function edExport() {
  const blob = new Blob([mapToJson(ed.map)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = 'map.json';
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  toast(t(sim.unplaced.length ? 'editor.exported_waiting' : 'editor.exported'));
}
let edBlankArmed = 0;
function edBlank() {
  const w = Math.max(20, Math.min(120, +document.getElementById('edW').value || 60));
  const h = Math.max(20, Math.min(120, +document.getElementById('edH').value || 72));
  if (performance.now() - edBlankArmed > 3000) { edBlankArmed = performance.now(); return toast(t('editor.confirm_blank', { w, h })); }
  edBlankArmed = 0;
  edSnapshot(); ed.map = blankMap(ed.map, w, h); edRebuild(); renderEditor(); centerCamera();
  toast(t('editor.blank_done'));
}
// (pour sa carte 11) ouvrir un map.json du PC dans l'editeur ; Ctrl+Z revient en arriere
function edImport() {
  const input = document.createElement('input');
  input.type = 'file'; input.accept = '.json,application/json';
  input.onchange = async () => {
    const f = input.files && input.files[0];
    if (!f) return;
    try {
      const m = JSON.parse(await f.text());
      if (!m.width || !m.height || !Array.isArray(m.terrain)) throw new Error('not a map');
      edSnapshot(); ed.map = editableMap(defs, m); edRebuild(); renderEditor(); centerCamera();
      toast(t('editor.import_done', { name: f.name }));
    } catch { toast(t('editor.import_bad')); }
  };
  input.click();
}
let edResetArmed = 0;
function edReset() {
  if (performance.now() - edResetArmed > 3000) { edResetArmed = performance.now(); return toast(t('editor.confirm_reset')); }
  edSnapshot(); ed.map = editableMap(defs, map); edRebuild(); renderEditor(); toast(t('editor.reset_done'));
}
const blockedByMap = (x, y) => ed.map.terrain[y][x] === '#';
// le contour du pinceau sous la souris
function drawBrush() {
  const [x, y] = edTile();
  ctx.save();
  ctx.strokeStyle = 'rgba(230, 80, 60, 0.7)'; ctx.lineWidth = 1.5 / view.zoom;
  ed.map.terrain.forEach((row, ty) => { for (let tx = row.indexOf('#'); tx >= 0; tx = row.indexOf('#', tx + 1)) {
    ctx.beginPath(); ctx.moveTo(tx * TW + 6, ty * TH + 6); ctx.lineTo((tx + 1) * TW - 6, (ty + 1) * TH - 6);
    ctx.moveTo((tx + 1) * TW - 6, ty * TH + 6); ctx.lineTo(tx * TW + 6, (ty + 1) * TH - 6); ctx.stroke();
  } });
  for (const u of sim.unplaced || []) {
    const [w, hh] = buildings[u.type].size || [1, 1];
    ctx.fillStyle = 'rgba(200, 40, 30, 0.35)'; ctx.strokeStyle = 'rgba(255, 90, 70, 0.95)'; ctx.lineWidth = 2 / view.zoom;
    ctx.fillRect(u.x * TW, u.y * TH, w * TW, hh * TH); ctx.strokeRect(u.x * TW, u.y * TH, w * TW, hh * TH);
    ctx.fillStyle = '#fff'; ctx.font = `${12 / Math.max(0.6, view.zoom)}px sans-serif`;
    ctx.fillText(t('building.' + u.type), u.x * TW + 4, u.y * TH + 14);
  }
  // l'apercu du coup de pinceau en cours (le vrai dessin vient au relachement)
  if (ed.dirty) {
    const m = ed.map, G = { f: 'rgba(40, 52, 20, 0.6)', g: 'rgba(130, 150, 60, 0.6)', d: 'rgba(150, 105, 60, 0.6)', m: 'rgba(120, 160, 70, 0.6)', o: 'rgba(170, 130, 60, 0.6)', s: 'rgba(200, 180, 130, 0.6)', a: 'rgba(90, 95, 85, 0.6)' };
    for (let ty = 0; ty < m.height; ty++) {
      const tr = m.terrain[ty], sr = sim.s.terrain[ty], gr = m.groundRows[ty], trees = m.treeRows[ty];
      for (let tx = 0; tx < m.width; tx++) {
        let c = null;
        const same = tr[tx] === sr[tx] || (sr[tx] === '#' && tr[tx] === '.' && !blockedByMap(tx, ty));
        if (!same) c = tr[tx] === '~' ? 'rgba(40, 110, 140, 0.75)' : tr[tx] === 'V' ? 'rgba(8, 12, 14, 0.95)' : tr[tx] === '#' ? 'rgba(170, 50, 40, 0.6)' : 'rgba(120, 130, 70, 0.75)';
        else if ((trees[tx] === 'T') !== (sim.s.trees[tx + ',' + ty] != null)) c = trees[tx] === 'T' ? 'rgba(20, 60, 30, 0.7)' : 'rgba(150, 120, 80, 0.5)';
        else if (gr[tx] !== ({ grass: 'g', dirt: 'd', meadow: 'm', ochre: 'o', sand: 's', asphalt: 'a' }[sim.s.ground[tx + ',' + ty]] || 'f')) c = G[gr[tx]];
        if (c) { ctx.fillStyle = c; ctx.fillRect(tx * TW, ty * TH, TW, TH); }
      }
    }
  }
  ctx.strokeStyle = 'rgba(255, 236, 190, 0.9)'; ctx.lineWidth = 1.5 / view.zoom;
  if (ED_BRUSHES.some(b => b[0] === ed.tool)) {
    const r = ed.radius - 0.5;
    ctx.beginPath(); ctx.ellipse((x + 0.5) * TW, (y + 0.5) * TH, r * TW, r * TH, 0, 0, Math.PI * 2); ctx.stroke();
  } else {
    if (ed.tool === 'border') ctx.strokeRect((x - 4) * TW, (y - 2) * TH, 9 * TW, 3 * TH);
    else if (ed.tool === 'building' || ed.tool === 'home' || ed.tool === 'memorial') { const [w, hh] = buildings[ed.tool === 'building' ? ed.kind : ed.tool === 'home' ? 'hut' : 'memorial'].size || [1, 1]; const sp = ed.tool === 'building' && buildings[ed.kind].spansWater && sim.bridgeSpan(x, y); if (sp) ctx.strokeRect(sp.x * TW, y * TH, sp.len * TW, hh * TH); else ctx.strokeRect(x * TW, y * TH, w * TW, hh * TH); }
    else if (ed.tool !== 'pan') { const w = ed.tool === 'obstacle' ? OBSTACLE_WIDTH[ed.kind] || 1 : 1; ctx.strokeRect((x - Math.floor((w - 1) / 2)) * TW, y * TH, w * TW, TH); }
  }
  ctx.restore();
}
// les batiments qui ne tiennent pas ou ils sont (en rouge sur la carte)
function renderWaiting() {
  const box = document.getElementById('edWaiting');
  if (!box) return;
  const list = sim.unplaced || [];
  box.innerHTML = list.length ? `<p class="warn">${esc(t('editor.waiting'))}</p><ul>${list.map(u => `<li>${esc(t('building.' + u.type))} · ${esc(t(u.reason))}</li>`).join('')}</ul>` : '';
}
function renderEditor() {
  // pic : une texture (sol), une image, ou un symbole
  const btn = (tool, kind, pic, label) => {
    const on = ed.tool === tool && (kind == null || ed.kind === kind);
    const art = pic.tex ? `<i class="swatch" style="background-image:url('${pic.tex}')"></i>` : pic.img ? `<img src="${pic.img}" alt="">` : `<i class="swatch">${pic.mark}</i>`;
    return `<button data-edtool="${tool}" ${kind ? `data-kind="${kind}"` : ''} aria-pressed="${on}">${art}<span>${esc(label)}</span></button>`;
  };
  let h = `<h2>${esc(t('editor.title'))}</h2><p class="muted">${esc(t('editor.help'))}</p><div class="actions">`;
  h += `<button data-ed="play">${esc(t('editor.play'))}</button><button data-ed="back">${esc(t('editor.back'))}</button>`;
  h += `<button data-ed="undo">${esc(t('editor.undo'))}</button><button data-ed="export">${esc(t('editor.export'))}</button><button data-ed="import">${esc(t('editor.import'))}</button>`;
  h += `<button data-ed="reset" class="muted">${esc(t('editor.reset'))}</button></div>`;
  h += `<div class="blank"><small>${esc(t('editor.blank_size'))}</small><input id="edW" type="number" min="20" max="120" value="${ed.map.width}"> × <input id="edH" type="number" min="20" max="120" value="${Math.max(ed.map.height, 72)}"><button data-ed="blank">${esc(t('editor.blank'))}</button></div>`;
  h += `<button data-ed="autoborder" aria-pressed="${ed.map.autoBorder !== false}">${esc(t(ed.map.autoBorder !== false ? 'editor.autoborder_on' : 'editor.autoborder_off'))}</button>`;
  h += `<div id="edWaiting"></div>`;
  h += `<small>${esc(t('editor.brushes'))}</small><div class="grid">${ED_BRUSHES.map(([tool, img]) => btn(tool, null, !img ? { mark: '⬛' } : img.endsWith('.png') ? { img } : { tex: img }, t('editor.tool.' + tool))).join('')}</div>`;
  h += `<div class="sizes"><small>${esc(t('editor.size'))}</small>${[1, 2, 3, 4, 5].map(n => `<button data-size="${n}" aria-pressed="${ed.radius === n}">${n}</button>`).join('')}</div>`;
  h += `<small>${esc(t('editor.tools'))}</small><div class="grid">`;
  h += btn('pan', null, { mark: '🧭' }, t('editor.tool.pan'));
  h += btn('move', null, { mark: '✋' }, t('editor.tool.move'));
  h += btn('erase', null, { mark: '✖' }, t('editor.tool.erase'));
  h += btn('derelict', null, { mark: '🏚' }, t('editor.tool.derelict'));
  h += `</div><small>${esc(t('editor.buildings'))}</small><div class="grid">`;
  h += Object.keys(buildings).filter(k => !buildings[k].earthwork && !buildings[k].hidden && buildings[k].look?.sprite)
    .map(k => btn('building', k, { img: buildings[k].look.sprite }, t('building.' + k))).join('');
  // (sa demande : tout l'art) les maisons des personnages et les arbres de leurs proches
  h += Object.entries(buildings.hut.look.homes || {}).map(([who, l]) => btn('home', who, { img: l.sprite }, t('editor.info.home_short', { name: cap(who) }))).join('');
  h += Object.keys(buildings.memorial.look.trees || {}).filter(k => t(`memory.${k}.title`) !== `memory.${k}.title`).map(k => btn('memorial', k, { img: `art/memorials/${k}.png` }, t(`memory.${k}.title`))).join('');
  h += `</div><small>${esc(t('editor.things'))}</small><div class="grid">`;
  h += DECOR_KINDS.map(k => btn('decor', k, { img: `art/trees/${k}_summer.png` }, t('editor.decor.' + k))).join('');
  h += `</div><small>${esc(t('editor.small'))}</small><div class="grid">`;
  h += Object.keys(SMALL).map(k => btn('decor', k, { img: smallSrc(k) }, t('editor.decor.' + k))).join('');
  h += `</div><small>${esc(t('editor.river'))}</small><div class="grid">`;
  h += Object.keys(RIVER).map(k => btn('decor', k, { img: `art/river/${k}.png` }, t('editor.decor.' + k))).join('');
  h += `</div><small>${esc(t('editor.borders'))}</small><div class="grid">`;
  h += BORDER_KINDS.map(k => btn('border', k, { img: `art/borders/${k}.png` }, t('editor.border.' + k))).join('');
  h += `</div><small>${esc(t('editor.obstacles'))}</small><div class="grid">`;
  h += Object.keys(OBSTACLE_WIDTH).map(k => btn('obstacle', k, { img: `art/obstacles/${k}.png` }, t('editor.obstacle.' + k))).join('');
  h += `</div>`;
  edBox.innerHTML = h; edBox.hidden = false;
  renderWaiting();
  document.getElementById('toolHelp').textContent = t('editor.hint');
}
edBox.addEventListener('click', e => {
  const b = e.target.closest('button');
  if (!b || !ed) return;
  if (b.dataset.edtool) { ed.tool = b.dataset.edtool; ed.kind = b.dataset.kind || null; renderEditor(); }
  if (b.dataset.size) { ed.radius = +b.dataset.size; renderEditor(); }
  const act = b.dataset.ed;
  if (act === 'undo') edUndo();
  if (act === 'export') edExport();
  if (act === 'import') edImport();
  if (act === 'play') closeEditor(true);
  if (act === 'back') closeEditor(false);
  if (act === 'reset') edReset();
  if (act === 'blank') edBlank();
  if (act === 'autoborder') { edSnapshot(); ed.map.autoBorder = ed.map.autoBorder === false; edRebuild(); renderEditor(); }
});

// Mini tutoriel : un seul objectif, qui s'efface une fois atteint
const goalEl = document.getElementById('goal');
let goalDoneAt = null;
function updateGoal(now) {
  const g = sim.s.firstGrain;
  if (!g) {
    goalDoneAt = null; goalEl.classList.remove('faded', 'done');
    const c = grainCarrier();
    goalEl.textContent = c ? t('goal.first_grain_follow', { name: c.name }) : t('goal.first_grain');
    goalEl.hidden = !!ed;
    return;
  }
  if (goalDoneAt === null) goalDoneAt = sim.s.day === g.day ? now : -1e9; // une vieille partie : deja fait, rien a montrer
  goalEl.textContent = t('goal.first_grain_done', { name: g.name });
  goalEl.classList.add('done');
  goalEl.classList.toggle('faded', now - goalDoneAt > 20000);
}
// celui qui porte du grain vers le moulin (le tutoriel le montre d'un cercle)
function grainCarrier() {
  return sim.s.residents.find(r => r.task && r.task.good === 'grain' && sim.byId.get(r.task.dst)?.type === 'mill');
}
function drawGoalRing(now) {
  if (sim.s.firstGrain || ed) return;
  const c = grainCarrier();
  if (!c) return;
  const p = residentPoint(c, ui.positions.get(c.id)), k = 1 + 0.15 * Math.sin(now / 200);
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 220, 120, 0.95)'; ctx.lineWidth = 2.5 / view.zoom;
  ctx.beginPath(); ctx.ellipse(p.x, p.y + 2, 16 * k, 8 * k, 0, 0, Math.PI * 2); ctx.stroke();
  ctx.restore();
}
// cliquer l'objectif amene la vue sur le porteur
goalEl.onclick = () => {
  const c = grainCarrier();
  if (!c) return;
  const p = residentPoint(c, ui.positions.get(c.id));
  view.camX = p.x - view.cssW / 2 / view.zoom; view.camY = p.y - view.cssH / 2 / view.zoom;
};

// l'ecran titre (son panorama) : le temps attend qu'on commence
let titleUp = true;
document.getElementById('titleBegin').onclick = () => {
  titleUp = false; document.getElementById('title').hidden = true;
  if (sim.s.day === 1 && !sim.s.story.act1) { sim.s.story.act1 = 1; startStory(); } // une nouvelle partie
};

function frame(now) {
  updateGoal(now);
  const dt = Math.min(0.25, (now - last) / 1000);
  last = now;
  panKeys(dt);
  acc += dt * 1000 * ui.speed;
  let steps = 0;
  if (sim.s.report || sim.s.over || ed || titleUp || introUp) acc = 0; // la nuit (ou l'editeur) : le temps ne passe pas
  if (ed && ed.dirty && !ed.down) edRebuild(); // redessiner coute cher : a la fin du coup de pinceau (un apercu le montre en attendant)
  while (acc >= STEP_MS && steps < 40) {
    for (const r of sim.s.residents) prev.set(r.id, [r.x, r.y]);
    sim.tick();
    acc -= STEP_MS; steps++;
  }
  if (steps === 40) acc = 0;
  // position entre deux pas de simulation, pour un mouvement fluide
  const a = ui.speed ? acc / STEP_MS : 1;
  for (const r of sim.s.residents) {
    const p = prev.get(r.id) || [r.x, r.y];
    const far = Math.abs(p[0] - r.x) > 1.5 || Math.abs(p[1] - r.y) > 1.5;
    ui.positions.set(r.id, far ? { x: r.x, y: r.y } : { x: p[0] + (r.x - p[0]) * a, y: p[1] + (r.y - p[1]) * a });
  }
  if (ui.selected && ui.selected.kind === 'b' && !sim.byId.get(ui.selected.id)) ui.selected = null;
  if (ui.selected && ui.selected.kind === 'ruin' && !sim.s.ruins[ui.selected.id]) ui.selected = null;
  document.getElementById('people').setAttribute('aria-pressed', String(!!ui.selected && ui.selected.kind === 'pop'));
  const lim = ed ? null : cameraBounds(sim); // hors de l'editeur : pas de bord d'univers visible
  if (lim) {
    const w = view.cssW / view.zoom, h = view.cssH / view.zoom;
    view.camX = w >= lim.x1 - lim.x0 ? (lim.x0 + lim.x1 - w) / 2 : Math.max(lim.x0, Math.min(lim.x1 - w, view.camX));
    view.camY = h >= lim.y1 - lim.y0 ? (lim.y0 + lim.y1 - h) / 2 : Math.max(lim.y0, Math.min(lim.y1 - h, view.camY));
  }
  ctx.setTransform(view.dpr * view.zoom, 0, 0, view.dpr * view.zoom, -view.camX * view.dpr * view.zoom, -view.camY * view.dpr * view.zoom);
  drawWorld(ctx, sim, view, ui, now);
  if (ed) drawBrush();
  drawGoalRing(now);
  const c = sim.clock();
  // le soir tombe : un voile qui fonce a partir de 17 h
  const dusk = Math.max(0, Math.min(1, (c.hour + c.minute / 60 - 17) / 3));
  if (dusk > 0 || sim.s.report) {
    ctx.fillStyle = `rgba(12, 14, 40, ${sim.s.report || sim.s.over ? 0.55 : dusk * 0.45})`;
    ctx.fillRect(view.camX, view.camY, view.cssW / view.zoom, view.cssH / view.zoom);
  }
  if ((sim.s.report || sim.s.over) && ui.speed === FAST_SPEED) setSpeed(1); // 20 h : le bilan prend le relais
  if ((sim.s.report || sim.s.over) && !reportShown) showReport();
  const sea = sim.season();
  drawClock(sea, c);
  canvas.style.cursor = ui.held ? 'grabbing' : ui.hover && ui.hover.kind === 'r' && ui.tool === 'select' ? 'grab' : ui.hover && (ui.tool === 'select' || (ui.tool === 'move' && !ui.moving)) ? 'pointer' : 'default';
  placePanel();
  updateMusic(now);
  if ((panelTimer += dt) > 0.2) { panelTimer = 0; renderPanel(); renderSide(); renderTrader(); }
  requestAnimationFrame(frame);
}

setTool('select');
setSpeed(1);
saveMorning();
renderPanel(); renderSide(); renderTrader();
requestAnimationFrame(frame);
window.afterUs = { dream, get sim() { return sim; }, ui, view, music }; // pour les tests dans le navigateur
