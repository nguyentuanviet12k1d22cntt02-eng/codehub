/**
 * So sánh evidence_policy_v4 và v5 trên dữ liệu thật (spec chấm kỹ năng pha A, bước 5).
 *
 * CHỈ ĐỌC: mọi lệnh ghi thô ($executeRaw*) bị chặn trước khi tính, nên các câu
 * "CREATE ... IF NOT EXISTS" của ensureStorage cũng không chạy. Báo cáo chỉ ghi mã học viên rút gọn.
 *
 * Chạy (từ backend/, chỉ khi người dùng đã đồng ý đọc DB):
 *   node --env-file=<đường dẫn .env> -r ts-node/register/transpile-only scripts/compareMasteryPolicy.ts [PYTHON] [thư mục ra]
 */
import fs from 'fs';
import path from 'path';
import { prisma } from '../src/infrastructure/database/prisma';
import { warmSkillGraphCache } from '../src/infrastructure/data/skillGraphStore';
import { getEvidenceBasedUserMastery } from '../src/modules/recommendations/recommendationController';

type Level = 'MASTERED' | 'DEVELOPING' | 'NEEDS_SUPPORT';
const LEVELS: Level[] = ['NEEDS_SUPPORT', 'DEVELOPING', 'MASTERED'];
const v4Level = (mastery: number): Level => (mastery >= .75 ? 'MASTERED' : mastery >= .5 ? 'DEVELOPING' : 'NEEDS_SUPPORT');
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

async function profileWith(version: 'v4' | 'v5', userId: string, language: string) {
    process.env.MASTERY_POLICY_VERSION = version;
    const started = performance.now();
    const result: any = await getEvidenceBasedUserMastery(userId, language);
    return { result, ms: performance.now() - started };
}

const weakest = (evidence: Record<string, { mastery: number }>) =>
    Object.entries(evidence).sort((a, b) => a[1].mastery - b[1].mastery || a[0].localeCompare(b[0]))[0]?.[0] ?? null;

async function main() {
    const language = (process.argv[2] || 'PYTHON').toUpperCase();
    const outDir = path.resolve(process.argv[3] || path.join(__dirname, '../../reviews/mastery-policy-v5-2026-12-11'));
    blockWrites();
    await warmSkillGraphCache();

    const learners = await prisma.user.findMany({ where: { role: 'STUDENT' }, select: { id: true } });
    const transition: Record<string, number> = {};
    const profileChange: Record<string, number> = {};
    const changes: { user: string; skill: string; v4: number; v5: number; items: number; attempts: number }[] = [];
    const time = { v4: 0, v5: 0 };
    const histogram = { v4: Array(BUCKETS).fill(0), v5: Array(BUCKETS).fill(0) };
    let analysed = 0;
    let weakestChanged = 0;
    let skillPairs = 0;
    let deltaSum = 0;

    for (const { id } of learners) {
        const old = await profileWith('v4', id, language);
        const next = await profileWith('v5', id, language);
        const oldEvidence = old.result.evidence as Record<string, any>;
        const newEvidence = next.result.evidence as Record<string, any>;
        if (!Object.keys(oldEvidence).length && !Object.keys(newEvidence).length) continue;
        analysed += 1;
        time.v4 += old.ms;
        time.v5 += next.ms;
        const profileKey = `${old.result.student_meta.profile} → ${next.result.student_meta.profile}`;
        profileChange[profileKey] = (profileChange[profileKey] || 0) + 1;
        if (weakest(oldEvidence) !== weakest(newEvidence)) weakestChanged += 1;
        for (const skill of new Set([...Object.keys(oldEvidence), ...Object.keys(newEvidence)])) {
            const before = oldEvidence[skill];
            const after = newEvidence[skill];
            if (!before || !after) continue;
            skillPairs += 1;
            deltaSum += after.mastery - before.mastery;
            histogram.v4[bucketOf(before.mastery)] += 1;
            histogram.v5[bucketOf(after.mastery)] += 1;
            const key = `${v4Level(before.mastery)} → ${after.level}`;
            transition[key] = (transition[key] || 0) + 1;
            changes.push({ user: shortId(id), skill, v4: before.mastery, v5: after.mastery, items: after.items, attempts: after.attempts });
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
        `# So sánh evidence_policy_v4 và v5 — ${language}`,
        '',
        `Ngày chạy: ${new Date().toISOString()}. Học viên có dữ liệu: ${analysed}/${learners.length}. Cặp (học viên, kỹ năng): ${skillPairs}.`,
        `Mastery trung bình thay đổi: ${skillPairs ? (deltaSum / skillPairs >= 0 ? '+' : '') + pct(deltaSum / skillPairs) : '—'}.`,
        `Học viên có kỹ năng "yếu nhất" thay đổi (ảnh hưởng thứ tự gợi ý lộ trình): ${weakestChanged}/${analysed}.`,
        `Thời gian tính trung bình mỗi học viên: v4 ${avg(time.v4)} ms, v5 ${avg(time.v5)} ms.`,
        '',
        '## Phân bố mức độ',
        '| Mức | v4 (ngưỡng 0,75/0,5) | v5 |',
        '|---|---|---|',
        ...LEVELS.map((level, index) => `| ${level} | ${before[index]} | ${after[index]} |`),
        '',
        '## Phân bố mastery (cặp học viên–kỹ năng)',
        '| Khoảng | v4 | | v5 | |',
        '|---|---|---|---|---|',
        ...histogram.v4.map((_, index) => {
            const max = Math.max(...histogram.v4, ...histogram.v5);
            const label = `${index * 10}–${index === BUCKETS - 1 ? 100 : index * 10 + 9}%`;
            return `| ${label} | ${histogram.v4[index]} | ${bar(histogram.v4[index], max)} | ${histogram.v5[index]} | ${bar(histogram.v5[index], max)} |`;
        }),
        '',
        '## Chuyển mức (v4 → v5)',
        '| Chuyển | Số cặp |',
        '|---|---|',
        ...Object.entries(transition).sort((a, b) => b[1] - a[1]).map(([key, count]) => `| ${key} | ${count} |`),
        '',
        '## Nhãn hồ sơ (v4 → v5)',
        '| Chuyển | Số học viên |',
        '|---|---|',
        ...Object.entries(profileChange).sort((a, b) => b[1] - a[1]).map(([key, count]) => `| ${key} | ${count} |`),
        '',
        '## 20 thay đổi lớn nhất',
        '| Học viên | Kỹ năng | v4 | v5 | Số bài | Lượt tính |',
        '|---|---|---|---|---|---|',
        ...top.map(row => `| ${row.user} | ${row.skill} | ${pct(row.v4)} | ${pct(row.v5)} | ${row.items} | ${row.attempts} |`),
        '',
    ];
    fs.mkdirSync(outDir, { recursive: true });
    const file = path.join(outDir, `report-${language.toLowerCase()}.md`);
    fs.writeFileSync(file, lines.join('\n'));
    console.log(`Đã ghi ${file}`);
}

main()
    .catch(error => { console.error(error); process.exitCode = 1; })
    .finally(() => (prisma as any).$disconnect?.());
