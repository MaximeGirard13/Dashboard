import { cardHeader, cfgButton } from './common.js';
import { setText } from '../lib/dom.js';
import { shortTz } from '../lib/format.js';
import { openModal, field } from '../ui/modal.js';

const clamp = (v) => Math.max(50, Math.min(200, Number(v) || 100));

export default {
  type: 'clock',
  defaults: (d) => ({ title: d.city, tz: 'Europe/Paris', mode: 'standard', scale: 100 }),
  normalize: (c) => ({ ...c, scale: clamp(c.scale) }),

  render(card, inst, ctx) {
    card.innerHTML = cardHeader(ctx.defaults.city,
      '<span data-role="tz-badge" class="tz-badge">Paris</span>' + cfgButton())
      + '<div class="clock-row"><div class="clock-digital"><div class="time"><span data-role="hm">--:--</span><span class="sec" data-role="sec">--</span></div>'
      + '<div class="date" data-role="date">--</div><div class="clock-tz-sub" data-role="tz-sub">Europe/Paris</div></div></div>';
    this.applyStyle(card, inst, ctx);
  },

  applyStyle(card, inst, ctx) {
    const cfg = ctx.cfg(inst);
    card.setAttribute('data-clock-mode', cfg.mode);
    card.style.setProperty('--clock-scale', String(cfg.scale / 100));
    ctx.setTitle(card, inst, cfg.title);
    setText(card, 'tz-badge', shortTz(cfg.tz));
    setText(card, 'tz-sub', cfg.tz);
  },

  tick(card, inst, ctx, now) {
    const cfg = ctx.cfg(inst);
    const parts = new Intl.DateTimeFormat('fr-FR', {
      timeZone: cfg.tz, weekday: 'short', day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(now);
    const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    setText(card, 'hm', g('hour') + ':' + g('minute'));
    setText(card, 'sec', g('second'));
    setText(card, 'date', (g('weekday') + ' ' + g('day') + ' ' + g('month')).trim());
  },

  configure(inst, ctx, card) {
    const cfg = ctx.cfg(inst);
    openModal('clockModal', {
      fill() {
        field('cfgClockTitle').value = cfg.title;
        field('cfgClockTz').value = cfg.tz;
        field('cfgClockMode').value = cfg.mode;
        field('cfgClockScale').value = String(cfg.scale);
        field('clockScaleVal').textContent = cfg.scale + '%';
        field('cfgClockScale').oninput = (e) => {
          const v = clamp(e.target.value);
          field('clockScaleVal').textContent = v + '%';
          card.style.setProperty('--clock-scale', String(v / 100));
        };
      },
      save: () => {
        ctx.setCfg(inst, {
          title: field('cfgClockTitle').value.trim() || ctx.defaults.city,
          tz: field('cfgClockTz').value || 'Europe/Paris',
          mode: field('cfgClockMode').value || 'standard',
          scale: clamp(field('cfgClockScale').value)
        });
      },
      close: () => {
        field('cfgClockScale').oninput = null;
        this.applyStyle(card, inst, ctx);
        this.tick(card, inst, ctx, new Date());
      }
    });
  }
};
