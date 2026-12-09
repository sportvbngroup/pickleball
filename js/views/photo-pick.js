// Chọn ảnh VĐV: khung BTC thiết kế thì mở trình đặt ảnh vào khung (có tách nền), còn lại dùng khung cắt 4:5 cũ.
import { openCropper } from './cropper.js';
import { openFramePhoto } from './frame-editor.js';
import { getAsset } from '../store.js';

export function pickPlayerPhoto(file, { settings, category, size, idx, partner = '', title }) {
  if (settings?.posterMode === 'frame') {
    return openFramePhoto(file, { category, size, idx, partner, title, getAsset, cutout: settings.posterCutout === true });
  }
  return openCropper(file, title);
}
