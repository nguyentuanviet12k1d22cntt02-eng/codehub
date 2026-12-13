-- Lượt chẩn đoán sau khảo sát (spec lộ trình mục 6, A3–A5). Cần migration 20261213120000_diagnostic_item_pool trước.
-- Giữ đúng các câu trong src/modules/diagnostics/diagnosticSessionSchema.ts (test kiểm tra).
CREATE TABLE IF NOT EXISTS diagnostic_sessions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    survey_id uuid NOT NULL REFERENCES learner_surveys(id) ON DELETE CASCADE,
    language text NOT NULL,
    goal_id text NOT NULL,
    graph_version text NOT NULL,
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','COMPLETED')),
    plan jsonb NOT NULL,
    profile jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz,
    UNIQUE (user_id, survey_id)
);

CREATE INDEX IF NOT EXISTS diagnostic_sessions_user ON diagnostic_sessions(user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS diagnostic_session_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    session_id uuid NOT NULL REFERENCES diagnostic_sessions(id) ON DELETE CASCADE,
    position integer NOT NULL CHECK (position >= 1),
    module_id text NOT NULL,
    skill_id text NOT NULL,
    difficulty text CHECK (difficulty IN ('EASY','MEDIUM','HARD')),
    pool_item_id uuid REFERENCES diagnostic_pool_items(id) ON DELETE SET NULL,
    artifact jsonb,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','PASSED','FAILED','SKIPPED')),
    passed_cases integer,
    total_cases integer,
    error_category text,
    created_at timestamptz NOT NULL DEFAULT now(),
    graded_at timestamptz,
    UNIQUE (session_id, position),
    CHECK (status = 'SKIPPED' OR (artifact IS NOT NULL AND difficulty IS NOT NULL))
);

CREATE INDEX IF NOT EXISTS diagnostic_session_items_pool ON diagnostic_session_items(pool_item_id);

CREATE TABLE IF NOT EXISTS diagnostic_submissions (
    id uuid PRIMARY KEY,
    session_item_id uuid NOT NULL REFERENCES diagnostic_session_items(id) ON DELETE CASCADE,
    user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    code text NOT NULL,
    code_hash text NOT NULL,
    status text NOT NULL CHECK (status IN ('RUNNING','PASSED','FAILED','INFRA_ERROR')),
    result jsonb,
    error_category text,
    guidance jsonb,
    created_at timestamptz NOT NULL DEFAULT now(),
    graded_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS diagnostic_submissions_one_per_item ON diagnostic_submissions(session_item_id) WHERE status IN ('RUNNING','PASSED','FAILED');

