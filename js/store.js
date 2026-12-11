// Lớp dữ liệu: mọi đọc/ghi đi qua đây. Có hai bản: Firestore (thật) và trình duyệt (demo).
import { EVENT_ID, firebaseConfig } from './firebase-config.js';
import { restGet } from './core/firestore-rest.js';
import { session, firestore, whenReady, getIdToken } from './firebase.js';
import { withDefaults, category as catInfo, registrationIsOpen, categoryFull, CATEGORY_IDS } from './core/settings.js';
import { assignCodes, cleanPlayers, dedupeRawKeys, sha256, describeRawKey, normalizeName, randomId } from './core/registration.js';
import { registrationEmails, sponsorEmails } from './core/mail-template.js';
import { siteUrl } from './lib-loader.js';
import { DEFAULT_LOGO } from './core/brand.js';

export class StoreError extends Error {
  constructor(code, message, details = []) {
    super(message);
    this.code = code;
    this.details = details;
  }
}

// Cài đặt lần trước lưu trên máy để trang chủ hiện đúng ngay khi mở lại, trước khi máy chủ trả về.
const SETTINGS_CACHE = 'vbn-settings-cache-' + EVENT_ID;
function readCachedRaw() {
  if (session.demo) return null;
  try { return JSON.parse(localStorage.getItem(SETTINGS_CACHE) || 'null'); } catch { return null; }
}
function writeCachedRaw(raw) {
  try { localStorage.setItem(SETTINGS_CACHE, JSON.stringify(raw || {})); } catch { /* bộ nhớ đầy hoặc chế độ riêng tư */ }
}
let currentSettings = withDefaults(readCachedRaw() || undefined);
export const getCachedSettings = () => currentSettings;

// Đọc nhanh tài liệu công khai qua REST ngay khi trang mở (không chờ bộ Firebase).
const pub = (path) => restGet(firebaseConfig, `events/${EVENT_ID}${path}`);
let settingsLiveSeen = false;
const settingsFast = session.demo || !firebaseConfig ? null : pub('').then((d) => d?.settings || {}).catch(() => null);

const profileUrl = (id) => siteUrl(`#/ho-so/${id}`);

/* ------------------------------------------------------------------ */
/* Bản demo: lưu trong localStorage của trình duyệt                    */
/* ------------------------------------------------------------------ */
const DEMO_KEY = 'vbn-demo-db';
const demoListeners = new Set();

function demoLoad() {
  try {
    return { settings: {}, assets: {}, registrations: {}, counters: {}, dedupe: {}, checkins: {}, sponsors: {}, payments: {}, outbox: [], ...JSON.parse(localStorage.getItem(DEMO_KEY) || '{}') };
  } catch {
    return { settings: {}, assets: {}, registrations: {}, counters: {}, dedupe: {}, checkins: {}, sponsors: {}, payments: {}, outbox: [] };
  }
}
function demoSave(db) {
  try {
    localStorage.setItem(DEMO_KEY, JSON.stringify(db));
  } catch {
    throw new StoreError('quota', 'Bộ nhớ trình duyệt đã đầy (chế độ demo). Xoá dữ liệu demo trong Cài đặt rồi thử lại.');
  }
  demoListeners.forEach((fn) => fn());
}
function demoWatch(fn) {
  const run = () => fn(demoLoad());
  demoListeners.add(run);
  const onStorage = (e) => { if (!e.key || e.key.startsWith('vbn-demo')) run(); };
  window.addEventListener('storage', onStorage);
  setTimeout(run, 0);
  return () => { demoListeners.delete(run); window.removeEventListener('storage', onStorage); };
}
const demoBlob = (kind, id) => `vbn-demo-${kind}:${id}`;
function demoSetBlob(kind, id, data) {
  try {
    if (data) localStorage.setItem(demoBlob(kind, id), data); else localStorage.removeItem(demoBlob(kind, id));
  } catch {
    throw new StoreError('quota', 'Bộ nhớ trình duyệt đã đầy (chế độ demo). Xoá dữ liệu demo trong Cài đặt rồi thử lại.');
  }
}
const demoGetBlob = (kind, id) => localStorage.getItem(demoBlob(kind, id)) || '';
const nowMs = () => Date.now();

export function resetDemo() {
  Object.keys(localStorage).filter((k) => k.startsWith('vbn-demo-') && k !== 'vbn-demo-user').forEach((k) => localStorage.removeItem(k));
  localStorage.removeItem(DEMO_KEY);
  demoListeners.forEach((fn) => fn());
}

