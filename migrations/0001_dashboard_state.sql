-- État synchronisé du dashboard (une ligne par profil ; "main" par défaut).
CREATE TABLE IF NOT EXISTS dashboard_state (
  id          TEXT PRIMARY KEY,
  data        TEXT    NOT NULL,          -- JSON : pages, configs, styles, police
  updated_at  INTEGER NOT NULL,          -- horodatage client (ms) de la dernière modification
  saved_at    INTEGER NOT NULL           -- horodatage serveur (ms)
);
