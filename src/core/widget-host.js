/*
 * Cycle de vie des widgets de la page affichée : rendu, horloge (1 s),
 * rafraîchissements réseau périodiques, pause quand l'appli est en arrière-plan,
 * reprise au retour du réseau.
 */
import { WIDGETS } from '../widgets/index.js';
import { applyCardStyle } from '../ui/card-style.js';

export class WidgetHost {
  constructor({ store, defaults }) {
    this.store = store;
    this.defaults = defaults;
    this.mounted = new Map(); // instId -> { card, inst, def }
    this.lastRefresh = new Map(); // instId -> timestamp
    this.ticker = null;
    this.lastDay = new Date().getDate();
    this.ctx = this.createContext();
  }

  createContext() {
    const host = this;
    return {
      defaults: this.defaults,
      cfg(inst) {
        const def = WIDGETS[inst.type];
        const merged = { ...def.defaults(host.defaults), ...(def.shared ? host.store.shared[inst.type] : host.store.config(inst.id)) };
        return def.normalize ? def.normalize(merged, host.defaults) : merged;
      },
      setCfg(inst, cfg) {
        if (WIDGETS[inst.type].shared) host.store.setShared(inst.type, cfg);
        else host.store.setConfig(inst.id, cfg);
      },
      setTitle(card, inst, title) {
        card.dataset.defaultTitle = title;
        applyCardStyle(card, host.store.cardStyle(inst.id));
      },
      refresh(inst, opts) { return host.refreshOne(inst.id, opts); },
      configure(inst) { host.configure(inst.id); }
    };
  }

  /** Construit le contenu d'une carte (appelé par le LayoutManager). */
  build(card, inst) {
    const def = WIDGETS[inst.type];
    if (!def) { card.textContent = 'Widget inconnu : ' + inst.type; card.classList.add('status-msg'); return; }
    def.render(card, inst, this.ctx);
    if (!card.dataset.defaultTitle) {
      card.dataset.defaultTitle = card.querySelector('[data-role="card-header-title"]')?.textContent || '';
    }
    applyCardStyle(card, this.store.cardStyle(inst.id));
    this.mounted.set(inst.id, { card, inst, def });
  }

  /** Appelé après le rendu complet d'une page. */
  afterRender(page) {
    const ids = new Set(page.items.map((i) => i.id));
    for (const [id, m] of this.mounted) {
      if (!ids.has(id) || !m.card.isConnected) this.unmount(id, false);
    }
    const now = new Date();
    for (const m of this.mounted.values()) {
      m.def.tick?.(m.card, m.inst, this.ctx, now);
      this.refreshOne(m.inst.id);
    }
  }

  unmount(instId, removeData) {
    const m = this.mounted.get(instId);
    m?.def.dispose?.(m.inst);
    this.mounted.delete(instId);
    this.lastRefresh.delete(instId);
    if (removeData) this.store.removeInstanceData(instId);
  }

  async refreshOne(instId, opts) {
    const m = this.mounted.get(instId);
    if (!m?.def.refresh) return;
    this.lastRefresh.set(instId, Date.now());
    try {
      await m.def.refresh(m.card, m.inst, this.ctx, opts);
    } catch (e) {
      console.warn('Rafraîchissement échoué', m.inst.type, e);
    }
  }

  configure(instId) {
    const m = this.mounted.get(instId);
    m?.def.configure?.(m.inst, this.ctx, m.card);
  }

  refreshAll({ force = false } = {}) {
    for (const id of this.mounted.keys()) this.refreshOne(id, { force });
  }

  /** Actualise les widgets dont les réglages sont partagés entre appareils. */
  refreshShared() {
    for (const [id, m] of this.mounted) if (m.def.shared) this.refreshOne(id);
  }

  tick() {
    const now = new Date();
    for (const m of this.mounted.values()) {
      m.def.tick?.(m.card, m.inst, this.ctx, now);
      const every = m.def.refreshEvery;
      if (every && Date.now() - (this.lastRefresh.get(m.inst.id) || 0) >= every) this.refreshOne(m.inst.id);
    }
    if (now.getDate() !== this.lastDay) {
      this.lastDay = now.getDate();
      this.refreshAll({ force: true }); // changement de jour : agendas, prévisions…
    }
  }

  start() {
    const run = () => {
      clearInterval(this.ticker);
      this.ticker = setInterval(() => this.tick(), 1000);
    };
    run();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { clearInterval(this.ticker); this.ticker = null; return; }
      this.tick();
      run();
    });
    window.addEventListener('online', () => this.refreshAll({ force: true }));
  }
}
