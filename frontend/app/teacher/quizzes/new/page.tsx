'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { Button, Card, ConfirmDialog, cx, ErrorBox, PageHeader } from '@/components/ui';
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

interface QuestionErrors {
  text?: string;
  options: boolean[];
  optionsMessage?: string;
  correct?: string;
}

interface FormErrors {
  title?: string;
  questions: Record<number, QuestionErrors>;
  count: number;
}

/** Every problem at once, keyed by field, so each one can be shown next to its input. */
function validate(title: string, questions: DraftQuestion[]): FormErrors {
  const errors: FormErrors = { questions: {}, count: 0 };
  if (!title.trim()) {
    errors.title = 'Give the quiz a title.';
    errors.count++;
  }
  for (const q of questions) {
    const e: QuestionErrors = { options: q.options.map((o) => !o.trim()) };
    if (!q.text.trim()) e.text = 'Write the question.';
    if (e.options.some(Boolean)) e.optionsMessage = 'Fill in all four options.';
    else {
      const norm = q.options.map((o) => o.trim().toLowerCase());
      if (new Set(norm).size < norm.length) {
        e.optionsMessage = 'Options must be different from each other.';
        e.options = norm.map((o, i) => norm.indexOf(o) !== i);
      }
    }
    if (q.correctOptionIndex === null) e.correct = 'Mark the correct answer.';
    const n = [e.text, e.optionsMessage, e.correct].filter(Boolean).length;
    if (n) {
      errors.questions[q.key] = e;
      errors.count += n;
    }
  }
  return errors;
}

const isBlank = (q: DraftQuestion) => !q.text.trim() && q.options.every((o) => !o.trim()) && q.correctOptionIndex === null;

