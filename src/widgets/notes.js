/* Pense-bête / liste de courses : cocher, ajouter, vider. Synchronisé entre appareils. */
import { cardHeader } from './common.js';
import { role, escapeHtml } from '../lib/dom.js';

const MAX_ITEMS = 60;
const newItemId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

function paint(card, inst, ctx) {
  const { items } = ctx.cfg(inst);
  const list = role(card, 'items');
  const todo = items.filter((i) => !i.done).length;
  role(card, 'count').textContent = items.length ? todo + '/' + items.length : '';
  list.innerHTML = items.length
    ? items.map((i) => '<li class="note-item' + (i.done ? ' done' : '') + '" data-note-id="' + escapeHtml(i.id) + '">'
      + '<button class="note-check" data-note-toggle aria-label="Cocher">' + (i.done ? '✓' : '') + '</button>'
      + '<span class="note-text">' + escapeHtml(i.text) + '</span>'
      + '<button class="note-del" data-note-del aria-label="Supprimer">✕</button></li>').join('')
    : '<li class="note-empty">Rien à faire 🎉</li>';
  role(card, 'clear').hidden = !items.some((i) => i.done);
}

export default {
  type: 'notes',
  defaults: () => ({ items: [] }),
  normalize: (c) => ({ ...c, items: Array.isArray(c.items) ? c.items.filter((i) => i && i.text).slice(0, MAX_ITEMS) : [] }),

  render(card, inst, ctx) {
    card.innerHTML = cardHeader('Pense-bête', '<span data-role="count" class="badge-accent"></span>'
      + '<button class="cfg-btn" data-role="clear" title="Retirer les éléments cochés">🧹</button>')
      + '<form class="note-form" data-role="form"><input data-role="input" maxlength="80" placeholder="Ajouter… (pain, appeler mamie)" enterkeyhint="done" aria-label="Nouvel élément"><button class="btn btn-open" type="submit">+</button></form>'
      + '<ul class="note-list" data-role="items"></ul>';

    const update = (fn) => {
      const cfg = ctx.cfg(inst);
      ctx.setCfg(inst, { ...cfg, items: fn(cfg.items) });
      paint(card, inst, ctx);
    };
    role(card, 'form').addEventListener('submit', (e) => {
      e.preventDefault();
      const input = role(card, 'input');
      const text = input.value.trim();
      if (!text) return;
      update((items) => [{ id: newItemId(), text, done: false }, ...items].slice(0, MAX_ITEMS));
      input.value = '';
    });
    role(card, 'items').addEventListener('click', (e) => {
      const id = e.target.closest('[data-note-id]')?.dataset.noteId;
      if (!id) return;
      if (e.target.closest('[data-note-toggle]')) update((items) => items.map((i) => (i.id === id ? { ...i, done: !i.done } : i)));
      else if (e.target.closest('[data-note-del]')) update((items) => items.filter((i) => i.id !== id));
    });
    role(card, 'clear').addEventListener('click', () => update((items) => items.filter((i) => !i.done)));
    paint(card, inst, ctx);
  }
};
