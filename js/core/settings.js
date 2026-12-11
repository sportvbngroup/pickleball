// Cài đặt của giải: giá trị mặc định và hàm ghép với cài đặt BTC đã lưu. Hàm thuần, không đụng Firebase.

export const CATEGORY_IDS = ['DN', 'DNN', 'NB'];

export const CATEGORY_BASE = {
  DN: { id: 'DN', name: 'Đôi nam', short: 'Đôi nam', size: 2, desc: 'Hai VĐV nam thi đấu cặp.' },
  DNN: { id: 'DNN', name: 'Đôi nam nữ', short: 'Đôi nam nữ', size: 2, desc: 'Một VĐV nam và một VĐV nữ thi đấu cặp.' },
  NB: { id: 'NB', name: 'Newbie', short: 'Newbie', size: 1, desc: 'Dành cho người mới chơi pickleball.' },
};

export const REG_STATUS = {
  received: 'Đã nhận đăng ký',
  confirmed: 'Đã xác nhận tham gia',
};

export const SPONSOR_STATUS = {
  received: 'Đã tiếp nhận',
  contacted: 'Đã liên hệ',
  confirmed: 'Đã xác nhận tài trợ',
  declined: 'Không tiếp tục',
};

export const MAIL_STATUS = {
  pending: 'Đang chờ gửi',
  sent: 'Đã gửi',
  error: 'Gửi lỗi',
  partial: 'Gửi được một phần',
  none: 'Không có email',
};

// Mã gói đặc biệt cho tài trợ hiện vật hoặc hình thức khác.
export const OTHER_PACKAGE = 'other';

export const DEFAULT_PACKAGES = [
  { id: 'main', name: 'Nhà tài trợ chính', amount: 50000000, slots: 1, benefits: [
    'Logo lớn nhất, vị trí trung tâm trên backdrop, poster và landing page',
    'Đồng đứng tên giải trên truyền thông',
    'Phát biểu và trao giải tại lễ bế mạc',
    'Gian hàng trải nghiệm tại sân',
  ] },
  { id: 'diamond', name: 'Kim cương', amount: 20000000, benefits: [
    'Logo cỡ lớn trên backdrop, poster và landing page',
    'Trao giải một hạng mục',
    'Gian hàng tại sân',
  ] },
  { id: 'gold', name: 'Vàng', amount: 10000000, benefits: [
    'Logo cỡ vừa trên backdrop và landing page',
    'Cảm ơn trên fanpage của giải',
  ] },
  { id: 'silver', name: 'Bạc', amount: 5000000, benefits: [
    'Logo trên landing page và bài tổng kết',
    'Cảm ơn trên fanpage của giải',
  ] },
  { id: 'partner', name: 'Đồng hành', amount: 3000000, benefits: [
    'Tên/logo trong danh sách đồng hành trên landing page',
  ] },
];

// Sân thi đấu (BTC gửi 09/12/2026). Để trống trong Cài đặt thì dùng giá trị này.
export const DEFAULT_DATE = 'Thứ Bảy, 09/01/2027';
// Lệ phí và tài khoản nhận tiền (BTC gửi 09/12/2026, tài khoản ACB đã liên kết SePay).
export const DEFAULT_PAYMENT = {
  feePerPlayer: 600000,
  feeNote: 'bao gồm gala',
  bankCode: 'ACB',
  bankName: 'ACB – Ngân hàng TMCP Á Châu',
  bankAccount: '10149337',
  bankHolder: 'PHAM THI KIEU',
  transferPrefix: 'VBN',
};

