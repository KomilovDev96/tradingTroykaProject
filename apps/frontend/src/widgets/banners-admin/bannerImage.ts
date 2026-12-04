import { BANNER_LIMITS } from '../../entities/banner/api/banners';

const MAX_WIDTH = 1600;
const MAX_SOURCE_BYTES = 12 * 1024 * 1024;

export class BannerImageError extends Error {
  readonly reason: 'bad' | 'big';
  constructor(reason: 'bad' | 'big') {
    super(reason);
    this.reason = reason;
  }
}

/**
 * Resizes to at most 1600px wide and re-encodes as JPEG (0.85). If the result is still above the server's cap it
 * retries with lower quality and a smaller width, and gives up with a 'big' error if nothing fits.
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
    for (const [width, quality] of [[MAX_WIDTH, 0.85], [MAX_WIDTH, 0.7], [1200, 0.7], [960, 0.65]] as const) {
      const w = Math.min(width, img.width);
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = Math.max(1, Math.round((img.height * w) / img.width));
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new BannerImageError('bad');
      ctx.fillStyle = '#050b1a'; // transparent PNGs flatten onto the page background, not black
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', quality);
      if (data.length <= BANNER_LIMITS.imageChars) return data;
    }
    throw new BannerImageError('big');
  } finally {
    URL.revokeObjectURL(url);
  }
}
