import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DuplicateSubmissionError, QuizRepository } from '../db/quiz.repository';
import { rankByAccuracy } from '../domain/ranking';
import { InvalidAnswersError, scoreSubmission } from '../domain/scoring';
import { AttemptAnswerRecord, AttemptRecord, Profile, QuizRecord } from '../domain/types';
import { AssignQuizDto, CreateQuizDto, SubmitAttemptDto } from './dto';

@Injectable()
export class QuizzesService {
  constructor(private readonly repo: QuizRepository) {}

  // ---------------------------------------------------------------- teacher

  async createQuiz(teacher: Profile, dto: CreateQuizDto) {
    const quiz = await this.repo.createQuiz(teacher.id, {
      title: dto.title.trim(),
      description: (dto.description ?? '').trim(),
      questions: dto.questions.map((q) => ({
        text: q.text.trim(),
        options: q.options.map((o) => o.trim()),
        correctOptionIndex: q.correctOptionIndex,
      })),
    });
    return this.teacherView(quiz);
  }

  listTeacherQuizzes(teacher: Profile) {
    return this.repo.listTeacherQuizzes(teacher.id);
  }

  async getTeacherQuiz(teacher: Profile, quizId: string) {
    return this.teacherView(await this.ownedQuiz(teacher, quizId));
  }

  listStudents() {
    return this.repo.listStudents();
  }

  async assign(teacher: Profile, quizId: string, dto: AssignQuizDto) {
    await this.ownedQuiz(teacher, quizId);
    const students = await this.repo.findStudents(dto.studentIds);
    if (students.length !== dto.studentIds.length) {
      const found = new Set(students.map((s) => s.id));
      const missing = dto.studentIds.filter((id) => !found.has(id));
      throw new BadRequestException(`Not students: ${missing.join(', ')}`);
    }
    const created = await this.repo.assignQuiz(quizId, dto.studentIds);
    return { assigned: created, alreadyAssigned: dto.studentIds.length - created };
  }

  async unassign(teacher: Profile, quizId: string, dto: AssignQuizDto) {
    await this.ownedQuiz(teacher, quizId);
    const removed = await this.repo.unassignQuiz(quizId, dto.studentIds);
    // students who already submitted keep their assignment and result
    return { removed, kept: dto.studentIds.length - removed };
  }

  async analytics(teacher: Profile, quizId: string) {
    const quiz = await this.ownedQuiz(teacher, quizId);
    const rows = await this.repo.listQuizAssignments(quizId);
    const completed = rows.filter((r) => r.attempt);
    const averageAccuracy = completed.length
      ? Math.round((completed.reduce((sum, r) => sum + r.attempt!.accuracy, 0) / completed.length) * 100) / 100
      : null;
    return {
      quiz: { id: quiz.id, title: quiz.title, questionCount: quiz.questions.length },
      assignedCount: rows.length,
      completedCount: completed.length,
      averageAccuracy,
      students: rows.map((r) => ({
        studentId: r.studentId,
        displayName: r.displayName,
        assignedAt: r.assignedAt,
        status: r.attempt ? 'completed' : 'pending',
        correctCount: r.attempt?.correctCount ?? null,
        totalQuestions: r.attempt?.totalQuestions ?? quiz.questions.length,
        accuracy: r.attempt?.accuracy ?? null,
        submittedAt: r.attempt?.submittedAt ?? null,
      })),
    };
  }

  // ---------------------------------------------------------------- student

  listStudentAssignments(student: Profile) {
    return this.repo.listStudentAssignments(student.id);
  }

  /** Questions for the attempt screen. Never includes which option is correct. */
  async getQuizForStudent(student: Profile, quizId: string) {
    const { quiz, assignment } = await this.assignedQuiz(student, quizId);
    const attempt = await this.repo.getAttempt(assignment.id);
    return {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      status: attempt ? 'completed' : 'pending',
      questions: quiz.questions.map((q) => ({
        id: q.id,
        text: q.text,
        options: q.options.map((o) => ({ id: o.id, text: o.text })),
      })),
    };
  }

