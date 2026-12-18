/*
 * Gestion de la grille : pages, placement, glisser-déposer, redimensionnement,
 * onglets du mode portrait et catalogue de widgets.
 * Toutes les données passent par le Store ; le contenu des cartes est délégué
 * au WidgetHost.
 */
import { TABS, WIDGET_CATALOG, catalogEntry, defaultPages } from './catalog.js';
import { LIMITS, canPlace, clamp, clampItem, findSpot, pageCols, pageRows } from './grid.js';
import { byId, escapeHtml } from '../lib/dom.js';
import { openModal, closeModal, field } from '../ui/modal.js';
import { openCardStyleModal } from '../ui/card-style.js';

const FONTS = ['system', 'inter', 'space', 'mono', 'serif'];
const newId = (prefix) => prefix + '_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1e4).toString(36);

export class LayoutManager {
  constructor({ store, host }) {
    this.store = store;
    this.host = host;
    this.shell = byId('appShell');
    this.grid = byId('appGrid');
    this.ghost = byId('ghostPreview');
    this.pagesBar = byId('pagesBar');
    this.editBtn = byId('btnEditLayout');
    this.isEditMode = false;
  }

  init() {
    this.applyFont(this.store.font);
    this.render();
    this.bindToolbar();
    this.bindCardActions();
    this.bindPointerInteractions();
    this.bindSwipe();
    this.switchTab(this.store.device.activeTab);
    window.addEventListener('resize', () => this.applyPortraitFiltering());
  }

  /* ---------------- Rendu ---------------- */

  applyFont(font) {
    document.documentElement.setAttribute('data-font', FONTS.includes(font) ? font : 'system');
  }

  render() {
    const page = this.store.activePage();
    const cols = pageCols(page), rows = pageRows(page);
    this.grid.style.setProperty('--page-cols', String(cols));
    this.grid.style.setProperty('--page-rows', String(rows));
    this.grid.querySelectorAll('.card[data-instance-id]').forEach((el) => el.remove());

    for (const inst of page.items) {
      const card = this.createCard(inst);
      this.place(card, clampItem(inst, cols, rows));
      this.grid.appendChild(card);
    }
    this.applyFont(this.store.font);
    this.applyPortraitFiltering();
    this.renderPagesBar();
    this.host.afterRender(page);
  }

  createCard(inst) {
    const meta = catalogEntry(inst.type);
    const card = document.createElement('section');
    card.className = 'card ' + (meta.extraClass || '');
    card.dataset.instanceId = inst.id;
    card.dataset.widgetType = inst.type;
    card.dataset.tabCategory = meta.tab || 'home';
    card.setAttribute('aria-label', meta.name);
    this.host.build(card, inst);
    for (const edge of ['left', 'right', 'bottom', 'corner']) {
      const h = document.createElement('span');
      h.className = 'rz-handle rz-' + edge;
      h.dataset.rz = edge;
      if (edge === 'corner') h.textContent = '⤡';
      card.appendChild(h);
    }
    return card;
  }

  place(card, pos) {
    card.dataset.col = String(pos.col); card.dataset.span = String(pos.span);
    card.dataset.row = String(pos.row); card.dataset.rspan = String(pos.rspan);
    card.style.gridColumn = pos.col + ' / span ' + pos.span;
    card.style.gridRow = pos.row + ' / span ' + pos.rspan;
  }

  renderPagesBar() {
    const active = this.store.activePage().id;
    this.pagesBar.innerHTML = this.store.pages.map((p) =>
      '<button class="page-chip' + (p.id === active ? ' active' : '') + '" data-select-page="' + escapeHtml(p.id) + '">'
      + escapeHtml(p.title) + '</button>').join('');
  }

  applyPortraitFiltering() {
    const landscape = window.innerWidth >= 560 && window.innerWidth > window.innerHeight;
    const tab = this.shell.getAttribute('data-tab') || 'home';
    this.grid.querySelectorAll('.card[data-instance-id]').forEach((card) => {
      card.classList.toggle('page-visible', landscape || tab === 'home' || card.dataset.tabCategory === tab);
    });
  }

