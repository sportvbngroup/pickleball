import { esc, icon, toast, fmtTime, fmtMoney } from '../dom.js';
import { isAdmin } from '../firebase.js';
import { watchRegistrations, watchCheckins, watchSettings, checkIn, undoCheckIn } from '../store.js';
import { PAY_STATUS, paymentInfo } from '../core/payment.js';
import { categoryName, REG_STATUS } from '../core/settings.js';
import { extractCode } from '../core/registration.js';
import { flattenPlayers, playerMatches } from '../core/stats.js';
import { loadScript, JSQR_LIB } from '../lib-loader.js';

export function render(el, { params }) {
  let regs = [];
  let checkins = {};
  let loaded = false;
  let code = params.id ? extractCode(params.id) || params.id.toUpperCase() : '';
  let q = '';
  let busy = false;
  let justDone = null;
  let scanning = false;
  let stream = null;
  let raf = 0;
  let scanMsg = '';
  let settings = null;

  const findPlayer = (c) => flattenPlayers(regs).find((p) => p.code === c);

  function cardHtml() {
    if (!code) return '';
    if (!loaded) return '<p class="muted">Đang tải danh sách…</p>';
    const p = findPlayer(code);
    if (!p) return `<div class="checkin-card already"><div class="checkin-big">Không tìm thấy mã ${esc(code)}</div><p class="muted">Kiểm tra lại mã hoặc tra cứu bằng tên, số điện thoại.</p></div>`;
    const ci = checkins[p.code];
    const fresh = justDone === p.code;
    const confirmed = p.reg.status === 'confirmed';
    const partnerCi = p.partner ? checkins[p.partner.code] : null;
    const fee = settings && Number(settings.feePerPlayer) > 0 ? paymentInfo(p.reg, settings) : null;
    return `
      <div class="checkin-card ${ci ? (fresh ? 'done' : 'already') : ''}">
        <div class="row-between"><span class="code-tag" style="font-size:1.3rem">${esc(p.code)}</span><span class="pill pill-red">${esc(categoryName(p.reg.category))}</span></div>
        <div class="checkin-big" style="margin:6px 0">${esc(p.name)}</div>
        <dl class="kv">
          ${p.partner ? `<dt>Đồng đội</dt><dd>${esc(p.partner.name)} (${esc(p.partner.code)}) · ${partnerCi ? `đã check-in ${esc(fmtTime(partnerCi.at, false))}` : 'chưa check-in'}</dd>` : ''}
          <dt>Đăng ký</dt><dd><span class="pill ${confirmed ? 'pill-ok' : 'pill-warn'}">${esc(REG_STATUS[p.reg.status] || p.reg.status)}</span></dd>
          ${fee ? `<dt>Lệ phí</dt><dd><span class="pill ${fee.status === 'paid' ? 'pill-ok' : fee.status === 'partial' ? 'pill-warn' : 'pill-red'}">${esc(PAY_STATUS[fee.status])}</span>${fee.status !== 'paid' ? ` <span class="small">còn thiếu ${esc(fmtMoney(fee.remaining))}</span>` : ''}</dd>` : ''}
          <dt>SĐT</dt><dd>${esc(p.phone)}</dd>
        </dl>
        ${!confirmed && !ci ? '<p class="note small" style="margin-top:10px">Hồ sơ chưa được BTC xác nhận tham gia. Kiểm tra với BTC trước khi check-in.</p>' : ''}
        ${fee && fee.status !== 'paid' && !ci ? `<p class="note small" style="margin-top:10px">${p.partner ? 'Đôi này' : 'VĐV này'} chưa đóng đủ lệ phí (còn ${esc(fmtMoney(fee.remaining))}). Thu tiền hoặc báo BTC trước khi check-in.</p>` : ''}
        <div style="margin-top:14px">
          ${ci
            ? `<div class="${fresh ? 'okbox' : 'note'}" style="${fresh ? '' : 'background:var(--warn-soft);color:var(--warn)'}">${icon('check')} ${fresh ? 'Check-in thành công' : 'Đã check-in'} lúc ${esc(fmtTime(ci.at))}${ci.byName ? ` · ${esc(ci.byName)}` : ''}</div>
               ${isAdmin() ? '<button class="btn btn-small btn-ghost" data-act="undo" style="margin-top:8px">Huỷ check-in (sửa thao tác nhầm)</button>' : ''}`
            : `<button class="btn btn-lg btn-block btn-ok" data-act="checkin" ${busy ? 'disabled' : ''}>${busy ? 'Đang ghi…' : `${icon('check')} Xác nhận check-in`}</button>`}
        </div>
      </div>
      <div class="grid-2" style="margin-top:12px">
        <button class="btn btn-block" data-act="scan">${icon('scan')} Quét mã tiếp</button>
        <button class="btn btn-block btn-ghost" data-act="clear">Tra cứu khác</button>
      </div>`;
  }

  function resultsHtml() {
    if (code || q.trim().length < 2) return '';
    const list = flattenPlayers(regs).filter((p) => playerMatches(p, q)).slice(0, 20);
    if (!list.length) return '<p class="muted">Không có VĐV phù hợp.</p>';
    return `<div class="list">${list.map((p) => `
      <button class="result-row" data-pick="${esc(p.code)}">
        <span><b>${esc(p.name)}</b><br><span class="small muted">${esc(p.code)} · ${esc(categoryName(p.reg.category))} · ${esc(p.phone)}</span></span>
        ${checkins[p.code] ? `<span class="pill pill-ok">${icon('check')} ${esc(fmtTime(checkins[p.code].at, false))}</span>` : '<span class="pill">Chưa</span>'}
      </button>`).join('')}</div>`;
  }

  function draw() {
    const focus = document.activeElement?.name === 'q';
    const total = flattenPlayers(regs).length;
    const done = Object.keys(checkins).length;
    el.innerHTML = `
      <div class="container narrow stack">
        <div class="row-between"><h1>Check-in</h1><span class="pill pill-navy">${done}/${total} VĐV</span></div>
        <div class="scan-box ${scanning ? '' : 'hidden'}"><video playsinline muted></video></div>
        ${scanning ? `<p class="center muted small">${esc(scanMsg || 'Đưa mã QR của VĐV vào khung.')}</p>
          <button class="btn btn-ghost btn-block" data-act="stop">Tắt camera</button>` : ''}
        ${!scanning && !code ? `<button class="btn btn-lg btn-block" data-act="scan">${icon('camera')} Quét mã QR</button>` : ''}
        ${!scanning && !code ? `<input type="search" name="q" value="${esc(q)}" placeholder="Hoặc nhập mã (DN-0001), tên, số điện thoại" aria-label="Tra cứu VĐV" autocomplete="off">` : ''}
        ${cardHtml()}
        ${resultsHtml()}
      </div>`;
    if (scanning) {
      const video = el.querySelector('video');
      if (stream && video.srcObject !== stream) { video.srcObject = stream; video.play().catch(() => {}); }
    }
    if (focus) {
      const inp = el.querySelector('[name=q]');
      if (inp) { inp.focus(); inp.setSelectionRange(inp.value.length, inp.value.length); }
    }
  }

  function select(c) {
    code = c;
    justDone = null;
    q = '';
    history.replaceState(null, '', `#/checkin/${c}`);
    draw();
  }

  function stopScan() {
    scanning = false;
    cancelAnimationFrame(raf);
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  }

  async function startScan() {
    code = '';
    justDone = null;
    history.replaceState(null, '', '#/checkin');
    scanMsg = '';
    if (!navigator.mediaDevices?.getUserMedia) { toast('Máy không hỗ trợ camera trên trình duyệt. Hãy nhập mã hoặc dùng app Camera quét QR.', 'error'); return; }
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
    } catch {
      toast('Chưa mở được camera. Cho phép trình duyệt dùng camera rồi thử lại.', 'error');
      return;
    }
    scanning = true;
    draw();
    let detector = null;
    if ('BarcodeDetector' in window) {
      try { detector = new window.BarcodeDetector({ formats: ['qr_code'] }); } catch { detector = null; }
    }
    let jsQR = null;
    if (!detector) {
      try { jsQR = await loadScript(JSQR_LIB, 'jsQR'); } catch (err) { scanMsg = err.message; draw(); return; }
    }
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    let last = 0;
    const tick = async (t) => {
      if (!scanning) return;
      raf = requestAnimationFrame(tick);
      if (t - last < 180) return;
      last = t;
      const video = el.querySelector('video');
      if (!video || video.readyState < 2) return;
      let text = null;
      try {
        if (detector) {
          const codes = await detector.detect(video);
          text = codes[0]?.rawValue || null;
        } else {
          const w = 480;
          const h = Math.round((video.videoHeight / video.videoWidth) * w) || 480;
          canvas.width = w;
          canvas.height = h;
          ctx.drawImage(video, 0, 0, w, h);
          text = jsQR(ctx.getImageData(0, 0, w, h).data, w, h, { inversionAttempts: 'dontInvert' })?.data || null;
        }
      } catch { /* khung hình lỗi, bỏ qua */ }
      if (!text || !scanning) return;
      const c = extractCode(text);
      if (!c) { scanMsg = 'Mã QR này không phải mã VĐV của giải.'; el.querySelector('.scan-box + p')?.replaceChildren(scanMsg); return; }
      navigator.vibrate?.(80);
      stopScan();
      select(c);
    };
    raf = requestAnimationFrame(tick);
  }

  el.addEventListener('input', (e) => { if (e.target.name === 'q') { q = e.target.value; const c = extractCode(q); if (c && findPlayer(c)) select(c); else draw(); } });
  el.addEventListener('click', async (e) => {
    const pick = e.target.closest('[data-pick]')?.dataset.pick;
    if (pick) { select(pick); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'scan') startScan();
    if (act === 'stop') { stopScan(); draw(); }
    if (act === 'clear') { code = ''; justDone = null; history.replaceState(null, '', '#/checkin'); draw(); el.querySelector('[name=q]')?.focus(); }
    if (act === 'checkin' && !busy) {
      const p = findPlayer(code);
      if (!p) return;
      busy = true;
      draw();
      try {
        const res = await checkIn(p.code, p.reg.id, p.name);
        if (res.ok) { justDone = p.code; checkins = { ...checkins, [p.code]: res.record }; navigator.vibrate?.([60, 40, 60]); } else toast(`${p.name} đã check-in trước đó.`, 'error');
      } catch (err) {
        toast(err.message, 'error');
      } finally {
        busy = false;
        draw();
      }
    }
    if (act === 'undo' && window.confirm(`Huỷ lượt check-in của ${code}?`)) {
      try { await undoCheckIn(code); justDone = null; toast('Đã huỷ check-in.'); } catch (err) { toast(err.message, 'error'); }
    }
  });

  const stops = [
    watchRegistrations((r) => { regs = r; loaded = true; draw(); }),
    watchCheckins((c) => { checkins = c; draw(); }),
    watchSettings((x) => { settings = x; draw(); }),
  ];
  draw();
  return () => { stopScan(); stops.forEach((s) => s()); };
}
