import { cardHeader, cfgButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { dayKeyInTz, degToCompass, getWeatherInfo } from '../lib/format.js';
import { fetchHourly } from '../services/open-meteo.js';
import { locationDefaults, normalizeLocation, openCityModal } from './weather-common.js';

export default {
  type: 'banner',
  refreshEvery: 10 * 60 * 1000,
  defaults: locationDefaults,
  normalize: normalizeLocation,

  render(card) {
    card.innerHTML = cardHeader('Horaires & vent', '<span data-role="info" class="badge-accent">--</span>' + cfgButton())
      + '<div class="mid-banner-body" data-role="strip">Chargement…</div>';
  },

  async refresh(card, inst, ctx) {
    const loc = ctx.cfg(inst);
    ctx.setTitle(card, inst, 'Horaires & vent • ' + loc.name);
    try {
      const h = (await fetchHourly(loc)).hourly || {};
      const times = h.time || [];
      const now = new Date();
      let start = times.findIndex((t) => new Date(t).getTime() >= now.getTime());
      if (start < 0) start = 0;
      const today = dayKeyInTz(now, loc.tz);
      const tomorrow = dayKeyInTz(new Date(now.getTime() + 864e5), loc.tz);

      let html = '', count = 0;
      for (let i = start; i < times.length; i++) {
        const [day, time = ''] = String(times[i]).split('T');
        if (day > tomorrow) break;
        if (day !== today && day !== tomorrow) continue;
        const hour = Number(time.slice(0, 2));
        const isTomorrow = day === tomorrow;
        const w = getWeatherInfo(h.weather_code[i], hour < 7 || hour >= 20);
        const temp = h.temperature_2m[i];
        const prob = Math.round(h.precipitation_probability[i] || 0);
        const mm = Number(h.precipitation[i] || 0);
        const wind = Math.round(h.wind_speed_10m[i] || 0);
        html += '<div class="mid-slot' + (isTomorrow ? ' tomorrow-slot' : '') + '">'
          + '<div class="mid-top-line"><span class="mid-day">' + (isTomorrow ? 'Dem' : 'Auj') + '</span><span class="mid-hour">' + String(hour).padStart(2, '0') + 'h</span></div>'
          + '<div class="mid-ico-temp"><span class="mid-ico">' + w.icon + '</span><span class="mid-temp">' + (typeof temp === 'number' ? Math.round(temp) + '°' : '--°') + '</span></div>'
          + '<span class="' + (mm > 0 || prob >= 25 ? 'mid-rain' : 'mid-rain dry') + '">' + (mm > 0 ? '💧' + mm.toFixed(1) : '💧' + prob + '%') + '</span>'
          + '<span class="' + (wind >= 40 ? 'mid-wind wind-strong' : 'mid-wind') + '">💨' + wind + ' ' + degToCompass(h.wind_direction_10m[i]) + '</span></div>';
        count++;
      }
      role(card, 'strip').innerHTML = html || 'Aucune donnée';
      setText(card, 'info', count + 'h');
    } catch {
      role(card, 'strip').innerHTML = '<div class="status-msg">⚠️ Météo indisponible (hors ligne ?)</div>';
    }
  },

  configure(inst, ctx) { openCityModal('Bandeau horaire', inst, ctx); }
};
