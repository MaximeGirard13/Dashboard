const TABS = ['home', 'meteo', 'prev', 'domo', 'fin'];
const STABLE_LAYOUT_KEY = 'mi10_boards_state';

function pick(arr, idx) {
  return arr ? Reflect.get(arr, idx) : undefined;
}

function rectsOverlap(a, b) {
  const aRight = a.col + a.span - 1;
  const bRight = b.col + b.span - 1;
  const aBottom = a.row + a.rspan - 1;
  const bBottom = b.row + b.rspan - 1;
  return !(aRight < b.col || bRight < a.col || aBottom < b.row || bBottom < a.row);
}

export class LayoutManager {
  constructor(opts) {
    this.shell = document.getElementById(opts.shellId);
    this.grid = document.getElementById(opts.gridId);
    this.ghost = document.getElementById(opts.ghostId);
    this.pagesBar = document.getElementById(opts.pagesBarId);
    this.editBtn = document.getElementById(opts.editBtnId);
    this.storageKey = STABLE_LAYOUT_KEY;
    this.isEditMode = false;
    this.state = {
      activePageId: 'page_1',
      pages: this.createDefaultPages()
    };
  }

  createDefaultPages() {
    return [
      {
        id: 'page_1',
        title: 'Accueil',
        cols: 48,
        rows: 12,
        widgets: {
          clock:      { col: 1,  span: 6,  row: 1, rspan: 4 },
          trash:      { col: 1,  span: 6,  row: 5, rspan: 3 },
          today:      { col: 7,  span: 16, row: 1, rspan: 4 },
          forecast:   { col: 23, span: 16, row: 1, rspan: 4 },
          airquality: { col: 39, span: 10, row: 1, rspan: 4 },
          banner:     { col: 7,  span: 42, row: 5, rspan: 3 },
          shutter:    { col: 1,  span: 9,  row: 8, rspan: 5 },
          stock:      { col: 10, span: 12, row: 8, rspan: 5 },
          bitcoin:    { col: 22, span: 12, row: 8, rspan: 5 },
          birthdays:  { col: 34, span: 15, row: 8, rspan: 5 }
        }
      },
      {
        id: 'page_2',
        title: 'Météo & Air',
        cols: 48,
        rows: 12,
        widgets: {
          today:      { col: 1,  span: 18, row: 1, rspan: 6 },
          forecast:   { col: 19, span: 20, row: 1, rspan: 6 },
          airquality: { col: 39, span: 10, row: 1, rspan: 6 },
          banner:     { col: 1,  span: 48, row: 7, rspan: 6 }
        }
      }
    ];
  }

  migrateLegacyBoardState() {
    if (localStorage.getItem(this.storageKey)) return;
    const legacyKeys = [
      'mi10_multi_boards_v6',
      'mi10_multi_boards_v5',
      'mi10_multi_boards_v4',
      'mi10_multi_boards_v3',
      'mi10_multi_boards_v2',
      'mi10_multi_boards_v1'
    ];
    for (let i = 0; i < legacyKeys.length; i++) {
      const raw = localStorage.getItem(pick(legacyKeys, i));
      if (raw) {
        try {
          const parsed = JSON.parse(raw);
          if (parsed && Array.isArray(parsed.pages)) {
            parsed.pages.forEach((p) => {
              if (p.widgets && p.widgets.airliquide && !p.widgets.stock) {
                p.widgets.stock = p.widgets.airliquide;
                delete p.widgets.airliquide;
              }
            });
            localStorage.setItem(this.storageKey, JSON.stringify(parsed));
            break;
          }
        } catch (e) {}
      }
    }
  }

  init() {
    this.loadState();
    this.renderActivePage();
    this.bindPointerInteractions();
    this.bindSwipe();
    const savedTab = localStorage.getItem('mi10_active_tab') || 'home';
    this.switchTab(TABS.indexOf(savedTab) !== -1 ? savedTab : 'home');
    window.addEventListener('resize', () => this.applyPortraitFiltering());
  }

