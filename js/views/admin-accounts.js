import { esc, icon, toast } from '../dom.js';
import { isAdmin, session, ROLE_LABEL, createManagedAccount, changeMyPassword } from '../firebase.js';
import { watchRoles, watchPendingRoles, watchInvites, setRole, removeRole, dismissPending, addInvite, removeInvite } from '../store.js';
import { validateUsername, validatePassword, generatePassword, normalizeUsername } from '../core/accounts.js';
import { isValidEmail, normalizeEmail } from '../core/registration.js';
import { ADMIN_EMAILS } from '../firebase-config.js';

export function render(el) {
  if (!isAdmin()) { el.innerHTML = '<div class="container"><div class="card">Chỉ quản trị viên xem được mục này.</div></div>'; return null; }
  if (session.demo) {
    el.innerHTML = `<div class="container narrow"><div class="card stack"><h1>Tài khoản</h1>
      <p class="muted">Chế độ demo không tạo tài khoản thật. Ở trang Đăng nhập, gõ tên bắt đầu bằng “checkin” để thử quyền nhân sự check-in, tên khác để thử quyền quản trị.</p></div></div>`;
    return null;
  }
  let roles = [];
  let pending = [];
  let invites = [];
  let created = null;
  let formErr = '';
  let inviteErr = '';
  let showPassword = false;

  const roleSelect = (cur, attr = 'data-role') => `<select ${attr} style="min-height:40px;width:auto;padding:4px 10px">
    <option value="checkin" ${cur === 'checkin' ? 'selected' : ''}>${ROLE_LABEL.checkin}</option>
    <option value="admin" ${cur === 'admin' ? 'selected' : ''}>${ROLE_LABEL.admin}</option></select>`;

  function draw() {
    const roleEmails = new Set(roles.map((r) => String(r.email || '').toLowerCase()));
    const waiting = invites.filter((i) => !roleEmails.has(i.email));
    el.innerHTML = `
      <div class="container narrow stack">
        <h1>Tài khoản</h1>
        <p class="muted small">Quản trị viên chính: ${esc(ADMIN_EMAILS.join(', '))} (luôn có toàn quyền). Nhân sự check-in chỉ tra cứu và check-in VĐV; quản trị viên làm được mọi việc.</p>

        <section class="card stack">
          <h2>${icon('mail')} Thêm bằng Gmail</h2>
          <form class="stack" data-invite>
            <label class="field"><span class="field-label">Gmail (tài khoản Google)</span>
              <input name="email" type="email" inputmode="email" autocapitalize="none" spellcheck="false" placeholder="ten@gmail.com" required></label>
            <label class="field"><span class="field-label">Họ tên (không bắt buộc)</span><input name="name" maxlength="60"></label>
            <label class="field"><span class="field-label">Quyền</span>${roleSelect('checkin', 'name="role"')}</label>
            ${inviteErr ? `<p class="note">${esc(inviteErr)}</p>` : ''}
            <button class="btn" type="submit">Thêm</button>
            <p class="muted small" style="margin:0">Người được thêm mở website → BTC → <b>Đăng nhập bằng Google</b> đúng Gmail này là có quyền ngay, không cần mật khẩu riêng.</p>
          </form>
        </section>

        ${waiting.length ? `<section class="card stack"><h2>Đã thêm, chờ đăng nhập lần đầu (${waiting.length})</h2>
          ${waiting.map((i) => `<div class="item" data-invite-email="${esc(i.email)}">
            <div class="item-head"><div><div class="item-title">${esc(i.name || i.email)}</div><div class="small muted">${esc(i.email)}</div></div>
              <span class="pill ${i.role === 'admin' ? 'pill-navy' : ''}">${esc(ROLE_LABEL[i.role] || i.role)}</span></div>
            <div class="item-actions"><button class="btn btn-small btn-ghost" data-act="uninvite" style="color:var(--red)">Xoá</button></div>
          </div>`).join('')}</section>` : ''}

        ${pending.length ? `<section class="card stack"><h2>Đăng nhập Google, chờ cấp quyền (${pending.length})</h2>
          ${pending.map((p) => `<div class="item" data-pending="${esc(p.id)}"><div class="item-title">${esc(p.name)}</div><div class="small muted">${esc(p.email)}</div>
            <div class="item-actions">${roleSelect('checkin')}<button class="btn btn-small btn-ok" data-act="grant">Cấp quyền</button>
            <button class="btn btn-small btn-ghost" data-act="dismiss">Bỏ qua</button></div></div>`).join('')}</section>` : ''}

        <section class="card stack"><h2>Đang có quyền (${roles.length})</h2>
          ${roles.map((r) => `<div class="item" data-uid="${esc(r.id)}" data-email="${esc(r.email || '')}">
            <div class="item-head"><div><div class="item-title">${esc(r.name || r.username || r.email)}</div>
              <div class="small muted">${esc(r.username ? `Tên đăng nhập: ${r.username}` : r.email || '')}</div></div>
              <span class="pill ${r.role === 'admin' ? 'pill-navy' : ''}">${esc(ROLE_LABEL[r.role] || r.role)}</span></div>
            ${r.id !== session.user?.uid ? `<div class="item-actions">${roleSelect(r.role)}<button class="btn btn-small btn-ghost" data-act="remove" style="color:var(--red)">Thu hồi quyền</button></div>` : '<p class="small muted">Tài khoản của bạn</p>'}
          </div>`).join('') || '<p class="muted">Chưa có tài khoản nào ngoài quản trị viên chính.</p>'}
        </section>

        <section class="card stack">
          <button class="btn btn-ghost btn-small" data-act="toggle-pass" style="width:fit-content">${showPassword ? 'Ẩn' : 'Tạo'} tài khoản tên đăng nhập/mật khẩu (cho người không dùng Gmail)</button>
          ${showPassword ? `<form class="stack" data-create>
            <label class="field"><span class="field-label">Họ tên</span><input name="name" required></label>
            <label class="field"><span class="field-label">Tên đăng nhập</span><input name="username" autocapitalize="none" spellcheck="false" required></label>
            <label class="field"><span class="field-label">Mật khẩu</span>
              <div class="row gap" style="flex-wrap:nowrap"><input name="password" required><button type="button" class="btn btn-small btn-ghost" data-gen>Tạo ngẫu nhiên</button></div></label>
            <label class="field"><span class="field-label">Quyền</span>${roleSelect('checkin', 'name="role"')}</label>
            ${formErr ? `<p class="note">${esc(formErr)}</p>` : ''}
            ${created ? `<div class="okbox">Đã tạo: <b>${esc(created.username)}</b> / <b>${esc(created.password)}</b>. Gửi thông tin này cho người dùng; mật khẩu không hiện lại.</div>` : ''}
            <button class="btn" type="submit">Tạo tài khoản</button>
          </form>` : ''}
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
    if (act === 'toggle-pass') { showPassword = !showPassword; draw(); return; }
    const row = e.target.closest('[data-pending],[data-uid],[data-invite-email]');
    try {
      if (act === 'grant') {
        const p = pending.find((x) => x.id === row.dataset.pending);
        await setRole(p.id, { role: row.querySelector('[data-role]').value, name: p.name, email: p.email, createdBy: session.user.uid, createdVia: 'google' });
        toast('Đã cấp quyền.');
      }
      if (act === 'dismiss') await dismissPending(row.dataset.pending);
      if (act === 'uninvite' && window.confirm(`Xoá ${row.dataset.inviteEmail} khỏi danh sách?`)) { await removeInvite(row.dataset.inviteEmail); toast('Đã xoá.'); }
      if (act === 'remove' && window.confirm('Thu hồi quyền của tài khoản này?')) { await removeRole(row.dataset.uid, row.dataset.email); toast('Đã thu hồi quyền.'); }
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
    if (f.matches('[data-invite]')) {
      const email = normalizeEmail(f.elements.email.value);
      inviteErr = '';
      if (!isValidEmail(email)) inviteErr = 'Email chưa đúng.';
      else if (ADMIN_EMAILS.includes(email)) inviteErr = 'Đây là quản trị viên chính, đã có toàn quyền.';
      else if (roles.some((r) => String(r.email || '').toLowerCase() === email)) inviteErr = 'Gmail này đã có quyền. Đổi quyền ở danh sách bên dưới.';
      if (inviteErr) { draw(); return; }
      try {
        await addInvite(email, f.elements.role.value, f.elements.name.value.trim());
        toast(`Đã thêm ${email}.`);
      } catch (err) { inviteErr = `Chưa thêm được: ${err.message}`; draw(); }
      return;
    }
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

  const stops = [
    watchRoles((r) => { roles = r; draw(); }),
    watchPendingRoles((p) => { pending = p; draw(); }),
    watchInvites((i) => { invites = i; draw(); }),
  ];
  draw();
  return () => stops.forEach((s) => s());
}
