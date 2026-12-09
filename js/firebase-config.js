// Cấu hình dự án Firebase (giữ nguyên dự án của website cũ). Đoạn này công khai theo thiết kế của Firebase;
// quyền đọc/ghi được bảo vệ bởi firestore.rules, không phải bởi việc giấu cấu hình.
// Để null thì website chạy ở chế độ demo: dữ liệu lưu trên trình duyệt, không gửi lên máy chủ.
export const firebaseConfig = {
  apiKey: 'AIzaSyCTAWpr1KQLv-4HWygU1abY7p0wESYD9kg',
  authDomain: 'dai-chien-ceo-pickleball.firebaseapp.com',
  projectId: 'dai-chien-ceo-pickleball',
  storageBucket: 'dai-chien-ceo-pickleball.firebasestorage.app',
  messagingSenderId: '863991892332',
  appId: '1:863991892332:web:118a8e211242e52b33cb49',
};

// Tài khoản Google luôn là quản trị viên. Phải trùng với email trong firestore.rules và Apps Script.
// Quản trị viên chính (luôn toàn quyền). Từ 09/12/2026 tài khoản chính của giải là sport.vbngroup@gmail.com;
// tcaoadm@gmail.com giữ quyền trong lúc chuyển giao.
export const ADMIN_EMAILS = ['sport.vbngroup@gmail.com', 'tcaoadm@gmail.com'];
export const ADMIN_EMAIL = ADMIN_EMAILS[0];

// Mã giải trong Firestore. Đổi mã này khi tổ chức mùa giải mới để dữ liệu cũ vẫn giữ nguyên.
export const EVENT_ID = 'vbn-open';
