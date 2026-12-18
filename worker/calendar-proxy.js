/*
 * Proxy d'agenda : récupère un .ics / JSON distant côté serveur pour
 * contourner le CORS. Garde-fous : http(s) uniquement, pas d'adresses
 * internes, taille et durée bornées, et seul un contenu qui ressemble à un
 * agenda est renvoyé (le proxy ne peut pas servir à relayer n'importe quoi).
 */
import { rateLimit } from './auth.js';

const MAX_BYTES = 2 * 1024 * 1024;
const CACHE_SECONDS = 15 * 60;

const PRIVATE_HOST_RE = [
  /^localhost$/i, /\.local$/i, /\.internal$/i, /^0\./, /^10\./, /^127\./, /^169\.254\./,
  /^172\.(1[6-9]|2\d|3[01])\./, /^192\.168\./, /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
  /^\[?::1\]?$/, /^\[?f[cd][0-9a-f]{2}:/i, /^\[?fe80:/i
];

export function validateCalendarUrl(raw) {
  let url;
  try {
    url = new URL(String(raw || '').replace(/^webcal:\/\//i, 'https://'));
  } catch {
    return { error: 'URL invalide' };
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return { error: 'Protocole non autorisé' };
  if (url.username || url.password) return { error: 'Identifiants dans l\'URL non autorisés' };
  if (PRIVATE_HOST_RE.some((re) => re.test(url.hostname))) return { error: 'Adresse interne non autorisée' };
  return { url };
}

export function looksLikeCalendar(text) {
  return text.includes('BEGIN:VCALENDAR') || /^\s*\[/.test(text);
}

async function readLimited(res) {
  const reader = res.body?.getReader();
  if (!reader) return '';
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BYTES) { await reader.cancel(); throw new Error('too_large'); }
    chunks.push(value);
  }
  const all = new Uint8Array(size);
  let off = 0;
  for (const c of chunks) { all.set(c, off); off += c.byteLength; }
  return new TextDecoder().decode(all);
}

const json = (status, body) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

const MAX_REDIRECTS = 3;

/** Suit les redirections à la main pour valider chaque adresse (pas de rebond vers une adresse interne). */
async function fetchValidated(startUrl) {
  let current = startUrl;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await fetch(current.href, {
      headers: { 'user-agent': 'Dashboard-PWA/2 (+calendar proxy)', accept: 'text/calendar, application/json;q=0.9, */*;q=0.5' },
      redirect: 'manual',
      signal: AbortSignal.timeout(10000)
    });
    if (res.status < 300 || res.status >= 400) return res;
    const next = validateCalendarUrl(new URL(res.headers.get('location') || '', current).href);
    if (next.error) throw new Error(next.error);
    current = next.url;
  }
  throw new Error('trop de redirections');
}

export async function handleCalendar(request, ctx, env = {}) {
  if (request.method !== 'GET') return json(405, { error: 'Méthode non autorisée' });
  if (request.headers.get('sec-fetch-site') === 'cross-site') return json(403, { error: 'Origine refusée' });
  const limited = await rateLimit(request, env, 'calendar');
  if (limited) return limited;
  const { url, error } = validateCalendarUrl(new URL(request.url).searchParams.get('url'));
  if (error) return json(400, { error });

  const cache = caches.default;
  const cacheKey = new Request('https://calendar-cache.internal/' + encodeURIComponent(url.href));
  const hit = await cache.match(cacheKey);
  if (hit) return hit;

  let upstream;
  try {
    upstream = await fetchValidated(url);
  } catch {
    return json(502, { error: 'Agenda injoignable' });
  }
  if (!upstream.ok) return json(502, { error: 'Agenda : HTTP ' + upstream.status });

  let text;
  try {
    text = await readLimited(upstream);
  } catch {
    return json(413, { error: 'Agenda trop volumineux' });
  }
  if (!looksLikeCalendar(text)) return json(422, { error: 'Le contenu n\'est pas un agenda' });

  const res = new Response(text, {
    headers: {
      'content-type': text.trimStart().startsWith('[') ? 'application/json; charset=utf-8' : 'text/calendar; charset=utf-8',
      'cache-control': 'private, max-age=' + CACHE_SECONDS
    }
  });
  const toCache = res.clone();
  toCache.headers.set('cache-control', 'public, max-age=' + CACHE_SECONDS);
  ctx.waitUntil(cache.put(cacheKey, toCache));
  return res;
}
