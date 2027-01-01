/*
 * Jours de fermeture complète des Bourses, calculés localement.
 * Les demi-journées (24 et 31 décembre à Paris, lendemain de Thanksgiving…) ne sont pas gérées.
 */
import { easterSunday } from './holidays.js';

const pad = (n) => String(n).padStart(2, '0');
const iso = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
const fromEaster = (year, n) => {
  const e = easterSunday(year);
  return new Date(year, e.getMonth(), e.getDate() + n);
};

/** Euronext Paris : pas de report quand la fête tombe un week-end. */
function parisClosures(year) {
  return [
    new Date(year, 0, 1),
    fromEaster(year, -2), // Vendredi saint
    fromEaster(year, 1),
    new Date(year, 4, 1),
    new Date(year, 11, 25),
    new Date(year, 11, 26)
  ];
}

/** n-ième `weekday` du mois (n = -1 : le dernier). */
function nthWeekday(year, month, weekday, n) {
  if (n < 0) {
    const last = new Date(year, month + 1, 0);
    return new Date(year, month, last.getDate() - ((last.getDay() - weekday + 7) % 7));
  }
  const first = new Date(year, month, 1);
  return new Date(year, month, 1 + ((weekday - first.getDay() + 7) % 7) + (n - 1) * 7);
}

/** Fête à date fixe aux États-Unis : samedi → vendredi, dimanche → lundi. */
function observed(year, month, day) {
  const wd = new Date(year, month, day).getDay();
  return new Date(year, month, day + (wd === 6 ? -1 : wd === 0 ? 1 : 0));
}

/** New York (NYSE, Nasdaq). Un 1er janvier tombant un samedi n'est pas reporté au 31 décembre. */
function newYorkClosures(year) {
  return [
    observed(year, 0, 1), // un samedi donne le 31/12 de l'année d'avant, sans effet sur `year`
    nthWeekday(year, 0, 1, 3), // Martin Luther King
    nthWeekday(year, 1, 1, 3), // Washington
    fromEaster(year, -2),
    nthWeekday(year, 4, 1, -1), // Memorial Day
    observed(year, 5, 19), // Juneteenth
    observed(year, 6, 4),
    nthWeekday(year, 8, 1, 1), // Labor Day
    nthWeekday(year, 10, 4, 4), // Thanksgiving
    observed(year, 11, 25)
  ];
}

/** @param {string} date AAAA-MM-JJ, à l'heure de la place boursière. */
export function isMarketHoliday(date, isUs = false) {
  const year = Number(date.slice(0, 4));
  return (isUs ? newYorkClosures(year) : parisClosures(year)).some((d) => iso(d) === date);
}