  /* ---------------- Pages ---------------- */

  selectPage(pageId) {
    this.store.updateDevice({ activePageId: pageId });
    this.render();
  }

  createPage() {
    const id = 'page_' + Date.now().toString(36);
    this.store.update((s) => {
      s.pages.push({
        id, title: 'Page ' + (s.pages.length + 1), cols: 48, rows: 12,
        items: [
          { id: newId('clock'), type: 'clock', col: 1, span: 10, row: 1, rspan: 6 },
          { id: newId('today'), type: 'today', col: 11, span: 38, row: 1, rspan: 12 }
        ]
      });
    });
    this.selectPage(id);
    this.openPageSettings();
  }

  deletePage() {
    if (this.store.pages.length <= 1) return;
    const page = this.store.activePage();
    if (!confirm('Supprimer la page « ' + page.title + ' » ?')) return;
    page.items.forEach((it) => this.host.unmount(it.id, true));
    this.store.update((s) => { s.pages = s.pages.filter((p) => p.id !== page.id); });
    closeModal();
    this.render();
  }

  openPageSettings() {
    const page = this.store.activePage();
    openModal('pageSettingsModal', {
      fill: () => {
        field('cfgGlobalFont').value = this.store.font;
        field('cfgPageTitle').value = page.title || '';
        field('cfgPageCols').value = pageCols(page);
        field('cfgPageRows').value = pageRows(page);
      },
      save: () => {
        const font = field('cfgGlobalFont').value;
        this.store.update((s) => {
          s.font = FONTS.includes(font) ? font : 'system';
          const p = s.pages.find((x) => x.id === page.id);
          p.title = field('cfgPageTitle').value.trim().slice(0, 40) || 'Page';
          p.cols = clamp(Number(field('cfgPageCols').value) || 48, LIMITS.minCols, LIMITS.maxCols);
          p.rows = clamp(Number(field('cfgPageRows').value) || 12, LIMITS.minRows, LIMITS.maxRows);
        });
        this.render();
      }
    });
  }

  resetPage() {
    const page = this.store.activePage();
    if (!confirm('Remettre la disposition par défaut de cette page ?')) return;
    const def = defaultPages().find((d) => d.id === page.id) || defaultPages()[0];
    this.store.update((s) => {
      const p = s.pages.find((x) => x.id === page.id);
      p.cols = def.cols; p.rows = def.rows; p.items = structuredClone(def.items);
    });
    this.render();
  }

  /* ---------------- Catalogue ---------------- */

  openCatalog() {
    openModal('stockModal', { fill: () => this.renderCatalog() });
  }

  renderCatalog() {
    const page = this.store.activePage();
    field('stockPageName').textContent = page.title;
    field('stockList').innerHTML = WIDGET_CATALOG.map((e) => {
      const count = page.items.filter((it) => it.type === e.type).length;
      return '<div class="stock-item"><div class="stock-item-meta"><strong>' + escapeHtml(e.name) + '</strong>'
        + (count ? '<span class="stock-count-badge">×' + count + '</span>' : '') + '</div><div class="stock-item-meta">'
        + (count ? '<button class="stock-btn stock-btn-rem" data-stock-rem-last="' + e.type + '" title="Retirer le dernier exemplaire">−1</button>' : '')
        + '<button class="stock-btn stock-btn-add" data-stock-add="' + e.type + '">+ Ajouter</button></div></div>';
    }).join('');
  }

  addWidget(type) {
    const meta = catalogEntry(type);
    const pageId = this.store.activePage().id;
    this.store.update((s) => {
      const p = s.pages.find((x) => x.id === pageId);
      const { spot, rows } = findSpot(p, meta.span, meta.rspan);
      p.rows = rows;
      p.items.push({ id: newId(type), type, ...spot });
    });
    this.render();
    this.renderCatalog();
  }

  removeLastOfType(type) {
    const page = this.store.activePage();
    const last = [...page.items].reverse().find((it) => it.type === type);
    if (last) this.removeInstance(last.id, false);
    this.renderCatalog();
  }

