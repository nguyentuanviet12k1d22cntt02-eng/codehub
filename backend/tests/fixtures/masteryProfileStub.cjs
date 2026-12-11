/**
 * Prisma giả cho getEvidenceBasedUserMastery (spec chấm kỹ năng pha A).
 * Dùng chung cho test và cho việc tạo lại file mẫu v4:
 *   npm run build && node tests/fixtures/masteryProfileStub.cjs --write-golden
 */
const fs = require('node:fs');
const path = require('node:path');
const { prisma } = require('../../dist/infrastructure/database/prisma');

const U = '11111111-1111-4111-8111-111111111111';
const at = (day, hour) => new Date(Date.UTC(2026, 0, day, hour));
const lesson = lessonId => ({ lessonId, title: `Bài ${lessonId}` });

const exercises = [
    { id: 'E1', difficulty: 'MEDIUM', lesson: lesson('LS-01.01') },
    { id: 'E2', difficulty: 'EASY', lesson: lesson('LS-01.02') },
    { id: 'E3', difficulty: 'HARD', lesson: lesson('LS-04.07') }, // gắn hai kỹ năng
    { id: 'E4', difficulty: 'MEDIUM', lesson: lesson('LS-01.03') },
    { id: 'E5', difficulty: 'MEDIUM', lesson: lesson('LS-99.99') }, // không gắn kỹ năng
];
const problems = [{ id: 'P1', slug: 'two-sum', difficulty: 'MEDIUM' }];

const submissions = [
    { id: 'S1', exerciseId: 'E1', status: 'FAILED', submittedAt: at(5, 1) },
    { id: 'S2', exerciseId: 'E1', status: 'PASSED', submittedAt: at(5, 2) },
    { id: 'S3', exerciseId: 'E1', status: 'FAILED', submittedAt: at(6, 1) }, // sau khi đã đạt
    { id: 'S4', exerciseId: 'E2', status: 'PASSED', submittedAt: at(6, 2) },
    { id: 'S5', exerciseId: 'E3', status: 'FAILED', submittedAt: at(7, 1) },
    { id: 'S6', exerciseId: 'E3', status: 'FAILED', submittedAt: at(7, 2) },
    { id: 'S7', exerciseId: 'E3', status: 'PENDING', submittedAt: at(7, 3) },
    { id: 'S8', exerciseId: 'E4', status: 'FAILED', submittedAt: at(8, 1) }, // lỗi hạ tầng
    { id: 'S9', exerciseId: 'E4', status: 'PASSED', submittedAt: at(8, 2) },
    { id: 'S10', exerciseId: 'E5', status: 'PASSED', submittedAt: at(8, 3) },
];
const practiceSubmissions = [
    { id: 'Q1', problemId: 'P1', status: 'FAILED', submittedAt: at(9, 1) }, // không có learning_interaction
    { id: 'Q2', problemId: 'P1', status: 'PASSED', submittedAt: at(9, 2) },
];
const interactions = [
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S1', errorType: 'WRONG_OUTPUT', testsPassed: 3, testsTotal: 5 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S2', errorType: null, testsPassed: 5, testsTotal: 5 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S5', errorType: 'SYNTAX_ERROR', testsPassed: 0, testsTotal: 4 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S6', errorType: 'RUNTIME_ERROR', testsPassed: 2, testsTotal: 4 },
    { sourceType: 'COURSE_SUBMISSION', sourceRecordId: 'S8', errorType: 'INFRA_ERROR', testsPassed: 0, testsTotal: 5 },
];
const adaptiveEvents = [
    { concept_id: 'PY-BASICS-01', policy_version: 'evidence_policy_v4', evidence: { evidence: { passed_cases: 2, total_cases: 3 } }, created_at: at(10, 1), status: 'FAILED', exercise_id: 'A1', difficulty: 'MEDIUM' },
    { concept_id: 'PY-BASICS-01', policy_version: 'evidence_policy_v4', evidence: { evidence: { passed_cases: 3, total_cases: 3 } }, created_at: at(10, 2), status: 'PASSED', exercise_id: 'A1', difficulty: 'MEDIUM' },
];

function installStub(after) {
    const stubs = {
        user: { findUnique: async () => ({ username: 'hocvien', email: 'hv@example.test' }) },
        codingExercise: { findMany: async () => exercises },
        practiceProblem: { findMany: async () => problems },
        submission: { findMany: async ({ where }) => (where.userId === U ? submissions : []) },
        practiceSubmission: { findMany: async ({ where }) => (where.userId === U ? practiceSubmissions : []) },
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
    prisma.$queryRawUnsafe = async (sql, userId) => (/adaptive_mastery_events/.test(sql) && userId === U ? adaptiveEvents : []);
    const restore = () => Object.assign(prisma, originals);
    if (after) after(restore);
    return restore;
}

/** JSON hoá để so sánh: Date thành chuỗi ISO. */
const plain = value => JSON.parse(JSON.stringify(value));

const GOLDEN = path.join(__dirname, 'masteryProfile.v4.golden.json');

module.exports = { U, installStub, plain, GOLDEN };

if (require.main === module && process.argv.includes('--write-golden')) {
    (async () => {
        process.env.MASTERY_POLICY_VERSION = 'v4';
        const restore = installStub();
        const { getEvidenceBasedUserMastery } = require('../../dist/modules/recommendations/recommendationController');
        const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
        restore();
        fs.writeFileSync(GOLDEN, `${JSON.stringify(result, null, 2)}\n`);
        console.log(`wrote ${GOLDEN}`);
        process.exit(0);
    })().catch(error => { console.error(error); process.exit(1); });
}
