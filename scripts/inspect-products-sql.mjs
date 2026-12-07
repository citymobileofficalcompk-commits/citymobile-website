import fs from 'node:fs';
import { createClient } from '@libsql/client';

const sqlPath = 'e:/Data/Client Websites/CityMobiles  - Upgrade Structure/products.sql';
const content = fs.readFileSync(sqlPath, 'utf8');

// Split by top-level "insert into \"products\"" statements
const parts = content.split(/(?=insert into "products"\s*\()/i).filter((p) => p.trim().length > 0);
console.log(`Parsed ${parts.length} INSERT statements from products.sql`);

const url = (process.env.VITE_TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const authToken = process.env.VITE_TURSO_AUTH_TOKEN || '';
const db = createClient({ url, authToken });

const existingRes = await db.execute('SELECT id FROM products');
const existingIds = new Set(existingRes.rows.map((r) => String(r.id)));

let newCount = 0;
let existingCount = 0;
let base64Count = 0;

for (const stmt of parts) {
  const idMatch = stmt.match(/values\s*\(\s*'([^']+)'/i);
  const id = idMatch ? idMatch[1] : null;
  if (id && existingIds.has(id)) existingCount++;
  else newCount++;
  if (stmt.includes('data:image/')) base64Count++;
}

console.log(`Existing in Turso: ${existingCount}, New in products.sql: ${newCount}, Statements with data:image/: ${base64Count}`);

// Also check how many rows currently in Turso have data:image/
const tursoBase64 = await db.execute("SELECT COUNT(*) as cnt FROM products WHERE images LIKE '%data:image/%'");
console.log(`Current Turso products with data:image/: ${tursoBase64.rows[0].cnt}`);
const tursoOffersBase64 = await db.execute("SELECT COUNT(*) as cnt FROM offers WHERE image_url LIKE '%data:image/%'");
console.log(`Current Turso offers with data:image/: ${tursoOffersBase64.rows[0].cnt}`);
