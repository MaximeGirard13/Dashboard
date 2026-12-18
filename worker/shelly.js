/*
 * Pilotage des volets Shelly via l'API Shelly Cloud (v2), depuis le Worker.
 *
 * Sécurité :
 *  - la clé Shelly Cloud (SHELLY_AUTH_KEY) et les identifiants des appareils
 *    (SHELLY_DEVICES) sont des secrets du Worker : ils ne quittent jamais le
 *    serveur et ne sont jamais envoyés au navigateur ;
 *  - chaque appel exige le code d'accès (SYNC_SECRET), limité en tentatives
 *    par IP et refusé s'il vient d'un autre site ;
 *  - seules quelques actions sont possibles (ouvrir, fermer, stop, position
 *    0-100) et seulement sur les volets déclarés ;
 *  - l'hôte Shelly est contrôlé (*.shelly.cloud) pour que la clé ne puisse
 *    pas partir ailleurs ;
 *  - chaque commande est journalisée dans D1 (date, volet, action, IP).
 *
 * Secrets attendus :
 *   SHELLY_AUTH_KEY  clé « Cloud authorization key » (appli Shelly → Paramètres utilisateur)
 *   SHELLY_HOST      serveur indiqué avec la clé, ex. shelly-123-eu.shelly.cloud
 *   SHELLY_DEVICES   « Nom:identifiant » séparés par des virgules, ex. Salon:a8032ab12345,Chambre:b48a0a1cd978
 */
import { authorize, json } from './auth.js';

const HOST_RE = /^[a-z0-9-]+\.shelly\.cloud$/i;
const ID_RE = /^[a-f0-9]{6,32}$/i;
const ACTIONS = new Set(['open', 'close', 'stop']);
const LOG_KEEP = 500;

const slug = (s) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** "Salon:abc123,Chambre:def456" → [{ key, name, id, channel }] (entrées invalides ignorées). */
export function parseDevices(raw) {
  const out = [];
  for (const part of String(raw || '').split(',')) {
    const [nameRaw, idRaw, chRaw] = part.split(':').map((x) => (x || '').trim());
    const id = idRaw || (ID_RE.test(nameRaw) ? nameRaw : '');
    const name = idRaw ? nameRaw : 'Volet';
    const channel = Number(chRaw || 0);
    if (!ID_RE.test(id) || !Number.isInteger(channel) || channel < 0 || channel > 3) continue;
    const key = slug(name) || 'volet';
    if (out.some((d) => d.key === key)) continue;
    out.push({ key, name: name.slice(0, 30), id: id.toLowerCase(), channel });
  }
  return out;
}

/** Valide une commande reçue du navigateur. */
export function parseCommand(body) {
  if (!body || typeof body !== 'object') return null;
  if (typeof body.action === 'string' && ACTIONS.has(body.action)) return { position: body.action, label: body.action };
  if (Number.isInteger(body.position) && body.position >= 0 && body.position <= 100) return { position: body.position, label: 'position ' + body.position };
  return null;
}

/** Retourne { cfg } ou { problems: [noms des réglages manquants/invalides] } (jamais les valeurs). */
export function readConfig(env) {
  const problems = [];
  const host = String(env.SHELLY_HOST || '').trim().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (!env.SHELLY_AUTH_KEY) problems.push('SHELLY_AUTH_KEY manquant');
  if (!env.SHELLY_HOST) problems.push('SHELLY_HOST manquant');
  else if (!HOST_RE.test(host)) problems.push('SHELLY_HOST invalide (attendu : xxx.shelly.cloud)');
  if (!env.SHELLY_DEVICES) problems.push('SHELLY_DEVICES manquant');
  else if (!parseDevices(env.SHELLY_DEVICES).length) problems.push('SHELLY_DEVICES invalide (attendu : Nom:identifiant, 6 à 32 caractères a-f 0-9)');
  if (problems.length) return { problems };
  return { cfg: { host, key: env.SHELLY_AUTH_KEY, devices: parseDevices(env.SHELLY_DEVICES) } };
}

async function shellyCall(cfg, path, body) {
  const res = await fetch('https://' + cfg.host + path + '?auth_key=' + encodeURIComponent(cfg.key), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(8000)
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* réponse non JSON */ }
  return { ok: res.ok, status: res.status, data };
}

