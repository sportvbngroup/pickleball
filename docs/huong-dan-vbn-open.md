# VBN OPEN – Hướng dẫn triển khai

Website tĩnh (GitHub Pages) + Firebase (Firestore, Authentication) + Google Apps Script gửi email qua Gmail.
Không cần máy chủ riêng, không cần nâng gói Firebase.


> **Từ 10/12/2026:** trang chạy ở **https://pickleball.vbngroup.net**, từ kho GitHub `sportvbngroup/pickleball` (Pages, nhánh `main`, đã bật HTTPS). Code phát triển trên nhánh `site` của kho `thanhtam1028/pickleball`; muốn đưa bản mới lên thì vào `sportvbngroup/pickleball` → **Actions → Cap nhat code tu kho phat trien → Run workflow** (giữ nguyên CNAME). **Trước khi commit, chạy `python3 tools/stamp.py`** để gắn mã phiên bản mới cho các file JS (import map trong `index.html`); `npm test` sẽ báo lỗi nếu quên. Địa chỉ cũ `pickleball.tcaoadm.com` chỉ còn trang tự chuyển sang địa chỉ mới, giữ nguyên đường dẫn sau dấu #.

## 0. Tài khoản quản lý (từ 09/12/2026)

| Dịch vụ | Tài khoản | Ghi chú |
|---|---|---|
| Firebase `dai-chien-ceo-pickleball` | sport.vbngroup@gmail.com (Owner) | tcaoadm@gmail.com vẫn là Owner trong lúc chuyển giao |
| Quản trị viên web (luôn toàn quyền) | sport.vbngroup@gmail.com, tcaoadm@gmail.com | `js/firebase-config.js` (ADMIN_EMAILS) + `firestore.rules` |
| Apps Script "VBN OPEN Mail" (gửi thư + SePay) | sport.vbngroup@gmail.com | Web app `.../AKfycbz9-hLj2Za92HQOmnz47HTdRj9tPT1UW5IiIcuK0IYDIoxrv_bTLMweB23yBGpJ84H7XQ/exec`; mã bí mật SePay nằm trong Script Properties (chạy `setupSepay` để xem, thay `/dev` bằng `/exec`) |
| Apps Script cũ (tcaoadm@gmail.com) | tcaoadm@gmail.com | Không còn dùng; xoá hẹn giờ `sweep` của dự án cũ |
| GitHub `thanhtam1028/pickleball` + GitHub Pages | thanhtam1028 | Chưa chuyển (cần đổi DNS cùng lúc) |
| Tên miền tcaoadm.com (DNS) | tcaoadm@gmail.com | CNAME `pickleball` → `thanhtam1028.github.io` |
| SePay (ACB 10149337) | tài khoản SePay của BTC | Webhook trỏ tới Web app ở trên |

## 1. Thay code trên repo GitHub

1. Trong repo đang chạy `pickleball.vbngroup.net` (GitHub `sportvbngroup/pickleball`), xoá toàn bộ file cũ **trừ** thư mục `.git` và file `CNAME`.
2. Chép toàn bộ nội dung thư mục `vbn-open` vào gốc repo (đã có sẵn `CNAME` = `pickleball.vbngroup.net`).
3. Commit và push. GitHub Pages tự cập nhật sau 1–2 phút.

Dữ liệu giải cũ (Đại chiến CEO 110 – 111) vẫn nằm trong Firestore ở `events/dai-chien-ceo`, không bị xoá.

## 2. Firestore Rules

Firebase Console → dự án `dai-chien-ceo-pickleball` → Firestore Database → Rules → dán toàn bộ `firestore.rules` → **Publish**. (Đã publish ngày 05/12/2026.)

Kiểm tra ở Authentication → Sign-in method: bật **Google** và **Email/Password** (đã bật từ website cũ).
Authentication → Settings → Authorized domains có `pickleball.vbngroup.net` (và `pickleball.tcaoadm.com` cũ, nay chỉ còn trang chuyển hướng).

## 3. Gửi email tự động (Apps Script + Gmail)

1. Đăng nhập Google bằng `tcaoadm@gmail.com` (chủ dự án Firebase), mở https://script.google.com → **New project**, đặt tên `VBN OPEN Mail`.
2. Xoá nội dung `Code.gs` mặc định, dán toàn bộ `apps-script/Code.gs`.
3. Project Settings (bánh răng) → tích **Show "appsscript.json" manifest file in editor** → mở `appsscript.json`, dán nội dung `apps-script/appsscript.json`.
4. Chọn hàm `setup` → **Run** → cấp quyền (Gmail, Firestore, gọi URL ngoài). Log báo “Đọc được cài đặt giải…” là thông.
5. **Deploy → New deployment** → loại **Web app** → Execute as: **Me** → Who has access: **Anyone** → Deploy → copy **Web app URL** (đuôi `/exec`).
6. Trên website: đăng nhập BTC → **Cài đặt** → mục Email tự động → dán URL → Lưu.

