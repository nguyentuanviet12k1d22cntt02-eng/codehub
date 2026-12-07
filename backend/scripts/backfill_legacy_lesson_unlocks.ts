/**
 * Kiểm kê + backfill quyền mở bài cho học viên cũ (spec khoá bài tuần tự, mục 7–8).
 *
 *   npx ts-node -T scripts/backfill_legacy_lesson_unlocks.ts            # CHỈ ĐỌC: in số liệu, không ghi gì
 *   npx ts-node -T scripts/backfill_legacy_lesson_unlocks.ts --apply    # ghi lesson_unlocks (LEGACY_PROGRESS)
 *
 * Với mỗi học viên có tiến độ trong một khoá: mở mọi bài chưa xong tới bài liền sau bài xa nhất đã xong.
 * Idempotent (skipDuplicates). Không in tên/email — chỉ số đếm.
 * LƯU Ý: DATABASE_URL trong backend/.env trỏ vào production. Chỉ chạy --apply khi đã được duyệt.
 */
import { prisma } from '../src/infrastructure/database/prisma';
import { loadOrderedCourseLessons } from '../src/modules/courses/lessonAccess';
import { isModulePracticeCode, legacyUnlockTargets } from '../src/modules/courses/lessonAccessPolicy';

async function main() {
    const apply = process.argv.includes('--apply');
    console.log(apply ? '== CHẾ ĐỘ GHI (--apply) ==' : '== CHẾ ĐỘ CHỈ ĐỌC ==');
    const courses = await prisma.course.findMany({ select: { id: true, title: true }, orderBy: { createdAt: 'asc' } });
    let totalRows = 0;
    for (const course of courses) {
        const lessons = await loadOrderedCourseLessons(course.id);
        const ids = lessons.map(lesson => lesson.id);
        const required = lessons.filter(lesson => !isModulePracticeCode(lesson.lessonId));
        const [quizCounts, exerciseCounts, progress] = await Promise.all([
            prisma.lessonQuizQuestion.groupBy({ by: ['lessonId'], where: { lessonId: { in: ids } }, _count: true }),
            prisma.codingExercise.groupBy({ by: ['lessonId'], where: { lessonId: { in: ids } }, _count: true }),
            prisma.lessonProgress.findMany({ where: { lessonId: { in: ids }, isCompleted: true }, select: { userId: true, lessonId: true } }),
        ]);
        const hasQuiz = new Set(quizCounts.map(row => row.lessonId));
        const hasExercise = new Set(exerciseCounts.map(row => row.lessonId));
        const byUser = new Map<string, Set<string>>();
        for (const row of progress) {
            const set = byUser.get(row.userId) ?? new Set<string>();
            set.add(row.lessonId);
            byUser.set(row.userId, set);
        }
        let withGaps = 0;
        const rows: { userId: string; lessonId: string; reason: string }[] = [];
        for (const [userId, completed] of byUser) {
            const targets = legacyUnlockTargets(lessons, completed);
            const firstIncomplete = required.findIndex(lesson => !completed.has(lesson.id));
            if (firstIncomplete !== -1 && required.slice(firstIncomplete).some(lesson => completed.has(lesson.id))) withGaps++;
            for (const lessonId of targets) rows.push({ userId, lessonId, reason: 'LEGACY_PROGRESS' });
        }
        console.log(`\n[${course.title}]`);
        console.log(`  bài bắt buộc=${required.length}, bài .MP=${lessons.length - required.length}`);
        console.log(`  có trắc nghiệm=${required.filter(l => hasQuiz.has(l.id)).length}, có bài tập=${required.filter(l => hasExercise.has(l.id)).length}, chỉ nội dung=${required.filter(l => !hasQuiz.has(l.id) && !hasExercise.has(l.id)).length}`);
        console.log(`  học viên có tiến độ=${byUser.size}, có khoảng trống=${withGaps}, dòng lesson_unlocks cần tạo=${rows.length}`);
        totalRows += rows.length;
        if (apply && rows.length > 0) {
            const result = await prisma.lessonUnlock.createMany({ data: rows, skipDuplicates: true });
            console.log(`  đã ghi ${result.count} dòng`);
        }
    }
    console.log(`\nTổng dòng lesson_unlocks ${apply ? 'đã xử lý' : 'sẽ tạo'}: ${totalRows}`);
}

main()
    .catch(error => { console.error(error); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
