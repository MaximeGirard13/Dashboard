/* Compte à rebours vers un événement (vacances, anniversaire, Noël…). */
import { cardHeader, cfgButton } from './common.js';
import { setText } from '../lib/dom.js';
import { daysUntil } from '../lib/schedule.js';
import { openModal, field } from '../ui/modal.js';

function nextChristmas(now = new Date()) {
  const y = now.getMonth() === 11 && now.getDate() > 25 ? now.getFullYear() + 1 : now.getFullYear();
  return y + '-12-25';
}

export default {
  type: 'countdown',
  defaults: () => ({ title: 'Noël', emoji: '🎄', date: nextChristmas() }),

  render(card) {
    card.innerHTML = cardHeader('Compte à rebours', cfgButton())
      + '<div class="countdown-body"><div class="countdown-emoji" data-role="emoji">🎄</div>'
      + '<div class="countdown-num" data-role="num">--</div><div class="countdown-unit" data-role="unit">jours</div>'
      + '<div class="countdown-label" data-role="label">--</div></div>';
  },

  tick(card, inst, ctx, now) {
    if (now.getSeconds() !== 0 && card.dataset.cdReady) return;
    card.dataset.cdReady = '1';
    const cfg = ctx.cfg(inst);
    const d = daysUntil(cfg.date, now);
    ctx.setTitle(card, inst, 'Compte à rebours');
    setText(card, 'emoji', cfg.emoji || '⏳');
    setText(card, 'label', cfg.title + (cfg.date ? ' • ' + new Date(cfg.date + 'T12:00:00').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : ''));
    if (d === null) { setText(card, 'num', '--'); setText(card, 'unit', '⚙️ pour choisir une date'); return; }
    setText(card, 'num', d === 0 ? '🎉' : String(Math.abs(d)));
    setText(card, 'unit', d === 0 ? 'C\'est aujourd\'hui !' : d > 0 ? (d === 1 ? 'jour restant' : 'jours restants') : (d === -1 ? 'jour écoulé' : 'jours écoulés'));
    card.classList.toggle('countdown-soon', d >= 0 && d <= 7);
  },

  configure(inst, ctx, card) {
    const cfg = ctx.cfg(inst);
    openModal('countdownModal', {
      fill() {
        field('cfgCountdownTitle').value = cfg.title;
        field('cfgCountdownEmoji').value = cfg.emoji;
        field('cfgCountdownDate').value = cfg.date;
      },
      save: () => {
        ctx.setCfg(inst, {
          title: field('cfgCountdownTitle').value.trim().slice(0, 40) || 'Événement',
          emoji: [...field('cfgCountdownEmoji').value.trim()].slice(0, 2).join('') || '⏳',
          date: field('cfgCountdownDate').value || cfg.date
        });
        delete card.dataset.cdReady;
        this.tick(card, inst, ctx, new Date());
      }
    });
  }
};
