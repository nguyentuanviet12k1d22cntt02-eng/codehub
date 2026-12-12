/**
 * Prisma giả cho getEvidenceBasedUserMastery (spec chấm kỹ năng pha A và B).
 * Dùng chung cho test và cho việc tạo lại file mẫu v4:
 *   npm run build && node tests/fixtures/masteryProfileStub.cjs --write-golden v4|v5
 */
const fs = require('node:fs');
const path = require('node:path');
const { prisma } = require('../../dist/infrastructure/database/prisma');

const U = '11111111-1111-4111-8111-111111111111';
const at = (day, hour) => new Date(Date.UTC(2026, 0, day, hour));
const lesson = lessonId => ({ lessonId, title: `Bài ${lessonId}` });

const exercises = [
    { id: 'E1', difficulty: 'MEDIUM', lesson: lesson('LS-01.01'), starterCode: '# Viết code của bạn ở đây\n' },
    { id: 'E2', difficulty: 'EASY', lesson: lesson('LS-01.02'), starterCode: null },
    { id: 'E3', difficulty: 'HARD', lesson: lesson('LS-04.07') }, // gắn hai kỹ năng
    { id: 'E4', difficulty: 'MEDIUM', lesson: lesson('LS-01.03'), starterCode: 'a = int(input())\n' },
    { id: 'E5', difficulty: 'MEDIUM', lesson: lesson('LS-99.99') }, // không gắn kỹ năng
];
const problems = [
    { id: 'P1', slug: 'two-sum', difficulty: 'MEDIUM', starterCodes: { PYTHON: 'def two_sum(nums, target):\n    pass\n' } },
    // P2 không có trong practice_problem_mappings: chỉ được tính khi người soạn gắn kỹ năng (pha C)
    { id: 'P2', slug: 'count-vowels', difficulty: 'EASY', starterCodes: { PYTHON: 'def count_vowels(s):\n    pass\n' } },
];

// Lời giải đạt (pha B phân tích kỹ năng đã dùng).
const CODE = {
    S2: 'counts = {}\nfor word in input().split():\n    counts[word] = counts.get(word, 0) + 1\nprint(counts)\n',
    S4: 'name = input()\nprint(f"Xin chao {name}")\n',
    S9: 'a = int(input())\nprint(a * 2)\n',
    S10: 'print("khong gan ky nang")\n',
    Q3: 'def count_vowels(s):\n    n = 0\n    i = 0\n    while i < len(s):\n        if s[i] in "aeiou":\n            n += 1\n        i += 1\n    return n\n',
    Q2: 'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n',
};

const submissions = [
    { id: 'S1', exerciseId: 'E1', status: 'FAILED', submittedAt: at(5, 1) },
    { id: 'S2', exerciseId: 'E1', status: 'PASSED', submittedAt: at(5, 2), code: CODE.S2 },
    { id: 'S3', exerciseId: 'E1', status: 'FAILED', submittedAt: at(6, 1) }, // sau khi đã đạt
    { id: 'S4', exerciseId: 'E2', status: 'PASSED', submittedAt: at(6, 2), code: CODE.S4 },
    { id: 'S5', exerciseId: 'E3', status: 'FAILED', submittedAt: at(7, 1) },
    { id: 'S6', exerciseId: 'E3', status: 'FAILED', submittedAt: at(7, 2) },
    { id: 'S7', exerciseId: 'E3', status: 'PENDING', submittedAt: at(7, 3) },
    { id: 'S8', exerciseId: 'E4', status: 'FAILED', submittedAt: at(8, 1) }, // lỗi hạ tầng
    { id: 'S9', exerciseId: 'E4', status: 'PASSED', submittedAt: at(8, 2), code: CODE.S9 },
    { id: 'S10', exerciseId: 'E5', status: 'PASSED', submittedAt: at(8, 3), code: CODE.S10 },
];
const practiceSubmissions = [
    { id: 'Q1', problemId: 'P1', status: 'FAILED', submittedAt: at(9, 1) }, // không có learning_interaction
    { id: 'Q2', problemId: 'P1', status: 'PASSED', submittedAt: at(9, 2), code: CODE.Q2 },
    { id: 'Q3', problemId: 'P2', status: 'PASSED', submittedAt: at(9, 3), code: CODE.Q3 },
];
const interactions = [
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S1', errorType: 'RUNTIME_ERROR', testsPassed: 3, testsTotal: 5,
        payload: { errorSummary: 'Traceback (most recent call last):\n  File "main.py", line 3, in <module>\nKeyError: \'xin\'',
            // Pha C3: testCaseId T1..T5; chỉ có tác dụng khi test_case_skill_tags có nhãn
            testOutcomes: [1, 2, 3, 4, 5].map(n => ({ caseIndex: n, testCaseId: `T${n}`, passed: n <= 3 })) } },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S2', errorType: null, testsPassed: 5, testsTotal: 5 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S5', errorType: 'SYNTAX_ERROR', testsPassed: 0, testsTotal: 4 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S6', errorType: 'RUNTIME_ERROR', testsPassed: 2, testsTotal: 4 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S8', errorType: 'INFRA_ERROR', testsPassed: 0, testsTotal: 5 },
];
const adaptiveEvents = [
    { concept_id: 'PY-BASICS-01', policy_version: 'evidence_policy_v4', evidence: { evidence: { passed_cases: 2, total_cases: 3 } }, created_at: at(10, 1), status: 'FAILED', exercise_id: 'A1', difficulty: 'MEDIUM' },
    { concept_id: 'PY-BASICS-01', policy_version: 'evidence_policy_v4', evidence: { evidence: { passed_cases: 3, total_cases: 3 } }, created_at: at(10, 2), status: 'PASSED', exercise_id: 'A1', difficulty: 'MEDIUM' },
];

