import { esc, icon, toast, safeImg } from '../dom.js';
import { isAdmin, session } from '../firebase.js';
import { watchSettings, saveSettings, getAsset, saveAsset, resetDemo, getMainSponsorLogo } from '../store.js';
import { randomId } from '../core/registration.js';
import { compressLogo, compressPosterBg } from '../core/image.js';
import { renderPoster } from '../core/poster.js';

export function render(el) {
  if (!isAdmin()) { el.innerHTML = '<div class="container"><div class="card">Chỉ quản trị viên xem được mục này.</div></div>'; return null; }
  let settings = null;
  let packages = null;
  let assets = { logo: '', posterBg: '' };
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
    el.innerHTML = `
      <div class="container narrow">
        <h1>Cài đặt giải</h1>
        <form class="stack" data-settings>
          <section class="card stack">
            <h2>Thông tin giải</h2>
            ${text('name', 'Tên hiển thị của giải', 'Ví dụ VBN OPEN hoặc VBN CUP. Đổi ở đây là landing, poster và email đổi theo.')}
            ${text('organizer', 'Đơn vị tổ chức')}
            ${text('tagline', 'Khẩu hiệu ngắn')}
            ${text('dateText', 'Thời gian', 'Ví dụ: Chủ nhật 18/01/2027, 7:00')}
            ${text('venue', 'Địa điểm')}
            ${text('intro', 'Giới thiệu ngắn trên landing', '', 'textarea')}
            ${text('hotline', 'Hotline BTC', '', 'tel')}
            ${text('contactEmail', 'Email liên hệ của giải', 'Hiện ở landing, chân email và làm địa chỉ trả lời thư.', 'email')}
          </section>
          <section class="card stack">
            <h2>Đăng ký</h2>
            <label class="check"><input type="checkbox" name="registrationOpen" ${settings.registrationOpen ? 'checked' : ''}><span>Mở cổng đăng ký</span></label>
            <label class="field"><span class="field-label">Newbie đăng ký theo</span>
              <select name="newbieMode"><option value="single" ${settings.newbieMode === 'single' ? 'selected' : ''}>Cá nhân (mỗi hồ sơ 1 VĐV)</option>
              <option value="pair" ${settings.newbieMode === 'pair' ? 'selected' : ''}>Đôi (mỗi hồ sơ 2 VĐV)</option></select>
              <span class="field-hint">Chốt trước khi mở đăng ký. Đổi giữa chừng chỉ áp dụng cho hồ sơ mới.</span></label>
            ${text('checkinNote', 'Hướng dẫn check-in (hiện ở hồ sơ và email)', '', 'textarea')}
          </section>
          <section class="card stack">
            <h2>Email tự động</h2>
            ${text('mailEndpoint', 'Địa chỉ Apps Script gửi thư (Web app URL)', 'Dán URL kết thúc bằng /exec sau khi Deploy Apps Script. Xem docs/huong-dan-vbn-open.md.', 'url')}
            ${text('notifyEmail', 'Email BTC nhận thông báo hồ sơ tài trợ mới', '', 'email')}
          </section>
          <section class="card stack">
            <h2>Logo và poster</h2>
            <div class="field"><span class="field-label">Logo VBN GROUP</span>
              <div class="photo-pick"><div class="photo-thumb" style="width:120px;height:80px;background:#fff">${logo ? `<img src="${logo}" alt="" style="object-fit:contain">` : icon('image')}</div>
                <div class="row gap"><label class="btn btn-small btn-ghost">Tải logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-asset="logo" hidden></label>
                ${logo ? '<button type="button" class="btn btn-small btn-ghost" data-remove="logo">Gỡ</button>' : ''}</div></div>
              <span class="field-hint">PNG nền trong suốt. Dùng ở thanh trên, landing và poster.</span></div>
            ${text('posterTagline', 'Dòng chữ trên poster', 'Ví dụ: VẬN ĐỘNG VIÊN CHÍNH THỨC')}
            <div class="field"><span class="field-label">Nền poster đã duyệt (tuỳ chọn)</span>
              <div class="row gap"><label class="btn btn-small btn-ghost">Tải nền 1080×1350<input type="file" accept="image/*" data-asset="posterBg" hidden></label>
              ${bg ? '<button type="button" class="btn btn-small btn-ghost" data-remove="posterBg">Dùng mẫu mặc định</button>' : ''}</div>
              <span class="field-hint">Khi BTC chốt mẫu, xuất file nền 1080×1350 có sẵn logo, tên giải và chừa ô ảnh: ô 1 VĐV ở giữa (x 260–820, y 392–1092); ô đôi hai bên (x 70–520 và 560–1010, y 420–982). Tên VĐV in phía dưới ô ảnh.</span></div>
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
    const sample = {
      category: 'DNN',
      players: [{ name: 'Nguyễn Văn An', code: 'DNN-0001' }, { name: 'Trần Thị Bình', code: 'DNN-0002' }],
      playerCodes: ['DNN-0001', 'DNN-0002'],
    };
    const sponsorLogo = await getMainSponsorLogo().catch(() => '');
    await renderPoster(canvas, { settings: { ...settings, ...readSimple() }, reg: sample, photos: [], logo: assets.logo, background: assets.posterBg, sponsorLogo });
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
    ['name', 'organizer', 'tagline', 'dateText', 'venue', 'intro', 'hotline', 'contactEmail', 'checkinNote', 'mailEndpoint', 'notifyEmail', 'posterTagline', 'sponsorIntro']
      .forEach((k) => { out[k] = f.elements[k].value.trim(); });
    out.registrationOpen = f.elements.registrationOpen.checked;
    out.newbieMode = f.elements.newbieMode.value;
    return out;
  }

  el.addEventListener('input', () => { dirty = true; });
  el.addEventListener('change', async (e) => {
    if (['name', 'posterTagline', 'dateText', 'venue', 'organizer'].includes(e.target.name)) drawPreview();
    const asset = e.target.dataset.asset;
    if (!asset || !e.target.files?.[0]) return;
    try {
      const file = e.target.files[0];
      const data = asset === 'logo' ? (await compressLogo(file, 600)).data : await compressPosterBg(file);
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

  Promise.all([getAsset('logo'), getAsset('posterBg')]).then(([logo, posterBg]) => { assets = { logo, posterBg }; draw(); });
  return watchSettings((s) => {
    if (dirty && settings) return; // đang sửa dở thì không ghi đè
    settings = s;
    packages = s.sponsorPackages.map((p) => ({ ...p, benefits: [...(p.benefits || [])] }));
    draw();
  });
}
