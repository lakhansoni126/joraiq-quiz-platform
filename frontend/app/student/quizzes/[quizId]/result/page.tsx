'use client';

import { useParams } from 'next/navigation';
import { Card, cx, ErrorBox, LinkButton, PageHeader, pct, Spinner, Stat } from '@/components/ui';
import { QuizResult } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function Result() {
  const { quizId } = useParams<{ quizId: string }>();
  const { data: r, error, loading, reload } = useApi<QuizResult>(`/student/quizzes/${quizId}/result`);

  if (loading) return <Spinner />;
  if (error) return <ErrorBox message={error.message} onRetry={error.status >= 500 || error.status === 0 ? reload : undefined} />;
  if (!r) return null;

  return (
    <>
      <PageHeader
        title={r.title}
        subtitle={`Your result · ${r.status === 'completed' ? 'Completed' : 'Not completed'}`}
        action={
          <div className="flex gap-2">
            <LinkButton href="/student" variant="secondary">Back to quizzes</LinkButton>
            <LinkButton href={`/quizzes/${quizId}/leaderboard`}>Leaderboard</LinkButton>
          </div>
        }
      />
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Stat label="Total" value={r.totalQuestions} />
        <Stat label="Correct" value={<span className="text-emerald-600">{r.correctCount}</span>} />
        <Stat label="Incorrect" value={<span className="text-red-600">{r.incorrectCount}</span>} />
        <Stat label="Accuracy" value={pct(r.accuracy)} />
      </div>
      <h2 className="mb-3 text-lg font-semibold">Review</h2>
      <div className="space-y-3">
        {r.questions.map((q, i) => (
          <Card key={q.id}>
            <p className="font-medium">
              {i + 1}. {q.text}{' '}
              <span className={q.isCorrect ? 'text-emerald-600' : 'text-red-600'}>
                <span aria-hidden>{q.isCorrect ? '✓' : '✗'}</span>
                <span className="sr-only">{q.isCorrect ? '(correct)' : '(incorrect)'}</span>
              </span>
            </p>
            <ul className="mt-2 grid gap-2 text-sm sm:grid-cols-2">
              {q.options.map((o) => {
                const correct = o.id === q.correctOptionId;
                const chosen = o.id === q.selectedOptionId;
                return (
                  <li
                    key={o.id}
                    className={cx(
                      'rounded-lg border p-2',
                      correct && 'border-emerald-300 bg-emerald-50',
                      chosen && !correct && 'border-red-300 bg-red-50',
                      !correct && !chosen && 'border-slate-200',
                    )}
                  >
                    {o.text}
                    {correct && <span className="ml-2 text-xs font-medium text-emerald-700">Correct answer</span>}
                    {chosen && !correct && <span className="ml-2 text-xs font-medium text-red-700">Your answer</span>}
                    {chosen && correct && <span className="ml-1 text-xs text-slate-500">· your answer</span>}
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>
    </>
  );
}

export default function Page() {
  return (
    <RequireRole role="student">
      <Result />
    </RequireRole>
  );
}
