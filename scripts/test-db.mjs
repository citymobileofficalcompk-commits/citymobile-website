import { createClient } from '@libsql/client';

const url = (process.env.VITE_TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const authToken = process.env.VITE_TURSO_AUTH_TOKEN || '';

const db = createClient({ url, authToken });

try {
  const tables = await db.execute("SELECT name FROM sqlite_master WHERE type='table'");
  console.log('Connected to Turso! Tables:', tables.rows.map(r => r.name));
  for (const t of tables.rows) {
    const c = await db.execute(`SELECT COUNT(*) as cnt FROM "${t.name}"`);
    console.log(` - ${t.name}: ${c.rows[0].cnt} rows`);
  }
  const prodCols = await db.execute('PRAGMA table_info(products)');
  console.log('products columns:', prodCols.rows.map(r => `${r.name} (${r.type})`).join(', '));
  const users = await db.execute('SELECT id, email FROM admin_users').catch(() => ({ rows: [] }));
  console.log('admin_users:', users.rows);
} catch (err) {
  console.error('DB Error:', err);
  process.exit(1);
}