/**
 * Nhãn kỹ năng (bảng item_skill_tags) trả cho truy vấn của getItemSkillTags.
 * 'missing' giả lập DB chưa áp migration.
 */
let skillTagRows = [];
const setSkillTags = rows => { skillTagRows = rows; };
/** Nhãn kỹ năng của test case (bảng test_case_skill_tags, pha C3); 'missing' = chưa áp migration. */
let testCaseTagRows = [];
const setTestCaseTags = rows => { testCaseTagRows = rows; };

function installStub(after) {
    const stubs = {
        user: { findUnique: async () => ({ username: 'hocvien', email: 'hv@example.test' }) },
        codingExercise: { findMany: async () => exercises },
        practiceProblem: { findMany: async () => problems },
        submission: { findMany: async ({ where }) => (where.userId === U ? submissions.filter(row => !where.status || row.status === where.status) : []) },
        practiceSubmission: { findMany: async ({ where }) => (where.userId === U ? practiceSubmissions.filter(row => !where.status || row.status === where.status) : []) },
        learningInteraction: {
            findMany: async ({ where }) => interactions.filter(row => where.userId === U
                && where.sourceType.in.includes(row.sourceType)),
        },
    };
    const originals = {};
    for (const [model, methods] of Object.entries(stubs)) {
        originals[model] = prisma[model];
        prisma[model] = methods;
    }
    originals.$executeRawUnsafe = prisma.$executeRawUnsafe;
    originals.$queryRawUnsafe = prisma.$queryRawUnsafe;
    prisma.$executeRawUnsafe = async () => 0;
    prisma.$queryRawUnsafe = async (query, userId) => {
        if (/test_case_skill_tags/.test(query)) {
            if (testCaseTagRows === 'missing') throw Object.assign(new Error('relation "test_case_skill_tags" does not exist'), { code: 'P2010', meta: { code: '42P01' } });
            return testCaseTagRows;
        }
        if (/item_skill_tags/.test(query)) {
            if (skillTagRows === 'missing') throw Object.assign(new Error('relation "item_skill_tags" does not exist'), { code: 'P2010', meta: { code: '42P01' } });
            return skillTagRows;
        }
        return /adaptive_mastery_events/.test(query) && userId === U ? adaptiveEvents : [];
    };
    const restore = () => { Object.assign(prisma, originals); skillTagRows = []; testCaseTagRows = []; };
    if (after) after(restore);
    return restore;
}

/** JSON hoá để so sánh: Date thành chuỗi ISO. */
const plain = value => JSON.parse(JSON.stringify(value));

const goldenPath = version => path.join(__dirname, `masteryProfile.${version}.golden.json`);
const GOLDEN = goldenPath('v4');

module.exports = { U, installStub, plain, GOLDEN, goldenPath, setSkillTags, setTestCaseTags };

if (require.main === module && process.argv.includes('--write-golden')) {
    (async () => {
        const version = process.argv[process.argv.indexOf('--write-golden') + 1] || 'v4';
        process.env.MASTERY_POLICY_VERSION = version;
        const restore = installStub();
        const { getEvidenceBasedUserMastery } = require('../../dist/modules/recommendations/recommendationController');
        const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
        restore();
        fs.writeFileSync(goldenPath(version), `${JSON.stringify(result, null, 2)}\n`);
        console.log(`wrote ${goldenPath(version)}`);
        process.exit(0);
    })().catch(error => { console.error(error); process.exit(1); });
}
