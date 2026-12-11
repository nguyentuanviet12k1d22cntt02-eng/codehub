import { Router } from 'express';
import {
    getDashboardStats,
    getAllUsers,
    getUserById,
    createUser,
    updateUser,
    deleteUser,
    resetUserPassword,
    getAllCoursesAdmin,
    deleteCourse,
    getAllSubmissions,
    getAllPracticeProblemsAdmin,
    deletePracticeProblem,
    getPracticeTestCasesAdmin,
    getSystemActivity,
    getCurriculumTreeAdmin,
    getAllLessonsAdmin,
    getLessonDetailAdmin,
    createLessonAdmin,
    updateLessonAdmin,
    deleteLessonAdmin,
    getExercisesByLessonAdmin,
    createExerciseAdmin,
    updateExerciseAdmin,
    deleteExerciseAdmin,
    getTestCasesByExerciseAdmin,
    createTestCaseAdmin,
    updateTestCaseAdmin,
    deleteTestCaseAdmin,
    getQuizzesByLessonAdmin,
    createQuizQuestionAdmin,
    updateQuizQuestionAdmin,
    deleteQuizQuestionAdmin
} from './adminController';
import {
    getAnalyticsReport,
    getLearningAnalytics, getOperationsAnalytics
} from './adminAnalyticsController';
import { getLearnerLessonAccess, grantLessonUnlocks, revokeLessonUnlock } from './lessonUnlockAdmin';
import { getLearnerOverview } from './learnerOverview';
import {
    listItemSkills, listTestCaseSkills, suggestItemSkills, updateItemSkills, updateTestCaseSkills,
} from '../skills/itemSkillController';
import { authenticateAdmin, requireAdminRole } from '../../shared/middleware/adminAuth';
import { getAdminTutorAvailability, updateAdminTutorAvailability } from '../ai-tutor/tutorAvailability.controller';

const router = Router();

// Tất cả routes đều yêu cầu admin authentication
router.use(authenticateAdmin);

// ============ DASHBOARD ============
router.get('/dashboard/stats', getDashboardStats);
router.get('/dashboard/activity', getSystemActivity);

// ============ AI TUTOR AVAILABILITY ============
router.get('/ai-tutor/availability', getAdminTutorAvailability);
router.put('/ai-tutor/availability', updateAdminTutorAvailability);

// ============ ANALYTICS ============
router.get('/analytics/report', getAnalyticsReport);
router.get('/analytics/learning', getLearningAnalytics);
router.get('/analytics/operations', getOperationsAnalytics);

// ============ USER MANAGEMENT ============
router.get('/users', getAllUsers);
router.get('/users/:id', getUserById);
// Ghi tài khoản (tạo, sửa vai trò, xoá, đặt lại mật khẩu): chỉ ADMIN
router.post('/users', requireAdminRole, createUser);
router.put('/users/:id', requireAdminRole, updateUser);
router.delete('/users/:id', requireAdminRole, deleteUser);
router.post('/users/:id/reset-password', requireAdminRole, resetUserPassword);

// Mở khoá bài cho học viên (khoá bài tuần tự, pha 2)
router.get('/users/:id/overview', getLearnerOverview);
router.get('/users/:id/lesson-access', getLearnerLessonAccess);
router.post('/users/:id/lesson-unlocks', grantLessonUnlocks);
router.delete('/users/:id/lesson-unlocks/:lessonId', revokeLessonUnlock);

// ============ COURSE MANAGEMENT ============
router.get('/courses', getAllCoursesAdmin);
router.delete('/courses/:id', deleteCourse);

// ============ SUBMISSION MANAGEMENT ============
router.get('/submissions', getAllSubmissions);

// ============ PRACTICE PROBLEM MANAGEMENT ============
router.get('/practice-problems', getAllPracticeProblemsAdmin);
router.delete('/practice-problems/:id', deletePracticeProblem);
router.get('/practice-problems/:id/testcases', getPracticeTestCasesAdmin);

// ============ KỸ NĂNG CỦA BÀI (spec chấm kỹ năng pha C) ============
router.get('/item-skills', listItemSkills);
router.post('/items/:itemType/:itemId/skills/suggest', suggestItemSkills);
router.put('/items/:itemType/:itemId/skills', requireAdminRole, updateItemSkills);
router.get('/testcase-skills', listTestCaseSkills);
router.put('/testcases/:id/skills', requireAdminRole, updateTestCaseSkills);

// ============ CURRICULUM & LESSONS ============
router.get('/curriculum-tree', getCurriculumTreeAdmin);
router.get('/lessons', getAllLessonsAdmin);
router.get('/lessons/:id', getLessonDetailAdmin);
router.post('/lessons', createLessonAdmin);
router.put('/lessons/:id', updateLessonAdmin);
router.delete('/lessons/:id', deleteLessonAdmin);

// ============ CODING EXERCISES ============
router.get('/exercises', getExercisesByLessonAdmin);
router.post('/exercises', createExerciseAdmin);
router.put('/exercises/:id', updateExerciseAdmin);
router.delete('/exercises/:id', deleteExerciseAdmin);

// ============ TEST CASES ============
router.get('/exercises/:exerciseId/testcases', getTestCasesByExerciseAdmin);
router.post('/testcases', createTestCaseAdmin);
router.put('/testcases/:id', updateTestCaseAdmin);
router.delete('/testcases/:id', deleteTestCaseAdmin);

// ============ QUIZZES & OPTIONS ============
router.get('/quizzes', getQuizzesByLessonAdmin);
router.post('/quizzes', createQuizQuestionAdmin);
router.put('/quizzes/:id', updateQuizQuestionAdmin);
router.delete('/quizzes/:id', deleteQuizQuestionAdmin);

export default router;