export const demoOutbox = () => demoLoad().outbox || [];

/* ------------------------------------------------------------------ */
/* Firestore                                                            */
/* ------------------------------------------------------------------ */
async function fsReady() {
  await whenReady();
  const fs = firestore();
  if (!fs) throw new StoreError('offline', session.error || 'Chưa kết nối được máy chủ. Kiểm tra mạng rồi tải lại trang.');
  return fs;
}
const evRef = (fs) => fs.doc(fs.db, 'events', EVENT_ID);
const col = (fs, name) => fs.collection(fs.db, 'events', EVENT_ID, name);
const ref = (fs, name, id) => fs.doc(fs.db, 'events', EVENT_ID, name, id);
const withId = (d) => ({ id: d.id, ...d.data() });

// Gọi một hàm watch bất đồng bộ nhưng trả về hàm huỷ ngay.
function lazyWatch(start) {
  let stop = null;
  let cancelled = false;
  start().then((s) => { if (cancelled) s?.(); else stop = s; }).catch((err) => console.error(err));
  return () => { cancelled = true; stop?.(); };
}

/* ------------------------------------------------------------------ */
/* Cài đặt và tài nguyên (logo, nền poster)                            */
/* ------------------------------------------------------------------ */
export function watchSettings(cb) {
  const emit = (raw) => { currentSettings = withDefaults(raw); cb(currentSettings); };
  if (session.demo) return demoWatch((db) => emit(db.settings));
  let live = false;
  if (!settingsLiveSeen) settingsFast?.then((raw) => { if (raw && !live && !settingsLiveSeen) { writeCachedRaw(raw); emit(raw); } });
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(evRef(fs), (snap) => {
      live = true;
      settingsLiveSeen = true;
      const raw = snap.exists() ? snap.data().settings : {};
      if (!snap.metadata?.fromCache) writeCachedRaw(raw);
      emit(raw);
    }, (err) => { console.error(err); if (!live) emit(readCachedRaw() || {}); });
  });
}

export async function saveSettings(patch) {
  if (session.demo) {
    const db = demoLoad();
    db.settings = { ...db.settings, ...patch };
    demoSave(db);
    return;
  }
  const fs = await fsReady();
  const snap = await fs.getDoc(evRef(fs));
  const settings = { ...(snap.exists() ? snap.data().settings : {}), ...patch };
  await fs.setDoc(evRef(fs), { settings, updatedAt: fs.serverTimestamp() }, { merge: true });
}

const assetCache = new Map();
const assetDefault = (name, data) => data || (name === 'logo' ? DEFAULT_LOGO : '');
const assetPending = new Map();
export async function getAsset(name) {
  // Gộp các lần hỏi cùng lúc cùng một ảnh thành một lần tải.
  if (!assetPending.has(name)) assetPending.set(name, loadAsset(name).finally(() => assetPending.delete(name)));
  return assetDefault(name, await assetPending.get(name));
}
async function loadAsset(name) {
  if (session.demo) return demoGetBlob('asset', name);
  if (assetCache.has(name)) return assetCache.get(name);
  if (firebaseConfig) {
    try {
      const d = await pub(`/assets/${encodeURIComponent(name)}`);
      const data = d?.data || '';
      assetCache.set(name, data);
      return data;
    } catch { /* thử lại bằng bộ Firebase */ }
  }
  const fs = await fsReady();
  try {
    const snap = await fs.getDoc(ref(fs, 'assets', name));
    const data = snap.exists() ? snap.data().data || '' : '';
    assetCache.set(name, data);
    return data;
  } catch (err) {
    console.error(err);
    return '';
  }
}

export async function saveAsset(name, data) {
  if (session.demo) { demoSetBlob('asset', name, data); demoListeners.forEach((fn) => fn()); return; }
  const fs = await fsReady();
  if (data) await fs.setDoc(ref(fs, 'assets', name), { data, at: fs.serverTimestamp() });
  else await fs.deleteDoc(ref(fs, 'assets', name));
  assetCache.set(name, data || '');
}

/* ------------------------------------------------------------------ */
/* Đăng ký VĐV                                                         */
/* ------------------------------------------------------------------ */
function duplicateError(dupRaw, players, catName) {
  const details = dupRaw.map((raw) => `${describeRawKey(raw, players)} đã có trong một hồ sơ ${catName} khác.`);
  return new StoreError('duplicate', 'Thông tin đã có trong một hồ sơ khác cùng hạng mục.', details);
}

