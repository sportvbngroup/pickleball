# VBN OPEN – Landing page giải Pickleball

Đăng ký VĐV (Đôi nam, Đôi nam nữ, Newbie), cấp mã VĐV (DN/DNN/NB-0001…), tạo poster, gửi email cảm ơn,
check-in tại sân bằng QR, đăng ký nhà tài trợ và trang quản trị cho BTC. Ưu tiên điện thoại.

- Chạy thử không cần Firebase: mở `index.html` qua một web server tĩnh và thêm `?demo=1`.
- Triển khai, Apps Script gửi mail, kịch bản nghiệm thu: xem [docs/huong-dan-vbn-open.md](docs/huong-dan-vbn-open.md).

Cấu trúc:

```
index.html, styles.css        khung trang, giao diện đỏ – trắng (navy phụ)
js/app.js                     điều hướng (#/…)
js/store.js                   lớp dữ liệu: Firestore hoặc demo (localStorage)
js/core/                      quy tắc đăng ký, cấp mã, poster, ảnh, xuất file, thống kê
js/views/                     các trang: landing, đăng ký, hồ sơ, tài trợ, quản trị, check-in
firestore.rules               phân quyền Firestore
apps-script/                  Code.gs + appsscript.json gửi email qua Gmail
```
