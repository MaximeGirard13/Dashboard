const INSTANCE_CONFIGS_KEY = 'mi10_instance_configs_v1';
const CARD_STYLES_KEY = 'mi10_card_styles_v1';
const HTTPS = 'https:' + '//';
const HTTP = 'http:' + '//';

const BG_PRESETS = {
  oled:    '#000000',
  slate:   'linear-gradient(155deg, #1e293b 0%, #0f172a 100%)',
  ocean:   'linear-gradient(160deg, #1d568d 0%, #11355b 55%, #0b192c 100%)',
  emerald: 'linear-gradient(155deg, #064e3b 0%, #022c22 100%)',
  amber:   'linear-gradient(155deg, #78350f 0%, #271306 100%)',
  violet:  'linear-gradient(155deg, #4c1d95 0%, #1e1038 100%)',
  ruby:    'linear-gradient(155deg, #7f1d1d 0%, #2a0a0e 100%)'
};

function pick(arr, idx) {
  return arr ? Reflect.get(arr, idx) : undefined;
}

function sanitizeUrl(rawUrl) {
  const s = String(rawUrl || '').trim();
  const mdMatch = s.match(/^\[[^\]]+\]\(([^)]+)\)$/);
  return mdMatch ? mdMatch[1].trim() : s;
}

function degToCompass(deg) {
  const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];
  return pick(dirs, Math.round(((deg || 0) % 360) / 45) % 8);
}

function getWeatherInfo(code, isNight) {
  if (code === 0) return { icon: isNight ? '🌙' : '☀️', label: 'Dégagé' };
  if (code === 1) return { icon: isNight ? '🌙' : '🌤️', label: 'Peu nuageux' };
  if (code === 2) return { icon: '⛅', label: 'Part. nuageux' };
  if (code === 3) return { icon: '☁️', label: 'Couvert' };
  if (code <= 48) return { icon: '🌫️', label: 'Brouillard' };
  if (code <= 57) return { icon: '🌦️', label: 'Bruine' };
  if (code <= 67) return { icon: '🌧️', label: 'Pluie' };
  if (code <= 77) return { icon: '❄️', label: 'Neige' };
  if (code <= 82) return { icon: '🌧️', label: 'Averses' };
  if (code >= 95) return { icon: '⛈️', label: 'Orage' };
  return { icon: '🌤️', label: 'Variable' };
}

function formatLocalDayKeyInTz(dateObj, timeZone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timeZone || 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(dateObj);
  const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
  return g('year') + '-' + g('month') + '-' + g('day');
}

function renderSparklineSvg(svgEl, values, isPositive, gradId) {
  if (!svgEl || !values || values.length < 2) return;
  const min = Math.min.apply(null, values);
  const max = Math.max.apply(null, values);
  const span = (max - min) || 1;
  const w = 260, h = 70, pad = 5;
  const pts = values.map((v, i) => {
    const x = (i / (values.length - 1)) * w;
    const y = h - pad - ((v - min) / span) * (h - pad * 2);
    return x.toFixed(1) + ',' + y.toFixed(1);
  });
  const stroke = isPositive ? '#4ade80' : '#f87171';
  svgEl.innerHTML = '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">'
    + '<stop offset="0%" stop-color="' + stroke + '" stop-opacity="0.32"/>'
    + '<stop offset="100%" stop-color="' + stroke + '" stop-opacity="0.0"/>'
    + '</linearGradient></defs>'
    + '<path d="M0,' + h + ' L' + pts.join(' L') + ' L' + w + ',' + h + ' Z" fill="url(#' + gradId + ')"/>'
    + '<path d="M' + pts.join(' L') + '" fill="none" stroke="' + stroke + '" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>';
}

export class DashboardServices {
  constructor(opts) {
    this.defaultLat = opts.defaultLat || 43.5386;
    this.defaultLon = opts.defaultLon || 1.3456;
    this.defaultCity = opts.defaultCity || 'Cugnaux';
    this.layout = null;
    this.configs = {};
    this.cardStyles = {};
    this.activeModalInstId = null;
    this.activeModalType = null;
    this.lastRenderedDay = -1;
    this.shutterRuntime = {};
    this.remoteCalendarCache = {};
    this.btcCache = null;
    this.timersStarted = false;
    this.shellyPollDisabled = (window.location.protocol === 'https:');
  }

  attachLayout(layoutManager) {
    this.layout = layoutManager;
  }

  loadAllInstanceConfigs() {
    try {
      this.configs = JSON.parse(localStorage.getItem(INSTANCE_CONFIGS_KEY) || '{}') || {};
    } catch (e) {
      this.configs = {};
    }
    try {
      this.cardStyles = JSON.parse(localStorage.getItem(CARD_STYLES_KEY) || '{}') || {};
    } catch (e) {
      this.cardStyles = {};
    }
    this.migrateLegacyConfigsIntoMap();
  }

  saveAllInstanceConfigs() {
    localStorage.setItem(INSTANCE_CONFIGS_KEY, JSON.stringify(this.configs));
  }

  saveAllCardStyles() {
    localStorage.setItem(CARD_STYLES_KEY, JSON.stringify(this.cardStyles));
  }

  migrateLegacyConfigsIntoMap() {
    let changed = false;

    if (!this.configs.clock) {
      try {
        const oldClk = JSON.parse(localStorage.getItem('mi10_clock_cfg_v1') || 'null');
        if (oldClk) {
          this.configs.clock = { title: this.defaultCity, tz: oldClk.tz || 'Europe/Paris', mode: oldClk.mode || 'standard', scale: Number(oldClk.scale) || 100 };
          changed = true;
        }
      } catch (e) {}
    }

    if (!this.configs.analog_clock && localStorage.getItem('mi10_analog_tz_v1')) {
      this.configs.analog_clock = { title: 'Mécanique', tz: localStorage.getItem('mi10_analog_tz_v1') };
      changed = true;
    }

    if (!this.configs.trash) {
      const rawTrash = localStorage.getItem('mi10_trash_config') || localStorage.getItem('mi10_trash_cfg_v1');
      if (rawTrash) {
        try { this.configs.trash = JSON.parse(rawTrash); changed = true; } catch (e) {}
      }
    }

    try {
      const oldLocs = JSON.parse(localStorage.getItem('mi10_widget_locations_v1') || '{}') || {};
      ['today', 'forecast', 'airquality', 'banner'].forEach((k) => {
        if (oldLocs[k] && !this.configs[k]) {
          this.configs[k] = oldLocs[k];
          changed = true;
        }
      });
    } catch (e) {}

    if (!this.configs.stock && localStorage.getItem('mi10_stock_cfg_v1')) {
      try { this.configs.stock = JSON.parse(localStorage.getItem('mi10_stock_cfg_v1')); changed = true; } catch (e) {}
    }

    if (!this.configs.shutter && localStorage.getItem('shelly_ip')) {
      this.configs.shutter = {
        ip: localStorage.getItem('shelly_ip') || '',
        openPct: Number(localStorage.getItem('shutter_open_pct') || '100')
      };
      changed = true;
    }

    if (!this.configs.birthdays && (localStorage.getItem('bday_url') || localStorage.getItem('bday_manual'))) {
      this.configs.birthdays = {
        url: sanitizeUrl(localStorage.getItem('bday_url') || ''),
        filter: localStorage.getItem('bday_filter') || 'all',
        manual: localStorage.getItem('bday_manual') || ''
      };
      changed = true;
    }
    if (!this.configs.appointments && (localStorage.getItem('rdv_url') || localStorage.getItem('rdv_manual'))) {
      this.configs.appointments = {
        url: sanitizeUrl(localStorage.getItem('rdv_url') || ''),
        manual: localStorage.getItem('rdv_manual') || ''
      };
      changed = true;
    }

    if (changed) this.saveAllInstanceConfigs();
  }

  /* ==================== APPARENCE & TITRE PERSONNALISÉ ==================== */
  getCardStyle(instId) {
    const s = Reflect.get(this.cardStyles, instId) || {};
    return {
      customTitle: s.customTitle || '',
      bgPreset: s.bgPreset || 'default',
      bgColor: s.bgColor || '#121826'
    };
  }

  resolveCardTitle(instId, fallbackTitle) {
    const st = this.getCardStyle(instId);
    return st.customTitle.trim() ? st.customTitle.trim() : fallbackTitle;
  }

  updateCardHeaderTitle(instId, defaultTitle) {
    const card = this.getCardEl(instId);
    if (!card) return;
    card.dataset.defaultTitle = defaultTitle;
    const titleSpan = card.querySelector('[data-role="card-header-title"]');
    if (titleSpan) {
      titleSpan.textContent = this.resolveCardTitle(instId, defaultTitle);
    }
  }

  applyVisualStyleToCard(instId) {
    const card = this.getCardEl(instId);
    if (!card) return;
    const st = this.getCardStyle(instId);

    if (st.bgPreset === 'default') {
      card.classList.remove('has-custom-bg');
      card.style.removeProperty('--custom-card-bg');
    } else if (st.bgPreset === 'custom') {
      card.classList.add('has-custom-bg');
      card.style.setProperty('--custom-card-bg', st.bgColor || '#121826');
    } else {
      const cssVal = Reflect.get(BG_PRESETS, st.bgPreset);
      if (cssVal) {
        card.classList.add('has-custom-bg');
        card.style.setProperty('--custom-card-bg', cssVal);
      } else {
        card.classList.remove('has-custom-bg');
        card.style.removeProperty('--custom-card-bg');
      }
    }

    const defTitle = card.dataset.defaultTitle || '';
    if (defTitle) {
      this.updateCardHeaderTitle(instId, defTitle);
    }
  }

  openCardStyleModal(instId) {
    this.activeModalInstId = instId;
    const st = this.getCardStyle(instId);
    const card = this.getCardEl(instId);
    const placeholder = (card && card.dataset.defaultTitle) ? card.dataset.defaultTitle : 'Titre automatique';

    const titleInput = document.getElementById('cfgCardCustomTitle');
    titleInput.value = st.customTitle;
    titleInput.placeholder = 'Par défaut : ' + placeholder;

    document.getElementById('cfgCardBgPreset').value = st.bgPreset;
    document.getElementById('cfgCardBgColor').value = st.bgColor;
    document.getElementById('cfgCardBgHex').textContent = st.bgColor;
    document.getElementById('customColorRow').style.display = st.bgPreset === 'custom' ? 'block' : 'none';
    document.getElementById('cardStyleModal').style.display = 'flex';
  }

