/* Minuteur de cuisine. Le décompte et la sonnerie vivent dans core/timers.js et ui/timer-alerts.js. */
import { cardHeader, cfgButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { hhmm } from '../lib/format.js';
import { MAX_DURATION, MINUTE, formatDuration, parsePresets } from '../lib/duration.js';
import { timers } from '../core/timers.js';
import { openModal, field } from '../ui/modal.js';
import { prepareSound, previewSound } from '../ui/alarm-sound.js';

const DEFAULT_PRESETS = [1, 3, 5, 10, 15, 30];
const TOGGLE_LABELS = { idle: '▶ Démarrer', running: '⏸ Pause', paused: '▶ Reprendre', ringing: '■ Arrêter' };
const cards = new Map(); // id -> carte affichée

function paint(card, id) {
  const t = timers.get(id), left = timers.left(id), text = formatDuration(left);
  setText(card, 'time', text).setAttribute('aria-label', t.state === 'idle' ? text + ', choisir une durée' : text);
  setText(card, 'toggle', TOGGLE_LABELS[t.state]);
  setText(card, 'end', t.state === 'running' ? '→ ' + hhmm(new Date(t.endsAt)) : '');
  role(card, 'reset').disabled = t.state === 'idle';
  role(card, 'minus').disabled = !timers.canAdjust(id, -MINUTE);
  role(card, 'bar').style.width = Math.min(100, (left / t.total) * 100) + '%';
  card.classList.toggle('timer-long', left > 60 * MINUTE - 1000);
  for (const s of ['running', 'paused', 'ringing']) card.classList.toggle('timer-' + s, t.state === s);
}

timers.subscribe(() => cards.forEach((card, id) => paint(card, id)));

function openDuration(id) {
  openModal('timerDurationModal', {
    fill(modal) {
      const s = Math.round(timers.get(id).duration / 1000);
      field('cfgTimerH').value = Math.floor(s / 3600);
      field('cfgTimerM').value = Math.floor((s % 3600) / 60);
      field('cfgTimerS').value = s % 60;
      for (const name of ['cfgTimerH', 'cfgTimerM', 'cfgTimerS']) {
        field(name).onfocus = (e) => e.target.select();
        field(name).onkeydown = (e) => { if (e.key === 'Enter') modal.querySelector('[data-modal-save]').click(); };
      }
    },
    save() {
      const n = (name) => Math.max(0, Math.trunc(Number(field(name).value)) || 0);
      const seconds = n('cfgTimerH') * 3600 + n('cfgTimerM') * 60 + n('cfgTimerS');
      const duration = Math.min(MAX_DURATION, seconds * 1000);
      if (!duration) return true;
      prepareSound();
      timers.startWith(id, duration);
    }
  });
  const minutes = field('cfgTimerM'); // le plus courant : il suffit de taper le nombre de minutes
  minutes.focus({ preventScroll: true });
  minutes.select();
}

export default {
  type: 'timer',
  defaults: () => ({ presets: DEFAULT_PRESETS, sound: 'classic' }),
  normalize(cfg) {
    const presets = parsePresets(Array.isArray(cfg.presets) ? cfg.presets.join(' ') : '');
    return { ...cfg, presets: presets.length ? presets : DEFAULT_PRESETS };
  },

  render(card, inst, ctx) {
    const id = inst.id;
    card.innerHTML = cardHeader('Minuteur', '<span class="timer-end" data-role="end"></span>' + cfgButton())
      + '<div class="timer-body">'
      + '<div class="timer-dial"><button class="timer-step" data-role="minus" aria-label="Retirer 1 minute">−</button>'
      + '<button class="timer-time" data-role="time"></button>'
      + '<button class="timer-step" data-role="plus" aria-label="Ajouter 1 minute">+</button></div>'
      + '<div class="timer-track"><div class="timer-bar" data-role="bar"></div></div>'
      + '<div class="timer-presets" data-role="presets">' + ctx.cfg(inst).presets.map((m) =>
        '<button class="stock-btn" data-min="' + m + '">' + m + '<span class="timer-unit"> min</span></button>').join('') + '</div>'
      + '<div class="timer-actions"><button class="btn btn-open" data-role="toggle"></button>'
      + '<button class="btn timer-set" data-role="set" aria-label="Choisir la durée">✏️<span class="timer-set-label">Durée</span></button>'
      + '<button class="btn" data-role="reset" aria-label="Remettre à zéro">↺</button></div></div>';

    const on = (name, fn) => role(card, name).addEventListener('click', (e) => { prepareSound(); fn(e); });
    on('presets', (e) => {
      const duration = Number(e.target.closest('[data-min]')?.dataset.min) * MINUTE;
      if (!duration) return;
      if (['running', 'paused'].includes(timers.get(id).state)) timers.adjust(id, duration);
      else timers.startWith(id, duration);
    });
    on('minus', () => timers.adjust(id, -MINUTE));
    on('plus', () => timers.adjust(id, MINUTE));
    on('toggle', () => timers.toggle(id));
    on('reset', () => timers.reset(id));
    on('set', () => openDuration(id));
    on('time', () => { if (timers.get(id).state === 'idle') openDuration(id); else timers.toggle(id); });

    cards.set(id, card);
    paint(card, id);
  },

  configure(inst, ctx, card) {
    const cfg = ctx.cfg(inst);
    openModal('timerModal', {
      fill() {
        field('cfgTimerPresets').value = cfg.presets.join(', ');
        field('cfgTimerSound').value = cfg.sound;
        field('btnTimerListen').onclick = () => previewSound(field('cfgTimerSound').value);
      },
      save: () => {
        const presets = parsePresets(field('cfgTimerPresets').value);
        ctx.setCfg(inst, { presets: presets.length ? presets : DEFAULT_PRESETS, sound: field('cfgTimerSound').value });
        this.render(card, inst, ctx);
        ctx.setTitle(card, inst, 'Minuteur');
      }
    });
  },

  dispose(inst) { cards.delete(inst.id); }
};
