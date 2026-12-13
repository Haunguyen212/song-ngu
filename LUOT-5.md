# Song Ngữ 1.4.0 · Luyện TOPIK

Đề tích hợp là đề tự soạn theo mẫu TOPIK I, gồm 10 câu Nghe và 10 câu Đọc. Nó có thời lượng gợi ý 8 và 12 phút. Khi làm toàn bộ đề có tính giờ, app đếm chung 20 phút. Kết quả quy đổi cung cấp mốc tham khảo. Quy mô và độ khó của đề mẫu cần được đối chiếu thêm trước khi dùng để ước lượng trình độ.

## Nhập đề JSON

1. Mở Luyện TOPIK từ Trang chủ rồi mở phần Cấu trúc TOPIK trên giấy và nhập đề.
2. Tải topik-template.json để xem đề mẫu có đủ Nghe, Đọc và Viết. Chọn tệp đó bằng ô Nhập đề TOPIK từ tệp.
3. Chọn đề vừa nhập. Có thể luyện toàn bộ, chọn một kỹ năng hoặc chủ đề, và bật hay tắt tính giờ.

Tệp có format song-ngu-topik, version 1, title, level I hoặc II và sections. Mỗi phần có skill listen, read hoặc write, minutes và questions. Câu gồm topic, prompt và explanation. Câu Nghe có script. Câu Đọc có thể dùng passage. Hai kỹ năng này cần bốn choices khác nhau, answer khớp một lựa chọn và có thể có points. Câu Viết cần sample và rubric. Giữ audio là null để dùng giọng máy. Nếu bạn quản lý mã nguồn, có thể đặt audio theo dạng ./audio/ten-tep.mp3 và thêm tệp vào danh sách ngoại tuyến của Service Worker.

Đề nhập, bài đang làm và lịch sử tổng quan lưu trong bộ nhớ trên trình duyệt. Giữ tệp đề gốc trong ứng dụng Tệp. Bản sao lưu cá nhân hiện có lưu dữ liệu học trước mục TOPIK. Trong bản này, xem lời giải và thời gian từng câu ngay sau khi nộp. Phần lịch sử lưu điểm tổng quan qua 20 lượt gần nhất.

## Tệp bàn giao

- Mới trong song-ngu-web/ gồm topik.js, topik-sample.json, topik-template.json và LUOT-5.md.
- Sửa gồm app.js, app.css, index.html và sw.js.
- ZIP chứa toàn bộ thư mục phát hành.
