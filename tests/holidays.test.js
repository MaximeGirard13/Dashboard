import { describe, expect, it } from 'vitest';
import { easterSunday, frenchHolidays, nextHoliday, upcomingSchoolHolidays } from '../src/lib/holidays.js';
import { parseLinks, safeUrl } from '../src/widgets/links.js';

describe('jours fériés', () => {
  it('Pâques', () => {
    expect(easterSunday(2026)).toEqual(new Date(2026, 3, 5));
    expect(easterSunday(2027)).toEqual(new Date(2027, 2, 28));
  });
  it('11 fériés, dont Ascension 2026 le 14 mai', () => {
    const list = frenchHolidays(2026);
    expect(list).toHaveLength(11);
    expect(list.find((h) => h.name === 'Ascension').date).toBe('2026-05-14');
  });
  it('prochain férié après Noël → Jour de l\'An', () => {
    const h = nextHoliday(new Date(2026, 11, 26));
    expect(h).toMatchObject({ date: '2027-01-01', days: 6 });
  });
});

describe('vacances scolaires', () => {
  it('filtre enseignants, doublons et périodes passées', () => {
    const recs = [
      { description: 'Vacances de Noël', start_date: '2026-12-19T00:00:00+00:00', end_date: '2027-01-04', population: '-' },
      { description: 'Vacances de Noël', start_date: '2026-12-19', end_date: '2027-01-04', population: 'Élèves' },
      { description: 'Pont', start_date: '2026-12-19', end_date: '2027-01-04', population: 'Enseignants' },
      { description: 'Toussaint', start_date: '2026-10-17', end_date: '2026-11-02', population: '-' }
    ];
    const r = upcomingSchoolHolidays(recs, new Date(2026, 11, 18));
    expect(r).toHaveLength(1);
    expect(r[0].name).toBe('Vacances de Noël');
  });
});

describe('liens rapides', () => {
  it('refuse javascript: et les URL invalides', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull();
    expect(safeUrl('pas une url')).toBeNull();
    expect(safeUrl('https://example.com/a')).toBe('https://example.com/a');
  });
  it('analyse emoji, nom et adresse', () => {
    const l = parseLinks('🪟 Shelly | https://control.shelly.cloud/\nSans emoji | https://a.fr\nmauvais | javascript:x');
    expect(l).toEqual([
      { emoji: '🪟', label: 'Shelly', url: 'https://control.shelly.cloud/' },
      { emoji: '🔗', label: 'Sans emoji', url: 'https://a.fr/' }
    ]);
  });
});
