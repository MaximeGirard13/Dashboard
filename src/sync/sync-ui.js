/* Fenêtre « Synchro » : saisir le code secret, voir l'état, désactiver. */
import { openModal, field } from '../ui/modal.js';
import { toast } from '../ui/toast.js';

const LABELS = {
  off: '☁️', idle: '☁️', syncing: '🔄', ok: '☁️✓', offline: '☁️⚠️', error: '☁️✕'
};
const TEXT = {
  off: 'Synchro désactivée : les anniversaires restent sur cet appareil.',
  idle: 'Synchro active.',
  syncing: 'Synchronisation en cours…',
  ok: 'Synchro à jour.',
  offline: 'Hors ligne : les modifications seront envoyées au retour du réseau.',
  error: 'Erreur de synchro : vérifie le code.'
};

export function setupSyncUi(engine, button) {
  const paint = (status, detail) => {
    button.textContent = LABELS[status] || '☁️';
    button.title = TEXT[status] + (detail ? ' (' + detail + ')' : '');
    const st = field('syncStatus');
    if (st) st.textContent = TEXT[status] || '';
  };
  engine.onStatus = paint;
  paint(engine.status);

  button.addEventListener('click', () => {
    openModal('syncModal', {
      fill() {
        field('cfgSyncCode').value = '';
        field('cfgSyncProfile').value = engine.creds?.profile || 'main';
        field('syncStatus').textContent = TEXT[engine.status] || '';
        field('btnSyncDisable').hidden = !engine.enabled;
      },
      async save() {
        const code = field('cfgSyncCode').value.trim();
        if (!code && engine.enabled) { await engine.pull(); return; }
        if (code.length < 12) { field('syncStatus').textContent = 'Le code doit faire au moins 12 caractères.'; return true; }
        field('syncStatus').textContent = 'Connexion…';
        try {
          await engine.enable(code, field('cfgSyncProfile').value);
          toast('Synchro activée ✓');
        } catch (e) {
          field('syncStatus').textContent = e.message || 'Échec de la connexion';
          return true;
        }
      }
    });
  });

  field('btnSyncDisable').addEventListener('click', () => {
    engine.disable();
    field('btnSyncDisable').hidden = true;
    toast('Synchro désactivée sur cet appareil');
  });
}
