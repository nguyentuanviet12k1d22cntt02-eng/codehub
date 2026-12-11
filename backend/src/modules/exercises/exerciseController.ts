import { Request, Response, NextFunction } from 'express';
import { prisma } from '../../infrastructure/database/prisma';
import { codeExecutionQueue } from '../../infrastructure/queue/queueService';
import { exerciseService } from './exercise.service';
import { AuthenticatedRequest } from '../../shared/middleware/auth';
import { StaticCodeAnalyzer, stripPythonComments } from '../../infrastructure/analysis/staticCodeAnalyzer';
import { constraintPatchFor, extraTestcasesFor } from './exerciseContentPatches';
import { ExecuteResult } from '../../infrastructure/sandbox/sandbox.types';
import { parseInteractionTelemetry } from '../learning-events/interactionTelemetry';
import { buildGradingDiagnostics } from '../learning-events/interactionErrorClassifier';
import { matchCoursePythonOutput } from '../adaptive/pythonOutputPolicy';
import { pythonContentVersion, pythonCodeHash, PYTHON_GRADING_EVIDENCE } from '../onboarding/pythonModelEvidence';
import {modulePracticeRefreshHint} from '../courses/modulePracticeRefresh';
import { evaluateLessonCompletion, LessonCompletionStatus } from '../courses/lessonCompletion';

