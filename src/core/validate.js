/*
 * Validation des données venant de l'extérieur (synchro, fichier importé,
 * anciennes versions) : on reconstruit un état propre plutôt que de faire
 * confiance à son contenu.
 */
const int = (v, min, max, fallback) => {
  const n = Math.trunc(Number(v));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
};
const str = (v, max, fallback = '') => (typeof v === 'string' && v ? v.slice(0, max) : fallback);
const isPlainObject = (v) => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

export function sanitizeItem(raw) {
  if (!isPlainObject(raw)) return null;
  const id = str(raw.id, 80);
  const type = str(raw.type, 40);
  if (!id || !type) return null;
  const item = {
    id, type,
    col: int(raw.col, 1, 200, 1), span: int(raw.span, 1, 200, 12),
    row: int(raw.row, 1, 200, 1), rspan: int(raw.rspan, 1, 200, 4)
  };
  // Taille en mode portrait (absente = pleine largeur, hauteur automatique).
  if (raw.mw !== undefined) item.mw = int(raw.mw, 1, 4, 4);
  if (raw.mh !== undefined) item.mh = int(raw.mh, 60, 900, 160);
  return item;
}

export function sanitizePage(raw, index) {
  if (!isPlainObject(raw) || !Array.isArray(raw.items)) return null;
  const seen = new Set();
  const items = raw.items.slice(0, 80).map(sanitizeItem).filter((it) => it && !seen.has(it.id) && seen.add(it.id));
  return {
    id: str(raw.id, 80, 'page_' + (index + 1)),
    title: str(raw.title, 60, 'Page ' + (index + 1)),
    cols: int(raw.cols, 12, 96, 48), rows: int(raw.rows, 4, 96, 12),
    items
  };
}

/** @returns {object|null} organisation de l'appareil nettoyée, ou null s'il est inutilisable. */
export function sanitizeLocal(raw, base) {
  if (!isPlainObject(raw) || !Array.isArray(raw.pages)) return null;
  const pages = raw.pages.slice(0, 50).map(sanitizePage).filter(Boolean);
  if (!pages.length) return null;
  const pageIds = new Set();
  for (const p of pages) { while (pageIds.has(p.id)) p.id += '_'; pageIds.add(p.id); }
  return {
    ...base,
    schema: base.schema,
    pages,
    configs: isPlainObject(raw.configs) ? raw.configs : {},
    cardStyles: isPlainObject(raw.cardStyles) ? raw.cardStyles : {},
    font: str(raw.font, 30, 'system')
  };
}

export function sanitizeBirthdays(raw) {
  const b = isPlainObject(raw) ? raw : {};
  return { url: str(b.url, 2000), filter: b.filter === 'keyword' ? 'keyword' : 'all', manual: str(b.manual, 50000) };
}

/** @returns {object|null} données partagées entre appareils, ou null si ce n'en est pas. */
export function sanitizeShared(raw) {
  if (!isPlainObject(raw) || !isPlainObject(raw.birthdays)) return null;
  return { birthdays: sanitizeBirthdays(raw.birthdays), updatedAt: Math.max(0, Number(raw.updatedAt) || 0) };
}
