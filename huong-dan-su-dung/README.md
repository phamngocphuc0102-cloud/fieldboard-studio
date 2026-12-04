# Hướng dẫn sử dụng FieldBoard (Từng bước có ảnh minh họa)

Chào mừng bạn đến với **FieldBoard** — ứng dụng quản lý công việc nhóm theo phong cách Studio kết hợp bảng Kanban trực quan, chế độ Bảng dữ liệu chi tiết, theo dõi **người giao — người nhận** minh bạch, phân quyền **Trưởng nhóm / Thành viên (RBAC)** và đồng bộ thời gian thực (SSE).

Tài liệu này được thiết kế cho người mới bắt đầu, hướng dẫn từng bước từ lúc đăng nhập cho đến khi tạo dự án, giao việc, thảo luận trên thẻ, quản lý thành viên và chuyển đổi góc nhìn phân quyền.

---

## Sơ đồ luồng làm việc tổng thể

```mermaid
flowchart LR
  S1["1. Đăng nhập (/login)"] --> S2["2. Tổng quan Dashboard"]
  S2 --> S3["3. Tạo dự án mới (tùy chọn)"]
  S2 --> S4["4. Mở Bảng Kanban dự án"]
  S4 --> S5["5. Cấu trúc thẻ & Thêm nhanh"]
  S4 --> S6["6. Giao việc mới (Modal đầy đủ)"]
  S5 --> S7["7. Chi tiết thẻ & Checklist / Bình luận"]
  S4 --> S8["8. Quản lý Thành viên & Vai trò"]
  S4 --> S9["9. Theo dõi Nhật ký hoạt động"]
  S4 --> S10["10. Chuyển sang Bảng dữ liệu"]
  S4 --> S11["11. Góc nhìn Thành viên (RBAC)"]
```

---

## Mục lục 11 bước hướng dẫn

