import { closeWhatIsOverSometimes } from './msat-closing';
import { mailMissedOrders } from './order-report';

let started = false;

/** Exams are closed on time and unsent order emails go out, even when no admin has a page open. */
export function startClockwork() {
  if (started || process.env.NEXT_PHASE === 'phase-production-build') return;
  started = true;
  const mail = () => void mailMissedOrders().catch((err) => console.error('[order-mail] failed:', err instanceof Error ? err.message : err));
  setTimeout(() => void closeWhatIsOverSometimes(), 20_000).unref?.();
  setInterval(mail, 2 * 60_000).unref?.();
  setInterval(() => void closeWhatIsOverSometimes(), 5 * 60_000).unref?.();
}
