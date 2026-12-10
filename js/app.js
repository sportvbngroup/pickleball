import { session, onSession, initFirebase, signIn, signOutUser, ROLE_LABEL, isStaff } from './firebase.js';
import { watchSettings, getAsset } from './store.js';
import { esc, icon, safeImg } from './dom.js';
import * as landing from './views/landing.js';

// Các trang khác tải khi cần, để trang chủ mở nhanh (khách không phải tải code trang BTC).
const lazy = (load) => { let p = null; return () => (p ||= load().catch((err) => { p = null; throw err; })); };
const V = {
  register: lazy(() => import('./views/register.js')),
  profile: lazy(() => import('./views/profile.js')),
  myProfiles: lazy(() => import('./views/my-profiles.js')),
  sponsor: lazy(() => import('./views/sponsor.js')),
  sponsorDone: lazy(() => import('./views/sponsor-done.js')),
  login: lazy(() => import('./views/login.js')),
  adminHub: lazy(() => import('./views/admin-hub.js')),
  adminPlayers: lazy(() => import('./views/admin-players.js')),
  adminSponsors: lazy(() => import('./views/admin-sponsors.js')),
  adminSettings: lazy(() => import('./views/admin-settings.js')),
  adminAccounts: lazy(() => import('./views/admin-accounts.js')),
  checkin: lazy(() => import('./views/checkin.js')),
  outbox: lazy(() => import('./views/outbox.js')),
};

const ROUTES = {
  '/': { view: landing, tab: '/' },
  '/dang-ky': { view: V.register, tab: '/dang-ky', param: true },
  '/ho-so': { view: V.myProfiles, tab: '/ho-so', param: true, paramView: V.profile },
  '/tai-tro': { view: V.sponsor, tab: '/tai-tro' },
  '/tai-tro-xong': { view: V.sponsorDone, tab: '/tai-tro', param: true },
  '/dang-nhap': { view: V.login, tab: '/quan-tri' },
  '/quan-tri': { view: V.adminHub, tab: '/quan-tri' },
  '/vdv': { view: V.adminPlayers, tab: '/quan-tri', staff: true },
  '/nha-tai-tro': { view: V.adminSponsors, tab: '/quan-tri', staff: true },
  '/cai-dat': { view: V.adminSettings, tab: '/quan-tri', staff: true },
  '/tai-khoan': { view: V.adminAccounts, tab: '/quan-tri', staff: true },
  '/checkin': { view: V.checkin, tab: '/checkin', param: true, staff: true },
  '/hop-thu': { view: V.outbox, tab: '/quan-tri', staff: true },
};

// Link dạng ?go=/ho-so/abc (dùng khi mở bằng Chrome từ app Zalo/Facebook) chuyển thành #/ho-so/abc.
{
  const go = new URLSearchParams(location.search).get('go');
  if (go && /^\/[\w\-/]*$/.test(go)) history.replaceState(null, '', `${location.pathname}#${go}`);
}

const viewEl = document.getElementById('view');
let cleanup = null;
let settings = null;

