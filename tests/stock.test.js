import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import stock, { RELOAD_EVERY } from '../src/widgets/stock.js';

describe('rechargement du graphique boursier', () => {
  const inst = { id: 's1' };
  let tv, card, ctx;

  beforeEach(() => {
    vi.useFakeTimers({ now: new Date('2027-01-04T10:00:30Z') });
    vi.stubGlobal('navigator', { onLine: true });
    tv = { dataset: { symbol: 'EURONEXT:AI', loadedAt: String(Date.now()) } };
    card = { querySelector: () => tv };
    ctx = { refresh: vi.fn() };
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  const tickAfter = (ms) => {
    vi.advanceTimersByTime(ms);
    stock.tick(card, inst, ctx, new Date());
  };

  it('laisse un graphique récent en place', () => {
    tickAfter(RELOAD_EVERY - 1000);
    expect(ctx.refresh).not.toHaveBeenCalled();
  });

  it('recharge un graphique ancien, qui a pu planter', () => {
    tickAfter(RELOAD_EVERY);
    expect(ctx.refresh).toHaveBeenCalledWith(inst, { force: true });
  });

  it('garde le graphique affiché hors connexion', () => {
    navigator.onLine = false;
    tickAfter(RELOAD_EVERY * 2);
    expect(ctx.refresh).not.toHaveBeenCalled();
  });
});
