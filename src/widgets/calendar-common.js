import { setText } from '../lib/dom.js';
import { fetchCalendarText } from '../services/calendar.js';

/** Charge la partie distante d'un agenda et met à jour l'indicateur d'état de la carte. */
export async function loadRemote(card, url, parse) {
  const stateEl = setText(card, 'state', url ? '● Synchro' : '● Local');
  if (!url) { stateEl.style.color = 'var(--muted)'; return []; }
  try {
    const { text, offline } = await fetchCalendarText(url);
    const list = text.trim().startsWith('[') ? parse.json(text) : parse.ics(text);
    stateEl.textContent = offline ? '● Hors ligne' : '● OK';
    stateEl.style.color = offline ? 'var(--orange)' : 'var(--green)';
    return list;
  } catch {
    stateEl.textContent = '⚠️';
    stateEl.style.color = 'var(--orange)';
    return [];
  }
}
