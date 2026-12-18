import { cardHeader, cfgButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { shortDate } from '../lib/format.js';
import { computeNextBinPass } from '../lib/schedule.js';
import { openModal, field } from '../ui/modal.js';

const weeks = (v) => Math.max(1, Math.min(4, Number(v) || 1));
const badge = (d) => (d === 0 ? 'JOUR J' : d === 1 ? 'DEMAIN' : 'J-' + d);
const freq = (w) => (w === 1 ? '1x / sem.' : 'Toutes les ' + w + ' sem.');

const zone = (key, title, cls) => '<div class="trash-zone ' + cls + '" data-role="' + key + '-zone">'
  + '<div class="trash-zone-title">' + title + '</div><div class="trash-zone-date" data-role="' + key + '-date">--</div>'
  + '<div class="trash-zone-freq" data-role="' + key + '-freq">--</div><div class="trash-zone-pill" data-role="' + key + '-pill">--</div></div>';

export default {
  type: 'trash',
  defaults: () => ({
    yellowWeekday: 4, yellowWeeks: 2, yellowAnchor: '2026-12-10',
    blackWeekday: 1, blackWeeks: 1, blackAnchor: '2026-12-07'
  }),
  normalize: (c) => ({ ...c, yellowWeeks: weeks(c.yellowWeeks), blackWeeks: weeks(c.blackWeeks) }),

  render(card) {
    card.innerHTML = cardHeader('Collecte Poubelles', cfgButton())
      + '<div class="trash-dual-grid">' + zone('y', '🟡 Bac Jaune', 'trash-zone-yellow') + zone('b', '⚫ Bac Noir', 'trash-zone-black') + '</div>';
  },

  tick(card, inst, ctx, now) {
    if (now.getSeconds() !== 0 && card.dataset.trashReady) return; // une fois par minute suffit
    card.dataset.trashReady = '1';
    const cfg = ctx.cfg(inst);
    for (const [key, cls, wd, wk, anchor] of [
      ['y', 'trash-zone-yellow', cfg.yellowWeekday, cfg.yellowWeeks, cfg.yellowAnchor],
      ['b', 'trash-zone-black', cfg.blackWeekday, cfg.blackWeeks, cfg.blackAnchor]
    ]) {
      const pass = computeNextBinPass(now, wd, wk, anchor);
      setText(card, key + '-date', shortDate(pass.date));
      setText(card, key + '-freq', freq(wk));
      setText(card, key + '-pill', badge(pass.daysUntil));
      role(card, key + '-zone').className = 'trash-zone ' + cls + (pass.daysUntil <= 1 ? ' trash-zone-urgent' : '');
    }
  },

  configure(inst, ctx, card) {
    const cfg = ctx.cfg(inst);
    const ids = {
      yellowWeekday: 'cfgYellowWeekday', yellowWeeks: 'cfgYellowWeeks', yellowAnchor: 'cfgYellowAnchor',
      blackWeekday: 'cfgBlackWeekday', blackWeeks: 'cfgBlackWeeks', blackAnchor: 'cfgBlackAnchor'
    };
    openModal('trashModal', {
      fill() {
        for (const [k, id] of Object.entries(ids)) field(id).value = String(cfg[k]);
      },
      save: () => {
        ctx.setCfg(inst, {
          yellowWeekday: Number(field(ids.yellowWeekday).value) || 0,
          yellowWeeks: weeks(field(ids.yellowWeeks).value),
          yellowAnchor: field(ids.yellowAnchor).value || cfg.yellowAnchor,
          blackWeekday: Number(field(ids.blackWeekday).value) || 0,
          blackWeeks: weeks(field(ids.blackWeeks).value),
          blackAnchor: field(ids.blackAnchor).value || cfg.blackAnchor
        });
        delete card.dataset.trashReady;
        this.tick(card, inst, ctx, new Date());
      }
    });
  }
};
