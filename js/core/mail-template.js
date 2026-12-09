// Nội dung thư gửi VĐV và nhà tài trợ. Bản này dùng để xem trước ở chế độ demo;
// apps-script/Code.gs có bản tương ứng để gửi thật qua Gmail.
import { categoryName, REG_STATUS, packageLabel } from './settings.js';
import { groupByEmail } from './registration.js';
import { esc, fmtMoney } from '../dom.js';

const RED = '#d71920';
const NAVY = '#13294b';

function shell(settings, body) {
  return `<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:${NAVY}">
  <div style="background:${RED};color:#fff;padding:18px 22px;border-radius:12px 12px 0 0">
    <div style="font-size:12px;letter-spacing:2px;opacity:.9">${esc(settings.organizer)}</div>
    <div style="font-size:24px;font-weight:800">${esc(settings.name)}</div>
  </div>
  <div style="border:1px solid #e3e6eb;border-top:0;padding:20px 22px;border-radius:0 0 12px 12px;line-height:1.55">${body}
  <p style="color:#5b6474;font-size:13px;margin-top:22px">Ban tổ chức ${esc(settings.name)}${settings.hotline ? ` · Hotline ${esc(settings.hotline)}` : ''}${settings.contactEmail ? ` · ${esc(settings.contactEmail)}` : ''}${socialLinks(settings)}</p></div></div>`;
}

const httpsOnly = (u) => (/^https:\/\/[^\s"'<>]+$/i.test(u || '') ? u : '');
function socialLinks(settings) {
  const items = [[settings.facebookUrl, 'Fanpage'], [settings.zaloUrl, 'Nhóm Zalo']]
    .filter(([u]) => httpsOnly(u)).map(([u, label]) => `<a href="${esc(u)}" style="color:#5b6474">${label}</a>`);
  return items.length ? `<br>${items.join(' · ')}` : '';
}

const noteBlock = (settings) => (String(settings.mailNote || '').trim()
  ? `<div style="background:#fff7e6;border-left:4px solid #f5a623;padding:10px 12px;margin:12px 0">${esc(settings.mailNote.trim()).replace(/\n/g, '<br>')}</div>` : '');

export function registrationEmails(reg, settings, profileUrl) {
  const status = REG_STATUS[reg.status] || reg.status;
  const cat = categoryName(reg.category);
  return groupByEmail(reg.players).map(({ email, players }) => {
    const names = players.map((p) => p.name).join(' và ');
    const rows = players.map((p) => `<tr><td style="padding:8px 10px;border-bottom:1px solid #eee">${esc(p.name)}</td>
      <td style="padding:8px 10px;border-bottom:1px solid #eee;font-weight:800;color:${RED};font-size:18px">${esc(p.code)}</td></tr>`).join('');
    const partner = reg.players.length > 1 && players.length === 1
      ? `<p>Đồng đội: <b>${esc(reg.players.find((x) => x.code !== players[0].code)?.name || '')}</b></p>` : '';
    const html = shell(settings, `
      <p>Chào ${esc(names)},</p>
      <p>Cảm ơn bạn đã đăng ký tham gia <b>${esc(settings.name)}</b>. BTC đã nhận hồ sơ của bạn.</p>
      <p>Hạng mục: <b>${esc(cat)}</b><br>Trạng thái: <b>${esc(status)}</b></p>
      ${partner}
      <table style="border-collapse:collapse;width:100%;margin:8px 0 14px"><tr>
        <th style="text-align:left;padding:6px 10px;background:#f6f7f9">Vận động viên</th>
        <th style="text-align:left;padding:6px 10px;background:#f6f7f9">Mã VĐV</th></tr>${rows}</table>
      <p><b>Cách check-in:</b> ${esc(settings.checkinNote)}</p>
      ${noteBlock(settings)}
      <p style="margin:20px 0"><a href="${esc(profileUrl)}" style="background:${RED};color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;display:inline-block">Mở hồ sơ: mã QR và poster</a></p>
      <p style="font-size:13px;color:#5b6474">Giữ thư này để mở lại hồ sơ khi cần. Trạng thái sẽ chuyển sang “${esc(REG_STATUS.confirmed)}” khi BTC duyệt.</p>`);
    return { to: email, subject: `[${settings.name}] Xác nhận đăng ký ${cat} – ${players.map((p) => p.code).join(', ')}`, html };
  });
}

export function sponsorEmails(sp, settings) {
  const pkg = packageLabel(settings, sp.packageId);
  const thanks = {
    to: sp.email,
    subject: `[${settings.name}] Cảm ơn ${sp.company} đã quan tâm tài trợ`,
    html: shell(settings, `
      <p>Kính gửi ${esc(sp.contact)},</p>
      <p>Cảm ơn <b>${esc(sp.company)}</b> đã đăng ký đồng hành cùng <b>${esc(settings.name)}</b>.</p>
      <p>Gói quan tâm: <b>${esc(pkg)}</b>${sp.amount ? ` (${esc(fmtMoney(sp.amount))})` : ''}</p>
      ${sp.note ? `<p>Ghi chú/đề xuất: ${esc(sp.note)}</p>` : ''}
      <p>BTC đã tiếp nhận hồ sơ và sẽ liên hệ với anh/chị qua số ${esc(sp.phone)} trong thời gian sớm nhất.</p>`),
  };
  const notify = {
    to: settings.notifyEmail || settings.contactEmail || '',
    subject: `[${settings.name}] Hồ sơ tài trợ mới: ${sp.company} – ${pkg}`,
    html: shell(settings, `
      <p>Có hồ sơ đăng ký tài trợ mới:</p>
      <p>Doanh nghiệp: <b>${esc(sp.company)}</b><br>Người liên hệ: ${esc(sp.contact)}<br>
      Điện thoại: ${esc(sp.phone)}<br>Email: ${esc(sp.email)}<br>Gói: <b>${esc(pkg)}</b><br>
      Logo: ${sp.hasLogo ? 'Có' : 'Chưa có'}</p>${sp.note ? `<p>Ghi chú: ${esc(sp.note)}</p>` : ''}`),
  };
  return notify.to ? [thanks, notify] : [thanks];
}
