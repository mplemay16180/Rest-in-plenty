// Textes du jeu : tout ce que le joueur lit vient de text/<langue>.json.
// Les variables {building}, {good} et {job} sont traduites elles aussi.

let strings = {};

export async function loadText(lang = 'en') {
  strings = await (await fetch(`text/${lang}.json`, { cache: 'no-cache' })).json();
}

export function t(key, vars = {}) {
  const raw = strings[key];
  if (raw == null || Array.isArray(raw)) return key;
  return raw.replace(/\{(\w+)\}/g, (_, name) => {
    const v = vars[name];
    if (v == null) return '';
    if (name === 'building') return t('building.' + v).toLowerCase();
    if (name === 'good') return t('good.' + v);
    if (name === 'job') return t('job.' + v);
    return String(v);
  });
}

// Une phrase au hasard dans une liste (ex. les cris des villageois)
export function pick(key) {
  const list = strings[key];
  return Array.isArray(list) ? list[Math.floor(Math.random() * list.length)] : t(key);
}

// Une liste de phrases telle quelle (ex. les phrases d'un personnage, une par acte)
export function list(key) {
  return Array.isArray(strings[key]) ? strings[key] : null;
}

// Le texte existe-t-il ? (ex. un singulier optionnel)
export function has(key) { return typeof strings[key] === 'string'; }
