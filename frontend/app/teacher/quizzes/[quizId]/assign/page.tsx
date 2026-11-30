'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { Button, Card, ConfirmDialog, EmptyState, ErrorBox, PageHeader, Spinner, StatusBadge } from '@/components/ui';
import { Analytics, api, Profile } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function AssignQuiz() {
  const { quizId } = useParams<{ quizId: string }>();
  const students = useApi<Profile[]>('/teacher/students');
  const analytics = useApi<Analytics>(`/teacher/quizzes/${quizId}/analytics`);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'unassigned' | 'pending' | 'completed'>('all');
  const [removing, setRemoving] = useState<Profile | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const statusById = useMemo(
    () => new Map(analytics.data?.students.map((s) => [s.studentId, s.status]) ?? []),
    [analytics.data],
  );
  const filtered = (students.data ?? []).filter((s) => {
    if (!s.displayName.toLowerCase().includes(query.trim().toLowerCase())) return false;
    const status = statusById.get(s.id);
    if (filter === 'unassigned') return !status;
    if (filter === 'pending' || filter === 'completed') return status === filter;
    return true;
  });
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

  async function unassign() {
    if (!removing) return;
    setRemoveBusy(true);
    setMessage(null);
    try {
      const res = await api<{ removed: number; kept: number }>(`/teacher/quizzes/${quizId}/assignments/remove`, {
        method: 'POST',
        body: { studentIds: [removing.id] },
      });
      setMessage(
        res.removed
          ? { ok: true, text: `Removed ${removing.displayName} from this quiz.` }
          : { ok: false, text: `${removing.displayName} has already submitted, so the result was kept.` },
      );
      await analytics.reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setRemoveBusy(false);
      setRemoving(null);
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
          <input
            type="search"
            className="input max-w-xs"
            placeholder="Search students by name"
            aria-label="Search students by name"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <select className="input w-auto" aria-label="Filter by status" value={filter} onChange={(e) => setFilter(e.target.value as typeof filter)}>
            <option value="all">All students</option>
            <option value="unassigned">Not assigned</option>
            <option value="pending">Not completed</option>
            <option value="completed">Completed</option>
          </select>
          {selected.size > 0 ? (
            <Button variant="secondary" onClick={() => setSelected(new Set())}>
              Clear selection
            </Button>
          ) : (
            <Button variant="secondary" disabled={unassigned.length === 0} onClick={() => setSelected(new Set(unassigned.map((s) => s.id)))}>
              Select all unassigned
            </Button>
          )}
          <Button onClick={assign} disabled={selected.size === 0 || saving}>
            {saving ? 'Assigning…' : `Assign to ${selected.size} selected`}
          </Button>
        </div>
        {message && (
          <p className={`mb-4 rounded-lg p-3 text-sm ${message.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-red-50 text-red-700'}`}>{message.text}</p>
        )}
        {filtered.length === 0 ? (
          <EmptyState title="No students found">
            {query || filter !== 'all' ? 'Try a different search or filter.' : 'Students appear here after they register.'}
          </EmptyState>
        ) : (
          <ul className="divide-y divide-slate-100">
            {filtered.map((s) => {
              const status = statusById.get(s.id);
              return (
                <li key={s.id} className="flex items-center justify-between py-3">
                  <label className="flex flex-1 cursor-pointer items-center gap-3">
                    <input
                      type="checkbox"
                      disabled={Boolean(status)}
                      checked={selected.has(s.id)}
                      onChange={() => toggle(s.id)}
                      aria-label={`Select ${s.displayName}`}
                    />
                    <span className={status ? 'text-slate-400' : ''}>{s.displayName}</span>
                  </label>
                  <div className="flex items-center gap-3">
                    {status ? <StatusBadge status={status} /> : <span className="text-xs text-slate-500">Not assigned</span>}
                    {status === 'pending' && (
                      <Button variant="ghost" className="px-2 py-1 text-xs" onClick={() => setRemoving(s)} aria-label={`Un-assign ${s.displayName}`}>
                        Un-assign
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </Card>
      <ConfirmDialog
        open={Boolean(removing)}
        title={`Un-assign ${removing?.displayName ?? ''}?`}
        confirmLabel={removeBusy ? 'Removing…' : 'Un-assign'}
        tone="danger"
        busy={removeBusy}
        onConfirm={unassign}
        onCancel={() => setRemoving(null)}
      >
        The quiz disappears from their list. You can assign it again later.
      </ConfirmDialog>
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
