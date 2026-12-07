import { createClient } from '@libsql/client';

const databaseUrl = import.meta.env.VITE_TURSO_DATABASE_URL || 'libsql://citymobile-db-citymobile.aws-ap-south-1.turso.io';
const authToken = import.meta.env.VITE_TURSO_AUTH_TOKEN || '';

// Translate libsql protocol to https for web/browser environment compatibility
const cleanUrl = databaseUrl.replace(/^libsql:\/\//, 'https://');

export const db = createClient({
  url: cleanUrl,
  authToken
});

export function parseSQLiteRow(row: any) {
  if (!row) return row;
  const parsed = { ...row };
  
  if ('is_active' in parsed) {
    parsed.is_active = parsed.is_active === 1 || parsed.is_active === '1' || parsed.is_active === true;
  }
  if ('is_bestseller' in parsed) {
    parsed.is_bestseller = parsed.is_bestseller === 1 || parsed.is_bestseller === '1' || parsed.is_bestseller === true;
  }
  if ('is_premium' in parsed) {
    parsed.is_premium = parsed.is_premium === 1 || parsed.is_premium === '1' || parsed.is_premium === true;
  }
  
  const jsonCols = ['specs', 'highlights', 'features', 'images', 'product_ids'];
  for (const col of jsonCols) {
    if (col in parsed && typeof parsed[col] === 'string') {
      try {
        parsed[col] = JSON.parse(parsed[col]);
      } catch (e) {
        // Fallback for default array representation if parsing failed
      }
    }
  }
  return parsed;
}

export function prepareSQLiteValue(key: string, val: any) {
  if (val === null || val === undefined) {
    return null;
  }
  if (typeof val === 'boolean') {
    return val ? 1 : 0;
  }
  if (typeof val === 'object') {
    return JSON.stringify(val);
  }
  return val;
}

export const PRODUCT_CARD_COLUMNS =
  'id, name, brand, category, base_price, discounted_price, discount_badge, images, specs, is_bestseller, is_premium, stock_status';

const QUERY_CACHE_TTL_MS = 60_000;
const queryCache = new Map<string, { expiresAt: number; data: any[] }>();
const inFlightQueries = new Map<string, Promise<any[]>>();

export function clearQueryCache() {
  queryCache.clear();
}

export async function query<T = any>(sql: string, args: any[] = []): Promise<T[]> {
  const preparedArgs = args.map(arg => prepareSQLiteValue('', arg));
  const isSelect = /^\s*select\b/i.test(sql);

  if (!isSelect) {
    clearQueryCache();
    const result = await db.execute({ sql, args: preparedArgs });
    return result.rows.map(row => parseSQLiteRow(row)) as T[];
  }

  const cacheKey = `${sql}::${JSON.stringify(preparedArgs)}`;
  const cached = queryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data as T[];
  }

  const existing = inFlightQueries.get(cacheKey);
  if (existing) {
    return (await existing) as T[];
  }

  const promise = db
    .execute({ sql, args: preparedArgs })
    .then(result => {
      const rows = result.rows.map(row => parseSQLiteRow(row));
      queryCache.set(cacheKey, { expiresAt: Date.now() + QUERY_CACHE_TTL_MS, data: rows });
      return rows;
    })
    .finally(() => {
      inFlightQueries.delete(cacheKey);
    });

  inFlightQueries.set(cacheKey, promise);
  return (await promise) as T[];
}

export async function querySingle<T = any>(sql: string, args: any[] = []): Promise<T | null> {
  const rows = await query<T>(sql, args);
  return rows.length > 0 ? rows[0] : null;
}

export async function countRows(sql: string, args: any[] = []): Promise<number> {
  const result = await db.execute({ sql, args: args.map(arg => prepareSQLiteValue('', arg)) });
  const row = result.rows[0];
  if (!row) return 0;
  const val = Object.values(row)[0];
  return Number(val ?? 0);
}

function assertSafeIdentifier(name: string): string {
  if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(name)) {
    throw new Error(`Invalid SQL identifier: ${name}`);
  }
  return name;
}

export async function insertRow(table: string, row: any) {
  const safeTable = assertSafeIdentifier(table);
  const cols = [];
  const placeholders = [];
  const params = [];
  
  for (const [k, v] of Object.entries(row)) {
    cols.push(assertSafeIdentifier(k));
    placeholders.push('?');
    params.push(v);
  }
  
  const sql = `INSERT INTO ${safeTable} (${cols.join(', ')}) VALUES (${placeholders.join(', ')})`;
  await query(sql, params);
}

export async function updateRow(table: string, id: string, updates: any) {
  const safeTable = assertSafeIdentifier(table);
  const sets = [];
  const params = [];
  
  for (const [k, v] of Object.entries(updates)) {
    sets.push(`${assertSafeIdentifier(k)} = ?`);
    params.push(v);
  }
  
  const sql = `UPDATE ${safeTable} SET ${sets.join(', ')} WHERE id = ?`;
  params.push(id);
  await query(sql, params);
}

export async function deleteRow(table: string, id: string) {
  const safeTable = assertSafeIdentifier(table);
  const sql = `DELETE FROM ${safeTable} WHERE id = ?`;
  await query(sql, [id]);
}
