import {
  AssignmentRecord,
  AssignmentWithAttempt,
  AttemptAnswerRecord,
  AttemptRecord,
  NewQuizInput,
  Profile,
  QuizRecord,
  ScoreResult,
  StudentAssignmentSummary,
  TeacherQuizSummary,
} from '../domain/types';

/** Thrown when an attempt already exists for the assignment. */
export class DuplicateSubmissionError extends Error {
  constructor() {
    super('This quiz has already been submitted');
  }
}

/**
 * Data access used by the services. The production implementation is
 * PgQuizRepository (Supabase Postgres); tests use an in-memory one.
 */
export abstract class QuizRepository {
  abstract getProfile(userId: string): Promise<Profile | null>;
  abstract listStudents(): Promise<Profile[]>;
  abstract findStudents(ids: string[]): Promise<Profile[]>;

  abstract createQuiz(teacherId: string, input: NewQuizInput): Promise<QuizRecord>;
  abstract getQuiz(quizId: string): Promise<QuizRecord | null>;
  abstract listTeacherQuizzes(teacherId: string): Promise<TeacherQuizSummary[]>;

  /** Inserts assignments, ignoring students who already have one. Returns how many were new. */
  abstract assignQuiz(quizId: string, studentIds: string[]): Promise<number>;
  /** Deletes assignments that have no attempt yet. Returns how many were removed. */
  abstract unassignQuiz(quizId: string, studentIds: string[]): Promise<number>;
  abstract getAssignment(quizId: string, studentId: string): Promise<AssignmentRecord | null>;
  abstract listStudentAssignments(studentId: string): Promise<StudentAssignmentSummary[]>;
  abstract listQuizAssignments(quizId: string): Promise<AssignmentWithAttempt[]>;

  abstract getAttempt(assignmentId: string): Promise<AttemptRecord | null>;
  abstract getAttemptAnswers(attemptId: string): Promise<AttemptAnswerRecord[]>;
  /** Must throw DuplicateSubmissionError if the assignment already has an attempt. */
  abstract createAttempt(assignmentId: string, score: ScoreResult): Promise<AttemptRecord>;
}
