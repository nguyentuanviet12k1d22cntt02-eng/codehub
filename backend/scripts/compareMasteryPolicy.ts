/**
 * So sánh hai phiên bản chấm kỹ năng trên dữ liệu thật (spec chấm kỹ năng pha A bước 5, pha B).
 *
 * CHỈ ĐỌC: mọi lệnh ghi thô ($executeRaw*) bị chặn trước khi tính, nên các câu
 * "CREATE ... IF NOT EXISTS" của ensureStorage cũng không chạy. Báo cáo chỉ ghi mã học viên rút gọn.
 *
 * Chạy (từ backend/, chỉ khi người dùng đã đồng ý đọc DB). Pooler production chỉ có 15 kết nối dùng chung
 * với backend thật, nên luôn đặt PG_POOL_MAX=2:
 *   PG_POOL_MAX=2 node --env-file=<đường dẫn .env> -r ts-node/register/transpile-only scripts/compareMasteryPolicy.ts [PYTHON] [thư mục ra] [v4] [v5]
 * Hai tham số cuối là phiên bản cũ và mới (mặc định v4 → v5; pha B dùng v5 v6).
 */
import fs from 'fs';
import path from 'path';
import { prisma } from '../src/infrastructure/database/prisma';
import { warmSkillGraphCache } from '../src/infrastructure/data/skillGraphStore';
import { getEvidenceBasedUserMastery } from '../src/modules/recommendations/recommendationController';

type Level = 'MASTERED' | 'DEVELOPING' | 'NEEDS_SUPPORT' | 'INSUFFICIENT_DATA';
const LEVELS: Level[] = ['INSUFFICIENT_DATA', 'NEEDS_SUPPORT', 'DEVELOPING', 'MASTERED'];
type Version = 'v4' | 'v5' | 'v6';
const VERSIONS: Version[] = ['v4', 'v5', 'v6'];
// v4 không có trường level: dùng ngưỡng 0,75/0,5 trên mastery.
const levelOf = (evidence: any): Level => evidence.level
    ?? (evidence.mastery >= .75 ? 'MASTERED' : evidence.mastery >= .5 ? 'DEVELOPING' : 'NEEDS_SUPPORT');
const pct = (value: number) => `${Math.round(value * 100)}%`;
const shortId = (id: string) => id.slice(0, 8);
const BUCKETS = 10;
const bucketOf = (mastery: number) => Math.min(BUCKETS - 1, Math.floor(mastery * BUCKETS));
const bar = (count: number, max: number) => '█'.repeat(max ? Math.round((count / max) * 20) : 0);

function blockWrites() {
    const refuse = async () => { throw new Error('compareMasteryPolicy chỉ đọc: lệnh ghi bị chặn'); };
    const client = prisma as any;
    client.$executeRawUnsafe = async () => 0; // ensureStorage: bỏ qua, không chạy DDL
    client.$executeRaw = refuse;
    client.$transaction = refuse;
}

async function profileWith(version: Version, userId: string, language: string) {
    process.env.MASTERY_POLICY_VERSION = version;
    const started = performance.now();
    let result: any;
    try {
        result = await getEvidenceBasedUserMastery(userId, language);
    } catch (error: any) {
        // DB production đôi khi đóng kết nối (P1017): thử lại một lần, lỗi khác thì dừng.
        if (error?.code !== 'P1017') throw error;
        console.warn(`thử lại ${shortId(userId)} (${version}) sau P1017`);
        result = await getEvidenceBasedUserMastery(userId, language);
    }
    return { result, ms: performance.now() - started };
}

const weakest = (evidence: Record<string, { mastery: number }>) =>
    Object.entries(evidence).sort((a, b) => a[1].mastery - b[1].mastery || a[0].localeCompare(b[0]))[0]?.[0] ?? null;

