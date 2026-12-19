import { describe, expect, it } from 'vitest';
import { Store, STORAGE_KEY } from '../src/core/store.js';

class MemoryStorage {
  constructor(init = {}) { this.data = new Map(Object.entries(init)); }
  getItem(k) { return this.data.has(k) ? this.data.get(k) : null; }
  setItem(k, v) { this.data.set(k, String(v)); }
  removeItem(k) { this.data.delete(k); }
}

describe('store', () => {
  it('démarre avec les pages par défaut', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    expect(s.pages.length).toBe(2);
    expect(s.activePage().id).toBe('page_1');
  });

  it('reprend les données de l\'ancienne version', () => {
    const storage = new MemoryStorage({
      mi10_boards_state: JSON.stringify({ activePageId: 'p', pages: [{ id: 'p', title: 'Salon', widgets: { airliquide: { col: 1, span: 12, row: 1, rspan: 5 } } }] }),
      mi10_instance_configs_v1: JSON.stringify({ stock: { preset: 'NASDAQ:AAPL|Apple' } }),
      mi10_global_font: 'mono',
      shelly_ip: '192.168.1.42'
    });
    const s = new Store({ storage }).load();
    expect(s.activePage().title).toBe('Salon');
    expect(s.activePage().items[0]).toMatchObject({ id: 'stock', type: 'stock' });
    expect(s.config('stock').preset).toBe('NASDAQ:AAPL|Apple');
    expect(s.config('shutter').ip).toBe('192.168.1.42');
    expect(s.font).toBe('mono');
    expect(JSON.parse(storage.getItem(STORAGE_KEY)).synced.font).toBe('mono');
  });

  it('notifie et horodate les modifications', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    const events = [];
    s.subscribe((e) => events.push(e.origin));
    s.setConfig('clock', { tz: 'UTC' });
    expect(events).toEqual(['local']);
    expect(s.synced.updatedAt).toBeGreaterThan(0);
  });

  it('applique une version distante sans toucher à l\'état de l\'appareil', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    s.updateDevice({ activeTab: 'meteo' });
    const remote = { ...s.snapshot(), font: 'serif', updatedAt: Date.now() + 1000 };
    expect(s.applyRemote(remote)).toBe(true);
    expect(s.font).toBe('serif');
    expect(s.device.activeTab).toBe('meteo');
    expect(s.applyRemote({ pages: [] })).toBe(false);
  });
});

describe('import / export', () => {
  it('réimporte un export', () => {
    const a = new Store({ storage: new MemoryStorage() }).load();
    a.setConfig('clock', { title: 'Salon' });
    const b = new Store({ storage: new MemoryStorage() }).load();
    expect(b.importData(JSON.parse(JSON.stringify(a.exportData())))).toBe(true);
    expect(b.config('clock').title).toBe('Salon');
  });

  it('importe les clés de l\'ancienne version (migrer.html)', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    expect(s.importData({ legacy: { mi10_global_font: 'serif', bday_manual: '14/03 Evan 2016' } })).toBe(true);
    expect(s.font).toBe('serif');
    expect(s.config('birthdays').manual).toBe('14/03 Evan 2016');
    expect(s.importData({ foo: 1 })).toBe(false);
  });
});

import { sanitizeSynced } from '../src/core/validate.js';

describe('validation des données importées', () => {
  const base = { schema: 3, pages: [], configs: {}, cardStyles: {}, font: 'system', updatedAt: 0 };
  it('rejette un état sans page exploitable', () => {
    expect(sanitizeSynced({ pages: [{ items: 'x' }] }, base)).toBeNull();
    expect(sanitizeSynced(null, base)).toBeNull();
  });
  it('borne les coordonnées, retire les éléments invalides et les doublons', () => {
    const r = sanitizeSynced({ pages: [{ id: 'p', title: 't', items: [
      { id: 'a', type: 'clock', col: '3; background:red', span: 9999, row: -5, rspan: 2 },
      { id: 'a', type: 'clock' }, { type: 'x' }, 'n\'importe quoi'
    ] }] }, base);
    expect(r.pages[0].items).toEqual([{ id: 'a', type: 'clock', col: 1, span: 200, row: 1, rspan: 2 }]);
  });
});
