/* Liens rapides : raccourcis vers des applications web (Shelly, Daikin, favoris…). */
import { cardHeader, cfgButton } from './common.js';
import { escapeHtml, role } from '../lib/dom.js';
import { openModal, field } from '../ui/modal.js';

const DEFAULT_LINKS = [
  { emoji: '🪟', label: 'Shelly', url: 'https://control.shelly.cloud/' },
  { emoji: '🌡️', label: 'Daikin Onecta', url: 'https://www.daikin.eu/en_us/onecta.html' },
  { emoji: '⛅', label: 'Météo-France', url: 'https://meteofrance.com/' }
];

/** N'accepte que http(s) : pas de javascript:, data:, etc. */
export function safeUrl(raw) {
  try {
    const u = new URL(String(raw).trim());
    return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
  } catch { return null; }
}

/** Texte « 🪟 Nom | https://… » (une ligne par lien) → liste de liens valides. */
export function parseLinks(text) {
  return String(text || '').split('\n').map((line) => {
    const [left, ...rest] = line.split('|');
    const url = safeUrl(rest.join('|'));
    if (!url) return null;
    const chars = [...left.trim()];
    const first = chars[0] || '';
    const hasEmoji = first && /\p{Extended_Pictographic}/u.test(first);
    const label = (hasEmoji ? chars.slice(1) : chars).join('').trim().slice(0, 30) || new URL(url).hostname;
    return { emoji: hasEmoji ? first : '🔗', label, url };
  }).filter(Boolean).slice(0, 12);
}

const toText = (links) => links.map((l) => l.emoji + ' ' + l.label + ' | ' + l.url).join('\n');

export default {
  type: 'links',
  defaults: () => ({ links: DEFAULT_LINKS }),
  normalize: (c, d) => ({ links: Array.isArray(c.links) ? c.links.filter((l) => l && safeUrl(l.url)).slice(0, 12) : d.links }),

  render(card, inst, ctx) {
    card.innerHTML = cardHeader('Liens rapides', cfgButton()) + '<div class="links-grid" data-role="links"></div>';
    role(card, 'links').innerHTML = ctx.cfg(inst).links.map((l) =>
      '<a class="link-tile" href="' + escapeHtml(l.url) + '" target="_blank" rel="noopener noreferrer">'
      + '<span class="link-ico">' + escapeHtml(l.emoji) + '</span><span class="link-name">' + escapeHtml(l.label) + '</span></a>').join('')
      || '<div class="hol-sub">⚙️ pour ajouter des liens</div>';
  },

  configure(inst, ctx, card) {
    openModal('linksModal', {
      fill() { field('cfgLinksText').value = toText(ctx.cfg(inst).links); },
      save: () => {
        ctx.setCfg(inst, { links: parseLinks(field('cfgLinksText').value) });
        this.render(card, inst, ctx);
      }
    });
  }
};
