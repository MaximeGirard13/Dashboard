const COMPASS = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

export function degToCompass(deg) {
  return COMPASS[Math.round(((deg || 0) % 360) / 45) % 8];
}

export function getWeatherInfo(code, isNight) {
  if (code === 0) return { icon: isNight ? '🌙' : '☀️', label: 'Dégagé' };
  if (code === 1) return { icon: isNight ? '🌙' : '🌤️', label: 'Peu nuageux' };
  if (code === 2) return { icon: '⛅', label: 'Part. nuageux' };
  if (code === 3) return { icon: '☁️', label: 'Couvert' };
  if (code <= 48) return { icon: '🌫️', label: 'Brouillard' };
  if (code <= 57) return { icon: '🌦️', label: 'Bruine' };
  if (code <= 67) return { icon: '🌧️', label: 'Pluie' };
  if (code <= 77) return { icon: '❄️', label: 'Neige' };
  if (code <= 82) return { icon: '🌧️', label: 'Averses' };
  if (code >= 95) return { icon: '⛈️', label: 'Orage' };
  return { icon: '🌤️', label: 'Variable' };
}

/** Clé AAAA-MM-JJ d'une date dans un fuseau donné. */
export function dayKeyInTz(date, timeZone = 'Europe/Paris') {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone, year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(date);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
  return g('year') + '-' + g('month') + '-' + g('day');
}

export function shortTz(tz) {
  return (tz.split('/')[1] || tz).replace('_', ' ');
}

export function hhmm(date) {
  return date.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
}

export function shortDate(date, withWeekday = true) {
  return date.toLocaleDateString('fr-FR', withWeekday
    ? { weekday: 'short', day: 'numeric', month: 'short' }
    : { day: 'numeric', month: 'short' });
}

export function fmtEur(n) {
  return Math.round(n).toLocaleString('fr-FR') + ' €';
}

export function startOfDay(d) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

export function daysBetween(from, to) {
  return Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / 86400000);
}