function currentRoute() {
  const [rawPath, qs = ''] = (location.hash.replace(/^#/, '') || '/').split('?');
  const path = rawPath || '/';
  const query = Object.fromEntries(new URLSearchParams(qs));
  if (ROUTES[path]) return { path, route: ROUTES[path], params: {}, query };
  const [, base, id] = path.match(/^(\/[^/]+)\/(.+)$/) || [];
  if (base && ROUTES[base]?.param) {
    const r = ROUTES[base];
    return { path: base, route: { ...r, view: r.paramView || r.view }, params: { id: decodeURIComponent(id) }, query };
  }
  return { path: '/', route: ROUTES['/'], params: {}, query };
}

function tabs() {
  const list = [
    { path: '/', label: 'Trang chủ', icon: 'home' },
    { path: '/dang-ky', label: 'Đăng ký', icon: 'form' },
    isStaff() ? { path: '/checkin', label: 'Check-in', icon: 'scan' } : { path: '/ho-so', label: 'Hồ sơ', icon: 'user' },
    { path: '/tai-tro', label: 'Tài trợ', icon: 'gift' },
    { path: '/quan-tri', label: 'BTC', icon: 'shield' },
  ];
  return list;
}

function renderNav() {
  const active = currentRoute().route.tab;
  const html = tabs().map((t) => `
    <a class="tab" href="#${t.path}" ${t.path === active ? 'aria-current="page"' : ''}>
      ${icon(t.icon)}<span>${t.label}</span>
    </a>`).join('');
  document.getElementById('tabbar').innerHTML = html;
  document.getElementById('topnav').innerHTML = html;
}

function accountHtml() {
  if (!session.ready || !session.user) return '';
  return `<div class="account"><span class="who"><b>${esc(session.user.name)}</b><small>${esc(ROLE_LABEL[session.role] || session.role)}</small></span>
    <button class="icon-btn" data-action="sign-out" title="Đăng xuất" aria-label="Đăng xuất">${icon('logout')}</button></div>`;
}

function renderChrome() {
  document.getElementById('topbar-account').innerHTML = accountHtml();
  const banner = document.getElementById('banner');
  if (session.error) {
    banner.textContent = session.error;
    banner.hidden = false;
  } else if (session.demo) {
    banner.innerHTML = '<b>Chế độ demo.</b> Dữ liệu chỉ lưu trên trình duyệt này, email được giả lập. <a href="?demo=0#/">Thoát demo</a>';
    banner.hidden = false;
  } else {
    banner.hidden = true;
  }
  if (settings) {
    document.getElementById('brand-name').textContent = settings.name;
    document.title = `${settings.name} – Giải Pickleball`;
  }
}

async function renderLogo() {
  if (!document.getElementById('brand-logo')) return; // thanh trên cùng không còn hiện logo VBN GROUP (09/12/2026)
  const logo = safeImg(await getAsset('logo').catch(() => ''));
  const el = document.getElementById('brand-logo');
  if (!el) return;
  el.innerHTML = logo ? `<img src="${logo}" alt="">` : '<span class="ball"></span>';
}

function renderView() {
  if (cleanup) cleanup();
  cleanup = null;
  const { route, params, query } = currentRoute();
  const host = document.createElement('div');
  host.className = 'page';
  viewEl.replaceChildren(host);
  if (route.staff && session.ready && !isStaff()) {
    host.innerHTML = `<div class="container narrow"><div class="card stack"><h1>Cần đăng nhập</h1>
      <p class="muted">Trang này dành cho BTC và nhân sự check-in.</p>
      <a class="btn" href="#/dang-nhap">Đăng nhập</a></div></div>`;
  } else if (route.staff && !session.ready) {
    host.innerHTML = '<div class="container"><p class="muted">Đang kết nối…</p></div>';
  } else if (typeof route.view === 'function') {
    const token = ++viewToken;
    host.innerHTML = '<div class="container"><p class="muted">Đang tải…</p></div>';
    route.view().then((mod) => {
      if (token !== viewToken) return;
      host.innerHTML = '';
      cleanup = mod.render(host, { session, params, query }) || null;
    }).catch((err) => {
      console.error(err);
      if (token !== viewToken) return;
      host.innerHTML = `<div class="container narrow"><div class="card stack"><h1>Không tải được trang</h1>
        <p class="muted">Mạng đang chậm hoặc vừa có bản cập nhật. Tải lại trang để thử lại.</p>
        <button class="btn" onclick="location.reload()">Tải lại</button></div></div>`;
    });
  } else {
    viewToken++;
    cleanup = route.view.render(host, { session, params, query }) || null;
  }
  renderNav();
}
let viewToken = 0;

document.addEventListener('click', (e) => {
  const action = e.target.closest('[data-action]')?.dataset.action;
  if (action === 'sign-in') signIn();
  if (action === 'sign-out') signOutUser().then(() => { location.hash = '#/'; });
});

window.addEventListener('hashchange', () => {
  renderView();
  viewEl.focus({ preventScroll: true });
  window.scrollTo(0, 0);
});

let lastRole = null;
onSession(() => {
  renderChrome();
  // Chỉ dựng lại trang khi quyền thay đổi, để không mất dữ liệu đang nhập.
  if (session.role !== lastRole) {
    lastRole = session.role;
    renderView();
  }
});

watchSettings((s) => {
  settings = s;
  renderChrome();
});

renderChrome();
renderView();
initFirebase().then(renderLogo);
// Rảnh thì tải trước trang Đăng ký và Hồ sơ, khách bấm là mở ngay.
const idle = window.requestIdleCallback || ((fn) => setTimeout(fn, 1500));
idle(() => { V.register().catch(() => {}); V.myProfiles().catch(() => {}); V.profile().catch(() => {}); });
window.addEventListener('vbn-logo-changed', renderLogo);

// Android/Chrome: giữ lời mời cài app để nút "Cài app" dùng được.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__installPrompt = e;
  window.dispatchEvent(new Event('vbn-install-ready'));
});
