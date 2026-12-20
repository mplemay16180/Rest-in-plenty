// Reglages de test (sa demande) : quelques chiffres des regles a ajuster pendant qu'elle joue.
// Gardes dans le navigateur (pas dans la sauvegarde). Valeur vide = valeur de base.
const KEY = 'rest-in-plenty-tuning';

// [id, ou lire/ecrire dans { rules, buildings, map }]
export const TUNES = [
  ['day', d => d.rules.day, 'realSeconds'],
  ['hunger', d => d.rules.needs, 'hunger'],
  ['thirst', d => d.rules.needs, 'thirst'],
  ['cold', d => d.rules.winter, 'cold'],
  ['heat', d => d.rules.winter.heatPerHutByYear, 0],
  ['well', d => d.rules.needs, 'wellServes'],
  ['field', d => d.buildings.field.recipe, 'seconds', true], // en % de vitesse
  ['feast', d => d.rules.feast, 'health'],
  ['flour', d => (d.map.buildings.find(b => b.type === 'foodstore' && b.inv) || { inv: {} }).inv, 'flour'],
];

let base = null;
export function loadTuning() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
export function saveTuning(t) {
  try { localStorage.setItem(KEY, JSON.stringify(t)); } catch { /* navigateur sans stockage : reste pour la session */ }
}
// La valeur de base (avant tout reglage) de chaque ligne, lue une seule fois.
export function baseOf(id) { return base[id]; }
// Shown value: field speed is shown in % (100 = base).
export function valueOf(id, t) { return t[id] != null ? t[id] : TUNES.find(x => x[0] === id)[3] ? 100 : base[id]; }
export function applyTuning(d, t) {
  if (!base) { base = {}; for (const [id, get, k] of TUNES) base[id] = get(d)[k]; }
  for (const [id, get, k, pct] of TUNES) {
    const v = t[id];
    get(d)[k] = v == null ? base[id] : pct ? base[id] * 100 / Math.max(5, v) : v;
  }
}
export function isTuned(t) { return TUNES.some(([id]) => t[id] != null); }
