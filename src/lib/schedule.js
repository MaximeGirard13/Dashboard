import { isMarketHoliday } from './market-holidays.js';

/**
 * Calcule le prochain passage d'une collecte (poubelles) tous les `weeksInterval`
 * semaines, le jour `weekday` (0 = dimanche), à partir d'une date d'ancrage AAAA-MM-JJ.
 */
export function computeNextBinPass(now, weekday, weeksInterval, anchorStr) {
  const periodDays = Math.max(1, Math.min(4, Number(weeksInterval) || 1)) * 7;
  const todayUTC = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const parts = String(anchorStr || '').split('-');
  let anchor = parts.length === 3
    ? new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]))
    : new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (isNaN(anchor.getTime())) anchor = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const offset = (Number(weekday) - anchor.getDay() + 7) % 7;
  const firstUTC = Date.UTC(anchor.getFullYear(), anchor.getMonth(), anchor.getDate() + offset);
  const diffDays = Math.round((todayUTC - firstUTC) / 86400000);
  const daysUntil = (periodDays - (((diffDays % periodDays) + periodDays) % periodDays)) % periodDays;
  return { daysUntil, date: new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntil) };
}

/** Prochaine occurrence d'un anniversaire (gère le 29 février). */
export function nextBirthday(today, month, day) {
  const build = (year) => {
    const d = new Date(year, month - 1, day);
    return (month === 2 && day === 29 && d.getMonth() !== 1) ? new Date(year, 1, 28) : d;
  };
  let year = today.getFullYear();
  let date = build(year);
  if (date.getTime() < today.getTime()) { year += 1; date = build(year); }
  return { date, year, daysUntil: Math.round((date.getTime() - today.getTime()) / 86400000) };
}

/** Marché ouvert ? (Euronext 9h–17h30 Paris, US 9h30–16h New York), hors jours fériés de Bourse. */
export function isMarketOpen(symbol, now = new Date()) {
  const isUs = /^(NASDAQ|NYSE|AMEX):/.test(symbol);
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: isUs ? 'America/New_York' : 'Europe/Paris',
    year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(now);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
  const wd = g('weekday');
  if (isMarketHoliday(g('year') + '-' + g('month') + '-' + g('day'), isUs)) return false;
  const mins = Number(g('hour')) * 60 + Number(g('minute'));
  return wd !== 'Sat' && wd !== 'Sun' && mins >= (isUs ? 570 : 540) && mins <= (isUs ? 960 : 1050);
}

/** Numéro de semaine ISO 8601. */
export function isoWeek(date) {
  const d = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  const day = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - day);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  return Math.ceil(((d - yearStart) / 86400000 + 1) / 7);
}

const SYNODIC = 29.530588853;
const NEW_MOON_REF = Date.UTC(2000, 0, 6, 18, 14);
const PHASES = [
  ['🌑', 'Nouvelle lune'], ['🌒', 'Premier croissant'], ['🌓', 'Premier quartier'], ['🌔', 'Lune gibbeuse croissante'],
  ['🌕', 'Pleine lune'], ['🌖', 'Lune gibbeuse décroissante'], ['🌗', 'Dernier quartier'], ['🌘', 'Dernier croissant']
];

/** Phase de la lune (approximation à quelques heures près). */
export function moonPhase(date) {
  const age = ((((date.getTime() - NEW_MOON_REF) / 86400000) % SYNODIC) + SYNODIC) % SYNODIC;
  const idx = Math.round((age / SYNODIC) * 8) % 8;
  const illumination = Math.round(((1 - Math.cos((2 * Math.PI * age) / SYNODIC)) / 2) * 100);
  return { age, icon: PHASES[idx][0], label: PHASES[idx][1], illumination };
}

/** Jours restants avant une date AAAA-MM-JJ (négatif si passée). */
export function daysUntil(dateStr, now = new Date()) {
  const [y, m, d] = String(dateStr || '').split('-').map(Number);
  if (!y || !m || !d) return null;
  const target = new Date(y, m - 1, d);
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target - today) / 86400000);
}
