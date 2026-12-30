/** Shapes shared by the server and the screens. */

export type BoardSpec =
  | { kind: 'text'; text: string }
  | { kind: 'graph'; formula: string; a?: number; name?: string }
  | { kind: 'count'; total: number; lit: number }
  /** Drawn as dots; the picture itself appears when someone points at it. */
  | { kind: 'photo'; url: string; invert?: boolean }
  | { kind: 'code'; typed: string; columns?: number }
  | { kind: 'pattern'; seed: string };

/** Small experiments inside a reading. */
export type Lab =
  /** Balance an equation: both sides as formulas, with the right numbers. */
  | { kind: 'balance'; left: string[]; right: string[]; answer: number[] }
  /** Grams, moles, particles and litres of one substance. */
  | { kind: 'mole'; formula: string; name: string; gas?: boolean }
  /** Which reactant runs out first. */
  | { kind: 'limit'; left: string[]; right: string[]; answer: number[] }
  | { kind: 'dilute' }
  /** Put a molecule together and watch its mass. */
  | { kind: 'mass'; target?: string }
  /** Electrons filling the shells of the first twenty elements. */
  | { kind: 'shell'; start?: number }
  /** One step on the pH scale is ten times the ions. */
  | { kind: 'ph' };
export const LABS = ['balance', 'mole', 'limit', 'dilute', 'mass', 'shell', 'ph'] as const;

export type Block =
  | { type: 'text' | 'markdown' | 'formula'; text: string }
  | { type: 'image'; url: string; caption: string; size?: 'k' | 'p' }
  | { type: 'video' | 'link'; url: string; caption: string }
  | { type: 'table'; rows: string[][] }
  | { type: 'board'; board: BoardSpec }
  /** Something to remember. */
  | { type: 'note'; text: string }
  /** A worked example whose steps open one by one. */
  | { type: 'example'; stem: string; steps: string[]; answer: string }
  | { type: 'lab'; lab: Lab }
  | { type: 'question'; stem: string; options: string[]; answer: number; explanation: string };

export type Kind = 'single' | 'multiple' | 'true_false' | 'short';
export interface Option {
  key: string;
  text: string;
  image?: string;
}
/** A question as a student may see it: no key, no explanation. */
export interface Question {
  id: string;
  kind: Kind;
  intro: string;
  stem: string;
  options: Option[];
  media: Block[];
}
export type Answer = string[];

export interface Me {
  id: string;
  name: string;
  email: string;
  role: 'student' | 'teacher' | 'admin';
  photo: string | null;
  googlePhoto: string | null;
  ownPhoto: boolean;
  preferences: { notifications?: boolean; dailyGoal?: number; selectedTopics?: string[]; onboardingComplete?: boolean; practiceIntroSeen?: boolean };
  profile: { school?: string; city?: string; grade?: string };
  examIntroSeen: boolean;
  /** The school a teacher belongs to. */
  place: { name: string; city: string | null; teachers: number } | null;
  /** A teacher without a school has to enter a school code first. */
  needsSchool: boolean;
}
export interface Klass {
  id: string;
  subject: string;
  name: string;
  color: string;
  /** Id of a ready-made picture, address of an own one, `kata` for the subject in dots, or empty for automatic. */
  cover: string;
  code: string | null;
  archived: boolean;
  teacher: { id: string; name: string; photo: string | null };
  students: number;
  materialIds: string[];
  unread: number;
}
export interface Topic {
  id: string;
  name: string;
  module: string;
  moduleId: string;
  subject: string;
  code: string;
  description: string;
  mine: boolean;
  /** Practice questions per level, and the best result so far in percent. */
  practice: number[];
  best: Array<number | null>;
}
export interface Material {
  id: string;
  title: string;
  summary: string;
  topicId: string;
  topic: string;
  module: string;
  subject: string;
  minutes: number;
  cover: BoardSpec;
  color: string;
  sections: number;
  read: number;
  status: 'draft' | 'published';
  mine: boolean;
  author: string;
  createdAt: string;
}
export interface Grade {
  score: number;
  max: number;
  note: string;
  reason: string | null;
  at: string;
}
export interface Assignment {
  id: string;
  classId: string;
  title: string;
  instructions: string;
  media: Block[];
  dueAt: string | null;
  maxScore: number;
  allowLate: boolean;
  status: 'draft' | 'published';
  submission: { body: string; links: string[]; late: boolean; at: string | null; grades: Grade[] } | null;
  submitted: number;
  graded: number;
}
export interface Guards {
  fullscreen?: boolean;
  maxLeaves?: number;
  blockCopy?: boolean;
  tools?: boolean;
}
export interface ExamAttempt {
  id: string;
  number: number;
  status: 'in_progress' | 'completed' | 'timed_out' | 'terminated';
  startedAt: string;
  finishedAt: string | null;
  grades: Grade[];
}
export interface Exam {
  id: string;
  classId: string;
  title: string;
  mode: 'adaptive' | 'fixed';
  opensAt: string | null;
  closesAt: string | null;
  minutes: number;
  maxAttempts: number;
  shuffle: boolean;
  guards: Guards;
  status: 'draft' | 'active' | 'closed';
  released: boolean;
  questions: number;
  topics: string[];
  code: string | null;
  attempts: ExamAttempt[];
  working: number;
  finished: number;
  average: number | null;
}
export interface Activity {
  id: string;
  classId: string;
  kind: 'practice' | 'reading' | 'practicum' | 'presentation' | 'other';
  title: string;
  note: string;
  topicId: string | null;
  materialId: string | null;
  level: number | null;
  at: string;
  result: number | null;
}
export interface PlanItem {
  id: string;
  day: string;
  title: string;
  materialId: string | null;
  done: boolean;
}
export interface Notice {
  id: string;
  kind: string;
  title: string;
  body: string;
  link: string;
  at: string;
  read: boolean;
}
export interface GradingItem {
  assignmentId: string;
  classId: string;
  waiting: number;
}
export interface Workspace {
  now: string;
  me: Me;
  classes: Klass[];
  topics: Topic[];
  materials: Material[];
  assignments: Assignment[];
  exams: Exam[];
  activities: Activity[];
  plan: PlanItem[];
  notices: Notice[];
  directUnread: number;
}

