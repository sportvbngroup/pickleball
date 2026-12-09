// Dựng bảng để xuất Excel/CSV. Mỗi trang tính là mảng hàng, hàng đầu là tiêu đề.
import { categoryName, REG_STATUS, SPONSOR_STATUS, MAIL_STATUS } from './settings.js';
import { PAY_STATUS, ledgerEntries, paymentSummary } from './payment.js';
import { toDate } from '../dom.js';
import { loadScript, XLSX_LIB } from '../lib-loader.js';

const fmt = (v) => {
  const d = toDate(v);
  if (!d) return '';
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
};

// payOf(reg) → { status, amount, due } (core/payment.js); không truyền thì bỏ cột lệ phí.
const payCols = (payOf, reg) => (payOf ? (() => { const x = payOf(reg); return [PAY_STATUS[x.status] || '', x.amount || 0, x.due || 0]; })() : []);
const PAY_HEAD = ['Lệ phí', 'Đã nhận (đ)', 'Phải đóng (đ)'];

export function playerRows(players, checkins, payOf = null) {
  return [
    ['Mã VĐV', 'Họ tên', 'Hạng mục', 'Số điện thoại', 'Email', 'Đồng đội', 'Mã đồng đội', 'Trạng thái hồ sơ', ...(payOf ? PAY_HEAD : []), 'Có ảnh', 'Check-in lúc', 'Người check-in', 'Thư xác nhận', 'Ngày đăng ký'],
    ...players.map((p) => {
      const c = checkins[p.code];
      return [p.code, p.name, categoryName(p.reg.category), p.phone, p.email, p.partner?.name || '', p.partner?.code || '',
        REG_STATUS[p.reg.status] || p.reg.status, ...payCols(payOf, p.reg), p.reg.photos?.[p.idx] ? 'Có' : 'Chưa', c ? fmt(c.at) : '', c?.byName || '',
        MAIL_STATUS[p.reg.mail?.status] || '', fmt(p.reg.createdAt)];
    }),
  ];
}

export function teamRows(regs, checkins, payOf = null) {
  return [
    ['Mã đội', 'Hạng mục', 'VĐV 1', 'Mã 1', 'SĐT 1', 'Email 1', 'VĐV 2', 'Mã 2', 'SĐT 2', 'Email 2', 'Trạng thái', ...(payOf ? PAY_HEAD : []), 'Đã check-in', 'Thư xác nhận', 'Ngày đăng ký'],
    ...regs.map((r) => {
      const [a, b] = r.players;
      return [r.playerCodes.join(' / '), categoryName(r.category), a.name, a.code, a.phone, a.email,
        b?.name || '', b?.code || '', b?.phone || '', b?.email || '',
        REG_STATUS[r.status] || r.status, ...payCols(payOf, r), `${r.players.filter((p) => checkins[p.code]).length}/${r.players.length}`,
        MAIL_STATUS[r.mail?.status] || '', fmt(r.createdAt)];
    }),
  ];
}

export function sponsorRows(list, settingsLabel) {
  return [
    ['Doanh nghiệp/Thương hiệu', 'Người liên hệ', 'Số điện thoại', 'Email', 'Gói', 'Mức (đ)', 'Trạng thái', 'Có logo', 'Ghi chú của doanh nghiệp', 'Ghi chú BTC', 'Ngày gửi'],
    ...list.map((s) => [s.company, s.contact, s.phone, s.email, settingsLabel(s.packageId) || s.packageName, s.amount || '',
      SPONSOR_STATUS[s.status] || s.status, s.hasLogo ? 'Có' : 'Chưa', s.note || '', s.adminNote || '', fmt(s.createdAt)]),
  ];
}

// CSV có BOM để Excel đọc đúng tiếng Việt.
// Sổ thu lệ phí: trang Tổng hợp + trang Giao dịch (để đối chiếu sao kê ngân hàng).
const vnTime = (ms) => {
  if (!ms) return '';
  const d = new Date(ms + 7 * 3600e3);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()} ${p(d.getUTCHours())}:${p(d.getUTCMinutes())}:${p(d.getUTCSeconds())}`;
};

export function ledgerSheets(payments, regs, settings) {
  const sum = paymentSummary(regs, settings);
  const entries = ledgerEntries(payments, regs);
  const total = (f) => entries.filter(f).reduce((a, x) => a + x.amount, 0);
  const summary = [
    ['Chỉ tiêu', 'Giá trị'],
    ['Lệ phí mỗi VĐV (đ)', Number(settings.feePerPlayer) || 0],
    ['Tổng phải thu (đ)', sum.due],
    ['Đã nhận, đã khớp hồ sơ (đ)', sum.received],
    ['Còn thiếu (đ)', sum.remaining],
    ['Đóng dư (đ)', sum.over],
    ['Hồ sơ đã đóng đủ', sum.counts.paid],
    ['Hồ sơ đóng thiếu', sum.counts.partial],
    ['Hồ sơ chưa đóng', sum.counts.unpaid],
    ['Tiền vào qua SePay (đ)', total((x) => x.source === 'SePay' && x.status !== 'Bỏ qua')],
    ['  trong đó chưa khớp hồ sơ (đ)', total((x) => x.source === 'SePay' && x.status === 'Chưa khớp')],
    ['BTC ghi tay (tiền mặt, điều chỉnh) (đ)', total((x) => x.source === 'Ghi tay')],
    ['Tài khoản nhận', `${settings.bankCode || ''} ${settings.bankAccount || ''} – ${settings.bankHolder || ''}`.trim()],
    ['Xuất lúc', vnTime(Date.now())],
  ];
  const ledger = [['Thời gian (giờ VN)', 'Nguồn', 'Số tiền (đ)', 'Nội dung chuyển khoản', 'Mã tham chiếu NH', 'Ngân hàng', 'Số TK nhận', 'Trạng thái', 'Mã VĐV', 'VĐV', 'Ghi chú'],
    ...entries.map((x) => [vnTime(x.t), x.source, x.amount, x.content, x.ref, x.bank, x.account, x.status, x.codes, x.names, x.note])];
  return { 'Tổng hợp': summary, 'Sổ giao dịch': ledger };
}

export function toCsv(rows) {
  const cell = (v) => {
    const s = String(v ?? '');
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return `﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}`;
}

export async function xlsxBlob(sheets) {
  const XLSX = await loadScript(XLSX_LIB, 'XLSX');
  const wb = XLSX.utils.book_new();
  Object.entries(sheets).forEach(([name, rows]) => {
    const ws = XLSX.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(40, Math.max(10, ...rows.map((r) => String(r[i] ?? '').length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, name.slice(0, 31));
  });
  const out = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  return new Blob([out], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' });
}

export const stamp = () => {
  const d = new Date();
  const p = (x) => String(x).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}`;
};
