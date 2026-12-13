-- Kho bài chẩn đoán do AI sinh (spec lộ trình mục 6, A1). Áp tay hoặc để job nạp kho tự tạo khi khởi động.
-- Giữ đúng các câu trong src/modules/diagnostics/diagnosticPoolSchema.ts (test kiểm tra).
CREATE TABLE IF NOT EXISTS diagnostic_pool_items (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    language text NOT NULL CHECK (language IN ('PYTHON','JAVASCRIPT','CPP')),
    skill_id text NOT NULL,
    difficulty text NOT NULL CHECK (difficulty IN ('EASY','MEDIUM','HARD')),
    exercise_id uuid NOT NULL UNIQUE,
    title text NOT NULL,
    artifact jsonb NOT NULL,
    artifact_hash text NOT NULL UNIQUE CHECK (artifact_hash ~ '^[a-f0-9]{64}$'),
    qc_status text NOT NULL CHECK (qc_status = 'VERIFIED'),
    gate jsonb NOT NULL CHECK (coalesce(gate->>'approved', '') = 'true' AND coalesce(gate->>'artifact_hash', '') = artifact_hash),
    generator_trace_id text NOT NULL,
    status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','RETIRED')),
    retired_reason text,
    retired_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS diagnostic_pool_items_cell ON diagnostic_pool_items(language, skill_id, difficulty, status);

CREATE TABLE IF NOT EXISTS diagnostic_pool_attempts (
    trace_id text PRIMARY KEY,
    language text NOT NULL,
    skill_id text NOT NULL,
    difficulty text NOT NULL,
    status text NOT NULL CHECK (status IN ('RUNNING','SUCCEEDED','FAILED','DEFERRED')),
    error_code text,
    pool_item_id uuid REFERENCES diagnostic_pool_items(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    finished_at timestamptz
);

CREATE INDEX IF NOT EXISTS diagnostic_pool_attempts_cell ON diagnostic_pool_attempts(language, skill_id, difficulty, created_at DESC);

CREATE INDEX IF NOT EXISTS diagnostic_pool_attempts_time ON diagnostic_pool_attempts(created_at);

CREATE UNIQUE INDEX IF NOT EXISTS diagnostic_pool_attempts_one_running ON diagnostic_pool_attempts(language, skill_id, difficulty) WHERE status = 'RUNNING';