  removeInstance(instId, ask = true) {
    if (ask && !confirm('Retirer ce widget ?')) return;
    const pageId = this.store.activePage().id;
    this.host.unmount(instId, true);
    this.store.update((s) => {
      const p = s.pages.find((x) => x.id === pageId);
      p.items = p.items.filter((it) => it.id !== instId);
    });
    this.render();
  }

  /* ---------------- Interactions ---------------- */

  toggleEditMode() {
    this.isEditMode = !this.isEditMode;
    this.shell.classList.toggle('edit-mode', this.isEditMode);
    this.editBtn.classList.toggle('active', this.isEditMode);
    this.editBtn.textContent = this.isEditMode ? '✓ Terminer' : '✏️ Modifier';
    if (!this.isEditMode) this.ghost.classList.remove('visible');
  }

  switchTab(tab) {
    const t = TABS.includes(tab) ? tab : 'home';
    this.shell.setAttribute('data-tab', t);
    document.querySelectorAll('.nav-btn').forEach((b) => {
      const on = b.dataset.target === t;
      b.classList.toggle('active', on);
      b.setAttribute('aria-pressed', String(on));
    });
    this.store.updateDevice({ activeTab: t });
    this.applyPortraitFiltering();
  }

  bindToolbar() {
    const on = (id, fn) => byId(id).addEventListener('click', fn);
    on('btnOpenStock', () => this.openCatalog());
    on('btnOpenPageCfg', () => this.openPageSettings());
    on('btnNewPage', () => this.createPage());
    on('btnDeletePage', () => this.deletePage());
    on('btnEditLayout', () => this.toggleEditMode());
    on('btnResetPage', () => this.resetPage());
    on('btnFullscreen', () => {
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      else document.exitFullscreen().catch(() => {});
    });
    this.pagesBar.addEventListener('click', (e) => {
      const b = e.target.closest('[data-select-page]');
      if (b) this.selectPage(b.dataset.selectPage);
    });
    field('stockList').addEventListener('click', (e) => {
      const add = e.target.closest('[data-stock-add]');
      if (add) { this.addWidget(add.dataset.stockAdd); return; }
      const rem = e.target.closest('[data-stock-rem-last]');
      if (rem) this.removeLastOfType(rem.dataset.stockRemLast);
    });
    document.querySelectorAll('.nav-btn').forEach((b) => b.addEventListener('click', () => this.switchTab(b.dataset.target)));
  }

