/* Géométrie de la grille : fonctions pures (testées). */

export const LIMITS = Object.freeze({ minCols: 24, maxCols: 96, minRows: 6, maxRows: 48, minSpan: 4, minRspan: 2 });

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const pageCols = (page) => clamp(Number(page?.cols) || 48, LIMITS.minCols, LIMITS.maxCols);
export const pageRows = (page) => clamp(Number(page?.rows) || 12, LIMITS.minRows, LIMITS.maxRows);

export function rectsOverlap(a, b) {
  return !(a.col + a.span - 1 < b.col || b.col + b.span - 1 < a.col
    || a.row + a.rspan - 1 < b.row || b.row + b.rspan - 1 < a.row);
}

export function canPlace(page, ignoreId, cand) {
  return !(page?.items || []).some((other) => other && other.id !== ignoreId && rectsOverlap(cand, other));
}

/** Normalise la position d'un élément pour qu'il tienne dans la page. */
export function clampItem(item, cols, rows) {
  const col = clamp(Number(item.col) || 1, 1, cols);
  const span = clamp(Number(item.span) || 12, LIMITS.minSpan, cols + 1 - col);
  const row = clamp(Number(item.row) || 1, 1, rows);
  const rspan = clamp(Number(item.rspan) || 3, LIMITS.minRspan, rows + 1 - row);
  return { col, span, row, rspan };
}

/**
 * Trouve une place libre ; sinon agrandit la page vers le bas.
 * Retourne { spot, rows } (rows = nouveau nombre de lignes de la page).
 */
export function findSpot(page, desiredSpan = 12, desiredRspan = 4) {
  const cols = pageCols(page);
  const rows = pageRows(page);
  const span = clamp(desiredSpan, LIMITS.minSpan, cols);
  const rspan = clamp(desiredRspan, LIMITS.minRspan, rows);
  for (let r = 1; r <= rows + 1 - rspan; r++) {
    for (let c = 1; c <= cols + 1 - span; c += 2) {
      const cand = { col: c, span, row: r, rspan };
      if (canPlace(page, null, cand)) return { spot: cand, rows };
    }
  }
  const newRows = Math.min(LIMITS.maxRows, rows + rspan);
  return { spot: { col: 1, span, row: clamp(rows + 1, 1, newRows + 1 - rspan), rspan }, rows: newRows };
}
