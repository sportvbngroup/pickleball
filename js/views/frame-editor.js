// Đặt ảnh VĐV vào ô trống của khung poster: tự tách nền, kéo để di chuyển, chụm hai ngón/thanh trượt để phóng to.
// Kết quả là ảnh đúng bằng ô của VĐV trong khung (PNG/WebP trong suốt nếu tách nền, JPEG nếu dùng ảnh gốc).
import { openModal, icon, esc } from '../dom.js';
import { loadImageFromFile, loadImage } from '../core/image.js';
import { loadFrame, slotRect, drawInSlot, drawPlayer, withCard, isOpaquePhoto } from '../core/frame.js';
import { removeBackground, alphaBox, transparentShare } from '../core/cutout.js';

const MAX_CHARS = 580000; // giới hạn một ảnh trong Firestore (quy tắc cho phép tới 600.000 ký tự)
const PAD = 46; // phần khung quanh ô ảnh hiển thị trong trình chỉnh

const dims = (img) => ({ w: img.naturalWidth || img.width, h: img.naturalHeight || img.height });

function defaultFit(img, slot, cut) {
  const { w, h } = dims(img);
  if (cut) {
    const ab = alphaBox(img) || { x: 0, y: 0, w, h };
    let s = (slot.h * 0.9) / ab.h;
    if (ab.w * s > slot.w * 1.02) s = (slot.w * 1.02) / ab.w;
    return { s, x: slot.x + slot.w / 2 - (ab.x + ab.w / 2) * s, y: slot.y + slot.h - (ab.y + ab.h) * s };
  }
  const s = Math.max(slot.w / w, slot.h / h);
  return { s, x: slot.x + (slot.w - w * s) / 2, y: slot.y + (slot.h - h * s) / 2 };
}

// Xuất ảnh của ô; tự giảm kích thước nếu quá giới hạn lưu trữ.
function exportSlot(img, fit, slot, cut) {
  let scale = 1;
  for (let i = 0; i < 8; i++) {
    const c = document.createElement('canvas');
    c.width = Math.round(slot.w * scale);
    c.height = Math.round(slot.h * scale);
    const ctx = c.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    if (!cut) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
    const { w, h } = dims(img);
    ctx.drawImage(img, (fit.x - slot.x) * scale, (fit.y - slot.y) * scale, w * fit.s * scale, h * fit.s * scale);
    let data;
    if (cut) {
      data = c.toDataURL('image/webp', 0.9);
      if (!data.startsWith('data:image/webp')) data = c.toDataURL('image/png');
    } else {
      data = c.toDataURL('image/jpeg', 0.88);
    }
    if (data.length <= MAX_CHARS) return data;
    scale *= 0.85;
  }
  throw new Error('Ảnh quá nặng, chưa lưu được. Thử ảnh khác.');
}

