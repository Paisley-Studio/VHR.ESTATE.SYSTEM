// File uploads to Cloudflare R2 through the Worker (/api/files/:kind). Photos are resized in the
// browser first (long side ≤ 1600 px, JPEG) so a phone photo costs residents ~250 KB, not 5 MB.
import { api } from './api.js';

const IMAGE = /^image\/(jpeg|png|webp|heic|heif)$/;

export async function shrinkImage(file, max = 1600, quality = 0.84) {
  if (!IMAGE.test(file.type) || file.size < 350_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const k = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const c = Object.assign(document.createElement('canvas'), { width: Math.round(bmp.width * k), height: Math.round(bmp.height * k) });
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', quality));
    return blob && blob.size < file.size ? new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' }) : file;
  } catch { return file; }
}

/** kind: chat | profile | family | complaint | document | receipt. Resolves { url, name, type, size }. */
export async function uploadFile(file, kind = 'chat') {
  const f = await shrinkImage(file, kind === 'profile' || kind === 'family' ? 720 : 1600);
  return api.upload(`/files/${kind}`, f);
}

/** Opens the system file picker. Resolves an array of Files (empty when cancelled). */
export function pickFiles({ accept = '', multiple = false, capture = '' } = {}) {
  return new Promise((resolve) => {
    const input = Object.assign(document.createElement('input'), { type: 'file', accept, multiple });
    if (capture) input.setAttribute('capture', capture);
    input.addEventListener('change', () => resolve([...input.files]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

export const fileSize = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
