import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

/** Default database location; override with STT_DB_PATH. */
export function resolveDbPath(): string {
  return process.env.STT_DB_PATH ?? path.join(process.cwd(), 'data', 'skill-token-tracker.db');
}

interface Migration {
  version: number;
  apply: (db: DatabaseSync) => void;
}

function readSchema(): string {
  return fs.readFileSync(path.join(process.cwd(), 'src/persistence/schema.sql'), 'utf8');
}

/** Ordered list; append new versions here. `schema.sql` is version 1. */
const MIGRATIONS: Migration[] = [
  { version: 1, apply: (db) => db.exec(readSchema()) },
  {
    version: 2,
    apply: (db) => db.exec(`
      CREATE TABLE pending_session_builds (session_id TEXT PRIMARY KEY);
      INSERT OR IGNORE INTO pending_session_builds SELECT DISTINCT session_id FROM source_files;
    `),
  },
];

function userVersion(db: DatabaseSync): number {
  const row = db.prepare('PRAGMA user_version').get();
  const value = row ? Object.values(row)[0] : 0;
  return typeof value === 'number' ? value : 0;
}

export function migrate(db: DatabaseSync): void {
  let current = userVersion(db);
  for (const migration of MIGRATIONS) {
    if (migration.version <= current) continue;
    migration.apply(db);
    db.exec(`PRAGMA user_version = ${migration.version}`);
    current = migration.version;
  }
}

/** Opens (and creates) a database file, applying pending migrations. ':memory:' is allowed. */
export function openDatabase(dbPath: string): DatabaseSync {
  if (dbPath !== ':memory:') fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  migrate(db);
  db.exec('PRAGMA busy_timeout = 5000');
  db.exec('PRAGMA foreign_keys = ON');
  return db;
}

const globalForDb = globalThis as unknown as { __sttDb?: DatabaseSync };

/** Process-wide singleton (survives Next dev hot reload). */
export function getDb(): DatabaseSync {
  if (!globalForDb.__sttDb) globalForDb.__sttDb = openDatabase(resolveDbPath());
  return globalForDb.__sttDb;
}

/** Runs `fn` in one immediate transaction; rolls back and rethrows on error. Not re-entrant. */
export function withTransaction<T>(db: DatabaseSync, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE');
  try {
    const result = fn();
    db.exec('COMMIT');
    return result;
  } catch (error) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // connection already rolled back
    }
    throw error;
  }
}
