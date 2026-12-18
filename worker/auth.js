/*
 * Contrôles d'accès communs aux routes protégées de l'API :
 *  1. limitation des tentatives par adresse IP (anti force brute) ;
 *  2. refus des requêtes venant d'un autre site (anti CSRF) ;
 *  3. code d'accès en Bearer, comparé en temps constant.
 */
export const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
});

async function sha256(text) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
}

/** Comparaison en temps constant (via empreintes de même longueur). */
export async function tokenMatches(given, expected) {
  if (!given || !expected) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function sameOrigin(request) {
  const origin = request.headers.get('origin');
  if (!origin) return true; // requêtes GET same-origin sans en-tête Origin
  return origin === new URL(request.url).origin;
}

export function bearer(request) {
  const auth = request.headers.get('authorization') || '';
  return auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
}

/** Limite par adresse IP, sans code d'accès (routes publiques). @returns {Promise<Response|null>} */
export async function rateLimit(request, env, limiterKey) {
  if (!env.AUTH_LIMITER) return null;
  const ip = request.headers.get('cf-connecting-ip') || 'local';
  const { success } = await env.AUTH_LIMITER.limit({ key: limiterKey + ':' + ip });
  return success ? null : json(429, { error: 'Trop de requêtes, réessaie dans une minute' }, { 'retry-after': '60' });
}

/**
 * @returns {Promise<Response|null>} une réponse d'erreur, ou null si l'accès est accordé.
 */
export async function authorize(request, env, secret, { limiterKey = 'api' } = {}) {
  if (!secret) return json(503, { error: 'Code d\'accès non configuré côté serveur' });
  if (!sameOrigin(request)) return json(403, { error: 'Origine refusée' });

  const ip = request.headers.get('cf-connecting-ip') || 'local';
  if (env.AUTH_LIMITER) {
    const { success } = await env.AUTH_LIMITER.limit({ key: limiterKey + ':' + ip });
    if (!success) return json(429, { error: 'Trop de requêtes, réessaie dans une minute' }, { 'retry-after': '60' });
  }
  if (!(await tokenMatches(bearer(request), secret))) return json(401, { error: 'Code d\'accès invalide' });
  return null;
}
