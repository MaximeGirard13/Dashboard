/** Échappe une chaîne pour une insertion sûre dans du HTML (titres d'agenda, noms…). */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function byId(id) {
  return document.getElementById(id);
}

/** Petit helper pour lire un élément `[data-role="…"]` dans une carte. */
export function role(card, name) {
  return card.querySelector('[data-role="' + name + '"]');
}

export function setText(card, name, text) {
  const el = role(card, name);
  if (el) el.textContent = text;
  return el;
}
