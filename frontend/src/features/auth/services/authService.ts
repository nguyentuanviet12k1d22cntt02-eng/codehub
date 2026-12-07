import axios from "axios";
import { API_BASE_URL } from '../../../config/api';

const API_URL = `${API_BASE_URL}/api/auth`;

export const authService = {
    register: async (userData: {username:string;email:string;password:string;role?:string}) => {
        const response = await axios.post(`${API_URL}/register`, userData, { timeout: 12000 });
        return response.data;
    },

    verifyOtp: async (data: { email: string; otp: string }) => {
        const response = await axios.post(`${API_URL}/verify-otp`, data, { timeout: 12000 });
        return response.data;
    },

    resendOtp: async (data: { email: string }) => {
        const response = await axios.post(`${API_URL}/resend-otp`, data, { timeout: 12000 });
        return response.data;
    },

    login: async (userData: {email:string;password:string}) => {
        const response = await axios.post(`${API_URL}/login`, userData, { timeout: 12000 });
        return response.data;
    },

    getCourses: async () => {
        const response = await axios.get(`${API_URL}/dashboard`);
        return response.data;
    },

    getCourseDetail: async (id: string) => {
        const token = localStorage.getItem('token');
        const response = await axios.get(`${API_URL}/course/${id}`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        return response.data;
    },

    // Gửi kèm token để server xét khoá bài tuần tự (khách chỉ xem bài đầu và bài miễn phí).
    getLessonDetail: async (id: string, signal?: AbortSignal) => {
        const token = localStorage.getItem('token');
        const response = await axios.get(`${API_URL}/lesson/${id}`, {
            signal, headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        return response.data;
    },

    getLessonQuiz: async (id: string) => {
        const token = localStorage.getItem('token');
        const response = await axios.get(`${API_URL}/lesson/${id}/quiz`, {
            headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        return response.data;
    },

    submitLessonQuiz: async (id: string, answers: Record<string, string>, telemetry?: {
        sessionId: string;
        openedAt: string;
        activeTimeSeconds: number;
        hintCount: number;
    }, finalize = false) => {
        const token = localStorage.getItem('token');
        // finalize: nộp tổng kết đủ mọi câu để server tính điểm cả bài (không ghi telemetry lần nữa).
        const response = await axios.post(`${API_URL}/lesson/${id}/quiz/submit`, { answers, telemetry, finalize }, {
            headers: token ? { Authorization: `Bearer ${token}` } : {}
        });
        return response.data;
    }
};
