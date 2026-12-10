import { esc, icon, toast, downloadBlob, safeImg, fmtMoney, openModal } from '../dom.js';
import { inAppBrowser, isAndroid, isIOS, chromeIntentUrl } from '../core/device.js';
import { watchSettings, watchRegistration, getPhoto, savePhoto, getAsset, getMainSponsorLogo } from '../store.js';
import { categoryName, REG_STATUS, MAIL_STATUS, paymentReady, transferContent } from '../core/settings.js';
import { paymentInfo } from '../core/payment.js';
import { posterReady } from '../core/registration.js';
import { renderPoster, posterBlob, posterFilename } from '../core/poster.js';
import { qrSvg, siteUrl } from '../lib-loader.js';
import { pickPlayerPhoto } from './photo-pick.js';
import { rememberReg } from './my-profiles.js';

export const checkinUrl = (code) => siteUrl(`#/checkin/${code}`);

export function render(el, { params, query }) {
  const id = params.id;
  let settings = null;
  let reg;
  let loadError = null;
  const photoData = [];
  const qrs = {};
  let posterKey = '';
  let posterUrl = '';
  let busyIdx = -1;

  async function loadExtras() {
    if (!reg) return;
    await Promise.all(reg.players.map(async (p, i) => {
      if (reg.photos?.[i] && !photoData[i]) photoData[i] = await getPhoto(reg.id, i);
      if (!qrs[p.code]) qrs[p.code] = await qrSvg(checkinUrl(p.code)).catch(() => '');
    }));
    draw();
  }

  async function drawPoster() {
    const canvas = el.querySelector('canvas.poster-preview');
    if (!canvas || !reg || !posterReady(reg) || !photoData.every(Boolean)) return;
    const key = JSON.stringify([reg.players.map((p) => p.name), photoData.map((d) => d.length), settings.name, settings.posterTagline, settings.posterMode, settings.posterFramesAt, (settings.featuredSponsors || []).filter((x) => x.packageId === 'main').map((x) => x.id)]);
    if (canvas.dataset.key === key) return;
    canvas.dataset.key = key;
    const [logo, background, sponsorLogo] = await Promise.all([getAsset('logo'), getAsset('posterBg'), getMainSponsorLogo()]);
    await renderPoster(canvas, { settings, reg, photos: photoData, logo, background, sponsorLogo, getAsset });
    posterKey = key;
    // Hiện poster dạng ảnh để nhấn giữ là lưu được (Android, iPhone, trình duyệt trong Zalo/Facebook).
    try {
      posterUrl = canvas.toDataURL('image/jpeg', 0.92);
      if (!canvas.isConnected) return;
      canvas.nextElementSibling?.classList.contains('poster-img') && canvas.nextElementSibling.remove();
      canvas.insertAdjacentHTML('afterend', `<img class="poster-preview poster-img" src="${posterUrl}" alt="Poster VĐV – nhấn giữ để lưu ảnh">`);
      canvas.hidden = true;
    } catch (err) { console.error(err); }
  }

  function showSaveHelp() {
    const android = isAndroid();
    const { el: body } = openModal('Lưu poster về máy', `
      <div class="stack">
        <p><b>Nhấn giữ vào ảnh</b> bên dưới rồi chọn <b>${android ? 'Tải hình ảnh xuống / Lưu ảnh' : 'Lưu vào Ảnh'}</b>.</p>
        ${posterUrl ? `<img class="poster-preview poster-img" src="${posterUrl}" alt="Poster VĐV – nhấn giữ để lưu ảnh">` : ''}
        ${android
          ? `<p class="muted small">Không thấy mục lưu ảnh? Mở trang bằng Chrome rồi bấm Tải poster.</p>
             <a class="btn" href="${esc(chromeIntentUrl(`/ho-so/${id}`))}">Mở bằng Chrome</a>`
          : `<p class="muted small">Không thấy mục lưu ảnh? Bấm nút <b>•••</b> hoặc biểu tượng chia sẻ ở góc màn hình, chọn <b>Mở bằng Safari</b> rồi bấm Tải poster.</p>`}
      </div>`);
    return body;
  }

  function passHtml(p, i) {
    const partner = reg.players.length > 1 ? reg.players[1 - i] : null;
    const ph = safeImg(photoData[i]);
    return `
      <article class="player-pass">
        <div class="pass-top">
          ${ph ? `<img class="pass-photo" src="${ph}" alt="">` : `<div class="pass-photo" style="display:grid;place-items:center;color:var(--muted)">${icon('user')}</div>`}
          <div style="min-width:0">
            <div class="item-title">${esc(p.name)}</div>
            <div class="pass-code">${esc(p.code)}</div>
            ${partner ? `<div class="muted small">Đồng đội: ${esc(partner.name)} (${esc(partner.code)})</div>` : ''}
          </div>
        </div>
        ${!reg.photos?.[i] ? `<div style="padding:0 16px 14px">
          <div class="info small">Chưa có ảnh của VĐV này nên poster chưa tạo được.</div>
          <label class="btn btn-small" style="margin-top:8px">${busyIdx === i ? 'Đang tải ảnh…' : `${icon('camera')} Tải ảnh lên`}
            <input type="file" accept="image/*" data-photo="${i}" hidden ${busyIdx >= 0 ? 'disabled' : ''}></label></div>` : ''}
        <div class="pass-qr">
          <div class="qr">${qrs[p.code] || ''}</div>
          <span class="small muted">Mã QR check-in của ${esc(p.name)}</span>
        </div>
      </article>`;
  }

  // Khung lệ phí: chưa đóng/đóng thiếu thì hiện QR số tiền còn thiếu; đã đóng thì báo đã nhận.
  function payBlock() {
    if (!paymentReady(settings) || !(Number(settings.feePerPlayer) > 0)) return '';
    const p = paymentInfo(reg, settings);
    if (p.status === 'paid') {
      return `<div class="okbox">${icon('check')} BTC đã nhận lệ phí ${esc(fmtMoney(p.amount))}. Cảm ơn bạn!</div>`;
    }
    if (reg.status === 'confirmed') return ''; // BTC đã xác nhận (ví dụ đóng tiền mặt), không nhắc chuyển khoản
    const fee = p.remaining;
    const content = transferContent(settings, reg);
    const qr = `https://qr.sepay.vn/img?${new URLSearchParams({ acc: settings.bankAccount, bank: settings.bankCode, amount: String(fee), des: content })}`;
    const row = (label, value, copy) => `<div class="pay-row"><span class="muted small">${label}</span>
      <b>${esc(value)}</b>${copy ? `<button type="button" class="btn btn-small btn-ghost" data-copy="${esc(copy)}">Sao chép</button>` : ''}</div>`;
    return `
      <section class="card stack pay-card">
        <h2>Đóng lệ phí</h2>
        <p class="small" style="margin:0">Lệ phí <b>${esc(fmtMoney(settings.feePerPlayer))}/VĐV</b>${settings.feeNote ? ` (${esc(settings.feeNote)})` : ''}.
          ${p.status === 'partial' ? `BTC đã nhận ${esc(fmtMoney(p.amount))}, còn thiếu <b>${esc(fmtMoney(fee))}</b>.`
            : `Hồ sơ ${reg.players.length > 1 ? 'đôi gồm 2 VĐV, chuyển một lần cho cả hai' : 'này'}: <b>${esc(fmtMoney(fee))}</b>.`}</p>
        <a class="pay-qr" href="${esc(qr)}" target="_blank" rel="noopener"><img src="${esc(qr)}" alt="Mã QR chuyển khoản ${esc(fmtMoney(fee))}" loading="lazy"></a>
        <p class="muted small center" style="margin:0">Mở app ngân hàng, quét mã QR là điền sẵn số tiền và nội dung. Đang xem trên điện thoại: bấm giữ ảnh QR để lưu, rồi chọn ảnh trong app ngân hàng.</p>
        <div class="pay-rows">
          ${row('Ngân hàng', settings.bankName || settings.bankCode)}
          ${row('Số tài khoản', settings.bankAccount, settings.bankAccount)}
          ${row('Chủ tài khoản', settings.bankHolder)}
          ${row('Số tiền', fmtMoney(fee), String(fee))}
          ${row('Nội dung', content, content)}
        </div>
        <p class="note" style="margin:0">Ghi đúng nội dung <b>${esc(content)}</b>. Tiền vào là hồ sơ tự chuyển sang “Đã đóng phí” sau ít phút, trang này tự cập nhật.</p>
      </section>`;
  }

  function draw() {
    if (loadError) {
      el.innerHTML = `<div class="container narrow"><div class="card"><p>${esc(loadError)}</p></div></div>`;
      return;
    }
    if (!settings || reg === undefined) { el.innerHTML = '<div class="container narrow"><p class="muted">Đang tải hồ sơ…</p></div>'; return; }
    if (!reg) {
      el.innerHTML = `<div class="container narrow"><div class="card stack"><h1>Không tìm thấy hồ sơ</h1>
        <p class="muted">Đường dẫn có thể đã sai hoặc hồ sơ đã bị BTC xoá. Liên hệ BTC${settings.hotline ? ` ${esc(settings.hotline)}` : ''} để được hỗ trợ.</p>
        <a class="btn btn-ghost" href="#/">Về trang chủ</a></div></div>`;
      return;
    }
    const confirmed = reg.status === 'confirmed';
    const ready = posterReady(reg);
    const mail = reg.mail?.status || 'pending';
    el.innerHTML = `
      <div class="container narrow stack">
        ${query.moi ? `<div class="okbox">${icon('check')} Đăng ký thành công! Lưu lại mã VĐV và kiểm tra email xác nhận.</div>` : ''}
        ${query['loi-anh'] ? '<div class="note">Hồ sơ và mã VĐV đã được lưu, nhưng ảnh chưa tải lên được. Bấm “Tải ảnh lên” bên dưới để thử lại.</div>' : ''}
        <section class="status-head">
          <div class="small" style="opacity:.85">${esc(settings.name)}</div>
          <h1>${esc(reg.players.map((p) => p.name).join(' & '))}</h1>
          <div class="row gap">
            <span class="pill">${esc(categoryName(reg.category))}</span>
            <span class="pill ${confirmed ? 'pill-ok' : ''}">${icon(confirmed ? 'check' : 'form')} ${esc(REG_STATUS[reg.status] || reg.status)}</span>
          </div>
        </section>
        ${!confirmed ? '<p class="muted small">BTC sẽ duyệt và chuyển hồ sơ sang “Đã xác nhận tham gia”. Trang này tự cập nhật.</p>' : ''}
        ${payBlock()}

        ${reg.players.map(passHtml).join('')}

        <section class="card stack">
          <h2>Poster vận động viên</h2>
          ${ready ? `
            <canvas class="poster-preview" width="1080" height="1350" aria-label="Poster VĐV"></canvas>
            <div class="grid-2">
              <button class="btn" data-act="download">${icon('download')} Tải poster</button>
              ${navigator.share ? `<button class="btn btn-ghost" data-act="share">${icon('share')} Chia sẻ (Zalo, Facebook)</button>` : ''}
            </div>
            <p class="muted small">Không tải được? <b>Nhấn giữ vào ảnh poster</b> rồi chọn Tải ảnh xuống / Lưu ảnh. Trên iPhone có thể bấm “Chia sẻ” rồi chọn “Lưu hình ảnh”.</p>`
            : `<p class="muted">Poster sẽ hiện ở đây khi ${reg.players.length > 1 ? 'cả hai VĐV' : 'VĐV'} có ảnh. Nếu ảnh lỗi, BTC vẫn giữ hồ sơ và sẽ hỗ trợ bạn.</p>`}
        </section>

        <section class="card stack">
          <h2>Check-in tại sân</h2>
          <p>${esc(settings.checkinNote)}</p>
          <p class="muted small">Email xác nhận: ${esc(MAIL_STATUS[mail] || mail)}${reg.mail?.recipients?.length ? ` tới ${esc(reg.mail.recipients.join(', '))}` : ''}. Không thấy thư, hãy kiểm tra mục Spam/Quảng cáo.</p>
        </section>
        <p class="center"><a href="#/">← Về trang chủ ${esc(settings.name)}</a></p>
      </div>`;
    posterKey = '';
    if (ready) drawPoster().catch((err) => console.error(err));
  }

  el.addEventListener('click', async (e) => {
    const copy = e.target.closest('[data-copy]')?.dataset.copy;
    if (copy !== undefined) {
      try { await navigator.clipboard.writeText(copy); toast('Đã sao chép.'); } catch { toast(copy); }
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    const canvas = el.querySelector('canvas.poster-preview');
    if (!canvas || !posterKey) { toast('Poster đang được tạo, đợi một chút.'); return; }
    // Trình duyệt trong app (Zalo, Facebook…) không tải file được: hướng dẫn nhấn giữ ảnh hoặc mở bằng Chrome/Safari.
    if (act === 'download' && inAppBrowser()) { showSaveHelp(); return; }
    let blob = null;
    try { blob = await posterBlob(canvas); } catch (err) { console.error(err); }
    if (!blob) { showSaveHelp(); return; }
    const name = posterFilename(settings, reg);
    if (act === 'download') {
      downloadBlob(blob, name);
      if (isAndroid() || isIOS()) toast('Đã tải poster. Không thấy ảnh thì nhấn giữ vào poster để lưu.');
    }
    if (act === 'share') {
      const file = new File([blob], name, { type: 'image/jpeg' });
      try {
        if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file], title: settings.name });
        else if (inAppBrowser()) showSaveHelp();
        else downloadBlob(blob, name);
      } catch (err) { if (err?.name !== 'AbortError') showSaveHelp(); }
    }
  });

  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.dataset.photo === undefined) return;
    const idx = Number(t.dataset.photo);
    const file = t.files?.[0];
    if (!file) return;
    try {
      const size = reg.players.length;
      const data = await pickPlayerPhoto(file, {
        settings, category: reg.category, size, idx, partner: size > 1 ? photoData[1 - idx] : '', title: `Ảnh ${reg.players[idx].name}`,
      });
      if (!data) return;
      busyIdx = idx;
      draw();
      await savePhoto(reg.id, idx, data);
      photoData[idx] = data;
      toast('Đã tải ảnh lên.');
    } catch (err) {
      console.error(err);
      toast(err.code === 'permission-denied' ? 'Ảnh đã có. Liên hệ BTC nếu muốn đổi ảnh.' : 'Chưa tải được ảnh. Thử lại.', 'error');
    } finally {
      busyIdx = -1;
      draw();
    }
  });

  const stopSettings = watchSettings((s) => { settings = s; draw(); });
  const stopReg = watchRegistration(id, (r, err) => {
    if (err) { loadError = 'Chưa tải được hồ sơ. Kiểm tra mạng rồi tải lại trang.'; draw(); return; }
    reg = r;
    if (reg) rememberReg(reg);
    draw();
    loadExtras();
  });
  return () => { stopSettings(); stopReg(); };
}
