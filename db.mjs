// Database access for Memoraid.
// - With TURSO_DATABASE_URL set (for example on Vercel), data lives in a Turso (libSQL) database over HTTPS.
// - Otherwise a local SQLite file in DATA_DIR is used, as before.
// Both expose the same async API: get, all, run, exec and transaction.

export const SCHEMA = `CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY,email TEXT UNIQUE NOT NULL,password TEXT NOT NULL,salt TEXT NOT NULL,name TEXT NOT NULL,role TEXT NOT NULL,age INTEGER,phone TEXT,emergency TEXT,history TEXT DEFAULT '',link_code TEXT UNIQUE);
CREATE TABLE IF NOT EXISTS sessions(hash TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS links(caregiver TEXT REFERENCES users(id),patient TEXT REFERENCES users(id),PRIMARY KEY(caregiver,patient));
CREATE TABLE IF NOT EXISTS records(user_id TEXT PRIMARY KEY REFERENCES users(id),body TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS assessments(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id),started INTEGER,used INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS password_resets(hash TEXT PRIMARY KEY,user_id TEXT UNIQUE REFERENCES users(id),expires INTEGER);
CREATE TABLE IF NOT EXISTS images(id TEXT PRIMARY KEY,patient TEXT REFERENCES users(id),mime TEXT NOT NULL,data BLOB NOT NULL,created INTEGER);
CREATE TABLE IF NOT EXISTS email_verifications(user_id TEXT PRIMARY KEY REFERENCES users(id),hash TEXT UNIQUE,expires INTEGER,sent_at INTEGER,verified_at INTEGER);`;

const toObject = (row, columns) => Object.fromEntries(columns.map((column, i) => [column, row[i]]));
const clean = args => args.map(value => value === undefined ? null : value);

function libsqlApi(target) {
  return {
    async get(sql, ...args) { const r = await target.execute({sql, args: clean(args)}); return r.rows[0] ? toObject(r.rows[0], r.columns) : undefined; },
    async all(sql, ...args) { const r = await target.execute({sql, args: clean(args)}); return r.rows.map(row => toObject(row, r.columns)); },
    async run(sql, ...args) { const r = await target.execute({sql, args: clean(args)}); return {changes: r.rowsAffected}; }
  };
}

export async function openDatabase({url, authToken, file}) {
  if (url) {
    // Remote Turso URLs use the pure-JavaScript HTTP client (no native code, works on Vercel).
    // file: URLs use the full client, which lets the test suite exercise this same code path locally.
    const {createClient} = await import(url.startsWith('file:') ? '@libsql/client' : '@libsql/client/web');
    const client = createClient({url, authToken});
    return {
      kind: 'turso',
      ...libsqlApi(client),
      async exec(sql) { await client.executeMultiple(sql); },
      async transaction(work) {
        const tx = await client.transaction('write');
        try { const result = await work(libsqlApi(tx)); await tx.commit(); return result; }
        catch (error) { await tx.rollback().catch(() => {}); throw error; }
        finally { tx.close(); }
      },
      close() { client.close(); }
    };
  }
  const {DatabaseSync} = await import('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;');
  const api = {
    kind: 'sqlite',
    async get(sql, ...args) { return db.prepare(sql).get(...clean(args)); },
    async all(sql, ...args) { return db.prepare(sql).all(...clean(args)); },
    async run(sql, ...args) { const r = db.prepare(sql).run(...clean(args)); return {changes: r.changes}; },
    async exec(sql) { db.exec(sql); },
    async transaction(work) {
      db.exec('BEGIN');
      try { const result = await work(api); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
    close() { db.close(); }
  };
  return api;
}
