// Thẻ hướng dẫn đưa website ra màn hình chính điện thoại (mở toàn màn hình như app).
import { icon } from '../dom.js';

export const isStandalone = () => window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
const isIOS = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export function installCardHtml() {
  if (isStandalone()) return '';
  const ios = isIOS();
  return `
    <section class="card install-card" data-install-card>
      <img src="assets/icon-180.png" alt="">
      <div style="flex:1">
        <h2 style="margin-bottom:4px">Cài app lên màn hình điện thoại</h2>
        <p class="muted small" style="margin:0">Mở toàn màn hình như app, có logo VBN, không còn thanh địa chỉ trình duyệt.</p>
        ${ios ? `<ol><li>Mở trang này bằng <b>Safari</b>.</li><li>Bấm nút <b>Chia sẻ</b> ${icon('share')} ở thanh dưới.</li><li>Chọn <b>Thêm vào MH chính</b> → <b>Thêm</b>.</li></ol>`
    : `<ol><li>Mở bằng <b>Chrome</b>, bấm menu ⋮ → <b>Cài đặt ứng dụng</b> (hoặc <b>Thêm vào màn hình chính</b>).</li></ol>
           <button class="btn btn-small" data-install ${window.__installPrompt ? '' : 'hidden'} style="margin-top:8px">${icon('download')} Cài app ngay</button>`}
      </div>
    </section>`;
}

export function bindInstall(el) {
  const sync = () => { const b = el.querySelector('[data-install]'); if (b) b.hidden = !window.__installPrompt; };
  window.addEventListener('vbn-install-ready', sync);
  el.addEventListener('click', async (e) => {
    if (!e.target.closest('[data-install]') || !window.__installPrompt) return;
    window.__installPrompt.prompt();
    await window.__installPrompt.userChoice.catch(() => {});
    window.__installPrompt = null;
    sync();
  });
  return () => window.removeEventListener('vbn-install-ready', sync);
}