// Gửi đăng ký. Cùng một id gửi lại (bấm nhiều lần, tải lại trang) chỉ trả về hồ sơ đã tạo.
export async function submitRegistration({ id, categoryId, players: rawPlayers }) {
  const settings = currentSettings;
  const cat = catInfo(categoryId, settings);
  if (!cat) throw new StoreError('invalid', 'Hạng mục không hợp lệ.');
  if (!cat.enabled) throw new StoreError('closed', `Hạng mục ${cat.name} đang tạm đóng đăng ký.`);
  if (!registrationIsOpen(settings)) throw new StoreError('closed', 'Cổng đăng ký đã đóng.');
  const fullError = () => new StoreError('full', `Hạng mục ${cat.name} đã đủ ${cat.maxTeams} ${cat.size === 2 ? 'đôi' : 'VĐV'}. Liên hệ BTC nếu cần hỗ trợ.`);
  const players = cleanPlayers(rawPlayers).slice(0, cat.size);
  if (players.length !== cat.size) throw new StoreError('invalid', 'Thiếu thông tin VĐV.');
  const rawKeys = dedupeRawKeys(EVENT_ID, cat.id, players);
  const hashes = await Promise.all(rawKeys.map(sha256));

  if (session.demo) {
    const db = demoLoad();
    if (db.registrations[id]) return { reg: db.registrations[id], existed: true };
    if (!withDefaults(db.settings).registrationOpen) throw new StoreError('closed', 'Cổng đăng ký đã đóng.');
    if (categoryFull(cat, (db.counters[cat.id]?.next || 1) - 1)) throw fullError();
    const dup = hashes.map((h, i) => (db.dedupe[h] ? rawKeys[i] : null)).filter(Boolean);
    if (dup.length) throw duplicateError(dup, players, cat.name);
    const next = db.counters[cat.id]?.next || 1;
    const codes = assignCodes(cat.id, next, players.length);
    const reg = {
      id, category: cat.id,
      players: players.map((p, i) => ({ ...p, code: codes[i] })),
      playerCodes: codes, status: 'received', createdAt: nowMs(),
      mail: { status: 'pending' }, photos: players.map(() => false), dedupeKeys: hashes,
    };
    db.counters[cat.id] = { next: next + players.length, lastReg: id };
    hashes.forEach((h) => { db.dedupe[h] = { at: nowMs(), cat: cat.id }; });
    db.registrations[id] = reg;
    demoSave(db);
    return { reg, existed: false };
  }

  const fs = await fsReady();
  const regRef = ref(fs, 'registrations', id);
  const counterRef = ref(fs, 'counters', cat.id);
  let result = null;
  // Nhiều người bấm gửi cùng lúc cùng hạng mục sẽ tranh nhau bộ đếm mã VĐV: cho giao dịch thử lại nhiều lần,
  // rồi tự gửi lại thêm vài lượt (cách nhau ngẫu nhiên) trước khi báo lỗi. An toàn vì mã hồ sơ cố định, không tạo trùng.
  const busy = (err) => ['aborted', 'failed-precondition', 'unavailable', 'deadline-exceeded', 'resource-exhausted'].includes(err?.code);
  const runOnce = () => fs.runTransaction(fs.db, async (tx) => {
      const regSnap = await tx.get(regRef);
      if (regSnap.exists()) { result = { reg: regSnap.data(), existed: true }; return; }
      const evSnap = await tx.get(evRef(fs));
      if (evSnap.exists() && withDefaults(evSnap.data().settings).registrationOpen === false) {
        throw new StoreError('closed', 'Cổng đăng ký đã đóng.');
      }
      const cSnap = await tx.get(counterRef);
      if (categoryFull(cat, (cSnap.exists() ? cSnap.data().next : 1) - 1)) throw fullError();
      const dSnaps = await Promise.all(hashes.map((h) => tx.get(ref(fs, 'dedupe', h))));
      const dup = dSnaps.map((s, i) => (s.exists() ? rawKeys[i] : null)).filter(Boolean);
      if (dup.length) throw duplicateError(dup, players, cat.name);
      const next = cSnap.exists() ? cSnap.data().next : 1;
      const codes = assignCodes(cat.id, next, players.length);
      const reg = {
        id, category: cat.id,
        players: players.map((p, i) => ({ ...p, code: codes[i] })),
        playerCodes: codes, status: 'received', createdAt: fs.serverTimestamp(),
        mail: { status: 'pending' }, photos: players.map(() => false), dedupeKeys: hashes,
      };
      tx.set(counterRef, { next: next + players.length, lastReg: id });
      hashes.forEach((h) => tx.set(ref(fs, 'dedupe', h), { at: fs.serverTimestamp(), cat: cat.id }));
      tx.set(regRef, reg);
      result = { reg: { ...reg, createdAt: new Date() }, existed: false };
    }, { maxAttempts: 10 });
  try {
    for (let attempt = 1; ; attempt++) {
      try { await runOnce(); break; } catch (err) {
        if (err instanceof StoreError || !busy(err) || attempt >= 4) throw err;
        await new Promise((r) => setTimeout(r, 400 * attempt + Math.random() * 1200));
      }
    }
  } catch (err) {
    if (err instanceof StoreError) throw err;
    console.error(err);
    if (err.code === 'permission-denied') throw new StoreError('denied', 'Máy chủ từ chối hồ sơ. Có thể cổng đăng ký đã đóng hoặc dữ liệu chưa hợp lệ.');
    throw new StoreError('network', 'Chưa gửi được do mạng chập chờn. Bấm gửi lại, hệ thống sẽ không tạo trùng hồ sơ.');
  }
  return result;
}