  closeCardStyleModal() {
    document.getElementById('cardStyleModal').style.display = 'none';
  }

  saveCardStyle() {
    if (!this.activeModalInstId) return;
    Reflect.set(this.cardStyles, this.activeModalInstId, {
      customTitle: document.getElementById('cfgCardCustomTitle').value.trim(),
      bgPreset: document.getElementById('cfgCardBgPreset').value || 'default',
      bgColor: document.getElementById('cfgCardBgColor').value || '#121826'
    });
    this.saveAllCardStyles();
    this.applyVisualStyleToCard(this.activeModalInstId);
    this.closeCardStyleModal();
  }

  resetCardStyle() {
    if (!this.activeModalInstId) return;
    Reflect.deleteProperty(this.cardStyles, this.activeModalInstId);
    this.saveAllCardStyles();
    this.applyVisualStyleToCard(this.activeModalInstId);
    this.closeCardStyleModal();
  }

  /* ==================== CONFIGURATION MÉTIER PAR INSTANCE ==================== */
  getInstanceCfg(instId, type) {
    const saved = Reflect.get(this.configs, instId) || {};
    if (type === 'clock') {
      return {
        title: saved.title || this.defaultCity,
        tz: saved.tz || 'Europe/Paris',
        mode: saved.mode || 'standard',
        scale: Math.max(50, Math.min(200, Number(saved.scale) || 100))
      };
    }
    if (type === 'analog_clock') {
      return { title: saved.title || 'Mécanique', tz: saved.tz || 'Europe/Paris' };
    }
    if (type === 'trash') {
      return {
        yellowWeekday: (typeof saved.yellowWeekday === 'number') ? saved.yellowWeekday : 4,
        yellowWeeks: Math.max(1, Math.min(4, Number(saved.yellowWeeks) || 2)),
        yellowAnchor: saved.yellowAnchor || '2026-12-10',
        blackWeekday: (typeof saved.blackWeekday === 'number') ? saved.blackWeekday : 1,
        blackWeeks: Math.max(1, Math.min(4, Number(saved.blackWeeks) || 1)),
        blackAnchor: saved.blackAnchor || '2026-12-07'
      };
    }
    if (type === 'today' || type === 'forecast' || type === 'airquality' || type === 'banner') {
      return {
        name: saved.name || this.defaultCity,
        lat: (typeof saved.lat === 'number') ? saved.lat : this.defaultLat,
        lon: (typeof saved.lon === 'number') ? saved.lon : this.defaultLon,
        tz: saved.tz || 'Europe/Paris'
      };
    }
    if (type === 'stock') {
      return {
        preset: saved.preset || 'EURONEXT:AI|Air Liquide',
        customSymbol: saved.customSymbol || ''
      };
    }
    if (type === 'shutter') {
      const fallbackIp = localStorage.getItem('shelly_ip') || '';
      return {
        ip: saved.ip !== undefined ? saved.ip : fallbackIp,
        openPct: (typeof saved.openPct === 'number' && !isNaN(saved.openPct)) ? saved.openPct : 100
      };
    }
    if (type === 'birthdays') {
      return {
        url: sanitizeUrl(saved.url || ''),
        filter: saved.filter || 'all',
        manual: saved.manual || ''
      };
    }
    if (type === 'appointments') {
      return {
        url: sanitizeUrl(saved.url || ''),
        manual: saved.manual || ''
      };
    }
    return saved;
  }

  setInstanceCfg(instId, newCfg) {
    Reflect.set(this.configs, instId, newCfg);
    this.saveAllInstanceConfigs();
  }

  cleanupRemovedInstance(instId) {
    if (this.shutterRuntime[instId] && this.shutterRuntime[instId].timer) {
      clearInterval(this.shutterRuntime[instId].timer);
    }
    Reflect.deleteProperty(this.shutterRuntime, instId);
    if (instId.indexOf('_') !== -1) {
      Reflect.deleteProperty(this.configs, instId);
      Reflect.deleteProperty(this.cardStyles, instId);
      this.saveAllInstanceConfigs();
      this.saveAllCardStyles();
    }
  }

  getCardEl(instId) {
    return document.querySelector('.card[data-instance-id="' + instId + '"]');
  }

  getActiveItemsOfType(type) {
    if (!this.layout) return [];
    const page = this.layout.getActivePage();
    if (!page || !Array.isArray(page.items)) return [];
    return type ? page.items.filter((it) => it.type === type) : page.items;
  }

  makeHeaderActionsHtml(id, extraRightHtml) {
    return (extraRightHtml || '')
      + '<button class="style-widget-btn" data-style-instance="' + id + '" title="Personnaliser fond et titre">🎨</button>'
      + '<button class="remove-widget-btn" data-remove-instance="' + id + '" title="Retirer">✕</button>';
  }

  bindCommonCardButtons(card, instId, defaultTitle) {
    card.dataset.defaultTitle = defaultTitle;
    const styleBtn = card.querySelector('[data-style-instance]');
    if (styleBtn) {
      styleBtn.addEventListener('click', () => this.openCardStyleModal(instId));
    }
    this.applyVisualStyleToCard(instId);
  }

  /* ==================== CONSTRUCTION DU DOM DES CARTES ==================== */
  buildWidgetCardContent(card, inst) {
    const id = inst.id;
    const t = inst.type;

    if (t === 'clock') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Cugnaux</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="tz-badge" style="font-size:0.52rem;color:var(--accent)">Paris</span><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="clock-row"><div class="clock-digital"><div class="time"><span data-role="hm">--:--</span><span class="sec" data-role="sec">--</span></div>'
        + '<div class="date" data-role="date">--</div><div class="clock-tz-sub" data-role="tz-sub">Europe/Paris</div></div></div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openClockModal(id));
      this.bindCommonCardButtons(card, id, this.defaultCity);
      return;
    }

