import { cardHeader, refreshButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { fmtEur, hhmm } from '../lib/format.js';
import { getBitcoin } from '../services/bitcoin.js';

function sparkline(svg, values, gradId) {
  if (!svg || values.length < 2) return;
  const min = Math.min(...values), max = Math.max(...values), span = (max - min) || 1;
  const w = 260, h = 70, pad = 5;
  const pts = values.map((v, i) => ((i / (values.length - 1)) * w).toFixed(1) + ',' + (h - pad - ((v - min) / span) * (h - pad * 2)).toFixed(1));
  const stroke = values[values.length - 1] >= values[0] ? '#4ade80' : '#f87171';
  svg.innerHTML = '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">'
    + '<stop offset="0%" stop-color="' + stroke + '" stop-opacity="0.32"/><stop offset="100%" stop-color="' + stroke + '" stop-opacity="0"/></linearGradient></defs>'
    + '<path d="M0,' + h + ' L' + pts.join(' L') + ' L' + w + ',' + h + ' Z" fill="url(#' + gradId + ')"/>'
    + '<path d="M' + pts.join(' L') + '" fill="none" stroke="' + stroke + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
}

export default {
  type: 'bitcoin',
  refreshEvery: 60 * 1000,
  defaults: () => ({}),

  render(card) {
    card.innerHTML = cardHeader('Crypto • Temps réel', '<span data-role="sync">--:--</span>' + refreshButton())
      + '<div class="fin-top"><div class="fin-logo">₿</div><div class="min-w-0"><div class="fin-name">Bitcoin</div><div class="fin-ticker" data-role="usd">BTC/EUR • -- $</div></div></div>'
      + '<div class="fin-price-row"><div class="fin-price" data-role="price">-- €</div><div class="fin-change chg-up" data-role="chg">-- %</div></div>'
      + '<div class="spark-box"><svg class="spark-svg" data-role="spark" viewBox="0 0 260 70" preserveAspectRatio="none"></svg><div class="spark-caption"><span>7 jours</span><span data-role="range">-- €</span></div></div>'
      + '<div class="fin-stats"><div class="fin-stat">Bas 24h<strong data-role="low">-- €</strong></div><div class="fin-stat">Haut 24h<strong data-role="high">-- €</strong></div><div class="fin-stat">Var. 24h<strong data-role="diff">-- €</strong></div></div>';
  },

  async refresh(card, inst, ctx, { force = false } = {}) {
    try {
      const b = await getBitcoin(force ? 0 : 55000);
      const up = b.pct >= 0;
      setText(card, 'price', fmtEur(b.priceEur));
      setText(card, 'usd', 'BTC/EUR • ' + Math.round(b.priceUsd).toLocaleString('fr-FR') + ' $');
      const chg = setText(card, 'chg', (up ? '+' : '') + b.pct.toFixed(2) + ' %');
      chg.className = 'fin-change ' + (up ? 'chg-up' : 'chg-down');
      setText(card, 'low', fmtEur(b.lowEur));
      setText(card, 'high', fmtEur(b.highEur));
      setText(card, 'diff', (b.diffEur >= 0 ? '+' : '') + fmtEur(b.diffEur));
      if (b.closes.length > 1) {
        setText(card, 'range', Math.round(Math.min(...b.closes)).toLocaleString('fr-FR') + '€ – ' + Math.round(Math.max(...b.closes)).toLocaleString('fr-FR') + '€');
        sparkline(role(card, 'spark'), b.closes, 'grad_' + inst.id.replace(/[^a-z0-9_]/gi, ''));
      }
      setText(card, 'sync', hhmm(new Date(b.at)));
    } catch {
      setText(card, 'sync', '⚠️ Réseau');
    }
  }
};
