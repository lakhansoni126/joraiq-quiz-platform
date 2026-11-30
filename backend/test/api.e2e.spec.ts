import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'crypto';
import request from 'supertest';
import { AppModule, configureApp } from '../src/app.module';
import { TokenVerifier } from '../src/auth/token-verifier';
import { QuizRepository } from '../src/db/quiz.repository';
import { Profile } from '../src/domain/types';
import { InMemoryQuizRepository } from './in-memory.repository';

/**
 * Runs the real NestJS app (controllers, validation, guards, service, error
 * filter) over HTTP. Only the two external dependencies are replaced:
 * Postgres by an in-memory repository and Supabase token checks by a map of
 * fake tokens.
 */
class FakeTokenVerifier extends TokenVerifier {
  tokens = new Map<string, string>();
  async verify(token: string) {
    return this.tokens.get(token) ?? null;
  }
}

describe('Quiz API (e2e)', () => {
  let app: INestApplication;
  let repo: InMemoryQuizRepository;
  let verifier: FakeTokenVerifier;

  let teacher: Profile;
  let otherTeacher: Profile;
  let alice: Profile;
  let bob: Profile;
  let carol: Profile;
  let dave: Profile;

  const auth = (user: Profile) => ({ Authorization: `Bearer token-${user.id}` });

  const quizBody = {
    title: 'Fractions basics',
    description: 'Warm-up quiz',
    questions: [
      { text: '1/2 + 1/2 = ?', options: ['1', '2', '1/4', '0'], correctOptionIndex: 0 },
      { text: '1/4 of 8 = ?', options: ['4', '2', '1', '8'], correctOptionIndex: 1 },
      { text: '3/3 = ?', options: ['0', '3', '1', '1/3'], correctOptionIndex: 2 },
      { text: '2/4 = ?', options: ['1/4', '1/3', '2', '1/2'], correctOptionIndex: 3 },
    ],
  };

  function makeUser(displayName: string, role: Profile['role']) {
    const user = repo.addProfile({ id: randomUUID(), displayName, role });
    verifier.tokens.set(`token-${user.id}`, user.id);
    return user;
  }

  async function createQuiz(owner = teacher) {
    const res = await request(app.getHttpServer()).post('/teacher/quizzes').set(auth(owner)).send(quizBody).expect(201);
    return res.body as { id: string; questions: { id: string; options: { id: string; isCorrect: boolean }[] }[] };
  }

  async function assign(quizId: string, students: Profile[]) {
    await request(app.getHttpServer())
      .post(`/teacher/quizzes/${quizId}/assignments`)
      .set(auth(teacher))
      .send({ studentIds: students.map((s) => s.id) })
      .expect(200);
  }

  /** Builds answers with exactly `correct` right answers. */
  function answers(quiz: Awaited<ReturnType<typeof createQuiz>>, correct: number) {
    return quiz.questions.map((q, i) => ({
      questionId: q.id,
      optionId: (i < correct ? q.options.find((o) => o.isCorrect) : q.options.find((o) => !o.isCorrect))!.id,
    }));
  }

  beforeEach(async () => {
    repo = new InMemoryQuizRepository();
    verifier = new FakeTokenVerifier();
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(QuizRepository)
      .useValue(repo)
      .overrideProvider(TokenVerifier)
      .useValue(verifier)
      .compile();
    app = configureApp(moduleRef.createNestApplication());
    await app.init();

    teacher = makeUser('Ms. Sharma', 'teacher');
    otherTeacher = makeUser('Mr. Verma', 'teacher');
    alice = makeUser('Alice', 'student');
    bob = makeUser('Bob', 'student');
    carol = makeUser('Carol', 'student');
    dave = makeUser('Dave', 'student');
  });

  afterEach(async () => {
    await app.close();
  });

  // 1 -----------------------------------------------------------------------
  it('scores a valid submission on the server', async () => {
    const quiz = await createQuiz();
    await assign(quiz.id, [alice]);

    // the attempt screen must not leak the answer key
    const view = await request(app.getHttpServer()).get(`/student/quizzes/${quiz.id}`).set(auth(alice)).expect(200);
    expect(JSON.stringify(view.body)).not.toContain('isCorrect');
    expect(view.body.status).toBe('pending');

    const res = await request(app.getHttpServer())
      .post(`/student/quizzes/${quiz.id}/attempts`)
      .set(auth(alice))
      .send({ answers: answers(quiz, 3) })
      .expect(201);

    expect(res.body).toMatchObject({
      totalQuestions: 4,
      correctCount: 3,
      incorrectCount: 1,
      accuracy: 75,
      status: 'completed',
    });

    const list = await request(app.getHttpServer()).get('/student/quizzes').set(auth(alice)).expect(200);
    expect(list.body[0]).toMatchObject({ quizId: quiz.id, status: 'completed' });

    const analytics = await request(app.getHttpServer())
      .get(`/teacher/quizzes/${quiz.id}/analytics`)
      .set(auth(teacher))
      .expect(200);
    expect(analytics.body).toMatchObject({ assignedCount: 1, completedCount: 1, averageAccuracy: 75 });
  });

  it('rejects an incomplete submission', async () => {
    const quiz = await createQuiz();
    await assign(quiz.id, [alice]);
    const res = await request(app.getHttpServer())
      .post(`/student/quizzes/${quiz.id}/attempts`)
      .set(auth(alice))
      .send({ answers: answers(quiz, 4).slice(0, 2) })
      .expect(400);
    expect(res.body).toMatchObject({ statusCode: 400, message: 'All questions must be answered' });
  });

  // 2 -----------------------------------------------------------------------
  it('rejects a second submission for the same assignment', async () => {
    const quiz = await createQuiz();
    await assign(quiz.id, [alice]);
    const submit = () =>
      request(app.getHttpServer())
        .post(`/student/quizzes/${quiz.id}/attempts`)
        .set(auth(alice))
        .send({ answers: answers(quiz, 4) });

    await submit().expect(201);
    const second = await submit().expect(409);
    expect(second.body).toMatchObject({ statusCode: 409, error: 'Conflict' });
    expect(repo.attempts).toHaveLength(1);
    expect(repo.attempts[0].correctCount).toBe(4);
  });

  // 3 -----------------------------------------------------------------------
  it('rejects a student attempting a quiz that is not assigned to them', async () => {
    const quiz = await createQuiz();
    await assign(quiz.id, [alice]);

    await request(app.getHttpServer()).get(`/student/quizzes/${quiz.id}`).set(auth(bob)).expect(403);
    const res = await request(app.getHttpServer())
      .post(`/student/quizzes/${quiz.id}/attempts`)
      .set(auth(bob))
      .send({ answers: answers(quiz, 4) })
      .expect(403);
    expect(res.body.message).toBe('This quiz is not assigned to you');
    await request(app.getHttpServer()).get(`/quizzes/${quiz.id}/leaderboard`).set(auth(bob)).expect(403);
    expect(repo.attempts).toHaveLength(0);
  });

  // 4 -----------------------------------------------------------------------
  it('rejects a student calling teacher-only endpoints', async () => {
    const quiz = await createQuiz();

    await request(app.getHttpServer()).post('/teacher/quizzes').set(auth(alice)).send(quizBody).expect(403);
    await request(app.getHttpServer())
      .post(`/teacher/quizzes/${quiz.id}/assignments`)
      .set(auth(alice))
      .send({ studentIds: [alice.id] })
      .expect(403);
    await request(app.getHttpServer()).get(`/teacher/quizzes/${quiz.id}/analytics`).set(auth(alice)).expect(403);
    await request(app.getHttpServer()).get('/teacher/students').set(auth(alice)).expect(403);
    expect(repo.quizzes.size).toBe(1);
    expect(repo.assignments).toHaveLength(0);
  });

  it('rejects requests without a valid token and teachers who do not own the quiz', async () => {
    const quiz = await createQuiz();
    await request(app.getHttpServer()).get('/me').expect(401);
    await request(app.getHttpServer()).get('/me').set({ Authorization: 'Bearer nope' }).expect(401);
    await request(app.getHttpServer()).get(`/teacher/quizzes/${quiz.id}/analytics`).set(auth(otherTeacher)).expect(403);
    await request(app.getHttpServer()).get(`/quizzes/${quiz.id}/leaderboard`).set(auth(otherTeacher)).expect(403);
  });

  // 5 -----------------------------------------------------------------------
  it('gives students with equal accuracy the same rank', async () => {
    const quiz = await createQuiz();
    await assign(quiz.id, [alice, bob, carol, dave]);

    const submit = (student: Profile, correct: number) =>
      request(app.getHttpServer())
        .post(`/student/quizzes/${quiz.id}/attempts`)
        .set(auth(student))
        .send({ answers: answers(quiz, correct) })
        .expect(201);

    await submit(alice, 3); // 75%
    await submit(bob, 4); // 100%
    await submit(carol, 3); // 75%
    // dave has not submitted, so he must not appear

    const res = await request(app.getHttpServer()).get(`/quizzes/${quiz.id}/leaderboard`).set(auth(carol)).expect(200);
    expect(res.body.entries).toEqual([
      { rank: 1, displayName: 'Bob', correctCount: 4, totalQuestions: 4, accuracy: 100, isCurrentUser: false },
      { rank: 2, displayName: 'Alice', correctCount: 3, totalQuestions: 4, accuracy: 75, isCurrentUser: false },
      { rank: 2, displayName: 'Carol', correctCount: 3, totalQuestions: 4, accuracy: 75, isCurrentUser: true },
    ]);
    expect(res.body.currentUserRank).toBe(2);

    // the quiz owner can see it too
    await request(app.getHttpServer()).get(`/quizzes/${quiz.id}/leaderboard`).set(auth(teacher)).expect(200);
  });

  it('un-assigns pending students but keeps submitted results', async () => {
    const quiz = await createQuiz();
    await assign(quiz.id, [alice, bob]);
    await request(app.getHttpServer())
      .post(`/student/quizzes/${quiz.id}/attempts`)
      .set(auth(alice))
      .send({ answers: answers(quiz, 2) })
      .expect(201);

    const res = await request(app.getHttpServer())
      .post(`/teacher/quizzes/${quiz.id}/assignments/remove`)
      .set(auth(teacher))
      .send({ studentIds: [alice.id, bob.id] })
      .expect(200);
    expect(res.body).toEqual({ removed: 1, kept: 1 });
    expect(repo.assignments.map((a) => a.studentId)).toEqual([alice.id]);

    await request(app.getHttpServer()).get(`/student/quizzes/${quiz.id}`).set(auth(bob)).expect(403);
    await request(app.getHttpServer())
      .post(`/teacher/quizzes/${quiz.id}/assignments/remove`)
      .set(auth(otherTeacher))
      .send({ studentIds: [alice.id] })
      .expect(403);
  });

  it('validates quiz creation input', async () => {
    const res = await request(app.getHttpServer())
      .post('/teacher/quizzes')
      .set(auth(teacher))
      .send({ title: '', questions: [{ text: 'Q', options: ['a', 'b'], correctOptionIndex: 5 }] })
      .expect(400);
    expect(res.body.statusCode).toBe(400);
    expect(Array.isArray(res.body.message)).toBe(true);
  });
});
