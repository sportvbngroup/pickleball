// Quy tắc đăng ký: chuẩn hoá, kiểm tra dữ liệu, cấp mã. Hàm thuần để kiểm thử được.

export function normalizePhone(value) {
  let d = String(value ?? '').replace(/[^\d+]/g, '');
  if (d.startsWith('+84')) d = `0${d.slice(3)}`;
  else if (d.startsWith('84') && d.length === 11) d = `0${d.slice(2)}`;
  return d.replace(/\+/g, '');
}

export const normalizeEmail = (value) => String(value ?? '').trim().toLowerCase();

export const normalizeName = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

export const isValidPhone = (p) => /^0\d{9,10}$/.test(normalizePhone(p));
export const isValidEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalizeEmail(e));

// Trả về danh sách lỗi theo trường: [{ idx, field, msg }].
export function validatePlayers(players) {
  const errors = [];
  players.forEach((p, idx) => {
    const name = normalizeName(p.name);
    if (name.length < 2) errors.push({ idx, field: 'name', msg: 'Nhập họ tên hiển thị trên poster.' });
    else if (name.length > 40) errors.push({ idx, field: 'name', msg: 'Tên tối đa 40 ký tự để vừa poster.' });
    if (!isValidPhone(p.phone)) errors.push({ idx, field: 'phone', msg: 'Số điện thoại chưa đúng (10–11 số, bắt đầu bằng 0).' });
    if (!isValidEmail(p.email)) errors.push({ idx, field: 'email', msg: 'Email chưa đúng.' });
  });
  return errors;
}

export function cleanPlayers(players) {
  return players.map((p) => ({
    name: normalizeName(p.name),
    phone: normalizePhone(p.phone),
    email: normalizeEmail(p.email),
  }));
}

export const formatCode = (prefix, n) => `${prefix}-${String(n).padStart(4, '0')}`;

// Cấp mã liên tiếp cho các VĐV trong một hồ sơ: next là số kế tiếp chưa dùng.
export function assignCodes(prefix, next, count) {
  return Array.from({ length: count }, (_, i) => formatCode(prefix, next + i));
}

export const CODE_RE = /\b(DNN|DN|NB)-(\d{4})\b/i;

// Lấy mã VĐV từ nội dung QR (đường dẫn hoặc mã trần).
export function extractCode(text) {
  const m = String(text ?? '').match(CODE_RE);
  return m ? `${m[1].toUpperCase()}-${m[2]}` : null;
}

// Khoá chống trùng (trước khi băm) cho từng số điện thoại và email trong hồ sơ, không lặp.
export function dedupeRawKeys(eventId, category, players) {
  const keys = new Set();
  players.forEach((p) => {
    if (p.phone) keys.add(`${eventId}|${category}|p|${normalizePhone(p.phone)}`);
    if (p.email) keys.add(`${eventId}|${category}|e|${normalizeEmail(p.email)}`);
  });
  return [...keys];
}

export async function sha256(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// Mô tả trường bị trùng để báo người đăng ký.
export function describeRawKey(raw, players) {
  const [, , kind, value] = raw.split('|');
  const idx = players.findIndex((p) => (kind === 'p' ? normalizePhone(p.phone) : normalizeEmail(p.email)) === value);
  const who = players.length > 1 ? `VĐV ${idx + 1}` : 'VĐV';
  return kind === 'p' ? `Số điện thoại ${value} của ${who}` : `Email ${value} của ${who}`;
}

// Mã ngẫu nhiên khó đoán dùng làm đường dẫn hồ sơ.
export function randomId(len = 20) {
  const chars = 'abcdefghijkmnpqrstuvwxyz23456789';
  const buf = new Uint32Array(len);
  crypto.getRandomValues(buf);
  return [...buf].map((n) => chars[n % chars.length]).join('');
}

// Poster sẵn sàng khi mọi VĐV trong hồ sơ đã có ảnh.
export const posterReady = (reg) => Array.isArray(reg?.photos) && reg.players.every((_, i) => reg.photos[i]);

// Gom VĐV theo email: hai VĐV dùng chung email nhận chung một thư.
export function groupByEmail(players) {
  const map = new Map();
  players.forEach((p) => {
    const e = normalizeEmail(p.email);
    if (!e) return;
    if (!map.has(e)) map.set(e, []);
    map.get(e).push(p);
  });
  return [...map.entries()].map(([email, list]) => ({ email, players: list }));
}
