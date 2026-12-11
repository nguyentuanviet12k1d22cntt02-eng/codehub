-- Spec chấm kỹ năng pha C (C1): kỹ năng do người soạn gắn cho từng bài.
-- Áp tay lên DB production (migration không tự chạy khi deploy). Code chạy được khi bảng chưa có.
CREATE TABLE IF NOT EXISTS "item_skill_tags" (
    "item_type"  TEXT NOT NULL CHECK ("item_type" IN ('COURSE_EXERCISE', 'PRACTICE_PROBLEM')),
    "item_id"    UUID NOT NULL,
    "language"   TEXT NOT NULL,
    "skill_id"   TEXT NOT NULL,
    "role"       TEXT NOT NULL CHECK ("role" IN ('PRIMARY', 'SECONDARY')),
    "updated_by" UUID,
    "updated_at" TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "item_skill_tags_pkey" PRIMARY KEY ("item_type", "item_id", "language", "skill_id")
);

CREATE INDEX IF NOT EXISTS "item_skill_tags_item_type_language_idx" ON "item_skill_tags" ("item_type", "language");
