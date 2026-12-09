// Khung poster do BTC thiết kế (mỗi nội dung một khung 1080x1350, có ô trống ở giữa cho ảnh VĐV).
// Khung lưu thành 2 phần: ảnh khung (JPEG, ô trống tô trắng) + mặt nạ ô trống (PNG xám, trắng = ô trống).
// Khi dựng poster: nền trắng → ảnh VĐV → khung (đã đục lỗ) đè lên trên, nên viền khung luôn nằm trên ảnh.
import { loadImage } from './image.js';

export const FRAME_W = 1080;
export const FRAME_H = 1350;

// Khung mặc định đi kèm web (3 file BTC gửi ngày 08/12/2026).
const DEFAULT_URL = (cat) => `assets/poster/frame-${cat}.jpg`;
const DEFAULT_HOLE_URL = (cat) => `assets/poster/frame-${cat}-hole.png`;
export const frameAssetName = (cat) => `posterFrame-${cat}`;
export const holeAssetName = (cat) => `posterFrameHole-${cat}`;

// Vùng ghi tên VĐV (khoảng trống giữa dải "VẬN ĐỘNG VIÊN CHÍNH THỨC" và chân khung), tính theo khung mặc định.
export const NAME_BAND = { top: 1022, bottom: 1126 };

const cache = new Map();

function canvasOf(w = FRAME_W, h = FRAME_H) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

// Từ ảnh mặt nạ (xám) tạo lớp alpha: alpha = độ sáng. Trả về canvas + khung bao ô trống.
function holeFromMask(maskImg) {
  const c = canvasOf();
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(maskImg, 0, 0, FRAME_W, FRAME_H);
  const id = ctx.getImageData(0, 0, FRAME_W, FRAME_H);
  const d = id.data;
  let x0 = FRAME_W; let y0 = FRAME_H; let x1 = -1; let y1 = -1;
  for (let i = 0, p = 0; i < d.length; i += 4, p += 1) {
    const v = d[i];
    d[i] = 255; d[i + 1] = 255; d[i + 2] = 255; d[i + 3] = v;
    if (v > 128) {
      const x = p % FRAME_W; const y = (p / FRAME_W) | 0;
      if (x < x0) x0 = x; if (x > x1) x1 = x;
      if (y < y0) y0 = y; if (y > y1) y1 = y;
    }
  }
  ctx.putImageData(id, 0, 0);
  if (x1 < 0) throw new Error('Khung chưa có ô trống cho ảnh VĐV.');
  return { hole: c, box: { x: x0, y: y0, w: x1 - x0 + 1, h: y1 - y0 + 1 } };
}

// Khung đã đục lỗ: vẽ ảnh khung rồi xoá phần ô trống.
function punch(frameImg, hole) {
  const c = canvasOf();
  const ctx = c.getContext('2d');
  ctx.drawImage(frameImg, 0, 0, FRAME_W, FRAME_H);
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(hole, 0, 0);
  ctx.globalCompositeOperation = 'source-over';
  return c;
}

// Nạp khung theo nội dung. getAsset: hàm đọc ảnh BTC tải lên (nếu có) từ store.
export async function loadFrame(cat, getAsset) {
  const [customFrame, customHole] = getAsset
    ? await Promise.all([getAsset(frameAssetName(cat)), getAsset(holeAssetName(cat))])
    : ['', ''];
  const useCustom = Boolean(customFrame && customHole);
  const src = useCustom ? customFrame : DEFAULT_URL(cat);
  const holeSrc = useCustom ? customHole : DEFAULT_HOLE_URL(cat);
  const key = `${cat}|${src.length}|${src.slice(-64)}|${holeSrc.length}`;
  if (!cache.has(key)) {
    cache.set(key, (async () => {
      const [frameImg, maskImg] = await Promise.all([loadImage(src), loadImage(holeSrc)]);
      const { hole, box } = holeFromMask(maskImg);
      return { cat, custom: useCustom, overlay: punch(frameImg, hole), hole, box };
    })().catch((err) => { cache.delete(key); throw err; }));
  }
  return cache.get(key);
}

// Ô đặt ảnh của từng VĐV trong khung.
// Ảnh tách nền (trong suốt): 2 VĐV đứng chồng nhẹ lên nhau cho tự nhiên.
// Ảnh gốc (có nền): chia đôi ô, không chồng lên nhau.
export function slotRect(box, size, idx, opaque) {
  if (size < 2) return { ...box };
  const w = Math.round(box.w * (opaque ? 0.5 : 0.62));
  const x = idx === 0 ? box.x : box.x + box.w - w;
  return { x, y: box.y, w, h: box.h };
}

export const isOpaquePhoto = (data) => /^data:image\/jpe?g/i.test(data || '');

