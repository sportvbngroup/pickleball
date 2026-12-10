import { esc, icon, toast, safeImg } from '../dom.js';
import { isAdmin, session } from '../firebase.js';
import { watchSettings, saveSettings, getAsset, saveAsset, resetDemo, getMainSponsorLogo } from '../store.js';
import { randomId } from '../core/registration.js';
import { compressLogo, compressPosterBg } from '../core/image.js';
import { renderPoster } from '../core/poster.js';
import { prepareCustomFrame, frameAssetName, holeAssetName, DEFAULT_URL as defaultFrameUrl } from '../core/frame.js';
import { loadImageFromFile } from '../core/image.js';
import { categoryName, CATEGORY_IDS, CATEGORY_BASE, deadlinePassed } from '../core/settings.js';

export function render(el) {
  if (!isAdmin()) { el.innerHTML = '<div class="container"><div class="card">Chỉ quản trị viên xem được mục này.</div></div>'; return null; }
  let settings = null;
  let packages = null;
  let assets = { logo: '', posterBg: '', heroTitle: '' };
  const frames = {}; // khung BTC tải lên theo nội dung (rỗng = khung mặc định)
  let previewCat = 'DNN';
  let dirty = false;

  const text = (name, label, hint = '', type = 'text') => `
    <label class="field"><span class="field-label">${label}</span>
      ${type === 'textarea' ? `<textarea name="${name}">${esc(settings[name] || '')}</textarea>` : `<input name="${name}" type="${type}" value="${esc(settings[name] || '')}">`}
      ${hint ? `<span class="field-hint">${hint}</span>` : ''}</label>`;

  function pkgEditor() {
    return packages.map((p, i) => `
      <div class="pkg-edit" data-pkg="${i}">
        <div class="grid-2">
          <label class="field"><span class="field-label">Tên gói</span><input data-k="name" value="${esc(p.name)}"></label>
          <label class="field"><span class="field-label">Mức tài trợ (đồng)</span><input data-k="amount" type="number" inputmode="numeric" min="0" step="500000" value="${esc(p.amount)}"></label>
        </div>
        <label class="field"><span class="field-label">Số suất (0 = không giới hạn)</span><input data-k="slots" type="number" inputmode="numeric" min="0" step="1" value="${esc(p.slots ?? 0)}" style="max-width:160px">
          <span class="field-hint">Đủ suất thì gói hiện “Đã có nhà tài trợ” và không nhận đăng ký mới.</span></label>
        <label class="field"><span class="field-label">Quyền lợi (mỗi dòng một ý)</span><textarea data-k="benefits">${esc((p.benefits || []).join('\n'))}</textarea></label>
        <div class="row gap">
          <button type="button" class="btn btn-small btn-ghost" data-pkg-act="up" ${i === 0 ? 'disabled' : ''}>Lên</button>
          <button type="button" class="btn btn-small btn-ghost" data-pkg-act="down" ${i === packages.length - 1 ? 'disabled' : ''}>Xuống</button>
          <button type="button" class="btn btn-small btn-ghost" data-pkg-act="remove" style="color:var(--red)">Xoá gói</button>
        </div>
      </div>`).join('');
  }

  function draw() {
    if (!settings) return;
    const logo = safeImg(assets.logo);
    const bg = safeImg(assets.posterBg);
    const frameMode = settings.posterMode === 'frame';
    el.innerHTML = `
      <div class="container narrow">
        <h1>Cài đặt giải</h1>
        <form class="stack" data-settings>
          <section class="card stack">
            <h2>Thông tin giải</h2>
            ${text('name', 'Tên hiển thị của giải', 'Ví dụ VBN OPEN hoặc VBN CUP. Đổi ở đây là landing, poster và email đổi theo.')}
            ${text('organizer', 'Đơn vị tổ chức')}
            ${text('tagline', 'Khẩu hiệu ngắn')}
            ${text('dateText', 'Thời gian', 'Ví dụ: Thứ Bảy, 09/01/2027, 7:00. Để trống thì dùng Thứ Bảy, 09/01/2027.')}
            ${text('venue', 'Địa điểm', 'Để trống thì dùng sân Pickleball Thanh Đa – 1017 Bình Quới.')}
            ${text('venueMap', 'Link Google Maps của sân', 'Mở sân trên Google Maps → Chia sẻ → Sao chép liên kết, rồi dán vào đây.', 'url')}
            ${text('intro', 'Giới thiệu ngắn (dùng khi để trống phần Giới thiệu giải)', '', 'textarea')}
            ${text('aboutText', 'Giới thiệu giải (hiện trên trang chủ)', 'Đoạn đầu là lời mở. Mỗi mục sau: dòng 1 viết HOA làm tiêu đề, xuống dòng viết nội dung; các mục cách nhau 1 dòng trống. Để trống thì chỉ hiện câu giới thiệu ngắn.', 'textarea')}
            ${text('hotline', 'Hotline BTC', '', 'tel')}
            ${text('contactEmail', 'Email liên hệ của giải', 'Hiện ở landing, chân email và làm địa chỉ trả lời thư.', 'email')}
            <div class="grid-2">
              ${text('facebookUrl', 'Link Fanpage', 'Hiện ở chân trang chủ và chân email.', 'url')}
              ${text('zaloUrl', 'Link nhóm Zalo', 'Ví dụ https://zalo.me/g/…', 'url')}
            </div>
            ${text('rulesText', 'Thể lệ và lưu ý (hiện trên trang chủ)', 'Mỗi dòng một ý: giờ tập trung, trang phục, bóng thi đấu, thể thức… Để trống thì ẩn mục này.', 'textarea')}
          </section>
          <section class="card stack">
            <h2>Đăng ký</h2>
            <label class="check"><input type="checkbox" name="registrationOpen" ${settings.registrationOpen ? 'checked' : ''}><span>Mở cổng đăng ký</span></label>
            <label class="field"><span class="field-label">Hạn đăng ký (giờ Việt Nam)</span>
              <input name="registrationDeadline" type="datetime-local" value="${esc(settings.registrationDeadline || '')}" style="max-width:260px">
              <span class="field-hint">Quá giờ này trang tự đóng đăng ký, không cần ai bấm. Để trống = không có hạn.${deadlinePassed(settings) ? ' <b style="color:var(--red)">Đã quá hạn: cổng đăng ký đang đóng.</b>' : ''}</span></label>
            <div class="field"><span class="field-label">Hạng mục thi đấu</span>
              ${CATEGORY_IDS.map((id) => {
                const c = settings.categoryConfig[id];
                return `<div class="pkg-edit" data-cat="${id}">
                  <label class="check"><input type="checkbox" data-ck="enabled" ${c.enabled ? 'checked' : ''}><span><b>${esc(CATEGORY_BASE[id].name)}</b>: nhận đăng ký</span></label>
                  <label class="field"><span class="field-label">Mô tả ngắn</span><input data-ck="desc" value="${esc(c.desc)}"></label>
                  <label class="field"><span class="field-label">Số ${id === 'NB' && settings.newbieMode !== 'pair' ? 'VĐV' : 'đôi'} tối đa (0 = không giới hạn)</span><input data-ck="maxTeams" type="number" inputmode="numeric" min="0" step="1" value="${esc(c.maxTeams)}" style="max-width:160px"></label>
                </div>`;
              }).join('')}
              <span class="field-hint">Tắt hạng mục thì hạng mục đó ẩn khỏi trang chủ và form. Đủ số lượng thì hạng mục hiện “Đã đủ số lượng” và không nhận thêm.</span></div>
            <label class="field"><span class="field-label">Newbie đăng ký theo</span>
              <select name="newbieMode"><option value="single" ${settings.newbieMode === 'single' ? 'selected' : ''}>Cá nhân (mỗi hồ sơ 1 VĐV)</option>
              <option value="pair" ${settings.newbieMode === 'pair' ? 'selected' : ''}>Đôi (mỗi hồ sơ 2 VĐV)</option></select>
              <span class="field-hint">Chốt trước khi mở đăng ký. Đổi giữa chừng chỉ áp dụng cho hồ sơ mới.</span></label>
            ${text('checkinNote', 'Hướng dẫn check-in (hiện ở hồ sơ và email)', '', 'textarea')}
          </section>
          <section class="card stack">
            <h2>Lệ phí và tài khoản nhận tiền</h2>
            <div class="grid-2">
              ${text('feePerPlayer', 'Lệ phí mỗi VĐV (đồng)', '0 = miễn phí, ẩn phần chuyển khoản.', 'number')}
              ${text('feeNote', 'Ghi chú lệ phí', 'Ví dụ: bao gồm gala')}
            </div>
            <div class="grid-2">
              ${text('bankCode', 'Mã ngân hàng (cho mã QR)', 'Ví dụ: ACB, Vietcombank, MBBank, Techcombank.')}
              ${text('bankName', 'Tên ngân hàng hiển thị')}
            </div>
            <div class="grid-2">
              ${text('bankAccount', 'Số tài khoản')}
              ${text('bankHolder', 'Chủ tài khoản')}
            </div>
            ${text('transferPrefix', 'Tiền tố nội dung chuyển khoản', 'Nội dung = tiền tố + mã VĐV, ví dụ VBN DNN0001 DNN0002.')}
            <label class="check"><input type="checkbox" name="autoConfirmPaid" ${settings.autoConfirmPaid ? 'checked' : ''}><span>Đóng đủ lệ phí (SePay báo về) thì tự chuyển hồ sơ sang <b>Đã xác nhận tham gia</b></span></label>
          </section>
          <section class="card stack">
            <h2>Email tự động</h2>
            ${text('mailEndpoint', 'Địa chỉ Apps Script gửi thư (Web app URL)', 'Dán URL kết thúc bằng /exec sau khi Deploy Apps Script. Xem docs/huong-dan-vbn-open.md.', 'url')}
            ${text('notifyEmail', 'Email BTC nhận thông báo hồ sơ tài trợ mới', '', 'email')}
            ${text('siteUrl', 'Địa chỉ trang dùng trong email', 'Ví dụ https://pickleball.vbngroup.net/ . Đổi tên miền thì sửa ở đây để link trong email trỏ đúng. Để trống = địa chỉ mặc định.', 'url')}
            ${text('mailNote', 'Lời nhắn thêm trong email xác nhận đăng ký', 'Ví dụ: giờ tập trung, link nhóm Zalo, lưu ý mang giày. Để trống thì không thêm.', 'textarea')}
          </section>
          <section class="card stack">
            <h2>Logo và poster</h2>
            <div class="field"><span class="field-label">Logo VBN GROUP</span>
              <div class="photo-pick"><div class="photo-thumb" style="width:120px;height:80px;background:#fff">${logo ? `<img src="${logo}" alt="" style="object-fit:contain">` : icon('image')}</div>
                <div class="row gap"><label class="btn btn-small btn-ghost">Tải logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-asset="logo" hidden></label>
                ${logo ? '<button type="button" class="btn btn-small btn-ghost" data-remove="logo">Gỡ</button>' : ''}</div></div>
              <span class="field-hint">PNG nền trong suốt. Dùng ở thanh trên, landing và poster.</span></div>
            <div class="field"><span class="field-label">Ảnh tên giải ở đầu trang chủ</span>
              <div class="photo-pick"><div class="photo-thumb" style="width:180px;height:64px;background:#fff">${safeImg(assets.heroTitle) ? `<img src="${safeImg(assets.heroTitle)}" alt="" style="object-fit:contain">` : '<img src="assets/hero-title.png?v=20261209b" alt="" style="object-fit:contain">'}</div>
                <div class="row gap"><label class="btn btn-small btn-ghost">Thay ảnh<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-asset="heroTitle" hidden></label>
                ${safeImg(assets.heroTitle) ? '<button type="button" class="btn btn-small btn-ghost" data-remove="heroTitle">Dùng ảnh mặc định</button>' : ''}</div></div>
              <span class="field-hint">Chữ “VBN OPEN PICKLEBALL”, nằm trong ô trắng trên nền đỏ. PNG nền trong suốt, ngang khoảng 1200 px.</span></div>
            <div class="field"><span class="field-label">Kiểu poster VĐV</span>
              <label class="check"><input type="radio" name="posterMode" value="frame" ${frameMode ? 'checked' : ''}> <span><b>Khung BTC thiết kế</b>: nền poster của BTC, ảnh VĐV đặt thành thẻ ảnh (đôi: mỗi người một bên)</span></label>
              <label class="check"><input type="radio" name="posterMode" value="classic" ${frameMode ? '' : 'checked'}> <span><b>Poster web tự dựng</b> (mẫu đỏ – navy cũ)</span></label></div>
            <div class="stack" ${frameMode ? '' : 'hidden'}>
              <label class="check"><input type="checkbox" name="posterCutout" ${settings.posterCutout ? 'checked' : ''}><span><b>Tự tách nền ảnh VĐV</b> (tải bộ tách nền ~55 MB lần đầu trên máy VĐV). Tắt thì ảnh giữ nguyên nền; VĐV gửi ảnh PNG đã tách nền sẵn thì vẫn dùng được.</span></label>
              <div class="frame-grid">${CATEGORY_IDS.map((c) => `
                <div class="frame-item">
                  <img src="${safeImg(frames[c]) || defaultFrameUrl(c)}" alt="Khung ${esc(categoryName(c))}">
                  <div class="small"><b>${esc(categoryName(c))}</b><br><span class="muted">${frames[c] ? 'BTC tải lên' : 'Mặc định'}</span></div>
                  <label class="btn btn-small btn-ghost">Thay<input type="file" accept="image/png,image/jpeg,image/webp" data-frame="${c}" hidden></label>
                  ${frames[c] ? `<button type="button" class="btn btn-small btn-ghost" data-frame-reset="${c}">Mặc định</button>` : ''}
                </div>`).join('')}</div>
              <span class="field-hint">Khung 1080×1350 (hoặc cùng tỷ lệ 4:5). Ô ảnh VĐV là phần trong suốt của file PNG, hoặc ô trắng liền khối ở giữa khung. Khung không có ô thì ảnh VĐV thành thẻ ảnh ở khoảng trống giữa tiêu đề và dải chữ. Tên và mã VĐV in ở khoảng trống dưới dải “VẬN ĐỘNG VIÊN CHÍNH THỨC”.</span>
            </div>
            <div class="stack" ${frameMode ? 'hidden' : ''}>
            ${text('posterTagline', 'Dòng chữ trên poster', 'Ví dụ: VẬN ĐỘNG VIÊN CHÍNH THỨC')}
            <div class="field"><span class="field-label">Nền poster đã duyệt (tuỳ chọn)</span>
              <div class="row gap"><label class="btn btn-small btn-ghost">Tải nền 1080×1350<input type="file" accept="image/*" data-asset="posterBg" hidden></label>
              ${bg ? '<button type="button" class="btn btn-small btn-ghost" data-remove="posterBg">Dùng mẫu mặc định</button>' : ''}</div>
              <span class="field-hint">Khi BTC chốt mẫu, xuất file nền 1080×1350 có sẵn logo, tên giải và chừa ô ảnh: ô 1 VĐV ở giữa (x 260–820, y 392–1092); ô đôi hai bên (x 70–520 và 560–1010, y 420–982). Tên VĐV in phía dưới ô ảnh.</span></div>
            </div>
            ${frameMode ? `<div class="seg" role="group" aria-label="Xem trước">${CATEGORY_IDS.map((c) => `<button type="button" data-preview-cat="${c}" aria-pressed="${previewCat === c}">${esc(categoryName(c))}</button>`).join('')}</div>` : ''}
            <canvas class="poster-preview" width="1080" height="1350" data-preview></canvas>
            <p class="muted small center">Xem trước poster với dữ liệu mẫu.</p>
          </section>
          <section class="card stack">
            <h2>Gói tài trợ</h2>
            ${text('sponsorIntro', 'Lời giới thiệu trang tài trợ', '', 'textarea')}
            <div class="stack" data-pkgs>${pkgEditor()}</div>
            <button type="button" class="btn btn-ghost btn-small" data-pkg-act="add">+ Thêm gói</button>
            <p class="muted small">Lựa chọn “Tài trợ hiện vật hoặc hình thức khác” luôn có trên form.</p>
          </section>
          <div class="sticky-submit"><button class="btn btn-lg btn-block" type="submit">Lưu cài đặt</button></div>
          ${session.demo ? '<button type="button" class="btn btn-ghost btn-block" data-reset-demo style="color:var(--red)">Xoá toàn bộ dữ liệu demo</button>' : ''}
        </form>
      </div>`;
    drawPreview();
  }

  async function drawPreview() {
    const canvas = el.querySelector('[data-preview]');
    if (!canvas) return;
    const merged = { ...settings, ...readSimple() };
    const cat = merged.posterMode === 'frame' ? previewCat : 'DNN';
    const pair = cat !== 'NB' || merged.newbieMode === 'pair';
    const names = [['Nguyễn Văn An', 'Trần Thị Bình'], ['Lê Hoàng Nam', 'Phạm Minh Tuấn'], ['Võ Thanh Hà', 'Đỗ Quốc Huy']][CATEGORY_IDS.indexOf(cat)];
    const players = (pair ? names : names.slice(0, 1)).map((name, i) => ({ name, code: `${cat}-000${i + 1}` }));
    const sample = { category: cat, players, playerCodes: players.map((p) => p.code) };
    const sponsorLogo = await getMainSponsorLogo().catch(() => '');
    await renderPoster(canvas, { settings: merged, reg: sample, photos: [], logo: assets.logo, background: assets.posterBg, sponsorLogo, getAsset });
  }

  function readPackages() {
    const box = el.querySelector('[data-pkgs]');
    if (!box) return;
    packages = [...box.querySelectorAll('[data-pkg]')].map((row, i) => ({
      id: packages[i]?.id || randomId(8),
      name: row.querySelector('[data-k=name]').value.trim(),
      amount: Number(row.querySelector('[data-k=amount]').value) || 0,
      slots: Math.max(0, Math.floor(Number(row.querySelector('[data-k=slots]').value) || 0)),
      benefits: row.querySelector('[data-k=benefits]').value.split('\n').map((s) => s.trim()).filter(Boolean),
    }));
  }

  function readSimple() {
    const f = el.querySelector('[data-settings]');
    if (!f) return {};
    const out = {};
    ['name', 'organizer', 'tagline', 'dateText', 'venue', 'venueMap', 'feeNote', 'bankCode', 'bankName', 'bankAccount', 'bankHolder', 'transferPrefix', 'intro', 'hotline', 'contactEmail', 'checkinNote', 'mailEndpoint', 'notifyEmail', 'posterTagline', 'sponsorIntro',
      'facebookUrl', 'zaloUrl', 'rulesText', 'aboutText', 'registrationDeadline', 'siteUrl', 'mailNote']
      .forEach((k) => { out[k] = f.elements[k].value.trim(); });
    out.autoConfirmPaid = Boolean(f.elements.autoConfirmPaid?.checked);
    out.categoryConfig = Object.fromEntries([...f.querySelectorAll('[data-cat]')].map((row) => [row.dataset.cat, {
      enabled: row.querySelector('[data-ck=enabled]').checked,
      desc: row.querySelector('[data-ck=desc]').value.trim(),
      maxTeams: Math.max(0, Math.floor(Number(row.querySelector('[data-ck=maxTeams]').value) || 0)),
    }]));
    out.feePerPlayer = Math.max(0, Math.round(Number(f.elements.feePerPlayer.value) || 0));
    out.registrationOpen = f.elements.registrationOpen.checked;
    out.newbieMode = f.elements.newbieMode.value;
    out.posterStyle = f.elements.posterMode.value === 'frame' ? 'frame' : 'classic';
    out.posterMode = out.posterStyle;
    out.posterCutout = Boolean(f.elements.posterCutout?.checked);
    return out;
  }

  el.addEventListener('input', () => { dirty = true; });
  el.addEventListener('change', async (e) => {
    if (['name', 'posterTagline', 'dateText', 'venue', 'organizer'].includes(e.target.name)) drawPreview();
    if (e.target.name === 'posterMode' || e.target.name === 'newbieMode') {
      settings = { ...settings, ...readSimple() };
      readPackages();
      draw();
      return;
    }
    const fcat = e.target.dataset.frame;
    if (fcat && e.target.files?.[0]) {
      try {
        const img = await loadImageFromFile(e.target.files[0]);
        const { frame, hole, open } = await prepareCustomFrame(img);
        await saveAsset(holeAssetName(fcat), hole);
        await saveAsset(frameAssetName(fcat), frame);
        await saveSettings({ posterFramesAt: Date.now() });
        frames[fcat] = frame;
        previewCat = fcat;
        toast(`Đã lưu khung ${categoryName(fcat)}${open ? ' (khung không có ô: ảnh VĐV đặt thành thẻ ảnh)' : ''}.`);
        settings = { ...settings, ...readSimple() };
        readPackages();
        draw();
      } catch (err) {
        toast(err.message, 'error');
      }
      return;
    }
    const asset = e.target.dataset.asset;
    if (!asset || !e.target.files?.[0]) return;
    try {
      const file = e.target.files[0];
      const data = asset === 'logo' ? (await compressLogo(file, 600)).data
        : asset === 'heroTitle' ? (await compressLogo(file, 1200)).data
          : await compressPosterBg(file);
      await saveAsset(asset, data);
      assets[asset] = data;
      if (asset === 'logo') window.dispatchEvent(new Event('vbn-logo-changed'));
      toast('Đã lưu ảnh.');
      settings = { ...settings, ...readSimple() };
      readPackages();
      draw();
    } catch (err) {
      toast(err.message, 'error');
    }
  });
  el.addEventListener('click', async (e) => {
    const pc = e.target.closest('[data-preview-cat]')?.dataset.previewCat;
    if (pc) {
      previewCat = pc;
      el.querySelectorAll('[data-preview-cat]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.previewCat === pc)));
      drawPreview();
      return;
    }
    const fr = e.target.closest('[data-frame-reset]')?.dataset.frameReset;
    if (fr) {
      await saveAsset(frameAssetName(fr), '');
      await saveAsset(holeAssetName(fr), '');
      await saveSettings({ posterFramesAt: Date.now() });
      frames[fr] = '';
      settings = { ...settings, ...readSimple() };
      readPackages();
      draw();
      return;
    }
    const rem = e.target.closest('[data-remove]')?.dataset.remove;
    if (rem) {
      await saveAsset(rem, '');
      assets[rem] = '';
      if (rem === 'logo') window.dispatchEvent(new Event('vbn-logo-changed'));
      settings = { ...settings, ...readSimple() };
      readPackages();
      draw();
      return;
    }
    if (e.target.closest('[data-reset-demo]')) {
      if (window.confirm('Xoá toàn bộ hồ sơ, check-in, tài trợ và cài đặt demo trên trình duyệt này?')) { resetDemo(); toast('Đã xoá dữ liệu demo.'); location.hash = '#/quan-tri'; }
      return;
    }
    const act = e.target.closest('[data-pkg-act]')?.dataset.pkgAct;
    if (!act) return;
    readPackages();
    settings = { ...settings, ...readSimple() };
    const i = Number(e.target.closest('[data-pkg]')?.dataset.pkg);
    if (act === 'add') packages.push({ id: randomId(8), name: 'Gói mới', amount: 0, slots: 0, benefits: [] });
    if (act === 'remove') packages.splice(i, 1);
    if (act === 'up' && i > 0) [packages[i - 1], packages[i]] = [packages[i], packages[i - 1]];
    if (act === 'down' && i < packages.length - 1) [packages[i + 1], packages[i]] = [packages[i], packages[i + 1]];
    dirty = true;
    draw();
  });
  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    readPackages();
    const patch = { ...readSimple(), sponsorPackages: packages.filter((p) => p.name) };
    if (!patch.name) { toast('Tên giải không được trống.', 'error'); return; }
    if (!Object.values(patch.categoryConfig).some((c) => c.enabled)) { toast('Cần bật ít nhất một hạng mục.', 'error'); return; }
    for (const [k, label] of [['facebookUrl', 'Link Fanpage'], ['zaloUrl', 'Link nhóm Zalo'], ['siteUrl', 'Địa chỉ trang']]) {
      if (patch[k] && !/^https:\/\/[^\s"'<>]+$/i.test(patch[k])) { toast(`${label} phải bắt đầu bằng https://`, 'error'); return; }
    }
    if (patch.siteUrl && !patch.siteUrl.endsWith('/')) patch.siteUrl += '/';
    if (patch.mailEndpoint && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(patch.mailEndpoint)) {
      toast('URL Apps Script phải có dạng https://script.google.com/macros/s/…/exec', 'error');
      return;
    }
    try {
      await saveSettings(patch);
      dirty = false;
      toast('Đã lưu cài đặt.');
    } catch (err) {
      console.error(err);
      toast(`Chưa lưu được: ${err.message}`, 'error');
    }
  });

  Promise.all([getAsset('logo'), getAsset('posterBg'), getAsset('heroTitle'), ...CATEGORY_IDS.map((c) => getAsset(frameAssetName(c)))]).then(([logo, posterBg, heroTitle, ...fr]) => {
    assets = { logo, posterBg, heroTitle };
    CATEGORY_IDS.forEach((c, i) => { frames[c] = fr[i] || ''; });
    draw();
  });
  return watchSettings((s) => {
    if (dirty && settings) return; // đang sửa dở thì không ghi đè
    settings = s;
    packages = s.sponsorPackages.map((p) => ({ ...p, benefits: [...(p.benefits || [])] }));
    draw();
  });
}
