// La panne du moulin, fin de l'acte 1 : un mini-jeu joue la nuit, comme un reve.
// Le panneau de la machine (art/mill, positions de Placement_acte_1.json, en px d'une image 1664 x 936).
// - 3 jauges dont la pression monte toute seule ; chaque levier fait baisser la sienne.
// - 2 cotes : ouvrir la vanne, PUIS appuyer sur le bouton ; la lumiere du cote passe au vert.
// - Les deux lumieres vertes : le moulin tourne. Une jauge dans le rouge au bout : tout s'eteint et recommence.
// - La minuterie = une boucle de Routine Maintenance (153,6 s) ; si elle finit, le reve recommence.

const W = 1664, H = 936;
const POS = {
  gauge: [[434, 303], [831, 303], [1224, 303]],
  lever: [[661, 760], [832, 760], [1002, 760]],
  valve: [[368, 678], [1297, 678]],
  button: [[529, 655], [1135, 655]],
  light: [[631, 303], [1028, 303]]
};
// largeur et ancre (en px du panneau, ancre en fraction de l'image)
const PART = {
  gauge: { w: 261, ax: 0.5, ay: 0.5 },
  needle: { w: 27, ax: 52 / 105, ay: 437 / 489 },
  lever: { w: 73, ax: 74 / 151, ay: 531 / 586 },
  valve: { w: 210, ax: 0.5, ay: 0.5 },
  button: { w: 106, ax: 0.5, ay: 0.5 },
  light: { w: 75, ax: 0.5, ay: 0.5 }
};
const RISE = [3.4, 4.6, 3.9]; // pression par seconde
const PULL = 30, BURST = 100, LOOP = 153.6;

