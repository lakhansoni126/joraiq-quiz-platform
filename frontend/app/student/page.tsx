'use client';

import Link from 'next/link';
import { Card, EmptyState, ErrorBox, LinkButton, PageHeader, pct, Spinner, StatusBadge } from '@/components/ui';
import { StudentAssignment } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function StudentDashboard() {
  const { data, error, loading, reload } = useApi<StudentAssignment[]>('/student/quizzes');
  const pending = data?.filter((a) => a.status === 'pending').length ?? 0;

  return (
    <>
      <PageHeader
        title="Your quizzes"
        subtitle={data ? `${pending} to do · ${data.length - pending} completed` : undefined}
      />
      {loading && <Spinner />}
      {error && <ErrorBox message={error.message} onRetry={reload} />}
      {data && data.length === 0 && (
        <EmptyState title="No quizzes assigned yet">Your teacher's quizzes will show up here.</EmptyState>
      )}
      {data && data.length > 0 && (
        <div className="grid gap-4 sm:grid-cols-2">
          {data.map((a) => (
            <Card key={a.assignmentId} className="flex flex-col">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-semibold text-slate-900">{a.title}</h2>
                <StatusBadge status={a.status} />
              </div>
              {a.description && <p className="mt-1 line-clamp-2 text-sm text-slate-500">{a.description}</p>}
              <p className="mt-3 text-sm text-slate-600">{a.questionCount} questions</p>
              {a.attempt && (
                <p className="mt-1 text-sm text-slate-600">
                  Score {a.attempt.correctCount}/{a.attempt.totalQuestions} · {pct(a.attempt.accuracy)}
                </p>
              )}
              <div className="mt-4 flex flex-wrap items-center gap-3">
                {a.status === 'pending' ? (
                  <LinkButton href={`/student/quizzes/${a.quizId}`}>Start quiz</LinkButton>
                ) : (
                  <LinkButton href={`/student/quizzes/${a.quizId}/result`} variant="secondary">View result</LinkButton>
                )}
                <Link href={`/quizzes/${a.quizId}/leaderboard`} className="text-sm font-medium text-brand-600 hover:underline">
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
    <RequireRole role="student">
      <StudentDashboard />
    </RequireRole>
  );
}
