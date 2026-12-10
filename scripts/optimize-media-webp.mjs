import { createClient } from '@libsql/client';
import sharp from 'sharp';

const dbUrl = (process.env.VITE_TURSO_DATABASE_URL || '').replace(/^libsql:\/\//, 'https://');
const dbToken = process.env.VITE_TURSO_AUTH_TOKEN || '';
const owner = (process.env.VITE_GITHUB_MEDIA_OWNER || '').trim();
const repo = (process.env.VITE_GITHUB_MEDIA_REPO || '').trim();
const branch = (process.env.VITE_GITHUB_MEDIA_BRANCH || 'main').trim();
const ghToken = (process.env.VITE_GITHUB_MEDIA_TOKEN || '').trim();

const db = createClient({ url: dbUrl, authToken: dbToken });

async function compressAndUpload(url, folder, nameHint, maxWidth) {
  const res = await fetch(url);
  if (!res.ok) return null;
  const inputBuf = Buffer.from(await res.arrayBuffer());
  const webpBuf = await sharp(inputBuf)
    .resize({ width: maxWidth, height: maxWidth, fit: 'inside', withoutEnlargement: true })
    .webp({ quality: 75 })
    .toBuffer();

  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${nameHint}.webp`;
  const path = `media/${folder}/${filename}`;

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
        message: `perf(media): compress ${filename} to webp`,
        content: webpBuf.toString('base64'),
        branch,
      }),
    }
  );

  if (!ghRes.ok) {
    throw new Error(`GitHub upload failed (${ghRes.status}): ${await ghRes.text()}`);
  }

  return {
    cdnUrl: `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${path}`,
    kb: Math.round(webpBuf.length / 1024),
  };
}

// 1. Compress all offers that are not yet .webp
const offers = await db.execute('SELECT id, title, image_url FROM offers');
for (const o of offers.rows) {
  const url = String(o.image_url || '');
  if (!url.startsWith('http') || url.endsWith('.webp')) continue;
  const result = await compressAndUpload(url, 'offers', `offer-${o.id}`, 1400);
  if (result) {
    await db.execute({ sql: 'UPDATE offers SET image_url = ? WHERE id = ?', args: [result.cdnUrl, o.id] });
    console.log(`Offer ${o.title}: compressed to ${result.kb} KB -> ${result.cdnUrl}`);
  }
}

// 2. Migrate & compress products still on supabase.co
const prods = await db.execute("SELECT id, name, images FROM products WHERE images LIKE '%supabase.co%'");
console.log(`Found ${prods.rows.length} products still on supabase.co`);
for (const p of prods.rows) {
  let imgs = [];
  try {
    imgs = JSON.parse(String(p.images || '[]'));
  } catch {
    continue;
  }
  let changed = false;
  const updated = [];
  for (let i = 0; i < imgs.length; i++) {
    const img = imgs[i];
    if (typeof img === 'string' && img.includes('supabase.co')) {
      const result = await compressAndUpload(img, 'products', `prod-${p.id}-${i}`, 600);
      if (result) {
        updated.push(result.cdnUrl);
        changed = true;
        console.log(`Product ${p.name} [${i}]: ${result.kb} KB`);
      } else {
        updated.push(img);
      }
    } else {
      updated.push(img);
    }
  }
  if (changed) {
    await db.execute({ sql: 'UPDATE products SET images = ? WHERE id = ?', args: [JSON.stringify(updated), p.id] });
  }
}
console.log('All media optimized to WebP!');
