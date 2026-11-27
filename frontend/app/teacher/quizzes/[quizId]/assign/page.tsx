'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button, Card, EmptyState, ErrorBox, PageHeader, Spinner, StatusBadge } from '@/components/ui';
import { Analytics, api, Profile } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function AssignQuiz() {
  const { quizId } = useParams<{ quizId: string }>();
  const students = useApi<Profile[]>('/teacher/students');
  const analytics = useApi<Analytics>(`/teacher/quizzes/${quizId}/analytics`);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const statusById = useMemo(
    () => new Map(analytics.data?.students.map((s) => [s.studentId, s.status]) ?? []),
    [analytics.data],
  );
  const filtered = (students.data ?? []).filter((s) => s.displayName.toLowerCase().includes(query.toLowerCase()));
  const unassigned = filtered.filter((s) => !statusById.has(s.id));

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  async function assign() {
    setSaving(true);
    setMessage(null);
    try {
      const res = await api<{ assigned: number; alreadyAssigned: number }>(`/teacher/quizzes/${quizId}/assignments`, {
        method: 'POST',
        body: { studentIds: [...selected] },
      });
      setMessage({ ok: true, text: `Assigned to ${res.assigned} student(s).` });
      setSelected(new Set());
      await analytics.reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setSaving(false);
    }
  }

  if (students.loading || analytics.loading) return <Spinner />;
  const loadError = students.error ?? analytics.error;
  if (loadError) {
    return <ErrorBox message={loadError.message} onRetry={() => { students.reload(); analytics.reload(); }} />;
  }

  return (
    <>
      <PageHeader
        title={`Assign: ${analytics.data!.quiz.title}`}
        subtitle={`${analytics.data!.assignedCount} assigned · ${analytics.data!.completedCount} completed`}
        action={
          <Link href={`/teacher/quizzes/${quizId}`} className="text-sm font-medium text-brand-600 hover:underline">
            View analytics →
          </Link>
        }
      />
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <input className="input max-w-xs" placeholder="Search students" value={query} onChange={(e) => setQuery(e.target.value)} />
          <Button variant="secondary" disabled={unassigned.length === 0} onClick={() => setSelected(new Set(unassigned.map((s) => s.id)))}>
            Select all unassigned
          </Button>
          <Button onClick={assign} disabled={selected.size === 0 || saving}>
            {saving ? 'Assigning…' : `Assign to ${selected.size} selected`}
          </Button>
        </div>
        {message && (
          <p className={`mb-4 rounded-lg p-3 text-sm ${message.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{message.text}</p>
        )}
        {filtered.length === 0 ? (
          <EmptyState title="No students found">Students appear here after they register.</EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((s) => {
              const status = statusById.get(s.id);
              return (
                <li key={s.id} className="flex items-center justify-between py-3">
                  <label className="flex items-center gap-3">
                    <input
                      type="checkbox"
                      disabled={Boolean(status)}
                      checked={selected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      aria-label={`Select ${s.displayName}`}
                    />
                    <span className={status ? 'text-slate-400' : ''}>{s.displayName}</span>
                  </label>
                  {status ? <StatusBadge status={status} /> : <span className="text-xs text-slate-400">Not assigned</span>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>
    </>
  );
}

export default function Page() {
  return (
    <RequireRole role="teacher">
      <AssignQuiz />
    </RequireRole>
  );
}
