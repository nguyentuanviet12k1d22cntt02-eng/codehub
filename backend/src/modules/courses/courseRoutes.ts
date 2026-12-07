import { Router } from "express";
import { getCourses, getCourseById, getLessonById, completeLesson, getLessonQuiz, submitLessonQuiz, getLessonCompletion } from "./courseController";
import { authenticateToken, optionalAuthenticateToken } from "../../shared/middleware/auth";
import { getModulePracticeRecommendation } from "./modulePracticeRecommendation";
import { lessonFromParam, requireLessonAccess } from "./lessonAccess";

// Khoá bài tuần tự: mọi đường vào nội dung/bài làm của một bài đều kiểm tra ở server.
const lessonGate = requireLessonAccess(lessonFromParam);

const router = Router();

// Lấy danh sách khóa học (Dashboard)
router.get('/dashboard', getCourses);

// Lấy chi tiết khóa học
router.get('/course/:id', optionalAuthenticateToken, getCourseById);

// Lấy chi tiết bài học
router.get('/lesson/:id', optionalAuthenticateToken, getLessonById);
router.get('/module-practice/:id/recommendation', authenticateToken, lessonGate, getModulePracticeRecommendation);

// Lấy danh sách câu hỏi trắc nghiệm của bài học
router.get('/lesson/:id/quiz', optionalAuthenticateToken, lessonGate, getLessonQuiz);

// Nộp bài trắc nghiệm chấm điểm
router.post('/lesson/:id/quiz/submit', authenticateToken, lessonGate, submitLessonQuiz);

// Đánh dấu hoàn thành bài học
router.post('/lessons/:id/complete', authenticateToken, lessonGate, completeLesson);

// Điều kiện hoàn thành và việc còn thiếu
router.get('/lessons/:id/completion', authenticateToken, getLessonCompletion);

export default router;
