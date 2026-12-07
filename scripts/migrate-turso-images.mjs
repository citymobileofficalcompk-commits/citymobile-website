/**
 * Migration helper: scans Turso `products` and `offers` tables for Base64
 * `data:image/...` URLs, uploads them to the configured GitHub media repo,
 * and replaces them with `https://cdn.jsdelivr.net/gh/...` URLs.
 *
 * Usage:
 *   node --env-file=.env scripts/migrate-turso-images.mjs
 */
import { createClient } from '@libsql/client';

const dbUrl = (process.env.VITE_TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const dbToken = process.env.VITE_TURSO_AUTH_TOKEN || '';
const owner = (process.env.VITE_GITHUB_MEDIA_OWNER || '').trim();
const repo = (process.env.VITE_GITHUB_MEDIA_REPO || '').trim();
const branch = (process.env.VITE_GITHUB_MEDIA_BRANCH || 'main').trim();
const ghToken = (process.env.VITE_GITHUB_MEDIA_TOKEN || '').trim();

if (!dbUrl || !dbToken || !owner || !repo || !ghToken) {
  console.error('Missing required environment variables in .env');
  process.exit(1);
}

const db = createClient({ url: dbUrl, authToken: dbToken });

async function uploadDataUrlToGitHub(dataUrl, folder, nameHint) {
  const match = dataUrl.match(/^data:image\/([a-zA-Z0-9+.-]+);base64,(.+)$/);
  if (!match) return null;

  const ext = match[1] === 'jpeg' ? 'jpg' : match[1].replace('+xml', '');
  const base64Content = match[2];
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${nameHint}.${ext}`;
  const path = `media/${folder}/${filename}`;

  const res = await fetch(
    `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${ghToken}`,
        Accept: 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      body: JSON.stringify({
        message: `chore(media): migrate ${filename}`,
        content: base64Content,
        branch,
      }),
    }
  );

  if (!res.ok) {
    throw new Error(`GitHub upload failed (${res.status}): ${await res.text()}`);
  }

  return `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${path}`;
}

async function migrateProducts() {
  const { rows: idRows } = await db.execute("SELECT id FROM products WHERE images LIKE '%data:image/%'");
  console.log(`Found ${idRows.length} product(s) with Base64 images.`);

  for (const idRow of idRows) {
    const id = idRow.id;
    const { rows } = await db.execute({
      sql: 'SELECT id, images FROM products WHERE id = ?',
      args: [id],
    });
    const row = rows[0];
    if (!row) continue;

    let images = [];
    try {
      images = JSON.parse(String(row.images || '[]'));
    } catch {
      continue;
    }

    let changed = false;
    const updated = [];
    for (let i = 0; i < images.length; i++) {
      const img = images[i];
      if (typeof img === 'string' && img.startsWith('data:image/')) {
        const cdnUrl = await uploadDataUrlToGitHub(img, 'products', `prod-${row.id}-${i}`);
        if (cdnUrl) {
          updated.push(cdnUrl);
          changed = true;
        }
      } else {
        updated.push(img);
      }
    }

    if (changed) {
      await db.execute({
        sql: 'UPDATE products SET images = ? WHERE id = ?',
        args: [JSON.stringify(updated), row.id],
      });
      console.log(`Migrated product ${row.id}`);
    }
  }
}

async function migrateOffers() {
  const { rows } = await db.execute("SELECT id, image_url FROM offers WHERE image_url LIKE 'data:image/%'");
  console.log(`Found ${rows.length} offer(s) with Base64 images.`);

  for (const row of rows) {
    const cdnUrl = await uploadDataUrlToGitHub(String(row.image_url), 'offers', `offer-${row.id}`);
    if (cdnUrl) {
      await db.execute({
        sql: 'UPDATE offers SET image_url = ? WHERE id = ?',
        args: [cdnUrl, row.id],
      });
      console.log(`Migrated offer ${row.id}`);
    }
  }
}

await migrateProducts();
await migrateOffers();
console.log('Migration complete.');
