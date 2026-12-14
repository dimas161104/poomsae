/**
 * Phase 0 Security Rules Verification Specification (Dirty Dozen Test Matrix).
 * Run with Firebase Emulator Suite (`@firebase/rules-unit-testing`) when testing locally.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  actor: 'anonymous' | 'unverified_admin' | 'viewer' | 'juri' | 'operator' | 'admin';
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unverified Admin Email Spoof on /tournaments/settings',
    actor: 'unverified_admin',
    operation: 'update',
    path: '/tournaments/settings',
    payload: { name: 'Hijacked Event' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Self-Assigned Admin Role on /staff/{uid} create',
    actor: 'viewer',
    operation: 'create',
    path: '/staff/viewer-uid',
    payload: { uid: 'viewer-uid', displayName: 'Evil', email: 'evil@example.com', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Self Role Escalation on /staff/{uid} update',
    actor: 'viewer',
    operation: 'update',
    path: '/staff/viewer-uid',
    payload: { role: 'operator' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Cross-User PII Read on /users/u1',
    actor: 'viewer',
    operation: 'get',
    path: '/users/u1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Judge PIN Read Leak on /judges/j1',
    actor: 'viewer',
    operation: 'get',
    path: '/judges/j1',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Shadow Field Injection on /athletes/ath-99',
    actor: 'admin',
    operation: 'create',
    path: '/athletes/ath-99',
    payload: { id: 'ath-99', name: 'Test', ghostField: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning on /athletes/{badId}',
    actor: 'admin',
    operation: 'create',
    path: '/athletes/invalid id with spaces!$%',
    payload: { id: 'invalid id with spaces!$%', name: 'Poison' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Orphan Match Referencing Missing Athlete',
    actor: 'operator',
    operation: 'create',
    path: '/matches/match-orphan',
    payload: { id: 'match-orphan', athlete_id: 'non-existent-athlete', arena_code: 'A' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Judge Attempting to Mutate Match Status',
    actor: 'juri',
    operation: 'update',
    path: '/matches/match-101',
    payload: { status: 'selesai' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Terminal State Mutation on Completed Match by Judge',
    actor: 'juri',
    operation: 'update',
    path: '/matches/match-completed',
    payload: { final_score: 9.999 },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Value Poisoning on Match final_score with String Type',
    actor: 'juri',
    operation: 'update',
    path: '/matches/match-101',
    payload: { final_score: '99999999' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Forged Client Timestamp on Athlete Create',
    actor: 'admin',
    operation: 'create',
    path: '/athletes/ath-forged',
    payload: { id: 'ath-forged', name: 'Forged', createdAt: '1999-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 13,
    name: 'Anonymous Enumeration of /judge_credentials',
    actor: 'anonymous',
    operation: 'list',
    path: '/judge_credentials',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 14,
    name: 'Forged Anonymous /judge_sessions/{uid} Without Valid Credential Key',
    actor: 'anonymous',
    operation: 'create',
    path: '/judge_sessions/anon-uid-1',
    payload: { uid: 'anon-uid-1', cred_key: '00000000000000000000000000000000', judge_id: 'j1', judge_code: 'J-2025-001' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 15,
    name: 'Anonymous Enumeration of /staff_credentials',
    actor: 'anonymous',
    operation: 'list',
    path: '/staff_credentials',
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 16,
    name: 'Operator Credential Attempting Admin Role Escalation in /staff_sessions/{uid}',
    actor: 'operator',
    operation: 'create',
    path: '/staff_sessions/anon-op-1',
    payload: { uid: 'anon-op-1', cred_key: 'operator-cred-hash-placeholder-0001', user_id: 'u2', identifier: 'operator_a', name: 'Operator A', role: 'admin' },
    expected: 'PERMISSION_DENIED',
  },
];