1. [Bước 1: Đăng nhập hoặc đăng ký tài khoản](#bước-1-đăng-nhập-hoặc-đăng-ký-tài-khoản)
2. [Bước 2: Làm quen màn hình Tổng quan (Dashboard)](#bước-2-làm-quen-màn-hình-tổng-quan-dashboard)
3. [Bước 3: Tạo dự án mới](#bước-3-tạo-dự-án-mới)
4. [Bước 4: Bản đồ Bảng Kanban của dự án](#bước-4-bản-đồ-bảng-kanban-của-dự-án)
5. [Bước 5: Cấu trúc Thẻ công việc & Thêm nhanh](#bước-5-cấu-trúc-thẻ-công-việc--thêm-nhanh)
6. [Bước 6: Giao việc mới bằng biểu mẫu đầy đủ](#bước-6-giao-việc-mới-bằng-biểu-mẫu-đầy-đủ)
7. [Bước 7: Chi tiết Thẻ — Phân công, Checklist & Thảo luận](#bước-7-chi-tiết-thẻ--phân-công-checklist--thảo-luận)
8. [Bước 8: Quản lý Thành viên & Phân quyền dự án](#bước-8-quản-lý-thành-viên--phân-quyền-dự-án)
9. [Bước 9: Xem Nhật ký hoạt động thời gian thực](#bước-9-xem-nhật-ký-hoạt-động-thời-gian-thực)
10. [Bước 10: Làm việc ở chế độ Bảng dữ liệu](#bước-10-làm-việc-ở-chế-độ-bảng-dữ-liệu)
11. [Bước 11: Trải nghiệm góc nhìn Thành viên (Phân quyền RBAC)](#bước-11-trải-nghiệm-góc-nhìn-thành-viên-phân-quyền-rbac)

---

## Bước 1: Đăng nhập hoặc đăng ký tài khoản

![Bước 1: Đăng nhập](./anh-huong-dan/buoc-01-dang-nhap.png)

### Bước này để làm gì?
Giúp bạn xác thực danh tính để vào không gian làm việc FieldBoard. Bạn có thể tự tạo tài khoản mới hoặc bấm một chạm vào tài khoản mẫu có sẵn để trải nghiệm ngay với vai trò **Trưởng nhóm** hoặc **Thành viên**.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Tab Đăng nhập / Đăng ký tài khoản** | Chuyển qua lại giữa chế độ đăng nhập bằng tài khoản đã có và tạo tài khoản mới (có thêm ô Họ và tên, Chức danh chuyên môn). |
| **2** | **Ô nhập Địa chỉ email & Mật khẩu** | Nhập email công việc và mật khẩu (tối thiểu 6 ký tự) của bạn. |
| **3** | **Nút cam "Vào bảng làm việc"** | Gửi thông tin đăng nhập để mở màn hình Tổng quan (`/dashboard`). |
| **4** | **Hai nút đăng nhập nhanh tài khoản mẫu** | Bấm vào một trong hai nút để đăng nhập ngay không cần gõ tay (mật khẩu mặc định `123456`): **Trưởng nhóm** (`minh@fieldboard.vn`) hoặc **Thành viên** (`lan@fieldboard.vn`). |

---

## Bước 2: Làm quen màn hình Tổng quan (Dashboard)

![Bước 2: Tổng quan Dashboard](./anh-huong-dan/buoc-02-tong-quan-dashboard.png)

### Bước này để làm gì?
Đây là trang chủ sau khi đăng nhập (`/dashboard`). Bạn nắm nhanh khối lượng công việc toàn nhóm qua các chỉ số KPI, mở các dự án mình tham gia và theo dõi danh sách việc được giao cho mình hoặc việc mình đã giao cho người khác.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Thông tin tài khoản & Nút Đăng xuất** | Hiển thị tên, chức danh đang đăng nhập và nút **Đăng xuất** để thoát hoặc đổi sang tài khoản khác. |
| **2** | **Nút "+ Tạo dự án mới"** | Mở hộp thoại khởi tạo một không gian dự án mới (mặc định có sẵn 4 cột Kanban). |
| **3** | **Thanh 4 chỉ số KPI** | Tổng hợp tự động 4 số liệu: **Đang thực hiện**, **Sắp / Quá hạn** (trong 48 giờ tới), **Hoàn thành** và tổng số **Dự án** đang tham gia. |
| **4** | **Khu vực "Dự án của bạn"** | Hiển thị thẻ từng dự án kèm ảnh bìa, vai trò của bạn (**Trưởng nhóm** / **Thành viên**), thanh tiến độ hoàn thành (`x/y thẻ`), nút **Bảng dữ liệu** và **Mở Kanban**. Trưởng nhóm có thêm biểu tượng thùng rác để xóa dự án. |
| **5** | **Danh mục công việc cá nhân** | Có 2 tab chuyển nhanh: **Việc được giao cho tôi** và **Việc tôi đã giao**. Bấm vào bất kỳ dòng việc nào sẽ mở thẳng đến thẻ đó trên bảng Kanban. |

---

## Bước 3: Tạo dự án mới

![Bước 3: Tạo dự án mới](./anh-huong-dan/buoc-03-tao-du-an-moi.png)

### Bước này để làm gì?
Khi bắt đầu một kế hoạch hoặc chiến dịch mới, bạn tạo dự án riêng để gom các danh sách công việc, thành viên và lịch sử thay đổi vào cùng một bảng. Người tạo dự án mặc định là **Trưởng nhóm** của dự án đó.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Ô nhập Tên dự án & Mô tả mục tiêu** | Đặt tên ngắn gọn, dễ nhớ cho dự án (bắt buộc) và ghi chú phạm vi, mục tiêu bàn giao (tùy chọn). |
| **2** | **Chọn Ảnh bìa kỹ thuật Studio** | Chọn 1 trong 4 mẫu ảnh bìa tối giản (*Lưới bản vẽ*, *Mẫu chữ Studio*, *Mặt cắt kiến trúc*, *Khối hình học*) để dễ phân biệt trên Dashboard. |
| **3** | **Nút cam "Tạo dự án"** | Hoàn tất khởi tạo dự án cùng 4 cột mặc định (*Cần làm*, *Đang làm*, *Chờ duyệt*, *Hoàn thành*). Nếu chưa muốn tạo, bấm **Hủy bỏ** hoặc phím `Esc`. |

---

## Bước 4: Bản đồ Bảng Kanban của dự án

![Bước 4: Bản đồ Bảng Kanban](./anh-huong-dan/buoc-04-ban-do-bang-kanban.png)

### Bước này để làm gì?
Đây là không gian làm việc chính của dự án (`/projects/[id]/board`). Mọi cập nhật kéo-thả thẻ, bình luận hoặc đổi trạng thái đều được đồng bộ tức thì tới các thành viên khác đang mở cùng bảng.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Nút quay lại Tổng quan + Đồng bộ trực tiếp + Vai trò** | Bên trái là liên kết **← Tổng quan** để về Dashboard; bên phải hiển thị trạng thái kết nối SSE (**Đồng bộ trực tiếp**) và nhãn vai trò của bạn (**Trưởng nhóm** hoặc **Thành viên**). |
| **2** | **Chuyển đổi Bảng Kanban / Bảng dữ liệu** | Chuyển nhanh giữa dạng cột thẻ trực quan (**Bảng Kanban**) và dạng bảng liệt kê từng dòng (**Bảng dữ liệu**). |
| **3** | **Nút Thành viên, Nhật ký và "+ Giao việc mới"** | Mở hộp thoại quản lý thành viên, mở ngăn trượt xem lịch sử hoạt động, hoặc mở biểu mẫu giao việc đầy đủ thông tin. |
| **4** | **Thanh tìm kiếm & bộ lọc 1 hàng** | Tìm theo tên thẻ/nhãn và lọc nhanh theo **Thành viên**, **Mức ưu tiên**, **Hạn chót** (*Đã quá hạn*, *Sắp đến hạn 48h*, *Chưa đặt hạn*). |
| **5** | **Các cột Kanban & nút "+ Thêm danh sách khác"** | Khu vực chứa các cột trạng thái công việc (kéo-thả thẻ trực tiếp giữa các cột). Riêng **Trưởng nhóm** có thêm nút **+ Thêm danh sách khác** ở bên phải. |

---

## Bước 5: Cấu trúc Thẻ công việc & Thêm nhanh

![Bước 5: Cấu trúc Thẻ & Thêm nhanh](./anh-huong-dan/buoc-05-cau-truc-the-va-them-nhanh.png)

### Bước này để làm gì?
Giúp bạn đọc nhanh toàn bộ thông tin quan trọng trên một thẻ công việc mà không cần mở chi tiết, đồng thời biết cách thêm nhanh đầu việc hoặc thêm danh sách cột mới ngay trên bảng.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Đầu cột (Tên cột, số lượng thẻ, sửa/xóa cột)** | Hiển thị tên giai đoạn và tổng số thẻ đang nằm trong cột. Với **Trưởng nhóm**, góc phải đầu cột có nút **Sửa tên** (cây bút) và **Xóa cột** (thùng rác). |
| **2** | **Thẻ công việc** | Hiển thị đầy đủ: ảnh bìa trên cùng, nhãn mức ưu tiên & nhãn phân loại, tiêu đề việc, dòng **"Giao bởi ..."**, thanh tiến độ cam, ngày **hạn chót**, số mục **checklist**, số **bình luận** và **avatar** người thực hiện. Bấm vào thẻ để mở chi tiết, hoặc giữ chuột kéo sang cột khác. |
| **3** | **Nút "+ Thêm thẻ" ở đáy cột** | Tạo nhanh một thẻ mới chỉ bằng cách gõ tiêu đề và nhấn `Enter` trực tiếp ngay dưới chân cột đó. |
| **4** | **Nút "+ Thêm danh sách khác" bên phải** | (Chỉ hiển thị với **Trưởng nhóm**) Tạo thêm cột trạng thái mới cho bảng Kanban (ví dụ: *Đang kiểm thử*). |

---

## Bước 6: Giao việc mới bằng biểu mẫu đầy đủ

![Bước 6: Giao việc mới](./anh-huong-dan/buoc-06-giao-viec-moi.png)

### Bước này để làm gì?
Khác với nút `+ Thêm thẻ` chỉ nhập tiêu đề nhanh, nút **+ Giao việc mới** trên thanh công cụ giúp bạn thiết lập đầy đủ mô tả, cột trạng thái, độ ưu tiên, hạn chót, người thực hiện, nhãn và ảnh bìa ngay từ lúc tạo.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Tiêu đề & Mô tả chi tiết công việc** | Nhập tên công việc rõ ràng (bắt buộc) và ghi rõ yêu cầu kỹ thuật, tiêu chí nghiệm thu hoặc đường dẫn tài liệu. |
| **2** | **Danh sách, Mức độ ưu tiên & Hạn chót** | Chọn cột ban đầu (*Cần làm*, *Đang làm*...), mức ưu tiên (*Thấp*, *Trung bình*, *Cao*, *Khẩn cấp*) và ngày đến hạn. |
| **3** | **Giao cho thành viên, Nhãn phân loại & Ảnh bìa** | Bấm chọn một hoặc nhiều thành viên thực hiện, gắn các nhãn gợi ý (*UI/UX*, *Frontend*, *Backend*...) và chọn ảnh bìa nếu cần nổi bật. |
| **4** | **Nút cam "+ Tạo công việc"** | Lưu thẻ mới lên bảng Kanban và tự động ghi nhận người giao việc. Bấm **Hủy bỏ** nếu muốn đóng mà không lưu. |

---

## Bước 7: Chi tiết Thẻ — Phân công, Checklist & Thảo luận

![Bước 7: Chi tiết thẻ công việc](./anh-huong-dan/buoc-07-chi-tiet-the-phan-chia-viec.png)

### Bước này để làm gì?
Khi bấm vào bất kỳ thẻ nào trên Bảng Kanban hoặc Bảng dữ liệu, hộp thoại này mở ra để bạn chỉnh sửa nội dung, chia nhỏ đầu việc qua danh sách kiểm tra (Checklist), trao đổi trong phần thảo luận và cập nhật người phụ trách.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Tiêu đề thẻ & Mô tả công việc** | Bấm trực tiếp vào tiêu đề hoặc ô mô tả để chỉnh sửa; khi thay đổi nội dung sẽ xuất hiện nút **Lưu nội dung**. |
| **2** | **Danh sách kiểm tra (Checklist + thanh % cam)** | Thêm các đầu việc nhỏ, đánh dấu hoàn thành từng mục và xem thanh tiến độ màu cam cùng tỷ lệ `%` tự động cập nhật. |
| **3** | **Thảo luận / Bình luận** | Viết phản hồi hoặc cập nhật tiến độ rồi bấm **Gửi bình luận**. Người viết bình luận (hoặc Trưởng nhóm) có thể xóa bình luận của mình. |
| **4** | **Đổi danh sách, Mức độ ưu tiên & Hạn chót** | Ở cột phải phía trên: chuyển nhanh thẻ sang cột khác, bấm chọn mức ưu tiên hoặc chỉnh/xóa ngày hạn chót. |
| **5** | **Phân công & Giao việc, Nhãn, Ảnh bìa & Xóa thẻ** | Bấm từng thành viên để giao hoặc bỏ giao việc (hiện rõ dòng *Giao bởi ...*), gắn/tạo nhãn mới, chọn ảnh bìa thẻ. Riêng **Trưởng nhóm** có thêm nút đỏ **Xóa thẻ công việc** ở cuối cột phải. |

---

## Bước 8: Quản lý Thành viên & Phân quyền dự án

![Bước 8: Quản lý thành viên](./anh-huong-dan/buoc-08-quan-ly-thanh-vien.png)

### Bước này để làm gì?
Giúp bạn xem ai đang tham gia dự án. Riêng **Trưởng nhóm** có toàn quyền mời thêm thành viên mới theo email, nâng/hạ vai trò hoặc xóa thành viên khỏi dự án.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Danh sách thành viên & vai trò** | Liệt kê toàn bộ thành viên hiện tại gồm avatar, họ tên, email, chức danh chuyên môn và vai trò trong dự án. |
| **2** | **Đổi vai trò / Xóa thành viên (Trưởng nhóm)** | Ở cuối mỗi dòng thành viên, **Trưởng nhóm** có thể đổi qua lại giữa **Trưởng nhóm** / **Thành viên** hoặc bấm biểu tượng thùng rác để gỡ khỏi dự án. |
| **3** | **Form mời thành viên mới bằng email** | Nhập email tài khoản FieldBoard của đồng nghiệp, chọn vai trò mặc định và bấm **Thêm vào dự án** (chỉ hiển thị với Trưởng nhóm). |

---

## Bước 9: Xem Nhật ký hoạt động thời gian thực

![Bước 9: Nhật ký hoạt động](./anh-huong-dan/buoc-09-nhat-ky-hoat-dong.png)

### Bước này để làm gì?
Ngăn trượt bên phải giúp bạn kiểm tra mọi thao tác gần đây trong dự án (ai vừa tạo thẻ, kéo thẻ sang cột nào, tick checklist hay bình luận gì) kèm thời gian chính xác.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Danh sách nhật ký hoạt động** | Sắp xếp theo thời gian từ mới nhất xuống cũ hơn, hiển thị avatar người thực hiện, mô tả hành động và mốc ngày/giờ. |
| **2** | **Nút đóng ngăn trượt (`X`)** | Đóng bảng nhật ký để quay lại toàn màn hình Kanban (hoặc bấm ra vùng nền tối bên ngoài / nhấn phím `Esc`). |

---

## Bước 10: Làm việc ở chế độ Bảng dữ liệu

![Bước 10: Chế độ Bảng dữ liệu](./anh-huong-dan/buoc-10-che-do-bang-du-lieu.png)

### Bước này để làm gì?
Khi dự án có nhiều công việc, chế độ **Bảng dữ liệu** (`/projects/[id]/table`) giúp bạn rà soát nhanh toàn bộ thẻ dưới dạng bảng tính, sắp xếp theo cột và đổi trạng thái trực tiếp mà không cần kéo-thả.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Tab "Bảng dữ liệu" đang bật** | Nền đậm đánh dấu bạn đang ở chế độ Bảng dữ liệu; bấm **Bảng Kanban** bên cạnh để quay về giao diện cột thẻ. |
| **2** | **Tiêu đề cột có sắp xếp** | Bấm vào các tiêu đề **Công việc**, **Trạng thái**, **Ưu tiên** hoặc **Hạn chót** để sắp xếp tăng/giảm dần. |
| **3** | **Ô đổi Trạng thái trực tiếp từng dòng** | Chọn trực tiếp cột trạng thái mới ngay trên ô thả xuống của từng dòng (dữ liệu tự động lưu và đồng bộ lên Kanban). |
| **4** | **Cột Người phụ trách & Người giao** | Hiển thị rõ avatar + tên những người thực hiện và tên người đã giao việc. Bấm vào bất kỳ vùng nào trên dòng công việc để mở Modal **Chi tiết thẻ** (giống Bước 7). |

---

## Bước 11: Trải nghiệm góc nhìn Thành viên (Phân quyền RBAC)

![Bước 11: Góc nhìn Thành viên RBAC](./anh-huong-dan/buoc-11-goc-nhin-thanh-vien-rbac.png)

### Bước này để làm gì?
Minh họa cơ chế bảo vệ phân quyền tự động của FieldBoard khi đăng nhập bằng tài khoản **Thành viên** (`lan@fieldboard.vn`): thành viên vẫn cộng tác đầy đủ trên công việc nhưng không thể vô tình sửa/xóa cấu trúc cột hay xóa dự án.

### Giải thích các vị trí được đánh số trên ảnh

| Số | Thành phần trên màn hình | Chức năng & Cách thao tác |
| :-: | :--- | :--- |
| **1** | **Nhãn vai trò "Thành viên"** | Hiển thị rõ quyền hạn hiện tại của bạn trên dự án là **Thành viên** (thay vì *Trưởng nhóm*). |
| **2** | **Khu vực thẻ & cột được phép thao tác** | Thành viên vẫn kéo-thả thẻ giữa các cột, bấm **+ Thêm thẻ**, giao việc mới, tick checklist và gửi bình luận như bình thường. |
| **3** | **Vùng đầu cột & cuối bảng đã ẩn quyền Trưởng nhóm** | Các nút **Sửa tên / Xóa cột** ở đầu cột và nút **+ Thêm danh sách khác** bên phải cuối bảng tự động được ẩn đi (tương tự nút xóa dự án và form mời/xóa thành viên) để bảo vệ cấu trúc bảng của nhóm. |
