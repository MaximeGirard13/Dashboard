/*
 * Enregistrement du service worker et mises à jour automatiques.
 * - Vérifie une nouvelle version toutes les 30 min (et au retour au premier plan).
 * - Quand une version est prête : bandeau « Mettre à jour » ; si personne ne
 *   touche à l'écran (tablette murale), elle s'installe d'elle-même après 2 min,
 *   sauf si une fenêtre de réglage est ouverte ou le mode édition actif.
 */
import { registerSW } from 'virtual:pwa-register';
import { toast } from '../ui/toast.js';
import { isModalOpen } from '../ui/modal.js';

const CHECK_EVERY = 30 * 60 * 1000;
const AUTO_APPLY_AFTER = 2 * 60 * 1000;

export function setupPwa({ isBusy = () => false } = {}) {
  if (!('serviceWorker' in navigator)) return;

  let autoTimer = null;
  const updateSW = registerSW({
    onNeedRefresh() {
      toast('Nouvelle version disponible', { id: 'update', action: 'Mettre à jour', onAction: () => updateSW(true) });
      const tryApply = () => {
        if (isModalOpen() || isBusy()) { autoTimer = setTimeout(tryApply, 30000); return; }
        updateSW(true);
      };
      clearTimeout(autoTimer);
      autoTimer = setTimeout(tryApply, AUTO_APPLY_AFTER);
    },
    onOfflineReady() {
      toast('Prêt à fonctionner hors ligne ✓', { id: 'offline-ready' });
    },
    onRegisteredSW(_url, registration) {
      if (!registration) return;
      const check = () => { if (navigator.onLine) registration.update().catch(() => {}); };
      setInterval(check, CHECK_EVERY);
      document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });
    }
  });

  window.addEventListener('offline', () => toast('Hors ligne : affichage des dernières données', { id: 'net' }));
  window.addEventListener('online', () => toast('Connexion rétablie', { id: 'net' }));
}

/** Bouton « Installer l'appli » (Android/Chrome) quand le navigateur le propose. */
export function setupInstallButton(button) {
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferred = e;
    button.hidden = false;
  });
  button.addEventListener('click', async () => {
    if (!deferred) return;
    deferred.prompt();
    await deferred.userChoice.catch(() => {});
    deferred = null;
    button.hidden = true;
  });
  window.addEventListener('appinstalled', () => { button.hidden = true; });
}
