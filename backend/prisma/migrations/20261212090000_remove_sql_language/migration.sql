-- Remove SQL as a supported programming language.
-- Deletes every SQL course, skill graph and learner record, then drops the
-- 'SQL' value from "ProgrammingLanguage". Not reversible: the deleted rows are gone.

BEGIN;

-- 1. SQL course (seeded with a fixed id; its modules use the SQL-MOD-* ids).
--    Modules, chapters, lessons, exercises, enrollments and certificates cascade.
DELETE FROM "courses"
WHERE "id" = 'e2b5c7a1-4f8d-4e9b-9c3a-8b7d6e5f4a3b'
   OR "id" IN (SELECT "course_id" FROM "modules" WHERE "module_id" LIKE 'SQL-%');
DELETE FROM "modules" WHERE "module_id" LIKE 'SQL-%';

-- 2. Learner data stored with language = 'SQL'.
--    roadmaps -> pretest_assessments and pretest_attempts -> learner_surveys are
--    ON DELETE RESTRICT, so children go first.
DELETE FROM "roadmap_practical_submissions" WHERE "runner_language" = 'SQL';
DELETE FROM "roadmaps" WHERE "language" = 'SQL';
DELETE FROM "pretest_assessments" WHERE "language" = 'SQL';
DELETE FROM "pretest_question_snapshots" WHERE "language" = 'SQL';
DELETE FROM "pretest_attempts" WHERE "language" = 'SQL';
DELETE FROM "learner_surveys" WHERE "language" = 'SQL';
DELETE FROM "learner_skill_states" WHERE "language" = 'SQL';
DELETE FROM "submissions" WHERE "language" = 'SQL';
DELETE FROM "practice_submissions" WHERE "language" = 'SQL';
DELETE FROM "personalized_exercises" WHERE "language" = 'SQL';
DELETE FROM "skill_graphs" WHERE "language" = 'SQL';
DELETE FROM "learning_interactions" WHERE upper("language") = 'SQL';

-- Practice problems: SQL tag and SQL starter/solution code.
DELETE FROM "problem_tags" WHERE upper("name") = 'SQL' OR lower("slug") = 'sql';
UPDATE "practice_problems"
SET "starter_codes" = "starter_codes" - 'sql' - 'SQL'
WHERE jsonb_typeof("starter_codes") = 'object'
  AND ("starter_codes" ? 'sql' OR "starter_codes" ? 'SQL');
UPDATE "practice_problems"
SET "solution_codes" = "solution_codes" - 'sql' - 'SQL'
WHERE jsonb_typeof("solution_codes") = 'object'
  AND ("solution_codes" ? 'sql' OR "solution_codes" ? 'SQL');

-- Adaptive tables are created at runtime by the API and the skill-tag tables were
-- applied by hand, so they may not exist yet.
DO $$
BEGIN
  IF to_regclass('public.adaptive_learner_states') IS NOT NULL THEN
    DELETE FROM adaptive_learner_states
    WHERE lower(language) = 'sql' OR concept_id LIKE 'SQL-%';
  END IF;
  IF to_regclass('public.adaptive_mastery_events') IS NOT NULL THEN
    DELETE FROM adaptive_mastery_events WHERE concept_id LIKE 'SQL-%';
  END IF;
  IF to_regclass('public.adaptive_generation_runs') IS NOT NULL THEN
    DELETE FROM adaptive_generation_runs WHERE lower(request->>'language') = 'sql';
  END IF;
  -- Skill tags are text-keyed (no enum column), so remove SQL tags explicitly.
  IF to_regclass('public.item_skill_tags') IS NOT NULL THEN
    DELETE FROM item_skill_tags WHERE upper(language) = 'SQL' OR skill_id LIKE 'SQL-%';
  END IF;
  IF to_regclass('public.test_case_skill_tags') IS NOT NULL THEN
    DELETE FROM test_case_skill_tags WHERE skill_id LIKE 'SQL-%';
  END IF;
END $$;

-- 3. Rebuild the enum without 'SQL'. Constraint and column lists are read from
--    the catalog, because some foreign keys were created by `prisma db push`
--    under generated names.
CREATE TEMP TABLE "_pl_constraints" ON COMMIT DROP AS
SELECT c.conrelid::regclass::text AS tbl, c.conname, c.contype,
       replace(pg_get_constraintdef(c.oid), ', ''SQL''::"ProgrammingLanguage"', '') AS def
FROM pg_constraint c
WHERE c.contype IN ('f', 'c')
  AND EXISTS (
    SELECT 1 FROM unnest(c.conkey) AS k(attnum)
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum
    WHERE a.atttypid = '"ProgrammingLanguage"'::regtype
  );

CREATE TEMP TABLE "_pl_columns" ON COMMIT DROP AS
SELECT a.attrelid::regclass::text AS tbl, a.attname AS col,
       pg_get_expr(d.adbin, d.adrelid) AS def
FROM pg_attribute a
JOIN pg_class r ON r.oid = a.attrelid AND r.relkind IN ('r', 'p')
LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
WHERE a.atttypid = '"ProgrammingLanguage"'::regtype AND a.attnum > 0 AND NOT a.attisdropped;

DO $$
DECLARE r record;
BEGIN
  -- Foreign keys first (they depend on unique indexes of other tables), then checks.
  FOR r IN SELECT * FROM "_pl_constraints" ORDER BY (contype = 'f') DESC LOOP
    EXECUTE format('ALTER TABLE %s DROP CONSTRAINT %I', r.tbl, r.conname);
  END LOOP;

  CREATE TYPE "ProgrammingLanguage_new" AS ENUM ('PYTHON', 'JAVASCRIPT', 'CPP', 'C');

  FOR r IN SELECT * FROM "_pl_columns" LOOP
    IF r.def IS NOT NULL THEN
      EXECUTE format('ALTER TABLE %s ALTER COLUMN %I DROP DEFAULT', r.tbl, r.col);
    END IF;
    EXECUTE format(
      'ALTER TABLE %s ALTER COLUMN %I TYPE "ProgrammingLanguage_new" USING (%I::text::"ProgrammingLanguage_new")',
      r.tbl, r.col, r.col);
  END LOOP;

  ALTER TYPE "ProgrammingLanguage" RENAME TO "ProgrammingLanguage_old";
  ALTER TYPE "ProgrammingLanguage_new" RENAME TO "ProgrammingLanguage";
  DROP TYPE "ProgrammingLanguage_old";

  FOR r IN SELECT * FROM "_pl_columns" WHERE def IS NOT NULL LOOP
    EXECUTE format('ALTER TABLE %s ALTER COLUMN %I SET DEFAULT %s', r.tbl, r.col,
      replace(r.def, '"ProgrammingLanguage_old"', '"ProgrammingLanguage"'));
  END LOOP;

  -- Checks before foreign keys; definitions already have 'SQL' removed.
  FOR r IN SELECT * FROM "_pl_constraints" ORDER BY (contype = 'f') LOOP
    EXECUTE format('ALTER TABLE %s ADD CONSTRAINT %I %s', r.tbl, r.conname, r.def);
  END LOOP;
END $$;

COMMIT;
