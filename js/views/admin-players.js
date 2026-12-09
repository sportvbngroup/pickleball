import { esc, icon, toast, openModal, fmtTime, fmtMoney, downloadBlob, safeImg } from '../dom.js';
import { isAdmin } from '../firebase.js';
import {
  watchRegistrations, watchCheckins, watchSettings, updateRegistration, deleteRegistration,
  requestMail, getPhoto, savePhoto, getAsset, getMainSponsorLogo, checkIn, undoCheckIn,
  savePayment, watchPayments, updatePaymentLog, demoIncomingTransfer, listAllPayments,
} from '../store.js';
import { session } from '../firebase.js';
import { PAY_STATUS, paymentInfo, applyTransfer, setReceived, extractCodes, paymentSummary } from '../core/payment.js';
import { CATEGORY_IDS, categoryName, REG_STATUS, MAIL_STATUS } from '../core/settings.js';
import { filterRegs, filterPlayers, flattenPlayers, byCode } from '../core/stats.js';
import { validatePlayers, posterReady } from '../core/registration.js';
import { playerRows, teamRows, toCsv, xlsxBlob, stamp, ledgerSheets } from '../core/export.js';
import { renderPoster, posterBlob, posterFilename } from '../core/poster.js';
import { siteUrl } from '../lib-loader.js';
import { pickPlayerPhoto } from './photo-pick.js';

const PAGE = 60;