export interface MaterialDetail {
  id: string;
  sections: Array<{ id: string; title: string; blocks: Block[]; read: boolean }>;
  objectives: string[];
  prerequisites: string[];
}
export interface Student {
  id: string;
  name: string;
  email: string;
  photo: string | null;
  joinedAt: string;
}
export interface Submission {
  studentId: string;
  id: string;
  body: string;
  links: string[];
  late: boolean;
  at: string | null;
  grades: Grade[];
}
export interface ClassDetail {
  students: Student[];
  submissions: Array<{ assignmentId: string; studentId: string; late: boolean; percent: number | null }>;
  examGrades: Array<{ examId: string; studentId: string; percent: number | null }>;
}
export interface ChatMessage {
  id: string;
  senderId: string;
  name: string;
  photo: string | null;
  teacher: boolean;
  body: string;
  media: Block[];
  replyTo: string | null;
  assignmentId: string | null;
  materialId: string | null;
  examId: string | null;
  pinned: boolean;
  at: string;
}
export interface Contact {
  id: string;
  name: string;
  photo: string | null;
  role: string;
  classes: string[];
  last: string | null;
  lastMine: boolean;
  at: string | null;
  unread: number;
}
export interface DirectMessage {
  id: string;
  mine: boolean;
  body: string;
  at: string;
  read: boolean;
}
export interface BankQuestion extends Question {
  topicId: string;
  level: number;
  scope: 'global' | 'school';
  usedFor: 'practice' | 'exam' | 'both';
  mine: boolean;
  author: string;
  answer: Answer;
  explanation: string;
  explanationMedia: Block[];
  review: 'pending' | 'approved' | 'rejected' | 'withdrawn' | null;
  reviewNote: string;
  updatedAt: string;
  used: number;
}
export interface PracticeCheck {
  ok: boolean;
  answer: Answer;
  explanation: string;
  media: Block[];
}
export interface ExamSheet {
  attemptId: string;
  examId: string;
  title: string;
  className: string;
  mode: 'adaptive' | 'fixed';
  guards: Guards;
  endsAt: string;
  now: string;
  leaves: number;
  questions: Array<Question & { answer: Answer | null; marked: boolean }>;
  /** Adaptive exams hand out one question at a time. */
  step: { topic: string; topicNumber: number; topics: number; stage: 1 | 2 | 3 | 'sure' } | null;
  finished: boolean;
}
export interface ExamReview {
  examId: string;
  title: string;
  classId: string;
  released: boolean;
  grades: Grade[];
  questions: Array<Question & { answer: Answer | null; ok: boolean; correct: Answer; explanation: string; explanationMedia: Block[]; topic: string | null; topicId: string | null; sure: boolean | null }>;
}
export interface ExamResults {
  questions: Array<Question & { topic: string | null; topicId: string | null; level: number | null; correct: Answer; explanation: string; answered: number; right: number; picks: Record<string, number>; sure: number }>;
  attempts: Array<{ id: string; studentId: string; name: string; photo: string | null; number: number; status: ExamAttempt['status']; startedAt: string; finishedAt: string | null; percent: number | null; grades: Grade[]; answered: number; total: number; right: number; minutes: number | null; events: string[]; categories: Array<{ topic: string; category: string }>; answers: Array<{ questionId: string; answer: Answer; ok: boolean; sure: boolean | null; ms: number | null }> }>;
  absent: Student[];
}
/** A question as it goes back into the exam form. */
export interface ExamSetupQuestion extends Question {
  questionId: string | null;
  topicId: string | null;
  answer: Answer;
  explanation: string;
  explanationMedia: Block[];
}
export interface StudentDetail {
  student: Student & { profile: Me['profile'] };
  note: string;
  oldNote: string;
  read: Array<{ materialId: string; read: number }>;
  practice: Array<{ topicId: string; level: number; percent: number; at: string }>;
  grades: Array<{ kind: 'assignment' | 'exam'; id: string; percent: number; at: string }>;
}
export interface JoinPreview {
  id: string;
  subject: string;
  name: string;
  color: string;
  teacher: string;
  students: number;
  joined: boolean;
  materials: number;
  waiting: number;
}
