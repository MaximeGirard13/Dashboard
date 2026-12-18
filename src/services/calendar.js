/*
 * Récupération des agendas distants (.ics / JSON).
 * Passe par le proxy de l'appli (/api/calendar, Worker Cloudflare) qui contourne
 * le CORS sans exposer l'URL privée de l'agenda à des proxys publics tiers.
 * Le dernier résultat valide est gardé en local pour l'affichage hors ligne.
 */
import { fetchWithTimeout, sanitizeUrl } from '../lib/http.js';
import { looksLikeCalendar } from '../lib/calendar.js';

const OFFLINE_KEY = 'dashboard_calendar_cache_v1';

function readOffline() {
  try { return JSON.parse(localStorage.getItem(OFFLINE_KEY) || '{}') || {}; } catch { return {}; }
}

function writeOffline(url, text) {
  const all = readOffline();
  all[url] = { at: Date.now(), text };
  // On garde au plus 10 agendas en cache.
  const keys = Object.keys(all).sort((a, b) => all[b].at - all[a].at);
  for (const k of keys.slice(10)) delete all[k];
  try { localStorage.setItem(OFFLINE_KEY, JSON.stringify(all)); } catch { /* quota */ }
}

/** @returns {Promise<{ text: string, offline: boolean }>} */
export async function fetchCalendarText(rawUrl) {
  const url = sanitizeUrl(rawUrl).replace(/^webcal:\/\//i, 'https://');
  const attempts = [
    () => fetchWithTimeout('/api/calendar?url=' + encodeURIComponent(url), 10000),
    () => fetchWithTimeout(url, 6000)
  ];
  for (const attempt of attempts) {
    try {
      const text = await (await attempt()).text();
      if (looksLikeCalendar(text)) {
        writeOffline(url, text);
        return { text, offline: false };
      }
    } catch { /* tentative suivante */ }
  }
  const cached = readOffline()[url];
  if (cached) return { text: cached.text, offline: true };
  throw new Error('Agenda inaccessible');
}
