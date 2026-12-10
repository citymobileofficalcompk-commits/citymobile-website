import { createClient } from '@libsql/client';

const dbUrl = (process.env.VITE_TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const dbToken = process.env.VITE_TURSO_AUTH_TOKEN || '';
const db = createClient({ url: dbUrl, authToken: dbToken });

const offers = await db.execute('SELECT id, title, image_url FROM offers WHERE is_active = 1');
console.log('--- ACTIVE OFFERS ---');
for (const o of offers.rows) {
  const url = String(o.image_url || '');
  if (url.startsWith('http')) {
    const res = await fetch(url, { method: 'HEAD' });
    const size = res.headers.get('content-length');
    console.log(`${o.title}: ${size ? Math.round(Number(size)/1024) + ' KB' : 'unknown'} | ${url.slice(0, 80)}`);
  }
}

const prods = await db.execute('SELECT id, name, images FROM products WHERE is_active = 1 LIMIT 8');
console.log('--- SAMPLE PRODUCTS ---');
for (const p of prods.rows) {
  const imgs = JSON.parse(String(p.images || '[]'));
  const url = imgs[0];
  if (url && url.startsWith('http')) {
    const res = await fetch(url, { method: 'HEAD' });
    const size = res.headers.get('content-length');
    console.log(`${p.name}: ${size ? Math.round(Number(size)/1024) + ' KB' : 'unknown'} | ${url.slice(0, 80)}`);
  }
}