  loadState() {
    this.migrateLegacyBoardState();
    try {
      const parsed = JSON.parse(localStorage.getItem(this.storageKey) || 'null');
      if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
        this.state = parsed;
        if (!this.state.pages.some((p) => p.id === this.state.activePageId)) {
          this.state.activePageId = pick(this.state.pages, 0).id;
        }
      }
    } catch (e) {}
  }

  saveState() {
    localStorage.setItem(this.storageKey, JSON.stringify(this.state));
  }

  getActivePage() {
    return this.state.pages.find((p) => p.id === this.state.activePageId) || pick(this.state.pages, 0);
  }

  canPlaceWidget(page, targetWidgetId, cand) {
    if (!page || !page.widgets) return true;
    const keys = Object.keys(page.widgets);
    for (let i = 0; i < keys.length; i++) {
      const k = pick(keys, i);
      if (!k || k === targetWidgetId) continue;
      const other = Reflect.get(page.widgets, k);
      if (other && rectsOverlap(cand, other)) return false;
    }
    return true;
  }

  findOrExpandSpotForWidget(page, desiredSpan, desiredRspan) {
    const cols = Math.max(24, Math.min(96, Number(page.cols) || 48));
    let rows = Math.max(6, Math.min(36, Number(page.rows) || 12));
    const span = Math.max(4, Math.min(cols, desiredSpan || 12));
    const rspan = Math.max(2, Math.min(rows, desiredRspan || 4));

    for (let r = 1; r <= rows + 1 - rspan; r++) {
      for (let c = 1; c <= cols + 1 - span; c += 2) {
        const cand = { col: c, span: span, row: r, rspan: rspan };
        if (this.canPlaceWidget(page, null, cand)) return cand;
      }
    }

    const oldRows = rows;
    rows = Math.min(36, rows + rspan);
    page.rows = rows;
    return { col: 1, span: span, row: Math.max(1, Math.min(rows + 1 - rspan, oldRows + 1)), rspan: rspan };
  }

  applyPlacementToCard(card, cfg, pageCols, pageRows) {
    if (!card || !cfg) return;
    const cols = Math.max(24, Math.min(96, Number(pageCols) || 48));
    const rows = Math.max(6, Math.min(36, Number(pageRows) || 12));
    const col = Math.max(1, Math.min(cols, Number(cfg.col) || 1));
    const span = Math.max(4, Math.min(cols + 1 - col, Number(cfg.span) || 12));
    const row = Math.max(1, Math.min(rows, Number(cfg.row) || 1));
    const rspan = Math.max(2, Math.min(rows + 1 - row, Number(cfg.rspan) || 3));

    cfg.col = col; cfg.span = span; cfg.row = row; cfg.rspan = rspan;
    card.dataset.col = String(col); card.dataset.span = String(span);
    card.dataset.row = String(row); card.dataset.rspan = String(rspan);
    card.style.gridColumn = col + ' / span ' + span;
    card.style.gridRow = row + ' / span ' + rspan;
  }

  applyPortraitFiltering() {
    const isLandscapeGrid = window.innerWidth >= 560 && window.innerWidth > window.innerHeight;
    const curTab = this.shell.getAttribute('data-tab') || 'home';
    const page = this.getActivePage();

    document.querySelectorAll('.card[data-widget-id]').forEach((card) => {
      const wId = card.dataset.widgetId;
      const onPage = Boolean(page && page.widgets && Reflect.get(page.widgets, wId));
      if (!onPage) {
        card.classList.remove('page-visible');
        return;
      }
      if (isLandscapeGrid || curTab === 'home') {
        card.classList.add('page-visible');
      } else {
        const matchesTab = card.dataset.groupM === curTab
          || card.dataset.groupD === curTab
          || card.dataset.groupF === curTab;
        card.classList.toggle('page-visible', matchesTab);
      }
    });
    this.grid.style.overflowY = isLandscapeGrid ? '' : 'auto';
  }

  renderPagesBar() {
    if (!this.pagesBar) return;
    this.pagesBar.innerHTML = this.state.pages.map((p) => {
      const cls = p.id === this.state.activePageId ? 'page-chip active' : 'page-chip';
      return '<button class="' + cls + '" data-select-page="' + p.id + '">' + p.title + '</button>';
    }).join('');
    this.pagesBar.querySelectorAll('[data-select-page]').forEach((btn) => {
      btn.addEventListener('click', () => this.selectPage(btn.dataset.selectPage));
    });
  }

  renderActivePage() {
    const page = this.getActivePage();
    if (!page) return;
    const cols = Math.max(24, Math.min(96, Number(page.cols) || 48));
    const rows = Math.max(6, Math.min(36, Number(page.rows) || 12));
    this.grid.style.setProperty('--page-cols', String(cols));
    this.grid.style.setProperty('--page-rows', String(rows));

    document.querySelectorAll('.card[data-widget-id]').forEach((card) => {
      const wId = card.dataset.widgetId;
      const cfg = page.widgets ? Reflect.get(page.widgets, wId) : null;
      if (cfg) this.applyPlacementToCard(card, cfg, cols, rows);
    });

    this.applyPortraitFiltering();
    this.renderPagesBar();
    this.saveState();
  }

  selectPage(pageId) { this.state.activePageId = pageId; this.renderActivePage(); }

  createNewPage() {
    const idx = this.state.pages.length + 1;
    const newId = 'page_' + Date.now();
    this.state.pages.push({
      id: newId, title: 'Page ' + idx, cols: 48, rows: 12,
      widgets: { clock: { col: 1, span: 10, row: 1, rspan: 6 }, today: { col: 11, span: 38, row: 1, rspan: 12 } }
    });
    this.state.activePageId = newId;
    this.renderActivePage();
    this.openPageSettingsModal();
  }

  deleteCurrentPage() {
    if (this.state.pages.length <= 1) return;
    this.state.pages = this.state.pages.filter((p) => p.id !== this.state.activePageId);
    this.state.activePageId = pick(this.state.pages, 0).id;
    this.closePageSettingsModal();
    this.renderActivePage();
  }

  openPageSettingsModal() {
    const page = this.getActivePage();
    if (!page) return;
    document.getElementById('cfgPageTitle').value = page.title || '';
    document.getElementById('cfgPageCols').value = Number(page.cols) || 48;
    document.getElementById('cfgPageRows').value = Number(page.rows) || 12;
    document.getElementById('pageSettingsModal').style.display = 'flex';
  }

  closePageSettingsModal() { document.getElementById('pageSettingsModal').style.display = 'none'; }

  savePageSettings() {
    const page = this.getActivePage();
    if (!page) return;
    page.title = document.getElementById('cfgPageTitle').value.trim() || 'Page';
    page.cols = Math.max(24, Math.min(96, Number(document.getElementById('cfgPageCols').value) || 48));
    page.rows = Math.max(6, Math.min(36, Number(document.getElementById('cfgPageRows').value) || 12));
    this.closePageSettingsModal();
    this.renderActivePage();
  }

  openStockModal() {
    const page = this.getActivePage();
    if (!page) return;
    document.getElementById('stockPageName').textContent = page.title;
    const cards = Array.from(document.querySelectorAll('.card[data-widget-id]'));
    document.getElementById('stockList').innerHTML = cards.map((card) => {
      const wId = card.dataset.widgetId;
      const wName = card.dataset.widgetName || wId;
      const active = Boolean(page.widgets && Reflect.get(page.widgets, wId));
      return '<div class="stock-item"><strong>' + wName + '</strong>'
        + '<button class="stock-toggle ' + (active ? 'on' : '') + '" data-stock-toggle="' + wId + '">'
        + (active ? '✓ Sur la page' : '+ Ajouter') + '</button></div>';
    }).join('');
    document.getElementById('stockModal').style.display = 'flex';
  }

  closeStockModal() { document.getElementById('stockModal').style.display = 'none'; }

  toggleWidgetInActivePage(wId) {
    const page = this.getActivePage();
    if (!page) return;
    if (!page.widgets) page.widgets = {};
    if (Reflect.get(page.widgets, wId)) {
      Reflect.deleteProperty(page.widgets, wId);
    } else {
      const span = wId === 'banner' ? 48 : (wId === 'forecast' ? 18 : 12);
      const rspan = wId === 'banner' ? 3 : 4;
      Reflect.set(page.widgets, wId, this.findOrExpandSpotForWidget(page, span, rspan));
    }
    this.renderActivePage();
    this.openStockModal();
  }

  removeWidgetFromPage(wId) {
    const page = this.getActivePage();
    if (!page || !page.widgets) return;
    Reflect.deleteProperty(page.widgets, wId);
    this.renderActivePage();
  }

  resetCurrentPageLayout() {
    const page = this.getActivePage();
    if (!page) return;
    const defaults = this.createDefaultPages();
    const matched = defaults.find((d) => d.id === page.id) || pick(defaults, 0);
    page.cols = matched.cols; page.rows = matched.rows;
    page.widgets = JSON.parse(JSON.stringify(matched.widgets));
    this.renderActivePage();
  }

  toggleEditMode() {
    this.isEditMode = !this.isEditMode;
    this.shell.classList.toggle('edit-mode', this.isEditMode);
    if (this.editBtn) {
      this.editBtn.classList.toggle('active', this.isEditMode);
      this.editBtn.textContent = this.isEditMode ? '✓ Terminer' : '✏️ Modifier';
    }
    if (!this.isEditMode && this.ghost) this.ghost.classList.remove('visible');
  }

  switchTab(tabName) {
    this.shell.setAttribute('data-tab', tabName);
    document.querySelectorAll('.nav-btn').forEach((btn) => btn.classList.toggle('active', btn.dataset.target === tabName));
    localStorage.setItem('mi10_active_tab', tabName);
    this.applyPortraitFiltering();
  }

  bindPointerInteractions() {
    let activeDragCard = null, pendingDragCfg = null, activeResizeCard = null, resizeEdge = 'corner';
    let resizeStartX = 0, resizeStartY = 0, startCol = 1, startSpan = 12, startRow = 1, startRspan = 3;

    const showGhost = (cfg, isValid) => {
      if (!this.ghost || !cfg) return;
      this.ghost.style.gridColumn = cfg.col + ' / span ' + cfg.span;
      this.ghost.style.gridRow = cfg.row + ' / span ' + cfg.rspan;
      this.ghost.style.borderColor = isValid ? 'var(--accent)' : 'var(--red)';
      this.ghost.style.background = isValid ? 'rgba(56, 189, 248, 0.16)' : 'rgba(248, 113, 113, 0.14)';
      this.ghost.classList.add('visible');
    };

    this.grid.addEventListener('pointerdown', (e) => {
      if (!this.isEditMode) return;
      const rzHandle = e.target.closest('.rz-handle');
      if (rzHandle) {
        const card = rzHandle.closest('.card[data-widget-id]');
        if (!card) return;
        e.preventDefault(); e.stopPropagation();
        activeResizeCard = card; resizeEdge = rzHandle.dataset.rz || 'corner';
        resizeStartX = e.clientX; resizeStartY = e.clientY;
        startCol = Number(card.dataset.col) || 1; startSpan = Number(card.dataset.span) || 12;
        startRow = Number(card.dataset.row) || 1; startRspan = Number(card.dataset.rspan) || 3;
        card.classList.add('resizing');
        return;
      }
      const dragHandle = e.target.closest('.drag-handle');
      if (dragHandle) {
        const card = dragHandle.closest('.card[data-widget-id]');
        if (!card) return;
        e.preventDefault(); e.stopPropagation();
        activeDragCard = card;
        pendingDragCfg = {
          col: Number(card.dataset.col) || 1, span: Number(card.dataset.span) || 12,
          row: Number(card.dataset.row) || 1, rspan: Number(card.dataset.rspan) || 3
        };
        card.classList.add('dragging');
        showGhost(pendingDragCfg, true);
      }
    });

    window.addEventListener('pointermove', (e) => {
      const page = this.getActivePage();
      const pageCols = Math.max(24, Math.min(96, Number(page && page.cols) || 48));
      const pageRows = Math.max(6, Math.min(36, Number(page && page.rows) || 12));
      const rect = this.grid.getBoundingClientRect();
      const colWidth = Math.max(4, rect.width / pageCols);
      const rowHeight = Math.max(8, rect.height / pageRows);

      if (activeResizeCard) {
        const wId = activeResizeCard.dataset.widgetId;
        const deltaCols = Math.round((e.clientX - resizeStartX) / colWidth);
        const deltaRows = Math.round((e.clientY - resizeStartY) / rowHeight);
        let nextCol = startCol, nextSpan = startSpan, nextRspan = startRspan;
        if (resizeEdge === 'right' || resizeEdge === 'corner') nextSpan = Math.max(4, Math.min(pageCols + 1 - startCol, startSpan + deltaCols));
        if (resizeEdge === 'left') {
          const proposedCol = Math.max(1, Math.min(startCol + startSpan - 4, startCol + deltaCols));
          nextSpan = (startCol + startSpan) - proposedCol; nextCol = proposedCol;
        }
        if (resizeEdge === 'bottom' || resizeEdge === 'corner') nextRspan = Math.max(2, Math.min(pageRows + 1 - startRow, startRspan + deltaRows));
        const candidate = { col: nextCol, span: nextSpan, row: startRow, rspan: nextRspan };
        if (this.canPlaceWidget(page, wId, candidate)) {
          this.applyPlacementToCard(activeResizeCard, candidate, pageCols, pageRows);
          if (page && page.widgets) Reflect.set(page.widgets, wId, candidate);
        }
        return;
      }

      if (activeDragCard) {
        const wId = activeDragCard.dataset.widgetId;
        const relX = Math.max(0, Math.min(rect.width - 1, e.clientX - rect.left));
        const relY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
        const hoverCol = Math.floor(relX / colWidth) + 1;
        const hoverRow = Math.floor(relY / rowHeight) + 1;
        const span = Math.min(pageCols, Number(activeDragCard.dataset.span) || 12);
        const rspan = Math.min(pageRows, Number(activeDragCard.dataset.rspan) || 3);
        const centeredCol = Math.max(1, Math.min(pageCols + 1 - span, hoverCol - Math.floor(span / 2)));
        const centeredRow = Math.max(1, Math.min(pageRows + 1 - rspan, hoverRow - Math.floor(rspan / 2)));
        const candidate = { col: centeredCol, span, row: centeredRow, rspan };
        const ok = this.canPlaceWidget(page, wId, candidate);
        pendingDragCfg = ok ? candidate : null;
        showGhost(candidate, ok);
      }
    });

    window.addEventListener('pointerup', () => {
      if (activeResizeCard) { activeResizeCard.classList.remove('resizing'); activeResizeCard = null; this.saveState(); }
      if (activeDragCard) {
        const page = this.getActivePage();
        const pageCols = Math.max(24, Math.min(96, Number(page && page.cols) || 48));
        const pageRows = Math.max(6, Math.min(36, Number(page && page.rows) || 12));
        activeDragCard.classList.remove('dragging');
        if (pendingDragCfg && page && page.widgets) {
          this.applyPlacementToCard(activeDragCard, pendingDragCfg, pageCols, pageRows);
          Reflect.set(page.widgets, activeDragCard.dataset.widgetId, pendingDragCfg);
          this.saveState();
        }
        activeDragCard = null; pendingDragCfg = null;
        if (this.ghost) this.ghost.classList.remove('visible');
      }
    });
  }

  bindSwipe() {
    let startX = 0, startY = 0, ignoreSwipe = false;
    this.shell.addEventListener('touchstart', (e) => {
      const tag = e.target.tagName ? e.target.tagName.toLowerCase() : '';
      ignoreSwipe = Boolean(
        this.isEditMode || tag === 'iframe' || tag === 'input' || tag === 'select' || tag === 'textarea'
        || e.target.closest('.modal') || e.target.closest('.mid-banner-body')
        || e.target.closest('.pages-bar') || e.target.closest('.tradingview-widget-container')
      );
      const t = pick(e.changedTouches, 0);
      if (t) { startX = t.screenX; startY = t.screenY; }
    }, { passive: true });

    this.shell.addEventListener('touchend', (e) => {
      if (ignoreSwipe || window.innerWidth > window.innerHeight) return;
      const t = pick(e.changedTouches, 0);
      if (!t) return;
      const dx = t.screenX - startX; const dy = t.screenY - startY;
      if (Math.abs(dx) > 65 && Math.abs(dx) > Math.abs(dy) * 1.6) {
        const cur = this.shell.getAttribute('data-tab') || 'home';
        const idx = TABS.indexOf(cur);
        const nextIdx = dx < 0 ? Math.min(TABS.length - 1, idx + 1) : Math.max(0, idx - 1);
        if (nextIdx !== idx) this.switchTab(pick(TABS, nextIdx));
      }
    }, { passive: true });
  }
}
