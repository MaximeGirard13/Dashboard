/*
 * Gestion de la grille : pages, placement, glisser-déposer, redimensionnement,
 * onglets du mode portrait et catalogue de widgets.
 * Toutes les données passent par le Store ; le contenu des cartes est délégué
 * au WidgetHost.
 */
import { TABS, WIDGET_CATALOG, catalogEntry, defaultPages } from './catalog.js';
import { LIMITS, STACK, canPlace, clamp, clampItem, findSpot, pageCols, pageRows, resizeItem, stackHeight, stackSpan } from './grid.js';
import { byId, escapeHtml } from '../lib/dom.js';
import { openModal, closeModal, field } from '../ui/modal.js';
import { openCardStyleModal } from '../ui/card-style.js';

const FONTS = ['system', 'inter', 'space', 'mono', 'serif'];
/** Même condition que la grille « paysage » de app.css ; sinon les cartes sont empilées. */
const landscapeQuery = window.matchMedia('(orientation: landscape) and (min-width: 560px)');
const DRAG_THRESHOLD = 6;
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
    this.frame = byId('selectFrame');
    this.sizeBar = byId('sizeBar');
    this.isEditMode = false;
    this.selectedId = null;
    this.undoStack = [];
  }

  init() {
    this.applyFont(this.store.font);
    this.render();
    this.bindToolbar();
    this.bindCardActions();
    this.bindPointerInteractions();
    this.bindSizeBar();
    this.bindSwipe();
    this.switchTab(this.store.device.activeTab);
    window.addEventListener('resize', () => { this.placeAll(); this.applyPortraitFiltering(); });
    // Le cadre suit la carte quand la grille change de taille (barre d'édition, rotation…).
    new ResizeObserver(() => this.updateSelection()).observe(this.grid);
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
      this.grid.appendChild(card);
    }
    this.undoStack = []; // la page a changé autrement que par une taille ou un déplacement
    this.placeAll();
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
    return card;
  }

  cardOf(instId) {
    return [...this.grid.querySelectorAll('.card[data-instance-id]')].find((c) => c.dataset.instanceId === instId) || null;
  }

  get isPhone() { return Math.min(window.innerWidth, window.innerHeight) < 600; }

  /** Pose une carte dans la grille (paysage) et dans la pile (portrait) ; le CSS choisit. */
  place(inst, order) {
    const card = this.cardOf(inst.id);
    if (!card) return;
    const page = this.store.activePage();
    const pos = clampItem(inst, pageCols(page), pageRows(page));
    card.style.setProperty('--g-col', pos.col + ' / span ' + pos.span);
    card.style.setProperty('--g-row', pos.row + ' / span ' + pos.rspan);
    card.style.setProperty('--m-span', String(stackSpan(inst.mw, this.isPhone)));
    card.classList.toggle('has-height', Boolean(inst.mh));
    if (inst.mh) card.style.setProperty('--m-height', inst.mh + 'px');
    if (order !== undefined) card.style.setProperty('--m-order', String(order));
  }

  placeAll() {
    this.store.activePage().items.forEach((inst, i) => this.place(inst, i));
    this.updateSelection();
  }

  renderPagesBar() {
    const active = this.store.activePage().id;
    this.pagesBar.innerHTML = this.store.pages.map((p) =>
      '<button class="page-chip' + (p.id === active ? ' active' : '') + '" data-select-page="' + escapeHtml(p.id) + '">'
      + escapeHtml(p.title) + '</button>').join('');
  }

  applyPortraitFiltering() {
    const landscape = landscapeQuery.matches;
    const tab = this.shell.getAttribute('data-tab') || 'home';
    this.grid.querySelectorAll('.card[data-instance-id]').forEach((card) => {
      card.classList.toggle('page-visible', landscape || tab === 'home' || card.dataset.tabCategory === tab);
    });
    this.updateSelection();
  }

  /* ---------------- Pages ---------------- */

  selectPage(pageId) {
    this.store.updateDevice({ activePageId: pageId });
    this.render();
  }

  /** Affiche la page et l'onglet où se trouve un élément. */
  reveal(instId) {
    const page = this.store.pages.find((p) => p.items.some((it) => it.id === instId));
    if (!page) return;
    if (page.id !== this.store.activePage().id) this.selectPage(page.id);
    if (!this.cardOf(instId).classList.contains('page-visible')) this.switchTab('home');
    this.cardOf(instId).scrollIntoView({ block: 'nearest' });
  }

  createPage() {
    const id = 'page_' + Date.now().toString(36);
    this.store.update((s) => {
      s.pages.push({
        id, title: 'Page ' + (s.pages.length + 1), cols: 48, rows: 24,
        items: [
          { id: newId('clock'), type: 'clock', col: 1, span: 10, row: 1, rspan: 12 },
          { id: newId('today'), type: 'today', col: 11, span: 38, row: 1, rspan: 24 }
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
          p.rows = clamp(Number(field('cfgPageRows').value) || 24, LIMITS.minRows, LIMITS.maxRows);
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
    this.undoStack = [];
    this.select(null);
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

  /* ---------------- Sélection et taille ---------------- */

  select(instId) {
    this.selectedId = instId;
    this.updateSelection();
  }

  /** Aligne le cadre et la barre de taille sur l'élément sélectionné. */
  updateSelection() {
    const inst = this.isEditMode ? this.store.activePage().items.find((it) => it.id === this.selectedId) : null;
    const card = inst ? this.cardOf(inst.id) : null;
    const shown = Boolean(card?.classList.contains('page-visible'));
    this.frame.hidden = !shown;
    this.sizeBar.classList.toggle('empty', !shown);
    byId('sizeName').textContent = shown ? catalogEntry(inst.type).name : 'Touche un élément pour changer sa taille';
    this.sizeBar.querySelector('[data-size="undo"]').disabled = !this.undoStack.length;
    if (!shown) return;
    const left = card.offsetLeft, top = card.offsetTop, width = card.offsetWidth, height = card.offsetHeight;
    Object.assign(this.frame.style, { left: left + 'px', top: top + 'px', width: width + 'px', height: height + 'px' });
    const near = 16;
    this.frame.classList.toggle('at-left', left < near);
    this.frame.classList.toggle('at-right', left + width > this.grid.clientWidth - near);
    this.frame.classList.toggle('at-bottom', top + height > this.grid.scrollHeight - near);
  }

  /** Enregistre de nouvelles positions ({ id, … }) en gardant de quoi annuler. */
  commitItems(changes) {
    const page = this.store.activePage();
    const byInst = new Map(changes.map((c) => [c.id, c]));
    this.saveItems(page.items.map((it) => (byInst.has(it.id) ? { ...it, ...byInst.get(it.id) } : it)));
  }

  saveItems(items) {
    const page = this.store.activePage();
    if (JSON.stringify(items) === JSON.stringify(page.items)) { this.placeAll(); return; }
    this.undoStack.push(page.items);
    this.store.update(() => { page.items = items; });
    this.placeAll();
  }

  undo() {
    const items = this.undoStack.pop();
    if (!items) return;
    const page = this.store.activePage();
    this.store.update(() => { page.items = items; });
    this.placeAll();
  }

  /** Boutons − / + : un cran à la fois. */
  nudge(axis, delta) {
    const page = this.store.activePage();
    const inst = page.items.find((it) => it.id === this.selectedId);
    const card = inst && this.cardOf(inst.id);
    if (!card) return;
    if (!landscapeQuery.matches) {
      if (axis === 'h') this.commitItems([{ id: inst.id, mh: stackHeight(card.offsetHeight + delta * 2 * STACK.step) }]);
      else {
        const span = stackSpan(inst.mw, this.isPhone);
        this.commitItems([{ id: inst.id, mw: stackSpan(span + delta * (this.isPhone ? 2 : 1), this.isPhone) }]);
      }
      return;
    }
    const cols = pageCols(page), rows = pageRows(page);
    const start = { ...inst, ...clampItem(inst, cols, rows) };
    const [pos, size, first, second] = axis === 'w' ? ['col', 'span', 'right', 'left'] : ['row', 'rspan', 'bottom', 'top'];
    let res = resizeItem(page.items, start, { ...start, [size]: start[size] + delta }, { [first]: true }, cols, rows);
    if (delta > 0 && res.item[size] === start[size]) { // plus de place de ce côté : on s'étend de l'autre
      res = resizeItem(page.items, start, { ...start, [pos]: start[pos] - 1, [size]: start[size] + 1 }, { [second]: true }, cols, rows);
    }
    this.commitItems([res.item, ...res.neighbours]);
  }

  /** Portrait : échange l'élément avec son voisin affiché. */
  moveInStack(delta) {
    const items = [...this.store.activePage().items];
    const from = items.findIndex((it) => it.id === this.selectedId);
    if (from < 0) return;
    let to = from + delta;
    while (items[to] && !this.cardOf(items[to].id)?.classList.contains('page-visible')) to += delta;
    if (!items[to]) return;
    [items[from], items[to]] = [items[to], items[from]];
    this.saveItems(items);
    this.cardOf(this.selectedId)?.scrollIntoView({ block: 'nearest' });
  }

  bindSizeBar() {
    const actions = {
      'w-': () => this.nudge('w', -1), 'w+': () => this.nudge('w', 1),
      'h-': () => this.nudge('h', -1), 'h+': () => this.nudge('h', 1),
      up: () => this.moveInStack(-1), down: () => this.moveInStack(1),
      undo: () => this.undo()
    };
    this.sizeBar.addEventListener('click', (e) => actions[e.target.closest('[data-size]')?.dataset.size]?.());
  }

  bindPointerInteractions() {
    let gesture = null; // { pointerId, x, y, start, move(dx, dy) -> changements à enregistrer }

    const startResize = (inst, edges) => {
      const card = this.cardOf(inst.id);
      if (!landscapeQuery.matches) {
        const width = card.offsetWidth, height = card.offsetHeight, unit = this.grid.clientWidth / STACK.cols;
        return (dx, dy) => {
          const next = { ...inst };
          if (edges.right) next.mw = stackSpan((width + dx) / unit, this.isPhone);
          if (edges.bottom && dy) next.mh = stackHeight(height + dy);
          this.place(next);
          return [next];
        };
      }
      const page = this.store.activePage();
      const cols = pageCols(page), rows = pageRows(page);
      const colW = this.grid.clientWidth / cols, rowH = this.grid.clientHeight / rows;
      const start = { ...inst, ...clampItem(inst, cols, rows) };
      let touched = [];
      return (dx, dy) => {
        const dc = Math.round(dx / colW), dr = Math.round(dy / rowH);
        const want = { ...start };
        if (edges.right) want.span += dc;
        if (edges.left) { want.col += dc; want.span -= dc; }
        if (edges.bottom) want.rspan += dr;
        const { item, neighbours, blocked } = resizeItem(page.items, start, want, edges, cols, rows);
        touched.forEach((it) => this.place(it)); // les voisins reprennent leur taille si on revient en arrière
        [item, ...neighbours].forEach((it) => this.place(it));
        touched = page.items.filter((it) => neighbours.some((n) => n.id === it.id));
        this.frame.classList.toggle('blocked', blocked);
        return [item, ...neighbours];
      };
    };

    const startDrag = (inst) => {
      const page = this.store.activePage();
      const cols = pageCols(page), rows = pageRows(page);
      const colW = this.grid.clientWidth / cols, rowH = this.grid.clientHeight / rows;
      const start = clampItem(inst, cols, rows);
      const card = this.cardOf(inst.id);
      return (dx, dy) => {
        if (!card.classList.contains('dragging')) {
          if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return [];
          card.classList.add('dragging');
        }
        const cand = {
          ...start,
          col: clamp(start.col + Math.round(dx / colW), 1, cols + 1 - start.span),
          row: clamp(start.row + Math.round(dy / rowH), 1, rows + 1 - start.rspan)
        };
        const ok = canPlace(page, inst.id, cand);
        this.ghost.style.setProperty('--g-col', cand.col + ' / span ' + cand.span);
        this.ghost.style.setProperty('--g-row', cand.row + ' / span ' + cand.rspan);
        this.ghost.classList.toggle('invalid', !ok);
        this.ghost.classList.add('visible');
        return ok ? [{ id: inst.id, ...cand }] : [];
      };
    };

    this.grid.addEventListener('pointerdown', (e) => {
      if (!this.isEditMode || gesture) return;
      const handle = e.target.closest('.rz-handle');
      const card = e.target.closest('.card[data-instance-id]');
      if (!handle && (!card || e.target.closest('button') || !landscapeQuery.matches)) return;
      const id = handle ? this.selectedId : card.dataset.instanceId;
      const inst = this.store.activePage().items.find((it) => it.id === id);
      if (!inst) return;
      e.preventDefault();
      if (!handle) this.select(id);
      const edges = Object.fromEntries((handle?.dataset.rz || '').split(' ').map((k) => [k, true]));
      const move = handle ? startResize(inst, edges) : startDrag(inst);
      gesture = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, move, changes: [] };
    });

    // Portrait : le doigt posé sur une carte fait défiler la liste, un simple appui la sélectionne.
    this.grid.addEventListener('click', (e) => {
      const card = e.target.closest('.card[data-instance-id]');
      if (this.isEditMode && card && !e.target.closest('button')) this.select(card.dataset.instanceId);
    });

    window.addEventListener('pointermove', (e) => {
      if (gesture?.pointerId !== e.pointerId) return;
      gesture.changes = gesture.move(e.clientX - gesture.x, e.clientY - gesture.y);
      this.updateSelection();
    });

    const end = (e) => {
      if (gesture?.pointerId !== e.pointerId) return;
      const changes = e.type === 'pointerup' ? gesture.changes : [];
      gesture = null;
      this.grid.querySelector('.card.dragging')?.classList.remove('dragging');
      this.ghost.classList.remove('visible');
      this.frame.classList.remove('blocked');
      this.commitItems(changes);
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