// Số VĐV đã được cấp mã theo hạng mục (đọc bộ đếm công khai), dùng để báo hạng mục đã đủ.
let countsRecent = null;
export function getCategoryCounts() {
  // Trang chủ có thể vẽ 2 lần lúc mở; dùng chung kết quả trong vài giây.
  if (countsRecent && Date.now() - countsRecent.at < 5000) return countsRecent.p;
  const p = loadCategoryCounts();
  countsRecent = { at: Date.now(), p };
  p.catch(() => { countsRecent = null; });
  return p;
}
async function loadCategoryCounts() {
  if (session.demo) {
    const db = demoLoad();
    return Object.fromEntries(CATEGORY_IDS.map((id) => [id, (db.counters[id]?.next || 1) - 1]));
  }
  if (firebaseConfig) {
    try {
      const docs = await Promise.all(CATEGORY_IDS.map((id) => pub(`/counters/${id}`)));
      return Object.fromEntries(CATEGORY_IDS.map((id, i) => [id, docs[i] ? (docs[i].next || 1) - 1 : 0]));
    } catch { /* thử lại bằng bộ Firebase */ }
  }
  const fs = await fsReady();
  const snaps = await Promise.all(CATEGORY_IDS.map((id) => fs.getDoc(ref(fs, 'counters', id)).catch(() => null)));
  return Object.fromEntries(CATEGORY_IDS.map((id, i) => [id, snaps[i]?.exists() ? (snaps[i].data().next || 1) - 1 : 0]));
}

export async function getRegistration(id) {
  if (session.demo) return demoLoad().registrations[id] || null;
  const fs = await fsReady();
  const snap = await fs.getDoc(ref(fs, 'registrations', id));
  return snap.exists() ? snap.data() : null;
}

export function watchRegistration(id, cb) {
  if (session.demo) return demoWatch((db) => cb(db.registrations[id] || null));
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(ref(fs, 'registrations', id), (snap) => cb(snap.exists() ? snap.data() : null), (err) => { console.error(err); cb(null, err); });
  });
}

export function watchRegistrations(cb) {
  if (session.demo) return demoWatch((db) => cb(Object.values(db.registrations)));
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(col(fs, 'registrations'), (snap) => cb(snap.docs.map(withId)), (err) => console.error(err));
  });
}

const photoId = (regId, idx) => `${regId}_${idx}`;
const photoCache = new Map();

// Lưu ảnh VĐV. Người đăng ký chỉ thêm được ảnh còn thiếu; quản trị viên thay được ảnh đã có.
export async function savePhoto(regId, idx, data) {
  if (session.demo) {
    demoSetBlob('photo', photoId(regId, idx), data);
    const db = demoLoad();
    const reg = db.registrations[regId];
    if (reg) { reg.photos = reg.players.map((_, i) => (i === idx ? true : Boolean(reg.photos?.[i]))); demoSave(db); }
    photoCache.set(photoId(regId, idx), data);
    return;
  }
  const fs = await fsReady();
  await fs.setDoc(ref(fs, 'photos', photoId(regId, idx)), { regId, idx, data, at: fs.serverTimestamp() });
  const snap = await fs.getDoc(ref(fs, 'registrations', regId));
  if (snap.exists()) {
    const reg = snap.data();
    const photos = reg.players.map((_, i) => (i === idx ? true : Boolean(reg.photos?.[i])));
    await fs.updateDoc(ref(fs, 'registrations', regId), { photos });
  }
  photoCache.set(photoId(regId, idx), data);
}