// Vẽ ảnh VĐV vào ô. Ảnh đã căn sẵn đúng tỷ lệ ô thì phủ kín ô;
// ảnh cũ (khung 4:5 trước khi có khung mới) thì đặt cao bằng ô, căn giữa, chân ảnh chạm đáy ô.
export function drawInSlot(ctx, img, slot) {
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  ctx.save();
  ctx.beginPath();
  ctx.rect(slot.x, slot.y, slot.w, slot.h);
  ctx.clip();
  const ia = iw / ih;
  const sa = slot.w / slot.h;
  if (Math.abs(ia - sa) / sa < 0.12) {
    const s = Math.max(slot.w / iw, slot.h / ih);
    ctx.drawImage(img, slot.x + (slot.w - iw * s) / 2, slot.y + (slot.h - ih * s) / 2, iw * s, ih * s);
  } else {
    const s = Math.min(slot.h / ih, (slot.w * 1.1) / iw);
    const w = iw * s; const h = ih * s;
    ctx.drawImage(img, slot.x + (slot.w - w) / 2, slot.y + slot.h - h, w, h);
  }
  ctx.restore();
}

// Hình người mờ khi VĐV chưa có ảnh.
export function drawSilhouette(ctx, slot) {
  ctx.save();
  ctx.fillStyle = '#dfe4ec';
  const cx = slot.x + slot.w / 2;
  const r = Math.min(slot.w, slot.h) * 0.17;
  ctx.beginPath();
  ctx.arc(cx, slot.y + slot.h * 0.36, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.ellipse(cx, slot.y + slot.h * 1.02, r * 2.1, slot.h * 0.42, 0, Math.PI, 0);
  ctx.fill();
  ctx.restore();
}

// Ảnh khung BTC tải lên: nếu PNG có ô trong suốt thì lấy ô đó; nếu không thì tìm ô trắng liền khối ở giữa khung.
// Trả về { frame: JPEG data URL (ô tô trắng), hole: PNG data URL mặt nạ }.
export async function prepareCustomFrame(img) {
  const c = canvasOf();
  const ctx = c.getContext('2d', { willReadFrequently: true });
  const iw = img.naturalWidth || img.width;
  const ih = img.naturalHeight || img.height;
  const s = Math.max(FRAME_W / iw, FRAME_H / ih);
  ctx.drawImage(img, (FRAME_W - iw * s) / 2, (FRAME_H - ih * s) / 2, iw * s, ih * s);
  const px = ctx.getImageData(0, 0, FRAME_W, FRAME_H).data;
  const n = FRAME_W * FRAME_H;
  const mask = new Uint8ClampedArray(n);
  let transparent = 0;
  for (let p = 0; p < n; p++) if (px[p * 4 + 3] < 250) transparent++;
  if (transparent > n * 0.05) {
    for (let p = 0; p < n; p++) mask[p] = 255 - px[p * 4 + 3];
  } else {
    // Loang từ giữa khung qua các điểm gần trắng.
    const white = (p) => px[p * 4] >= 240 && px[p * 4 + 1] >= 240 && px[p * 4 + 2] >= 240;
    let seed = -1;
    const cx = FRAME_W >> 1; const cy = FRAME_H >> 1;
    for (let r = 0; r < 200 && seed < 0; r += 4) {
      for (const [dx, dy] of [[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]]) {
        const p = (cy + dy) * FRAME_W + cx + dx;
        if (white(p)) { seed = p; break; }
      }
    }
    if (seed < 0) throw new Error('Không thấy ô trắng ở giữa khung. Hãy dùng khung có ô trống màu trắng hoặc PNG có ô trong suốt.');
    const stack = [seed];
    mask[seed] = 255;
    let area = 0;
    while (stack.length) {
      const p = stack.pop();
      area++;
      const x = p % FRAME_W;
      const nb = [p - FRAME_W, p + FRAME_W, x > 0 ? p - 1 : -1, x < FRAME_W - 1 ? p + 1 : -1];
      for (const q of nb) {
        if (q >= 0 && q < n && !mask[q] && white(q)) { mask[q] = 255; stack.push(q); }
      }
    }
    if (area < n * 0.08) throw new Error('Ô trắng ở giữa khung quá nhỏ.');
    if (area > n * 0.7) throw new Error('Không tách được ô ảnh: nền khung cũng màu trắng. Hãy dùng PNG có ô trong suốt.');
  }
  // Ảnh khung: phần ô tô trắng, lưu JPEG cho nhẹ.
  const out = canvasOf();
  const octx = out.getContext('2d');
  octx.fillStyle = '#fff';
  octx.fillRect(0, 0, FRAME_W, FRAME_H);
  octx.drawImage(c, 0, 0);
  let q = 0.9;
  let frame = out.toDataURL('image/jpeg', q);
  while (frame.length > 900000 && q > 0.5) { q -= 0.1; frame = out.toDataURL('image/jpeg', q); }
  const mc = canvasOf();
  const mctx = mc.getContext('2d');
  const mid = mctx.createImageData(FRAME_W, FRAME_H);
  for (let p = 0; p < n; p++) {
    const v = mask[p];
    mid.data[p * 4] = v; mid.data[p * 4 + 1] = v; mid.data[p * 4 + 2] = v; mid.data[p * 4 + 3] = 255;
  }
  mctx.putImageData(mid, 0, 0);
  return { frame, hole: mc.toDataURL('image/png') };
}
