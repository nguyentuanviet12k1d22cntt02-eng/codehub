import { Router } from "express";
import { runCodeDynamic, submitExercise, getSubmissions } from "./exerciseController";
import { getSubmissionJob, startSubmissionJob, wantsAsync } from "../submissions/asyncSubmissionJobs";
import { authenticateToken } from "../../shared/middleware/auth";
import { lessonFromExerciseParam, requireLessonAccess } from "../courses/lessonAccess";

const router = Router();

// Chạy code động trong sandbox Docker EC2
router.post('/compiler/run', runCodeDynamic);

// Nộp bài tập trong bài học
// Bài đang khoá thì chặn trước khi xếp hàng chấm (cả chế độ async)
router.post('/exercises/:id/submit', authenticateToken, requireLessonAccess(lessonFromExerciseParam), (req, res, next) => (
    wantsAsync(req) ? void startSubmissionJob(req, res, submitExercise) : submitExercise(req, res, next)
));

// Kết quả chấm của lượt nộp bất đồng bộ (dùng chung cho bài học và luyện tập)
router.get('/submission-jobs/:jobId', authenticateToken, getSubmissionJob);

// Lấy lịch sử nộp bài tập bài học
router.get('/exercises/:id/submissions', authenticateToken, getSubmissions);

export default router;
