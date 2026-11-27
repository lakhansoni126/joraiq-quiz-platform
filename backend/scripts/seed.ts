/**
 * Creates demo accounts and one sample quiz assigned to every demo student.
 * Safe to run more than once: existing users are reused and the sample quiz
 * is only created if the teacher has no quiz with the same title.
 *
 *   npm run seed
 */
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { PgQuizRepository } from '../src/db/pg-quiz.repository';
import { Role } from '../src/domain/types';

const PASSWORD = process.env.SEED_PASSWORD ?? 'DemoPass#2026';

const USERS: { email: string; displayName: string; role: Role }[] = [
  { email: 'teacher@demo.joraiq.test', displayName: 'Ms. Priya Sharma', role: 'teacher' },
  { email: 'aarav@demo.joraiq.test', displayName: 'Aarav Mehta', role: 'student' },
  { email: 'diya@demo.joraiq.test', displayName: 'Diya Patel', role: 'student' },
  { email: 'kabir@demo.joraiq.test', displayName: 'Kabir Singh', role: 'student' },
];

const SAMPLE_QUIZ = {
  title: 'JavaScript Fundamentals',
  description: 'A short check on core JavaScript concepts.',
  questions: [
    { text: 'Which keyword declares a block-scoped variable that cannot be reassigned?', options: ['var', 'let', 'const', 'static'], correctOptionIndex: 2 },
    { text: 'What does `typeof null` return?', options: ['"null"', '"object"', '"undefined"', '"number"'], correctOptionIndex: 1 },
    { text: 'Which method adds an element to the end of an array?', options: ['push()', 'shift()', 'unshift()', 'pop()'], correctOptionIndex: 0 },
    { text: 'What is the result of `0.1 + 0.2 === 0.3`?', options: ['true', 'TypeError', 'undefined', 'false'], correctOptionIndex: 3 },
    { text: 'Which of these is NOT a JavaScript primitive type?', options: ['string', 'symbol', 'array', 'bigint'], correctOptionIndex: 2 },
  ],
};

function env(name: string) {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

async function main() {
  const supabase = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const pool = new Pool({
    connectionString: env('DATABASE_URL'),
    ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
  });
  const repo = new PgQuizRepository(pool);

  const { data: existing, error: listError } = await supabase.auth.admin.listUsers({ perPage: 1000 });
  if (listError) throw listError;

  const ids: Record<string, string> = {};
  for (const user of USERS) {
    const found = existing.users.find((u) => u.email === user.email);
    if (found) {
      ids[user.email] = found.id;
      console.log(`exists   ${user.email}`);
      continue;
    }
    const { data, error } = await supabase.auth.admin.createUser({
      email: user.email,
      password: PASSWORD,
      email_confirm: true,
      user_metadata: { role: user.role, display_name: user.displayName },
    });
    if (error) throw error;
    ids[user.email] = data.user.id;
    console.log(`created  ${user.email} (${user.role})`);
  }

  const teacherId = ids[USERS[0].email];
  const quizzes = await repo.listTeacherQuizzes(teacherId);
  let quizId = quizzes.find((q) => q.title === SAMPLE_QUIZ.title)?.id;
  if (!quizId) {
    quizId = (await repo.createQuiz(teacherId, SAMPLE_QUIZ)).id;
    console.log(`created  quiz "${SAMPLE_QUIZ.title}"`);
  }
  const students = USERS.filter((u) => u.role === 'student').map((u) => ids[u.email]);
  const assigned = await repo.assignQuiz(quizId, students);
  console.log(`assigned quiz to ${assigned} new student(s)`);

  await pool.end();
  console.log(`\nDone. Demo password for all accounts: ${PASSWORD}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
