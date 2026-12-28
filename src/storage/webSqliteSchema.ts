/**
 * @license
 * SPDX-License-Identifier: AGPL-3.0-or-later
 *
 * PART 1 — FOR HUMANS: Knows every column the local database has gained since the first release, and adds the missing ones on open.
 * PART 2 — FOR AI / DEVELOPERS:
 *
 * The schema half of `src/storage/webSqliteAdapter.ts`, moved verbatim: the schema version, the
 * forward-only `ALTER TABLE ... ADD COLUMN` ladder and its parser, `applySchemaMigrations`,
 * `readSqliteUserVersion` and the newer-build guard. The adapter re-exports every public name, so no
 * call site moved and the migration order is untouched.
 */
import type { Database } from 'sql.js';
import { assertSchemaNotFromFuture } from '../domain/models';
import { PEDIGREE_SQLITE_SCHEMA } from './sqliteSchema';

export const SQLITE_SCHEMA_VERSION = 20;

/** Tables the migration-failure rescue streams out, in this order, when no snapshot can be read. */
const SALVAGE_TABLE_NAMES = ['animals', 'species_profiles'] as const;


const ALTER_TABLE_ADD_COLUMN_RE =
  /^ALTER TABLE\s+([a-zA-Z_][a-zA-Z0-9_]*)\s+ADD COLUMN\s+([a-zA-Z_][a-zA-Z0-9_]*)\b/i;

/**
 * Every column the schema has grown since the first shipped database, in the order it was added.
 * They live outside the migration so a forward-only test can rebuild an older table shape and prove
 * these same statements put it back.
 */
const alterTable = (table: string, columns: readonly string[]): string[] =>
  columns.map((column) => `ALTER TABLE ${table} ADD COLUMN ${column};`);

const ALTER_STATEMENTS: readonly string[] = [
    ...alterTable('workspace_settings', [
      "custom_colors_json TEXT NOT NULL DEFAULT '{}'",
      "image_optimization_preset TEXT NOT NULL DEFAULT 'balanced'",
      "extra_settings_json TEXT NOT NULL DEFAULT '{}'",
      "currency_code TEXT NOT NULL DEFAULT 'USD'",
    ]),
    ...alterTable('species_profiles', [
      "sort_order INTEGER NOT NULL DEFAULT 0",
      "default_animal_prefix TEXT NOT NULL DEFAULT ''",
      "preferred_unit TEXT NOT NULL DEFAULT ''",
      "memo_text TEXT NOT NULL DEFAULT ''",
      "memo_updated_at TEXT NOT NULL DEFAULT ''",
      "maturity_days INTEGER NOT NULL DEFAULT 0",
      "junior_age_months INTEGER NOT NULL DEFAULT 0",
      "breed_overrides_json TEXT NOT NULL DEFAULT '[]'",
      "target_weight_curve_json TEXT NOT NULL DEFAULT '[]'",
      "crossbreed_json TEXT NOT NULL DEFAULT '{}'",
    ]),
    ...alterTable('animals', [
      "archived INTEGER NOT NULL DEFAULT 0",
      "needs_attention INTEGER NOT NULL DEFAULT 0",
      "ignored_conflicts_json TEXT NOT NULL DEFAULT '[]'",
      "suspected_carrier_of_json TEXT NOT NULL DEFAULT '[]'",
      "confirmed_carrier_of_json TEXT NOT NULL DEFAULT '[]'",
      "cleared_carrier_of_json TEXT NOT NULL DEFAULT '[]'",
      "rufus_level TEXT NOT NULL DEFAULT ''",
      "ownership_type TEXT NOT NULL DEFAULT 'Owned'",
      "culled INTEGER NOT NULL DEFAULT 0",
      "cull_date_iso TEXT NOT NULL DEFAULT ''",
      "cull_reason TEXT NOT NULL DEFAULT ''",
      "cull_kind TEXT NOT NULL DEFAULT ''",
      "deceased_date_iso TEXT NOT NULL DEFAULT ''",
      "death_cause TEXT NOT NULL DEFAULT ''",
      "sold_date_iso TEXT NOT NULL DEFAULT ''",
      "sale_price_cents INTEGER NOT NULL DEFAULT 0",
      "purchase_cost_cents INTEGER NOT NULL DEFAULT 0",
      "buyer_name TEXT NOT NULL DEFAULT ''",
      "for_sale INTEGER NOT NULL DEFAULT 0",
      "asking_price_cents INTEGER NOT NULL DEFAULT 0",
      "sale_notes TEXT NOT NULL DEFAULT ''",
      "deleted_at_iso TEXT NOT NULL DEFAULT ''",
    ]),
    ...alterTable('breedings', [
      "service_fee_cents INTEGER NOT NULL DEFAULT 0",
      "service_fee_direction TEXT NOT NULL DEFAULT 'none'",
      "ultrasound_date_iso TEXT NOT NULL DEFAULT ''",
      "ultrasound_result TEXT NOT NULL DEFAULT ''",
      "ultrasound_fetal_count INTEGER NOT NULL DEFAULT 0",
      "ultrasound_projected_due_iso TEXT NOT NULL DEFAULT ''",
      "litter_weight_milestones_json TEXT NOT NULL DEFAULT '[]'",
    ]),
    ...alterTable('care_logs', [
      "medication_name TEXT NOT NULL DEFAULT ''",
      "dosage TEXT NOT NULL DEFAULT ''",
      "administration_route TEXT NOT NULL DEFAULT ''",
      "withdrawal_days INTEGER NOT NULL DEFAULT 0",
      "withdrawal_clear_date_iso TEXT NOT NULL DEFAULT ''",
      "body_condition_score REAL NOT NULL DEFAULT 0",
      "famacha_score INTEGER NOT NULL DEFAULT 0",
      "fecal_egg_count INTEGER NOT NULL DEFAULT 0",
      "ultrasound_result TEXT NOT NULL DEFAULT ''",
      "ultrasound_fetal_count INTEGER NOT NULL DEFAULT 0",
    ]),
    ...alterTable('animals', [
      "offloaded_cold_key TEXT NOT NULL DEFAULT ''",
      "offloaded_at_iso TEXT NOT NULL DEFAULT ''",
    ]),
    ...alterTable('cages', [
      "unit_type TEXT NOT NULL DEFAULT ''",
      "feed_lot_name TEXT NOT NULL DEFAULT ''",
      "feed_stock_remaining REAL NOT NULL DEFAULT 0",
      "feed_stock_unit TEXT NOT NULL DEFAULT ''",
      "daily_ration_note TEXT NOT NULL DEFAULT ''",
      "feed_low_threshold REAL NOT NULL DEFAULT 0",
      "maintenance_interval_days INTEGER NOT NULL DEFAULT 0",
      "maintenance_task_label TEXT NOT NULL DEFAULT ''",
      "last_maintenance_date_iso TEXT NOT NULL DEFAULT ''",
    ]),
    ...alterTable('shows', ["results_json TEXT NOT NULL DEFAULT '[]'"]),
    ...alterTable('workspace_tasks', [
      "start_date_iso TEXT NOT NULL DEFAULT ''",
      "assignee_zone TEXT NOT NULL DEFAULT ''",
    ]),
    ...alterTable('species_profiles', ["ear_number_uniqueness TEXT NOT NULL DEFAULT 'Sex'"]),
    ...alterTable('animals', [
      "needs_fix_later INTEGER NOT NULL DEFAULT 0",
      "weaned_date_iso TEXT NOT NULL DEFAULT ''",
    ]),
    ...alterTable('breedings', [
      "weaned_date_iso TEXT NOT NULL DEFAULT ''",
      "palpation_date_iso TEXT NOT NULL DEFAULT ''",
      "palpation_result TEXT NOT NULL DEFAULT ''",
    ]),
    ...alterTable('species_profiles', ["record_stillborn_offspring INTEGER NOT NULL DEFAULT 0"]),
    ...alterTable('care_logs', ["body_condition_scale INTEGER NOT NULL DEFAULT 0"]),
    ...alterTable('animals', ["extra_json TEXT NOT NULL DEFAULT '{}'"]),
];

