export type Role = 'teacher' | 'student';

export interface Profile {
  id: string;
  displayName: string;
  role: Role;
}

export interface OptionRecord {
  id: string;
  position: number;
  text: string;
  isCorrect: boolean;
}

export interface QuestionRecord {
  id: string;
  position: number;
  text: string;
  options: OptionRecord[];
}

export interface QuizRecord {
  id: string;
  teacherId: string;
  title: string;
  description: string;
  createdAt: string;
  questions: QuestionRecord[];
}

export interface NewQuizInput {
  title: string;
  description: string;
  questions: {
    text: string;
    options: string[]; // exactly four
    correctOptionIndex: number; // 0..3
  }[];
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

export interface AssignmentRecord {
  id: string;
  quizId: string;
  studentId: string;
  assignedAt: string;
}

export interface AttemptRecord {
  id: string;
  assignmentId: string;
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  submittedAt: string;
}

export interface AttemptAnswerRecord {
  questionId: string;
  optionId: string;
  isCorrect: boolean;
}

export interface StudentAssignmentSummary {
  assignmentId: string;
  quizId: string;
  title: string;
  description: string;
  questionCount: number;
  assignedAt: string;
  status: 'pending' | 'completed';
  attempt: AttemptRecord | null;
}

/** One row per assigned student, with the attempt if there is one. */
export interface AssignmentWithAttempt {
  assignmentId: string;
  studentId: string;
  displayName: string;
  assignedAt: string;
  attempt: AttemptRecord | null;
}

export interface ScoreResult {
  totalQuestions: number;
  correctCount: number;
  accuracy: number;
  answers: AttemptAnswerRecord[];
}
