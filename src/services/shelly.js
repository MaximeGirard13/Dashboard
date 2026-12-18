/*
 * Client de l'API /api/shelly du Worker (Shelly Cloud, en HTTPS).
 * Le code d'accès est celui de la synchro (bouton ☁️), gardé sur l'appareil.
 */
const CREDS_KEY = 'dashboard_sync_v1';

export class ShellyError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

function token() {
  try { return JSON.parse(localStorage.getItem(CREDS_KEY) || 'null')?.token || ''; } catch { return ''; }
}

export const hasAccessCode = () => Boolean(token());

async function call(path, init = {}) {
  const t = token();
  if (!t) throw new ShellyError('Active la synchro ☁️ avec ton code d\'accès', 401);
  let res;
  try {
    res = await fetch('/api/shelly' + path, {
      ...init,
      headers: { authorization: 'Bearer ' + t, ...(init.body ? { 'content-type': 'application/json' } : {}) },
      signal: AbortSignal.timeout(12000)
    });
  } catch {
    throw new ShellyError('Hors ligne', 0);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ShellyError(data.error || 'Erreur ' + res.status, res.status);
  return data;
}

export const listShutters = () => call('').then((d) => d.devices);
export const getStatus = (device) => call('/status?device=' + encodeURIComponent(device));
export const sendCommand = (device, command) => call('/command', { method: 'POST', body: JSON.stringify({ device, ...command }) });
export const getLog = () => call('/log').then((d) => d.entries);
