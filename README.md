# Tripmap

Web app: bản đồ Việt Nam (kèm Hoàng Sa, Trường Sa) để check-in đủ các tỉnh thành bằng ảnh. Người dùng tải ảnh lên để "mở khóa" tỉnh/huyện, theo dõi tiến độ, nhận huy hiệu, xuất ảnh bản đồ.

## Trạng thái hiện tại
`web/index.html` là **prototype chạy được, 1 file** (vanilla JS, không build step, không framework). Nó đang chạy trên runtime của claude.ai Artifacts nên lưu trữ/đăng nhập đi qua `window.claude.use('db' | 'user' | 'assets' | 'downloads')`. **Việc cần làm: thay lớp đó bằng Cloudflare** (xem `docs/BACKEND.md`). Phần UI/bản đồ giữ nguyên.

Chạy thử local: `python3 -m http.server -d web 8000`. Khi không có `window.claude`, app tự vào chế độ khách (dữ liệu mẫu, không lưu).

## Tính năng
- 2 chế độ bản đồ: **63 tỉnh (cũ)** và **34 tỉnh (từ 2025)**. Check-in lưu theo tỉnh cũ; chế độ 34 tự suy ra (tỉnh gộp mở khóa nếu bất kỳ tỉnh cũ nào đã check-in).
- Chế độ 63 có thêm **cấp huyện** (687 quận huyện, nút Tỉnh | Huyện). Check-in huyện thì tỉnh tự mở khóa.
- Hoàng Sa, Trường Sa: 2 mục đặc biệt (khung đứt nét ôm sát các đảo), không tính vào tổng 63/34.
- Tải ảnh -> nén client (<=1600px JPEG, bỏ EXIF) -> đọc GPS từ EXIF (không bắt buộc, chỉ gắn nhãn khớp/lệch). **Không lưu lat/lon.**
- Đánh giá sao, ghi chú, xem/xóa từng check-in, tiến độ theo vùng, huy hiệu, mục tiêu gần nhất, dòng thời gian, tìm kiếm/lọc.
- Xuất ảnh PNG bản đồ, xuất JSON dữ liệu cá nhân, xóa toàn bộ dữ liệu.
- Quyền riêng tư + Điều khoản (overlay trong app, **bản nháp**, placeholder `{{op}}`, `{{mail}}`, `{{days}}` cần điền; cần luật sư rà: Nghị định 13/2023, Luật Bảo vệ dữ liệu cá nhân 2025). Bắt buộc tick đồng ý trước khi tải ảnh đầu tiên (`_consent {v, at}`).
- Không có admin kiểm duyệt: ảnh mặc định chỉ chủ tài khoản xem.

## Dữ liệu bản đồ (`web/*.json`)
- `vn63.json`: `{viewBox, provinces[{id,name,region,city,path,cx,cy,bbox}], islands[...]}`. `id` là slug (vd `da-nang`).
- `vn34.json`: như trên, thêm `parts` (slug tỉnh cũ) và `partNames`.
- `vn63d.json`: `{units[{id,name,type,p,path,cx,cy,bbox,names?}], provs{slug:{path,bbox,n}}}`. 687 đơn vị; `p` là slug tỉnh. Trong app id huyện thành `d-<id>`.
- Phép chiếu: `x=(lon-102)*cos(15.5°)*60`, `y=(24-lat)*60`.
- Nguồn: Free-GIS-Data (Nguyễn Duy Liêm), geoBoundaries ADM2 (CC BY 4.0, **bắt buộc ghi nguồn**), dvhcvn/data (tên chính thức 3/2025). Ghi nguồn đã có ở footer.
- `tools/` là script sinh dữ liệu (cần tải nguồn về, đường dẫn trong script phải sửa). Không cần chạy lại nếu chỉ code web.

### Điểm cần kiểm tra dữ liệu huyện
Ranh giới ~2019 ghép với danh sách tên 3/2025. 7 ô gộp 2 đơn vị (Kỳ Anh, Duyên Hải, Long Mỹ, Lục Ngạn+Chũ, Sa Thầy+Ia H'Drai, Bù Gia Mập+Phú Riềng, Thuận Hóa+Phú Xuân), Thủ Đức gộp từ Q2/Q9/Thủ Đức. Lộc Hà gán vào Thạch Hà, Nam Đông gán vào Phú Lộc (theo đường biên dài nhất, chưa xác minh).

## Mô hình dữ liệu check-in
Key: slug tỉnh cũ (`da-nang`), `hoang-sa`/`truong-sa`, huyện `d-<id>`, tỉnh mới gộp ở chế độ 34 `n-<id>`.
```
{ assetId, checkedAt, takenAt, gps: 'in'|'out'|'none'|'skip', rating, note, prov?, dname? }
```
Huyện lưu thêm `prov` (slug tỉnh) để suy ra tỉnh mà không cần tải `vn63d.json`.
`data()` trong index.html là nơi suy ra bản ghi hiệu lực theo chế độ/cấp.

## Kiểm thử
`tools/e2e_playwright.py` (Playwright, mock `window.claude`) chạy từ thư mục gốc dự án, cần chỉnh đường dẫn.
