import { describe, expect, it } from 'vitest';
import { Store, STORAGE_KEY, V3_KEY } from '../src/core/store.js';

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
    expect(JSON.parse(storage.getItem(STORAGE_KEY)).local.font).toBe('mono');
  });

  it('notifie et horodate les modifications', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    const events = [];
    s.subscribe((e) => events.push(e.origin + ':' + e.scope));
    s.setConfig('clock', { tz: 'UTC' });
    expect(s.shared.updatedAt).toBe(0);
    s.setShared('birthdays', { manual: '14/03 Evan' });
    expect(events).toEqual(['local:local', 'local:shared']);
    expect(s.shared.updatedAt).toBeGreaterThan(0);
  });

  it('reçoit les anniversaires sans toucher à l\'organisation de l\'appareil', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    s.update((l) => { l.pages[0].title = 'Ma tablette'; });
    s.updateDevice({ activeTab: 'meteo' });
    const before = JSON.stringify(s.local);
    expect(s.applyRemote({ birthdays: { manual: '14/03 Evan' }, updatedAt: 5, pages: [], font: 'serif' })).toBe(true);
    expect(s.shared).toEqual({ birthdays: { url: '', filter: 'all', manual: '14/03 Evan' }, updatedAt: 5 });
    expect(JSON.stringify(s.local)).toBe(before);
    expect(s.device.activeTab).toBe('meteo');
    expect(s.applyRemote({ pages: [], updatedAt: 9 })).toBe(false); // ancien format
  });

  it('réunit les anniversaires au premier contact avec la synchro', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    expect(s.joinShared({ birthdays: { manual: '14/03 Evan' }, updatedAt: 5 })).toBe(false);
    s.setShared('birthdays', { manual: '02/01 Zoé' });
    expect(s.joinShared({ birthdays: { manual: '14/03 Evan' }, updatedAt: 5 })).toBe(true);
    expect(s.shared.birthdays.manual).toBe('14/03 Evan\n02/01 Zoé');
  });

  const v3 = () => ({
    synced: {
      schema: 3, font: 'serif', updatedAt: 1000, cardStyles: { c: { title: 'X' } },
      configs: { b1: { url: 'https://a/x.ics', filter: 'keyword', manual: '14/03 Evan' }, b2: { url: '', filter: 'all', manual: '02/01 Zoé' }, c: { tz: 'UTC' } },
      pages: [{ id: 'p', title: 'Salon', cols: 48, rows: 12, items: [
        { id: 'b1', type: 'birthdays', col: 1, span: 10, row: 1, rspan: 4 },
        { id: 'b2', type: 'birthdays', col: 11, span: 10, row: 5, rspan: 3 },
        { id: 'c', type: 'clock', col: 21, span: 10, row: 1, rspan: 4 }
      ] }]
    },
    device: { activePageId: 'p', activeTab: 'prev' }
  });

  it('reprend l\'organisation du format 3 sans rien perdre', () => {
    const storage = new MemoryStorage({ [V3_KEY]: JSON.stringify(v3()) });
    const s = new Store({ storage }).load();
    expect(s.activePage()).toMatchObject({ title: 'Salon', rows: 24 });
    expect(s.activePage().items[1]).toMatchObject({ row: 9, rspan: 6, col: 11, span: 10 });
    expect(s.config('c').tz).toBe('UTC');
    expect(s.cardStyle('c').title).toBe('X');
    expect(s.font).toBe('serif');
    expect(s.device.activeTab).toBe('prev');
    expect(s.shared).toEqual({ birthdays: { url: 'https://a/x.ics', filter: 'keyword', manual: '14/03 Evan\n02/01 Zoé' }, updatedAt: 1000 });
    // Second démarrage : la conversion n'est pas refaite.
    expect(new Store({ storage }).load().activePage().rows).toBe(24);
  });

  it('un appareil sans anniversaire n\'écrasera pas ceux des autres', () => {
    const old = v3();
    old.synced.configs = {};
    const s = new Store({ storage: new MemoryStorage({ [V3_KEY]: JSON.stringify(old) }) }).load();
    expect(s.shared.updatedAt).toBe(0);
  });

  it('retirer un widget Anniversaires garde les anniversaires', () => {
    const s = new Store({ storage: new MemoryStorage({ [V3_KEY]: JSON.stringify(v3()) }) }).load();
    s.removeInstanceData('b1');
    expect(s.shared.birthdays.manual).toContain('Evan');
  });

  it('importe une sauvegarde au format 3 en complétant les anniversaires', () => {
    const s = new Store({ storage: new MemoryStorage() }).load();
    s.setShared('birthdays', { manual: '30/06 Léa' });
    expect(s.importData({ app: 'dashboard', format: 3, synced: v3().synced })).toBe(true);
    expect(s.activePage()).toMatchObject({ title: 'Salon', rows: 24 });
    expect(s.shared.birthdays.manual).toBe('30/06 Léa\n14/03 Evan\n02/01 Zoé');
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
    expect(s.shared.birthdays.manual).toBe('14/03 Evan 2016');
    expect(s.importData({ foo: 1 })).toBe(false);
  });
});

