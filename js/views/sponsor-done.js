import { esc, icon, fmtMoney } from '../dom.js';
import { watchSettings, getSponsor } from '../store.js';
import { SPONSOR_STATUS, packageLabel } from '../core/settings.js';

export function render(el, { params }) {
  let settings = null;
  let sp;

  function draw() {
    if (!settings || sp === undefined) { el.innerHTML = '<div class="container narrow"><p class="muted">Đang tải…</p></div>'; return; }
    if (!sp) {
      el.innerHTML = '<div class="container narrow"><div class="card"><p>Không tìm thấy hồ sơ tài trợ.</p><a class="btn btn-ghost" href="#/tai-tro">Đăng ký tài trợ</a></div></div>';
      return;
    }
    el.innerHTML = `
      <div class="container narrow stack">
        <div class="okbox">${icon('check')} Cảm ơn ${esc(sp.company)}! BTC đã tiếp nhận hồ sơ tài trợ.</div>
        <section class="card stack">
          <h1>Hồ sơ tài trợ</h1>
          <dl class="kv">
            <dt>Doanh nghiệp</dt><dd><b>${esc(sp.company)}</b></dd>
            <dt>Người liên hệ</dt><dd>${esc(sp.contact)}</dd>
            <dt>Điện thoại</dt><dd>${esc(sp.phone)}</dd>
            <dt>Email</dt><dd>${esc(sp.email)}</dd>
            <dt>Gói quan tâm</dt><dd>${esc(packageLabel(settings, sp.packageId) || sp.packageName)}${sp.amount ? ` · ${esc(fmtMoney(sp.amount))}` : ''}</dd>
            ${sp.note ? `<dt>Ghi chú</dt><dd>${esc(sp.note)}</dd>` : ''}
            <dt>Trạng thái</dt><dd><span class="pill pill-red">${esc(SPONSOR_STATUS[sp.status] || sp.status)}</span></dd>
          </dl>
          <p class="muted small">Thư cảm ơn đã được gửi tới ${esc(sp.email)}. BTC sẽ liên hệ để trao đổi chi tiết quyền lợi${settings.hotline ? `; cần gấp, gọi ${esc(settings.hotline)}` : ''}.</p>
        </section>
        <a class="btn btn-ghost" href="#/">← Về trang chủ ${esc(settings.name)}</a>
      </div>`;
  }

  getSponsor(params.id).then((x) => { sp = x; draw(); }).catch(() => { sp = null; draw(); });
  return watchSettings((s) => { settings = s; draw(); });
}
