-- Spec chấm kỹ năng pha C (C3): kỹ năng do người soạn gắn cho từng test case.
-- test_case_id: id trong test_cases / practice_test_cases, hoặc "<exerciseId>:extra:<n>" cho test bổ sung (nên là text).
-- Áp tay lên DB production (migration không tự chạy khi deploy). Code chạy được khi bảng chưa có.
CREATE TABLE IF NOT EXISTS "test_case_skill_tags" (
    "test_case_id" TEXT NOT NULL,
    "skill_id"     TEXT NOT NULL,
    "updated_by"   UUID,
    "updated_at"   TIMESTAMPTZ NOT NULL DEFAULT now(),
    CONSTRAINT "test_case_skill_tags_pkey" PRIMARY KEY ("test_case_id", "skill_id")
);
