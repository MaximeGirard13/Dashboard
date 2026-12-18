import { cardHeader, cfgButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { shortTz } from '../lib/format.js';
import { openModal, field } from '../ui/modal.js';

export default {
  type: 'analog_clock',
  defaults: () => ({ title: 'Mécanique', tz: 'Europe/Paris' }),

  render(card) {
    card.innerHTML = cardHeader('Mécanique', '<span data-role="tz-badge" class="tz-badge">Paris</span>' + cfgButton())
      + '<div class="analog-wrap"><div class="analog-dial"><div class="analog-center"></div>'
      + '<div class="analog-hand hour-hand" data-role="h-hand"></div><div class="analog-hand min-hand" data-role="m-hand"></div><div class="analog-hand sec-hand" data-role="s-hand"></div></div>'
      + '<div class="analog-caption" data-role="sub">--:--</div></div>';
  },

  tick(card, inst, ctx, now) {
    const cfg = ctx.cfg(inst);
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: cfg.tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(now);
    const g = (t) => (parts.find((p) => p.type === t) || {}).value || '0';
    const h = Number(g('hour')) % 12, m = Number(g('minute')), s = Number(g('second'));
    role(card, 'h-hand').style.transform = 'rotate(' + ((h + m / 60) * 30).toFixed(1) + 'deg)';
    role(card, 'm-hand').style.transform = 'rotate(' + ((m + s / 60) * 6).toFixed(1) + 'deg)';
    role(card, 's-hand').style.transform = 'rotate(' + (s * 6).toFixed(1) + 'deg)';
    ctx.setTitle(card, inst, cfg.title);
    setText(card, 'tz-badge', shortTz(cfg.tz));
    setText(card, 'sub', g('hour').padStart(2, '0') + ':' + String(m).padStart(2, '0') + ' • ' + shortTz(cfg.tz));
  },

  configure(inst, ctx, card) {
    const cfg = ctx.cfg(inst);
    openModal('analogModal', {
      fill() {
        field('cfgAnalogTitle').value = cfg.title;
        field('cfgAnalogTz').value = cfg.tz;
      },
      save: () => {
        ctx.setCfg(inst, {
          title: field('cfgAnalogTitle').value.trim() || 'Mécanique',
          tz: field('cfgAnalogTz').value || 'Europe/Paris'
        });
        this.tick(card, inst, ctx, new Date());
      }
    });
  }
};
