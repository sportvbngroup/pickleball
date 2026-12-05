// Xử lý ảnh trên trình duyệt: đọc file, cắt, nén thành data URL để lưu gọn trong Firestore.

export const PHOTO_W = 720;
export const PHOTO_H = 900; // khung 4:5
export const MAX_PHOTO_CHARS = 450000; // ~330 KB ảnh, đủ nhỏ cho một tài liệu Firestore

export function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result);
    r.onerror = () => reject(new Error('Không đọc được file.'));
    r.readAsDataURL(file);
  });
}

export function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Ảnh không mở được. Hãy chọn ảnh JPG hoặc PNG khác.'));
    img.src = src;
  });
}

export async function loadImageFromFile(file) {
  if (!file) throw new Error('Chưa chọn ảnh.');
  if (!/^image\//.test(file.type) && !/\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) throw new Error('File không phải ảnh.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Ảnh quá lớn (trên 25 MB).');
  if (typeof createImageBitmap === 'function') {
    try {
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
      return bmp;
    } catch { /* thử cách khác */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await loadImage(url);
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  }
}

const sizeOf = (img) => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });

// Cắt ảnh theo khung: view = { scale, cx, cy } với (cx, cy) là tâm khung trên ảnh gốc (pixel),
// scale = số pixel khung trên mỗi pixel ảnh gốc khi khung rộng outW.
export function cropToDataUrl(img, view, outW = PHOTO_W, outH = PHOTO_H) {
  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingQuality = 'high';
  const sw = outW / view.scale;
  const sh = outH / view.scale;
  ctx.drawImage(img, view.cx - sw / 2, view.cy - sh / 2, sw, sh, 0, 0, outW, outH);
  let q = 0.86;
  let data = canvas.toDataURL('image/jpeg', q);
  while (data.length > MAX_PHOTO_CHARS && q > 0.4) {
    q -= 0.08;
    data = canvas.toDataURL('image/jpeg', q);
  }
  return data;
}

// Khung mặc định: ảnh phủ kín khung, căn giữa.
export function coverView(img, outW = PHOTO_W, outH = PHOTO_H) {
  const { w, h } = sizeOf(img);
  const scale = Math.max(outW / w, outH / h);
  return { scale, minScale: scale, cx: w / 2, cy: h / 2 };
}

// Giữ khung luôn nằm trong ảnh.
export function clampView(img, view, outW = PHOTO_W, outH = PHOTO_H) {
  const { w, h } = sizeOf(img);
  const scale = Math.max(view.scale, view.minScale);
  const hw = outW / scale / 2;
  const hh = outH / scale / 2;
  return {
    ...view,
    scale,
    cx: Math.min(Math.max(view.cx, hw), w - hw),
    cy: Math.min(Math.max(view.cy, hh), h - hh),
  };
}

// Logo nhà tài trợ / logo giải: thu nhỏ về tối đa maxSide, giữ nền trong suốt.
export async function compressLogo(file, maxSide = 800) {
  if (file.size > 10 * 1024 * 1024) throw new Error('Logo quá lớn (trên 10 MB).');
  if (file.type === 'image/svg+xml') {
    if (file.size > 300 * 1024) throw new Error('File SVG quá lớn (trên 300 KB).');
    return { data: await readAsDataUrl(file), name: file.name, type: file.type };
  }
  const img = await loadImageFromFile(file);
  const { w, h } = sizeOf(img);
  const ratio = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  let data = canvas.toDataURL('image/png');
  if (data.length > 700000) data = canvas.toDataURL('image/webp', 0.85);
  if (data.length > 700000) data = canvas.toDataURL('image/jpeg', 0.8);
  if (data.length > 900000) throw new Error('Logo quá chi tiết, chưa nén được. Hãy gửi bản nhỏ hơn.');
  return { data, name: file.name, type: data.slice(5, data.indexOf(';')) };
}

// Ảnh nền poster do BTC thiết kế: cắt/phủ về đúng 1080x1350.
export async function compressPosterBg(file) {
  const img = await loadImageFromFile(file);
  const view = coverView(img, 1080, 1350);
  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1350;
  const sw = 1080 / view.scale;
  const sh = 1350 / view.scale;
  canvas.getContext('2d').drawImage(img, view.cx - sw / 2, view.cy - sh / 2, sw, sh, 0, 0, 1080, 1350);
  let q = 0.85;
  let data = canvas.toDataURL('image/jpeg', q);
  while (data.length > 900000 && q > 0.4) { q -= 0.1; data = canvas.toDataURL('image/jpeg', q); }
  return data;
}

// Thu nhỏ một ảnh data URL (logo nhà tài trợ hiển thị công khai). SVG giữ nguyên.
export async function shrinkDataUrl(dataUrl, maxSide = 480) {
  if (!dataUrl || dataUrl.startsWith('data:image/svg+xml')) return dataUrl;
  const img = await loadImage(dataUrl);
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  const ratio = Math.min(1, maxSide / Math.max(w, h));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * ratio);
  canvas.height = Math.round(h * ratio);
  canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
  let out = canvas.toDataURL('image/png');
  if (out.length > 250000) out = canvas.toDataURL('image/webp', 0.9);
  return out;
}
