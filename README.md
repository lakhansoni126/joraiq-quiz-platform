# JoraIQ Quiz Platform

A quiz-based learning and analytics platform with two roles:
- **Teachers** create multiple-choice quizzes, assign them to students, and track completion and accuracy.
- **Students** take their assigned quizzes once, see their score, and compare results on a per-quiz leaderboard.

**Live demo:** https://joraiq-quiz.vercel.app · API: https://joraiq-quiz-api.onrender.com/health
Demo logins are listed under [Demo accounts](#demo-accounts-created-by-npm-run-seed). The API runs on Render's free tier and sleeps when idle, so the first request after a while can take about 50 s.

| Layer | Technology |
|---|---|
| Frontend | Next.js 15 (App Router), React 19, TypeScript, Tailwind CSS |
| Backend | NestJS 10, TypeScript, `pg` |
| Auth | Supabase Auth (email + password) |
| Database | Supabase PostgreSQL |
| Tests | Jest + Supertest |

```
joraiq-quiz-platform/
├── frontend/              Next.js app (UI only, talks to the API)
├── backend/               NestJS REST API (all business logic and database access)
│   ├── src/domain/        pure scoring and ranking logic
│   ├── src/db/            repository interface + Postgres implementation
│   ├── src/auth/          token verification, global auth/role guard
│   ├── src/quizzes/       controllers, DTOs, service
│   ├── scripts/seed.ts    demo accounts + sample quiz
│   └── test/              unit and HTTP-level tests
└── supabase/migrations/   SQL schema
```

---

## Architecture

```
 Browser (Next.js)                          NestJS API                         Supabase
 ─────────────────                          ──────────                         ────────
 sign up / log in  ───────────────────────────────────────────────────────▶   Auth
 (anon key)        ◀─────────── access token (JWT) ─────────────────────────
                                                                    
 fetch /teacher/... ── Authorization: Bearer <token> ──▶  AuthGuard
                                                          │ verify token with Supabase Auth
                                                          │ load profile (role) from DB
                                                          │ check @Roles(...)
                                                          ▼
                                                        QuizzesService
                                                          │ ownership / assignment checks
                                                          │ server-side scoring + ranking
                                                          ▼
                                                        QuizRepository (pg)  ─────▶  Postgres
```

- **The browser only uses Supabase for authentication.** Every quiz, assignment, submission and analytics operation goes through the NestJS API.
- **The API is the only thing that touches the tables.** It connects with the database connection string. RLS is enabled on every table with no policies, so the public anon key cannot read or change any quiz data directly.
- **Authentication.** A global `AuthGuard` validates the bearer token with `supabase.auth.getUser(token)`, loads the user's profile and role, and enforces `@Roles('teacher')` / `@Roles('student')` on controllers.
- **Authorization rules beyond the role check live in `QuizzesService`:**
  - teachers can only read, assign or analyse quizzes they own;
  - students can only open, submit or see results for quizzes assigned to them;
  - leaderboards are visible to assigned students and the owning teacher only.
- **Scoring is done on the server.** The attempt screen receives questions and options *without* `isCorrect`. The correct answers are returned only by the result endpoint, after submission.
- **Duplicate submissions are blocked twice:**
  - the service checks for an existing attempt and returns `409 Conflict`;
  - a `UNIQUE (assignment_id)` constraint on `attempts` catches two requests that race past that check, also mapped to `409`.
- **Domain logic is pure and unit-tested.** `scoreSubmission` validates that every question is answered exactly once with an option that belongs to it. `rankByAccuracy` implements the leaderboard rules.
- **Repository pattern.** `QuizRepository` is an abstract class. `PgQuizRepository` uses parameterised SQL with joins and aggregate sub-queries, one query per screen. Tests use an in-memory implementation with the same constraints.
- **Consistent errors.** A global exception filter returns `{ statusCode, error, message }` for every error. `ValidationPipe` (whitelist + forbid unknown fields) validates every request body.

### Database schema

| Table | Purpose | Key constraints |
|---|---|---|
| `profiles` | one row per auth user: `display_name`, `role` | `role in ('teacher','student')`; created by a trigger on `auth.users` from sign-up metadata |
| `quizzes` | title, description, owner | FK `teacher_id → profiles` |
| `questions` | quiz questions, ordered | `unique (quiz_id, position)` |
| `options` | 4 per question | `unique (question_id, position)`, `position 0..3`, partial unique index → at most one `is_correct` per question |
| `quiz_assignments` | quiz ↔ student | `unique (quiz_id, student_id)` |
| `attempts` | one submitted attempt per assignment | `unique (assignment_id)`, stores total / correct / accuracy |
| `attempt_answers` | the chosen option per question | PK `(attempt_id, question_id)` |

Accuracy is stored as a percentage with two decimals (`numeric(5,2)`).

### Leaderboard rules
- Only completed attempts appear.
- Students are sorted by accuracy, highest first.
- Equal accuracy gets an equal rank, using standard competition ranking: 100, 75, 75, 50 → ranks 1, 2, 2, 4.
- Tied students are listed alphabetically.
- The current student's row is flagged (`isCurrentUser`) and highlighted.

---

## API endpoints

All endpoints except `/health` need `Authorization: Bearer <Supabase access token>`.

| Method | Path | Role | Description |
|---|---|---|---|
| GET | `/health` | public | health check |
| GET | `/me` | any | authenticated user's profile |
| GET | `/teacher/students` | teacher | students available for assignment |
| POST | `/teacher/quizzes` | teacher | create a quiz with questions and options |
| GET | `/teacher/quizzes` | teacher | own quizzes with question / assigned / completed counts |
| GET | `/teacher/quizzes/:quizId` | teacher (owner) | quiz with the answer key |
| POST | `/teacher/quizzes/:quizId/assignments` | teacher (owner) | `{ studentIds: uuid[] }`; already-assigned students are skipped |
| POST | `/teacher/quizzes/:quizId/assignments/remove` | teacher (owner) | `{ studentIds: uuid[] }`; un-assigns students who have not submitted; submitted results are kept |
| GET | `/teacher/quizzes/:quizId/analytics` | teacher (owner) | assigned / completed counts, average accuracy, per-student score and status |
| GET | `/student/quizzes` | student | assigned quizzes with status and score |
| GET | `/student/quizzes/:quizId` | student (assigned) | questions and options for the attempt, without the answer key |
| POST | `/student/quizzes/:quizId/attempts` | student (assigned) | `{ answers: [{ questionId, optionId }] }`; scored on the server, one per assignment |
| GET | `/student/quizzes/:quizId/result` | student (assigned) | total / correct / incorrect / accuracy plus a per-question review |
| GET | `/quizzes/:quizId/leaderboard` | assigned student or owning teacher | ranked completed attempts |

Status codes:
- `400` validation error or incomplete answers
- `401` missing or invalid token
- `403` wrong role, not the owner, or not assigned
- `404` quiz not found, or no result yet
- `409` already submitted

---

## Local setup

### 1. Supabase
1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor**, paste [`supabase/migrations/0001_init.sql`](supabase/migrations/0001_init.sql) and run it. With the Supabase CLI you can run `supabase db push` instead.
3. Optional, for easier local testing: under **Authentication → Sign In / Providers → Email**, turn off **Confirm email** so new registrations can log in immediately. The seed script creates its users already confirmed.

### 2. Backend
```bash
cd backend
cp .env.example .env      # fill in the values below
npm install
npm run seed              # demo accounts + sample quiz
npm run start:dev         # http://localhost:4000
```

| Variable | Where to find it |
|---|---|
| `SUPABASE_URL` | Project Settings → API → Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | Project Settings → API → `service_role` key (**server only**) |
| `DATABASE_URL` | Connect → Connection string → **Session pooler** URI |
| `DATABASE_SSL` | `true` for Supabase |
| `CORS_ORIGINS` | frontend origin(s), comma separated, e.g. `http://localhost:3000` |
| `PORT` | default `4000` |
| `SUPABASE_JWT_SECRET` | optional; only for projects still on the legacy HS256 JWT secret (Project Settings → API) |
| `AUTH_VERIFY_MODE` | `local` (default) or `remote` |
| `DB_POOL_MAX` | Postgres connections per API instance, default `10` |
| `DB_QUERY_TIMEOUT_MS` | cancel slow queries, default `10000` |

### 3. Frontend
```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev               # http://localhost:3000
```

| Variable | Value |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase `anon` public key |
| `NEXT_PUBLIC_API_URL` | NestJS API URL, e.g. `http://localhost:4000` |

The frontend only ever receives the public anon key. The service-role key and the database URL live only in the backend environment.

### Demo accounts (created by `npm run seed`)

| Role | Email |
|---|---|
| Teacher | `teacher@demo.joraiq.test` |
| Student | `aarav@demo.joraiq.test` |
| Student | `diya@demo.joraiq.test` |
| Student | `kabir@demo.joraiq.test` |

All four use the password set by `SEED_PASSWORD`, or `DemoPass#2026` by default. The seed also creates a "JavaScript Fundamentals" quiz assigned to all three students. You can also register new accounts from `/register` and choose a role.

---

## Tests

```bash
cd backend
npm test
```

`test/api.e2e.spec.ts` boots the real Nest application and exercises it over HTTP with Supertest. Only Postgres (in-memory repository) and Supabase token verification (fake tokens) are replaced; controllers, validation, guards, service logic and the error filter all run for real.

| # | Required case | Test |
|---|---|---|
| 1 | Successful submission and score calculation | `scores a valid submission on the server`. Also checks that the attempt view contains no answer key, and checks the analytics. |
| 2 | Second submission for the same assignment is rejected | `rejects a second submission for the same assignment` → `409` |
| 3 | Student attempting an unassigned quiz is rejected | `rejects a student attempting a quiz that is not assigned to them` → `403` (view, submit, leaderboard) |
| 4 | Student calling a teacher-only operation is rejected | `rejects a student calling teacher-only endpoints` → `403` (create, assign, analytics, student list) |
| 5 | Equal scores get equal leaderboard ranks | `gives students with equal accuracy the same rank` → 1, 2, 2; the student who has not submitted is excluded |

Extra cases cover:
- local JWT verification: HS256 and ES256 tokens, plus bad signature, wrong audience or issuer, expiry and fallback (`test/performance.spec.ts`);
- the cache's TTL and LRU eviction;
- incomplete answers (`400`);
- invalid quiz input (`400`);
- a missing or invalid token (`401`);
- a teacher who doesn't own the quiz (`403`).

`test/domain.spec.ts` unit-tests the scoring rules (foreign options, duplicate and unknown questions, rounding) and the competition ranking.

---

## Deployment

- **Backend.** Any Node host works (Render, Railway, Fly.io).
  - Build: `npm install && npm run build`
  - Start: `npm start`
  - Set the backend environment variables, and set `CORS_ORIGINS` to the deployed frontend URL.
- **Frontend.** Vercel, with the project root set to `frontend/`.
  - Set the three `NEXT_PUBLIC_*` variables, with `NEXT_PUBLIC_API_URL` pointing at the deployed API.
- **Supabase.** Under **Authentication → URL Configuration**, add the deployed frontend URL.

---

## Performance and scalability

What is in place:

| Change | Effect |
|---|---|
| **Local JWT verification** (`LocalJwtVerifier`, `jose`) | Tokens are checked against the project's JWKS, downloaded once and cached, or with the HS256 secret. This removes a network call to Supabase Auth from every request. If the token can't be checked locally, it falls back to `auth.getUser`. |
| **Profile cache** (60 s TTL) | The guard needs the user's role on every request. Active users now skip that query. |
| **Quiz cache** (10 min TTL) | Quizzes cannot be edited, so a cached copy is never stale. The attempt, submit, result and leaderboard screens skip two queries. |
| **Parallel quiz queries** | When the cache misses, the quiz row and the question/option rows are fetched at the same time. |
| **Submit returns from memory** | After saving an attempt, the result is built from the data already loaded, without four read-back queries. |
| **Indexes match the queries** | `quizzes (teacher_id, created_at)`, `quiz_assignments (student_id)`, plus the unique constraints, which double as indexes for every lookup. |
| **Pool limits and query timeout** | `DB_POOL_MAX` and `DB_QUERY_TIMEOUT_MS`. A slow query fails fast instead of starving the pool. |

A typical student request goes from three network round-trips (Supabase Auth, profile query, quiz queries) to about one.

**Scaling out.** The API is stateless: no sessions, and every request carries its token. You can therefore run several instances behind a load balancer. Then:
- the caches are per instance. That is safe, because quizzes are immutable and profiles rarely change. Moving `TtlCache` to Redis would share them across instances;
- keep `instances × DB_POOL_MAX` under the connection limit of Supabase's pooler. With many instances, or serverless, use the **transaction pooler** (port 6543);
- leaderboards and analytics currently load every assignment of a quiz. That is fine for classes of hundreds. For very large quizzes, the next steps are: rank in SQL (`rank() over (order by accuracy desc)`) with `limit/offset`; paginate the list endpoints; and cache leaderboards briefly, invalidating them on submit.

## Assumptions, trade-offs and known limitations

- **Role chosen at registration.** Anyone can register as a teacher. A real product would invite teachers or have an admin approve them. The trigger only accepts `teacher` or `student`, and anything else becomes `student`.
- **All students are visible to every teacher.** There are no classes or schools, so any teacher can assign to any student. Class or roster scoping would be the next step.
- **Quizzes cannot be edited or deleted.** This keeps submitted attempts consistent with the questions they answered. Editing would need versioning, or locking once assigned.
- **Signed-out tokens stay valid until they expire.** Tokens are verified locally for speed, so a token keeps working for up to its lifetime (1 hour by default) after sign-out. Set `AUTH_VERIFY_MODE=remote` to check with Supabase Auth on every request instead.
- **No timer and no save-in-progress.** Answers stay in the browser until submit. Reloading the page clears them.
- **Leaderboards show display names to other assigned students.** The brief requires this. Emails are never exposed.
- **Answer review after submission.** After submitting, students see the correct answer for each question. Scores are visible after submission, as the brief specifies.
- **Tests use an in-memory repository, not a real Postgres.** The SQL in `PgQuizRepository` is covered by manual testing against Supabase. A next step would be repository tests against a disposable Postgres (Testcontainers or `supabase start`).
- **Pagination.** List endpoints are not paginated. That is fine for this scope, but needed for large classes.

## AI-assisted development

This project was built with help from Claude Code. All of the code was reviewed, run and tested locally. Design decisions and limitations are documented above.
