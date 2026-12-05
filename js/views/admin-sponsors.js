import { esc, icon, toast, openModal, fmtTime, fmtMoney, downloadBlob, safeImg, toDate } from '../dom.js';
import { isAdmin } from '../firebase.js';
import { watchSponsors, watchSettings, updateSponsor, getSponsorLogo, requestMail } from '../store.js';
import { SPONSOR_STATUS, MAIL_STATUS, OTHER_PACKAGE, packageLabel } from '../core/settings.js';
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
          <button class="btn btn-small btn-ghost" data-act="resend">${icon('mail')} Gửi lại thư</button>
        </div>
      </article>`;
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
    if (act === 'resend') {
      const res = await requestMail('sponsor', sp.id, { force: true });
      toast(res.ok ? 'Đã gửi lại thư.' : res.error, res.ok ? 'ok' : 'error');
    }
  });

  const stops = [
    watchSettings((s) => { settings = s; draw(); }),
    watchSponsors((s) => { list = s; draw(); }),
  ];
  return () => stops.forEach((s) => s());
}
