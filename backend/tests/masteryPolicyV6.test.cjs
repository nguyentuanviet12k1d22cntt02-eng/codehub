/**
 * evidence_policy_v6 — một bài, nhiều kỹ năng (spec .agent/specs/skill-mastery-scoring-phase-b-2026-12-11.md, mục 6).
 * Prisma giả, không cần DB. Bộ phát hiện kỹ năng gọi python (CI và Docker backend đều có).
 * Chạy: npm run build && node --test tests/masteryPolicyV6.test.cjs
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const v6 = require('../dist/modules/adaptive/masteryPolicyV6');
const detector = require('../dist/modules/adaptive/skillDetector');
const { U, installStub, plain, goldenPath } = require('./fixtures/masteryProfileStub.cjs');
const { getEvidenceBasedUserMastery } = require('../dist/modules/recommendations/recommendationController');

const at = minute => new Date(Date.UTC(2026, 0, 1, 0, minute));
const fail = (minute, errorType = 'WRONG_OUTPUT', extra = {}) => ({ status: 'FAILED', errorType, at: at(minute), ...extra });
const pass = minute => ({ status: 'PASSED', errorType: null, at: at(minute) });
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-4, `${actual} ≈ ${expected}`);

const graph = require('../src/infrastructure/data/pythonSkillGraph.json');
const prereq = new Map(graph.skills.map(skill => [skill.id, skill.prerequisites || []]));
const context = {
    prerequisites: id => prereq.get(id) || [],
    errorMappings: graph.error_mappings,
    validSkills: new Set(graph.skills.map(skill => skill.id)),
};
const group = (concepts, attempts, usedSkills, difficulty = 'MEDIUM') => ({ concepts, difficulty, source: 'COURSE_SANDBOX', attempts, usedSkills });
const roles = items => Object.fromEntries(items.map(item => [`${item.role}:${item.skill}`, item.score]));

test('tên ngoại lệ: lấy cái cuối cùng trong traceback', () => {
    assert.equal(v6.exceptionName('Traceback ...\n  File "a.py"\nKeyError: 3'), 'KeyError');
    assert.equal(v6.exceptionName('During handling of TypeError ...\nValueError: bad'), 'ValueError');
    assert.equal(v6.exceptionName('MyCustomException: x'), 'MyCustomException');
    assert.equal(v6.exceptionName('timeout'), null);
    assert.equal(v6.exceptionName(null), null);
});

test('kỹ năng dùng trong lời giải đạt được cộng với w = 0,3', () => {
    const items = v6.scoreExerciseRoles(group(['PY-DICT-01'], [pass(1)], ['PY-FLOW-03', 'PY-STRING-02', 'PY-DICT-01', 'PY-KHONG-CO']), context);
    const scores = roles(items);
    assert.equal(scores['PRIMARY:PY-DICT-01'], 1);
    assert.equal(scores['USED:PY-FLOW-03'], 1);
    assert.equal(scores['USED:PY-STRING-02'], 1);
    assert.ok(!('USED:PY-DICT-01' in scores), 'kỹ năng chính không lặp lại ở vai trò USED');
    assert.ok(!('USED:PY-KHONG-CO' in scores), 'bỏ mã kỹ năng không có trong đồ thị');
    // tiên quyết của PY-DICT-01: LIST-01, TUPLE-01
    assert.equal(scores['PREREQ:PY-LIST-01'], 1);
    assert.equal(scores['PREREQ:PY-TUPLE-01'], 1);
});

test('bài chưa đạt chỉ cho bằng chứng kỹ năng chính', () => {
    const items = v6.scoreExerciseRoles(group(['PY-DICT-02'], [fail(1), fail(2)], ['PY-FLOW-03']), context);
    assert.deepEqual(items.map(item => item.role), ['PRIMARY']);
});

test('lỗi KeyError trong bài vòng lặp được quy về kỹ năng dict đang dùng', () => {
    const items = v6.scoreExerciseRoles(group(['PY-FLOW-03'],
        [fail(1, 'RUNTIME_ERROR', { exception: 'KeyError' }), pass(2)], ['PY-DICT-01', 'PY-STRING-02']), context);
    const scores = roles(items);
    assert.equal(scores['PRIMARY:PY-FLOW-03'], 1);
    near(scores['USED:PY-DICT-01'], .9);
    assert.equal(scores['USED:PY-STRING-02'], 1);
});

test('lỗi khớp kỹ năng chính thì vẫn trừ kỹ năng chính', () => {
    const items = v6.scoreExerciseRoles(group(['PY-DICT-02'],
        [fail(1, 'RUNTIME_ERROR', { exception: 'KeyError' }), pass(2)], ['PY-DICT-01']), context);
    const scores = roles(items);
    near(scores['PRIMARY:PY-DICT-02'], .9);
    assert.equal(scores['USED:PY-DICT-01'], 1);
});

test('lỗi không quy được (ngoại lệ lạ, lỗi cú pháp) vẫn trừ kỹ năng chính', () => {
    const items = v6.scoreExerciseRoles(group(['PY-FLOW-03'],
        [fail(1, 'RUNTIME_ERROR', { exception: 'ZeroDivisionError' }), fail(2, 'SYNTAX_ERROR', { exception: 'KeyError' }), pass(3)],
        ['PY-DICT-01']), context);
    const scores = roles(items);
    near(scores['PRIMARY:PY-FLOW-03'], .85);
    assert.equal(scores['USED:PY-DICT-01'], 1);
});

test('tiên quyết chỉ được cộng, không bị trừ và không tính là bài', () => {
    // PY-DICT-02 có tiên quyết PY-DICT-01, PY-FLOW-01; đạt sau 1 lượt sai → s = 0,9
    const items = v6.scoreExerciseRoles(group(['PY-DICT-02'], [fail(1), pass(2)], []), context);
    const scores = roles(items);
    near(scores['PREREQ:PY-DICT-01'], .9);
    near(scores['PREREQ:PY-FLOW-01'], .9);
    const profile = v6.aggregateSkillV6(items.filter(item => item.skill === 'PY-DICT-01'));
    near(profile.passed_evidence, .2 * .9);
    assert.equal(profile.failed_evidence, 0);
    near(profile.mastery, (1 + .18) / (2 + .18));
    assert.equal(profile.items, 0);
    assert.equal(profile.prereq_credits, 1);
    assert.equal(profile.level, 'INSUFFICIENT_DATA');
});

test('chỉ có bằng chứng phụ: dưới một bài quy đổi là "chưa đủ dữ liệu", cần nhiều bài mới đã vững', () => {
    const used = n => Array.from({ length: n }, (_, index) =>
        v6.scoreExerciseRoles(group(['PY-DICT-01'], [pass(index)], ['PY-FLOW-03']), context)
            .filter(item => item.skill === 'PY-FLOW-03')).flat();
    assert.equal(v6.aggregateSkillV6(used(1)).level, 'INSUFFICIENT_DATA');
    assert.equal(v6.aggregateSkillV6(used(3)).level, 'INSUFFICIENT_DATA'); // w = 0,9
    assert.equal(v6.aggregateSkillV6(used(4)).level, 'DEVELOPING'); // w = 1,2
    assert.equal(v6.aggregateSkillV6(used(6)).level, 'DEVELOPING');
    const seven = v6.aggregateSkillV6(used(7));
    assert.equal(seven.level, 'MASTERED');
    assert.equal(seven.items_used, 7);
    assert.equal(seven.items_primary, 0);
});

test('kỹ năng nền PY-BASICS-01/02/03 chỉ được 0,1 cho mỗi bài dùng', () => {
    for (const skill of ['PY-BASICS-01', 'PY-BASICS-02', 'PY-BASICS-03']) assert.equal(v6.roleWeight('USED', skill), .1, skill);
    assert.equal(v6.roleWeight('USED', 'PY-FLOW-03'), .3);
    assert.equal(v6.roleWeight('PRIMARY', 'PY-BASICS-01'), 1);
    // Ví dụ thật: 2 bài chính yếu (α = 1,64, β = 2,36) + 11 bài dùng phép gán
    const used = Array.from({ length: 11 }, (_, index) =>
        v6.scoreExerciseRoles(group(['PY-DICT-01'], [pass(index)], ['PY-BASICS-01']), context)
            .filter(item => item.skill === 'PY-BASICS-01')).flat();
    const profile = v6.aggregateSkillV6(used);
    near(profile.passed_evidence, 1.1);
    near((1.64 + 1.1) / (4 + 1.1), .5373); // trước đây (1,64 + 3,3) / 7,3 ≈ 0,677
    assert.equal(profile.level, 'DEVELOPING'); // w = 1,1 ≥ 1
});

test('bộ phát hiện: chỉ tính phần học viên tự viết, không tính code mẫu', async () => {
    detector.__clearSkillDetectorCacheForTests();
    const [solution, broken, oop] = await detector.usedSkillsByPair([
        {
            code: 'def solution(text):\n    counts = {}\n    for word in text.lower().split():\n        counts[word] = counts.get(word, 0) + 1\n    return sorted(counts.items(), key=lambda kv: -kv[1])\n',
            starter: 'def solution(text):\n    pass\n',
        },
        { code: 'def f(:\n', starter: '' },
        {
            code: 'class Animal:\n    kind = "x"\n    def __init__(self, name):\n        self._name = name\n    def speak(self):\n        return "..."\nclass Dog(Animal):\n    def speak(self):\n        return f"{self._name}: gâu"\n    def __str__(self):\n        return self.speak()\n',
        },
    ]);
    assert.deepEqual(solution, ['PY-BASICS-01', 'PY-BASICS-03', 'PY-DICT-01', 'PY-DICT-02', 'PY-DICT-03', 'PY-FLOW-03', 'PY-FUNC-06', 'PY-STRING-02']);
    assert.ok(!solution.includes('PY-FUNC-01'), 'hàm solution có sẵn trong code mẫu');
    assert.equal(broken, null);
    for (const skill of ['PY-OOP-01', 'PY-OOP-02', 'PY-OOP-03', 'PY-OOP-04', 'PY-OOP-05', 'PY-OOP-06']) assert.ok(oop.includes(skill), skill);
});

test('bộ phát hiện: chỉ mục chuỗi khác slicing list', async () => {
    const [text, list] = await detector.usedSkillsByPair([
        { code: 's = input()\nprint(s[0], s[::-1])\n' },
        { code: 'nums = [3, 1, 2]\nprint(nums[1:], nums[0])\n' },
    ]);
    assert.ok(text.includes('PY-STRING-01'));
    assert.ok(!text.includes('PY-LIST-02'));
    assert.ok(list.includes('PY-LIST-02') && list.includes('PY-LIST-01'));
});

test('không chạy được Python: trả null, không ném lỗi', async t => {
    detector.__clearSkillDetectorCacheForTests();
    process.env.SKILL_DETECTOR_PYTHON = 'khong-co-python-nay';
    const warn = console.warn;
    console.warn = () => undefined;
    t.after(() => { delete process.env.SKILL_DETECTOR_PYTHON; console.warn = warn; detector.__clearSkillDetectorCacheForTests(); });
    assert.deepEqual(await detector.usedSkillsByPair([{ code: 'x = 1\n' }]), [null]);
});

test('cờ v5 giữ nguyên kết quả (file mẫu v5)', async t => {
    process.env.MASTERY_POLICY_VERSION = 'v5';
    t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
    installStub(restore => t.after(restore));
    const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
    assert.deepEqual(result, JSON.parse(fs.readFileSync(goldenPath('v5'), 'utf8')));
});

test('cờ v6: kỹ năng dùng trong lời giải và lỗi quy đúng kỹ năng', async t => {
    process.env.MASTERY_POLICY_VERSION = 'v6';
    t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
    installStub(restore => t.after(restore));
    const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
    const v5Golden = JSON.parse(fs.readFileSync(goldenPath('v5'), 'utf8'));

    assert.equal(result.model_metadata.engine, 'evidence_policy_v6');
    assert.equal(result.model_metadata.detector_version, detector.DETECTOR_VERSION);
    for (const key of Object.keys(v5Golden.stats)) assert.ok(key in result.stats, `stats.${key}`);
    assert.equal(result.stats.items_total, v5Golden.stats.items_total);

    // E1: lượt sai KeyError quy về dict (lời giải dùng dict) → BASICS-01 không bị trừ: 1 + 0,8 + 1 + 0,9 (A1) + 0,1 (P1 dùng phép gán, kỹ năng nền)
    const basics = result.evidence['PY-BASICS-01'];
    near(basics.passed_evidence, 3.8);
    near(basics.failed_evidence, .1);
    assert.equal(basics.items_primary, 4);
    assert.equal(basics.items_used, 1);
    assert.equal(basics.attempts, 6, 'lượt làm chỉ tính ở vai trò chính');

    // PY-DICT-01: E1 (dùng, bị trừ KeyError → 0,9) + P1 (dùng, 1,0)
    const dict = result.evidence['PY-DICT-01'];
    near(dict.passed_evidence, .3 * .9 + .3);
    near(dict.failed_evidence, .3 * .1);
    assert.equal(dict.items, 2);
    assert.equal(dict.items_primary, 0);
    assert.equal(dict.level, 'INSUFFICIENT_DATA', 'chỉ 2 bài phụ (w = 0,6)');
    // Có một bài chính thì xếp mức bình thường dù trọng số nhỏ
    assert.equal(result.evidence['PY-DICT-02'].level, 'DEVELOPING');
    assert.equal(result.evidence['PY-EXC-02'].level, 'NEEDS_SUPPORT');

    // PY-DICT-02: P1 chính (0,9) + E1 dùng .get và bị trừ KeyError (0,9)
    near(result.evidence['PY-DICT-02'].mastery, (1 + .9 + .27) / (2 + 1 + .3));

    // E4: int() có sẵn trong code mẫu → không cộng PY-BASICS-02; a * 2 → PY-BASICS-03
    assert.ok(!('PY-BASICS-02' in result.evidence));
    assert.equal(result.evidence['PY-BASICS-03'].items_used, 3);
    near(result.evidence['PY-BASICS-03'].evidence_weight, .1 + .1 + .1); // E1, E4, P1 đều MEDIUM
    assert.equal(result.evidence['PY-BASICS-03'].level, 'INSUFFICIENT_DATA');

    // E3 chưa đạt: chỉ kỹ năng chính, giống v5
    for (const skill of ['PY-EXC-02', 'PY-EXC-03']) assert.deepEqual(
        { mastery: result.evidence[skill].mastery, items_used: result.evidence[skill].items_used },
        { mastery: v5Golden.evidence[skill].mastery, items_used: 0 });
    // E5 không gắn kỹ năng: lời giải không được phân tích
    assert.ok(!Object.values(result.evidence).some(item => item.items > 6));
});

// ---------- Pha C (C1): kỹ năng do người soạn gắn ----------
const tags = require('../dist/modules/skills/itemSkillTags');
const { setSkillTags, setTestCaseTags } = require('./fixtures/masteryProfileStub.cjs');
// Pha C chỉ thêm trường items_declared và hệ số DECLARED trong metadata; mọi số khác phải giữ nguyên.
const withoutDeclared = value => JSON.parse(JSON.stringify(value), (key, item) => (key === 'items_declared' || key === 'DECLARED' ? undefined : item));

test('kỹ năng phụ khai báo: w = 0,5, chỉ khi bài đạt, đứng trước kỹ năng phát hiện', () => {
    const group = (attempts, extra = {}) => ({ concepts: ['PY-FLOW-02'], difficulty: 'MEDIUM', source: 'COURSE_SANDBOX', attempts, ...extra });
    const solved = v6.scoreExerciseRoles(group([pass(1)], { declaredSkills: ['PY-STRING-01', 'PY-FLOW-02'], usedSkills: ['PY-STRING-01', 'PY-FLOW-01'] }), context);
    const scores = roles(solved);
    assert.equal(scores['DECLARED:PY-STRING-01'], 1);
    assert.ok(!('USED:PY-STRING-01' in scores), 'không tính hai lần');
    assert.ok(!('DECLARED:PY-FLOW-02' in scores), 'kỹ năng chính không lặp lại');
    assert.equal(scores['USED:PY-FLOW-01'], 1);
    assert.equal(v6.roleWeight('DECLARED', 'PY-STRING-01'), .5);

    const unsolved = v6.scoreExerciseRoles(group([fail(1)], { declaredSkills: ['PY-STRING-01'] }), context);
    assert.deepEqual(unsolved.map(item => item.role), ['PRIMARY']);

    const profile = v6.aggregateSkillV6(solved.filter(item => item.skill === 'PY-STRING-01'));
    assert.equal(profile.items_declared, 1);
    assert.equal(profile.items, 1);
    near(profile.evidence_weight, .5);
    assert.equal(profile.level, 'INSUFFICIENT_DATA', 'một bài khai báo (w = 0,5) chưa đủ');
});

test('lỗi runtime quy về kỹ năng phụ khai báo', () => {
    const items = v6.scoreExerciseRoles({ concepts: ['PY-FLOW-03'], difficulty: 'MEDIUM', source: 'COURSE_SANDBOX',
        attempts: [fail(1, 'RUNTIME_ERROR', { exception: 'KeyError' }), pass(2)], declaredSkills: ['PY-DICT-01'] }, context);
    const scores = roles(items);
    assert.equal(scores['PRIMARY:PY-FLOW-03'], 1);
    near(scores['DECLARED:PY-DICT-01'], .9);
});

test('kiểm tra nhãn trước khi lưu', () => {
    const valid = new Set(['PY-FLOW-02', 'PY-STRING-01', 'PY-DICT-01']);
    assert.deepEqual(tags.validateItemSkills({ primary: ['PY-FLOW-02'], secondary: ['PY-STRING-01', 'PY-FLOW-02', 'PY-STRING-01'] }, valid),
        { value: { primary: ['PY-FLOW-02'], secondary: ['PY-STRING-01'] } });
    assert.deepEqual(tags.validateItemSkills({}, valid), { value: { primary: [], secondary: [] } }, 'rỗng = xoá nhãn');
    assert.match(tags.validateItemSkills({ primary: ['PY-KHONG-CO'] }, valid).error, /không có trong đồ thị/);
    assert.match(tags.validateItemSkills({ secondary: ['PY-DICT-01'] }, valid).error, /kỹ năng chính/);
    assert.match(tags.validateItemSkills({ primary: 'PY-FLOW-02' }, valid).error, /danh sách/);
    assert.match(tags.validateItemSkills({ primary: ['PY-FLOW-02', 'PY-STRING-01', 'PY-DICT-01', 'PY-FLOW-02x'] }, new Set([...valid, 'PY-FLOW-02x'])).error, /Tối đa 3/);
});

test('nhận ra lỗi bảng chưa tồn tại', () => {
    assert.ok(tags.isMissingTable({ code: 'P2010', meta: { code: '42P01' } }));
    assert.ok(tags.isMissingTable({ message: 'relation "item_skill_tags" does not exist' }));
    assert.ok(!tags.isMissingTable({ code: 'P1017', message: 'Server has closed the connection.' }));
});

for (const [name, rows] of [['chưa có nhãn nào', []], ['DB chưa áp migration', 'missing']]) {
    test(`cờ v6, ${name}: kết quả như trước pha C (file mẫu v6)`, async t => {
        process.env.MASTERY_POLICY_VERSION = 'v6';
        t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
        installStub(restore => t.after(restore));
        setSkillTags(rows);
        const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));
        assert.ok(Object.values(result.evidence).every(item => item.items_declared === 0));
        assert.deepEqual(withoutDeclared(result), JSON.parse(fs.readFileSync(goldenPath('v6'), 'utf8')));
    });
}

test('cờ v6: bài luyện tập chưa có mapping được tính khi người soạn gắn kỹ năng', async t => {
    process.env.MASTERY_POLICY_VERSION = 'v6';
    t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
    installStub(restore => t.after(restore));
    setSkillTags([
        { item_type: 'PRACTICE_PROBLEM', item_id: 'P2', skill_id: 'PY-FLOW-02', role: 'PRIMARY' },
        { item_type: 'PRACTICE_PROBLEM', item_id: 'P2', skill_id: 'PY-STRING-01', role: 'SECONDARY' },
        // Nhãn PRIMARY thay mapping two-sum → PY-DICT-02
        { item_type: 'PRACTICE_PROBLEM', item_id: 'P1', skill_id: 'PY-DICT-01', role: 'PRIMARY' },
        // Nhãn của loại bài khác không được áp nhầm
        { item_type: 'COURSE_EXERCISE', item_id: 'P1', skill_id: 'PY-OOP-01', role: 'PRIMARY' },
    ]);
    const result = plain(await getEvidenceBasedUserMastery(U, 'PYTHON'));

    const loop = result.evidence['PY-FLOW-02'];
    assert.equal(loop.items_primary, 1);
    near(loop.passed_evidence, .8); // EASY, đạt ngay
    const text = result.evidence['PY-STRING-01'];
    assert.equal(text.items_declared, 1);
    near(text.evidence_weight, .8 * .5);

    const dict = result.evidence['PY-DICT-01'];
    assert.equal(dict.items_primary, 1, 'two-sum giờ là bài chính của PY-DICT-01');
    // two-sum không còn là bài chính của PY-DICT-02; chỉ còn bằng chứng phụ: E1 dùng .get (0,3 × 0,9) + P1 dùng "in" (0,3)
    assert.equal(result.evidence['PY-DICT-02'].items_primary, 0);
    near(result.evidence['PY-DICT-02'].passed_evidence, .3 * .9 + .3);
    assert.ok(!('PY-OOP-01' in result.evidence));
    assert.equal(result.stats.items_total, 7);
});

test('API gắn kỹ năng: kiểm tra đầu vào, báo thiếu bảng, gợi ý không lưu', async t => {
    const { prisma } = require('../dist/infrastructure/database/prisma');
    const api = require('../dist/modules/skills/itemSkillController');
    const ID = '22222222-2222-4222-8222-222222222222';
    const saved = { practiceProblem: prisma.practiceProblem, $transaction: prisma.$transaction };
    t.after(() => Object.assign(prisma, saved));
    prisma.practiceProblem = {
        findUnique: async ({ where }) => (where.id === ID ? {
            id: ID, slug: 'two-sum', title: 'Two Sum',
            starterCodes: { PYTHON: 'def two_sum(nums, target):\n    pass\n' },
            solutionCodes: { PYTHON: 'def two_sum(nums, target):\n    seen = {}\n    for i, n in enumerate(nums):\n        if target - n in seen:\n            return [seen[target - n], i]\n        seen[n] = i\n' },
        } : null),
    };
    let writes = 0;
    prisma.$transaction = async () => { writes += 1; throw Object.assign(new Error('relation "item_skill_tags" does not exist'), { meta: { code: '42P01' } }); };
    const call = async (handler, req) => {
        const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
        await handler({ query: {}, body: {}, ...req }, res);
        return res;
    };

    assert.equal((await call(api.updateItemSkills, { params: { itemType: 'LESSON', itemId: ID } })).statusCode, 400);
    assert.equal((await call(api.updateItemSkills, { params: { itemType: 'PRACTICE_PROBLEM', itemId: 'abc' } })).statusCode, 400);
    const unknown = await call(api.updateItemSkills, { params: { itemType: 'PRACTICE_PROBLEM', itemId: ID }, body: { primary: ['PY-KHONG-CO'] } });
    assert.equal(unknown.statusCode, 400);
    const missingItem = await call(api.updateItemSkills, { params: { itemType: 'PRACTICE_PROBLEM', itemId: '33333333-3333-4333-8333-333333333333' }, body: { primary: ['PY-DICT-02'] } });
    assert.equal(missingItem.statusCode, 404);
    const noTable = await call(api.updateItemSkills, { params: { itemType: 'PRACTICE_PROBLEM', itemId: ID }, body: { primary: ['PY-DICT-02'] } });
    assert.equal(noTable.statusCode, 503);
    assert.match(noTable.body.message, /migration/);

    writes = 0;
    const suggestion = await call(api.suggestItemSkills, { params: { itemType: 'PRACTICE_PROBLEM', itemId: ID }, body: { language: 'PYTHON' } });
    assert.equal(suggestion.statusCode, 200);
    assert.deepEqual(suggestion.body.primary, ['PY-DICT-02'], 'mặc định lấy từ practice_problem_mappings');
    for (const skill of ['PY-DICT-01', 'PY-FLOW-03', 'PY-TUPLE-01']) assert.ok(suggestion.body.secondary.includes(skill), skill);
    for (const skill of ['PY-BASICS-01', 'PY-BASICS-03', 'PY-DICT-02', 'PY-FUNC-01']) assert.ok(!suggestion.body.secondary.includes(skill), skill);
    assert.equal(writes, 0, 'gợi ý không ghi DB');
});

test('API liệt kê kỹ năng bài tập khoá học (C2): lọc theo id, kỹ năng mặc định theo bài học', async t => {
    const { prisma } = require('../dist/infrastructure/database/prisma');
    const api = require('../dist/modules/skills/itemSkillController');
    const E1 = '44444444-4444-4444-8444-444444444444';
    const E2 = '55555555-5555-4555-8555-555555555555';
    const saved = { codingExercise: prisma.codingExercise, $queryRawUnsafe: prisma.$queryRawUnsafe };
    t.after(() => Object.assign(prisma, saved));
    let exerciseWhere = null;
    let tagParams = null;
    prisma.codingExercise = {
        findMany: async ({ where }) => {
            exerciseWhere = where;
            return [{ id: E1, lesson: { lessonId: 'LS-01.01', title: 'Bài LS-01.01' } }];
        },
    };
    prisma.$queryRawUnsafe = async (sql, ...params) => {
        tagParams = params;
        return [{ item_type: 'COURSE_EXERCISE', item_id: E2, skill_id: 'PY-DICT-02', role: 'PRIMARY' }];
    };
    const call = async req => {
        const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
        await api.listItemSkills({ params: {}, body: {}, ...req }, res);
        return res;
    };

    const bad = await call({ query: { itemType: 'COURSE_EXERCISE', language: 'PYTHON', itemIds: 'abc' } });
    assert.equal(bad.statusCode, 400);

    const res = await call({ query: { itemType: 'COURSE_EXERCISE', language: 'PYTHON', itemIds: `${E1},${E2}` } });
    assert.equal(res.statusCode, 200);
    assert.deepEqual(exerciseWhere, { id: { in: [E1, E2] } }, 'chỉ tải bài đang mở');
    assert.ok(tagParams.some(p => Array.isArray(p) && p.includes(E1) && p.includes(E2)), 'nhãn cũng lọc theo id');
    assert.deepEqual(res.body.tags[E2], { primary: ['PY-DICT-02'], secondary: [] });
    assert.ok(Array.isArray(res.body.graphDefaults[E1]) && res.body.graphDefaults[E1].length > 0, 'bài chưa gắn nhận kỹ năng của bài học');
});

// ============ C3: quy lỗi theo test case ============

test('test trượt có nhãn: phạt vào kỹ năng của test (spec C3, kịch bản 4 và 5)', () => {
    const base = { concepts: ['PY-FLOW-03'], difficulty: 'MEDIUM', source: 'COURSE_SANDBOX', declaredSkills: ['PY-STRING-01'] };
    const only = roles(v6.scoreExerciseRoles({ ...base, attempts: [fail(1, 'WRONG_OUTPUT', { failedTestSkills: [['PY-STRING-01']] }), pass(2)] }, context));
    assert.equal(only['PRIMARY:PY-FLOW-03'], 1);
    near(only['DECLARED:PY-STRING-01'], .9);

    const mixed = roles(v6.scoreExerciseRoles({ ...base, attempts: [fail(1, 'WRONG_OUTPUT', { failedTestSkills: [['PY-STRING-01'], []] }), pass(2)] }, context));
    near(mixed['PRIMARY:PY-FLOW-03'], .9);
    assert.equal(mixed['DECLARED:PY-STRING-01'], 1);

    const primaryTagged = roles(v6.scoreExerciseRoles({ ...base, attempts: [fail(1, 'WRONG_OUTPUT', { failedTestSkills: [['PY-STRING-01', 'PY-FLOW-03']] }), pass(2)] }, context));
    near(primaryTagged['PRIMARY:PY-FLOW-03'], .9);
    assert.equal(primaryTagged['DECLARED:PY-STRING-01'], 1);

    // Nhãn test không phải kỹ năng phụ của bài ⇒ kỹ năng chính
    const outside = roles(v6.scoreExerciseRoles({ ...base, attempts: [fail(1, 'WRONG_OUTPUT', { failedTestSkills: [['PY-OOP-01']] }), pass(2)] }, context));
    near(outside['PRIMARY:PY-FLOW-03'], .9);
});

test('test trượt có nhãn đứng trước tên ngoại lệ; không test nào có nhãn thì theo ngoại lệ', () => {
    const base = { concepts: ['PY-FLOW-03'], difficulty: 'MEDIUM', source: 'COURSE_SANDBOX', declaredSkills: ['PY-DICT-01', 'PY-STRING-01'] };
    const byTest = roles(v6.scoreExerciseRoles({ ...base,
        attempts: [fail(1, 'RUNTIME_ERROR', { exception: 'KeyError', failedTestSkills: [['PY-STRING-01']] }), pass(2)] }, context));
    near(byTest['DECLARED:PY-STRING-01'], .9);
    assert.equal(byTest['DECLARED:PY-DICT-01'], 1);

    const untagged = roles(v6.scoreExerciseRoles({ ...base,
        attempts: [fail(1, 'RUNTIME_ERROR', { exception: 'KeyError', failedTestSkills: [[], []] }), pass(2)] }, context));
    near(untagged['DECLARED:PY-DICT-01'], .9);
    assert.equal(untagged['PRIMARY:PY-FLOW-03'], 1);
});

test('cờ v6: lượt nộp có testCaseId dùng nhãn test case; bảng chưa có thì như cũ', async t => {
    process.env.MASTERY_POLICY_VERSION = 'v6';
    t.after(() => { delete process.env.MASTERY_POLICY_VERSION; });
    installStub(restore => t.after(restore));
    // S1 (bài E1, MEDIUM) trượt T4, T5 với KeyError; pha B quy KeyError về PY-DICT-02 (E1 dùng .get): USED 0,3 × điểm 0,9
    const dictEvidence = async () => plain(await getEvidenceBasedUserMastery(U, 'PYTHON')).evidence['PY-DICT-02'].passed_evidence;
    const baseline = await dictEvidence();

    setTestCaseTags([{ test_case_id: 'T4', skill_id: 'PY-DICT-02' }, { test_case_id: 'T5', skill_id: 'PY-DICT-02' }]);
    near(await dictEvidence(), baseline);

    setTestCaseTags([{ test_case_id: 'T4', skill_id: 'PY-DICT-02' }]);
    near(await dictEvidence(), baseline + .3 * .1); // T5 không nhãn ⇒ phạt vào kỹ năng chính, PY-DICT-02 không bị trừ

    setTestCaseTags([{ test_case_id: 'T1', skill_id: 'PY-DICT-02' }]);
    near(await dictEvidence(), baseline); // chỉ test đạt có nhãn ⇒ quy tắc pha B

    setTestCaseTags('missing');
    near(await dictEvidence(), baseline);
});

test('API nhãn test case: kiểm tra đầu vào, 404, thiếu bảng', async t => {
    const { prisma } = require('../dist/infrastructure/database/prisma');
    const api = require('../dist/modules/skills/itemSkillController');
    const ID = '66666666-6666-4666-8666-666666666666';
    const saved = { testCase: prisma.testCase, practiceTestCase: prisma.practiceTestCase, $transaction: prisma.$transaction, $queryRawUnsafe: prisma.$queryRawUnsafe };
    t.after(() => Object.assign(prisma, saved));
    prisma.testCase = { findUnique: async ({ where }) => (where.id === ID ? { id: ID } : null) };
    prisma.practiceTestCase = { findUnique: async () => null };
    prisma.$transaction = async () => { throw Object.assign(new Error('relation "test_case_skill_tags" does not exist'), { meta: { code: '42P01' } }); };
    prisma.$queryRawUnsafe = async () => [{ test_case_id: ID, skill_id: 'PY-DICT-02' }, { test_case_id: ID, skill_id: 'PY-STRING-01' }];
    const call = async (handler, req) => {
        const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
        await handler({ query: {}, params: {}, body: {}, ...req }, res);
        return res;
    };
    assert.equal((await call(api.updateTestCaseSkills, { params: { id: 'abc' } })).statusCode, 400);
    assert.equal((await call(api.updateTestCaseSkills, { params: { id: ID }, body: { skills: ['PY-KHONG-CO'] } })).statusCode, 400);
    assert.equal((await call(api.updateTestCaseSkills, { params: { id: ID }, body: { skills: ['PY-DICT-01', 'PY-DICT-02', 'PY-LIST-01', 'PY-FLOW-01'] } })).statusCode, 400);
    assert.equal((await call(api.updateTestCaseSkills, { params: { id: '77777777-7777-4777-8777-777777777777' }, body: { skills: ['PY-DICT-02'] } })).statusCode, 404);
    const noTable = await call(api.updateTestCaseSkills, { params: { id: ID }, body: { skills: ['PY-DICT-02'] } });
    assert.equal(noTable.statusCode, 503);
    assert.match(noTable.body.message, /test_case_skill_tags/);

    assert.equal((await call(api.listTestCaseSkills, { query: { ids: 'abc' } })).statusCode, 400);
    const listed = await call(api.listTestCaseSkills, { query: { ids: ID } });
    assert.deepEqual(listed.body, { available: true, tags: { [ID]: ['PY-DICT-02', 'PY-STRING-01'] } });
});

test('admin bài luyện tập: liệt kê test case để gắn kỹ năng, xoá bài thì xoá nhãn test', async t => {
    const { prisma } = require('../dist/infrastructure/database/prisma');
    const admin = require('../dist/modules/admin/adminController');
    const PID = '88888888-8888-4888-8888-888888888888';
    const saved = { practiceTestCase: prisma.practiceTestCase, practiceProblem: prisma.practiceProblem, $executeRawUnsafe: prisma.$executeRawUnsafe };
    t.after(() => Object.assign(prisma, saved));
    let query = null;
    const rows = [{ id: 'a1', input: '1', expectedOutput: '2', isHidden: false }];
    prisma.practiceTestCase = { findMany: async args => { query = args; return rows; } };
    prisma.practiceProblem = { delete: async () => ({}) };
    const statements = [];
    prisma.$executeRawUnsafe = async (sql, ...params) => { statements.push([sql, params]); return 1; };
    const call = async (handler, req) => {
        const res = { statusCode: 200, body: null, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
        await handler({ query: {}, body: {}, ...req }, res);
        return res;
    };

    const listed = await call(admin.getPracticeTestCasesAdmin, { params: { id: PID } });
    assert.deepEqual(listed.body, rows);
    assert.deepEqual(query.where, { problemId: PID });
    assert.deepEqual(query.orderBy, [{ createdAt: 'asc' }, { id: 'asc' }]);

    await call(admin.deletePracticeProblem, { params: { id: PID } });
    const testTagDelete = statements.find(([sql]) => /test_case_skill_tags/.test(sql));
    assert.ok(testTagDelete, 'xoá nhãn test case');
    assert.deepEqual(testTagDelete[1], [['a1']]);
});
