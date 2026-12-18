import { cardHeader, cfgButton, refreshButton } from './common.js';
import { role, escapeHtml } from '../lib/dom.js';
import { getWeatherInfo } from '../lib/format.js';
import { fetchForecast } from '../services/open-meteo.js';
import { locationDefaults, normalizeLocation, openCityModal } from './weather-common.js';

function slot(hourly, dayStr, hour, isNight) {
  const i = hourly.time ? hourly.time.indexOf(dayStr + 'T' + hour + ':00') : -1;
  if (i === -1) return '<div class="mms-slot"><span class="mms-ico">⛅</span><span class="mms-temp">--°</span><span class="mms-rain dry">💧0%</span></div>';
  const rain = Math.round(hourly.precipitation_probability[i] || 0);
  return '<div class="mms-slot"><span class="mms-ico">' + getWeatherInfo(hourly.weather_code[i], isNight).icon + '</span>'
    + '<span class="mms-temp">' + Math.round(hourly.temperature_2m[i]) + '°</span>'
    + '<span class="' + (rain >= 20 ? 'mms-rain' : 'mms-rain dry') + '">💧' + rain + '%</span></div>';
}

export default {
  type: 'forecast',
  refreshEvery: 10 * 60 * 1000,
  defaults: locationDefaults,
  normalize: normalizeLocation,

  render(card) {
    card.innerHTML = cardHeader('Prévisions 4j', refreshButton() + cfgButton())
      + '<div class="mms-head"><span>Jour</span><span>🌅 Matin</span><span>☀️ Midi</span><span>🌙 Soir</span></div>'
      + '<div class="forecast-mms-list" data-role="mms">Chargement…</div>';
  },

  async refresh(card, inst, ctx) {
    const loc = ctx.cfg(inst);
    ctx.setTitle(card, inst, 'Prévisions 4j • ' + loc.name);
    try {
      const { daily, hourly } = await fetchForecast(loc);
      let html = '';
      for (let i = 1; i <= 4; i++) {
        const dayStr = daily.time[i];
        if (!dayStr) continue;
        const name = i === 1 ? 'Demain' : new Date(dayStr + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
        const wind = Math.round(daily.wind_speed_10m_max[i] || 0);
        html += '<div class="mms-row"><div class="mms-day"><span class="mms-day-name">' + escapeHtml(name) + '</span>'
          + '<span class="mms-day-extremes">' + Math.round(daily.temperature_2m_min[i]) + '°/<strong>' + Math.round(daily.temperature_2m_max[i]) + '°</strong></span>'
          + '<span class="' + (wind >= 45 ? 'mms-day-wind wind-strong' : 'mms-day-wind') + '">💨 ' + wind + ' km/h</span></div>'
          + slot(hourly, dayStr, '09', false) + slot(hourly, dayStr, '14', false) + slot(hourly, dayStr, '20', true) + '</div>';
      }
      role(card, 'mms').innerHTML = html;
    } catch {
      role(card, 'mms').innerHTML = '<div class="status-msg">⚠️ Météo indisponible (hors ligne ?)</div>';
    }
  },

  configure(inst, ctx) { openCityModal('Prévisions 4j', inst, ctx); }
};
