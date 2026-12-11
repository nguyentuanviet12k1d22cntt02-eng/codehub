/**
 * evidence_policy_v5 — chấm kỹ năng theo bài (spec .agent/specs/skill-mastery-scoring-phase-a-2026-12-11.md, mục 5).
 * Prisma giả, không cần DB, < 5 giây.
 * Chạy: npm run build && node --test tests/masteryPolicyV5.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const v5 = require('../dist/modules/adaptive/masteryPolicyV5');
const { U, installStub, plain, GOLDEN } = require('./fixtures/masteryProfileStub.cjs');
const { getEvidenceBasedUserMastery } = require('../dist/modules/recommendations/recommendationController');

const at = minute => new Date(Date.UTC(2026, 0, 1, 0, minute));
const fail = (minute, errorType = 'WRONG_OUTPUT', extra = {}) => ({ status: 'FAILED', errorType, at: at(minute), ...extra });
const pass = minute => ({ status: 'PASSED', errorType: null, at: at(minute) });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} ≈ ${expected}`);
const item = (score, extra = {}) => ({ score, counted: 1, failedBeforePass: 0, passed: score >= .5, lastAt: at(0), difficulty: 'MEDIUM', source: 'COURSE_SANDBOX', ...extra });
const masteryOf = attempts => v5.aggregateSkill([{ ...v5.scoreExercise(attempts), difficulty: 'MEDIUM', source: 'COURSE_SANDBOX' }]).mastery;

test('đạt ngay lần đầu: điểm bài 1,0, mastery 0,6667', () => {
    assert.equal(v5.scoreExercise([pass(1)]).score, 1);
    near(masteryOf([pass(1)]), .6667);
});

test('sai output một lần rồi đạt: điểm bài 0,90, mastery 0,6333', () => {
    const scored = v5.scoreExercise([fail(1), pass(2)]);
    assert.equal(scored.score, .9);
    assert.equal(scored.counted, 2);
    assert.equal(scored.failedBeforePass, 1);
    near(masteryOf([fail(1), pass(2)]), .6333);
});

test('lỗi cú pháp và biên dịch bị phạt nhẹ hơn', () => {
    assert.equal(v5.scoreExercise([fail(1, 'SYNTAX_ERROR'), fail(2, 'COMPILE_ERROR'), pass(3)]).score, .9);
    assert.equal(v5.scoreExercise([fail(1, 'RUNTIME_ERROR'), fail(2, 'TIMEOUT'), pass(3)]).score, .8);
});

test('tổng phạt có trần 0,7: đạt sau rất nhiều lần sai còn 0,3', () => {
    const attempts = [1, 2, 3, 4, 5, 6, 7, 8, 9].map(minute => fail(minute)).concat(pass(10));
    assert.equal(v5.scoreExercise(attempts).score, .3);
    near(masteryOf(attempts), .4333);
});

test('bài nào cũng đạt sau rất nhiều lần sai thì vẫn là "Cần hỗ trợ"', () => {
    const struggling = v5.aggregateSkill([item(.3), item(.3), item(.3)]);
    near(struggling.mastery, 1.9 / 5);
    assert.equal(struggling.level, 'NEEDS_SUPPORT');
});

test('bỏ dở không bao giờ được điểm cao hơn đạt ở lượt kế tiếp', () => {
    for (let fails = 1; fails <= 10; fails += 1) {
        const failed = [...Array(fails)].map((_, index) => fail(index, 'WRONG_OUTPUT', { testsPassed: 9, testsTotal: 10 }));
        assert.ok(v5.scoreExercise(failed).score < v5.scoreExercise([...failed, pass(fails)]).score, `${fails} lượt sai`);
    }
});

test('chưa đạt nhưng đúng một phần: nửa điểm theo tỉ lệ test tốt nhất, nhân hệ số phạt', () => {
    const attempts = [fail(1, 'WRONG_OUTPUT', { testsPassed: 1, testsTotal: 5 }), fail(2, 'WRONG_OUTPUT', { testsPassed: 3, testsTotal: 5 })];
    const scored = v5.scoreExercise(attempts);
    assert.equal(scored.score, .24); // 0,5 × 3/5 × (1 − 0,2)
    assert.equal(scored.passed, false);
    near(masteryOf(attempts), .4133);
});

test('lượt cũ không có learning_interaction: phạt 0,10, tỉ lệ test coi như 0', () => {
    const legacy = { status: 'FAILED', at: at(1) };
    assert.equal(v5.scoreExercise([legacy, pass(2)]).score, .9);
    assert.equal(v5.scoreExercise([legacy]).score, 0);
});

test('nộp lại sau khi đã đạt không đổi điểm', () => {
    assert.deepEqual(v5.scoreExercise([fail(1), pass(2), fail(3), fail(4)]), v5.scoreExercise([fail(1), pass(2)]));
});

test('lượt thứ tự lộn xộn vẫn được xếp theo thời gian', () => {
    assert.equal(v5.scoreExercise([pass(5), fail(1)]).score, .9);
});

test('lỗi hạ tầng và lượt đang chờ bị bỏ qua', () => {
    assert.equal(v5.scoreExercise([fail(1, 'INFRA_ERROR'), { status: 'PENDING', at: at(2) }]), null);
    assert.equal(v5.scoreExercise([fail(1, 'INFRA_ERROR'), pass(2)]).score, 1);
});

test('đã vững cần ít nhất 3 bài khác nhau', () => {
    const two = v5.aggregateSkill([item(1), item(1)]);
    assert.equal(two.mastery, .75);
    assert.equal(two.level, 'DEVELOPING');
    const three = v5.aggregateSkill([item(1), item(1), item(1)]);
    assert.equal(three.mastery, .8);
    assert.equal(three.level, 'MASTERED');
    assert.equal(v5.aggregateSkill([item(.2)]).level, 'NEEDS_SUPPORT');
});

test('độ khó làm bài khó nặng ký hơn, confidence theo tổng trọng số', () => {
    const hard = v5.aggregateSkill([item(1, { difficulty: 'HARD' })]);
    near(hard.mastery, 2.2 / 3.2);
    near(hard.confidence, 1 - Math.exp(-1.2 / 3));
    near(hard.evidence_weight, 1.2);
});

test('nhãn hồ sơ dùng cùng ngưỡng với level', () => {
    assert.equal(v5.profileOf(null, 0), 'NEW');
    assert.equal(v5.profileOf(.8, 5), 'EXCELLENT');
    assert.equal(v5.profileOf(.8, 4), 'AVERAGE');
    assert.equal(v5.profileOf(.4, 3), 'STRUGGLING');
    assert.equal(v5.profileOf(.4, 2), 'AVERAGE');
});

test('cờ chính sách: v5/v6 phải ghi rõ, còn lại là v4', () => {
    assert.equal(v5.masteryPolicyVersion(undefined), 'v4');
    assert.equal(v5.masteryPolicyVersion('V5 '), 'v5');
    assert.equal(v5.masteryPolicyVersion('v6'), 'v6');
    assert.equal(v5.masteryPolicyVersion('v7'), 'v4');
});

test('cờ v4 giữ nguyên kết quả cũ (file mẫu)', async t => {
    process.env.MASTERY_POLICY_VERSION = 'v4';
    t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
    installStub(restore => t.after(restore));
    const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
    assert.deepEqual(result, JSON.parse(fs.readFileSync(GOLDEN, 'utf8')));
});

test('cờ v5: gộp theo bài, giữ hình dạng dữ liệu cũ và thêm trường mới', async t => {
    process.env.MASTERY_POLICY_VERSION = 'v5';
    t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
    installStub(restore => t.after(restore));
    const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
    const golden = JSON.parse(fs.readFileSync(GOLDEN, 'utf8'));

    for (const [skill, oldEvidence] of Object.entries(golden.evidence)) {
        for (const [key, value] of Object.entries(oldEvidence)) {
            assert.equal(typeof result.evidence[skill][key], typeof value, `${skill}.${key}`);
        }
    }
    for (const key of Object.keys(golden.stats)) assert.ok(key in result.stats, `stats.${key}`);
    assert.equal(result.model_metadata.engine, 'evidence_policy_v5');
    assert.deepEqual(Object.keys(result.evidence).sort(), Object.keys(golden.evidence).sort());

    // PY-BASICS-01: E1 (sai rồi đạt, 0,9), E2 (EASY, 1), E4 (lỗi hạ tầng bỏ qua, 1), A1 (adaptive, 0,9)
    const basics = result.evidence['PY-BASICS-01'];
    near(basics.mastery, 4.6 / 5.8);
    assert.equal(basics.items, 4);
    assert.equal(basics.items_passed, 4);
    assert.equal(basics.attempts, 6);
    assert.equal(basics.failed, 2);
    assert.equal(basics.level, 'MASTERED');
    assert.equal(basics.source, 'MIXED_VERIFIED');
    assert.equal(basics.last_assessed_at, new Date(Date.UTC(2026, 0, 10, 2)).toISOString());

    // E3 (HARD, gắn 2 kỹ năng): chưa đạt, tốt nhất 2/4 test, phạt 0,05 + 0,10 → 0,5 × 0,5 × 0,85; lượt PENDING bỏ qua
    for (const skill of ['PY-EXC-02', 'PY-EXC-03']) {
        near(result.evidence[skill].mastery, (1 + 1.2 * .2125) / 3.2);
        assert.equal(result.evidence[skill].attempts, 2);
        assert.equal(result.evidence[skill].level, 'NEEDS_SUPPORT');
    }

    // P1: lượt sai không có learning_interaction (phạt 0,10) rồi đạt
    near(result.evidence['PY-DICT-02'].mastery, 1.9 / 3);
    assert.equal(result.evidence['PY-DICT-02'].level, 'DEVELOPING');

    assert.equal(result.mastery['Evidence-Based']['PY-BASICS-01'], basics.mastery);
    assert.equal(result.stats.items_total, 6);
    assert.equal(result.stats.observed_skills, 4);
    assert.equal(result.student_meta.profile, 'AVERAGE');
    assert.ok(result.stats.overall_mastery > golden.stats.overall_mastery);
});
