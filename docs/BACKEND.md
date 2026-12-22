# Backend Cloudflare (chưa viết)

Stack đã chọn: Cloudflare. Gợi ý:
- **Pages** host `web/` (static).
- **Workers** (Hono hoặc itty-router) làm API, **D1** lưu check-in, **R2** lưu ảnh, **Turnstile** chống spam đăng ký/upload.
- Đăng nhập: email magic link hoặc OAuth Google (Workers + cookie session HttpOnly). Không dùng admin.

## Thay thế trong index.html
Hàm `connect()` / `subscribe()` / các hàm ghi (`submit`, `saveField`, `removeCheckin`, `wipeAll`, `exportData`) đang gọi:
- `user.me()` -> `GET /api/me` (id, name, avatar)
- `db.collection('data/users/<uid>')`: onSnapshot / doc.set / update / delete -> `GET /api/checkins`, `PUT /api/checkins/:key`, `PATCH`, `DELETE`, `DELETE /api/me/data`
- `assets.upload(blob)` -> `POST /api/photos` (lưu R2, trả `id`); ảnh hiển thị qua `GET /api/photos/:id` **có kiểm tra chủ sở hữu** (đang là `/_blob/<id>`)
- `downloads.save({filename,data})` -> tạo Blob + `<a download>`

Giữ nguyên hình dạng bản ghi để UI không đổi.

## D1 schema gợi ý
```sql
CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT UNIQUE, name TEXT, created_at TEXT, consent_v TEXT, consent_at TEXT);
CREATE TABLE checkins(user_id TEXT, key TEXT, asset_id TEXT, checked_at TEXT, taken_at TEXT, gps TEXT, rating INT, note TEXT, prov TEXT, dname TEXT,
  PRIMARY KEY(user_id,key));
CREATE INDEX ck_user ON checkins(user_id);
```

## Yêu cầu bảo mật / pháp lý
- Ảnh riêng tư mặc định; URL ảnh phải xác thực chủ sở hữu (hoặc signed URL ngắn hạn).
- Giới hạn: <=1 MB/ảnh sau nén, loại MIME image/jpeg, rate limit theo user.
- Xóa tài khoản/dữ liệu phải xóa cả object R2 và bản sao lưu theo `{{days}}` ngày trong Chính sách.
- Không lưu lat/lon, chỉ lưu nhãn gps. EXIF đã bị bỏ ở client; kiểm tra lại ở server.
- Điền placeholder trong DOCS (`{{op}}`, `{{mail}}`, `{{days}}`) và cho luật sư rà trước khi mở công khai.
