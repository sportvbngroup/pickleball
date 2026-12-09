import { esc, icon, toast, safeImg, fmtMoney } from '../dom.js';
import { watchSettings, submitRegistration, getRegistration, savePhoto, requestMail, StoreError, getCategoryCounts } from '../store.js';
import { categories, category as catInfo, CATEGORY_IDS, registrationIsOpen, deadlineText, categoryFull } from '../core/settings.js';
import { validatePlayers, randomId } from '../core/registration.js';
import { pickPlayerPhoto } from './photo-pick.js';
import { rememberReg } from './my-profiles.js';

const DRAFT_KEY = 'vbn-reg-draft';

function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (d && d.id) return d;
  } catch { /* bỏ qua */ }
  return { id: randomId(), category: 'DN', players: [{}, {}], consent: false };
}
function saveDraft(d) {
  try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* bỏ qua */ }
}
export function clearDraft() {
  try { localStorage.removeItem(DRAFT_KEY); } catch { /* bỏ qua */ }
}

// Ảnh giữ trong bộ nhớ (không lưu vào máy vì dung lượng lớn).
const photos = [];

export function render(el, { params }) {
  let settings = null;
  const draft = loadDraft();
  if (params.id && CATEGORY_IDS.includes(params.id.toUpperCase())) draft.category = params.id.toUpperCase();
  let errors = [];
  let formError = null;
  let busy = false;
  let checked = false;
  let counts = {};
  getCategoryCounts().then((c) => { counts = c; if (!el.querySelector('form') || !busy) draw(); }).catch(() => {});

  // Tải lại trang sau khi đã gửi thành công: mở luôn hồ sơ đã tạo.
  getRegistration(draft.id).then((reg) => {
    checked = true;
    if (reg) {
      rememberReg(reg);
      clearDraft();
      location.replace(`#/ho-so/${reg.id}`);
    } else draw();
  }).catch(() => { checked = true; draw(); });

  function readForm() {
    const f = el.querySelector('form');
    if (!f) return;
    const cat = f.querySelector('input[name=category]:checked')?.value;
    if (cat) draft.category = cat;
    f.querySelectorAll('.player-card').forEach((card) => {
      const i = Number(card.dataset.idx);
      draft.players[i] = {
        name: card.querySelector('[name=name]').value,
        phone: card.querySelector('[name=phone]').value,
        email: card.querySelector('[name=email]').value,
      };
    });
    draft.consent = f.querySelector('[name=consent]')?.checked || false;
    saveDraft(draft);
  }

  const errFor = (idx, field) => errors.find((e) => e.idx === idx && e.field === field);

  function playerCard(i, size) {
    const p = draft.players[i] || {};
    const label = size === 1 ? 'Thông tin VĐV' : i === 0 ? 'VĐV 1 (người đăng ký)' : 'VĐV 2 (đồng đội)';
    const field = (name, lbl, type, extra = '', hint = '') => {
      const e = errFor(i, name);
      return `<label class="field"><span class="field-label">${lbl}</span>
        <input name="${name}" type="${type}" value="${esc(p[name] || '')}" ${extra} ${e ? 'aria-invalid="true"' : ''}>
        ${hint ? `<span class="field-hint">${hint}</span>` : ''}
        ${e ? `<span class="field-error">${esc(e.msg)}</span>` : ''}</label>`;
    };
    const photoErr = errFor(i, 'photo');
    const ph = safeImg(photos[i]);
    return `
      <section class="player-card stack" data-idx="${i}">
        <h3><span class="num">${i + 1}</span>${label}</h3>
        ${field('name', 'Họ tên hiển thị trên poster', 'text', 'autocomplete="name" maxlength="40" required', 'Viết đúng dấu, tối đa 40 ký tự.')}
        ${field('phone', 'Số điện thoại', 'tel', 'inputmode="tel" autocomplete="tel" required')}
        ${field('email', 'Email', 'email', 'inputmode="email" autocomplete="email" autocapitalize="none" required', i === 1 ? 'Có thể dùng chung email với VĐV 1, khi đó cả hai mã gửi trong một thư.' : 'BTC gửi mã VĐV và đường dẫn hồ sơ vào email này.')}
        <div class="field">
          <span class="field-label">Ảnh cá nhân (dùng cho poster)</span>
          <div class="photo-pick">
            <div class="photo-thumb">${ph ? `<img src="${ph}" alt="Ảnh VĐV ${i + 1}">` : icon('camera')}</div>
            <div class="stack" style="flex:1">
              <label class="btn btn-ghost btn-small" style="width:fit-content">
                ${icon('image')} ${ph ? 'Đổi ảnh' : 'Chọn ảnh'}
                <input type="file" accept="image/*" data-photo="${i}" hidden>
              </label>
              <span class="field-hint">Ảnh rõ mặt, nửa người là đẹp nhất. Sau khi chọn bạn được căn khung.</span>
            </div>
          </div>
          ${photoErr ? `<span class="field-error">${esc(photoErr.msg)}</span>` : ''}
        </div>
      </section>`;
  }

  function draw() {
    if (!settings || !checked) { el.innerHTML = '<div class="container narrow"><p class="muted">Đang tải…</p></div>'; return; }
    const open = categories(settings);
    if (!open.some((c) => c.id === draft.category) && open.length) draft.category = (open.find((c) => !categoryFull(c, counts[c.id])) || open[0]).id;
    const cat = catInfo(draft.category, settings) || catInfo('DN', settings);
    if (!registrationIsOpen(settings) || !open.length) {
      el.innerHTML = `<div class="container narrow"><div class="card stack"><h1>Đã đóng đăng ký</h1>
        <p class="muted">Cổng đăng ký ${esc(settings.name)} hiện đã đóng. Liên hệ BTC nếu cần hỗ trợ${settings.hotline ? `: ${esc(settings.hotline)}` : ''}.</p>
        <a class="btn btn-ghost" href="#/">Về trang chủ</a></div></div>`;
      return;
    }
    el.innerHTML = `
      <div class="container narrow">
        <h1>Đăng ký thi đấu</h1>
        <p class="muted">${esc(settings.name)} · Điền đủ thông tin, hệ thống cấp mã VĐV ngay sau khi gửi.${deadlineText(settings) ? ` Hạn đăng ký: <b>${esc(deadlineText(settings))}</b>.` : ''}</p>
        <form class="stack" novalidate>
          <fieldset class="field" style="border:0;padding:0;margin:0">
            <legend class="field-label" style="margin-bottom:6px">Hạng mục</legend>
            <div class="cat-picker">
              ${open.map((c) => {
                const full = categoryFull(c, counts[c.id]);
                return `<label class="cat-opt"><input type="radio" name="category" value="${c.id}" ${c.id === cat.id ? 'checked' : ''}>
                  <span>${esc(c.name)}<small>${full ? 'Đã đủ' : c.size === 2 ? 'Theo đôi' : 'Cá nhân'}</small></span></label>`;
              }).join('')}
            </div>
          </fieldset>
          ${categoryFull(cat, counts[cat.id]) ? `<div class="note">Hạng mục ${esc(cat.name)} đã đủ ${cat.maxTeams} ${cat.size === 2 ? 'đôi' : 'VĐV'}. Chọn hạng mục khác hoặc liên hệ BTC${settings.hotline ? ` ${esc(settings.hotline)}` : ''}.</div>` : ''}
          ${Array.from({ length: cat.size }, (_, i) => playerCard(i, cat.size)).join('')}
          ${Number(settings.feePerPlayer) > 0 ? `<div class="info small">Lệ phí <b>${esc(fmtMoney(settings.feePerPlayer))}/VĐV</b>${settings.feeNote ? ` (${esc(settings.feeNote)})` : ''}${cat.size === 2 ? `, cả đôi <b>${esc(fmtMoney(settings.feePerPlayer * 2))}</b>` : ''}. Gửi đăng ký xong, trang hồ sơ hiện mã QR chuyển khoản ${esc(settings.bankCode)} kèm sẵn số tiền và nội dung.</div>` : ''}
          <label class="check"><input type="checkbox" name="consent" ${draft.consent ? 'checked' : ''}>
            <span>Tôi xác nhận thông tin trên là đúng và đồng ý để BTC dùng ảnh, tên ${cat.size === 2 ? 'của cả hai VĐV ' : ''}trên poster và kênh truyền thông của giải.</span></label>
          ${errFor(-1, 'consent') ? '<span class="field-error">Vui lòng tích ô xác nhận.</span>' : ''}
          ${formError ? `<div class="note">${esc(formError.message)}${formError.details?.length ? `<ul>${formError.details.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
            ${formError.code === 'duplicate' ? `<div class="small" style="margin-top:6px;font-weight:500">Kiểm tra lại số điện thoại/email. Nếu bạn đã đăng ký trước đó, mở email xác nhận để xem hồ sơ; cần hỗ trợ, liên hệ BTC${settings.hotline ? ` ${esc(settings.hotline)}` : ''}.</div>` : ''}</div>` : ''}
          <div class="sticky-submit">
            <button class="btn btn-lg btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Đang gửi…' : `${icon('check')} Gửi đăng ký ${esc(cat.name)}`}</button>
          </div>
        </form>
      </div>`;
  }

  el.addEventListener('input', (e) => {
    if (e.target.matches('input[type=file]')) return;
    readForm();
  });

  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'consent') {
      readForm();
      if (errors.some((x) => x.field === 'consent')) { errors = errors.filter((x) => x.field !== 'consent'); draw(); }
      return;
    }
    if (t.name === 'category') {
      readForm();
      errors = [];
      formError = null;
      draw();
      return;
    }
    if (t.dataset.photo !== undefined) {
      const idx = Number(t.dataset.photo);
      const file = t.files?.[0];
      if (!file) return;
      readForm();
      try {
        const size = catInfo(draft.category, settings).size;
        const data = await pickPlayerPhoto(file, {
          settings, category: draft.category, size, idx, partner: size > 1 ? photos[1 - idx] : '', title: `Ảnh VĐV ${idx + 1}`,
        });
        if (data) {
          photos[idx] = data;
          errors = errors.filter((x) => !(x.idx === idx && x.field === 'photo'));
        }
      } catch (err) {
        toast(err.message, 'error');
      }
      draw();
    }
  });

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    readForm();
    const cat = catInfo(draft.category, settings);
    const players = draft.players.slice(0, cat.size).map((p) => p || {});
    errors = validatePlayers(players);
    players.forEach((_, i) => { if (!photos[i]) errors.push({ idx: i, field: 'photo', msg: 'Chọn ảnh cá nhân để tạo poster.' }); });
    if (!draft.consent) errors.push({ idx: -1, field: 'consent', msg: '' });
    formError = null;
    if (errors.length) {
      draw();
      el.querySelector('[aria-invalid="true"], .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    busy = true;
    draw();
    try {
      const { reg } = await submitRegistration({ id: draft.id, categoryId: cat.id, players });
      rememberReg(reg);
      // Hồ sơ và mã đã lưu; ảnh tải lên sau, lỗi ảnh không làm mất hồ sơ.
      let photoFail = 0;
      for (let i = 0; i < reg.players.length; i++) {
        if (photos[i] && !reg.photos?.[i]) {
          try { await savePhoto(reg.id, i, photos[i]); } catch (err) { console.error(err); photoFail += 1; }
        }
      }
      requestMail('registration', reg.id).catch(() => {});
      clearDraft();
      photos.length = 0;
      location.replace(`#/ho-so/${reg.id}?moi=1${photoFail ? '&loi-anh=1' : ''}`);
    } catch (err) {
      busy = false;
      formError = err instanceof StoreError ? err : new StoreError('unknown', 'Chưa gửi được. Thử lại sau ít phút.');
      draw();
      el.querySelector('.note')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });

  return watchSettings((s) => {
    const first = !settings;
    settings = s;
    if (first || !el.querySelector('form')) draw();
  });
}
