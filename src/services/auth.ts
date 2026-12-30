import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  GoogleAuthProvider,
  User,
  signOut as firebaseSignOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  EmailAuthProvider,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
  updatePassword,
  updateProfile,
  browserLocalPersistence,
  browserSessionPersistence,
  setPersistence,
} from 'firebase/auth';
import { doc, setDoc, getDoc, serverTimestamp } from '@/lib/client-firestore';
import { auth, db } from '@/lib/firebase';
import { UserRole, UserProfile } from '@/types/firestore';

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

/** The browser reports a new account before its profile is stored, so whoever reads the profile waits for this. */
let storing: Promise<unknown> = Promise.resolve();
export const profileStored = () => storing;
function whileStoring<T>(work: () => Promise<T>): Promise<T> {
  const run = work();
  storing = run.catch(() => undefined);
  return run;
}

/** Who a new account is for. A teacher needs the code of their school. */
export type SignUpAs = { role: 'student' } | { role: 'teacher'; code: string };

export const signUp = (...account: Parameters<typeof register>) => whileStoring(() => register(...account));

async function register(
  email: string,
  password: string,
  displayName: string,
  as: SignUpAs = { role: 'student' }
): Promise<void> {
  let user;
  try {
    const result = await createUserWithEmailAndPassword(auth, email, password);
    user = result.user;
    await updateProfile(user, { displayName });
  } catch (createErr: unknown) {
    const code = (createErr as { code?: string }).code ?? '';
    if (code === 'auth/email-already-in-use') {
      // Email already exists (e.g. exam account). Try signing in with same password.
      try {
        const { user: existingUser } = await signInWithEmailAndPassword(auth, email, password);
        user = existingUser;
      } catch {
        // Password doesn't match the existing account
        const err = new Error('Email ini sudah terdaftar di AKURAT. Gunakan kata sandi yang sama, atau masuk terlebih dahulu.');
        (err as { code?: string }).code = 'auth/email-already-in-use';
        throw err;
      }
      // Check if school profile already exists
      const existingProfile = await getUserProfile(user!.uid);
      if (existingProfile) {
        const err = new Error('Email sudah terdaftar. Silakan login.');
        (err as { code?: string }).code = 'auth/email-already-in-use';
        throw err;
      }
      if (user!.displayName !== displayName) {
        await updateProfile(user!, { displayName });
      }
    } else {
      throw createErr;
    }
  }
  await storeProfile(user!, as, displayName);

  if (!user!.emailVerified) {
    try {
      await sendEmailVerification(user!);
    } catch {
      // Non-fatal: the dashboard banner lets the user request it again
    }
  }
}

export async function signIn(
  email: string,
  password: string,
  rememberMe: boolean = true
): Promise<void> {
  await setPersistence(
    auth,
    rememberMe ? browserLocalPersistence : browserSessionPersistence
  );
  await signInWithEmailAndPassword(auth, email, password);
  try {
    await updateLastLogin();
  } catch {
    // Bookkeeping only; the account is signed in either way.
  }
}

/** Without `as`, a Google account that is new here stays without a profile, so its owner can still choose. */
export const signInWithGoogle = (as?: SignUpAs) => whileStoring(() => openGoogle(as));

const CHOICE = 'ak:daftar';

async function openGoogle(as?: SignUpAs): Promise<'popup' | 'redirect'> {
  try {
    const { user } = await signInWithPopup(auth, googleProvider);
    await _syncGoogleUser(user, as);
    return 'popup';
  } catch (err: unknown) {
    const code = (err as { code?: string }).code ?? '';
    // Redirect only when the browser blocked the popup; a second click also cancels the first one.
    if (code === 'auth/popup-blocked') {
      // The page is left behind, so the choice has to be waiting when Google sends the visitor back.
      if (as) sessionStorage.setItem(CHOICE, JSON.stringify(as));
      else sessionStorage.removeItem(CHOICE);
      await signInWithRedirect(auth, googleProvider);
      return 'redirect';
    }
    throw err;
  }
}

/** Call on page mount to pick up a pending Google redirect result */
export async function getGoogleRedirectResult(): Promise<UserProfile | null> {
  const result = await getRedirectResult(auth);
  if (!result) return null;
  const choice = sessionStorage.getItem(CHOICE);
  sessionStorage.removeItem(CHOICE);
  await whileStoring(() => _syncGoogleUser(result.user, choice ? (JSON.parse(choice) as SignUpAs) : undefined));
  return getUserProfile(result.user.uid);
}