  bindCardActions() {
    this.grid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-card-action]');
      const card = btn?.closest('.card[data-instance-id]');
      if (!card) return;
      const id = card.dataset.instanceId;
      switch (btn.dataset.cardAction) {
        case 'remove': this.removeInstance(id); break;
        case 'style': openCardStyleModal(card, this.store, id); break;
        case 'configure': this.host.configure(id); break;
        case 'refresh': this.host.refreshOne(id, { force: true }); break;
      }
    });
  }

  bindPointerInteractions() {
    let drag = null;   // { card, pending }
    let resize = null; // { card, edge, x, y, start }

    const metrics = () => {
      const page = this.store.activePage();
      const rect = this.grid.getBoundingClientRect();
      const cols = pageCols(page), rows = pageRows(page);
      return { page, rect, cols, rows, colW: Math.max(4, rect.width / cols), rowH: Math.max(8, rect.height / rows) };
    };
    const posOf = (card) => ({
      col: Number(card.dataset.col), span: Number(card.dataset.span),
      row: Number(card.dataset.row), rspan: Number(card.dataset.rspan)
    });
    const showGhost = (cfg, ok) => {
      this.ghost.style.gridColumn = cfg.col + ' / span ' + cfg.span;
      this.ghost.style.gridRow = cfg.row + ' / span ' + cfg.rspan;
      this.ghost.classList.toggle('invalid', !ok);
      this.ghost.classList.add('visible');
    };
    const commit = (instId, pos) => {
      const pageId = this.store.activePage().id;
      this.store.update((s) => {
        const it = s.pages.find((p) => p.id === pageId)?.items.find((x) => x.id === instId);
        if (it) Object.assign(it, pos);
      });
    };

    this.grid.addEventListener('pointerdown', (e) => {
      if (!this.isEditMode) return;
      const rz = e.target.closest('.rz-handle');
      const dh = e.target.closest('.drag-handle');
      const card = (rz || dh)?.closest('.card[data-instance-id]');
      if (!card) return;
      e.preventDefault();
      if (rz) {
        resize = { card, edge: rz.dataset.rz || 'corner', x: e.clientX, y: e.clientY, start: posOf(card) };
        card.classList.add('resizing');
      } else {
        drag = { card, pending: posOf(card) };
        card.classList.add('dragging');
        showGhost(drag.pending, true);
      }
    });

    window.addEventListener('pointermove', (e) => {
      if (!resize && !drag) return;
      const { page, rect, cols, rows, colW, rowH } = metrics();
      if (resize) {
        const { start, edge, card } = resize;
        const dc = Math.round((e.clientX - resize.x) / colW);
        const dr = Math.round((e.clientY - resize.y) / rowH);
        const next = { ...start };
        if (edge === 'right' || edge === 'corner') next.span = clamp(start.span + dc, LIMITS.minSpan, cols + 1 - start.col);
        if (edge === 'left') {
          next.col = clamp(start.col + dc, 1, start.col + start.span - LIMITS.minSpan);
          next.span = start.col + start.span - next.col;
        }
        if (edge === 'bottom' || edge === 'corner') next.rspan = clamp(start.rspan + dr, LIMITS.minRspan, rows + 1 - start.row);
        if (canPlace(page, card.dataset.instanceId, next)) { this.place(card, next); resize.last = next; }
        return;
      }
      const { card } = drag;
      const span = Math.min(cols, Number(card.dataset.span));
      const rspan = Math.min(rows, Number(card.dataset.rspan));
      const hc = Math.floor(clamp(e.clientX - rect.left, 0, rect.width - 1) / colW) + 1;
      const hr = Math.floor(clamp(e.clientY - rect.top, 0, rect.height - 1) / rowH) + 1;
      const cand = {
        col: clamp(hc - Math.floor(span / 2), 1, cols + 1 - span), span,
        row: clamp(hr - Math.floor(rspan / 2), 1, rows + 1 - rspan), rspan
      };
      const ok = canPlace(page, card.dataset.instanceId, cand);
      drag.pending = ok ? cand : null;
      showGhost(cand, ok);
    });

    const end = () => {
      if (resize) {
        resize.card.classList.remove('resizing');
        if (resize.last) commit(resize.card.dataset.instanceId, resize.last);
        resize = null;
      }
      if (drag) {
        drag.card.classList.remove('dragging');
        if (drag.pending) { this.place(drag.card, drag.pending); commit(drag.card.dataset.instanceId, drag.pending); }
        drag = null;
        this.ghost.classList.remove('visible');
      }
    };
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  }

  bindSwipe() {
    let x0 = 0, y0 = 0, ignore = false;
    this.shell.addEventListener('touchstart', (e) => {
      const t = e.target;
      ignore = this.isEditMode || /^(iframe|input|select|textarea)$/i.test(t.tagName || '')
        || Boolean(t.closest('.modal, .mid-banner-body, .pages-bar, .tradingview-widget-container'));
      const touch = e.changedTouches[0];
      if (touch) { x0 = touch.screenX; y0 = touch.screenY; }
    }, { passive: true });

    this.shell.addEventListener('touchend', (e) => {
      if (ignore || window.innerWidth > window.innerHeight) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      const dx = touch.screenX - x0, dy = touch.screenY - y0;
      if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        const idx = TABS.indexOf(this.shell.getAttribute('data-tab') || 'home');
        const next = clamp(idx + (dx < 0 ? 1 : -1), 0, TABS.length - 1);
        if (next !== idx) this.switchTab(TABS[next]);
      }
    }, { passive: true });
  }
}
