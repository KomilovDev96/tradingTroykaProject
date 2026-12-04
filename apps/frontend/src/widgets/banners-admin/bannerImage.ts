import { BANNER_LIMITS } from '../../entities/banner/api/banners';

const MAX_WIDTH = 1600;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;
const PASS_THROUGH = new Set(['image/png', 'image/jpeg', 'image/webp']);

export class BannerImageError extends Error {
  readonly reason: 'bad' | 'big';
  constructor(reason: 'bad' | 'big') {
    super(reason);
    this.reason = reason;
  }
}

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new BannerImageError('bad'));
    r.readAsDataURL(file);
  });
}

/**
 * Prepares a banner picture, always keeping its aspect ratio (it is shown whole, never cropped).
 * 1. A PNG/JPEG/WebP that is at most 1600px wide and already fits the server cap is sent as it is (no re-encoding, so
 *    dark gradients keep their quality).
 * 2. Otherwise it is scaled down to at most 1600px wide and encoded as WebP (falls back to JPEG where the browser
 *    cannot encode WebP), retrying with lower quality / smaller width; 'big' if nothing fits the cap.
 */
export async function bannerImageFromFile(file: File): Promise<string> {
  if (!file.type.startsWith('image/') || file.size > MAX_SOURCE_BYTES) throw new BannerImageError(file.type.startsWith('image/') ? 'big' : 'bad');
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new BannerImageError('bad'));
      el.src = url;
    });
    if (PASS_THROUGH.has(file.type) && img.width <= MAX_WIDTH) {
      const data = await readAsDataUrl(file);
      if (data.length <= BANNER_LIMITS.imageChars) return data;
    }
    for (const [width, quality] of [[MAX_WIDTH, 0.9], [MAX_WIDTH, 0.8], [1200, 0.8], [960, 0.7]] as const) {
      const w = Math.min(width, img.width);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = Math.max(1, Math.round((img.height * w) / img.width));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new BannerImageError('bad');
      ctx.fillStyle = '#050b1a'; // transparent PNGs flatten onto the page background, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      let data = canvas.toDataURL('image/webp', quality);
      if (!data.startsWith('data:image/webp')) data = canvas.toDataURL('image/jpeg', quality); // no WebP encoder in this browser
      if (data.length <= BANNER_LIMITS.imageChars) return data;
    }
    throw new BannerImageError('big');
  } finally {
    URL.revokeObjectURL(url);
  }
}
