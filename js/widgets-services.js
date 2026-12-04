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
      return { tz: s.tz || 'Europe/Paris', mode: s.mode || 'standard' };
    } catch (e) {
      return { tz: 'Europe/Paris', mode: 'standard' };
    }
  }

  applyClockDisplayMode() {
    const cfg = this.getClockCfg();
    const card = document.querySelector('.card-clock');
    if (card) card.setAttribute('data-clock-mode', cfg.mode);
    const shortTz = (cfg.tz.split('/')[1] || cfg.tz).replace('_', ' ');
    const badge = document.getElementById('clockTzBadge');
    const sub = document.getElementById('clockTzSub');
    if (badge) badge.textContent = shortTz;
    if (sub) sub.textContent = cfg.tz;
  }

  openClockModal() {
    const cfg = this.getClockCfg();
    document.getElementById('cfgClockTz').value = cfg.tz;
    document.getElementById('cfgClockMode').value = cfg.mode;
    document.getElementById('clockModal').style.display = 'flex';
  }

  closeClockModal() { document.getElementById('clockModal').style.display = 'none'; }

  saveClockConfig() {
    const cfg = {
      tz: document.getElementById('cfgClockTz').value || 'Europe/Paris',
      mode: document.getElementById('cfgClockMode').value || 'standard'
    };
    localStorage.setItem('mi10_clock_cfg_v1', JSON.stringify(cfg));
    this.applyClockDisplayMode();
    this.closeClockModal();
    this.updateClocksAndTrash();
  }

  /* Horloge mécanique + fuseau */
  getAnalogTz() {
    return localStorage.getItem('mi10_analog_tz_v1') || 'Europe/Paris';
  }

  openAnalogModal() {
    document.getElementById('cfgAnalogTz').value = this.getAnalogTz();
    document.getElementById('analogModal').style.display = 'flex';
  }

  closeAnalogModal() { document.getElementById('analogModal').style.display = 'none'; }

  saveAnalogConfig() {
    localStorage.setItem('mi10_analog_tz_v1', document.getElementById('cfgAnalogTz').value || 'Europe/Paris');
    this.closeAnalogModal();
    this.updateClocksAndTrash();
  }

  /* Poubelles 2 bacs */
  getTrashConfig() {
    const def = {
      yellowWeekday: 4, yellowWeeks: 2, yellowAnchor: '2026-12-10',
      blackWeekday: 1, blackWeeks: 1, blackAnchor: '2026-12-07'
    };
    try {
      const s = JSON.parse(localStorage.getItem(this.trashCfgKey) || 'null') || {};
      return {
        yellowWeekday: (typeof s.yellowWeekday === 'number') ? s.yellowWeekday : def.yellowWeekday,
        yellowWeeks: Math.max(1, Math.min(4, Number(s.yellowWeeks) || def.yellowWeeks)),
        yellowAnchor: s.yellowAnchor || def.yellowAnchor,
        blackWeekday: (typeof s.blackWeekday === 'number') ? s.blackWeekday : def.blackWeekday,
        blackWeeks: Math.max(1, Math.min(4, Number(s.blackWeeks) || def.blackWeeks)),
        blackAnchor: s.blackAnchor || def.blackAnchor
      };
    } catch (e) {
      return def;
    }
  }

  openTrashModal() {
    const cfg = this.getTrashConfig();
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
    const cfg = {
      yellowWeekday: Number(document.getElementById('cfgYellowWeekday').value) || 0,
      yellowWeeks: Math.max(1, Math.min(4, Number(document.getElementById('cfgYellowWeeks').value) || 1)),
      yellowAnchor: document.getElementById('cfgYellowAnchor').value || '2026-12-10',
      blackWeekday: Number(document.getElementById('cfgBlackWeekday').value) || 0,
      blackWeeks: Math.max(1, Math.min(4, Number(document.getElementById('cfgBlackWeeks').value) || 1)),
      blackAnchor: document.getElementById('cfgBlackAnchor').value || '2026-12-07'
    };
    localStorage.setItem(this.trashCfgKey, JSON.stringify(cfg));
    this.closeTrashModal();
    this.updateClocksAndTrash();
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

  formatTrashBadge(d) { return d === 0 ? 'JOUR J' : (d === 1 ? 'DEMAIN' : 'J-' + d); }
  formatFreq(w) { return (Number(w) || 1) === 1 ? '1x / sem.' : 'Toutes les ' + w + ' sem.'; }

  updateClocksAndTrash() {
    const now = new Date();
    const clkCfg = this.getClockCfg();

    const parts = new Intl.DateTimeFormat('fr-FR', {
      timeZone: clkCfg.tz, weekday: 'short', day: 'numeric', month: 'short',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(now);
    const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';

    document.getElementById('hm').textContent = g('hour') + ':' + g('minute');
    document.getElementById('sec').textContent = g('second');
    document.getElementById('fullDate').textContent = (g('weekday') + ' ' + g('day') + ' ' + g('month')).trim();

    const aTz = this.getAnalogTz();
    const aParts = new Intl.DateTimeFormat('en-GB', {
      timeZone: aTz, hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
    }).formatToParts(now);
    const aG = (t) => (aParts.find((p) => p.type === t) || {}).value || '0';
    const ah = Number(aG('hour')) % 12;
    const am = Number(aG('minute'));
    const as = Number(aG('second'));

    const hHand = document.getElementById('analogHourHand');
    const mHand = document.getElementById('analogMinHand');
    const sHand = document.getElementById('analogSecHand');
    if (hHand) hHand.style.transform = 'rotate(' + ((ah + am / 60) * 30).toFixed(1) + 'deg)';
    if (mHand) mHand.style.transform = 'rotate(' + ((am + as / 60) * 6).toFixed(1) + 'deg)';
    if (sHand) sHand.style.transform = 'rotate(' + (as * 6).toFixed(1) + 'deg)';

    const shortATz = (aTz.split('/')[1] || aTz).replace('_', ' ');
    document.getElementById('analogTzLabel').textContent = shortATz;
    document.getElementById('analogDigitalSub').textContent = String(aG('hour')).padStart(2, '0') + ':' + String(am).padStart(2, '0') + ' • ' + shortATz;

    const wf = document.getElementById('windowFrame');
    if (wf) {
      const localHour = now.getHours();
      wf.className = (localHour >= 7 && localHour < 19) ? 'window-frame' : 'window-frame night';
    }

    const tCfg = this.getTrashConfig();
    const yPass = this.computeNextBinPass(now, tCfg.yellowWeekday, tCfg.yellowWeeks, tCfg.yellowAnchor);
    const bPass = this.computeNextBinPass(now, tCfg.blackWeekday, tCfg.blackWeeks, tCfg.blackAnchor);

    const yZone = document.getElementById('trashYellowZone');
    if (yZone) {
      document.getElementById('trashYellowDate').textContent = yPass.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      document.getElementById('trashYellowFreq').textContent = this.formatFreq(tCfg.yellowWeeks);
      document.getElementById('trashYellowPill').textContent = this.formatTrashBadge(yPass.daysUntil);
      yZone.className = 'trash-zone trash-zone-yellow' + (yPass.daysUntil <= 1 ? ' trash-zone-urgent' : '');
    }

    const bZone = document.getElementById('trashBlackZone');
    if (bZone) {
      document.getElementById('trashBlackDate').textContent = bPass.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
      document.getElementById('trashBlackFreq').textContent = this.formatFreq(tCfg.blackWeeks);
      document.getElementById('trashBlackPill').textContent = this.formatTrashBadge(bPass.daysUntil);
      bZone.className = 'trash-zone trash-zone-black' + (bPass.daysUntil <= 1 ? ' trash-zone-urgent' : '');
    }

    if (this.lastRenderedDay !== -1 && this.lastRenderedDay !== now.getDate()) this.onDayRollover();
    this.lastRenderedDay = now.getDate();
  }

  /* Ville configurable par widget météo / air */
  getLocationForWidget(wId) {
    try {
      const map = JSON.parse(localStorage.getItem('mi10_widget_locations_v1') || '{}') || {};
      const entry = Reflect.get(map, wId);
      if (entry && typeof entry.lat === 'number' && typeof entry.lon === 'number') {
        return {
          name: entry.name || this.defaultCity,
          lat: entry.lat,
          lon: entry.lon,
          tz: entry.tz || 'Europe/Paris'
        };
      }
    } catch (e) {}
    return { name: this.defaultCity, lat: this.defaultLat, lon: this.defaultLon, tz: 'Europe/Paris' };
  }

  setLocationForWidget(wId, locObj) {
    let map = {};
    try { map = JSON.parse(localStorage.getItem('mi10_widget_locations_v1') || '{}') || {}; } catch (e) { map = {}; }
    Reflect.set(map, wId, locObj);
    localStorage.setItem('mi10_widget_locations_v1', JSON.stringify(map));
  }

  openWeatherCityModal(wId) {
    this.weatherCityTarget = wId || 'today';
    const curLoc = this.getLocationForWidget(this.weatherCityTarget);
    const labelMap = { today: 'Météo & Pluie 1h', forecast: 'Prévisions 4j', airquality: 'Qualité de l\'air', banner: 'Bandeau horaire' };
    document.getElementById('weatherCityModalTarget').textContent = Reflect.get(labelMap, this.weatherCityTarget) || 'Météo';
    document.getElementById('cfgWeatherCityInput').value = curLoc.name || '';
    document.getElementById('weatherCityStatus').textContent = '';
    document.getElementById('weatherCityModal').style.display = 'flex';
  }

  closeWeatherCityModal() { document.getElementById('weatherCityModal').style.display = 'none'; }

  async saveWeatherCity() {
    const query = document.getElementById('cfgWeatherCityInput').value.trim();
    const statusEl = document.getElementById('weatherCityStatus');
    if (!query) return;
    statusEl.textContent = 'Recherche de la ville...';
    try {
      const geoRes = await this.fetchWithTimeout('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(query) + '&count=1&language=fr&format=json', 6000);
      const geoData = await geoRes.json();
      const first = geoData && Array.isArray(geoData.results) ? pick(geoData.results, 0) : null;
      if (!first) {
        statusEl.textContent = 'Ville introuvable.';
        return;
      }
      const locObj = {
        name: first.name,
        lat: Number(first.latitude),
        lon: Number(first.longitude),
        tz: first.timezone || 'Europe/Paris'
      };
      this.setLocationForWidget(this.weatherCityTarget, locObj);
      this.closeWeatherCityModal();
      if (this.weatherCityTarget === 'airquality') {
        await this.fetchAirAndPollen();
      } else {
        await this.fetchWeather();
      }
    } catch (e) {
      statusEl.textContent = 'Erreur de recherche.';
    }
  }

  async fetchWeather() {
    const locToday = this.getLocationForWidget('today');
    const locForecast = this.getLocationForWidget('forecast');
    const locBanner = this.getLocationForWidget('banner');

    document.getElementById('todayCityTitle').textContent = 'Météo • ' + locToday.name;
    document.getElementById('forecastCityTitle').textContent = 'Prévisions 4j • ' + locForecast.name;
    document.getElementById('bannerCityTitle').textContent = 'Horaires & vent • ' + locBanner.name + ' (jusqu\'à minuit demain)';

    try {
      const urlToday = 'https://api.open-meteo.com/v1/forecast?latitude=' + locToday.lat + '&longitude=' + locToday.lon
        + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m'
        + '&minutely_15=precipitation'
        + '&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset'
        + '&timezone=' + encodeURIComponent(locToday.tz) + '&forecast_days=4';

      const resT = await this.fetchWithTimeout(urlToday, 8000);
      const dataT = await resT.json();
      const c = dataT.current;
      const d = dataT.daily;
      const cur = getWeatherInfo(c.weather_code, false);

      document.getElementById('tempNow').textContent = Math.round(c.temperature_2m) + '°';
      document.getElementById('weatherIcon').textContent = cur.icon;
      document.getElementById('skyCondText').textContent = cur.label + ' • Ress. ' + Math.round(c.apparent_temperature) + '°';
      document.getElementById('skyWindHum').textContent = '💨 ' + Math.round(c.wind_speed_10m) + ' km/h ' + degToCompass(c.wind_direction_10m) + ' • 💧 ' + Math.round(c.relative_humidity_2m) + '%';

      let skyCols = '';
      for (let i = 0; i < 4; i++) {
        const dayStr = pick(d.time, i);
        if (!dayStr) continue;
        const dObj = new Date(dayStr + 'T12:00:00');
        const dShort = i === 0 ? 'Auj.' : dObj.toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
        skyCols += '<div class="sky-day-col"><span class="sky-day-label">' + dShort + '</span><span class="sky-day-ico">' + getWeatherInfo(pick(d.weather_code, i), false).icon + '</span>'
          + '<div class="sky-day-temps"><span class="sky-t-max">' + Math.round(pick(d.temperature_2m_max, i)) + '°</span><span class="sky-t-min">' + Math.round(pick(d.temperature_2m_min, i)) + '°</span></div></div>';
      }
      document.getElementById('skyDaysGrid').innerHTML = skyCols;

      const nowMs = Date.now() - 15 * 60000;
      let idx = dataT.minutely_15.time.findIndex((t) => new Date(t).getTime() >= nowMs);
      if (idx < 0) idx = 0;
      const slots = [0, 1, 2, 3].map((i) => pick(dataT.minutely_15.precipitation, idx + i) || 0);
      const totalRain = slots.reduce((a, b) => a + b, 0);
      document.getElementById('rainSummary').textContent = totalRain > 0 ? ('🌧️ ' + totalRain.toFixed(1) + ' mm/1h') : '✅ Sec 1h';
      const labels = ['+15m', '+30m', '+45m', '+60m'];
      document.getElementById('rainBars').innerHTML = slots.map((v, i) => '<span>' + pick(labels, i) + ' ' + v.toFixed(1) + '</span>').join('');

      const sr = String(pick(d.sunrise, 0) || '').split('T')[1] || '--:--';
      const ss = String(pick(d.sunset, 0) || '').split('T')[1] || '--:--';
      document.getElementById('sunTimes').textContent = '🌅' + sr + ' 🌇' + ss;
    } catch (e) {}

    try {
      const urlF = 'https://api.open-meteo.com/v1/forecast?latitude=' + locForecast.lat + '&longitude=' + locForecast.lon
        + '&hourly=temperature_2m,weather_code,precipitation_probability'
        + '&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max'
        + '&timezone=' + encodeURIComponent(locForecast.tz) + '&forecast_days=6';
      const resF = await this.fetchWithTimeout(urlF, 8000);
      const dataF = await resF.json();
      const dF = dataF.daily;
      const hF = dataF.hourly;

      let mmsHtml = '';
      for (let i = 1; i <= 4; i++) {
        const dayStr = pick(dF.time, i);
        if (!dayStr) continue;
        const dDate = new Date(dayStr + 'T12:00:00');
        const dName = i === 1 ? 'Demain' : dDate.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric' });
        const tMin = Math.round(pick(dF.temperature_2m_min, i));
        const tMax = Math.round(pick(dF.temperature_2m_max, i));
        const windMax = Math.round(pick(dF.wind_speed_10m_max, i) || 0);
        const windCls = windMax >= 45 ? 'mms-day-wind wind-strong' : 'mms-day-wind';

        const mkSlot = (hStr, isNight) => {
          const idxH = hF.time ? hF.time.indexOf(dayStr + 'T' + hStr + ':00') : -1;
          if (idxH === -1) return '<div class="mms-slot"><span class="mms-ico">⛅</span><span class="mms-temp">--°</span><span class="mms-rain dry">💧0%</span></div>';
          const ico = getWeatherInfo(pick(hF.weather_code, idxH), isNight).icon;
          const tmp = Math.round(pick(hF.temperature_2m, idxH));
          const rn = Math.round(pick(hF.precipitation_probability, idxH) || 0);
          return '<div class="mms-slot"><span class="mms-ico">' + ico + '</span><span class="mms-temp">' + tmp + '°</span><span class="' + (rn >= 20 ? 'mms-rain' : 'mms-rain dry') + '">💧' + rn + '%</span></div>';
        };

        mmsHtml += '<div class="mms-row"><div class="mms-day"><span class="mms-day-name">' + dName + '</span><span class="mms-day-extremes">' + tMin + '°/<strong>' + tMax + '°</strong></span><span class="' + windCls + '">💨 ' + windMax + ' km/h</span></div>'
          + mkSlot('09', false) + mkSlot('14', false) + mkSlot('20', true) + '</div>';
      }
      document.getElementById('forecastMms').innerHTML = mmsHtml;
    } catch (e) {}

    try {
      const urlB = 'https://api.open-meteo.com/v1/forecast?latitude=' + locBanner.lat + '&longitude=' + locBanner.lon
        + '&hourly=temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m'
        + '&timezone=' + encodeURIComponent(locBanner.tz) + '&forecast_days=2';
      const resB = await this.fetchWithTimeout(urlB, 8000);
      const dataB = await resB.json();
      const hB = dataB.hourly || {};
      const hTimes = hB.time || [];
      const nowObj = new Date();
      let startIdx = hTimes.findIndex((t) => new Date(t).getTime() >= nowObj.getTime());
      if (startIdx < 0) startIdx = 0;

      const todayKey = formatLocalDayKeyInTz(nowObj, locBanner.tz);
      const tomorrowObj = new Date(nowObj.getTime() + 24 * 3600000);
      const tomorrowKey = formatLocalDayKeyInTz(tomorrowObj, locBanner.tz);

      let midHtml = '', midCount = 0;
      for (let i = startIdx; i < hTimes.length; i++) {
        const dtStr = String(pick(hTimes, i) || '');
        const partsDt = dtStr.split('T');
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
        const rainCls = (rainMm > 0 || probVal >= 25) ? 'mid-rain' : 'mid-rain dry';
        const windCls = windSpeed >= 40 ? 'mid-wind wind-strong' : 'mid-wind';

        midHtml += '<div class="mid-slot' + (isTomorrow ? ' tomorrow-slot' : '') + '">'
          + '<div class="mid-top-line"><span class="mid-day">' + (isTomorrow ? 'Dem' : 'Auj') + '</span><span class="mid-hour">' + String(hourNum).padStart(2, '0') + 'h</span></div>'
          + '<div class="mid-ico-temp"><span class="mid-ico">' + wInfo.icon + '</span><span class="mid-temp">' + ((typeof tempVal === 'number') ? Math.round(tempVal) + '°' : '--°') + '</span></div>'
          + '<span class="' + rainCls + '">' + rainTxt + '</span>'
          + '<span class="' + windCls + '">💨' + windSpeed + ' ' + windDir + '</span></div>';
        midCount += 1;
      }
      document.getElementById('midHourlyStrip').innerHTML = midHtml || 'Aucune donnée horaire';
      document.getElementById('midBannerInfo').textContent = 'Jusqu\'à minuit demain • ' + midCount + 'h';
    } catch (e) {}
  }

  /* Widget Qualité de l'air dédié (CORRIGÉ : sans mot-clé "function") */
  async fetchAirAndPollen() {
    const locAir = this.getLocationForWidget('airquality');
    document.getElementById('airCityTitle').textContent = 'Air • ' + locAir.name;
    try {
      const url = 'https://air-quality-api.open-meteo.com/v1/air-quality?latitude=' + locAir.lat + '&longitude=' + locAir.lon
        + '&current=european_aqi,grass_pollen,birch_pollen,alder_pollen,ragweed_pollen&timezone=' + encodeURIComponent(locAir.tz);
      const res = await this.fetchWithTimeout(url, 8000);
      const c = (await res.json()).current;
      const aqi = Math.round(c.european_aqi || 0);
      const badge = document.getElementById('aqiBadge');
      let label = 'Bon', color = '#4ade80';
      if (aqi > 20) { label = 'Correct'; color = '#a3e635'; }
      if (aqi > 40) { label = 'Moyen'; color = '#facc15'; }
      if (aqi > 60) { label = 'Mauvais'; color = '#fb923c'; }
      if (aqi > 80) { label = 'Tr. mauvais'; color = '#f87171'; }
      badge.textContent = label;
      badge.style.background = color + '22';
      badge.style.color = color;
      document.getElementById('aqiScoreNum').textContent = 'IQA ' + aqi;

      const pollens = [
        { short: 'Gram.', val: c.grass_pollen }, { short: 'Boul.', val: c.birch_pollen },
        { short: 'Aulne', val: c.alder_pollen }, { short: 'Ambr.', val: c.ragweed_pollen }
      ];
      document.getElementById('pollenDedicatedGrid').innerHTML = pollens.map((p) => {
        const v = p.val ? Math.round(p.val) : 0;
        const lvl = v === 0 ? 'Nul' : v < 15 ? 'Bas' : v < 50 ? 'Mod.' : 'Fort';
        const col = v === 0 ? 'var(--muted)' : v < 15 ? 'var(--green)' : v < 50 ? 'var(--yellow)' : 'var(--red)';
        return '<div class="p-chip"><span>' + p.short + '</span><strong style="color:' + col + '">' + lvl + '</strong></div>';
      }).join('');
    } catch (e) {}
  }

  /* Action boursière sélectionnable */
  getStockConfig() {
    try {
      const s = JSON.parse(localStorage.getItem('mi10_stock_cfg_v1') || 'null') || {};
      return {
        preset: s.preset || 'EURONEXT:AI|Air Liquide',
        customSymbol: s.customSymbol || ''
      };
    } catch (e) {
      return { preset: 'EURONEXT:AI|Air Liquide', customSymbol: '' };
    }
  }

  getActiveStockSymbolAndName() {
    const cfg = this.getStockConfig();
    if (cfg.preset === 'CUSTOM|Action perso' && cfg.customSymbol) {
      return { symbol: cfg.customSymbol.trim().toUpperCase(), name: cfg.customSymbol.trim().toUpperCase() };
    }
    const parts = String(cfg.preset || 'EURONEXT:AI|Air Liquide').split('|');
    return { symbol: pick(parts, 0) || 'EURONEXT:AI', name: pick(parts, 1) || 'Action' };
  }

  renderStockWidget() {
    const info = this.getActiveStockSymbolAndName();
    document.getElementById('stockWidgetTitle').textContent = info.name + ' • ' + info.symbol.split(':').pop();
    const container = document.getElementById('tvStockContainer');
    if (!container) return;
    container.innerHTML = '';

    const widgetDiv = document.createElement('div');
    widgetDiv.className = 'tradingview-widget-container__widget';
    widgetDiv.style.width = '100%';
    widgetDiv.style.height = '100%';

    const script = document.createElement('script');
    script.type = 'text/javascript';
    script.src = 'https://s3.tradingview.com/external-embedding/embed-widget-mini-symbol-overview.js';
    script.async = true;
    script.textContent = JSON.stringify({
      symbol: info.symbol,
      width: '100%',
      height: '100%',
      locale: 'fr',
      dateRange: '1D',
      colorTheme: 'dark',
      isTransparent: true,
      autosize: true,
      largeChartUrl: '',
      chartOnly: false,
      noTimeScale: false
    });

    container.appendChild(widgetDiv);
    container.appendChild(script);
    this.updateMarketStatus();
  }

  openStockPickerModal() {
    const cfg = this.getStockConfig();
    document.getElementById('cfgStockPreset').value = cfg.preset;
    document.getElementById('cfgStockCustomSymbol').value = cfg.customSymbol;
    document.getElementById('stockPickerModal').style.display = 'flex';
  }

  closeStockPickerModal() { document.getElementById('stockPickerModal').style.display = 'none'; }

  saveStockPicker() {
    const cfg = {
      preset: document.getElementById('cfgStockPreset').value,
      customSymbol: document.getElementById('cfgStockCustomSymbol').value.trim()
    };
    localStorage.setItem('mi10_stock_cfg_v1', JSON.stringify(cfg));
    this.closeStockPickerModal();
    this.renderStockWidget();
  }

  updateMarketStatus() {
    const el = document.getElementById('marketSessionStatus');
    if (!el) return;
    const info = this.getActiveStockSymbolAndName();
    const isUs = info.symbol.indexOf('NASDAQ:') === 0 || info.symbol.indexOf('NYSE:') === 0;
    const tz = isUs ? 'America/New_York' : 'Europe/Paris';
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(new Date());
    const g = (t) => (parts.find((p) => p.type === t) || {}).value || '';
    const wd = g('weekday');
    const mins = Number(g('hour')) * 60 + Number(g('minute'));
    const openMins = isUs ? 570 : 540;
    const closeMins = isUs ? 960 : 1050;
    const isOpen = wd !== 'Sat' && wd !== 'Sun' && mins >= openMins && mins <= closeMins;
    el.textContent = isOpen ? '● Ouvert' : '● Fermé';
    el.style.color = isOpen ? 'var(--green)' : 'var(--muted)';
  }

  /* Volet Shelly */
  updateShutterUI() {
    this.shPct = Math.max(0, Math.min(100, this.shPct));
    const rounded = Math.round(this.shPct);
    const curtain = document.getElementById('shutterCurtain');
    const vFill = document.getElementById('shutterVFill');
    if (curtain) {
      curtain.style.height = (100 - this.shPct).toFixed(1) + '%';
      curtain.className = this.shMove !== 0 ? 'shutter-curtain moving' : 'shutter-curtain';
    }
    if (vFill) vFill.style.height = rounded + '%';
    document.getElementById('shutterPctText').textContent = rounded + ' %';
    document.getElementById('shutterSubHint').textContent = 'Ouvert ' + rounded + '%';
    const lbl = document.getElementById('shutterLabel');
    if (this.shMove === 1) lbl.textContent = '▲ Ouverture';
    else if (this.shMove === -1) lbl.textContent = '▼ Fermeture';
    else if (this.shPct >= 98) lbl.textContent = '☀️ Ouvert';
    else if (this.shPct <= 2) lbl.textContent = '🌙 Fermé';
    else lbl.textContent = '■ Mi-course';
  }

  setShutterDirection(dir) {
    this.shMove = dir;
    if (this.shTimer) { clearInterval(this.shTimer); this.shTimer = null; }
    this.updateShutterUI();
    if (this.shMove !== 0) {
      const step = (100 / 320) * this.shMove;
      this.shTimer = setInterval(() => {
        this.shPct += step;
        if (this.shPct >= 100) { this.shPct = 100; this.shMove = 0; clearInterval(this.shTimer); this.shTimer = null; }
        else if (this.shPct <= 0) { this.shPct = 0; this.shMove = 0; clearInterval(this.shTimer); this.shTimer = null; }
        localStorage.setItem('shutter_open_pct', String(Math.round(this.shPct)));
        this.updateShutterUI();
      }, 100);
    }
  }

  updateShellyStatusText() {
    const ip = localStorage.getItem('shelly_ip');
    const el = document.getElementById('shellyStatus');
    if (el) el.textContent = ip ? 'Shelly prêt' : '⚙️ pour régler le Shelly';
  }

  configureShelly() {
    const ip = prompt('Adresse IP locale du Shelly Plus 2PM :', localStorage.getItem('shelly_ip') || '192.168.1.');
    if (ip && ip.trim()) {
      localStorage.setItem('shelly_ip', ip.trim());
      this.updateShellyStatusText();
      if (window.location.protocol !== 'https:') { this.shellyPollDisabled = false; this.syncShellyPosition(); }
    }
  }

  async syncShellyPosition() {
    if (this.shellyPollDisabled) return;
    const ip = localStorage.getItem('shelly_ip');
    if (!ip) return;
    try {
      const res = await this.fetchWithTimeout('http://' + ip + '/rpc/Cover.GetStatus?id=0', 2500);
      const data = await res.json();
      if (typeof data.current_pos === 'number') {
        this.shPct = Math.max(0, Math.min(100, data.current_pos));
        localStorage.setItem('shutter_open_pct', String(Math.round(this.shPct)));
        if (data.state === 'opening' && this.shMove !== 1) this.setShutterDirection(1);
        else if (data.state === 'closing' && this.shMove !== -1) this.setShutterDirection(-1);
        else if (data.state !== 'opening' && data.state !== 'closing') {
          if (this.shMove !== 0) this.setShutterDirection(0);
          else this.updateShutterUI();
        }
      }
    } catch (e) { this.shellyPollDisabled = true; }
  }

  async controlShelly(action) {
    if (action === 'Open') this.setShutterDirection(1);
    else if (action === 'Close') this.setShutterDirection(-1);
    else this.setShutterDirection(0);

    const ip = localStorage.getItem('shelly_ip');
    if (!ip) { this.configureShelly(); return; }
    const el = document.getElementById('shellyStatus');
    if (el) el.textContent = 'Envoi : ' + action + '...';
    try {
      await fetch('http://' + ip + '/rpc/Cover.' + action + '?id=0', { mode: 'no-cors', cache: 'no-store' });
      if (el) el.textContent = '✅ "' + action + '" (' + new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + ')';
    } catch (e) { if (el) el.textContent = '❌ Erreur connexion'; }
  }

  /* Bitcoin */
  async fetchBitcoin() {
    try {
      const [tEurRes, tUsdRes, kRes] = await Promise.all([
        this.fetchWithTimeout('https://api.binance.com/api/v3/ticker/24hr?symbol=BTCEUR', 6000),
        this.fetchWithTimeout('https://api.binance.com/api/v3/ticker/price?symbol=BTCUSDT', 6000),
        this.fetchWithTimeout('https://api.binance.com/api/v3/klines?symbol=BTCEUR&interval=4h&limit=42', 6000)
      ]);
      const tEur = await tEurRes.json(); const tUsd = await tUsdRes.json(); const klines = await kRes.json();
      const price = Number(tEur.lastPrice); const pct = Number(tEur.priceChangePercent); const diffEur = Number(tEur.priceChange);
      const isUp = pct >= 0;
      const fmtEur = (n) => Math.round(n).toLocaleString('fr-FR') + ' €';

      document.getElementById('btcPrice').textContent = fmtEur(price);
      document.getElementById('btcUsdSub').textContent = 'BTC/EUR • ' + Math.round(Number(tUsd.price)).toLocaleString('fr-FR') + ' $';
      const chgEl = document.getElementById('btcChange');
      chgEl.textContent = (isUp ? '+' : '') + pct.toFixed(2) + ' %';
      chgEl.className = 'fin-change ' + (isUp ? 'chg-up' : 'chg-down');
      document.getElementById('btcLow').textContent = fmtEur(Number(tEur.lowPrice));
      document.getElementById('btcHigh').textContent = fmtEur(Number(tEur.highPrice));
      document.getElementById('btcDiffEur').textContent = (diffEur >= 0 ? '+' : '') + fmtEur(diffEur);

      const closes = klines.map((k) => Number(pick(k, 4)));
      if (closes.length > 1) {
        const min7 = Math.min.apply(null, closes); const max7 = Math.max.apply(null, closes);
        document.getElementById('btcRange7d').textContent = Math.round(min7).toLocaleString('fr-FR') + '€ – ' + Math.round(max7).toLocaleString('fr-FR') + '€';
        renderSparkline('btcSpark', closes, closes[closes.length - 1] >= closes[0]);
      }
      document.getElementById('btcSyncTime').textContent = new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    } catch (e) { document.getElementById('btcSyncTime').textContent = '⚠️ Erreur'; }
  }

  /* Agendas Anniversaires & Rendez-vous */
  async fetchRemoteCalendarText(url) {
    const strategies = [
      async () => (await this.fetchWithTimeout(url, 5000)).text(),
      async () => {
        const r = await this.fetchWithTimeout('https://api.allorigins.win/get?disableCache=true&url=' + encodeURIComponent(url), 5500);
        return (await r.json()).contents;
      },
      async () => (await this.fetchWithTimeout('https://corsproxy.io/?url=' + encodeURIComponent(url), 5500)).text(),
      async () => (await this.fetchWithTimeout('https://api.codetabs.com/v1/proxy?quest=' + url, 5500)).text()
    ];
    for (let i = 0; i < strategies.length; i++) {
      try {
        const txt = await pick(strategies, i)();
        if (txt && (txt.indexOf('BEGIN:VCALENDAR') !== -1 || txt.trim().indexOf('[') === 0)) return txt;
      } catch (e) {}
    }
    throw new Error('Agenda inaccessible');
  }

  openBdayModal() {
    document.getElementById('cfgBdayUrl').value = localStorage.getItem('bday_url') || '';
    document.getElementById('cfgBdayFilter').value = localStorage.getItem('bday_filter') || 'all';
    document.getElementById('cfgBdayManual').value = localStorage.getItem('bday_manual') || '';
    document.getElementById('bdayModalMsg').textContent = '';
    document.getElementById('bdayModal').style.display = 'flex';
  }
  closeBdayModal() { document.getElementById('bdayModal').style.display = 'none'; }
  async saveBdayConfig() {
    localStorage.setItem('bday_url', document.getElementById('cfgBdayUrl').value.trim());
    localStorage.setItem('bday_filter', document.getElementById('cfgBdayFilter').value);
    localStorage.setItem('bday_manual', document.getElementById('cfgBdayManual').value);
    document.getElementById('bdayModalMsg').textContent = 'Mise à jour...';
    await this.syncBirthdays();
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
        const day = Number(pick(m, 1)); const month = Number(pick(m, 2));
        const name = pick(m, 3).trim(); const year = pick(m, 4) ? Number(pick(m, 4)) : null;
        if (month >= 1 && month <= 12 && day >= 1 && day <= 31 && name) list.push({ name, day, month, birthYear: year });
      }
    });
    return list;
  }

  parseIcsBirthdays(icsText, filterMode) {
    const unfolded = String(icsText || '').replace(/\r\n[ \t]/g, '').replace(/\n[ \t]/g, '');
    const out = [];
    unfolded.split('BEGIN:VEVENT').slice(1).forEach((blk) => {
      const sumMatch = blk.match(/^SUMMARY(?:;[^:]*)?:(.*)$/m);
      const dtMatch = blk.match(/^DTSTART(?:;[^:]*)?:(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})(Z)?)?/m);
      if (!sumMatch || !dtMatch) return;
      const rawSummary = pick(sumMatch, 1).trim();
      if (filterMode === 'keyword' && !/anniv|🎂|🎉|birthday|fête/i.test(rawSummary)) return;
      let month = Number(pick(dtMatch, 2)); let day = Number(pick(dtMatch, 3));
      if (pick(dtMatch, 4) && pick(dtMatch, 7) === 'Z') {
        const utcD = new Date(Date.UTC(Number(pick(dtMatch, 1)), month - 1, day, Number(pick(dtMatch, 4)), Number(pick(dtMatch, 5)), Number(pick(dtMatch, 6))));
        month = utcD.getMonth() + 1; day = utcD.getDate();
      }
      const yrM = rawSummary.match(/\b((?:19|20)\d{2})\b/);
      out.push({ name: this.cleanBirthdayName(rawSummary.replace(/\(\s*(?:19|20)\d{2}\s*\)/g, '')), day, month, birthYear: yrM ? Number(pick(yrM, 1)) : null });
    });
    return out;
  }

  async syncBirthdays() {
    const cached = localStorage.getItem('bday_remote_cache');
    if (cached && !this.remoteBirthdays.length) { try { this.remoteBirthdays = JSON.parse(cached); } catch (e) {} }
    this.renderBirthdays();
    const url = (localStorage.getItem('bday_url') || '').trim();
    const filter = localStorage.getItem('bday_filter') || 'all';
    const stateEl = document.getElementById('bdaySyncState');
    if (!url) { if (stateEl) { stateEl.textContent = '● Local'; stateEl.style.color = 'var(--muted)'; } return; }
    if (stateEl) stateEl.textContent = '● Synchro';
    try {
      const raw = await this.fetchRemoteCalendarText(url);
      this.remoteBirthdays = raw.trim().indexOf('[') === 0
        ? JSON.parse(raw).map((it) => ({ name: this.cleanBirthdayName(it.name || it.title || 'Contact'), day: Number(it.day), month: Number(it.month), birthYear: it.year ? Number(it.year) : null }))
        : this.parseIcsBirthdays(raw, filter);
      localStorage.setItem('bday_remote_cache', JSON.stringify(this.remoteBirthdays));
      if (stateEl) { stateEl.textContent = '● OK'; stateEl.style.color = 'var(--green)'; }
      this.renderBirthdays();
    } catch (e) {
      if (stateEl) { stateEl.textContent = cached ? '● Cache' : '⚠️'; stateEl.style.color = cached ? 'var(--yellow)' : 'var(--orange)'; }
    }
  }

  renderBirthdays() {
    const manual = this.parseManualBirthdays(localStorage.getItem('bday_manual') || '');
    const seen = {}; const now = new Date(); const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const list = [];
    this.remoteBirthdays.concat(manual).forEach((item) => {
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
    const hero = document.getElementById('bdayHero'), wrap = document.getElementById('bdayListWrap');
    if (!list.length) {
      if (hero) hero.className = 'bday-hero';
      document.getElementById('bdayHeroName').textContent = 'Aucun configuré';
      document.getElementById('bdayHeroDate').textContent = '⚙️ pour lier l\'agenda';
      document.getElementById('bdayHeroPill').textContent = '--';
      if (wrap) { wrap.className = 'bday-empty'; wrap.innerHTML = 'Ajoute tes dates ou un lien .ics via ⚙️'; }
      return;
    }
    const first = pick(list, 0);
    const sameDay = list.filter((x) => x.daysUntil === first.daysUntil);
    const names = sameDay.map((x) => x.age ? (x.name + ' (' + x.age + ' ans)') : x.name).join(' & ');
    const dStr = first.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
    if (first.daysUntil === 0) { hero.className = 'bday-hero bday-today'; document.getElementById('bdayHeroKicker').textContent = 'Joyeux anniversaire !'; document.getElementById('bdayHeroPill').textContent = 'JOUR J'; }
    else if (first.daysUntil === 1) { hero.className = 'bday-hero bday-soon'; document.getElementById('bdayHeroKicker').textContent = 'C\'est demain !'; document.getElementById('bdayHeroPill').textContent = 'DEMAIN'; }
    else { hero.className = first.daysUntil <= 7 ? 'bday-hero bday-soon' : 'bday-hero'; document.getElementById('bdayHeroKicker').textContent = 'Prochain anniversaire'; document.getElementById('bdayHeroPill').textContent = 'J-' + first.daysUntil; }
    document.getElementById('bdayHeroName').textContent = names; document.getElementById('bdayHeroDate').textContent = dStr;
    const others = list.slice(sameDay.length, sameDay.length + 2);
    if (!others.length) { wrap.className = 'bday-empty'; wrap.innerHTML = 'Aucun autre anniversaire proche'; return; }
    wrap.className = 'bday-list';
    wrap.innerHTML = others.map((it) => '<div class="bday-row"><div class="bday-row-left"><span class="bday-row-name">' + it.name + (it.age ? ' (' + it.age + 'a)' : '') + '</span><span class="bday-row-date">' + it.dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + '</span></div><span class="bday-row-tag">J-' + it.daysUntil + '</span></div>').join('');
  }

  openRdvModal() {
    document.getElementById('cfgRdvUrl').value = localStorage.getItem('rdv_url') || '';
    document.getElementById('cfgRdvManual').value = localStorage.getItem('rdv_manual') || '';
    document.getElementById('rdvModalMsg').textContent = '';
    document.getElementById('rdvModal').style.display = 'flex';
  }
  closeRdvModal() { document.getElementById('rdvModal').style.display = 'none'; }
  async saveRdvConfig() {
    localStorage.setItem('rdv_url', document.getElementById('cfgRdvUrl').value.trim());
    localStorage.setItem('rdv_manual', document.getElementById('cfgRdvManual').value);
    document.getElementById('rdvModalMsg').textContent = 'Mise à jour...';
    await this.syncAppointments();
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

  async syncAppointments() {
    const cached = localStorage.getItem('rdv_remote_cache');
    if (cached && !this.remoteAppointments.length) {
      try { this.remoteAppointments = JSON.parse(cached).map((x) => ({ title: x.title, dateObj: new Date(x.ts), location: x.location || '' })); } catch (e) {}
    }
    this.renderAppointments();
    const url = (localStorage.getItem('rdv_url') || '').trim();
    const stateEl = document.getElementById('rdvSyncState');
    if (!url) { if (stateEl) { stateEl.textContent = '● Local'; stateEl.style.color = 'var(--muted)'; } return; }
    if (stateEl) stateEl.textContent = '● Synchro';
    try {
      const raw = await this.fetchRemoteCalendarText(url);
      this.remoteAppointments = raw.trim().indexOf('[') === 0
        ? JSON.parse(raw).map((it) => ({ title: String(it.title || 'RDV'), dateObj: new Date(it.date || it.ts), location: it.location || '' }))
        : this.parseIcsAppointments(raw);
      localStorage.setItem('rdv_remote_cache', JSON.stringify(this.remoteAppointments.map((x) => ({ title: x.title, ts: x.dateObj.getTime(), location: x.location }))));
      if (stateEl) { stateEl.textContent = '● OK'; stateEl.style.color = 'var(--green)'; }
      this.renderAppointments();
    } catch (e) {
      if (stateEl) { stateEl.textContent = cached ? '● Cache' : '⚠️'; stateEl.style.color = cached ? 'var(--yellow)' : 'var(--orange)'; }
    }
  }

  renderAppointments() {
    const manual = this.parseManualAppointments(localStorage.getItem('rdv_manual') || '');
    const now = new Date(), todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime(), cutoff = Date.now() - 2 * 3600000;
    const upcoming = this.remoteAppointments.concat(manual)
      .filter((it) => it && it.title && it.dateObj && !isNaN(it.dateObj.getTime()) && it.dateObj.getTime() >= cutoff)
      .sort((a, b) => a.dateObj.getTime() - b.dateObj.getTime());

    const hero = document.getElementById('rdvHero'), wrap = document.getElementById('rdvListWrap');
    if (!upcoming.length) {
      if (hero) hero.className = 'rdv-hero';
      document.getElementById('rdvHeroKicker').textContent = 'Prochain RDV';
      document.getElementById('rdvHeroTitle').textContent = 'Aucun rendez-vous';
      document.getElementById('rdvHeroMeta').textContent = '⚙️ pour ajouter ou lier un agenda';
      document.getElementById('rdvHeroPill').textContent = '--';
      if (wrap) { wrap.className = 'rdv-empty'; wrap.innerHTML = 'Ajoute tes rendez-vous via ⚙️'; }
      return;
    }

    const first = pick(upcoming, 0);
    const daysDiff = Math.round((new Date(first.dateObj.getFullYear(), first.dateObj.getMonth(), first.dateObj.getDate()).getTime() - todayStart) / 86400000);
    const timeStr = first.dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    const dayStr = first.dateObj.toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });

    if (hero) hero.className = 'rdv-hero' + (daysDiff === 0 ? ' rdv-today' : '');
    document.getElementById('rdvHeroKicker').textContent = daysDiff === 0 ? 'Aujourd\'hui • ' + timeStr : (daysDiff === 1 ? 'Demain • ' + timeStr : dayStr + ' • ' + timeStr);
    document.getElementById('rdvHeroTitle').textContent = first.title;
    document.getElementById('rdvHeroMeta').textContent = first.location ? ('📍 ' + first.location) : dayStr;
    document.getElementById('rdvHeroPill').textContent = daysDiff === 0 ? 'AUJ.' : (daysDiff === 1 ? 'DEM.' : 'J-' + daysDiff);

    const others = upcoming.slice(1, 3);
    if (!others.length) { wrap.className = 'rdv-empty'; wrap.innerHTML = 'Aucun autre rendez-vous proche'; return; }
    wrap.className = 'rdv-list';
    wrap.innerHTML = others.map((it) => {
      const dDiff = Math.max(0, Math.round((new Date(it.dateObj.getFullYear(), it.dateObj.getMonth(), it.dateObj.getDate()).getTime() - todayStart) / 86400000));
      return '<div class="rdv-row"><div class="bday-row-left"><span class="rdv-row-time">' + it.dateObj.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) + ' ' + it.dateObj.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) + '</span><span class="rdv-row-title">' + it.title + '</span></div><span class="rdv-row-tag">' + (dDiff === 0 ? 'AUJ.' : 'J-' + dDiff) + '</span></div>';
    }).join('');
  }
}
