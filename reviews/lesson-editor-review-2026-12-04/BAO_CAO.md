# Báo cáo review: Trình soạn bài học (Lesson Studio)

- **Ngày:** 2026-12-04
- **Trang:** Admin → Nội dung & bài tập → Chỉnh sửa bài `LS-02.01 – Biểu thức Logic & Toán tử so sánh` (30 khối)
- **Code:** `frontend/src/features/admin/lesson-studio/` (`LessonStudioEditor.tsx` + `studio/`)
- **Cách test:** chạy Vite local (`localhost:5174`), mở trang trong trình duyệt tích hợp và bấm thử từng nút, gõ chữ, kéo-thả, đổi cài đặt. Riêng phần chuyển đổi dữ liệu thì chạy offline hàm `parseMarkdownToBlocks` / `convertBlocksToMarkdown` qua nhiều vòng "lưu → mở lại".
- **An toàn dữ liệu:** backend local đang trỏ vào DB production, nên trước khi test mình đã chặn mọi request ghi (PUT/POST/DELETE) ngay trong trình duyệt. Các request này chỉ được ghi log và trả kết quả giả, kể cả khi giả lập lỗi 500. Network log xác nhận chỉ có GET/OPTIONS tới server. **Không bấm "Xuất bản" và không ghi gì vào DB.**
- **Ảnh minh hoạ:** thư mục `screenshots/` cạnh file này.

---

## Tóm tắt

Giao diện có bố cục 3 cột rõ ràng, nhìn chuyên nghiệp, kéo-thả mượt. Tuy vậy, **trình soạn này chưa an toàn để dùng sửa bài thật.** Lý do chính:

1. **Chỉ mở bài rồi bấm Lưu là nội dung đã bị đổi**, kể cả khi không sửa gì: mất YAML frontmatter, ```` ```text ```` thành ```` ```python ````, `[!WARNING]` thành `[!NOTE]`, danh sách lồng nhau bị dàn phẳng. Chỉ cần click vào một đoạn văn rồi click ra là hai đoạn bị gộp làm một.
2. **Lưu thất bại vẫn báo "Đã lưu"**, còn toast báo lỗi bị chính editor che mất.
3. **Gõ vào khối này có thể ghi nhầm vào khối khác** khi chuyển focus bằng phím Tab.
4. **Nhiều tính năng chỉ có giao diện mà không chạy:** "Xem thử", "Xuất bản" (giống hệt Lưu nháp), nút phóng to/menu của khối mã, toàn bộ cài đặt khối (chủ đề, cỡ chữ, ID, ghi chú, số dòng, cho phép copy), và 4 khối Hình ảnh / Video / ERD / Quiz.

| Mức độ | Số lượng |
| :--- | :---: |
| 🔴 Nghiêm trọng (mất hoặc sai dữ liệu) | 9 |
| 🟠 Cao (tính năng hỏng hoặc giả) | 9 |
| 🟡 Trung bình | 9 |
| 🔵 UI/UX | 12 |

---

## 🔴 1. Lỗi nghiêm trọng: mất hoặc sai dữ liệu

