# Mô hình dữ liệu Song Ngữ

## Đang chạy ở lượt 1

- `roadmap.json` có `schemaVersion: 1` và mảng `levels`. Mỗi phần tử có `id`, `label`, `title`, `description`. Đây là dữ liệu cố định.
- IndexedDB `song-ngu-web` phiên bản 1 có object store `personal`. Khóa `settings` lưu `theme` và `lastBackupAt`. Khi chưa có khóa, giao diện dùng chế độ hệ thống.
- File sao lưu có `format: "song-ngu-backup"`, `schemaVersion: 1`, `exportedAt` theo ISO 8601 và `data.settings.theme`. File sai phiên bản hoặc sai giá trị bị từ chối trước khi ghi. Khôi phục chỉ ghi sau khi xác nhận và hoàn tất trong một giao dịch IndexedDB.
- Tệp sao lưu chứa cài đặt hiển thị ở lượt 1. Các lượt thêm dữ liệu người dùng sẽ tăng phiên bản bản sao lưu và đọc lại bản phiên bản 1.

## Dữ liệu nội dung dự kiến trong JSON

ID là chuỗi ổn định để liên kết bài, từ và câu hỏi với dữ liệu học. Nội dung được chia theo cấp hoặc theo nhóm đề để giữ số lượng tệp vừa phải.

| Đối tượng | Trường chính |
| --- | --- |
| Level | id, title, order, chapterIds, finalQuizId |
| Chapter | id, levelId, title, order, lessonIds, reviewQuizId |
| Lesson | id, chapterId, title, order, reference, confidence, vocabularyIds, grammarIds, examples, quizId |
| Vocabulary | id, korean, pronunciation, vietnamese, audio, reference, confidence |
| Grammar | id, pattern, formRules, usage, nuance, contrast, commonErrors, examples, reference, confidence |
| Example | id, korean, pronunciation, vietnamese, audio, reference, confidence |
| Question | id, type, prompt, choices hoặc items, answer, explanation, audio, reference, confidence |
| Quiz | id, scope, ownerId, questionIds |
| ExamPaper | id, topikType, label, sections, scoring, reference, confidence |
| ExamSection | id, skill, durationSeconds, questionIds |

`reference` ghi tài liệu, ấn bản, mục và cấp có thể đối chiếu. `confidence` nhận giá trị `high`, `medium` hoặc `low`. Trường `audio` có thể chứa đường dẫn tệp nội bộ. Mỗi tệp đi kèm cần vào danh sách tải ngoại tuyến của Service Worker. Vị trí còn nghi vấn được đánh dấu [CẦN KIỂM TRA] trong nội dung rà soát.

## Dữ liệu cá nhân dự kiến trong IndexedDB

| Đối tượng | Trường chính |
| --- | --- |
| UserSettings | passingScore, theme, dailyGoal, studySchedule |
| LessonProgress | lessonId, status, bestScore, manualUnlock, completedAt |
| QuizResult | id, quizId, score, answeredAt, answers, wrongQuestionIds |
| ReviewCard | id, vocabularyId hoặc noteId, dueAt, intervalDays, reviewHistory |
| UserNote | id, title, korean, meaning, note, pinned, updatedAt |
| ExamAttempt | id, examId, startedAt, deadlineAt, answers, flaggedQuestions, questionTimes, sectionScores |
| FlaggedItem | id, targetType, targetId, context, reason, createdAt |
| StudyActivity | id, localDate, minutes, vocabularyCount, lessonId |

Quan hệ bằng văn bản

    Level → nhiều Chapter → nhiều Lesson
    Lesson → Vocabulary, Grammar, Example
    Level / Chapter / Lesson → Quiz → nhiều Question
    Quiz → nhiều QuizResult → các Question trả lời sai
    Lesson → LessonProgress
    ExamPaper → nhiều ExamSection → nhiều Question
    ExamPaper → nhiều ExamAttempt
    Vocabulary / UserNote → ReviewCard
    Vocabulary / Example / Question → FlaggedItem

Tiến độ và ghi chú thuộc về thiết bị. Bản sao lưu các phiên bản sau sẽ chứa dữ liệu cá nhân cùng ID tham chiếu. Bài học gốc và đề tích hợp tải lại theo gói nội dung. Đề JSON do người dùng nhập sẽ cần được lưu cùng dữ liệu cá nhân nếu muốn khôi phục sang máy khác.
