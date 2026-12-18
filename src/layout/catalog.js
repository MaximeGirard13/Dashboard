/** Onglets du mode portrait (téléphone). */
export const TABS = ['home', 'meteo', 'prev', 'domo', 'fin'];

/** Catalogue des widgets disponibles et de leur taille par défaut. */
export const WIDGET_CATALOG = [
  { type: 'clock',        name: 'Horloge Numérique',      tab: 'home',  span: 6,  rspan: 4, extraClass: 'card-clock' },
  { type: 'analog_clock', name: 'Horloge Mécanique',      tab: 'home',  span: 8,  rspan: 4, extraClass: 'card-analog-clock' },
  { type: 'trash',        name: 'Poubelles (2 bacs)',     tab: 'home',  span: 6,  rspan: 3, extraClass: 'card-trash-widget' },
  { type: 'today',        name: 'Météo & Pluie 1h',       tab: 'meteo', span: 16, rspan: 4, extraClass: 'card-today sky-weather-card' },
  { type: 'forecast',     name: 'Prévisions 4j',          tab: 'meteo', span: 16, rspan: 4, extraClass: 'card-forecast-wide' },
  { type: 'airquality',   name: 'Qualité de l\'Air',      tab: 'meteo', span: 10, rspan: 4, extraClass: 'card-air-widget' },
  { type: 'banner',       name: 'Bandeau Horaire & Vent', tab: 'meteo', span: 42, rspan: 3, extraClass: 'card-mid-banner' },
  { type: 'shutter',      name: 'Volet Shelly',           tab: 'domo',  span: 9,  rspan: 5, extraClass: 'card-shutter' },
  { type: 'stock',        name: 'Action Boursière',       tab: 'fin',   span: 12, rspan: 5, extraClass: 'card-ai' },
  { type: 'bitcoin',      name: 'Bitcoin',                tab: 'fin',   span: 12, rspan: 5, extraClass: 'card-btc' },
  { type: 'birthdays',    name: 'Anniversaires',          tab: 'prev',  span: 15, rspan: 5, extraClass: 'card-bday' },
  { type: 'appointments', name: 'Rendez-vous',            tab: 'prev',  span: 12, rspan: 5, extraClass: 'card-rdv' },
  { type: 'notes',        name: 'Pense-bête / Courses',   tab: 'home',  span: 10, rspan: 5, extraClass: 'card-notes' },
  { type: 'timer',        name: 'Minuteur',               tab: 'home',  span: 8,  rspan: 4, extraClass: 'card-timer' },
  { type: 'countdown',    name: 'Compte à rebours',       tab: 'prev',  span: 8,  rspan: 4, extraClass: 'card-countdown' },
  { type: 'ephemeris',    name: 'Éphéméride & Lune',      tab: 'meteo', span: 10, rspan: 4, extraClass: 'card-ephemeris' },
  { type: 'holidays',     name: 'Vacances & jours fériés', tab: 'prev',  span: 12, rspan: 5, extraClass: 'card-holidays' },
  { type: 'fuel',         name: 'Prix des carburants',    tab: 'fin',   span: 14, rspan: 5, extraClass: 'card-fuel' },
  { type: 'links',        name: 'Liens rapides',          tab: 'domo',  span: 10, rspan: 4, extraClass: 'card-links' }
];

export function catalogEntry(type) {
  return WIDGET_CATALOG.find((c) => c.type === type) || WIDGET_CATALOG[0];
}

export function defaultPages() {
  return [
    {
      id: 'page_1', title: 'Accueil', cols: 48, rows: 12,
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
      id: 'page_2', title: 'Météo & Air', cols: 48, rows: 12,
      items: [
        { id: 'today_p2',      type: 'today',      col: 1,  span: 18, row: 1, rspan: 6 },
        { id: 'forecast_p2',   type: 'forecast',   col: 19, span: 20, row: 1, rspan: 6 },
        { id: 'airquality_p2', type: 'airquality', col: 39, span: 10, row: 1, rspan: 6 },
        { id: 'banner_p2',     type: 'banner',     col: 1,  span: 48, row: 7, rspan: 6 }
      ]
    }
  ];
}
