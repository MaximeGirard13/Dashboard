/* Géométrie de la grille : fonctions pures (testées). */

export const LIMITS = Object.freeze({ minCols: 24, maxCols: 96, minRows: 12, maxRows: 96, minSpan: 4, minRspan: 3 });

export const clamp = (v, min, max) => Math.max(min, Math.min(max, v));
export const pageCols = (page) => clamp(Number(page?.cols) || 48, LIMITS.minCols, LIMITS.maxCols);
export const pageRows = (page) => clamp(Number(page?.rows) || 24, LIMITS.minRows, LIMITS.maxRows);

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
  const rspan = clamp(Number(item.rspan) || 6, LIMITS.minRspan, rows + 1 - row);
  return { col, span, row, rspan };
}

/**
 * Trouve une place libre ; sinon agrandit la page vers le bas.
 * Retourne { spot, rows } (rows = nouveau nombre de lignes de la page).
 */
export function findSpot(page, desiredSpan = 12, desiredRspan = 8) {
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

/** Rogne `other` pour libérer `target`, en gardant le plus de surface possible (null si impossible). */
function trimAround(other, target) {
  const oc = other.col + other.span, or = other.row + other.rspan;
  const tc = target.col + target.span, tr = target.row + target.rspan;
  return [
    { ...other, col: tc, span: oc - tc },
    { ...other, span: target.col - other.col },
    { ...other, row: tr, rspan: or - tr },
    { ...other, rspan: target.row - other.row }
  ]
    .filter((c) => c.span >= LIMITS.minSpan && c.rspan >= LIMITS.minRspan)
    .sort((a, b) => b.span * b.rspan - a.span * a.rspan)[0] || null;
}

/** Voisins à rétrécir pour que `target` tienne ; null si l'un d'eux est déjà au minimum. */
function neighboursFor(others, target) {
  const changed = [];
  for (const o of others) {
    if (!rectsOverlap(o, target)) continue;
    const trimmed = trimAround(o, target);
    if (!trimmed) return null;
    changed.push(trimmed);
  }
  return changed;
}

/**
 * Redimensionne un élément vers `want` en rétrécissant les voisins gênants.
 * `edges` : bords tirés ({ left, right, top, bottom }). Avance case par case et
 * s'arrête, bord par bord, quand un voisin ne peut plus rétrécir.
 * Retourne { item, neighbours, blocked }.
 */
export function resizeItem(items, start, want, edges, cols, rows) {
  // Un élément qui chevauchait déjà celui-ci au départ ne doit pas bloquer le geste.
  const others = items.filter((o) => o.id !== start.id && !rectsOverlap(o, start));
  const goal = {
    left: clamp(want.col, 1, start.col + start.span - LIMITS.minSpan),
    right: clamp(want.col + want.span, start.col + LIMITS.minSpan, cols + 1),
    top: clamp(want.row, 1, start.row + start.rspan - LIMITS.minRspan),
    bottom: clamp(want.row + want.rspan, start.row + LIMITS.minRspan, rows + 1)
  };
  const box = { left: start.col, right: start.col + start.span, top: start.row, bottom: start.row + start.rspan };
  const toItem = (b) => ({ ...start, col: b.left, span: b.right - b.left, row: b.top, rspan: b.bottom - b.top });
  let neighbours = [];
  let moved = true;
  while (moved) {
    moved = false;
    for (const edge of ['left', 'right', 'top', 'bottom']) {
      if (!edges[edge] || box[edge] === goal[edge]) continue;
      const next = { ...box, [edge]: box[edge] + Math.sign(goal[edge] - box[edge]) };
      const changed = neighboursFor(others, toItem(next));
      if (!changed) continue;
      box[edge] = next[edge];
      neighbours = changed;
      moved = true;
    }
  }
  const blocked = Object.keys(goal).some((edge) => edges[edge] && box[edge] !== goal[edge]);
  return { item: toItem(box), neighbours, blocked };
}

/* ---------- Mode portrait : cartes empilées sur 4 colonnes ---------- */

export const STACK = Object.freeze({ cols: 4, minHeight: 60, maxHeight: 900, step: 10 });

/** Largeur (en quarts d'écran) permise : moitié ou plein écran sur téléphone, au quart près sur tablette. */
export function stackSpan(value, isPhone) {
  const v = Math.round(Number(value)) || STACK.cols;
  if (isPhone) return v <= 2 ? 2 : 4;
  return clamp(v, 1, STACK.cols);
}

export function stackHeight(px) {
  return clamp(Math.round(px / STACK.step) * STACK.step, STACK.minHeight, STACK.maxHeight);
}
