import { escapeHtml } from '../lib/dom.js';

/**
 * En-tête commun à toutes les cartes : poignée de déplacement, titre,
 * éléments propres au widget, boutons 🎨 (style) et ✕ (retirer).
 * Les clics sur 🎨/✕/✥ sont gérés par délégation dans le LayoutManager.
 */
export function cardHeader(title, rightHtml = '', { titleStyle = '' } = {}) {
  return '<div class="card-title"' + (titleStyle ? ' style="' + titleStyle + '"' : '') + '>'
    + '<div class="card-title-left"><span class="drag-handle" aria-hidden="true">✥</span>'
    + '<span data-role="card-header-title">' + escapeHtml(title) + '</span></div>'
    + '<div class="card-title-right">' + rightHtml
    + '<button class="style-widget-btn" data-card-action="style" title="Personnaliser fond et titre" aria-label="Personnaliser">🎨</button>'
    + '<button class="remove-widget-btn" data-card-action="remove" title="Retirer" aria-label="Retirer">✕</button>'
    + '</div></div>';
}

export const cfgButton = (action = 'configure', icon = '⚙️', label = 'Configurer') =>
  '<button class="cfg-btn" data-card-action="' + action + '" title="' + label + '" aria-label="' + label + '">' + icon + '</button>';

export const refreshButton = () => cfgButton('refresh', '🔄', 'Actualiser');

export const TIMEZONES = [
  ['Europe/Paris', 'Europe / Paris (France)'],
  ['UTC', 'UTC / Londres'],
  ['America/New_York', 'Amérique / New York'],
  ['America/Los_Angeles', 'Amérique / Los Angeles'],
  ['Asia/Tokyo', 'Asie / Tokyo'],
  ['Asia/Dubai', 'Asie / Dubaï'],
  ['Australia/Sydney', 'Australie / Sydney']
];
