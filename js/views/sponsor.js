import { esc, icon, fmtMoney, toast, safeImg } from '../dom.js';
import { watchSettings, submitSponsor, saveSponsorLogo, requestMail, getSponsor, StoreError } from '../store.js';
import { OTHER_PACKAGE, packageFull } from '../core/settings.js';
import { isValidEmail, isValidPhone, normalizeEmail, normalizePhone, normalizeName, randomId } from '../core/registration.js';
import { compressLogo } from '../core/image.js';

const DRAFT_KEY = 'vbn-sponsor-draft';

function loadDraft() {
  try {
    const d = JSON.parse(localStorage.getItem(DRAFT_KEY) || 'null');
    if (d && d.id) return d;
  } catch { /* bỏ qua */ }
  return { id: randomId(), packageId: '', company: '', contact: '', phone: '', email: '', note: '' };
}
const saveDraft = (d) => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(d)); } catch { /* bỏ qua */ } };
const clearDraft = () => { try { localStorage.removeItem(DRAFT_KEY); } catch { /* bỏ qua */ } };

export function render(el, { query }) {
  let settings = null;
  const draft = loadDraft();
  if (query.goi) draft.packageId = query.goi;
  let logo = null;
  let errors = {};
  let formError = '';
  let busy = false;
  let showForm = Boolean(query.goi);

  getSponsor(draft.id).then((sp) => {
    if (sp) { clearDraft(); location.replace(`#/tai-tro-xong/${sp.id}`); }
  }).catch(() => {});

  function readForm() {
    const f = el.querySelector('form');
    if (!f) return;
    ['company', 'contact', 'phone', 'email', 'note'].forEach((k) => { if (f.elements[k]) draft[k] = f.elements[k].value; });
    draft.packageId = f.querySelector('input[name=packageId]:checked')?.value || draft.packageId;
    saveDraft(draft);
  }

  function pkgCards(s) {
    const all = [...s.sponsorPackages, { id: OTHER_PACKAGE, name: 'Tài trợ hiện vật hoặc hình thức khác', amount: 0, benefits: ['Sản phẩm, dịch vụ, quà tặng, nước uống, giải thưởng… Mô tả đề xuất của bạn ở ô ghi chú.'] }];
    return all.map((p, i) => {
      const full = packageFull(s, p);
      return `
      <label class="pkg ${i === 0 ? 'pkg-main' : ''} ${full ? 'pkg-full' : ''} ${draft.packageId === p.id ? 'selected' : ''}">
        <input type="radio" name="packageId" value="${esc(p.id)}" ${draft.packageId === p.id ? 'checked' : ''} ${full ? 'disabled' : ''}>
        <span class="pkg-name">${esc(p.name)}</span>
        ${full ? `<span class="pill pill-ok">${icon('check')} Đã có nhà tài trợ</span>`
    : `<span class="pkg-amount">${p.id === OTHER_PACKAGE ? 'Linh hoạt' : esc(fmtMoney(p.amount))}</span>`}
        <ul>${(p.benefits || []).map((b) => `<li>${esc(b)}</li>`).join('')}</ul>
      </label>`;
    }).join('');
  }

  function field(name, label, type = 'text', extra = '', hint = '') {
    const e = errors[name];
    return `<label class="field"><span class="field-label">${label}</span>
      ${type === 'textarea'
        ? `<textarea name="${name}" ${extra}>${esc(draft[name] || '')}</textarea>`
        : `<input name="${name}" type="${type}" value="${esc(draft[name] || '')}" ${extra} ${e ? 'aria-invalid="true"' : ''}>`}
      ${hint ? `<span class="field-hint">${hint}</span>` : ''}
      ${e ? `<span class="field-error">${esc(e)}</span>` : ''}</label>`;
  }

  function draw() {
    if (!settings) { el.innerHTML = '<div class="container"><p class="muted">Đang tải…</p></div>'; return; }
    const s = settings;
    const lg = safeImg(logo?.data);
    el.innerHTML = `
      <div class="container stack">
        <h1>Đăng ký tài trợ ${esc(s.name)}</h1>
        <p class="muted">${esc(s.sponsorIntro)}</p>
        <form class="stack" novalidate>
          <h2 class="section-title">1. Chọn gói quan tâm</h2>
          <div class="pkg-list">${pkgCards(s)}</div>
          ${errors.packageId ? `<span class="field-error">${esc(errors.packageId)}</span>` : ''}
          ${!showForm ? `<button class="btn btn-lg" type="button" data-act="open-form" style="max-width:420px">Tiếp tục điền thông tin</button>` : `
          <h2 class="section-title">2. Thông tin doanh nghiệp</h2>
          <div class="card stack" style="max-width:640px">
            ${field('company', 'Tên doanh nghiệp hoặc thương hiệu', 'text', 'autocomplete="organization" maxlength="120"')}
            ${field('contact', 'Họ tên người liên hệ', 'text', 'autocomplete="name" maxlength="60"')}
            ${field('phone', 'Số điện thoại', 'tel', 'inputmode="tel" autocomplete="tel"')}
            ${field('email', 'Email', 'email', 'inputmode="email" autocomplete="email" autocapitalize="none"')}
            ${field('note', draft.packageId === OTHER_PACKAGE ? 'Mô tả đề xuất tài trợ' : 'Ghi chú (không bắt buộc)', 'textarea', 'maxlength="1500"', draft.packageId === OTHER_PACKAGE ? 'Ví dụ: 200 chai nước, 10 vợt cho giải thưởng, voucher…' : '')}
            <div class="field">
              <span class="field-label">Logo (nếu đã có sẵn)</span>
              <div class="photo-pick">
                <div class="photo-thumb" style="width:120px;height:80px;background:#fff">${lg ? `<img src="${lg}" alt="Logo" style="object-fit:contain">` : icon('image')}</div>
                <label class="btn btn-ghost btn-small">${icon('image')} ${lg ? 'Đổi logo' : 'Chọn logo'}
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-logo hidden></label>
              </div>
              <span class="field-hint">PNG nền trong suốt là tốt nhất. BTC có thể xin file gốc sau.</span>
            </div>
            ${formError ? `<div class="note">${esc(formError)}</div>` : ''}
            <button class="btn btn-lg btn-block" type="submit" ${busy ? 'disabled' : ''}>${busy ? 'Đang gửi…' : `${icon('check')} Gửi đăng ký tài trợ`}</button>
          </div>`}
        </form>
      </div>`;
  }

  el.addEventListener('input', (e) => { if (!e.target.matches('[type=file]')) readForm(); });

  el.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.name === 'packageId') {
      readForm();
      errors = {};
      draw();
      return;
    }
    if (t.dataset.logo !== undefined) {
      const file = t.files?.[0];
      if (!file) return;
      readForm();
      try {
        logo = await compressLogo(file);
      } catch (err) {
        toast(err.message, 'error');
      }
      draw();
    }
  });

  el.addEventListener('click', (e) => {
    if (e.target.closest('[data-act="open-form"]')) {
      readForm();
      if (!draft.packageId) { errors = { packageId: 'Chọn một gói để tiếp tục.' }; draw(); return; }
      showForm = true;
      errors = {};
      draw();
      el.querySelector('[name=company]')?.focus();
    }
  });

  el.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (busy) return;
    readForm();
    errors = {};
    if (!draft.packageId) errors.packageId = 'Chọn một gói.';
    if (normalizeName(draft.company).length < 2) errors.company = 'Nhập tên doanh nghiệp hoặc thương hiệu.';
    if (normalizeName(draft.contact).length < 2) errors.contact = 'Nhập họ tên người liên hệ.';
    if (!isValidPhone(draft.phone)) errors.phone = 'Số điện thoại chưa đúng.';
    if (!isValidEmail(draft.email)) errors.email = 'Email chưa đúng.';
    if (draft.packageId === OTHER_PACKAGE && normalizeName(draft.note).length < 5) errors.note = 'Mô tả ngắn đề xuất tài trợ của bạn.';
    formError = '';
    if (Object.keys(errors).length) {
      draw();
      el.querySelector('[aria-invalid="true"], .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    busy = true;
    draw();
    const pkg = settings.sponsorPackages.find((p) => p.id === draft.packageId);
    try {
      const { sponsor } = await submitSponsor(draft.id, {
        company: normalizeName(draft.company),
        contact: normalizeName(draft.contact),
        phone: normalizePhone(draft.phone),
        email: normalizeEmail(draft.email),
        packageId: draft.packageId,
        packageName: pkg ? pkg.name : 'Tài trợ hiện vật hoặc hình thức khác',
        amount: pkg ? Number(pkg.amount) || 0 : 0,
        note: String(draft.note || '').trim(),
      });
      if (logo && !sponsor.hasLogo) {
        try { await saveSponsorLogo(sponsor.id, logo); } catch (err) { console.error(err); }
      }
      requestMail('sponsor', sponsor.id).catch(() => {});
      clearDraft();
      location.replace(`#/tai-tro-xong/${sponsor.id}`);
    } catch (err) {
      busy = false;
      formError = err instanceof StoreError ? err.message : 'Chưa gửi được. Thử lại sau ít phút.';
      draw();
    }
  });

  return watchSettings((s) => {
    const first = !settings;
    settings = s;
    const chosen = s.sponsorPackages.find((p) => p.id === draft.packageId);
    if (chosen && packageFull(s, chosen)) { draft.packageId = ''; showForm = false; }
    if (first) draw();
  });
}
