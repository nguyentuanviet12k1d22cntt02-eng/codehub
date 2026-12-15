import { API_BASE_URL } from '../../../config/api';
import type { RoadmapDto } from '../../../types/roadmapContracts';

/** Bài chẩn đoán / luyện tập AI (đã bỏ test ẩn, lời giải). */
export interface DiagnosticExercise {
  requiredConstructs?: string[];
  forbiddenConstructs?: string[];
  itemId: string;
  position: number;
  skillId: string;
  skillName: string;
  difficulty: 'EASY' | 'MEDIUM' | 'HARD' | null;
  title: string;
  problemDescription: string;
  starterCode: string | null;
  language: string;
  testCases: Array<{ id: string; input: string; expectedOutput: string }>;
}

export interface DiagnosticSessionView {
  id: string;
  surveyId: string;
  status: 'ACTIVE' | 'COMPLETED';
  language: string;
  goalId: string;
  totalItems: number;
  gradedItems: number;
  progress: Array<{ position: number; skillId: string; skillName: string; difficulty: string | null; status: string }>;
  currentItem: DiagnosticExercise | null;
  profileReady: boolean;
}

export interface GradingTest {
  testCaseId: string;
  passed: boolean;
  is_hidden?: boolean;
  input: string;
  expectedOutput: string;
  actualOutput: string;
  errorMessage?: string;
}

export interface Guidance {
  tone: 'success' | 'thinking';
  title: string;
  location?: string;
  reason: string;
  hint: string;
  source: 'AI' | 'EVIDENCE';
}

export interface GradingResult {
  submissionId: string;
  isPassed: boolean;
  passedCases: number;
  totalCases: number;
  score: number;
  status: string;
  errorCategory: string;
  results: GradingTest[];
  guidance: Guidance;
}

export interface WeaknessProfile {
  goalId: string;
  language: string;
  summary: { totalItems: number; graded: number; passed: number; failed: number; skipped: number };
  /** Lượt cũ (trước bộ đề 10 mức) không có trường này. */
  score?: {
    diagnosticScore: number; surveyScore: number | null; startBand: number | null; finalBand: number | null;
    bandHistory: Array<{ afterPosition: number; from: number; to: number; pairScore: number }>;
  };
  skills: Array<{
    skillId: string; skillName: string; moduleId: string; status: 'STRONG' | 'PARTIAL' | 'WEAK';
    demonstratedLevel: string | null; errorCategories: Record<string, number>;
    attempts: Array<{ position: number; difficulty: string | null; passed: boolean; passedCases: number; totalCases: number }>;
  }>;
  notMeasuredSkillIds: string[];
  modules: Array<{ moduleId: string; name: string; status: 'STRONG' | 'PARTIAL' | 'WEAK' | 'NOT_MEASURED' }>;
  feedback: Array<{ position: number; skillId: string; title: string; reason: string; hint: string; source: 'AI' | 'EVIDENCE' }>;
}

export interface Readiness {
  ready: boolean;
  minimumSkills: number;
  generationEnabled: boolean;
  skills: Array<{ skillId: string; skillName: string; readyItems: number }>;
}

export interface PracticeView {
  roadmapItemId: string;
  status: 'OPEN' | 'COMPLETED';
  exercise: (DiagnosticExercise & { poolItemId: string }) | null;
}

export class DiagnosticApiError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(message: string, status: number, code: string | null) {
    super(message);
    this.name = 'DiagnosticApiError';
    this.status = status;
    this.code = code;
  }
}

export const AUTH_EXPIRED_MESSAGE = 'Phiên đăng nhập đã hết hạn. Hãy đăng nhập lại để tiếp tục; các bài đã nộp vẫn được lưu.';

async function call<T>(url: string, method: 'GET' | 'POST' = 'GET', body?: object): Promise<T> {
  const token = localStorage.getItem('token');
  const response = await fetch(`${API_BASE_URL}${url}`, {
    method,
    headers: { ...(token ? { Authorization: `Bearer ${token}` } : {}), ...(body ? { 'Content-Type': 'application/json' } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const payload = await response.json().catch(() => ({}));
  // Middleware xác thực trả 401 (không có token) hoặc 403 không kèm mã lỗi (token hết hạn/sai);
  // 403 của chính API chẩn đoán luôn có mã (FORBIDDEN).
  if (response.status === 401 || (response.status === 403 && !payload?.error)) {
    throw new DiagnosticApiError(AUTH_EXPIRED_MESSAGE, response.status, 'AUTH_EXPIRED');
  }
  if (!response.ok || payload?.success === false) {
    throw new DiagnosticApiError(payload?.message || payload?.error || 'Không thể kết nối máy chủ.', response.status,
      typeof payload?.error === 'string' ? payload.error : null);
  }
  return payload.data as T;
}

export const diagnosticApi = {
  start: (surveyId: string) => call<DiagnosticSessionView>('/api/diagnostics', 'POST', { surveyId }),
  get: (sessionId: string) => call<DiagnosticSessionView>(`/api/diagnostics/${sessionId}`),
  submit: (sessionId: string, itemId: string, code: string) =>
    call<{ grading: GradingResult; session: DiagnosticSessionView }>(`/api/diagnostics/${sessionId}/submit`, 'POST',
      { submissionId: crypto.randomUUID(), itemId, code }),
  profile: (sessionId: string) => call<WeaknessProfile>(`/api/diagnostics/${sessionId}/profile`),
  readiness: (language: string, goalId: string) =>
    call<Readiness>(`/api/diagnostics/readiness?language=${encodeURIComponent(language)}&goalId=${encodeURIComponent(goalId)}`),
  createRoadmap: (sessionId: string) =>
    call<{ roadmapId: string; created: boolean; engine?: string; roadmap: RoadmapDto }>(`/api/diagnostics/${sessionId}/roadmap`, 'POST'),
  practice: (itemId: string) => call<PracticeView>(`/api/diagnostics/practice/${itemId}`),
  submitPractice: (itemId: string, poolItemId: string, code: string) =>
    call<{ grading: GradingResult; completed: boolean; roadmap?: RoadmapDto }>(`/api/diagnostics/practice/${itemId}/submit`, 'POST',
      { submissionId: crypto.randomUUID(), poolItemId, code }),
};

export const DIFFICULTY_LABEL: Record<string, string> = { EASY: 'Dễ', MEDIUM: 'Vừa', HARD: 'Khó' };
export const editorLanguage = (language: string) =>
  ({ PYTHON: 'python', JAVASCRIPT: 'javascript', CPP: 'cpp' } as Record<string, string>)[language.toUpperCase()] ?? 'plaintext';