export async function getPhoto(regId, idx) {
  const key = photoId(regId, idx);
  if (photoCache.has(key)) return photoCache.get(key);
  let data = '';
  if (session.demo) data = demoGetBlob('photo', key);
  else {
    const fs = await fsReady();
    try {
      const snap = await fs.getDoc(ref(fs, 'photos', key));
      data = snap.exists() ? snap.data().data || '' : '';
    } catch (err) {
      console.error(err);
    }
  }
  if (data) photoCache.set(key, data);
  return data;
}

// Quản trị viên sửa hồ sơ. Thay đổi SĐT/email thì cập nhật luôn khoá chống trùng.
export async function updateRegistration(reg, patch) {
  const next = { ...reg, ...patch };
  let dedupeChange = null;
  if (patch.players) {
    next.players = patch.players.map((p, i) => ({ ...reg.players[i], ...p, name: normalizeName(p.name ?? reg.players[i].name) }));
    const players = next.players.map((p) => ({ ...p, ...cleanPlayers([p])[0] }));
    next.players = players;
    const rawKeys = dedupeRawKeys(EVENT_ID, reg.category, players);
    const hashes = await Promise.all(rawKeys.map(sha256));
    const old = reg.dedupeKeys || [];
    dedupeChange = { add: hashes.filter((h) => !old.includes(h)), remove: old.filter((h) => !hashes.includes(h)), hashes };
    next.dedupeKeys = hashes;
  }
  const fields = { ...patch };
  if (patch.players) { fields.players = next.players; fields.dedupeKeys = next.dedupeKeys; }

  if (session.demo) {
    const db = demoLoad();
    if (dedupeChange) {
      dedupeChange.add.forEach((h) => { db.dedupe[h] = { at: nowMs(), cat: reg.category }; });
      dedupeChange.remove.forEach((h) => { delete db.dedupe[h]; });
    }
    db.registrations[reg.id] = { ...db.registrations[reg.id], ...fields, updatedAt: nowMs() };
    demoSave(db);
    return;
  }
  const fs = await fsReady();
  const batch = fs.writeBatch(fs.db);
  batch.update(ref(fs, 'registrations', reg.id), { ...fields, updatedAt: fs.serverTimestamp() });
  if (dedupeChange) {
    dedupeChange.add.forEach((h) => batch.set(ref(fs, 'dedupe', h), { at: fs.serverTimestamp(), cat: reg.category }));
    dedupeChange.remove.forEach((h) => batch.delete(ref(fs, 'dedupe', h)));
  }
  await batch.commit();
}

// Xoá hồ sơ (kèm khoá chống trùng, ảnh và lượt check-in). Mã đã cấp không dùng lại.
export async function deleteRegistration(reg) {
  if (session.demo) {
    const db = demoLoad();
    (reg.dedupeKeys || []).forEach((h) => delete db.dedupe[h]);
    reg.playerCodes.forEach((c) => delete db.checkins[c]);
    delete db.registrations[reg.id];
    reg.players.forEach((_, i) => demoSetBlob('photo', photoId(reg.id, i), ''));
    demoSave(db);
    return;
  }
  const fs = await fsReady();
  const batch = fs.writeBatch(fs.db);
  (reg.dedupeKeys || []).forEach((h) => batch.delete(ref(fs, 'dedupe', h)));
  reg.playerCodes.forEach((c) => batch.delete(ref(fs, 'checkins', c)));
  reg.players.forEach((_, i) => batch.delete(ref(fs, 'photos', photoId(reg.id, i))));
  batch.delete(ref(fs, 'registrations', reg.id));
  await batch.commit();
}

/* ------------------------------------------------------------------ */
/* Check-in                                                            */
/* ------------------------------------------------------------------ */
export function watchCheckins(cb) {
  if (session.demo) return demoWatch((db) => cb(db.checkins));
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(col(fs, 'checkins'), (snap) => {
      const map = {};
      snap.docs.forEach((d) => { map[d.id] = d.data(); });
      cb(map);
    }, (err) => console.error(err));
  });
}

