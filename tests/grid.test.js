import { describe, expect, it } from 'vitest';
import { canPlace, clampItem, findSpot, rectsOverlap } from '../src/layout/grid.js';

describe('grille', () => {
  it('détecte les chevauchements', () => {
    expect(rectsOverlap({ col: 1, span: 4, row: 1, rspan: 2 }, { col: 4, span: 4, row: 2, rspan: 2 })).toBe(true);
    expect(rectsOverlap({ col: 1, span: 4, row: 1, rspan: 2 }, { col: 5, span: 4, row: 1, rspan: 2 })).toBe(false);
  });

  it('ignore l\'élément déplacé lui-même', () => {
    const page = { items: [{ id: 'a', col: 1, span: 6, row: 1, rspan: 3 }] };
    expect(canPlace(page, 'a', { col: 2, span: 6, row: 1, rspan: 3 })).toBe(true);
    expect(canPlace(page, 'b', { col: 2, span: 6, row: 1, rspan: 3 })).toBe(false);
  });

  it('borne une position hors limites', () => {
    expect(clampItem({ col: 60, span: 20, row: 0, rspan: 1 }, 48, 12)).toEqual({ col: 48, span: 4, row: 1, rspan: 2 });
  });

  it('trouve une place libre ou agrandit la page', () => {
    const page = { cols: 24, rows: 6, items: [{ id: 'a', col: 1, span: 12, row: 1, rspan: 6 }] };
    expect(findSpot(page, 12, 6)).toEqual({ spot: { col: 13, span: 12, row: 1, rspan: 6 }, rows: 6 });
    const full = { cols: 24, rows: 6, items: [{ id: 'a', col: 1, span: 24, row: 1, rspan: 6 }] };
    expect(findSpot(full, 12, 4)).toEqual({ spot: { col: 1, span: 12, row: 7, rspan: 4 }, rows: 10 });
  });
});
