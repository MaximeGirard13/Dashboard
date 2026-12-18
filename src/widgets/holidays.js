/* Vacances scolaires (zone au choix) et prochain jour férié. */
import { cardHeader, cfgButton } from './common.js';
import { escapeHtml, role } from '../lib/dom.js';
import { nextHoliday, upcomingSchoolHolidays } from '../lib/holidays.js';
import { fetchSchoolHolidays, SCHOOL_ZONES } from '../services/open-data.js';
import { openModal, field } from '../ui/modal.js';

const CACHE_KEY = 'dashboard_school_cache_v1';
const fmt = (iso) => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' });
const dayDiff = (iso, now) => Math.round((new Date(iso + 'T12:00:00') - new Date(now.getFullYear(), now.getMonth(), now.getDate(), 12)) / 864e5);

function readCache(zone) {
  try { const c = JSON.parse(localStorage.getItem(CACHE_KEY)); return c && c.zone === zone ? c.records : null; } catch { return null; }
}

function paint(card, zone, records, now) {
  const h = nextHoliday(now);
  const periods = upcomingSchoolHolidays(records, now, 3);
  const when = (d) => d === 0 ? 'aujourd\'hui' : d === 1 ? 'demain' : 'dans ' + d + ' j';
  let html = '<div class="hol-row"><span class="hol-ico">🇫🇷</span><div><b>' + escapeHtml(h.name) + '</b>'
    + '<div class="hol-sub">' + fmt(h.date) + ' • ' + when(h.days) + '</div></div></div>';
  if (!records) html += '<div class="hol-sub">Vacances scolaires indisponibles (hors ligne).</div>';
  for (const p of periods) {
    const running = dayDiff(p.start, now) <= 0;
    const sub = running ? 'en cours jusqu\'au ' + fmt(p.end) : fmt(p.start) + ' → ' + fmt(p.end) + ' • ' + when(dayDiff(p.start, now));
    html += '<div class="hol-row"><span class="hol-ico">' + (running ? '🎒' : '🏫') + '</span><div><b>' + escapeHtml(p.name) + '</b>'
      + '<div class="hol-sub">' + escapeHtml(sub) + '</div></div></div>';
  }
  role(card, 'hol-body').innerHTML = html;
}

export default {
  type: 'holidays',
  refreshEvery: 6 * 60 * 60 * 1000,
  defaults: () => ({ zone: 'Zone C' }),
  normalize: (c, d) => ({ zone: SCHOOL_ZONES.includes(c.zone) ? c.zone : d.zone }),

  render(card, inst, ctx) {
    card.innerHTML = cardHeader('Vacances & jours fériés', cfgButton())
      + '<div class="hol-body" data-role="hol-body">Chargement…</div>';
    paint(card, ctx.cfg(inst).zone, readCache(ctx.cfg(inst).zone), new Date());
  },

  tick(card, inst, ctx, now) {
    if (now.getHours() === 0 && now.getMinutes() === 0 && now.getSeconds() === 5) paint(card, ctx.cfg(inst).zone, readCache(ctx.cfg(inst).zone), now);
  },

  async refresh(card, inst, ctx) {
    const zone = ctx.cfg(inst).zone;
    const now = new Date();
    ctx.setTitle(card, inst, 'Vacances • ' + zone);
    let records;
    try {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
      const today = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      records = await fetchSchoolHolidays(zone, today);
      localStorage.setItem(CACHE_KEY, JSON.stringify({ zone, records }));
    } catch {
      records = readCache(zone);
    }
    paint(card, zone, records, now);
  },

  configure(inst, ctx) {
    openModal('holidaysModal', {
      fill() { field('cfgHolidaysZone').value = ctx.cfg(inst).zone; },
      save() { ctx.setCfg(inst, { zone: field('cfgHolidaysZone').value }); ctx.refresh(inst); }
    });
  }
};
