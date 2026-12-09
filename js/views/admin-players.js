import { esc, icon, toast, openModal, fmtTime, downloadBlob, safeImg } from '../dom.js';
import { isAdmin } from '../firebase.js';
import {
  watchRegistrations, watchCheckins, watchSettings, updateRegistration, deleteRegistration,
  requestMail, getPhoto, savePhoto, getAsset, getMainSponsorLogo, checkIn, undoCheckIn,
} from '../store.js';
import { CATEGORY_IDS, categoryName, REG_STATUS, MAIL_STATUS } from '../core/settings.js';
import { filterRegs, filterPlayers, flattenPlayers, byCode } from '../core/stats.js';
import { validatePlayers, posterReady } from '../core/registration.js';
import { playerRows, teamRows, toCsv, xlsxBlob, stamp } from '../core/export.js';
import { renderPoster, posterBlob, posterFilename } from '../core/poster.js';
import { siteUrl } from '../lib-loader.js';
import { pickPlayerPhoto } from './photo-pick.js';

const PAGE = 60;

export function render(el, { query }) {
  let regs = [];
  let checkins = {};
  let settings = null;
  const f = { mode: 'team', q: '', cat: query.cat || '', status: query.status || '', checkin: '', mail: query.mail || '' };
  let limit = PAGE;

  function currentLists() {
    let teams = filterRegs(regs, checkins, f).sort(byCode);
    if (f.mail === 'error') teams = teams.filter((r) => ['error', 'partial', 'pending'].includes(r.mail?.status || 'pending'));
    const players = filterPlayers(flattenPlayers(regs), checkins, f).sort(byCode);
    return { teams, players: f.mail === 'error' ? players.filter((p) => teams.includes(p.reg)) : players };
  }

  const statusPill = (r) => `<span class="pill ${r.status === 'confirmed' ? 'pill-ok' : 'pill-warn'}">${esc(REG_STATUS[r.status] || r.status)}</span>`;
  const mailPill = (r) => {
    const s = r.mail?.status || 'pending';
    return `<span class="pill ${s === 'sent' ? '' : s === 'pending' ? 'pill-warn' : 'pill-red'}" title="${esc(r.mail?.error || '')}">${icon('mail')} ${esc(MAIL_STATUS[s] || s)}</span>`;
  };
  const ciPill = (code) => (checkins[code]
    ? `<span class="pill pill-ok">${icon('check')} ${esc(fmtTime(checkins[code].at))}</span>`
    : '<span class="pill">Chưa check-in</span>');

  function teamItem(r) {
    return `
      <article class="item" data-reg="${esc(r.id)}">
        <div class="item-head">
          <div>
            <div class="item-title">${r.players.map((p) => esc(p.name)).join(' & ')}</div>
            <div class="small muted">${r.players.map((p) => `<span class="code-tag">${esc(p.code)}</span> ${esc(p.phone)}`).join(' · ')}</div>
          </div>
          <span class="pill pill-red">${esc(categoryName(r.category))}</span>
        </div>
        <div class="item-meta">${statusPill(r)} ${mailPill(r)}
          ${r.players.map((p) => `<span class="pill ${checkins[p.code] ? 'pill-ok' : ''}">${esc(p.code)}: ${checkins[p.code] ? `check-in ${esc(fmtTime(checkins[p.code].at, false))}` : 'chưa check-in'}</span>`).join('')}
          ${posterReady(r) ? '<span class="pill">Poster sẵn sàng</span>' : '<span class="pill pill-warn">Thiếu ảnh</span>'}
          <span class="pill">Đăng ký ${esc(fmtTime(r.createdAt))}</span>
        </div>
        ${isAdmin() ? `<div class="item-actions">
          ${r.status === 'confirmed'
            ? '<button class="btn btn-small btn-ghost" data-act="unconfirm">Bỏ xác nhận</button>'
            : `<button class="btn btn-small btn-ok" data-act="confirm">${icon('check')} Xác nhận tham gia</button>`}
          <button class="btn btn-small btn-ghost" data-act="edit">${icon('edit')} Sửa</button>
          <button class="btn btn-small btn-ghost" data-act="poster">${icon('image')} Poster</button>
          <button class="btn btn-small btn-ghost" data-act="resend">${icon('mail')} Gửi lại</button>
          <a class="btn btn-small btn-ghost" href="${esc(siteUrl(`#/ho-so/${r.id}`))}" target="_blank" rel="noopener">Hồ sơ</a>
        </div>` : ''}
      </article>`;
  }

  function playerItem(p) {
    return `
      <article class="item" data-reg="${esc(p.reg.id)}" data-code="${esc(p.code)}">
        <div class="item-head">
          <div>
            <div class="item-title">${esc(p.name)} <span class="code-tag">${esc(p.code)}</span></div>
            <div class="small muted">${esc(p.phone)} · ${esc(p.email)}${p.partner ? ` · Đồng đội: ${esc(p.partner.name)} (${esc(p.partner.code)})` : ''}</div>
          </div>
          <span class="pill pill-red">${esc(categoryName(p.reg.category))}</span>
        </div>
        <div class="item-meta">${statusPill(p.reg)} ${ciPill(p.code)}${checkins[p.code]?.byName ? `<span class="pill">bởi ${esc(checkins[p.code].byName)}</span>` : ''}</div>
        <div class="item-actions">
          ${checkins[p.code]
            ? (isAdmin() ? '<button class="btn btn-small btn-ghost" data-act="undo-ci">Huỷ check-in</button>' : '')
            : `<button class="btn btn-small btn-ok" data-act="ci">${icon('check')} Check-in</button>`}
          ${isAdmin() ? `<button class="btn btn-small btn-ghost" data-act="edit">${icon('edit')} Sửa hồ sơ</button>` : ''}
        </div>
      </article>`;
  }

  function draw() {
    const { teams, players } = currentLists();
    const list = f.mode === 'team' ? teams : players;
    const focus = document.activeElement?.name;
    el.innerHTML = `
      <div class="container stack">
        <div class="row-between">
          <h1>Vận động viên</h1>
          ${isAdmin() ? `<div class="row gap">
            <button class="btn btn-small btn-navy" data-act="xlsx">${icon('download')} Excel</button>
            <button class="btn btn-small btn-ghost" data-act="csv">${icon('download')} CSV</button></div>` : ''}
        </div>
        <div class="row-between">
          <div class="seg" role="group" aria-label="Kiểu xem">
            <button data-mode="team" aria-pressed="${f.mode === 'team'}">Theo đội (${teams.length})</button>
            <button data-mode="player" aria-pressed="${f.mode === 'player'}">Từng VĐV (${players.length})</button>
          </div>
          ${f.mail ? '<span class="pill pill-red">Đang lọc: thư chưa gửi được <button class="icon-btn" data-act="clear-mail" style="width:24px;height:24px">×</button></span>' : ''}
        </div>
        <div class="toolbar">
          <input type="search" name="q" placeholder="Tìm tên, số điện thoại, mã VĐV" value="${esc(f.q)}" aria-label="Tìm kiếm">
          <select name="cat" aria-label="Hạng mục"><option value="">Mọi hạng mục</option>
            ${CATEGORY_IDS.map((id) => `<option value="${id}" ${f.cat === id ? 'selected' : ''}>${esc(categoryName(id))}</option>`).join('')}</select>
          <select name="status" aria-label="Trạng thái đăng ký"><option value="">Mọi trạng thái</option>
            ${Object.entries(REG_STATUS).map(([k, v]) => `<option value="${k}" ${f.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>
          <select name="checkin" aria-label="Check-in"><option value="">Check-in: tất cả</option>
            <option value="yes" ${f.checkin === 'yes' ? 'selected' : ''}>Đã check-in</option>
            <option value="no" ${f.checkin === 'no' ? 'selected' : ''}>Chưa check-in</option></select>
        </div>
        ${isAdmin() ? '<p class="muted small" style="margin:0">Xuất Excel/CSV theo bộ lọc đang chọn.</p>' : ''}
        <div class="list">
          ${list.length ? list.slice(0, limit).map(f.mode === 'team' ? teamItem : playerItem).join('') : '<p class="muted">Chưa có hồ sơ phù hợp.</p>'}
        </div>
        ${list.length > limit ? `<button class="btn btn-ghost" data-act="more">Hiện thêm (${list.length - limit})</button>` : ''}
      </div>`;
    if (focus === 'q') {
      const inp = el.querySelector('[name=q]');
      inp.focus();
      inp.setSelectionRange(inp.value.length, inp.value.length);
    }
  }

  const regById = (id) => regs.find((r) => r.id === id);

  async function posterModal(reg) {
    const { el: body } = openModal(`Poster ${reg.playerCodes.join(' – ')}`, `
      <canvas class="poster-preview" width="1080" height="1350"></canvas>
      <div class="grid-2"><button class="btn" data-p="dl">${icon('download')} Tải poster</button>
      <button class="btn btn-ghost" data-p="redo">Tạo lại</button></div>
      <p class="muted small" data-p-note></p>`);
    const canvas = body.querySelector('canvas');
    async function build() {
      const photos = await Promise.all(reg.players.map((_, i) => getPhoto(reg.id, i)));
      const [logo, background, sponsorLogo] = await Promise.all([getAsset('logo'), getAsset('posterBg'), getMainSponsorLogo()]);
      await renderPoster(canvas, { settings, reg: regById(reg.id) || reg, photos, logo, background, sponsorLogo, getAsset });
      const missing = reg.players.filter((_, i) => !photos[i]).map((p) => p.name);
      body.querySelector('[data-p-note]').textContent = missing.length ? `Thiếu ảnh: ${missing.join(', ')}. Vào “Sửa” để tải ảnh cho VĐV.` : '';
    }
    body.addEventListener('click', async (e) => {
      const p = e.target.closest('[data-p]')?.dataset.p;
      if (p === 'dl') downloadBlob(await posterBlob(canvas), posterFilename(settings, reg));
      if (p === 'redo') { await build(); toast('Đã tạo lại poster.'); }
    });
    build();
  }

  function editModal(reg) {
    const photos = reg.players.map(() => null);
    const { el: body, close } = openModal(`Sửa hồ sơ ${reg.playerCodes.join(' – ')}`, `
      <form class="stack" data-edit>
        <p class="muted small">Hạng mục: <b>${esc(categoryName(reg.category))}</b>. Mã VĐV giữ nguyên khi sửa.</p>
        ${reg.players.map((p, i) => `
          <fieldset class="pkg-edit" data-i="${i}">
            <legend class="field-label">${esc(p.code)}</legend>
            <label class="field"><span class="field-label">Họ tên hiển thị</span><input name="name" value="${esc(p.name)}" maxlength="40"></label>
            <label class="field"><span class="field-label">Số điện thoại</span><input name="phone" type="tel" value="${esc(p.phone)}"></label>
            <label class="field"><span class="field-label">Email</span><input name="email" type="email" value="${esc(p.email)}"></label>
            <div class="photo-pick"><div class="photo-thumb" data-thumb="${i}">${icon('user')}</div>
              <label class="btn btn-small btn-ghost">${icon('camera')} Thay ảnh<input type="file" accept="image/*" data-photo="${i}" hidden></label></div>
          </fieldset>`).join('')}
        <label class="field"><span class="field-label">Trạng thái</span>
          <select name="status">${Object.entries(REG_STATUS).map(([k, v]) => `<option value="${k}" ${reg.status === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></label>
        <p class="note" data-err hidden></p>
        <button class="btn btn-block" type="submit">Lưu thay đổi</button>
        <button class="btn btn-block btn-ghost" type="button" data-del style="color:var(--red)">Xoá hồ sơ</button>
      </form>`);
    reg.players.forEach((_, i) => getPhoto(reg.id, i).then((d) => {
      const src = safeImg(d);
      if (src) body.querySelector(`[data-thumb="${i}"]`).innerHTML = `<img src="${src}" alt="">`;
    }));
    body.addEventListener('change', async (e) => {
      const i = e.target.dataset.photo;
      if (i === undefined || !e.target.files?.[0]) return;
      try {
        const idx = Number(i);
        const size = reg.players.length;
        const partner = size > 1 ? (photos[1 - idx] || await getPhoto(reg.id, 1 - idx)) : '';
        const data = await pickPlayerPhoto(e.target.files[0], { settings, category: reg.category, size, idx, partner, title: `Ảnh ${reg.players[idx].name}` });
        if (data) { photos[i] = data; body.querySelector(`[data-thumb="${i}"]`).innerHTML = `<img src="${data}" alt="">`; }
      } catch (err) { toast(err.message, 'error'); }
    });
    body.querySelector('[data-del]').addEventListener('click', async () => {
      if (!window.confirm(`Xoá hồ sơ ${reg.playerCodes.join(', ')}? Mã đã cấp sẽ không dùng lại.`)) return;
      try { await deleteRegistration(reg); close(); toast('Đã xoá hồ sơ.'); } catch (err) { toast(err.message, 'error'); }
    });
    body.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const players = [...body.querySelectorAll('fieldset[data-i]')].map((fs) => ({
        name: fs.querySelector('[name=name]').value, phone: fs.querySelector('[name=phone]').value, email: fs.querySelector('[name=email]').value,
      }));
      const errs = validatePlayers(players);
      const errEl = body.querySelector('[data-err]');
      if (errs.length) { errEl.textContent = errs.map((x) => `${reg.players[x.idx].code}: ${x.msg}`).join(' '); errEl.hidden = false; return; }
      try {
        for (let i = 0; i < photos.length; i++) if (photos[i]) await savePhoto(reg.id, i, photos[i]);
        await updateRegistration(reg, { players, status: body.querySelector('[name=status]').value });
        close();
        toast('Đã lưu hồ sơ.');
      } catch (err) {
        console.error(err);
        errEl.textContent = `Chưa lưu được: ${err.message}`;
        errEl.hidden = false;
      }
    });
  }

  async function doExport(kind) {
    const { teams, players } = currentLists();
    if (kind === 'csv') {
      const rows = f.mode === 'team' ? teamRows(teams, checkins) : playerRows(players, checkins);
      downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `VDV-${f.mode === 'team' ? 'doi' : 'vdv'}-${stamp()}.csv`);
    } else {
      try {
        const blob = await xlsxBlob({ 'VĐV': playerRows(players, checkins), 'Đội': teamRows(teams, checkins) });
        downloadBlob(blob, `VDV-${stamp()}.xlsx`);
      } catch (err) { toast(err.message, 'error'); }
    }
  }

  el.addEventListener('input', (e) => {
    if (e.target.name === 'q') { f.q = e.target.value; limit = PAGE; draw(); }
  });
  el.addEventListener('change', (e) => {
    if (['cat', 'status', 'checkin'].includes(e.target.name)) { f[e.target.name] = e.target.value; limit = PAGE; draw(); }
  });
  el.addEventListener('click', async (e) => {
    const mode = e.target.closest('[data-mode]')?.dataset.mode;
    if (mode) { f.mode = mode; limit = PAGE; draw(); return; }
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    if (act === 'more') { limit += PAGE; draw(); return; }
    if (act === 'clear-mail') { f.mail = ''; draw(); return; }
    if (act === 'xlsx' || act === 'csv') { doExport(act); return; }
    const item = btn.closest('[data-reg]');
    const reg = item && regById(item.dataset.reg);
    if (!reg) return;
    btn.disabled = true;
    try {
      if (act === 'confirm') { await updateRegistration(reg, { status: 'confirmed' }); toast(`Đã xác nhận ${reg.playerCodes.join(', ')}.`); }
      if (act === 'unconfirm') await updateRegistration(reg, { status: 'received' });
      if (act === 'edit') editModal(reg);
      if (act === 'poster') posterModal(reg);
      if (act === 'resend') {
        const res = await requestMail('registration', reg.id, { force: true });
        toast(res.ok ? 'Đã gửi lại thư.' : res.error, res.ok ? 'ok' : 'error');
      }
      if (act === 'ci') {
        const p = reg.players.find((x) => x.code === item.dataset.code);
        const res = await checkIn(p.code, reg.id, p.name);
        toast(res.ok ? `Đã check-in ${p.name}.` : `${p.name} đã check-in lúc ${fmtTime(res.existing.at)}.`, res.ok ? 'ok' : 'error');
      }
      if (act === 'undo-ci') {
        if (window.confirm(`Huỷ lượt check-in của ${item.dataset.code}?`)) { await undoCheckIn(item.dataset.code); toast('Đã huỷ check-in.'); }
      }
    } catch (err) {
      console.error(err);
      toast(err.message || 'Không thực hiện được.', 'error');
    } finally {
      btn.disabled = false;
    }
  });

  const stops = [
    watchSettings((s) => { settings = s; }),
    watchRegistrations((r) => { regs = r; draw(); }),
    watchCheckins((c) => { checkins = c; draw(); }),
  ];
  draw();
  return () => stops.forEach((s) => s());
}
