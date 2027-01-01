import { describe, expect, it } from 'vitest';
import { isMarketHoliday } from '../src/lib/market-holidays.js';
import { isMarketOpen } from '../src/lib/schedule.js';

/** Fermetures en semaine de l'année. */
function closures(year, isUs) {
  const out = [];
  for (let d = new Date(Date.UTC(year, 0, 1)); d.getUTCFullYear() === year; d.setUTCDate(d.getUTCDate() + 1)) {
    const date = d.toISOString().slice(0, 10);
    if (d.getUTCDay() % 6 && isMarketHoliday(date, isUs)) out.push(date.slice(5));
  }
  return out;
}

describe('jours fériés de Bourse (calendriers officiels)', () => {
  it('Euronext Paris 2027', () => {
    expect(closures(2027, false)).toEqual(['01-01', '03-26', '03-29']);
  });

  it('New York 2027 à 2029', () => {
    expect(closures(2027, true)).toEqual(['01-01', '01-18', '02-15', '03-26', '05-31', '06-18', '07-05', '09-06', '11-25', '12-24']);
    expect(closures(2028, true)).toEqual(['01-17', '02-21', '04-14', '05-29', '06-19', '07-04', '09-04', '11-23', '12-25']);
    expect(closures(2029, true)).toEqual(['01-01', '01-15', '02-19', '03-30', '05-28', '06-19', '07-04', '09-03', '11-22', '12-25']);
  });
});

describe('marché ouvert', () => {
  it('Paris : fermé le 1er janvier 2027, ouvert le lundi suivant', () => {
    expect(isMarketOpen('EURONEXT:AI', new Date('2027-01-01T09:47:00Z'))).toBe(false);
    expect(isMarketOpen('EURONEXT:TTE', new Date('2027-01-04T09:47:00Z'))).toBe(true);
    expect(isMarketOpen('EURONEXT:AI', new Date('2027-01-04T17:00:00Z'))).toBe(false);
  });

  it('chaque place suit son propre calendrier', () => {
    const mlk = new Date('2027-01-18T15:00:00Z');
    expect(isMarketOpen('NASDAQ:AAPL', mlk)).toBe(false);
    expect(isMarketOpen('EURONEXT:AI', mlk)).toBe(true);
  });
});
