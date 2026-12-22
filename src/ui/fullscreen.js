/*
 * Plein écran. L'appli installée s'ouvre en plein écran grâce au manifeste ;
 * ce module prend le relais sur tablette quand les barres du système restent
 * visibles. Le navigateur exige un geste : on passe donc en plein écran au
 * premier toucher, sauf si l'utilisateur l'a désactivé avec le bouton ⛶.
 */
const TABLET_MIN_SIDE = 600;
/** Éléments qui ont eux-mêmes besoin du geste (lien, clavier, choix de fichier, installation). */
const KEEPS_GESTURE = 'a, input, select, textarea, label, #btnInstall, #btnFullscreen';

export function isTablet() {
  return Math.min(screen.width, screen.height) >= TABLET_MIN_SIDE && matchMedia('(pointer: coarse)').matches;
}

/** Mesure la place réellement occupée : fiable quel que soit le mode d'installation. */
function fillsScreen() {
  return Boolean(document.fullscreenElement) || (screen.height - innerHeight <= 2 && screen.width - innerWidth <= 2);
}

function enter() {
  document.documentElement.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {});
}

export function setupFullscreen(store, button) {
  button.addEventListener('click', () => {
    const on = !document.fullscreenElement;
    store.updateDevice({ fullscreen: on });
    if (on) enter();
    else document.exitFullscreen().catch(() => {});
  });

  document.addEventListener('click', (e) => {
    if (store.device.fullscreen === false || !isTablet() || fillsScreen()) return;
    if (e.target.closest?.(KEEPS_GESTURE)) return;
    enter();
  });
}
