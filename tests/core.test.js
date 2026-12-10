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

test('lệ phí: đọc mã VĐV trong nội dung chuyển khoản và cộng tiền', async () => {
  const { extractCodes, applyTransfer, paymentInfo, setReceived } = await import('../js/core/payment.js');
  assert.deepEqual(extractCodes('MBVCB.123.VBN DNN0001 DNN0002.CT'), ['DNN-0001', 'DNN-0002']);
  assert.deepEqual(extractCodes('vbndn-0007 nb 0003'), ['DN-0007', 'NB-0003']);
  assert.deepEqual(extractCodes('chuyen tien 1234567'), []);
  const s = withDefaults({});
  const reg = { status: 'received', players: [{}, {}], playerCodes: ['DN-0001', 'DN-0002'] };
  assert.equal(paymentInfo(reg, s).status, 'unpaid');
  const a = applyTransfer(reg, s, { id: 't1', amount: 600000 });
  assert.equal(a.payment.status, 'partial');
  const reg2 = { ...reg, payment: a.payment };
  assert.equal(applyTransfer(reg2, s, { id: 't1', amount: 600000 }).duplicate, true);
  const b = applyTransfer(reg2, s, { id: 't2', amount: 600000 });
  assert.equal(b.payment.status, 'paid');
  assert.equal(b.confirm, true);
  assert.equal(setReceived(reg, s, 1200000).payment.status, 'paid');
  assert.equal(paymentInfo({ ...reg, payment: { amount: 1200000 } }, { ...s, feePerPlayer: 700000 }).status, 'partial');
});

test('cấu hình bàn giao: hạn đăng ký, hạng mục, giới hạn số đội', async () => {
  const m = await import('../js/core/settings.js');
  const s = m.withDefaults({ registrationDeadline: '2027-01-05T17:00', categoryConfig: { NB: { enabled: false }, DN: { maxTeams: '2', desc: '' } } });
  assert.equal(new Date(m.deadlineMs(s)).toISOString(), '2027-01-05T10:00:00.000Z');
  assert.equal(m.registrationIsOpen(s, Date.UTC(2027, 0, 5, 9, 59)), true);
  assert.equal(m.registrationIsOpen(s, Date.UTC(2027, 0, 5, 10, 0)), false);
  assert.equal(m.deadlineText(s), '17:00 ngày 05/01/2027');
  assert.deepEqual(m.categories(s).map((c) => c.id), ['DN', 'DNN']);
  const dn = m.category('DN', s);
  assert.equal(dn.desc, m.CATEGORY_BASE.DN.desc);
  assert.equal(m.categoryFull(dn, 3), false); // 1 đôi + 1 VĐV lẻ
  assert.equal(m.categoryFull(dn, 4), true);
  assert.equal(m.categoryFull(m.category('DNN', s), 400), false); // 0 = không giới hạn
  assert.equal(m.withDefaults({ siteUrl: 'javascript:alert(1)' }).siteUrl, '');
  assert.equal(m.registrationIsOpen(m.withDefaults({})), true);
});

test('giới thiệu giải: lời mở và các mục có tiêu đề viết hoa', async () => {
  const m = await import('../js/core/settings.js');
  const a = m.aboutBlocks(m.withDefaults({}).aboutText);
  assert.equal(a.lead.length, 1);
  assert.deepEqual(a.items.map((i) => i.title), ['TINH THẦN THỂ THAO', 'GIAO LƯU – KẾT NỐI', 'CỘNG HƯỞNG GIÁ TRỊ']);
  assert.equal(m.withDefaults({ aboutText: '' }).aboutText, '');
  const b = m.aboutBlocks('Mở đầu\n\nTIÊU ĐỀ\nNội dung\n\nthêm ý');
  assert.equal(b.items[0].body, 'Nội dung thêm ý');
});

test('đọc REST Firestore: đổi kiểu giá trị', async () => {
  const { decodeFields } = await import('../js/core/firestore-rest.js');
  const out = decodeFields({
    settings: { mapValue: { fields: {
      name: { stringValue: 'VBN OPEN' }, feePerPlayer: { integerValue: '600000' }, registrationOpen: { booleanValue: true },
      featuredSponsors: { arrayValue: { values: [{ mapValue: { fields: { id: { stringValue: 's1' } } } }] } },
      categoryConfig: { mapValue: {} }, x: { nullValue: null }, r: { doubleValue: 1.5 },
    } } },
  });
  assert.deepEqual(out.settings, { name: 'VBN OPEN', feePerPlayer: 600000, registrationOpen: true, featuredSponsors: [{ id: 's1' }], categoryConfig: {}, x: null, r: 1.5 });
});

test('index.html: mã phiên bản JS khớp nội dung (chạy python3 tools/stamp.py sau khi sửa code)', async () => {
  const fs = await import('node:fs');
  const crypto = await import('node:crypto');
  const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const map = JSON.parse(html.match(/<script type="importmap">(.*?)<\/script>/s)[1]).imports;
  for (const [key, val] of Object.entries(map)) {
    const hash = crypto.createHash('sha1').update(fs.readFileSync(new URL('..' + key, import.meta.url))).digest('hex').slice(0, 10);
    assert.equal(val, `${key}?v=${hash}`, key);
  }
});
