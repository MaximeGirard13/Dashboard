/*
 * Gestion générique des fenêtres modales définies dans index.html.
 * Chaque modale contient des boutons [data-modal-save], [data-modal-close]
 * et éventuellement [data-modal-reset]. Une seule modale ouverte à la fois.
 */
import { byId } from '../lib/dom.js';

let current = null;

export function isModalOpen() {
  return current !== null;
}

/**
 * @param {string} id  id de l'élément .modal-backdrop
 * @param {{ fill?: (el: HTMLElement) => void, save?: (el: HTMLElement) => any, reset?: (el: HTMLElement) => any, close?: () => void }} handlers
 */
export function openModal(id, handlers = {}) {
  closeModal();
  const el = byId(id);
  if (!el) return;
  current = { el, handlers };
  handlers.fill?.(el);
  el.classList.add('open');
  el.querySelector('input, select, textarea')?.focus({ preventScroll: true });
}

export function closeModal() {
  if (!current) return;
  const { el, handlers } = current;
  current = null;
  el.classList.remove('open');
  handlers.close?.();
}

async function run(action) {
  if (!current) return;
  const { el, handlers } = current;
  const fn = handlers[action];
  if (!fn) { closeModal(); return; }
  const keepOpen = await fn(el);
  if (keepOpen !== true && current && current.el === el) closeModal();
}

/** À appeler une fois : délégation des clics et de la touche Échap. */
export function initModals() {
  document.addEventListener('click', (e) => {
    if (!current) return;
    if (e.target === current.el) { closeModal(); return; }
    if (e.target.closest('[data-modal-close]')) closeModal();
    else if (e.target.closest('[data-modal-save]')) run('save');
    else if (e.target.closest('[data-modal-reset]')) run('reset');
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') closeModal();
  });
}

export function field(id) {
  return byId(id);
}
