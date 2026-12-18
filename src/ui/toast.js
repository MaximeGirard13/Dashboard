/* Notifications légères en bas d'écran (mise à jour, synchro, hors-ligne…). */
let host = null;

function ensureHost() {
  if (!host) {
    host = document.createElement('div');
    host.className = 'toast-host';
    host.setAttribute('role', 'status');
    host.setAttribute('aria-live', 'polite');
    document.body.appendChild(host);
  }
  return host;
}

/**
 * @param {string} message
 * @param {{ action?: string, onAction?: () => void, timeout?: number, id?: string }} [opts]
 */
export function toast(message, opts = {}) {
  const h = ensureHost();
  if (opts.id) h.querySelector('[data-toast-id="' + opts.id + '"]')?.remove();
  const el = document.createElement('div');
  el.className = 'toast';
  if (opts.id) el.dataset.toastId = opts.id;
  const span = document.createElement('span');
  span.textContent = message;
  el.appendChild(span);
  if (opts.action) {
    const btn = document.createElement('button');
    btn.className = 'toast-btn';
    btn.textContent = opts.action;
    btn.addEventListener('click', () => { el.remove(); opts.onAction?.(); });
    el.appendChild(btn);
  }
  h.appendChild(el);
  const timeout = opts.timeout ?? (opts.action ? 0 : 4000);
  if (timeout > 0) setTimeout(() => el.remove(), timeout);
  return () => el.remove();
}
