import { cardHeader, cfgButton } from './common.js';
import { role } from '../lib/dom.js';
import { isMarketOpen } from '../lib/schedule.js';
import { openModal, field } from '../ui/modal.js';

const DEFAULT_PRESET = 'EURONEXT:AI|Air Liquide';
const SYMBOL_RE = /^[A-Z0-9_.!-]+:[A-Z0-9_.!-]+$|^[A-Z0-9_.!-]+$/;

export function stockInfo(cfg) {
  if (cfg.preset === 'CUSTOM|Action perso' && cfg.customSymbol) {
    const sym = cfg.customSymbol.trim().toUpperCase();
    if (SYMBOL_RE.test(sym)) return { symbol: sym, name: sym };
  }
  const [symbol = 'EURONEXT:AI', name = 'Action'] = String(cfg.preset || DEFAULT_PRESET).split('|');
  return { symbol, name };
}

export default {
  type: 'stock',
  cardStyle: { padding: '5px' },
  defaults: () => ({ preset: DEFAULT_PRESET, customSymbol: '' }),

  render(card) {
    card.innerHTML = cardHeader('Action', '<span data-role="session">● --</span>' + cfgButton(), { titleStyle: 'padding:0 2px' })
      + '<div class="tradingview-widget-container" data-role="tv"></div>';
  },

  /** Le widget TradingView est (ré)injecté uniquement quand le symbole change. */
  refresh(card, inst, ctx) {
    const info = stockInfo(ctx.cfg(inst));
    ctx.setTitle(card, inst, info.name + ' • ' + info.symbol.split(':').pop());
    const container = role(card, 'tv');
    if (container.dataset.symbol !== info.symbol) {
      container.dataset.symbol = info.symbol;
      container.innerHTML = '<div class="tradingview-widget-container__widget"></div>';
      const script = document.createElement('script');
      script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js';
      script.async = true;
      script.textContent = JSON.stringify({
        symbol: info.symbol, width: '100%', height: '100%', locale: 'fr',
        dateRange: '1D', colorTheme: 'dark', isTransparent: true, autosize: true,
        largeChartUrl: '', chartOnly: false, noTimeScale: false
      });
      container.appendChild(script);
    }
    this.tick(card, inst, ctx, new Date(0));
  },

  tick(card, inst, ctx, now) {
    if (now.getTime() !== 0 && now.getSeconds() !== 0) return; // une fois par minute
    const open = isMarketOpen(stockInfo(ctx.cfg(inst)).symbol);
    const el = role(card, 'session');
    el.textContent = open ? '● Ouvert' : '● Fermé';
    el.style.color = open ? 'var(--green)' : 'var(--muted)';
  },

  configure(inst, ctx) {
    const cfg = ctx.cfg(inst);
    openModal('stockPickerModal', {
      fill() {
        field('cfgStockPreset').value = cfg.preset;
        field('cfgStockCustomSymbol').value = cfg.customSymbol;
      },
      save() {
        ctx.setCfg(inst, { preset: field('cfgStockPreset').value, customSymbol: field('cfgStockCustomSymbol').value.trim() });
        ctx.refresh(inst);
      }
    });
  }
};