export function render(el, { query }) {
  let regs = [];
  let checkins = {};
  let settings = null;
  const f = { mode: 'team', q: '', cat: query.cat || '', status: query.status || '', checkin: '', mail: query.mail || '', pay: query.pay || '' };
  let payments = [];
  let paymentsError = null;
  const pay = (r) => paymentInfo(r, settings);
  const feeOn = () => Number(settings?.feePerPlayer) > 0;
  let limit = PAGE;

  function currentLists() {
    let teams = filterRegs(regs, checkins, f).sort(byCode);
    if (f.mail === 'error') teams = teams.filter((r) => ['error', 'partial', 'pending'].includes(r.mail?.status || 'pending'));
    if (f.pay && settings) teams = teams.filter((r) => pay(r).status === f.pay);
    let players = filterPlayers(flattenPlayers(regs), checkins, f).sort(byCode);
    if (f.pay && settings) players = players.filter((p) => pay(p.reg).status === f.pay);
    return { teams, players: f.mail === 'error' ? players.filter((p) => teams.includes(p.reg)) : players };
  }

  const statusPill = (r) => `<span class="pill ${r.status === 'confirmed' ? 'pill-ok' : 'pill-warn'}">${esc(REG_STATUS[r.status] || r.status)}</span>`;
  const mailPill = (r) => {
    const s = r.mail?.status || 'pending';
    return `<span class="pill ${s === 'sent' ? '' : s === 'pending' ? 'pill-warn' : 'pill-red'}" title="${esc(r.mail?.error || '')}">${icon('mail')} ${esc(MAIL_STATUS[s] || s)}</span>`;
  };
  const payPill = (r) => {
    if (!settings || !feeOn()) return '';
    const p = pay(r);
    const cls = p.status === 'paid' ? 'pill-ok' : p.status === 'partial' ? 'pill-warn' : 'pill-red';
    const extra = p.status === 'partial' ? ` (${fmtMoney(p.amount)}/${fmtMoney(p.due)})` : p.status === 'unpaid' ? ` ${fmtMoney(p.due)}` : '';
    return `<span class="pill ${cls}">${esc(PAY_STATUS[p.status])}${esc(extra)}</span>`;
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
        <div class="item-meta">${statusPill(r)} ${payPill(r)} ${mailPill(r)}
          ${r.players.map((p) => `<span class="pill ${checkins[p.code] ? 'pill-ok' : ''}">${esc(p.code)}: ${checkins[p.code] ? `check-in ${esc(fmtTime(checkins[p.code].at, false))}` : 'chưa check-in'}</span>`).join('')}
          ${posterReady(r) ? '<span class="pill">Poster sẵn sàng</span>' : '<span class="pill pill-warn">Thiếu ảnh</span>'}
          <span class="pill">Đăng ký ${esc(fmtTime(r.createdAt))}</span>
        </div>
        ${isAdmin() ? `<div class="item-actions">
          ${r.status === 'confirmed'
            ? '<button class="btn btn-small btn-ghost" data-act="unconfirm">Bỏ xác nhận</button>'
            : `<button class="btn btn-small btn-ok" data-act="confirm">${icon('check')} Xác nhận tham gia</button>`}
          ${feeOn() ? '<button class="btn btn-small btn-ghost" data-act="pay">Lệ phí</button>' : ''}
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
        <div class="item-meta">${statusPill(p.reg)} ${payPill(p.reg)} ${ciPill(p.code)}${checkins[p.code]?.byName ? `<span class="pill">bởi ${esc(checkins[p.code].byName)}</span>` : ''}</div>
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
        ${isAdmin() && settings && feeOn() ? paymentsPanel() : ''}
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
          ${feeOn() ? `<select name="pay" aria-label="Lệ phí"><option value="">Lệ phí: tất cả</option>
            ${Object.entries(PAY_STATUS).map(([k, v]) => `<option value="${k}" ${f.pay === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>` : ''}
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
  const regByCode = (code) => regs.find((r) => r.playerCodes.includes(code));

  // Tổng quan lệ phí + giao dịch SePay chưa khớp hồ sơ nào.
  function paymentsPanel() {
    const sum = paymentSummary(regs, settings);
    const { counts } = sum;
    const unmatched = payments.filter((x) => x.status === 'unmatched');
    const recent = payments.slice(0, 5);
    return `
      <section class="card stack pay-panel">
        <div class="row-between"><h2 style="margin:0">Lệ phí</h2>
          <button type="button" class="btn btn-small btn-navy" data-act="ledger">${icon('download')} Xuất sổ thu</button></div>
        <div class="pay-totals">
          <div><span class="muted small">Phải thu</span><b>${esc(fmtMoney(sum.due) || '0 đ')}</b></div>
          <div><span class="muted small">Đã nhận</span><b style="color:var(--green, #1a7f37)">${esc(fmtMoney(sum.received) || '0 đ')}</b></div>
          <div><span class="muted small">Còn thiếu</span><b style="color:var(--red)">${esc(fmtMoney(sum.remaining) || '0 đ')}</b></div>
        </div>
        ${sum.over ? `<p class="small muted" style="margin:0">Có hồ sơ đóng dư tổng ${esc(fmtMoney(sum.over))}, xem cột Đã nhận trong file xuất.</p>` : ''}
        <div class="row gap">
          ${Object.entries(PAY_STATUS).map(([k, v]) => `<button type="button" class="pill ${k === 'paid' ? 'pill-ok' : k === 'partial' ? 'pill-warn' : 'pill-red'}" data-act="pay-filter" data-pay="${k}" style="cursor:pointer;border:0">${esc(v)}: ${counts[k]}</button>`).join('')}
        </div>
        ${paymentsError ? '<p class="note small" style="margin:0">Chưa đọc được nhật ký giao dịch SePay (cần cập nhật quy tắc Firestore cho mục payments).</p>' : ''}
        ${unmatched.length ? `<div class="stack">
          <b class="small">Giao dịch chưa khớp hồ sơ (${unmatched.length})</b>
          ${unmatched.map((x) => `
            <div class="pay-log" data-log="${esc(x.id)}">
              <div><b>${esc(fmtMoney(x.amount))}</b> · <span class="small muted">${esc(x.date || fmtTime(x.at))}</span>
                <div class="small">${esc(x.content || '')}</div></div>
              <div class="row gap">
                <input name="assign" placeholder="Mã VĐV, vd DNN-0001" style="max-width:170px" aria-label="Mã VĐV để gán">
                <button type="button" class="btn btn-small" data-act="assign">Gán</button>
                <button type="button" class="btn btn-small btn-ghost" data-act="ignore">Bỏ qua</button>
              </div>
            </div>`).join('')}
        </div>` : ''}
        ${recent.length ? `<details><summary class="small">Giao dịch SePay gần đây</summary>
          <div class="stack" style="margin-top:8px">${recent.map((x) => `<div class="small">${esc(x.date || fmtTime(x.at))} · <b>${esc(fmtMoney(x.amount))}</b> · ${esc(x.content || '')}
            · <span class="${x.status === 'matched' ? '' : 'muted'}">${x.status === 'matched' ? `→ ${esc((regById(x.regId)?.playerCodes || x.codes || []).join(', '))}` : x.status === 'ignored' ? 'đã bỏ qua' : 'chưa khớp'}</span></div>`).join('')}</div></details>`
          : '<p class="muted small" style="margin:0">Chưa có giao dịch SePay nào. Khi VĐV chuyển khoản đúng nội dung, hồ sơ tự chuyển sang “Đã đóng phí”.</p>'}
        ${session.demo ? `<details><summary class="small">Demo: giả lập tiền vào (như SePay báo)</summary>
          <div class="row gap" style="margin-top:8px"><input name="demo-content" placeholder="Nội dung, vd VBN DNN0001 DNN0002" style="flex:1;min-width:180px">
            <input name="demo-amount" type="number" inputmode="numeric" placeholder="Số tiền" style="max-width:130px">
            <button type="button" class="btn btn-small" data-act="demo-in">Giả lập</button></div></details>` : ''}
      </section>`;
  }

  function payModal(reg) {
    const p = pay(reg);
    const by = session.user?.name || session.user?.email || 'BTC';
    const { el: body, close } = openModal(`Lệ phí ${reg.playerCodes.join(' – ')}`, `
      <div class="stack">
        <div class="pay-rows">
          <div class="pay-row"><span class="muted small">Phải đóng</span><b>${esc(fmtMoney(p.due))}</b><span></span></div>
          <div class="pay-row"><span class="muted small">Đã nhận</span><b>${esc(fmtMoney(p.amount) || '0 đ')}</b><span class="pill ${p.status === 'paid' ? 'pill-ok' : p.status === 'partial' ? 'pill-warn' : 'pill-red'}">${esc(PAY_STATUS[p.status])}</span></div>
          ${p.remaining ? `<div class="pay-row"><span class="muted small">Còn thiếu</span><b>${esc(fmtMoney(p.remaining))}</b><span></span></div>` : ''}
        </div>
        ${p.txns.length ? `<div class="stack"><b class="small">Các lần ghi nhận</b>${p.txns.slice().reverse().map((t) => `
          <div class="small">${esc(fmtTime(t.at))} · <b>${esc(t.amount >= 0 ? fmtMoney(t.amount) || '0 đ' : `-${fmtMoney(-t.amount)}`)}</b> · ${t.source === 'sepay' ? 'SePay' : `BTC${t.by ? ` (${esc(t.by)})` : ''}`}${t.content ? ` · ${esc(t.content)}` : ''}</div>`).join('')}</div>` : '<p class="muted small" style="margin:0">Chưa có lần chuyển khoản nào được ghi nhận.</p>'}
        <label class="check"><input type="checkbox" name="autoconfirm" ${reg.status === 'confirmed' ? 'disabled' : 'checked'}><span>Đủ tiền thì chuyển hồ sơ sang “Đã xác nhận tham gia”</span></label>
        ${p.status !== 'paid' ? `<button class="btn btn-ok btn-block" data-pay-act="full">${icon('check')} Đã nhận đủ ${esc(fmtMoney(p.due))}</button>` : ''}
        <label class="field"><span class="field-label">Tổng số tiền đã nhận (đồng)</span>
          <input name="received" type="number" inputmode="numeric" min="0" step="1000" value="${p.amount}"></label>
        <label class="field"><span class="field-label">Ghi chú (không bắt buộc)</span><input name="note" maxlength="120" placeholder="Ví dụ: đóng tiền mặt tại sân"></label>
        <button class="btn btn-ghost btn-block" data-pay-act="set">Lưu số tiền</button>
      </div>`);
    body.addEventListener('click', async (e) => {
      const a = e.target.closest('[data-pay-act]')?.dataset.payAct;
      if (!a) return;
      const cur = regById(reg.id) || reg;
      const amount = a === 'full' ? pay(cur).due : Number(body.querySelector('[name=received]').value) || 0;
      const note = body.querySelector('[name=note]').value.trim();
      const { payment, confirm } = setReceived(cur, settings, amount, by, note);
      try {
        await savePayment(cur, payment, confirm && body.querySelector('[name=autoconfirm]').checked);
        close();
        toast(`Đã cập nhật lệ phí ${cur.playerCodes.join(', ')}.`);
      } catch (err) { toast(err.message, 'error'); }
    });
  }

  async function assignLog(logId, codeText) {
    const log = payments.find((x) => x.id === logId);
    if (!log) return;
    const code = extractCodes(codeText)[0] || String(codeText || '').trim().toUpperCase();
    const reg = regByCode(code);
    if (!reg) { toast(`Không tìm thấy hồ sơ có mã ${code || '(trống)'}.`, 'error'); return; }
    const by = session.user?.name || session.user?.email || 'BTC';
    const { payment, confirm, duplicate } = applyTransfer(reg, settings, {
      id: log.id, amount: log.amount, source: 'sepay', ref: log.ref || '', content: log.content || '', at: Date.now(), by,
    });
    if (!duplicate) await savePayment(reg, payment, confirm);
    await updatePaymentLog(log.id, { status: 'matched', regId: reg.id, codes: reg.playerCodes, assignedBy: by });
    toast(`Đã gán ${fmtMoney(log.amount)} cho ${reg.playerCodes.join(', ')}.`);
  }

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
      const payOf = feeOn() ? pay : null;
      const rows = f.mode === 'team' ? teamRows(teams, checkins, payOf) : playerRows(players, checkins, payOf);
      downloadBlob(new Blob([toCsv(rows)], { type: 'text/csv;charset=utf-8' }), `VDV-${f.mode === 'team' ? 'doi' : 'vdv'}-${stamp()}.csv`);
    } else {
      try {
        const payOf = feeOn() ? pay : null;
        const blob = await xlsxBlob({ 'VĐV': playerRows(players, checkins, payOf), 'Đội': teamRows(teams, checkins, payOf) });
        downloadBlob(blob, `VDV-${stamp()}.xlsx`);
      } catch (err) { toast(err.message, 'error'); }
    }
  }

  el.addEventListener('input', (e) => {
    if (e.target.name === 'q') { f.q = e.target.value; limit = PAGE; draw(); }
  });
  el.addEventListener('change', (e) => {
    if (['cat', 'status', 'checkin', 'pay'].includes(e.target.name)) { f[e.target.name] = e.target.value; limit = PAGE; draw(); }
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
    if (act === 'ledger') {
      btn.disabled = true;
      try {
        const all = await listAllPayments();
        downloadBlob(await xlsxBlob(ledgerSheets(all, regs, settings)), `So-thu-le-phi-${stamp()}.xlsx`);
      } catch (err) { console.error(err); toast(`Chưa xuất được: ${err.message}`, 'error'); } finally { btn.disabled = false; }
      return;
    }
    if (act === 'pay-filter') { f.pay = f.pay === btn.dataset.pay ? '' : btn.dataset.pay; limit = PAGE; draw(); return; }
    if (act === 'assign' || act === 'ignore') {
      const row = btn.closest('[data-log]');
      btn.disabled = true;
      try {
        if (act === 'assign') await assignLog(row.dataset.log, row.querySelector('[name=assign]').value);
        else if (window.confirm('Bỏ qua giao dịch này? (không cộng vào hồ sơ nào)')) await updatePaymentLog(row.dataset.log, { status: 'ignored' });
      } catch (err) { toast(err.message, 'error'); } finally { btn.disabled = false; }
      return;
    }
    if (act === 'demo-in') {
      const content = el.querySelector('[name=demo-content]').value;
      const amount = el.querySelector('[name=demo-amount]').value;
      const log = await demoIncomingTransfer({ content, amount });
      toast(log.regId ? `Đã khớp ${log.codes.join(', ')}.` : 'Giao dịch chưa khớp hồ sơ nào.');
      return;
    }
    const item = btn.closest('[data-reg]');
    const reg = item && regById(item.dataset.reg);
    if (!reg) return;
    btn.disabled = true;
    try {
      if (act === 'confirm') { await updateRegistration(reg, { status: 'confirmed' }); toast(`Đã xác nhận ${reg.playerCodes.join(', ')}.`); }
      if (act === 'unconfirm') await updateRegistration(reg, { status: 'received' });
      if (act === 'edit') editModal(reg);
      if (act === 'pay') payModal(reg);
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
    watchSettings((s) => { settings = s; draw(); }),
    watchRegistrations((r) => { regs = r; draw(); }),
    watchCheckins((c) => { checkins = c; draw(); }),
  ];
  if (isAdmin()) stops.push(watchPayments((list, err) => { payments = list || []; paymentsError = err || null; draw(); }));
  draw();
  return () => stops.forEach((s) => s());
}
