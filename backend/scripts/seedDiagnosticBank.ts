/**
 * Nạp bộ bài chẩn đoán soạn tay vào kho diagnostic_pool_items.
 *
 *   npx ts-node scripts/seedDiagnosticBank.ts [--lang PYTHON|JAVASCRIPT|CPP] [--only <id>] [--dry-run]
 *
 * Mỗi bài phải qua máy chấm thật (EC2) trước khi vào kho: lời giải mẫu đạt mọi test và mã khởi đầu
 * không đạt. Bài đã có trong kho với cùng hash thì bỏ qua; bài sửa nội dung thì bản cũ chuyển RETIRED.
 */
import { prisma } from '../src/infrastructure/database/prisma';
import { runExercise } from '../src/modules/adaptive/adaptiveRunner';
import { ensurePoolStorage, insertPoolItem } from '../src/modules/diagnostics/diagnosticPoolRepository';
import { BANK_TRACE_PREFIX, bankErrors, bankPoolItem, loadDiagnosticBank } from '../src/modules/diagnostics/diagnosticBank';
import { getLanguageGraphConfig } from '../src/modules/onboarding/onboardingConfig';
import type { SupportedLanguage } from '../src/shared/types/roadmapContracts';

const args = process.argv.slice(2);
const flag = (name: string) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
const languages = (flag('--lang') ? [flag('--lang')!.toUpperCase()] : ['PYTHON', 'JAVASCRIPT', 'CPP']) as SupportedLanguage[];
const only = flag('--only');
const dryRun = args.includes('--dry-run');
const CONCURRENCY = 3;

async function verify(item: ReturnType<typeof bankPoolItem>): Promise<string | null> {
    const artifact = item.artifact;
    const reference: any = await runExercise(artifact, artifact.spec_snapshot);
    if (!reference.passed) return `lời giải mẫu không đạt: ${reference.status} ${(reference.errors || []).slice(0, 3).join('; ')}`;
    const starter: any = await runExercise(artifact, artifact.spec_snapshot, artifact.starter_code);
    if (starter.status === 'INFRA_ERROR') return 'máy chấm lỗi khi chạy mã khởi đầu';
    if (starter.passed) return 'mã khởi đầu đã đạt mọi test (bài không đo được gì)';
    return null;
}

async function main() {
    if (!dryRun && !(await ensurePoolStorage())) throw new Error('Không tạo được bảng kho');
    const summary: Record<string, number> = { inserted: 0, unchanged: 0, failed: 0, retired: 0 };
    for (const language of languages) {
        const bank = loadDiagnosticBank(language);
        const errors = bankErrors(bank, language);
        if (errors.length) throw new Error(`Bộ bài ${language} sai cấu trúc:\n${errors.join('\n')}`);
        const graph = getLanguageGraphConfig(language);
        const name = (id: string) => graph.skills.find(skill => skill.id === id)?.name ?? id;
        const unknown = bank.items.filter(item => !graph.skills.some(skill => skill.id === item.skill)).map(item => item.id);
        if (unknown.length) throw new Error(`${language}: kỹ năng không có trong đồ thị: ${unknown.join(', ')}`);
        const queue = bank.items.filter(item => !only || item.id === only);
        const work = async () => {
            for (let next = queue.shift(); next; next = queue.shift()) {
                const pool = bankPoolItem(language, next, name(next.skill));
                const existing: any[] = await prisma.$queryRawUnsafe(
                    "SELECT id FROM diagnostic_pool_items WHERE artifact_hash=$1 AND status='ACTIVE'", pool.artifactHash);
                if (existing.length) { summary.unchanged++; console.log(`= ${next.id}`); continue; }
                const problem = await verify(pool);
                if (problem) { summary.failed++; console.log(`✗ ${next.id}: ${problem}`); continue; }
                if (dryRun) { console.log(`✓ ${next.id} (chạy thử, không ghi)`); continue; }
                const id = await insertPoolItem(pool);
                if (!id) { summary.failed++; console.log(`✗ ${next.id}: không ghi được (trùng exercise_id/hash ở bản đã RETIRED)`); continue; }
                const retired: any[] = await prisma.$queryRawUnsafe(
                    "UPDATE diagnostic_pool_items SET status='RETIRED',retired_reason='BANK_ITEM_UPDATED',retired_at=now() " +
                    "WHERE generator_trace_id LIKE $1 AND id<>$2::uuid AND status='ACTIVE' RETURNING id",
                    `${BANK_TRACE_PREFIX}${next.id}:%`, id);
                summary.inserted++; summary.retired += retired.length;
                console.log(`✓ ${next.id}${retired.length ? ` (thay ${retired.length} bản cũ)` : ''}`);
            }
        };
        await Promise.all(Array.from({ length: CONCURRENCY }, work));
    }
    console.log(JSON.stringify(summary));
    if (summary.failed) process.exitCode = 1;
}

main().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => prisma.$disconnect());
