import { cardHeader, cfgButton } from './common.js';
import { role, setText, escapeHtml } from '../lib/dom.js';
import { degToCompass, getWeatherInfo } from '../lib/format.js';
import { fetchCurrentAndDaily } from '../services/open-meteo.js';
import { locationDefaults, normalizeLocation, openCityModal } from './weather-common.js';

export default {
  type: 'today',
  refreshEvery: 10 * 60 * 1000,
  defaults: locationDefaults,
  normalize: normalizeLocation,

  render(card) {
    card.innerHTML = cardHeader('Météo', '<span data-role="sun" class="badge-xs">🌅 --:-- • 🌇 --:--</span>' + cfgButton(),
      { titleStyle: 'color:rgba(243,244,246,0.85)' })
      + '<div class="sky-top-row"><div class="sky-sub-left"><div class="sky-city-line" data-role="cond">Chargement…</div><div class="sky-meta-line" data-role="wind-hum">💨 -- • 💧 --</div></div>'
      + '<div class="sky-hero-right"><span class="sky-hero-ico" data-role="ico">☀️</span><span class="sky-hero-temp" data-role="temp">--°</span></div></div>'
      + '<div class="sky-days-grid" data-role="days"></div>'
      + '<div class="sky-rain-bar"><span data-role="rain-sum">Pluie 1h : --</span><div class="sky-rain-slots" data-role="rain-bars"></div></div>';
  },

  async refresh(card, inst, ctx) {
    const loc = ctx.cfg(inst);
    ctx.setTitle(card, inst, 'Météo • ' + loc.name);
    try {
      const data = await fetchCurrentAndDaily(loc);
      const c = data.current, d = data.daily, cur = getWeatherInfo(c.weather_code, false);
      setText(card, 'temp', Math.round(c.temperature_2m) + '°');
      setText(card, 'ico', cur.icon);
      setText(card, 'cond', cur.label + ' • Ress. ' + Math.round(c.apparent_temperature) + '°');
      setText(card, 'wind-hum', '💨 ' + Math.round(c.wind_speed_10m) + ' km/h ' + degToCompass(c.wind_direction_10m) + ' • 💧 ' + Math.round(c.relative_humidity_2m) + '%');

      role(card, 'days').innerHTML = d.time.slice(0, 4).map((dayStr, i) => {
        const label = i === 0 ? 'Auj.' : new Date(dayStr + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
        return '<div class="sky-day-col"><span class="sky-day-label">' + escapeHtml(label) + '</span><span class="sky-day-ico">' + getWeatherInfo(d.weather_code[i], false).icon + '</span>'
          + '<div class="sky-day-temps"><span class="sky-t-max">' + Math.round(d.temperature_2m_max[i]) + '°</span><span class="sky-t-min">' + Math.round(d.temperature_2m_min[i]) + '°</span></div></div>';
      }).join('');

      const since = Date.now() - 15 * 60000;
      let idx = data.minutely_15.time.findIndex((t) => new Date(t).getTime() >= since);
      if (idx < 0) idx = 0;
      const slots = [0, 1, 2, 3].map((i) => data.minutely_15.precipitation[idx + i] || 0);
      const total = slots.reduce((a, b) => a + b, 0);
      setText(card, 'rain-sum', total > 0 ? '🌧️ ' + total.toFixed(1) + ' mm/1h' : '✅ Sec 1h');
      const labels = ['+15m', '+30m', '+45m', '+60m'];
      role(card, 'rain-bars').innerHTML = slots.map((v, i) => '<span>' + labels[i] + ' ' + v.toFixed(1) + '</span>').join('');

      const sr = String(d.sunrise[0] || '').split('T')[1] || '--:--';
      const ss = String(d.sunset[0] || '').split('T')[1] || '--:--';
      setText(card, 'sun', '🌅' + sr + ' 🌇' + ss);
    } catch {
      setText(card, 'cond', '⚠️ Météo indisponible');
    }
  },

  configure(inst, ctx) { openCityModal('Météo & Pluie 1h', inst, ctx); }
};
