import { firebaseConfig, ADMIN_EMAILS } from './firebase-config.js';
import { usernameToEmail, isAccountEmail, emailToUsername, authErrorText } from './core/accounts.js';

const SDK = 'https://www.gstatic.com/firebasejs/11.0.2';
const STAFF_DEVICE_KEY = 'vbn-staff-device';

export const ROLE_LABEL = {
  admin: 'Quản trị viên',
  checkin: 'Nhân sự check-in',
  pending: 'Chờ duyệt',
  guest: 'Khách',
};

// Chế độ demo: dữ liệu lưu trên trình duyệt này, không cần Firebase. Bật bằng ?demo=1 trên địa chỉ trang,
// tắt bằng ?demo=0. Dùng để BTC/dev chạy thử toàn bộ luồng trên điện thoại.
function readDemo() {
  try {
    const q = new URLSearchParams(location.search).get('demo');
    if (q === '1') localStorage.setItem('vbn-demo', '1');
    if (q === '0') localStorage.removeItem('vbn-demo');
    return !firebaseConfig || localStorage.getItem('vbn-demo') === '1';
  } catch {
    return !firebaseConfig;
  }
}

export const session = {
  demo: readDemo(),
  ready: false,
  user: null,
  role: 'guest',
  error: null,
};

export const isStaff = () => session.role === 'admin' || session.role === 'checkin';
export const isAdmin = () => session.role === 'admin';

const listeners = new Set();
let fb = null;

function emit() {
  listeners.forEach((fn) => fn(session));
}

