// Đọc nhanh dữ liệu công khai qua Firestore REST (một lần gọi HTTP, không cần tải bộ Firebase ~200 KB).
// Dùng cho trang chủ lúc mới mở; bộ Firebase vẫn tải song song để cập nhật trực tiếp và cho các thao tác ghi.

/** Đổi một giá trị kiểu Firestore REST ({stringValue: ...}) sang giá trị JS thường. */
export function decodeValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return v.booleanValue;
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(decodeValue);
  if ('mapValue' in v) return decodeFields(v.mapValue.fields);
  return null;
}

export function decodeFields(fields) {
  const out = {};
  Object.entries(fields || {}).forEach(([k, val]) => { out[k] = decodeValue(val); });
  return out;
}

/** Đọc một tài liệu công khai. Trả về null nếu không có; ném lỗi khi mạng hoặc máy chủ lỗi. */
export async function restGet(config, path, { timeoutMs = 8000 } = {}) {
  const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(config.projectId)}/databases/(default)/documents/${path}?key=${encodeURIComponent(config.apiKey)}`;
  const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), timeoutMs) : null;
  try {
    const res = await fetch(url, { signal: ctrl?.signal, credentials: 'omit' });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`REST ${res.status}`);
    const doc = await res.json();
    return decodeFields(doc.fields);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
