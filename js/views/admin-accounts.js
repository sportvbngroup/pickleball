import { esc, icon, toast } from '../dom.js';
import { isAdmin, session, ROLE_LABEL, createManagedAccount, changeMyPassword } from '../firebase.js';
import { watchRoles, watchPendingRoles, setRole, removeRole, dismissPending } from '../store.js';
import { validateUsername, validatePassword, generatePassword, normalizeUsername } from '../core/accounts.js';
import { ADMIN_EMAIL } from '../firebase-config.js';

export function render(el) {
  if (!isAdmin()) { el.innerHTML = '<div class="container"><div class="card">Chỉ quản trị viên xem được mục này.</div></div>'; return null; }
  if (session.demo) {
    el.innerHTML = `<div class="container narrow"><div class="card stack"><h1>Tài khoản</h1>
      <p class="muted">Chế độ demo không tạo tài khoản thật. Ở trang Đăng nhập, gõ tên bắt đầu bằng “checkin” để thử quyền nhân sự check-in, tên khác để thử quyền quản trị.</p></div></div>`;
    return null;
  }
  let roles = [];
  let pending = [];
  let created = null;
  let formErr = '';

  function draw() {
    const roleSelect = (cur) => `<select data-role style="min-height:36px;width:auto;padding:4px 10px">
      <option value="checkin" ${cur === 'checkin' ? 'selected' : ''}>${ROLE_LABEL.checkin}</option>
      <option value="admin" ${cur === 'admin' ? 'selected' : ''}>${ROLE_LABEL.admin}</option></select>`;
    el.innerHTML = `
      <div class="container narrow stack">
        <h1>Tài khoản</h1>
        <p class="muted small">Quản trị viên chính: ${esc(ADMIN_EMAIL)} (luôn có toàn quyền). Nhân sự check-in chỉ tra cứu và check-in VĐV.</p>
        <section class="card stack">
          <h2>Tạo tài khoản mới</h2>
          <form class="stack" data-create>
            <label class="field"><span class="field-label">Họ tên</span><input name="name" required></label>
            <label class="field"><span class="field-label">Tên đăng nhập</span><input name="username" autocapitalize="none" spellcheck="false" required></label>
            <label class="field"><span class="field-label">Mật khẩu</span>
              <div class="row gap" style="flex-wrap:nowrap"><input name="password" required><button type="button" class="btn btn-small btn-ghost" data-gen>Tạo ngẫu nhiên</button></div></label>
            <label class="field"><span class="field-label">Quyền</span>${roleSelect('checkin').replace('data-role', 'name="role"')}</label>
            ${formErr ? `<p class="note">${esc(formErr)}</p>` : ''}
            ${created ? `<div class="okbox">Đã tạo: <b>${esc(created.username)}</b> / <b>${esc(created.password)}</b>. Gửi thông tin này cho người dùng; mật khẩu không hiện lại.</div>` : ''}
            <button class="btn" type="submit">Tạo tài khoản</button>
          </form>
        </section>
        ${pending.length ? `<section class="card stack"><h2>Chờ cấp quyền (${pending.length})</h2>
          ${pending.map((p) => `<div class="item" data-pending="${esc(p.id)}"><div class="item-title">${esc(p.name)}</div><div class="small muted">${esc(p.email)}</div>
            <div class="item-actions">${roleSelect('checkin')}<button class="btn btn-small btn-ok" data-act="grant">Cấp quyền</button>
            <button class="btn btn-small btn-ghost" data-act="dismiss">Bỏ qua</button></div></div>`).join('')}</section>` : ''}
        <section class="card stack"><h2>Đang có quyền (${roles.length})</h2>
          ${roles.map((r) => `<div class="item" data-uid="${esc(r.id)}">
            <div class="item-head"><div><div class="item-title">${esc(r.name || r.username || r.email)}</div>
              <div class="small muted">${esc(r.username ? `Tên đăng nhập: ${r.username}` : r.email || '')}</div></div>
              <span class="pill ${r.role === 'admin' ? 'pill-navy' : ''}">${esc(ROLE_LABEL[r.role] || r.role)}</span></div>
            ${r.id !== session.user?.uid ? `<div class="item-actions">${roleSelect(r.role)}<button class="btn btn-small btn-ghost" data-act="remove" style="color:var(--red)">Thu hồi quyền</button></div>` : '<p class="small muted">Tài khoản của bạn</p>'}
          </div>`).join('') || '<p class="muted">Chưa có tài khoản nào.</p>'}
        </section>
        ${session.user?.username ? `<section class="card stack"><h2>Đổi mật khẩu của tôi</h2>
          <form class="stack" data-pass><input name="cur" type="password" placeholder="Mật khẩu hiện tại" autocomplete="current-password">
          <input name="next" type="password" placeholder="Mật khẩu mới" autocomplete="new-password"><button class="btn btn-ghost" type="submit">Đổi mật khẩu</button></form></section>` : ''}
      </div>`;
  }

  el.addEventListener('click', async (e) => {
    if (e.target.closest('[data-gen]')) { el.querySelector('[name=password]').value = generatePassword(); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const row = e.target.closest('[data-pending],[data-uid]');
    try {
      if (act === 'grant') {
        const p = pending.find((x) => x.id === row.dataset.pending);
        await setRole(p.id, { role: row.querySelector('[data-role]').value, name: p.name, email: p.email, createdBy: session.user.uid, createdVia: 'google' });
        toast('Đã cấp quyền.');
      }
      if (act === 'dismiss') await dismissPending(row.dataset.pending);
      if (act === 'remove' && window.confirm('Thu hồi quyền của tài khoản này?')) { await removeRole(row.dataset.uid); toast('Đã thu hồi quyền.'); }
    } catch (err) { toast(err.message, 'error'); }
  });
  el.addEventListener('change', async (e) => {
    if (!e.target.matches('[data-role]')) return;
    const uid = e.target.closest('[data-uid]')?.dataset.uid;
    if (!uid) return;
    try { await setRole(uid, { role: e.target.value }); toast('Đã đổi quyền.'); } catch (err) { toast(err.message, 'error'); }
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    const f = e.target;
    if (f.matches('[data-pass]')) {
      const err = validatePassword(f.elements.next.value, session.user.username) || await changeMyPassword(f.elements.cur.value, f.elements.next.value);
      toast(err || 'Đã đổi mật khẩu.', err ? 'error' : 'ok');
      return;
    }
    if (!f.matches('[data-create]')) return;
    const username = normalizeUsername(f.elements.username.value);
    const password = f.elements.password.value;
    formErr = validateUsername(username) || validatePassword(password, username) || (f.elements.name.value.trim() ? '' : 'Nhập họ tên.');
    created = null;
    if (formErr) { draw(); return; }
    const res = await createManagedAccount({ username, password, name: f.elements.name.value.trim(), role: f.elements.role.value });
    if (res.error) formErr = res.error; else created = { username, password };
    draw();
  });

  const stops = [watchRoles((r) => { roles = r; draw(); }), watchPendingRoles((p) => { pending = p; draw(); })];
  draw();
  return () => stops.forEach((s) => s());
}
