import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TIMERS_KEY, Timers } from '../src/core/timers.js';
import { MAX_DURATION, MINUTE, formatDuration, parsePresets } from '../src/lib/duration.js';

function memoryStorage() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
}
const open = (storage) => { const t = new Timers(); t.load(storage); return t; };

describe('durées', () => {
  it('affiche minutes, secondes et heures', () => {
    expect([0, 1, 90000, 3600000, 3661000].map(formatDuration)).toEqual(['0:00', '0:01', '1:30', '1:00:00', '1:01:01']);
  });
  it('lit les raccourcis saisis librement', () => {
    expect(parsePresets('10, 3 5;3 0 1000')).toEqual([3, 5, 10]);
    expect(parsePresets('')).toEqual([]);
  });
});

describe('minuteurs', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('décompte, sonne jusqu\'à l\'arrêt, puis repropose la même durée', () => {
    const t = open(memoryStorage());
    t.startWith('a', 3 * MINUTE);
    vi.advanceTimersByTime(MINUTE);
    expect(t.left('a')).toBe(2 * MINUTE);
    vi.advanceTimersByTime(10 * MINUTE);
    expect(t.get('a').state).toBe('ringing');
    expect(t.active).toBe(true);
    t.toggle('a');
    expect(t.get('a')).toMatchObject({ state: 'idle', remaining: 3 * MINUTE });
    expect(t.active).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('garde le temps restant pendant la pause', () => {
    const t = open(memoryStorage());
    t.startWith('a', 5 * MINUTE);
    vi.advanceTimersByTime(MINUTE);
    t.toggle('a');
    vi.advanceTimersByTime(30 * MINUTE);
    expect(t.left('a')).toBe(4 * MINUTE);
    t.toggle('a');
    vi.advanceTimersByTime(MINUTE);
    expect(t.left('a')).toBe(3 * MINUTE);
  });

  it('ajoute ou retire du temps sans changer la durée mémorisée', () => {
    const t = open(memoryStorage());
    t.startWith('a', 2 * MINUTE);
    t.adjust('a', MINUTE);
    expect(t.left('a')).toBe(3 * MINUTE);
    t.adjust('a', -MINUTE);
    t.adjust('a', -MINUTE);
    t.adjust('a', -MINUTE); // refusé : il ne resterait rien
    expect(t.left('a')).toBe(MINUTE);
    t.adjust('a', MAX_DURATION); // refusé : trop long
    expect(t.left('a')).toBe(MINUTE);
    vi.advanceTimersByTime(MINUTE);
    t.adjust('a', MINUTE); // « +1 min » pendant la sonnerie
    expect(t.get('a').state).toBe('running');
    expect(t.left('a')).toBe(MINUTE);
    t.reset('a');
    expect(t.left('a')).toBe(2 * MINUTE);
  });

  it('continue après un rechargement et sonne si la fin est passée entre-temps', () => {
    const storage = memoryStorage();
    open(storage).startWith('a', 10 * MINUTE);
    vi.clearAllTimers();
    vi.setSystemTime(Date.now() + 4 * MINUTE);
    expect(open(storage).left('a')).toBe(6 * MINUTE);
    vi.setSystemTime(Date.now() + 10 * MINUTE);
    expect(open(storage).get('a').state).toBe('ringing');
    vi.setSystemTime(Date.now() + 24 * 60 * MINUTE);
    expect(open(storage).get('a').state).toBe('idle');
  });

  it('ignore les données abîmées et oublie les cartes supprimées', () => {
    const storage = memoryStorage();
    storage.setItem(TIMERS_KEY, '{"x":{"state":"running","duration":"abc"},"y":null}');
    const t = open(storage);
    expect(t.items.size).toBe(0);
    t.startWith('a', MINUTE);
    t.startWith('b', MINUTE);
    t.prune(new Set(['b']));
    expect(Object.keys(JSON.parse(storage.getItem(TIMERS_KEY)))).toEqual(['b']);
  });
});
