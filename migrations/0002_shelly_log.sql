-- Journal des commandes envoyées aux volets Shelly (les 500 dernières sont conservées).
CREATE TABLE IF NOT EXISTS shelly_log (
  id      INTEGER PRIMARY KEY AUTOINCREMENT,
  at      INTEGER NOT NULL,   -- horodatage (ms)
  device  TEXT    NOT NULL,   -- clé du volet (ex. "salon")
  action  TEXT    NOT NULL,   -- open / close / stop / position N
  ip      TEXT    NOT NULL,
  ok      INTEGER NOT NULL    -- 1 si Shelly Cloud a accepté la commande
);
