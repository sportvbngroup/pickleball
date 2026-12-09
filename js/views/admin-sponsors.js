import { esc, icon, toast, openModal, fmtTime, fmtMoney, downloadBlob, safeImg, toDate } from '../dom.js';
import { isAdmin } from '../firebase.js';
import { watchSponsors, watchSettings, updateSponsor, getSponsorLogo, saveSponsorLogo, requestMail, addManualSponsor, saveSettings, saveAsset, getAsset, sponsorAssetName } from '../store.js';
import { SPONSOR_STATUS, MAIL_STATUS, OTHER_PACKAGE, packageLabel, packageFull, featuredSorted } from '../core/settings.js';
import { compressLogo, shrinkDataUrl } from '../core/image.js';
import { isValidEmail, isValidPhone, normalizeEmail, normalizePhone, normalizeName } from '../core/registration.js';
import { fold } from '../core/stats.js';
import { sponsorRows, toCsv, xlsxBlob, stamp } from '../core/export.js';

export function render(el, { query }) {
  if (!isAdmin()) { el.innerHTML = '<div class="container"><div class="card">Chỉ quản trị viên xem được mục này.</div></div>'; return null; }
  let list = [];
  let settings = null;
  const f = { q: '', pkg: '', status: query.status || '' };

  const label = (id) => (settings ? packageLabel(settings, id) : id);

  function filtered() {
    const q = fold(f.q).trim();
    return list.filter((s) => (!f.pkg || s.packageId === f.pkg)
      && (!f.status || s.status === f.status)
      && (!q || fold(s.company).includes(q) || fold(s.contact).includes(q) || String(s.phone).includes(q) || fold(s.email).includes(q)))
      .sort((a, b) => (toDate(b.createdAt)?.getTime() || 0) - (toDate(a.createdAt)?.getTime() || 0));
  }

  function item(s) {
    const statusCls = { received: 'pill-warn', contacted: '', confirmed: 'pill-ok', declined: 'pill-red' }[s.status] || '';
    return `
      <article class="item" data-id="${esc(s.id)}">
        <div class="item-head">
          <div><div class="item-title">${esc(s.company)}</div>
            <div class="small muted">${esc(s.contact)} · <a href="tel:${esc(s.phone)}">${esc(s.phone)}</a> · <a href="mailto:${esc(s.email)}">${esc(s.email)}</a></div></div>
          <span class="pill pill-red">${esc(label(s.packageId))}</span>
        </div>
        ${s.note ? `<p class="small" style="margin:8px 0 0">“${esc(s.note)}”</p>` : ''}
        <div class="item-meta">
          <span class="pill ${statusCls}">${esc(SPONSOR_STATUS[s.status] || s.status)}</span>
          ${s.amount ? `<span class="pill">${esc(fmtMoney(s.amount))}</span>` : ''}
          <span class="pill">${s.hasLogo ? 'Có logo' : 'Chưa có logo'}</span>
          <span class="pill">${icon('mail')} ${esc(MAIL_STATUS[s.mail?.status || 'pending'])}</span>
          <span class="pill">Gửi ${esc(fmtTime(s.createdAt))}</span>
        </div>
        ${s.adminNote ? `<div class="info small" style="margin-top:8px">BTC: ${esc(s.adminNote)}</div>` : ''}
        <div class="item-actions">
          <select data-status aria-label="Trạng thái" style="min-height:36px;width:auto;padding:4px 10px">
            ${Object.entries(SPONSOR_STATUS).map(([k, v]) => `<option value="${k}" ${s.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}
          </select>
          <button class="btn btn-small btn-ghost" data-act="note">${icon('edit')} Ghi chú</button>
          ${s.hasLogo ? `<button class="btn btn-small btn-ghost" data-act="logo">${icon('image')} Logo</button>` : ''}
          ${s.mail?.status === 'none' ? '' : `<button class="btn btn-small btn-ghost" data-act="resend">${icon('mail')} Gửi lại thư</button>`}
          ${isFeatured(s.id)
            ? '<span class="pill pill-ok">Đang hiện trên trang chủ</span>'
            : `<button class="btn btn-small btn-ok" data-act="feature">${icon('home')} Đưa lên trang chủ</button>`}
        </div>
      </article>`;
  }

  const isFeatured = (sponsorId) => (settings?.featuredSponsors || []).some((x) => x.sponsorId === sponsorId);
  const logoCache = new Map();
  function loadLogos() {
    (settings?.featuredSponsors || []).forEach((x) => {
      if (logoCache.has(x.id)) return;
      logoCache.set(x.id, '');
      getAsset(sponsorAssetName(x.id)).then((d) => { logoCache.set(x.id, safeImg(d)); draw(); }).catch(() => {});
    });
  }

  function featuredHtml() {
    const rows = featuredSorted(settings);
    return `
      <section class="card stack">
        <div class="row-between"><h2 style="margin:0">Hiển thị trên trang chủ</h2>
          <button class="btn btn-small" data-act="add-manual">+ Thêm nhà tài trợ đã chốt</button></div>
        <p class="muted small" style="margin:0">Logo ở đây hiện trên trang chủ. Nhà tài trợ chính hiện cả trên poster VĐV. Gói đã đủ suất hiện “Đã có nhà tài trợ” và không nhận đăng ký mới.</p>
        ${rows.length ? `<div class="list">${rows.map((x) => `
          <div class="item" data-fid="${esc(x.id)}" style="display:flex;flex-wrap:wrap;gap:10px 12px;align-items:center">
            <div class="photo-thumb" style="width:96px;height:56px;background:#fff;border-style:solid">${logoCache.get(x.id) ? `<img src="${logoCache.get(x.id)}" alt="" style="object-fit:contain">` : icon('image')}</div>
            <div style="flex:1;min-width:0"><div class="item-title">${esc(x.name)}</div>
              <span class="pill pill-red">${esc(label(x.packageId))}</span></div>
            <div class="row gap" style="margin-left:auto">
              <button class="btn btn-small btn-ghost" data-act="edit-featured">${icon('edit')} Sửa</button>
              <button class="btn btn-small btn-ghost" data-act="unfeature" style="color:var(--red)">Gỡ</button></div>
          </div>`).join('')}</div>` : '<p class="muted">Chưa có nhà tài trợ nào hiện trên trang chủ.</p>'}
      </section>`;
  }

  // Đưa một nhà tài trợ lên trang chủ: lưu logo công khai + thêm vào danh sách trong Cài đặt.
  async function feature({ sponsorId, name, packageId, link = '', logoData = '' }) {
    const id = sponsorId || `m${Date.now().toString(36)}`;
    if (logoData) await saveAsset(sponsorAssetName(id), await shrinkDataUrl(logoData));
    const current = settings.featuredSponsors || [];
    await saveSettings({ featuredSponsors: [...current.filter((x) => x.id !== id), { id, sponsorId: sponsorId || null, name, packageId, link, order: Date.now() }] });
    logoCache.delete(id);
  }

  // Sửa nhà tài trợ đang hiện trên trang chủ: tên, gói, website, logo. Hồ sơ tài trợ gốc (nếu có) đổi theo.
  function editFeaturedModal(fid) {
    const x = (settings.featuredSponsors || []).find((y) => y.id === fid);
    if (!x) return;
    const pkgs = [...settings.sponsorPackages, { id: OTHER_PACKAGE, name: 'Tài trợ hiện vật hoặc hình thức khác', amount: 0 }];
    const rec = x.sponsorId ? byId(x.sponsorId) : null;
    let logo = null;
    const cur = logoCache.get(fid);
    const { el: body, close } = openModal(`Sửa nhà tài trợ: ${x.name}`, `
      <form class="stack">
        <label class="field"><span class="field-label">Tên doanh nghiệp / thương hiệu *</span><input name="company" maxlength="120" required value="${esc(x.name)}"></label>
        <label class="field"><span class="field-label">Gói</span><select name="packageId">
          ${pkgs.map((p) => `<option value="${esc(p.id)}" ${p.id === x.packageId ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">Logo</span>
          <div class="photo-pick"><div class="photo-thumb" data-logo-thumb style="width:120px;height:72px;background:#fff">${cur ? `<img src="${cur}" alt="" style="object-fit:contain">` : icon('image')}</div>
          <label class="btn btn-small btn-ghost">${icon('image')} Đổi logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-logo hidden></label></div>
          <span class="field-hint">Không chọn thì giữ logo hiện tại.</span></label>
        <label class="field"><span class="field-label">Website / fanpage (không bắt buộc)</span><input name="link" type="url" placeholder="https://" value="${esc(x.link || '')}"></label>
        <p class="note" data-err hidden></p>
        <button class="btn btn-block" type="submit">Lưu thay đổi</button>
        ${rec ? '<p class="muted small" style="margin:0">Tên và gói trong hồ sơ tài trợ cũng đổi theo.</p>' : ''}
      </form>`);
    const form = body.querySelector('form');
    body.querySelector('[data-logo]').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        logo = await compressLogo(file);
        body.querySelector('[data-logo-thumb]').innerHTML = `<img src="${safeImg(logo.data)}" alt="" style="object-fit:contain">`;
      } catch (err) { toast(err.message, 'error'); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const errEl = body.querySelector('[data-err]');
      const name = normalizeName(form.elements.company.value || '');
      const link = String(form.elements.link.value || '').trim();
      const packageId = form.elements.packageId.value;
      let err = '';
      if (name.length < 2) err = 'Nhập tên doanh nghiệp / thương hiệu.';
      else if (link && !/^https?:\/\//i.test(link)) err = 'Website phải bắt đầu bằng http:// hoặc https://';
      if (err) { errEl.textContent = err; errEl.hidden = false; return; }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      btn.textContent = 'Đang lưu…';
      try {
        if (logo) {
          await saveAsset(sponsorAssetName(fid), await shrinkDataUrl(logo.data));
          if (x.sponsorId) await saveSponsorLogo(x.sponsorId, logo).catch((ex) => console.error(ex));
          logoCache.delete(fid);
        }
        const list2 = (settings.featuredSponsors || []).map((y) => (y.id === fid ? { ...y, name, packageId, link } : y));
        await saveSettings({ featuredSponsors: list2 });
        if (rec) {
          const pkg = pkgs.find((p) => p.id === packageId);
          await updateSponsor(rec.id, { company: name, packageId, packageName: pkg?.name || '', ...(logo ? { hasLogo: true } : {}) });
        }
        close();
        toast(`Đã cập nhật ${name}.`);
      } catch (ex) {
        console.error(ex);
        errEl.textContent = `Chưa lưu được: ${ex.message}`;
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Lưu thay đổi';
      }
    });
  }

  function manualModal() {
    const pkgs = [...settings.sponsorPackages, { id: OTHER_PACKAGE, name: 'Tài trợ hiện vật hoặc hình thức khác', amount: 0 }];
    let logo = null;
    const { el: body, close } = openModal('Thêm nhà tài trợ đã chốt', `
      <form class="stack" data-manual>
        <label class="field"><span class="field-label">Tên doanh nghiệp / thương hiệu *</span><input name="company" maxlength="120" required></label>
        <label class="field"><span class="field-label">Gói</span><select name="packageId">
          ${pkgs.map((p, i) => `<option value="${esc(p.id)}" ${i === 0 ? 'selected' : ''}>${esc(p.name)}${packageFull(settings, p) ? ' (đã đủ suất)' : ''}</option>`).join('')}</select></label>
        <label class="field"><span class="field-label">Mức tài trợ (đồng)</span><input name="amount" type="number" inputmode="numeric" min="0" step="500000" value="${esc(pkgs[0].amount || 0)}"></label>
        <label class="field"><span class="field-label">Logo</span>
          <div class="photo-pick"><div class="photo-thumb" data-logo-thumb style="width:120px;height:72px;background:#fff">${icon('image')}</div>
          <label class="btn btn-small btn-ghost">${icon('image')} Chọn logo<input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" data-logo hidden></label></div></label>
        <label class="field"><span class="field-label">Website / fanpage (không bắt buộc)</span><input name="link" type="url" placeholder="https://"></label>
        <label class="field"><span class="field-label">Người liên hệ</span><input name="contact" maxlength="60"></label>
        <div class="grid-2">
          <label class="field"><span class="field-label">Số điện thoại</span><input name="phone" type="tel" inputmode="tel"></label>
          <label class="field"><span class="field-label">Email</span><input name="email" type="email" inputmode="email" autocapitalize="none"></label>
        </div>
        <label class="field"><span class="field-label">Ghi chú</span><textarea name="note" maxlength="1500" placeholder="Quyền lợi đã chốt, hiện vật…"></textarea></label>
        <label class="check"><input type="checkbox" name="show" checked><span>Hiện trên trang chủ (và trên poster nếu là Nhà tài trợ chính)</span></label>
        <p class="note" data-err hidden></p>
        <button class="btn btn-block" type="submit">Lưu nhà tài trợ</button>
        <p class="muted small" style="margin:0">Hồ sơ được lưu ở trạng thái “Đã xác nhận tài trợ”, không gửi thư cho doanh nghiệp.</p>
      </form>`);
    const form = body.querySelector('form');
    form.elements.packageId.addEventListener('change', () => {
      const p = pkgs.find((x) => x.id === form.elements.packageId.value);
      form.elements.amount.value = p?.amount || 0;
    });
    body.querySelector('[data-logo]').addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        logo = await compressLogo(file);
        body.querySelector('[data-logo-thumb]').innerHTML = `<img src="${safeImg(logo.data)}" alt="" style="object-fit:contain">`;
      } catch (err) { toast(err.message, 'error'); }
    });
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = (k) => String(form.elements[k].value || '').trim();
      const errEl = body.querySelector('[data-err]');
      const company = normalizeName(v('company'));
      const phone = v('phone') ? normalizePhone(v('phone')) : '';
      const email = v('email') ? normalizeEmail(v('email')) : '';
      const link = v('link');
      let err = '';
      if (company.length < 2) err = 'Nhập tên doanh nghiệp / thương hiệu.';
      else if (phone && !isValidPhone(phone)) err = 'Số điện thoại chưa đúng.';
      else if (email && !isValidEmail(email)) err = 'Email chưa đúng.';
      else if (link && !/^https?:\/\//i.test(link)) err = 'Website phải bắt đầu bằng http:// hoặc https://';
      if (err) { errEl.textContent = err; errEl.hidden = false; return; }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      btn.textContent = 'Đang lưu…';
      const packageId = form.elements.packageId.value;
      const pkg = pkgs.find((x) => x.id === packageId);
      try {
        const sponsorId = await addManualSponsor({
          company, contact: normalizeName(v('contact')), phone, email, packageId,
          packageName: pkg?.name || '', amount: Number(form.elements.amount.value) || 0, note: v('note'),
        }, logo);
        if (form.elements.show.checked) await feature({ sponsorId, name: company, packageId, link, logoData: logo?.data || '' });
        close();
        toast(`Đã thêm ${company}.`);
      } catch (ex) {
        console.error(ex);
        errEl.textContent = `Chưa lưu được: ${ex.message}`;
        errEl.hidden = false;
        btn.disabled = false;
        btn.textContent = 'Lưu nhà tài trợ';
      }
    });
  }

  function draw() {
    if (!settings) return;
    const rows = filtered();
    const focus = document.activeElement?.name;
    const total = list.filter((s) => s.status === 'confirmed').reduce((a, s) => a + (Number(s.amount) || 0), 0);
    el.innerHTML = `
      <div class="container stack">
        <div class="row-between"><h1>Nhà tài trợ</h1>
          <div class="row gap"><button class="btn btn-small btn-navy" data-act="xlsx">${icon('download')} Excel</button>
          <button class="btn btn-small btn-ghost" data-act="csv">${icon('download')} CSV</button></div></div>
        ${featuredHtml()}
        <div class="stats">
          <div class="stat stat-red"><b>${list.length}</b><span>Hồ sơ tài trợ</span></div>
          <div class="stat"><b>${list.filter((s) => s.status === 'received').length}</b><span>Chưa liên hệ</span></div>
          <div class="stat"><b>${list.filter((s) => s.status === 'confirmed').length}</b><span>Đã xác nhận</span></div>
          <div class="stat"><b>${esc(fmtMoney(total).replace(' đ', ''))}</b><span>Tổng tiền đã xác nhận (đ)</span></div>
        </div>
        <div class="toolbar" style="grid-template-columns:repeat(auto-fit,minmax(180px,1fr))">
          <input type="search" name="q" placeholder="Tìm doanh nghiệp, người liên hệ" value="${esc(f.q)}" aria-label="Tìm kiếm">
          <select name="pkg" aria-label="Gói"><option value="">Mọi gói</option>
            ${[...settings.sponsorPackages.map((p) => p.id), OTHER_PACKAGE].map((id) => `<option value="${esc(id)}" ${f.pkg === id ? 'selected' : ''}>${esc(label(id))}</option>`).join('')}</select>
          <select name="status" aria-label="Trạng thái"><option value="">Mọi trạng thái</option>
            ${Object.entries(SPONSOR_STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
        </div>
        <div class="list">${rows.length ? rows.map(item).join('') : '<p class="muted">Chưa có hồ sơ phù hợp.</p>'}</div>
        <p class="muted small">Sửa tên gói, mức tài trợ và quyền lợi ở <a href="#/cai-dat">Cài đặt</a>.</p>
      </div>`;
    if (focus === 'q') {
      const inp = el.querySelector('[name=q]');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  }

  const byId = (id) => list.find((s) => s.id === id);

  el.addEventListener('input', (e) => { if (e.target.name === 'q') { f.q = e.target.value; draw(); } });
  el.addEventListener('change', async (e) => {
    if (['pkg', 'status'].includes(e.target.name)) { f[e.target.name] = e.target.value; draw(); return; }
    if (e.target.matches('[data-status]')) {
      const id = e.target.closest('[data-id]').dataset.id;
      try { await updateSponsor(id, { status: e.target.value }); toast('Đã cập nhật trạng thái.'); } catch (err) { toast(err.message, 'error'); }
    }
  });
  el.addEventListener('click', async (e) => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (!act) return;
    if (act === 'add-manual') { manualModal(); return; }
    if (act === 'edit-featured') { editFeaturedModal(e.target.closest('[data-fid]').dataset.fid); return; }
    if (act === 'unfeature') {
      const fid = e.target.closest('[data-fid]').dataset.fid;
      const x = (settings.featuredSponsors || []).find((y) => y.id === fid);
      if (!x || !window.confirm(`Gỡ ${x.name} khỏi trang chủ?`)) return;
      try {
        await saveSettings({ featuredSponsors: settings.featuredSponsors.filter((y) => y.id !== fid) });
        await saveAsset(sponsorAssetName(fid), '');
        toast('Đã gỡ khỏi trang chủ.');
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (act === 'xlsx' || act === 'csv') {
      const rows = sponsorRows(filtered(), label);
      if (act === 'csv') downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `NhaTaiTro-${stamp()}.csv`);
      else xlsxBlob({ 'Nhà tài trợ': rows }).then((b) => downloadBlob(b, `NhaTaiTro-${stamp()}.xlsx`)).catch((err) => toast(err.message, 'error'));
      return;
    }
    const sp = byId(e.target.closest('[data-id]')?.dataset.id);
    if (!sp) return;
    if (act === 'note') {
      const { el: body, close } = openModal(`Ghi chú: ${sp.company}`, `
        <textarea name="adminNote" maxlength="2000" placeholder="Nội dung trao đổi, hẹn gặp, quyền lợi chốt…">${esc(sp.adminNote || '')}</textarea>
        <button class="btn btn-block" data-save>Lưu ghi chú</button>`);
      body.querySelector('[data-save]').addEventListener('click', async () => {
        try { await updateSponsor(sp.id, { adminNote: body.querySelector('textarea').value.trim() }); close(); toast('Đã lưu ghi chú.'); } catch (err) { toast(err.message, 'error'); }
      });
    }
    if (act === 'logo') {
      const logo = await getSponsorLogo(sp.id);
      const src = safeImg(logo?.data);
      if (!src) { toast('Không tải được logo.', 'error'); return; }
      const { el: body } = openModal(`Logo ${sp.company}`, `
        <div style="background:repeating-conic-gradient(#eee 0 25%,#fff 0 50%) 50%/20px 20px;border-radius:12px;padding:16px;text-align:center">
          <img src="${src}" alt="Logo ${esc(sp.company)}" style="max-width:100%;max-height:320px"></div>
        <button class="btn btn-block" data-dl>${icon('download')} Tải logo</button>`);
      body.querySelector('[data-dl]').addEventListener('click', async () => {
        const blob = await (await fetch(src)).blob();
        const ext = (logo.type || 'image/png').split('/')[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg');
        downloadBlob(blob, `Logo-${sp.company.replace(/[^a-z0-9]+/gi, '-')}.${ext}`);
      });
    }
    if (act === 'feature') {
      const pkg = settings.sponsorPackages.find((p) => p.id === sp.packageId);
      if (pkg && packageFull(settings, pkg) && !window.confirm(`Gói ${pkg.name} đã đủ suất. Vẫn đưa ${sp.company} lên trang chủ?`)) return;
      try {
        const logo = sp.hasLogo ? await getSponsorLogo(sp.id) : null;
        await feature({ sponsorId: sp.id, name: sp.company, packageId: sp.packageId, logoData: logo?.data || '' });
        if (sp.status !== 'confirmed') await updateSponsor(sp.id, { status: 'confirmed' });
        toast(`${sp.company} đã hiện trên trang chủ.`);
      } catch (err) { toast(err.message, 'error'); }
      return;
    }
    if (act === 'resend') {
      const res = await requestMail('sponsor', sp.id, { force: true });
      toast(res.ok ? 'Đã gửi lại thư.' : res.error, res.ok ? 'ok' : 'error');
    }
  });

  const stops = [
    watchSettings((s) => { settings = s; loadLogos(); draw(); }),
    watchSponsors((s) => { list = s; draw(); }),
  ];
  return () => stops.forEach((s) => s());
}
