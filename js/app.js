import { session, onSession, initFirebase, signIn, signOutUser, ROLE_LABEL, isStaff } from './firebase.js';
import { watchSettings, getAsset } from './store.js';
import { esc, icon, safeImg } from './dom.js';
import * as landing from './views/landing.js';
import * as register from './views/register.js';
import * as profile from './views/profile.js';
import * as myProfiles from './views/my-profiles.js';
import * as sponsor from './views/sponsor.js';
import * as sponsorDone from './views/sponsor-done.js';
import * as login from './views/login.js';
import * as adminHub from './views/admin-hub.js';
import * as adminPlayers from './views/admin-players.js';
import * as adminSponsors from './views/admin-sponsors.js';
import * as adminSettings from './views/admin-settings.js';
import * as adminAccounts from './views/admin-accounts.js';
import * as checkin from './views/checkin.js';
import * as outbox from './views/outbox.js';

const ROUTES = {
  '/': { view: landing, tab: '/' },
  '/dang-ky': { view: register, tab: '/dang-ky', param: true },
  '/ho-so': { view: myProfiles, tab: '/ho-so', param: true, paramView: profile },
  '/tai-tro': { view: sponsor, tab: '/tai-tro' },
  '/tai-tro-xong': { view: sponsorDone, tab: '/tai-tro', param: true },
  '/dang-nhap': { view: login, tab: '/quan-tri' },
  '/quan-tri': { view: adminHub, tab: '/quan-tri' },
  '/vdv': { view: adminPlayers, tab: '/quan-tri', staff: true },
  '/nha-tai-tro': { view: adminSponsors, tab: '/quan-tri', staff: true },
  '/cai-dat': { view: adminSettings, tab: '/quan-tri', staff: true },
  '/tai-khoan': { view: adminAccounts, tab: '/quan-tri', staff: true },
  '/checkin': { view: checkin, tab: '/checkin', param: true, staff: true },
  '/hop-thu': { view: outbox, tab: '/quan-tri', staff: true },
};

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
  const logo = safeImg(await getAsset('logo').catch(() => ''));
  const el = document.getElementById('brand-logo');
  if (!el) return; // thanh trên cùng không còn hiện logo VBN GROUP (09/12/2026)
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
  } else {
    cleanup = route.view.render(host, { session, params, query }) || null;
  }
  renderNav();
}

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
window.addEventListener('vbn-logo-changed', renderLogo);

// Android/Chrome: giữ lời mời cài app để nút "Cài app" dùng được.
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  window.__installPrompt = e;
  window.dispatchEvent(new Event('vbn-install-ready'));
});