export function onSession(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const DEMO_USER_KEY = 'vbn-demo-user';

export async function initFirebase() {
  if (session.demo) {
    try {
      const saved = JSON.parse(localStorage.getItem(DEMO_USER_KEY) || 'null');
      if (saved) { session.user = saved.user; session.role = saved.role; }
    } catch { /* bỏ qua */ }
    session.ready = true;
    emit();
    return;
  }
  try {
    const [appMod, authMod, fsMod] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`),
    ]);
    const app = appMod.initializeApp(firebaseConfig);
    // Bộ nhớ đệm IndexedDB chỉ bật cho máy của BTC/nhân sự (cần khi mạng ở sân yếu); khách xem trang dùng bộ nhớ thường
    // để mở trang nhanh hơn.
    const staffDevice = (() => { try { return localStorage.getItem(STAFF_DEVICE_KEY) === '1'; } catch { return false; } })();
    const db = fsMod.initializeFirestore(app, staffDevice
      ? { localCache: fsMod.persistentLocalCache({ tabManager: fsMod.persistentMultipleTabManager() }) }
      : {});
    const auth = authMod.getAuth(app);
    auth.languageCode = 'vi';
    fb = { app, db, auth, appMod, authMod, fsMod };

    authMod.onAuthStateChanged(auth, async (user) => {
      session.user = user
        ? {
          uid: user.uid,
          name: user.displayName || (isAccountEmail(user.email) ? emailToUsername(user.email) : user.email),
          email: user.email,
          username: isAccountEmail(user.email) ? emailToUsername(user.email) : null,
          photo: user.photoURL,
        }
        : null;
      session.role = user ? await resolveRole(user) : 'guest';
      try {
        if (['admin', 'checkin'].includes(session.role)) localStorage.setItem(STAFF_DEVICE_KEY, '1');
        else if (!user) localStorage.removeItem(STAFF_DEVICE_KEY);
      } catch { /* bỏ qua */ }
      session.ready = true;
      emit();
    });
  } catch (err) {
    console.error(err);
    session.error = `Không kết nối được máy chủ: ${err.message}`;
    session.ready = true;
    emit();
  }
}

async function resolveRole(user) {
  if (ADMIN_EMAILS.includes(String(user.email || '').toLowerCase()) && user.emailVerified) return 'admin';
  const { doc, getDoc, setDoc, deleteDoc, serverTimestamp } = fb.fsMod;
  try {
    const snap = await getDoc(doc(fb.db, 'roles', user.uid));
    if (snap.exists() && ['admin', 'checkin'].includes(snap.data().role)) return snap.data().role;
    // Gmail đã được BTC thêm trước: tự nhận quyền ở lần đăng nhập đầu tiên.
    if (!snap.exists() && user.email && user.emailVerified && !isAccountEmail(user.email)) {
      const email = user.email.toLowerCase();
      const inv = await getDoc(doc(fb.db, 'roleInvites', email)).catch(() => null);
      const role = inv?.exists() ? inv.data().role : null;
      if (['admin', 'checkin'].includes(role)) {
        await setDoc(doc(fb.db, 'roles', user.uid), {
          role, email, name: user.displayName || inv.data().name || email, createdVia: 'gmail-invite', invitedBy: inv.data().invitedBy || null,
        });
        await deleteDoc(doc(fb.db, 'pendingRoles', user.uid)).catch(() => {});
        return role;
      }
    }
    if (!snap.exists()) {
      await setDoc(doc(fb.db, 'pendingRoles', user.uid), {
        email: user.email,
        name: user.displayName || user.email,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.error(err);
  }
  return 'pending';
}

export async function signIn() {
  if (session.demo) return;
  if (!fb) return;
  const { GoogleAuthProvider, signInWithPopup, signInWithRedirect } = fb.authMod;
  const provider = new GoogleAuthProvider();
  try {
    await signInWithPopup(fb.auth, provider);
  } catch (err) {
    if (err.code === 'auth/popup-blocked' || err.code === 'auth/operation-not-supported-in-environment') {
      await signInWithRedirect(fb.auth, provider);
    } else if (err.code !== 'auth/popup-closed-by-user' && err.code !== 'auth/cancelled-popup-request') {
      alert(`Đăng nhập không thành công: ${err.message}`);
    }
  }
}

// Đăng nhập bằng tên đăng nhập và mật khẩu do BTC cấp. Trả về chuỗi lỗi hoặc null.
export async function signInWithAccount(username, password) {
  if (session.demo) {
    // Demo: tên bắt đầu bằng "checkin" là nhân sự check-in, còn lại là quản trị viên.
    const u = String(username || '').trim().toLowerCase() || 'admin';
    session.user = { uid: `demo-${u}`, name: u, email: null, username: u };
    session.role = u.startsWith('checkin') ? 'checkin' : 'admin';
    localStorage.setItem(DEMO_USER_KEY, JSON.stringify({ user: session.user, role: session.role }));
    emit();
    return null;
  }
  if (!fb) return 'Chưa kết nối máy chủ.';
  try {
    await fb.authMod.signInWithEmailAndPassword(fb.auth, usernameToEmail(username), password);
    return null;
  } catch (err) {
    return authErrorText(err.code);
  }
}

// BTC tạo tài khoản cho người khác bằng một bản Firebase phụ không lưu phiên,
// để việc tạo tài khoản không làm người tạo bị đăng xuất. Trả về { uid } hoặc { error }.
export async function createManagedAccount({ username, password, name, role }) {
  if (session.demo) return { error: 'Chế độ demo không tạo tài khoản thật.' };
  if (!fb) return { error: 'Chưa kết nối máy chủ.' };
  const { appMod, authMod, fsMod } = fb;
  let secondary;
  try {
    secondary = appMod.initializeApp(firebaseConfig, `accounts-${Date.now()}`);
    const auth2 = authMod.initializeAuth(secondary, { persistence: authMod.inMemoryPersistence });
    const email = usernameToEmail(username);
    const cred = await authMod.createUserWithEmailAndPassword(auth2, email, password);
    await authMod.updateProfile(cred.user, { displayName: name });
    await fsMod.setDoc(fsMod.doc(fb.db, 'roles', cred.user.uid), {
      role, name, email, username, createdBy: session.user?.uid || null, createdVia: 'password',
    });
    await authMod.signOut(auth2);
    return { uid: cred.user.uid };
  } catch (err) {
    return { error: authErrorText(err.code) };
  } finally {
    if (secondary) appMod.deleteApp(secondary).catch(() => {});
  }
}

export async function changeMyPassword(currentPassword, newPassword) {
  if (!fb?.auth.currentUser) return 'Bạn chưa đăng nhập.';
  const { EmailAuthProvider, reauthenticateWithCredential, updatePassword } = fb.authMod;
  const user = fb.auth.currentUser;
  try {
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, currentPassword));
    await updatePassword(user, newPassword);
    return null;
  } catch (err) {
    return authErrorText(err.code);
  }
}

export async function signOutUser() {
  if (session.demo) {
    session.user = null;
    session.role = 'guest';
    localStorage.removeItem(DEMO_USER_KEY);
    emit();
    return;
  }
  if (fb) await fb.authMod.signOut(fb.auth);
}

export async function getIdToken() {
  return fb?.auth.currentUser ? fb.auth.currentUser.getIdToken() : null;
}

// Firestore cho lớp dữ liệu: db cùng các hàm của SDK, hoặc null ở chế độ demo / chưa kết nối.
export function firestore() {
  return fb ? { db: fb.db, ...fb.fsMod } : null;
}

export function whenReady() {
  if (session.ready) return Promise.resolve(session);
  return new Promise((resolve) => {
    const off = onSession((s) => { if (s.ready) { off(); resolve(s); } });
  });
}
