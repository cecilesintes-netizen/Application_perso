-- Base de données Mon Budget (Cloudflare D1)
-- Création : npx wrangler d1 execute mon-budget --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS users (
  id          TEXT PRIMARY KEY,
  email       TEXT UNIQUE NOT NULL,
  name        TEXT NOT NULL DEFAULT '',
  pass_hash   TEXT NOT NULL,
  pass_salt   TEXT NOT NULL,
  pin_hash    TEXT NOT NULL,
  pin_salt    TEXT NOT NULL,
  created_at  INTEGER NOT NULL
);

-- Une session = un appareil connecté. Le jeton n'est stocké que haché.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash     TEXT PRIMARY KEY,
  user_id        TEXT NOT NULL,
  created_at     INTEGER NOT NULL,
  expires_at     INTEGER NOT NULL,
  unlocked_until INTEGER NOT NULL DEFAULT 0,
  pin_failures   INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);

-- Toutes les données d'un utilisateur : opérations, comptes, catégories, échéances,
-- objectifs, budgets… Chaque ligne appartient à un seul utilisateur (budgets privés).
CREATE TABLE IF NOT EXISTS items (
  user_id    TEXT NOT NULL,
  kind       TEXT NOT NULL,
  id         TEXT NOT NULL,
  data       TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, kind, id)
);

-- Photos des objectifs (redimensionnées sur le téléphone avant l'envoi).
CREATE TABLE IF NOT EXISTS photos (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  mime       TEXT NOT NULL,
  bytes      BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

-- Limitation des tentatives de connexion.
CREATE TABLE IF NOT EXISTS attempts (
  key          TEXT PRIMARY KEY,
  count        INTEGER NOT NULL,
  window_start INTEGER NOT NULL
);
