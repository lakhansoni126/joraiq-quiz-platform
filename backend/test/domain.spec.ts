import { rankByAccuracy } from '../src/domain/ranking';
import { InvalidAnswersError, scoreSubmission, toAccuracy } from '../src/domain/scoring';
import { QuestionRecord } from '../src/domain/types';

const question = (id: string, correct: number): QuestionRecord => ({
  id,
  position: 0,
  text: id,
  options: [0, 1, 2, 3].map((i) => ({ id: `${id}-o${i}`, position: i, text: `${i}`, isCorrect: i === correct })),
});

describe('scoreSubmission', () => {
  const questions = [question('q1', 0), question('q2', 1), question('q3', 2)];

  it('counts correct answers and accuracy', () => {
    const result = scoreSubmission(questions, [
      { questionId: 'q1', optionId: 'q1-o0' },
      { questionId: 'q2', optionId: 'q2-o3' },
      { questionId: 'q3', optionId: 'q3-o2' },
    ]);
    expect(result).toMatchObject({ totalQuestions: 3, correctCount: 2, accuracy: 66.67 });
  });

  it('rejects options from another question, duplicates and unknown questions', () => {
    const ok = [
      { questionId: 'q1', optionId: 'q1-o0' },
      { questionId: 'q2', optionId: 'q2-o1' },
    ];
    expect(() => scoreSubmission(questions, [...ok, { questionId: 'q3', optionId: 'q1-o0' }])).toThrow(InvalidAnswersError);
    expect(() => scoreSubmission(questions, [...ok, ok[0], { questionId: 'q3', optionId: 'q3-o2' }])).toThrow(
      InvalidAnswersError,
    );
    expect(() =>
      scoreSubmission(questions, [...ok, { questionId: 'q3', optionId: 'q3-o2' }, { questionId: 'x', optionId: 'y' }]),
    ).toThrow(InvalidAnswersError);
  });

  it('rounds accuracy to two decimals', () => {
    expect(toAccuracy(1, 3)).toBe(33.33);
    expect(toAccuracy(0, 5)).toBe(0);
  });
});

describe('rankByAccuracy', () => {
  const row = (name: string, accuracy: number) => ({
    studentId: name,
    displayName: name,
    correctCount: 0,
    totalQuestions: 4,
    accuracy,
  });

  it('uses competition ranking for ties', () => {
    const ranked = rankByAccuracy([row('d', 50), row('b', 75), row('a', 100), row('c', 75)]);
    expect(ranked.map((r) => [r.displayName, r.rank])).toEqual([
      ['a', 1],
      ['b', 2],
      ['c', 2],
      ['d', 4],
    ]);
  });

  it('handles everyone tied and an empty board', () => {
    expect(rankByAccuracy([row('x', 50), row('y', 50)]).map((r) => r.rank)).toEqual([1, 1]);
    expect(rankByAccuracy([])).toEqual([]);
  });
});
