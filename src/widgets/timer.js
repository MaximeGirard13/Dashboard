/* Minuteur de cuisine : préréglages, pause, sonnerie et vibration à la fin. */
import { cardHeader } from './common.js';
import { role, setText } from '../lib/dom.js';
import { toast } from '../ui/toast.js';

const PRESETS = [1, 3, 5, 10, 15, 30];
const runtime = new Map(); // instId -> { total, endsAt, remaining, running }

const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  return (h ? h + ':' + String(m).padStart(2, '0') : String(m)) + ':' + String(sec).padStart(2, '0');
};

function beep() {
  try {
    const ac = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.35, 0.7].forEach((t) => {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.value = 880;
      g.gain.setValueAtTime(0.25, ac.currentTime + t);
      g.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + t + 0.3);
      o.connect(g).connect(ac.destination);
      o.start(ac.currentTime + t);
      o.stop(ac.currentTime + t + 0.3);
    });
    setTimeout(() => ac.close(), 1500);
  } catch { /* pas de son disponible */ }
  navigator.vibrate?.([300, 150, 300, 150, 300]);
}

function st(id) {
  if (!runtime.has(id)) runtime.set(id, { total: 0, remaining: 0, endsAt: 0, running: false });
  return runtime.get(id);
}

function paint(card, s) {
  const left = s.running ? s.endsAt - Date.now() : s.remaining;
  setText(card, 'time', fmt(left));
  role(card, 'toggle').textContent = s.running ? '⏸ Pause' : s.remaining > 0 ? '▶ Reprendre' : '▶ Démarrer';
  role(card, 'toggle').disabled = !s.running && s.remaining <= 0;
  const pct = s.total ? Math.max(0, Math.min(100, (left / s.total) * 100)) : 0;
  role(card, 'bar').style.width = pct + '%';
  card.classList.toggle('timer-running', s.running);
}

export default {
  type: 'timer',
  defaults: () => ({}),

  render(card, inst) {
    card.innerHTML = cardHeader('Minuteur', '')
      + '<div class="timer-body"><div class="timer-time" data-role="time">0:00</div>'
      + '<div class="timer-track"><div class="timer-bar" data-role="bar"></div></div>'
      + '<div class="timer-presets">' + PRESETS.map((m) => '<button class="stock-btn" data-min="' + m + '">' + m + ' min</button>').join('') + '</div>'
      + '<div class="timer-actions"><button class="btn btn-open" data-role="toggle">▶ Démarrer</button><button class="btn" data-role="reset">↺</button></div></div>';
    const s = st(inst.id);
    card.querySelectorAll('[data-min]').forEach((b) => b.addEventListener('click', () => {
      const add = Number(b.dataset.min) * 60000;
      if (s.running) { s.endsAt += add; s.total += add; } else { s.remaining += add; s.total = s.remaining; }
      paint(card, s);
    }));
    role(card, 'toggle').addEventListener('click', () => {
      if (s.running) { s.remaining = s.endsAt - Date.now(); s.running = false; }
      else if (s.remaining > 0) { s.endsAt = Date.now() + s.remaining; s.running = true; }
      paint(card, s);
    });
    role(card, 'reset').addEventListener('click', () => {
      Object.assign(s, { total: 0, remaining: 0, endsAt: 0, running: false });
      paint(card, s);
    });
    paint(card, s);
  },

  tick(card, inst) {
    const s = st(inst.id);
    if (s.running && Date.now() >= s.endsAt) {
      Object.assign(s, { running: false, remaining: 0 });
      beep();
      toast('⏰ Minuteur terminé !', { timeout: 10000 });
    }
    paint(card, s);
  },

  dispose(inst) { runtime.delete(inst.id); }
};
