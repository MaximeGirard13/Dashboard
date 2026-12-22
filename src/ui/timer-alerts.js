/*
 * Ce que les minuteurs affichent en dehors de leur carte, sur toutes les pages :
 * l'alarme à la fin, et le temps restant dans la barre du haut quand la carte
 * n'est pas à l'écran.
 */
import { timers } from '../core/timers.js';
import { MINUTE, formatDuration } from '../lib/duration.js';
import { startRinging, stopRinging } from './alarm-sound.js';

/** Après ce délai la sonnerie se tait, mais l'alarme reste affichée. */
const RING_FOR = 3 * MINUTE;

export function setupTimerAlerts({ store, layout, chip }) {
  const panel = document.createElement('div');
  panel.className = 'timer-alerts';
  panel.setAttribute('role', 'alert');
  document.body.appendChild(panel);
  let shown = '';
  let chipId = null;

  const titleOf = (id) => store.cardStyle(id).customTitle?.trim() || 'Minuteur';

  function buildPanel(ringing) {
    panel.replaceChildren(...ringing.map(({ id }) => {
      const row = document.createElement('div');
      row.className = 'timer-alert';
      row.innerHTML = '<span class="timer-alert-ico" aria-hidden="true">⏰</span>'
        + '<div class="timer-alert-text"><strong></strong><span aria-live="off"></span></div>'
        + '<button class="btn" data-more>+1 min</button><button class="btn btn-open" data-stop>Arrêter</button>';
      row.querySelector('strong').textContent = titleOf(id) + ' : terminé !';
      row.querySelector('[data-more]').addEventListener('click', () => timers.adjust(id, MINUTE));
      row.querySelector('[data-stop]').addEventListener('click', () => timers.reset(id));
      return row;
    }));
  }

  function update() {
    const ringing = timers.inState('ringing');
    const key = ringing.map((t) => t.id).join('|');
    if (key !== shown) { shown = key; buildPanel(ringing); }
    ringing.forEach((t, i) => {
      panel.children[i].querySelector('.timer-alert-text span').textContent = 'depuis ' + formatDuration(Date.now() - t.endsAt);
    });

    const audible = ringing.find((t) => Date.now() - t.endsAt < RING_FOR);
    if (audible) startRinging(store.config(audible.id).sound);
    else stopRinging();

    const next = timers.inState('running').sort((a, b) => a.endsAt - b.endsAt)
      .find((t) => !layout.cardOf(t.id)?.classList.contains('page-visible'));
    chipId = next?.id ?? null;
    chip.hidden = !next;
    if (next) {
      chip.textContent = '⏱ ' + formatDuration(timers.left(next.id));
      chip.title = titleOf(next.id) + ' : afficher';
    }
  }

  chip.addEventListener('click', () => {
    if (!chipId) return;
    layout.reveal(chipId);
    update();
  });

  const prune = () => timers.prune(new Set(store.pages.flatMap((p) => p.items.map((it) => it.id))));
  store.subscribe(({ scope }) => { if (scope === 'local') prune(); });
  timers.subscribe(update);
  timers.load(localStorage);
  prune();
}
