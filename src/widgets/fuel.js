/* Prix des carburants : stations les moins chères autour d'une ville (données ouvertes data.economie.gouv.fr). */
import { cardHeader, cfgButton, refreshButton } from './common.js';
import { escapeHtml, role } from '../lib/dom.js';
import { geocode } from '../services/open-meteo.js';
import { fetchFuelStations, FUELS } from '../services/open-data.js';
import { locationDefaults, normalizeLocation } from './weather-common.js';
import { openModal, field } from '../ui/modal.js';

const RADII = [3, 5, 10, 20];
const label = (k) => (FUELS.find(([key]) => key === k) || FUELS[0])[1];

export default {
  type: 'fuel',
  refreshEvery: 60 * 60 * 1000,
  defaults: (d) => ({ ...locationDefaults(d), fuel: 'gazole', radius: 5 }),
  normalize: (c, d) => ({
    ...normalizeLocation(c, d),
    fuel: FUELS.some(([k]) => k === c.fuel) ? c.fuel : 'gazole',
    radius: RADII.includes(Number(c.radius)) ? Number(c.radius) : 5
  }),

  render(card) {
    card.innerHTML = cardHeader('Carburants', refreshButton() + cfgButton())
      + '<div class="fuel-body" data-role="fuel-body">Chargement…</div>';
  },

  async refresh(card, inst, ctx) {
    const c = ctx.cfg(inst);
    ctx.setTitle(card, inst, '⛽ ' + label(c.fuel) + ' • ' + c.name);
    const body = role(card, 'fuel-body');
    try {
      const list = await fetchFuelStations(c.lat, c.lon, c.radius, c.fuel);
      if (!list.length) { body.textContent = 'Aucune station à moins de ' + c.radius + ' km.'; return; }
      body.innerHTML = list.map((s, i) => '<div class="fuel-row' + (i === 0 ? ' fuel-best' : '') + '">'
        + '<div class="fuel-where"><b>' + escapeHtml(s.city) + '</b><span>' + escapeHtml(s.address) + '</span></div>'
        + '<div class="fuel-price">' + s.price.toFixed(3).replace('.', ',') + ' €</div></div>').join('');
    } catch {
      body.textContent = 'Prix indisponibles (hors ligne ?).';
    }
  },

  configure(inst, ctx) {
    const c = ctx.cfg(inst);
    openModal('fuelModal', {
      fill() {
        field('cfgFuelType').value = c.fuel;
        field('cfgFuelRadius').value = String(c.radius);
        field('cfgFuelCity').value = c.name;
        field('fuelCityStatus').textContent = '';
      },
      async save() {
        const patch = { fuel: field('cfgFuelType').value, radius: Number(field('cfgFuelRadius').value) };
        const city = field('cfgFuelCity').value.trim();
        if (city && city !== c.name) {
          try {
            const loc = await geocode(city);
            if (!loc) { field('fuelCityStatus').textContent = 'Ville introuvable.'; return true; }
            Object.assign(patch, loc);
          } catch { field('fuelCityStatus').textContent = 'Erreur de recherche (hors ligne ?).'; return true; }
        }
        ctx.setCfg(inst, patch);
        ctx.refresh(inst);
      }
    });
  }
};
