// Copy existing Memoraid data from the local SQLite file into a Turso database.
//
// Usage (PowerShell, from the project folder):
//   $env:TURSO_DATABASE_URL = "libsql://your-database.turso.io"
//   $env:TURSO_AUTH_TOKEN   = "your-token"
//   node scripts/migrate-to-turso.mjs
//
// Optional: SOURCE_DB=path\to\memoraid.sqlite (default: data/memoraid.sqlite).
// Rows are copied with INSERT OR REPLACE, so running it again is safe. Login sessions and password-reset links
// are not copied: everyone signs in again on the new server. The local file is only read, never changed.
import {DatabaseSync} from 'node:sqlite';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {existsSync} from 'node:fs';
import {openDatabase, SCHEMA} from '../db.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const source = process.env.SOURCE_DB || join(root, 'data', 'memoraid.sqlite');
const url = process.env.TURSO_DATABASE_URL;
if (!url) { console.error('Set TURSO_DATABASE_URL (and TURSO_AUTH_TOKEN) first.'); process.exit(1); }
if (!existsSync(source)) { console.error('Local database not found: ' + source); process.exit(1); }

// Parents before children, so foreign keys are satisfied.
const TABLES = ['users', 'links', 'records', 'assessments', 'email_verifications', 'images'];
const local = new DatabaseSync(source, {readOnly: true});
const target = await openDatabase({url, authToken: process.env.TURSO_AUTH_TOKEN});
await target.exec(SCHEMA);

for (const table of TABLES) {
  const rows = local.prepare(`SELECT * FROM ${table}`).all();
  for (const row of rows) {
    const columns = Object.keys(row);
    await target.run(`INSERT OR REPLACE INTO ${table}(${columns.join(',')}) VALUES(${columns.map(() => '?').join(',')})`, ...columns.map(c => row[c]));
  }
  const copied = (await target.get(`SELECT count(*) AS n FROM ${table}`)).n;
  console.log(`${table}: ${rows.length} local row(s), ${copied} now in Turso`);
}
local.close();
target.close();
console.log('Migration finished. Sign in on the new server with your existing email and password.');
