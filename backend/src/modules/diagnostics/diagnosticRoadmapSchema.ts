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
