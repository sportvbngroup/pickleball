import { signInWithAccount, session } from '../firebase.js';
import { installCardHtml, bindInstall } from './install-card.js';

// Đăng nhập cho BTC và nhân sự check-in.
export function render(el) {
  if (session.user && (session.role === 'admin' || session.role === 'checkin')) {
    location.replace(session.role === 'checkin' ? '#/checkin' : '#/quan-tri');
    return null;
  }
  el.innerHTML = `
    <div class="container narrow stack">
      <h1>Đăng nhập BTC</h1>
      ${session.demo ? '<div class="info small">Demo: nhập tên bất kỳ để vào quyền quản trị; tên bắt đầu bằng “checkin” (vd. checkin1) để thử quyền nhân sự check-in. Mật khẩu bỏ trống.</div>' : ''}
      ${session.user && session.role === 'pending' ? '<div class="note">Tài khoản của bạn đang chờ quản trị viên cấp quyền.</div>' : ''}
      <div class="login-grid">
        <section class="card stack">
          <h2>Tên đăng nhập và mật khẩu</h2>
          <p class="muted small">Dùng tài khoản do quản trị viên cấp (nhân sự check-in, BTC).</p>
          <form class="stack" id="account-login" autocomplete="on">
            <label class="field"><span class="field-label">Tên đăng nhập</span>
              <input name="username" autocomplete="username" autocapitalize="none" spellcheck="false" required></label>
            <label class="field"><span class="field-label">Mật khẩu</span>
              <input name="password" type="password" autocomplete="current-password" ${session.demo ? '' : 'required'}></label>
            <p class="note" id="login-err" hidden></p>
            <button class="btn btn-block" type="submit">Đăng nhập</button>
          </form>
        </section>
        ${session.demo ? '' : `<section class="card stack">
          <h2>Tài khoản Google</h2>
          <p class="muted small">Quản trị viên và nhân sự check-in có Gmail đã được BTC thêm vào thì đăng nhập ở đây, đúng Gmail đó. Gmail chưa được thêm sẽ nằm trong danh sách chờ duyệt.</p>
          <button class="btn btn-ghost btn-block" data-action="sign-in">Đăng nhập bằng Google</button>
        </section>`}
      </div>
      ${installCardHtml()}
    </div>`;
  bindInstall(el);

  el.addEventListener('submit', async (e) => {
    const f = e.target;
    if (f.id !== 'account-login') return;
    e.preventDefault();
    const err = el.querySelector('#login-err');
    const btn = f.querySelector('[type=submit]');
    btn.disabled = true;
    const msg = await signInWithAccount(f.elements.username.value, f.elements.password.value);
    btn.disabled = false;
    err.textContent = msg || '';
    err.hidden = !msg;
  });
  return null;
}
