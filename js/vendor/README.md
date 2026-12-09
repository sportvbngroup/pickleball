# Thư viện bên thứ ba

- `bg-removal.js`: bản đóng gói (esbuild) của [@imgly/background-removal](https://github.com/imgly/background-removal-js) 1.4.5 cùng onnxruntime-web 1.17.3, lodash, ndarray, zod.
  Dùng để tách nền ảnh VĐV ngay trên trình duyệt. Giấy phép **AGPL-3.0** (onnxruntime-web: MIT). Mã nguồn web này công khai tại https://github.com/thanhtam1028/pickleball.
  Bộ mô hình (~44 MB) và tệp WebAssembly tải từ `staticimgly.com/@imgly/background-removal-data/1.4.5/dist/` (dự phòng: jsDelivr).

Đóng gói lại:

```sh
npm i @imgly/background-removal@1.4.5 esbuild
echo "export { removeBackground } from '@imgly/background-removal';" > entry.js
npx esbuild entry.js --bundle --format=esm --minify --platform=browser --outfile=bg-removal.js
```
