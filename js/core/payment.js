// Lệ phí VĐV: tính số phải đóng, số đã nhận, trạng thái; đọc mã VĐV trong nội dung chuyển khoản.
// apps-script/Code.gs có bản tương ứng (extractCodes_, applyTransfer_) cho webhook SePay.

export const PAY_STATUS = {
  unpaid: 'Chưa đóng phí',
  partial: 'Đóng thiếu',
  paid: 'Đã đóng phí',
};

export const PAYMENT_LOG_STATUS = {
  matched: 'Đã khớp hồ sơ',
  unmatched: 'Chưa khớp',
  ignored: 'Đã bỏ qua',
};

const MAX_TXNS = 20;

export const feeDue = (settings, reg) => Math.max(0, Number(settings?.feePerPlayer) || 0) * (reg?.players?.length || 0);

// Trạng thái luôn tính lại từ số tiền đã nhận và lệ phí hiện hành (BTC đổi lệ phí thì trạng thái theo kịp).
export function paymentInfo(reg, settings) {
  const due = feeDue(settings, reg);
  const amount = Math.max(0, Number(reg?.payment?.amount) || 0);
  let status = 'unpaid';
  if (due > 0 && amount >= due) status = 'paid';
  else if (amount > 0) status = 'partial';
  if (due === 0) status = 'paid';
  return { due, amount, remaining: Math.max(0, due - amount), status, txns: reg?.payment?.txns || [] };
}

// Mã VĐV trong nội dung chuyển khoản: "VBN DNN0001 DNN0002", "vbn dnn-0001", "VBNDNN0001"… → ['DNN-0001', 'DNN-0002'].
export function extractCodes(text) {
  const s = String(text || '').toUpperCase();
  const out = [];
  const re = /(DNN|DN|NB)[\s\-_.]?(\d{4})(?!\d)/g;
  let m;
  while ((m = re.exec(s))) {
    const code = `${m[1]}-${m[2]}`;
    if (!out.includes(code)) out.push(code);
  }
  return out;
}

// Cộng một khoản tiền vào hồ sơ. txn = { id, amount, source: 'sepay'|'manual', ref, content, at, by }.
// Trả về payment mới và có nên chuyển hồ sơ sang "Đã xác nhận tham gia" hay không.
export function applyTransfer(reg, settings, txn) {
  const cur = reg.payment || {};
  const txns = Array.isArray(cur.txns) ? cur.txns : [];
  if (txn.id && txns.some((t) => t.id === txn.id)) return { payment: cur, duplicate: true, confirm: false };
  const amount = Math.max(0, Number(cur.amount) || 0) + Math.max(0, Number(txn.amount) || 0);
  const due = feeDue(settings, reg);
  const status = due > 0 && amount >= due ? 'paid' : amount > 0 ? 'partial' : 'unpaid';
  const payment = {
    status, amount, due,
    txns: [...txns, { ...txn, amount: Number(txn.amount) || 0 }].slice(-MAX_TXNS),
    updatedAt: txn.at || Date.now(),
    by: txn.by || txn.source || '',
  };
  return { payment, duplicate: false, confirm: status === 'paid' && reg.status !== 'confirmed' };
}

// BTC đặt lại số tiền đã nhận (sửa tay). amount = tổng đã nhận.
export function setReceived(reg, settings, amount, by = '', note = '') {
  const due = feeDue(settings, reg);
  const total = Math.max(0, Math.round(Number(amount) || 0));
  const prev = Math.max(0, Number(reg.payment?.amount) || 0);
  const status = due > 0 && total >= due ? 'paid' : total > 0 ? 'partial' : 'unpaid';
  const txns = Array.isArray(reg.payment?.txns) ? reg.payment.txns : [];
  const entry = { id: `m${Date.now().toString(36)}`, amount: total - prev, source: 'manual', at: Date.now(), by, content: note || 'BTC cập nhật tay' };
  return {
    payment: { status, amount: total, due, txns: total === prev ? txns : [...txns, entry].slice(-MAX_TXNS), updatedAt: Date.now(), by },
    confirm: status === 'paid' && reg.status !== 'confirmed',
  };
}

// Tổng lệ phí cả giải: phải thu, đã nhận, còn thiếu, số hồ sơ theo trạng thái.
export function paymentSummary(regs, settings) {
  const out = { due: 0, received: 0, remaining: 0, over: 0, counts: { unpaid: 0, partial: 0, paid: 0 } };
  (regs || []).forEach((r) => {
    const p = paymentInfo(r, settings);
    out.due += p.due;
    out.received += p.amount;
    out.remaining += p.remaining;
    out.over += Math.max(0, p.amount - p.due);
    out.counts[p.status] += 1;
  });
  return out;
}

// Thời điểm (ms) của một dòng sổ thu: ngày giờ ngân hàng của SePay ('2026-12-09 21:25:15', giờ VN) hoặc dấu thời gian.
export function ledgerTime(dateText, fallback) {
  const m = String(dateText || '').match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (m) return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 7, +m[5], +(m[6] || 0));
  if (!fallback) return 0;
  if (typeof fallback === 'number') return fallback;
  if (fallback.toMillis) return fallback.toMillis();
  if (fallback.seconds) return fallback.seconds * 1000;
  const d = new Date(fallback);
  return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

const LOG_STATUS = { matched: 'Đã khớp hồ sơ', unmatched: 'Chưa khớp', ignored: 'Bỏ qua' };

// Sổ thu: mọi giao dịch SePay (kể cả chưa khớp, bỏ qua) + các khoản BTC ghi tay (tiền mặt, sửa số), cũ trước mới sau.
export function ledgerEntries(payments, regs) {
  const byId = new Map((regs || []).map((r) => [r.id, r]));
  const rows = (payments || []).map((x) => {
    const reg = x.regId ? byId.get(x.regId) : null;
    return {
      t: ledgerTime(x.date, x.at), source: 'SePay', amount: Number(x.amount) || 0, content: x.content || '',
      ref: x.ref || '', bank: x.gateway || '', account: x.account || '', status: LOG_STATUS[x.status] || x.status || '',
      codes: (reg?.playerCodes || x.codes || []).join(', '), names: reg ? reg.players.map((p) => p.name).join(' & ') : '',
      note: x.note || '',
    };
  });
  (regs || []).forEach((r) => (r.payment?.txns || []).filter((t) => t.source === 'manual').forEach((t) => {
    rows.push({
      t: ledgerTime('', t.at), source: 'Ghi tay', amount: Number(t.amount) || 0, content: t.content || '', ref: '', bank: '', account: '',
      status: 'Đã khớp hồ sơ', codes: (r.playerCodes || []).join(', '), names: r.players.map((p) => p.name).join(' & '), note: t.by ? `Người ghi: ${t.by}` : '',
    });
  }));
  return rows.sort((a, b) => a.t - b.t);
}
