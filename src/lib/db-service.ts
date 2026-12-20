import { db, isFirebaseConfigured } from './firebase';
import { handleFirestoreError, OperationType } from './firestore-errors';
import type { User as FirebaseUser } from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  deleteDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  limit,
  writeBatch,
  runTransaction,
  serverTimestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  hashJudgeCredential,
  hashStaffCredential,
  normalizeJudgeCode,
  normalizeJudgePosition,
  normalizeStaffIdentifier,
} from './judge-auth';

export interface FirebaseStaffProfile {
  uid: string;
  displayName: string;
  email: string;
  role: 'viewer' | 'media' | 'juri' | 'operator' | 'admin';
  assigned_arena: string | null;
}

export interface JudgeScoreSubmitResult {
  ok: boolean;
  syncedToCloud: boolean;
  error?: string;
}
import {
  TournamentSettings,
  User,
  Judge,
  Athlete,
  Match,
  ScoreDetail,
  SpeedKickScoreDetail,
  BracketDrawing,
} from '@/types/database';
import {
  calculateMatchFinalScore,
  calculateSpeedKickJudgePoints,
  getRequiredFormsCount,
  mergeTournamentSettingsWithDefaults,
  normalizeJudgeScoreDetail,
  resolveAthletePoomsaeNames,
  resolveSpeedKickPointConfig,
} from './bracket-logic';

// Initial Default Tournament Settings
export const DEFAULT_SETTINGS: TournamentSettings = {
  id: 'tournament-settings-main',
  name: 'Kejuaraan Nasional Taekwondo Poomsae & Speed Kicking 2025',
  arena_count: 3,
  arena_names: ['Lapangan A', 'Lapangan B', 'Lapangan C'],
  judges_per_session: 3, // Default 3 judges (+1 backup)
  has_backup_judge: true,
  forms_count: 2, // Default 2 forms
  speed_kick_punch_point: 1.0,
  speed_kick_body_point: 1.0,
  speed_kick_head_point: 2.0,
  speed_kick_spin_head_point: 2.0,
  minor_deduction: 0.10,
  major_deduction: 0.30,
  gamjeom_penalty: 0.30,
  accuracy_base: 4.00,
  presentation_max: 6.00,
  presentation_component_min: 0.50,
  presentation_component_max: 2.00,
  presentation_step: 0.05,
  cutoff_high_low: true,
  location: 'GOR POPKI Cibubur, Jakarta Timur',
  start_date: '2025-11-20',
  end_date: '2025-11-22',
  organizer: 'Pengurus Besar Taekwondo Indonesia (PBTI)',
  updated_at: new Date().toISOString(),
};