function NewQuiz() {
  const router = useRouter();
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [questions, setQuestions] = useState<DraftQuestion[]>([emptyQuestion()]);
  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [removed, setRemoved] = useState<{ question: DraftQuestion; index: number } | null>(null);
  const [leaving, setLeaving] = useState(false);
  const saved = useRef(false);

  const errors = validate(title, questions);
  const dirty = Boolean(title.trim() || description.trim() || questions.some((q) => !isBlank(q)));

  // warn before closing or reloading the tab with unsaved work
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirty && !saved.current) e.preventDefault();
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // the undo bar disappears after a few seconds
  useEffect(() => {
    if (!removed) return;
    const t = setTimeout(() => setRemoved(null), 8000);
    return () => clearTimeout(t);
  }, [removed]);

  const update = (key: number, patch: Partial<DraftQuestion>) =>
    setQuestions((qs) => qs.map((q) => (q.key === key ? { ...q, ...patch } : q)));

  function remove(index: number) {
    const question = questions[index];
    setQuestions((qs) => qs.filter((x) => x.key !== question.key));
    // nothing worth undoing in an empty question
    setRemoved(isBlank(question) ? null : { question, index });
  }

  function undoRemove() {
    if (!removed) return;
    const { question, index } = removed;
    setQuestions((qs) => [...qs.slice(0, index), question, ...qs.slice(index)]);
    setRemoved(null);
  }

  function addQuestion() {
    const q = emptyQuestion();
    setQuestions((qs) => [...qs, q]);
    // focus the new question once it renders
    setTimeout(() => document.getElementById(`q-${q.key}-text`)?.focus(), 0);
  }

  async function save() {
    if (errors.count > 0) {
      setShowErrors(true);
      // jump to the first field with a problem
      setTimeout(() => {
        const first = document.querySelector<HTMLElement>('[aria-invalid="true"]');
        first?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        first?.focus({ preventScroll: true });
      }, 0);
      return;
    }
    setSaving(true);
    setSaveError(null);
    try {
      const quiz = await api<TeacherQuiz>('/teacher/quizzes', {
        method: 'POST',
        body: {
          title: title.trim(),
          description: description.trim(),
          questions: questions.map((q) => ({
            text: q.text.trim(),
            options: q.options.map((o) => o.trim()),
            correctOptionIndex: q.correctOptionIndex,
          })),
        },
      });
      saved.current = true;
      router.push(`/teacher/quizzes/${quiz.id}/assign`);
    } catch (e) {
      setSaveError((e as Error).message);
      setSaving(false);
    }
  }

  const titleError = showErrors ? errors.title : undefined;

  return (
    <>
      <PageHeader title="New quiz" subtitle="Multiple choice, four options per question, one correct answer." />
      <div className="space-y-4">
        <Card className="space-y-4">
          <div>
            <label className="label" htmlFor="title">Title</label>
            <input
              id="title"
              className={cx('input', titleError && 'input-error')}
              maxLength={200}
              value={title}
              aria-invalid={Boolean(titleError)}
              aria-describedby={titleError ? 'title-error' : undefined}
              onChange={(e) => setTitle(e.target.value)}
            />
            {titleError && <p id="title-error" className="mt-1 text-xs text-red-600">{titleError}</p>}
          </div>
          <div>
            <label className="label" htmlFor="description">
              Description <span className="font-normal text-slate-400">(optional)</span>
            </label>
            <textarea id="description" className="input" rows={2} maxLength={2000} value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
        </Card>

        {questions.map((q, qi) => {
          const e = showErrors ? errors.questions[q.key] : undefined;
          return (
            <Card key={q.key} className={cx('space-y-3', e && 'border-red-300')}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">Question {qi + 1}</h2>
                {questions.length > 1 && (
                  <Button variant="ghost" onClick={() => remove(qi)} aria-label={`Remove question ${qi + 1}`}>
                    Remove
                  </Button>
                )}
              </div>
              <div>
                <textarea
                  id={`q-${q.key}-text`}
                  className={cx('input', e?.text && 'input-error')}
                  rows={2}
                  placeholder="Question text"
                  aria-label={`Question ${qi + 1} text`}
                  aria-invalid={Boolean(e?.text)}
                  value={q.text}
                  onChange={(ev) => update(q.key, { text: ev.target.value })}
                />
                {e?.text && <p className="mt-1 text-xs text-red-600">{e.text}</p>}
              </div>
              <fieldset>
                <legend className="sr-only">Options for question {qi + 1}</legend>
                <div className="grid gap-2 sm:grid-cols-2">
                  {q.options.map((option, oi) => (
                    <label
                      key={oi}
                      className={cx(
                        'flex items-center gap-2 rounded-lg border p-2',
                        q.correctOptionIndex === oi
                          ? 'border-emerald-400 bg-emerald-50'
                          : e?.options[oi]
                            ? 'border-red-300'
                            : 'border-slate-200',
                      )}
                    >
                      <input
                        type="radio"
                        name={`correct-${q.key}`}
                        checked={q.correctOptionIndex === oi}
                        onChange={() => update(q.key, { correctOptionIndex: oi })}
                        aria-label={`Mark option ${oi + 1} as correct`}
                        aria-invalid={Boolean(e?.correct) && oi === 0}
                      />
                      <input
                        className="input border-0 bg-transparent p-1 focus:ring-0"
                        placeholder={`Option ${oi + 1}`}
                        aria-label={`Question ${qi + 1}, option ${oi + 1}`}
                        aria-invalid={Boolean(e?.options[oi])}
                        value={option}
                        onChange={(ev) => update(q.key, { options: q.options.map((o, i) => (i === oi ? ev.target.value : o)) })}
                      />
                    </label>
                  ))}
                </div>
              </fieldset>
              {e?.optionsMessage && <p className="text-xs text-red-600">{e.optionsMessage}</p>}
              {e?.correct ? (
                <p className="text-xs text-red-600">{e.correct} Select the radio button next to it.</p>
              ) : (
                <p className="text-xs text-slate-500">Select the radio button next to the correct answer.</p>
              )}
            </Card>
          );
        })}

        {removed && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 bg-surface px-4 py-3 text-sm shadow-sm" role="status">
            <span>Question {removed.index + 1} removed.</span>
            <Button variant="secondary" onClick={undoRemove}>Undo</Button>
          </div>
        )}

        <Button variant="secondary" onClick={addQuestion}>
          + Add question
        </Button>

        {showErrors && errors.count > 0 && (
          <ErrorBox message={`Fix ${errors.count} ${errors.count === 1 ? 'problem' : 'problems'} highlighted above before saving.`} />
        )}
        {saveError && <ErrorBox message={saveError} />}
        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => (dirty ? setLeaving(true) : router.push('/teacher'))}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving}>
            {saving ? 'Saving…' : 'Save quiz'}
          </Button>
        </div>
      </div>
      <ConfirmDialog
        open={leaving}
        title="Discard this quiz?"
        confirmLabel="Discard"
        cancelLabel="Keep editing"
        tone="danger"
        onConfirm={() => {
          saved.current = true;
          router.push('/teacher');
        }}
        onCancel={() => setLeaving(false)}
      >
        Your questions haven&apos;t been saved and will be lost.
      </ConfirmDialog>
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
