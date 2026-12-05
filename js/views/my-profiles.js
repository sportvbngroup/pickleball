import { esc, icon } from '../dom.js';
import { categoryName } from '../core/settings.js';

const KEY = 'vbn-my-regs';

export function myRegs() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

// Nhớ hồ sơ đã đăng ký trên máy này để mở lại nhanh.
export function rememberReg(reg) {
  const list = myRegs().filter((r) => r.id !== reg.id);
  list.unshift({ id: reg.id, category: reg.category, names: reg.players.map((p) => p.name), codes: reg.playerCodes });
  try { localStorage.setItem(KEY, JSON.stringify(list.slice(0, 20))); } catch { /* bỏ qua */ }
}

export function render(el) {
  const list = myRegs();
  el.innerHTML = `
    <div class="container narrow stack">
      <h1>Hồ sơ của tôi</h1>
      ${list.length ? `<div class="list">
        ${list.map((r) => `
          <a class="item" href="#/ho-so/${esc(r.id)}" style="text-decoration:none;color:inherit">
            <div class="item-head"><span class="item-title">${esc(r.names.join(' & '))}</span><span class="pill pill-red">${esc(categoryName(r.category))}</span></div>
            <div class="item-meta">${r.codes.map((c) => `<span class="code-tag">${esc(c)}</span>`).join(' · ')}</div>
          </a>`).join('')}
      </div>` : `<div class="card stack">
        <p>Máy này chưa có hồ sơ nào.</p>
        <p class="muted small">Nếu bạn đăng ký trên máy khác, mở email xác nhận và bấm “Mở hồ sơ” để xem mã QR và tải poster.</p>
        <a class="btn" href="#/dang-ky">${icon('form')} Đăng ký thi đấu</a>
      </div>`}
    </div>`;
  return null;
}
