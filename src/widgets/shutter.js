/*
 * Volet roulant Shelly Plus 2PM (API RPC locale).
 * Limite : depuis une PWA servie en HTTPS, le navigateur bloque les appels
 * HTTP vers une IP locale (contenu mixte). Le widget le signale clairement
 * et reste utilisable en ouvrant l'appli en local (http://) sur le réseau.
 */
import { cardHeader, cfgButton } from './common.js';
import { role, setText } from '../lib/dom.js';
import { fetchWithTimeout } from '../lib/http.js';
import { hhmm } from '../lib/format.js';
import { openModal, field } from '../ui/modal.js';

const runtime = new Map(); // instId -> { pct, move, timer, poll }
const IP_RE = /^(\d{1,3}\.){3}\d{1,3}(:\d+)?$|^[a-z0-9.-]+\.local(:\d+)?$/i;
const localAllowed = () => location.protocol === 'http:';

function state(inst, ctx) {
  if (!runtime.has(inst.id)) runtime.set(inst.id, { pct: ctx.cfg(inst).openPct, move: 0, timer: null, poll: null });
  return runtime.get(inst.id);
}

function paint(card, st) {
  st.pct = Math.max(0, Math.min(100, st.pct));
  const pct = Math.round(st.pct);
  const curtain = role(card, 'curtain');
  curtain.style.height = (100 - st.pct).toFixed(1) + '%';
  curtain.className = st.move !== 0 ? 'shutter-curtain moving' : 'shutter-curtain';
  role(card, 'vfill').style.height = pct + '%';
  setText(card, 'pct', pct + ' %');
  setText(card, 'sub', 'Ouvert ' + pct + '%');
  setText(card, 'lbl', st.move === 1 ? '▲ Ouverture' : st.move === -1 ? '▼ Fermeture'
    : st.pct >= 98 ? '☀️ Ouvert' : st.pct <= 2 ? '🌙 Fermé' : '■ Mi-course');
}

function setDirection(card, inst, ctx, dir) {
  const st = state(inst, ctx);
  st.move = dir;
  clearInterval(st.timer);
  st.timer = null;
  paint(card, st);
  if (dir === 0) {
    ctx.setCfg(inst, { ...ctx.cfg(inst), openPct: Math.round(st.pct) });
    return;
  }
  const step = (100 / 320) * dir; // ~32 s pour une course complète
  st.timer = setInterval(() => {
    st.pct += step;
    if (st.pct >= 100 || st.pct <= 0) { setDirection(card, inst, ctx, 0); return; }
    paint(card, st);
  }, 100);
}

async function syncFromDevice(card, inst, ctx) {
  const { ip } = ctx.cfg(inst);
  if (!ip || !localAllowed()) return;
  try {
    const data = await (await fetchWithTimeout('http://' + ip + '/rpc/Cover.GetStatus?id=0', 2500)).json();
    if (typeof data.current_pos !== 'number') return;
    const st = state(inst, ctx);
    st.pct = data.current_pos;
    const dir = data.state === 'opening' ? 1 : data.state === 'closing' ? -1 : 0;
    if (dir !== st.move) setDirection(card, inst, ctx, dir); else paint(card, st);
  } catch {
    setText(card, 'status', '⚠️ Shelly injoignable');
  }
}

async function command(card, inst, ctx, action) {
  const { ip } = ctx.cfg(inst);
  if (!ip) { configure(inst, ctx); return; }
  setDirection(card, inst, ctx, action === 'Open' ? 1 : action === 'Close' ? -1 : 0);
  if (!localAllowed()) {
    setText(card, 'status', '🔒 Commande locale impossible en HTTPS (voir README)');
    return;
  }
  setText(card, 'status', 'Envoi : ' + action + '…');
  try {
    await fetch('http://' + ip + '/rpc/Cover.' + action + '?id=0', { mode: 'no-cors', cache: 'no-store' });
    setText(card, 'status', '✅ ' + action + ' (' + hhmm(new Date()) + ')');
  } catch {
    setText(card, 'status', '❌ Erreur connexion');
  }
}

function configure(inst, ctx) {
  const cfg = ctx.cfg(inst);
  openModal('shellyModal', {
    fill() {
      field('cfgShellyIp').value = cfg.ip || '';
      field('shellyStatus').textContent = '';
    },
    save() {
      const ip = field('cfgShellyIp').value.trim();
      if (ip && !IP_RE.test(ip)) { field('shellyStatus').textContent = 'Adresse invalide (ex : 192.168.1.42)'; return true; }
      ctx.setCfg(inst, { ...cfg, ip });
      ctx.refresh(inst);
    }
  });
}

export default {
  type: 'shutter',
  defaults: () => ({ ip: '', openPct: 100 }),
  normalize: (c) => ({ ...c, openPct: Number.isFinite(c.openPct) ? c.openPct : 100 }),

  render(card, inst, ctx) {
    card.innerHTML = cardHeader('Volet Roulant', cfgButton())
      + '<div class="shutter-block"><div class="shutter-stage-wrap"><div class="window-frame" data-role="frame"><div class="shutter-hood"></div><div class="window-sun"></div><div class="window-panes"></div><div class="shutter-curtain" data-role="curtain"></div></div>'
      + '<div class="shutter-meta"><div class="shutter-state-label" data-role="lbl">☀️ Ouvert</div><div class="shutter-pct-num" data-role="pct">100 %</div><div class="shutter-sub" data-role="sub">Ouvert 100%</div></div>'
      + '<div class="v-gauge-col"><span class="v-gauge-mark">100</span><div class="v-gauge-track"><div class="v-gauge-fill" data-role="vfill"></div></div><span class="v-gauge-mark">0</span></div></div>'
      + '<div class="shelly-btns"><button class="btn btn-open" data-cmd="Open">▲ Ouv</button><button class="btn btn-stop" data-cmd="Stop">■ Stop</button><button class="btn btn-close" data-cmd="Close">▼ Ferm</button></div>'
      + '<div class="status-msg" data-role="status">⚙️ pour régler le Shelly</div></div>';
    card.querySelectorAll('[data-cmd]').forEach((b) => b.addEventListener('click', () => command(card, inst, ctx, b.dataset.cmd)));
    paint(card, state(inst, ctx));
  },

  refresh(card, inst, ctx) {
    const { ip } = ctx.cfg(inst);
    const st = state(inst, ctx);
    setText(card, 'status', !ip ? '⚙️ pour régler le Shelly' : localAllowed() ? 'Shelly prêt' : '🔒 Shelly local : ouvrir en http:// sur le réseau');
    clearInterval(st.poll);
    if (ip && localAllowed()) {
      st.poll = setInterval(() => syncFromDevice(card, inst, ctx), 5000);
      syncFromDevice(card, inst, ctx);
    }
  },

  tick(card, inst, ctx, now) {
    const h = now.getHours();
    role(card, 'frame').className = h >= 7 && h < 19 ? 'window-frame' : 'window-frame night';
  },

  dispose(inst) {
    const st = runtime.get(inst.id);
    if (st) { clearInterval(st.timer); clearInterval(st.poll); }
    runtime.delete(inst.id);
  },

  configure
};
