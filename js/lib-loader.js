// Nạp thư viện ngoài từ CDN khi cần (phiên bản cố định), để trang đầu tải nhanh.
const loaded = new Map();

export function loadScript(src, globalName) {
  if (window[globalName]) return Promise.resolve(window[globalName]);
  if (!loaded.has(src)) {
    loaded.set(src, new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = src;
      s.async = true;
      s.onload = () => resolve(window[globalName]);
      s.onerror = () => {
        loaded.delete(src);
        reject(new Error(`Không tải được thư viện ${globalName}. Kiểm tra mạng rồi thử lại.`));
      };
      document.head.append(s);
    }));
  }
  return loaded.get(src);
}

export const QR_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/qrcode-generator/1.4.4/qrcode.min.js';
export const XLSX_LIB = 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js';
export const JSQR_LIB = 'https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js';

// Địa chỉ công khai của website: khi chạy thử trên máy, đường dẫn trong QR/email vẫn trỏ về địa chỉ thật.
export const PUBLIC_BASE = 'https://pickleball.vbngroup.net/';
const isLocal = () => ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);

export function siteUrl(hash = '') {
  return `${isLocal() ? PUBLIC_BASE : `${location.origin}${location.pathname}`}${hash}`;
}

// Mã QR dạng SVG cho một đoạn văn bản.
export async function qrSvg(text, cellSize = 6) {
  const factory = await loadScript(QR_LIB, 'qrcode');
  const qr = factory(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin: 2, scalable: true });
}

// Mã QR dạng canvas (dùng khi cần ghép vào ảnh).
export async function qrDataUrl(text, cellSize = 8) {
  const factory = await loadScript(QR_LIB, 'qrcode');
  const qr = factory(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createDataURL(cellSize, 2);
}