export interface SqliteSchemaAlterColumn {
  table: string;
  column: string;
  ddl: string;
}

/** The same statements, parsed, so tests can rebuild a pre-column table shape without a second list. */
export const SQLITE_SCHEMA_ALTER_COLUMNS: readonly SqliteSchemaAlterColumn[] =
  ALTER_STATEMENTS.flatMap((ddl) => {
    const match = ALTER_TABLE_ADD_COLUMN_RE.exec(ddl.trim());
    return match ? [{ table: match[1].toLowerCase(), column: match[2].toLowerCase(), ddl }] : [];
  });

export function applySchemaMigrations(
  db: Database,
  options?: { force?: boolean }
): boolean {
  const tableColumnsCache = new Map<string, Set<string>>();
  const getTableColumns = (tableName: string): Set<string> => {
    let cols = tableColumnsCache.get(tableName);
    if (!cols) {
      cols = new Set<string>();
      const pragmaStmt = db.prepare(`PRAGMA table_info(${tableName});`);
      try {
        while (pragmaStmt.step()) {
          const row = pragmaStmt.getAsObject() as { name?: unknown };
          if (typeof row.name === 'string' && row.name) {
            cols.add(row.name.toLowerCase());
          }
        }
      } finally {
        pragmaStmt.free();
      }
      tableColumnsCache.set(tableName, cols);
    }
    return cols;
  };

  const currentVersion = readSqliteUserVersion(db);
  if (!options?.force && currentVersion >= SQLITE_SCHEMA_VERSION) {
    if (currentVersion === SQLITE_SCHEMA_VERSION) {
      const taskCols = getTableColumns('workspace_tasks');
      if (taskCols.size > 0 && !taskCols.has('assignee_zone')) {
        db.run("ALTER TABLE workspace_tasks ADD COLUMN assignee_zone TEXT NOT NULL DEFAULT '';");
        taskCols.add('assignee_zone');
        return true;
      }
    }
    return false;
  }

  let inTransaction = false;
  try {
    db.run('BEGIN TRANSACTION;');
    inTransaction = true;

    // Schema v10 renamed the two tables that still carried the old content word. The rename runs
    // before the DDL: `CREATE TABLE IF NOT EXISTS workspace_*` would otherwise leave the legacy
    // rows in a table nothing reads, which looks exactly like a wiped herd.
    const renameLegacyTable = (from: string, to: string): void => {
      if (getTableColumns(from).size === 0 || getTableColumns(to).size > 0) return;
      db.run(`ALTER TABLE ${from} RENAME TO ${to};`);
      tableColumnsCache.delete(from);
      tableColumnsCache.delete(to);
    };
    renameLegacyTable('barn_settings', 'workspace_settings');
    renameLegacyTable('barn_tasks', 'workspace_tasks');
    const settingsColumns = getTableColumns('workspace_settings');
    if (settingsColumns.has('barn_name') && !settingsColumns.has('workspace_name')) {
      db.run('ALTER TABLE workspace_settings RENAME COLUMN barn_name TO workspace_name;');
      tableColumnsCache.delete('workspace_settings');
    }

    // v14 renamed the offloaded key column. A v13 database still carries the earlier spelling while
    // every SELECT and INSERT of this build names the new one, so the link is moved before any read.
    // The old name is found by shape (`offloaded_*_key`) because the retired word lives in exactly one
    // constant, in `storage/coldStoreMigration.ts`; `offloaded_at_iso` does not end in `_key`.
    const animalColumns = getTableColumns('animals');
    const previousKeyColumn = [...animalColumns].find(
      (column) => column.startsWith('offloaded_') && column.endsWith('_key') && column !== 'offloaded_cold_key'
    );
    if (previousKeyColumn) {
      db.run(`ALTER TABLE animals RENAME COLUMN "${previousKeyColumn.replace(/"/g, '""')}" TO offloaded_cold_key;`);
      // The DDL below clears this cache before the ALTER pass reads it again.
    }

    db.run(PEDIGREE_SQLITE_SCHEMA);
    // The rename pass above inspected tables that may not have existed yet, so the column cache is
    // stale now that the DDL has created them; a stale empty set would re-add an existing column.
    tableColumnsCache.clear();

    for (const stmt of ALTER_STATEMENTS) {
      const match = ALTER_TABLE_ADD_COLUMN_RE.exec(stmt.trim());
      if (match) {
        const tableName = match[1];
        const colName = match[2].toLowerCase();
        const existingCols = getTableColumns(tableName);
        if (existingCols.has(colName)) continue;
        db.run(stmt);
        existingCols.add(colName);
      } else {
        db.run(stmt);
      }
    }

    // A settings row written before v10 still carries the old primary key; the mapper reads either,
    // but the row itself moves so a fresh insert cannot create a second settings row.
    db.run("UPDATE workspace_settings SET id = 'workspace_settings' WHERE id = 'barn_settings';");

    db.run(`PRAGMA user_version = ${SQLITE_SCHEMA_VERSION};`);
    db.run('COMMIT;');
    inTransaction = false;
    return true;
  } catch (err) {
    if (inTransaction) {
      try {
        db.run('ROLLBACK;');
      } catch {
        // Ignore rollback failure if SQLite already rolled back
      }
    }
    throw err;
  }
}

