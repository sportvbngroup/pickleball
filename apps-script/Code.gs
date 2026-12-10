/**
 * VBN OPEN – dịch vụ gửi thư tự động qua Gmail.
 *
 * Website gọi Web app này sau khi có hồ sơ mới; Apps Script đọc hồ sơ trực tiếp từ Firestore
 * (bằng quyền của tài khoản chủ dự án Firebase), soạn thư, gửi qua Gmail và ghi trạng thái gửi
 * vào hồ sơ. Một bộ hẹn giờ 10 phút quét lại các hồ sơ còn "Đang chờ gửi" để không sót thư.
 *
 * Cài đặt: xem docs/huong-dan-vbn-open.md, mục "Gửi email tự động".
 *
 * SePay: tiền vào tài khoản nhận lệ phí → SePay gọi Web app này (URL có ?sepay=<mã bí mật>) →
 * Apps Script đọc mã VĐV trong nội dung chuyển khoản, cộng tiền vào hồ sơ, đủ tiền thì chuyển hồ sơ
 * sang "Đã xác nhận tham gia" và gửi thư báo đã nhận lệ phí. Mọi giao dịch được ghi vào
 * events/<giải>/payments để BTC xem và gán tay giao dịch chưa khớp. Chạy setupSepay() một lần để lấy URL.
 */

const CONFIG = {
  PROJECT_ID: 'dai-chien-ceo-pickleball',
  API_KEY: 'AIzaSyCTAWpr1KQLv-4HWygU1abY7p0wESYD9kg', // khoá web công khai của Firebase, dùng để kiểm tra đăng nhập quản trị viên
  EVENT_ID: 'vbn-open',
  ADMIN_EMAIL: 'sport.vbngroup@gmail.com',
  ADMIN_EMAILS: ['sport.vbngroup@gmail.com', 'tcaoadm@gmail.com'],
  SITE_URL: 'https://pickleball.vbngroup.net/',
};

const FS_BASE = 'https://firestore.googleapis.com/v1/projects/' + CONFIG.PROJECT_ID + '/databases/(default)/documents';
const RED = '#d71920';
const NAVY = '#13294b';

const CATEGORY_NAME = { DN: 'Đôi nam', DNN: 'Đôi nam nữ', NB: 'Newbie' };
const REG_STATUS = { received: 'Đã nhận đăng ký', confirmed: 'Đã xác nhận tham gia' };

/* ------------------------------ Web app ------------------------------ */

function doGet() {
  return json_({ ok: true, service: 'vbn-open-mail', quota: MailApp.getRemainingDailyQuota() });
}

function doPost(e) {
  let body = {};
  try { body = JSON.parse((e && e.postData && e.postData.contents) || '{}'); } catch (err) { /* thân rỗng */ }
  const params = (e && e.parameter) || {};
  if (params.sepay !== undefined) {
    try {
      return json_(handleSepay_(String(params.sepay), body));
    } catch (err) {
      console.error('SePay', err);
      return json_({ success: false, error: String((err && err.message) || err) });
    }
  }
  try {
    return json_(handle_(body));
  } catch (err) {
    console.error(err);
    return json_({ ok: false, error: String((err && err.message) || err) });
  }
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function handle_(body) {
  if (body.action !== 'mail') throw new Error('Yêu cầu không hợp lệ.');
  if (body.eventId && body.eventId !== CONFIG.EVENT_ID) throw new Error('Sai mã giải.');
  const id = String(body.id || '');
  if (!/^[a-z0-9]{6,40}$/.test(id)) throw new Error('Mã hồ sơ không hợp lệ.');
  const force = Boolean(body.force);
  if (force) requireAdmin_(body.idToken); // gửi lại thủ công chỉ dành cho quản trị viên
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (body.kind === 'registration') return sendRegistration_(id, force);
    if (body.kind === 'sponsor') return sendSponsor_(id, force);
    throw new Error('Loại thư không hợp lệ.');
  } finally {
    lock.releaseLock();
  }
}

