import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { Pool, PoolClient } from 'pg';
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
import { TtlCache } from '../common/ttl-cache';
import { DuplicateSubmissionError, QuizRepository } from './quiz.repository';

const UNIQUE_VIOLATION = '23505';

function toAttempt(row: any): AttemptRecord {
  return {
    id: row.attempt_id ?? row.id,
    assignmentId: row.assignment_id,
    totalQuestions: Number(row.total_questions),
    correctCount: Number(row.correct_count),
    accuracy: Number(row.accuracy),
    submittedAt: new Date(row.submitted_at).toISOString(),
  };
}

function toProfile(row: any): Profile {
  return { id: row.id, displayName: row.display_name, role: row.role };
}

@Injectable()
export class PgQuizRepository extends QuizRepository implements OnModuleDestroy {
  /**
   * Quizzes cannot be edited after creation, so a cached copy is never stale.
   * The attempt, submit, result and leaderboard screens all read the quiz,
   * so this saves two queries on most student requests.
   */
  private readonly quizCache = new TtlCache<QuizRecord>(10 * 60_000, 500);
  /**
   * The auth guard loads the profile on every request. Roles and names change
   * rarely, so a short TTL removes that query for active users.
   */
  private readonly profileCache = new TtlCache<Profile>(60_000, 5000);

  constructor(private readonly pool: Pool) {
    super();
  }

  async onModuleDestroy() {
    await this.pool.end();
  }

  private async tx<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      const result = await fn(client);
      await client.query('commit');
      return result;
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async getProfile(userId: string): Promise<Profile | null> {
    const cached = this.profileCache.get(userId);
    if (cached) return cached;
    const { rows } = await this.pool.query('select id, display_name, role from profiles where id = $1', [userId]);
    if (!rows[0]) return null; // not cached: the sign-up trigger may not have run yet
    const profile = toProfile(rows[0]);
    this.profileCache.set(userId, profile);
    return profile;
  }

  async listStudents(): Promise<Profile[]> {
    const { rows } = await this.pool.query(
      `select id, display_name, role from profiles where role = 'student' order by display_name`,
    );
    return rows.map(toProfile);
  }

  async findStudents(ids: string[]): Promise<Profile[]> {
    if (ids.length === 0) return [];
    const { rows } = await this.pool.query(
      `select id, display_name, role from profiles where role = 'student' and id = any($1::uuid[])`,
      [ids],
    );
    return rows.map(toProfile);
  }

