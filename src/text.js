// Textes du jeu : tout ce que le joueur lit vient de text/<langue>.json.
// Les variables {building}, {good} et {job} sont traduites elles aussi.

let strings = {};

export async function loadText(lang = 'en') {
  strings = await (await fetch(`text/${lang}.json`)).json();
}

export function t(key, vars = {}) {
  const raw = strings[key];
  if (raw == null) return key;
  return raw.replace(/\{(\w+)\}/g, (_, name) => {
    const v = vars[name];
    if (v == null) return '';
    if (name === 'building') return t('building.' + v).toLowerCase();
    if (name === 'good') return t('good.' + v);
    if (name === 'job') return t('job.' + v);
    return String(v);
  });
}