function requireAdmin_(idToken) {
  if (!idToken) throw new Error('Cần đăng nhập quản trị viên để gửi lại thư.');
  const res = UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=' + CONFIG.API_KEY, {
    method: 'post', contentType: 'application/json', payload: JSON.stringify({ idToken: idToken }), muteHttpExceptions: true,
  });
  const user = (JSON.parse(res.getContentText()).users || [])[0];
  if (!user) throw new Error('Phiên đăng nhập hết hạn. Tải lại trang rồi thử lại.');
  if (CONFIG.ADMIN_EMAILS.indexOf(String(user.email || '').toLowerCase()) >= 0 && user.emailVerified) return;
  const role = fsGet_('roles/' + user.localId);
  if (!role || role.role !== 'admin') throw new Error('Chỉ quản trị viên được gửi lại thư.');
}

/* ------------------------------ Gửi thư ------------------------------ */

function eventPath_(sub) {
  return 'events/' + CONFIG.EVENT_ID + (sub ? '/' + sub : '');
}

function settings_() {
  const ev = fsGet_(eventPath_()) || {};
  const s = ev.settings || {};
  return {
    name: s.name || 'VBN OPEN',
    organizer: s.organizer || 'VBN GROUP',
    hotline: s.hotline || '',
    contactEmail: s.contactEmail || '',
    notifyEmail: s.notifyEmail || '',
    checkinNote: s.checkinNote || 'Đến bàn check-in của BTC trước giờ thi đấu và đưa mã QR cá nhân cho nhân sự quét. Mỗi VĐV check-in riêng.',
    packages: s.sponsorPackages || [],
    feePerPlayer: s.feePerPlayer === undefined || s.feePerPlayer === null || s.feePerPlayer === '' ? 600000 : Number(s.feePerPlayer) || 0,
    bankAccount: String(s.bankAccount || '10149337'),
    autoConfirmPaid: s.autoConfirmPaid !== false,
    siteUrl: /^https:\/\/[^\s"'<>]+$/i.test(String(s.siteUrl || '')) ? String(s.siteUrl).replace(/\/?$/, '/') : CONFIG.SITE_URL,
    mailNote: String(s.mailNote || '').trim(),
    facebookUrl: /^https:\/\/[^\s"'<>]+$/i.test(String(s.facebookUrl || '')) ? String(s.facebookUrl) : '',
    zaloUrl: /^https:\/\/[^\s"'<>]+$/i.test(String(s.zaloUrl || '')) ? String(s.zaloUrl) : '',
  };
}

function send_(settings, to, subject, html) {
  // Gửi kèm bản chữ thường bên cạnh HTML: thư "đủ hai phần" ít bị lọc vào Spam hơn.
  const opts = { to: to, subject: subject, htmlBody: html, body: htmlToText_(html), name: settings.name };
  opts.replyTo = settings.contactEmail || CONFIG.ADMIN_EMAIL;
  MailApp.sendEmail(opts);
}

/** Bản chữ thường của thư HTML (giữ link dạng "chữ: địa chỉ"). */
function htmlToText_(html) {
  return String(html || '')
    .replace(/<(style|script|head)[^>]*>[\s\S]*?<\/\1>/gi, '')
    .replace(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi, function (m, href, label) {
      const t = label.replace(/<[^>]+>/g, '').trim();
      return t && t !== href ? t + ': ' + href : href;
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|tr|h[1-6]|li|table)>/gi, '\n')
    .replace(/<\/t[dh]>/gi, '\t')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
}

/** Chạy tay trong trình soạn thảo để thử gửi một thư mẫu về hộp thư quản trị. */
function testSendToAdmin() {
  const s = settings_();
  send_(s, CONFIG.ADMIN_EMAIL, '[' + s.name + '] Thư thử hệ thống', '<p>Thư thử từ Apps Script VBN OPEN.</p><p><a href="' + s.siteUrl + '">Mở trang giải</a></p>');
  console.log('Đã gửi thư thử. Hạn mức còn lại hôm nay: ' + MailApp.getRemainingDailyQuota());
}

function sendRegistration_(id, force) {
  const path = eventPath_('registrations/' + id);
  const reg = fsGet_(path);
  if (!reg) throw new Error('Không tìm thấy hồ sơ.');
  const mail = reg.mail || {};
  if (mail.status === 'sent' && !force) return { ok: true, status: 'sent', skipped: true };
  const settings = settings_();
  const groups = groupByEmail_(reg.players || []);
  if (!groups.length) {
    fsPatchMail_(path, { status: 'none', at: new Date(), count: mail.count || 0 });
    return { ok: false, status: 'none', error: 'Hồ sơ không có email.' };
  }
  const sent = [];
  const errors = [];
  groups.forEach(function (g) {
    try {
      if (MailApp.getRemainingDailyQuota() < 1) throw new Error('Hết hạn mức gửi thư hôm nay của Gmail.');
      const m = registrationEmail_(reg, g, settings);
      send_(settings, g.email, m.subject, m.html);
      sent.push(g.email);
    } catch (err) {
      errors.push(g.email + ': ' + (err.message || err));
    }
  });
  const status = !errors.length ? 'sent' : sent.length ? 'partial' : 'error';
  fsPatchMail_(path, { status: status, at: new Date(), count: (mail.count || 0) + (sent.length ? 1 : 0), recipients: sent, error: errors.join('; ') });
  return status === 'sent' ? { ok: true, status: status } : { ok: false, status: status, error: errors.join('; ') };
}

function sendSponsor_(id, force) {
  const path = eventPath_('sponsors/' + id);
  const sp = fsGet_(path);
  if (!sp) throw new Error('Không tìm thấy hồ sơ tài trợ.');
  const mail = sp.mail || {};
  if (mail.status === 'sent' && !force) return { ok: true, status: 'sent', skipped: true };
  const settings = settings_();
  const mails = sponsorEmails_(sp, settings);
  const sent = [];
  const errors = [];
  mails.forEach(function (m) {
    try {
      send_(settings, m.to, m.subject, m.html);
      sent.push(m.to);
    } catch (err) {
      errors.push(m.to + ': ' + (err.message || err));
    }
  });
  const thanksSent = sent.indexOf(sp.email) >= 0;
  const status = !errors.length ? 'sent' : thanksSent ? 'partial' : 'error';
  fsPatchMail_(path, { status: status, at: new Date(), count: (mail.count || 0) + 1, recipients: sent, error: errors.join('; ') });
  return status === 'sent' ? { ok: true, status: status } : { ok: false, status: status, error: errors.join('; ') };
}

/** Hẹn giờ: gửi các thư còn chờ (khách đóng trang trước khi website gọi được Apps Script). */
function sweep() {
  ['registrations', 'sponsors'].forEach(function (col) {
    const ids = fsQueryPending_(col);
    ids.forEach(function (id) {
      const lock = LockService.getScriptLock();
      if (!lock.tryLock(20000)) return;
      try {
        if (col === 'registrations') sendRegistration_(id, false); else sendSponsor_(id, false);
      } catch (err) {
        console.error(col + '/' + id, err);
      } finally {
        lock.releaseLock();
      }
    });
  });
}

/** Chạy một lần sau khi dán code: tạo hẹn giờ 10 phút và kiểm tra quyền đọc Firestore. */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'sweep') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('sweep').timeBased().everyMinutes(10).create();
  const s = settings_();
  console.log('Đọc được cài đặt giải: ' + s.name + '. Hạn mức thư còn lại hôm nay: ' + MailApp.getRemainingDailyQuota());
}

/* ------------------------------ SePay: lệ phí ------------------------------ */

/** Chạy một lần: tạo mã bí mật cho webhook SePay và in ra URL cần dán vào my.sepay.vn → Webhooks. */
function setupSepay() {
  const props = PropertiesService.getScriptProperties();
  let token = props.getProperty('SEPAY_TOKEN');
  if (!token) {
    token = Utilities.getUuid().replace(/-/g, '') + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    props.setProperty('SEPAY_TOKEN', token);
  }
  const url = ScriptApp.getService().getUrl();
  console.log('URL webhook SePay (dán vào my.sepay.vn → Webhooks → Gọi đến URL):\n' + url + '?sepay=' + token);
  return url + '?sepay=' + token;
}

// Mã VĐV trong nội dung chuyển khoản: "VBN DNN0001 DNN0002", "VBNDNN0001", "dnn-0001" → ['DNN-0001', ...].
function extractCodes_(text) {
  const s = String(text || '').toUpperCase();
  const re = /(DNN|DN|NB)[\s\-_.]?(\d{4})(?!\d)/g;
  const out = [];
  let m;
  while ((m = re.exec(s))) {
    const code = m[1] + '-' + m[2];
    if (out.indexOf(code) < 0) out.push(code);
  }
  return out;
}

function handleSepay_(token, data) {
  const secret = PropertiesService.getScriptProperties().getProperty('SEPAY_TOKEN');
  if (!secret || token !== secret) return { success: false, error: 'Sai mã bí mật.' };
  if (!data || data.id === undefined || data.id === null) return { success: false, error: 'Thiếu dữ liệu giao dịch.' };
  const logId = 'sp' + String(data.id).replace(/[^0-9A-Za-z_-]/g, '');
  const logPath = eventPath_('payments/' + logId);
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    if (fsGet_(logPath)) return { success: true, duplicate: true }; // SePay gửi lại: đã xử lý rồi
    const s = settings_();
    const amount = Math.round(Number(data.transferAmount) || 0);
    const content = String(data.content || data.description || '');
    const codes = extractCodes_(content + ' ' + (data.code || ''));
    const log = {
      id: logId, sepayId: String(data.id), amount: amount, content: content, ref: String(data.referenceCode || ''),
      gateway: String(data.gateway || ''), date: String(data.transactionDate || ''), account: String(data.accountNumber || ''),
      codes: codes, regId: null, status: 'unmatched', at: new Date(),
    };
    if (data.transferType !== 'in' || amount <= 0) {
      log.status = 'ignored';
      log.note = 'Không phải tiền vào';
    } else {
      // Tài khoản khác số đã cài: vẫn đối chiếu (mã VĐV đủ riêng), chỉ ghi chú để BTC để ý.
      if (s.bankAccount && log.account && log.account.replace(/^0+/, '') !== s.bankAccount.replace(/^0+/, '')) log.note = 'Tiền vào tài khoản ' + log.account;
      let found = null;
      for (let i = 0; i < codes.length && !found; i++) found = fsFindRegByCode_(codes[i]);
      if (found) {
        log.status = 'matched';
        log.regId = found.id;
        log.codes = found.reg.playerCodes || codes;
        applyPaymentToReg_(found, s, { id: logId, amount: amount, source: 'sepay', ref: log.ref, content: content, at: Date.now(), by: 'SePay' });
      }
    }
    fsSet_(logPath, log);
    return { success: true, status: log.status };
  } finally {
    lock.releaseLock();
  }
}

