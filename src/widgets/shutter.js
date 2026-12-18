/*
 * Volet roulant Shelly, piloté via l'API Shelly Cloud par le Worker de l'appli
 * (HTTPS de bout en bout, clé Shelly jamais exposée au navigateur).
 */
import { cardHeader, cfgButton } from './common.js';
import { role, setText, escapeHtml } from '../lib/dom.js';
import { hhmm } from '../lib/format.js';
import { openModal, field } from '../ui/modal.js';
import { getStatus, hasAccessCode, listShutters, sendCommand, ShellyError } from '../services/shelly.js';

const runtime = new Map(); // instId -> { pct, state, timer, busy, lastPoll }
const POLL_IDLE = 15000;
const POLL_MOVING = 2500;

const st = (id) => {
  if (!runtime.has(id)) runtime.set(id, { pct: null, state: 'stopped', timer: null, lastPoll: 0 });
  return runtime.get(id);
};

function paint(card, s) {
  const known = typeof s.pct === 'number';
  const pct = known ? Math.max(0, Math.min(100, Math.round(s.pct))) : 100;
  const moving = s.state === 'opening' || s.state === 'closing';
  const curtain = role(card, 'curtain');
  curtain.style.height = (100 - pct) + '%';
  curtain.className = moving ? 'shutter-curtain moving' : 'shutter-curtain';
  role(card, 'vfill').style.height = pct + '%';
  setText(card, 'pct', known ? pct + ' %' : '-- %');
  setText(card, 'sub', known ? 'Ouvert ' + pct + '%' : 'État inconnu');
  setText(card, 'lbl', s.state === 'opening' ? '▲ Ouverture' : s.state === 'closing' ? '▼ Fermeture'
    : !known ? '…' : pct >= 98 ? '☀️ Ouvert' : pct <= 2 ? '🌙 Fermé' : '■ Mi-course');
}

function status(card, text) { setText(card, 'status', text); }

async function poll(card, inst, ctx) {
  const cfg = ctx.cfg(inst);
  if (!cfg.device) { status(card, '⚙️ pour choisir le volet'); return; }
  if (!hasAccessCode()) { status(card, '🔒 Active la synchro ☁️ (code d\'accès)'); return; }
  const s = st(inst.id);
  try {
    const r = await getStatus(cfg.device);
    if (!r.online) { status(card, '⚠️ Volet hors ligne'); return; }
    s.pct = r.position;
    s.state = r.state;
    paint(card, s);
    status(card, 'Shelly connecté • ' + hhmm(new Date()));
    schedule(card, inst, ctx, r.state === 'opening' || r.state === 'closing' ? POLL_MOVING : POLL_IDLE);
  } catch (e) {
    status(card, '⚠️ ' + (e instanceof ShellyError ? e.message : 'Erreur'));
    schedule(card, inst, ctx, POLL_IDLE * 2);
  }
}

function schedule(card, inst, ctx, ms) {
  const s = st(inst.id);
  clearTimeout(s.timer);
  s.timer = setTimeout(() => { if (card.isConnected && !document.hidden) poll(card, inst, ctx); else if (card.isConnected) schedule(card, inst, ctx, POLL_IDLE); }, ms);
}

async function command(card, inst, ctx, action) {
  const cfg = ctx.cfg(inst);
  if (!cfg.device) { ctx.configure(inst); return; }
  const s = st(inst.id);
  if (s.busy) return;
  s.busy = true;
  card.querySelectorAll('[data-cmd]').forEach((b) => { b.disabled = true; });
  status(card, 'Envoi : ' + action + '…');
  try {
    await sendCommand(cfg.device, { action: action.toLowerCase() });
    s.state = action === 'Open' ? 'opening' : action === 'Close' ? 'closing' : 'stopped';
    paint(card, s);
    status(card, '✅ ' + action + ' (' + hhmm(new Date()) + ')');
    schedule(card, inst, ctx, 1500);
  } catch (e) {
    status(card, '❌ ' + (e instanceof ShellyError ? e.message : 'Erreur'));
  } finally {
    setTimeout(() => { s.busy = false; card.querySelectorAll('[data-cmd]').forEach((b) => { b.disabled = false; }); }, 1100); // Shelly Cloud : 1 requête/s
  }
}

export default {
  type: 'shutter',
  defaults: () => ({ device: '' }),
  normalize: (c) => ({ device: String(c.device || '') }),

  render(card, inst, ctx) {
    card.innerHTML = cardHeader('Volet Roulant', cfgButton())
      + '<div class="shutter-block"><div class="shutter-stage-wrap"><div class="window-frame" data-role="frame"><div class="shutter-hood"></div><div class="window-sun"></div><div class="window-panes"></div><div class="shutter-curtain" data-role="curtain"></div></div>'
      + '<div class="shutter-meta"><div class="shutter-state-label" data-role="lbl">…</div><div class="shutter-pct-num" data-role="pct">-- %</div><div class="shutter-sub" data-role="sub">État inconnu</div></div>'
      + '<div class="v-gauge-col"><span class="v-gauge-mark">100</span><div class="v-gauge-track"><div class="v-gauge-fill" data-role="vfill"></div></div><span class="v-gauge-mark">0</span></div></div>'
      + '<div class="shelly-btns"><button class="btn btn-open" data-cmd="Open">▲ Ouv</button><button class="btn btn-stop" data-cmd="Stop">■ Stop</button><button class="btn btn-close" data-cmd="Close">▼ Ferm</button></div>'
      + '<div class="status-msg" data-role="status">…</div></div>';
    card.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => command(card, inst, ctx, b.dataset.cmd)));
    paint(card, st(inst.id));
  },

  refresh(card, inst, ctx) { return poll(card, inst, ctx); },

  tick(card, inst, ctx, now) {
    const h = now.getHours();
    role(card, 'frame').className = h >= 7 && h < 19 ? 'window-frame' : 'window-frame night';
  },

  dispose(inst) {
    clearTimeout(runtime.get(inst.id)?.timer);
    runtime.delete(inst.id);
  },

  configure(inst, ctx, card) {
    const cfg = ctx.cfg(inst);
    openModal('shellyModal', {
      async fill() {
        const select = field('cfgShellyDevice');
        const msg = field('shellyStatus');
        select.innerHTML = '<option value="">Chargement…</option>';
        msg.textContent = '';
        try {
          const list = await listShutters();
          select.innerHTML = list.map((d) => '<option value="' + escapeHtml(d.key) + '">' + escapeHtml(d.name) + '</option>').join('');
          if (cfg.device) select.value = cfg.device;
        } catch (e) {
          select.innerHTML = '<option value="">—</option>';
          msg.textContent = e instanceof ShellyError ? e.message : 'Erreur';
        }
      },
      save() {
        const device = field('cfgShellyDevice').value;
        if (!device) { field('shellyStatus').textContent = 'Choisis un volet.'; return true; }
        ctx.setCfg(inst, { device });
        ctx.refresh(inst);
      }
    });
    return card;
  }
};
