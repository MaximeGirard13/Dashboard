import { describe, expect, it } from 'vitest';
import { validateCalendarUrl } from '../worker/calendar-proxy.js';
import { handleSync, isValidState, tokenMatches } from '../worker/sync.js';

describe('proxy agenda', () => {
  it('accepte les URL publiques (et webcal://)', () => {
    expect(validateCalendarUrl('https://calendar.google.com/x.ics').url.href).toBe('https://calendar.google.com/x.ics');
    expect(validateCalendarUrl('webcal://p01-caldav.icloud.com/a').url.protocol).toBe('https:');
  });

  it('refuse les adresses internes et protocoles exotiques', () => {
    for (const bad of ['http://localhost/a', 'http://192.168.1.1/a', 'http://10.0.0.1', 'http://[::1]/', 'file:///etc/passwd', 'https://u:p@ex.com/', 'pas une url']) {
      expect(validateCalendarUrl(bad).error, bad).toBeTruthy();
    }
  });
});

class FakeDB {
  constructor() { this.rows = new Map(); }
  prepare(sql) {
    const db = this;
    return {
      bind(...args) {
        return {
          async first() { const r = db.rows.get(args[0]); return r ? { data: r.data, updated_at: r.updated_at } : null; },
          async run() { if (sql.startsWith('INSERT')) db.rows.set(args[0], { data: args[1], updated_at: args[2] }); }
        };
      }
    };
  }
}

const req = (method, body, token = 'secret-123456789', query = '') => new Request('https://x/api/sync?profile=main' + query, {
  method, headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' },
  body: body ? JSON.stringify(body) : undefined
});

describe('API de synchro', () => {
  const env = { SYNC_SECRET: 'secret-123456789', DB: new FakeDB() };
  const state = (updatedAt) => ({ pages: [{ id: 'p', items: [] }], updatedAt });

  it('compare les jetons', async () => {
    expect(await tokenMatches('a', 'a')).toBe(true);
    expect(await tokenMatches('a', 'b')).toBe(false);
    expect(await tokenMatches('', 'b')).toBe(false);
  });

  it('valide la forme de l\'état', () => {
    expect(isValidState(state(1))).toBe(true);
    expect(isValidState({ pages: [] })).toBe(false);
  });

  it('refuse un mauvais code', async () => {
    expect((await handleSync(req('GET', null, 'faux'), env)).status).toBe(401);
  });

  it('enregistre, relit et gère les conflits', async () => {
    expect((await handleSync(req('GET'), env)).status).toBe(404);
    expect((await handleSync(req('PUT', { state: state(100) }), env)).status).toBe(200);
    const got = await handleSync(req('GET'), env);
    expect((await got.json()).state.updatedAt).toBe(100);
    const conflict = await handleSync(req('PUT', { state: state(50) }), env);
    expect(conflict.status).toBe(409);
    expect((await conflict.json()).state.updatedAt).toBe(100);
  });

  it('range les anniversaires partagés à part de l\'ancien état complet', async () => {
    const shared = (method, body) => handleSync(req(method, body, undefined, '&scope=shared'), env);
    expect((await shared('GET')).status).toBe(404);
    expect((await shared('PUT', { state: state(500) })).status).toBe(400);
    expect((await shared('PUT', { state: { birthdays: { manual: '14/03 Evan' }, updatedAt: 200 } })).status).toBe(200);
    expect((await (await shared('GET')).json()).state.birthdays.manual).toBe('14/03 Evan');
    expect((await (await handleSync(req('GET'), env)).json()).state.updatedAt).toBe(100);
  });
});
