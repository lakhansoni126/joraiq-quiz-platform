-- JoraIQ quiz platform: initial schema
-- Run in the Supabase SQL editor (or `supabase db push`).

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------------
-- Profiles: one row per auth user, holds the role.
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id           uuid primary key references auth.users (id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 80),
  role         text not null check (role in ('teacher', 'student')),
  created_at   timestamptz not null default now()
);

create index if not exists profiles_role_idx on public.profiles (role);

-- Create the profile automatically when a user signs up.
-- Role and display name come from the sign-up metadata; anything other than
-- 'teacher' falls back to 'student'.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, role)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'display_name'), ''), split_part(new.email, '@', 1)),
    case when new.raw_user_meta_data ->> 'role' = 'teacher' then 'teacher' else 'student' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------------
-- Quizzes, questions, options
-- ---------------------------------------------------------------------------
create table if not exists public.quizzes (
  id          uuid primary key default gen_random_uuid(),
  teacher_id  uuid not null references public.profiles (id) on delete cascade,
  title       text not null check (char_length(title) between 1 and 200),
  description text not null default '',
  created_at  timestamptz not null default now()
);

create index if not exists quizzes_teacher_idx on public.quizzes (teacher_id, created_at desc);

create table if not exists public.questions (
  id       uuid primary key default gen_random_uuid(),
  quiz_id  uuid not null references public.quizzes (id) on delete cascade,
  position int  not null check (position >= 0),
  text     text not null check (char_length(text) between 1 and 1000),
  unique (quiz_id, position)
);

create table if not exists public.options (
  id          uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions (id) on delete cascade,
  position    int  not null check (position between 0 and 3),
  text        text not null check (char_length(text) between 1 and 500),
  is_correct  boolean not null default false,
  unique (question_id, position)
);

-- Exactly one correct option per question is enforced by the API; this
-- index guarantees there is never more than one.
create unique index if not exists options_one_correct_idx
  on public.options (question_id) where is_correct;

-- ---------------------------------------------------------------------------
-- Assignments, attempts, answers
-- ---------------------------------------------------------------------------
create table if not exists public.quiz_assignments (
  id          uuid primary key default gen_random_uuid(),
  quiz_id     uuid not null references public.quizzes (id) on delete cascade,
  student_id  uuid not null references public.profiles (id) on delete cascade,
  assigned_at timestamptz not null default now(),
  unique (quiz_id, student_id)
);

create index if not exists quiz_assignments_student_idx on public.quiz_assignments (student_id);

create table if not exists public.attempts (
  id              uuid primary key default gen_random_uuid(),
  -- unique: a student can submit an assignment only once
  assignment_id   uuid not null unique references public.quiz_assignments (id) on delete cascade,
  total_questions int  not null check (total_questions > 0),
  correct_count   int  not null check (correct_count between 0 and total_questions),
  accuracy        numeric(5, 2) not null check (accuracy between 0 and 100),
  submitted_at    timestamptz not null default now()
);

create table if not exists public.attempt_answers (
  attempt_id  uuid not null references public.attempts (id) on delete cascade,
  question_id uuid not null references public.questions (id) on delete cascade,
  option_id   uuid not null references public.options (id) on delete cascade,
  is_correct  boolean not null,
  primary key (attempt_id, question_id)
);

-- ---------------------------------------------------------------------------
-- Row level security: the browser only talks to Supabase Auth. All data goes
-- through the NestJS API, which connects with a privileged database role.
-- RLS is enabled with no policies, so the public anon key cannot read or
-- write these tables directly.
-- ---------------------------------------------------------------------------
alter table public.profiles         enable row level security;
alter table public.quizzes          enable row level security;
alter table public.questions        enable row level security;
alter table public.options          enable row level security;
alter table public.quiz_assignments enable row level security;
alter table public.attempts         enable row level security;
alter table public.attempt_answers  enable row level security;
