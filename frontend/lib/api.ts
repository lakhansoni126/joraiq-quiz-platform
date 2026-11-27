import { supabase } from './supabase';

const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** Calls the NestJS API with the current Supabase access token. */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;

  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      method: init.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
  } catch {
    throw new ApiError(0, 'Could not reach the server. Check your connection and try again.');
  }

  const text = await response.text();
  const json = text ? JSON.parse(text) : null;
  if (!response.ok) {
    const message = Array.isArray(json?.message) ? json.message.join('; ') : json?.message ?? response.statusText;
    throw new ApiError(response.status, message);
  }
  return json as T;
}

// ---------------------------------------------------------------- API types

export type Role = 'teacher' | 'student';

export interface Profile {
  id: string;
  displayName: string;
  role: Role;
}

export interface TeacherQuizSummary {
  id: string;
  title: string;
  description: string;
  createdAt: string;
  questionCount: number;
  assignedCount: number;
  completedCount: number;
}

export interface TeacherQuiz {
  id: string;
  title: string;
  description: string;
  createdAt: string;
  questions: { id: string; text: string; options: { id: string; text: string; isCorrect: boolean }[] }[];
}

export interface Analytics {
  quiz: { id: string; title: string; questionCount: number };
  assignedCount: number;
  completedCount: number;
  averageAccuracy: number | null;
  students: {
    studentId: string;
    displayName: string;
    assignedAt: string;
    status: 'pending' | 'completed';
    correctCount: number | null;
    totalQuestions: number;
    accuracy: number | null;
    submittedAt: string | null;
  }[];
}

export interface StudentAssignment {
  assignmentId: string;
  quizId: string;
  title: string;
  description: string;
  questionCount: number;
  assignedAt: string;
  status: 'pending' | 'completed';
  attempt: { correctCount: number; totalQuestions: number; accuracy: number; submittedAt: string } | null;
}

export interface StudentQuiz {
  id: string;
  title: string;
  description: string;
  status: 'pending' | 'completed';
  questions: { id: string; text: string; options: { id: string; text: string }[] }[];
}

export interface QuizResult {
  quizId: string;
  title: string;
  status: 'completed';
  totalQuestions: number;
  correctCount: number;
  incorrectCount: number;
  accuracy: number;
  submittedAt: string;
  questions: {
    id: string;
    text: string;
    selectedOptionId: string | null;
    correctOptionId: string | null;
    isCorrect: boolean;
    options: { id: string; text: string }[];
  }[];
}

export interface Leaderboard {
  quiz: { id: string; title: string };
  currentUserRank: number | null;
  entries: {
    rank: number;
    displayName: string;
    correctCount: number;
    totalQuestions: number;
    accuracy: number;
    isCurrentUser: boolean;
  }[];
}
