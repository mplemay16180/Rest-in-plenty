// La musique adaptative : quatre pistes qui jouent ensemble sur la meme horloge.
// On ne redemarre jamais une piste : on change seulement leur volume, en fondu.
// Les navigateurs exigent un premier clic avant de jouer du son.

const MIXES = {
  village: { below: 0.97, water: 1.21, grid: 0, mill: 0 },
  mill: { below: 0.42, water: 0.84, grid: 0.84, mill: 0.87 },
  blackout: { below: 1.46, water: 0.235, grid: 0, mill: 0 }
};
const STEMS = ['below', 'water', 'grid', 'mill'];
const FADE = 2.5; // secondes

export function createMusic(folder, { volume = 0.45, muted = false } = {}) {
  let ctx = null, master = null, gains = {}, mix = 'village', started = false;
  const state = { muted };

  async function start() {
    if (started) return;
    started = true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = state.muted ? 0 : volume;
    master.connect(ctx.destination);
    const buffers = await Promise.all(STEMS.map(async s => ctx.decodeAudioData(await (await fetch(`${folder}/${s}.ogg`)).arrayBuffer())));
    const when = ctx.currentTime + 0.1;
    STEMS.forEach((s, i) => {
      const src = ctx.createBufferSource();
      src.buffer = buffers[i]; src.loop = true;
      const g = ctx.createGain();
      g.gain.value = MIXES[mix][s];
      src.connect(g).connect(master);
      src.start(when); // toutes au meme instant : elles restent synchronisees
      gains[s] = g;
    });
  }

  function setMix(name) {
    if (name === mix || !MIXES[name]) return;
    mix = name;
    if (!ctx || !gains[STEMS[0]]) return; // les pistes se chargent encore : elles prendront ce melange en arrivant
    const now = ctx.currentTime;
    for (const s of STEMS) {
      const g = gains[s].gain;
      g.cancelScheduledValues(now);
      g.setValueAtTime(g.value, now);
      g.linearRampToValueAtTime(MIXES[name][s], now + FADE);
    }
  }

  function setMuted(on) {
    state.muted = on;
    if (!ctx) return;
    const now = ctx.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value, now);
    master.gain.linearRampToValueAtTime(on ? 0 : volume, now + 0.3);
  }

  return { start, setMix, setMuted, get muted() { return state.muted; }, get mix() { return mix; } };
}
