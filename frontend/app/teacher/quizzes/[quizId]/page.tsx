'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { Card, EmptyState, ErrorBox, LinkButton, PageHeader, pct, Spinner, Stat, StatusBadge, formatDate } from '@/components/ui';
import { Analytics, TeacherQuiz } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function QuizAnalytics() {
  const { quizId } = useParams<{ quizId: string }>();
  const analytics = useApi<Analytics>(`/teacher/quizzes/${quizId}/analytics`);
  const quiz = useApi<TeacherQuiz>(`/teacher/quizzes/${quizId}`);

  if (analytics.loading || quiz.loading) return <Spinner />;
  const error = analytics.error ?? quiz.error;
  if (error) return <ErrorBox message={error.message} onRetry={() => { analytics.reload(); quiz.reload(); }} />;
  const a = analytics.data!;

  return (
    <>
      <PageHeader
        title={a.quiz.title}
        subtitle="Student performance"
        action={
          <div className="flex gap-2">
            <LinkButton href={`/quizzes/${quizId}/leaderboard`} variant="secondary">Leaderboard</LinkButton>
            <LinkButton href={`/teacher/quizzes/${quizId}/assign`}>Assign students</LinkButton>
          </div>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Questions" value={a.quiz.questionCount} />
        <Stat label="Assigned" value={a.assignedCount} />
        <Stat label="Completed" value={a.completedCount} />
        <Stat label="Avg. accuracy" value={pct(a.averageAccuracy)} />
      </div>

      <Card className="overflow-x-auto p-0">
        {a.students.length === 0 ? (
          <div className="p-5">
            <EmptyState title="Not assigned to anyone yet">
              <Link href={`/teacher/quizzes/${quizId}/assign`} className="text-brand-600 hover:underline">Assign this quiz</Link> to see results here.
            </EmptyState>
          </div>
        ) : (
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-3">Student</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Score</th>
                <th className="px-5 py-3">Accuracy</th>
                <th className="px-5 py-3">Submitted</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {a.students.map((s) => (
                <tr key={s.studentId}>
                  <td className="px-5 py-3 font-medium">{s.displayName}</td>
                  <td className="px-5 py-3"><StatusBadge status={s.status} /></td>
                  <td className="px-5 py-3">{s.correctCount === null ? '—' : `${s.correctCount} / ${s.totalQuestions}`}</td>
                  <td className="px-5 py-3">{pct(s.accuracy)}</td>
                  <td className="px-5 py-3 text-slate-500">{s.submittedAt ? formatDate(s.submittedAt) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>

      <h2 className="mb-3 mt-8 text-lg font-semibold">Questions</h2>
      <div className="space-y-3">
        {quiz.data!.questions.map((q, i) => (
          <Card key={q.id}>
            <p className="font-medium">{i + 1}. {q.text}</p>
            <ul className="mt-2 grid gap-1 text-sm sm:grid-cols-2">
              {q.options.map((o) => (
                <li key={o.id} className={o.isCorrect ? 'font-medium text-emerald-700' : 'text-slate-600'}>
                  {o.isCorrect ? '✓ ' : '• '}{o.text}
                </li>
              ))}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <RequireRole role="teacher">
      <QuizAnalytics />
    </RequireRole>
  );
}
