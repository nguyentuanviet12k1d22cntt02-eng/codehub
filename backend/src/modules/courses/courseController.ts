import { Course } from "@prisma/client";
import { createHash, randomUUID } from "crypto";
import { NextFunction, Request, response, Response } from "express";
import { prisma } from "../../infrastructure/database/prisma";
import { AuthenticatedRequest } from "../../shared/middleware/auth";
import { parseInteractionTelemetry } from "../learning-events/interactionTelemetry";
import { learnerStatement } from '../exercises/exerciseContentPatches';
import { flattenCourseLessons, lockedBody, resolveCourseAccess, resolveLessonDbId, viewerOf } from './lessonAccess';
import { evaluateLessonCompletion, markLessonRead, recordQuizScore } from './lessonCompletion';
import { QUIZ_PASS_THRESHOLD } from './lessonCompletionPolicy';

export const getCourses = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const courses = await prisma.course.findMany({
            where: { status: "PUBLISHED" }
        })

        res.status(200).json(courses)

    } catch (error) {
        next(error)
    }
}

export const getCourseById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const { id } = req.params

        // Kiểm tra định dạng UUID trước khi truy vấn để tránh lỗi cơ sở dữ liệu
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        if (!uuidRegex.test(id as string)) {
            res.status(400).json({ message: "ID khóa học không đúng định dạng UUID" });
            return;
        }

        const course = await prisma.course.findUnique({
            where: { id: id as string }, // ID kiểu UUID
            include: {
                modules: {
                    orderBy: {
                        orderIndex: 'asc'
                    },
                    include: {
                        chapters: {
                            orderBy: {
                                orderIndex: 'asc' // Sắp xếp chương theo thứ tự
                            },
                            include: {
                                lessons: {
                                    orderBy: {
                                        orderIndex: 'asc' // Sắp xếp bài học theo thứ tự
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });
        if (!course) {
            res.status(404).json({ message: "Không tìm thấy khóa học" })
            return
        }

        // Tiến độ + trạng thái mở/khoá từng bài (khách: chưa có tiến độ)
        const view = await resolveCourseAccess(course, viewerOf(req), flattenCourseLessons(course.modules));

        const formattedModules = course.modules.map(mod => ({
            ...mod,
            chapters: mod.chapters.map(ch => ({
                ...ch,
                lessons: ch.lessons.map(l => {
                    const access = view.access.get(l.id) ?? { state: 'AVAILABLE' as const };
                    return { ...l, isCompleted: access.state === 'COMPLETED', access };
                })
            }))
        }));

        res.status(200).json({
            ...course,
            sequentialUnlock: view.enabled,
            resumeLessonId: view.resumeLessonId,
            modules: formattedModules
        });

    } catch (error) {
        next(error);
    }

}

export const getLessonById = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const { id } = req.params;

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        const lessonWhere = uuidRegex.test(id as string) ? { id: id as string } : { lessonId: id as string };

        const lesson = await prisma.lesson.findFirst({
            where: lessonWhere,
            include: {
                codingExercises: {
                    include: {
                        testCases: {
                            orderBy: {
                                createdAt: 'asc'
                            }
                        }
                    }
                }
            }
        });

        if (!lesson) {
            res.status(404).json({ message: "Không tìm thấy bài học" });
            return;
        }

        // Lấy thông tin chapter, module, course để duyệt cây bài học tìm bài tiếp theo
        const currentChapter = await prisma.chapter.findUnique({
            where: { id: lesson.chapterId },
            include: {
                module: {
                    include: {
                        course: {
                            include: {
                                modules: {
                                    orderBy: { orderIndex: 'asc' },
                                    include: {
                                        chapters: {
                                            orderBy: { orderIndex: 'asc' },
                                            include: {
                                                lessons: {
                                                    orderBy: { orderIndex: 'asc' }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        });

        // Tập hợp tất cả lessons của khóa học theo đúng thứ tự
        const allLessons: any[] = [];
        if (currentChapter?.module?.course?.modules) {
            for (const mod of currentChapter.module.course.modules) {
                for (const chap of mod.chapters) {
                    for (const les of chap.lessons) {
                        allLessons.push(les);
                    }
                }
            }
        }

        // Tìm vị trí của bài học hiện tại và lấy ID bài tiếp theo
        const currentIndex = allLessons.findIndex(l => l.id === lesson.id);
        const nextLesson = currentIndex !== -1 && currentIndex < allLessons.length - 1 ? allLessons[currentIndex + 1] : null;

        // Khoá bài tuần tự: kiểm tra ở server, bài khoá không trả nội dung.
        const course = currentChapter?.module?.course;
        const viewer = viewerOf(req);
        const view = course ? await resolveCourseAccess(course, viewer, flattenCourseLessons(course.modules)) : null;
        const access = view?.access.get(lesson.id) ?? { state: 'AVAILABLE' as const };
        if (course && access.state === 'LOCKED') {
            res.status(viewer ? 403 : 401).json(lockedBody(course.id, access.blockedBy, !viewer));
            return;
        }
        const nextAccess = nextLesson ? view?.access.get(nextLesson.id) : undefined;

        const visibleLesson = (lesson.lessonId || "").startsWith("LS-") ? {
            ...lesson,
            codingExercises: lesson.codingExercises.map(({ solutionCode, ...exercise }) => {
                const testCases = exercise.testCases.filter(tc => !tc.isHidden);
                // Làm rõ đề / ví dụ chỉ thêm vào bản trả cho học viên; DB (và contentVersion) giữ nguyên.
                return { ...exercise, testCases, problemDescription: learnerStatement({ ...exercise, testCases }) };
            })
        } : lesson;
        res.status(200).json({
            ...visibleLesson,
            courseId: course?.id ?? null,
            access,
            nextLessonId: nextLesson ? nextLesson.id : null,
            nextLessonAccess: nextLesson ? (nextAccess?.state === 'LOCKED' ? 'LOCKED' : 'AVAILABLE') : null
        });
    } catch (error) {
        next(error);
    }
};

export const completeLesson = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = req.params.id as string;
        const userId = (req as any).user?.id as string;

        if (!userId) {
            res.status(401).json({ message: "Người dùng chưa đăng nhập" });
            return;
        }

        const actualLessonId = await resolveLessonDbId(id);
        if (!actualLessonId) {
            res.status(404).json({ message: "Không tìm thấy bài học" });
            return;
        }

        // Bấm "Hoàn thành" = đã đọc bài; còn hoàn thành hay chưa do bằng chứng quyết định
        // (bài tập đã qua, điểm trắc nghiệm), không nhận cờ từ client.
        await markLessonRead(userId, actualLessonId);
        const completion = await evaluateLessonCompletion(userId, actualLessonId);
        if (!completion) {
            res.status(404).json({ message: "Không tìm thấy bài học" });
            return;
        }
        if (!completion.completed) {
            res.status(409).json({ code: 'REQUIREMENTS_NOT_MET', message: 'Bài học chưa đủ điều kiện hoàn thành.', completion });
            return;
        }
        res.status(200).json({ success: true, completion });
    } catch (error) {
        next(error);
    }
};

// Lấy danh sách câu hỏi trắc nghiệm của bài học (Không trả về isCorrect để bảo mật)
export const getLessonQuiz = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = req.params.id as string;
        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let actualLessonId = id;
        if (!uuidRegex.test(id)) {
            const found = await prisma.lesson.findFirst({ where: { lessonId: id }, select: { id: true } });
            if (!found) {
                res.status(404).json({ error: "Không tìm thấy bài học." });
                return;
            }
            actualLessonId = found.id;
        }

        const questions = await prisma.lessonQuizQuestion.findMany({
            where: { lessonId: actualLessonId },
            orderBy: { orderIndex: 'asc' },
            select: {
                id: true,
                question: true,
                level: true,
                orderIndex: true,
                options: {
                    select: { id: true, key: true, text: true },
                    orderBy: { key: 'asc' }
                }
            }
        });

        res.status(200).json({
            success: true,
            total: questions.length,
            questions
        });
    } catch (error) {
        next(error);
    }
};

// Chấm điểm bài trắc nghiệm và trả về kết quả kèm lời giải thích
export const submitLessonQuiz = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = req.params.id as string;
        const userId = req.user?.id;
        const { answers } = req.body ?? {}; // { [questionId]: 'A' | 'B' | 'C' | 'D' }
        // finalize: lần nộp tổng kết cuối bài (đủ mọi câu) để tính điểm cả bài. Các câu đã được
        // ghi telemetry khi chấm từng câu, nên lần này KHÔNG ghi learning_interactions nữa.
        const finalize = req.body?.finalize === true;
        const telemetry = parseInteractionTelemetry(req.body?.telemetry);

        if (!userId) {
            res.status(401).json({ error: "Người dùng chưa đăng nhập." });
            return;
        }

        if (!answers || typeof answers !== 'object' || Array.isArray(answers)
            || Object.keys(answers).length === 0) {
            res.status(400).json({ error: "Dữ liệu câu trả lời không hợp lệ." });
            return;
        }

        const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
        let actualLessonId = id;
        if (!uuidRegex.test(id)) {
            const found = await prisma.lesson.findFirst({ where: { lessonId: id }, select: { id: true } });
            if (!found) {
                res.status(404).json({ error: "Không tìm thấy bài học." });
                return;
            }
            actualLessonId = found.id;
        }

        const questions = await prisma.lessonQuizQuestion.findMany({
            where: { lessonId: actualLessonId },
            include: {
                options: true
            },
            orderBy: { orderIndex: 'asc' }
        });
        const lessonContext = await prisma.lesson.findUnique({
            where: { id: actualLessonId },
            select: {
                lessonId: true,
                difficulty: true,
                updatedAt: true,
                chapter: { select: { module: { select: { courseId: true } } } }
            }
        });

        if (!lessonContext || questions.length === 0) {
            res.status(404).json({ error: "Bài học chưa có quiz." });
            return;
        }
        const validQuestions = questions.every(q =>
            q.explanation?.trim() && q.options.length === 4
            && new Set(q.options.map(o => o.key)).size === 4
            && q.options.every(o => ['A', 'B', 'C', 'D'].includes(o.key) && o.text.trim())
            && q.options.filter(o => o.isCorrect).length === 1);
        if (!validQuestions) {
            res.status(503).json({ error: "Quiz chưa có hợp đồng chấm hợp lệ." });
            return;
        }
        const questionIds = new Set(questions.map(q => q.id));
        if (Object.entries(answers).some(([questionId, key]) =>
            !questionIds.has(questionId) || typeof key !== 'string' || !['A', 'B', 'C', 'D'].includes(key))) {
            res.status(400).json({ error: "Câu hỏi hoặc lựa chọn không thuộc quiz này." });
            return;
        }
        if (finalize && Object.keys(answers).length !== questions.length) {
            res.status(400).json({ error: "Cần trả lời đủ mọi câu trước khi nộp tổng kết." });
            return;
        }
        const contentVersion = 'quiz-sha256:' + createHash('sha256').update(JSON.stringify(
            questions.map(q => ({ id: q.id, question: q.question, level: q.level,
                explanation: q.explanation, orderIndex: q.orderIndex,
                options: [...q.options].sort((a, b) => a.key.localeCompare(b.key))
                    .map(o => ({ key: o.key, text: o.text, isCorrect: o.isCorrect })) }))
        )).digest('hex');
        let correctCount = 0;
        const results = questions.map(q => {
            const selectedKey = answers[q.id] || null;
            const correctOpt = q.options.find(o => o.isCorrect);
            const correctKey = correctOpt!.key;
            const isCorrect = selectedKey === correctKey;

            if (isCorrect) {
                correctCount++;
            }

            return {
                questionId: q.id,
                selectedKey,
                correctKey,
                isCorrect,
                explanation: q.explanation!
            };
        });

        const difficultyMap: Record<string, number> = { EASY: 1, MEDIUM: 2, HARD: 3 };
        const difficulty = lessonContext?.difficulty
            ? difficultyMap[String(lessonContext.difficulty).toUpperCase()] ?? null
            : null;
        const answeredResults = results.filter(result => result.selectedKey !== null);
        if (answeredResults.length > 0 && !finalize) {
            await prisma.learningInteraction.createMany({
                data: answeredResults.map(result => ({
                    sourceType: 'LESSON_QUIZ',
                    sourceRecordId: randomUUID(),
                    userId,
                    courseId: lessonContext?.chapter.module.courseId ?? null,
                    lessonId: actualLessonId,
                    itemId: result.questionId,
                    difficulty,
                    mappingStatus: 'UNVERIFIED',
                    contentVersion,
                    sessionId: telemetry.sessionId,
                    openedAt: telemetry.openedAt,
                    submittedAt: new Date(),
                    activeTimeSeconds: telemetry.activeTimeSeconds,
                    hintCount: telemetry.hintCount,
                    status: result.isCorrect ? 'PASSED' : 'FAILED',
                    isCorrect: result.isCorrect,
                    score: result.isCorrect ? 1 : 0,
                    dataOrigin: 'REAL',
                    payload: {
                        stableLessonId: lessonContext?.lessonId ?? null,
                        selectedOption: result.selectedKey,
                    },
                })),
            });
        }

        // Điểm cả bài chỉ tính khi lần nộp có đủ mọi câu (finalize, hoặc client gửi một lần).
        const graded = answeredResults.length === questions.length;
        const ratio = correctCount / questions.length;
        const passed = graded ? ratio >= QUIZ_PASS_THRESHOLD : null;
        const bestScore = graded ? await recordQuizScore(userId, actualLessonId, ratio, passed === true) : null;
        const completion = graded ? await evaluateLessonCompletion(userId, actualLessonId) : null;

        res.status(200).json({
            success: true,
            score: correctCount,
            total: questions.length,
            contentVersion,
            results: answeredResults,
            passed,
            threshold: QUIZ_PASS_THRESHOLD,
            bestScore,
            completion
        });
    } catch (error) {
        next(error);
    }
};

// Điều kiện hoàn thành bài và việc còn thiếu (checklist "Để mở bài tiếp theo")
export const getLessonCompletion = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
        const userId = req.user?.id;
        if (!userId) {
            res.status(401).json({ message: "Người dùng chưa đăng nhập" });
            return;
        }
        const lessonDbId = await resolveLessonDbId(String(req.params.id || ''));
        const completion = lessonDbId ? await evaluateLessonCompletion(userId, lessonDbId) : null;
        if (!completion) {
            res.status(404).json({ message: "Không tìm thấy bài học" });
            return;
        }
        res.status(200).json(completion);
    } catch (error) {
        next(error);
    }
};
