/*
 * Sauvegarde / restauration :
 *  - export en fichier JSON et import depuis un fichier ;
 *  - import automatique depuis l'ancienne version (lien #import=… produit par migrer.html).
 */
import { toast } from './toast.js';

function decodeImportHash(hash) {
  const m = hash.match(/^#import=([A-Za-z0-9_-]+)$/);
  if (!m) return null;
  const b64 = m[1].replace(/-/g, '+').replace(/_/g, '/');
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return JSON.parse(new TextDecoder().decode(bytes));
}

export function handleImportLink(store) {
  if (!location.hash.startsWith('#import=')) return false;
  let data = null;
  try { data = decodeImportHash(location.hash); } catch { /* lien abîmé */ }
  history.replaceState(null, '', location.pathname + location.search);
  if (!data) { toast('Lien d\'import invalide'); return false; }
  if (!confirm('Importer les pages et réglages de l\'ancienne version ? Ils remplaceront ceux de cet appareil.')) return false;
  const ok = store.importData(data);
  toast(ok ? 'Réglages importés ✓' : 'Rien à importer');
  return ok;
}

export function setupBackupButtons(store, exportBtn, importInput) {
  exportBtn.addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(store.exportData(), null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'dashboard-sauvegarde-' + new Date().toISOString().slice(0, 10) + '.json';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  importInput.addEventListener('change', async () => {
    const file = importInput.files?.[0];
    importInput.value = '';
    if (!file) return;
    try {
      const ok = store.importData(JSON.parse(await file.text()));
      toast(ok ? 'Sauvegarde restaurée ✓' : 'Fichier non reconnu');
    } catch {
      toast('Fichier illisible');
    }
  });
}

/** Liste des organisations mises de côté lors des mises à jour, remplie à l'ouverture de la fenêtre. */
export function setupLayoutRestore(store, select, button, opener) {
  const fill = () => {
    const fmt = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
    select.replaceChildren(...store.layoutBackups().map((b) => new Option(b.at ? 'Copie du ' + fmt.format(b.at) : 'Copie ancienne', String(b.at))));
    button.disabled = !select.options.length;
  };
  opener.addEventListener('click', fill);
  button.addEventListener('click', () => {
    if (!confirm('Remettre cette organisation sur cet appareil ? L\'actuelle sera gardée dans la liste.')) return;
    toast(store.restoreBackup(Number(select.value)) ? 'Organisation remise en place ✓' : 'Copie introuvable');
    fill();
  });
}