// Nội dung chuyển khoản của một hồ sơ, ví dụ "VBN DNN0001 DNN0002" (không dấu, không ký tự đặc biệt để ngân hàng nào cũng giữ nguyên).
export function transferContent(settings, reg) {
  const prefix = String(settings.transferPrefix || '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const codes = (reg.playerCodes || reg.players.map((p) => p.code)).map((c) => String(c).replace(/[^A-Za-z0-9]/g, ''));
  return [prefix, ...codes].filter(Boolean).join(' ');
}

export const regFee = (settings, reg) => (Number(settings.feePerPlayer) || 0) * reg.players.length;

// Ảnh VietQR (SePay): app ngân hàng quét là điền sẵn tài khoản, số tiền, nội dung.
export function paymentQrUrl(settings, reg) {
  const q = new URLSearchParams({ acc: settings.bankAccount, bank: settings.bankCode, amount: String(regFee(settings, reg)), des: transferContent(settings, reg) });
  return `https://qr.sepay.vn/img?${q.toString()}`;
}

export const paymentReady = (settings) => Boolean(settings.bankAccount && settings.bankCode);
export const DEFAULT_VENUE = 'Sân Pickleball Thanh Đa – 1017 Bình Quới, Cư xá Thanh Đa, P. Bình Quới, TP. Hồ Chí Minh';
export const DEFAULT_VENUE_MAP = 'https://www.google.com/maps?q=Pickleball+Thanh+%C4%90a+%7C+Pickleball+B%C3%ACnh+Qu%E1%BB%9Bi+%7C+Pickleball+B%C3%ACnh+Th%E1%BA%A1nh+%7C+Thanh+%C4%90a+Pickleball,+1017+B%C3%ACnh+Qu%E1%BB%9Bi,+C%C6%B0+x%C3%A1+Thanh+%C4%90a,+B%C3%ACnh+Qu%E1%BB%9Bi,+H%E1%BB%93+Ch%C3%AD+Minh&ftid=0x317527003bc2af8b:0x8355fdaaf8dfe5cd';
const VENUE_EMBED_QUERY = 'Pickleball Thanh Đa, 1017 Bình Quới, Cư xá Thanh Đa, Bình Quới, Hồ Chí Minh';

// Link bản đồ nhúng (không cần khoá API).
export function venueEmbedUrl(settings) {
  const q = settings.venueMap === DEFAULT_VENUE_MAP || !settings.venue ? VENUE_EMBED_QUERY : settings.venue;
  // Dùng địa chỉ nhúng cổ điển maps.google.com (ổn định hơn www.google.com/maps khi nhúng trên điện thoại).
  return `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=16&ie=UTF8&output=embed`;
}

// Chỉ nhận link http(s) cho nút bản đồ.
export const safeMapUrl = (url) => (/^https:\/\/[^\s"'<>]+$/i.test(url || '') ? url : '');

export const DEFAULT_SETTINGS = {
  name: 'VBN OPEN',
  organizer: 'VBN GROUP',
  tagline: 'Giải Pickleball mở rộng',
  dateText: '',
  venue: '',
  venueMap: '',
  intro: 'Sân chơi pickleball dành cho cộng đồng: thi đấu hết mình, kết nối và lan toả tinh thần thể thao.',
  registrationOpen: true,
  newbieMode: 'single', // 'single' = đăng ký cá nhân, 'pair' = đăng ký theo đôi
  hotline: '',
  contactEmail: '',
  notifyEmail: '',
  mailEndpoint: 'https://script.google.com/macros/s/AKfycbz9-hLj2Za92HQOmnz47HTdRj9tPT1UW5IiIcuK0IYDIoxrv_bTLMweB23yBGpJ84H7XQ/exec',
  checkinNote: 'Đến bàn check-in của BTC trước giờ thi đấu, mở email hoặc trang hồ sơ và đưa mã QR cá nhân cho nhân sự quét. Mỗi VĐV check-in riêng.',
  posterTagline: 'VẬN ĐỘNG VIÊN CHÍNH THỨC',
  posterCutout: false, // tự tách nền ảnh VĐV khi dùng khung BTC (tắt theo yêu cầu BTC 09/12/2026)
  // Kiểu poster lưu ở posterStyle: 'frame' = khung BTC thiết kế (mặc định từ 09/12/2026), 'classic' = poster web tự dựng.
  // posterMode là giá trị đã chuẩn hoá để các màn hình dùng (khoá cũ posterMode trong dữ liệu không còn được đọc).
  posterStyle: 'frame',
  sponsorPackages: DEFAULT_PACKAGES,
  sponsorIntro: 'Đồng hành cùng giải để đưa thương hiệu đến cộng đồng pickleball. Mức tài trợ và quyền lợi dưới đây là dự kiến, BTC sẽ trao đổi chi tiết khi liên hệ.',
  // Cấu hình BTC tự chỉnh trong Cài đặt (thêm 09/12/2026 để bàn giao).
  registrationDeadline: '', // 'YYYY-MM-DDTHH:mm' giờ Việt Nam; quá hạn thì tự đóng đăng ký
  categoryConfig: {}, // { DN: { enabled, desc, maxTeams } }
  rulesText: '', // Thể lệ và lưu ý, hiện trên trang chủ
  facebookUrl: '',
  zaloUrl: '',
  siteUrl: '', // địa chỉ trang dùng trong email (để trống = địa chỉ mặc định trong Apps Script)
  mailNote: '', // lời nhắn thêm trong email xác nhận đăng ký
  // Giới thiệu giải trên trang chủ (thêm 10/12/2026). Đoạn đầu là lời mở; mỗi khối sau có dòng tiêu đề rồi nội dung.
  aboutText: `VBN OPEN PICKLEBALL là sân chơi để những người đang dẫn dắt doanh nghiệp tạm gác áo vest, khoác áo thể thao và gặp nhau bằng sự chân thành nhất.\n\nTINH THẦN THỂ THAO\nTrên sân, không có chức danh, chỉ có tinh thần. Mỗi trận đấu là một lần rèn bản lĩnh: giữ nhịp khi bị dẫn điểm, phối hợp khi đồng đội cần, và tôn trọng đối thủ đến tận quả bóng cuối cùng. Đó cũng chính là những điều làm nên một người lãnh đạo giỏi.\n\nGIAO LƯU – KẾT NỐI\nGiải đấu ưu tiên dành cho CEO, nhà sáng lập và chủ doanh nghiệp. Một ngày trên sân, bạn có thể quen thêm những người đồng hành, những đối tác tiềm năng, những người bạn cùng tần số. Đêm gala khép lại giải đấu là nơi câu chuyện tiếp tục, không còn vợt và bóng nhưng vẫn đầy năng lượng.\n\nCỘNG HƯỞNG GIÁ TRỊ\nKhi những người cùng chí hướng đứng chung một sân, giá trị không cộng lại mà nhân lên. Một cái bắt tay hôm nay có thể là một dự án ngày mai. Một trận đấu hôm nay có thể là khởi đầu cho một hành trình hợp tác dài lâu.`,
  autoConfirmPaid: true, // đóng đủ lệ phí (SePay) thì tự chuyển hồ sơ sang Đã xác nhận
};

// Giờ Việt Nam (UTC+7) cho hạn đăng ký nhập dạng 'YYYY-MM-DDTHH:mm'.
export function deadlineMs(settings) {
  const m = String(settings?.registrationDeadline || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return 0;
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] - 7, +m[5]);
}

export const deadlinePassed = (settings, now = Date.now()) => {
  const d = deadlineMs(settings);
  return d > 0 && now >= d;
};

// Cổng đăng ký đang mở: BTC bật và chưa quá hạn.
export const registrationIsOpen = (settings, now = Date.now()) => Boolean(settings?.registrationOpen) && !deadlinePassed(settings, now);

export function deadlineText(settings) {
  const m = String(settings?.registrationDeadline || '').match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  return m ? `${m[4]}:${m[5]} ngày ${m[3]}/${m[2]}/${m[1]}` : '';
}

/** Tách phần giới thiệu: khối đầu không có tiêu đề là lời mở, các khối sau "TIÊU ĐỀ\nnội dung" thành thẻ. */
export function aboutBlocks(text) {
  const blocks = String(text || '').replace(/\r/g, '').split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  const out = { lead: [], items: [] };
  blocks.forEach((b) => {
    const lines = b.split('\n').map((l) => l.trim()).filter(Boolean);
    const head = lines[0];
    const isHead = lines.length > 1 && head.length <= 60 && head === head.toLocaleUpperCase('vi') && /\p{L}/u.test(head);
    if (isHead) out.items.push({ title: head, body: lines.slice(1).join(' ') });
    else if (!out.items.length) out.lead.push(lines.join(' '));
    else out.items[out.items.length - 1].body += ' ' + lines.join(' ');
  });
  return out;
}

export function withDefaults(saved = {}) {
  const s = { ...DEFAULT_SETTINGS, ...(saved || {}) };
  if (!Array.isArray(s.sponsorPackages) || !s.sponsorPackages.length) s.sponsorPackages = DEFAULT_PACKAGES;
  // Gói Nhà tài trợ chính mặc định chỉ có 1 suất.
  s.sponsorPackages = s.sponsorPackages.map((p) => {
    const n = Number(p.slots);
    const unset = p.slots === undefined || p.slots === null || p.slots === '' || Number.isNaN(n);
    return { ...p, slots: unset ? (p.id === 'main' ? 1 : 0) : n };
  });
  if (!Array.isArray(s.featuredSponsors)) s.featuredSponsors = [];
  if (!['single', 'pair'].includes(s.newbieMode)) s.newbieMode = 'single';
  s.posterMode = ['frame', 'classic'].includes(s.posterStyle) ? s.posterStyle : 'frame';
  if (!String(s.venue || '').trim()) s.venue = DEFAULT_VENUE;
  if (!String(s.dateText || '').trim()) s.dateText = DEFAULT_DATE;
  Object.entries(DEFAULT_PAYMENT).forEach(([k, v]) => {
    if (s[k] === undefined || s[k] === null || String(s[k]).trim() === '') s[k] = v;
  });
  s.feePerPlayer = Math.max(0, Number(s.feePerPlayer) || 0);
  if (!String(s.venueMap || '').trim()) s.venueMap = s.venue === DEFAULT_VENUE ? DEFAULT_VENUE_MAP : '';
  const cc = s.categoryConfig && typeof s.categoryConfig === 'object' ? s.categoryConfig : {};
  s.categoryConfig = Object.fromEntries(CATEGORY_IDS.map((id) => {
    const c = cc[id] || {};
    return [id, {
      enabled: c.enabled !== false,
      desc: String(c.desc || '').trim() || CATEGORY_BASE[id].desc,
      maxTeams: Math.max(0, Math.floor(Number(c.maxTeams) || 0)),
    }];
  }));
  s.autoConfirmPaid = s.autoConfirmPaid !== false;
  if (!/^https:\/\/[^\s"'<>]+$/i.test(String(s.siteUrl || ''))) s.siteUrl = '';
  return s;
}

// Thông tin hạng mục theo cài đặt hiện tại (Newbie có thể là cá nhân hoặc đôi).
export function category(id, settings = DEFAULT_SETTINGS) {
  const base = CATEGORY_BASE[id];
  if (!base) return null;
  const cfg = settings.categoryConfig?.[id] || {};
  const out = { ...base, enabled: cfg.enabled !== false, desc: cfg.desc || base.desc, maxTeams: Number(cfg.maxTeams) || 0 };
  if (id === 'NB') out.size = settings.newbieMode === 'pair' ? 2 : 1;
  return out;
}

// Hạng mục đang nhận đăng ký (BTC tắt hạng mục nào thì ẩn hạng mục đó).
export const categories = (settings) => CATEGORY_IDS.map((id) => category(id, settings)).filter((c) => c.enabled);

// Số hồ sơ (đội/cá nhân) đã có, tính từ bộ đếm mã VĐV (bộ đếm đếm số VĐV).
export const teamsFromCounter = (cat, playersCounted) => Math.floor((Number(playersCounted) || 0) / (cat?.size || 1));

// Hạng mục đã đủ số hồ sơ BTC đặt (0 = không giới hạn).
export const categoryFull = (cat, playersCounted) => cat.maxTeams > 0 && teamsFromCounter(cat, playersCounted) >= cat.maxTeams;

export const categoryName = (id) => CATEGORY_BASE[id]?.name || id;

export function packageLabel(settings, id) {
  if (id === OTHER_PACKAGE) return 'Tài trợ hiện vật hoặc hình thức khác';
  return settings.sponsorPackages.find((p) => p.id === id)?.name || id || '';
}

// Nhà tài trợ đã chốt, hiển thị trên trang chủ (BTC thêm trong mục Nhà tài trợ).
export const featuredFor = (settings, packageId) => (settings.featuredSponsors || []).filter((f) => f.packageId === packageId);

// Gói đã đủ suất (slots = 0 nghĩa là không giới hạn).
export function packageFull(settings, pkg) {
  const slots = Number(pkg?.slots) || 0;
  return slots > 0 && featuredFor(settings, pkg.id).length >= slots;
}

// Thứ tự hiển thị: theo thứ tự gói trong Cài đặt, gói khác ở cuối.
export function featuredSorted(settings) {
  const order = (id) => {
    const i = settings.sponsorPackages.findIndex((p) => p.id === id);
    return i < 0 ? 999 : i;
  };
  return [...(settings.featuredSponsors || [])].sort((a, b) => order(a.packageId) - order(b.packageId) || (a.order || 0) - (b.order || 0));
}