> Đã làm ngày 05/12/2026: dự án Apps Script **VBN OPEN Mail** (tài khoản tcaoadm@gmail.com), Web app v1:
> `https://script.google.com/macros/s/AKfycbz9-hLj2Za92HQOmnz47HTdRj9tPT1UW5IiIcuK0IYDIoxrv_bTLMweB23yBGpJ84H7XQ/exec`
> URL này đã gắn sẵn làm mặc định trong `js/core/settings.js`, nên không cần dán lại trừ khi deploy bản mới với URL khác.

Ghi chú:
- `setup` tạo hẹn giờ 10 phút một lần để gửi các thư còn “Đang chờ gửi” (khách đóng trang quá nhanh, mạng lỗi…).
- Gmail cá nhân gửi tối đa khoảng **100 thư/ngày**. Nếu một ngày có hơn ~90 hồ sơ, dùng tài khoản Google Workspace (1.500 thư/ngày) để chạy script.
- Muốn thư gửi từ email riêng của giải: tạo Gmail cho giải, thêm Gmail đó vào Firebase Console → Project settings → Users and permissions với quyền **Owner** (hoặc IAM role *Cloud Datastore User* + *Service Usage Consumer*), rồi làm lại bước 1–6 bằng tài khoản đó.
- Sửa code Apps Script xong phải **Deploy → Manage deployments → Edit → Version: New version** thì mới có hiệu lực.
- **Thư vào Spam:** thư gửi từ Gmail mới (sport.vbngroup) tới tên miền mới dễ bị Gmail người nhận lọc vào Spam; khi ở Spam, Gmail **tắt các link** trong thư. Từ 10/12/2026 thư có thêm bản chữ thường và địa chỉ trả lời (giảm khả năng vào Spam). Cách triệt để: gửi bằng email theo tên miền (ví dụ `no-reply@vbngroup.net`) qua dịch vụ gửi thư có xác thực SPF/DKIM/DMARC trên DNS iNET. Hàm `testSendToAdmin` trong Apps Script gửi một thư thử về sport.vbngroup.

## 4. Thiết lập ban đầu trên website

Đăng nhập Google `tcaoadm@gmail.com` ở mục **BTC**:

1. **Cài đặt**: tên giải (VBN OPEN/VBN CUP), thời gian, địa điểm, hotline, email liên hệ, email nhận thông báo tài trợ, URL Apps Script, cách Newbie đăng ký (cá nhân/đôi), logo VBN GROUP, nền poster đã duyệt (nếu có), gói tài trợ. Bấm **Lưu cài đặt** ít nhất một lần.
2. **Tài khoản**: tạo tài khoản cho nhân sự check-in (quyền “Nhân sự check-in”) và BTC khác (quyền “Quản trị viên”).

## 4b. Nhà tài trợ đã chốt ngoài website

BTC → **Nhà tài trợ** → **+ Thêm nhà tài trợ đã chốt**: nhập tên, chọn gói, tải logo, (tuỳ chọn) website.
Hồ sơ lưu ở trạng thái “Đã xác nhận tài trợ”, không gửi thư. Tích “Hiện trên trang chủ” để logo lên trang chủ;
Nhà tài trợ chính còn hiện ở chân poster VĐV. Gói đủ **Số suất** (Cài đặt → Gói tài trợ; Nhà tài trợ chính mặc định 1)
hiện “Đã có nhà tài trợ” và không nhận đăng ký mới. Hồ sơ đăng ký qua web: bấm **Đưa lên trang chủ**. Gỡ: nút **Gỡ**.

## 4c. Lệ phí và SePay tự xác nhận

**Lệ phí trên web.** Cài đặt → *Lệ phí và tài khoản nhận tiền*: mức phí mỗi VĐV (mặc định 600.000 đ), ngân hàng, số tài khoản, chủ tài khoản, tiền tố nội dung (mặc định `VBN`). Trang hồ sơ của VĐV hiện mã QR chuyển khoản (ảnh từ qr.sepay.vn) với số tiền và nội dung `VBN <mã VĐV>` điền sẵn, ví dụ `VBN DNN0001 DNN0002`.