import { sanitizeLocal } from '../src/core/validate.js';

describe('validation des données importées', () => {
  const base = { schema: 4, pages: [], configs: {}, cardStyles: {}, font: 'system' };
  it('rejette un état sans page exploitable', () => {
    expect(sanitizeLocal({ pages: [{ items: 'x' }] }, base)).toBeNull();
    expect(sanitizeLocal(null, base)).toBeNull();
  });
  it('borne les coordonnées, retire les éléments invalides et les doublons', () => {
    const r = sanitizeLocal({ pages: [{ id: 'p', title: 't', items: [
      { id: 'a', type: 'clock', col: '3; background:red', span: 9999, row: -5, rspan: 2 },
      { id: 'a', type: 'clock' }, { type: 'x' }, 'n\'importe quoi'
    ] }] }, base);
    expect(r.pages[0].items).toEqual([{ id: 'a', type: 'clock', col: 1, span: 200, row: 1, rspan: 2 }]);
  });
});

describe('mise à jour de l\'appli', () => {
  // État tel qu'enregistré sur les appareils : ne pas modifier, ajouter une migration si le format change.
  const saved = {
    local: {
      schema: 4, font: 'inter', configs: { c: { tz: 'UTC' } }, cardStyles: { c: { title: 'X' } },
      pages: [{ id: 'p', title: 'Salon', cols: 48, rows: 24, items: [{ id: 'c', type: 'clock', col: 3, span: 9, row: 5, rspan: 7, mw: 2, mh: 180 }] }]
    },
    shared: { birthdays: { url: '', filter: 'all', manual: '14/03 Evan' }, updatedAt: 7 },
    device: { activePageId: 'p', activeTab: 'home', appVersion: '1' }
  };
  const boot = (storage, version) => { const s = new Store({ storage }).load(); s.protectLayout(version); return s; };

  it('garde l\'organisation à l\'identique', () => {
    const s = boot(new MemoryStorage({ [STORAGE_KEY]: JSON.stringify(saved) }), '2');
    expect(s.local).toEqual(saved.local);
    expect(s.shared).toEqual(saved.shared);
  });

  it('garde une copie par version, que l\'on peut remettre en place', () => {
    const storage = new MemoryStorage({ [STORAGE_KEY]: JSON.stringify(saved) });
    const s = boot(storage, '2');
    boot(storage, '2');
    expect(s.layoutBackups()).toHaveLength(1);
    s.update((l) => { l.pages[0].title = 'Cassé'; });
    expect(s.restoreBackup(s.layoutBackups()[0].at)).toBe(true);
    expect(s.local).toEqual(saved.local);
    expect(s.layoutBackups()[0].local.pages[0].title).toBe('Cassé');
  });
});