/** Extrait l'état utile d'une réponse /v2/devices/api/get. */
export function readCoverStatus(entry, channel = 0) {
  const cover = entry?.status?.['cover:' + channel] || {};
  return {
    online: entry?.online === 1 || entry?.online === true,
    position: typeof cover.current_pos === 'number' ? cover.current_pos : null,
    state: typeof cover.state === 'string' ? cover.state : 'unknown'
  };
}

async function logCommand(env, ctx, device, label, ip, ok) {
  if (!env.DB) return;
  ctx.waitUntil((async () => {
    try {
      await env.DB.prepare('INSERT INTO shelly_log (at, device, action, ip, ok) VALUES (?1, ?2, ?3, ?4, ?5)')
        .bind(Date.now(), device, label, ip, ok ? 1 : 0).run();
      await env.DB.prepare('DELETE FROM shelly_log WHERE id <= (SELECT id FROM shelly_log ORDER BY id DESC LIMIT 1 OFFSET ?1)')
        .bind(LOG_KEEP).run();
    } catch (e) {
      console.warn('Journal Shelly indisponible', e);
    }
  })());
}

function shellyError(r) {
  const code = r.data?.error || 'HTTP ' + r.status;
  if (code === 'DEVICE_OFFLINE') return json(502, { error: 'Le volet est hors ligne' });
  if (r.status === 401 || r.status === 403) return json(502, { error: 'Clé Shelly Cloud refusée' });
  if (r.status === 429) return json(429, { error: 'Shelly Cloud limite les requêtes, réessaie dans une seconde' });
  return json(502, { error: 'Shelly Cloud : ' + code });
}

export async function handleShelly(request, env, ctx) {
  const denied = await authorize(request, env, env.SYNC_SECRET, { limiterKey: 'shelly' });
  if (denied) return denied;

  const { cfg, problems } = readConfig(env);
  if (!cfg) return json(503, { error: 'Shelly Cloud non configuré : ' + problems.join(' ; ') });

  const url = new URL(request.url);
  const route = url.pathname.replace(/^\/api\/shelly\/?/, '');

  if (route === '' && request.method === 'GET') {
    return json(200, { devices: cfg.devices.map(({ key, name }) => ({ key, name })) });
  }

  const deviceKey = route === 'status' ? url.searchParams.get('device') : null;

  if (route === 'status' && request.method === 'GET') {
    const dev = cfg.devices.find((d) => d.key === deviceKey);
    if (!dev) return json(404, { error: 'Volet inconnu' });
    let r;
    try {
      r = await shellyCall(cfg, '/v2/devices/api/get', { ids: [dev.id], select: ['status'], pick: { status: ['cover:' + dev.channel] } });
    } catch {
      return json(504, { error: 'Shelly Cloud ne répond pas' });
    }
    if (!r.ok) return shellyError(r);
    const entry = Array.isArray(r.data) ? r.data.find((d) => String(d.id).toLowerCase() === dev.id) : null;
    if (!entry) return json(404, { error: 'Volet introuvable sur Shelly Cloud' });
    return json(200, readCoverStatus(entry, dev.channel));
  }

  if (route === 'command' && request.method === 'POST') {
    if (!(request.headers.get('content-type') || '').includes('application/json')) return json(415, { error: 'JSON attendu' });
    let body;
    try { body = JSON.parse((await request.text()).slice(0, 1024)); } catch { return json(400, { error: 'JSON invalide' }); }
    const dev = cfg.devices.find((d) => d.key === body?.device);
    if (!dev) return json(404, { error: 'Volet inconnu' });
    const cmd = parseCommand(body);
    if (!cmd) return json(400, { error: 'Commande invalide' });

    const ip = request.headers.get('cf-connecting-ip') || 'local';
    let r;
    try {
      r = await shellyCall(cfg, '/v2/devices/api/set/cover', { id: dev.id, channel: dev.channel, position: cmd.position });
    } catch {
      logCommand(env, ctx, dev.key, cmd.label, ip, false);
      return json(504, { error: 'Shelly Cloud ne répond pas' });
    }
    logCommand(env, ctx, dev.key, cmd.label, ip, r.ok);
    return r.ok ? json(200, { ok: true }) : shellyError(r);
  }

  if (route === 'log' && request.method === 'GET') {
    if (!env.DB) return json(200, { entries: [] });
    const { results } = await env.DB.prepare('SELECT at, device, action, ip, ok FROM shelly_log ORDER BY id DESC LIMIT 20').all();
    return json(200, { entries: results || [] });
  }

  return json(404, { error: 'Introuvable' });
}
