/*
 * Synchronisation entre appareils via l'API /api/sync (Worker + Cloudflare D1).
 * Seules les données partagées (les anniversaires) circulent : les pages, tailles
 * et réglages restent propres à chaque appareil.
 *  - au démarrage et au retour au premier plan : récupère la version distante ;
 *  - après chaque modification locale : envoi différé (2 s) ;
 *  - toutes les 60 s quand l'appli est visible : vérifie s'il y a plus récent.
 * Le code secret reste sur l'appareil (localStorage), jamais dans les données synchronisées.
 */
const CREDS_KEY = 'dashboard_sync_v1';
const PUSH_DELAY = 2000;
const POLL_EVERY = 60000;

export class SyncEngine {
  constructor({ store, endpoint = '/api/sync', onStatus = () => {} }) {
    this.store = store;
    this.endpoint = endpoint;
    this.onStatus = onStatus;
    this.creds = this.readCreds();
    this.pushTimer = null;
    this.pollTimer = null;
    this.etag = null;
    this.status = this.creds ? 'idle' : 'off';
  }

  readCreds() {
    try { return JSON.parse(localStorage.getItem(CREDS_KEY) || 'null'); } catch { return null; }
  }

  get enabled() { return Boolean(this.creds?.token); }

  setStatus(status, detail = '') {
    this.status = status;
    this.onStatus(status, detail);
  }

  url() {
    return this.endpoint + '?profile=' + encodeURIComponent(this.creds?.profile || 'main') + '&scope=shared';
  }

  headers(extra = {}) {
    return { authorization: 'Bearer ' + this.creds.token, ...extra };
  }

  /** Active la synchro avec un code ; vérifie qu'il est accepté par le serveur. */
  async enable(token, profile = 'main') {
    this.creds = { token: token.trim(), profile: profile.trim() || 'main' };
    const res = await fetch(this.url(), { headers: this.headers() });
    if (res.status === 401) { this.creds = null; throw new Error('Code de synchro refusé'); }
    if (res.status === 503) { this.creds = null; throw new Error((await res.json()).error); }
    localStorage.setItem(CREDS_KEY, JSON.stringify(this.creds));
    if (res.status === 404) await this.push();
    else if (res.ok) {
      // Premier contact : on réunit les anniversaires des deux côtés, sans rien perdre.
      this.etag = res.headers.get('etag');
      if (this.store.joinShared((await res.json()).state)) await this.push();
      else this.setStatus('ok');
    }
    this.start();
  }

  disable() {
    this.stop();
    this.creds = null;
    localStorage.removeItem(CREDS_KEY);
    this.setStatus('off');
  }

  /** Garde la version la plus récente entre locale et distante. */
  merge(remote, etag) {
    if (etag) this.etag = etag;
    const localAt = this.store.shared.updatedAt;
    if (remote && remote.updatedAt > localAt) {
      this.store.applyRemote(remote);
      this.setStatus('ok', 'Reçu');
    } else if (!remote || remote.updatedAt < localAt) {
      this.schedulePush(0);
    } else {
      this.setStatus('ok');
    }
  }

  async pull() {
    if (!this.enabled || !navigator.onLine) return;
    try {
      const res = await fetch(this.url(), { headers: this.headers(this.etag ? { 'if-none-match': this.etag } : {}) });
      if (res.status === 304) { this.setStatus('ok'); return; }
      if (res.status === 404) { await this.push(); return; }
      if (res.status === 401) { this.setStatus('error', 'Code refusé'); return; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      this.merge((await res.json()).state, res.headers.get('etag'));
    } catch {
      this.setStatus('offline');
    }
  }

  async push() {
    if (!this.enabled) return;
    if (!this.store.shared.updatedAt) { this.setStatus('ok'); return; } // aucun anniversaire à envoyer
    if (!navigator.onLine) { this.setStatus('offline'); return; }
    this.setStatus('syncing');
    try {
      const res = await fetch(this.url(), {
        method: 'PUT',
        headers: this.headers({ 'content-type': 'application/json' }),
        body: JSON.stringify({ state: this.store.shared })
      });
      if (res.status === 409) { this.merge((await res.json()).state, res.headers.get('etag')); return; }
      if (!res.ok) throw new Error('HTTP ' + res.status);
      this.etag = res.headers.get('etag');
      this.setStatus('ok', 'Enregistré');
    } catch {
      this.setStatus('offline');
    }
  }

  schedulePush(delay = PUSH_DELAY) {
    if (!this.enabled) return;
    clearTimeout(this.pushTimer);
    this.pushTimer = setTimeout(() => this.push(), delay);
  }

  start() {
    if (!this.enabled || this.started) return;
    this.started = true;
    this.unsubscribe = this.store.subscribe(({ origin, scope }) => {
      if (scope === 'shared' && origin !== 'remote') this.schedulePush();
    });
    this.onVisible = () => { if (!document.hidden) this.pull(); };
    this.onOnline = () => this.pull();
    document.addEventListener('visibilitychange', this.onVisible);
    window.addEventListener('online', this.onOnline);
    this.pollTimer = setInterval(() => { if (!document.hidden) this.pull(); }, POLL_EVERY);
    this.pull();
  }

  stop() {
    this.started = false;
    this.unsubscribe?.();
    clearInterval(this.pollTimer);
    clearTimeout(this.pushTimer);
    document.removeEventListener('visibilitychange', this.onVisible);
    window.removeEventListener('online', this.onOnline);
  }
}