**Theo dõi.** BTC → VĐV: khung *Lệ phí* đếm Chưa đóng / Đóng thiếu / Đã đóng (bấm để lọc), liệt kê giao dịch SePay chưa khớp (gõ mã VĐV rồi *Gán*, hoặc *Bỏ qua*). Mỗi hồ sơ có nút *Lệ phí*: *Đã nhận đủ*, hoặc nhập tổng tiền đã nhận (đóng tiền mặt, chuyển nhầm nội dung…). Đủ tiền thì hồ sơ chuyển sang *Đã xác nhận tham gia*. Excel/CSV có cột lệ phí. Màn hình check-in cảnh báo VĐV chưa đóng đủ.

**SePay tự xác nhận (Apps Script).**
1. Mở dự án Apps Script *VBN OPEN Mail*, dán `apps-script/Code.gs` mới, lưu.
2. *Triển khai → Quản lý các bản triển khai →* sửa bản đang dùng → *Phiên bản: Phiên bản mới* → Triển khai (URL /exec giữ nguyên).
3. Chọn hàm `setupSepay` → *Chạy*. Nhật ký in ra URL dạng `.../exec?sepay=<mã bí mật>`.
4. my.sepay.vn → *Tích hợp WebHooks* → *Thêm webhooks*: sự kiện *Có tiền vào*, tài khoản ACB nhận lệ phí, *Gọi đến URL* = URL ở bước 3, *Kiểu chứng thực: Không cần chứng thực* (mã bí mật nằm trong URL), *Content type: application/json*. Bỏ chọn “Bỏ qua nếu không có code thanh toán”.
5. Firestore Rules có mục `payments` (quản trị viên đọc) – dán `firestore.rules` mới rồi *Publish*.
6. Thử: chuyển 1 khoản nhỏ với nội dung `VBN <mã VĐV>` hoặc dùng *Giả lập giao dịch* của SePay; xem BTC → VĐV → *Giao dịch SePay gần đây*.

Giao dịch SePay gửi lại (retry) không bị cộng hai lần (khoá theo mã giao dịch SePay). Đủ tiền thì VĐV nhận thư “Đã nhận lệ phí”.

## 4d. Việc BTC tự làm trong Cài đặt (không cần sửa code)

Đăng nhập tài khoản quản trị → **Cài đặt**. Mọi thay đổi có hiệu lực ngay sau khi bấm **Lưu cài đặt**.

| Muốn làm | Chỗ chỉnh trong Cài đặt |
| --- | --- |
| Đổi tên giải, khẩu hiệu, ngày, sân, link Google Maps | Thông tin giải |
| Hotline, email liên hệ, link Fanpage, nhóm Zalo | Thông tin giải (hiện ở chân trang chủ và chân email) |
| Thể lệ, giờ tập trung, lưu ý trang phục | Thông tin giải → Thể lệ và lưu ý |
| Mở/đóng đăng ký ngay | Đăng ký → Mở cổng đăng ký |
| Hẹn giờ tự đóng đăng ký | Đăng ký → Hạn đăng ký (giờ Việt Nam) |
| Tắt một hạng mục, đổi mô tả, giới hạn số đôi | Đăng ký → Hạng mục thi đấu |
| Newbie đăng ký cá nhân hay theo đôi | Đăng ký → Newbie đăng ký theo |
| Lệ phí, tài khoản nhận tiền, nội dung chuyển khoản | Lệ phí và tài khoản nhận tiền |
| Tự xác nhận hồ sơ khi SePay báo đã đóng đủ | Lệ phí → ô tự chuyển sang Đã xác nhận |
| Đổi tên miền: link trong email | Email tự động → Địa chỉ trang dùng trong email |
| Thêm lời nhắn vào email xác nhận | Email tự động → Lời nhắn thêm |
| Logo, ảnh tên giải, khung poster | Logo và poster |
| Gói tài trợ, số suất, quyền lợi | Gói tài trợ |
| Xem tổng phải thu / đã nhận / còn thiếu, xuất sổ thu đối chiếu sao kê | mục Vận động viên → khung Lệ phí → Xuất sổ thu |
| Nhà tài trợ hiện trên trang chủ | mục Nhà tài trợ (không nằm trong Cài đặt) |
| Thêm/gỡ người quản trị, trọng tài check-in | mục Tài khoản |

Giới hạn số đôi được kiểm tra trên trình duyệt người đăng ký, đủ cho giải cộng đồng; không phải khoá cứng ở máy chủ.

Việc vẫn cần người biết code: đổi bố cục trang, thêm hạng mục mới ngoài Đôi nam / Đôi nam nữ / Newbie, đổi mẫu email, đổi tên miền ở GitHub Pages và Firebase.

