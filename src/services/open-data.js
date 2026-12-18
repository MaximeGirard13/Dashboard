/* Données ouvertes de l'État : calendrier scolaire et prix des carburants. */
import { fetchJson } from '../lib/http.js';

const SCHOOL = 'https://data.education.gouv.fr/api/explore/v2.1/catalog/datasets/fr-en-calendrier-scolaire/records';
const FUEL = 'https://data.economie.gouv.fr/api/explore/v2.1/catalog/datasets/prix-des-carburants-en-france-flux-instantane-v2/records';

export const SCHOOL_ZONES = ['Zone A', 'Zone B', 'Zone C'];

export async function fetchSchoolHolidays(zone, isoToday) {
  const where = 'zones="' + zone + '" AND end_date>="' + isoToday + '"';
  const url = SCHOOL + '?where=' + encodeURIComponent(where)
    + '&select=' + encodeURIComponent('description,start_date,end_date,population')
    + '&order_by=start_date&limit=20';
  return (await fetchJson(url, 10000)).results || [];
}

export const FUELS = [
  ['gazole', 'Gazole'], ['sp95', 'SP95'], ['e10', 'SP95-E10'], ['sp98', 'SP98'], ['e85', 'E85'], ['gplc', 'GPLc']
];

/** Stations dans un rayon (km) autour d'un point, avec le prix du carburant demandé. */
export async function fetchFuelStations(lat, lon, radiusKm, fuel) {
  const key = FUELS.some(([k]) => k === fuel) ? fuel : 'gazole';
  const where = 'within_distance(geom, geom\'POINT(' + Number(lon) + ' ' + Number(lat) + ')\', ' + Number(radiusKm) + 'km) AND ' + key + '_prix is not null';
  const url = FUEL + '?where=' + encodeURIComponent(where)
    + '&select=' + encodeURIComponent('ville,adresse,' + key + '_prix,' + key + '_maj')
    + '&order_by=' + encodeURIComponent(key + '_prix') + '&limit=5';
  return ((await fetchJson(url, 10000)).results || []).map((r) => ({
    city: r.ville || '', address: r.adresse || '', price: Number(r[key + '_prix']), updated: r[key + '_maj'] || null
  })).filter((s) => Number.isFinite(s.price));
}
