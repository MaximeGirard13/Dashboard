import { cardHeader, cfgButton, refreshButton } from './common.js';
import { role, setText, escapeHtml } from '../lib/dom.js';
import { shortDate, startOfDay } from '../lib/format.js';
import { sanitizeUrl } from '../lib/http.js';
import { nextBirthday } from '../lib/schedule.js';
import { parseIcsBirthdays, parseJsonBirthdays, parseManualBirthdays } from '../lib/calendar.js';
import { openModal, field } from '../ui/modal.js';
import { loadRemote } from './calendar-common.js';

/** Fusionne, dédoublonne et trie les anniversaires à venir. */
export function upcomingBirthdays(items, now = new Date()) {
  const today = startOfDay(now);
  const seen = new Set();
  const list = [];
  for (const it of items) {
    if (!it?.name || !it.month || !it.day) continue;
    const key = it.name.toLowerCase() + '|' + it.month + '-' + it.day;
    if (seen.has(key)) continue;
    seen.add(key);
    const next = nextBirthday(today, it.month, it.day);
    const age = it.birthYear && next.year > it.birthYear ? next.year - it.birthYear : null;
    list.push({ name: it.name, date: next.date, daysUntil: next.daysUntil, age });
  }
  return list.sort((a, b) => a.daysUntil - b.daysUntil);
}

export default {
  type: 'birthdays',
  shared: true, // mêmes anniversaires sur tous les appareils synchronisés
  refreshEvery: 60 * 60 * 1000,
  defaults: () => ({ url: '', filter: 'all', manual: '' }),
  normalize: (c) => ({ ...c, url: sanitizeUrl(c.url) }),

  render(card) {
    card.innerHTML = cardHeader('Anniversaires', '<span data-role="state" class="badge-xs">● Local</span>' + refreshButton() + cfgButton())
      + '<div class="bday-hero" data-role="hero"><div class="bday-ico">🎂</div><div class="bday-hero-info"><div class="bday-hero-kicker" data-role="kicker">Prochain anniversaire</div><div class="bday-hero-name" data-role="name">Aucun configuré</div><div class="bday-hero-date" data-role="date">⚙️ pour configurer</div></div><div class="bday-pill" data-role="pill">--</div></div>'
      + '<div class="bday-empty" data-role="list">Ajoute tes dates ou un lien .ics via ⚙️</div>';
  },

  async refresh(card, inst, ctx) {
    const cfg = ctx.cfg(inst);
    const remote = await loadRemote(card, cfg.url, { ics: (t) => parseIcsBirthdays(t, cfg.filter), json: parseJsonBirthdays });
    const list = upcomingBirthdays(remote.concat(parseManualBirthdays(cfg.manual)));
    const hero = role(card, 'hero'), wrap = role(card, 'list');

    if (!list.length) {
      hero.className = 'bday-hero';
      setText(card, 'name', 'Aucun configuré');
      setText(card, 'date', '⚙️ pour configurer');
      setText(card, 'pill', '--');
      wrap.className = 'bday-empty';
      wrap.textContent = 'Ajoute tes dates ou un lien .ics via ⚙️';
      return;
    }
    const first = list[0];
    const sameDay = list.filter((x) => x.daysUntil === first.daysUntil);
    const d = first.daysUntil;
    hero.className = 'bday-hero' + (d === 0 ? ' bday-today' : d <= 7 ? ' bday-soon' : '');
    setText(card, 'kicker', d === 0 ? 'Joyeux anniversaire !' : d === 1 ? 'C\'est demain !' : 'Prochain anniversaire');
    setText(card, 'pill', d === 0 ? 'JOUR J' : d === 1 ? 'DEMAIN' : 'J-' + d);
    setText(card, 'name', sameDay.map((x) => (x.age ? x.name + ' (' + x.age + ' ans)' : x.name)).join(' & '));
    setText(card, 'date', shortDate(first.date));

    const others = list.slice(sameDay.length, sameDay.length + 2);
    if (!others.length) { wrap.className = 'bday-empty'; wrap.textContent = 'Aucun autre anniversaire proche'; return; }
    wrap.className = 'bday-list';
    wrap.innerHTML = others.map((it) => '<div class="bday-row"><div class="bday-row-left"><span class="bday-row-name">'
      + escapeHtml(it.name) + (it.age ? ' (' + it.age + 'a)' : '') + '</span><span class="bday-row-date">' + shortDate(it.date, false)
      + '</span></div><span class="bday-row-tag">J-' + it.daysUntil + '</span></div>').join('');
  },

  configure(inst, ctx) {
    const cfg = ctx.cfg(inst);
    openModal('bdayModal', {
      fill() {
        field('cfgBdayUrl').value = cfg.url;
        field('cfgBdayFilter').value = cfg.filter;
        field('cfgBdayManual').value = cfg.manual;
        field('bdayModalMsg').textContent = '';
      },
      async save() {
        ctx.setCfg(inst, { url: sanitizeUrl(field('cfgBdayUrl').value), filter: field('cfgBdayFilter').value, manual: field('cfgBdayManual').value });
        field('bdayModalMsg').textContent = 'Mise à jour…';
        await ctx.refresh(inst);
      }
    });
  }
};