  async submit(student: Profile, quizId: string, dto: SubmitAttemptDto) {
    const { quiz, assignment } = await this.assignedQuiz(student, quizId);
    if (await this.repo.getAttempt(assignment.id)) {
      throw new ConflictException('This quiz has already been submitted');
    }

    let score;
    try {
      score = scoreSubmission(quiz.questions, dto.answers);
    } catch (error) {
      if (error instanceof InvalidAnswersError) throw new BadRequestException(error.message);
      throw error;
    }

    let attempt: AttemptRecord;
    try {
      attempt = await this.repo.createAttempt(assignment.id, score);
    } catch (error) {
      // a second request that raced past the check above
      if (error instanceof DuplicateSubmissionError) throw new ConflictException(error.message);
      throw error;
    }
    // everything the result needs is already in memory: no need to read it back
    return this.buildResult(quiz, attempt, score.answers);
  }

  /** Result after submission, including the correct answers. */
  async result(student: Profile, quizId: string) {
    const { quiz, assignment } = await this.assignedQuiz(student, quizId);
    const attempt = await this.repo.getAttempt(assignment.id);
    if (!attempt) throw new NotFoundException('You have not submitted this quiz yet');
    return this.buildResult(quiz, attempt, await this.repo.getAttemptAnswers(attempt.id));
  }

  private buildResult(quiz: QuizRecord, attempt: AttemptRecord, answerList: AttemptAnswerRecord[]) {
    const answers = new Map(answerList.map((a) => [a.questionId, a]));
    return {
      quizId: quiz.id,
      title: quiz.title,
      status: 'completed',
      totalQuestions: attempt.totalQuestions,
      correctCount: attempt.correctCount,
      incorrectCount: attempt.totalQuestions - attempt.correctCount,
      accuracy: attempt.accuracy,
      submittedAt: attempt.submittedAt,
      questions: quiz.questions.map((q) => ({
        id: q.id,
        text: q.text,
        selectedOptionId: answers.get(q.id)?.optionId ?? null,
        correctOptionId: q.options.find((o) => o.isCorrect)?.id ?? null,
        isCorrect: answers.get(q.id)?.isCorrect ?? false,
        options: q.options.map((o) => ({ id: o.id, text: o.text })),
      })),
    };
  }

  // ------------------------------------------------------------ leaderboard

  async leaderboard(user: Profile, quizId: string) {
    const quiz = await this.repo.getQuiz(quizId);
    if (!quiz) throw new NotFoundException('Quiz not found');

    if (user.role === 'teacher') {
      if (quiz.teacherId !== user.id) throw new ForbiddenException('You can only view leaderboards of your own quizzes');
    } else if (!(await this.repo.getAssignment(quizId, user.id))) {
      throw new ForbiddenException('This quiz is not assigned to you');
    }

    const completed = (await this.repo.listQuizAssignments(quizId)).filter((r) => r.attempt);
    const ranked = rankByAccuracy(
      completed.map((r) => ({
        studentId: r.studentId,
        displayName: r.displayName,
        correctCount: r.attempt!.correctCount,
        totalQuestions: r.attempt!.totalQuestions,
        accuracy: r.attempt!.accuracy,
      })),
    );
    const entries = ranked.map((e) => ({
      rank: e.rank,
      displayName: e.displayName,
      correctCount: e.correctCount,
      totalQuestions: e.totalQuestions,
      accuracy: e.accuracy,
      isCurrentUser: e.studentId === user.id,
    }));
    return {
      quiz: { id: quiz.id, title: quiz.title },
      currentUserRank: entries.find((e) => e.isCurrentUser)?.rank ?? null,
      entries,
    };
  }

  // ---------------------------------------------------------------- helpers

  private async ownedQuiz(teacher: Profile, quizId: string): Promise<QuizRecord> {
    const quiz = await this.repo.getQuiz(quizId);
    if (!quiz) throw new NotFoundException('Quiz not found');
    if (quiz.teacherId !== teacher.id) throw new ForbiddenException('You do not own this quiz');
    return quiz;
  }

  private async assignedQuiz(student: Profile, quizId: string) {
    const quiz = await this.repo.getQuiz(quizId);
    if (!quiz) throw new NotFoundException('Quiz not found');
    const assignment = await this.repo.getAssignment(quizId, student.id);
    if (!assignment) throw new ForbiddenException('This quiz is not assigned to you');
    return { quiz, assignment };
  }

  private teacherView(quiz: QuizRecord) {
    return {
      id: quiz.id,
      title: quiz.title,
      description: quiz.description,
      createdAt: quiz.createdAt,
      questions: quiz.questions.map((q) => ({
        id: q.id,
        text: q.text,
        options: q.options.map((o) => ({ id: o.id, text: o.text, isCorrect: o.isCorrect })),
      })),
    };
  }
}