function fsFindRegByCode_(code) {
  const url = FS_BASE + '/' + eventPath_() + ':runQuery';
  const res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', headers: fsHeaders_(), muteHttpExceptions: true,
    payload: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: 'registrations' }],
      where: { fieldFilter: { field: { fieldPath: 'playerCodes' }, op: 'ARRAY_CONTAINS', value: { stringValue: code } } },
      limit: 1,
    } }),
  });
  if (res.getResponseCode() !== 200) throw new Error('Firestore query ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  const hit = JSON.parse(res.getContentText()).filter(function (r) { return r.document; })[0];
  if (!hit) return null;
  return { id: hit.document.name.split('/').pop(), reg: decodeFields_(hit.document.fields || {}) };
}

function applyPaymentToReg_(found, s, txn) {
  const reg = found.reg;
  const cur = reg.payment || {};
  const txns = (cur.txns || []).filter(function (t) { return t && t.id !== txn.id; });
  const amount = Math.max(0, Number(cur.amount) || 0) + txn.amount;
  const due = Math.max(0, s.feePerPlayer) * ((reg.players || []).length || 1);
  const status = due > 0 && amount >= due ? 'paid' : amount > 0 ? 'partial' : 'unpaid';
  const payment = { status: status, amount: amount, due: due, txns: txns.concat([txn]).slice(-20), updatedAt: Date.now(), by: 'SePay' };
  const fields = { payment: encode_(payment), updatedAt: encode_(new Date()) };
  const mask = ['payment', 'updatedAt'];
  const confirmNow = status === 'paid' && reg.status !== 'confirmed' && s.autoConfirmPaid;
  if (confirmNow) { fields.status = encode_('confirmed'); mask.push('status'); }
  const path = eventPath_('registrations/' + found.id);
  const url = FS_BASE + '/' + path + '?' + mask.map(function (m) { return 'updateMask.fieldPaths=' + m; }).join('&') + '&currentDocument.exists=true';
  const res = UrlFetchApp.fetch(url, {
    method: 'patch', contentType: 'application/json', headers: fsHeaders_(), muteHttpExceptions: true,
    payload: JSON.stringify({ fields: fields }),
  });
  if (res.getResponseCode() !== 200) throw new Error('Không ghi được lệ phí: ' + res.getContentText().slice(0, 300));
  if (status === 'paid') {
    try { sendPaidMail_(reg, found.id, s, amount); } catch (err) { console.error('Thư lệ phí', err); }
  }
}

