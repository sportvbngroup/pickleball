import { esc, icon, fmtMoney, safeImg } from '../dom.js';
import { watchSettings, getAsset, getCachedSettings, getCategoryCounts } from '../store.js';
import { categories, featuredSorted, packageFull, packageLabel, safeMapUrl, venueEmbedUrl, registrationIsOpen, deadlineText, categoryFull, aboutBlocks } from '../core/settings.js';
import { sponsorAssetName } from '../store.js';
import { myRegs } from './my-profiles.js';
import { inAppBrowser } from '../core/device.js';

// Ảnh tên giải đầu trang chủ (BTC gửi 09/12/2026). Thay được trong Cài đặt.
const DEFAULT_TITLE = 'assets/hero-title.webp?v=20261210';

export function render(el) {
  // Vẽ ngay bằng cài đặt mặc định/đã có, cập nhật khi Firestore trả về.
  let settings = getCachedSettings();
  let titleImg = '';
  let counts = {};
  const sponsorLogos = new Map();

  function loadSponsorLogos() {
    (settings?.featuredSponsors || []).forEach((x) => {
      if (sponsorLogos.has(x.id)) return;
      sponsorLogos.set(x.id, '');
      getAsset(sponsorAssetName(x.id)).then((d) => { sponsorLogos.set(x.id, safeImg(d)); draw(); }).catch(() => {});
    });
  }

  const safeLink = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

  function sponsorMark(x, big = false) {
    const img = sponsorLogos.get(x.id);
    const inner = img ? `<img src="${img}" alt="${esc(x.name)}">` : `<span class="sponsor-name">${esc(x.name)}</span>`;
    const link = safeLink(x.link);
    return link
      ? `<a class="sponsor-logo ${big ? 'big' : ''}" href="${esc(link)}" target="_blank" rel="noopener" title="${esc(x.name)}">${inner}</a>`
      : `<span class="sponsor-logo ${big ? 'big' : ''}" title="${esc(x.name)}">${inner}</span>`;
  }

  function sponsorsHtml(s) {
    const list = featuredSorted(s);
    if (!list.length) return '';
    const main = list.filter((x) => x.packageId === 'main');
    const rest = list.filter((x) => x.packageId !== 'main');
    const groups = [];
    rest.forEach((x) => {
      const g = groups.find((y) => y.id === x.packageId);
      if (g) g.items.push(x); else groups.push({ id: x.packageId, items: [x] });
    });
    return `
      <section class="section sponsor-wall">
        ${main.length ? `<div class="sponsor-main"><span class="sponsor-tier">Nhà tài trợ chính</span>
          <div class="sponsor-logos">${main.map((x) => sponsorMark(x, true)).join('')}</div></div>` : ''}
        ${groups.map((g) => `<div class="sponsor-group"><span class="sponsor-tier">${esc(packageLabel(s, g.id))}</span>
          <div class="sponsor-logos">${g.items.map((x) => sponsorMark(x)).join('')}</div></div>`).join('')}
      </section>`;
  }

  function draw() {
    if (!settings) { el.innerHTML = ''; return; }
    const s = settings;
    const mine = myRegs();
    const cats = categories(s);
    const open = registrationIsOpen(s);
    const deadline = deadlineText(s);
    const links = [
      safeLink(s.facebookUrl) ? `<a href="${esc(safeLink(s.facebookUrl))}" target="_blank" rel="noopener">Fanpage</a>` : '',
      safeLink(s.zaloUrl) ? `<a href="${esc(safeLink(s.zaloUrl))}" target="_blank" rel="noopener">Nhóm Zalo</a>` : '',
    ].filter(Boolean);
    el.innerHTML = `
      <section class="hero">
        <div class="hero-inner">
          ${titleImg || s.name.trim().toUpperCase() === 'VBN OPEN'
            ? `<h1 class="hero-title"><img src="${titleImg || DEFAULT_TITLE}" alt="${esc(s.name)}" width="920" height="314" fetchpriority="high" decoding="async"></h1>`
            : `<h1>${esc(s.name)}</h1><div class="tagline">${esc(s.tagline)}</div>`}
          <div class="hero-cta">
            ${open && cats.length
              ? `<a class="btn btn-lg" href="#/dang-ky">${icon('form')} Đăng ký thi đấu</a>`
              : '<span class="btn btn-lg" aria-disabled="true">Đã đóng đăng ký</span>'}
            <a class="btn btn-lg btn-outline" href="#/tai-tro">${icon('gift')} Đăng ký tài trợ</a>
          </div>
        </div>
      </section>

      <div class="container">
        <div class="event-strip">
          ${s.dateText ? `<span>${icon('calendar')} ${esc(s.dateText)}</span>` : ''}
          ${s.venue ? (safeMapUrl(s.venueMap)
            ? `<a class="hero-venue" href="${esc(safeMapUrl(s.venueMap))}" target="_blank" rel="noopener">${icon('pin')} ${esc(s.venue.split(' – ')[0])}</a>`
            : `<span>${icon('pin')} ${esc(s.venue)}</span>`) : ''}
        </div>
        ${sponsorsHtml(s)}
        ${mine.length ? `<div class="info row-between" style="margin-bottom:18px">
          <span>Bạn đã đăng ký ${mine.length} hồ sơ trên máy này.</span>
          <a class="btn btn-small btn-navy" href="${mine.length === 1 ? `#/ho-so/${esc(mine[0].id)}` : '#/ho-so'}">Mở hồ sơ</a></div>` : ''}

        ${aboutHtml(s)}

        <section class="section">
          <h2 class="section-title">Hạng mục thi đấu</h2>
          ${open && deadline ? `<p class="fee-line">Hạn đăng ký: <b>${esc(deadline)}</b></p>` : ''}
          ${Number(s.feePerPlayer) > 0 ? `<p class="fee-line">Lệ phí <b>${esc(fmtMoney(s.feePerPlayer))}/VĐV</b>${s.feeNote ? ` · ${esc(s.feeNote)}` : ''}</p>` : ''}
          <div class="grid-3">
            ${cats.map((c) => {
              const full = categoryFull(c, counts[c.id]);
              const body = `<span class="code">${esc(c.name)}</span>
                <span class="muted small">${esc(c.desc)} ${c.size === 2 ? 'Đăng ký theo đôi, một người nhập cho cả hai.' : 'Đăng ký cá nhân.'}${c.maxTeams ? ` Tối đa ${c.maxTeams} ${c.size === 2 ? 'đôi' : 'VĐV'}.` : ''}</span>`;
              return full || !open
                ? `<div class="cat-card">${body}<span class="go">${full ? 'Đã đủ số lượng' : 'Đã đóng đăng ký'}</span></div>`
                : `<a class="cat-card" href="#/dang-ky/${c.id}">${body}<span class="go">Đăng ký ${esc(c.name)} →</span></a>`;
            }).join('')}
          </div>
        </section>

        ${s.venue ? `<section class="section">
          <h2 class="section-title">Địa điểm thi đấu</h2>
          <div class="card venue-card">
            <div class="venue-text">
              <b>${icon('pin')} ${esc(s.venue)}</b>
              ${s.dateText ? `<span class="muted small">${icon('calendar')} ${esc(s.dateText)}</span>` : ''}
              ${safeMapUrl(s.venueMap) ? `<a class="btn btn-small" href="${esc(safeMapUrl(s.venueMap))}" target="_blank" rel="noopener">${icon('pin')} Chỉ đường (Google Maps)</a>` : ''}
            </div>
            ${inAppBrowser() ? '' /* trình duyệt trong Zalo/Facebook thường chặn khung bản đồ Google: chỉ để nút Chỉ đường */
              : `<iframe class="venue-map" title="Bản đồ ${esc(s.venue)}" loading="lazy" referrerpolicy="no-referrer-when-downgrade" src="${esc(venueEmbedUrl(s))}"></iframe>`}
          </div>
        </section>` : ''}

        ${String(s.rulesText || '').trim() ? `<section class="section">
          <h2 class="section-title">Thể lệ và lưu ý</h2>
          <div class="card rules-text">${esc(s.rulesText.trim()).replace(/\n/g, '<br>')}</div>
        </section>` : ''}

        <section class="section">
          <h2 class="section-title">Đăng ký thế nào?</h2>
          <div class="steps">
            <div class="step"><b>Điền form</b><span class="muted small">Họ tên, số điện thoại, email và ảnh cá nhân của từng VĐV.</span></div>
            <div class="step"><b>Nhận mã VĐV</b><span class="muted small">Mỗi VĐV có mã riêng và mã QR, gửi kèm email xác nhận.</span></div>
            <div class="step"><b>Đóng lệ phí</b><span class="muted small">Quét mã QR chuyển khoản trên trang hồ sơ, số tiền và nội dung điền sẵn.</span></div>
            <div class="step"><b>Tải poster</b><span class="muted small">Poster có ảnh và tên của bạn, sẵn để đăng Facebook, Zalo.</span></div>
            <div class="step"><b>Check-in tại sân</b><span class="muted small">Đưa mã QR cho BTC quét. Mỗi VĐV check-in riêng.</span></div>
          </div>
        </section>

        <section class="section">
          <div class="row-between"><h2 class="section-title">Đồng hành cùng giải</h2>
            <a class="btn btn-small btn-ghost" href="#/tai-tro">Xem quyền lợi</a></div>
          <div class="pkg-list">
            ${s.sponsorPackages.map((p, i) => (packageFull(s, p) ? `
              <div class="pkg pkg-full ${i === 0 ? 'pkg-main' : ''}">
                <span class="pkg-name">${esc(p.name)}</span>
                <span class="pill pill-ok">${icon('check')} Đã có nhà tài trợ</span>
              </div>` : `
              <a class="pkg ${i === 0 ? 'pkg-main' : ''}" href="#/tai-tro?goi=${encodeURIComponent(p.id)}" style="text-decoration:none;color:inherit">
                <span class="pkg-name">${esc(p.name)}</span>
                <span class="pkg-amount">${esc(fmtMoney(p.amount))}</span>
              </a>`)).join('')}
          </div>
        </section>
      </div>
      <footer class="footer">
        <b>${esc(s.name)}</b> · ${esc(s.organizer)}<br>
        ${s.hotline ? `Hotline: <a href="tel:${esc(s.hotline)}">${esc(s.hotline)}</a>` : ''}
        ${s.contactEmail ? ` · <a href="mailto:${esc(s.contactEmail)}">${esc(s.contactEmail)}</a>` : ''}
        ${links.length ? `<br>${links.join(' · ')}` : ''}
      </footer>`;
  }

  draw();
  getCategoryCounts().then((c) => { counts = c; draw(); }).catch(() => {});
  getAsset('heroTitle').then((d) => { titleImg = safeImg(d); if (titleImg) draw(); }).catch(() => {});
  return watchSettings((s) => { settings = s; loadSponsorLogos(); draw(); });
}

/** Mục giới thiệu giải: lời mở + các thẻ giá trị (BTC sửa ở Cài đặt → Giới thiệu giải). Trống thì dùng câu giới thiệu ngắn. */
function aboutHtml(s) {
  const a = aboutBlocks(s.aboutText);
  if (!a.lead.length && !a.items.length) {
    return s.intro ? `<section class="section"><p class="muted">${esc(s.intro)}</p></section>` : '';
  }
  return `<section class="section about">
    <h2 class="section-title">Về giải đấu</h2>
    ${a.lead.map((t) => `<p class="about-lead">${esc(t)}</p>`).join('')}
    ${a.items.length ? `<div class="about-grid">${a.items.map((it, i) => `<div class="about-card">
      <span class="about-no">${String(i + 1).padStart(2, '0')}</span>
      <h3>${esc(it.title)}</h3>
      <p>${esc(it.body)}</p></div>`).join('')}</div>` : ''}
  </section>`;
}