// Chạy thử code (không lưu database)
export const runCodeDynamic = async (req: Request, res: Response): Promise<void> => {
    try {
        const { code, input, language } = req.body;

        if (!code) {
            res.status(400).json({ error: "Mã nguồn không được để trống!" });
            return;
        }

        const isCpp = /#include\s*<|std::/i.test(code);
        const isSql = /SELECT|FROM|WHERE|INSERT|UPDATE|DELETE/i.test(code);
        const isJs = /console\.log|function\s*\(|let\s+|const\s+|var\s+/i.test(code);
        const execLanguage = language || (isCpp ? 'CPP' : isSql ? 'SQL' : isJs ? 'JAVASCRIPT' : 'PYTHON');
        const result = await exerciseService.runDynamicCode(code, execLanguage as any, input || '', 5000);

        if (result.status === 'TIMEOUT') {
            res.status(200).json({
                success: false,
                output: "Lỗi: Chương trình chạy quá thời gian cho phép (Timeout 5s)."
            });
            return;
        }

        if (result.status === 'ERROR' || result.stderr) {
            res.status(200).json({
                success: false,
                output: result.stderr.trim()
            });
            return;
        }

        let finalOutput = result.stdout;
        if (execLanguage === 'JAVASCRIPT' || execLanguage === 'PYTHON') {
            const astCheck = StaticCodeAnalyzer.analyze(code, execLanguage);
            if (!astCheck.isValid && astCheck.error) {
                finalOutput = `⚠️ [Cảnh báo phân tích cú pháp/logic AST]: ${astCheck.error}\n----------------------------------------\n` + (finalOutput || '');
            }
        }

        res.status(200).json({
            success: true,
            output: finalOutput
        });

    } catch (err: any) {
        res.status(500).json({ error: "Lỗi Server nội bộ", details: err.message });
    }
};

// Luật cứng bên dưới gắn với ID bài, không phụ thuộc tiêu đề: đổi tiêu đề bài không làm mất kiểm tra.
const LEGACY_RULE_BY_EXERCISE_ID: Readonly<Record<string, string>> = Object.freeze({
    'ffe18ae9-47c6-4cb7-8629-c022bfff8563': 'Viết chú thích và in nhiều dòng',
    '2c11fad2-9ce7-48b6-a3f8-70452d6d5364': 'Khai báo biến cơ bản',
    '7c828bbb-302d-48b9-a6c2-cf9dc40b7c20': 'Tính toán hóa đơn áo thun',
    '256b7793-d84b-4f71-bb92-c23d7339cf1b': 'Khai báo kiểu dữ liệu nguyên thủy',
    '44c0d849-7b28-4bb5-bf55-72406de9ddd9': 'Kiểm tra kiểu dữ liệu với type()',
    '9bfc2ca5-9217-4e36-93f8-a1deabc52d46': 'Tính toán chia chia lấy dư pizza',
    'd4803954-55e3-48a8-b85b-9daa92365e60': 'Cập nhật ví tiết kiệm',
    'a8c9bc9f-2567-4131-8862-f9477440ea9f': 'Định dạng ngày xuất bản',
});

export function legacyRuleKey(exerciseId: string, exerciseTitle: string): string {
    return LEGACY_RULE_BY_EXERCISE_ID[exerciseId] ?? exerciseTitle;
}

// Hàm kiểm tra các ràng buộc biến (Review 3) để tránh người dùng in tắt chuỗi kết quả
export function validateCodeConstraints(exerciseTitle: string, code: string): string | null {
    // Loại bỏ chú thích để tránh so khớp giả
    const cleanCode = code.replace(/#.*$/gm, '').replace(/'''[\s\S]*?'''/g, '').replace(/"""[\s\S]*?"""/g, '');

    switch (exerciseTitle) {
        case 'Viết chú thích và in nhiều dòng':
            if (!/#.+/.test(code)) {
                return "Đề bài yêu cầu bạn phải viết ít nhất một dòng chú thích bắt đầu bằng ký tự `#`.";
            }
            break;

        case 'Khai báo biến cơ bản':
            if (!/course_title\s*=/i.test(cleanCode)) {
                return "Đề bài yêu cầu bạn phải khai báo biến chính xác tên là `course_title`.";
            }
            if (!/course_title\s*=\s*['"]Học Python cùng MCODE['"]/i.test(cleanCode)) {
                return "Hãy gán giá trị 'Học Python cùng MCODE' cho biến `course_title`.";
            }
            break;

        case 'Tính toán hóa đơn áo thun':
            if (!/so_ao_thun/i.test(cleanCode)) {
                return "Đề bài yêu cầu bạn khai báo biến `so_ao_thun`.";
            }
            if (!/gia_moi_ao/i.test(cleanCode)) {
                return "Đề bài yêu cầu bạn khai báo biến `gia_moi_ao`.";
            }
            if (!/tong_tien/i.test(cleanCode)) {
                return "Đề bài yêu cầu bạn khai báo biến `tong_tien` chứa kết quả tính toán.";
            }
            break;

        case 'Khai báo kiểu dữ liệu nguyên thủy':
            if (!/tuoi/i.test(cleanCode)) {
                return "Đề bài yêu cầu khai báo biến `tuoi`.";
            }
            if (!/diem_so/i.test(cleanCode)) {
                return "Đề bài yêu cầu khai báo biến `diem_so`.";
            }
            if (!/is_student/i.test(cleanCode)) {
                return "Đề bài yêu cầu khai báo biến `is_student`.";
            }
            break;

        case 'Kiểm tra kiểu dữ liệu với type()':
            if (!/chieu_cao/i.test(cleanCode)) {
                return "Đề bài yêu cầu khai báo biến `chieu_cao`.";
            }
            if (!/type\s*\(\s*chieu_cao\s*\)/i.test(cleanCode)) {
                return "Hãy sử dụng hàm `type(chieu_cao)` kết hợp với `print()` để in kiểu dữ liệu.";
            }
            break;

        case 'Tính toán chia chia lấy dư pizza':
            if (!/so_tien_moi_nguoi/i.test(cleanCode)) {
                return "Đề bài yêu cầu bạn khai báo biến `so_tien_moi_nguoi`.";
            }
            if (!/so_tien_du/i.test(cleanCode)) {
                return "Đề bài yêu cầu bạn khai báo biến `so_tien_du`.";
            }
            break;

        case 'Cập nhật ví tiết kiệm':
            if (!/tien_tiet_kiem/i.test(cleanCode)) {
                return "Đề bài yêu cầu khai báo và cập nhật biến `tien_tiet_kiem`.";
            }
            if (!/\+=\s*50000/i.test(cleanCode) && !/tien_tiet_kiem\s*=\s*tien_tiet_kiem\s*\+\s*50000/i.test(cleanCode)) {
                return "Bạn cần sử dụng toán tử cộng dồn tích lũy thêm 50,000đ.";
            }
            if (!/\*=\s*2/i.test(cleanCode) && !/tien_tiet_kiem\s*=\s*tien_tiet_kiem\s*\*\s*2/i.test(cleanCode)) {
                return "Bạn cần nhân đôi số tiền tiết kiệm.";
            }
            break;

        case 'Định dạng ngày xuất bản':
            if (!/ngay/i.test(cleanCode) || !/thang/i.test(cleanCode) || !/nam/i.test(cleanCode)) {
                return "Đề bài yêu cầu khai báo 3 biến `ngay`, `thang`, `nam`.";
            }
            if (!/sep\s*=\s*['"]\/['"]/i.test(cleanCode)) {
                return "Bạn cần chỉ định tham số `sep='/'` trong hàm `print()`.";
            }
            break;
    }

    return null;
}

interface CodeConstraintConfig {
    requireComment?: boolean;
    requiredKeywords?: string[];
    forbiddenKeywords?: string[];
    customErrorMessage?: string;
}

export function parseAndValidateConstraints(problemDescription: string, exerciseTitle: string, code: string, execLanguage: string = 'PYTHON'): string | null {
    // 1. Kiểm tra nếu có metadata CONSTRAINTS trong problemDescription
    const match = /<!--\s*CONSTRAINTS:\s*(\{[\s\S]*?\})\s*-->/.exec(problemDescription || '');
    if (match) {
        try {
            const config: CodeConstraintConfig = JSON.parse(match[1]);
            let cleanCode = code;
            if (execLanguage === 'CPP' || execLanguage === 'JAVASCRIPT') {
                cleanCode = code.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
            } else {
                cleanCode = code.replace(/#.*$/gm, '').replace(/'''[\s\S]*?'''/g, '').replace(/"""[\s\S]*?"""/g, '');
            }

            // 1.1 Kiểm tra bắt buộc có comment
            if (config.requireComment) {
                const hasComment = (execLanguage === 'CPP' || execLanguage === 'JAVASCRIPT')
                    ? /\/\/|\/\*/.test(code)
                    : /#.+/.test(code);
                if (!hasComment) {
                    return config.customErrorMessage || ((execLanguage === 'CPP' || execLanguage === 'JAVASCRIPT')
                        ? "Đề bài yêu cầu bạn phải viết ít nhất một dòng chú thích (bắt đầu bằng `//` hoặc `/*`)."
                        : "Đề bài yêu cầu bạn phải viết ít nhất một dòng chú thích bắt đầu bằng ký tự `#`.");
                }
            }

            // 1.2 Kiểm tra các từ khóa bắt buộc
            if (config.requiredKeywords && config.requiredKeywords.length > 0) {
                for (const kw of config.requiredKeywords) {
                    const trimmed = kw.trim();
                    if (!trimmed) continue;
                    const kwRegex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
                    const keywordSource = execLanguage === 'PYTHON' ? stripPythonComments(code) : cleanCode; // chú thích không được tính
                    if (!kwRegex.test(keywordSource)) {
                        return config.customErrorMessage || `Mã nguồn của bạn bắt buộc phải sử dụng cú pháp/từ khóa \`${trimmed}\`.`;
                    }
                }
            }

            // 1.3 Kiểm tra các từ khóa bị cấm
            if (config.forbiddenKeywords && config.forbiddenKeywords.length > 0) {
                for (const kw of config.forbiddenKeywords) {
                    const trimmed = kw.trim();
                    if (!trimmed) continue;
                    const kwRegex = new RegExp(trimmed.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
                    if (kwRegex.test(cleanCode)) {
                        return config.customErrorMessage || `Đề bài cấm sử dụng cú pháp/hàm \`${trimmed}\`. Bạn hãy tự cài đặt thuật toán nhé!`;
                    }
                }
            }
        } catch (e) {
            console.error('Lỗi khi parse cấu hình constraints:', e);
        }
    }

    // 2. Fallback sang kiểm tra các bài tập đã định nghĩa cố định
    return validateCodeConstraints(exerciseTitle, code);
}

// Nộp bài chấm điểm (có lưu vào DB, có tính runtime beats & distribution chart)
export const submitExercise = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = req.params.id as string; // ID của CodingExercise
        const { code } = req.body;
        const telemetry = parseInteractionTelemetry(req.body.telemetry);
        const userId = req.user?.id as string;

        if (!userId) {
            res.status(401).json({ error: "Người dùng chưa đăng nhập" });
            return;
        }

        if (!code) {
            res.status(400).json({ error: "Mã nguồn không được để trống!" });
            return;
        }

        // 1. Lấy thông tin bài tập cùng testcases
        const exercise = await prisma.codingExercise.findUnique({
            where: { id },
            include: { testCases: true, lesson: true }
        }) as any;

        if (!exercise) {
            res.status(404).json({ error: "Không tìm thấy bài tập thực hành này." });
            return;
        }

        const lessonCode = exercise.lesson?.lessonId || '';
        const isPythonExercise = lessonCode.startsWith('LS-');
        const isCppExercise = !isPythonExercise && (lessonCode.startsWith('CPP') || /#include\s*<|std::/i.test(code));
        const isSqlExercise = !isPythonExercise && !isCppExercise && (lessonCode.startsWith('SQL') || /SELECT|FROM|WHERE/i.test(code));
        const isJsExercise = !isPythonExercise && !isCppExercise && !isSqlExercise && (lessonCode.startsWith('JS') || /console\.log|function\s*\(|let\s+|const\s+/i.test(code));
        const execLanguage = isCppExercise ? 'CPP' : isSqlExercise ? 'SQL' : isJsExercise ? 'JAVASCRIPT' : 'PYTHON';

        // 2. Phân tích tĩnh AST & cấu trúc logic code (không chặn testcase chạy để học viên vẫn xem được output)
        let astResult: ReturnType<typeof StaticCodeAnalyzer.analyze> = { isValid: true, error: null, warnings: [] };
        if (execLanguage === 'PYTHON' || execLanguage === 'CPP' || execLanguage === 'JAVASCRIPT') {
            astResult = StaticCodeAnalyzer.analyze(code, execLanguage, exercise.problemDescription || '', exercise.title, constraintPatchFor(exercise.id));
            if (astResult.infrastructureError) {
                res.status(503).json({ error: "AST_ANALYZER_UNAVAILABLE" });
                return;
            }
            // Fallback kiểm tra ràng buộc cũ nếu AST chưa báo lỗi
            if (astResult.isValid) {
                const legacyConstraintError = parseAndValidateConstraints(exercise.problemDescription || '', legacyRuleKey(exercise.id, exercise.title), code, execLanguage);
                if (legacyConstraintError) {
                    astResult = { isValid: false, error: legacyConstraintError, warnings: [] };
                }
            }
        }

        // 3. Gửi các testcase trong một batch đến sandbox Docker EC2.
        let totalRuntime = 0;
        let hasSystemError = false;
        // Test ẩn bổ sung (nhóm D) chỉ nối vào bản chấm; exercise.testCases giữ nguyên để tính contentVersion.
        const testCases = [...(exercise.testCases || []), ...(execLanguage === 'PYTHON' ? extraTestcasesFor(exercise.id) : [])];
        let executionResults: ExecuteResult[] = [];
        try {
            executionResults = await codeExecutionQueue.pushBatchJob(
                code,
                execLanguage as any,
                testCases.map((tc: any) => tc.input),
                { timeoutMs: 5000 }
            );
        } catch (error: any) {
            hasSystemError = true;
            executionResults = [];
            console.error('Lỗi batch sandbox:', error);
        }

        const results = testCases.map((tc: any, index: number) => {
            const result = executionResults[index];
            const isInternalError = !result || (result.status === 'ERROR' && (!result.failureType || result.failureType === 'INTERNAL_ERROR'));
            if (isInternalError) {
                hasSystemError = true;
                return {
                    id: tc.id,
                    input: tc.input,
                    expectedOutput: tc.expectedOutput,
                    actualOutput: 'Lỗi hệ thống: Sandbox không trả về kết quả hoặc gặp sự cố nội bộ.',
                    passed: false
                };
            }

            totalRuntime += result.runtimeMs;
            if (result.status === 'TIMEOUT') {
                return {
                    id: tc.id,
                    input: tc.input,
                    expectedOutput: tc.expectedOutput,
                    actualOutput: 'Lỗi: Quá thời gian thực thi (5s)',
                    passed: false
                };
            }

            const matchOutput = (act: string, exp: string): boolean => {
                if (execLanguage === 'PYTHON') {
                    return matchCoursePythonOutput(id, act, exp);
                }
                const cleanActual = act.replace(/\r\n/g, '\n').trim().replace(/\s+/g, ' ');
                const cleanExpected = exp.replace(/\r\n/g, '\n').trim().replace(/\s+/g, ' ');
                if (cleanActual === cleanExpected) return true;
                if (cleanActual.endsWith(cleanExpected)) return true;

                // Chuẩn hóa dấu nháy đơn / nháy kép
                const normQuotes = (s: string) => s.replace(/["']/g, '"').trim();
                if (normQuotes(cleanActual) === normQuotes(cleanExpected)) return true;
                if (normQuotes(cleanActual).endsWith(normQuotes(cleanExpected))) return true;

                try {
                    const pyToJson = (s: string) => s.trim().replace(/\(/g, '[').replace(/\)/g, ']').replace(/'/g, '"').replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
                    if (JSON.stringify(JSON.parse(pyToJson(cleanActual))) === JSON.stringify(JSON.parse(pyToJson(cleanExpected)))) return true;
                } catch {}
                return false;
            };
            const actual = result.stdout || '';
            const passed = result.status === 'SUCCESS' && matchOutput(actual, tc.expectedOutput);
            const failureType = result.status === 'ERROR' && /^\[Lỗi biên dịch /i.test(result.stderr)
                ? 'COMPILE_ERROR'
                : undefined;

            return {
                id: tc.id,
                input: tc.input,
                expectedOutput: tc.expectedOutput,
                actualOutput: result.status === 'ERROR' ? result.stderr : actual,
                passed,
                failureType
            };
        });

        if (hasSystemError) {
            res.status(500).json({ error: "Lỗi trong quá trình chấm bài." });
            return;
        }

        const allTestsPassed = results.every((r: any) => r.passed);
        const compileFailure = results.find((r: any) => r.failureType === 'COMPILE_ERROR');
        // Bắt buộc thỏa mãn đồng thời: Tất cả testcases đều ĐÚNG output VÀ mã nguồn ĐẠT chuẩn cấu trúc AST
        const allPassed = allTestsPassed && astResult.isValid;
        const diagnostics = buildGradingDiagnostics({
            language: execLanguage,
            allPassed,
            astResult,
            executionResults,
            testResults: results,
        });

        // Đo lường thời gian chạy trung bình thực tế cho 1 testcase
        const avgRuntime = (exercise.testCases || []).length > 0 ? totalRuntime / exercise.testCases.length : 15;
        const normalizedRuntime = Math.max(5, avgRuntime);

        // 4. Lưu kết quả nộp bài vào DB
        const graded = await prisma.$transaction(async tx => {
            const created = await tx.submission.create({
                data: {
                    userId,
                    exerciseId: id,
                    code,
                    language: execLanguage as any,
                    status: allPassed ? 'PASSED' : 'FAILED',
                    runtime: normalizedRuntime
                }
            });
            // The database trigger creates the canonical event in this same
            // transaction. Enrich it with trusted grading output and optional
            // browser telemetry before committing the submission.
            await tx.learningInteraction.updateMany({
                where: { sourceType: 'COURSE_SUBMISSION', sourceRecordId: created.id },
                data: {
                    sessionId: telemetry.sessionId,
                    openedAt: telemetry.openedAt,
                    activeTimeSeconds: telemetry.activeTimeSeconds,
                    hintCount: telemetry.hintCount,
...(execLanguage === "PYTHON" ? {contentVersion: pythonContentVersion(exercise),
                        codeHash: pythonCodeHash(code)} : {}),
                    errorType: diagnostics.errorType,
                    testsPassed: diagnostics.testsPassed,
                    testsTotal: diagnostics.testsTotal,
                    payload: {
                        stableLessonId: exercise.lesson?.lessonId || null,
                        ...(execLanguage === 'PYTHON' ? {
                            gradingContract: PYTHON_GRADING_EVIDENCE,
                            feedbackReadyAt: new Date().toISOString(),
                        } : {}),
                        runtimeMs: normalizedRuntime,
                        errorSummary: diagnostics.errorSummary,
                        testOutcomes: results.map((result: any, index: number) => ({
                            caseIndex: index + 1,
                            testCaseId: testCases[index]?.id ?? null,
                            passed: result.passed,
                        })),
                    },
                },
            });

            // 5. Cập nhật tiến trình bài học. Qua MỘT bài tập không còn = xong cả bài:
            // evaluator xét đủ mọi bài tập (và trắc nghiệm) theo spec khoá bài tuần tự.
            let completion: LessonCompletionStatus | null = null;
            if (allPassed) {
                await tx.lessonProgress.upsert({
                    where: {
                        userId_lessonId: {
                            userId,
                            lessonId: exercise.lessonId
                        }
                    },
                    update: { lastCode: code },
                    create: { userId, lessonId: exercise.lessonId, lastCode: code }
                });
                completion = await evaluateLessonCompletion(userId, exercise.lessonId, tx);
            }
            return { created, completion };
        });
        const { created: submission, completion } = graded;

        // 6. Tính toán Leetcode Beats Percentile từ dữ liệu thực tế
        let beats = 100;
        if (allPassed) {
            const totalPassed = await prisma.submission.count({
                where: { exerciseId: id, status: 'PASSED' }
            });
            const slowerPassed = await prisma.submission.count({
                where: { exerciseId: id, status: 'PASSED', runtime: { gt: normalizedRuntime } }
            });
            beats = totalPassed > 1 ? (slowerPassed / totalPassed) * 100 : 100.0;
        }

        // 7. Tạo dữ liệu biểu đồ phân phối thời gian chạy từ dữ liệu thực tế
        const allSubmissions = await prisma.submission.findMany({
            where: { exerciseId: id, status: 'PASSED' },
            select: { runtime: true }
        });

        // Chia biểu đồ thành 8 cột (buckets) từ 10ms đến 90ms+
        const buckets = [
            { label: '10-20ms', min: 10, max: 20, count: 0 },
            { label: '20-30ms', min: 20, max: 30, count: 0 },
            { label: '30-40ms', min: 30, max: 40, count: 0 },
            { label: '40-50ms', min: 40, max: 50, count: 0 },
            { label: '50-60ms', min: 50, max: 60, count: 0 },
            { label: '60-70ms', min: 60, max: 70, count: 0 },
            { label: '70-80ms', min: 70, max: 80, count: 0 },
            { label: '80ms+', min: 80, max: 9999, count: 0 }
        ];

        // Đếm số lượng thực tế trong cơ sở dữ liệu
        allSubmissions.forEach(sub => {
            const rt = sub.runtime || 25;
            const bucket = buckets.find(b => rt >= b.min && rt < b.max);
            if (bucket) bucket.count++;
        });

        let returnMessage: string | null = null;
        if (compileFailure) {
            returnMessage = compileFailure.actualOutput;
        } else if (!astResult.isValid) {
            returnMessage = astResult.error;
        } else if (!allTestsPassed) {
            returnMessage = `Mã nguồn chưa vượt qua tất cả testcases (${results.filter((r: any) => r.passed).length}/${results.length}). Vui lòng kiểm tra lại logic.`;
        }

        res.status(200).json({
            success: true,
            allPassed,
            failureType: compileFailure?.failureType,
            message: returnMessage,
            submissionId: submission.id,
            recommendationRefresh: modulePracticeRefreshHint(execLanguage,exercise.lessonId,submission.id,execLanguage==='PYTHON'?pythonContentVersion(exercise):undefined),
            results: execLanguage === "PYTHON" ? results.map((result: any, index: number) => {
                const hidden = !!testCases[index]?.isHidden;
                return hidden ? { id: result.id, input: "Hidden", expectedOutput: "Hidden",
                    actualOutput: result.passed ? "Passed" : "Mismatch", passed: result.passed, isHidden: true } : result;
            }) : results,
            runtimeMs: parseFloat(normalizedRuntime.toFixed(1)),
            runtimeBeats: parseFloat(beats.toFixed(1)),
            distribution: buckets.map(b => ({ range: b.label, count: b.count })),
            lessonCompleted: completion?.completed ?? false,
            completion
        });

    } catch (err: any) {
        next(err);
    }
};

// Lấy lịch sử nộp bài của học viên (Review 4)
export const getSubmissions = async (req: AuthenticatedRequest, res: Response, next: NextFunction): Promise<void> => {
    try {
        const id = req.params.id as string; // ID của CodingExercise
        const userId = req.user?.id as string;

        if (!userId) {
            res.status(401).json({ error: "Người dùng chưa đăng nhập" });
            return;
        }

        const submissions = await prisma.submission.findMany({
            where: {
                userId,
                exerciseId: id
            },
            orderBy: {
                submittedAt: 'desc'
            },
            take: 10
        });

        res.status(200).json(submissions);
    } catch (err) {
        next(err);
    }
};
