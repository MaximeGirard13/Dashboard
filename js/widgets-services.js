function pick(arr, idx) {
  return arr ? Reflect.get(arr, idx) : undefined;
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

function renderSparkline(svgId, values, isPositive) {
  const svg = document.getElementById(svgId);
  if (!svg || !values || values.length < 2) return;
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
  const gradId = svgId + '_grad';
  svg.innerHTML = '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">'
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
    this.onDayRollover = opts.onDayRollover || function() {};
    this.lastRenderedDay = -1;
    this.shPct = Number(localStorage.getItem('shutter_open_pct'));
    if (isNaN(this.shPct)) this.shPct = 100;
    this.shMove = 0;
    this.shTimer = null;
    this.shellyPollDisabled = (window.location.protocol === 'https:');
    this.remoteBirthdays = [];
    this.remoteAppointments = [];
    this.trashCfgKey = 'mi10_trash_config';
    this.weatherCityTarget = 'today';
  }

  migrateLegacySettings() {
    if (!localStorage.getItem(this.trashCfgKey)) {
      const oldTrash = localStorage.getItem('mi10_trash_cfg_v1');
      if (oldTrash) {
        localStorage.setItem(this.trashCfgKey, oldTrash);
      } else if (localStorage.getItem('black_trash_weekday')) {
        localStorage.setItem(this.trashCfgKey, JSON.stringify({
          yellowWeekday: 4,
          yellowWeeks: 2,
          yellowAnchor: '2026-12-10',
          blackWeekday: Number(localStorage.getItem('black_trash_weekday')) || 1,
          blackWeeks: 1,
          blackAnchor: '2026-12-07'
        }));
      }
    }
  }

  init() {
    this.migrateLegacySettings();
    this.applyClockDisplayMode();
    this.updateClocksAndTrash();
    this.updateMarketStatus();
    this.updateShellyStatusText();
    this.updateShutterUI();
    this.renderStockWidget();

    this.fetchWeather();
    this.fetchAirAndPollen();
    this.fetchBitcoin();
    this.syncBirthdays();
    this.syncAppointments();
    if (!this.shellyPollDisabled) this.syncShellyPosition();

    setInterval(() => this.updateClocksAndTrash(), 1000);
    setInterval(() => this.updateMarketStatus(), 60 * 1000);
    setInterval(() => this.fetchBitcoin(), 60 * 1000);
    setInterval(() => { this.fetchWeather(); this.fetchAirAndPollen(); }, 10 * 60 * 1000);
    setInterval(() => this.syncAppointments(), 60 * 60 * 1000);
    setInterval(() => this.syncBirthdays(), 60 * 60 * 1000);
    if (!this.shellyPollDisabled) setInterval(() => this.syncShellyPosition(), 5000);
  }

  async fetchWithTimeout(url, ms) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), ms);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error('HTTP ' + res.status);
      return res;
    } finally {
      clearTimeout(timer);
    }
  }

  /* Horloge numérique + fuseau + modes */
  getClockCfg() {
    try {
      const s = JSON.parse(localStorage.getItem('mi10_clock_cfg_v1') || 'null') || {};
      return { tz: s.