async function _syncGoogleUser(user: User, as?: SignUpAs): Promise<void> {
  const profileRef = doc(db, 'users', user.uid);
  const profileSnap = await getDoc(profileRef).catch((err) => {
    // Someone who only signs in is let through; a new account still has to be stored.
    if (as) throw err;
    console.warn('Could not read user profile:', err);
    return null;
  });
  if (!profileSnap) return;
  if (!profileSnap.exists()) {
    if (as) await storeProfile(user, as);
  } else {
    if (as?.role === 'teacher' && (profileSnap.data() as { role?: string })?.role === 'student') await becomeTeacher(user, as.code);
    // Sync Google photo so students/teachers signing in with Gmail get their avatar
    const updates: Record<string, unknown> = { lastLoginAt: serverTimestamp() };
    const existingPhoto = (profileSnap.data() as { photoURL?: string | null })?.photoURL;
    if (user.photoURL && !existingPhoto) {
      updates.photoURL = user.photoURL;
    }
    try {
      await setDoc(profileRef, updates, { merge: true });
    } catch (err) {
      console.warn('Could not update last login for user:', err);
    }
  }
}

async function storeProfile(user: User, as: SignUpAs, name = user.displayName || (user.email || '').split('@')[0]): Promise<void> {
  if (as.role === 'teacher') return becomeTeacher(user, as.code, name);
  await createUserProfile(user.uid, { email: user.email || '', displayName: name, photoURL: user.photoURL, role: 'student' });
}

/** The server checks the school code; a browser can never make itself a teacher. */
async function becomeTeacher(user: User, code: string, name?: string): Promise<void> {
  const answer = await fetch('/api/auth/teacher', {
    method: 'POST',
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ code, name }),
  });
  if (!answer.ok) throw new PlainError(((await answer.json().catch(() => ({}))) as { error?: string }).error || 'Pendaftarannya belum berhasil. Coba lagi sebentar.');
  await user.getIdToken(true);
}

/** Already worded for the person reading it. */
export class PlainError extends Error {}

/** Which school a code belongs to, or null when no school has it. */
export async function findSchool(code: string): Promise<{ name: string; city: string | null } | null> {
  const answer = await fetch(`/api/public/schools/${encodeURIComponent(code)}`);
  const body = (await answer.json().catch(() => ({}))) as { error?: string; school?: { name: string; city: string | null } | null };
  if (!answer.ok) throw new PlainError(body.error || 'Kodenya belum bisa diperiksa. Coba lagi sebentar.');
  return body.school ?? null;
}

/** Gives the signed-in account the school profile it does not have yet. */
export const completeProfile = (as: SignUpAs, name?: string) =>
  whileStoring(async () => {
    const user = auth.currentUser;
    if (!user) throw new PlainError('Sesimu sudah berakhir. Masuk lagi, ya.');
    if (await getUserProfile(user.uid)) return;
    await storeProfile(user, as, name || undefined);
  });

export async function resendVerificationEmail(): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum masuk');
  await sendEmailVerification(user);
}

export function hasPasswordProvider(user: User | null): boolean {
  return !!user?.providerData.some((p) => p.providerId === 'password');
}

async function reauthenticate(user: User, password?: string): Promise<void> {
  if (hasPasswordProvider(user)) {
    if (!password || !user.email) throw new Error('Masukkan kata sandi saat ini.');
    await reauthenticateWithCredential(user, EmailAuthProvider.credential(user.email, password));
    return;
  }
  await reauthenticateWithPopup(user, googleProvider);
}

export async function changePassword(currentPassword: string, newPassword: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum masuk');
  await reauthenticate(user, currentPassword);
  await updatePassword(user, newPassword);
}

/** Deletes the signed-in student account (server side) after re-authenticating. */
export async function deleteOwnAccount(password?: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Belum masuk');
  await reauthenticate(user, password);

  const token = await user.getIdToken(true);
  const res = await fetch('/api/user/account', {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Gagal menghapus akun.');
  }
  await firebaseSignOut(auth);
}

export async function signOut(): Promise<void> {
  await firebaseSignOut(auth);
}

export async function resetPassword(email: string): Promise<void> {
  await sendPasswordResetEmail(auth, email);
}

async function createUserProfile(
  uid: string,
  data: {
    email: string;
    displayName: string;
    photoURL: string | null;
    role: UserRole;
  }
): Promise<void> {
  const profile = {
    uid,
    email: data.email,
    displayName: data.displayName,
    photoURL: data.photoURL,
    role: data.role,
    isActive: true,
    createdAt: serverTimestamp(),
    lastLoginAt: serverTimestamp(),
    profile: {},
    stats: {
      totalLessons: 0,
      totalQuizzes: 0,
    },
    settings: {
      notifications: true,
      language: 'id',
    },
  };

  await setDoc(doc(db, 'users', uid), profile);

  // Sync role to Firebase Auth custom claim (eliminates Firestore read in rules)
  try {
    const currentUser = auth.currentUser;
    if (currentUser) {
      const token = await currentUser.getIdToken();
      const res = await fetch('/api/auth/sync-claim', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) await currentUser.getIdToken(true);
    }
  } catch {
    // Non-fatal: custom claim will be synced on next login or admin action
  }
}

async function updateLastLogin(): Promise<void> {
  const user = auth.currentUser;
  if (user) {
    await setDoc(
      doc(db, 'users', user.uid),
      { lastLoginAt: serverTimestamp() },
      { merge: true }
    );
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const snap = await getDoc(doc(db, 'users', uid));
  return snap.exists() ? (snap.data() as UserProfile) : null;
}
