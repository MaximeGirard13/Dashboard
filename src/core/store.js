/*
 * Store central de l'application : une seule source de vérité, persistée en
 * localStorage.
 *
 *  - `local`   : l'organisation de CET appareil (pages, tailles, réglages des
 *                widgets, styles, police). Jamais synchronisée.
 *  - `shared`  : ce qui est commun à tous les appareils (les anniversaires),
 *                synchronisé via le Worker Cloudflare (D1) si un code est saisi.
 *  - `device`  : page et onglet affichés.
 */
import { sanitizeBirthdays, sanitizeLocal, sanitizeShared } from './validate.js';
import { defaultPages } from '../layout/catalog.js';
import { collectBirthdays, doubleRows, mergeBirthdays, readLegacyState } from './migrations.js';

export const STORAGE_KEY = 'dashboard_state_v4';
/** Ancien format, où tout était synchronisé. Lu une fois puis laissé en place, comme sauvegarde. */
export const V3_KEY = 'dashboard_state_v3';
/** Copies de l'organisation prises à chaque changement de version de l'appli. */
export const BACKUPS_KEY = 'dashboard_layout_backups';
const MAX_BACKUPS = 5;
const SCHEMA_VERSION = 4;

const clone = (v) => (typeof structuredClone === 'function' ? structuredClone(v) : JSON.parse(JSON.stringify(v)));
const hasBirthdays = (b) => Boolean(b.url || b.manual.trim());
const sameBirthdays = (a, b) => a.url === b.url && a.filter === b.filter && a.manual === b.manual;

export function emptyLocal() {
  return { schema: SCHEMA_VERSION, pages: defaultPages(), configs: {}, cardStyles: {}, font: 'system' };
}

/** Convertit un état au format 3 (validé) en { local, birthdays }. */
function fromV3(raw) {
  const state = sanitizeLocal(raw, emptyLocal());
  if (!state) return null;
  return { local: { ...state, pages: state.pages.map(doubleRows) }, birthdays: collectBirthdays(state) };
}

/** Convertit les réglages d'avant la PWA en { local, birthdays }. */
function fromLegacy(legacy) {
  const local = emptyLocal();
  if (legacy.layout) local.pages = legacy.layout.pages.map(doubleRows);
  local.configs = legacy.configs;
  local.cardStyles = legacy.cardStyles;
  if (legacy.prefs.font) local.font = legacy.prefs.font;
  return { local, birthdays: collectBirthdays(local) };
}

export class Store {
  constructor({ storage = globalThis.localStorage, defaults = { city: 'Cugnaux' } } = {}) {
    this.storage = storage;
    this.defaults = defaults;
    this.listeners = new Set();
    this.local = emptyLocal();
    this.shared = { birthdays: sanitizeBirthdays(null), updatedAt: 0 };
    this.device = { activePageId: 'page_1', activeTab: 'home' };
  }

  load() {
    const saved = this.readJson(STORAGE_KEY);
    const local = sanitizeLocal(saved?.local, emptyLocal());
    if (local) {
      this.local = local;
      this.shared = sanitizeShared(saved.shared) || this.shared;
      this.device = { ...this.device, ...saved.device };
    } else {
      this.loadOlderVersion();
    }
    this.ensureActivePage();
    this.persist();
    return this;
  }

  loadOlderVersion() {
    const v3 = this.readJson(V3_KEY);
    let old = v3 && fromV3(v3.synced);
    let updatedAt = Number(v3?.synced?.updatedAt) || Date.now();
    if (old) {
      this.device = { ...this.device, ...v3.device };
    } else {
      const legacy = readLegacyState(this.storage, this.defaults);
      if (!legacy) return;
      old = fromLegacy(legacy);
      updatedAt = Date.now();
      if (legacy.layout) this.device.activePageId = legacy.layout.activePageId;
      if (legacy.prefs.activeTab) this.device.activeTab = legacy.prefs.activeTab;
    }
    this.local = old.local;
    // Sans anniversaire, la date reste à 0 : cet appareil n'écrasera pas ceux des autres.
    if (hasBirthdays(old.birthdays)) this.shared = { birthdays: old.birthdays, updatedAt };
  }

  readJson(key) {
    try {
      return JSON.parse(this.storage.getItem(key) || 'null');
    } catch {
      return null;
    }
  }

