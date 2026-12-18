/* Jours fériés français (calculés localement, sans réseau) et vacances scolaires. */

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());

/** Dimanche de Pâques (algorithme de Butcher). */
export function easterSunday(year) {
  const a = year % 19, b = Math.floor(year / 100), c = year % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(year, month - 1, day);
}

/** @returns {{date: string, name: string}[]} jours fériés de l'année, triés. */
export function frenchHolidays(year) {
  const easter = easterSunday(year);
  const plus = (n) => new Date(year, easter.getMonth(), easter.getDate() + n);
  return [
    [new Date(year, 0, 1), 'Jour de l\'An'],
    [plus(1), 'Lundi de Pâques'],
    [new Date(year, 4, 1), 'Fête du Travail'],
    [new Date(year, 4, 8), 'Victoire 1945'],
    [plus(39), 'Ascension'],
    [plus(50), 'Lundi de Pentecôte'],
    [new Date(year, 6, 14), 'Fête nationale'],
    [new Date(year, 7, 15), 'Assomption'],
    [new Date(year, 10, 1), 'Toussaint'],
    [new Date(year, 10, 11), 'Armistice 1918'],
    [new Date(year, 11, 25), 'Noël']
  ].map(([d, name]) => ({ date: iso(d), name })).sort((x, y) => x.date.localeCompare(y.date));
}

/** Prochain jour férié (aujourd'hui inclus) et nombre de jours restants. */
export function nextHoliday(now = new Date()) {
  const today = iso(now);
  const all = [...frenchHolidays(now.getFullYear()), ...frenchHolidays(now.getFullYear() + 1)];
  const h = all.find((x) => x.date >= today);
  const days = Math.round((new Date(h.date + 'T12:00:00') - new Date(today + 'T12:00:00')) / 864e5);
  return { ...h, days };
}

/**
 * Réduit les enregistrements « calendrier scolaire » de data.education.gouv.fr :
 * garde les périodes des élèves, retire les doublons et celles déjà terminées.
 */
export function upcomingSchoolHolidays(records, now = new Date(), max = 3) {
  const today = iso(now);
  const seen = new Set();
  return (records || [])
    .filter((r) => r && r.description && r.start_date && r.end_date && r.population !== 'Enseignants')
    .map((r) => ({ name: String(r.description), start: String(r.start_date).slice(0, 10), end: String(r.end_date).slice(0, 10) }))
    .filter((r) => r.end >= today)
    .sort((a, b) => a.start.localeCompare(b.start))
    .filter((r) => { const k = r.name + r.start; if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, max);
}