function sendPaidMail_(reg, id, s, amount) {
  const link = s.siteUrl + '#/ho-so/' + id;
  groupByEmail_(reg.players || []).forEach(function (g) {
    if (MailApp.getRemainingDailyQuota() < 1) return;
    const names = g.players.map(function (p) { return p.name; }).join(' và ');
    send_(s, g.email, '[' + s.name + '] Đã nhận lệ phí – ' + (reg.playerCodes || []).join(', '), shell_(s,
      '<p>Chào ' + esc_(names) + ',</p>'
      + '<p>BTC đã nhận lệ phí <b>' + esc_(money_(amount)) + '</b> cho hồ sơ <b>' + esc_((reg.playerCodes || []).join(', ')) + '</b>.'
      + ' Hồ sơ của bạn đã được xác nhận tham gia <b>' + esc_(s.name) + '</b>.</p>'
      + '<p><b>Cách check-in:</b> ' + esc_(s.checkinNote) + '</p>'
      + '<p style="margin:20px 0"><a href="' + esc_(link) + '" style="background:' + RED + ';color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;display:inline-block">Mở hồ sơ: mã QR và poster</a></p>'));
  });
}

function fsSet_(path, obj) {
  const fields = {};
  Object.keys(obj).forEach(function (k) { fields[k] = encode_(obj[k]); });
  const res = UrlFetchApp.fetch(FS_BASE + '/' + path, {
    method: 'patch', contentType: 'application/json', headers: fsHeaders_(), muteHttpExceptions: true,
    payload: JSON.stringify({ fields: fields }),
  });
  if (res.getResponseCode() !== 200) throw new Error('Firestore ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
}

/* ------------------------------ Nội dung thư ------------------------------ */

function esc_(v) {
  return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

function money_(n) {
  return Number(n) > 0 ? Number(n).toLocaleString('vi-VN') + ' đ' : '';
}

function shell_(s, body) {
  return '<div style="font-family:Arial,Helvetica,sans-serif;max-width:560px;margin:0 auto;color:' + NAVY + '">'
    + '<div style="background:' + RED + ';color:#fff;padding:18px 22px;border-radius:12px 12px 0 0">'
    + '<div style="font-size:12px;letter-spacing:2px;opacity:.9">' + esc_(s.organizer) + '</div>'
    + '<div style="font-size:24px;font-weight:800">' + esc_(s.name) + '</div></div>'
    + '<div style="border:1px solid #e3e6eb;border-top:0;padding:20px 22px;border-radius:0 0 12px 12px;line-height:1.55">' + body
    + '<p style="color:#5b6474;font-size:13px;margin-top:22px">Ban tổ chức ' + esc_(s.name)
    + (s.hotline ? ' · Hotline ' + esc_(s.hotline) : '') + (s.contactEmail ? ' · ' + esc_(s.contactEmail) : '') + social_(s) + '</p></div></div>';
}

function social_(s) {
  const items = [];
  if (s.facebookUrl) items.push('<a href="' + esc_(s.facebookUrl) + '" style="color:#5b6474">Fanpage</a>');
  if (s.zaloUrl) items.push('<a href="' + esc_(s.zaloUrl) + '" style="color:#5b6474">Nhóm Zalo</a>');
  return items.length ? '<br>' + items.join(' · ') : '';
}

function note_(s) {
  return s.mailNote ? '<div style="background:#fff7e6;border-left:4px solid #f5a623;padding:10px 12px;margin:12px 0">' + esc_(s.mailNote).replace(/\n/g, '<br>') + '</div>' : '';
}

function groupByEmail_(players) {
  const map = {};
  const order = [];
  players.forEach(function (p) {
    const e = String(p.email || '').trim().toLowerCase();
    if (!e) return;
    if (!map[e]) { map[e] = []; order.push(e); }
    map[e].push(p);
  });
  return order.map(function (e) { return { email: e, players: map[e] }; });
}

function registrationEmail_(reg, group, s) {
  const players = group.players;
  const cat = CATEGORY_NAME[reg.category] || reg.category;
  const status = REG_STATUS[reg.status] || reg.status;
  const names = players.map(function (p) { return p.name; }).join(' và ');
  const rows = players.map(function (p) {
    return '<tr><td style="padding:8px 10px;border-bottom:1px solid #eee">' + esc_(p.name) + '</td>'
      + '<td style="padding:8px 10px;border-bottom:1px solid #eee;font-weight:800;color:' + RED + ';font-size:18px">' + esc_(p.code) + '</td></tr>';
  }).join('');
  let partner = '';
  if (reg.players.length > 1 && players.length === 1) {
    const other = reg.players.filter(function (x) { return x.code !== players[0].code; })[0];
    partner = '<p>Đồng đội: <b>' + esc_(other ? other.name : '') + '</b></p>';
  }
  const link = s.siteUrl + '#/ho-so/' + reg.id;
  const html = shell_(s,
    '<p>Chào ' + esc_(names) + ',</p>'
    + '<p>Cảm ơn bạn đã đăng ký tham gia <b>' + esc_(s.name) + '</b>. BTC đã nhận hồ sơ của bạn.</p>'
    + '<p>Hạng mục: <b>' + esc_(cat) + '</b><br>Trạng thái: <b>' + esc_(status) + '</b></p>' + partner
    + '<table style="border-collapse:collapse;width:100%;margin:8px 0 14px"><tr>'
    + '<th style="text-align:left;padding:6px 10px;background:#f6f7f9">Vận động viên</th>'
    + '<th style="text-align:left;padding:6px 10px;background:#f6f7f9">Mã VĐV</th></tr>' + rows + '</table>'
    + '<p><b>Cách check-in:</b> ' + esc_(s.checkinNote) + '</p>' + note_(s)
    + '<p style="margin:20px 0"><a href="' + esc_(link) + '" style="background:' + RED + ';color:#fff;text-decoration:none;padding:12px 18px;border-radius:10px;font-weight:700;display:inline-block">Mở hồ sơ: mã QR và poster</a></p>'
    + '<p style="font-size:13px;color:#5b6474">Giữ thư này để mở lại hồ sơ khi cần. Trạng thái sẽ chuyển sang “' + REG_STATUS.confirmed + '” khi BTC duyệt.</p>');
  return {
    subject: '[' + s.name + '] Xác nhận đăng ký ' + cat + ' – ' + players.map(function (p) { return p.code; }).join(', '),
    html: html,
  };
}

function packageLabel_(s, id) {
  if (id === 'other') return 'Tài trợ hiện vật hoặc hình thức khác';
  const p = (s.packages || []).filter(function (x) { return x.id === id; })[0];
  return p ? p.name : '';
}

function sponsorEmails_(sp, s) {
  const pkg = packageLabel_(s, sp.packageId) || sp.packageName;
  const out = [{
    to: sp.email,
    subject: '[' + s.name + '] Cảm ơn ' + sp.company + ' đã quan tâm tài trợ',
    html: shell_(s,
      '<p>Kính gửi ' + esc_(sp.contact) + ',</p>'
      + '<p>Cảm ơn <b>' + esc_(sp.company) + '</b> đã đăng ký đồng hành cùng <b>' + esc_(s.name) + '</b>.</p>'
      + '<p>Gói quan tâm: <b>' + esc_(pkg) + '</b>' + (sp.amount ? ' (' + esc_(money_(sp.amount)) + ')' : '') + '</p>'
      + (sp.note ? '<p>Ghi chú/đề xuất: ' + esc_(sp.note) + '</p>' : '')
      + '<p>BTC đã tiếp nhận hồ sơ và sẽ liên hệ với anh/chị qua số ' + esc_(sp.phone) + ' trong thời gian sớm nhất.</p>'),
  }];
  const notify = s.notifyEmail || s.contactEmail || CONFIG.ADMIN_EMAIL;
  out.push({
    to: notify,
    subject: '[' + s.name + '] Hồ sơ tài trợ mới: ' + sp.company + ' – ' + pkg,
    html: shell_(s,
      '<p>Có hồ sơ đăng ký tài trợ mới:</p><p>Doanh nghiệp: <b>' + esc_(sp.company) + '</b><br>Người liên hệ: ' + esc_(sp.contact)
      + '<br>Điện thoại: ' + esc_(sp.phone) + '<br>Email: ' + esc_(sp.email) + '<br>Gói: <b>' + esc_(pkg) + '</b>'
      + '<br>Logo: ' + (sp.hasLogo ? 'Có' : 'Chưa có') + '</p>' + (sp.note ? '<p>Ghi chú: ' + esc_(sp.note) + '</p>' : '')
      + '<p><a href="' + esc_((s.siteUrl || CONFIG.SITE_URL) + '#/nha-tai-tro') + '">Mở trang quản trị nhà tài trợ</a></p>'),
  });
  return out;
}

/* ------------------------------ Firestore REST ------------------------------ */

function fsHeaders_() {
  return {
    Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
    'x-goog-user-project': CONFIG.PROJECT_ID, // tính hạn mức API vào dự án Firebase, không vào dự án mặc định của Apps Script
  };
}

function fsGet_(path) {
  const res = UrlFetchApp.fetch(FS_BASE + '/' + path, { headers: fsHeaders_(), muteHttpExceptions: true });
  if (res.getResponseCode() === 404) return null;
  if (res.getResponseCode() !== 200) throw new Error('Firestore ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  const doc = JSON.parse(res.getContentText());
  return decodeFields_(doc.fields || {});
}

function fsPatchMail_(path, mail) {
  const url = FS_BASE + '/' + path + '?updateMask.fieldPaths=mail&currentDocument.exists=true';
  const res = UrlFetchApp.fetch(url, {
    method: 'patch', contentType: 'application/json', headers: fsHeaders_(), muteHttpExceptions: true,
    payload: JSON.stringify({ fields: { mail: encode_(mail) } }),
  });
  if (res.getResponseCode() !== 200) console.error('Không ghi được trạng thái thư', res.getContentText().slice(0, 300));
}

function fsQueryPending_(collectionId) {
  const url = FS_BASE + '/' + eventPath_() + ':runQuery';
  const res = UrlFetchApp.fetch(url, {
    method: 'post', contentType: 'application/json', headers: fsHeaders_(), muteHttpExceptions: true,
    payload: JSON.stringify({ structuredQuery: {
      from: [{ collectionId: collectionId }],
      where: { fieldFilter: { field: { fieldPath: 'mail.status' }, op: 'EQUAL', value: { stringValue: 'pending' } } },
      limit: 25,
    } }),
  });
  if (res.getResponseCode() !== 200) throw new Error('Firestore query ' + res.getResponseCode() + ': ' + res.getContentText().slice(0, 300));
  return JSON.parse(res.getContentText())
    .filter(function (r) { return r.document; })
    .map(function (r) { return r.document.name.split('/').pop(); });
}

function decode_(v) {
  if (v == null) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return new Date(v.timestampValue);
  if ('mapValue' in v) return decodeFields_(v.mapValue.fields || {});
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decode_);
  return null;
}

function decodeFields_(fields) {
  const out = {};
  Object.keys(fields).forEach(function (k) { out[k] = decode_(fields[k]); });
  return out;
}

function encode_(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(encode_) } };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'object') {
    const fields = {};
    Object.keys(v).forEach(function (k) { fields[k] = encode_(v[k]); });
    return { mapValue: { fields: fields } };
  }
  return { stringValue: String(v) };
}
