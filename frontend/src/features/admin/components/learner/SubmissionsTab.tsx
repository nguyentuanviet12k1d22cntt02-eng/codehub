import { useState } from 'react';
import { Code2 } from 'lucide-react';
import { EmptyState, SectionHeader } from '../dashboard/SectionHeader';
import { ActivityList } from './ActivityList';
import { cardClass, inputClass } from './styles';
import type { ActivityItem, SubmissionStatus } from './types';

export function SubmissionsTab({ activity, total }: { activity: ActivityItem[]; total: number }) {
    const [status, setStatus] = useState<'ALL' | SubmissionStatus>('ALL');
    const [kind, setKind] = useState<'ALL' | ActivityItem['kind']>('ALL');
    const items = activity.filter(item => (status === 'ALL' || item.status === status) && (kind === 'ALL' || item.kind === kind));
    const passed = activity.filter(item => item.status === 'PASSED').length;

    return (
        <article className={cardClass}>
            <SectionHeader
                icon={Code2}
                title="Bài nộp"
                description={`Đang hiện ${activity.length} lượt gần nhất (tối đa 10 mỗi loại) trên tổng ${total} lượt; ${passed} lượt trong số này đạt.`}
            />
            <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                <select value={kind} onChange={event => setKind(event.target.value as typeof kind)} aria-label="Lọc theo loại bài" className={`${inputClass} sm:!w-56`}>
                    <option value="ALL">Mọi loại bài</option>
                    <option value="COURSE">Bài tập khoá học</option>
                    <option value="PRACTICE">Luyện tập tự do</option>
                </select>
                <select value={status} onChange={event => setStatus(event.target.value as typeof status)} aria-label="Lọc theo kết quả" className={`${inputClass} sm:!w-48`}>
                    <option value="ALL">Mọi kết quả</option>
                    <option value="PASSED">Đạt</option>
                    <option value="FAILED">Chưa đạt</option>
                    <option value="PENDING">Đang chờ</option>
                </select>
            </div>
            {items.length > 0
                ? <div className="mt-2"><ActivityList items={items} /></div>
                : <EmptyState message={activity.length ? 'Không có bài nộp khớp bộ lọc.' : 'Học viên chưa nộp bài nào.'} />}
        </article>
    );
}