export function readSqliteUserVersion(db: Database): number {
  try {
    const stmt = db.prepare('PRAGMA user_version;');
    try {
      if (stmt.step()) {
        const row = stmt.getAsObject() as { user_version?: unknown };
        const val = Number(row.user_version);
        return Number.isFinite(val) ? val : 0;
      }
    } finally {
      stmt.free();
    }
  } catch {
    // Ignore PRAGMA query failure
  }
  return 0;
}

/** A database stamped by a newer build has columns this build cannot see; refuse it, intact. */
export function assertDatabaseNotFromFuture(db: Database): void {
  assertSchemaNotFromFuture(readSqliteUserVersion(db), 'database', SQLITE_SCHEMA_VERSION);
}

/**
 * What makes a SQLite file an A3-5 database rather than an unrelated SQLite file: a settings table
 * or animals table carrying the app's own columns. Before v10 the settings table was
 * `barn_settings`, so it counts too.
 */
const APP_DATABASE_IDENTITY_SQL =
  "SELECT 1 FROM sqlite_master m WHERE m.type='table' AND((m.name IN('workspace_settings','barn_settings') AND(SELECT COUNT(*) FROM pragma_table_info(m.name) p WHERE p.name IN('breeder_name','default_species','pinned_landing_species','default_generations'))=4)OR(m.name='animals' AND(SELECT COUNT(*) FROM pragma_table_info(m.name) p WHERE p.name IN('tattoo','genotype_json','sire_id','dam_id'))=4))LIMIT 1";

/** Refuse a SQLite file that is not one of this app's databases before migrations can create an empty shell. */
export function assertDatabaseIsAppBackup(db: Database): void {
  if (!db.exec(APP_DATABASE_IDENTITY_SQL)[0]?.values.length) {
    throw new Error(
      'This SQLite file is not a backup from this app: it has no app tables or app columns, so it was not opened.'
    );
  }
}
