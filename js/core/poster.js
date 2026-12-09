// Dựng poster VĐV 1080x1350 (tỷ lệ 4:5 hợp Facebook/Zalo) trên canvas.
// Nếu BTC tải lên ảnh nền poster đã duyệt (Cài đặt), poster dùng nền đó; ảnh và tên VĐV giữ đúng vị trí.
import { categoryName } from './settings.js';
import { loadImage } from './image.js';
import { safeImg } from '../dom.js';
import { loadFrame, slotRect, drawPlayer, isOpaquePhoto } from './frame.js';

export const POSTER_W = 1080;
export const POSTER_H = 1350;

const RED = '#d71920';
const RED_DARK = '#9f0f16';
const NAVY = '#13294b';
const FONT = '"Be Vietnam Pro", "Segoe UI", Arial, sans-serif';

async function ensureFonts() {
  if (!document.fonts?.load) return;
  try {
    await Promise.all([
      document.fonts.load(`900 120px ${FONT}`),
      document.fonts.load(`800 60px ${FONT}`),
      document.fonts.load(`600 30px ${FONT}`),
    ]);
  } catch { /* dùng font dự phòng */ }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// Chọn cỡ chữ lớn nhất vừa chiều ngang.
function fitFont(ctx, text, weight, maxSize, minSize, maxW) {
  let size = maxSize;
  for (; size > minSize; size -= 2) {
    ctx.font = `${weight} ${size}px ${FONT}`;
    if (ctx.measureText(text).width <= maxW) break;
  }
  ctx.font = `${weight} ${size}px ${FONT}`;
  return size;
}

// Tên dài thì xuống dòng ở khoảng trắng gần giữa nhất.
function splitName(ctx, name, weight, size, maxW) {
  ctx.font = `${weight} ${size}px ${FONT}`;
  if (ctx.measureText(name).width <= maxW) return [name];
  const words = name.split(' ');
  if (words.length < 2) return [name];
  let best = [name];
  let bestDiff = Infinity;
  for (let i = 1; i < words.length; i++) {
    const a = words.slice(0, i).join(' ');
    const b = words.slice(i).join(' ');
    const diff = Math.abs(ctx.measureText(a).width - ctx.measureText(b).width);
    if (diff < bestDiff) { bestDiff = diff; best = [a, b]; }
  }
  return best;
}

function drawDefaultBackground(ctx) {
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);
  // Khối đỏ phía trên, cắt chéo.
  const g = ctx.createLinearGradient(0, 0, POSTER_W, 700);
  g.addColorStop(0, RED);
  g.addColorStop(1, RED_DARK);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(POSTER_W, 0);
  ctx.lineTo(POSTER_W, 560);
  ctx.lineTo(0, 760);
  ctx.closePath();
  ctx.fill();
  // Hoạ tiết lỗ bóng pickleball.
  ctx.save();
  ctx.clip();
  ctx.fillStyle = 'rgba(255,255,255,0.07)';
  for (let y = 40; y < 760; y += 70) {
    for (let x = (y / 70) % 2 ? 35 : 0; x < POSTER_W; x += 70) {
      ctx.beginPath();
      ctx.arc(x, y, 13, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  // Đường kẻ navy mảnh dưới khối đỏ.
  ctx.strokeStyle = NAVY;
  ctx.lineWidth = 10;
  ctx.beginPath();
  ctx.moveTo(0, 784);
  ctx.lineTo(POSTER_W, 584);
  ctx.stroke();
}

function drawPhotoFrame(ctx, img, x, y, w, h) {
  ctx.save();
  ctx.shadowColor = 'rgba(19,41,75,0.35)';
  ctx.shadowBlur = 30;
  ctx.shadowOffsetY = 12;
  roundRect(ctx, x - 10, y - 10, w + 20, h + 20, 34);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.restore();
  ctx.save();
  roundRect(ctx, x, y, w, h, 26);
  ctx.clip();
  if (img) {
    const iw = img.naturalWidth || img.width;
    const ih = img.naturalHeight || img.height;
    const s = Math.max(w / iw, h / ih);
    ctx.drawImage(img, x + (w - iw * s) / 2, y + (h - ih * s) / 2, iw * s, ih * s);
  } else {
    ctx.fillStyle = '#eef1f6';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#c5cdda';
    ctx.beginPath();
    ctx.arc(x + w / 2, y + h * 0.4, w * 0.18, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h * 0.9, w * 0.34, h * 0.26, 0, Math.PI, 0);
    ctx.fill();
  }
  ctx.restore();
}

function drawRibbon(ctx, text, cy) {
  ctx.font = `800 34px ${FONT}`;
  const w = Math.min(ctx.measureText(text).width + 90, POSTER_W - 120);
  const x = (POSTER_W - w) / 2;
  ctx.save();
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 16;
  roundRect(ctx, x, cy - 34, w, 68, 34);
  ctx.fillStyle = RED;
  ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#fff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  fitFont(ctx, text, 800, 34, 20, w - 60);
  ctx.fillText(text, POSTER_W / 2, cy + 1);
  ctx.textBaseline = 'alphabetic';
}

// Poster theo khung BTC thiết kế: nền trắng → ảnh VĐV → khung (đục lỗ) → tên, mã VĐV, logo nhà tài trợ chính.
async function renderFramePoster(canvas, { reg, photos, sponsorLogo, getAsset }) {
  const frame = await loadFrame(reg.category, getAsset);
  const ctx = canvas.getContext('2d');
  const size = reg.players.length;
  const [sponsorImg, ...photoImgs] = await Promise.all([
    safeImg(sponsorLogo) ? loadImage(sponsorLogo).catch(() => null) : null,
    ...reg.players.map((_, i) => (safeImg(photos[i]) ? loadImage(photos[i]).catch(() => null) : null)),
  ]);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, POSTER_W, POSTER_H);
  // Khung có ô: ảnh nằm dưới, khung đè lên. Khung mở: khung làm nền, ảnh đặt lên trên.
  if (frame.kind === 'open') ctx.drawImage(frame.overlay, 0, 0, POSTER_W, POSTER_H);
  reg.players.forEach((_, i) => {
    const opaque = !photos[i] || isOpaquePhoto(photos[i]);
    drawPlayer(ctx, frame, photoImgs[i], slotRect(frame, size, i, opaque), opaque);
  });
  if (frame.kind !== 'open') ctx.drawImage(frame.overlay, 0, 0, POSTER_W, POSTER_H);

  // Tên + mã VĐV trong khoảng trống dưới dải "VẬN ĐỘNG VIÊN CHÍNH THỨC".
  const { top, bottom } = frame.nameBand;
  const band = bottom - top;
  const nameSize = Math.min(size > 1 ? 42 : 56, Math.round(band * 0.55));
  const codeSize = Math.min(size > 1 ? 24 : 28, Math.round(band * 0.3));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  let cols = size > 1 ? [{ x: 292, w: 450 }, { x: 788, w: 450 }] : [{ x: POSTER_W / 2, w: 820 }];
  if (size > 1 && frame.kind === 'open') {
    // Tên căn giữa dưới thẻ ảnh của từng người.
    cols = [0, 1].map((i) => { const r = slotRect(frame, 2, i, true); return { x: r.x + r.w / 2, w: Math.min(410, r.w + 10) }; });
  }
  reg.players.forEach((p, i) => {
    const { x, w } = cols[i];
    const name = p.name.toUpperCase();
    ctx.fillStyle = NAVY;
    fitFont(ctx, name, 900, nameSize, 20, w);
    ctx.fillText(name, x, bottom - codeSize - 14);
    ctx.fillStyle = RED;
    ctx.font = `800 ${codeSize}px ${FONT}`;
    ctx.fillText(p.code || '', x, bottom - 6);
  });

  // Nhà tài trợ chính: ô trắng nhỏ ở góc trên bên trái (vùng trống của khung).
  if (sponsorImg) {
    const sh = 50;
    const iw = sponsorImg.naturalWidth || sponsorImg.width;
    const ih = sponsorImg.naturalHeight || sponsorImg.height;
    const sw = Math.min(220, (iw / ih) * sh);
    const bx = 36; const by = 22; const bw = sw + 112; const bh = 66;
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.12)';
    ctx.shadowBlur = 10;
    roundRect(ctx, bx, by, bw, bh, 12);
    ctx.fillStyle = '#fff';
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = RED;
    ctx.textAlign = 'left';
    ctx.font = `800 14px ${FONT}`;
    ctx.fillText('TÀI TRỢ', bx + 14, by + 30);
    ctx.fillText('CHÍNH', bx + 14, by + 48);
    ctx.drawImage(sponsorImg, bx + 94, by + (bh - sh) / 2, sw, sh);
    ctx.textAlign = 'center';
  }
  return canvas;
}

export async function renderPoster(canvas, { settings, reg, photos = [], logo = '', background = '', sponsorLogo = '', getAsset = null }) {
  await ensureFonts();
  if (settings.posterMode === 'frame') {
    canvas.width = POSTER_W;
    canvas.height = POSTER_H;
    return renderFramePoster(canvas, { reg, photos, sponsorLogo, getAsset });
  }
  canvas.width = POSTER_W;
  canvas.height = POSTER_H;
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'alphabetic';

  const [bgImg, sponsorImg, logoImg, ...photoImgs] = await Promise.all([
    safeImg(background) ? loadImage(background).catch(() => null) : null,
    safeImg(sponsorLogo) ? loadImage(sponsorLogo).catch(() => null) : null,
    safeImg(logo) ? loadImage(logo).catch(() => null) : null,
    ...reg.players.map((_, i) => (safeImg(photos[i]) ? loadImage(photos[i]).catch(() => null) : null)),
  ]);

  if (bgImg) ctx.drawImage(bgImg, 0, 0, POSTER_W, POSTER_H);
  else drawDefaultBackground(ctx);

  if (!bgImg) {
    // Logo BTC.
    if (logoImg) {
      const lh = 96;
      const lw = Math.min(360, (logoImg.naturalWidth / logoImg.naturalHeight) * lh);
      roundRect(ctx, 52, 44, lw + 36, lh + 24, 18);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.drawImage(logoImg, 70, 56, lw, lh);
    } else {
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'left';
      ctx.font = `800 34px ${FONT}`;
      ctx.fillText((settings.organizer || '').toUpperCase(), 60, 92);
    }
    // Tên giải.
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'left';
    fitFont(ctx, settings.name.toUpperCase(), 900, 132, 60, POSTER_W - 120);
    ctx.fillText(settings.name.toUpperCase(), 56, 270);
    // Hạng mục.
    const cat = categoryName(reg.category).toUpperCase();
    ctx.font = `800 36px ${FONT}`;
    const cw = ctx.measureText(cat).width + 56;
    roundRect(ctx, 60, 300, cw, 62, 31);
    ctx.fillStyle = NAVY;
    ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    ctx.fillText(cat, 88, 332);
    ctx.textBaseline = 'alphabetic';
  }

  const pair = reg.players.length > 1;
  const tagline = (settings.posterTagline || '').toUpperCase();
  ctx.textAlign = 'center';

  if (!pair) {
    const w = 560; const h = 700; const x = (POSTER_W - w) / 2; const y = 392;
    drawPhotoFrame(ctx, photoImgs[0], x, y, w, h);
    if (tagline) drawRibbon(ctx, tagline, y + h);
    const name = reg.players[0].name.toUpperCase();
    ctx.fillStyle = NAVY;
    const lines = splitName(ctx, name, 900, 64, POSTER_W - 140);
    lines.forEach((ln, i) => {
      fitFont(ctx, ln, 900, lines.length > 1 ? 54 : 64, 34, POSTER_W - 140);
      ctx.fillText(ln, POSTER_W / 2, lines.length > 1 ? y + h + 92 + i * 56 : y + h + 108);
    });
  } else {
    const w = 450; const h = 562; const y = 420;
    const xs = [70, POSTER_W - 70 - w];
    xs.forEach((x, i) => drawPhotoFrame(ctx, photoImgs[i], x, y, w, h));
    if (tagline) drawRibbon(ctx, tagline, y + h + 4);
    ctx.fillStyle = NAVY;
    xs.forEach((x, i) => {
      const name = reg.players[i].name.toUpperCase();
      const lines = splitName(ctx, name, 900, 46, w);
      lines.forEach((ln, j) => {
        fitFont(ctx, ln, 900, 46, 28, w);
        ctx.fillText(ln, x + w / 2, y + h + 104 + j * 52);
      });
    });
    ctx.save();
    ctx.shadowColor = 'rgba(0,0,0,0.25)';
    ctx.shadowBlur = 14;
    ctx.beginPath();
    ctx.arc(POSTER_W / 2, y + h / 2, 46, 0, Math.PI * 2);
    ctx.fillStyle = RED;
    ctx.fill();
    ctx.restore();
    ctx.fillStyle = '#fff';
    ctx.font = `900 52px ${FONT}`;
    ctx.textBaseline = 'middle';
    ctx.fillText('&', POSTER_W / 2, y + h / 2 + 2);
    ctx.textBaseline = 'alphabetic';
  }

  // Dải chân trang: ngày và địa điểm.
  if (!bgImg) {
    ctx.fillStyle = NAVY;
    ctx.fillRect(0, POSTER_H - 84, POSTER_W, 84);
    const foot = [settings.dateText, settings.venue].filter(Boolean).join('  •  ') || settings.tagline || '';
    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';
    if (sponsorImg) {
      // Nhà tài trợ chính: ô trắng bên phải dải chân trang, chữ ngày/địa điểm dồn sang trái.
      const sh = 60;
      const sw = Math.min(260, ((sponsorImg.naturalWidth || sponsorImg.width) / (sponsorImg.naturalHeight || sponsorImg.height)) * sh);
      const boxW = sw + 120;
      const bx = POSTER_W - boxW - 24;
      roundRect(ctx, bx, POSTER_H - 76, boxW, 68, 14);
      ctx.fillStyle = '#fff';
      ctx.fill();
      ctx.fillStyle = RED;
      ctx.textAlign = 'left';
      ctx.font = `800 15px ${FONT}`;
      ctx.fillText('TÀI TRỢ', bx + 16, POSTER_H - 50);
      ctx.fillText('CHÍNH', bx + 16, POSTER_H - 32);
      ctx.drawImage(sponsorImg, bx + 100, POSTER_H - 72, sw, sh);
      ctx.fillStyle = '#fff';
      fitFont(ctx, foot, 600, 26, 16, bx - 60);
      ctx.fillText(foot, 40, POSTER_H - 42);
      ctx.textAlign = 'center';
    } else {
      fitFont(ctx, foot, 600, 30, 18, POSTER_W - 80);
      ctx.fillText(foot, POSTER_W / 2, POSTER_H - 42);
    }
    ctx.textBaseline = 'alphabetic';
  }
  return canvas;
}

export function posterBlob(canvas) {
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92));
}

export const posterFilename = (settings, reg) => `${settings.name.replace(/[^a-z0-9]+/gi, '-')}-${reg.playerCodes.join('-')}.jpg`;
