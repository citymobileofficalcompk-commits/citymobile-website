import imageCompression from 'browser-image-compression';

export type ImageUploadPreset = 'hero' | 'product';

interface CompressionConfig {
  maxSizeMB: number;
  maxWidthOrHeight: number;
  fileType: 'image/webp';
  useWebWorker: boolean;
}

const PRESETS: Record<ImageUploadPreset, CompressionConfig> = {
  hero: {
    maxSizeMB: 0.15,
    maxWidthOrHeight: 1400,
    fileType: 'image/webp',
    useWebWorker: true,
  },
  product: {
    maxSizeMB: 0.06,
    maxWidthOrHeight: 600,
    fileType: 'image/webp',
    useWebWorker: true,
  },
};

function normalizeRepoName(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Handle full GitHub URLs like https://github.com/owner/repo.git
  const match = trimmed.match(/github\.com\/[^/]+\/([^/.]+)(?:\.git)?/i);
  if (match?.[1]) return match[1];
  return trimmed.replace(/\.git$/i, '');
}

function normalizeBranchName(raw: string): string {
  return raw.trim().replace(/\s+branch$/i, '') || 'main';
}

function getMediaConfig() {
  const owner = (import.meta.env.VITE_GITHUB_MEDIA_OWNER || '').trim();
  const repo = normalizeRepoName(import.meta.env.VITE_GITHUB_MEDIA_REPO || '');
  const branch = normalizeBranchName(import.meta.env.VITE_GITHUB_MEDIA_BRANCH || 'main');
  const token = (import.meta.env.VITE_GITHUB_MEDIA_TOKEN || '').trim();

  if (!owner || !repo || !token) {
    throw new Error(
      'GitHub media configuration is missing. Set VITE_GITHUB_MEDIA_OWNER, VITE_GITHUB_MEDIA_REPO, and VITE_GITHUB_MEDIA_TOKEN in .env.'
    );
  }

  return { owner, repo, branch, token };
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      resolve(base64);
    };
    reader.onerror = (err) => reject(err);
    reader.readAsDataURL(blob);
  });
}

function sanitizeFilename(name: string): string {
  const base = name.replace(/\.[^/.]+$/, '');
  return (
    base
      .toLowerCase()
      .replace(/[^a-z0-9-_]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'image'
  );
}

const ALLOWED_IMAGE_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
]);
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024; // 15 MB

/**
 * Compresses an image in the browser to WebP and uploads it to the configured
 * GitHub media repository, returning the jsDelivr CDN URL.
 */
export async function compressAndUploadImage(
  file: File,
  preset: ImageUploadPreset = 'product',
  folder = 'uploads'
): Promise<string> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error('Unsupported image format. Please upload JPG, PNG, WebP, GIF, or AVIF.');
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error('Image file is too large (max 15 MB before compression).');
  }
  const compressed = await imageCompression(file, PRESETS[preset]);
  const base64Content = await blobToBase64(compressed);
  const { owner, repo, branch, token } = getMediaConfig();

  const safeFolder = folder.replace(/[^a-z0-9/_-]/gi, '').replace(/^\/+|\/+$/g, '') || 'uploads';
  const filename = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${sanitizeFilename(file.name)}.webp`;
  const path = `media/${safeFolder}/${filename}`;

  const apiUrl = `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/contents/${path}`;

  const response = await fetch(apiUrl, {
    method: 'PUT',
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      message: `chore(media): upload ${filename}`,
      content: base64Content,
      branch,
    }),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`GitHub media upload failed (${response.status}): ${errText || response.statusText}`);
  }

  return `https://cdn.jsdelivr.net/gh/${owner}/${repo}@${branch}/${path}`;
}

export function isBase64DataUrl(url: string | null | undefined): boolean {
  return typeof url === 'string' && url.trim().toLowerCase().startsWith('data:image/');
}

export function isValidHttpUrl(url: string | null | undefined): boolean {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol === 'https:') return true;
    return parsed.protocol === 'http:' && (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1');
  } catch {
    return false;
  }
}
