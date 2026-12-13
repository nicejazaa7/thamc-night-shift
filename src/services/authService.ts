import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import type { MasterProfile } from '../types/schedule';
import { auth, db, isFirebaseConfigured } from './firebase';

export type AuthUnsubscribe = () => void;

const LOCAL_MASTER_KEY = 'thamc_demo_master_v1';
const localAuthListeners = new Set<(profile: MasterProfile | null) => void>();
const firebaseAuthListeners = new Set<
  (profile: MasterProfile | null, ready: boolean) => void
>();
let explicitSignInCount = 0;

function notifyFirebaseAuth(profile: MasterProfile | null, ready: boolean) {
  firebaseAuthListeners.forEach((fn) => fn(profile, ready));
}

function readLocalDemoMaster(): MasterProfile | null {
  try {
    return localStorage.getItem(LOCAL_MASTER_KEY) === 'true'
      ? {
          uid: 'local-master',
          email: 'master@local-demo',
          name: 'Master (Demo)',
          isDemo: true,
        }
      : null;
  } catch {
    return null;
  }
}

function notifyLocalAuth() {
  const profile = readLocalDemoMaster();
  localAuthListeners.forEach((fn) => fn(profile));
}

async function verifyMasterAdminDoc(user: User): Promise<MasterProfile | null> {
  if (!db) return null;
  const snap = await getDoc(doc(db, 'admins', user.uid));
  if (!snap.exists()) {
    return null;
  }
  const data = snap.data() as { name?: unknown; medicalLicense?: unknown };
  return {
    uid: user.uid,
    email: user.email,
    name: typeof data.name === 'string' && data.name.trim() ? data.name.trim() : user.displayName ?? undefined,
    medicalLicense:
      typeof data.medicalLicense === 'string' && /^\d{5}$/.test(data.medicalLicense.trim())
        ? data.medicalLicense.trim()
        : undefined,
  };
}

function mapFirebaseAuthError(err: unknown): Error {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return new Error('อีเมลหรือรหัสผ่านไม่ถูกต้อง');
    case 'auth/invalid-email':
      return new Error('รูปแบบอีเมลไม่ถูกต้อง');
    case 'auth/too-many-requests':
      return new Error('ลองเข้าสู่ระบบหลายครั้งเกินไป กรุณารอสักครู่แล้วลองใหม่');
    case 'auth/popup-blocked':
      return new Error(
        'เบราว์เซอร์บล็อกหน้าต่าง Google Sign-In (หากเปิดผ่าน LINE แนะนำให้กดเปิดใน Safari/Chrome)'
      );
    case 'auth/popup-closed-by-user':
      return new Error('ยกเลิกการเข้าสู่ระบบด้วย Google');
    case 'auth/unauthorized-domain':
      return new Error(
        `โดเมน ${window.location.hostname} ยังไม่ได้รับอนุญาตใน Firebase Auth กรุณาเพิ่มโดเมนนี้ใน Authentication → Settings → Authorized domains`
      );
    case 'auth/network-request-failed':
      return new Error('ไม่สามารถเชื่อมต่อเครือข่ายได้ กรุณาตรวจสอบอินเทอร์เน็ต');
    default:
      return err instanceof Error ? err : new Error('ไม่สามารถเข้าสู่ระบบ Master ได้');
  }
}

export const authService = {
  readonlyMode: (isFirebaseConfigured ? 'firebase' : 'local') as 'firebase' | 'local',

  subscribeMasterAuth(
    onChange: (profile: MasterProfile | null, ready: boolean) => void
  ): AuthUnsubscribe {
    if (!isFirebaseConfigured || !auth) {
      const emit = () => onChange(readLocalDemoMaster(), true);
      emit();
      const listener = (profile: MasterProfile | null) => onChange(profile, true);
      localAuthListeners.add(listener);
      return () => {
        localAuthListeners.delete(listener);
      };
    }

    let cancelled = false;
    let onlineRetryHandler: (() => void) | null = null;
    firebaseAuthListeners.add(onChange);

    const clearOnlineRetry = () => {
      if (onlineRetryHandler) {
        window.removeEventListener('online', onlineRetryHandler);
        onlineRetryHandler = null;
      }
    };

    const verifyAndEmit = async (user: User) => {
      try {
        const profile = await verifyMasterAdminDoc(user);
        if (cancelled) return;
        if (!profile) {
          await signOut(auth!);
          if (!cancelled) onChange(null, true);
          return;
        }
        clearOnlineRetry();
        onChange(profile, true);
      } catch {
        if (cancelled) return;
        onChange(null, true);
        // Transient network error on page load: retry once connectivity returns
        if (!onlineRetryHandler && typeof window !== 'undefined') {
          onlineRetryHandler = () => {
            clearOnlineRetry();
            if (!cancelled && auth?.currentUser && explicitSignInCount === 0) {
              void verifyAndEmit(auth.currentUser);
            }
          };
          window.addEventListener('online', onlineRetryHandler, { once: true });
        }
      }
    };

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (explicitSignInCount > 0) return;
      clearOnlineRetry();
      if (!user) {
        if (!cancelled) onChange(null, true);
        return;
      }
      await verifyAndEmit(user);
    });

    return () => {
      cancelled = true;
      clearOnlineRetry();
      firebaseAuthListeners.delete(onChange);
      unsub();
    };
  },

  async signInWithEmail(email: string, password: string): Promise<MasterProfile> {
    if (!auth) throw new Error('Firebase Auth ยังไม่ได้ตั้งค่า');
    explicitSignInCount += 1;
    try {
      const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
      const profile = await verifyMasterAdminDoc(cred.user);
      if (!profile) {
        await signOut(auth);
        notifyFirebaseAuth(null, true);
        throw new Error(
          `บัญชีนี้ไม่มีสิทธิ์ Master (UID: ${cred.user.uid}) กรุณาเพิ่ม UID นี้ในคอลเลกชัน admins บน Firebase Console`
        );
      }
      notifyFirebaseAuth(profile, true);
      return profile;
    } catch (err) {
      throw mapFirebaseAuthError(err);
    } finally {
      explicitSignInCount -= 1;
    }
  },

  async signInWithGoogle(): Promise<MasterProfile> {
    if (!auth) throw new Error('Firebase Auth ยังไม่ได้ตั้งค่า');
    explicitSignInCount += 1;
    try {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: 'select_account' });
      const cred = await signInWithPopup(auth, provider);
      const profile = await verifyMasterAdminDoc(cred.user);
      if (!profile) {
        await signOut(auth);
        notifyFirebaseAuth(null, true);
        throw new Error(
          `บัญชี Google นี้ไม่มีสิทธิ์ Master (UID: ${cred.user.uid}) กรุณาเพิ่ม UID นี้ในคอลเลกชัน admins บน Firebase Console`
        );
      }
      notifyFirebaseAuth(profile, true);
      return profile;
    } catch (err) {
      throw mapFirebaseAuthError(err);
    } finally {
      explicitSignInCount -= 1;
    }
  },

  async signOut(): Promise<void> {
    if (!isFirebaseConfigured || !auth) {
      localStorage.removeItem(LOCAL_MASTER_KEY);
      notifyLocalAuth();
      return;
    }
    await signOut(auth);
  },

  setLocalDemoMaster(enabled: boolean): void {
    if (enabled) {
      localStorage.setItem(LOCAL_MASTER_KEY, 'true');
    } else {
      localStorage.removeItem(LOCAL_MASTER_KEY);
    }
    notifyLocalAuth();
  },
};
