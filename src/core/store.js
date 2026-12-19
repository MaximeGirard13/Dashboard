/*
 * Store central de l'application : une seule source de vérité, persistée en
 * localStorage et (optionnellement) synchronisée via le Worker Cloudflare (D1).
 *
 *  - `synced`  : ce qui suit l'utilisateur d'un appareil à l'autre
 *                (pages, configuration des widgets, styles, police).
 *  - `device`  : ce qui reste propre à l'appareil (page/onglet actifs).
 */
import { sanitizeSynced } from './validate.js';
import { defaultPages } from '../layout/catalog.js';
import { readLegacyState } from './migrations.js';

export const STORAGE_KEY = 'dashboard_state_v3';
const SCHEMA_VERSION = 3;

const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));

export function emptySynced() {
  return { schema: SCHEMA_VERSION, pages: defaultPages(), configs: {}, cardStyles: {}, font: 'system', updatedAt: 0 };
}

export class Store {
  constructor({ storage = globalThis.localStorage, defaults = { city: 'Cugnaux' } } = {}) {
    this.storage = storage;
    this.defaults = defaults;
    this.listeners = new Set();
    this.synced = emptySynced();
    this.device = { activePageId: 'page_1', activeTab: 'home' };
  }

  load() {
    const saved = this.readSaved();
    if (saved) {
      this.synced = sanitizeSynced(saved.synced, emptySynced()) || emptySynced();
      this.device = { ...this.device, ...saved.device };
    } else {
      const legacy = readLegacyState(this.storage, this.defaults);
      if (legacy) {
        if (legacy.layout) {
          this.synced.pages = legacy.layout.pages;
          this.device.activePageId = legacy.layout.activePageId;
        }
        this.synced.configs = legacy.configs;
        this.synced.cardStyles = legacy.cardStyles;
        if (legacy.prefs.font) this.synced.font = legacy.prefs.font;
        if (legacy.prefs.activeTab) this.device.activeTab = legacy.prefs.activeTab;
        this.synced.updatedAt = Date.now();
      }
    }
    this.ensureActivePage();
    this.persist();
    return this;
  }

  readSaved() {
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : null;
      return parsed && parsed.synced && Array.isArray(parsed.synced.pages) && parsed.synced.pages.length ? parsed : null;
    } catch {
      return null;
    }
  }

  persist() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ synced: this.synced, device: this.device }));
    } catch (e) {
      console.warn('Sauvegarde locale impossible', e);
    }
  }

  ensureActivePage() {
    if (!this.synced.pages.some((p) => p.id === this.device.activePageId)) {
      this.device.activePageId = this.synced.pages[0].id;
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit(origin) {
    for (const fn of this.listeners) fn({ origin, store: this });
  }

  /* ---------- Lecture ---------- */

  get pages() { return this.synced.pages; }
  get font() { return this.synced.font || 'system'; }

  activePage() {
    return this.synced.pages.find((p) => p.id === this.device.activePageId) || this.synced.pages[0];
  }

  config(instId) { return this.synced.configs[instId] || {}; }
  cardStyle(instId) { return this.synced.cardStyles[instId] || {}; }

  /* ---------- Écriture ---------- */

  /** Modifie les données synchronisées, sauvegarde et notifie (origin 'local'). */
  update(mutator) {
    mutator(this.synced);
    this.synced.updatedAt = Date.now();
    this.ensureActivePage();
    this.persist();
    this.emit('local');
  }

  /** Modifie uniquement l'état propre à l'appareil (non synchronisé). */
  updateDevice(patch) {
    Object.assign(this.device, patch);
    this.ensureActivePage();
    this.persist();
  }

  setConfig(instId, cfg) {
    this.update((s) => { s.configs[instId] = cfg; });
  }

  setCardStyle(instId, style) {
    this.update((s) => {
      if (style) s.cardStyles[instId] = style;
      else delete s.cardStyles[instId];
    });
  }

  removeInstanceData(instId) {
    this.update((s) => {
      delete s.configs[instId];
      delete s.cardStyles[instId];
    });
  }

  /** Remplace l'état synchronisé par une version distante plus récente. */
  applyRemote(remoteSynced) {
    const clean = sanitizeSynced(remoteSynced, emptySynced());
    if (!clean) return false;
    this.synced = clean;
    this.ensureActivePage();
    this.persist();
    this.emit('remote');
    return true;
  }

  snapshot() {
    return clone(this.synced);
  }

  /** Sauvegarde exportable (fichier JSON). */
  exportData() {
    return { app: 'dashboard', format: SCHEMA_VERSION, exportedAt: new Date().toISOString(), synced: this.snapshot() };
  }

  /**
   * Importe soit une sauvegarde exportée, soit un instantané des anciennes
   * clés localStorage (`{ legacy: { cle: valeur } }`, cf. migrer.html).
   */
  importData(data) {
    let synced = null;
    if (data?.synced && Array.isArray(data.synced.pages)) {
      synced = sanitizeSynced(data.synced, emptySynced());
    } else if (data?.legacy && typeof data.legacy === 'object') {
      const mem = new Map(Object.entries(data.legacy).map(([k, v]) => [k, String(v)]));
      const legacy = readLegacyState({ getItem: (k) => (mem.has(k) ? mem.get(k) : null) }, this.defaults);
      if (!legacy) return false;
      synced = emptySynced();
      if (legacy.layout) synced.pages = legacy.layout.pages;
      synced.configs = legacy.configs;
      synced.cardStyles = legacy.cardStyles;
      if (legacy.prefs.font) synced.font = legacy.prefs.font;
    }
    if (!synced || !synced.pages.length) return false;
    this.synced = synced;
    this.synced.updatedAt = Date.now();
    this.ensureActivePage();
    this.persist();
    this.emit('import');
    return true;
  }
}
