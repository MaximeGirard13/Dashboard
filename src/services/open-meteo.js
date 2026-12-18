/* Client Open-Meteo (météo, qualité de l'air, géocodage) avec cache mémoire court. */
import { fetchJson } from '../lib/http.js';

const CACHE_MS = 5 * 60 * 1000;
const cache = new Map();

async function cached(url, ms = 12000) {
  const hit = cache.get(url);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.promise;
  const promise = fetchJson(url, ms);
  cache.set(url, { at: Date.now(), promise });
  promise.catch(() => cache.delete(url));
  return promise;
}

const base = (host, loc) => 'https://' + host + '?latitude=' + loc.lat + '&longitude=' + loc.lon
  + '&timezone=' + encodeURIComponent(loc.tz);

export function fetchCurrentAndDaily(loc) {
  return cached(base('api.open-meteo.com/v1/forecast', loc)
    + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,wind_direction_10m'
    + '&minutely_15=precipitation&daily=weather_code,temperature_2m_max,temperature_2m_min,sunrise,sunset&forecast_days=4');
}

export function fetchForecast(loc) {
  return cached(base('api.open-meteo.com/v1/forecast', loc)
    + '&hourly=temperature_2m,weather_code,precipitation_probability'
    + '&daily=temperature_2m_max,temperature_2m_min,wind_speed_10m_max&forecast_days=6');
}

export function fetchHourly(loc) {
  return cached(base('api.open-meteo.com/v1/forecast', loc)
    + '&hourly=temperature_2m,weather_code,precipitation_probability,precipitation,wind_speed_10m,wind_direction_10m&forecast_days=2');
}

export function fetchAirQuality(loc) {
  return cached(base('air-quality-api.open-meteo.com/v1/air-quality', loc)
    + '&current=european_aqi,grass_pollen,birch_pollen,alder_pollen,ragweed_pollen', 10000);
}

export async function geocode(query) {
  const data = await fetchJson('https://geocoding-api.open-meteo.com/v1/search?name='
    + encodeURIComponent(query) + '&count=1&language=fr&format=json', 8000);
  const first = Array.isArray(data?.results) ? data.results[0] : null;
  return first ? { name: first.name, lat: Number(first.latitude), lon: Number(first.longitude), tz: first.timezone || 'Europe/Paris' } : null;
}