// Mỗi VĐV chỉ có một lượt check-in. Quét lại trả về lượt đã ghi nhận.
export async function checkIn(code, regId, name) {
  const by = session.user?.uid || 'unknown';
  const byName = session.user?.name || session.user?.username || '';
  if (session.demo) {
    const db = demoLoad();
    if (db.checkins[code]) return { ok: false, existing: db.checkins[code] };
    db.checkins[code] = { code, regId, name, at: nowMs(), by, byName };
    demoSave(db);
    return { ok: true, record: db.checkins[code] };
  }
  const fs = await fsReady();
  const cRef = ref(fs, 'checkins', code);
  let out = null;
  try {
    await fs.runTransaction(fs.db, async (tx) => {
      const snap = await tx.get(cRef);
      if (snap.exists()) { out = { ok: false, existing: snap.data() }; return; }
      tx.set(cRef, { code, regId, name, at: fs.serverTimestamp(), by, byName });
      out = { ok: true, record: { code, regId, name, at: new Date(), by, byName } };
    });
  } catch (err) {
    console.error(err);
    throw new StoreError('network', err.code === 'permission-denied' ? 'Tài khoản chưa có quyền check-in.' : 'Chưa ghi được check-in do mạng. Thử lại.');
  }
  return out;
}

export async function undoCheckIn(code) {
  if (session.demo) {
    const db = demoLoad();
    delete db.checkins[code];
    demoSave(db);
    return;
  }
  const fs = await fsReady();
  await fs.deleteDoc(ref(fs, 'checkins', code));
}

/* ------------------------------------------------------------------ */
/* Nhà tài trợ                                                         */
/* ------------------------------------------------------------------ */
export async function submitSponsor(id, data) {
  if (session.demo) {
    const db = demoLoad();
    if (db.sponsors[id]) return { sponsor: db.sponsors[id], existed: true };
    const sponsor = { id, ...data, hasLogo: false, status: 'received', adminNote: '', createdAt: nowMs(), mail: { status: 'pending' } };
    db.sponsors[id] = sponsor;
    demoSave(db);
    return { sponsor, existed: false };
  }
  const fs = await fsReady();
  const sRef = ref(fs, 'sponsors', id);
  let out = null;
  try {
    await fs.runTransaction(fs.db, async (tx) => {
      const snap = await tx.get(sRef);
      if (snap.exists()) { out = { sponsor: snap.data(), existed: true }; return; }
      const sponsor = { id, ...data, hasLogo: false, status: 'received', adminNote: '', createdAt: fs.serverTimestamp(), mail: { status: 'pending' } };
      tx.set(sRef, sponsor);
      out = { sponsor: { ...sponsor, createdAt: new Date() }, existed: false };
    });
  } catch (err) {
    console.error(err);
    throw new StoreError('network', 'Chưa gửi được do mạng chập chờn. Bấm gửi lại, hệ thống sẽ không tạo trùng hồ sơ.');
  }
  return out;
}

export async function saveSponsorLogo(id, logo) {
  if (session.demo) {
    demoSetBlob('logo', id, JSON.stringify(logo));
    const db = demoLoad();
    if (db.sponsors[id]) { db.sponsors[id].hasLogo = true; demoSave(db); }
    return;
  }
  const fs = await fsReady();
  await fs.setDoc(ref(fs, 'sponsorLogos', id), { ...logo, at: fs.serverTimestamp() });
  await fs.updateDoc(ref(fs, 'sponsors', id), { hasLogo: true });
}

export async function getSponsorLogo(id) {
  if (session.demo) {
    try { return JSON.parse(demoGetBlob('logo', id) || 'null'); } catch { return null; }
  }
  const fs = await fsReady();
  const snap = await fs.getDoc(ref(fs, 'sponsorLogos', id));
  return snap.exists() ? snap.data() : null;
}

export async function getSponsor(id) {
  if (session.demo) return demoLoad().sponsors[id] || null;
  const fs = await fsReady();
  const snap = await fs.getDoc(ref(fs, 'sponsors', id));
  return snap.exists() ? snap.data() : null;
}

/* ------------------------------------------------------------------ */
/* Lệ phí                                                              */
/* ------------------------------------------------------------------ */
// Ghi trạng thái lệ phí của hồ sơ (BTC sửa tay hoặc gán giao dịch). confirm = chuyển sang "Đã xác nhận tham gia".
export async function savePayment(reg, payment, confirm = false) {
  await updateRegistration(reg, { payment, ...(confirm ? { status: 'confirmed' } : {}) });
}

