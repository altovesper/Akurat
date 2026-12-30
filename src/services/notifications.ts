import { auth } from '@/lib/firebase';
import { Timestamp } from '@/lib/client-firestore';
import type { NotificationType } from '@/lib/notification-content';

export type { NotificationType } from '@/lib/notification-content';

export interface Notification {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  link?: string | null;
  read: boolean;
  createdAt: Timestamp;
}

async function call(init?: RequestInit) {
  const token = await auth.currentUser?.getIdToken();
  if (!token) return null;
  const res = await fetch('/api/notifications', { ...init, headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' } });
  if (!res.ok) throw new Error(`${res.status}`);
  return res.json();
}

export async function getNotifications(userId: string): Promise<Notification[]> {
  if (!userId) return [];
  const data = await call();
  return (data?.notifications ?? []).map(({ at, ...n }: { at: number } & Omit<Notification, 'createdAt'>) => ({ ...n, createdAt: Timestamp.fromMillis(at * 1000) }));
}
export async function markAsRead(notificationId: string): Promise<void> {
  await call({ method: 'POST', body: JSON.stringify({ id: notificationId }) });
}
export async function markAllAsRead(userId: string): Promise<void> {
  if (userId) await call({ method: 'POST', body: '{}' });
}
