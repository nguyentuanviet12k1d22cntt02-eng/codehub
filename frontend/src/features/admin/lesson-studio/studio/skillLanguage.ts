/** Ngôn ngữ của bài học (theo khối code) → ngôn ngữ đồ thị kỹ năng; null khi chưa có đồ thị. */
export const graphLanguage = (language: string): string | null => {
    const l = language.trim().toLowerCase();
    if (l === 'python' || l === 'py') return 'PYTHON';
    if (l === 'javascript' || l === 'js') return 'JAVASCRIPT';
    if (l === 'c++' || l === 'cpp') return 'CPP';
    if (l === 'sql') return 'SQL';
    return null;
};

/** Id test case đã lưu trên server (test mới chưa có id). */
export const isSavedTestCaseId = (id: string | undefined): id is string =>
    !!id && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
