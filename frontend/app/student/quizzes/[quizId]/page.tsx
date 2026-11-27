'use client';

import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Button, Card, cx, ErrorBox, PageHeader, Spinner } from '@/components/ui';
import { api, ApiError, StudentQuiz } from '@/lib/api';
import { RequireRole } from '@/lib/auth';
import { useApi } from '@/lib/use-api';

function AttemptQuiz() {
  const { quizId } = useParams<{ quizId: string }>();
  const router = useRouter();
  const { data: quiz, error, loading, reload } = useApi<StudentQuiz>(`/student/quizzes/${quizId}`);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // already submitted -> straight to the result
  useEffect(() => {
    if (quiz?.status === 'completed') router.replace(`/student/quizzes/${quizId}/result`);
  }, [quiz, quizId, router]);

  if (loading || quiz?.status === 'completed') return <Spinner />;
  if (error) return <ErrorBox message={error.message} onRetry={error.status >= 500 || error.status === 0 ? reload : undefined} />;
  if (!quiz) return null;

  const answered = quiz.questions.filter((q) => answers[q.id]).length;
  const allAnswered = answered === quiz.questions.length;

  async function submit() {
    if (!quiz || !allAnswered) return;
    if (!window.confirm('Submit your answers? You can only submit once.')) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await api(`/student/quizzes/${quizId}/attempts`, {
        method: 'POST',
        body: { answers: quiz.questions.map((q) => ({ questionId: q.id, optionId: answers[q.id] })) },
      });
      router.replace(`/student/quizzes/${quizId}/result`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        router.replace(`/student/quizzes/${quizId}/result`);
        return;
      }
      setSubmitError((e as Error).message);
      setSubmitting(false);
    }
  }

  return (
    <>
      <PageHeader title={quiz.title} subtitle={quiz.description || undefined} />
      <div className="sticky top-0 z-10 -mx-4 mb-4 bg-slate-50/90 px-4 py-2 backdrop-blur">
        <div className="flex items-center justify-between text-sm text-slate-600">
          <span>{answered} of {quiz.questions.length} answered</span>
        </div>
        <div className="mt-2 h-2 rounded-full bg-slate-200">
          <div className="h-2 rounded-full bg-brand-500 transition-all" style={{ width: `${(answered / quiz.questions.length) * 100}%` }} />
        </div>
      </div>
      <div className="space-y-4">
        {quiz.questions.map((q, i) => (
          <Card key={q.id}>
            <fieldset>
              <legend className="mb-3 font-medium">{i + 1}. {q.text}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {q.options.map((o) => (
                  <label
                    key={o.id}
                    className={cx(
                      'flex cursor-pointer items-center gap-3 rounded-lg border p-3 text-sm transition',
                      answers[q.id] === o.id ? 'border-brand-500 bg-brand-50' : 'border-slate-200 hover:bg-slate-50',
                    )}
                  >
                    <input
                      type="radio"
                      name={q.id}
                      value={o.id}
                      checked={answers[q.id] === o.id}
                      onChange={() => setAnswers((prev) => ({ ...prev, [q.id]: o.id }))}
                    />
                    {o.text}
                  </label>
                ))}
              </div>
            </fieldset>
          </Card>
        ))}
      </div>
      {submitError && <div className="mt-4"><ErrorBox message={submitError} /></div>}
      <div className="mt-6 flex items-center justify-end gap-3">
        {!allAnswered && <span className="text-sm text-slate-500">Answer every question to submit.</span>}
        <Button onClick={submit} disabled={!allAnswered || submitting}>
          {submitting ? 'Submitting…' : 'Submit quiz'}
        </Button>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <RequireRole role="student">
      <AttemptQuiz />
    </RequireRole>
  );
}
