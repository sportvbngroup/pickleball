import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizePhone, validatePlayers, assignCodes, extractCode, dedupeRawKeys, groupByEmail, posterReady } from '../js/core/registration.js';
import { category, withDefaults } from '../js/core/settings.js';
import { computeStats, filterPlayers, flattenPlayers } from '../js/core/stats.js';

test('chuẩn hoá số điện thoại', () => {
  assert.equal(normalizePhone('+84 901 234 567'), '0901234567');
  assert.equal(normalizePhone('0901.234.567'), '0901234567');
});

test('cấp mã liên tiếp theo hạng mục', () => {
  assert.deepEqual(assignCodes('DN', 1, 2), ['DN-0001', 'DN-0002']);
  assert.deepEqual(assignCodes('NB', 12, 1), ['NB-0012']);
});

test('đọc mã VĐV từ nội dung QR', () => {
  assert.equal(extractCode('https://pickleball.tcaoadm.com/#/checkin/DNN-0007'), 'DNN-0007');
  assert.equal(extractCode('dn-0003'), 'DN-0003');
  assert.equal(extractCode('xin chào'), null);
});

test('kiểm tra thông tin VĐV', () => {
  assert.equal(validatePlayers([{ name: 'An', phone: '0901234567', email: 'a@b.vn' }]).length, 0);
  assert.equal(validatePlayers([{ name: 'A', phone: '123', email: 'x' }]).length, 3);
});

test('khoá chống trùng không lặp khi hai VĐV chung email', () => {
  const keys = dedupeRawKeys('vbn-open', 'DNN', [{ phone: '0901', email: 'A@x.vn' }, { phone: '0902', email: 'a@x.vn ' }]);
  assert.equal(keys.length, 3);
});

test('gom thư theo email', () => {
  const g = groupByEmail([{ code: 'DN-0001', email: 'a@x.vn' }, { code: 'DN-0002', email: 'A@x.vn' }]);
  assert.equal(g.length, 1);
  assert.equal(g[0].players.length, 2);
});

test('Newbie cá nhân hoặc đôi theo cài đặt', () => {
  assert.equal(category('NB', withDefaults()).size, 1);
  assert.equal(category('NB', withDefaults({ newbieMode: 'pair' })).size, 2);
  assert.equal(category('DNN', withDefaults()).size, 2);
});

test('thống kê và lọc', () => {
  const regs = [
    { id: 'a', category: 'DN', status: 'confirmed', photos: [true, true], players: [{ code: 'DN-0001', name: 'Nguyễn An', phone: '0901', email: '' }, { code: 'DN-0002', name: 'Bình', phone: '0902', email: '' }], playerCodes: ['DN-0001', 'DN-0002'] },
    { id: 'b', category: 'NB', status: 'received', photos: [false], players: [{ code: 'NB-0001', name: 'Cường', phone: '0903', email: '' }], playerCodes: ['NB-0001'] },
  ];
  const { rows, total } = computeStats(regs, { 'DN-0001': {} });
  assert.deepEqual(rows.DN, { teams: 1, players: 2, confirmed: 2, checkedIn: 1 });
  assert.equal(total.players, 3);
  assert.equal(filterPlayers(flattenPlayers(regs), {}, { q: 'nguyen' }).length, 1);
  assert.equal(posterReady(regs[0]), true);
  assert.equal(posterReady(regs[1]), false);
});

test('poster mặc định dùng khung BTC, tắt tách nền; chọn lại poster cũ được', () => {
  assert.equal(withDefaults({}).posterMode, 'frame');
  assert.equal(withDefaults({ posterMode: 'classic' }).posterMode, 'frame'); // khoá cũ không còn đọc
  assert.equal(withDefaults({ posterStyle: 'classic' }).posterMode, 'classic');
  assert.equal(withDefaults({}).posterCutout, false);
});
