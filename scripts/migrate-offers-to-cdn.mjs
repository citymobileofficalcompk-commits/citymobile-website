import { createClient } from '@libsql/client';

const dbUrl = (process.env.VITE_TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const dbToken = process.env.VITE_TURSO_AUTH_TOKEN || '';
const owner = (process.env.VITE_GITHUB_MEDIA_OWNER || '').trim();
const repo = (process.env.VITE_GITHUB_MEDIA_REPO || '').trim();
const branch = (process.env.VITE_GITHUB_MEDIA_BRANCH || 'main').trim();
const ghToken = (process.env.VITE_GITHUB_MEDIA_TOKEN || '').trim();

const db = createClient({ url: dbUrl, authToken: dbToken });

const { rows } = await db.execute('SELECT id, title, image_url FROM offers');
console.log(`Found ${rows.length} offers.`);

for (const row of rows) {
  const url = String(row.image_url || '');
  if (!url || url.includes('cdn.jsdelivr.net/gh/')) {
    console.log(`Offer ${row.id} (${row.title}) already on jsDelivr or empty.`);
    continue;
  }

  console.log(`Migrating offer ${row.id} (${row.title}) from ${url.slice(0, 60)}...`);
  const res = await fetch(url);
  if (!res.ok) {
    console.warn(`Failed to fetch ${url}: ${res.status}`);
    continue;
  }
  const contentType = res.headers.get('content-type') || 'image/jpeg';
  const ext = contentType.includes('webp')
    ? 'webp'
    : contentType.includes('png')
      ? 'png'
      : 'jpg';
  const buf = Buffer.from(await res.arrayBuffer());
  const base64Content = buf.toString('base64');

  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-offer-${row.id}.${ext}`;
  const path = `media/offers/${filename}`;

  const ghRes = await fetch(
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
        message: `chore(media): migrate offer ${row.id} banner`,
        content: base64Content,
        branch,
      }),
    }
  );

  if (!ghRes.ok) {
    throw new Error(`GitHub upload failed (${ghRes.status}): ${await ghRes.text()}`);
  }

  const cdnUrl = `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${path}`;
  await db.execute({
    sql: 'UPDATE offers SET image_url = ? WHERE id = ?',
    args: [cdnUrl, row.id],
  });
  console.log(`Updated offer ${row.id} -> ${cdnUrl}`);
}
console.log('Offer banner migration complete.');
