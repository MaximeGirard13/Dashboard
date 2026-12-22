/*
 * Minuteurs de l'appareil. Ils vivent en dehors des cartes : changer de page,
 * recharger l'appli ou la mettre à jour ne les arrête pas.
 *
 * États : idle (prêt) → running ⇄ paused → ringing (jusqu'à l'arrêt) → idle.
 */
import { MAX_DURATION, MINUTE } from '../lib/duration.js';

export const TIMERS_KEY = 'dashboard_timers';
/** Au-delà, un minuteur terminé pendant que l'appli était fermée n'est plus signalé. */
const FORGET_AFTER = 12 * 60 * MINUTE;
const TICK = 250;
const STATES = ['idle', 'running', 'paused', 'ringing'];

const fresh = () => ({ state: 'idle', duration: 5 * MINUTE, total: 5 * MINUTE, remaining: 5 * MINUTE, endsAt: 0 });
const isDuration = (v) => Number.isFinite(v) && v > 0 && v <= MAX_DURATION;

function sanitize(raw, now) {
  if (!raw || !STATES.includes(raw.state) || !isDuration(raw.duration)) return null;
  const t = { ...fresh(), duration: raw.duration, total: raw.duration, remaining: raw.duration };
  if (raw.state === 'idle' || !isDuration(raw.total)) return t;
  if (raw.state === 'paused') {
    return isDuration(raw.remaining) ? { ...t, state: 'paused', total: raw.total, remaining: raw.remaining } : t;
  }
  if (!Number.isFinite(raw.endsAt) || raw.endsAt > now + MAX_DURATION || now - raw.endsAt > FORGET_AFTER) return t;
  return { ...t, state: raw.state, total: raw.total, endsAt: raw.endsAt };
}

export class Timers {
  constructor({ storage = null, now = Date.now } = {}) {
    this.storage = storage;
    this.now = now;
    this.items = new Map(); // id de la carte -> minuteur
    this.listeners = new Set();
    this.interval = null;
  }

  load(storage) {
    this.storage = storage;
    try {
      const saved = JSON.parse(storage.getItem(TIMERS_KEY) || '{}') || {};
      for (const [id, raw] of Object.entries(saved)) {
        const t = sanitize(raw, this.now());
        if (t) this.items.set(id, t);
      }
    } catch { /* données illisibles : on repart de zéro */ }
    this.tick();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  get(id) { return this.items.get(id) || fresh(); }
  inState(state) { return [...this.items].filter(([, t]) => t.state === state).map(([id, t]) => ({ id, ...t })); }
  /** Vrai si un minuteur tourne ou sonne : l'appli ne doit ni se recharger ni laisser l'écran s'éteindre. */
  get active() { return [...this.items.values()].some((t) => t.state === 'running' || t.state === 'ringing'); }

  left(id) {
    const t = this.get(id);
    if (t.state === 'running') return Math.max(0, t.endsAt - this.now());
    return t.state === 'ringing' ? 0 : t.remaining;
  }

  /* ---------- Actions ---------- */

  /** Lance une durée choisie, qui devient celle proposée la fois suivante. */
  startWith(id, duration) {
    if (!isDuration(duration)) return;
    this.set(id, { state: 'running', duration, total: duration, endsAt: this.now() + duration });
  }

  /** Bouton principal : démarrer, mettre en pause, reprendre ou arrêter la sonnerie. */
  toggle(id) {
    const t = this.get(id);
    if (t.state === 'ringing') this.reset(id);
    else if (t.state === 'running') this.set(id, { state: 'paused', remaining: Math.max(1, this.left(id)) });
    else this.set(id, { state: 'running', endsAt: this.now() + t.remaining });
  }

  /** Revient à la durée de départ, prête à être relancée. */
  reset(id) {
    const { duration } = this.get(id);
    this.set(id, { state: 'idle', total: duration, remaining: duration, endsAt: 0 });
  }

  /** Ajoute ou retire du temps. Pendant la sonnerie, relance pour cette durée. */
  adjust(id, delta) {
    const t = this.get(id);
    if (!this.canAdjust(id, delta)) return;
    if (t.state === 'ringing') {
      this.set(id, { state: 'running', total: delta, endsAt: this.now() + delta });
    } else if (t.state === 'idle') {
      const duration = t.duration + delta;
      this.set(id, { duration, total: duration, remaining: duration });
    } else {
      const left = this.left(id) + delta;
      this.set(id, { total: Math.max(left, Math.min(MAX_DURATION, t.total + delta)), remaining: left, endsAt: t.endsAt && t.endsAt + delta });
    }
  }

  canAdjust(id, delta) {
    const left = this.left(id) + delta;
    return left > 0 && left <= MAX_DURATION;
  }

  /** Oublie les minuteurs dont la carte n'existe plus. */
  prune(ids) {
    const gone = [...this.items.keys()].filter((id) => !ids.has(id));
    if (!gone.length) return;
    gone.forEach((id) => this.items.delete(id));
    this.changed();
  }

  /* ---------- Interne ---------- */

  set(id, patch) {
    this.items.set(id, { ...this.get(id), ...patch });
    this.changed();
  }

  changed() {
    try {
      this.storage?.setItem(TIMERS_KEY, JSON.stringify(Object.fromEntries(this.items)));
    } catch (e) {
      console.warn('Sauvegarde du minuteur impossible', e);
    }
    this.tick();
  }

  tick() {
    const now = this.now();
    const done = [...this.items.entries()].filter(([, t]) => t.state === 'running' && t.endsAt <= now);
    if (done.length) {
      done.forEach(([id, t]) => this.items.set(id, { ...t, state: 'ringing' }));
      this.changed(); // enregistre puis repasse ici
      return;
    }
    if (this.active && !this.interval) this.interval = setInterval(() => this.tick(), TICK);
    if (!this.active) { clearInterval(this.interval); this.interval = null; }
    this.listeners.forEach((fn) => fn());
  }
}

/** Minuteurs de cet appareil, partagés par les cartes et l'alarme. */
export const timers = new Timers();
