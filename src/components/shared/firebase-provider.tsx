'use client';

import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import {
  onAuthStateChanged,
  signInWithPopup,
  signInAnonymously,
  signOut,
  type User as FirebaseUser,
} from 'firebase/auth';
import { doc, getDoc, setDoc, updateDoc, deleteDoc, serverTimestamp } from 'firebase/firestore';
import { auth, db, googleProvider, BOOTSTRAPPED_ADMIN_EMAIL } from '@/lib/firebase';
import { handleFirestoreError, OperationType } from '@/lib/firestore-errors';
import { dbService } from '@/lib/db-service';
import {
  hashJudgeCredential,
  hashStaffCredential,
  normalizeJudgeCode,
  normalizeJudgePosition,
  normalizeStaffIdentifier,
  type JudgeSessionRecord,
  type StaffCredentialRole,
  type StaffSessionRecord,
} from '@/lib/judge-auth';
import type { ArenaCode } from '@/lib/utils';

export type StaffRole = 'viewer' | 'media' | 'juri' | 'operator' | 'admin';

export interface JudgePinSignInResult {
  ok: boolean;
  error?: string;
  judgeName?: string;
  judgeCode?: string;
  position?: string;
  arena?: ArenaCode;
}

export interface StaffPinSignInResult {
  ok: boolean;
  error?: string;
  name?: string;
  identifier?: string;
  role?: StaffCredentialRole;
  assignedArena?: ArenaCode | null;
}

interface FirebaseContextValue {
  user: FirebaseUser | null;
  authReady: boolean;
  staffRole: StaffRole;
  isAdminUser: boolean;
  judgeSession: JudgeSessionRecord | null;
  staffSession: StaffSessionRecord | null;
  isJudgeCloudSynced: boolean;
  isStaffCloudSynced: boolean;
  authLoading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<FirebaseUser | null>;
  signInJudgeWithCodePin: (
    judgeCode: string,
    pin: string,
    arena: ArenaCode,
    position: string
  ) => Promise<JudgePinSignInResult>;
  signInStaffWithCredentials: (
    identifier: string,
    pin: string,
    requiredRole?: StaffCredentialRole,
    arenaOverride?: ArenaCode
  ) => Promise<StaffPinSignInResult>;
  signOutFirebase: () => Promise<void>;
}

const FirebaseContext = createContext<FirebaseContextValue>({
  user: null,
  authReady: false,
  staffRole: 'viewer',
  isAdminUser: false,
  judgeSession: null,
  staffSession: null,
  isJudgeCloudSynced: false,
  isStaffCloudSynced: false,
  authLoading: false,
  authError: null,
  signInWithGoogle: async () => null,
  signInJudgeWithCodePin: async () => ({ ok: false, error: 'Auth belum siap.' }),
  signInStaffWithCredentials: async () => ({ ok: false, error: 'Auth belum siap.' }),
  signOutFirebase: async () => {},
});

