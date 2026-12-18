/*
 * API de synchronisation : GET/PUT /api/sync
 * Authentification par un code secret (SYNC_SECRET, défini avec
 * `wrangler secret put SYNC_SECRET`) envoyé en Bearer.
 * Résolution des conflits : la version la plus récente (updatedAt) gagne ;
 * si le serveur a plus récent, il répond 409 avec sa version.
 */
const MAX_BODY = 512 * 1024;
const PROFILE_RE = /^[a-z0-9_-]{1,32}$/i;

const json = (status, body, extra = {}) => new Response(JSON.stringify(body), {
  status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...extra }
});

async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return new Uint8Array(buf);
}

/** Comparaison en temps constant (via empreintes de même longueur). */
export async function tokenMatches(given, expected) {
  if (!given || !expected) return false;
  const [a, b] = await Promise.all([sha256(given), sha256(expected)]);
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

export function isValidState(data) {
  return Boolean(data && typeof data === 'object' && Array.isArray(data.pages) && data.pages.length > 0
    && data.pages.length <= 50 && typeof data.updatedAt === 'number');
}

async function readRow(env, id) {
  return env.DB.prepare('SELECT data, updated_at FROM dashboard_state WHERE id = ?1').bind(id).first();
}

export async function handleSync(request, env) {
  if (!env.SYNC_SECRET) return json(503, { error: 'Synchro non configurée (SYNC_SECRET manquant)' });
  if (!env.DB) return json(503, { error: 'Base D1 non liée' });

  const auth = request.headers.get('authorization') || '';
  const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : '';
  if (!(await tokenMatches(token, env.SYNC_SECRET))) return json(401, { error: 'Code de synchro invalide' });

  const profile = new URL(request.url).searchParams.get('profile') || 'main';
  if (!PROFILE_RE.test(profile)) return json(400, { error: 'Profil invalide' });

  if (request.method === 'GET') {
    const row = await readRow(env, profile);
    if (!row) return json(404, { error: 'Aucune sauvegarde' });
    const etag = '"' + row.updated_at + '"';
    if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers: { etag } });
    return json(200, { state: JSON.parse(row.data) }, { etag });
  }

  if (request.method === 'PUT') {
    const raw = await request.text();
    if (raw.length > MAX_BODY) return json(413, { error: 'État trop volumineux' });
    let body;
    try { body = JSON.parse(raw); } catch { return json(400, { error: 'JSON invalide' }); }
    const state = body?.state;
    if (!isValidState(state)) return json(400, { error: 'État invalide' });

    const current = await readRow(env, profile);
    if (current && current.updated_at > state.updatedAt) {
      return json(409, { state: JSON.parse(current.data) }, { etag: '"' + current.updated_at + '"' });
    }
    await env.DB.prepare(
      'INSERT INTO dashboard_state (id, data, updated_at, saved_at) VALUES (?1, ?2, ?3, ?4) '
      + 'ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, saved_at = excluded.saved_at'
    ).bind(profile, JSON.stringify(state), state.updatedAt, Date.now()).run();
    return json(200, { ok: true }, { etag: '"' + state.updatedAt + '"' });
  }

  return json(405, { error: 'Méthode non autorisée' });
}