    if (t === 'analog_clock') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Mécanique</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="tz-badge" style="font-size:0.52rem;color:var(--accent)">Paris</span><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="analog-wrap"><div class="analog-dial"><div class="analog-center"></div>'
        + '<div class="analog-hand hour-hand" data-role="h-hand"></div><div class="analog-hand min-hand" data-role="m-hand"></div><div class="analog-hand sec-hand" data-role="s-hand"></div></div>'
        + '<div class="analog-caption" data-role="sub">--:--</div></div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openAnalogModal(id));
      this.bindCommonCardButtons(card, id, 'Mécanique');
      return;
    }

    if (t === 'trash') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Collecte Poubelles</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="trash-dual-grid">'
        + '<div class="trash-zone trash-zone-yellow" data-role="y-zone"><div class="trash-zone-title">🟡 Bac Jaune</div><div class="trash-zone-date" data-role="y-date">--</div><div class="trash-zone-freq" data-role="y-freq">--</div><div class="trash-zone-pill" data-role="y-pill">--</div></div>'
        + '<div class="trash-zone trash-zone-black" data-role="b-zone"><div class="trash-zone-title">⚫ Bac Noir</div><div class="trash-zone-date" data-role="b-date">--</div><div class="trash-zone-freq" data-role="b-freq">--</div><div class="trash-zone-pill" data-role="b-pill">--</div></div>'
        + '</div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openTrashModal(id));
      this.bindCommonCardButtons(card, id, 'Collecte Poubelles');
      return;
    }

    if (t === 'today') {
      card.innerHTML = '<div class="card-title" style="color:rgba(243,244,246,0.85)"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Météo</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="sun" style="font-size:0.52rem">🌅 --:-- • 🌇 --:--</span><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="sky-top-row"><div class="sky-sub-left"><div class="sky-city-line" data-role="cond">Chargement...</div><div class="sky-meta-line" data-role="wind-hum">💨 -- • 💧 --</div></div>'
        + '<div class="sky-hero-right"><span class="sky-hero-ico" data-role="ico">☀️</span><span class="sky-hero-temp" data-role="temp">--°</span></div></div>'
        + '<div class="sky-days-grid" data-role="days"></div>'
        + '<div class="sky-rain-bar"><span data-role="rain-sum">Pluie 1h : --</span><div class="sky-rain-slots" data-role="rain-bars"></div></div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openWeatherCityModal(id, 'today'));
      this.bindCommonCardButtons(card, id, 'Météo');
      return;
    }

    if (t === 'forecast') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Prévisions 4j</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<button class="cfg-btn" data-role="refresh">🔄</button><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="mms-head"><span>Jour</span><span>🌅 Matin</span><span>☀️ Midi</span><span>🌙 Soir</span></div>'
        + '<div class="forecast-mms-list" data-role="mms">Chargement...</div>';
      card.querySelector('[data-role="refresh"]').addEventListener('click', () => this.fetchWeatherForInstance(inst));
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openWeatherCityModal(id, 'forecast'));
      this.bindCommonCardButtons(card, id, 'Prévisions 4j');
      return;
    }

    if (t === 'airquality') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Air</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<button class="cfg-btn" data-role="refresh">🔄</button><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="air-dedicated-body"><div class="air-main-row"><span class="aqi-badge" data-role="badge">Air --</span><span class="air-index-num" data-role="score">IQA --</span></div>'
        + '<div class="pollen-dedicated-grid" data-role="pollens"></div></div>';
      card.querySelector('[data-role="refresh"]').addEventListener('click', () => this.fetchAirForInstance(inst));
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openWeatherCityModal(id, 'airquality'));
      this.bindCommonCardButtons(card, id, 'Air');
      return;
    }

    if (t === 'banner') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Horaires & vent</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="info" style="color:var(--accent);font-weight:700">--</span><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="mid-banner-body" data-role="strip">Chargement...</div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openWeatherCityModal(id, 'banner'));
      this.bindCommonCardButtons(card, id, 'Horaires & vent');
      return;
    }

    if (t === 'shutter') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Volet Roulant</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="shutter-block"><div class="shutter-stage-wrap"><div class="window-frame" data-role="frame"><div class="shutter-hood"></div><div class="window-sun"></div><div class="window-panes"></div><div class="shutter-curtain" data-role="curtain"></div></div>'
        + '<div class="shutter-meta"><div class="shutter-state-label" data-role="lbl">☀️ Ouvert</div><div class="shutter-pct-num" data-role="pct">100 %</div><div class="shutter-sub" data-role="sub">Ouvert 100%</div></div>'
        + '<div class="v-gauge-col"><span class="v-gauge-mark">100</span><div class="v-gauge-track"><div class="v-gauge-fill" data-role="vfill"></div></div><span class="v-gauge-mark">0</span></div></div>'
        + '<div class="shelly-btns"><button class="btn btn-open" data-cmd="Open">▲ Ouv</button><button class="btn btn-stop" data-cmd="Stop">■ Stop</button><button class="btn btn-close" data-cmd="Close">▼ Ferm</button></div>'
        + '<div class="status-msg" data-role="status">⚙️ pour régler le Shelly</div></div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.configureShelly(id));
      card.querySelectorAll('[data-cmd]').forEach((b) => {
        b.addEventListener('click', () => this.controlShelly(id, b.dataset.cmd));
      });
      this.bindCommonCardButtons(card, id, 'Volet Roulant');
      return;
    }

    if (t === 'stock') {
      card.innerHTML = '<div class="card-title" style="padding:0 2px"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Action</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="session">● --</span><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="tradingview-widget-container" data-role="tv" style="width:100%;flex:1;min-height:0;border-radius:8px;overflow:hidden"></div>';
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openStockPickerModal(id));
      this.bindCommonCardButtons(card, id, 'Action');
      return;
    }

    if (t === 'bitcoin') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Crypto • Temps réel</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="sync">--:--</span><button class="cfg-btn" data-role="refresh">🔄</button>') + '</div></div>'
        + '<div class="fin-top"><div class="fin-logo">₿</div><div style="min-width:0"><div class="fin-name">Bitcoin</div><div class="fin-ticker" data-role="usd">BTC/EUR • -- $</div></div></div>'
        + '<div class="fin-price-row"><div class="fin-price" data-role="price">-- €</div><div class="fin-change chg-up" data-role="chg">-- %</div></div>'
        + '<div class="spark-box"><svg class="spark-svg" data-role="spark" viewBox="0 0 260 70" preserveAspectRatio="none"></svg><div class="spark-caption"><span>7 jours</span><span data-role="range">-- €</span></div></div>'
        + '<div class="fin-stats"><div class="fin-stat">Bas 24h<strong data-role="low">-- €</strong></div><div class="fin-stat">Haut 24h<strong data-role="high">-- €</strong></div><div class="fin-stat">Var. 24h<strong data-role="diff">-- €</strong></div></div>';
      card.querySelector('[data-role="refresh"]').addEventListener('click', () => this.fetchBitcoin(true));
      this.bindCommonCardButtons(card, id, 'Crypto • Temps réel');
      return;
    }

    if (t === 'birthdays') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Anniversaires</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="state" style="font-size:0.54rem">● Local</span><button class="cfg-btn" data-role="refresh">🔄</button><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="bday-hero" data-role="hero"><div class="bday-ico" data-role="ico">🎂</div><div class="bday-hero-info"><div class="bday-hero-kicker" data-role="kicker">Prochain anniversaire</div><div class="bday-hero-name" data-role="name">Aucun configuré</div><div class="bday-hero-date" data-role="date">⚙️ pour configurer</div></div><div class="bday-pill" data-role="pill">--</div></div>'
        + '<div class="bday-empty" data-role="list">Ajoute tes dates ou un lien .ics via ⚙️</div>';
      card.querySelector('[data-role="refresh"]').addEventListener('click', () => this.syncBirthdaysInstance(inst));
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openBdayModal(id));
      this.bindCommonCardButtons(card, id, 'Anniversaires');
      return;
    }

    if (t === 'appointments') {
      card.innerHTML = '<div class="card-title"><div class="card-title-left"><span class="drag-handle">✥</span><span data-role="card-header-title">Rendez-vous</span></div>'
        + '<div class="card-title-right">' + this.makeHeaderActionsHtml(id, '<span data-role="state" style="font-size:0.54rem">● Local</span><button class="cfg-btn" data-role="refresh">🔄</button><button class="cfg-btn" data-role="cfg">⚙️</button>') + '</div></div>'
        + '<div class="rdv-hero" data-role="hero"><div class="rdv-ico">📌</div><div class="rdv-hero-info"><div class="rdv-kicker" data-role="kicker">Prochain RDV</div><div class="rdv-title" data-role="title">Aucun rendez-vous</div><div class="rdv-meta" data-role="meta">⚙️ pour configurer</div></div><div class="rdv-pill" data-role="pill">--</div></div>'
        + '<div class="rdv-empty" data-role="list">Ajoute tes rendez-vous via ⚙️</div>';
      card.querySelector('[data-role="refresh"]').addEventListener('click', () => this.syncAppointmentsInstance(inst));
      card.querySelector('[data-role="cfg"]').addEventListener('click', () => this.openRdvModal(id));
      this.bindCommonCardButtons(card, id, 'Rendez-vous');
    }
  }

  /* Conserve à la fois init() et startTimers() pour compatibilité totale */
  init() {
    this.loadAllInstanceConfigs();
    if (this.layout) this.refreshAllVisibleInstances(this.layout.getActivePage());
    this.startTimers();
  }

  startTimers() {
    if (this.timersStarted) return;
    this.timersStarted = true;
    setInterval(() => this.tickClocksAndTrash(), 1000);
    setInterval(() => this.updateAllStocksMarketStatus(), 60 * 1000);
    setInterval(() => this.fetchBitcoin(true), 60 * 1000);
    setInterval(() => this.refreshWeatherAndAirOnActivePage(), 10 * 60 * 1000);
    setInterval(() => this.refreshCalendarsOnActivePage(), 60 * 60 * 1000);
    if (!this.shellyPollDisabled) setInterval(() => this.pollAllShellyShutters(), 5000);
  }

  refreshAllVisibleInstances(page) {
    if (!page || !Array.isArray(page.items)) return;
    this.tickClocksAndTrash();
    page.items.forEach((inst) => {
      this.applyVisualStyleToCard(inst.id);
      if (inst.type === 'clock') this.applyClockStyleToCard(inst.id);
      else if (inst.type === 'today' || inst.type === 'forecast' || inst.type === 'banner') this.fetchWeatherForInstance(inst);
      else if (inst.type === 'airquality') this.fetchAirForInstance(inst);
      else if (inst.type === 'stock') this.renderStockInstance(inst.id);
      else if (inst.type === 'shutter') this.initShutterInstance(inst.id);
      else if (inst.type === 'bitcoin') this.fetchBitcoin(false);
      else if (inst.type === 'birthdays') this.syncBirthdaysInstance(inst);
      else if (inst.type === 'appointments') this.syncAppointmentsInstance(inst);
    });
  }

  refreshWeatherAndAirOnActivePage() {
    this.getActiveItemsOfType().forEach((inst) => {
      if (inst.type === 'today' || inst.type === 'forecast' || inst.type === 'banner') this.fetchWeatherForInstance(inst);
      else if (inst.type === 'airquality') this.fetchAirForInstance(inst);
    });
  }

  refreshCalendarsOnActivePage() {
    this.getActiveItemsOfType('birthdays').forEach((inst) => this.syncBirthdaysInstance(inst));
    this.getActiveItemsOfType('appointments').forEach((inst) => this.syncAppointmentsInstance(inst));
  }

  async fetchWithTimeout(url, ms) {
    const clean = sanitizeUrl(url);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(clean, { signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  /* ==================== HORLOGES & POUBELLES ==================== */
  applyClockStyleToCard(instId) {
    const card = this.getCardEl(instId);
    if (!card) return;
    const cfg = this.getInstanceCfg(instId, 'clock');
    card.setAttribute('data-clock-mode', cfg.mode);
    card.style.setProperty('--clock-scale', String(cfg.scale / 100));
    const shortTz = (cfg.tz.split('/')[1] || cfg.tz).replace('_', ' ');
    this.updateCardHeaderTitle(instId, cfg.title);
    card.querySelector('[data-role="tz-badge"]').textContent = shortTz;
    card.querySelector('[data-role="tz-sub"]').textContent = cfg.tz;
  }

  openClockModal(instId) {
    this.activeModalInstId = instId;
    const cfg = this.getInstanceCfg(instId, 'clock');
    document.getElementById('cfgClockTitle').value = cfg.title;
    document.getElementById('cfgClockTz').value = cfg.tz;
    document.getElementById('cfgClockMode').value = cfg.mode;
    document.getElementById('cfgClockScale').value = String(cfg.scale);
    document.getElementById('clockScaleVal').textContent = cfg.scale + '%';
    document.getElementById('clockModal').style.display = 'flex';
  }

  previewClockScale(scaleVal) {
    document.getElementById('clockScaleVal').textContent = scaleVal + '%';
    if (!this.activeModalInstId) return;
    const card = this.getCardEl(this.activeModalInstId);
    if (card) card.style.setProperty('--clock-scale', String(scaleVal / 100));
  }

  closeClockModal() {
    if (this.activeModalInstId) this.applyClockStyleToCard(this.activeModalInstId);
    document.getElementById('clockModal').style.display = 'none';
  }

  saveClockConfig() {
    if (!this.activeModalInstId) return;
    const cfg = {
      title: document.getElementById('cfgClockTitle').value.trim() || this.defaultCity,
      tz: document.getElementById('cfgClockTz').value || 'Europe/Paris',
      mode: document.getElementById('cfgClockMode').value || 'standard',
      scale: Math.max(50, Math.min(200, Number(document.getElementById('cfgClockScale').value) || 100))
    };
    this.setInstanceCfg(this.activeModalInstId, cfg);
    this.applyClockStyleToCard(this.activeModalInstId);
    document.getElementById('clockModal').style.display = 'none';
    this.tickClocksAndTrash();
  }

  openAnalogModal(instId) {
    this.activeModalInstId = instId;
    const cfg = this.getInstanceCfg(instId, 'analog_clock');
    document.getElementById('cfgAnalogTitle').value = cfg.title;
    document.getElementById('cfgAnalogTz').value = cfg.tz;
    document.getElementById('analogModal').style.display = 'flex';
  }

  closeAnalogModal() { document.getElementById('analogModal').style.display = 'none'; }

  saveAnalogConfig() {
    if (!this.activeModalInstId) return;
    this.setInstanceCfg(this.activeModalInstId, {
      title: document.getElementById('cfgAnalogTitle').value.trim() || 'Mécanique',
      tz: document.getElementById('cfgAnalogTz').value || 'Europe/Paris'
    });
    this.closeAnalogModal();
    this.tickClocksAndTrash();
  }

  openTrashModal(instId) {
    this.activeModalInstId = instId;
    const cfg = this.getInstanceCfg(instId, 'trash');
    document.getElementById('cfgYellowWeekday').value = String(cfg.yellowWeekday);
    document.getElementById('cfgYellowWeeks').value = String(cfg.yellowWeeks);
    document.getElementById('cfgYellowAnchor').value = cfg.yellowAnchor;
    document.getElementById('cfgBlackWeekday').value = String(cfg.blackWeekday);
    document.getElementById('cfgBlackWeeks').value = String(cfg.blackWeeks);
    document.getElementById('cfgBlackAnchor').value = cfg.blackAnchor;
    document.getElementById('trashModal').style.display = 'flex';
  }

  closeTrashModal() { document.getElementById('trashModal').style.display = 'none'; }

  saveTrashConfig() {
    if (!this.activeModalInstId) return;
    this.setInstanceCfg(this.activeModalInstId, {
      yellowWeekday: Number(document.getElementById('cfgYellowWeekday').value) || 0,
      yellowWeeks: Math.max(1, Math.min(4, Number(document.getElementById('cfgYellowWeeks').value) || 1)),
      yellowAnchor: document.getElementById('cfgYellowAnchor').value || '2026-12-10',
      blackWeekday: Number(document.getElementById('cfgBlackWeekday').value) || 0,
      blackWeeks: Math.max(1, Math.min(4, Number(document.getElementById('cfgBlackWeeks').value) || 1)),
      blackAnchor: document.getElementById('cfgBlackAnchor').value || '2026-12-07'
    });
    this.closeTrashModal();
    this.tickClocksAndTrash();
  }

  computeNextBinPass(now, weekday, weeksInterval, anchorStr) {
    const periodDays = Math.max(1, Math.min(4, Number(weeksInterval) || 1)) * 7;
    const todayUTC = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
    const parts = String(anchorStr || '').split('-');
    let anchorDate = parts.length === 3
      ? new Date(Number(pick(parts, 0)), Number(pick(parts, 1)) - 1, Number(pick(parts, 2)))
      : new Date(now.getFullYear(), now.getMonth(), now.getDate());
    if (isNaN(anchorDate.getTime())) anchorDate = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const offset = (Number(weekday) - anchorDate.getDay() + 7) % 7;
    const firstUTC = Date.UTC(anchorDate.getFullYear(), anchorDate.getMonth(), anchorDate.getDate() + offset);
    const diffDays = Math.round((todayUTC - firstUTC) / 86400000);
    const daysUntil = (periodDays - (((diffDays % periodDays) + periodDays) % periodDays)) % periodDays;
    return { daysUntil, dateObj: new Date(now.getFullYear(), now.getMonth(), now.getDate() + daysUntil) };
  }

  tickClocksAndTrash() {
    const now = new Date();
    const isDaylight = now.getHours() >= 7 && now.getHours() < 19;

    this.getActiveItemsOfType('clock').forEach((inst) => {
      const card = this.getCardEl(inst.id);
      if (!card) return;
      const cfg = this.getInstanceCfg(inst.id, 'clock');
      const parts = new Intl.DateTimeFormat('fr-FR', {
        timeZone: cfg.tz, weekday: 'short', day: 'numeric', month: 'short',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).formatToParts(now);
      const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
      card.querySelector('[data-role="hm"]').textContent = g('hour') + ':' + g('minute');
      card.querySelector('[data-role="sec"]').textContent = g('second');
      card.querySelector('[data-role="date"]').textContent = (g('weekday') + ' ' + g('day') + ' ' + g('month')).trim();
    });

    this.getActiveItemsOfType('analog_clock').forEach((inst) => {
      const card = this.getCardEl(inst.id);
      if (!card) return;
      const cfg = this.getInstanceCfg(inst.id, 'analog_clock');
      const aParts = new Intl.DateTimeFormat('en-GB', {
        timeZone: cfg.tz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
      }).formatToParts(now);
      const aG = (t) => (aParts.find((p) => p.type === t) || {}).value || '0';
      const ah = Number(aG('hour')) % 12, am = Number(aG('minute')), as = Number(aG('second'));
      card.querySelector('[data-role="h-hand"]').style.transform = 'rotate(' + ((ah + am / 60) * 30).toFixed(1) + 'deg)';
      card.querySelector('[data-role="m-hand"]').style.transform = 'rotate(' + ((am + as / 60) * 6).toFixed(1) + 'deg)';
      card.querySelector('[data-role="s-hand"]').style.transform = 'rotate(' + (as * 6).toFixed(1) + 'deg)';
      const shortTz = (cfg.tz.split('/')[1] || cfg.tz).replace('_', ' ');
      this.updateCardHeaderTitle(inst.id, cfg.title);
      card.querySelector('[data-role="tz-badge"]').textContent = shortTz;
      card.querySelector('[data-role="sub"]').textContent = String(aG('hour')).padStart(2, '0') + ':' + String(am).padStart(2, '0') + ' • ' + shortTz;
    });

    this.getActiveItemsOfType('trash').forEach((inst) => {
      const card = this.getCardEl(inst.id);
      if (!card) return;
      const tCfg = this.getInstanceCfg(inst.id, 'trash');
      const yPass = this.computeNextBinPass(now, tCfg.yellowWeekday, tCfg.yellowWeeks, tCfg.yellowAnchor);
      const bPass = this.computeNextBinPass(now, tCfg.blackWeekday, tCfg.blackWeeks, tCfg.blackAnchor);
      const fmtBadge = (d) => d === 0 ? 'JOUR J' : (d === 1 ? 'DEMAIN' : 'J-' + d);
      const fmtFreq = (w) => (Number(w) || 1) === 1 ? '1x / sem.' : 'Toutes les ' + w + ' sem.';

      card.querySelector('[data-role="y-date"]').textContent = yPass.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      card.querySelector('[data-role="y-freq"]').textContent = fmtFreq(tCfg.yellowWeeks);
      card.querySelector('[data-role="y-pill"]').textContent = fmtBadge(yPass.daysUntil);
      card.querySelector('[data-role="y-zone"]').className = 'trash-zone trash-zone-yellow' + (yPass.daysUntil <= 1 ? ' trash-zone-urgent' : '');

      card.querySelector('[data-role="b-date"]').textContent = bPass.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      card.querySelector('[data-role="b-freq"]').textContent = fmtFreq(tCfg.blackWeeks);
      card.querySelector('[data-role="b-pill"]').textContent = fmtBadge(bPass.daysUntil);
      card.querySelector('[data-role="b-zone"]').className = 'trash-zone trash-zone-black' + (bPass.daysUntil <= 1 ? ' trash-zone-urgent' : '');
    });

    this.getActiveItemsOfType('shutter').forEach((inst) => {
      const card = this.getCardEl(inst.id);
      if (!card) return;
      const frame = card.querySelector('[data-role="frame"]');
      if (frame) frame.className = isDaylight ? 'window-frame' : 'window-frame night';
    });

    if (this.lastRenderedDay !== -1 && this.lastRenderedDay !== now.getDate()) {
      this.refreshCalendarsOnActivePage();
    }
    this.lastRenderedDay = now.getDate();
  }

  /* ==================== MÉTÉO & QUALITÉ DE L'AIR ==================== */
  openWeatherCityModal(instId, type) {
    this.activeModalInstId = instId;
    this.activeModalType = type;
    const loc = this.getInstanceCfg(instId, type);
    const labelMap = { today: 'Météo & Pluie 1h', forecast: 'Prévisions 4j', airquality: 'Qualité de l\'air', banner: 'Bandeau horaire' };
    document.getElementById('weatherCityModalTarget').textContent = Reflect.get(labelMap, type) || 'Météo';
    document.getElementById('cfgWeatherCityInput').value = loc.name || '';
    document.getElementById('weatherCityStatus').textContent = '';
    document.getElementById('weatherCityModal').style.display = 'flex';
  }

  closeWeatherCityModal() { document.getElementById('weatherCityModal').style.display = 'none'; }

  async saveWeatherCity() {
    if (!this.activeModalInstId || !this.activeModalType) return;
    const query = document.getElementById('cfgWeatherCityInput').value.trim();
    const statusEl = document.getElementById('weatherCityStatus');
    if (!query) return;
    statusEl.textContent = 'Recherche de la ville...';
    try {
      const geoUrl = HTTPS + 'geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(query) + '&count=1&language=fr&format=json';
      const geoRes = await this.fetchWithTimeout(geoUrl, 8000);
      const geoData = await geoRes.json();
      const first = geoData && Array.isArray(geoData.results) ? pick(geoData.results, 0) : null;
      if (!first) { statusEl.textContent = 'Ville introuvable.'; return; }

      this.setInstanceCfg(this.activeModalInstId, {
        name: first.name,
        lat: Number(first.latitude),
        lon: Number(first.longitude),
        tz: first.timezone || 'Europe/Paris'
      });
      const targetInst = { id: this.activeModalInstId, type: this.activeModalType };
      this.closeWeatherCityModal();
      if (targetInst.type === 'airquality') await this.fetchAirForInstance(targetInst);
      else await this.fetchWeatherForInstance(targetInst);
    } catch (e) {
      statusEl.textContent = 'Erreur de recherche.';
    }
  }

  async fetchWeatherForInstance(inst) {
    const card = this.getCardEl(inst.id);
    if (!card) return;
    const loc = this.getInstanceCfg(inst.id, inst.type);

    if (inst.type === 'today') {
      this.updateCardHeaderTitle(inst.id, 'Météo • ' + loc.name);
      try {
        const url = HTTPS + 'api.open-meteo.com/v1/forecast?latitude=' + loc.lat + '&longitude=' + loc.lon
          + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m'
          + '&minutely_15=precipitation&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset'
          + '&timezone=' + encodeURIComponent(loc.tz) + '&forecast_days=4';
        const data = await (await this.fetchWithTimeout(url, 12000)).json();
        const c = data.current, d = data.daily, cur = getWeatherInfo(c.weather_code, false);

        card.querySelector('[data-role="temp"]').textContent = Math.round(c.temperature_2m) + '°';
        card.querySelector('[data-role="ico"]').textContent = cur.icon;
        card.querySelector('[data-role="cond"]').textContent = cur.label + ' • Ress. ' + Math.round(c.apparent_temperature) + '°';
        card.querySelector('[data-role="wind-hum"]').textContent = '💨 ' + Math.round(c.wind_speed_10m) + ' km/h ' + degToCompass(c.wind_direction_10m) + ' • 💧 ' + Math.round(c.relative_humidity_2m) + '%';

        let colsHtml = '';
        for (let i = 0; i < 4; i++) {
          const dayStr = pick(d.time, i);
          if (!dayStr) continue;
          const dShort = i === 0 ? 'Auj.' : new Date(dayStr + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
          colsHtml += '<div class="sky-day-col"><span class="sky-day-label">' + dShort + '</span><span class="sky-day-ico">' + getWeatherInfo(pick(d.weather_code, i), false).icon + '</span>'
            + '<div class="sky-day-temps"><span class="sky-t-max">' + Math.round(pick(d.temperature_2m_max, i)) + '°</span><span class="sky-t-min">' + Math.round(pick(d.temperature_2m_min, i)) + '°</span></div></div>';
        }
        card.querySelector('[data-role="days"]').innerHTML = colsHtml;

        const nowMs = Date.now() - 15 * 60000;
        let idx = data.minutely_15.time.findIndex((t) => new Date(t).getTime() >= nowMs);
        if (idx < 0) idx = 0;
        const slots = [0, 1, 2, 3].map((i) => pick(data.minutely_15.precipitation, idx + i) || 0);
        const totalRain = slots.reduce((a, b) => a + b, 0);
        card.querySelector('[data-role="rain-sum"]').textContent = totalRain > 0 ? ('🌧️ ' + totalRain.toFixed(1) + ' mm/1h') : '✅ Sec 1h';
        const labels = ['+15m', '+30m', '+45m', '+60m'];
        card.querySelector('[data-role="rain-bars"]').innerHTML = slots.map((v, i) => '<span>' + pick(labels, i) + ' ' + v.toFixed(1) + '</span>').join('');

        const sr = String(pick(d.sunrise, 0) || '').split('T')[1] || '--:--';
        const ss = String(pick(d.sunset, 0) || '').split('T')[1] || '--:--';
        card.querySelector('[data-role="sun"]').textContent = '🌅' + sr + ' 🌇' + ss;
      } catch (e) {
        card.querySelector('[data-role="cond"]').textContent = '⚠️ Météo indisponible';
      }
      return;
    }

    if (inst.type === 'forecast') {
      this.updateCardHeaderTitle(inst.id, 'Prévisions 4j • ' + loc.name);
      try {
        const url = HTTPS + 'api.open-meteo.com/v1/forecast?latitude=' + loc.lat + '&longitude=' + loc.lon
          + '&hourly=temperature_2m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max'
          + '&timezone=' + encodeURIComponent(loc.tz) + '&forecast_days=6';
        const data = await (await this.fetchWithTimeout(url, 12000)).json();
        const dF = data.daily, hF = data.hourly;
        let mmsHtml = '';
        for (let i = 1; i <= 4; i++) {
          const dayStr = pick(dF.time, i);
          if (!dayStr) continue;
          const dName = i === 1 ? 'Demain' : new Date(dayStr + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
          const tMin = Math.round(pick(dF.temperature_2m_min, i)), tMax = Math.round(pick(dF.temperature_2m_max, i));
          const windMax = Math.round(pick(dF.wind_speed_10m_max, i) || 0);
          const mkSlot = (hStr, isNight) => {
            const idxH = hF.time ? hF.time.indexOf(dayStr + 'T' + hStr + ':00') : -1;
            if (idxH === -1) return '<div class="mms-slot"><span class="mms-ico">⛅</span><span class="mms-temp">--°</span><span class="mms-rain dry">💧0%</span></div>';
            const ico = getWeatherInfo(pick(hF.weather_code, idxH), isNight).icon;
            const tmp = Math.round(pick(hF.temperature_2m, idxH));
            const rn = Math.round(pick(hF.precipitation_probability, idxH) || 0);
            return '<div class="mms-slot"><span class="mms-ico">' + ico + '</span><span class="mms-temp">' + tmp + '°</span><span class="' + (rn >= 20 ? 'mms-rain' : 'mms-rain dry') + '">💧' + rn + '%</span></div>';
          };
          mmsHtml += '<div class="mms-row"><div class="mms-day"><span class="mms-day-name">' + dName + '</span><span class="mms-day-extremes">' + tMin + '°/<strong>' + tMax + '°</strong></span><span class="' + (windMax >= 45 ? 'mms-day-wind wind-strong' : 'mms-day-wind') + '">💨 ' + windMax + ' km/h</span></div>'
            + mkSlot('09', false) + mkSlot('14', false) + mkSlot('20', true) + '</div>';
        }
        card.querySelector('[data-role="mms"]').innerHTML = mmsHtml;
      } catch (e) {
        card.querySelector('[data-role="mms"]').textContent = '⚠️ Connexion Open-Meteo indisponible';
      }
      return;
    }

    if (inst.type === 'banner') {
      this.updateCardHeaderTitle(inst.id, 'Horaires & vent • ' + loc.name);
      try {
        const url = HTTPS + 'api.open-meteo.com/v1/forecast?latitude=' + loc.lat + '&longitude=' + loc.lon
          + '&hourly=temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m'
          + '&timezone=' + encodeURIComponent(loc.tz) + '&forecast_days=2';
        const data = await (await this.fetchWithTimeout(url, 12000)).json();
        const hB = data.hourly || {}, hTimes = hB.time || [];
        const nowObj = new Date();
        let startIdx = hTimes.findIndex((t) => new Date(t).getTime() >= nowObj.getTime());
        if (startIdx < 0) startIdx = 0;

        const todayKey = formatLocalDayKeyInTz(nowObj, loc.tz);
        const tomorrowKey = formatLocalDayKeyInTz(new Date(nowObj.getTime() + 24 * 3600000), loc.tz);

        let midHtml = '', midCount = 0;
        for (let i = startIdx; i < hTimes.length; i++) {
          const partsDt = String(pick(hTimes, i) || '').split('T');
          const dayPart = pick(partsDt, 0) || '';
          const hourNum = Number((pick(partsDt, 1) || '').slice(0, 2));
          if (dayPart > tomorrowKey) break;
          if (dayPart !== todayKey && dayPart !== tomorrowKey) continue;

          const isTomorrow = dayPart === tomorrowKey;
          const wInfo = getWeatherInfo(pick(hB.weather_code, i), hourNum < 7 || hourNum >= 20);
          const tempVal = pick(hB.temperature_2m, i);
          const probVal = Math.round(pick(hB.precipitation_probability, i) || 0);
          const rainMm = Number(pick(hB.precipitation, i) || 0);
          const windSpeed = Math.round(pick(hB.wind_speed_10m, i) || 0);
          const windDir = degToCompass(pick(hB.wind_direction_10m, i));
          const rainTxt = rainMm > 0 ? ('💧' + rainMm.toFixed(1)) : ('💧' + probVal + '%');

          midHtml += '<div class="mid-slot' + (isTomorrow ? ' tomorrow-slot' : '') + '">'
            + '<div class="mid-top-line"><span class="mid-day">' + (isTomorrow ? 'Dem' : 'Auj') + '</span><span class="mid-hour">' + String(hourNum).padStart(2, '0') + 'h</span></div>'
            + '<div class="mid-ico-temp"><span class="mid-ico">' + wInfo.icon + '</span><span class="mid-temp">' + ((typeof tempVal === 'number') ? Math.round(tempVal) + '°' : '--°') + '</span></div>'
            + '<span class="' + ((rainMm > 0 || probVal >= 25) ? 'mid-rain' : 'mid-rain dry') + '">' + rainTxt + '</span>'
            + '<span class="' + (windSpeed >= 40 ? 'mid-wind wind-strong' : 'mid-wind') + '">💨' + windSpeed + ' ' + windDir + '</span></div>';
          midCount += 1;
        }
        card.querySelector('[data-role="strip"]').innerHTML = midHtml || 'Aucune donnée';
        card.querySelector('[data-role="info"]').textContent = midCount + 'h';
      } catch (e) {
        card.querySelector('[data-role="strip"]').textContent = '⚠️ Connexion Open-Meteo indisponible';
      }
    }
  }

  async fetchAirForInstance(inst) {
    const card = this.getCardEl(inst.id);
    if (!card) return;
    const loc = this.getInstanceCfg(inst.id, 'airquality');
    this.updateCardHeaderTitle(inst.id, 'Air • ' + loc.name);
    try {
      const url = HTTPS + 'air-quality-api.open-meteo.com/v1/air-quality?latitude=' + loc.lat + '&longitude=' + loc.lon
        + '&current=european_aqi,grass_pollen,birch_pollen,alder_pollen,ragweed_pollen&timezone=' + encodeURIComponent(loc.tz);
      const c = (await (await this.fetchWithTimeout(url, 10000)).json()).current;
      const aqi = Math.round(c.european_aqi || 0);
      const badge = card.querySelector('[data-role="badge"]');
      let label = 'Bon', color = '#4ade80';
      if (aqi > 20) { label = 'Correct'; color = '#a3e635'; }
      if (aqi > 40) { label = 'Moyen'; color = '#facc15'; }
      if (aqi > 60) { label = 'Mauvais'; color = '#fb923c'; }
      if (aqi > 80) { label = 'Tr. mauvais'; color = '#f87171'; }
      badge.textContent = label;
      badge.style.background = color + '22';
      badge.style.color = color;
      card.querySelector('[data-role="score"]').textContent = 'IQA ' + aqi;

      const pollens = [
        { short: 'Gram.', val: c.grass_pollen }, { short: 'Boul.', val: c.birch_pollen },
        { short: 'Aulne', val: c.alder_pollen }, { short: 'Ambr.', val: c.ragweed_pollen }
      ];
      card.querySelector('[data-role="pollens"]').innerHTML = pollens.map((p) => {
        const v = p.val ? Math.round(p.val) : 0;
        const lvl = v === 0 ? 'Nul' : v < 15 ? 'Bas' : v < 50 ? 'Mod.' : 'Fort';
        const col = v === 0 ? 'var(--muted)' : v < 15 ? 'var(--green)' : v < 50 ? 'var(--yellow)' : 'var(--red)';
        return '<div class="p-chip"><span>' + p.short + '</span><strong style="color:' + col + '">' + lvl + '</strong></div>';
      }).join('');
    } catch (e) {}
  }

  /* ==================== ACTION BOURSIÈRE ==================== */
  getStockSymbolAndName(instId) {
    const cfg = this.getInstanceCfg(instId, 'stock');
    if (cfg.preset === 'CUSTOM|Action perso' && cfg.customSymbol) {
      const sym = cfg.customSymbol.trim().toUpperCase();
      return { symbol: sym, name: sym };
    }
    const parts = String(cfg.preset || 'EURONEXT:AI|Air Liquide').split('|');
    return { symbol: pick(parts, 0) || 'EURONEXT:AI', name: pick(parts, 1) || 'Action' };
  }

  renderStockInstance(instId) {
    const card = this.getCardEl(instId);
    if (!card) return;
    const info = this.getStockSymbolAndName(instId);
    this.updateCardHeaderTitle(instId, info.name + ' • ' + info.symbol.split(':').pop());
    const container = card.querySelector('[data-role="tv"]');
    container.innerHTML = '';

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.width = '100%';
    widgetDiv.style.height = '100%';

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = HTTPS + 's3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js';
    script.async = true;
    script.textContent = JSON.stringify({
      symbol: info.symbol, width: '100%', height: '100%', locale: 'fr',
      dateRange: '1D', colorTheme: 'dark', isTransparent: true, autosize: true,
      largeChartUrl: '', chartOnly: false, noTimeScale: false
    });
    container.appendChild(widgetDiv);
    container.appendChild(script);
    this.updateMarketStatusForCard(instId);
  }

  updateMarketStatusForCard(instId) {
    const card = this.getCardEl(instId);
    if (!card) return;
    const el = card.querySelector('[data-role="session"]');
    const info = this.getStockSymbolAndName(instId);
    const isUs = info.symbol.indexOf('NASDAQ:') === 0 || info.symbol.indexOf('NYSE:') === 0;
    const tz = isUs ? 'America/New_York' : 'Europe/Paris';
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    const wd = g('weekday'), mins = Number(g('hour')) * 60 + Number(g('minute'));
    const isOpen = wd !== 'Sat' && wd !== 'Sun' && mins >= (isUs ? 570 : 540) && mins <= (isUs ? 960 : 1050);
    el.textContent = isOpen ? '● Ouvert' : '● Fermé';
    el.style.color = isOpen ? 'var(--green)' : 'var(--muted)';
  }

  updateAllStocksMarketStatus() {
    this.getActiveItemsOfType('stock').forEach((inst) => this.updateMarketStatusForCard(inst.id));
  }

  openStockPickerModal(instId) {
    this.activeModalInstId = instId;
    const cfg = this.getInstanceCfg(instId, 'stock');
    document.getElementById('cfgStockPreset').value = cfg.preset;
    document.getElementById('cfgStockCustomSymbol').value = cfg.customSymbol;
    document.getElementById('stockPickerModal').style.display = 'flex';
  }

  closeStockPickerModal() { document.getElementById('stockPickerModal').style.display = 'none'; }

  saveStockPicker() {
    if (!this.activeModalInstId) return;
    this.setInstanceCfg(this.activeModalInstId, {
      preset: document.getElementById('cfgStockPreset').value,
      customSymbol: document.getElementById('cfgStockCustomSymbol').value.trim()
    });
    const id = this.activeModalInstId;
    this.closeStockPickerModal();
    this.renderStockInstance(id);
  }

  /* ==================== VOLET SHELLY ==================== */
  getShutterState(instId) {
    if (!this.shutterRuntime[instId]) {
      const cfg = this.getInstanceCfg(instId, 'shutter');
      this.shutterRuntime[instId] = { pct: cfg.openPct, move: 0, timer: null };
    }
    return this.shutterRuntime[instId];
  }

  initShutterInstance(instId) {
    this.updateShutterCardUI(instId);
    const card = this.getCardEl(instId);
    if (!card) return;
    const cfg = this.getInstanceCfg(instId, 'shutter');
    card.querySelector('[data-role="status"]').textContent = cfg.ip ? 'Shelly prêt' : '⚙️ pour régler le Shelly';
    if (!this.shellyPollDisabled && cfg.ip) this.syncShellyInstance(instId);
  }

  updateShutterCardUI(instId) {
    const card = this.getCardEl(instId);
    if (!card) return;
    const st = this.getShutterState(instId);
    st.pct = Math.max(0, Math.min(100, st.pct));
    const rounded = Math.round(st.pct);
    const curtain = card.querySelector('[data-role="curtain"]');
    curtain.style.height = (100 - st.pct).toFixed(1) + '%';
    curtain.className = st.move !== 0 ? 'shutter-curtain moving' : 'shutter-curtain';
    card.querySelector('[data-role="vfill"]').style.height = rounded + '%';
    card.querySelector('[data-role="pct"]').textContent = rounded + ' %';
    card.querySelector('[data-role="sub"]').textContent = 'Ouvert ' + rounded + '%';
    const lbl = card.querySelector('[data-role="lbl"]');
    if (st.move === 1) lbl.textContent = '▲ Ouverture';
    else if (st.move === -1) lbl.textContent = '▼ Fermeture';
    else if (st.pct >= 98) lbl.textContent = '☀️ Ouvert';
    else if (st.pct <= 2) lbl.textContent = '🌙 Fermé';
    else lbl.textContent = '■ Mi-course';
  }

  setShutterDirection(instId, dir) {
    const st = this.getShutterState(instId);
    st.move = dir;
    if (st.timer) { clearInterval(st.timer); st.timer = null; }
    this.updateShutterCardUI(instId);
    if (st.move !== 0) {
      const step = (100 / 320) * st.move;
      st.timer = setInterval(() => {
        st.pct += step;
        if (st.pct >= 100) { st.pct = 100; st.move = 0; clearInterval(st.timer); st.timer = null; }
        else if (st.pct <= 0) { st.pct = 0; st.move = 0; clearInterval(st.timer); st.timer = null; }
        const cfg = this.getInstanceCfg(instId, 'shutter');
        cfg.openPct = Math.round(st.pct);
        this.setInstanceCfg(instId, cfg);
        this.updateShutterCardUI(instId);
      }, 100);
    }
  }

  configureShelly(instId) {
    const cfg = this.getInstanceCfg(instId, 'shutter');
    const ip = prompt('Adresse IP locale du Shelly Plus 2PM :', cfg.ip || '192.168.1.');
    if (ip && ip.trim()) {
      cfg.ip = ip.trim();
      this.setInstanceCfg(instId, cfg);
      const card = this.getCardEl(instId);
      if (card) card.querySelector('[data-role="status"]').textContent = 'Shelly prêt';
      if (window.location.protocol !== 'https:') { this.shellyPollDisabled = false; this.syncShellyInstance(instId); }
    }
  }

  async syncShellyInstance(instId) {
    if (this.shellyPollDisabled) return;
    const cfg = this.getInstanceCfg(instId, 'shutter');
    if (!cfg.ip) return;
    try {
      const data = await (await this.fetchWithTimeout(HTTP + cfg.ip + '/rpc/Cover.GetStatus?id=0', 2500)).json();
      if (typeof data.current_pos === 'number') {
        const st = this.getShutterState(instId);
        st.pct = Math.max(0, Math.min(100, data.current_pos));
        cfg.openPct = Math.round(st.pct);
        this.setInstanceCfg(instId, cfg);
        if (data.state === 'opening' && st.move !== 1) this.setShutterDirection(instId, 1);
        else if (data.state === 'closing' && st.move !== -1) this.setShutterDirection(instId, -1);
        else if (data.state !== 'opening' && data.state !== 'closing') {
          if (st.move !== 0) this.setShutterDirection(instId, 0);
          else this.updateShutterCardUI(instId);
        }
      }
    } catch (e) { this.shellyPollDisabled = true; }
  }

  pollAllShellyShutters() {
    this.getActiveItemsOfType('shutter').forEach((inst) => this.syncShellyInstance(inst.id));
  }

  async controlShelly(instId, action) {
    if (action === 'Open') this.setShutterDirection(instId, 1);
    else if (action === 'Close') this.setShutterDirection(instId, -1);
    else this.setShutterDirection(instId, 0);

    const cfg = this.getInstanceCfg(instId, 'shutter');
    if (!cfg.ip) { this.configureShelly(instId); return; }
    const card = this.getCardEl(instId);
    const statusEl = card ? card.querySelector('[data-role="status"]') : null;
    if (statusEl) statusEl.textContent = 'Envoi : ' + action + '...';
    try {
      await fetch(HTTP + cfg.ip + '/rpc/Cover.' + action + '?id=0', { mode: 'no-cors', cache: 'no-store' });
      if (statusEl) statusEl.textContent = '✅ "' + action + '" (' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ')';
    } catch (e) {
      if (statusEl) statusEl.textContent = '❌ Erreur connexion';
    }
  }

  /* ==================== BITCOIN (BINANCE + SECOURS COINGECKO) ==================== */
  async fetchBitcoin(forceNetwork) {
    const btcItems = this.getActiveItemsOfType('bitcoin');
    if (!btcItems.length) return;

    if (forceNetwork || !this.btcCache) {
      try {
        const [tEurRes, tUsdRes, kRes] = await Promise.all([
          this.fetchWithTimeout(HTTPS + 'api.binance.com/api/v3/ticker/24hr?symbol=BTCEUR', 7000),
          this.fetchWithTimeout(HTTPS + 'api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', 7000),
          this.fetchWithTimeout(HTTPS + 'api.binance.com/api/v3/klines?symbol=BTCEUR&interval=4h&limit=42', 7000)
        ]);
        const tEur = await tEurRes.json();
        const tUsd = await tUsdRes.json();
        const klines = await kRes.json();
        this.btcCache = {
          priceEur: Number(tEur.lastPrice),
          priceUsd: Number(tUsd.price),
          pct: Number(tEur.priceChangePercent),
          diffEur: Number(tEur.priceChange),
          lowEur: Number(tEur.lowPrice),
          highEur: Number(tEur.highPrice),
          closes: klines.map((k) => Number(pick(k, 4))),
          syncTime: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
        };
      } catch (errBinance) {
        try {
          const cgUrl = HTTPS + 'api.coingecko.com/api/v3/coins/bitcoin?localization=false&tickers=false&community_data=false&developer_data=false&sparkline=true';
          const cgRes = await this.fetchWithTimeout(cgUrl, 9000);
          const cg = await cgRes.json();
          const md = cg.market_data;
          const usdToEur = md.current_price.eur / (md.current_price.usd || 1);
          const sparkUsd = (md.sparkline_7d && md.sparkline_7d.price) ? md.sparkline_7d.price : [];
          this.btcCache = {
            priceEur: Number(md.current_price.eur),
            priceUsd: Number(md.current_price.usd),
            pct: Number(md.price_change_percentage_24h || 0),
            diffEur: Number(md.price_change_24h_in_currency.eur || 0),
            lowEur: Number(md.low_24h.eur),
            highEur: Number(md.high_24h.eur),
            closes: sparkUsd.filter((_, idx) => idx % 4 === 0).map((v) => v * usdToEur),
            syncTime: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
          };
        } catch (errFallback) {
          btcItems.forEach((inst) => {
            const c = this.getCardEl(inst.id);
            if (c) c.querySelector('[data-role="sync"]').textContent = '⚠️ Réseau';
          });
          return;
        }
      }
    }

    const { priceEur, priceUsd, pct, diffEur, lowEur, highEur, closes, syncTime } = this.btcCache;
    const isUp = pct >= 0;
    const fmtEur = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';

    btcItems.forEach((inst) => {
      const card = this.getCardEl(inst.id);
      if (!card) return;
      card.querySelector('[data-role="price"]').textContent = fmtEur(priceEur);
      card.querySelector('[data-role="usd"]').textContent = 'BTC/EUR • ' + Math.round(priceUsd).toLocaleString('fr-FR') + ' $';
      const chgEl = card.querySelector('[data-role="chg"]');
      chgEl.textContent = (isUp ? '+' : '') + pct.toFixed(2) + ' %';
      chgEl.className = 'fin-change ' + (isUp ? 'chg-up' : 'chg-down');
      card.querySelector('[data-role="low"]').textContent = fmtEur(lowEur);
      card.querySelector('[data-role="high"]').textContent = fmtEur(highEur);
      card.querySelector('[data-role="diff"]').textContent = (diffEur >= 0 ? '+' : '') + fmtEur(diffEur);
      if (closes && closes.length > 1) {
        const min7 = Math.min.apply(null, closes), max7 = Math.max.apply(null, closes);
        card.querySelector('[data-role="range"]').textContent = Math.round(min7).toLocaleString('fr-FR') + '€ – ' + Math.round(max7).toLocaleString('fr-FR') + '€';
        renderSparklineSvg(card.querySelector('[data-role="spark"]'), closes, closes[closes.length - 1] >= closes[0], 'grad_' + inst.id);
      }
      card.querySelector('[data-role="sync"]').textContent = syncTime;
    });
  }

  /* ==================== ANNIVERSAIRES & RENDEZ-VOUS ==================== */
  async fetchRemoteCalendarText(rawUrl) {
    const url = sanitizeUrl(rawUrl);
    const strategies = [
      async () => (await this.fetchWithTimeout(url, 5000)).text(),
      async () => (await (await this.fetchWithTimeout(HTTPS + 'api.allorigins.win/get?disableCache=true&url=' + encodeURIComponent(url), 5500)).json()).contents,
      async () => (await this.fetchWithTimeout(HTTPS + 'corsproxy.io/?url=' + encodeURIComponent(url), 5500)).text(),
      async () => (await this.fetchWithTimeout(HTTPS + 'api.codetabs.com/v1/proxy?quest=' + url, 5500)).text()
    ];
    for (let i = 0; i < strategies.length; i++) {
      try {
        const txt = await pick(strategies, i)();
        if (txt && (txt.indexOf('BEGIN:VCALENDAR') !== -1 || txt.trim().indexOf('[') === 0)) return txt;
      } catch (e) {}
    }
    throw new Error('Agenda inaccessible');
  }

  openBdayModal(instId) {
    this.activeModalInstId = instId;
    const cfg = this.getInstanceCfg(instId, 'birthdays');
    document.getElementById('cfgBdayUrl').value = cfg.url;
    document.getElementById('cfgBdayFilter').value = cfg.filter;
    document.getElementById('cfgBdayManual').value = cfg.manual;
    document.getElementById('bdayModalMsg').textContent = '';
    document.getElementById('bdayModal').style.display = 'flex';
  }
  closeBdayModal() { document.getElementById('bdayModal').style.display = 'none'; }

  async saveBdayConfig() {
    if (!this.activeModalInstId) return;
    this.setInstanceCfg(this.activeModalInstId, {
      url: sanitizeUrl(document.getElementById('cfgBdayUrl').value),
      filter: document.getElementById('cfgBdayFilter').value,
      manual: document.getElementById('cfgBdayManual').value
    });
    document.getElementById('bdayModalMsg').textContent = 'Mise à jour...';
    await this.syncBirthdaysInstance({ id: this.activeModalInstId, type: 'birthdays' });
    this.closeBdayModal();
  }

  cleanBirthdayName(rawTitle) {
    let s = String(rawTitle || '').replace(/\\,/g, ',').replace(/\\;/g, ';').replace(/\\n/g, ' ').trim();
    s = s.replace(/^(anniversaire\s+de\s+|anniversaire\s+d'|anniversaire\s+|birthday\s+of\s+|🎂\s*)/i, '').trim();
    return s.replace(/\s*-\s*anniversaire$/i, '').trim() || rawTitle.trim();
  }

  parseManualBirthdays(text) {
    const list = [];
    String(text || '').split(/\r?\n/).forEach((line) => {
      const m = line.trim().match(/^(\d{1,2})[\/\-](\d{1,2})\s+(.+?)(?:\s+\(?((?:19|20)\d{2})\)?)?$/);
      if (m) {
        const day = Number(pick(m, 1)), month = Number(pick(m, 2)), name = pick(m, 3).trim();
        const year = pick(m, 4) ? Number(pick(m, 4)) : null;
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && name) list.push({ name, day, month, birthYear: year });
      }
    });
    return list;
  }

  parseIcsBirthdays(icsText, filterMode) {
    const unfolded = String(icsText || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, ''), out = [];
    unfolded.split('BEGIN:VEVENT').slice(1).forEach((blk) => {
      const sumMatch = blk.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m);
      const dtMatch = blk.match(/^DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/m);
      if (!sumMatch || !dtMatch) return;
      const rawSummary = pick(sumMatch, 1).trim();
      if (filterMode === 'keyword' && !/anniv|🎂|🎉|birthday|fête/i.test(rawSummary)) return;
      let month = Number(pick(dtMatch, 2)), day = Number(pick(dtMatch, 3));
      if (pick(dtMatch, 4) && pick(dtMatch, 7) === 'Z') {
        const utcD = new Date(Date.UTC(Number(pick(dtMatch, 1)), month - 1, day, Number(pick(dtMatch, 4)), Number(pick(dtMatch, 5)), Number(pick(dtMatch, 6))));
        month = utcD.getMonth() + 1; day = utcD.getDate();
      }
      const yrM = rawSummary.match(/\b((?:19|20)\d{2})\b/);
      out.push({ name: this.cleanBirthdayName(rawSummary.replace(/\(\s*(?:19|20)\d{2}\s*\)/g, '')), day, month, birthYear: yrM ? Number(pick(yrM, 1)) : null });
    });
    return out;
  }

  async syncBirthdaysInstance(inst) {
    const card = this.getCardEl(inst.id);
    if (!card) return;
    const cfg = this.getInstanceCfg(inst.id, 'birthdays');
    const stateEl = card.querySelector('[data-role="state"]');
    let remoteList = this.remoteCalendarCache[inst.id] || [];

    if (cfg.url) {
      stateEl.textContent = '● Synchro';
      try {
        const raw = await this.fetchRemoteCalendarText(cfg.url);
        remoteList = raw.trim().indexOf('[') === 0
          ? JSON.parse(raw).map((it) => ({ name: this.cleanBirthdayName(it.name || it.title || 'Contact'), day: Number(it.day), month: Number(it.month), birthYear: it.year ? Number(it.year) : null }))
          : this.parseIcsBirthdays(raw, cfg.filter);
        this.remoteCalendarCache[inst.id] = remoteList;
        stateEl.textContent = '● OK'; stateEl.style.color = 'var(--green)';
      } catch (e) {
        stateEl.textContent = '⚠️'; stateEl.style.color = 'var(--orange)';
      }
    } else {
      stateEl.textContent = '● Local'; stateEl.style.color = 'var(--muted)';
    }

    const manual = this.parseManualBirthdays(cfg.manual);
    const seen = {}, now = new Date(), today = new Date(now.getFullYear(), now.getMonth(), now.getDate()), list = [];
    remoteList.concat(manual).forEach((item) => {
      if (!item || !item.name || !item.month || !item.day) return;
      const key = item.name.toLowerCase() + '|' + item.month + '-' + item.day;
      if (Reflect.get(seen, key)) return; Reflect.set(seen, key, true);
      let targetYear = today.getFullYear();
      let candidate = new Date(targetYear, item.month - 1, item.day);
      if (item.month === 2 && item.day === 29 && candidate.getMonth() !== 1) candidate = new Date(targetYear, 1, 28);
      if (candidate.getTime() < today.getTime()) {
        targetYear += 1; candidate = new Date(targetYear, item.month - 1, item.day);
        if (item.month === 2 && item.day === 29 && candidate.getMonth() !== 1) candidate = new Date(targetYear, 1, 28);
      }
      const daysUntil = Math.round((candidate.getTime() - today.getTime()) / 86400000);
      const age = (item.birthYear && targetYear > item.birthYear) ? (targetYear - item.birthYear) : null;
      list.push({ name: item.name, dateObj: candidate, daysUntil, age });
    });
    list.sort((a, b) => a.daysUntil - b.daysUntil);

    const hero = card.querySelector('[data-role="hero"]'), wrap = card.querySelector('[data-role="list"]');
    if (!list.length) {
      hero.className = 'bday-hero';
      card.querySelector('[data-role="name"]').textContent = 'Aucun configuré';
      card.querySelector('[data-role="date"]').textContent = '⚙️ pour configurer';
      card.querySelector('[data-role="pill"]').textContent = '--';
      wrap.className = 'bday-empty'; wrap.innerHTML = 'Ajoute tes dates ou un lien .ics via ⚙️';
      return;
    }
    const first = pick(list, 0);
    const sameDay = list.filter((x) => x.daysUntil === first.daysUntil);
    const names = sameDay.map((x) => x.age ? (x.name + ' (' + x.age + ' ans)') : x.name).join(' & ');
    const dStr = first.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    if (first.daysUntil === 0) { hero.className = 'bday-hero bday-today'; card.querySelector('[data-role="kicker"]').textContent = 'Joyeux anniversaire !'; card.querySelector('[data-role="pill"]').textContent = 'JOUR J'; }
    else if (first.daysUntil === 1) { hero.className = 'bday-hero bday-soon'; card.querySelector('[data-role="kicker"]').textContent = 'C\'est demain !'; card.querySelector('[data-role="pill"]').textContent = 'DEMAIN'; }
    else { hero.className = first.daysUntil <= 7 ? 'bday-hero bday-soon' : 'bday-hero'; card.querySelector('[data-role="kicker"]').textContent = 'Prochain anniversaire'; card.querySelector('[data-role="pill"]').textContent = 'J-' + first.daysUntil; }
    card.querySelector('[data-role="name"]').textContent = names;
    card.querySelector('[data-role="date"]').textContent = dStr;

    const others = list.slice(sameDay.length, sameDay.length + 2);
    if (!others.length) { wrap.className = 'bday-empty'; wrap.innerHTML = 'Aucun autre anniversaire proche'; return; }
    wrap.className = 'bday-list';
    wrap.innerHTML = others.map((it) => '<div class="bday-row"><div class="bday-row-left"><span class="bday-row-name">' + it.name + (it.age ? ' (' + it.age + 'a)' : '') + '</span><span class="bday-row-date">' + it.dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + '</span></div><span class="bday-row-tag">J-' + it.daysUntil + '</span></div>').join('');
  }

  openRdvModal(instId) {
    this.activeModalInstId = instId;
    const cfg = this.getInstanceCfg(instId, 'appointments');
    document.getElementById('cfgRdvUrl').value = cfg.url;
    document.getElementById('cfgRdvManual').value = cfg.manual;
    document.getElementById('rdvModalMsg').textContent = '';
    document.getElementById('rdvModal').style.display = 'flex';
  }
  closeRdvModal() { document.getElementById('rdvModal').style.display = 'none'; }

  async saveRdvConfig() {
    if (!this.activeModalInstId) return;
    this.setInstanceCfg(this.activeModalInstId, {
      url: sanitizeUrl(document.getElementById('cfgRdvUrl').value),
      manual: document.getElementById('cfgRdvManual').value
    });
    document.getElementById('rdvModalMsg').textContent = 'Mise à jour...';
    await this.syncAppointmentsInstance({ id: this.activeModalInstId, type: 'appointments' });
    this.closeRdvModal();
  }

  parseManualAppointments(text) {
    const out = [], curYear = new Date().getFullYear();
    String(text || '').split(/\r?\n/).forEach((line) => {
      const m = line.trim().match(/^(\d{1,2})[\/\-](\d{1,2})(?:\s+(\d{1,2})[:h](\d{2}))?\s+([^@]+?)(?:\s*@\s*(.+))?$/i);
      if (!m) return;
      const day = Number(pick(m, 1)), month = Number(pick(m, 2)), hour = pick(m, 3) ? Number(pick(m, 3)) : 9, min = pick(m, 4) ? Number(pick(m, 4)) : 0;
      const title = String(pick(m, 5) || '').trim(), location = String(pick(m, 6) || '').trim();
      if (!title || month < 1 || month > 12 || day < 1 || day > 31) return;
      let dt = new Date(curYear, month - 1, day, hour, min, 0);
      if (dt.getTime() < Date.now() - 3600000) dt = new Date(curYear + 1, month - 1, day, hour, min, 0);
      out.push({ title, dateObj: dt, location });
    });
    return out;
  }

  parseIcsAppointments(icsText) {
    const unfolded = String(icsText || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, ''), out = [];
    unfolded.split('BEGIN:VEVENT').slice(1).forEach((blk) => {
      const sumMatch = blk.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m);
      const dtMatch = blk.match(/^DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/m);
      const locMatch = blk.match(/^LOCATION(?:;[^:]*)?:(.*)$/m);
      if (!sumMatch || !dtMatch) return;
      const y = Number(pick(dtMatch, 1)), m = Number(pick(dtMatch, 2)) - 1, d = Number(pick(dtMatch, 3));
      const hr = pick(dtMatch, 4) ? Number(pick(dtMatch, 4)) : 9, mn = pick(dtMatch, 5) ? Number(pick(dtMatch, 5)) : 0, sc = pick(dtMatch, 6) ? Number(pick(dtMatch, 6)) : 0;
      const dtObj = (pick(dtMatch, 4) && pick(dtMatch, 7) === 'Z') ? new Date(Date.UTC(y, m, d, hr, mn, sc)) : new Date(y, m, d, hr, mn, sc);
      out.push({ title: String(pick(sumMatch, 1) || '').replace(/\\,/g, ',').replace(/\\;/g, ';').trim(), dateObj: dtObj, location: locMatch ? String(pick(locMatch, 1) || '').replace(/\\,/g, ',').trim() : '' });
    });
    return out;
  }

  async syncAppointmentsInstance(inst) {
    const card = this.getCardEl(inst.id);
    if (!card) return;
    const cfg = this.getInstanceCfg(inst.id, 'appointments');
    const stateEl = card.querySelector('[data-role="state"]');
    let remoteList = this.remoteCalendarCache[inst.id] || [];

    if (cfg.url) {
      stateEl.textContent = '● Synchro';
      try {
        const raw = await this.fetchRemoteCalendarText(cfg.url);
        remoteList = raw.trim().indexOf('[') === 0
          ? JSON.parse(raw).map((it) => ({ title: String(it.title || 'RDV'), dateObj: new Date(it.date || it.ts), location: it.location || '' }))
          : this.parseIcsAppointments(raw);
        this.remoteCalendarCache[inst.id] = remoteList;
        stateEl.textContent = '● OK'; stateEl.style.color = 'var(--green)';
      } catch (e) {
        stateEl.textContent = '⚠️'; stateEl.style.color = 'var(--orange)';
      }
    } else {
      stateEl.textContent = '● Local'; stateEl.style.color = 'var(--muted)';
    }

    const manual = this.parseManualAppointments(cfg.manual);
    const now = new Date(), todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), cutoff = Date.now() - 2 * 3600000;
    const upcoming = remoteList.concat(manual)
      .filter((it) => it && it.title && it.dateObj && !isNaN(it.dateObj.getTime()) && it.dateObj.getTime() >= cutoff)
      .sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());

    const hero = card.querySelector('[data-role="hero"]'), wrap = card.querySelector('[data-role="list"]');
    if (!upcoming.length) {
      hero.className = 'rdv-hero';
      card.querySelector('[data-role="kicker"]').textContent = 'Prochain RDV';
      card.querySelector('[data-role="title"]').textContent = 'Aucun rendez-vous';
      card.querySelector('[data-role="meta"]').textContent = '⚙️ pour configurer';
      card.querySelector('[data-role="pill"]').textContent = '--';
      wrap.className = 'rdv-empty'; wrap.innerHTML = 'Ajoute tes rendez-vous via ⚙️';
      return;
    }

    const first = pick(upcoming, 0);
    const daysDiff = Math.round((new Date(first.dateObj.getFullYear(), first.dateObj.getMonth(), first.dateObj.getDate()).getTime() - todayStart) / 86400000);
    const timeStr = first.dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dayStr = first.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

    hero.className = 'rdv-hero' + (daysDiff === 0 ? ' rdv-today' : '');
    card.querySelector('[data-role="kicker"]').textContent = daysDiff === 0 ? 'Aujourd\'hui • ' + timeStr : (daysDiff === 1 ? 'Demain • ' + timeStr : dayStr + ' • ' + timeStr);
    card.querySelector('[data-role="title"]').textContent = first.title;
    card.querySelector('[data-role="meta"]').textContent = first.location ? ('📍 ' + first.location) : dayStr;
    card.querySelector('[data-role="pill"]').textContent = daysDiff === 0 ? 'AUJ.' : (daysDiff === 1 ? 'DEM.' : 'J-' + daysDiff);

    const others = upcoming.slice(1, 3);
    if (!others.length) { wrap.className = 'rdv-empty'; wrap.innerHTML = 'Aucun autre rendez-vous proche'; return; }
    wrap.className = 'rdv-list';
    wrap.innerHTML = others.map((it) => {
      const dDiff = Math.max(0, Math.round((new Date(it.dateObj.getFullYear(), it.dateObj.getMonth(), it.dateObj.getDate()).getTime() - todayStart) / 86400000));
      return '<div class="rdv-row"><div class="rdv-row-left"><span class="rdv-row-time">' + it.dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + it.dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '</span><span class="rdv-row-title">' + it.title + '</span></div><span class="rdv-row-tag">' + (dDiff === 0 ? 'AUJ.' : 'J-' + dDiff) + '</span></div>';
    }).join('');
  }
}
