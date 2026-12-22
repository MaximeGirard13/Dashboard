/* Point d'entrée de l'application. */
import './styles/app.css';
import { Store } from './core/store.js';
import { WidgetHost } from './core/widget-host.js';
import { LayoutManager } from './layout/layout-manager.js';
import { initModals } from './ui/modal.js';
import { initCardStyleForm } from './ui/card-style.js';
import { SyncEngine } from './sync/sync-engine.js';
import { setupSyncUi } from './sync/sync-ui.js';
import { setupPwa, setupInstallButton } from './pwa/register.js';
import { isTablet, setupFullscreen } from './ui/fullscreen.js';
import { timers } from './core/timers.js';
import { setupTimerAlerts } from './ui/timer-alerts.js';
import { byId } from './lib/dom.js';
import { handleImportLink, setupBackupButtons, setupLayoutRestore } from './ui/backup.js';

const DEFAULTS = Object.freeze({ city: 'Cugnaux', lat: 43.5386, lon: 1.3456 });

const store = new Store({ defaults: DEFAULTS }).load();
store.protectLayout(__APP_VERSION__);
// Demande au navigateur de ne jamais effacer les réglages pour faire de la place.
navigator.storage?.persist?.().catch(() => {});
handleImportLink(store);
const host = new WidgetHost({ store, defaults: DEFAULTS });
const layout = new LayoutManager({ store, host });

initModals();
initCardStyleForm();
layout.init();
host.start();
setupTimerAlerts({ store, layout, chip: byId('timerChip') });

store.subscribe(({ origin, scope }) => {
  if (origin === 'import') layout.render();
  else if (scope === 'shared') host.refreshShared(); // anniversaires modifiés ici ou sur un autre appareil
});
setupBackupButtons(store, byId('btnExport'), byId('importFile'));
setupLayoutRestore(store, byId('layoutBackup'), byId('btnRestoreLayout'), byId('btnSync'));

const sync = new SyncEngine({ store });
setupSyncUi(sync, byId('btnSync'));
sync.start();

setupPwa({ isBusy: () => layout.isEditMode || timers.active });
setupInstallButton(byId('btnInstall'));
setupFullscreen(store, byId('btnFullscreen'));

byId('appVersion').textContent = 'v' + __APP_VERSION__;

// Garde l'écran allumé sur la tablette installée en écran mural, et partout tant qu'un minuteur
// tourne (écran éteint, il ne sonnerait pas). Sinon, l'écran s'éteint normalement, pour la batterie.
let wakeLock = null;
let wakeLockPending = false;
async function keepAwake() {
  if (!('wakeLock' in navigator) || document.hidden || wakeLockPending) return;
  const isInstalledTablet = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && isTablet();
  const wanted = isInstalledTablet || timers.active;
  const held = Boolean(wakeLock && !wakeLock.released);
  if (wanted === held) return;
  wakeLockPending = true;
  try {
    if (wanted) wakeLock = await navigator.wakeLock.request('screen');
    else await wakeLock.release();
  } catch { /* refusé : sans gravité */ }
  wakeLockPending = false;
}
document.addEventListener('visibilitychange', keepAwake);
timers.subscribe(keepAwake);
keepAwake();
