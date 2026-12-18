/* Éphéméride : date du jour, semaine, phase de lune, lever/coucher et durée du jour. */
import { cardHeader, cfgButton } from './common.js';
import { setText } from '../lib/dom.js';
import { isoWeek, moonPhase } from '../lib/schedule.js';
import { fetchCurrentAndDaily } from '../services/open-meteo.js';
import { locationDefaults, normalizeLocation, openCityModal } from './weather-common.js';

function dayOfYear(d) {
  return Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - new Date(d.getFullYear(), 0, 0)) / 864e5);
}

export default {
  type: 'ephemeris',
  refreshEvery: 60 * 60 * 1000,
  defaults: locationDefaults,
  normalize: normalizeLocation,

  render(card) {
    card.innerHTML = cardHeader('Éphéméride', cfgButton())
      + '<div class="eph-body"><div class="eph-date"><span class="eph-day" data-role="day">--</span><span class="eph-month" data-role="month">--</span></div>'
      + '<div class="eph-info"><div data-role="weekday" class="eph-weekday">--</div><div data-role="week" class="eph-sub">Semaine --</div>'
      + '<div class="eph-moon"><span data-role="moon-ico">🌑</span> <span data-role="moon">--</span></div>'
      + '<div class="eph-sub" data-role="sun">🌅 --:-- • 🌇 --:--</div><div class="eph-sub" data-role="length">Durée du jour --</div></div></div>';
  },

  tick(card, inst, ctx, now) {
    if (now.getSeconds() !== 0 && card.dataset.ephReady) return;
    card.dataset.ephReady = '1';
    setText(card, 'day', String(now.getDate()));
    setText(card, 'month', now.toLocaleDateString('fr-FR', { month: 'short' }).replace('.', ''));
    setText(card, 'weekday', now.toLocaleDateString('fr-FR', { weekday: 'long' }));
    setText(card, 'week', 'Semaine ' + isoWeek(now) + ' • jour ' + dayOfYear(now));
    const moon = moonPhase(now);
    setText(card, 'moon-ico', moon.icon);
    setText(card, 'moon', moon.label + ' (' + moon.illumination + ' %)');
  },

  async refresh(card, inst, ctx) {
    const loc = ctx.cfg(inst);
    ctx.setTitle(card, inst, 'Éphéméride • ' + loc.name);
    try {
      const d = (await fetchCurrentAndDaily(loc)).daily;
      const sr = String(d.sunrise[0]), ss = String(d.sunset[0]);
      setText(card, 'sun', '🌅 ' + (sr.split('T')[1] || '--:--') + ' • 🌇 ' + (ss.split('T')[1] || '--:--'));
      const mins = Math.round((new Date(ss) - new Date(sr)) / 60000);
      const prev = (d.sunrise[1] && d.sunset[1]) ? Math.round((new Date(d.sunset[1]) - new Date(d.sunrise[1])) / 60000) - mins : 0;
      setText(card, 'length', 'Durée du jour ' + Math.floor(mins / 60) + ' h ' + String(mins % 60).padStart(2, '0')
        + (prev ? ' (' + (prev > 0 ? '+' : '−') + Math.abs(prev) + ' min demain)' : ''));
    } catch {
      setText(card, 'length', 'Soleil : hors ligne');
    }
  },

  configure(inst, ctx) { openCityModal('Éphéméride', inst, ctx); }
};