// Nhật ký giao dịch SePay (Apps Script ghi khi có tiền vào). Chỉ quản trị viên đọc được.
export function watchPayments(cb) {
  if (session.demo) return demoWatch((db) => cb(Object.values(db.payments || {}).sort((a, b) => (b.at || 0) - (a.at || 0))));
  return lazyWatch(async () => {
    const fs = await fsReady();
    const q = fs.query(col(fs, 'payments'), fs.orderBy('at', 'desc'), fs.limit(300));
    return fs.onSnapshot(q, (snap) => cb(snap.docs.map(withId)), (err) => { console.error(err); cb([], err); });
  });
}

// Toàn bộ nhật ký giao dịch SePay (không giới hạn), dùng khi xuất sổ thu.
export async function listAllPayments() {
  if (session.demo) return Object.values(demoLoad().payments || {});
  const fs = await fsReady();
  const snap = await fs.getDocs(col(fs, 'payments'));
  return snap.docs.map(withId);
}

export async function updatePaymentLog(id, patch) {
  if (session.demo) {
    const db = demoLoad();
    db.payments[id] = { ...db.payments[id], ...patch };
    demoSave(db);
    return;
  }
  const fs = await fsReady();
  await fs.updateDoc(ref(fs, 'payments', id), patch);
}

// Chỉ dùng ở bản demo: giả lập SePay báo có tiền vào để thử quy trình tự xác nhận.
export async function demoIncomingTransfer({ content, amount }) {
  if (!session.demo) throw new Error('Chỉ dùng ở bản demo.');
  const { extractCodes, applyTransfer } = await import('./core/payment.js');
  const db = demoLoad();
  const id = `demo${Date.now().toString(36)}`;
  const codes = extractCodes(content);
  const reg = Object.values(db.registrations).find((r) => codes.some((c) => r.playerCodes.includes(c)));
  const log = { id, sepayId: id, amount: Number(amount) || 0, content, ref: 'DEMO', gateway: 'ACB', date: new Date().toLocaleString('vi-VN'), codes, regId: reg?.id || null, status: reg ? 'matched' : 'unmatched', at: nowMs() };
  if (reg) {
    const { payment, confirm } = applyTransfer(reg, currentSettings, { id, amount: log.amount, source: 'sepay', ref: 'DEMO', content, at: nowMs() });
    db.registrations[reg.id] = { ...reg, payment, ...(confirm ? { status: 'confirmed' } : {}), updatedAt: nowMs() };
  }
  db.payments[id] = log;
  demoSave(db);
  return log;
}

export function watchSponsors(cb) {
  if (session.demo) return demoWatch((db) => cb(Object.values(db.sponsors)));
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(col(fs, 'sponsors'), (snap) => cb(snap.docs.map(withId)), (err) => console.error(err));
  });
}

export async function updateSponsor(id, patch) {
  if (session.demo) {
    const db = demoLoad();
    db.sponsors[id] = { ...db.sponsors[id], ...patch, updatedAt: nowMs() };
    demoSave(db);
    return;
  }
  const fs = await fsReady();
  await fs.updateDoc(ref(fs, 'sponsors', id), { ...patch, updatedAt: fs.serverTimestamp() });
}

// BTC thêm nhà tài trợ đã chốt ngoài form (không gửi thư). Hồ sơ vào danh sách ở trạng thái "Đã xác nhận tài trợ".
export async function addManualSponsor(data, logo) {
  const id = randomId();
  await submitSponsor(id, { ...data, note: data.note || '' });
  await updateSponsor(id, {
    status: 'confirmed',
    mail: { status: 'none' },
    adminNote: data.adminNote || 'BTC thêm trực tiếp (không qua form đăng ký).',
  });
  if (logo) await saveSponsorLogo(id, logo);
  return id;
}

// Logo hiển thị công khai trên trang chủ/poster: lưu ở assets (ai cũng đọc được).
export const sponsorAssetName = (id) => `sponsor-${id}`;

// Logo nhà tài trợ chính (nếu có) để in lên poster VĐV.
export async function getMainSponsorLogo() {
  const main = (currentSettings.featuredSponsors || []).find((x) => x.packageId === 'main');
  return main ? getAsset(sponsorAssetName(main.id)) : '';
}

