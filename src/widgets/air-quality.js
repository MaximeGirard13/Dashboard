import { cardHeader, cfgButton, refreshButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { fetchAirQuality } from '../services/open-meteo.js';
import { locationDefaults, normalizeLocation, openCityModal } from './weather-common.js';

export function aqiLevel(aqi) {
  if (aqi > 80) return { label: 'Tr. mauvais', color: '#f87171' };
  if (aqi > 60) return { label: 'Mauvais', color: '#fb923c' };
  if (aqi > 40) return { label: 'Moyen', color: '#facc15' };
  if (aqi > 20) return { label: 'Correct', color: '#a3e635' };
  return { label: 'Bon', color: '#4ade80' };
}

function pollenLevel(v) {
  if (v === 0) return ['Nul', 'var(--muted)'];
  if (v < 15) return ['Bas', 'var(--green)'];
  if (v < 50) return ['Mod.', 'var(--yellow)'];
  return ['Fort', 'var(--red)'];
}

export default {
  type: 'airquality',
  refreshEvery: 10 * 60 * 1000,
  defaults: locationDefaults,
  normalize: normalizeLocation,

  render(card) {
    card.innerHTML = cardHeader('Air', refreshButton() + cfgButton())
      + '<div class="air-dedicated-body"><div class="air-main-row"><span class="aqi-badge" data-role="badge">Air --</span><span class="air-index-num" data-role="score">IQA --</span></div>'
      + '<div class="pollen-dedicated-grid" data-role="pollens"></div></div>';
  },

  async refresh(card, inst, ctx) {
    const loc = ctx.cfg(inst);
    ctx.setTitle(card, inst, 'Air • ' + loc.name);
    try {
      const c = (await fetchAirQuality(loc)).current;
      const aqi = Math.round(c.european_aqi || 0);
      const lvl = aqiLevel(aqi);
      const badge = setText(card, 'badge', lvl.label);
      badge.style.background = lvl.color + '22';
      badge.style.color = lvl.color;
      setText(card, 'score', 'IQA ' + aqi);
      role(card, 'pollens').innerHTML = [
        ['Gram.', c.grass_pollen], ['Boul.', c.birch_pollen], ['Aulne', c.alder_pollen], ['Ambr.', c.ragweed_pollen]
      ].map(([label, val]) => {
        const [txt, col] = pollenLevel(val ? Math.round(val) : 0);
        return '<div class="p-chip"><span>' + label + '</span><strong style="color:' + col + '">' + txt + '</strong></div>';
      }).join('');
    } catch {
      setText(card, 'score', '⚠️ Hors ligne');
    }
  },

  configure(inst, ctx) { openCityModal('Qualité de l\'air', inst, ctx); }
};
