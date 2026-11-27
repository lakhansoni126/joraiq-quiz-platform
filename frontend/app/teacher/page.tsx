'use client';

import Link from 'next/link';
import { Card, EmptyState, ErrorBox, LinkButton, PageHeader, Spinner, formatDate } from '@/components/ui';
import { TeacherQuizSummary } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function TeacherDashboard() {
  const { data, error, loading, reload } = useApi<TeacherQuizSummary[]>('/teacher/quizzes');

  return (
    <>
      <PageHeader
        title="Your quizzes"
        subtitle="Create quizzes, assign them to students and track how they do."
        action={<LinkButton href="/teacher/quizzes/new">+ New quiz</LinkButton>}
      />
      {loading && <Spinner />}
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState title="No quizzes yet">Create your first quiz to get started.</EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.map((quiz) => (
            <Card key={quiz.id} className="flex flex-col">
              <h2 className="font-semibold text-slate-900">{quiz.title}</h2>
              {quiz.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{quiz.description}</p>}
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center text-sm">
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-xs text-slate-500">Questions</dt>
                  <dd className="font-semibold">{quiz.questionCount}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-xs text-slate-500">Assigned</dt>
                  <dd className="font-semibold">{quiz.assignedCount}</dd>
                </div>
                <div className="rounded-lg bg-slate-50 p-2">
                  <dt className="text-xs text-slate-500">Completed</dt>
                  <dd className="font-semibold">{quiz.completedCount}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs text-slate-400">Created {formatDate(quiz.createdAt)}</p>
              <div className="mt-4 flex flex-wrap gap-2 text-sm font-medium">
                <Link href={`/teacher/quizzes/${quiz.id}/assign`} className="text-brand-600 hover:underline">
                  Assign
                </Link>
                <span className="text-slate-300">·</span>
                <Link href={`/teacher/quizzes/${quiz.id}`} className="text-brand-600 hover:underline">
                  Analytics
                </Link>
                <span className="text-slate-300">·</span>
                <Link href={`/quizzes/${quiz.id}/leaderboard`} className="text-brand-600 hover:underline">
                  Leaderboard
                </Link>
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

export default function Page() {
  return (
    <RequireRole role="teacher">
      <TeacherDashboard />
    </RequireRole>
  );
}
