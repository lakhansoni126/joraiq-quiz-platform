import { randomUUID } from 'crypto';
import { DuplicateSubmissionError, QuizRepository } from '../src/db/quiz.repository';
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
} from '../src/domain/types';

/** In-memory QuizRepository with the same rules as the Postgres schema. */
export class InMemoryQuizRepository extends QuizRepository {
  profiles = new Map<string, Profile>();
  quizzes = new Map<string, QuizRecord>();
  assignments: AssignmentRecord[] = [];
  attempts: AttemptRecord[] = [];
  answers = new Map<string, AttemptAnswerRecord[]>();

  addProfile(profile: Profile) {
    this.profiles.set(profile.id, profile);
    return profile;
  }

  async getProfile(userId: string) {
    return this.profiles.get(userId) ?? null;
  }

  async listStudents() {
    return [...this.profiles.values()].filter((p) => p.role === 'student');
  }

  async findStudents(ids: string[]) {
    return ids.map((id) => this.profiles.get(id)).filter((p): p is Profile => p?.role === 'student');
  }

  async createQuiz(teacherId: string, input: NewQuizInput): Promise<QuizRecord> {
    const quiz: QuizRecord = {
      id: randomUUID(),
      teacherId,
      title: input.title,
      description: input.description,
      createdAt: new Date().toISOString(),
      questions: input.questions.map((q, position) => ({
        id: randomUUID(),
        position,
        text: q.text,
        options: q.options.map((text, i) => ({
          id: randomUUID(),
          position: i,
          text,
          isCorrect: i === q.correctOptionIndex,
        })),
      })),
    };
    this.quizzes.set(quiz.id, quiz);
    return quiz;
  }

  async getQuiz(quizId: string) {
    return this.quizzes.get(quizId) ?? null;
  }

  async listTeacherQuizzes(teacherId: string): Promise<TeacherQuizSummary[]> {
    return [...this.quizzes.values()]
      .filter((q) => q.teacherId === teacherId)
      .map((q) => {
        const assigned = this.assignments.filter((a) => a.quizId === q.id);
        return {
          id: q.id,
          title: q.title,
          description: q.description,
          createdAt: q.createdAt,
          questionCount: q.questions.length,
          assignedCount: assigned.length,
          completedCount: assigned.filter((a) => this.attempts.some((t) => t.assignmentId === a.id)).length,
        };
      });
  }

  async assignQuiz(quizId: string, studentIds: string[]) {
    let created = 0;
    for (const studentId of studentIds) {
      if (this.assignments.some((a) => a.quizId === quizId && a.studentId === studentId)) continue;
      this.assignments.push({ id: randomUUID(), quizId, studentId, assignedAt: new Date().toISOString() });
      created++;
    }
    return created;
  }

  async unassignQuiz(quizId: string, studentIds: string[]) {
    const before = this.assignments.length;
    this.assignments = this.assignments.filter(
      (a) =>
        a.quizId !== quizId ||
        !studentIds.includes(a.studentId) ||
        this.attempts.some((t) => t.assignmentId === a.id),
    );
    return before - this.assignments.length;
  }

  async getAssignment(quizId: string, studentId: string) {
    return this.assignments.find((a) => a.quizId === quizId && a.studentId === studentId) ?? null;
  }

  async listStudentAssignments(studentId: string): Promise<StudentAssignmentSummary[]> {
    return this.assignments
      .filter((a) => a.studentId === studentId)
      .map((a) => {
        const quiz = this.quizzes.get(a.quizId)!;
        const attempt = this.attempts.find((t) => t.assignmentId === a.id) ?? null;
        return {
          assignmentId: a.id,
          quizId: a.quizId,
          title: quiz.title,
          description: quiz.description,
          questionCount: quiz.questions.length,
          assignedAt: a.assignedAt,
          status: attempt ? 'completed' : 'pending',
          attempt,
        };
      });
  }

  async listQuizAssignments(quizId: string): Promise<AssignmentWithAttempt[]> {
    return this.assignments
      .filter((a) => a.quizId === quizId)
      .map((a) => ({
        assignmentId: a.id,
        studentId: a.studentId,
        displayName: this.profiles.get(a.studentId)!.displayName,
        assignedAt: a.assignedAt,
        attempt: this.attempts.find((t) => t.assignmentId === a.id) ?? null,
      }));
  }

  async getAttempt(assignmentId: string) {
    return this.attempts.find((t) => t.assignmentId === assignmentId) ?? null;
  }

  async getAttemptAnswers(attemptId: string) {
    return this.answers.get(attemptId) ?? [];
  }

  async createAttempt(assignmentId: string, score: ScoreResult) {
    // mirrors the unique constraint on attempts.assignment_id
    if (this.attempts.some((t) => t.assignmentId === assignmentId)) throw new DuplicateSubmissionError();
    const attempt: AttemptRecord = {
      id: randomUUID(),
      assignmentId,
      totalQuestions: score.totalQuestions,
      correctCount: score.correctCount,
      accuracy: score.accuracy,
      submittedAt: new Date().toISOString(),
    };
    this.attempts.push(attempt);
    this.answers.set(attempt.id, score.answers);
    return attempt;
  }
}
