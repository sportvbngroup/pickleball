import { esc, fmtTime } from '../dom.js';
import { session } from '../firebase.js';
import { demoOutbox } from '../store.js';

// Hộp thư giả lập ở chế độ demo: xem nội dung email hệ thống “đã gửi”.
export function render(el) {
  if (!session.demo) {
    el.innerHTML = '<div class="container"><div class="card">Hộp thư demo chỉ có ở chế độ demo. Ở chế độ thật, thư nằm trong mục Đã gửi của Gmail chạy Apps Script.</div></div>';
    return null;
  }
  const list = demoOutbox();
  el.innerHTML = `
    <div class="container narrow stack">
      <h1>Hộp thư demo</h1>
      <p class="muted small">${list.length} thư gần nhất. Ở chế độ thật, các thư này gửi từ Gmail qua Apps Script.</p>
      ${list.map((m, i) => `
        <details class="card" ${i === 0 ? 'open' : ''}>
          <summary><b>${esc(m.subject)}</b><br><span class="small muted">Tới ${esc(m.to)} · ${esc(fmtTime(m.at))}</span></summary>
          <iframe class="mail-preview" title="Nội dung thư" sandbox style="width:100%;height:520px;margin-top:10px" srcdoc="${esc(m.html)}"></iframe>
        </details>`).join('') || '<p class="muted">Chưa có thư nào.</p>'}
    </div>`;
  return null;
}