export async function openFramePhoto(file, { category, size, idx, partner = '', title = 'Đặt ảnh vào khung', getAsset, cutout = true }) {
  const [src, frame, partnerImg] = await Promise.all([
    loadImageFromFile(file),
    loadFrame(category, getAsset),
    partner ? loadImage(partner).catch(() => null) : null,
  ]);
  const box = frame.box;
  const partnerOpaque = !partner || isOpaquePhoto(partner);
  const partnerSlot = size > 1 ? slotRect(frame, size, 1 - idx, partnerOpaque) : null;
  // Ảnh VĐV tự tách nền sẵn (PNG trong suốt) thì dùng luôn, không cần tách lại.
  const srcTransparent = !/jpe?g/i.test(file.type || '') && Boolean(alphaBox(src)) && transparentShare(src) > 0.03;
  const autoCut = cutout && !srcTransparent;
  const view = { x: box.x - PAD, y: box.y - PAD, w: box.w + PAD * 2, h: box.h + PAD * 2 };

  let cutImg = srcTransparent ? src : null;
  let cutState = srcTransparent ? 'done' : 'working'; // working | done | failed
  let mode = srcTransparent || autoCut ? 'cut' : 'orig';
  const fits = {};

  return new Promise((resolve) => {
    const { el, close } = openModal(title, `
      <div class="fe-status small"></div>
      <div class="fe-stage"><canvas class="fe-canvas"></canvas></div>
      <div class="seg fe-mode" role="group" aria-label="Kiểu ảnh" ${autoCut ? '' : 'hidden'}>
        <button type="button" data-mode="cut">${icon('user')} Tách nền</button>
        <button type="button" data-mode="orig">${icon('camera')} Ảnh gốc</button>
      </div>
      <label class="field"><span class="field-label">Phóng to / thu nhỏ</span>
        <input type="range" class="fe-zoom" min="0.5" max="2.5" step="0.01" value="1"></label>
      <p class="muted small">Kéo ảnh để chỉnh vị trí trong khung. Chụm hai ngón hoặc dùng thanh trượt để phóng to.</p>
      <div class="row gap">
        <button class="btn btn-ghost" type="button" data-act="cancel">Huỷ</button>
        <button class="btn" type="button" data-act="ok">${icon('check')} Dùng ảnh này</button>
      </div>`);
    const canvas = el.querySelector('canvas');
    const status = el.querySelector('.fe-status');
    const zoom = el.querySelector('.fe-zoom');
    const okBtn = el.querySelector('[data-act="ok"]');
    const stage = el.querySelector('.fe-stage');
    const cssW = Math.min(420, window.innerWidth - 56);
    const cssH = cssW * (view.h / view.w);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    stage.style.width = `${cssW}px`;
    stage.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext('2d');
    const k = canvas.width / view.w; // pixel canvas trên mỗi pixel poster
    const kCss = cssW / view.w;

    const curImg = () => (mode === 'cut' ? cutImg : src);
    const curSlot = () => slotRect(frame, size, idx, mode !== 'cut');
    function fit() {
      if (!fits[mode]) {
        const f = defaultFit(curImg(), curSlot(), mode === 'cut');
        fits[mode] = { ...f, base: f.s };
      }
      return fits[mode];
    }

    function setStatus() {
      el.querySelectorAll('[data-mode]').forEach((b) => {
        b.setAttribute('aria-pressed', String(b.dataset.mode === mode));
        b.disabled = b.dataset.mode === 'cut' && cutState !== 'done';
      });
      okBtn.disabled = mode === 'cut' && cutState !== 'done';
      if (cutState === 'failed') status.innerHTML = `<div class="note">Chưa tách được nền (mạng yếu hoặc máy chưa hỗ trợ). Bạn vẫn dùng được ảnh gốc. <button type="button" class="link-btn" data-act="retry">Thử tách lại</button></div>`;
      else if (cutState === 'done') status.innerHTML = '';
    }

    function draw() {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(k, 0, 0, k, -view.x * k, -view.y * k);
      const open = frame.kind === 'open';
      if (open) ctx.drawImage(frame.overlay, view.x, view.y, view.w, view.h, view.x, view.y, view.w, view.h);
      if (partnerSlot) drawPlayer(ctx, frame, partnerImg, partnerSlot, partnerOpaque);
      const img = curImg();
      const slot = curSlot();
      const paint = () => {
        if (img) {
          const f = fit();
          const { w, h } = dims(img);
          ctx.drawImage(img, f.x, f.y, w * f.s, h * f.s);
        } else {
          ctx.globalAlpha = 0.35;
          drawInSlot(ctx, src, slot);
          ctx.globalAlpha = 1;
        }
      };
      if (open && mode !== 'cut') {
        withCard(ctx, slot, paint);
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.rect(slot.x, slot.y, slot.w, slot.h);
        ctx.clip();
        paint();
        ctx.restore();
      }
      if (!open) ctx.drawImage(frame.overlay, view.x, view.y, view.w, view.h, view.x, view.y, view.w, view.h);
      if (partnerSlot && !(open && mode !== 'cut')) {
        ctx.save();
        ctx.setLineDash([12, 8]);
        ctx.lineWidth = 4;
        ctx.strokeStyle = 'rgba(215,25,32,0.85)';
        ctx.strokeRect(slot.x + 2, slot.y + 2, slot.w - 4, slot.h - 4);
        ctx.restore();
      }
    }

    function zoomTo(factor) {
      const img = curImg();
      if (!img) return;
      const f = fit();
      const slot = curSlot();
      const ns = Math.min(f.base * 2.5, Math.max(f.base * 0.5, factor * f.base));
      const cx = slot.x + slot.w / 2; const cy = slot.y + slot.h / 2;
      f.x = cx - (cx - f.x) * (ns / f.s);
      f.y = cy - (cy - f.y) * (ns / f.s);
      f.s = ns;
      zoom.value = String(ns / f.base);
      draw();
    }

    const pointers = new Map();
    let pinch = null;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2 && curImg()) {
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), z: fit().s / fit().base };
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev || !curImg()) return;
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size === 2 && pinch) {
        const [a, b] = [...pointers.values()];
        zoomTo(pinch.z * (Math.hypot(a.x - b.x, a.y - b.y) / pinch.d));
      } else if (pointers.size === 1) {
        const f = fit();
        f.x += (cur.x - prev.x) / kCss;
        f.y += (cur.y - prev.y) / kCss;
        draw();
      }
    });
    const up = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (curImg()) zoomTo((fit().s / fit().base) * (e.deltaY < 0 ? 1.06 : 0.94));
    }, { passive: false });
    zoom.addEventListener('input', () => zoomTo(Number(zoom.value)));

    let done = false;
    let obs = null;
    const finish = (value) => {
      if (done) return;
      done = true;
      obs?.disconnect();
      close();
      resolve(value);
    };

    function startCut() {
      cutState = 'working';
      mode = 'cut';
      setStatus();
      status.innerHTML = '<div class="fe-progress"><span>Đang chuẩn bị tách nền…</span><div class="bar"><i style="width:0%"></i></div></div>';
      const label = status.querySelector('span');
      const bar = status.querySelector('.bar i');
      draw();
      removeBackground(src, (phase, r) => {
        if (done) return;
        if (phase === 'download') {
          label.textContent = `Đang tải bộ tách nền (chỉ lần đầu, khoảng 55 MB): ${Math.round(r * 100)}%`;
          bar.style.width = `${Math.round(r * 100)}%`;
        } else {
          label.textContent = 'Đang tách nền ảnh…';
          bar.style.width = '100%';
        }
      }).then((img) => {
        if (done) return;
        if (!alphaBox(img)) throw new Error('Không thấy người trong ảnh.');
        cutImg = img;
        cutState = 'done';
        delete fits.cut;
        zoom.value = '1';
        setStatus();
        draw();
      }).catch((err) => {
        console.error(err);
        if (done) return;
        cutState = 'failed';
        mode = 'orig';
        zoom.value = String(fit().s / fit().base);
        setStatus();
        draw();
      });
    }

    el.addEventListener('click', (e) => {
      const m = e.target.closest('[data-mode]')?.dataset.mode;
      if (m && m !== mode) {
        mode = m;
        zoom.value = curImg() ? String(fit().s / fit().base) : '1';
        setStatus();
        draw();
        return;
      }
      const act = e.target.closest('[data-act]')?.dataset.act;
      if (act === 'retry') startCut();
      if (act === 'cancel') finish(null);
      if (act === 'ok') {
        const img = curImg();
        if (!img) return;
        try {
          finish(exportSlot(img, fit(), curSlot(), mode === 'cut'));
        } catch (err) {
          status.innerHTML = `<div class="note">${esc(err.message)}</div>`;
        }
      }
    });
    const wrap = el.closest('.modal-wrap');
    obs = new MutationObserver(() => { if (!wrap.isConnected) finish(null); });
    obs.observe(document.body, { childList: true });
    if (autoCut) startCut();
    else { setStatus(); draw(); }
  });
}
