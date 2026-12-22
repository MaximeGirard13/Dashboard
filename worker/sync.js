/*
 * API de synchronisation : GET/PUT /api/sync
 * `scope=shared` : données partagées entre appareils (anniversaires).
 * Sans `scope` : ancien format (état complet), gardé pour les appareils pas encore à jour.
 * Authentification par un code secret (SYNC_SECRET, défini avec
 * `wrangler secret put SYNC_SECRET`) envoyé en Bearer.
 * Résolution des conflits : la version la plus récente (updatedAt) gagne ;
 * si le serveur a plus récent, il répond 409 avec sa version.
 */
import { authorize, json, tokenMatches } from './auth.js';

export { tokenMatches };

const MAX_BODY = 512 * 1024;
const PROFILE_RE = /^[a-z0-9_-]{1,32}$/i;

export function isValidState(data) {
  return Boolean(data && typeof data === 'object' && Array.isArray(data.pages) && data.pages.length > 0
    && data.pages.length <= 50 && typeof data.updatedAt === 'number');
}

export function isValidShared(data) {
  return Boolean(data && typeof data === 'object' && data.birthdays && typeof data.birthdays === 'object'
    && !Array.isArray(data.birthdays) && typeof data.updatedAt === 'number');
}

async function readRow(env, id) {
  return env.DB.prepare('SELECT data, updated_at FROM dashboard_state WHERE id = ?1').bind(id).first();
}

export async function handleSync(request, env) {
  if (!env.DB) return json(503, { error: 'Base D1 non liée' });
  const denied = await authorize(request, env, env.SYNC_SECRET, { limiterKey: 'sync' });
  if (denied) return denied;

  const params = new URL(request.url).searchParams;
  const profile = params.get('profile') || 'main';
  const shared = params.get('scope') === 'shared';
  if (!PROFILE_RE.test(profile)) return json(400, { error: 'Profil invalide' });
  const rowId = shared ? profile + ':shared' : profile; // « : » est interdit dans un profil

  if (request.method === 'GET') {
    const row = await readRow(env, rowId);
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
    if (!(shared ? isValidShared(state) : isValidState(state))) return json(400, { error: 'État invalide' });

    const current = await readRow(env, rowId);
    if (current && current.updated_at > state.updatedAt) {
      return json(409, { state: JSON.parse(current.data) }, { etag: '"' + current.updated_at + '"' });
    }
    await env.DB.prepare(
      'INSERT INTO dashboard_state (id, data, updated_at, saved_at) VALUES (?1, ?2, ?3, ?4) '
      + 'ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at, saved_at = excluded.saved_at'
    ).bind(rowId, JSON.stringify(state), state.updatedAt, Date.now()).run();
    return json(200, { ok: true }, { etag: '"' + state.updatedAt + '"' });
  }

  return json(405, { error: 'Méthode non autorisée' });
}
