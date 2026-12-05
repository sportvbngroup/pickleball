// Thống kê theo hạng mục và tìm kiếm/lọc danh sách. Hàm thuần.
import { CATEGORY_IDS } from './settings.js';
import { normalizePhone } from './registration.js';

export function computeStats(regs, checkins = {}) {
  const rows = Object.fromEntries(CATEGORY_IDS.map((id) => [id, { teams: 0, players: 0, confirmed: 0, checkedIn: 0 }]));
  regs.forEach((r) => {
    const row = rows[r.category];
    if (!row) return;
    row.teams += 1;
    row.players += r.players.length;
    if (r.status === 'confirmed') row.confirmed += r.players.length;
    row.checkedIn += r.players.filter((p) => checkins[p.code]).length;
  });
  const total = Object.values(rows).reduce((a, r) => ({
    teams: a.teams + r.teams, players: a.players + r.players, confirmed: a.confirmed + r.confirmed, checkedIn: a.checkedIn + r.checkedIn,
  }), { teams: 0, players: 0, confirmed: 0, checkedIn: 0 });
  return { rows, total };
}

// Bỏ dấu tiếng Việt để tìm "nguyen" ra "Nguyễn".
export const fold = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

export function playerMatches(p, q) {
  if (!q) return true;
  const fq = fold(q).trim();
  const digits = q.replace(/\D/g, '');
  return fold(p.name).includes(fq)
    || p.code.toLowerCase().includes(fq)
    || fold(p.email).includes(fq)
    || (digits.length >= 3 && normalizePhone(p.phone).includes(digits));
}

// Danh sách VĐV phẳng, mỗi dòng kèm hồ sơ đội.
export function flattenPlayers(regs) {
  return regs.flatMap((r) => r.players.map((p, idx) => ({ ...p, idx, reg: r, partner: r.players.length > 1 ? r.players[1 - idx] : null })));
}

export function filterRegs(regs, checkins, { q = '', cat = '', status = '', checkin = '' }) {
  return regs.filter((r) => {
    if (cat && r.category !== cat) return false;
    if (status && r.status !== status) return false;
    if (checkin === 'yes' && !r.players.some((p) => checkins[p.code])) return false;
    if (checkin === 'no' && r.players.every((p) => checkins[p.code])) return false;
    return !q || r.players.some((p) => playerMatches(p, q));
  });
}

export function filterPlayers(players, checkins, { q = '', cat = '', status = '', checkin = '' }) {
  return players.filter((p) => {
    if (cat && p.reg.category !== cat) return false;
    if (status && p.reg.status !== status) return false;
    if (checkin === 'yes' && !checkins[p.code]) return false;
    if (checkin === 'no' && checkins[p.code]) return false;
    return playerMatches(p, q);
  });
}

// Sắp theo mã (DN-0001, DN-0002…).
export const byCode = (a, b) => (a.playerCodes?.[0] || a.code || '').localeCompare(b.playerCodes?.[0] || b.code || '');