  persist() {
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify({ local: this.local, shared: this.shared, device: this.device }));
    } catch (e) {
      console.warn('Sauvegarde locale impossible', e);
    }
  }

  ensureActivePage() {
    if (!this.local.pages.some((p) => p.id === this.device.activePageId)) {
      this.device.activePageId = this.local.pages[0].id;
    }
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** origin : 'local' | 'remote' | 'import' ; scope : 'local' (cet appareil) | 'shared'. */
  emit(origin, scope) {
    for (const fn of this.listeners) fn({ origin, scope, store: this });
  }

  /* ---------- Lecture ---------- */

  get pages() { return this.local.pages; }
  get font() { return this.local.font || 'system'; }

  activePage() {
    return this.local.pages.find((p) => p.id === this.device.activePageId) || this.local.pages[0];
  }

  config(instId) { return this.local.configs[instId] || {}; }
  cardStyle(instId) { return this.local.cardStyles[instId] || {}; }

  /* ---------- Organisation de l'appareil ---------- */

  update(mutator) {
    mutator(this.local);
    this.ensureActivePage();
    this.persist();
    this.emit('local', 'local');
  }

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

  /* ---------- Données partagées ---------- */

  setShared(key, value) {
    this.commitShared({ ...this.shared, [key]: value });
    this.emit('local', 'shared');
  }

  commitShared(next) {
    // Toujours plus récent que la version connue, même si l'horloge de l'appareil retarde.
    const updatedAt = Math.max(Date.now(), this.shared.updatedAt + 1);
    this.shared = { birthdays: sanitizeBirthdays(next.birthdays), updatedAt };
    this.persist();
  }

  /** Remplace les données partagées par une version distante plus récente. */
  applyRemote(remote) {
    const clean = sanitizeShared(remote);
    if (!clean) return false;
    this.shared = clean;
    this.persist();
    this.emit('remote', 'shared');
    return true;
  }

  /**
   * Premier contact avec la synchro : réunit les anniversaires du serveur et
   * de l'appareil. Retourne true s'il y a du nouveau à envoyer au serveur.
   */
  joinShared(remote) {
    const mine = this.shared.birthdays;
    if (!this.applyRemote(remote)) return this.shared.updatedAt > 0;
    const merged = mergeBirthdays(this.shared.birthdays, mine);
    if (sameBirthdays(merged, this.shared.birthdays)) return false;
    this.setShared('birthdays', merged);
    return true;
  }

  /* ---------- Protection lors des mises à jour ---------- */

  /** À chaque nouvelle version de l'appli, met de côté l'organisation en place. */
  protectLayout(version) {
    if (this.device.appVersion === version) return;
    if (!this.device.appVersion) {
      const v3 = this.readJson(V3_KEY);
      const old = v3 && fromV3(v3.synced);
      if (old) this.addBackup(old.local, Number(v3.synced.updatedAt) || 0);
    }
    this.addBackup(this.local, Date.now());
    this.updateDevice({ appVersion: version });
  }

  /** Copies disponibles, la plus récente d'abord : [{ at, local }]. */
  layoutBackups() {
    const list = this.readJson(BACKUPS_KEY);
    return Array.isArray(list) ? list.filter((b) => sanitizeLocal(b?.local, emptyLocal())) : [];
  }

  addBackup(local, at) {
    const list = this.layoutBackups();
    if (list.length && JSON.stringify(list[0].local) === JSON.stringify(local)) return;
    try {
      this.storage.setItem(BACKUPS_KEY, JSON.stringify([{ at, local }, ...list].slice(0, MAX_BACKUPS)));
    } catch (e) {
      console.warn('Copie de l\'organisation impossible', e);
    }
  }

  /** Remet une copie en place ; l'organisation actuelle est elle-même mise de côté. */
  restoreBackup(at) {
    const backup = this.layoutBackups().find((b) => b.at === at);
    if (!backup) return false;
    this.addBackup(this.local, Date.now());
    this.local = sanitizeLocal(backup.local, emptyLocal());
    this.ensureActivePage();
    this.persist();
    this.emit('import', 'local');
    return true;
  }

  /* ---------- Sauvegarde ---------- */

  exportData() {
    return {
      app: 'dashboard', format: SCHEMA_VERSION, exportedAt: new Date().toISOString(),
      local: clone(this.local), shared: clone(this.shared)
    };
  }

  /**
   * Importe une sauvegarde (format actuel ou 3), ou un instantané des anciennes
   * clés localStorage (`{ legacy: { cle: valeur } }`, cf. migrer.html).
   * L'organisation est remplacée ; les anniversaires, partagés, sont complétés.
   */
  importData(data) {
    let imported = null;
    if (data?.local) {
      const local = sanitizeLocal(data.local, emptyLocal());
      if (local) imported = { local, birthdays: sanitizeBirthdays(data.shared?.birthdays) };
    } else if (data?.synced) {
      imported = fromV3(data.synced);
    } else if (data?.legacy && typeof data.legacy === 'object') {
      const mem = new Map(Object.entries(data.legacy).map(([k, v]) => [k, String(v)]));
      const legacy = readLegacyState({ getItem: (k) => (mem.has(k) ? mem.get(k) : null) }, this.defaults);
      if (legacy) imported = fromLegacy(legacy);
    }
    if (!imported) return false;
    this.local = imported.local;
    this.ensureActivePage();
    this.persist();
    const merged = mergeBirthdays(this.shared.birthdays, imported.birthdays);
    if (!sameBirthdays(merged, this.shared.birthdays)) this.setShared('birthdays', merged);
    this.emit('import', 'local');
    return true;
  }
}
