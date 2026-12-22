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

store.subscribe(({ origin, scope }) => {
  if (origin === 'import') layout.render();
  else if (scope === 'shared') host.refreshShared(); // anniversaires modifiés ici ou sur un autre appareil
});
setupBackupButtons(store, byId('btnExport'), byId('importFile'));
setupLayoutRestore(store, byId('layoutBackup'), byId('btnRestoreLayout'), byId('btnSync'));

const sync = new SyncEngine({ store });
setupSyncUi(sync, byId('btnSync'));
sync.start();

setupPwa({ isBusy: () => layout.isEditMode });
setupInstallButton(byId('btnInstall'));
setupFullscreen(store, byId('btnFullscreen'));

byId('appVersion').textContent = 'v' + __APP_VERSION__;

// Tablette installée en écran mural : garde l'écran allumé (pas sur téléphone, pour la batterie).
async function keepAwake() {
  try {
    const isInstalledTablet = matchMedia('(display-mode: standalone), (display-mode: fullscreen)').matches && isTablet();
    if (document.visibilityState === 'visible' && 'wakeLock' in navigator && isInstalledTablet) {
      await navigator.wakeLock.request('screen');
    }
  } catch { /* refusé : sans gravité */ }
}
document.addEventListener('visibilitychange', keepAwake);
keepAwake();
