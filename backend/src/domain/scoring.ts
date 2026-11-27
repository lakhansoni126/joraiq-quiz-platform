import { QuestionRecord, ScoreResult } from './types';

export class InvalidAnswersError extends Error {}

export interface SubmittedAnswer {
  questionId: string;
  optionId: string;
}

/** Accuracy as a percentage with two decimals, e.g. 2/3 -> 66.67 */
export function toAccuracy(correct: number, total: number): number {
  if (total <= 0) return 0;
  return Math.round((correct / total) * 10000) / 100;
}

/**
 * Scores a submission on the server. Every question must be answered
 * exactly once, with an option that belongs to that question.
 */
export function scoreSubmission(questions: QuestionRecord[], submitted: SubmittedAnswer[]): ScoreResult {
  if (questions.length === 0) throw new InvalidAnswersError('Quiz has no questions');

  const byQuestion = new Map<string, string>();
  for (const answer of submitted) {
    if (byQuestion.has(answer.questionId)) {
      throw new InvalidAnswersError(`Question ${answer.questionId} was answered more than once`);
    }
    byQuestion.set(answer.questionId, answer.optionId);
  }

  const known = new Set(questions.map((q) => q.id));
  for (const questionId of byQuestion.keys()) {
    if (!known.has(questionId)) throw new InvalidAnswersError(`Question ${questionId} is not part of this quiz`);
  }

  const answers = questions.map((question) => {
    const optionId = byQuestion.get(question.id);
    if (!optionId) throw new InvalidAnswersError('All questions must be answered');
    const option = question.options.find((o) => o.id === optionId);
    if (!option) throw new InvalidAnswersError(`Option ${optionId} does not belong to question ${question.id}`);
    return { questionId: question.id, optionId, isCorrect: option.isCorrect };
  });

  const correctCount = answers.filter((a) => a.isCorrect).length;
  return {
    totalQuestions: questions.length,
    correctCount,
    accuracy: toAccuracy(correctCount, questions.length),
    answers,
  };
}
