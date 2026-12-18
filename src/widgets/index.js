/* Registre des widgets : chaque module décrit rendu, rafraîchissement et configuration. */
import clock from './clock.js';
import analogClock from './analog-clock.js';
import trash from './trash.js';
import today from './weather-today.js';
import forecast from './forecast.js';
import airquality from './air-quality.js';
import banner from './banner.js';
import shutter from './shutter.js';
import stock from './stock.js';
import bitcoin from './bitcoin.js';
import birthdays from './birthdays.js';
import appointments from './appointments.js';
import notes from './notes.js';
import countdown from './countdown.js';
import timer from './timer.js';
import ephemeris from './ephemeris.js';
import holidays from './holidays.js';
import fuel from './fuel.js';
import links from './links.js';

/**
 * @typedef {Object} WidgetDef
 * @property {string} type
 * @property {(defaults: object) => object} defaults
 * @property {(cfg: object, defaults: object) => object} [normalize]
 * @property {(card: HTMLElement, inst: object, ctx: object) => void} render
 * @property {(card: HTMLElement, inst: object, ctx: object, opts?: object) => any} [refresh]
 * @property {(card: HTMLElement, inst: object, ctx: object, now: Date) => void} [tick]
 * @property {(inst: object, ctx: object, card: HTMLElement) => void} [configure]
 * @property {(inst: object) => void} [dispose]
 * @property {number} [refreshEvery]
 */

/** @type {Record<string, WidgetDef>} */
export const WIDGETS = Object.fromEntries(
  [clock, analogClock, trash, today, forecast, airquality, banner, shutter, stock, bitcoin, birthdays, appointments,
    notes, countdown, timer, ephemeris, holidays, fuel, links]
    .map((w) => [w.type, w])
);
