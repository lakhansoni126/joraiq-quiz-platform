'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Button, Card, cx, ErrorBox, PageHeader } from '@/components/ui';
import { api, TeacherQuiz } from '@/lib/api';
import { RequireRole } from '@/lib/auth';

interface DraftQuestion {
  key: number;
  text: string;
  options: string[];
  correctOptionIndex: number | null;
}

let nextKey = 1;
const emptyQuestion = (): DraftQuestion => ({ key: nextKey++, text: '', options: ['', '', '', ''], correctOptionIndex: null });

function validate(title: string, questions: DraftQuestion[]): string | null {
  if (!title.trim()) return 'Give the quiz a title.';
  if (questions.length === 0) return 'Add at least one question.';
  for (const [i, q] of questions.entries()) {
    if (!q.text.trim()) return `Question ${i + 1} needs text.`;
    if (q.options.some((o) => !o.trim())) return `Question ${i + 1} needs all four options.`;
    if (q.correctOptionIndex === null) return `Mark the correct answer for question ${i + 1}.`;
  }
  return null;
}

function NewQuiz() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>([emptyQuestion()]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const update = (key: number, patch: Partial<DraftQuestion>) =>
    setQuestions((qs) => qs.map((q) => (q.key === key ? { ...q, ...patch } : q)));

  async function save() {
    const problem = validate(title, questions);
    if (problem) {
      setError(problem);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const quiz = await api<TeacherQuiz>('/teacher/quizzes', {
        method: 'POST',
        body: {
          title,
          description,
          questions: questions.map((q) => ({ text: q.text, options: q.options, correctOptionIndex: q.correctOptionIndex })),
        },
      });
      router.push(`/teacher/quizzes/${quiz.id}/assign`);
    } catch (e) {
      setError((e as Error).message);
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="New quiz" subtitle="Multiple choice, four options per question, one correct answer." />
      <div className="space-y-4">
        <Card className="space-y-4">
          <div>
            <label className="label" htmlFor="title">Title</label>
            <input id="title" className="input" maxLength={200} value={title} onChange={(e) => setTitle(e.target.value)} />
          </div>
          <div>
            <label className="label" htmlFor="description">Description</label>
            <textarea id="description" className="input" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </Card>

        {questions.map((q, qi) => (
          <Card key={q.key} className="space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="font-semibold">Question {qi + 1}</h2>
              {questions.length > 1 && (
                <Button variant="ghost" onClick={() => setQuestions((qs) => qs.filter((x) => x.key !== q.key))}>
                  Remove
                </Button>
              )}
            </div>
            <textarea
              className="input"
              rows={2}
              placeholder="Question text"
              aria-label={`Question ${qi + 1} text`}
              value={q.text}
              onChange={(e) => update(q.key, { text: e.target.value })}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              {q.options.map((option, oi) => (
                <label
                  key={oi}
                  className={cx(
                    'flex items-center gap-2 rounded-lg border p-2',
                    q.correctOptionIndex === oi ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200',
                  )}
                >
                  <input
                    type="radio"
                    name={`correct-${q.key}`}
                    checked={q.correctOptionIndex === oi}
                    onChange={() => update(q.key, { correctOptionIndex: oi })}
                    aria-label={`Mark option ${oi + 1} as correct`}
                  />
                  <input
                    className="input border-0 p-1 focus:ring-0"
                    placeholder={`Option ${oi + 1}`}
                    value={option}
                    onChange={(e) => update(q.key, { options: q.options.map((o, i) => (i === oi ? e.target.value : o)) })}
                  />
                </label>
              ))}
            </div>
            <p className="text-xs text-slate-500">Select the radio button next to the correct answer.</p>
          </Card>
        ))}

        <Button variant="secondary" onClick={() => setQuestions((qs) => [...qs, emptyQuestion()])}>
          + Add question
        </Button>

        {error && <ErrorBox message={error} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => router.push('/teacher')}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save quiz'}
          </Button>
        </div>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <RequireRole role="teacher">
      <NewQuiz />
    </RequireRole>
  );
}
