/*
 * Reprise des données des anciennes versions (clés localStorage "mi10_*"),
 * pour que la mise à jour vers la PWA ne fasse rien perdre.
 */
import { sanitizeUrl } from '../lib/http.js';
import { sanitizeBirthdays } from './validate.js';

const LEGACY_LAYOUT_KEYS = [
  'mi10_boards_state', 'mi10_multi_boards_v6', 'mi10_multi_boards_v5', 'mi10_multi_boards_v4',
  'mi10_multi_boards_v3', 'mi10_multi_boards_v2', 'mi10_multi_boards_v1'
];

function readJson(storage, key, fallback = null) {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

/** Convertit l'ancien format { widgets: { type: pos } } en { items: [...] }. */
export function normalizePage(page) {
  if (Array.isArray(page.items)) return page;
  const items = Object.entries(page.widgets || {}).filter(([, pos]) => pos).map(([k, pos]) => {
    const type = k === 'airliquide' ? 'stock' : k;
    return {
      id: type, type,
      col: Number(pos.col) || 1, span: Number(pos.span) || 12,
      row: Number(pos.row) || 1, rspan: Number(pos.rspan) || 4
    };
  });
  return {
    id: page.id || 'page_' + Date.now(), title: page.title || 'Page',
    cols: Number(page.cols) || 48, rows: Number(page.rows) || 12, items
  };
}

/** Retourne un état partiel reconstruit depuis les anciennes clés, ou null. */
export function readLegacyState(storage, defaults) {
  let layout = null;
  for (const key of LEGACY_LAYOUT_KEYS) {
    const parsed = readJson(storage, key);
    if (parsed && Array.isArray(parsed.pages) && parsed.pages.length) {
      const pages = parsed.pages.map(normalizePage);
      const activePageId = pages.some((p) => p.id === parsed.activePageId) ? parsed.activePageId : pages[0].id;
      layout = { activePageId, pages };
      break;
    }
  }

  const configs = readJson(storage, 'mi10_instance_configs_v1', {}) || {};
  const cardStyles = readJson(storage, 'mi10_card_styles_v1', {}) || {};

  const oldClk = readJson(storage, 'mi10_clock_cfg_v1');
  if (!configs.clock && oldClk) {
    configs.clock = { title: defaults.city, tz: oldClk.tz || 'Europe/Paris', mode: oldClk.mode || 'standard', scale: Number(oldClk.scale) || 100 };
  }
  if (!configs.analog_clock && storage.getItem('mi10_analog_tz_v1')) {
    configs.analog_clock = { title: 'Mécanique', tz: storage.getItem('mi10_analog_tz_v1') };
  }
  const oldTrash = readJson(storage, 'mi10_trash_config') || readJson(storage, 'mi10_trash_cfg_v1');
  if (!configs.trash && oldTrash) configs.trash = oldTrash;
  const oldLocs = readJson(storage, 'mi10_widget_locations_v1', {}) || {};
  for (const k of ['today', 'forecast', 'airquality', 'banner']) {
    if (oldLocs[k] && !configs[k]) configs[k] = oldLocs[k];
  }
  const oldStock = readJson(storage, 'mi10_stock_cfg_v1');
  if (!configs.stock && oldStock) configs.stock = oldStock;
  if (!configs.shutter && storage.getItem('shelly_ip')) {
    configs.shutter = { ip: storage.getItem('shelly_ip'), openPct: Number(storage.getItem('shutter_open_pct') || '100') };
  }
  if (!configs.birthdays && (storage.getItem('bday_url') || storage.getItem('bday_manual'))) {
    configs.birthdays = {
      url: sanitizeUrl(storage.getItem('bday_url') || ''),
      filter: storage.getItem('bday_filter') || 'all',
      manual: storage.getItem('bday_manual') || ''
    };
  }
  if (!configs.appointments && (storage.getItem('rdv_url') || storage.getItem('rdv_manual'))) {
    configs.appointments = { url: sanitizeUrl(storage.getItem('rdv_url') || ''), manual: storage.getItem('rdv_manual') || '' };
  }

  const font = storage.getItem('mi10_global_font');
  const activeTab = storage.getItem('mi10_active_tab');
  const hasAnything = layout || Object.keys(configs).length || Object.keys(cardStyles).length || font;
  if (!hasAnything) return null;
  return {
    layout,
    configs,
    cardStyles,
    prefs: { ...(font ? { font } : {}), ...(activeTab ? { activeTab } : {}) }
  };
}

/** Format 3 -> 4 : lignes deux fois plus fines, sans changer l'aspect de la page. */
export function doubleRows(page) {
  return {
    ...page,
    rows: Math.min(48, page.rows) * 2, // 48 : ancien maximum
    items: page.items.map((it) => ({ ...it, row: (it.row - 1) * 2 + 1, rspan: it.rspan * 2 }))
  };
}

/** Réunit deux jeux d'anniversaires sans rien perdre (`a` est prioritaire). */
export function mergeBirthdays(a, b) {
  const lines = (a.manual + '\n' + b.manual).split('\n').map((l) => l.trim()).filter(Boolean);
  const extra = b.manual.split('\n').some((l) => l.trim() && !a.manual.split('\n').some((x) => x.trim() === l.trim()));
  return {
    url: a.url || b.url,
    filter: a.url || !b.url ? a.filter : b.filter,
    manual: extra ? [...new Set(lines)].join('\n') : a.manual
  };
}

/** Rassemble les réglages des widgets Anniversaires, autrefois propres à chaque widget. */
export function collectBirthdays(state) {
  const ids = state.pages.flatMap((p) => p.items).filter((it) => it.type === 'birthdays').map((it) => it.id);
  return [...new Set([...ids, 'birthdays'])]
    .map((id) => sanitizeBirthdays(state.configs[id]))
    .reduce(mergeBirthdays, sanitizeBirthdays(null));
}
