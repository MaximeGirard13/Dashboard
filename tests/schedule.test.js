import { describe, expect, it } from 'vitest';
import { computeNextBinPass, nextBirthday } from '../src/lib/schedule.js';

describe('collectes', () => {
  it('chaque semaine le lundi', () => {
    const r = computeNextBinPass(new Date(2026, 11, 18), 1, 1, '2026-12-07'); // vendredi
    expect(r.daysUntil).toBe(3);
    expect(r.date).toEqual(new Date(2026, 11, 21));
  });

  it('toutes les deux semaines le jeudi, ancré au 10/12', () => {
    expect(computeNextBinPass(new Date(2026, 11, 18), 4, 2, '2026-12-10').daysUntil).toBe(6); // 24/12
    expect(computeNextBinPass(new Date(2026, 11, 24), 4, 2, '2026-12-10').daysUntil).toBe(0);
  });
});

describe('anniversaires', () => {
  it('29 février une année non bissextile → 28 février', () => {
    const r = nextBirthday(new Date(2027, 0, 1), 2, 29);
    expect(r.date).toEqual(new Date(2027, 1, 28));
  });
});

import { daysUntil, isoWeek, moonPhase } from '../src/lib/schedule.js';

describe('éphéméride', () => {
  it('numéro de semaine ISO', () => {
    expect(isoWeek(new Date(2026, 11, 18))).toBe(51);
    expect(isoWeek(new Date(2027, 0, 1))).toBe(53); // 2026 a 53 semaines ISO
  });

  it('phase de lune connue (pleine lune du 24/12/2026 à ±1 j)', () => {
    expect(moonPhase(new Date(Date.UTC(2026, 11, 24, 12))).label).toBe('Pleine lune');
    expect(moonPhase(new Date(Date.UTC(2000, 0, 6, 18))).label).toBe('Nouvelle lune');
  });

  it('jours restants', () => {
    expect(daysUntil('2026-12-25', new Date(2026, 11, 18, 15))).toBe(7);
    expect(daysUntil('', new Date())).toBe(null);
  });
});
