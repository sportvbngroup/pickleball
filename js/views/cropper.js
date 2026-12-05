// Hộp thoại căn khung ảnh: kéo để di chuyển, chụm hai ngón hoặc kéo thanh trượt để phóng to.
import { openModal, icon } from '../dom.js';
import { loadImageFromFile, coverView, clampView, cropToDataUrl, PHOTO_W, PHOTO_H } from '../core/image.js';

export async function openCropper(file, title = 'Căn khung ảnh') {
  const img = await loadImageFromFile(file);
  let view = coverView(img);
  const base = view.minScale;

  return new Promise((resolve) => {
    const { el, close } = openModal(title, `
      <p class="muted small">Kéo ảnh để căn mặt vào giữa khung. Chụm hai ngón hoặc dùng thanh trượt để phóng to.</p>
      <div class="crop-stage"><canvas class="crop-canvas"></canvas><div class="crop-guide" aria-hidden="true"></div></div>
      <label class="field"><span class="field-label">Phóng to</span>
        <input type="range" class="crop-zoom" min="1" max="4" step="0.01" value="1"></label>
      <div class="row gap">
        <button class="btn btn-ghost" type="button" data-crop="cancel">Huỷ</button>
        <button class="btn" type="button" data-crop="ok">${icon('check')} Dùng ảnh này</button>
      </div>`);
    const canvas = el.querySelector('canvas');
    const zoom = el.querySelector('.crop-zoom');
    const stage = el.querySelector('.crop-stage');
    const cssW = Math.min(320, window.innerWidth - 64);
    const cssH = cssW * (PHOTO_H / PHOTO_W);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    stage.style.width = `${cssW}px`;
    stage.style.height = `${cssH}px`;
    canvas.width = Math.round(cssW * dpr);
    canvas.height = Math.round(cssH * dpr);
    const ctx = canvas.getContext('2d');
    const k = cssW / PHOTO_W; // pixel hiển thị trên mỗi pixel khung xuất

    function draw() {
      view = clampView(img, view);
      const sw = PHOTO_W / view.scale;
      const sh = PHOTO_H / view.scale;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.drawImage(img, view.cx - sw / 2, view.cy - sh / 2, sw, sh, 0, 0, canvas.width, canvas.height);
    }

    const pointers = new Map();
    let pinchStart = null;
    canvas.addEventListener('pointerdown', (e) => {
      canvas.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinchStart = { d: Math.hypot(a.x - b.x, a.y - b.y), scale: view.scale };
      }
    });
    canvas.addEventListener('pointermove', (e) => {
      const prev = pointers.get(e.pointerId);
      if (!prev) return;
      const cur = { x: e.clientX, y: e.clientY };
      pointers.set(e.pointerId, cur);
      if (pointers.size === 2 && pinchStart) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        view.scale = Math.min(base * 4, Math.max(base, pinchStart.scale * (d / pinchStart.d)));
        zoom.value = String(view.scale / base);
      } else if (pointers.size === 1) {
        view.cx -= (cur.x - prev.x) / (view.scale * k);
        view.cy -= (cur.y - prev.y) / (view.scale * k);
      }
      draw();
    });
    const up = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinchStart = null; };
    canvas.addEventListener('pointerup', up);
    canvas.addEventListener('pointercancel', up);
    canvas.addEventListener('wheel', (e) => {
      e.preventDefault();
      view.scale = Math.min(base * 4, Math.max(base, view.scale * (e.deltaY < 0 ? 1.06 : 0.94)));
      zoom.value = String(view.scale / base);
      draw();
    }, { passive: false });
    zoom.addEventListener('input', () => { view.scale = base * Number(zoom.value); draw(); });

    let done = false;
    let obs = null;
    const finish = (value) => {
      if (done) return;
      done = true;
      obs?.disconnect();
      close();
      resolve(value);
    };
    el.addEventListener('click', (e) => {
      const act = e.target.closest('[data-crop]')?.dataset.crop;
      if (act === 'cancel') finish(null);
      if (act === 'ok') finish(cropToDataUrl(img, view));
    });
    // Đóng bằng nút X hoặc bấm ra ngoài.
    const wrap = el.closest('.modal-wrap');
    obs = new MutationObserver(() => { if (!wrap.isConnected) finish(null); });
    obs.observe(document.body, { childList: true });
    draw();
  });
}