// Initial Default Users
export const DEFAULT_USERS: User[] = [
  { id: 'u1', name: 'PBTI Super Admin', email: 'admin@pbti-poomsae.id', username: 'admin', pin: 'admin123', role: 'admin', status: 'active', created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'u2', name: 'Operator Lapangan A', email: 'op.a@pbti-poomsae.id', username: 'operator_a', pin: 'op1234', role: 'operator', assigned_arena: 'A', status: 'active', created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'u3', name: 'Operator Lapangan B', email: 'op.b@pbti-poomsae.id', username: 'operator_b', pin: 'op1234', role: 'operator', assigned_arena: 'B', status: 'active', created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'u4', name: 'Operator Lapangan C', email: 'op.c@pbti-poomsae.id', username: 'operator_c', pin: 'op1234', role: 'operator', assigned_arena: 'C', status: 'active', created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'u5', name: 'Display Proyektor Arena A', email: 'media.a@pbti-poomsae.id', username: 'media_a', pin: 'media123', role: 'media', assigned_arena: 'A', status: 'active', created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
];

// Initial Default Judges
export const DEFAULT_JUDGES: Judge[] = [
  { id: 'j1', name: 'Bambang Sudibyo', judge_code: 'J-2025-001', pin: '112233', rank: 'Wasit Nasional 1', organization: 'Pengprov DKI Jakarta', assigned_arena: 'A', position: 'J1', is_backup: false, status: 'active', is_online: true, last_ping: null, created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'j2', name: 'Liem Wen Hao', judge_code: 'J-2025-002', pin: '223344', rank: 'Wasit Nasional 1', organization: 'Pengprov Jawa Barat', assigned_arena: 'A', position: 'J2', is_backup: false, status: 'active', is_online: true, last_ping: null, created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'j3', name: 'Eko Prasetyo', judge_code: 'J-2025-003', pin: '364758', rank: 'Wasit Internasional (IR)', organization: 'Pengprov Jawa Tengah', assigned_arena: 'A', position: 'J3', is_backup: false, status: 'active', is_online: true, last_ping: null, created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'j4', name: 'Nuraini Rahmawati', judge_code: 'J-2025-004', pin: '445566', rank: 'Wasit Nasional 2', organization: 'Pengprov Jawa Timur', assigned_arena: 'A', position: 'J4', is_backup: false, status: 'active', is_online: true, last_ping: null, created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'j5', name: 'Hendra Gunawan', judge_code: 'J-2025-005', pin: '556677', rank: 'Wasit Nasional 2', organization: 'Pengprov Bali', assigned_arena: 'A', position: 'J5', is_backup: false, status: 'active', is_online: true, last_ping: null, created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
  { id: 'j6', name: 'Agus Salim (Technical Delegate)', judge_code: 'J-2025-006', pin: '667788', rank: 'Wasit Nasional 2', organization: 'Pengprov Banten', assigned_arena: 'A', position: 'cadangan', is_backup: true, status: 'active', is_online: false, last_ping: null, created_at: '2025-11-01T00:00:00.000Z', updated_at: '2025-11-01T00:00:00.000Z' },
];

// Initial Default Athletes (Cabang Lomba: Poomsae & Speed Kicking)
export const DEFAULT_ATHLETES: Athlete[] = [
  {
    id: 'ath-1',
    name: 'Ahmad Zaki Kurniawan',
    athlete2_name: null,
    initials: 'AZK',
    category_id: 'cat-poomsae-prestasi',
    category_name: 'Poomsae Recognized Senior Putra Prestasi Individu',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    contingent: 'Pengprov DKI Jakarta',
    province: 'DKI Jakarta',
    age_group: 'Senior',
    gender: 'Putra',
    dan_level: 'Dan III',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    youtube_url_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Berkas KTA & sertifikat Dan valid (Poomsae)',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-2',
    name: 'Rayhan Bagus Pratama',
    athlete2_name: null,
    initials: 'RBP',
    category_id: 'cat-poomsae-prestasi',
    category_name: 'Poomsae Recognized Senior Putra Prestasi Individu',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    contingent: 'Pengcab Jawa Barat',
    province: 'Jawa Barat',
    age_group: 'Senior',
    gender: 'Putra',
    dan_level: 'Dan II',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    youtube_url_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Lolos verifikasi berkas (Poomsae)',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-3',
    name: 'Muhammad Dimas Satria',
    athlete2_name: null,
    initials: 'MDS',
    category_id: 'cat-poomsae-prestasi',
    category_name: 'Poomsae Recognized Senior Putra Prestasi Individu',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    contingent: 'Pengprov Jawa Tengah',
    province: 'Jawa Tengah',
    age_group: 'Senior',
    gender: 'Putra',
    dan_level: 'Dan II',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    youtube_url_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Lolos verifikasi berkas (Poomsae)',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-4',
    name: 'Siti Aisyah',
    athlete2_name: 'Budi Darmawan',
    initials: 'SA-BD',
    category_id: 'cat-poomsae-festival',
    category_name: 'Poomsae Recognized Junior Campuran Pemula Pair',
    category_type: 'festival',
    level: 'pemula',
    participation_type: 'pair',
    contingent: 'Dojang Garuda Putera',
    province: 'DI Yogyakarta',
    age_group: 'Junior',
    gender: 'Campuran',
    dan_level: 'Geup 1 & Geup 2',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Poomsae Pair Pemula terverifikasi lengkap',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-5',
    name: 'Kevin Pratama Sanjaya',
    athlete2_name: null,
    initials: 'KPS',
    category_id: 'cat-speed_kick',
    category_name: 'Speed Kicking Cadet Putra',
    category_type: 'speed_kick',
    level: null,
    participation_type: 'individu',
    contingent: 'Klub Taekwondo Mahameru',
    province: 'Bali',
    age_group: 'Cadet',
    gender: 'Putra',
    dan_level: 'Geup 3',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Speed Kicking terverifikasi',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-6',
    name: 'Fajar Alfian',
    athlete2_name: null,
    initials: 'FA',
    category_id: 'cat-speed_kick',
    category_name: 'Speed Kicking Senior Putra',
    category_type: 'speed_kick',
    level: null,
    participation_type: 'individu',
    contingent: 'Pengcab Jakarta Selatan',
    province: 'DKI Jakarta',
    age_group: 'Senior',
    gender: 'Putra',
    dan_level: 'Dan I',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Speed Kicking terverifikasi',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-7',
    name: 'Nabila Putri Maharani',
    athlete2_name: null,
    initials: 'NPM',
    category_id: 'cat-poomsae-prestasi',
    category_name: 'Poomsae Recognized Junior Putri Prestasi Individu',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    contingent: 'Pengprov Jawa Timur',
    province: 'Jawa Timur',
    age_group: 'Junior',
    gender: 'Putri',
    dan_level: 'Dan I',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    youtube_url_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Poomsae Recognized Junior Putri Prestasi terverifikasi',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'ath-8',
    name: 'Raka Pratama',
    athlete2_name: 'Aulia Rahma',
    initials: 'RP-AR',
    category_id: 'cat-poomsae-prestasi',
    category_name: 'Poomsae Freestyle Senior Campuran Prestasi Pair',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'pair',
    contingent: 'Pengprov DKI Jakarta',
    province: 'DKI Jakarta',
    age_group: 'Senior',
    gender: 'Campuran',
    dan_level: 'Dan II',
    youtube_url: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    youtube_url_2: 'https://youtube.com/watch?v=dQw4w9WgXcQ',
    verification_status: 'terverifikasi',
    verification_notes: 'Poomsae Freestyle Pair Prestasi terverifikasi',
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
];

// Initial Default Matches
export const DEFAULT_MATCHES: Match[] = [
  {
    id: 'match-101',
    match_number: 42,
    arena_code: 'A',
    athlete_id: 'ath-1',
    athlete: DEFAULT_ATHLETES[0],
    category_name: 'Senior Putra Individual Prestasi',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'final',
    forms_count: 2,
    poomsae_1: 'Koryo',
    poomsae_2: 'Taegeuk 8 Jang',
    active_form: 1,
    status: 'aktif',
    is_current: true,
    operator_notes: 'Partai ke-42 sedang berlangsung di Arena A',
    final_score: 8.417,
    form1_final_score: 8.433,
    form2_final_score: 8.400,
    scores: {
      form1_scores: {
        J1: { judge_id: 'j1', judge_position: 'J1', judge_name: 'Bambang Sudibyo', accuracy: 3.90, minor_deductions: 1, major_deductions: 0, speed_power: 1.60, rhythm_tempo: 1.65, expression_energy: 1.55, presentation_total: 4.80, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.70, submitted_at: '2025-11-20T09:15:00.000Z' },
        J2: { judge_id: 'j2', judge_position: 'J2', judge_name: 'Liem Wen Hao', accuracy: 3.80, minor_deductions: 2, major_deductions: 0, speed_power: 1.55, rhythm_tempo: 1.60, expression_energy: 1.50, presentation_total: 4.65, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.45, submitted_at: '2025-11-20T09:15:00.000Z' },
        J3: { judge_id: 'j3', judge_position: 'J3', judge_name: 'Eko Prasetyo', accuracy: 3.70, minor_deductions: 3, major_deductions: 0, speed_power: 1.50, rhythm_tempo: 1.55, expression_energy: 1.40, presentation_total: 4.45, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.15, submitted_at: '2025-11-20T09:15:00.000Z' },
      },
      form2_scores: {
        J1: { judge_id: 'j1', judge_position: 'J1', judge_name: 'Bambang Sudibyo', accuracy: 3.80, minor_deductions: 2, major_deductions: 0, speed_power: 1.60, rhythm_tempo: 1.60, expression_energy: 1.50, presentation_total: 4.70, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.50, submitted_at: '2025-11-20T09:16:00.000Z' },
        J2: { judge_id: 'j2', judge_position: 'J2', judge_name: 'Liem Wen Hao', accuracy: 3.80, minor_deductions: 2, major_deductions: 0, speed_power: 1.55, rhythm_tempo: 1.55, expression_energy: 1.50, presentation_total: 4.60, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.40, submitted_at: '2025-11-20T09:16:00.000Z' },
        J3: { judge_id: 'j3', judge_position: 'J3', judge_name: 'Eko Prasetyo', accuracy: 3.70, minor_deductions: 3, major_deductions: 0, speed_power: 1.50, rhythm_tempo: 1.60, expression_energy: 1.50, presentation_total: 4.60, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.30, submitted_at: '2025-11-20T09:16:00.000Z' },
      },
    },
    started_at: '09:15',
    completed_at: null,
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'match-102',
    match_number: 43,
    arena_code: 'A',
    athlete_id: 'ath-2',
    athlete: DEFAULT_ATHLETES[1],
    category_name: 'Senior Putra Individual Prestasi',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'final',
    forms_count: 2,
    poomsae_1: 'Koryo',
    poomsae_2: 'Taegeuk 8 Jang',
    active_form: 1,
    status: 'menunggu',
    is_current: false,
    operator_notes: 'Menunggu giliran di Arena A',
    final_score: null,
    scores: { form1_scores: {}, form2_scores: {} },
    started_at: null,
    completed_at: null,
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'match-103',
    match_number: 44,
    arena_code: 'A',
    athlete_id: 'ath-3',
    athlete: DEFAULT_ATHLETES[2],
    category_name: 'Senior Putra Individual Prestasi',
    category_type: 'prestasi',
    level: 'prestasi',
    participation_type: 'individu',
    round: 'final',
    forms_count: 2,
    poomsae_1: 'Koryo',
    poomsae_2: 'Taegeuk 8 Jang',
    active_form: 1,
    status: 'menunggu',
    is_current: false,
    operator_notes: 'Menunggu giliran di Arena A',
    final_score: null,
    scores: { form1_scores: {}, form2_scores: {} },
    started_at: null,
    completed_at: null,
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'match-201',
    match_number: 15,
    arena_code: 'B',
    athlete_id: 'ath-4',
    athlete: DEFAULT_ATHLETES[3],
    category_name: 'Junior Campuran Festival Pair',
    category_type: 'festival',
    level: 'pemula',
    participation_type: 'pair',
    round: 'grup',
    group_name: 'Grup A (Pemula)',
    forms_count: 1,
    poomsae_1: 'Taegeuk 4 Jang',
    active_form: 1,
    status: 'aktif',
    is_current: true,
    operator_notes: 'Festival Pair di Arena B',
    final_score: 8.150,
    form1_final_score: 8.150,
    scores: {
      form1_scores: {
        J1: { judge_id: 'j1', judge_position: 'J1', judge_name: 'Bambang Sudibyo', accuracy: 3.70, minor_deductions: 3, major_deductions: 0, speed_power: 1.50, rhythm_tempo: 1.50, expression_energy: 1.45, presentation_total: 4.45, gamjeom_count: 0, gamjeom_penalty: 0, total_score: 8.15, submitted_at: '2025-11-20T09:30:00.000Z' },
      },
      form2_scores: {},
    },
    started_at: '09:30',
    completed_at: null,
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
  {
    id: 'match-301',
    match_number: 8,
    arena_code: 'C',
    athlete_id: 'ath-6',
    athlete: DEFAULT_ATHLETES[5],
    category_name: 'Speed Kicking Senior Putra',
    category_type: 'speed_kick',
    level: null,
    participation_type: 'individu',
    round: 'final',
    forms_count: 1,
    poomsae_1: 'Speed Kick On Target (30 Detik)',
    active_form: 1,
    status: 'aktif',
    is_current: true,
    operator_notes: 'Speed Kicking di Arena C',
    final_score: null,
    speed_kick_total_points: 28,
    scores: { form1_scores: {}, form2_scores: {} },
    started_at: '09:40',
    completed_at: null,
    created_at: '2025-11-01T00:00:00.000Z',
    updated_at: '2025-11-01T00:00:00.000Z',
  },
];

// Defensive payload sanitizers matching firebase-blueprint.json & firestore.rules verbatim
function sanitizeId(raw: string, fallbackPrefix: string): string {
  const cleaned = raw.replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 128);
  return cleaned || `${fallbackPrefix}-${Date.now()}`;
}

function clampString(val: string | null | undefined, maxLen: number): string | null {
  if (val === undefined || val === null) return null;
  return String(val).slice(0, maxLen);
}

function toSettingsPayload(s: TournamentSettings, isCreate: boolean): Record<string, unknown> {
  const base: Record<string, unknown> = {
    name: (s.name || 'Kejuaraan Taekwondo Poomsae').slice(0, 200),
    arena_count: Math.max(1, Math.min(8, Math.round(Number(s.arena_count) || 3))),
    arena_names: (Array.isArray(s.arena_names) && s.arena_names.length > 0 ? s.arena_names : ['Lapangan A', 'Lapangan B', 'Lapangan C'])
      .slice(0, 8)
      .map((n) => String(n).slice(0, 64)),
    judges_per_session: s.judges_per_session === 5 ? 5 : 3,
    has_backup_judge: Boolean(s.has_backup_judge),
    forms_count: s.forms_count === 1 ? 1 : 2,
    ...(() => {
      const skCfg = resolveSpeedKickPointConfig(s);
      return {
        speed_kick_punch_point: skCfg.punchPoint,
        speed_kick_body_point: skCfg.bodyPoint,
        speed_kick_head_point: skCfg.headPoint,
        speed_kick_spin_head_point: skCfg.spinHeadPoint,
      };
    })(),
    minor_deduction: Math.max(0, Math.min(2, Number(s.minor_deduction) || 0.1)),
    major_deduction: Math.max(0, Math.min(2, Number(s.major_deduction) || 0.3)),
    gamjeom_penalty: Math.max(0, Math.min(2, Number(s.gamjeom_penalty) || 0.3)),
    accuracy_base: Math.max(0, Math.min(10, Number(s.accuracy_base) || 4.0)),
    presentation_max: Math.max(0, Math.min(10, Number(s.presentation_max) || 6.0)),
    presentation_component_min: Math.max(0, Math.min(5, Number(s.presentation_component_min) || 0.5)),
    presentation_component_max: Math.max(0, Math.min(5, Number(s.presentation_component_max) || 2.0)),
    presentation_step: Math.max(0.01, Math.min(1, Number(s.presentation_step) || 0.05)),
    cutoff_high_low: Boolean(s.cutoff_high_low),
    location: clampString(s.location, 200),
    start_date: clampString(s.start_date, 32),
    end_date: clampString(s.end_date, 32),
    organizer: clampString(s.organizer, 200),
    updated_at: (s.updated_at || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.id = sanitizeId(s.id || 'tournament-settings-main', 'settings');
    base.createdAt = serverTimestamp();
  }
  return base;
}

function toAthletePayload(a: Athlete, isCreate: boolean): Record<string, unknown> {
  const safeId = sanitizeId(a.id, 'ath');
  const isSpeedKick = a.category_type === 'speed_kick';
  const normalizedLevel = isSpeedKick
    ? null
    : a.level === 'pemula' || a.category_type === 'festival'
      ? 'pemula'
      : 'prestasi';
  const rawForm2Start =
    !isSpeedKick &&
    typeof a.form2_start_seconds === 'number' &&
    Number.isFinite(a.form2_start_seconds) &&
    a.form2_start_seconds > 0
      ? Math.max(0, Math.min(7200, Math.round(a.form2_start_seconds)))
      : null;

  const base: Record<string, unknown> = {
    name: (a.name || 'Atlet').slice(0, 120),
    athlete2_name: isSpeedKick ? null : clampString(a.athlete2_name, 120),
    initials: clampString(a.initials, 16),
    category_id: clampString(a.category_id, 64),
    category_name: clampString(a.category_name, 160),
    idbagan: clampString(a.idbagan, 100),
    category_type: a.category_type,
    level: normalizedLevel,
    participation_type: isSpeedKick ? 'individu' : a.participation_type,
    contingent: clampString(a.contingent, 160),
    province: clampString(a.province, 100),
    age_group: clampString(a.age_group, 64),
    gender: isSpeedKick && a.gender === 'Campuran' ? 'Putra' : (a.gender ?? null),
    dan_level: clampString(a.dan_level, 64),
    youtube_url: clampString(a.youtube_url, 300),
    youtube_url_2: isSpeedKick ? null : clampString(a.youtube_url_2, 300),
    form2_start_seconds: rawForm2Start,
    poomsae_1: isSpeedKick ? null : clampString(a.poomsae_1, 120),
    poomsae_2: isSpeedKick || normalizedLevel === 'pemula' ? null : clampString(a.poomsae_2, 120),
    verification_status: a.verification_status,
    verification_notes: clampString(a.verification_notes, 300),
    updated_at: (a.updated_at || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.id = safeId;
    base.created_at = (a.created_at || new Date().toISOString()).slice(0, 64);
    base.createdAt = serverTimestamp();
  }
  return base;
}

function toJudgePayload(j: Judge, isCreate: boolean): Record<string, unknown> {
  const safeId = sanitizeId(j.id, 'judge');
  const base: Record<string, unknown> = {
    name: (j.name || 'Wasit').slice(0, 120),
    judge_code: (j.judge_code || 'J-001').slice(0, 64),
    pin: (j.pin && j.pin.length >= 4 ? j.pin : '123456').slice(0, 32),
    rank: clampString(j.rank, 120),
    organization: clampString(j.organization, 160),
    assigned_arena: ['A', 'B', 'C', 'D'].includes(j.assigned_arena) ? j.assigned_arena : 'A',
    position: j.position,
    is_backup: Boolean(j.is_backup),
    status: j.status,
    is_online: Boolean(j.is_online),
    last_ping: clampString(j.last_ping, 64),
    updated_at: (j.updated_at || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.id = safeId;
    base.created_at = (j.created_at || new Date().toISOString()).slice(0, 64);
    base.createdAt = serverTimestamp();
  }
  return base;
}

function toUserPayload(u: User, isCreate: boolean): Record<string, unknown> {
  const safeId = sanitizeId(u.id, 'user');
  const base: Record<string, unknown> = {
    name: (u.name || 'Petugas').slice(0, 120),
    email: clampString(u.email, 200),
    username: clampString(u.username, 64),
    pin: clampString(u.pin, 32),
    role: u.role,
    assigned_arena: u.assigned_arena && ['A', 'B', 'C', 'D'].includes(u.assigned_arena) ? u.assigned_arena : null,
    status: u.status,
    updated_at: (u.updated_at || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.id = safeId;
    base.created_at = (u.created_at || new Date().toISOString()).slice(0, 64);
    base.createdAt = serverTimestamp();
  }
  return base;
}

function sanitizeEmbeddedAthlete(a: Athlete | null | undefined): Record<string, unknown> | null {
  if (!a || typeof a !== 'object') return null;
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) {
    if (v !== undefined) {
      clean[k] = v;
    }
  }
  return clean;
}

function toMatchPayload(m: Match, isCreate: boolean): Record<string, unknown> {
  const safeId = sanitizeId(m.id, 'match');
  const safeAthleteId = sanitizeId(m.athlete_id, 'ath');
  const sanitizedScores = m.scores
    ? {
        form1_scores: m.scores.form1_scores || {},
        form2_scores: m.scores.form2_scores || {},
        ...(m.scores.speed_kick_scores ? { speed_kick_scores: m.scores.speed_kick_scores } : {}),
      }
    : { form1_scores: {}, form2_scores: {} };

  const base: Record<string, unknown> = {
    match_number: Math.max(1, Math.min(10000, Math.round(Number(m.match_number) || 1))),
    arena_code: ['A', 'B', 'C', 'D'].includes(m.arena_code) ? m.arena_code : 'A',
    athlete: sanitizeEmbeddedAthlete(m.athlete),
    category_name: (m.category_name || 'Poomsae').slice(0, 160),
    category_type: m.category_type,
    level:
      m.category_type === 'speed_kick'
        ? null
        : m.level === 'pemula' || m.category_type === 'festival'
          ? 'pemula'
          : 'prestasi',
    participation_type: m.category_type === 'speed_kick' ? 'individu' : m.participation_type,
    round: m.round,
    group_name: clampString(m.group_name, 120),
    forms_count: m.forms_count === 1 ? 1 : 2,
    poomsae_1: (m.poomsae_1 || 'Koryo').slice(0, 120),
    poomsae_2: clampString(m.poomsae_2, 120),
    active_form: m.active_form === 2 ? 2 : 1,
    status: m.status,
    is_current: Boolean(m.is_current),
    operator_notes: clampString(m.operator_notes, 300),
    scores: sanitizedScores,
    final_score: m.final_score ?? null,
    form1_final_score: m.form1_final_score ?? null,
    form2_final_score: m.form2_final_score ?? null,
    speed_kick_total_points: m.speed_kick_total_points ?? null,
    started_at: clampString(m.started_at, 64),
    completed_at: clampString(m.completed_at, 64),
    updated_at: (m.updated_at || new Date().toISOString()).slice(0, 64),
    updatedAt: serverTimestamp(),
  };
  if (isCreate) {
    base.id = safeId;
    base.athlete_id = safeAthleteId;
    base.created_at = (m.created_at || new Date().toISOString()).slice(0, 64);
    base.createdAt = serverTimestamp();
  }
  return base;
}

class DataService {
  private settings: TournamentSettings = DEFAULT_SETTINGS;
  private users: User[] = DEFAULT_USERS;
  private judges: Judge[] = DEFAULT_JUDGES;
  private athletes: Athlete[] = DEFAULT_ATHLETES;
  private matches: Match[] = DEFAULT_MATCHES;
  private arenaRosters: Record<string, Record<string, string>> = {};
  private bracketDrawings: Record<string, BracketDrawing> = {};
  private matchWriteChain: Promise<void> = Promise.resolve();
  private channel: BroadcastChannel | null = null;
  private subscribers: Set<() => void> = new Set();
  private publicListenersStarted = false;
  private hasReceivedCloudAthletes = false;
  private hasReceivedCloudMatches = false;
  private hasReceivedCloudJudges = false;
  private unsubscribers: Unsubscribe[] = [];
  private publicAthletesUnsub: Unsubscribe | null = null;
  private authAthletesUnsub: Unsubscribe | null = null;

  // Firebase Auth & Firestore sync tracking
  private currentFirebaseUser: FirebaseUser | null = null;
  private isFirebaseAdmin = false;
  private hasActiveJudgeSession = false;
  private hasActiveStaffSession = false;
  private currentStaffRole: 'viewer' | 'media' | 'juri' | 'operator' | 'admin' = 'viewer';
  private lastAuthContextKey = '';
  private loadingAuthCollectionsPromise: Promise<void> | null = null;
  private syncingJudgeCredsPromise: Promise<number> | null = null;
  private syncingStaffCredsPromise: Promise<number> | null = null;
  private firestoreSyncedDocs = {
    settings: false,
    athletes: new Set<string>(),
    judges: new Set<string>(),
    users: new Set<string>(),
    matches: new Set<string>(),
  };

  constructor() {
    if (typeof window !== 'undefined') {
      try {
        this.channel = new BroadcastChannel('poomsae_sync_bus');
        this.channel.onmessage = (event) => {
          if (event.data?.type === 'SYNC_STATE' || event.data?.type === 'SYNC_SLICE') {
            if (event.data.settings) {
              this.settings = mergeTournamentSettingsWithDefaults(
                DEFAULT_SETTINGS,
                event.data.settings as Partial<TournamentSettings>
              );
            }
            if (event.data.matches) {
              this.matches = event.data.forceReplaceMatches
                ? event.data.matches
                : this.mergeIncomingMatchesSafely(this.matches, event.data.matches);
            }
            if (event.data.athletes) this.athletes = event.data.athletes;
            if (event.data.judges) this.judges = event.data.judges;
            if (event.data.users) this.users = event.data.users;
            if (event.data.arenaRosters) this.arenaRosters = event.data.arenaRosters;
            if (event.data.bracketDrawings) this.bracketDrawings = event.data.bracketDrawings;
            this.notify();
          }
        };

        const localSettings = localStorage.getItem('poomsae_settings');
        if (localSettings) {
          this.settings = mergeTournamentSettingsWithDefaults(
            DEFAULT_SETTINGS,
            JSON.parse(localSettings) as Partial<TournamentSettings>
          );
        }

        const localMatches = localStorage.getItem('poomsae_matches');
        if (localMatches) this.matches = JSON.parse(localMatches);

        const localAthletes = localStorage.getItem('poomsae_athletes');
        if (localAthletes) this.athletes = JSON.parse(localAthletes);

        const localJudges = localStorage.getItem('poomsae_judges');
        if (localJudges) this.judges = JSON.parse(localJudges);

        const localUsers = localStorage.getItem('poomsae_users');
        if (localUsers) this.users = JSON.parse(localUsers);

        const localRosters = localStorage.getItem('poomsae_arena_rosters');
        if (localRosters) this.arenaRosters = JSON.parse(localRosters);

        const localDrawings = localStorage.getItem('poomsae_bracket_drawings');
        if (localDrawings) this.bracketDrawings = JSON.parse(localDrawings);

        // Cross-tab fallback listener in case BroadcastChannel is isolated in iframe/browser
        window.addEventListener('storage', (event) => {
          if (!event.key || !event.newValue) return;
          try {
            if (event.key === 'poomsae_settings') {
              this.settings = mergeTournamentSettingsWithDefaults(
                DEFAULT_SETTINGS,
                JSON.parse(event.newValue) as Partial<TournamentSettings>
              );
              this.notify();
            } else if (event.key === 'poomsae_matches') {
              const incoming = JSON.parse(event.newValue) as Match[];
              this.matches = this.mergeIncomingMatchesSafely(this.matches, incoming);
              this.notify();
            } else if (event.key === 'poomsae_athletes') {
              this.athletes = JSON.parse(event.newValue);
              this.notify();
            } else if (event.key === 'poomsae_judges') {
              this.judges = JSON.parse(event.newValue);
              this.notify();
            } else if (event.key === 'poomsae_users') {
              this.users = JSON.parse(event.newValue);
              this.notify();
            } else if (event.key === 'poomsae_arena_rosters') {
              this.arenaRosters = JSON.parse(event.newValue);
              this.notify();
            } else if (event.key === 'poomsae_bracket_drawings') {
              this.bracketDrawings = JSON.parse(event.newValue);
              this.notify();
            }
          } catch {
            // Ignore malformed storage payload
          }
        });

        this.initPublicFirestoreRealtime();
      } catch (err) {
        console.warn('Sync channel init error:', err);
      }
    }
  }

  public isCloudConnected(): boolean {
    return Boolean(
      isFirebaseConfigured &&
        (this.currentFirebaseUser?.emailVerified ||
          (this.currentFirebaseUser && (this.hasActiveJudgeSession || this.hasActiveStaffSession)))
    );
  }

  public canWriteJudgeScoreToFirestore(): boolean {
    return Boolean(
      isFirebaseConfigured &&
        (this.currentFirebaseUser?.emailVerified ||
          (this.currentFirebaseUser && (this.hasActiveJudgeSession || this.hasActiveStaffSession)))
    );
  }

  public hasCloudSeededData(): boolean {
    return this.firestoreSyncedDocs.settings || this.firestoreSyncedDocs.matches.size > 0;
  }

  public setAuthContext(
    user: FirebaseUser | null,
    isAdmin: boolean,
    role: 'viewer' | 'media' | 'juri' | 'operator' | 'admin',
    hasJudgeSession = false,
    hasStaffSession = false
  ) {
    const contextKey = `${user?.uid || 'none'}|${Boolean(user?.emailVerified)}|${isAdmin}|${role}|${hasJudgeSession}|${hasStaffSession}`;
    if (this.lastAuthContextKey === contextKey) {
      return;
    }
    this.lastAuthContextKey = contextKey;

    this.currentFirebaseUser = user;
    this.isFirebaseAdmin = isAdmin;
    this.currentStaffRole = role;
    this.hasActiveJudgeSession = hasJudgeSession;
    this.hasActiveStaffSession = hasStaffSession;

    // Tear down previous authenticated live listener before re-subscribing
    if (this.authAthletesUnsub) {
      this.authAthletesUnsub();
      this.authAthletesUnsub = null;
    }

    if (this.canWriteToFirestore()) {
      // Stop redundant public athletes stream while full authenticated stream is active
      if (this.publicAthletesUnsub) {
        this.publicAthletesUnsub();
        this.publicAthletesUnsub = null;
      }
      this.initAuthenticatedAthletesListener();
      void this.loadAuthenticatedCollections();
    } else if (this.publicListenersStarted && !this.publicAthletesUnsub) {
      this.initPublicAthletesListener();
    }
    this.notify();
  }

  private initAuthenticatedAthletesListener() {
    if (typeof window === 'undefined' || !this.canWriteToFirestore()) return;

    const athletesQuery = query(
      collection(db, 'athletes'),
      where('verification_status', 'in', ['menunggu', 'terverifikasi', 'ditolak']),
      limit(1000)
    );
    this.authAthletesUnsub = onSnapshot(
      athletesQuery,
      (snapshot) => {
        this.firestoreSyncedDocs.athletes.clear();
        const cloudList: Athlete[] = [];
        if (!snapshot.empty) {
          this.hasReceivedCloudAthletes = true;
          snapshot.forEach((d) => {
            this.firestoreSyncedDocs.athletes.add(d.id);
            cloudList.push(d.data() as Athlete);
          });
        }
        const mergedMap = new Map<string, Athlete>();
        this.athletes.forEach((a) => mergedMap.set(a.id, a));
        cloudList.forEach((a) => mergedMap.set(a.id, a));
        this.athletes = Array.from(mergedMap.values());
        this.saveLocalSliceAndNotify('athletes');
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'athletes');
        } catch {
          // Fallback to public verified athletes stream if staff session lacks list permission
          if (!this.publicAthletesUnsub) {
            this.initPublicAthletesListener(true);
          }
        }
      }
    );
  }

  private initPublicFirestoreRealtime() {
    if (this.publicListenersStarted || typeof window === 'undefined' || !isFirebaseConfigured) return;
    this.publicListenersStarted = true;

    // 1. Live singleton tournament settings (1 doc)
    const settingsRef = doc(db, 'tournaments', 'settings');
    const unsubSettings = onSnapshot(
      settingsRef,
      (snapshot) => {
        if (snapshot.exists()) {
          this.firestoreSyncedDocs.settings = true;
          this.settings = mergeTournamentSettingsWithDefaults(
            DEFAULT_SETTINGS,
            snapshot.data() as Partial<TournamentSettings>
          );
          this.saveLocalSliceAndNotify('settings');
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, 'tournaments/settings');
        } catch {
          // Non-fatal fallback to local state
        }
      }
    );
    this.unsubscribers.push(unsubSettings);

    // 2. Live matches stream (bounded with limit(500) and matching arena_code rule)
    const matchesQuery = query(
      collection(db, 'matches'),
      limit(500)
    );
    const unsubMatches = onSnapshot(
      matchesQuery,
      (snapshot) => {
        this.firestoreSyncedDocs.matches.clear();
        if (!snapshot.empty) {
          this.hasReceivedCloudMatches = true;
          const list: Match[] = [];
          snapshot.forEach((d) => {
            this.firestoreSyncedDocs.matches.add(d.id);
            list.push(d.data() as Match);
          });
          list.sort((a, b) => a.match_number - b.match_number);
          this.matches = this.mergeIncomingMatchesSafely(this.matches, list);
          this.saveLocalSliceAndNotify('matches');
        }
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'matches');
        } catch {
          // Non-fatal fallback to local state
        }
      }
    );
    this.unsubscribers.push(unsubMatches);

    // 3. Public non-PII arena referee display names (/arena_rosters)
    const rostersQuery = query(
      collection(db, 'arena_rosters'),
      where('arena_code', 'in', ['A', 'B', 'C', 'D']),
      limit(8)
    );
    const unsubRosters = onSnapshot(
      rostersQuery,
      (snapshot) => {
        const nextRosters: Record<string, Record<string, string>> = {};
        snapshot.forEach((d) => {
          const data = d.data() as Record<string, unknown>;
          const arenaCode = String(data.arena_code || d.id);
          const slots: Record<string, string> = {};
          (['J1', 'J2', 'J3', 'J4', 'J5'] as const).forEach((pos) => {
            if (typeof data[pos] === 'string' && data[pos].trim()) {
              slots[pos] = data[pos].trim();
            }
          });
          nextRosters[arenaCode] = slots;
        });
        this.arenaRosters = nextRosters;
        this.saveLocalSliceAndNotify('arenaRosters');
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'arena_rosters');
        } catch {
          // Non-fatal fallback to local state
        }
      }
    );
    this.unsubscribers.push(unsubRosters);

    // 3b. Public non-PII Prestasi bracket drawing results (/bracket_drawings)
    const drawingsQuery = query(
      collection(db, 'bracket_drawings'),
      where('gender', 'in', ['Putra', 'Putri', 'Campuran']),
      limit(100)
    );
    const unsubDrawings = onSnapshot(
      drawingsQuery,
      (snapshot) => {
        const nextDrawings: Record<string, BracketDrawing> = {};
        snapshot.forEach((d) => {
          const raw = d.data() as Record<string, unknown>;
          const ids = Array.isArray(raw.ordered_athlete_ids)
            ? raw.ordered_athlete_ids.filter((x): x is string => typeof x === 'string' && x.length > 0)
            : [];
          if (ids.length === 0) return;
          const gender =
            raw.gender === 'Putri' ? 'Putri' : raw.gender === 'Campuran' ? 'Campuran' : 'Putra';
          const rawPoolMap =
            raw.pool_assignments && typeof raw.pool_assignments === 'object' && !Array.isArray(raw.pool_assignments)
              ? (raw.pool_assignments as Record<string, unknown>)
              : null;
          let cleanPoolAssignments: Record<string, string> | null = null;
          if (rawPoolMap) {
            const entries = Object.entries(rawPoolMap)
              .filter(([k, v]) => k.trim().length > 0 && typeof v === 'string' && v.trim().length > 0)
              .slice(0, 200)
              .map(([k, v]) => [k, String(v).trim().slice(0, 32)] as const);
            if (entries.length > 0) {
              cleanPoolAssignments = Object.fromEntries(entries);
            }
          }
          nextDrawings[d.id] = {
            id: String(raw.id || d.id),
            class_key: String(raw.class_key || ''),
            class_name: String(raw.class_name || ''),
            gender,
            age_group: String(raw.age_group || 'Senior'),
            ordered_athlete_ids: ids,
            pool_assignments: cleanPoolAssignments,
            is_manual_plot: typeof raw.is_manual_plot === 'boolean' ? raw.is_manual_plot : null,
            drawn_at: String(raw.drawn_at || ''),
            drawn_by: typeof raw.drawn_by === 'string' ? raw.drawn_by : null,
            draw_count: typeof raw.draw_count === 'number' ? raw.draw_count : 1,
          };
        });
        this.bracketDrawings = nextDrawings;
        this.saveLocalSliceAndNotify('bracketDrawings');
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'bracket_drawings');
        } catch {
          // Non-fatal fallback to local state
        }
      }
    );
    this.unsubscribers.push(unsubDrawings);

    // 4. Live verified athletes stream (when no authenticated staff listener is active)
    if (!this.canWriteToFirestore()) {
      this.initPublicAthletesListener();
    }
  }

  private initPublicAthletesListener(allowFallbackWhenAuth = false) {
    if (typeof window === 'undefined' || !isFirebaseConfigured || this.publicAthletesUnsub) return;

    const verifiedAthletesQuery = query(
      collection(db, 'athletes'),
      where('verification_status', '==', 'terverifikasi'),
      limit(1000)
    );
    this.publicAthletesUnsub = onSnapshot(
      verifiedAthletesQuery,
      (snapshot) => {
        if (this.canWriteToFirestore() && !allowFallbackWhenAuth) return;
        const cloudList: Athlete[] = [];
        if (!snapshot.empty) {
          this.hasReceivedCloudAthletes = true;
          snapshot.forEach((d) => {
            this.firestoreSyncedDocs.athletes.add(d.id);
            cloudList.push(d.data() as Athlete);
          });
        }
        const mergedMap = new Map<string, Athlete>();
        this.athletes.forEach((a) => mergedMap.set(a.id, a));
        cloudList.forEach((a) => mergedMap.set(a.id, a));
        this.athletes = Array.from(mergedMap.values());
        this.saveLocalSliceAndNotify('athletes');
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.LIST, 'athletes');
        } catch {
          // Non-fatal fallback to local state
        }
      }
    );
  }

  // Quota-efficient one-time bounded reads once user is authenticated
  public async loadAuthenticatedCollections() {
    if (!this.canWriteToFirestore()) return;
    if (this.loadingAuthCollectionsPromise) {
      return this.loadingAuthCollectionsPromise;
    }

    const run = async () => {
      if (this.isFirebaseAdmin) {
        try {
          const judgesQuery = query(
            collection(db, 'judges'),
            where('assigned_arena', 'in', ['A', 'B', 'C', 'D']),
            limit(50)
          );
          const judgesSnap = await getDocs(judgesQuery);
          this.firestoreSyncedDocs.judges.clear();
          if (!judgesSnap.empty) {
            this.hasReceivedCloudJudges = true;
            const list: Judge[] = [];
            judgesSnap.forEach((d) => {
              this.firestoreSyncedDocs.judges.add(d.id);
              list.push(d.data() as Judge);
            });
            this.judges = list;
          } else if (this.hasReceivedCloudJudges || this.firestoreSyncedDocs.settings) {
            this.judges = [];
          }
        } catch (error) {
          try {
            handleFirestoreError(error, OperationType.LIST, 'judges');
          } catch {
            // Keep cached judges
          }
        }

        try {
          const usersQuery = query(
            collection(db, 'users'),
            where('role', 'in', ['admin', 'operator', 'juri', 'media']),
            limit(50)
          );
          const usersSnap = await getDocs(usersQuery);
          this.firestoreSyncedDocs.users.clear();
          if (!usersSnap.empty) {
            const list: User[] = [];
            usersSnap.forEach((d) => {
              this.firestoreSyncedDocs.users.add(d.id);
              list.push(d.data() as User);
            });
            this.users = list;
          }
        } catch (error) {
          try {
            handleFirestoreError(error, OperationType.LIST, 'users');
          } catch {
            // Keep cached users
          }
        }

        // Ensure SHA-256 judge & staff (admin/operator) login credentials and public arena rosters are available in Firestore
        void this.syncAllJudgeCredentialsToFirestore(false);
        void this.syncAllStaffCredentialsToFirestore(false);
        void this.syncArenaRostersToFirestore(false);
      }

      this.saveLocalSliceAndNotify('judges');
      this.saveLocalSliceAndNotify('users');
    };

    const promise = run().finally(() => {
      if (this.loadingAuthCollectionsPromise === promise) {
        this.loadingAuthCollectionsPromise = null;
      }
    });
    this.loadingAuthCollectionsPromise = promise;
    return promise;
  }

  // Admin-only: fetch registered Google staff accounts from /staff
  public async getFirebaseStaffProfiles(): Promise<FirebaseStaffProfile[]> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) return [];
    try {
      const staffQuery = query(
        collection(db, 'staff'),
        where('role', 'in', ['viewer', 'media', 'juri', 'operator', 'admin']),
        limit(100)
      );
      const snap = await getDocs(staffQuery);
      const profiles: FirebaseStaffProfile[] = [];
      snap.forEach((d) => {
        const data = d.data();
        profiles.push({
          uid: String(data.uid || d.id),
          displayName: String(data.displayName || 'Pengguna Google'),
          email: String(data.email || ''),
          role: (data.role as FirebaseStaffProfile['role']) || 'viewer',
          assigned_arena: data.assigned_arena ? String(data.assigned_arena) : null,
        });
      });
      return profiles.sort((a, b) => a.email.localeCompare(b.email));
    } catch (error) {
      handleFirestoreError(error, OperationType.LIST, 'staff');
    }
  }

  // Admin-only: assign role & optional admin privileges to a registered Google user
  public async updateFirebaseStaffRole(
    uid: string,
    email: string,
    displayName: string,
    role: FirebaseStaffProfile['role'],
    assignedArena: string | null
  ): Promise<void> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) {
      throw new Error('Hanya Admin yang dapat mengubah peran akun Google.');
    }
    const safeUid = sanitizeId(uid, 'staff');
    const normalizedArena = assignedArena && ['A', 'B', 'C', 'D'].includes(assignedArena) ? assignedArena : null;

    try {
      await updateDoc(doc(db, 'staff', safeUid), {
        displayName: (displayName || 'Pengguna Google').slice(0, 120),
        role,
        assigned_arena: normalizedArena,
        updatedAt: serverTimestamp(),
      });

      if (this.currentFirebaseUser?.emailVerified) {
        const adminRef = doc(db, 'admins', safeUid);
        if (role === 'admin') {
          const adminSnap = await getDoc(adminRef);
          if (!adminSnap.exists()) {
            await setDoc(adminRef, {
              uid: safeUid,
              email: email.slice(0, 200),
              createdAt: serverTimestamp(),
            });
          }
        } else if (email.toLowerCase() !== 'pranowo.tfc@gmail.com') {
          try {
            await deleteDoc(adminRef);
          } catch {
            // Ignore if admin doc did not exist
          }
        }
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, `staff/${safeUid}`);
    }
  }

  // Explicit user action to seed compact initial starter dataset (<= 10 docs) to Firestore
  public async seedStarterDataToFirestore(): Promise<number> {
    if (!this.canWriteToFirestore()) {
      throw new Error('Silakan login dengan akun Google terlebih dahulu untuk menyinkronkan data ke Firestore.');
    }

    const batch = writeBatch(db);
    let docCount = 0;

    // 1. Settings (1 doc)
    const settingsRef = doc(db, 'tournaments', 'settings');
    if (this.firestoreSyncedDocs.settings) {
      batch.update(settingsRef, toSettingsPayload(this.settings, false));
    } else {
      batch.set(settingsRef, toSettingsPayload(this.settings, true));
    }
    docCount++;

    // 2. Starter athletes (3 docs: include both Poomsae and Speed Kicking)
    const poomsaeAthletes = this.athletes.filter((a) => a.category_type !== 'speed_kick').slice(0, 2);
    const speedKickAthletes = this.athletes.filter((a) => a.category_type === 'speed_kick').slice(0, 1);
    const starterAthletes = [...poomsaeAthletes, ...speedKickAthletes];
    if (starterAthletes.length < 3) {
      for (const a of this.athletes) {
        if (starterAthletes.length >= 3) break;
        if (!starterAthletes.some((s) => s.id === a.id)) starterAthletes.push(a);
      }
    }
    for (const ath of starterAthletes) {
      const safeId = sanitizeId(ath.id, 'ath');
      const ref = doc(db, 'athletes', safeId);
      if (this.firestoreSyncedDocs.athletes.has(safeId)) {
        batch.update(ref, toAthletePayload(ath, false));
      } else {
        batch.set(ref, toAthletePayload({ ...ath, id: safeId }, true));
      }
      docCount++;
    }

    // 3. Starter judges (3 docs — Admin-only because /judges stores access PINs)
    const starterJudges = this.isFirebaseAdmin ? this.judges.slice(0, 3) : [];
    for (const j of starterJudges) {
      const safeId = sanitizeId(j.id, 'judge');
      const ref = doc(db, 'judges', safeId);
      if (this.firestoreSyncedDocs.judges.has(safeId)) {
        batch.update(ref, toJudgePayload(j, false));
      } else {
        batch.set(ref, toJudgePayload({ ...j, id: safeId }, true));
      }
      docCount++;
    }

    // 4. Starter matches referencing the starter athletes (3 docs -> total <= 10 docs)
    const starterAthleteIds = new Set(starterAthletes.map((a) => sanitizeId(a.id, 'ath')));
    const starterMatches = this.matches
      .filter((m) => starterAthleteIds.has(sanitizeId(m.athlete_id, 'ath')))
      .slice(0, 3);
    for (const m of starterMatches) {
      const safeId = sanitizeId(m.id, 'match');
      const ref = doc(db, 'matches', safeId);
      if (this.firestoreSyncedDocs.matches.has(safeId)) {
        if (this.isFirebaseAdmin) {
          batch.update(ref, toMatchPayload(m, false));
          docCount++;
        }
      } else {
        batch.set(ref, toMatchPayload({ ...m, id: safeId }, true));
        docCount++;
      }
    }

    try {
      await batch.commit();
      this.firestoreSyncedDocs.settings = true;
      starterAthletes.forEach((a) => this.firestoreSyncedDocs.athletes.add(sanitizeId(a.id, 'ath')));
      starterJudges.forEach((j) => this.firestoreSyncedDocs.judges.add(sanitizeId(j.id, 'judge')));
      starterMatches.forEach((m) => this.firestoreSyncedDocs.matches.add(sanitizeId(m.id, 'match')));
      if (this.isFirebaseAdmin) {
        void this.syncAllJudgeCredentialsToFirestore(true);
        void this.syncAllStaffCredentialsToFirestore(true);
      }
      this.notify();
      return docCount;
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'batch-seed');
    }
  }

  private async syncJudgeCredential(judge: Judge, prevJudge?: Judge): Promise<void> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) return;
    const safeJudgeId = sanitizeId(judge.id, 'judge');
    const normalizedCode = normalizeJudgeCode(judge.judge_code || 'J-001').slice(0, 64);
    const normalizedPin = (judge.pin && judge.pin.trim().length >= 4 ? judge.pin.trim() : '123456').slice(0, 32);
    const credKey = hashJudgeCredential(normalizedCode, normalizedPin);
    const assignedArena = ['A', 'B', 'C', 'D'].includes(judge.assigned_arena) ? judge.assigned_arena : 'A';
    const position = normalizeJudgePosition(judge.position);
    const status = judge.status === 'inactive' ? 'inactive' : 'active';
    const displayName = (judge.name || 'Wasit').slice(0, 120);

    try {
      if (prevJudge) {
        const oldCode = normalizeJudgeCode(prevJudge.judge_code || 'J-001');
        const oldPin = (prevJudge.pin && prevJudge.pin.trim().length >= 4 ? prevJudge.pin.trim() : '123456').slice(0, 32);
        const oldKey = hashJudgeCredential(oldCode, oldPin);
        if (oldKey !== credKey) {
          try {
            await deleteDoc(doc(db, 'judge_credentials', oldKey));
          } catch {
            // Ignore if previous credential did not exist
          }
        }
      }

      const credRef = doc(db, 'judge_credentials', credKey);
      const existingSnap = await getDoc(credRef);
      if (existingSnap.exists()) {
        const existingData = existingSnap.data();
        if (existingData.judge_id === safeJudgeId) {
          const isUnchanged =
            existingData.judge_code === normalizedCode &&
            existingData.name === displayName &&
            existingData.assigned_arena === assignedArena &&
            existingData.position === position &&
            existingData.status === status;
          if (isUnchanged) return;

          await updateDoc(credRef, {
            judge_code: normalizedCode,
            name: displayName,
            assigned_arena: assignedArena,
            position,
            status,
            updatedAt: serverTimestamp(),
          });
          return;
        }
        // Re-create cleanly when credential key moved to a different judge_id
        await deleteDoc(credRef);
      }

      try {
        await setDoc(credRef, {
          id: credKey,
          judge_id: safeJudgeId,
          judge_code: normalizedCode,
          name: displayName,
          assigned_arena: assignedArena,
          position,
          status,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } catch (createErr) {
        // Recover gracefully if another concurrent tab/device created the exact same doc first
        const recheckSnap = await getDoc(credRef);
        if (recheckSnap.exists() && recheckSnap.data().judge_id === safeJudgeId) {
          const d = recheckSnap.data();
          const isUnchanged =
            d.judge_code === normalizedCode &&
            d.name === displayName &&
            d.assigned_arena === assignedArena &&
            d.position === position &&
            d.status === status;
          if (!isUnchanged) {
            await updateDoc(credRef, {
              judge_code: normalizedCode,
              name: displayName,
              assigned_arena: assignedArena,
              position,
              status,
              updatedAt: serverTimestamp(),
            });
          }
          return;
        }
        throw createErr;
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `judge_credentials/${credKey}`);
      } catch {
        // Logged via handleFirestoreError
      }
    }
  }

  public async syncAllJudgeCredentialsToFirestore(force = false): Promise<number> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) return 0;
    if (this.syncingJudgeCredsPromise) {
      return this.syncingJudgeCredsPromise;
    }

    const run = async (): Promise<number> => {
      const judgesList = this.judges.slice(0, 50);
      if (judgesList.length === 0) return 0;

      const fingerprint = judgesList
        .map((j) => `${j.id}|${normalizeJudgeCode(j.judge_code)}|${j.pin}|${j.name}|${j.assigned_arena}|${j.position}|${j.status}`)
        .join(';;');

      if (!force && typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem('poomsae_judge_creds_sync_fp');
          if (cached === fingerprint) {
            // Quick 1-doc spot check to confirm credentials exist in Firestore
            const firstKey = hashJudgeCredential(judgesList[0].judge_code, judgesList[0].pin);
            const firstSnap = await getDoc(doc(db, 'judge_credentials', firstKey));
            if (firstSnap.exists()) {
              return 0;
            }
          }
        } catch {
          // Continue to sync
        }
      }

      let syncedCount = 0;
      for (const judge of judgesList) {
        await this.syncJudgeCredential(judge);
        syncedCount++;
      }

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('poomsae_judge_creds_sync_fp', fingerprint);
        } catch {
          // Ignore storage error
        }
      }

      return syncedCount;
    };

    const promise = run().finally(() => {
      if (this.syncingJudgeCredsPromise === promise) {
        this.syncingJudgeCredsPromise = null;
      }
    });
    this.syncingJudgeCredsPromise = promise;
    return promise;
  }

  private getStaffIdentifiers(user: User): string[] {
    const raw = [user.username, user.email].filter((v): v is string => typeof v === 'string' && v.trim().length > 0);
    return Array.from(new Set(raw.map((v) => normalizeStaffIdentifier(v).slice(0, 200))));
  }

  private async syncStaffCredential(user: User, prevUser?: User): Promise<void> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) return;
    const safeUserId = sanitizeId(user.id, 'user');
    const isStaffRole = user.role === 'admin' || user.role === 'operator';
    const trimmedPin = (user.pin || '').trim().slice(0, 32);

    const oldKeys = new Set<string>();
    if (prevUser && (prevUser.role === 'admin' || prevUser.role === 'operator')) {
      const oldPin = (prevUser.pin || '').trim().slice(0, 32);
      if (oldPin.length >= 4) {
        for (const idf of this.getStaffIdentifiers(prevUser)) {
          oldKeys.add(hashStaffCredential(idf, oldPin));
        }
      }
    }

    const nextEntries: Array<{ identifier: string; credKey: string }> = [];
    if (isStaffRole && trimmedPin.length >= 4) {
      for (const idf of this.getStaffIdentifiers(user)) {
        nextEntries.push({ identifier: idf, credKey: hashStaffCredential(idf, trimmedPin) });
      }
    }

    const nextKeySet = new Set(nextEntries.map((e) => e.credKey));
    for (const oldKey of oldKeys) {
      if (!nextKeySet.has(oldKey)) {
        try {
          await deleteDoc(doc(db, 'staff_credentials', oldKey));
        } catch {
          // Ignore if previous credential did not exist
        }
      }
    }

    if (!isStaffRole || nextEntries.length === 0) return;

    const assignedArena =
      user.assigned_arena && ['A', 'B', 'C', 'D'].includes(user.assigned_arena)
        ? user.assigned_arena
        : null;
    const status = user.status === 'inactive' ? 'inactive' : 'active';
    const staffRole: 'admin' | 'operator' = user.role === 'admin' ? 'admin' : 'operator';
    const displayName = (user.name || 'Staf Kejuaraan').slice(0, 120);

    for (const entry of nextEntries) {
      try {
        const credRef = doc(db, 'staff_credentials', entry.credKey);
        const existingSnap = await getDoc(credRef);
        if (existingSnap.exists()) {
          const existingData = existingSnap.data();
          if (existingData.user_id === safeUserId) {
            const existingArena = existingData.assigned_arena ?? null;
            const isUnchanged =
              existingData.identifier === entry.identifier &&
              existingData.name === displayName &&
              existingData.role === staffRole &&
              existingArena === assignedArena &&
              existingData.status === status;
            if (isUnchanged) continue;

            await updateDoc(credRef, {
              identifier: entry.identifier,
              name: displayName,
              role: staffRole,
              assigned_arena: assignedArena,
              status,
              updatedAt: serverTimestamp(),
            });
            continue;
          }
          // Re-create cleanly when credential key moved to a different user_id
          await deleteDoc(credRef);
        }

        try {
          await setDoc(credRef, {
            id: entry.credKey,
            user_id: safeUserId,
            identifier: entry.identifier,
            name: displayName,
            role: staffRole,
            assigned_arena: assignedArena,
            status,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        } catch (createErr) {
          // Recover gracefully if another concurrent tab/device created the exact same doc first
          const recheckSnap = await getDoc(credRef);
          if (recheckSnap.exists() && recheckSnap.data().user_id === safeUserId) {
            const d = recheckSnap.data();
            const isUnchanged =
              d.identifier === entry.identifier &&
              d.name === displayName &&
              d.role === staffRole &&
              (d.assigned_arena ?? null) === assignedArena &&
              d.status === status;
            if (!isUnchanged) {
              await updateDoc(credRef, {
                identifier: entry.identifier,
                name: displayName,
                role: staffRole,
                assigned_arena: assignedArena,
                status,
                updatedAt: serverTimestamp(),
              });
            }
            continue;
          }
          throw createErr;
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `staff_credentials/${entry.credKey}`);
        } catch {
          // Logged via handleFirestoreError
        }
      }
    }
  }

  public async syncAllStaffCredentialsToFirestore(force = false): Promise<number> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) return 0;
    if (this.syncingStaffCredsPromise) {
      return this.syncingStaffCredsPromise;
    }

    const run = async (): Promise<number> => {
      const staffUsers = this.users
        .filter(
          (u) =>
            (u.role === 'admin' || u.role === 'operator') &&
            typeof u.pin === 'string' &&
            u.pin.trim().length >= 4 &&
            this.getStaffIdentifiers(u).length > 0
        )
        .slice(0, 50);

      if (staffUsers.length === 0) return 0;

      const fingerprint = staffUsers
        .map(
          (u) =>
            `${u.id}|${this.getStaffIdentifiers(u).join(',')}|${u.pin?.trim()}|${u.name}|${u.role}|${u.assigned_arena || ''}|${u.status}`
        )
        .join(';;');

      if (!force && typeof window !== 'undefined') {
        try {
          const cached = localStorage.getItem('poomsae_staff_creds_sync_fp');
          if (cached === fingerprint) {
            const firstIdf = this.getStaffIdentifiers(staffUsers[0])[0];
            const firstKey = hashStaffCredential(firstIdf, staffUsers[0].pin || '');
            const firstSnap = await getDoc(doc(db, 'staff_credentials', firstKey));
            if (firstSnap.exists()) {
              return 0;
            }
          }
        } catch {
          // Continue to sync
        }
      }

      let syncedCount = 0;
      for (const user of staffUsers) {
        const safeId = sanitizeId(user.id, 'user');
        // Also ensure master user record exists in /users so all Admin devices stay consistent
        if (!this.firestoreSyncedDocs.users.has(safeId)) {
          try {
            const userRef = doc(db, 'users', safeId);
            const userSnap = await getDoc(userRef);
            if (!userSnap.exists()) {
              await setDoc(userRef, toUserPayload({ ...user, id: safeId }, true));
            }
            this.firestoreSyncedDocs.users.add(safeId);
          } catch {
            // Non-fatal; continue syncing staff_credentials
          }
        }
        await this.syncStaffCredential({ ...user, id: safeId });
        syncedCount++;
      }

      if (typeof window !== 'undefined') {
        try {
          localStorage.setItem('poomsae_staff_creds_sync_fp', fingerprint);
        } catch {
          // Ignore storage error
        }
      }

      return syncedCount;
    };

    const promise = run().finally(() => {
      if (this.syncingStaffCredsPromise === promise) {
        this.syncingStaffCredsPromise = null;
      }
    });
    this.syncingStaffCredsPromise = promise;
    return promise;
  }

  private canWriteToFirestore(): boolean {
    return Boolean(
      isFirebaseConfigured &&
        (this.currentFirebaseUser?.emailVerified || (this.currentFirebaseUser && this.hasActiveStaffSession))
    );
  }

  private enqueueMatchWrite(task: () => Promise<void>): Promise<void> {
    const next = this.matchWriteChain.then(task, task);
    this.matchWriteChain = next.catch(() => {});
    return next;
  }

  public getArenaRoster(arenaCode: string): Record<string, string> {
    return { ...(this.arenaRosters[arenaCode] || {}) };
  }

  public hasCloudJudges(): boolean {
    return this.hasReceivedCloudJudges || this.firestoreSyncedDocs.judges.size > 0;
  }

  public async syncArenaRostersToFirestore(forceOverwrite = false): Promise<void> {
    if (!this.canWriteToFirestore() || !this.isFirebaseAdmin) return;
    const nowIso = new Date().toISOString();
    const arenas: Array<'A' | 'B' | 'C' | 'D'> = ['A', 'B', 'C', 'D'];

    for (const arenaCode of arenas) {
      const slots: Record<string, string | null> = {
        J1: null,
        J2: null,
        J3: null,
        J4: null,
        J5: null,
      };
      this.judges
        .filter((j) => j.assigned_arena === arenaCode && !j.is_backup && j.status === 'active')
        .forEach((j) => {
          const pos = normalizeJudgePosition(j.position);
          if (pos in slots && j.name.trim()) {
            slots[pos] = j.name.trim().slice(0, 120);
          }
        });

      try {
        const ref = doc(db, 'arena_rosters', arenaCode);
        const snap = await getDoc(ref);
        if (snap.exists()) {
          const existingData = snap.data() as Record<string, unknown>;
          const mergedSlots: Record<string, string | null> = { ...slots };
          if (!forceOverwrite) {
            // Passive Admin sync: keep any live logged-in referee already occupying a seat
            (['J1', 'J2', 'J3', 'J4', 'J5'] as const).forEach((pos) => {
              const existingVal =
                typeof existingData[pos] === 'string' && (existingData[pos] as string).trim()
                  ? (existingData[pos] as string).trim()
                  : null;
              if (existingVal) {
                mergedSlots[pos] = existingVal;
              }
            });
          }

          const localClean: Record<string, string> = {};
          (['J1', 'J2', 'J3', 'J4', 'J5'] as const).forEach((pos) => {
            if (mergedSlots[pos]) localClean[pos] = mergedSlots[pos] as string;
          });
          this.arenaRosters = { ...this.arenaRosters, [arenaCode]: localClean };

          const unchanged = (['J1', 'J2', 'J3', 'J4', 'J5'] as const).every(
            (pos) => (existingData[pos] ?? null) === mergedSlots[pos]
          );
          if (unchanged) continue;
          await updateDoc(ref, {
            ...mergedSlots,
            updated_at: nowIso,
            updatedAt: serverTimestamp(),
          });
        } else {
          const localClean: Record<string, string> = {};
          (['J1', 'J2', 'J3', 'J4', 'J5'] as const).forEach((pos) => {
            if (slots[pos]) localClean[pos] = slots[pos] as string;
          });
          this.arenaRosters = { ...this.arenaRosters, [arenaCode]: localClean };

          await setDoc(ref, {
            arena_code: arenaCode,
            ...slots,
            updated_at: nowIso,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.WRITE, `arena_rosters/${arenaCode}`);
        } catch {
          // Non-fatal
        }
      }
    }
    this.broadcastSlice('arenaRosters');
  }

  public async reportActiveJudgeToRoster(
    arenaCode: string,
    position: string,
    judgeName: string
  ): Promise<void> {
    if (!['A', 'B', 'C', 'D'].includes(arenaCode)) return;
    const pos = normalizeJudgePosition(position);
    if (!['J1', 'J2', 'J3', 'J4', 'J5'].includes(pos)) return;
    const cleanName = (judgeName || '').trim().slice(0, 120);
    if (!cleanName || cleanName.toLowerCase() === 'juri' || cleanName.startsWith('Juri (')) return;

    this.arenaRosters = {
      ...this.arenaRosters,
      [arenaCode]: {
        ...(this.arenaRosters[arenaCode] || {}),
        [pos]: cleanName,
      },
    };
    this.broadcastSlice('arenaRosters');

    if (!this.canWriteJudgeScoreToFirestore()) return;

    const nowIso = new Date().toISOString();
    const ref = doc(db, 'arena_rosters', arenaCode);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        if (snap.data()?.[pos] === cleanName) return;
        await updateDoc(ref, {
          [pos]: cleanName,
          updated_at: nowIso,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          arena_code: arenaCode,
          [pos]: cleanName,
          updated_at: nowIso,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `arena_rosters/${arenaCode}`);
      } catch {
        // Non-fatal
      }
    }
  }

  public getBracketDrawings(): Record<string, BracketDrawing> {
    return { ...this.bracketDrawings };
  }

  public async saveBracketDrawing(drawing: BracketDrawing): Promise<void> {
    const safeId = sanitizeId(drawing.id, 'draw');
    const cleanIds = drawing.ordered_athlete_ids
      .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
      .slice(0, 200);
    if (cleanIds.length === 0) return;

    let cleanPoolAssignments: Record<string, string> | null = null;
    if (drawing.pool_assignments && typeof drawing.pool_assignments === 'object') {
      const entries = Object.entries(drawing.pool_assignments)
        .filter(([k, v]) => k.trim().length > 0 && typeof v === 'string' && v.trim().length > 0)
        .slice(0, 200)
        .map(([k, v]) => [k, v.trim().slice(0, 32)] as const);
      if (entries.length > 0) {
        cleanPoolAssignments = Object.fromEntries(entries);
      }
    }

    const cleanDrawing: BracketDrawing = {
      id: safeId,
      class_key: (drawing.class_key || safeId).slice(0, 128),
      class_name: (drawing.class_name || safeId).slice(0, 160),
      gender:
        drawing.gender === 'Putri'
          ? 'Putri'
          : drawing.gender === 'Campuran'
            ? 'Campuran'
            : 'Putra',
      age_group: (drawing.age_group || 'Senior').slice(0, 64),
      ordered_athlete_ids: cleanIds,
      pool_assignments: cleanPoolAssignments,
      is_manual_plot: typeof drawing.is_manual_plot === 'boolean' ? drawing.is_manual_plot : null,
      drawn_at: (drawing.drawn_at || new Date().toISOString()).slice(0, 64),
      drawn_by: clampString(drawing.drawn_by, 120),
      draw_count: Math.max(1, Math.min(1000, Math.round(Number(drawing.draw_count) || 1))),
    };

    this.bracketDrawings = {
      ...this.bracketDrawings,
      [safeId]: cleanDrawing,
    };
    this.broadcastSlice('bracketDrawings');

    if (!this.isFirebaseAdmin) return;

    const ref = doc(db, 'bracket_drawings', safeId);
    try {
      const snap = await getDoc(ref);
      if (snap.exists()) {
        await updateDoc(ref, {
          class_key: cleanDrawing.class_key,
          class_name: cleanDrawing.class_name,
          gender: cleanDrawing.gender,
          age_group: cleanDrawing.age_group,
          ordered_athlete_ids: cleanDrawing.ordered_athlete_ids,
          pool_assignments: cleanDrawing.pool_assignments ?? null,
          is_manual_plot: cleanDrawing.is_manual_plot ?? null,
          drawn_at: cleanDrawing.drawn_at,
          drawn_by: cleanDrawing.drawn_by,
          draw_count: cleanDrawing.draw_count,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(ref, {
          id: cleanDrawing.id,
          class_key: cleanDrawing.class_key,
          class_name: cleanDrawing.class_name,
          gender: cleanDrawing.gender,
          age_group: cleanDrawing.age_group,
          ordered_athlete_ids: cleanDrawing.ordered_athlete_ids,
          pool_assignments: cleanDrawing.pool_assignments ?? null,
          is_manual_plot: cleanDrawing.is_manual_plot ?? null,
          drawn_at: cleanDrawing.drawn_at,
          drawn_by: cleanDrawing.drawn_by,
          draw_count: cleanDrawing.draw_count,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.WRITE, `bracket_drawings/${safeId}`);
      } catch {
        // Non-fatal local fallback
      }
    }
  }

  public async saveMultipleBracketDrawings(drawings: BracketDrawing[]): Promise<void> {
    for (const drawing of drawings) {
      await this.saveBracketDrawing(drawing);
    }
  }

  public async resetBracketDrawing(drawId: string): Promise<void> {
    const safeId = sanitizeId(drawId, 'draw');
    if (this.bracketDrawings[safeId] || this.bracketDrawings[drawId]) {
      const next = { ...this.bracketDrawings };
      delete next[safeId];
      delete next[drawId];
      this.bracketDrawings = next;
      this.broadcastSlice('bracketDrawings');
    }

    if (!this.isFirebaseAdmin) return;

    try {
      await deleteDoc(doc(db, 'bracket_drawings', safeId));
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `bracket_drawings/${safeId}`);
      } catch {
        // Non-fatal
      }
    }
  }

  public async resetMultipleBracketDrawings(drawIds: string[]): Promise<void> {
    const uniqueIds = Array.from(new Set(drawIds.filter(Boolean)));
    if (uniqueIds.length === 0) return;

    const next = { ...this.bracketDrawings };
    let changed = false;
    uniqueIds.forEach((rawId) => {
      const safeId = sanitizeId(rawId, 'draw');
      if (next[safeId]) {
        delete next[safeId];
        changed = true;
      }
      if (next[rawId]) {
        delete next[rawId];
        changed = true;
      }
    });
    if (changed) {
      this.bracketDrawings = next;
      this.broadcastSlice('bracketDrawings');
    }

    if (!this.isFirebaseAdmin) return;

    for (const rawId of uniqueIds) {
      const safeId = sanitizeId(rawId, 'draw');
      try {
        await deleteDoc(doc(db, 'bracket_drawings', safeId));
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.DELETE, `bracket_drawings/${safeId}`);
        } catch {
          // Non-fatal
        }
      }
    }
  }

  private mergeIncomingMatchesSafely(currentList: Match[], incomingList: Match[]): Match[] {
    if (!Array.isArray(incomingList)) return currentList;
    const currentById = new Map(currentList.map((m) => [m.id, m]));
    return incomingList.map((inc) => {
      const cur = currentById.get(inc.id);
      if (!cur) return inc;
      const curTs = cur.updated_at || '';
      const incTs = inc.updated_at || '';
      // Never regress a match to an older cross-tab copy when local already has a newer timestamp
      if (curTs && incTs && curTs > incTs) {
        return cur;
      }
      return inc;
    });
  }

  private saveLocalSliceAndNotify(
    slice: 'settings' | 'matches' | 'athletes' | 'judges' | 'users' | 'arenaRosters' | 'bracketDrawings'
  ) {
    if (typeof window !== 'undefined') {
      try {
        const keyMap: Record<typeof slice, string> = {
          settings: 'poomsae_settings',
          matches: 'poomsae_matches',
          athletes: 'poomsae_athletes',
          judges: 'poomsae_judges',
          users: 'poomsae_users',
          arenaRosters: 'poomsae_arena_rosters',
          bracketDrawings: 'poomsae_bracket_drawings',
        };
        const valueMap: Record<typeof slice, unknown> = {
          settings: this.settings,
          matches: this.matches,
          athletes: this.athletes,
          judges: this.judges,
          users: this.users,
          arenaRosters: this.arenaRosters,
          bracketDrawings: this.bracketDrawings,
        };
        localStorage.setItem(keyMap[slice], JSON.stringify(valueMap[slice]));
      } catch (err) {
        console.warn('Local cache save failed:', err);
      }
    }
    this.notify();
  }

  private broadcastSlice(
    slice: 'settings' | 'matches' | 'athletes' | 'judges' | 'users' | 'arenaRosters' | 'bracketDrawings',
    forceReplaceMatches = false
  ) {
    if (typeof window !== 'undefined') {
      try {
        const keyMap: Record<typeof slice, string> = {
          settings: 'poomsae_settings',
          matches: 'poomsae_matches',
          athletes: 'poomsae_athletes',
          judges: 'poomsae_judges',
          users: 'poomsae_users',
          arenaRosters: 'poomsae_arena_rosters',
          bracketDrawings: 'poomsae_bracket_drawings',
        };
        const valueMap: Record<typeof slice, unknown> = {
          settings: this.settings,
          matches: this.matches,
          athletes: this.athletes,
          judges: this.judges,
          users: this.users,
          arenaRosters: this.arenaRosters,
          bracketDrawings: this.bracketDrawings,
        };
        localStorage.setItem(keyMap[slice], JSON.stringify(valueMap[slice]));
        if (this.channel) {
          this.channel.postMessage({
            type: 'SYNC_SLICE',
            [slice]: valueMap[slice],
            ...(forceReplaceMatches ? { forceReplaceMatches: true } : {}),
          });
        }
      } catch (err) {
        console.warn('Slice broadcast failed:', err);
      }
    }
    this.notify();
  }

  private broadcast(type: string) {
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem('poomsae_settings', JSON.stringify(this.settings));
        localStorage.setItem('poomsae_matches', JSON.stringify(this.matches));
        localStorage.setItem('poomsae_athletes', JSON.stringify(this.athletes));
        localStorage.setItem('poomsae_judges', JSON.stringify(this.judges));
        localStorage.setItem('poomsae_users', JSON.stringify(this.users));
        localStorage.setItem('poomsae_arena_rosters', JSON.stringify(this.arenaRosters));
        localStorage.setItem('poomsae_bracket_drawings', JSON.stringify(this.bracketDrawings));

        if (this.channel) {
          this.channel.postMessage({
            type,
            settings: this.settings,
            matches: this.matches,
            athletes: this.athletes,
            judges: this.judges,
            users: this.users,
            arenaRosters: this.arenaRosters,
            bracketDrawings: this.bracketDrawings,
          });
        }
      } catch (err) {
        console.warn('Broadcast failed:', err);
      }
    }
    this.notify();
  }

  private notify() {
    this.subscribers.forEach((cb) => cb());
  }

  public subscribe(cb: () => void) {
    this.subscribers.add(cb);
    return () => {
      this.subscribers.delete(cb);
    };
  }

  // --- SETTINGS ---
  public getSettings(): TournamentSettings {
    return { ...this.settings };
  }

  public updateSettings(newSettings: Partial<TournamentSettings>) {
    this.settings = { ...this.settings, ...newSettings, updated_at: new Date().toISOString() };
    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore()) {
      const ref = doc(db, 'tournaments', 'settings');
      const isCreate = !this.firestoreSyncedDocs.settings;
      const writePromise = isCreate
        ? setDoc(ref, toSettingsPayload(this.settings, true))
        : updateDoc(ref, toSettingsPayload(this.settings, false));
      writePromise
        .then(() => {
          this.firestoreSyncedDocs.settings = true;
        })
        .catch((error) => {
          try {
            handleFirestoreError(
              error,
              isCreate ? OperationType.CREATE : OperationType.UPDATE,
              'tournaments/settings'
            );
          } catch {
            // Logged via handleFirestoreError
          }
        });
    }
    return this.settings;
  }

  // --- MATCHES ---
  public getMatches(arenaCode?: string): Match[] {
    if (this.matches.length === 0 && this.athletes.length > 0) {
      const autoMatches: Match[] = this.athletes.map((ath, idx) => {
        const arena = idx % 3 === 0 ? 'A' : idx % 3 === 1 ? 'B' : 'C';
        const isSpeed = ath.category_type === 'speed_kick';
        return {
          id: `auto-match-${ath.id}`,
          match_number: 100 + idx + 1,
          arena_code: arena,
          athlete_id: ath.id,
          athlete: ath,
          category_name: ath.category_name || (isSpeed ? 'Speed Kicking' : 'Recognized Poomsae'),
          category_type: ath.category_type || 'prestasi',
          level: ath.level || 'prestasi',
          participation_type: ath.participation_type || 'individu',
          round: 'final',
          group_name: ath.age_group || 'Senior',
          forms_count: isSpeed ? 1 : 2,
          poomsae_1: isSpeed ? 'Speed Kicking 60 Detik' : (ath.poomsae_1 || 'Taegeuk 4-jang'),
          poomsae_2: isSpeed ? undefined : (ath.poomsae_2 || 'Taegeuk 5-jang'),
          active_form: 1,
          status: 'menunggu',
          is_current: idx === 0,
          operator_notes: 'Auto-generated match entry',
          final_score: null,
          scores: { form1_scores: {}, form2_scores: {}, speed_kick_scores: {} },
          started_at: null,
          completed_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        };
      });
      this.matches = autoMatches;
    }
    const list = !arenaCode || arenaCode === 'ALL' ? [...this.matches] : this.matches.filter((m) => m.arena_code === arenaCode);
    return list.map((m) => {
      const freshAthlete = m.athlete_id ? this.athletes.find((a) => a.id === m.athlete_id) : undefined;
      return freshAthlete ? { ...m, athlete: freshAthlete } : m;
    });
  }

  public getMatch(id: string): Match | undefined {
    const m = this.matches.find((item) => item.id === id);
    if (!m) return undefined;
    const freshAthlete = m.athlete_id ? this.athletes.find((a) => a.id === m.athlete_id) : undefined;
    if (freshAthlete) {
      return { ...m, athlete: freshAthlete };
    }
    return m;
  }

  public getCurrentMatch(arenaCode: string): Match | undefined {
    const arenaMatches = this.matches.filter((m) => m.arena_code === arenaCode);
    const currentMatches = arenaMatches
      .filter((m) => m.is_current)
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''));
    const found = currentMatches.length > 0 ? currentMatches[0] : arenaMatches.find((m) => m.status === 'aktif');
    if (!found) return undefined;
    const freshAthlete = found.athlete_id ? this.athletes.find((a) => a.id === found.athlete_id) : undefined;
    if (freshAthlete) {
      return { ...found, athlete: freshAthlete };
    }
    return found;
  }

  /**
   * Targeted single-document real-time listener for the currently displayed match
   * (e.g., Media Projector scoreboard). Guarantees instant score updates even if
   * total tournament matches exceed the collection query limit(100).
   */
  public watchMatchRealtime(matchId: string): () => void {
    if (typeof window === 'undefined' || !isFirebaseConfigured || !matchId) {
      return () => {};
    }
    const safeId = sanitizeId(matchId, 'match');
    const ref = doc(db, 'matches', safeId);

    const unsub = onSnapshot(
      ref,
      (snapshot) => {
        if (!snapshot.exists()) return;
        const remoteMatch = snapshot.data() as Match;
        this.firestoreSyncedDocs.matches.add(safeId);

        const existsLocally = this.matches.some((m) => m.id === remoteMatch.id || m.id === matchId);
        if (existsLocally) {
          this.matches = this.matches.map((m) =>
            m.id === remoteMatch.id || m.id === matchId ? { ...remoteMatch } : m
          );
        } else {
          this.matches = [...this.matches, { ...remoteMatch }].sort(
            (a, b) => a.match_number - b.match_number
          );
        }
        this.notify();
      },
      (error) => {
        try {
          handleFirestoreError(error, OperationType.GET, `matches/${safeId}`);
        } catch {
          // Non-fatal fallback to collection listener / local state
        }
      }
    );

    return unsub;
  }

  private async ensureAthleteExistsInFirestore(
    safeAthleteId: string,
    fallbackAthlete?: Athlete | null
  ): Promise<boolean> {
    if (this.firestoreSyncedDocs.athletes.has(safeAthleteId)) return true;
    const athRef = doc(db, 'athletes', safeAthleteId);
    const snap = await getDoc(athRef);
    if (snap.exists()) {
      this.firestoreSyncedDocs.athletes.add(safeAthleteId);
      return true;
    }
    const ath =
      this.athletes.find((a) => sanitizeId(a.id, 'ath') === safeAthleteId) || fallbackAthlete;
    if (!ath) return false;
    await setDoc(athRef, toAthletePayload({ ...ath, id: safeAthleteId }, true));
    this.firestoreSyncedDocs.athletes.add(safeAthleteId);
    return true;
  }

  private persistMatchUpdate(
    match: Match,
    partialUpdate: Record<string, unknown>,
    isJudgeScoring = false
  ) {
    const allowed = isJudgeScoring ? this.canWriteJudgeScoreToFirestore() : this.canWriteToFirestore();
    if (!allowed) return;
    const safeId = sanitizeId(match.id, 'match');
    const safeAthleteId = sanitizeId(match.athlete_id, 'ath');

    void this.enqueueMatchWrite(async () => {
      const ref = doc(db, 'matches', safeId);
      const latestMatch =
        this.matches.find((m) => m.id === match.id || sanitizeId(m.id, 'match') === safeId) || match;

      try {
        let docExists = this.firestoreSyncedDocs.matches.has(safeId);
        if (!docExists) {
          const snap = await getDoc(ref);
          if (snap.exists()) {
            this.firestoreSyncedDocs.matches.add(safeId);
            docExists = true;
          }
        }

        if (docExists || (isJudgeScoring && !this.canWriteToFirestore())) {
          await updateDoc(ref, {
            ...partialUpdate,
            updated_at: (latestMatch.updated_at || new Date().toISOString()).slice(0, 64),
            updatedAt: serverTimestamp(),
          });
          this.firestoreSyncedDocs.matches.add(safeId);
        } else {
          await this.ensureAthleteExistsInFirestore(safeAthleteId, latestMatch.athlete);
          await setDoc(
            ref,
            toMatchPayload({ ...latestMatch, id: safeId, athlete_id: safeAthleteId }, true)
          );
          this.firestoreSyncedDocs.matches.add(safeId);
        }
      } catch (error) {
        try {
          handleFirestoreError(error, OperationType.UPDATE, `matches/${safeId}`);
        } catch {
          // Logged via handleFirestoreError
        }
      }
    });
  }

  public setActiveMatch(matchId: string, arenaCode: string, activeForm: 1 | 2 = 1) {
    const now = new Date().toISOString();
    const prevById = new Map(this.matches.map((m) => [m.id, m]));
    const targetForm: 1 | 2 = activeForm === 2 ? 2 : 1;

    this.matches = this.matches.map((m) => {
      if (m.arena_code === arenaCode) {
        const isTarget = m.id === matchId;
        const freshAthlete = m.athlete_id ? this.athletes.find((a) => a.id === m.athlete_id) : m.athlete;
        const categoryName = freshAthlete?.category_name || m.category_name;
        return {
          ...m,
          athlete: freshAthlete || m.athlete,
          category_name: categoryName,
          category_type: freshAthlete?.category_type || m.category_type,
          level: freshAthlete?.level || m.level,
          is_current: isTarget,
          status: isTarget ? 'aktif' : m.status === 'selesai' ? 'selesai' : 'menunggu',
          active_form: isTarget ? targetForm : m.active_form,
          updated_at: now,
        };
      }
      return m;
    });

    this.broadcastSlice('matches');

    if (this.canWriteToFirestore()) {
      this.matches
        .filter((m) => m.arena_code === arenaCode)
        .forEach((m) => {
          const prev = prevById.get(m.id);
          const wasTerminal = prev?.status === 'selesai' || prev?.status === 'dibatalkan';
          const changed =
            !prev ||
            prev.is_current !== m.is_current ||
            prev.status !== m.status ||
            prev.active_form !== m.active_form;
          if (!changed) return;
          if (wasTerminal && !this.isFirebaseAdmin) return;
          this.persistMatchUpdate(m, {
            is_current: m.is_current,
            status: m.status,
            active_form: m.active_form,
          });
        });
    }
  }

  public clearActiveMatch(arenaCode: string) {
    const now = new Date().toISOString();
    const prevById = new Map(this.matches.map((m) => [m.id, m]));

    this.matches = this.matches.map((m) => {
      if (m.arena_code === arenaCode && (m.is_current || m.status === 'aktif')) {
        return {
          ...m,
          is_current: false,
          status: m.status === 'selesai' ? 'selesai' : 'menunggu',
          active_form: 1,
          updated_at: now,
        };
      }
      return m;
    });

    this.broadcastSlice('matches');

    if (this.canWriteToFirestore()) {
      this.matches
        .filter((m) => m.arena_code === arenaCode)
        .forEach((m) => {
          const prev = prevById.get(m.id);
          const wasTerminal = prev?.status === 'selesai' || prev?.status === 'dibatalkan';
          const changed =
            !prev ||
            prev.is_current !== m.is_current ||
            prev.status !== m.status ||
            prev.active_form !== m.active_form;
          if (!changed) return;
          if (wasTerminal && !this.isFirebaseAdmin) return;
          this.persistMatchUpdate(m, {
            is_current: m.is_current,
            status: m.status,
            active_form: m.active_form,
          });
        });
    }
  }

  public updateMatchStatus(matchId: string, status: Match['status']) {
    const now = new Date().toISOString();
    this.matches = this.matches.map((m) => {
      if (m.id === matchId) {
        return {
          ...m,
          status,
          is_current: status === 'aktif',
          completed_at: status === 'selesai' ? now : m.completed_at,
          updated_at: now,
        };
      }
      return m;
    });

    this.broadcastSlice('matches');

    const match = this.matches.find((m) => m.id === matchId);
    if (match && this.canWriteToFirestore()) {
      this.persistMatchUpdate(match, {
        status: match.status,
        is_current: match.is_current,
        completed_at: match.completed_at ?? null,
      });
    }
  }

  public setActiveForm(matchId: string, activeForm: 1 | 2) {
    const now = new Date().toISOString();
    this.matches = this.matches.map((m) =>
      m.id === matchId ? { ...m, active_form: activeForm, updated_at: now } : m
    );
    this.broadcastSlice('matches');

    const match = this.matches.find((m) => m.id === matchId);
    if (match && this.canWriteToFirestore()) {
      const isTerminal = match.status === 'selesai' || match.status === 'dibatalkan';
      if (isTerminal && !this.isFirebaseAdmin) return;
      this.persistMatchUpdate(match, {
        active_form: activeForm,
      });
    }
  }

  // --- SUBMIT JUDGE SCORES (ATOMIC TRANSACTION — PREVENTS CONCURRENT JUDGE OVERWRITES) ---
  public async submitJudgeScores(
    matchId: string,
    judgePosition: string,
    payload: { form1?: ScoreDetail; form2?: ScoreDetail }
  ): Promise<JudgeScoreSubmitResult> {
    const existingLocal = this.matches.find((m) => m.id === matchId);
    if (!existingLocal) {
      return { ok: false, syncedToCloud: false, error: 'Partai tidak ditemukan.' };
    }

    const nowIso = new Date().toISOString();
    const posKey = normalizeJudgePosition(judgePosition);

    const buildMergedMatch = (baseMatch: Match): Match => {
      const baseScores = baseMatch.scores || { form1_scores: {}, form2_scores: {} };
      const normalizedForm1 = payload.form1
        ? normalizeJudgeScoreDetail({ ...payload.form1, judge_position: posKey }, this.settings)
        : undefined;
      const normalizedForm2 = payload.form2
        ? normalizeJudgeScoreDetail({ ...payload.form2, judge_position: posKey }, this.settings)
        : undefined;

      const mergedScores: Match['scores'] = {
        form1_scores: {
          ...(baseScores.form1_scores || {}),
          ...(normalizedForm1 ? { [posKey]: normalizedForm1 } : {}),
        },
        form2_scores: {
          ...(baseScores.form2_scores || {}),
          ...(normalizedForm2 ? { [posKey]: normalizedForm2 } : {}),
        },
        ...(baseScores.speed_kick_scores ? { speed_kick_scores: { ...baseScores.speed_kick_scores } } : {}),
      };

      const candidate: Match = {
        ...baseMatch,
        scores: mergedScores,
        updated_at: nowIso,
      };
      const calculation = calculateMatchFinalScore(candidate, this.settings);
      const clampPoomsae = (val: number | null): number | null =>
        val === null || Number.isNaN(val) ? null : Math.max(0, Math.min(10, val));

      return {
        ...candidate,
        form1_final_score: clampPoomsae(calculation.form1Score),
        form2_final_score: clampPoomsae(calculation.form2Score),
        final_score: clampPoomsae(calculation.finalScore),
      };
    };

    if (!this.canWriteJudgeScoreToFirestore()) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Sesi cloud juri belum aktif. Login ulang dengan Kode Juri & PIN lalu klik Kirim Ulang.',
      };
    }

    const optimisticMatch = buildMergedMatch(existingLocal);
    const safeId = sanitizeId(existingLocal.id, 'match');
    const ref = doc(db, 'matches', safeId);

    const runCloudTx = async (): Promise<{ syncedMatch: Match | null; notFoundOnCloud: boolean }> => {
      let syncedMatch: Match | null = null;
      let notFoundOnCloud = false;

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);

        if (!snap.exists()) {
          if (this.canWriteToFirestore()) {
            const safeAthleteId = sanitizeId(optimisticMatch.athlete_id, 'ath');
            const athRef = doc(db, 'athletes', safeAthleteId);
            const athSnap = await tx.get(athRef);
            if (!athSnap.exists()) {
              const ath =
                this.athletes.find((a) => a.id === optimisticMatch.athlete_id) ||
                optimisticMatch.athlete;
              if (ath) {
                tx.set(athRef, toAthletePayload({ ...ath, id: safeAthleteId }, true));
              }
            }
            tx.set(
              ref,
              toMatchPayload({ ...optimisticMatch, id: safeId, athlete_id: safeAthleteId }, true)
            );
            syncedMatch = optimisticMatch;
            return;
          }
          notFoundOnCloud = true;
          return;
        }

        const serverMatch = snap.data() as Match;
        const isTerminal =
          serverMatch.status === 'selesai' || serverMatch.status === 'dibatalkan';
        if (isTerminal && !this.isFirebaseAdmin) {
          throw new Error('Partai sudah selesai atau terkunci oleh Operator.');
        }

        const merged = buildMergedMatch(serverMatch);
        const mergedScores = merged.scores || { form1_scores: {}, form2_scores: {} };
        tx.update(ref, {
          scores: {
            form1_scores: mergedScores.form1_scores || {},
            form2_scores: mergedScores.form2_scores || {},
            ...(mergedScores.speed_kick_scores
              ? { speed_kick_scores: mergedScores.speed_kick_scores }
              : {}),
          },
          form1_final_score: merged.form1_final_score ?? null,
          form2_final_score: merged.form2_final_score ?? null,
          final_score: merged.final_score ?? null,
          updated_at: merged.updated_at.slice(0, 64),
          updatedAt: serverTimestamp(),
        });
        syncedMatch = merged;
      });

      return { syncedMatch, notFoundOnCloud };
    };

    try {
      let txResult = await runCloudTx();
      if (txResult.notFoundOnCloud) {
        // Brief retry in case Operator just activated the match moments ago
        await new Promise((resolve) => setTimeout(resolve, 450));
        txResult = await runCloudTx();
      }

      if (txResult.notFoundOnCloud) {
        return {
          ok: true,
          syncedToCloud: false,
          error:
            'Partai belum tersinkron ke server cloud. Pastikan Operator login dengan PIN Operator dan klik ulang atlet aktif.',
        };
      }

      if (txResult.syncedMatch) {
        const authoritativeMatch: Match = txResult.syncedMatch;
        this.firestoreSyncedDocs.matches.add(safeId);
        this.matches = this.matches.map((m) =>
          m.id === matchId || m.id === authoritativeMatch.id ? authoritativeMatch : m
        );
        this.broadcastSlice('matches');
      }

      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `matches/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg =
        error instanceof Error ? error.message : 'Gagal menyinkronkan nilai ke server cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  // Backward-compatible single-form wrapper
  public submitJudgeScore(
    matchId: string,
    judgePosition: string,
    scoreDetail: ScoreDetail,
    formNumber: 1 | 2
  ): Promise<JudgeScoreSubmitResult> {
    return this.submitJudgeScores(
      matchId,
      judgePosition,
      formNumber === 1 ? { form1: scoreDetail } : { form2: scoreDetail }
    );
  }

  // --- SUBMIT SPEED KICK SCORE (ATOMIC TRANSACTION) ---
  public async submitSpeedKickScore(
    matchId: string,
    judgePosition: string,
    scoreDetail: SpeedKickScoreDetail
  ): Promise<JudgeScoreSubmitResult> {
    const existingLocal = this.matches.find((m) => m.id === matchId);
    if (!existingLocal) {
      return { ok: false, syncedToCloud: false, error: 'Partai tidak ditemukan.' };
    }

    const nowIso = new Date().toISOString();
    const posKey = normalizeJudgePosition(judgePosition);

    const buildMergedSpeedKick = (baseMatch: Match): Match => {
      const baseScores = baseMatch.scores || { form1_scores: {}, form2_scores: {} };
      const calc = calculateSpeedKickJudgePoints(
        {
          punches: scoreDetail.punches,
          body_kicks: scoreDetail.body_kicks,
          head_kicks: scoreDetail.head_kicks,
          spin_head_kicks: scoreDetail.spin_head_kicks,
        },
        this.settings
      );

      const mergedSpeedScores: Record<string, SpeedKickScoreDetail> = {
        ...(baseScores.speed_kick_scores || {}),
        [posKey]: {
          ...scoreDetail,
          judge_position: posKey,
          punches: calc.punches,
          body_kicks: calc.body_kicks,
          head_kicks: calc.head_kicks,
          spin_head_kicks: calc.spin_head_kicks,
          total_points: calc.total_points,
        },
      };
      const speedList = Object.values(mergedSpeedScores);
      const totalPts = speedList.reduce((acc, s) => acc + (s?.total_points || 0), 0);
      const avgPts =
        speedList.length > 0
          ? Math.max(0, Math.min(1000, Math.round((totalPts / speedList.length + Number.EPSILON) * 100) / 100))
          : 0;

      return {
        ...baseMatch,
        scores: {
          form1_scores: { ...(baseScores.form1_scores || {}) },
          form2_scores: { ...(baseScores.form2_scores || {}) },
          speed_kick_scores: mergedSpeedScores,
        },
        speed_kick_total_points: avgPts,
        final_score: avgPts,
        updated_at: nowIso,
      };
    };

    if (!this.canWriteJudgeScoreToFirestore()) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Sesi cloud juri belum aktif. Login ulang dengan Kode Juri & PIN lalu klik Kirim Ulang.',
      };
    }

    const optimisticMatch = buildMergedSpeedKick(existingLocal);
    const safeId = sanitizeId(existingLocal.id, 'match');
    const ref = doc(db, 'matches', safeId);

    const runCloudTx = async (): Promise<{ syncedMatch: Match | null; notFoundOnCloud: boolean }> => {
      let syncedMatch: Match | null = null;
      let notFoundOnCloud = false;

      await runTransaction(db, async (tx) => {
        const snap = await tx.get(ref);

        if (!snap.exists()) {
          if (this.canWriteToFirestore()) {
            const safeAthleteId = sanitizeId(optimisticMatch.athlete_id, 'ath');
            const athRef = doc(db, 'athletes', safeAthleteId);
            const athSnap = await tx.get(athRef);
            if (!athSnap.exists()) {
              const ath =
                this.athletes.find((a) => a.id === optimisticMatch.athlete_id) ||
                optimisticMatch.athlete;
              if (ath) {
                tx.set(athRef, toAthletePayload({ ...ath, id: safeAthleteId }, true));
              }
            }
            tx.set(
              ref,
              toMatchPayload({ ...optimisticMatch, id: safeId, athlete_id: safeAthleteId }, true)
            );
            syncedMatch = optimisticMatch;
            return;
          }
          notFoundOnCloud = true;
          return;
        }

        const serverMatch = snap.data() as Match;
        const isTerminal =
          serverMatch.status === 'selesai' || serverMatch.status === 'dibatalkan';
        if (isTerminal && !this.isFirebaseAdmin) {
          throw new Error('Partai sudah selesai atau terkunci oleh Operator.');
        }

        const merged = buildMergedSpeedKick(serverMatch);
        const mergedScores = merged.scores || { form1_scores: {}, form2_scores: {} };
        tx.update(ref, {
          scores: {
            form1_scores: mergedScores.form1_scores || {},
            form2_scores: mergedScores.form2_scores || {},
            speed_kick_scores: mergedScores.speed_kick_scores || {},
          },
          speed_kick_total_points: merged.speed_kick_total_points ?? null,
          final_score: merged.final_score ?? null,
          updated_at: merged.updated_at.slice(0, 64),
          updatedAt: serverTimestamp(),
        });
        syncedMatch = merged;
      });

      return { syncedMatch, notFoundOnCloud };
    };

    try {
      let txResult = await runCloudTx();
      if (txResult.notFoundOnCloud) {
        await new Promise((resolve) => setTimeout(resolve, 450));
        txResult = await runCloudTx();
      }

      if (txResult.notFoundOnCloud) {
        return {
          ok: true,
          syncedToCloud: false,
          error:
            'Partai belum tersinkron ke server cloud. Pastikan Operator login dengan PIN Operator dan klik ulang atlet aktif.',
        };
      }

      if (txResult.syncedMatch) {
        const authoritativeMatch: Match = txResult.syncedMatch;
        this.firestoreSyncedDocs.matches.add(safeId);
        this.matches = this.matches.map((m) =>
          m.id === matchId || m.id === authoritativeMatch.id ? authoritativeMatch : m
        );
        this.broadcastSlice('matches');
      }

      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `matches/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg =
        error instanceof Error ? error.message : 'Gagal menyinkronkan nilai ke server cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  // --- SWAP ABSENT JUDGE WITH BACKUP JUDGE ---
  public swapJudgeWithBackup(arenaCode: string, targetPosition: string, backupJudgeId?: string) {
    const backup = this.judges.find((j) => (backupJudgeId ? j.id === backupJudgeId : j.is_backup));
    if (!backup) return;

    const validPosition = (['J1', 'J2', 'J3', 'J4', 'J5', 'cadangan'] as const).find(
      (p) => p === targetPosition
    ) || 'J1';

    this.judges = this.judges.map((j) => {
      if (j.assigned_arena === arenaCode && j.position === validPosition) {
        return { ...j, position: 'cadangan', is_backup: true, status: 'inactive' as const, updated_at: new Date().toISOString() };
      }
      if (j.id === backup.id) {
        return { ...j, position: validPosition, is_backup: false, status: 'active' as const, assigned_arena: arenaCode, updated_at: new Date().toISOString() };
      }
      return j;
    });

    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore() && this.isFirebaseAdmin) {
      this.judges
        .filter((j) => j.id === backup.id || (j.assigned_arena === arenaCode && j.is_backup))
        .forEach((j) => {
          void this.updateJudge(j);
        });
      void this.syncArenaRostersToFirestore(true);
    }
  }

  // --- QUEUE VERIFIED ATHLETE INTO ARENA MATCHES ---
  public queueAthleteToArena(athleteId: string, arenaCode: string, round: 'penyisihan' | 'final' = 'penyisihan') {
    const athlete = this.athletes.find((a) => a.id === athleteId);
    if (!athlete) return null;

    const exists = this.matches.some((m) => m.athlete_id === athleteId && m.status !== 'selesai');
    if (exists) return null;

    const maxMatchNumber = this.matches.reduce((max, m) => Math.max(max, m.match_number), 0);
    const formsCount: 1 | 2 = getRequiredFormsCount(athlete);
    const resolvedPoomsae = resolveAthletePoomsaeNames(athlete, formsCount);
    const now = new Date().toISOString();

    const newMatch: Match = {
      id: `match-queue-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      match_number: maxMatchNumber + 1,
      arena_code: arenaCode,
      athlete_id: athlete.id,
      athlete: athlete,
      category_name: athlete.category_name || athlete.name,
      category_type: athlete.category_type,
      level: athlete.level,
      participation_type: athlete.participation_type,
      round: round,
      forms_count: formsCount,
      poomsae_1: resolvedPoomsae.poomsae_1,
      poomsae_2: resolvedPoomsae.poomsae_2,
      active_form: 1,
      status: 'menunggu',
      is_current: false,
      operator_notes: `Antrean ${athlete.category_type.toUpperCase()} Lapangan ${arenaCode}`,
      final_score: null,
      scores: { form1_scores: {}, form2_scores: {} },
      started_at: null,
      completed_at: null,
      created_at: now,
      updated_at: now,
    };

    this.addMatches([newMatch]);
    return newMatch;
  }

  // --- ATHLETES ---
  public getAthletes(): Athlete[] {
    return [...this.athletes];
  }

  public addAthlete(athlete: Athlete) {
    const safeId = sanitizeId(athlete.id, 'ath');
    const normalized: Athlete = { ...athlete, id: safeId };
    this.athletes = [normalized, ...this.athletes];
    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore()) {
      setDoc(doc(db, 'athletes', safeId), toAthletePayload(normalized, true))
        .then(() => {
          this.firestoreSyncedDocs.athletes.add(safeId);
        })
        .catch((error) => {
          try {
            handleFirestoreError(error, OperationType.CREATE, `athletes/${safeId}`);
          } catch {
            // Logged via handleFirestoreError
          }
        });
    }
  }

  public async updateAthlete(
    athlete: Athlete
  ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> {
    const safeId = sanitizeId(athlete.id, 'ath');
    const normalized: Athlete = {
      ...athlete,
      id: safeId,
      updated_at: new Date().toISOString(),
    };
    this.athletes = this.athletes.map((a) =>
      a.id === athlete.id || sanitizeId(a.id, 'ath') === safeId ? normalized : a
    );

    const updatedMatchesForCloud: Array<{ match: Match; patch: Record<string, unknown> }> = [];
    this.matches = this.matches.map((m) => {
      if (m.athlete_id === athlete.id || sanitizeId(m.athlete_id, 'ath') === safeId) {
        const isTerminal = m.status === 'selesai' || m.status === 'dibatalkan';
        if (!isTerminal && m.category_type !== 'speed_kick') {
          const formsCount: 1 | 2 = getRequiredFormsCount({ ...m, athlete: normalized }, normalized);
          const resolvedPoomsae = resolveAthletePoomsaeNames(normalized, formsCount);
          const updatedMatch: Match = {
            ...m,
            athlete: normalized,
            forms_count: formsCount,
            poomsae_1: resolvedPoomsae.poomsae_1,
            poomsae_2: resolvedPoomsae.poomsae_2,
            updated_at: normalized.updated_at,
          };
          updatedMatchesForCloud.push({
            match: updatedMatch,
            patch: {
              athlete: sanitizeEmbeddedAthlete(normalized),
              forms_count: formsCount,
              poomsae_1: resolvedPoomsae.poomsae_1,
              poomsae_2: resolvedPoomsae.poomsae_2 ?? null,
            },
          });
          return updatedMatch;
        }
        return { ...m, athlete: normalized };
      }
      return m;
    });

    this.hasReceivedCloudAthletes = true;
    this.broadcast('SYNC_STATE');

    if (!this.canWriteToFirestore()) {
      return { ok: true, syncedToCloud: false };
    }

    try {
      const ref = doc(db, 'athletes', safeId);
      const existingSnap = await getDoc(ref);
      const isCreate = !existingSnap.exists();
      if (isCreate) {
        await setDoc(ref, toAthletePayload(normalized, true));
      } else {
        await updateDoc(ref, toAthletePayload(normalized, false));
      }
      this.firestoreSyncedDocs.athletes.add(safeId);
      if (this.isFirebaseAdmin && updatedMatchesForCloud.length > 0) {
        updatedMatchesForCloud.forEach((item) => {
          this.persistMatchUpdate(item.match, item.patch);
        });
      }
      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `athletes/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal memperbarui data atlet di cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  public bulkAddAthletes(newAthletes: Athlete[]) {
    const normalized = newAthletes.map((a) => ({ ...a, id: sanitizeId(a.id, 'ath') }));
    this.athletes = [...normalized, ...this.athletes];
    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore() && normalized.length > 0) {
      const CHUNK_SIZE = 400;
      const commitChunks = async () => {
        for (let i = 0; i < normalized.length; i += CHUNK_SIZE) {
          const chunk = normalized.slice(i, i + CHUNK_SIZE);
          const batch = writeBatch(db);
          chunk.forEach((a) => {
            batch.set(doc(db, 'athletes', a.id), toAthletePayload(a, true));
          });
          await batch.commit();
          chunk.forEach((a) => this.firestoreSyncedDocs.athletes.add(a.id));
        }
      };

      commitChunks().catch((error) => {
        try {
          handleFirestoreError(error, OperationType.CREATE, 'athletes');
        } catch {
          // Logged via handleFirestoreError
        }
      });
    }
  }

  public async deleteAthlete(
    athleteId: string
  ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> {
    const safeId = sanitizeId(athleteId, 'ath');
    this.athletes = this.athletes.filter(
      (a) => a.id !== athleteId && sanitizeId(a.id, 'ath') !== safeId
    );
    this.firestoreSyncedDocs.athletes.delete(safeId);
    this.hasReceivedCloudAthletes = true;
    this.broadcast('SYNC_STATE');

    if (!this.canWriteToFirestore()) {
      return { ok: true, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Hapus di database cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      await deleteDoc(doc(db, 'athletes', safeId));
      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `athletes/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal menghapus data atlet di cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  public async clearAllAthletes(): Promise<{
    ok: boolean;
    deletedCount: number;
    syncedToCloud: boolean;
    error?: string;
  }> {
    const localIds = new Set<string>(this.athletes.map((a) => sanitizeId(a.id, 'ath')));
    this.firestoreSyncedDocs.athletes.forEach((id) => localIds.add(id));
    const localCount = this.athletes.length;

    this.athletes = [];
    this.firestoreSyncedDocs.athletes.clear();
    this.hasReceivedCloudAthletes = true;
    this.broadcast('SYNC_STATE');

    if (!this.canWriteToFirestore()) {
      return { ok: true, deletedCount: localCount, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        deletedCount: localCount,
        syncedToCloud: false,
        error: 'Kosongkan data di database cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      const idsToDelete = new Set<string>(localIds);

      // Fetch any remaining athlete IDs from Firestore in bounded batches so cloud is completely cleared
      const athletesSnap = await getDocs(
        query(
          collection(db, 'athletes'),
          where('verification_status', 'in', ['menunggu', 'terverifikasi', 'ditolak']),
          limit(500)
        )
      );
      athletesSnap.forEach((d) => idsToDelete.add(d.id));

      const allIds = Array.from(idsToDelete);
      const CHUNK_SIZE = 400;
      for (let i = 0; i < allIds.length; i += CHUNK_SIZE) {
        const chunk = allIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.delete(doc(db, 'athletes', id));
        });
        await batch.commit();
      }

      return {
        ok: true,
        deletedCount: Math.max(localCount, allIds.length),
        syncedToCloud: true,
      };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, 'athletes');
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal mengosongkan data atlet di cloud.';
      return { ok: true, deletedCount: localCount, syncedToCloud: false, error: msg };
    }
  }

  // --- JUDGES & USERS ---
  public getJudges(): Judge[] {
    return [...this.judges];
  }

  public async updateJudge(
    judge: Judge
  ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> {
    const safeId = sanitizeId(judge.id, 'judge');
    const prevJudge = this.judges.find(
      (j) => j.id === judge.id || sanitizeId(j.id, 'judge') === safeId
    );
    const normalized: Judge = {
      ...judge,
      id: safeId,
      is_backup: judge.position === 'cadangan',
      updated_at: new Date().toISOString(),
    };
    this.judges = this.judges.map((j) =>
      j.id === judge.id || sanitizeId(j.id, 'judge') === safeId ? normalized : j
    );
    this.hasReceivedCloudJudges = true;
    this.broadcast('SYNC_STATE');

    if (!this.canWriteToFirestore()) {
      return { ok: true, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Ubah data wasit di cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      const ref = doc(db, 'judges', safeId);
      const existingSnap = await getDoc(ref);
      const isCreate = !existingSnap.exists();
      if (isCreate) {
        await setDoc(ref, toJudgePayload(normalized, true));
      } else {
        await updateDoc(ref, toJudgePayload(normalized, false));
      }
      this.firestoreSyncedDocs.judges.add(safeId);
      await this.syncJudgeCredential(normalized, prevJudge);
      void this.syncArenaRostersToFirestore(true);
      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `judges/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal memperbarui data wasit di cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  public async deleteJudge(
    judgeId: string
  ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> {
    const safeId = sanitizeId(judgeId, 'judge');
    const targetJudge = this.judges.find(
      (j) => j.id === judgeId || sanitizeId(j.id, 'judge') === safeId
    );

    this.judges = this.judges.filter(
      (j) => j.id !== judgeId && sanitizeId(j.id, 'judge') !== safeId
    );
    this.firestoreSyncedDocs.judges.delete(safeId);
    this.hasReceivedCloudJudges = true;
    this.broadcast('SYNC_STATE');

    if (!this.canWriteToFirestore()) {
      return { ok: true, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Hapus data wasit di cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      await deleteDoc(doc(db, 'judges', safeId));

      if (targetJudge) {
        const normalizedCode = normalizeJudgeCode(targetJudge.judge_code || 'J-001').slice(0, 64);
        const normalizedPin = (
          targetJudge.pin && targetJudge.pin.trim().length >= 4
            ? targetJudge.pin.trim()
            : '123456'
        ).slice(0, 32);
        const credKey = hashJudgeCredential(normalizedCode, normalizedPin);
        try {
          await deleteDoc(doc(db, 'judge_credentials', credKey));
        } catch {
          // Ignore if credential index doc did not exist
        }
      }

      void this.syncArenaRostersToFirestore(true);
      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `judges/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal menghapus data wasit di cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  public addJudge(judge: Judge) {
    const safeId = sanitizeId(judge.id, 'judge');
    const normalized: Judge = { ...judge, id: safeId };
    this.judges = [...this.judges, normalized];
    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore() && this.isFirebaseAdmin) {
      setDoc(doc(db, 'judges', safeId), toJudgePayload(normalized, true))
        .then(() => {
          this.firestoreSyncedDocs.judges.add(safeId);
          void this.syncJudgeCredential(normalized);
          void this.syncArenaRostersToFirestore(true);
        })
        .catch((error) => {
          try {
            handleFirestoreError(error, OperationType.CREATE, `judges/${safeId}`);
          } catch {
            // Logged via handleFirestoreError
          }
        });
    }
  }

  public getUsers(): User[] {
    return [...this.users];
  }

  public addUser(user: User) {
    const safeId = sanitizeId(user.id, 'user');
    const normalized: User = { ...user, id: safeId };
    this.users = [...this.users, normalized];
    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore() && this.isFirebaseAdmin) {
      setDoc(doc(db, 'users', safeId), toUserPayload(normalized, true))
        .then(() => {
          this.firestoreSyncedDocs.users.add(safeId);
          void this.syncStaffCredential(normalized);
        })
        .catch((error) => {
          try {
            handleFirestoreError(error, OperationType.CREATE, `users/${safeId}`);
          } catch {
            // Logged via handleFirestoreError
          }
        });
    }
  }

  public updateUser(user: User) {
    const safeId = sanitizeId(user.id, 'user');
    const prevUser = this.users.find((u) => u.id === user.id);
    const normalized: User = { ...user, id: safeId, updated_at: new Date().toISOString() };
    this.users = this.users.map((u) => (u.id === user.id ? normalized : u));
    this.broadcast('SYNC_STATE');

    if (this.canWriteToFirestore() && this.isFirebaseAdmin) {
      const ref = doc(db, 'users', safeId);
      const isCreate = !this.firestoreSyncedDocs.users.has(safeId);
      const writePromise = isCreate
        ? setDoc(ref, toUserPayload(normalized, true))
        : updateDoc(ref, toUserPayload(normalized, false));
      writePromise
        .then(() => {
          this.firestoreSyncedDocs.users.add(safeId);
          void this.syncStaffCredential(normalized, prevUser);
        })
        .catch((error) => {
          try {
            handleFirestoreError(
              error,
              isCreate ? OperationType.CREATE : OperationType.UPDATE,
              `users/${safeId}`
            );
          } catch {
            // Logged via handleFirestoreError
          }
        });
    }
  }

  // Add matches to schedule (safely checking existing docs so createdAt rules are never violated)
  public addMatches(newMatches: Match[]) {
    const normalized = newMatches.map((m) => ({
      ...m,
      id: sanitizeId(m.id, 'match'),
      athlete_id: sanitizeId(m.athlete_id, 'ath'),
    }));
    this.matches = [...this.matches, ...normalized];
    this.broadcastSlice('matches');

    if (this.canWriteToFirestore() && normalized.length > 0) {
      void this.enqueueMatchWrite(async () => {
        try {
          // 1. Verify referenced athletes exist in Firestore without overwriting existing docs' createdAt
          const uniqueAthleteIds = Array.from(new Set(normalized.map((m) => m.athlete_id)));
          for (const athId of uniqueAthleteIds) {
            const sampleMatch = normalized.find((m) => m.athlete_id === athId);
            await this.ensureAthleteExistsInFirestore(athId, sampleMatch?.athlete);
          }

          // 2. Write each match using its latest in-memory state (captures immediate setActiveMatch)
          const CHUNK_SIZE = 200;
          for (let i = 0; i < normalized.length; i += CHUNK_SIZE) {
            const chunk = normalized.slice(i, i + CHUNK_SIZE);
            const batch = writeBatch(db);
            let batchOps = 0;

            for (const item of chunk) {
              const latestMatch =
                this.matches.find((m) => sanitizeId(m.id, 'match') === item.id) || item;
              const matchRef = doc(db, 'matches', item.id);

              let alreadyExists = this.firestoreSyncedDocs.matches.has(item.id);
              if (!alreadyExists) {
                const existingSnap = await getDoc(matchRef);
                if (existingSnap.exists()) {
                  this.firestoreSyncedDocs.matches.add(item.id);
                  alreadyExists = true;
                }
              }

              if (alreadyExists) {
                batch.update(matchRef, {
                  status: latestMatch.status,
                  is_current: Boolean(latestMatch.is_current),
                  active_form: latestMatch.active_form === 2 ? 2 : 1,
                  operator_notes: clampString(latestMatch.operator_notes, 300),
                  updated_at: (latestMatch.updated_at || new Date().toISOString()).slice(0, 64),
                  updatedAt: serverTimestamp(),
                });
              } else {
                batch.set(matchRef, toMatchPayload(latestMatch, true));
              }
              batchOps++;
            }

            if (batchOps > 0) {
              await batch.commit();
              chunk.forEach((m) => this.firestoreSyncedDocs.matches.add(m.id));
            }
          }
        } catch (error) {
          try {
            handleFirestoreError(error, OperationType.CREATE, 'matches');
          } catch {
            // Logged via handleFirestoreError
          }
        }
      });
    }
  }

  // Clear scoring results for a single match (keeps the match schedule intact)
  public async clearMatchScore(
    matchId: string
  ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> {
    const safeId = sanitizeId(matchId, 'match');
    const now = new Date().toISOString();

    this.matches = this.matches.map((m) => {
      if (m.id !== matchId && sanitizeId(m.id, 'match') !== safeId) return m;
      return {
        ...m,
        scores: { form1_scores: {}, form2_scores: {} },
        final_score: null,
        form1_final_score: null,
        form2_final_score: null,
        speed_kick_total_points: undefined,
        status: 'menunggu' as const,
        is_current: false,
        active_form: 1 as const,
        started_at: null,
        completed_at: null,
        updated_at: now,
      };
    });
    this.broadcastSlice('matches', true);

    if (!this.canWriteToFirestore()) {
      return { ok: true, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Hapus data hasil penilaian di cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      await updateDoc(doc(db, 'matches', safeId), {
        scores: { form1_scores: {}, form2_scores: {} },
        final_score: null,
        form1_final_score: null,
        form2_final_score: null,
        speed_kick_total_points: null,
        status: 'menunggu',
        is_current: false,
        active_form: 1,
        started_at: null,
        completed_at: null,
        updated_at: now,
        updatedAt: serverTimestamp(),
      });
      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, `matches/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal menghapus skor pertandingan di cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  // Clear scoring results for ALL matches in tournament (resets scores to empty & status to menunggu)
  public async clearAllScores(): Promise<{
    ok: boolean;
    clearedCount: number;
    syncedToCloud: boolean;
    error?: string;
  }> {
    const now = new Date().toISOString();
    const localIds = new Set<string>(this.matches.map((m) => sanitizeId(m.id, 'match')));
    this.firestoreSyncedDocs.matches.forEach((id) => localIds.add(id));
    const localCount = this.matches.length;

    this.matches = this.matches.map((m) => ({
      ...m,
      scores: { form1_scores: {}, form2_scores: {} },
      final_score: null,
      form1_final_score: null,
      form2_final_score: null,
      speed_kick_total_points: undefined,
      status: 'menunggu' as const,
      is_current: false,
      active_form: 1 as const,
      started_at: null,
      completed_at: null,
      updated_at: now,
    }));
    this.broadcastSlice('matches', true);

    if (!this.canWriteToFirestore()) {
      return { ok: true, clearedCount: localCount, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        clearedCount: localCount,
        syncedToCloud: false,
        error: 'Reset hasil penilaian di cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      const idsToReset = new Set<string>(localIds);
      const matchesSnap = await getDocs(
        query(
          collection(db, 'matches'),
          where('arena_code', 'in', ['A', 'B', 'C', 'D']),
          limit(500)
        )
      );
      matchesSnap.forEach((d) => idsToReset.add(d.id));

      const allIds = Array.from(idsToReset);
      const CHUNK_SIZE = 400;
      for (let i = 0; i < allIds.length; i += CHUNK_SIZE) {
        const chunk = allIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.update(doc(db, 'matches', id), {
            scores: { form1_scores: {}, form2_scores: {} },
            final_score: null,
            form1_final_score: null,
            form2_final_score: null,
            speed_kick_total_points: null,
            status: 'menunggu',
            is_current: false,
            active_form: 1,
            started_at: null,
            completed_at: null,
            updated_at: now,
            updatedAt: serverTimestamp(),
          });
        });
        await batch.commit();
      }

      return {
        ok: true,
        clearedCount: Math.max(localCount, allIds.length),
        syncedToCloud: true,
      };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.UPDATE, 'matches');
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal menghapus seluruh hasil penilaian di cloud.';
      return { ok: true, clearedCount: localCount, syncedToCloud: false, error: msg };
    }
  }

  // Delete a single match record completely from state & Firestore
  public async deleteMatch(
    matchId: string
  ): Promise<{ ok: boolean; syncedToCloud: boolean; error?: string }> {
    const safeId = sanitizeId(matchId, 'match');
    this.matches = this.matches.filter(
      (m) => m.id !== matchId && sanitizeId(m.id, 'match') !== safeId
    );
    this.firestoreSyncedDocs.matches.delete(safeId);
    this.hasReceivedCloudMatches = true;
    this.broadcastSlice('matches', true);

    if (!this.canWriteToFirestore()) {
      return { ok: true, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        syncedToCloud: false,
        error: 'Hapus data partai di cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      await deleteDoc(doc(db, 'matches', safeId));
      return { ok: true, syncedToCloud: true };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, `matches/${safeId}`);
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal menghapus data partai di cloud.';
      return { ok: true, syncedToCloud: false, error: msg };
    }
  }

  // Delete ALL matches and scoring results completely from state & Firestore (keeps athletes, judges, users, settings)
  public async clearAllMatches(): Promise<{
    ok: boolean;
    deletedCount: number;
    syncedToCloud: boolean;
    error?: string;
  }> {
    const localIds = new Set<string>(this.matches.map((m) => sanitizeId(m.id, 'match')));
    this.firestoreSyncedDocs.matches.forEach((id) => localIds.add(id));
    const localCount = this.matches.length;

    this.matches = [];
    this.firestoreSyncedDocs.matches.clear();
    this.hasReceivedCloudMatches = true;
    this.broadcastSlice('matches', true);

    if (!this.canWriteToFirestore()) {
      return { ok: true, deletedCount: localCount, syncedToCloud: false };
    }
    if (!this.isFirebaseAdmin) {
      return {
        ok: true,
        deletedCount: localCount,
        syncedToCloud: false,
        error: 'Hapus semua partai & skor di cloud hanya diizinkan untuk akun Admin.',
      };
    }

    try {
      const idsToDelete = new Set<string>(localIds);
      const matchesSnap = await getDocs(
        query(
          collection(db, 'matches'),
          where('arena_code', 'in', ['A', 'B', 'C', 'D']),
          limit(500)
        )
      );
      matchesSnap.forEach((d) => idsToDelete.add(d.id));

      const allIds = Array.from(idsToDelete);
      const CHUNK_SIZE = 400;
      for (let i = 0; i < allIds.length; i += CHUNK_SIZE) {
        const chunk = allIds.slice(i, i + CHUNK_SIZE);
        const batch = writeBatch(db);
        chunk.forEach((id) => {
          batch.delete(doc(db, 'matches', id));
        });
        await batch.commit();
      }

      return {
        ok: true,
        deletedCount: Math.max(localCount, allIds.length),
        syncedToCloud: true,
      };
    } catch (error) {
      try {
        handleFirestoreError(error, OperationType.DELETE, 'matches');
      } catch {
        // Logged via handleFirestoreError
      }
      const msg = error instanceof Error ? error.message : 'Gagal menghapus data partai & penilaian di cloud.';
      return { ok: true, deletedCount: localCount, syncedToCloud: false, error: msg };
    }
  }
}

export const dbService = new DataService();