### C1. Mở bài rồi lưu (không sửa gì) cũng làm thay đổi nội dung bài học
**Tái hiện:** mở `LS-02.01`, bấm "Lưu nháp", rồi so sánh nội dung gửi lên với nội dung gốc trong DB.
**Kết quả:** payload PUT khác bản gốc ở 4 chỗ:
- **Mất YAML frontmatter:** `lessonId`, `difficulty: BASIC`, `estimatedDuration`, `keywords`, `prerequisites: ["LS-01.07"]`. Lý do là `parseMarkdownToBlocks` cắt frontmatter đi ([utils.ts:186-192](../../frontend/src/features/admin/lesson-studio/studio/utils.ts#L186)) mà lúc lưu không ghép lại. Nếu pipeline khác đọc `prerequisites`/`keywords` từ content thì sẽ hỏng.
- **```` ```text ```` thành ```` ```python ````:** mọi ngôn ngữ ngoài SQL/JS/C++ đều bị ép thành Python ([utils.ts:252](../../frontend/src/features/admin/lesson-studio/studio/utils.ts#L252)). Chạy offline thử Bash, HTML, Java, TypeScript, JSON, CSS: mở lại đều thành Python.
- **`> [!WARNING]` thành `> [!NOTE]`:** `calloutType` có được parse nhưng lúc lưu luôn ghi `[!NOTE]` ([utils.ts:428](../../frontend/src/features/admin/lesson-studio/studio/utils.ts#L428)).
- **Danh sách lồng trong callout bị dàn phẳng:** `>   * …` thành `> * …`, mất cấp lồng.

### C2. Chỉ click vào đoạn văn rồi click ra là 2 đoạn bị gộp làm 1
**Tái hiện:** click vào "Đoạn văn #4" rồi click ra ngoài, không gõ gì.
**Kết quả:** trạng thái chuyển "Chưa lưu", lịch sử undo thêm 1 bước, và nội dung đổi từ `…với nhau. \n\nKết quả…` thành `…với nhau. \nKết quả…`. Trong Markdown, một lần xuống dòng đơn không tạo đoạn mới, nên phía học viên hai đoạn sẽ dính vào nhau.
**Nguyên nhân:** `onBlur={handleInput}` luôn chuyển HTML về Markdown kể cả khi không sửa gì ([RichTextEditable.tsx:180](../../frontend/src/features/admin/lesson-studio/studio/components/RichTextEditable.tsx#L180)). Thêm nữa, `markdownToHtml` bỏ qua dòng trống ([RichTextEditable.tsx:57-60](../../frontend/src/features/admin/lesson-studio/studio/components/RichTextEditable.tsx#L57)) và nối mọi dòng bằng `<br/>`, nên ranh giới đoạn bị mất.

### C3. Lưu thất bại mà vẫn báo "Đã lưu"
**Tái hiện:** sửa nội dung (trạng thái "Chưa lưu"), bấm "Lưu nháp" khi server trả lỗi 500 (mình giả lập).
**Kết quả:** badge chuyển **"Đã lưu"**. Toast báo lỗi có hiện nhưng **bị editor che**: toast có `z-[60]`, còn editor là portal `z-[99999]`. Người dùng không có cách nào biết là lưu đã thất bại. Xem `screenshots/02-luu-that-bai-van-bao-da-luu.jpg`.
**Nguyên nhân:** `onSave` ở trang cha bắt lỗi, hiện toast rồi `return` mà không `throw` ([CurriculumManagement.tsx:692-703](../../frontend/src/features/admin/pages/CurriculumManagement.tsx#L692)). Editor thì luôn gọi `setIsSaved(true)` ([LessonStudioEditor.tsx:450](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L450)). Toast nằm ở [CurriculumManagement.tsx:383](../../frontend/src/features/admin/pages/CurriculumManagement.tsx#L383).

### C4. Gõ vào khối này nhưng dữ liệu bị ghi vào khối khác
**Tái hiện:** click vào "Đoạn văn #4" (khối b-4 được chọn), nhấn Tab 2 lần để focus nhảy vào ô tiêu đề của khối "Kết quả (Output)" kế tiếp (b-5), rồi gõ "Q".
**Kết quả:** khối b-5 không đổi, còn **đoạn văn b-4 bị gán `title = "Q"`**. Ô input vẫn hiện tiêu đề cũ.
**Nguyên nhân:** mọi thay đổi đi qua `handleUpdateActiveBlock`, hàm này luôn sửa khối đang được *chọn* ([LessonStudioEditor.tsx:394-398](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L394)). Khối chỉ được chọn khi `onClick` ([StudioBlockCard.tsx:89](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L89)), không phải khi focus. Có hai cách dễ gặp: dùng bàn phím, hoặc dùng toolbar ngay sau khi click sang khối khác trước lúc React kịp render lại.

### C5. Undo không cập nhật chữ trên màn hình, và lần blur sau ghi đè lại thay đổi cũ
**Tái hiện:** gõ " XYZ" vào cuối đoạn văn, click ra ngoài, rồi bấm Undo 2 lần.
**Kết quả:** state đã quay về (không còn XYZ) nhưng **trên màn hình vẫn hiện "XYZ"**. Lần sau click vào rồi click ra, XYZ lại được ghi vào state, coi như undo vô tác dụng.
**Nguyên nhân:** cờ `isInternalUpdate` bị kẹt ở `true` sau một lần blur không đổi nội dung, nên lần cập nhật từ bên ngoài kế tiếp (chính là undo) bị bỏ qua ([RichTextEditable.tsx:151-172](../../frontend/src/features/admin/lesson-studio/studio/components/RichTextEditable.tsx#L151)).

### C6. Mọi "Cài đặt khối" ở cột phải đều không được lưu
**Tái hiện:** chọn khối mã, đổi Chủ đề = Light, Kích thước chữ = 16px, tắt "Hiển thị số dòng" và "Cho phép copy code", nhập ID (HTML) và Ghi chú nội bộ, rồi bấm Lưu.
**Kết quả:** state có nhận giá trị mới, nhưng **khối mã trên canvas không đổi gì** (vẫn nền tối, 13px, có số dòng, có nút copy), và **payload lưu không chứa trường nào trong số này**. `convertBlocksToMarkdown` bỏ qua hết `theme`, `fontSize`, `htmlId`, `internalNote`, `showLineNumbers`, `allowCopy`, `calloutType` ([utils.ts:408-457](../../frontend/src/features/admin/lesson-studio/studio/utils.ts#L408)). `StudioCodeEditor` cũng không nhận các prop này ([StudioBlockCard.tsx:244-250](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L244)).

### C7. Các khối Hình ảnh / Video / ERD / Quiz / Danh sách / Lý thuyết / Bảng sau khi lưu sẽ thành loại khác
Kết quả chạy offline vòng "tạo khối → lưu → mở lại":

| Khối thêm từ thư viện | Lưu thành | Mở lại thành |
| :--- | :--- | :--- |
| Hình ảnh | URL dạng chữ (không có `![](…)`) | Đoạn văn chứa link |
| Video | URL dạng chữ | Đoạn văn |
| Sơ đồ ERD, Quiz, Lý thuyết, Danh sách | chữ thuần | Đoạn văn |
| Callout, Ghi chú | `> [!NOTE]` | Giải thích (mất loại warning/info) |
| Bảng, Kết quả SQL | bảng + `\n\n*ghi chú*` | Kết quả (Output) **+ một đoạn văn mới tách ra từ ghi chú** |
| Tiêu đề có mô tả | `## tiêu đề\n\nmô tả` | Tiêu đề + **một đoạn văn tách ra** |
| Bài tập (Exercise) | `### tiêu đề` + nội dung + `<details>` | Tiêu đề H3 + Đoạn văn + Bài tập |

Vì vậy, mỗi lần lưu bài có tiêu đề kèm mô tả, bảng kèm ghi chú hoặc khối bài tập, **số khối lại tăng thêm** và cấu trúc bài bị thay đổi. Ô bảng có chứa dấu `|` (ví dụ `a | b`) sẽ bị tách thành 2 cột.

### C8. Gạch chân và Liên kết chỉ hiển thị trong editor, không được lưu
**Tái hiện:** bôi đen chữ, bấm U hoặc 🔗 (nhập URL).
**Kết quả:** trong editor có `<u>` và `<a href>`, nhưng **state lưu ra không có gì**. `htmlToMarkdown` không xử lý thẻ `u` và `a`, chỉ giữ lại phần chữ ([RichTextEditable.tsx:99-133](../../frontend/src/features/admin/lesson-studio/studio/components/RichTextEditable.tsx#L99)). Nút B (in đậm) thì lưu đúng.

### C9. Đóng editor khi chưa lưu là mất hết, không có cảnh báo
**Tái hiện:** khi đang "Chưa lưu", bấm "Quay lại danh sách".
**Kết quả:** editor đóng ngay, không hỏi xác nhận, toàn bộ thay đổi mất ([StudioTopBar.tsx:61-62](../../frontend/src/features/admin/lesson-studio/studio/components/StudioTopBar.tsx#L61)). Đóng tab trình duyệt cũng không có cảnh báo `beforeunload`.

---

## 🟠 2. Lỗi cao: tính năng hỏng hoặc chỉ là giao diện

| # | Vấn đề | Tái hiện / bằng chứng | Vị trí |
| :--- | :--- | :--- | :--- |
| H1 | **"Xem thử" không làm gì**, chỉ đổi nhãn thành "Sửa bài". `previewMode` không được truyền cho component nào. | Bấm "Xem thử": số ô soạn thảo, palette, toolbar giữ nguyên. | [LessonStudioEditor.tsx:243](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L243), [StudioTopBar.tsx:190-202](../../frontend/src/features/admin/lesson-studio/studio/components/StudioTopBar.tsx#L190) |
| H2 | **"Xuất bản" giống hệt "Lưu nháp"** (cùng gọi `onSaveAll`). Model `Lesson` không có trường trạng thái xuất bản, nên hai nút không khác gì nhau và người dùng dễ hiểu nhầm. | Đọc code. | [StudioTopBar.tsx:205-226](../../frontend/src/features/admin/lesson-studio/studio/components/StudioTopBar.tsx#L205) |
| H3 | **"Lưu nháp" đóng luôn editor** khi lưu thành công (trang cha gọi `setIsLessonModalOpen(false)`), và danh sách bị reset về Module 1. Lưu nháp thường phải cho người dùng sửa tiếp. | Bấm Lưu nháp: editor đóng. | [CurriculumManagement.tsx:697](../../frontend/src/features/admin/pages/CurriculumManagement.tsx#L697) |
| H4 | **4 khối Hình ảnh, Video, Sơ đồ ERD, Quiz thêm vào là khối rỗng**: không có ô nào để nhập URL hay nội dung. | `screenshots/01-khoi-rong-va-nhan-sai.jpg` | [StudioBlockCard.tsx:207-463](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L207) |
| H5 | **Khối "Bảng (Table)" thực chất tạo ra khối "Kết quả (Output)"**. Nút 🖼 trên toolbar cũng tạo ra khối ảnh rỗng (như H4). | Bấm Bảng: badge "Kết quả (Output)". | [utils.ts:37-39](../../frontend/src/features/admin/lesson-studio/studio/utils.ts#L37) |
| H6 | **Nút ⤢ (Toàn màn hình) và ⋮ (Tùy chọn) của khối mã không có `onClick`.** | Bấm: không có gì xảy ra. | [StudioCodeEditor.tsx:243-264](../../frontend/src/features/admin/lesson-studio/studio/components/StudioCodeEditor.tsx#L243) |
| H7 | **Tab Bài tập: sửa xong mà chuyển tab là mất**, không cảnh báo. Mỗi lần vào tab lại `fetchExercises()` và ghi đè bản đang sửa. Badge "Đã lưu" phía trên không phản ánh tab này. | Sửa tiêu đề bài tập, sang "Soạn nội dung" rồi quay lại: bản sửa mất, badge vẫn "Đã lưu". | [LessonStudioEditor.tsx:341-347](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L341) |
| H8 | **Lưu test case lỗi vẫn báo thành công.** Kết quả từng request `/testcases` không được kiểm tra. Mỗi lần lưu còn PUT lại *mọi* test case, kể cả cái không đổi. | Giả lập 4 request test case trả 500: vẫn hiện alert "Đã lưu cập nhật bài tập và test cases thành công!". | [LessonStudioEditor.tsx:586-625](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L586) |
| H9 | **Trắc nghiệm: bấm "Hủy" không hoàn tác.** Sửa nội dung đáp án rồi bấm Hủy thì danh sách vẫn hiện bản đã sửa, vì `setEditingQuiz(q)` dùng chung object và `newOpts[idx].text = …` sửa trực tiếp vào state. Lần sau mở và lưu câu đó, bản sửa "đã hủy" sẽ bị lưu theo. | `screenshots/05-trac-nghiem-huy-khong-hoan-tac-va-toi.jpg` (đáp án A có chữ "[SỬA THỬ]") | [LessonStudioEditor.tsx:1290](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L1290), [1435-1437](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L1435) |

---

## 🟡 3. Lỗi trung bình

| # | Vấn đề | Vị trí |
| :--- | :--- | :--- |
| M1 | **Độ khó hiển thị sai.** DB lưu nhãn tiếng Việt ("Dễ", "Trung bình", "Khó"), còn `<select>` dùng `EASY/MEDIUM/HARD`. Giá trị không khớp nên select luôn hiện dòng đầu "Dễ", kể cả với bài "Trung bình". Trang danh sách có `normalizeDifficulty` nhưng editor thì không. | [StudioBlockProperties.tsx:65-75](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockProperties.tsx#L65), [CurriculumManagement.tsx:946](../../frontend/src/features/admin/pages/CurriculumManagement.tsx#L946) |
| M2 | **Mỗi lần gõ phím tạo một bước undo**, và mỗi bước là bản sao toàn bộ mảng khối. Muốn undo một câu phải bấm hàng chục lần, bộ nhớ tăng dần. Không có phím tắt Ctrl+Z/Ctrl+Y. Undo/redo không đặt lại cờ "Chưa lưu". | [LessonStudioEditor.tsx:350-371](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L350) |
| M3 | **Sửa ô bảng làm hỏng lịch sử undo.** `newRows[rIdx][cIdx] = val` sửa thẳng vào mảng dòng dùng chung với các bản lịch sử. | [StudioBlockCard.tsx:349-351](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L349) |
| M4 | **Danh sách ngôn ngữ không thống nhất.** Menu trong khối mã có 10 ngôn ngữ, còn cột phải chỉ có 4 (SQL/Python/JS/HTML). Chọn Bash ở khối mã thì cột phải hiện sai. Mặc định cũng lệch: badge, breadcrumb và cột phải dùng `'SQL'`, editor dùng `'Python'`. | [StudioBlockProperties.tsx:128-139](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockProperties.tsx#L128), [StudioCodeEditor.tsx:11](../../frontend/src/features/admin/lesson-studio/studio/components/StudioCodeEditor.tsx#L11), [StudioBlockCard.tsx:182](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L182) |
| M5 | **Bấm breadcrumb ở thanh dưới chỉ chọn khối mà không cuộn tới.** Ví dụ khối #21 nằm ở y = 3014px, ngoài màn hình. | [StudioBottomMiniMap.tsx:35](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBottomMiniMap.tsx#L35) |
| M6 | **Mẫu "Thêm bài tập" và "Thêm câu hỏi" là đề SQL** (`hr.Employees`) dù đây là bài Python. Test case mẫu kỳ vọng "Hello World". Không có kiểm tra hợp lệ (tiêu đề rỗng, chưa có test case…) trước khi lưu. | [LessonStudioEditor.tsx:518-529](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L518), [1236-1248](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L1236) |
| M7 | **Modal trắc nghiệm: bấm "Lưu" khi đang ở tab "Xem trước" chỉ chuyển về tab soạn**, không lưu, vì form không được render ở tab đó. Phải bấm lần thứ hai. | [LessonStudioEditor.tsx:1539-1547](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L1539) |
| M8 | **Bài học mới (chưa có `id`) không dùng được tab Bài tập và Trắc nghiệm**: không tải được, bấm "Thêm mới" thì gửi `lessonId: undefined`. Cần lưu bài trước hoặc khoá 2 tab này. | [LessonStudioEditor.tsx:304](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L304), [519](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L519) |
| M9 | **`markdownToHtml` không escape HTML.** Nội dung có `<tag>` (ví dụ ví dụ HTML, `a<b>c`) sẽ bị trình duyệt hiểu thành thẻ thật và mất chữ khi lưu. Đây cũng là đường XSS trong trang admin. | [RichTextEditable.tsx:14-68](../../frontend/src/features/admin/lesson-studio/studio/components/RichTextEditable.tsx#L14) |

---

## 🔵 4. Đánh giá UI/UX

### Điểm tốt
- Bố cục 3 cột (thư viện, canvas, thuộc tính) cộng toolbar cố định và thanh cấu trúc ở dưới: quen thuộc với người đã dùng Notion hoặc các trình dựng trang.
- Kéo-thả (thư viện → canvas và sắp xếp lại) mượt, có thông báo cho trình đọc màn hình.
- Khối mã có tô màu cú pháp, số dòng, Tab thụt lề. Bảng sửa trực tiếp từng ô, thêm/xoá dòng và cột, đổi căn lề cột.
- Tab Bài tập có chế độ chia đôi xem trước Markdown trực tiếp. Phần "Ràng buộc cú pháp" (từ khoá bắt buộc / cấm) là ý tưởng hay.

### Vấn đề

| # | Vấn đề | Bằng chứng / vị trí |
| :--- | :--- | :--- |
| U1 | **Chế độ Tối bị hỏng một nửa.** Nút Sáng/Tối chỉ đổi state cục bộ, còn rất nhiều class dùng `dark:` (phụ thuộc class `dark` trên `<html>`). Hậu quả: icon trong thư viện gần như vô hình (`text-slate-700` trên nền tối), thanh chuyển tab vẫn nền sáng, tiêu đề khối Output bị chìm. Tab Bài tập và Trắc nghiệm còn tệ hơn: tiêu đề, nhãn và câu hỏi gần như không đọc được, ô xem trước nền trắng chữ nhạt. | `screenshots/03-…`, `04-…`, `05-…`; [StudioTopBar.tsx:87](../../frontend/src/features/admin/lesson-studio/studio/components/StudioTopBar.tsx#L87), [paletteConfig.tsx](../../frontend/src/features/admin/lesson-studio/studio/paletteConfig.tsx) |
| U2 | **Không responsive.** Hai cột bên cố định (`w-80` + `w-72` = 608px). Ở 1280px, các nút thanh trên bị vỡ xuống 2 dòng và toolbar xuống hàng. Ở 1024px, **nút "Xuất bản" bị đẩy ra ngoài màn hình**, canvas chỉ còn khoảng 280px và tiêu đề bị cắt. | `screenshots/06-…`, `07-…` |
| U3 | **Nhãn khối sai.** Callout, Ghi chú, Danh sách, Lý thuyết, Đường kẻ, Hình ảnh, Video, ERD, Quiz đều hiện badge **"Đoạn văn"** (ảnh gốc của bạn: khối đường kẻ cuối cũng ghi "Đoạn văn"). Breadcrumb và cột phải hiện tên kỹ thuật như `divider`, `callout`, `sql_output`. | [StudioBlockCard.tsx:182-190](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L182), [StudioBottomMiniMap.tsx:45-51](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBottomMiniMap.tsx#L45), [StudioBlockProperties.tsx:116](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockProperties.tsx#L116) |
| U4 | **Đánh số "Đoạn văn #N" theo vị trí trong toàn bài** (#4, #23, #26), không theo số thứ tự đoạn văn, nên nhảy số khó hiểu. | [StudioBlockCard.tsx:163](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockCard.tsx#L163) |
| U5 | **Toolbar hiện "H2" cả khi đang chọn đoạn văn hoặc khối H1.** Cỡ chữ (14px) là state riêng, không phản ánh vùng đang bôi đen. Toolbar áp dụng cho cả khối mã và bảng nhưng không có tác dụng. | [StudioCanvas.tsx:227](../../frontend/src/features/admin/lesson-studio/studio/components/StudioCanvas.tsx#L227), [StudioFormattingToolbar.tsx:21](../../frontend/src/features/admin/lesson-studio/studio/components/StudioFormattingToolbar.tsx#L21) |
| U6 | **Mỗi heading có ô "Nhập mô tả chi tiết…" trống** (vì lúc parse, mô tả bị tách thành đoạn văn riêng), làm canvas dài và nhiễu. | ảnh gốc; [utils.ts:367-378](../../frontend/src/features/admin/lesson-studio/studio/utils.ts#L367) |
| U7 | **Thư viện khối:** tên bị cắt ("Khối mã…", "Kết quả…", "Bài tập…"). Ô tìm kiếm không bỏ dấu ("bang" không ra "Bảng"; "ma" lại ra "Hình ảnh" vì trùng `image`). Không có thông báo khi không tìm thấy. | [StudioSidebarPalette.tsx:23](../../frontend/src/features/admin/lesson-studio/studio/components/StudioSidebarPalette.tsx#L23), [111](../../frontend/src/features/admin/lesson-studio/studio/components/StudioSidebarPalette.tsx#L111) |
| U8 | **Dùng `alert()`, `confirm()` và `prompt()` của trình duyệt** (lưu bài tập, xoá, chèn link, "phải có ít nhất 1 khối"). Lệch phong cách với phần còn lại và chặn thao tác. Xoá khối bằng ✕ thì không hỏi lại (có undo nhưng undo lỗi như C5). | nhiều chỗ |
| U9 | **Ô ID (HTML) có placeholder `block-block-1796…`** (lặp tiền tố) và không kiểm tra trùng hoặc ký tự hợp lệ. | [StudioBlockProperties.tsx:219](../../frontend/src/features/admin/lesson-studio/studio/components/StudioBlockProperties.tsx#L219) |
| U10 | **Đáp án trắc nghiệm hiện Markdown thô** (`` `True` ``, ```` ```text True True ``` ````) trong danh sách, trong khi câu hỏi đã được render. | `screenshots/05-…` |
| U11 | **Badge độ khó trong danh sách bài tập luôn màu xanh** dù là MEDIUM/HARD. Chữ "1 Test cases" sai số nhiều. | [LessonStudioEditor.tsx:857-862](../../frontend/src/features/admin/lesson-studio/LessonStudioEditor.tsx#L857) |
| U12 | **Click vào tay nắm `:::` không chọn được khối.** Phải click vào phần thân khối. | thử thực tế |

---

## 5. Dọn dẹp code (không phải lỗi)
- Có code không dùng đến: `StudioInlineInsertBar.tsx`, `TipTapLessonEditor.tsx` (không được import ở đâu), state `insertMenuOpenIndex`.
- `LessonStudioEditor.tsx` dài 1.560 dòng. Nên tách tab Bài tập và Trắc nghiệm ra component riêng. Logic dựng `problemDescription` + `CONSTRAINTS` đang bị chép 2 lần (dòng 457-478 và 546-560).
- PUT bài học gửi kèm cả `chapter`, `_count`, `createdAt`… (toàn bộ object từ danh sách).

## 6. Hướng sửa đề xuất (theo thứ tự ưu tiên)
1. **Tạm khoá nút Lưu/Xuất bản của Studio** (hoặc ẩn trang), cho tới khi xử lý xong nhóm C1, C2 và C7. Mỗi lần lưu hiện tại đều có thể làm hỏng bài thật trên production.
2. **Giữ nguyên bản Markdown gốc cho những phần không sửa:** lưu raw markdown của từng khối và chỉ serialize lại khối đã đổi; giữ lại frontmatter, ngôn ngữ fence và loại callout. Thêm test round-trip (`parse → convert` phải ra đúng chuỗi gốc) chạy trên toàn bộ seed bài học.
3. **Sửa luồng lưu:** `onSave` phải `throw` (hoặc trả `false`) khi thất bại. Hiện lỗi ngay trong editor. Không đóng editor khi "Lưu nháp". Bỏ nút "Xuất bản" hoặc gắn vào một trạng thái xuất bản thật.
4. **Cập nhật khối theo `id`** thay vì theo "khối đang chọn" (C4). Chọn khối cả khi `onFocus`.
5. **RichTextEditable:** chỉ gọi `onChange` khi nội dung thực sự đổi. Bỏ cờ `isInternalUpdate`, thay bằng so sánh markdown hiện tại. Escape HTML. Hỗ trợ `a`/`u`, hoặc bỏ 2 nút đó đi.
6. Hoặc làm cho thật, hoặc ẩn đi: Xem thử, phóng to/menu khối mã, các khối Hình ảnh/Video/ERD/Quiz, và cài đặt khối không lưu được.
7. Cảnh báo khi rời trang hoặc chuyển tab mà còn thay đổi chưa lưu. Gộp lịch sử undo theo khoảng thời gian. Thêm Ctrl+Z/Ctrl+Y.
8. Chế độ Tối: dùng một cách duy nhất (thêm class `dark` cho container của editor để `dark:` hoạt động, hoặc bỏ hết `dark:`). Responsive: cho phép thu gọn 2 cột bên dưới khoảng 1366px.

## 7. Trạng thái sửa lỗi (cập nhật 04/12/2026)

**C1–C9 đã sửa** (chưa commit). Kiểm tra lại trên localhost với bộ chặn ghi: không có yêu cầu ghi nào tới backend ngoài đăng nhập, không bấm "Xuất bản".

| Mã | Kết quả kiểm tra lại |
| :--- | :--- |
| C1 | Mở bài LS-02.01 rồi lưu không sửa: nội dung gửi đi giống hệt bản gốc (3.989 ký tự, giữ frontmatter, ```` ```text ````, `[!WARNING]`, danh sách lồng). 59/59 bài seed lưu lại giống hệt (test offline). Sửa 1 đoạn thì chỉ 1 dòng đổi. |
| C2 | Click vào/ra đoạn văn, ô bảng: không tạo bước lịch sử, vẫn "Đã lưu"; dòng trống giữa hai đoạn được giữ. |
| C3 | Lưu lỗi (giả lập HTTP 500): hiện dòng báo lỗi màu đỏ trong editor, giữ "Chưa lưu", không đóng editor. `CurriculumManagement` nay ném lỗi cho editor. |
| C4 | Gõ vào khối khác khối đang chọn: dữ liệu vào đúng khối được gõ, khối đó tự được chọn. |
| C5 | Undo/redo cập nhật cả chữ trên màn hình và trạng thái lưu (undo về đúng bản đã lưu thì hiện "Đã lưu"). Sửa ô bảng rồi undo trả lại giá trị cũ. Xoá khối rồi undo khôi phục khối. |
| C6 | Số dòng, cho phép copy, chủ đề Sáng/Tối, cỡ chữ của khối mã được lưu (comment `<!-- studio: {...} -->`) và hiển thị trong canvas. Danh sách ngôn ngữ dùng chung, mặc định Python. |
| C7 | Hình ảnh, Video, Quiz, ERD, Lý thuyết có ô nhập, nhãn đúng và giữ đúng loại sau khi lưu rồi mở lại; mở lại rồi lưu lần hai giống hệt. |
| C8 | Gạch chân, liên kết, gạch ngang được lưu (`<u>…</u>`, `[…](…)`, `~~…~~`). |
| C9 | Đóng editor hoặc tải lại trang khi chưa lưu (kể cả chỉ sửa tiêu đề) sẽ hỏi xác nhận. |

**Còn lại / giới hạn:**
- Trang học viên chưa áp dụng các cài đặt khối mới (theme, số dòng, copy).
- "Ghi chú nội bộ" nằm trong comment của nội dung bài nên vẫn đọc được qua API.
- Hộp lưu ý có danh sách lồng: nếu sửa hộp đó thì danh sách vẫn bị dàn phẳng (không sửa thì giữ nguyên).
- M1–M9, U1–U12 chưa sửa (ví dụ U10: đáp án trắc nghiệm vẫn hiện Markdown thô). H1–H9 đã sửa, xem mục 9.

## 8. Khung soạn đề bài tập trực quan (thêm 04/12/2026)

Tab "Bài tập & Test Cases" không còn bắt soạn đề bài bằng Markdown. Chế độ mặc định **"Soạn trực quan"** hiển thị đề bài thành các khối sửa trực tiếp (tiêu đề mục, đoạn văn, danh sách, bảng sửa từng ô, khối code, Ví dụ Input/Output, Lưu ý), có thanh định dạng (đậm, nghiêng, gạch chân, code, link, danh sách), nút ↑/↓ để đổi thứ tự, và nút "Dùng mẫu đề bài" khi đề trống. Chế độ "Markdown (nâng cao)" (ô Markdown + xem trước) và "Xem trước" vẫn còn.

- Dùng chung bộ parse/serialize không mất dữ liệu với trình soạn bài học: khối không sửa được ghi lại nguyên văn. Đã kiểm tra trên bài "So sánh hai số nhập vào": mở ra không đổi gì; sửa một câu thì nội dung gửi đi chỉ khác đúng dòng đó, comment `CONSTRAINTS` (ràng buộc chấm) vẫn được giữ.
- Các khối thêm mới được lưu thành Markdown thường; chỉ khi hai đoạn văn liền nhau mới có thêm comment ẩn `<!-- studio -->` để mở lại không bị gộp (học viên không thấy).
- Xem trước trong trình soạn nay dùng `rehype-raw` như trang học viên.
- Code: [ExerciseDescriptionEditor.tsx](../../frontend/src/features/admin/lesson-studio/studio/components/ExerciseDescriptionEditor.tsx); lệnh định dạng tách ra [richTextCommands.ts](../../frontend/src/features/admin/lesson-studio/studio/richTextCommands.ts).

## 9. Trạng thái nhóm H (cập nhật 06/12/2026)

**H1–H9 đã sửa** (chưa commit). Kiểm tra lại trên localhost với bộ chặn ghi: mọi yêu cầu ghi (PUT/POST/DELETE) bị chặn ở trình duyệt, không có gì tới database production.

| Mã | Đã sửa | Kết quả kiểm tra lại |
| :--- | :--- | :--- |
| H1 | "Xem thử" hiển thị bài học như học viên thấy, dùng chính `LessonContentRenderer` của trang học. Chỉ có ở tab Soạn nội dung. | Bài LS-02.01 hiện đúng bảng, khối code, chữ đậm (`screenshots/h1-xem-thu.jpg`). |
| H2 | Bỏ nút "Xuất bản" (bài học không có trạng thái xuất bản). Nay có **"Lưu"** (lưu rồi soạn tiếp) và **"Lưu & đóng"**, kèm tooltip nói rõ lưu xong học viên thấy ngay. | Hai nút gửi cùng một PUT. |
| H3 | "Lưu" không đóng editor, huy hiệu hiện "Đã lưu lúc HH:mm". Danh sách không còn nhảy về Module 1. | Lưu bài ở Module 2: editor vẫn mở; "Lưu & đóng" thì đóng, hiện "Đã cập nhật bài học", danh sách vẫn ở Module 2. |
| H4, H5 | Đã sửa cùng C7 (khối Hình ảnh/Video/ERD/Quiz có ô nhập; "Bảng" tạo khối bảng). | Xem mục 7. |
| H6 | ⤢ mở khối mã toàn màn hình (Esc hoặc bấm nền để thu lại). ⋮ mở menu: ẩn/hiện số dòng, cho/không cho học viên sao chép, giao diện sáng/tối, toàn màn hình. | Chọn "Giao diện sáng" trong menu: cài đặt bên phải đổi theo, nội dung gửi đi chỉ thêm đúng 1 dòng `<!-- studio: {"theme":"Light"} -->` (`screenshots/h6-khoi-ma-toan-man-hinh.jpg`). |
| H7 | Bài tập chỉ tải một lần khi mở tab, chuyển tab không ghi đè bản đang sửa. Bài tập sửa dở có nhãn "• Chưa lưu", huy hiệu đổi thành "Bài tập chưa lưu"; đóng editor hoặc tải lại trang sẽ hỏi xác nhận. Undo/redo và "Xem thử" bị khoá ngoài tab Soạn nội dung. | Sửa tiêu đề bài tập, sang tab khác rồi quay lại: vẫn còn. Bấm "Quay lại danh sách": hỏi "Bài tập có thay đổi chưa lưu…". |
| H8 | Kiểm tra kết quả từng request test case; chỉ gửi test case mới hoặc đã đổi. Thao tác lỗi được liệt kê trong thông báo, và bản sửa của chúng **được giữ lại** (vẫn "Chưa lưu") để lần lưu sau gửi lại; test case xoá không được vẫn nằm trong hàng đợi xoá. | Sửa test case 2, giả lập HTTP 500: chỉ 1 PUT test case được gửi, thông báo "1 thao tác… không thành công: Test case 2", bản sửa vẫn còn. Lưu lại: chỉ gửi đúng test case đó, báo thành công. |
| H9 | Mở sửa câu hỏi bằng bản sao sâu, sửa đáp án không đụng vào state gốc. | Sửa đáp án B thành "x = 3 SỬA THỬ", bấm Hủy: câu hỏi vẫn là "x = 3". |

**Thêm:** tab Bài tập hiện "Đang tải bài tập..." thay vì thoáng hiện "chưa có bài tập nào" trong lúc tải.

**Còn lại / giới hạn:**
- Đáp án trắc nghiệm trong danh sách vẫn hiện Markdown thô (U10).
- Lưu bài tập vẫn là một nút riêng trong tab Bài tập; "Lưu" ở thanh trên chỉ lưu nội dung bài học.
- Bài tập không tải được (lỗi mạng) thì tab giữ "Đang tải bài tập..."; mở lại editor để thử lại.

## 10. Trạng thái nhóm M, U và các giới hạn còn lại (cập nhật 06/12/2026)

**Đã sửa** (chưa commit). M2 (gộp undo), M3, M4, M9 và U3 đã xong từ trước, cùng nhóm C. Kiểm tra lại trên localhost với bộ chặn ghi: mọi yêu cầu ghi bị chặn ở trình duyệt (chỉ GET tới backend). Bài mới tạo thử cũng không được lưu thật.

| Mã | Đã sửa | Kết quả kiểm tra lại |
| :--- | :--- | :--- |
| M1 | Độ khó được chuẩn hoá khi mở (Dễ/Trung bình/Khó ↔ EASY/MEDIUM/HARD). Khi lưu, nếu không đổi độ khó thì giữ nguyên giá trị cũ; nếu đổi thì ghi theo đúng kiểu bài đang dùng. | Ô chọn hiện đúng mức của bài. Mở rồi lưu không đổi gì: giá trị gửi đi giống bản gốc. |
| M2 | Thêm phím tắt **Ctrl+S** (lưu tất cả), **Ctrl+Z**, **Ctrl+Y** / **Ctrl+Shift+Z**. Trong ô nhập chữ, Ctrl+Z vẫn là undo của chính ô đó. | Xoá khối, Ctrl+Z khôi phục, Ctrl+Y xoá lại. Ctrl+S khi không có gì đổi: báo "Không có thay đổi nào cần lưu", không gửi gì. |
| M5 | Bấm một mục ở thanh "Cấu trúc bài học" thì chọn và cuộn tới khối đó. | Bấm mục cuối: canvas cuộn từ 0 xuống 3.306px, khối cuối nằm trong màn hình. |
| M6 | Bài tập mới có tiêu đề và đề bài trống (khung soạn trực quan gợi ý mẫu đề), code mẫu dùng dấu chú thích theo ngôn ngữ của bài (Python `#`, SQL `--`, JS/C++ `//`), và 1 test case trống. Câu hỏi mới có 4 đáp án trống, chưa chọn đáp án đúng. Trước khi lưu sẽ kiểm tra: tiêu đề, đề bài, test case, kết quả mong đợi; câu hỏi, đáp án, đúng 1 đáp án đúng. | Lưu bài tập trống: báo thiếu gì, không gửi gì. Điền đủ: gửi 1 POST bài tập + 1 POST test case. |
| M7 | Nút "Lưu câu hỏi trắc nghiệm" lưu được từ cả tab "Xem trước". Nếu còn thiếu thì quay về tab soạn và báo thiếu gì. | Bấm từ tab Xem trước: gửi 1 POST, modal đóng. |
| M8 | Bài chưa lưu lần nào thì khoá tab Bài tập và Trắc nghiệm, kèm lý do. Sau lần lưu đầu, hai tab mở và dùng id vừa nhận. | "Tạo bài học": 2 tab bị khoá. Bấm "Lưu" (bị chặn, trả id giả): 2 tab mở. |
| U1 | Nút Sáng/Tối dùng chung theme của cả app (class `dark` trên `<html>`, lưu lại lựa chọn). Container editor cũng có class `dark`. | Ba tab đều đọc được ở chế độ tối (thư viện, thanh tab, bài tập, trắc nghiệm). |
| U2 | Hai cột bên ẩn/hiện được (nút ở cạnh tiêu đề). Dưới 1280px thư viện khối tự ẩn, dưới 1024px bảng cài đặt tự ẩn. Thanh trên rút gọn chữ theo độ rộng; "Lưu", "Lưu & đóng" và trạng thái lưu luôn hiện chữ. | 1024px và 1280px: không tràn ngang, kể cả với nhãn dài "Bài học & bài tập chưa lưu". |
| U4 | Đánh số "Đoạn văn #N" theo thứ tự các đoạn văn. | Hiện #1, #2, #3… liên tục. |
| U5 | Ô cấp chữ hiện đúng khối đang chọn (H1/H2/H3/"Đoạn văn") và đổi được qua lại giữa tiêu đề và đoạn văn. Cỡ chữ đọc từ vùng đang bôi đen. Các nút định dạng bị khoá với khối mã, bảng nhúng, hình, video, đường kẻ. Chèn link dùng ô nhập trong trang thay cho `prompt()`. | Chọn đoạn văn: hiện "Đoạn văn", cỡ "14px". Bôi đen rồi chèn link: tạo đúng `<a href>`, undo bỏ được. |
| U6 | Ô mô tả dưới tiêu đề chỉ hiện khi có nội dung hoặc khi đang chọn tiêu đề đó. | Canvas không còn các ô trống. |
| U7 | Tìm khối không phân biệt dấu ("bang" ra "Bảng"), có thông báo khi không thấy. Tên khối không bị cắt (2 dòng, có tooltip). Icon dùng màu chữ nên đọc được ở chế độ tối. | "bang" → "Bảng (Table)"; "zzz" → "Không có khối nào khớp…". |
| U8 | Bỏ hết `alert()`/`confirm()`/`prompt()`. Có thông báo góc phải (lỗi máy chủ thì giữ tới khi đóng, còn lại tự ẩn) và hộp xác nhận trong trang. Xoá khối có nút **"Hoàn tác"** trong thông báo. | Xoá khối → "Hoàn tác" đưa lại đúng chỗ, trạng thái về "Đã lưu". Đóng khi chưa lưu, xoá bài tập/câu hỏi: hỏi trong trang, Esc để huỷ. |
| U9 | Ô ID (HTML) kiểm tra ký tự hợp lệ và trùng với khối khác. | "1 sai id" → báo ký tự; ID trùng khối khác → "ID này đã được khối khác dùng." |
| U10 | Đáp án và phần giải thích trắc nghiệm được hiển thị Markdown, cả trong danh sách và bản xem trước. Khối mã trong câu hỏi không còn bị khung kép. | `` `True` `` và khối ```` ```text ```` hiện như học viên thấy. |
| U11 | Nhãn độ khó trong danh sách bài tập có màu theo mức (xanh/vàng/đỏ) và chữ tiếng Việt; "n test case". | Hiện "Dễ · 3 test case". |
| U12 | Bấm vào tay nắm `:::` cũng chọn khối. | |

**Giới hạn ở mục 7 và 9, nay đã xử lý:**
- Trang học viên áp dụng cài đặt khối mã (nền sáng/tối, số dòng, nút sao chép, cỡ chữ). Đổi một khối sang sáng, 16px, tắt số dòng, tắt sao chép: "Xem thử" hiện đúng cả bốn; khối không đổi vẫn như cũ.
- Hộp lưu ý có danh sách lồng: sửa hộp đó không còn làm phẳng danh sách (round-trip giữ nguyên với `-`, `*`, `1.`, lồng 3 cấp, thụt bằng tab).
- Nút "Lưu" và "Lưu & đóng" ở thanh trên lưu **mọi thứ chưa lưu**: các bài tập sửa dở trước, rồi tới bài học. "Lưu & đóng" chỉ đóng khi tất cả đều thành công. Nếu một test case lỗi thì bản sửa được giữ, lần lưu sau chỉ gửi lại đúng test case đó.
- Bài tập không tải được thì hiện lỗi và nút "Thử tải lại".
- Dọn dẹp: bỏ state `insertMenuOpenIndex`; một hàm duy nhất đọc và ghi comment `CONSTRAINTS`; PUT bài học chỉ gửi các trường máy chủ dùng (id, chapterId, orderIndex, isFree, keyKnowledge, title, lessonId, objective, difficulty, durationMinutes, content).
- Trạng thái "Đã lưu" so theo nội dung, nên xoá rồi hoàn tác (hoặc undo về bản cũ) hiện lại "Đã lưu".

**Còn lại:**
- **"Ghi chú nội bộ" vẫn đọc được qua API** của học viên, vì nó nằm trong comment của nội dung bài. Muốn ẩn hẳn thì backend phải bỏ các comment `<!-- studio: … -->` trước khi trả bài cho học viên (`backend/src/modules/courses/courseController.ts`). File này đang được một phiên khác sửa nên chưa đụng vào. Hiện chỉ có dòng cảnh báo dưới ô ghi chú: "Không hiện trên trang học viên, nhưng vẫn nằm trong dữ liệu bài học. Đừng ghi thông tin bí mật."
- Đã xoá hai file không dùng `StudioInlineInsertBar.tsx` và `TipTapLessonEditor.tsx` (không file nào import; `tsc` và `vite build` vẫn chạy được). Các gói `@tiptap/*` trong `package.json` nay không còn được dùng, chưa gỡ.
- Mục 4 "Thực hành phân bậc" của bài vẫn bị ẩn trên trang học viên như trước (do `stripQuizSectionFromMarkdown`), không thuộc phạm vi sửa này.