export function createDream({ t, music }) {
  const box = document.createElement('div');
  box.id = 'dream'; box.hidden = true;
  box.innerHTML = `<div class="stage"><img class="panel" data-src="art/mill/panel.jpg" alt=""></div><p class="line"></p><div class="time"><i></i></div>`;
  document.body.append(box);
  const stage = box.querySelector('.stage'), line = box.querySelector('.line'), bar = box.querySelector('.time i');

  // une piece : une image posee en % du panneau, pour suivre sa taille
  function part(kind, file, [x, y], cls) {
    const p = PART[kind], img = document.createElement('img');
    img.dataset.src = `art/mill/${file}.webp`; img.alt = ''; img.className = 'part ' + (cls || kind); // (optimisation) chargee quand le reve commence
    img.style.width = (100 * p.w / W) + '%';
    img.style.left = (100 * x / W) + '%'; img.style.top = (100 * y / H) + '%';
    img.dataset.base = `translate(${-100 * p.ax}%, ${-100 * p.ay}%)`;
    img.style.transform = img.dataset.base;
    img.style.transformOrigin = `${100 * p.ax}% ${100 * p.ay}%`;
    stage.append(img);
    return img;
  }
  const needles = [], levers = [], valves = [], buttons = [], lights = [];
  POS.gauge.forEach((xy, i) => { part('gauge', 'gauge', xy); needles[i] = part('needle', 'needle', xy); });
  POS.lever.forEach((xy, i) => { levers[i] = part('lever', 'lever', xy, 'lever click'); levers[i].dataset.lever = i; });
  POS.valve.forEach((xy, i) => { valves[i] = part('valve', 'valve', xy, 'valve click'); valves[i].dataset.valve = i; });
  POS.button.forEach((xy, i) => { buttons[i] = part('button', 'button_off', xy, 'button click'); buttons[i].dataset.button = i; });
  POS.light.forEach((xy, i) => { lights[i] = part('light', 'light_off', xy); });

  let st = null, raf = 0, battle = null, victory = null, wasMuted = false;

  const turn = (el, deg) => { el.style.transform = `${el.dataset.base} rotate(${deg}deg)`; };
  function say(key) { line.textContent = t(key); }
  function reset(key) {
    st.p = [42, 55, 48]; st.side = [0, 0]; st.start = performance.now() / 1000;
    valves.forEach(v => turn(v, 0));
    buttons.forEach(b => b.src = 'art/mill/button_off.webp');
    lights.forEach(l => l.src = 'art/mill/light_off.webp');
    if (key) say(key);
  }
  function flash(i) { // la lumiere d'un cote clignote en rouge
    lights[i].src = 'art/mill/light_red.webp';
    setTimeout(() => { if (st && st.side[i] < 2) lights[i].src = 'art/mill/light_off.webp'; }, 600);
  }

  function frame(now) {
    if (!st) return;
    const s = now / 1000, dt = Math.min(0.1, s - (st.last || s)); st.last = s;
    if (!st.won) {
      for (let i = 0; i < 3; i++) {
        st.p[i] += RISE[i] * dt * (1 + 0.25 * Math.sin(s * 0.7 + i * 2)); // la pression monte, un peu irreguliere
        if (st.p[i] >= BURST) { box.classList.add('burst'); setTimeout(() => box.classList.remove('burst'), 500); reset('dream.burst'); break; }
      }
      const left = LOOP - (s - st.start);
      bar.style.width = Math.max(0, 100 * left / LOOP) + '%';
      if (left <= 0) reset('dream.late');
    }
    // aiguille : 0 = tout a gauche (vert), 100 = tout a droite (rouge) ; 50 = droite vers le haut
    st.p.forEach((p, i) => { turn(needles[i], (Math.min(p, BURST) - 50) * 1.5); });
    raf = requestAnimationFrame(frame);
  }

  box.addEventListener('pointerdown', e => {
    if (!st || st.won) return;
    const el = e.target, d = el.dataset || {};
    if (d.lever != null) {
      const i = +d.lever;
      st.p[i] = Math.max(0, st.p[i] - PULL);
      el.classList.remove('pulled'); void el.offsetWidth; el.classList.add('pulled');
    } else if (d.valve != null) {
      const i = +d.valve;
      if (st.side[i] === 0) { st.side[i] = 1; turn(el, 120); say('dream.opened'); }
    } else if (d.button != null) {
      const i = +d.button;
      if (st.side[i] === 0) { flash(i); say('dream.wrong'); }
      else if (st.side[i] === 1) {
        st.side[i] = 2; el.src = 'art/mill/button_on.webp'; lights[i].src = 'art/mill/light_green.webp'; say('dream.side_done');
        if (st.side[0] === 2 && st.side[1] === 2) win();
      }
    }
  });

  function win() {
    st.won = true;
    say('dream.won');
    if (battle) { battle.pause(); battle = null; }
    if (!music.muted) { victory = new Audio('audio/routine/Victory.ogg'); victory.volume = 0.5; victory.play().catch(() => {}); }
    box.classList.add('won');
    setTimeout(end, 4000);
  }
  function end() {
    cancelAnimationFrame(raf);
    const done = st && st.done;
    st = null;
    box.classList.remove('won');
    box.hidden = true;
    if (battle) { battle.pause(); battle = null; }
    if (!wasMuted) music.setMuted(false);
    if (done) done();
  }

  return {
    play(done) {
      for (const im of box.querySelectorAll('img[data-src]')) { im.src = im.dataset.src; im.removeAttribute('data-src'); }
      st = { done, p: [], side: [0, 0], won: false };
      reset('dream.intro');
      setTimeout(() => { if (st && !st.won) say('dream.help'); }, 3500);
      box.hidden = false;
      wasMuted = music.muted;
      if (!wasMuted) {
        music.setMuted(true); // la musique du village se tait ; Routine Maintenance joue
        battle = new Audio('audio/routine/Battle.ogg'); battle.loop = true; battle.volume = 0.45;
        battle.play().catch(() => {});
      }
      raf = requestAnimationFrame(frame);
    },
    get playing() { return !!st; },
    win() { if (st && !st.won) win(); } // pour les essais automatiques
  };
}
