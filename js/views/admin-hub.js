import { esc, icon } from '../dom.js';
import { session, isStaff, isAdmin } from '../firebase.js';
import { watchRegistrations, watchCheckins, watchSponsors, watchSettings } from '../store.js';
import { computeStats } from '../core/stats.js';
import { CATEGORY_IDS, categoryName } from '../core/settings.js';
import * as login from './login.js';
import { installCardHtml, bindInstall } from './install-card.js';

export function render(el, ctx) {
  if (!session.ready) { el.innerHTML = '<div class="container"><p class="muted">Đang kết nối…</p></div>'; return null; }
  if (!isStaff()) return login.render(el, ctx);

  let regs = [];
  let checkins = {};
  let sponsors = [];
  let settings = null;

  function draw() {
    const { rows, total } = computeStats(regs, checkins);
    const newSponsors = sponsors.filter((s) => s.status === 'received').length;
    const pendingRegs = regs.filter((r) => r.status === 'received').length;
    const mailErrors = regs.filter((r) => ['error', 'partial'].includes(r.mail?.status)).length;
    el.innerHTML = `
      <div class="container stack">
        <div class="row-between"><h1>BTC ${esc(settings?.name || '')}</h1>
          <a class="btn btn-small" href="#/checkin">${icon('scan')} Check-in</a></div>
        <div class="stats">
          <div class="stat stat-red"><b>${total.teams}</b><span>Hồ sơ (đội)</span></div>
          <div class="stat"><b>${total.players}</b><span>VĐV đăng ký</span></div>
          <div class="stat"><b>${total.confirmed}</b><span>VĐV đã xác nhận</span></div>
          <div class="stat"><b>${total.checkedIn}</b><span>VĐV đã check-in</span></div>
        </div>
        <section class="card">
          <table class="cat-table">
            <thead><tr><th>Hạng mục</th><th>Đội</th><th>VĐV</th><th>Xác nhận</th><th>Check-in</th></tr></thead>
            <tbody>${CATEGORY_IDS.map((id) => `<tr><td><b>${esc(categoryName(id))}</b></td>
              <td>${rows[id].teams}</td><td>${rows[id].players}</td><td>${rows[id].confirmed}</td><td>${rows[id].checkedIn}</td></tr>`).join('')}</tbody>
          </table>
        </section>
        ${isAdmin() && (pendingRegs || newSponsors || mailErrors) ? `<div class="info">
          ${pendingRegs ? `<div>• ${pendingRegs} hồ sơ chờ xác nhận tham gia. <a href="#/vdv?status=received">Duyệt ngay</a></div>` : ''}
          ${newSponsors ? `<div>• ${newSponsors} hồ sơ tài trợ mới chưa liên hệ. <a href="#/nha-tai-tro?status=received">Xem</a></div>` : ''}
          ${mailErrors ? `<div>• ${mailErrors} hồ sơ gửi thư lỗi. <a href="#/vdv?mail=error">Gửi lại</a></div>` : ''}
        </div>` : ''}
        <div class="hub-grid">
          <a class="hub-link" href="#/checkin">${icon('scan')}Check-in tại sân<small>Quét QR hoặc tra cứu mã, tên, SĐT</small></a>
          <a class="hub-link" href="#/vdv">${icon('user')}Vận động viên<small>${isAdmin() ? 'Duyệt, sửa, poster, gửi lại thư, xuất file' : 'Tra cứu danh sách'}</small></a>
          ${isAdmin() ? `
          <a class="hub-link" href="#/nha-tai-tro">${icon('gift')}Nhà tài trợ<small>${sponsors.length} hồ sơ</small></a>
          <a class="hub-link" href="#/cai-dat">${icon('edit')}Cài đặt giải<small>Tên giải, gói tài trợ, logo, poster, email</small></a>
          <a class="hub-link" href="#/tai-khoan">${icon('shield')}Tài khoản<small>Quản trị viên, nhân sự check-in</small></a>
          ${session.demo ? `<a class="hub-link" href="#/hop-thu">${icon('mail')}Hộp thư demo<small>Xem email đã giả lập gửi</small></a>` : ''}` : ''}
        </div>
        ${installCardHtml()}
      </div>`;
  }

  const stops = [
    bindInstall(el),
    watchSettings((s) => { settings = s; draw(); }),
    watchRegistrations((r) => { regs = r; draw(); }),
    watchCheckins((c) => { checkins = c; draw(); }),
  ];
  if (isAdmin()) stops.push(watchSponsors((s) => { sponsors = s; draw(); }));
  draw();
  return () => stops.forEach((s) => s());
}
