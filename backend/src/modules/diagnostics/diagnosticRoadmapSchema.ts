/**
 * Bảng lần nộp bài luyện tập AI của mục lộ trình (spec lộ trình mục 6, A7). Giống các bảng chẩn đoán:
 * migration không tự chạy khi deploy nên service tạo bảng khi cần;
 * prisma/migrations/20261213180000_roadmap_practice_attempts/migration.sql chứa đúng các câu này (test kiểm tra).
 * Cần roadmap_items và diagnostic_pool_items có trước.
 */
export const ROADMAP_PRACTICE_MIGRATION = '20261213180000_roadmap_practice_attempts';

export const PRACTICE_SCHEMA_STATEMENTS = [
`CREATE TABLE IF NOT EXISTS roadmap_practice_attempts (
    id uuid PRIMARY KEY,
    roadmap_item_id uuid NOT NULL REFERENCES roadmap_items(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    pool_item_id uuid NOT NULL REFERENCES diagnostic_pool_items(id) ON DELETE RESTRICT,
    artifact_hash text NOT NULL,
    code text NOT NULL,
    code_hash text NOT NULL,
    status text NOT NULL CHECK (status IN ('RUNNING','PASSED','FAILED','INFRA_ERROR')),
    result jsonb,
    error_category text,
    passed_cases integer,
    total_cases integer,
    created_at timestamptz NOT NULL DEFAULT now(),
    graded_at timestamptz
)`,
`CREATE UNIQUE INDEX IF NOT EXISTS roadmap_practice_one_running ON roadmap_practice_attempts(roadmap_item_id) WHERE status = 'RUNNING'`,
`CREATE INDEX IF NOT EXISTS roadmap_practice_passed ON roadmap_practice_attempts(roadmap_item_id, graded_at) WHERE status = 'PASSED'`,
];

export const BRIDGE_COUNT_MIGRATION = '20261214090000_pretest_attempt_diagnostic_count';

/**
 * Bản ghi "cầu nối" của lượt chẩn đoán có 6–8 bài, còn ràng buộc Pre-test cũ đòi 12–15 câu nên INSERT bị từ chối.
 * Chỉ nới cho scoring_version của chẩn đoán; Pre-test vẫn giữ 12–15 câu, 30 phút. Chạy lại nhiều lần được.
 */
export const BRIDGE_CONSTRAINT_STATEMENTS = [
`DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pretest_attempt_question_count'
        AND conrelid = 'pretest_attempts'::regclass AND pg_get_constraintdef(oid) LIKE '%diagnostic-ai/1.0.0%') THEN
        ALTER TABLE pretest_attempts
            DROP CONSTRAINT IF EXISTS pretest_attempt_question_count,
            ADD CONSTRAINT pretest_attempt_question_count CHECK (
                (total_questions BETWEEN 12 AND 15 AND duration_minutes = 30)
                OR (scoring_version = 'diagnostic-ai/1.0.0' AND total_questions BETWEEN 1 AND 15));
    END IF;
END $$`,
];
