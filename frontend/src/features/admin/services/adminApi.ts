import axios from 'axios';
import { API_BASE_URL } from '../../../config/api';

const API_URL = `${API_BASE_URL}/api/admin`;

const getAuthHeader = () => {
    const token = localStorage.getItem('token');
    return { Authorization: `Bearer ${token}` };
};

export const adminApi = {
    // Dashboard
    getDashboardStats: async () => {
        const response = await axios.get(`${API_URL}/dashboard/stats`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    getAnalyticsReport: async (range: 7 | 30 | 90) => {
        const response = await axios.get(`${API_URL}/analytics/report`, {
            headers: getAuthHeader(),
            params: { range }
        });
        return response.data;
    },

    getLearningAnalytics: async (range: 7 | 30 | 90) => {
        const response = await axios.get(`${API_URL}/analytics/learning`, {
            headers: getAuthHeader(),
            params: { range }
        });
        return response.data;
    },

    getOperationsAnalytics: async (range: 7 | 30 | 90) => {
        const response = await axios.get(`${API_URL}/analytics/operations`, {
            headers: getAuthHeader(),
            params: { range }
        });
        return response.data;
    },

    getSystemActivity: async () => {
        const response = await axios.get(`${API_URL}/dashboard/activity`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    // AI Tutor availability
    getTutorAvailability: async () => {
        const response = await axios.get(`${API_URL}/ai-tutor/availability`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    updateTutorAvailability: async (enabled: boolean) => {
        const response = await axios.put(`${API_URL}/ai-tutor/availability`, { enabled }, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    // Users
    getAllUsers: async (params?: { page?: number; limit?: number; role?: string; search?: string }) => {
        const response = await axios.get(`${API_URL}/users`, {
            headers: getAuthHeader(),
            params
        });
        return response.data;
    },

    getUserById: async (id: string, language: string = 'PYTHON') => {
        const response = await axios.get(`${API_URL}/users/${id}`, {
            headers: getAuthHeader(),
            params: { language }
        });
        return response.data;
    },

    createUser: async (data: any) => {
        const response = await axios.post(`${API_URL}/users`, data, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    updateUser: async (id: string, data: any) => {
        const response = await axios.put(`${API_URL}/users/${id}`, data, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    deleteUser: async (id: string) => {
        const response = await axios.delete(`${API_URL}/users/${id}`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    resetUserPassword: async (id: string, newPassword: string) => {
        const response = await axios.post(`${API_URL}/users/${id}/reset-password`,
            { newPassword },
            { headers: getAuthHeader() }
        );
        return response.data;
    },

    getLearnerOverview: async (userId: string) => {
        const response = await axios.get(`${API_URL}/users/${userId}/overview`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    // Mở khoá bài cho học viên (khoá bài tuần tự, pha 2)
    getLearnerLessonAccess: async (userId: string, courseId?: string) => {
        const response = await axios.get(`${API_URL}/users/${userId}/lesson-access`, {
            headers: getAuthHeader(),
            params: courseId ? { courseId } : undefined
        });
        return response.data;
    },

    grantLessonUnlocks: async (userId: string, lessonIds: string[]) => {
        const response = await axios.post(`${API_URL}/users/${userId}/lesson-unlocks`, { lessonIds }, {
            headers: getAuthHeader()
        });
        return response.data as { created: number };
    },

    revokeLessonUnlock: async (userId: string, lessonId: string) => {
        const response = await axios.delete(`${API_URL}/users/${userId}/lesson-unlocks/${lessonId}`, {
            headers: getAuthHeader()
        });
        return response.data as { removed: number };
    },

    // Courses
    getAllCourses: async (params?: { page?: number; limit?: number; level?: string; status?: string }) => {
        const response = await axios.get(`${API_URL}/courses`, {
            headers: getAuthHeader(),
            params
        });
        return response.data;
    },

    deleteCourse: async (id: string) => {
        const response = await axios.delete(`${API_URL}/courses/${id}`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    // Submissions
    getAllSubmissions: async (params?: { page?: number; limit?: number; status?: string; userId?: string }) => {
        const response = await axios.get(`${API_URL}/submissions`, {
            headers: getAuthHeader(),
            params
        });
        return response.data;
    },

    // Practice Problems
    getAllPracticeProblems: async (params?: { page?: number; limit?: number; difficulty?: string; skills?: string }) => {
        const response = await axios.get(`${API_URL}/practice-problems`, {
            headers: getAuthHeader(),
            params
        });
        return response.data;
    },

    /** Test case của bài luyện tập (để gắn kỹ năng cho từng test). */
    getPracticeTestCases: async (id: string): Promise<{ id: string; input: string; expectedOutput: string; isHidden: boolean }[]> => {
        const response = await axios.get(`${API_URL}/practice-problems/${id}/testcases`, { headers: getAuthHeader() });
        return response.data;
    },

    deletePracticeProblem: async (id: string) => {
        const response = await axios.delete(`${API_URL}/practice-problems/${id}`, {
            headers: getAuthHeader()
        });
        return response.data;
    },

    // Kỹ năng của bài (spec chấm kỹ năng pha C)
    getItemSkills: async (itemType: ItemType, language = 'PYTHON', itemIds?: string[]): Promise<ItemSkillsListing> => {
        const params = { itemType, language, ...(itemIds ? { itemIds: itemIds.join(',') } : {}) };
        const response = await axios.get(`${API_URL}/item-skills`, { headers: getAuthHeader(), params });
        return response.data;
    },

    updateItemSkills: async (itemType: ItemType, itemId: string, body: ItemSkills & { language: string }) => {
        const response = await axios.put(`${API_URL}/items/${itemType}/${itemId}/skills`, body, { headers: getAuthHeader() });
        return response.data as ItemSkills;
    },

    /** Nhãn kỹ năng của test case (spec pha C, C3). `available = false`: DB chưa áp migration test_case_skill_tags. */
    getTestCaseSkills: async (ids: string[]): Promise<{ available: boolean; tags: Record<string, string[]> }> => {
        const response = await axios.get(`${API_URL}/testcase-skills`, { headers: getAuthHeader(), params: { ids: ids.join(',') } });
        return response.data;
    },

    updateTestCaseSkills: async (id: string, language: string, skills: string[]) => {
        const response = await axios.put(`${API_URL}/testcases/${id}/skills`, { language, skills }, { headers: getAuthHeader() });
        return response.data as { testCaseId: string; skills: string[] };
    },

    suggestItemSkills: async (itemType: ItemType, itemId: string, language = 'PYTHON') => {
        const response = await axios.post(`${API_URL}/items/${itemType}/${itemId}/skills/suggest`, { language }, { headers: getAuthHeader() });
        return response.data as ItemSkills & { note: string | null };
    }
};

export type ItemType = 'COURSE_EXERCISE' | 'PRACTICE_PROBLEM';
export interface ItemSkills { primary: string[]; secondary: string[] }
export interface ItemSkillsListing {
    language: string;
    /** false: DB chưa áp migration item_skill_tags, chưa lưu được nhãn. */
    available: boolean;
    tags: Record<string, ItemSkills>;
    /** Kỹ năng chính lấy từ đồ thị (practice_problem_mappings) cho bài chưa gắn nhãn. */
    graphDefaults: Record<string, string[]>;
    skills: { id: string; name: string; module_id: string | null }[];
}
