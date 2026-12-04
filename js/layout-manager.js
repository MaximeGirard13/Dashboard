const TABS = ['home', 'meteo', 'prev', 'domo', 'fin'];
const STABLE_LAYOUT_KEY = 'mi10_boards_state';
const GLOBAL_FONT_KEY = 'mi10_global_font';

export const WIDGET_CATALOG = [
  { type: 'clock',        name: 'Horloge Numérique',       tab: 'home',  span: 6,  rspan: 4, extraClass: 'card-clock' },
  { type: 'analog_clock', name: 'Horloge Mécanique',       tab: 'home',  span: 8,  rspan: 4, extraClass: 'card-analog-clock' },
  { type: 'trash',        name: 'Poubelles (2 bacs)',      tab: 'home',  span: 6,  rspan: 3, extraClass: 'card-trash-widget' },
  { type: 'today',        name: 'Météo & Pluie 1h',        tab: 'meteo', span: 16, rspan: 4, extraClass: 'card-today sky-weather-card' },
  { type: 'forecast',     name: 'Prévisions 4j',           tab: 'meteo', span: 16, rspan: 4, extraClass: 'card-forecast-wide' },
  { type: 'airquality',   name: 'Qualité de l\'Air',       tab: 'meteo', span: 10, rspan: 4, extraClass: 'card-air-widget' },
  { type: 'banner',       name: 'Bandeau Horaire & Vent',  tab: 'meteo', span: 42, rspan: 3, extraClass: 'card-mid-banner' },
  { type: 'shutter',      name: 'Volet Shelly',            tab: 'domo',  span: 9,  rspan: 5, extraClass: 'card-shutter' },
  { type: 'stock',        name: 'Action Boursière',        tab: 'fin',   span: 12, rspan: 5, extraClass: 'card-ai' },
  { type: 'bitcoin',      name: 'Bitcoin',                 tab: 'fin',   span: 12, rspan: 5, extraClass: 'card-btc' },
  { type: 'birthdays',    name: 'Anniversaires',           tab: 'prev',  span: 15, rspan: 5, extraClass: 'card-bday' },
  { type: 'appointments', name: 'Rendez-vous',             tab: 'prev',  span: 12, rspan: 5, extraClass: 'card-rdv' }
];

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
    this.catalog = opts.catalog || WIDGET_CATALOG;
    this.onBuildWidgetBody = opts.onBuildWidgetBody || function() {};
    this.onAfterPageRender = opts.onAfterPageRender || function() {};
    this.onInstanceRemoved = opts.onInstanceRemoved || function() {};
    this.storageKey = STABLE_LAYOUT_KEY;
    this.isEditMode = false;
    this.state = {
      schemaVersion: 2,
      activePageId: 'page_1',
      pages: this.createDefaultPages()
    };
  }

  getCatalogEntry(type) {
    return this.catalog.find((c) => c.type === type) || pick(this.catalog, 0);
  }

  getGlobalFont() {
    return localStorage.getItem(GLOBAL_FONT_KEY) || 'system';
  }

  applyGlobalFont(fontKey) {
    const valid = ['system', 'inter', 'space', 'mono', 'serif'];
    const chosen = valid.indexOf(fontKey) !== -1 ? fontKey : 'system';
    document.documentElement.setAttribute('data-font', chosen);
    localStorage.setItem(GLOBAL_FONT_KEY, chosen);
  }

  createDefaultPages() {
    return [
      {
        id: 'page_1',
        title: 'Accueil',
        cols: 48,
        rows: 12,
        items: [
          { id: 'clock',      type: 'clock',      col: 1,  span: 6,  row: 1, rspan: 4 },
          { id: 'trash',      type: 'trash',      col: 1,  span: 6,  row: 5, rspan: 3 },
          { id: 'today',      type: 'today',      col: 7,  span: 16, row: 1, rspan: 4 },
          { id: 'forecast',   type: 'forecast',   col: 23, span: 16, row: 1, rspan: 4 },
          { id: 'airquality', type: 'airquality', col: 39, span: 10, row: 1, rspan: 4 },
          { id: 'banner',     type: 'banner',     col: 7,  span: 42, row: 5, rspan: 3 },
          { id: 'shutter',    type: 'shutter',    col: 1,  span: 9,  row: 8, rspan: 5 },
          { id: 'stock',      type: 'stock',      col: 10, span: 12, row: 8, rspan: 5 },
          { id: 'bitcoin',    type: 'bitcoin',    col: 22, span: 12, row: 8, rspan: 5 },
          { id: 'birthdays',  type: 'birthdays',  col: 34, span: 15, row: 8, rspan: 5 }
        ]
      },
      {
        id: 'page_2',
        title: 'Météo & Air',
        cols: 48,
        rows: 12,
        items: [
          { id: 'today_p2',      type: 'today',      col: 1,  span: 18, row: 1, rspan: 6 },
          { id: 'forecast_p2',   type: 'forecast',   col: 19, span: 20, row: 1, rspan: 6 },
          { id: 'airquality_p2', type: 'airquality', col: 39, span: 10, row: 1, rspan: 6 },
          { id: 'banner_p2',     type: 'banner',     col: 1,  span: 48, row: 7, rspan: 6 }
        ]
      }
    ];
  }

  convertWidgetsMapToItemsArray(pageObj) {
    if (Array.isArray(pageObj.items)) return pageObj;
    const items = [];
    const wMap = pageObj.widgets || {};
    Object.keys(wMap).forEach((k) => {
      const pos = Reflect.get(wMap, k);
      if (!pos) return;
      const normalizedType = k === 'airliquide' ? 'stock' : k;
      items.push({
        id: normalizedType,
        type: normalizedType,
        col: Number(pos.col) || 1,
        span: Number(pos.span) || 12,
        row: Number(pos.row) || 1,
        rspan: Number(pos.rspan) || 4
      });
    });
    return {
      id: pageObj.id || ('page_' + Date.now()),
      title: pageObj.title || 'Page',
      cols: Number(pageObj.cols) || 48,
      rows: Number(pageObj.rows) || 12,
      items: items
    };
  }

  loadState() {
    const candidateKeys = [
      this.storageKey,
      'mi10_multi_boards_v6',
      'mi10_multi_boards_v5',
      'mi10_multi_boards_v4',
      'mi10_multi_boards_v3',
      'mi10_multi_boards_v2',
      'mi10_multi_boards_v1'
    ];
    for (let i = 0; i < candidateKeys.length; i++) {
      const raw = localStorage.getItem(pick(candidateKeys, i));
      if (!raw) continue;
      try {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.pages) && parsed.pages.length > 0) {
          const convertedPages = parsed.pages.map((p) => this.convertWidgetsMapToItemsArray(p));
          this.state = {
            schemaVersion: 2,
            activePageId: parsed.activePageId || pick(convertedPages, 0).id,
            pages: convertedPages
          };
          if (!this.state.pages.some((p) => p.id === this.state.activePageId)) {
            this.state.activePageId = pick(this.state.pages, 0).id;
          }
          this.saveState();
          return;
        }
      } catch (e) {}
    }
  }

  saveState() {
    localStorage.setItem(this.storageKey, JSON.stringify(this.state));
  }

  init() {
    this.applyGlobalFont(this.getGlobalFont());
    this.loadState();
    this.renderActivePage();
    this.bindPointerInteractions();
    this.bindSwipe();
    const savedTab = localStorage.getItem('mi10_active_tab') || 'home';
    this.switchTab(TABS.indexOf(savedTab) !== -1 ? savedTab : 'home');
    window.addEventListener('resize', () => this.applyPortraitFiltering());
  }

  getActivePage() {
    return this.state.pages.find((p) => p.id === this.state.activePageId) || pick(this.state.pages, 0);
  }

  canPlaceItem(page, ignoreInstId, cand) {
    if (!page || !Array.isArray(page.items)) return true;
    for (let i = 0; i < page.items.length; i++) {
      const other = pick(page.items, i);
      if (!other || other.id === ignoreInstId) continue;
      if (rectsOverlap(cand, other)) return false;
    }
    return true;
  }

  findOrExpandSpot(page, desiredSpan, desiredRspan) {
    const cols = Math.max(24, Math.min(96, Number(page.cols) || 48));
    let rows = Math.max(6, Math.min(48, Number(page.rows) || 12));
    const span = Math.max(4, Math.min(cols, desiredSpan || 12));
    const rspan = Math.max(2, Math.min(rows, desiredRspan || 4));

    for (let r = 1; r <= rows + 1 - rspan; r++) {
      for (let c = 1; c <= cols + 1 - span; c += 2) {
        const cand = { col: c, span: span, row: r, rspan: rspan };
        if (this.canPlaceItem(page, null, cand)) return cand;
      }
    }

    const oldRows = rows;
    rows = Math.min(48, rows + rspan);
    page.rows = rows;
    return { col: 1, span: span, row: Math.max(1, Math.min(rows + 1 - rspan, oldRows + 1)), rspan: rspan };
  }

  applyPlacementToCard(card, item, pageCols, pageRows) {
    const cols = Math.max(24, Math.min(96, Number(pageCols) || 48));
    const rows = Math.max(6, Math.min(48, Number(pageRows) || 12));
    const col = Math.max(1, Math.min(cols, Number(item.col) || 1));
    const span = Math.max(4, Math.min(cols + 1 - col, Number(item.span) || 12));
    const row = Math.max(1, Math.min(rows, Number(item.row) || 1));
    const rspan = Math.max(2, Math.min(rows + 1 - row, Number(item.rspan) || 3));

    item.col = col; item.span = span; item.row = row; item.rspan = rspan;
    card.dataset.col = String(col); card.dataset.span = String(span);
    card.dataset.row = String(row); card.dataset.rspan = String(rspan);
    card.style.gridColumn = col + ' / span ' + span;
    card.style.gridRow = row + ' / span ' + rspan;
  }

  createCardElement(inst) {
    const meta = this.getCatalogEntry(inst.type);
    const card = document.createElement('div');
    card.className = 'card ' + (meta.extraClass || '');
    card.dataset.instanceId = inst.id;
    card.dataset.widgetType = inst.type;
    card.dataset.tabCategory = meta.tab || 'home';
    if (inst.type === 'stock') card.style.padding = '5px';

    this.onBuildWidgetBody(card, inst);

    ['left', 'right', 'bottom', 'corner'].forEach((edge) => {
      const h = document.createElement('span');
      h.className = 'rz-handle rz-' + edge;
      h.dataset.rz = edge;
      if (edge === 'corner') h.textContent = '⤡';
      card.appendChild(h);
    });

    const remBtn = card.querySelector('[data-remove-instance]');
    if (remBtn) {
      remBtn.addEventListener('click', () => this.removeInstance(inst.id));
    }

    return card;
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
    if (!Array.isArray(page.items)) page.items = [];

    const cols = Math.max(24, Math.min(96, Number(page.cols) || 48));
    const rows = Math.max(6, Math.min(48, Number(page.rows) || 12));
    this.grid.style.setProperty('--page-cols', String(cols));
    this.grid.style.setProperty('--page-rows', String(rows));

    Array.from(this.grid.querySelectorAll('.card[data-instance-id]')).forEach((el) => el.remove());

    page.items.forEach((inst) => {
      const card = this.createCardElement(inst);
      this.applyPlacementToCard(card, inst, cols, rows);
      this.grid.appendChild(card);
    });

    this.applyPortraitFiltering();
    this.renderPagesBar();
    this.saveState();
    this.onAfterPageRender(page);
  }

  applyPortraitFiltering() {
    const isLandscapeGrid = window.innerWidth >= 560 && window.innerWidth > window.innerHeight;
    const curTab = this.shell.getAttribute('data-tab') || 'home';

    this.grid.querySelectorAll('.card[data-instance-id]').forEach((card) => {
      if (isLandscapeGrid || curTab === 'home') {
        card.classList.add('page-visible');
      } else {
        card.classList.toggle('page-visible', card.dataset.tabCategory === curTab);
      }
    });
  }

  selectPage(pageId) {
    this.state.activePageId = pageId;
    this.renderActivePage();
  }

  createNewPage() {
    const idx = this.state.pages.length + 1;
    const newId = 'page_' + Date.now();
    const suffix = '_' + Date.now().toString(36);
    this.state.pages.push({
      id: newId,
      title: 'Page ' + idx,
      cols: 48,
      rows: 12,
      items: [
        { id: 'clock' + suffix, type: 'clock', col: 1, span: 10, row: 1, rspan: 6 },
        { id: 'today' + suffix, type: 'today', col: 11, span: 38, row: 1, rspan: 12 }
      ]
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
    document.getElementById('cfgGlobalFont').value = this.getGlobalFont();
    document.getElementById('cfgPageTitle').value = page.title || '';
    document.getElementById('cfgPageCols').value = Number(page.cols) || 48;
    document.getElementById('cfgPageRows').value = Number(page.rows) || 12;
    document.getElementById('pageSettingsModal').style.display = 'flex';
  }

  closePageSettingsModal() {
    document.getElementById('pageSettingsModal').style.display = 'none';
  }

  savePageSettings() {
    const page = this.getActivePage();
    if (!page) return;
    const chosenFont = document.getElementById('cfgGlobalFont').value || 'system';
    this.applyGlobalFont(chosenFont);

    page.title = document.getElementById('cfgPageTitle').value.trim() || 'Page';
    page.cols = Math.max(24, Math.min(96, Number(document.getElementById('cfgPageCols').value) || 48));
    page.rows = Math.max(6, Math.min(48, Number(document.getElementById('cfgPageRows').value) || 12));
    this.closePageSettingsModal();
    this.renderActivePage();
  }

  openStockModal() {
    const page = this.getActivePage();
    if (!page) return;
    document.getElementById('stockPageName').textContent = page.title;
    document.getElementById('stockList').innerHTML = this.catalog.map((entry) => {
      const count = (page.items || []).filter((it) => it.type === entry.type).length;
      return '<div class="stock-item">'
        + '<div class="stock-item-meta"><strong>' + entry.name + '</strong>'
        + (count > 0 ? '<span class="stock-count-badge">×' + count + '</span>' : '')
        + '</div>'
        + '<div class="stock-item-meta">'
        + (count > 0 ? '<button class="stock-btn stock-btn-rem" data-stock-rem-last="' + entry.type + '" title="Retirer le dernier exemplaire">−1</button>' : '')
        + '<button class="stock-btn stock-btn-add" data-stock-add="' + entry.type + '">+ Ajouter</button>'
        + '</div></div>';
    }).join('');
    document.getElementById('stockModal').style.display = 'flex';
  }

  closeStockModal() {
    document.getElementById('stockModal').style.display = 'none';
  }

  addWidgetInstance(type) {
    const page = this.getActivePage();
    if (!page) return;
    if (!Array.isArray(page.items)) page.items = [];
    const meta = this.getCatalogEntry(type);
    const spot = this.findOrExpandSpot(page, meta.span, meta.rspan);
    const newInstId = type + '_' + Date.now().toString(36) + '_' + Math.floor(Math.random() * 1000);
    page.items.push({
      id: newInstId,
      type: type,
      col: spot.col,
      span: spot.span,
      row: spot.row,
      rspan: spot.rspan
    });
    this.renderActivePage();
    this.openStockModal();
  }

  removeLastInstanceOfType(type) {
    const page = this.getActivePage();
    if (!page || !Array.isArray(page.items)) return;
    for (let i = page.items.length - 1; i >= 0; i--) {
      const it = pick(page.items, i);
      if (it && it.type === type) {
        page.items.splice(i, 1);
        this.onInstanceRemoved(it.id);
        break;
      }
    }
    this.renderActivePage();
    this.openStockModal();
  }

  removeInstance(instId) {
    const page = this.getActivePage();
    if (!page || !Array.isArray(page.items)) return;
    page.items = page.items.filter((it) => it.id !== instId);
    this.onInstanceRemoved(instId);
    this.renderActivePage();
  }

  resetCurrentPageLayout() {
    const page = this.getActivePage();
    if (!page) return;
    const defaults = this.createDefaultPages();
    const matched = defaults.find((d) => d.id === page.id) || pick(defaults, 0);
    page.cols = matched.cols;
    page.rows = matched.rows;
    page.items = JSON.parse(JSON.stringify(matched.items));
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
        const card = rzHandle.closest('.card[data-instance-id]');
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
        const card = dragHandle.closest('.card[data-instance-id]');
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
      const pageRows = Math.max(6, Math.min(48, Number(page && page.rows) || 12));
      const rect = this.grid.getBoundingClientRect();
      const colWidth = Math.max(4, rect.width / pageCols);
      const rowHeight = Math.max(8, rect.height / pageRows);

      if (activeResizeCard) {
        const instId = activeResizeCard.dataset.instanceId;
        const itemObj = (page.items || []).find((it) => it.id === instId);
        if (!itemObj) return;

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
        if (this.canPlaceItem(page, instId, candidate)) {
          Object.assign(itemObj, candidate);
          this.applyPlacementToCard(activeResizeCard, itemObj, pageCols, pageRows);
        }
        return;
      }

      if (activeDragCard) {
        const instId = activeDragCard.dataset.instanceId;
        const relX = Math.max(0, Math.min(rect.width - 1, e.clientX - rect.left));
        const relY = Math.max(0, Math.min(rect.height - 1, e.clientY - rect.top));
        const hoverCol = Math.floor(relX / colWidth) + 1;
        const hoverRow = Math.floor(relY / rowHeight) + 1;
        const span = Math.min(pageCols, Number(activeDragCard.dataset.span) || 12);
        const rspan = Math.min(pageRows, Number(activeDragCard.dataset.rspan) || 3);
        const centeredCol = Math.max(1, Math.min(pageCols + 1 - span, hoverCol - Math.floor(span / 2)));
        const centeredRow = Math.max(1, Math.min(pageRows + 1 - rspan, hoverRow - Math.floor(rspan / 2)));
        const candidate = { col: centeredCol, span, row: centeredRow, rspan };
        const ok = this.canPlaceItem(page, instId, candidate);
        pendingDragCfg = ok ? candidate : null;
        showGhost(candidate, ok);
      }
    });

    window.addEventListener('pointerup', () => {
      if (activeResizeCard) {
        activeResizeCard.classList.remove('resizing');
        activeResizeCard = null;
        this.saveState();
      }
      if (activeDragCard) {
        const page = this.getActivePage();
        const pageCols = Math.max(24, Math.min(96, Number(page && page.cols) || 48));
        const pageRows = Math.max(6, Math.min(48, Number(page && page.rows) || 12));
        activeDragCard.classList.remove('dragging');
        if (pendingDragCfg && page && Array.isArray(page.items)) {
          const instId = activeDragCard.dataset.instanceId;
          const itemObj = page.items.find((it) => it.id === instId);
          if (itemObj) {
            Object.assign(itemObj, pendingDragCfg);
            this.applyPlacementToCard(activeDragCard, itemObj, pageCols, pageRows);
            this.saveState();
          }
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
