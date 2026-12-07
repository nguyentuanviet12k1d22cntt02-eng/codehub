-- Khoá bài tuần tự: chỉ THÊM cột/bảng, không sửa hay xoá dữ liệu cũ.
-- Idempotent: chạy lại an toàn.
-- Bản ghi lesson_progress cũ giữ nguyên is_completed; completion_source NULL = LEGACY.

ALTER TABLE "lesson_progress" ADD COLUMN IF NOT EXISTS "read_at" TIMESTAMP(3);
ALTER TABLE "lesson_progress" ADD COLUMN IF NOT EXISTS "quiz_best_score" DOUBLE PRECISION;
ALTER TABLE "lesson_progress" ADD COLUMN IF NOT EXISTS "quiz_passed_at" TIMESTAMP(3);
ALTER TABLE "lesson_progress" ADD COLUMN IF NOT EXISTS "completion_source" TEXT;

-- Bật khoá tuần tự theo từng khoá học (mặc định tắt).
ALTER TABLE "courses" ADD COLUMN IF NOT EXISTS "sequential_unlock" BOOLEAN NOT NULL DEFAULT false;

-- Quyền mở bài ngoài thứ tự: học viên cũ (LEGACY_PROGRESS) hoặc admin mở tay (ADMIN_GRANT).
CREATE TABLE IF NOT EXISTS "lesson_unlocks" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "granted_by" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "lesson_unlocks_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_unlocks_user_id_lesson_id_key" ON "lesson_unlocks"("user_id", "lesson_id");

DO $$ BEGIN
    ALTER TABLE "lesson_unlocks" ADD CONSTRAINT "lesson_unlocks_user_id_fkey"
        FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    ALTER TABLE "lesson_unlocks" ADD CONSTRAINT "lesson_unlocks_lesson_id_fkey"
        FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