/* ------------------------------------------------------------------ */
/* Gửi thư qua Apps Script (hoặc giả lập ở chế độ demo)                */
/* ------------------------------------------------------------------ */
// kind: 'registration' | 'sponsor'. force: gửi lại dù đã gửi (chỉ quản trị viên).
export async function requestMail(kind, id, { force = false } = {}) {
  if (session.demo) {
    const db = demoLoad();
    const doc = kind === 'registration' ? db.registrations[id] : db.sponsors[id];
    if (!doc) return { ok: false, error: 'Không tìm thấy hồ sơ.' };
    if (doc.mail?.status === 'sent' && !force) return { ok: true, status: 'sent' };
    const s = withDefaults(db.settings);
    const mails = kind === 'registration' ? registrationEmails(doc, s, profileUrl(id)) : sponsorEmails(doc, s);
    mails.forEach((m) => db.outbox.unshift({ ...m, at: nowMs(), ref: `${kind}:${id}` }));
    db.outbox = db.outbox.slice(0, 40);
    doc.mail = { status: 'sent', at: nowMs(), count: (doc.mail?.count || 0) + 1, recipients: mails.map((m) => m.to), demo: true };
    demoSave(db);
    return { ok: true, status: 'sent' };
  }
  const endpoint = currentSettings.mailEndpoint;
  if (!endpoint) return { ok: false, error: 'Chưa cấu hình địa chỉ Apps Script gửi thư (Cài đặt).' };
  const payload = { action: 'mail', kind, id, eventId: EVENT_ID, force };
  if (force) payload.idToken = await getIdToken();
  try {
    const res = await fetch(endpoint, { method: 'POST', body: JSON.stringify(payload) });
    const json = await res.json().catch(() => ({}));
    return json.ok ? json : { ok: false, error: json.error || `Lỗi ${res.status}` };
  } catch (err) {
    console.error(err);
    return { ok: false, error: 'Không gọi được dịch vụ gửi thư. Hệ thống sẽ tự gửi lại sau ít phút.' };
  }
}

/* ------------------------------------------------------------------ */
/* Tài khoản và phân quyền                                             */
/* ------------------------------------------------------------------ */
export function watchRoles(cb) {
  if (session.demo) { setTimeout(() => cb([]), 0); return () => {}; }
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(fs.collection(fs.db, 'roles'), (snap) => cb(snap.docs.map(withId)), (err) => console.error(err));
  });
}

export function watchPendingRoles(cb) {
  if (session.demo) { setTimeout(() => cb([]), 0); return () => {}; }
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(fs.collection(fs.db, 'pendingRoles'), (snap) => cb(snap.docs.map(withId)), (err) => console.error(err));
  });
}

export async function setRole(uid, data) {
  const fs = await fsReady();
  await fs.setDoc(fs.doc(fs.db, 'roles', uid), data, { merge: true });
  await fs.deleteDoc(fs.doc(fs.db, 'pendingRoles', uid)).catch(() => {});
}

// Thu hồi quyền: xoá luôn lời mời Gmail để đăng nhập lại không tự có quyền.
export async function removeRole(uid, email) {
  const fs = await fsReady();
  await fs.deleteDoc(fs.doc(fs.db, 'roles', uid));
  if (email) await fs.deleteDoc(fs.doc(fs.db, 'roleInvites', String(email).toLowerCase())).catch(() => {});
}

// Thêm quản trị viên/nhân sự check-in bằng Gmail: người đó đăng nhập Google là có quyền.
export function watchInvites(cb) {
  if (session.demo) { setTimeout(() => cb([]), 0); return () => {}; }
  return lazyWatch(async () => {
    const fs = await fsReady();
    return fs.onSnapshot(fs.collection(fs.db, 'roleInvites'), (snap) => cb(snap.docs.map(withId)), (err) => console.error(err));
  });
}

export async function addInvite(email, role, name = '') {
  const fs = await fsReady();
  const e = String(email).trim().toLowerCase();
  await fs.setDoc(fs.doc(fs.db, 'roleInvites', e), { email: e, role, name, invitedBy: session.user?.uid || null, at: fs.serverTimestamp() });
}

export async function removeInvite(email) {
  const fs = await fsReady();
  await fs.deleteDoc(fs.doc(fs.db, 'roleInvites', String(email).toLowerCase()));
}

export async function dismissPending(uid) {
  const fs = await fsReady();
  await fs.deleteDoc(fs.doc(fs.db, 'pendingRoles', uid));
}
