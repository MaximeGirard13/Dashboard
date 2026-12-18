import { describe, expect, it } from 'vitest';
import {
  cleanBirthdayName, parseIcsAppointments, parseIcsBirthdays, parseManualAppointments, parseManualBirthdays
} from '../src/lib/calendar.js';
import { upcomingBirthdays } from '../src/widgets/birthdays.js';

const ICS = [
  'BEGIN:VCALENDAR',
  'BEGIN:VEVENT',
  'SUMMARY:Anniversaire de Evan (2016)',
  'DTSTART;VALUE=DATE:20160314',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:Dentiste\\, contrôle',
  'LOCATION:Cabinet\\, Cugnaux',
  'DTSTART:20261221T083000Z',
  'END:VEVENT',
  'BEGIN:VEVENT',
  'SUMMARY:Réunion très longue qui conti',
  ' nue sur la ligne suivante',
  'DTSTART:20261222T140000',
  'END:VEVENT',
  'END:VCALENDAR'
].join('\r\n');

describe('agendas', () => {
  it('nettoie les noms d\'anniversaire', () => {
    expect(cleanBirthdayName('Anniversaire de Léa')).toBe('Léa');
    expect(cleanBirthdayName('🎂 Tom')).toBe('Tom');
    expect(cleanBirthdayName('Paul - anniversaire')).toBe('Paul');
  });

  it('lit les anniversaires .ics avec filtre mot-clé', () => {
    const all = parseIcsBirthdays(ICS, 'keyword');
    expect(all).toEqual([{ name: 'Evan', day: 14, month: 3, birthYear: 2016 }]);
  });

  it('lit les rendez-vous .ics (échappements, lignes repliées, UTC)', () => {
    const list = parseIcsAppointments(ICS);
    expect(list[1].title).toBe('Dentiste, contrôle');
    expect(list[1].location).toBe('Cabinet, Cugnaux');
    expect(list[1].date.toISOString()).toBe('2026-12-21T08:30:00.000Z');
    expect(list[2].title).toBe('Réunion très longue qui continue sur la ligne suivante');
  });

  it('lit la saisie manuelle', () => {
    expect(parseManualBirthdays('14/03 Evan 2016\nn\'importe quoi\n31/13 Faux')).toEqual([
      { name: 'Evan', day: 14, month: 3, birthYear: 2016 }
    ]);
    const now = new Date(2026, 11, 18, 10, 0);
    const [rdv, past] = parseManualAppointments('20/12 09:30 Dentiste @ Cabinet\n01/01 Nouvel an', now);
    expect(rdv).toMatchObject({ title: 'Dentiste', location: 'Cabinet' });
    expect(rdv.date).toEqual(new Date(2026, 11, 20, 9, 30));
    expect(past.date.getFullYear()).toBe(2027);
  });

  it('trie, dédoublonne et calcule l\'âge', () => {
    const now = new Date(2026, 2, 10);
    const list = upcomingBirthdays([
      { name: 'Evan', day: 14, month: 3, birthYear: 2016 },
      { name: 'Evan', day: 14, month: 3, birthYear: 2016 },
      { name: 'Léa', day: 1, month: 1, birthYear: null }
    ], now);
    expect(list.map((x) => [x.name, x.daysUntil, x.age])).toEqual([['Evan', 4, 10], ['Léa', 297, null]]);
  });
});
