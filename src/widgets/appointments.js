import { cardHeader, cfgButton, refreshButton } from './common.js';
import { role, setText, escapeHtml } from '../lib/dom.js';
import { daysBetween, hhmm, shortDate } from '../lib/format.js';
import { sanitizeUrl } from '../lib/http.js';
import { parseIcsAppointments, parseJsonAppointments, parseManualAppointments } from '../lib/calendar.js';
import { openModal, field } from '../ui/modal.js';
import { loadRemote } from './calendar-common.js';

export function upcomingAppointments(items, now = new Date()) {
  const cutoff = now.getTime() - 2 * 3600000;
  return items
    .filter((it) => it?.title && it.date instanceof Date && !isNaN(it.date.getTime()) && it.date.getTime() >= cutoff)
    .sort((a, b) => a.date - b.date);
}

export default {
  type: 'appointments',
  refreshEvery: 60 * 60 * 1000,
  defaults: () => ({ url: '', manual: '' }),
  normalize: (c) => ({ ...c, url: sanitizeUrl(c.url) }),

  render(card) {
    card.innerHTML = cardHeader('Rendez-vous', '<span data-role="state" class="badge-xs">● Local</span>' + refreshButton() + cfgButton())
      + '<div class="rdv-hero" data-role="hero"><div class="rdv-ico">📌</div><div class="rdv-hero-info"><div class="rdv-kicker" data-role="kicker">Prochain RDV</div><div class="rdv-title" data-role="title">Aucun rendez-vous</div><div class="rdv-meta" data-role="meta">⚙️ pour configurer</div></div><div class="rdv-pill" data-role="pill">--</div></div>'
      + '<div class="rdv-empty" data-role="list">Ajoute tes rendez-vous via ⚙️</div>';
  },

  async refresh(card, inst, ctx) {
    const cfg = ctx.cfg(inst);
    const remote = await loadRemote(card, cfg.url, { ics: parseIcsAppointments, json: parseJsonAppointments });
    const now = new Date();
    const list = upcomingAppointments(remote.concat(parseManualAppointments(cfg.manual, now)), now);
    const hero = role(card, 'hero'), wrap = role(card, 'list');

    if (!list.length) {
      hero.className = 'rdv-hero';
      setText(card, 'kicker', 'Prochain RDV');
      setText(card, 'title', 'Aucun rendez-vous');
      setText(card, 'meta', '⚙️ pour configurer');
      setText(card, 'pill', '--');
      wrap.className = 'rdv-empty';
      wrap.textContent = 'Ajoute tes rendez-vous via ⚙️';
      return;
    }
    const first = list[0];
    const dd = daysBetween(now, first.date);
    const day = shortDate(first.date);
    hero.className = 'rdv-hero' + (dd === 0 ? ' rdv-today' : '');
    setText(card, 'kicker', (dd === 0 ? 'Aujourd\'hui' : dd === 1 ? 'Demain' : day) + ' • ' + hhmm(first.date));
    setText(card, 'title', first.title);
    setText(card, 'meta', first.location ? '📍 ' + first.location : day);
    setText(card, 'pill', dd === 0 ? 'AUJ.' : dd === 1 ? 'DEM.' : 'J-' + dd);

    const others = list.slice(1, 3);
    if (!others.length) { wrap.className = 'rdv-empty'; wrap.textContent = 'Aucun autre rendez-vous proche'; return; }
    wrap.className = 'rdv-list';
    wrap.innerHTML = others.map((it) => {
      const d = Math.max(0, daysBetween(now, it.date));
      return '<div class="rdv-row"><div class="rdv-row-left"><span class="rdv-row-time">' + shortDate(it.date, false) + ' ' + hhmm(it.date)
        + '</span><span class="rdv-row-title">' + escapeHtml(it.title) + '</span></div><span class="rdv-row-tag">' + (d === 0 ? 'AUJ.' : 'J-' + d) + '</span></div>';
    }).join('');
  },

  configure(inst, ctx) {
    const cfg = ctx.cfg(inst);
    openModal('rdvModal', {
      fill() {
        field('cfgRdvUrl').value = cfg.url;
        field('cfgRdvManual').value = cfg.manual;
        field('rdvModalMsg').textContent = '';
      },
      async save() {
        ctx.setCfg(inst, { url: sanitizeUrl(field('cfgRdvUrl').value), manual: field('cfgRdvManual').value });
        field('rdvModalMsg').textContent = 'Mise à jour…';
        await ctx.refresh(inst);
      }
    });
  }
};
