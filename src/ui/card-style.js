/* Apparence par carte : titre personnalisé et fond (préréglages ou couleur). */
import { openModal, field } from './modal.js';

export const BG_PRESETS = {
  oled: '#000000',
  slate: 'linear-gradient(155deg, #1e293b 0%, #0f172a 100%)',
  ocean: 'linear-gradient(160deg, #1d568d 0%, #11355b 55%, #0b192c 100%)',
  emerald: 'linear-gradient(155deg, #064e3b 0%, #022c22 100%)',
  amber: 'linear-gradient(155deg, #78350f 0%, #271306 100%)',
  violet: 'linear-gradient(155deg, #4c1d95 0%, #1e1038 100%)',
  ruby: 'linear-gradient(155deg, #7f1d1d 0%, #2a0a0e 100%)'
};
const HEX_RE = /^#[0-9a-f]{6}$/i;

export function resolveStyle(raw = {}) {
  return {
    customTitle: String(raw.customTitle || ''),
    bgPreset: raw.bgPreset in BG_PRESETS || raw.bgPreset === 'custom' ? raw.bgPreset : 'default',
    bgColor: HEX_RE.test(raw.bgColor || '') ? raw.bgColor : '#121826'
  };
}

export function applyCardStyle(card, raw) {
  const st = resolveStyle(raw);
  const bg = st.bgPreset === 'custom' ? st.bgColor : BG_PRESETS[st.bgPreset];
  card.classList.toggle('has-custom-bg', Boolean(bg));
  if (bg) card.style.setProperty('--custom-card-bg', bg);
  else card.style.removeProperty('--custom-card-bg');
  const titleEl = card.querySelector('[data-role="card-header-title"]');
  if (titleEl) titleEl.textContent = st.customTitle.trim() || card.dataset.defaultTitle || titleEl.textContent;
}

export function openCardStyleModal(card, store, instId) {
  const st = resolveStyle(store.cardStyle(instId));
  openModal('cardStyleModal', {
    fill() {
      field('cfgCardCustomTitle').value = st.customTitle;
      field('cfgCardCustomTitle').placeholder = 'Par défaut : ' + (card.dataset.defaultTitle || 'Titre automatique');
      field('cfgCardBgPreset').value = st.bgPreset;
      field('cfgCardBgColor').value = st.bgColor;
      field('cfgCardBgHex').textContent = st.bgColor;
      field('customColorRow').hidden = st.bgPreset !== 'custom';
    },
    save() {
      store.setCardStyle(instId, {
        customTitle: field('cfgCardCustomTitle').value.trim(),
        bgPreset: field('cfgCardBgPreset').value || 'default',
        bgColor: field('cfgCardBgColor').value || '#121826'
      });
      applyCardStyle(card, store.cardStyle(instId));
    },
    reset() {
      store.setCardStyle(instId, null);
      applyCardStyle(card, {});
    }
  });
}

export function initCardStyleForm() {
  field('cfgCardBgPreset').addEventListener('change', (e) => { field('customColorRow').hidden = e.target.value !== 'custom'; });
  field('cfgCardBgColor').addEventListener('input', (e) => { field('cfgCardBgHex').textContent = e.target.value; });
}
