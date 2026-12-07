import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { mkdirSync } from "node:fs";
import { config } from "./config.js";

mkdirSync(config.dataDir, { recursive: true });

export const db = new DatabaseSync(config.dbFile);
db.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;");

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id            INTEGER PRIMARY KEY,
    name          TEXT NOT NULL,
    email         TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone         TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role          TEXT NOT NULL CHECK (role IN ('customer', 'owner', 'admin')),
    plus_until    TEXT,
    created_at    TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS movies (
    id           INTEGER PRIMARY KEY,
    title        TEXT NOT NULL,
    language     TEXT NOT NULL DEFAULT '',
    runtime      INTEGER NOT NULL DEFAULT 0,
    certificate  TEXT NOT NULL DEFAULT 'U/A',
    genre        TEXT NOT NULL DEFAULT '',
    synopsis     TEXT NOT NULL DEFAULT '',
    poster       TEXT,
    status       TEXT NOT NULL DEFAULT 'now' CHECK (status IN ('now', 'soon')),
    release_date TEXT
  );

  CREATE TABLE IF NOT EXISTS theatres (
    id       INTEGER PRIMARY KEY,
    owner_id INTEGER NOT NULL REFERENCES users(id),
    name     TEXT NOT NULL,
    city     TEXT NOT NULL,
    area     TEXT NOT NULL DEFAULT '',
    screens  INTEGER NOT NULL DEFAULT 1,
    currency TEXT NOT NULL DEFAULT 'INR'
  );

  CREATE TABLE IF NOT EXISTS shows (
    id         INTEGER PRIMARY KEY,
    theatre_id INTEGER NOT NULL REFERENCES theatres(id) ON DELETE CASCADE,
    movie_id   INTEGER NOT NULL REFERENCES movies(id) ON DELETE CASCADE,
    screen     INTEGER NOT NULL,
    slot       TEXT NOT NULL,
    UNIQUE (theatre_id, screen, slot)
  );

  CREATE TABLE IF NOT EXISTS bookings (
    id         INTEGER PRIMARY KEY,
    ref        TEXT NOT NULL UNIQUE,
    user_id    INTEGER NOT NULL REFERENCES users(id),
    show_id    INTEGER REFERENCES shows(id) ON DELETE SET NULL,
    movie_id   INTEGER REFERENCES movies(id) ON DELETE SET NULL,
    theatre_id INTEGER REFERENCES theatres(id) ON DELETE SET NULL,
    movie_title   TEXT NOT NULL,
    theatre_name  TEXT NOT NULL,
    screen     INTEGER NOT NULL,
    show_date  TEXT NOT NULL,
    slot       TEXT NOT NULL,
    seats      TEXT NOT NULL,
    subtotal   INTEGER NOT NULL,
    discount   INTEGER NOT NULL DEFAULT 0,
    fee        INTEGER NOT NULL DEFAULT 0,
    total      INTEGER NOT NULL,
    currency   TEXT NOT NULL DEFAULT 'INR',
    status     TEXT NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'cancelled')),
    checked_in_at TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );

  CREATE TABLE IF NOT EXISTS booked_seats (
    booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    show_id    INTEGER NOT NULL,
    show_date  TEXT NOT NULL,
    seat       TEXT NOT NULL,
    PRIMARY KEY (show_id, show_date, seat)
  );

  -- Seats someone is in the middle of paying for. Rows past expires_at (epoch ms) are ignored and swept.
  CREATE TABLE IF NOT EXISTS seat_holds (
    show_id    INTEGER NOT NULL,
    show_date  TEXT NOT NULL,
    seat       TEXT NOT NULL,
    user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    PRIMARY KEY (show_id, show_date, seat)
  );

  CREATE TABLE IF NOT EXISTS notices (
    id         INTEGER PRIMARY KEY,
    title      TEXT NOT NULL,
    body       TEXT NOT NULL,
    audience   TEXT NOT NULL CHECK (audience IN ('everyone', 'customers', 'plus', 'owners')),
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Older demo databases (rupees as whole numbers, no check-in column) can't be patched in place.
const hasColumn = (table: string, col: string) => (db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[]).some((c) => c.name === col);
if (!hasColumn("theatres", "currency") || !hasColumn("bookings", "checked_in_at")) {
  throw new Error("This database is from an older version of Ticketflix. Run `npm run reset-db` and start again.");
}

type Params = SQLInputValue[];

export function one<T>(sql: string, ...params: Params): T | undefined {
  return db.prepare(sql).get(...params) as T | undefined;
}

export function all<T>(sql: string, ...params: Params): T[] {
  return db.prepare(sql).all(...params) as T[];
}

export function run(sql: string, ...params: Params) {
  const r = db.prepare(sql).run(...params);
  return { id: Number(r.lastInsertRowid), changes: Number(r.changes) };
}

export function transaction<T>(fn: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const result = fn();
    db.exec("COMMIT");
    return result;
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }
}