async function main() {
    const language = (process.argv[2] || 'PYTHON').toUpperCase();
    const outDir = path.resolve(process.argv[3] || path.join(__dirname, '../../reviews/mastery-policy-v5-2026-12-11'));
    const [from, to] = [process.argv[4] || 'v4', process.argv[5] || 'v5'] as Version[];
    if (!VERSIONS.includes(from) || !VERSIONS.includes(to) || from === to) throw new Error(`phiên bản không hợp lệ: ${from} → ${to}`);
    blockWrites();
    await warmSkillGraphCache();

    const learners = await prisma.user.findMany({ where: { role: 'STUDENT' }, select: { id: true } });
    const transition: Record<string, number> = {};
    const profileChange: Record<string, number> = {};
    const changes: { user: string; skill: string; v4: number; v5: number; items: number; attempts: number; used: number | null }[] = [];
    const time = { v4: 0, v5: 0 };
    const histogram = { v4: Array(BUCKETS).fill(0), v5: Array(BUCKETS).fill(0) };
    // Cặp chỉ có ở bản mới (vd. kỹ năng phụ pha B) và phân bố mức của chúng
    const onlyNew: Record<Level, number> = { INSUFFICIENT_DATA: 0, NEEDS_SUPPORT: 0, DEVELOPING: 0, MASTERED: 0 };
    let onlyOld = 0;
    // Theo kỹ năng: số học viên có bài dùng kỹ năng phụ, tổng bài phụ, tổng thay đổi mastery ở cặp chung
    const perSkill: Record<string, { learners: number; used: number; pairs: number; delta: number }> = {};
    let skillsBefore = 0;
    let skillsAfter = 0;
    let analysed = 0;
    let weakestChanged = 0;
    let skillPairs = 0;
    let deltaSum = 0;

    for (const { id } of learners) {
        const old = await profileWith(from, id, language);
        const next = await profileWith(to, id, language);
        const oldEvidence = old.result.evidence as Record<string, any>;
        const newEvidence = next.result.evidence as Record<string, any>;
        if (!Object.keys(oldEvidence).length && !Object.keys(newEvidence).length) continue;
        analysed += 1;
        time.v4 += old.ms;
        time.v5 += next.ms;
        const profileKey = `${old.result.student_meta.profile} → ${next.result.student_meta.profile}`;
        profileChange[profileKey] = (profileChange[profileKey] || 0) + 1;
        if (weakest(oldEvidence) !== weakest(newEvidence)) weakestChanged += 1;
        skillsBefore += Object.keys(oldEvidence).length;
        skillsAfter += Object.keys(newEvidence).length;
        for (const skill of new Set([...Object.keys(oldEvidence), ...Object.keys(newEvidence)])) {
            const before = oldEvidence[skill];
            const after = newEvidence[skill];
            if (after?.items_used) {
                const row = perSkill[skill] ??= { learners: 0, used: 0, pairs: 0, delta: 0 };
                row.learners += 1;
                row.used += after.items_used;
                if (before) { row.pairs += 1; row.delta += after.mastery - before.mastery; }
            }
            if (!before || !after) {
                if (after) onlyNew[levelOf(after)] += 1;
                else onlyOld += 1;
                continue;
            }
            skillPairs += 1;
            deltaSum += after.mastery - before.mastery;
            histogram.v4[bucketOf(before.mastery)] += 1;
            histogram.v5[bucketOf(after.mastery)] += 1;
            const key = `${levelOf(before)} → ${levelOf(after)}`;
            transition[key] = (transition[key] || 0) + 1;
            changes.push({ user: shortId(id), skill, v4: before.mastery, v5: after.mastery, items: after.items, attempts: after.attempts, used: after.items_used ?? null });
        }
    }

    const byLevel = (pick: (from: Level, to: Level) => Level) => LEVELS.map(level =>
        Object.entries(transition).filter(([key]) => {
            const [from, to] = key.split(' → ') as [Level, Level];
            return pick(from, to) === level;
        }).reduce((sum, [, count]) => sum + count, 0));
    const before = byLevel(from => from);
    const after = byLevel((_, to) => to);
    const top = [...changes].sort((a, b) => Math.abs(b.v5 - b.v4) - Math.abs(a.v5 - a.v4)).slice(0, 20);
    const avg = (total: number) => (analysed ? (total / analysed).toFixed(1) : '—');

    const lines = [
        `# So sánh evidence_policy_${from} và ${to} — ${language}`,
        '',
        `Ngày chạy: ${new Date().toISOString()}. Học viên có dữ liệu: ${analysed}/${learners.length}. Cặp (học viên, kỹ năng): ${skillPairs}.`,
        `Mastery trung bình thay đổi: ${skillPairs ? (deltaSum / skillPairs >= 0 ? '+' : '') + pct(deltaSum / skillPairs) : '—'}.`,
        `Học viên có kỹ năng "yếu nhất" thay đổi (ảnh hưởng thứ tự gợi ý lộ trình): ${weakestChanged}/${analysed}.`,
        `Thời gian tính trung bình mỗi học viên: ${from} ${avg(time.v4)} ms, ${to} ${avg(time.v5)} ms.`,
        `Số kỹ năng có bằng chứng trung bình mỗi học viên: ${from} ${avg(skillsBefore)}, ${to} ${avg(skillsAfter)}.`,
        `Cặp chỉ có ở ${to}: ${LEVELS.map(level => `${level} ${onlyNew[level]}`).join(', ')}. Cặp chỉ có ở ${from}: ${onlyOld}.`,
        '',
        '## Phân bố mức độ',
        `| Mức (cặp có ở cả hai bản) | ${from}${from === 'v4' ? ' (ngưỡng 0,75/0,5)' : ''} | ${to} |`,
        '|---|---|---|',
        ...LEVELS.map((level, index) => `| ${level} | ${before[index]} | ${after[index]} |`),
        '',
        '## Phân bố mastery (cặp học viên–kỹ năng)',
        `| Khoảng | ${from} | | ${to} | |`,
        '|---|---|---|---|---|',
        ...histogram.v4.map((_, index) => {
            const max = Math.max(...histogram.v4, ...histogram.v5);
            const label = `${index * 10}–${index === BUCKETS - 1 ? 100 : index * 10 + 9}%`;
            return `| ${label} | ${histogram.v4[index]} | ${bar(histogram.v4[index], max)} | ${histogram.v5[index]} | ${bar(histogram.v5[index], max)} |`;
        }),
        '',
        `## Chuyển mức (${from} → ${to})`,
        '| Chuyển | Số cặp |',
        '|---|---|',
        ...Object.entries(transition).sort((a, b) => b[1] - a[1]).map(([key, count]) => `| ${key} | ${count} |`),
        '',
        `## Nhãn hồ sơ (${from} → ${to})`,
        '| Chuyển | Số học viên |',
        '|---|---|',
        ...Object.entries(profileChange).sort((a, b) => b[1] - a[1]).map(([key, count]) => `| ${key} | ${count} |`),
        '',
        '## Kỹ năng được cộng nhiều nhất từ lời giải (10 kỹ năng đầu)',
        '| Kỹ năng | Học viên | Tổng bài dùng | Bài dùng / học viên | Thay đổi TB (cặp chung) |',
        '|---|---|---|---|---|',
        ...Object.entries(perSkill).sort((a, b) => b[1].used - a[1].used).slice(0, 10).map(([skill, row]) =>
            `| ${skill} | ${row.learners} | ${row.used} | ${(row.used / row.learners).toFixed(1)} | ${row.pairs ? (row.delta >= 0 ? '+' : '') + pct(row.delta / row.pairs) + ` (${row.pairs})` : '—'} |`),
        '',
        '## 20 thay đổi lớn nhất',
        `| Học viên | Kỹ năng | ${from} | ${to} | Số bài | Lượt tính | Bài dùng kỹ năng phụ |`,
        '|---|---|---|---|---|---|---|',
        ...top.map(row => `| ${row.user} | ${row.skill} | ${pct(row.v4)} | ${pct(row.v5)} | ${row.items} | ${row.attempts} | ${row.used ?? '—'} |`),
        '',
    ];
    fs.mkdirSync(outDir, { recursive: true });
    const suffix = from === 'v4' && to === 'v5' ? '' : `-${from}-${to}`;
    const file = path.join(outDir, `report-${language.toLowerCase()}${suffix}.md`);
    fs.writeFileSync(file, lines.join('\n'));
    console.log(`Đã ghi ${file}`);
}

main()
    .catch(error => { console.error(error); process.exitCode = 1; })
    .finally(() => (prisma as any).$disconnect?.());
