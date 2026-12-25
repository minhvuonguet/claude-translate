# Claude dịch

Extension Chrome dịch văn bản, cả trang web và chữ trong ảnh bằng **Claude Code đang đăng nhập trên máy bạn**. Không cần API key, không qua Google Dịch.

> Hiện chỉ cài được trên **macOS**.

## Tính năng

- **Dịch đoạn chọn:** bôi đen rồi bấm nút **Dịch**. Đoạn ngắn mất khoảng 1,5–3 giây.
- **Dịch cả trang:** giữ nguyên link và code, cuộn tới đâu dịch tới đó, bấm lần nữa để về bản gốc.
- **Dịch chữ trong ảnh:** bản dịch đè đúng chỗ chữ gốc, dùng được cả với ảnh dài kiểu webtoon. Mỗi ảnh khoảng 4–6 giây.
- **Dịch một vùng màn hình:** kéo chuột chọn vùng, dùng cho video, canvas hoặc ảnh không bấm chuột phải được.
- **Xem song song:** hiện cả bản gốc lẫn bản dịch, trên trang và trên ảnh.
- **11 ngôn ngữ đích:** đổi ngay trên khung dịch.
- **Chọn model riêng:** Haiku, Sonnet hoặc Opus cho từng việc: dịch đoạn chọn, dịch trang, dịch ảnh.

## Cần có

- macOS và Google Chrome
- [Claude Code](https://code.claude.com/docs) đã cài và đăng nhập. Mở Terminal, gõ `claude`, hỏi thử một câu thấy trả lời là được.
- `python3` của macOS. Nếu chưa có, chạy `xcode-select --install`.

## Cài đặt

**1. Tải mã nguồn** vào một chỗ cố định, vì Chrome chạy trực tiếp từ thư mục này:

```bash
cd ~
git clone https://github.com/minhvuonguet/claude-translate.git
```

Không dùng git thì bấm **Code → Download ZIP** trên trang này rồi giải nén. Thư mục khi đó tên là `claude-translate-main`.

**2. Đăng ký cầu nối** giữa Chrome và lệnh `claude`:

```bash
cd ~/claude-translate
bash install.sh
```

**3. Nạp extension vào Chrome:**

1. Mở `chrome://extensions`.
2. Bật **Developer mode** ở góc trên bên phải.
3. Bấm **Load unpacked**, chọn thư mục `extension` nằm trong thư mục vừa tải.

**4. Thử:** bấm biểu tượng extension, gõ một câu rồi bấm **Dịch**. Các tab mở từ trước cần tải lại trang.

## Cách dùng

| Việc | Cách làm |
|---|---|
| Dịch đoạn chọn | Bôi đen rồi bấm nút **Dịch**, hoặc `Option+T` |
| Dịch cả trang / về bản gốc | `Option+A` |
| Dịch chữ trong ảnh | Chuột phải vào ảnh → **Claude dịch** → **Dịch chữ trong ảnh này** |
| Dịch một vùng màn hình | `Option+S` rồi kéo chuột |
| Hiện cả gốc và dịch | Bấm **Song song** trên thanh dịch |
| Đổi ngôn ngữ mặc định, đổi model | Bấm biểu tượng extension |

Thanh công cụ che nội dung thì nắm và kéo đi chỗ khác. Đổi phím tắt ở `chrome://extensions/shortcuts`.

## Khi gặp lỗi

| Hiện tượng | Cách xử lý |
|---|---|
| Báo mất kết nối với Claude | Chạy lại `bash install.sh`, rồi bấm nút tải lại của extension ở `chrome://extensions` |
| Vẫn mất kết nối, và bạn tải bằng ZIP | Trong thư mục đã giải nén, chạy `xattr -dr com.apple.quarantine .` rồi thử lại |
| Báo hết phiên đăng nhập | Mở Terminal, chạy `claude`, gõ `/login` |
| Vừa chuyển thư mục đi chỗ khác | Chạy lại `bash install.sh` và nạp lại extension |

## Quyền riêng tư và hạn mức

- Nội dung chỉ được gửi tới Claude khi bạn bấm dịch.
- Mỗi lần dịch tính vào hạn mức Claude của bạn. Dịch cả trang và dịch ảnh tốn nhiều hơn dịch đoạn chọn.
- Không chạy được trên trang `chrome://`, Chrome Web Store và trình xem PDF của Chrome.

## Cập nhật và gỡ

- **Cập nhật:** trong thư mục, chạy `git checkout host/host.py && git pull && bash install.sh`, rồi bấm nút tải lại của extension ở `chrome://extensions`.
- **Gỡ:** chạy `bash install.sh --uninstall`, rồi xoá extension trong Chrome.

## Cách hoạt động

```
Trang web (content.js) → background.js → native messaging → host/host.py → claude -p
```

`host.py` do Chrome tự bật khi cần và không mở cổng mạng nào. Lệnh `claude` chạy với toàn bộ công cụ bị tắt và không lưu phiên.

---

Đây là dự án cá nhân, không phải sản phẩm của Anthropic.