## 5. Chế độ demo

Mở `https://pickleball.vbngroup.net/?demo=1` để chạy thử toàn bộ luồng mà không ghi lên Firebase: dữ liệu lưu trong trình duyệt, email hiện ở **BTC → Hộp thư demo**.
Đăng nhập demo: gõ tên bất kỳ (quyền quản trị) hoặc tên bắt đầu bằng `checkin` (quyền check-in), không cần mật khẩu.
Thoát demo: `?demo=0`.

## 6. Kịch bản nghiệm thu (trên điện thoại)

**VĐV (hạng mục đôi)**
1. Landing → Đăng ký thi đấu → Đôi nam nữ → nhập 2 VĐV, chọn và căn ảnh → Gửi (thử bấm 2 lần).
2. Trang hồ sơ hiện 2 mã DNN-0001, DNN-0002, trạng thái “Đã nhận đăng ký”, QR từng người, poster có ảnh và tên cả hai → Tải poster.
3. Kiểm tra email (2 VĐV chung email → 1 thư có 2 mã).
4. Tải lại trang đăng ký → tự mở lại hồ sơ cũ, không tạo hồ sơ mới.
5. Đăng ký lại cùng số điện thoại trong cùng hạng mục → hệ thống báo trùng.

**BTC**
6. BTC → Vận động viên → Xác nhận tham gia → lọc theo hạng mục/trạng thái/check-in, tìm theo tên/SĐT/mã → xuất Excel, CSV.
7. Sửa tên, thay ảnh → Poster → Tạo lại. Gửi lại thư.

**Check-in**
8. Đăng nhập tài khoản check-in → quét QR của DNN-0001 (bằng nút Quét mã QR hoặc app Camera) → màn hình hiện tên, hạng mục, đồng đội, trạng thái → Xác nhận.
9. Quét lại cùng QR → hiện “Đã check-in” kèm giờ, không tạo lượt mới. Check-in DNN-0002 lúc khác.
10. Quản trị viên huỷ được lượt check-in nhầm (BTC → Vận động viên → Từng VĐV → Huỷ check-in, hoặc ngay trên màn check-in).

**Tài trợ**
11. Landing → Đăng ký tài trợ → chọn gói → điền form, tải logo → Gửi → trang cảm ơn + thư cảm ơn; BTC nhận thư thông báo.
12. BTC → Nhà tài trợ → tìm, lọc gói/trạng thái → chuyển “Đã liên hệ” / “Đã xác nhận tài trợ” / “Không tiếp tục”, ghi chú, tải logo → xuất Excel/CSV.

## 7. Cấu trúc dữ liệu (Firestore, `events/vbn-open/...`)

- `registrations/{id}.payment`: `{ status, amount, due, txns[], updatedAt, by }` – lệ phí của hồ sơ.
- `payments/sp<id SePay>`: nhật ký giao dịch SePay (`matched` / `unmatched` / `ignored`).

| Collection | Nội dung |
|---|---|
| `registrations` | Hồ sơ đội: hạng mục, VĐV (tên, SĐT, email, mã), trạng thái, trạng thái thư |
| `counters` | Số thứ tự cấp mã theo hạng mục (DN, DNN, NB) |
| `dedupe` | Mã băm SĐT/email theo hạng mục để báo trùng |
| `photos` | Ảnh VĐV đã căn khung (JPEG ~150–300 KB) |
| `checkins` | Một lượt check-in mỗi mã VĐV: giờ, tài khoản thực hiện |
| `sponsors`, `sponsorLogos` | Hồ sơ tài trợ và logo |
| `assets` | Logo giải, nền poster |

Mã VĐV đã cấp không dùng lại kể cả khi xoá hồ sơ. Ảnh lưu trực tiếp trong Firestore (gói miễn phí 1 GB, đủ cho vài nghìn ảnh), không cần Firebase Storage.

## 8. Việc BTC cần chốt

- Newbie đăng ký cá nhân hay theo đôi (Cài đặt → Newbie đăng ký theo). Mặc định: cá nhân.
- Thời điểm xác nhận suất thi đấu (khi nào BTC bấm “Xác nhận tham gia”).
- Mẫu poster chính thức: xuất nền 1080×1350 theo vị trí ô ảnh ghi trong Cài đặt rồi tải lên. Chưa có thì dùng mẫu đỏ – trắng mặc định.
- Địa chỉ gửi email của giải (xem mục 3).
- Tên gói, mức và quyền lợi tài trợ trước khi công bố (đang là mức dự kiến theo brief). Email nhận thông báo hồ sơ tài trợ mới.
