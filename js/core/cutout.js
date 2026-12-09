// Tách nền ảnh VĐV ngay trên trình duyệt (không gửi ảnh đi đâu, không tốn phí).
// Dùng thư viện @imgly/background-removal 1.4.5 (giấy phép AGPL-3.0, mã nguồn web này công khai trên GitHub).
// Lần đầu trình duyệt tải bộ mô hình ~55 MB rồi lưu lại; các lần sau dùng ngay.

const VERSION = '1.4.5';
const SOURCES = [
  `https://staticimgly.com/@imgly/background-removal-data/${VERSION}/dist/`,
  `https://cdn.jsdelivr.net/npm/@imgly/background-removal-data@${VERSION}/dist/`,
];
const MAX_SIDE = 1280;

let libPromise = null;
const loadLib = () => {
  libPromise ||= import('../vendor/bg-removal.js').catch((err) => { libPromise = null; throw err; });
  return libPromise;
};

// Thu ảnh về tối đa 1280px cạnh dài để tách nhanh trên điện thoại.
async function toInputBlob(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const r = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.round(w * r);
  c.height = Math.round(h * r);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return new Promise((resolve) => c.toBlob(resolve, 'image/jpeg', 0.92));
}

// onProgress(phase, ratio): phase 'download' (0..1) rồi 'compute'.
export async function removeBackground(img, onProgress = () => {}) {
  const { removeBackground: run } = await loadLib();
  const input = await toInputBlob(img);
  let lastErr = null;
  for (const publicPath of SOURCES) {
    try {
      const totals = new Map();
      const blob = await run(input, {
        publicPath,
        model: 'small',
        output: { format: 'image/png', quality: 1 },
        progress: (key, current, total) => {
          if (key.startsWith('fetch:')) {
            totals.set(key, [current, total]);
            let c = 0; let t = 0;
            totals.forEach(([a, b]) => { c += a; t += b; });
            onProgress('download', t ? c / t : 0);
          } else if (key.startsWith('compute')) onProgress('compute', current / (total || 1));
        },
      });
      const url = URL.createObjectURL(blob);
      try {
        return await new Promise((resolve, reject) => {
          const out = new Image();
          out.onload = () => resolve(out);
          out.onerror = () => reject(new Error('Ảnh sau tách nền bị lỗi.'));
          out.src = url;
        });
      } finally {
        setTimeout(() => URL.revokeObjectURL(url), 5000);
      }
    } catch (err) {
      console.error('Tách nền lỗi với', publicPath, err);
      lastErr = err;
    }
  }
  throw lastErr || new Error('Chưa tách được nền.');
}

// Khung bao phần có người (alpha > 20) để căn ảnh tách nền vào ô.
export function alphaBox(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const r = Math.min(1, 400 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * r));
  c.height = Math.max(1, Math.round(h * r));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let x0 = c.width; let y0 = c.height; let x1 = -1; let y1 = -1;
  for (let y = 0; y < c.height; y++) {
    for (let x = 0; x < c.width; x++) {
      if (d[(y * c.width + x) * 4 + 3] > 20) {
        if (x < x0) x0 = x; if (x > x1) x1 = x;
        if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
  }
  if (x1 < 0) return null; // không thấy người
  const area = (x1 - x0 + 1) * (y1 - y0 + 1);
  return { x: x0 / r, y: y0 / r, w: (x1 - x0 + 1) / r, h: (y1 - y0 + 1) / r, cover: area / (c.width * c.height) };
}

// Tỷ lệ điểm ảnh trong suốt (ảnh VĐV đã tự tách nền sẵn thì > vài phần trăm).
export function transparentShare(img) {
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const r = Math.min(1, 300 / Math.max(w, h));
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w * r));
  c.height = Math.max(1, Math.round(h * r));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, c.width, c.height);
  const d = ctx.getImageData(0, 0, c.width, c.height).data;
  let t = 0;
  for (let i = 3; i < d.length; i += 4) if (d[i] < 128) t++;
  return t / (c.width * c.height);
}
