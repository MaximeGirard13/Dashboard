/* Durées du minuteur : affichage et lecture des raccourcis saisis. */
export const MINUTE = 60000;
export const MAX_DURATION = 24 * 60 * MINUTE - 1000; // 23:59:59
export const MAX_PRESETS = 6;

/** 90000 → « 1:30 », 3600000 → « 1:00:00 » (arrondi à la seconde supérieure). */
export function formatDuration(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(sec).padStart(2, '0');
}

/** « 3, 5 10 » → [3, 5, 10] : minutes entières, sans doublon, dans l'ordre croissant. */
export function parsePresets(text) {
  const values = (String(text ?? '').match(/\d+/g) || []).map(Number).filter((n) => n >= 1 && n <= 999);
  return [...new Set(values)].slice(0, MAX_PRESETS).sort((a, b) => a - b);
}
