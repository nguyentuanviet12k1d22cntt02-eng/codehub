-- Cho phép bản ghi cầu nối của bài chẩn đoán AI (6–8 bài) trong pretest_attempts.
DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'pretest_attempt_question_count'
        AND conrelid = 'pretest_attempts'::regclass AND pg_get_constraintdef(oid) LIKE '%diagnostic-ai/1.0.0%') THEN
        ALTER TABLE pretest_attempts
            DROP CONSTRAINT IF EXISTS pretest_attempt_question_count,
            ADD CONSTRAINT pretest_attempt_question_count CHECK (
                (total_questions BETWEEN 12 AND 15 AND duration_minutes = 30)
                OR (scoring_version = 'diagnostic-ai/1.0.0' AND total_questions BETWEEN 1 AND 15));
    END IF;
END $$;