class FirebaseErrorBoundary extends React.Component<
  { children: React.ReactNode },
  { hasError: boolean; message: string }
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error) {
    return { hasError: true, message: error.message || 'Terjadi kesalahan pada aplikasi.' };
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#F7F7FB] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white rounded-2xl shadow-lg border border-red-200 p-6 space-y-4">
            <h2 className="text-lg font-black text-[#C8102E]">Gangguan Sinkronisasi Firebase</h2>
            <p className="text-xs text-gray-600 break-words">{this.state.message}</p>
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '' })}
              className="px-4 py-2 rounded-xl bg-[#C8102E] text-white text-xs font-bold cursor-pointer"
            >
              Coba Lagi
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export function FirebaseProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [staffRole, setStaffRole] = useState<StaffRole>('viewer');
  const [isAdminUser, setIsAdminUser] = useState(false);
  const [judgeSession, setJudgeSession] = useState<JudgeSessionRecord | null>(null);
  const [staffSession, setStaffSession] = useState<StaffSessionRecord | null>(null);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const inFlightSyncRef = useRef<{ key: string; promise: Promise<void> } | null>(null);

  const runSyncUserProfile = useCallback(async (firebaseUser: FirebaseUser | null) => {
    if (!firebaseUser) {
      setStaffRole('viewer');
      setIsAdminUser(false);
      setJudgeSession(null);
      setStaffSession(null);
      dbService.setAuthContext(null, false, 'viewer', false, false);
      return;
    }

    // Anonymous Firebase Auth session: restore verified Staff (Admin/Operator) or Judge session if active
    if (firebaseUser.isAnonymous || !firebaseUser.emailVerified) {
      let activeStaffSession: StaffSessionRecord | null = null;
      try {
        const staffSessionSnap = await getDoc(doc(db, 'staff_sessions', firebaseUser.uid));
        if (staffSessionSnap.exists()) {
          const sData = staffSessionSnap.data();
          if (typeof sData.cred_key === 'string' && sData.cred_key.length >= 16) {
            const credSnap = await getDoc(doc(db, 'staff_credentials', sData.cred_key));
            if (credSnap.exists()) {
              const credData = credSnap.data();
              const validRole: StaffCredentialRole | null =
                credData.role === 'admin'
                  ? 'admin'
                  : credData.role === 'operator'
                    ? 'operator'
                    : null;
              if (credData.status === 'active' && validRole && credData.role === sData.role) {
                activeStaffSession = {
                  uid: firebaseUser.uid,
                  cred_key: String(sData.cred_key),
                  user_id: String(sData.user_id),
                  identifier: String(sData.identifier),
                  name: String(sData.name || credData.name || 'Staf'),
                  role: validRole,
                  assigned_arena:
                    typeof sData.assigned_arena === 'string' && ['A', 'B', 'C', 'D'].includes(sData.assigned_arena)
                      ? (sData.assigned_arena as ArenaCode)
                      : null,
                };
              }
            }
          }
        }
      } catch (err) {
        console.warn('Staff session restore notice:', err);
      }

      let activeJudgeSession: JudgeSessionRecord | null = null;
      try {
        const sessionSnap = await getDoc(doc(db, 'judge_sessions', firebaseUser.uid));
        if (sessionSnap.exists()) {
          const sData = sessionSnap.data();
          if (typeof sData.cred_key === 'string' && sData.cred_key.length >= 16) {
            const credSnap = await getDoc(doc(db, 'judge_credentials', sData.cred_key));
            if (credSnap.exists() && credSnap.data().status === 'active') {
              activeJudgeSession = {
                uid: firebaseUser.uid,
                cred_key: String(sData.cred_key),
                judge_id: String(sData.judge_id),
                judge_code: String(sData.judge_code),
                judge_name: String(sData.judge_name),
                arena: (['A', 'B', 'C', 'D'].includes(sData.arena) ? sData.arena : 'A') as ArenaCode,
                position: normalizeJudgePosition(String(sData.position || 'J1')),
              };
            }
          }
        }
      } catch (err) {
        console.warn('Judge session restore notice:', err);
      }

      if (activeStaffSession) {
        const isStaffAdmin = activeStaffSession.role === 'admin';
        setIsAdminUser(isStaffAdmin);
        setStaffRole(activeStaffSession.role);
        setStaffSession(activeStaffSession);
        setJudgeSession(activeJudgeSession);
        dbService.setAuthContext(
          firebaseUser,
          isStaffAdmin,
          activeStaffSession.role,
          Boolean(activeJudgeSession),
          true
        );
        if (activeJudgeSession) {
          void dbService.reportActiveJudgeToRoster(
            activeJudgeSession.arena,
            activeJudgeSession.position,
            activeJudgeSession.judge_name
          );
        }
        return;
      }

      const resolvedRole: StaffRole = activeJudgeSession ? 'juri' : 'viewer';
      setIsAdminUser(false);
      setStaffRole(resolvedRole);
      setStaffSession(null);
      setJudgeSession(activeJudgeSession);
      dbService.setAuthContext(firebaseUser, false, resolvedRole, Boolean(activeJudgeSession), false);
      if (activeJudgeSession) {
        void dbService.reportActiveJudgeToRoster(
          activeJudgeSession.arena,
          activeJudgeSession.position,
          activeJudgeSession.judge_name
        );
      }
      return;
    }

    const bootstrappedAdmin =
      Boolean(firebaseUser.emailVerified) &&
      firebaseUser.email?.toLowerCase() === BOOTSTRAPPED_ADMIN_EMAIL.toLowerCase();

    let resolvedAdmin = bootstrappedAdmin;
    let resolvedRole: StaffRole = bootstrappedAdmin ? 'admin' : 'viewer';

    try {
      const staffPath = `staff/${firebaseUser.uid}`;
      const staffRef = doc(db, 'staff', firebaseUser.uid);
      const staffSnap = await getDoc(staffRef);

      if (staffSnap.exists()) {
        const data = staffSnap.data();
        if (
          data.role === 'admin' ||
          data.role === 'operator' ||
          data.role === 'juri' ||
          data.role === 'media' ||
          data.role === 'viewer'
        ) {
          resolvedRole = bootstrappedAdmin ? 'admin' : data.role;
        }
      } else if (firebaseUser.email && firebaseUser.emailVerified) {
        const displayName = (firebaseUser.displayName || firebaseUser.email.split('@')[0] || 'User').slice(0, 120);
        try {
          await setDoc(staffRef, {
            uid: firebaseUser.uid,
            displayName,
            email: firebaseUser.email.slice(0, 200),
            role: bootstrappedAdmin ? 'admin' : 'viewer',
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (createErr) {
          // Handle concurrent tab/call creation race cleanly before reporting an error
          let alreadyCreated = false;
          try {
            const recheckSnap = await getDoc(staffRef);
            if (recheckSnap.exists()) {
              alreadyCreated = true;
              const recheckRole = recheckSnap.data().role;
              if (
                recheckRole === 'admin' ||
                recheckRole === 'operator' ||
                recheckRole === 'juri' ||
                recheckRole === 'media' ||
                recheckRole === 'viewer'
              ) {
                resolvedRole = bootstrappedAdmin ? 'admin' : recheckRole;
              }
            }
          } catch {
            // Fall through to report the original create error
          }
          if (!alreadyCreated) {
            handleFirestoreError(createErr, OperationType.CREATE, staffPath);
          }
        }
      }

      if (!resolvedAdmin) {
        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        if (adminSnap.exists()) {
          resolvedAdmin = true;
          resolvedRole = 'admin';
        }
      }
    } catch (err) {
      console.warn('Staff profile sync notice:', err);
    }

    setIsAdminUser(resolvedAdmin);
    setStaffRole(resolvedRole);
    setJudgeSession(null);
    setStaffSession(null);
    dbService.setAuthContext(firebaseUser, resolvedAdmin, resolvedRole, false, false);
  }, []);

  const syncUserProfile = useCallback(
    async (firebaseUser: FirebaseUser | null) => {
      const syncKey = firebaseUser
        ? `${firebaseUser.uid}:${firebaseUser.isAnonymous ? 'anon' : 'std'}:${firebaseUser.emailVerified ? 'v' : 'u'}`
        : 'signed-out';

      if (inFlightSyncRef.current && inFlightSyncRef.current.key === syncKey) {
        return inFlightSyncRef.current.promise;
      }

      const promise = runSyncUserProfile(firebaseUser).finally(() => {
        if (inFlightSyncRef.current?.promise === promise) {
          inFlightSyncRef.current = null;
        }
      });

      inFlightSyncRef.current = { key: syncKey, promise };
      return promise;
    },
    [runSyncUserProfile]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      await syncUserProfile(firebaseUser);
      setAuthReady(true);
    });
    return () => unsubscribe();
  }, [syncUserProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthLoading(true);
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleProvider);
      await syncUserProfile(result.user);
      return result.user;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Gagal masuk dengan Google.';
      setAuthError(message);
      return null;
    } finally {
      setAuthLoading(false);
    }
  }, [syncUserProfile]);

  const ensureSignedInAnonymousOrCurrent = useCallback(async (): Promise<{
    user: FirebaseUser | null;
    error?: string;
  }> => {
    let activeUser = auth.currentUser;
    if (!activeUser) {
      try {
        const anonResult = await signInAnonymously(auth);
        activeUser = anonResult.user;
        setUser(activeUser);
      } catch (anonErr) {
        const errCode = (anonErr as { code?: string })?.code || '';
        if (
          errCode === 'auth/admin-restricted-operation' ||
          errCode === 'auth/operation-not-allowed'
        ) {
          const msg =
            'Login Anonim (Anonymous Sign-in) belum diaktifkan di Firebase Console. Minta Super Admin mengaktifkannya di Firebase Console → Authentication → Sign-in method → Anonymous.';
          setAuthError(msg);
          return { user: null, error: msg };
        }
        const msg = anonErr instanceof Error ? anonErr.message : 'Gagal membuat sesi koneksi Firebase.';
        setAuthError(msg);
        return { user: null, error: msg };
      }
    }
    return { user: activeUser };
  }, []);

  const signInJudgeWithCodePin = useCallback(
    async (
      judgeCode: string,
      pin: string,
      arena: ArenaCode,
      position: string
    ): Promise<JudgePinSignInResult> => {
      setAuthLoading(true);
      setAuthError(null);
      const normalizedCode = normalizeJudgeCode(judgeCode);
      const trimmedPin = pin.trim();

      if (!normalizedCode || trimmedPin.length < 4) {
        setAuthLoading(false);
        return { ok: false, error: 'Masukkan Kode Juri dan PIN minimal 4 digit.' };
      }

      try {
        const { user: activeUser, error: authErr } = await ensureSignedInAnonymousOrCurrent();
        if (!activeUser) {
          return { ok: false, error: authErr || 'Gagal membuat sesi koneksi Firebase.' };
        }

        const credKey = hashJudgeCredential(normalizedCode, trimmedPin);
        const credSnap = await getDoc(doc(db, 'judge_credentials', credKey));

        if (!credSnap.exists()) {
          return {
            ok: false,
            error:
              'Kode Juri atau PIN tidak cocok (atau data juri belum disinkronkan oleh Admin di portal Admin → Master Wasit & Juri).',
          };
        }

        const credData = credSnap.data();
        if (credData.status !== 'active') {
          return {
            ok: false,
            error: 'Status akun juri ini sedang nonaktif. Hubungi Admin kejuaraan.',
          };
        }

        const credPositionRaw = String(credData.position || '').trim();
        const credPosition = credPositionRaw ? normalizeJudgePosition(credPositionRaw) : 'J1';
        const validPosition =
          !position || position === 'AUTO'
            ? credPosition
            : normalizeJudgePosition(position);
        const credArena =
          typeof credData.assigned_arena === 'string' && ['A', 'B', 'C', 'D'].includes(credData.assigned_arena)
            ? (credData.assigned_arena as ArenaCode)
            : null;
        const validArena: ArenaCode = (
          ['A', 'B', 'C', 'D'].includes(arena) ? arena : credArena || 'A'
        ) as ArenaCode;
        const sessionRef = doc(db, 'judge_sessions', activeUser.uid);
        const existingSessionSnap = await getDoc(sessionRef);

        const judgeId = String(credData.judge_id);
        const verifiedCode = String(credData.judge_code);
        const judgeName = String(credData.name || `Juri ${verifiedCode}`).slice(0, 120);

        const updatePayload = {
          cred_key: credKey,
          judge_id: judgeId,
          judge_code: verifiedCode,
          judge_name: judgeName,
          arena: validArena,
          position: validPosition,
          updatedAt: serverTimestamp(),
        };
        if (existingSessionSnap.exists()) {
          await updateDoc(sessionRef, updatePayload);
        } else {
          try {
            await setDoc(sessionRef, {
              uid: activeUser.uid,
              ...updatePayload,
              createdAt: serverTimestamp(),
            });
          } catch (createErr) {
            const recheck = await getDoc(sessionRef);
            if (recheck.exists()) {
              await updateDoc(sessionRef, updatePayload);
            } else {
              throw createErr;
            }
          }
        }

        const nextSession: JudgeSessionRecord = {
          uid: activeUser.uid,
          cred_key: credKey,
          judge_id: judgeId,
          judge_code: verifiedCode,
          judge_name: judgeName,
          arena: validArena,
          position: validPosition,
        };

        const keepAdmin = Boolean((activeUser.emailVerified && isAdminUser) || staffSession?.role === 'admin');
        setJudgeSession(nextSession);
        setStaffRole(keepAdmin ? 'admin' : 'juri');
        dbService.setAuthContext(activeUser, keepAdmin, keepAdmin ? 'admin' : 'juri', true, Boolean(staffSession));
        void dbService.reportActiveJudgeToRoster(validArena, validPosition, judgeName);

        return { ok: true, judgeName, judgeCode: verifiedCode, position: validPosition, arena: validArena };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memverifikasi Kode Juri & PIN.';
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthLoading(false);
      }
    },
    [ensureSignedInAnonymousOrCurrent, isAdminUser, staffSession]
  );

  const signInStaffWithCredentials = useCallback(
    async (
      identifier: string,
      pin: string,
      requiredRole?: StaffCredentialRole,
      arenaOverride?: ArenaCode
    ): Promise<StaffPinSignInResult> => {
      setAuthLoading(true);
      setAuthError(null);
      const normalizedId = normalizeStaffIdentifier(identifier);
      const trimmedPin = pin.trim();

      if (!normalizedId || trimmedPin.length < 4) {
        setAuthLoading(false);
        return { ok: false, error: 'Masukkan Username/Email dan PIN minimal 4 karakter.' };
      }

      try {
        const { user: activeUser, error: authErr } = await ensureSignedInAnonymousOrCurrent();
        if (!activeUser) {
          return { ok: false, error: authErr || 'Gagal membuat sesi koneksi Firebase.' };
        }

        const credKey = hashStaffCredential(normalizedId, trimmedPin);
        const credSnap = await getDoc(doc(db, 'staff_credentials', credKey));

        if (!credSnap.exists()) {
          return {
            ok: false,
            error:
              'Username/Email atau PIN tidak cocok (atau Super Admin belum menyinkronkan akun Admin/Operator ke Firebase di portal Admin → Master Wasit & User).',
          };
        }

        const credData = credSnap.data();
        if (credData.status !== 'active') {
          return {
            ok: false,
            error: 'Status akun staf ini sedang nonaktif. Hubungi Super Admin kejuaraan.',
          };
        }

        const credRole: StaffCredentialRole | null =
          credData.role === 'admin'
            ? 'admin'
            : credData.role === 'operator'
              ? 'operator'
              : null;

        if (!credRole) {
          return { ok: false, error: 'Peran akun staf tidak valid.' };
        }

        if (requiredRole === 'admin' && credRole !== 'admin') {
          return {
            ok: false,
            error: 'Akun ini berstatus Operator dan tidak memiliki hak akses portal Admin.',
          };
        }

        const resolvedArena: ArenaCode | null =
          arenaOverride && ['A', 'B', 'C', 'D'].includes(arenaOverride)
            ? arenaOverride
            : typeof credData.assigned_arena === 'string' && ['A', 'B', 'C', 'D'].includes(credData.assigned_arena)
              ? (credData.assigned_arena as ArenaCode)
              : null;

        const sessionRef = doc(db, 'staff_sessions', activeUser.uid);
        const existingSessionSnap = await getDoc(sessionRef);

        const userId = String(credData.user_id);
        const verifiedIdentifier = String(credData.identifier || normalizedId).slice(0, 200);
        const staffName = String(credData.name || 'Staf Kejuaraan').slice(0, 120);

        const updatePayload = {
          cred_key: credKey,
          user_id: userId,
          identifier: verifiedIdentifier,
          name: staffName,
          role: credRole,
          assigned_arena: resolvedArena,
          updatedAt: serverTimestamp(),
        };
        if (existingSessionSnap.exists()) {
          await updateDoc(sessionRef, updatePayload);
        } else {
          try {
            await setDoc(sessionRef, {
              uid: activeUser.uid,
              ...updatePayload,
              createdAt: serverTimestamp(),
            });
          } catch (createErr) {
            const recheck = await getDoc(sessionRef);
            if (recheck.exists()) {
              await updateDoc(sessionRef, updatePayload);
            } else {
              throw createErr;
            }
          }
        }

        const nextSession: StaffSessionRecord = {
          uid: activeUser.uid,
          cred_key: credKey,
          user_id: userId,
          identifier: verifiedIdentifier,
          name: staffName,
          role: credRole,
          assigned_arena: resolvedArena,
        };

        const nextIsAdmin = credRole === 'admin' || Boolean(activeUser.emailVerified && isAdminUser);
        setStaffSession(nextSession);
        setIsAdminUser(nextIsAdmin);
        setStaffRole(nextIsAdmin ? 'admin' : 'operator');
        dbService.setAuthContext(
          activeUser,
          nextIsAdmin,
          nextIsAdmin ? 'admin' : 'operator',
          Boolean(judgeSession),
          true
        );

        return {
          ok: true,
          name: staffName,
          identifier: verifiedIdentifier,
          role: credRole,
          assignedArena: resolvedArena,
        };
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Gagal memverifikasi Username & PIN staf.';
        setAuthError(message);
        return { ok: false, error: message };
      } finally {
        setAuthLoading(false);
      }
    },
    [ensureSignedInAnonymousOrCurrent, isAdminUser, judgeSession]
  );

  const signOutFirebase = useCallback(async () => {
    try {
      const currentUid = auth.currentUser?.uid;
      if (currentUid && judgeSession) {
        try {
          await deleteDoc(doc(db, 'judge_sessions', currentUid));
        } catch {
          // Ignore cleanup errors on sign out
        }
      }
      if (currentUid && staffSession) {
        try {
          await deleteDoc(doc(db, 'staff_sessions', currentUid));
        } catch {
          // Ignore cleanup errors on sign out
        }
      }
      await signOut(auth);
      setUser(null);
      setStaffRole('viewer');
      setIsAdminUser(false);
      setJudgeSession(null);
      setStaffSession(null);
      dbService.setAuthContext(null, false, 'viewer', false, false);
    } catch (err) {
      console.error('Sign out failed:', err);
    }
  }, [judgeSession, staffSession]);

  const isJudgeCloudSynced = Boolean(user && (user.emailVerified || judgeSession || staffSession));
  const isStaffCloudSynced = Boolean(user && (user.emailVerified || staffSession));

  return (
    <FirebaseErrorBoundary>
      <FirebaseContext.Provider
        value={{
          user,
          authReady,
          staffRole,
          isAdminUser,
          judgeSession,
          staffSession,
          isJudgeCloudSynced,
          isStaffCloudSynced,
          authLoading,
          authError,
          signInWithGoogle,
          signInJudgeWithCodePin,
          signInStaffWithCredentials,
          signOutFirebase,
        }}
      >
        {children}
      </FirebaseContext.Provider>
    </FirebaseErrorBoundary>
  );
}

export function useFirebaseAuth() {
  return useContext(FirebaseContext);
}
