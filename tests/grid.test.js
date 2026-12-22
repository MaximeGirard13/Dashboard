import { describe, expect, it } from 'vitest';
import { canPlace, clampItem, findSpot, rectsOverlap, resizeItem, stackHeight, stackSpan } from '../src/layout/grid.js';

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
    expect(clampItem({ col: 60, span: 20, row: 0, rspan: 1 }, 48, 12)).toEqual({ col: 48, span: 4, row: 1, rspan: 3 });
  });

  it('trouve une place libre ou agrandit la page', () => {
    const page = { cols: 24, rows: 12, items: [{ id: 'a', col: 1, span: 12, row: 1, rspan: 12 }] };
    expect(findSpot(page, 12, 12)).toEqual({ spot: { col: 13, span: 12, row: 1, rspan: 12 }, rows: 12 });
    const full = { cols: 24, rows: 12, items: [{ id: 'a', col: 1, span: 24, row: 1, rspan: 12 }] };
    expect(findSpot(full, 12, 4)).toEqual({ spot: { col: 1, span: 12, row: 13, rspan: 4 }, rows: 16 });
  });
});

describe('redimensionnement', () => {
  const a = { id: 'a', col: 1, span: 12, row: 1, rspan: 12 };
  const b = { id: 'b', col: 13, span: 12, row: 1, rspan: 12 };
  const resize = (want, edges, items = [a, b]) => resizeItem(items, a, { ...a, ...want }, edges, 24, 24);

  it('rétrécit le voisin pour laisser la place', () => {
    const r = resize({ span: 16 }, { right: true });
    expect(r.item).toMatchObject({ col: 1, span: 16 });
    expect(r.neighbours).toEqual([{ ...b, col: 17, span: 8 }]);
    expect(r.blocked).toBe(false);
  });

  it('s\'arrête quand le voisin est à sa taille minimale', () => {
    const r = resize({ span: 24 }, { right: true });
    expect(r.item.span).toBe(20);
    expect(r.neighbours[0].span).toBe(4);
    expect(r.blocked).toBe(true);
  });

  it('par un coin, un bord bloqué n\'empêche pas l\'autre d\'avancer', () => {
    const r = resize({ span: 24, rspan: 20 }, { right: true, bottom: true });
    expect(r.item).toMatchObject({ span: 20, rspan: 20 });
  });

  it('ne touche pas aux voisins quand on réduit, et respecte le minimum', () => {
    const r = resize({ span: 1, rspan: 1 }, { right: true, bottom: true });
    expect(r.item).toMatchObject({ span: 4, rspan: 3 });
    expect(r.neighbours).toEqual([]);
  });

  it('borne les tailles du mode portrait', () => {
    expect([1, 2, 3, undefined].map((v) => stackSpan(v, true))).toEqual([2, 2, 4, 4]);
    expect([1, 3, 9].map((v) => stackSpan(v, false))).toEqual([1, 3, 4]);
    expect([5, 163, 5000].map(stackHeight)).toEqual([60, 160, 900]);
  });
});
