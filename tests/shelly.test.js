import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseCommand, parseDevices, readConfig, readCoverStatus, handleShelly } from '../worker/shelly.js';

describe('configuration des volets', () => {
  it('lit « Nom:identifiant » et ignore les entrées invalides', () => {
    expect(parseDevices('Salon:A8032AB12345, Chambre:b48a0a1cd978:1,Pirate:../etc,Salon:b48a0a1cd978')).toEqual([
      { key: 'salon', name: 'Salon', id: 'a8032ab12345', channel: 0 },
      { key: 'chambre', name: 'Chambre', id: 'b48a0a1cd978', channel: 1 }
    ]);
    expect(parseDevices('')).toEqual([]);
  });

  it('accepte seulement des commandes connues', () => {
    expect(parseCommand({ action: 'open' })).toEqual({ position: 'open', label: 'open' });
    expect(parseCommand({ position: 40 })).toEqual({ position: 40, label: 'position 40' });
    for (const bad of [{ action: 'reboot' }, { position: 101 }, { position: -1 }, { position: '50' }, { position: 1.5 }, null, 'open']) {
      expect(parseCommand(bad), JSON.stringify(bad)).toBeNull();
    }
  });

  it('indique quel réglage est faux, sans jamais afficher de valeur', () => {
    expect(readConfig({}).problems).toEqual(['SHELLY_AUTH_KEY manquant', 'SHELLY_HOST manquant', 'SHELLY_DEVICES manquant']);
    const bad = readConfig({ SHELLY_AUTH_KEY: 'secret-x', SHELLY_HOST: 'evil.example.com', SHELLY_DEVICES: 'Salon:shellyplus2pm-a8032ab12345' });
    expect(bad.problems.join('|')).toMatch(/SHELLY_HOST invalide.*SHELLY_DEVICES invalide/);
    expect(JSON.stringify(bad)).not.toContain('secret-x');
    expect(readConfig({ SHELLY_AUTH_KEY: 'k', SHELLY_HOST: 'https://shelly-1-eu.shelly.cloud/', SHELLY_DEVICES: 'Salon:a8032ab12345' }).cfg.host).toBe('shelly-1-eu.shelly.cloud');
  });

  it('lit l\'état d\'un volet', () => {
    expect(readCoverStatus({ online: 1, status: { 'cover:0': { current_pos: 35, state: 'closing' } } }))
      .toEqual({ online: true, position: 35, state: 'closing' });
    expect(readCoverStatus({ online: 0 })).toEqual({ online: false, position: null, state: 'unknown' });
  });
});

const env = (extra = {}) => ({
  SYNC_SECRET: 'secret-123456789',
  SHELLY_AUTH_KEY: 'MA_CLE_SECRETE',
  SHELLY_HOST: 'shelly-42-eu.shelly.cloud',
  SHELLY_DEVICES: 'Salon:a8032ab12345',
  ...extra
});
const ctx = { waitUntil: () => {} };
const req = (path, init = {}, token = 'secret-123456789') => new Request('https://app.test/api/shelly' + path, {
  ...init, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json', ...(init.headers || {}) }
});

describe('API /api/shelly', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('refuse sans code, avec un mauvais code et depuis un autre site', async () => {
    expect((await handleShelly(req('', {}, 'faux'), env(), ctx)).status).toBe(401);
    expect((await handleShelly(req('', { headers: { origin: 'https://evil.example' } }), env(), ctx)).status).toBe(403);
    expect((await handleShelly(req(''), env({ SYNC_SECRET: '' }), ctx)).status).toBe(503);
  });

  it('applique la limite de tentatives', async () => {
    const limited = env({ AUTH_LIMITER: { limit: async () => ({ success: false }) } });
    const res = await handleShelly(req(''), limited, ctx);
    expect(res.status).toBe(429);
  });

  it('liste les volets sans jamais exposer la clé ni les identifiants', async () => {
    const res = await handleShelly(req(''), env(), ctx);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ devices: [{ key: 'salon', name: 'Salon' }] });
    expect(text).not.toContain('MA_CLE_SECRETE');
    expect(text).not.toContain('a8032ab12345');
  });

  it('refuse un hôte Shelly qui n\'est pas *.shelly.cloud', async () => {
    const res = await handleShelly(req(''), env({ SHELLY_HOST: 'evil.example.com' }), ctx);
    expect(res.status).toBe(503);
  });

  it('envoie la commande à Shelly Cloud avec la clé côté serveur', async () => {
    const fetchMock = vi.fn(async () => new Response('{}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await handleShelly(req('/command', { method: 'POST', body: JSON.stringify({ device: 'salon', action: 'close' }) }), env(), ctx);
    expect(res.status).toBe(200);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://shelly-42-eu.shelly.cloud/v2/devices/api/set/cover?auth_key=MA_CLE_SECRETE');
    expect(JSON.parse(init.body)).toEqual({ id: 'a8032ab12345', channel: 0, position: 'close' });
  });

  it('refuse un volet ou une commande inconnus, sans appeler Shelly', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect((await handleShelly(req('/command', { method: 'POST', body: JSON.stringify({ device: 'garage', action: 'open' }) }), env(), ctx)).status).toBe(404);
    expect((await handleShelly(req('/command', { method: 'POST', body: JSON.stringify({ device: 'salon', action: 'format' }) }), env(), ctx)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('lit l\'état et traduit une erreur « hors ligne »', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([{ id: 'a8032ab12345', online: 1, status: { 'cover:0': { current_pos: 80, state: 'stopped' } } }])));
    const ok = await handleShelly(req('/status?device=salon'), env(), ctx);
    expect(await ok.json()).toEqual({ online: true, position: 80, state: 'stopped' });
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ error: 'DEVICE_OFFLINE' }, { status: 400 })));
    const off = await handleShelly(req('/command', { method: 'POST', body: JSON.stringify({ device: 'salon', action: 'open' }) }), env(), ctx);
    expect(off.status).toBe(502);
    expect((await off.json()).error).toBe('Le volet est hors ligne');
  });
});
