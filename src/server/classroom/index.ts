import type { Input } from '../input';
import type { Person } from '../session';
import { chatActions, chatViews } from './chat';
import { examActions, examViews } from './exams';
import { profileActions } from './profile';
import { studentActions, studentViews } from './student';
import { teacherActions, teacherViews } from './teacher';

export const actions = { ...studentActions, ...teacherActions, ...examActions, ...chatActions, ...profileActions };
export const views = { ...studentViews, ...teacherViews, ...examViews, ...chatViews };

type Handler = (person: Person, input: Input) => Promise<unknown>;
export type ActionName = keyof typeof actions;
export type ViewName = keyof typeof views;
export type ActionResult<K extends ActionName> = Awaited<ReturnType<(typeof actions)[K]>>;
export type ViewResult<K extends ViewName> = Awaited<ReturnType<(typeof views)[K]>>;

const own = (table: object, name: string) => (Object.prototype.hasOwnProperty.call(table, name) ? ((table as Record<string, Handler>)[name] ?? null) : null);
export const findAction = (name: string) => own(actions, name);
export const findView = (name: string) => own(views, name);
