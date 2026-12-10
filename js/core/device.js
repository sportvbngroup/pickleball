// Nhận biết trình duyệt trong app (Zalo, Facebook, Messenger, Instagram, TikTok…).
// Các trình duyệt này thường không cho tải file bằng nút "Tải", nên phải hướng dẫn nhấn giữ ảnh hoặc mở bằng Chrome/Safari.
const UA = () => (typeof navigator === 'undefined' ? '' : navigator.userAgent || '');

export function inAppBrowser(ua = UA()) {
  return /Zalo|FBAN|FBAV|FB_IAB|FBIOS|Instagram|Messenger|Line\/|TikTok|musical_ly|BytedanceWebview|Snapchat|Twitter|KAKAOTALK|; wv\)/i.test(ua);
}

export const isAndroid = (ua = UA()) => /Android/i.test(ua);
export const isIOS = (ua = UA()) => /iPhone|iPad|iPod/i.test(ua);

/** Link mở trang hiện tại bằng Chrome trên Android, giữ đường dẫn sau dấu # qua tham số ?go=. */
export function chromeIntentUrl(hashPath, loc = location) {
  const target = `${loc.host}${loc.pathname}?go=${encodeURIComponent(hashPath)}`;
  return `intent://${target}#Intent;scheme=https;package=com.android.chrome;S.browser_fallback_url=${encodeURIComponent(`https://${target}`)};end`;
}