  async createQuiz(teacherId: string, input: NewQuizInput): Promise<QuizRecord> {
    const quizId = await this.tx(async (client) => {
      const quiz = await client.query(
        'insert into quizzes (teacher_id, title, description) values ($1, $2, $3) returning id',
        [teacherId, input.title, input.description],
      );
      const id: string = quiz.rows[0].id;
      for (const [position, question] of input.questions.entries()) {
        const q = await client.query(
          'insert into questions (quiz_id, position, text) values ($1, $2, $3) returning id',
          [id, position, question.text],
        );
        const questionId: string = q.rows[0].id;
        // one multi-row insert for the four options
        const values: unknown[] = [];
        const placeholders = question.options.map((text, i) => {
          values.push(questionId, i, text, i === question.correctOptionIndex);
          const b = i * 4;
          return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4})`;
        });
        await client.query(
          `insert into options (question_id, position, text, is_correct) values ${placeholders.join(', ')}`,
          values,
        );
      }
      return id;
    });
    return (await this.getQuiz(quizId))!;
  }

  async getQuiz(quizId: string): Promise<QuizRecord | null> {
    const cached = this.quizCache.get(quizId);
    if (cached) return cached;

    // the two queries are independent, so run them in parallel
    const [quiz, { rows }] = await Promise.all([
      this.pool.query('select id, teacher_id, title, description, created_at from quizzes where id = $1', [quizId]),
      this.pool.query(
      `select q.id as question_id, q.position as question_position, q.text as question_text,
              o.id as option_id, o.position as option_position, o.text as option_text, o.is_correct
         from questions q
         join options o on o.question_id = q.id
        where q.quiz_id = $1
        order by q.position, o.position`,
        [quizId],
      ),
    ]);
    if (!quiz.rows[0]) return null;
    const questions = new Map<string, QuizRecord['questions'][number]>();
    for (const row of rows) {
      if (!questions.has(row.question_id)) {
        questions.set(row.question_id, {
          id: row.question_id,
          position: row.question_position,
          text: row.question_text,
          options: [],
        });
      }
      questions.get(row.question_id)!.options.push({
        id: row.option_id,
        position: row.option_position,
        text: row.option_text,
        isCorrect: row.is_correct,
      });
    }
    const q = quiz.rows[0];
    const record: QuizRecord = {
      id: q.id,
      teacherId: q.teacher_id,
      title: q.title,
      description: q.description,
      createdAt: new Date(q.created_at).toISOString(),
      questions: [...questions.values()],
    };
    this.quizCache.set(quizId, record);
    return record;
  }

  async listTeacherQuizzes(teacherId: string): Promise<TeacherQuizSummary[]> {
    const { rows } = await this.pool.query(
      `select z.id, z.title, z.description, z.created_at,
              (select count(*) from questions q where q.quiz_id = z.id) as question_count,
              (select count(*) from quiz_assignments a where a.quiz_id = z.id) as assigned_count,
              (select count(*) from quiz_assignments a join attempts t on t.assignment_id = a.id
                where a.quiz_id = z.id) as completed_count
         from quizzes z
        where z.teacher_id = $1
        order by z.created_at desc`,
      [teacherId],
    );
    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      description: r.description,
      createdAt: new Date(r.created_at).toISOString(),
      questionCount: Number(r.question_count),
      assignedCount: Number(r.assigned_count),
      completedCount: Number(r.completed_count),
    }));
  }

  async assignQuiz(quizId: string, studentIds: string[]): Promise<number> {
    const { rowCount } = await this.pool.query(
      `insert into quiz_assignments (quiz_id, student_id)
       select $1, unnest($2::uuid[])
       on conflict (quiz_id, student_id) do nothing`,
      [quizId, studentIds],
    );
    return rowCount ?? 0;
  }

  async unassignQuiz(quizId: string, studentIds: string[]): Promise<number> {
    // a submitted attempt is a result, so those assignments are kept
    const { rowCount } = await this.pool.query(
      `delete from quiz_assignments a
       where a.quiz_id = $1 and a.student_id = any($2::uuid[])
         and not exists (select 1 from attempts t where t.assignment_id = a.id)`,
      [quizId, studentIds],
    );
    return rowCount ?? 0;
  }

  async getAssignment(quizId: string, studentId: string): Promise<AssignmentRecord | null> {
    const { rows } = await this.pool.query(
      'select id, quiz_id, student_id, assigned_at from quiz_assignments where quiz_id = $1 and student_id = $2',
      [quizId, studentId],
    );
    const r = rows[0];
    return r
      ? { id: r.id, quizId: r.quiz_id, studentId: r.student_id, assignedAt: new Date(r.assigned_at).toISOString() }
      : null;
  }

  async listStudentAssignments(studentId: string): Promise<StudentAssignmentSummary[]> {
    const { rows } = await this.pool.query(
      `select a.id as assignment_id, a.quiz_id, a.assigned_at, z.title, z.description,
              (select count(*) from questions q where q.quiz_id = z.id) as question_count,
              t.id as attempt_id, t.total_questions, t.correct_count, t.accuracy, t.submitted_at
         from quiz_assignments a
         join quizzes z on z.id = a.quiz_id
         left join attempts t on t.assignment_id = a.id
        where a.student_id = $1
        order by a.assigned_at desc`,
      [studentId],
    );
    return rows.map((r) => ({
      assignmentId: r.assignment_id,
      quizId: r.quiz_id,
      title: r.title,
      description: r.description,
      questionCount: Number(r.question_count),
      assignedAt: new Date(r.assigned_at).toISOString(),
      status: r.attempt_id ? 'completed' : 'pending',
      attempt: r.attempt_id ? toAttempt(r) : null,
    }));
  }

  async listQuizAssignments(quizId: string): Promise<AssignmentWithAttempt[]> {
    const { rows } = await this.pool.query(
      `select a.id as assignment_id, a.student_id, a.assigned_at, p.display_name,
              t.id as attempt_id, t.total_questions, t.correct_count, t.accuracy, t.submitted_at
         from quiz_assignments a
         join profiles p on p.id = a.student_id
         left join attempts t on t.assignment_id = a.id
        where a.quiz_id = $1
        order by p.display_name`,
      [quizId],
    );
    return rows.map((r) => ({
      assignmentId: r.assignment_id,
      studentId: r.student_id,
      displayName: r.display_name,
      assignedAt: new Date(r.assigned_at).toISOString(),
      attempt: r.attempt_id ? toAttempt(r) : null,
    }));
  }

  async getAttempt(assignmentId: string): Promise<AttemptRecord | null> {
    const { rows } = await this.pool.query(
      `select id, assignment_id, total_questions, correct_count, accuracy, submitted_at
         from attempts where assignment_id = $1`,
      [assignmentId],
    );
    return rows[0] ? toAttempt(rows[0]) : null;
  }

  async getAttemptAnswers(attemptId: string): Promise<AttemptAnswerRecord[]> {
    const { rows } = await this.pool.query(
      'select question_id, option_id, is_correct from attempt_answers where attempt_id = $1',
      [attemptId],
    );
    return rows.map((r) => ({ questionId: r.question_id, optionId: r.option_id, isCorrect: r.is_correct }));
  }

  async createAttempt(assignmentId: string, score: ScoreResult): Promise<AttemptRecord> {
    try {
      return await this.tx(async (client) => {
        const { rows } = await client.query(
          `insert into attempts (assignment_id, total_questions, correct_count, accuracy)
           values ($1, $2, $3, $4)
           returning id, assignment_id, total_questions, correct_count, accuracy, submitted_at`,
          [assignmentId, score.totalQuestions, score.correctCount, score.accuracy],
        );
        const attempt = toAttempt(rows[0]);
        const values: unknown[] = [];
        const placeholders = score.answers.map((a, i) => {
          values.push(attempt.id, a.questionId, a.optionId, a.isCorrect);
          const b = i * 4;
          return `($${b + 1}, $${b + 2}, $${b + 3}, $${b + 4})`;
        });
        await client.query(
          `insert into attempt_answers (attempt_id, question_id, option_id, is_correct) values ${placeholders.join(', ')}`,
          values,
        );
        return attempt;
      });
    } catch (error: any) {
      // the unique constraint on attempts.assignment_id makes concurrent double-submits safe
      if (error?.code === UNIQUE_VIOLATION) throw new DuplicateSubmissionError();
      throw error;
    }
  }
}
