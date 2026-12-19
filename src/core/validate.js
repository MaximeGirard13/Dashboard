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
  return {
    id, type,
    col: int(raw.col, 1, 200, 1), span: int(raw.span, 1, 200, 12),
    row: int(raw.row, 1, 200, 1), rspan: int(raw.rspan, 1, 200, 4)
  };
}

export function sanitizePage(raw, index) {
  if (!isPlainObject(raw) || !Array.isArray(raw.items)) return null;
  const seen = new Set();
  const items = raw.items.slice(0, 80).map(sanitizeItem).filter((it) => it && !seen.has(it.id) && seen.add(it.id));
  return {
    id: str(raw.id, 80, 'page_' + (index + 1)),
    title: str(raw.title, 60, 'Page ' + (index + 1)),
    cols: int(raw.cols, 12, 96, 48), rows: int(raw.rows, 4, 60, 12),
    items
  };
}

/** @returns {object|null} état synchronisé nettoyé, ou null s'il est inutilisable. */
export function sanitizeSynced(raw, base) {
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
    font: str(raw.font, 30, 'system'),
    updatedAt: Number.isFinite(Number(raw.updatedAt)) ? Number(raw.updatedAt) : 0
  };
}
