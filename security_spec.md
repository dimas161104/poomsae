# Security Specification (Phase 0 — Payload-First Security TDD)

## 1. Data Invariants

1. **Default-Deny Safety Net**: Every unspecified path under `/databases/{database}/documents` is denied for all reads and writes.
2. **Verified Bootstrapped Admin & Trusted DB Roles**: Admin status is granted ONLY to the bootstrapped verified owner (`pranowo.tfc@gmail.com` with `email_verified == true`) or UIDs present in `/admins/{uid}`. Staff roles (`operator`, `juri`, `media`) are read exclusively from `/staff/{uid}` and NEVER from client-supplied claims.
3. **No Self-Assigned Privileges**: A user registering their own `/staff/{uid}` profile may ONLY create it with `role == 'viewer'`, and may NEVER modify `role` or `assigned_arena`.
4. **PII & Credential Isolation**: `/staff/{uid}`, `/users/{userId}`, and `/judges/{judgeId}` contain emails and access PINs. Non-admins are forbidden from reading `/users`, `/judges`, or another user's `/staff/{uid}`.
5. **Relational Integrity on Match Creation**: Every match in `/matches/{matchId}` MUST reference an existing athlete document at `/athletes/$(incoming().athlete_id)` (`exists(...)` or `existsAfter(...)`).
6. **Tiered Action-Based Match Updates & Terminal State Locking**:
   - Once a match reaches `'selesai'` or `'dibatalkan'`, non-admin updates (operator or judge) are strictly blocked.
   - Operators may ONLY modify flow fields (`status`, `is_current`, `active_form`, `operator_notes`, `started_at`, `completed_at`, `updated_at`, `updatedAt`) and require a verified Google account.
   - Judges may ONLY modify scoring fields (`scores`, `final_score`, `form1_final_score`, `form2_final_score`, `speed_kick_total_points`, `updated_at`, `updatedAt`) and require either a verified Google account OR an active `/judge_sessions/{uid}` backed by an `'active'` `/judge_credentials/{credKey}` record.
   - Admins retain an override to correct terminal match states.
7. **Judge Code + PIN Zero-Leak Credential Model**:
   - `/judge_credentials/{credKey}` is keyed by the 64-char SHA-256 hash of `UPPERCASE(judge_code):pin`, stores zero raw PINs or PII, denies `list` unconditionally, and is writable only by Admins.
   - `/judge_sessions/{uid}` can only be created/updated by `request.auth.uid == uid` when `incoming().cred_key` references an existing `'active'` `/judge_credentials/{credKey}` matching `judge_id` and `judge_code`.
   - Deactivating or changing a judge's PIN immediately revokes their `/matches` Tier 3 scoring access synchronously via the Master Gate.
8. **Admin & Operator Username/Email + PIN Zero-Leak Model**:
   - `/staff_credentials/{credKey}` is keyed by the 64-char SHA-256 hash of `poomsae-staff-v1:lowercase(identifier):pin`, stores zero raw PINs, denies `list` unconditionally, and is writable only by Admins.
   - `/staff_sessions/{uid}` can only be created/updated by `request.auth.uid == uid` when `incoming().cred_key` references an existing `'active'` `/staff_credentials/{credKey}` matching BOTH `user_id` AND `role` (strictly preventing Operators from escalating to `'admin'`).
   - Deactivating an Admin/Operator or rotating their PIN immediately revokes their session synchronously via the Master Gate.
   - Writes to `/admins/{adminUid}` remain strictly restricted to Google-verified Admins.
9. **Temporal & Structural Integrity**: All `createdAt`/`updatedAt` timestamps MUST equal `request.time`, `createdAt` is immutable on update, all document IDs match `^[a-zA-Z0-9_\-]+$` (<= 128 chars), every string has explicit `.size()` bounds, and every array has explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads

1. **Unverified Admin Email Spoof**: Request with `email: 'pranowo.tfc@gmail.com'` and `email_verified: false` attempting to update `/tournaments/settings`. -> `PERMISSION_DENIED`.
2. **Self-Assigned Admin Role on Signup**: New user creating `/staff/{uid}` with `role: 'admin'`. -> `PERMISSION_DENIED`.
3. **Staff Role Escalation on Update**: Existing `viewer` updating `/staff/{uid}` with `{ role: 'operator' }`. -> `PERMISSION_DENIED`.
4. **Cross-User PII Read**: Authenticated user A reading `/staff/{uidB}` or `/users/u1`. -> `PERMISSION_DENIED`.
5. **Judge & Staff PIN Read Leak Attempt**: Non-admin authenticated user reading `/judges/j1`, listing `/judge_credentials`, or listing `/staff_credentials`. -> `PERMISSION_DENIED`.
6. **Shadow Field Injection on Athlete**: Admin creating `/athletes/ath-99` with an extra ghost field `{ isSuperVerified: true }`. -> `PERMISSION_DENIED`.
7. **ID Poisoning Attack**: Admin attempting to write `/athletes/` with a 200-char or invalid-character ID (`bad id!$%`). -> `PERMISSION_DENIED`.
8. **Orphan Match Creation**: Operator creating `/matches/match-999` referencing non-existent `athlete_id: 'ghost-athlete'`. -> `PERMISSION_DENIED`.
9. **Anonymous Judge Altering Match Status (Privilege Crossing)**: Anonymous judge session updating `/matches/match-101` with `{ status: 'selesai' }`. -> `PERMISSION_DENIED`.
10. **Terminal State Mutation**: Judge or Operator modifying `/matches/match-101` after `status == 'selesai'`. -> `PERMISSION_DENIED`.
11. **Value Poisoning on Score**: Judge updating `final_score` on `/matches/match-101` with a string `"99999"` instead of a valid number `0..1000`. -> `PERMISSION_DENIED`.
12. **Forged Anonymous Judge/Staff Session or Role Escalation**: Anonymous user creating `/judge_sessions/{uid}` or `/staff_sessions/{uid}` with a bogus `cred_key`, or an Operator credential attempting to bind `/staff_sessions/{uid}` with `role: 'admin'`. -> `PERMISSION_DENIED`.
