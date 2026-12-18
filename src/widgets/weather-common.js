/* Configuration de ville partagée par les widgets météo / air. */
import { openModal, field } from '../ui/modal.js';
import { geocode } from '../services/open-meteo.js';

export const locationDefaults = (d) => ({ name: d.city, lat: d.lat, lon: d.lon, tz: 'Europe/Paris' });

export function normalizeLocation(c, d) {
  return {
    name: c.name || d.city,
    lat: typeof c.lat === 'number' ? c.lat : d.lat,
    lon: typeof c.lon === 'number' ? c.lon : d.lon,
    tz: c.tz || 'Europe/Paris'
  };
}

export function openCityModal(label, inst, ctx) {
  const cfg = ctx.cfg(inst);
  openModal('weatherCityModal', {
    fill() {
      field('weatherCityModalTarget').textContent = label;
      field('cfgWeatherCityInput').value = cfg.name || '';
      field('weatherCityStatus').textContent = '';
    },
    async save() {
      const query = field('cfgWeatherCityInput').value.trim();
      const status = field('weatherCityStatus');
      if (!query) return true;
      status.textContent = 'Recherche de la ville…';
      try {
        const loc = await geocode(query);
        if (!loc) { status.textContent = 'Ville introuvable.'; return true; }
        ctx.setCfg(inst, loc);
        ctx.refresh(inst);
      } catch {
        status.textContent = 'Erreur de recherche (hors ligne ?).';
        return true;
      }
    }
  });
}
