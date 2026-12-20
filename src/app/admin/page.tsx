'use client';
/* eslint-disable react-hooks/set-state-in-effect */

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { 
  Trophy, Users, Calendar, Shield, Settings, 
  Database, PlaySquare, CheckCircle, XCircle, AlertTriangle, 
  RotateCcw, Download, Plus, Trash2, Edit, Save, RefreshCw,
  Video, Eye, Filter, ArrowRight, ArrowUp, ArrowDown, UserCheck, UserX, Award, Activity,
  GitBranch, Monitor, BarChart3, Search, Play, Pause, Clock, ExternalLink,
  Upload, FileSpreadsheet, Printer, Shuffle, UserPlus, Zap, SlidersHorizontal, ListOrdered, Radio
} from 'lucide-react';
import { AdminLayout } from '@/components/shared/admin-layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { TournamentSettings, Athlete, Judge, Category, User, Match, CategoryType, AthleteLevel, ParticipationType, SportBranch, BranchFilter, BracketDrawing } from '@/types/database';
import {
  formatScore,
  formatMinSecLabel,
  splitSecondsToMinSec,
  combineMinSecToSeconds,
  getYouTubeEmbedUrl,
  getActiveArenaCodes,
  buildArenaNames,
  isSpeedKickEntry,
  formatSpeedKickCategoryName,
  type ArenaCode,
} from '@/lib/utils';
import { dbService, type FirebaseStaffProfile } from '@/lib/db-service';
import {
  processCutoffAndGenerateFinals,
  processCutoffByPrestasiClass,
  groupPrestasiAthletes,
  runPrestasiClassDrawing,
  groupPemulaByClass,
  evaluatePemulaPoolStandings,
  evaluatePrestasiClassProgress,
  groupSpeedKickAthletes,
  evaluateSpeedKickPoolStandings,
  getMatchJudgeScoreBreakdown,
  getRequiredFormsCount,
  isPrestasiTwoVideoTarget,
  resolveJudgeVideoConfig,
  POOMSAE_TAEGEUK_SUGGESTIONS,
  resolveAthletePoomsaeNames,
  buildManualPemulaDrawingPayload,
  type PrestasiBracketClass,
  type PemulaBracketClass,
  type PemulaPoolGroup,
  type ManualPoolDraftItem,
  type SpeedKickBracketClass,
  type SpeedKickPoolGroup,
  type PoomsaeStyle,
} from '@/lib/bracket-logic';
import { RecapModal } from '@/components/shared/recap-modal';
import { ImportAthletesModal } from '@/components/shared/import-athletes';
import { exportAthletesToExcel, exportMatchesToCSV, printRecapSheet } from '@/lib/export-utils';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';

function AdminContent() {
  const searchParams = useSearchParams();
  const { user: firebaseUser, isAdminUser, staffSession, isStaffCloudSynced, signInWithGoogle } = useFirebaseAuth();
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [staffProfiles, setStaffProfiles] = useState<FirebaseStaffProfile[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [savingStaffUid, setSavingStaffUid] = useState<string | null>(null);
  const tabParam = searchParams.get('tab');

  type AdminTab = 'console' | 'settings' | 'pendaftaran' | 'verifikasi' | 'wasit' | 'bracket' | 'pemula' | 'speedkick' | 'rekap' | 'monitor' | 'reset';

  const [activeTab, setActiveTab] = useState<AdminTab>(
    tabParam === 'klasemen' ? 'rekap' : (tabParam as AdminTab) || 'verifikasi'
  );

  useEffect(() => {
    setActiveTab(tabParam === 'klasemen' ? 'rekap' : (tabParam as AdminTab) || 'verifikasi');
  }, [tabParam]);

  const [prestasiAgeFilter, setPrestasiAgeFilter] = useState<string>('ALL');
  const [prestasiGenderFilter, setPrestasiGenderFilter] = useState<'ALL' | 'Putra' | 'Putri' | 'Campuran'>('ALL');
  const [prestasiDrawFilter, setPrestasiDrawFilter] = useState<'ALL' | 'DRAWN' | 'UNDRAWN'>('ALL');
  const [selectedPrestasiArena, setSelectedPrestasiArena] = useState<Record<string, ArenaCode>>({});
  const [drawingClassKey, setDrawingClassKey] = useState<string | null>(null);
  const [isDrawingAll, setIsDrawingAll] = useState(false);
  const [resetDrawingTarget, setResetDrawingTarget] = useState<
    | { mode: 'single'; cls: PrestasiBracketClass; scheduledCount: number }
    | { mode: 'all'; classes: PrestasiBracketClass[] }
    | null
  >(null);
  const [isResettingDrawing, setIsResettingDrawing] = useState(false);

  // Dedicated Bagan Pemula states
  const [pemulaPoolSize, setPemulaPoolSize] = useState<3 | 4>(3);
  const [pemulaAgeFilter, setPemulaAgeFilter] = useState<string>('ALL');
  const [pemulaGenderFilter, setPemulaGenderFilter] = useState<'ALL' | 'Putra' | 'Putri' | 'Campuran'>('ALL');
  const [pemulaDrawFilter, setPemulaDrawFilter] = useState<'ALL' | 'DRAWN' | 'UNDRAWN'>('ALL');
  const [selectedPemulaArena, setSelectedPemulaArena] = useState<Record<string, ArenaCode>>({});
  const [drawingPemulaClassKey, setDrawingPemulaClassKey] = useState<string | null>(null);
  const [isDrawingAllPemula, setIsDrawingAllPemula] = useState(false);
  const [resetPemulaDrawingTarget, setResetPemulaDrawingTarget] = useState<
    | { mode: 'single'; cls: PemulaBracketClass; scheduledCount: number }
    | { mode: 'all'; classes: PemulaBracketClass[] }
    | null
  >(null);
  const [isResettingPemulaDrawing, setIsResettingPemulaDrawing] = useState(false);
  const [manualPlotTargetClass, setManualPlotTargetClass] = useState<PemulaBracketClass | null>(null);
  const [manualPlotDraftPools, setManualPlotDraftPools] = useState<ManualPoolDraftItem[]>([]);
  const [isSavingManualPlot, setIsSavingManualPlot] = useState(false);

  // Dedicated Bagan Speed Kicking states (same pool concept as Bagan Pemula)
  const [speedKickPoolSize, setSpeedKickPoolSize] = useState<3 | 4>(3);
  const [speedKickAgeFilter, setSpeedKickAgeFilter] = useState<string>('ALL');
  const [speedKickGenderFilter, setSpeedKickGenderFilter] = useState<'ALL' | 'Putra' | 'Putri' | 'Campuran'>('ALL');
  const [speedKickDrawFilter, setSpeedKickDrawFilter] = useState<'ALL' | 'DRAWN' | 'UNDRAWN'>('ALL');
  const [selectedSpeedKickArena, setSelectedSpeedKickArena] = useState<Record<string, ArenaCode>>({});
  const [drawingSpeedKickClassKey, setDrawingSpeedKickClassKey] = useState<string | null>(null);
  const [isDrawingAllSpeedKick, setIsDrawingAllSpeedKick] = useState(false);
  const [resetSpeedKickDrawingTarget, setResetSpeedKickDrawingTarget] = useState<
    | { mode: 'single'; cls: SpeedKickBracketClass; scheduledCount: number }
    | { mode: 'all'; classes: SpeedKickBracketClass[] }
    | null
  >(null);
  const [isResettingSpeedKickDrawing, setIsResettingSpeedKickDrawing] = useState(false);

  const [alertMessage, setAlertMessage] = useState('');
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);
  const [editingAthleteBranch, setEditingAthleteBranch] = useState<'poomsae' | 'speed_kick'>('poomsae');
  const [editingPoomsaeStyle, setEditingPoomsaeStyle] = useState<PoomsaeStyle>('Recognized');
  const [editingForm2Min, setEditingForm2Min] = useState<string>('');
  const [editingForm2Sec, setEditingForm2Sec] = useState<string>('');
  const [isSavingAthlete, setIsSavingAthlete] = useState(false);
  const [athleteToDelete, setAthleteToDelete] = useState<Athlete | null>(null);
  const [isDeletingAthlete, setIsDeletingAthlete] = useState(false);
  const [clearAthletesOpen, setClearAthletesOpen] = useState(false);
  const [isClearingAthletes, setIsClearingAthletes] = useState(false);
  const [scoreToClear, setScoreToClear] = useState<Match | null>(null);
  const [isClearingSingleScore, setIsClearingSingleScore] = useState(false);
  const [clearScoresOpen, setClearScoresOpen] = useState(false);
  const [isClearingScores, setIsClearingScores] = useState(false);
  const [clearMatchesOpen, setClearMatchesOpen] = useState(false);
  const [isClearingMatches, setIsClearingMatches] = useState(false);
  const [editingJudge, setEditingJudge] = useState<Judge | null>(null);
  const [isSavingJudge, setIsSavingJudge] = useState(false);
  const [judgeToDelete, setJudgeToDelete] = useState<Judge | null>(null);
  const [isDeletingJudge, setIsDeletingJudge] = useState(false);

  // Real-time Database State
  const [settings, setSettings] = useState<TournamentSettings>(dbService.getSettings());
  const [athletes, setAthletes] = useState<Athlete[]>(dbService.getAthletes());
  const [judges, setJudges] = useState<Judge[]>(dbService.getJudges());
  const [users, setUsers] = useState<User[]>(dbService.getUsers());
  const [matches, setMatches] = useState<Match[]>(dbService.getMatches());
  const [bracketDrawings, setBracketDrawings] = useState<Record<string, BracketDrawing>>(
    dbService.getBracketDrawings()
  );
  const [selectedArenaConsole, setSelectedArenaConsole] = useState<ArenaCode>('A');

  // Subscribe to dbService
  useEffect(() => {
    const handleSync = () => {
      const latestSettings = dbService.getSettings();
      setSettings(latestSettings);
      const validArenas = getActiveArenaCodes(latestSettings.arena_count);
      setSelectedArenaConsole((prev) => (validArenas.includes(prev) ? prev : validArenas[0]));
      setAthletes(dbService.getAthletes());
      setJudges(dbService.getJudges());
      setUsers(dbService.getUsers());
      setMatches(dbService.getMatches());
      setBracketDrawings(dbService.getBracketDrawings());
    };

    handleSync();
    const unsub = dbService.subscribe(handleSync);
    return () => unsub();
  }, []);

  const loadFirebaseStaff = async () => {
    if (!isAdminUser) return;
    setLoadingStaff(true);
    try {
      const list = await dbService.getFirebaseStaffProfiles();
      setStaffProfiles(list);
    } catch (err) {
      setAlertMessage(`Gagal memuat daftar akun Google: ${(err as Error).message}`);
    } finally {
      setLoadingStaff(false);
    }
  };

  useEffect(() => {
    if (activeTab !== 'wasit' || !isAdminUser || !isStaffCloudSynced) return;
    let active = true;
    dbService
      .getFirebaseStaffProfiles()
      .then((list) => {
        if (active) setStaffProfiles(list);
      })
      .catch((err) => {
        if (active) setAlertMessage(`Gagal memuat daftar akun Google: ${(err as Error).message}`);
      });
    return () => {
      active = false;
    };
  }, [activeTab, isAdminUser, firebaseUser?.uid, isStaffCloudSynced]);

  const handleUpdateStaffRole = async (
    profile: FirebaseStaffProfile,
    nextRole: FirebaseStaffProfile['role'],
    nextArena: string | null
  ) => {
    setSavingStaffUid(profile.uid);
    try {
      await dbService.updateFirebaseStaffRole(
        profile.uid,
        profile.email,
        profile.displayName,
        nextRole,
        nextArena
      );
      setStaffProfiles((prev) =>
        prev.map((p) =>
          p.uid === profile.uid ? { ...p, role: nextRole, assigned_arena: nextArena } : p
        )
      );
      setAlertMessage(`Peran akun Google "${profile.email}" berhasil diubah menjadi ${nextRole.toUpperCase()}.`);
    } catch (err) {
      setAlertMessage(`Gagal mengubah peran akun: ${(err as Error).message}`);
    } finally {
      setSavingStaffUid(null);
    }
  };

  // Form states & Single Source of Truth for Active Branch in Verifikasi Atlet
  const VERIFIKASI_BRANCH_STORAGE_KEY = 'poomsae_verifikasi_branch_filter';
  const [searchAthlete, setSearchAthlete] = useState('');
  const [athleteBranchFilter, setAthleteBranchFilter] = useState<BranchFilter>('all');
  const [verifikasiCategoryFilter, setVerifikasiCategoryFilter] = useState<string>('ALL');
  const [verifikasiLevelFilter, setVerifikasiLevelFilter] = useState<string>('ALL');
  const [verifikasiContingentFilter, setVerifikasiContingentFilter] = useState<string>('ALL');
  const [verifikasiAgeGroupFilter, setVerifikasiAgeGroupFilter] = useState<string>('ALL');
  const [verifikasiGenderFilter, setVerifikasiGenderFilter] = useState<string>('ALL');
  const [lastFormBranch, setLastFormBranch] = useState<SportBranch>('poomsae');
  const [searchJudge, setSearchJudge] = useState('');
  const [syncingJudgeCreds, setSyncingJudgeCreds] = useState(false);
  const [syncingStaffCreds, setSyncingStaffCreds] = useState(false);
  const [editingUserPinId, setEditingUserPinId] = useState<string | null>(null);
  const [editingUserPinValue, setEditingUserPinValue] = useState('');

  const activeArenas = getActiveArenaCodes(settings.arena_count);

  // Persist & restore active branch across page refreshes
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const saved = window.sessionStorage.getItem(VERIFIKASI_BRANCH_STORAGE_KEY);
    if (saved === 'all' || saved === 'poomsae' || saved === 'speed_kick') {
      queueMicrotask(() => {
        setAthleteBranchFilter(saved);
        if (saved === 'poomsae' || saved === 'speed_kick') {
          setLastFormBranch(saved);
        }
      });
    }
  }, []);

  // Active form branch for the dedicated Pendaftaran Atlet tab
  const activeFormBranch: SportBranch = lastFormBranch;

  // New Athlete state (for dedicated Pendaftaran Atlet tab)
  const [newAthlete, setNewAthlete] = useState({
    name: '',
    athlete2_name: '',
    idbagan: '',
    poomsae_style: 'Recognized' as PoomsaeStyle,
    level: 'prestasi' as AthleteLevel,
    participation_type: 'individu' as ParticipationType,
    age_group: 'Senior',
    contingent: '',
    province: 'DKI Jakarta',
    gender: 'Putra' as 'Putra' | 'Putri' | 'Campuran',
    dan_level: 'Dan I',
    youtube_url: '',
    youtube_url_2: '',
    form2_start_min: '',
    form2_start_sec: '',
    poomsae_1: '',
    poomsae_2: '',
  });

  const handleSelectFormBranch = (nextBranch: SportBranch) => {
    setLastFormBranch(nextBranch);
    if (nextBranch === 'speed_kick') {
      setNewAthlete((prev) => ({
        ...prev,
        participation_type: 'individu',
        athlete2_name: '',
        gender: prev.gender === 'Campuran' ? 'Putra' : prev.gender,
        age_group: prev.age_group === 'Pra-Cadet' ? 'Pra-Cadet A' : prev.age_group,
      }));
    } else {
      setNewAthlete((prev) => ({
        ...prev,
        age_group:
          prev.age_group === 'Pra-Cadet A' || prev.age_group === 'Pra-Cadet B'
            ? 'Pra-Cadet'
            : prev.age_group,
      }));
    }
  };

  const handleSelectVerifikasiBranch = (nextBranch: BranchFilter) => {
    setAthleteBranchFilter(nextBranch);
    setVerifikasiCategoryFilter('ALL');
    setVerifikasiLevelFilter('ALL');
    setVerifikasiContingentFilter('ALL');
    setVerifikasiAgeGroupFilter('ALL');
    setVerifikasiGenderFilter('ALL');
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(VERIFIKASI_BRANCH_STORAGE_KEY, nextBranch);
    }
  };

  const handleResetVerifikasiFilters = () => {
    setSearchAthlete('');
    setVerifikasiCategoryFilter('ALL');
    setVerifikasiLevelFilter('ALL');
    setVerifikasiContingentFilter('ALL');
    setVerifikasiAgeGroupFilter('ALL');
    setVerifikasiGenderFilter('ALL');
  };

  // New Judge state
  const [newJudge, setNewJudge] = useState({
    name: '',
    judge_code: '',
    pin: '',
    rank: 'Wasit Nasional Madya',
    organization: 'PBTI',
    assigned_arena: 'A',
    position: 'J1' as 'J1' | 'J2' | 'J3' | 'J4' | 'J5' | 'cadangan',
    is_backup: false,
  });

  // New User state
  const [newUser, setNewUser] = useState({
    name: '',
    username: '',
    pin: '',
    email: '',
    role: 'operator' as User['role'],
    assigned_arena: 'A',
  });

  // Settings form state
  const [settingsForm, setSettingsForm] = useState<TournamentSettings>(settings);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setSettingsForm(settings);
  }, [settings]);

  // Reset Input state
  const [resetInput, setResetInput] = useState('');

  // Athlete Actions
  const handleVerifyAthlete = (id: string, status: 'terverifikasi' | 'ditolak') => {
    const ath = athletes.find(a => a.id === id);
    if (!ath) return;
    const updated = { ...ath, verification_status: status };
    dbService.updateAthlete(updated);
    setAlertMessage(`Status atlet "${ath.name}" berhasil diubah menjadi ${status.toUpperCase()}`);
  };

  const handleVerifyAllAthletes = () => {
    const targets = filteredAthletes.filter((a) => a.verification_status !== 'terverifikasi');
    if (targets.length === 0) {
      setAlertMessage('Seluruh atlet pada daftar yang ditampilkan sudah berstatus Terverifikasi.');
      return;
    }
    targets.forEach((a) => {
      const updated = { ...a, verification_status: 'terverifikasi' as const };
      dbService.updateAthlete(updated);
    });
    setAlertMessage(`Berhasil memverifikasi ${targets.length} atlet sekaligus!`);
  };

  const handleExportVerifikasiExcel = () => {
    exportAthletesToExcel(filteredAthletes, 'data-verifikasi-atlet.xlsx');
  };

  const handleUpdateYouTubeUrl = (id: string, url: string, slot: 1 | 2 = 1) => {
    const ath = athletes.find(a => a.id === id);
    if (!ath) return;
    const trimmed = url.trim();
    const updated: Athlete =
      slot === 2
        ? { ...ath, youtube_url_2: trimmed || null }
        : { ...ath, youtube_url: trimmed || null };
    dbService.updateAthlete(updated);
    setAlertMessage(
      `Tautan YouTube${slot === 2 ? ' Form 2' : ''} atlet "${ath.name}" berhasil diperbarui!`
    );
  };

  const handleUpdateForm2StartSeconds = (id: string, seconds: number | null) => {
    const ath = athletes.find((a) => a.id === id);
    if (!ath) return;
    if ((ath.form2_start_seconds ?? null) === (seconds ?? null)) return;
    const updated: Athlete = { ...ath, form2_start_seconds: seconds };
    void dbService.updateAthlete(updated);
    const label = formatMinSecLabel(seconds);
    setAlertMessage(
      label
        ? `Waktu mulai Gerakan 2 atlet "${ath.name}" disimpan (${label}).`
        : `Waktu mulai Gerakan 2 atlet "${ath.name}" dikosongkan.`
    );
  };

  const handleUpdatePoomsaeName = (id: string, slot: 1 | 2, value: string) => {
    const ath = athletes.find((a) => a.id === id);
    if (!ath || isSpeedKickEntry(ath)) return;
    const trimmed = value.trim().slice(0, 120) || null;
    const currentVal = slot === 2 ? (ath.poomsae_2 || null) : (ath.poomsae_1 || null);
    if (currentVal === trimmed) return;
    const updated: Athlete =
      slot === 2 ? { ...ath, poomsae_2: trimmed } : { ...ath, poomsae_1: trimmed };
    void dbService.updateAthlete(updated);
    setAlertMessage(
      `Nama Taegeuk${slot === 2 ? ' Gerakan 2' : ''} atlet "${ath.name}" diperbarui!`
    );
  };

  const handleOpenEditAthlete = (ath: Athlete) => {
    const isSpeedKick = isSpeedKickEntry(ath);
    const detectedStyle: PoomsaeStyle =
      ath.category_name?.toLowerCase().includes('freestyle') ? 'Freestyle' : 'Recognized';
    setEditingAthleteBranch(isSpeedKick ? 'speed_kick' : 'poomsae');
    setEditingPoomsaeStyle(detectedStyle);
    const hasStart = typeof ath.form2_start_seconds === 'number' && ath.form2_start_seconds > 0;
    const split = splitSecondsToMinSec(ath.form2_start_seconds);
    setEditingForm2Min(hasStart ? String(split.minutes) : '');
    setEditingForm2Sec(hasStart ? String(split.seconds).padStart(2, '0') : '');
    setEditingAthlete({
      ...ath,
      idbagan: ath.idbagan || '',
      level: isSpeedKick ? null : ath.level || (ath.category_type === 'festival' ? 'pemula' : 'prestasi'),
    });
  };

  const handleSaveEditAthlete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingAthlete || isSavingAthlete) return;

    const trimmedName = editingAthlete.name.trim();
    if (!trimmedName) {
      setAlertMessage('Nama lengkap atlet wajib diisi.');
      return;
    }

    const isSpeedKick = editingAthleteBranch === 'speed_kick';
    const resolvedParticipation: ParticipationType = isSpeedKick
      ? 'individu'
      : editingAthlete.participation_type;
    const trimmedAthlete2 = (editingAthlete.athlete2_name || '').trim();
    if (!isSpeedKick && resolvedParticipation === 'pair' && !trimmedAthlete2) {
      setAlertMessage('Nama Atlet 2 wajib diisi untuk kategori Pair Poomsae.');
      return;
    }

    const resolvedLevel: AthleteLevel | null = isSpeedKick
      ? null
      : editingAthlete.level === 'pemula'
        ? 'pemula'
        : 'prestasi';
    const resolvedCategoryType: CategoryType = isSpeedKick
      ? 'speed_kick'
      : resolvedLevel === 'pemula'
        ? 'festival'
        : 'prestasi';
    const resolvedGender: 'Putra' | 'Putri' | 'Campuran' =
      (isSpeedKick || resolvedParticipation === 'individu') && editingAthlete.gender === 'Campuran'
        ? 'Putra'
        : editingAthlete.gender || 'Putra';
    const resolvedAgeGroup = (editingAthlete.age_group || 'Senior').trim();
    const levelLabel = resolvedLevel === 'pemula' ? 'Pemula' : 'Prestasi';
    const resolvedCategoryName = isSpeedKick
      ? formatSpeedKickCategoryName(resolvedAgeGroup, resolvedGender)
      : `Poomsae ${editingPoomsaeStyle} ${resolvedAgeGroup} ${resolvedGender} ${levelLabel} ${resolvedParticipation === 'pair' ? 'Pair' : 'Individu'}`;
    const trimmedUrl1 = (editingAthlete.youtube_url || '').trim();
    const trimmedUrl2 = (editingAthlete.youtube_url_2 || '').trim();

    const updatedAthlete: Athlete = {
      ...editingAthlete,
      name: trimmedName,
      athlete2_name: !isSpeedKick && resolvedParticipation === 'pair' ? trimmedAthlete2 : null,
      initials: trimmedName
        .split(/\s+/)
        .filter(Boolean)
        .map((w) => w[0])
        .join('')
        .slice(0, 3)
        .toUpperCase(),
      category_id: isSpeedKick ? 'cat-speed_kick' : `cat-poomsae-${resolvedCategoryType}`,
      category_name: resolvedCategoryName,
      idbagan: (editingAthlete.idbagan || '').trim().slice(0, 100) || null,
      category_type: resolvedCategoryType,
      level: resolvedLevel,
      participation_type: resolvedParticipation,
      age_group: resolvedAgeGroup,
      gender: resolvedGender,
      dan_level:
        (editingAthlete.dan_level || '').trim() ||
        (isSpeedKick ? 'Geup 4' : resolvedLevel === 'pemula' ? 'Geup 4' : 'Dan I'),
      contingent: (editingAthlete.contingent || '').trim() || '-',
      province: (editingAthlete.province || '').trim() || '-',
      youtube_url: trimmedUrl1 || null,
      youtube_url_2: !isSpeedKick && trimmedUrl2 ? trimmedUrl2 : null,
      form2_start_seconds: !isSpeedKick
        ? combineMinSecToSeconds(editingForm2Min, editingForm2Sec)
        : null,
      poomsae_1: !isSpeedKick ? (editingAthlete.poomsae_1 || '').trim().slice(0, 120) || null : null,
      poomsae_2:
        !isSpeedKick
          ? (editingAthlete.poomsae_2 || '').trim().slice(0, 120) || null
          : null,
      verification_notes: (editingAthlete.verification_notes || '').trim() || null,
      updated_at: new Date().toISOString(),
    };

    setIsSavingAthlete(true);
    try {
      const result = await dbService.updateAthlete(updatedAthlete);
      setEditingAthlete(null);
      if (result.error) {
        setAlertMessage(`Data atlet "${updatedAthlete.name}" disimpan lokal (${result.error})`);
      } else {
        setAlertMessage(`Data atlet "${updatedAthlete.name}" berhasil diperbarui.`);
      }
    } finally {
      setIsSavingAthlete(false);
    }
  };

  const handleConfirmDeleteAthlete = async () => {
    if (!athleteToDelete || isDeletingAthlete) return;
    setIsDeletingAthlete(true);
    try {
      const targetName = athleteToDelete.name;
      const result = await dbService.deleteAthlete(athleteToDelete.id);
      setAthleteToDelete(null);
      if (result.error) {
        setAlertMessage(`Data atlet "${targetName}" dihapus lokal (${result.error})`);
      } else {
        setAlertMessage(`Data atlet "${targetName}" berhasil dihapus.`);
      }
    } finally {
      setIsDeletingAthlete(false);
    }
  };

  const handleConfirmClearAllAthletes = async () => {
    if (isClearingAthletes) return;
    setIsClearingAthletes(true);
    try {
      const result = await dbService.clearAllAthletes();
      setClearAthletesOpen(false);
      if (result.error) {
        setAlertMessage(`Seluruh data atlet dikosongkan secara lokal (${result.error})`);
      } else {
        setAlertMessage(`Seluruh data atlet (${result.deletedCount} data) berhasil dikosongkan.`);
      }
    } finally {
      setIsClearingAthletes(false);
    }
  };

  const handleCreateAthlete = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = newAthlete.name.trim();
    if (!trimmedName) return;

    const isSpeedKick = activeFormBranch === 'speed_kick';
    const resolvedLevel: AthleteLevel | null = isSpeedKick
      ? null
      : newAthlete.level === 'pemula'
        ? 'pemula'
        : 'prestasi';
    const resolvedCategoryType: CategoryType = isSpeedKick
      ? 'speed_kick'
      : resolvedLevel === 'pemula'
        ? 'festival'
        : 'prestasi';
    const resolvedParticipation: ParticipationType = isSpeedKick ? 'individu' : newAthlete.participation_type;
    const resolvedGender: 'Putra' | 'Putri' | 'Campuran' =
      (isSpeedKick || resolvedParticipation === 'individu') && newAthlete.gender === 'Campuran'
        ? 'Putra'
        : newAthlete.gender;
    const levelLabel = resolvedLevel === 'pemula' ? 'Pemula' : 'Prestasi';
    const resolvedCategoryName = isSpeedKick
      ? formatSpeedKickCategoryName(newAthlete.age_group, resolvedGender)
      : `Poomsae ${newAthlete.poomsae_style} ${newAthlete.age_group} ${resolvedGender} ${levelLabel} ${resolvedParticipation === 'pair' ? 'Pair' : 'Individu'}`;

    const athlete: Athlete = {
      id: `ath-${isSpeedKick ? 'sk' : 'pm'}-${Date.now()}`,
      name: trimmedName,
      athlete2_name: !isSpeedKick && resolvedParticipation === 'pair' ? newAthlete.athlete2_name.trim() || null : null,
      initials: trimmedName.split(/\s+/).filter(Boolean).map(w => w[0]).join('').slice(0, 3).toUpperCase(),
      category_id: isSpeedKick ? 'cat-speed_kick' : `cat-poomsae-${resolvedCategoryType}`,
      category_name: resolvedCategoryName,
      idbagan: newAthlete.idbagan.trim().slice(0, 100) || null,
      category_type: resolvedCategoryType,
      level: resolvedLevel,
      participation_type: resolvedParticipation,
      contingent: newAthlete.contingent.trim() || '-',
      province: newAthlete.province.trim() || '-',
      age_group: newAthlete.age_group,
      gender: resolvedGender,
      dan_level: newAthlete.dan_level.trim() || (isSpeedKick ? 'Geup 4' : resolvedLevel === 'pemula' ? 'Geup 4' : 'Dan I'),
      youtube_url: newAthlete.youtube_url.trim() || null,
      youtube_url_2:
        !isSpeedKick && newAthlete.youtube_url_2.trim()
          ? newAthlete.youtube_url_2.trim()
          : null,
      form2_start_seconds:
        !isSpeedKick
          ? combineMinSecToSeconds(newAthlete.form2_start_min, newAthlete.form2_start_sec)
          : null,
      poomsae_1: !isSpeedKick ? newAthlete.poomsae_1.trim().slice(0, 120) || null : null,
      poomsae_2:
        !isSpeedKick
          ? newAthlete.poomsae_2.trim().slice(0, 120) || null
          : null,
      verification_status: 'terverifikasi',
      verification_notes: `Didaftarkan di cabang ${isSpeedKick ? 'Speed Kicking' : `Poomsae ${newAthlete.poomsae_style}`}`,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    dbService.addAthlete(athlete);
    setAlertMessage(
      `Atlet "${athlete.name}" berhasil didaftarkan di cabang ${isSpeedKick ? 'Speed Kicking' : 'Poomsae'} (${resolvedCategoryName}).`
    );
    setNewAthlete({
      name: '',
      athlete2_name: '',
      idbagan: '',
      poomsae_style: newAthlete.poomsae_style,
      level: newAthlete.level,
      participation_type: 'individu',
      age_group: newAthlete.age_group,
      contingent: '',
      province: 'DKI Jakarta',
      gender: 'Putra',
      dan_level: isSpeedKick ? 'Geup 4' : newAthlete.level === 'pemula' ? 'Geup 4' : 'Dan I',
      youtube_url: '',
      youtube_url_2: '',
      form2_start_min: '',
      form2_start_sec: '',
      poomsae_1: '',
      poomsae_2: '',
    });
  };

  // Judge Actions
  const handleCreateJudge = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newJudge.name || !newJudge.judge_code) return;

    const j: Judge = {
      id: `j-${Date.now()}`,
      name: newJudge.name,
      judge_code: newJudge.judge_code,
      pin: newJudge.pin || '123456',
      rank: newJudge.rank,
      organization: newJudge.organization,
      assigned_arena: newJudge.assigned_arena,
      position: newJudge.position,
      is_backup: newJudge.position === 'cadangan',
      status: 'active',
      is_online: true,
      last_ping: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    dbService.addJudge(j);
    setAlertMessage(`Juri "${j.name}" (${j.judge_code}) berhasil ditambahkan ke Arena ${j.assigned_arena}.`);
    setNewJudge({
      name: '',
      judge_code: '',
      pin: '',
      rank: 'Wasit Nasional Madya',
      organization: 'PBTI',
      assigned_arena: 'A',
      position: 'J1',
      is_backup: false,
    });
  };

  // User Actions
  const handleCreateUser = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUser.name || !newUser.username) return;
    const trimmedPin = newUser.pin.trim();
    if ((newUser.role === 'admin' || newUser.role === 'operator') && trimmedPin.length < 4) {
      setAlertMessage('PIN / kata sandi Admin & Operator minimal 4 karakter.');
      return;
    }

    const u: User = {
      id: `u-${Date.now()}`,
      name: newUser.name.trim(),
      username: newUser.username.trim(),
      pin: trimmedPin || '1234',
      email: newUser.email.trim() || `${newUser.username.trim()}@pbti-poomsae.id`,
      role: newUser.role,
      assigned_arena: newUser.assigned_arena,
      status: 'active',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    dbService.addUser(u);
    setAlertMessage(
      `Petugas "${u.name}" (${u.username}, Role: ${u.role.toUpperCase()}) berhasil ditambahkan & disinkronkan untuk auto-connect Firebase.`
    );
    setNewUser({
      name: '',
      username: '',
      pin: '',
      email: '',
      role: 'operator',
      assigned_arena: 'A',
    });
  };

  // Settings Save
  const handleSaveSettings = (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedSettings: TournamentSettings = {
      ...settingsForm,
      arena_names: buildArenaNames(settingsForm.arena_count),
    };
    dbService.updateSettings(normalizedSettings);
    const validArenas = getActiveArenaCodes(normalizedSettings.arena_count);
    setSelectedArenaConsole((prev) => (validArenas.includes(prev) ? prev : validArenas[0]));
    setAlertMessage('Pengaturan kejuaraan berhasil disimpan dan disinkronkan ke seluruh stasiun!');
  };

  // Cut-off & Bracket Generation (diproses per kelas Prestasi: Usia • Gender • Tipe Poomsae)
  const handleRunCutoff = () => {
    const arenaMatches = matches.filter(m => m.arena_code === selectedArenaConsole);
    const maxNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), 300);
    const result = processCutoffByPrestasiClass(arenaMatches, settings, maxNum);
    if (result.advancedMatches.length === 0) {
      setAlertMessage('Belum ada partai penyisihan Prestasi dengan skor selesai di lapangan ini untuk diproses cut-off.');
      return;
    }
    dbService.addMatches(result.advancedMatches);
    setAlertMessage(
      `Berhasil memproses Cut-Off per kelas (${result.processedClasses.length} kelas bagan)! ${result.advancedMatches.length} atlet lolos ke babak Final dengan urutan nilai terkecil ke terbesar.`
    );
  };

  // Run Cut-Off for a specific Prestasi Bracket Class
  const handleRunCutoffForClass = (cls: PrestasiBracketClass) => {
    const classAthleteIds = new Set(cls.athletes.map((a) => a.id));
    const classPrelimMatches = matches.filter(
      (m) =>
        classAthleteIds.has(m.athlete_id) &&
        m.level === 'prestasi' &&
        m.round === 'penyisihan' &&
        m.status === 'selesai' &&
        (m.final_score ?? 0) > 0
    );
    if (classPrelimMatches.length === 0) {
      setAlertMessage(`Belum ada partai penyisihan selesai untuk kelas "${cls.className}".`);
      return;
    }
    const arena = classPrelimMatches[0].arena_code;
    const maxNum = matches
      .filter((m) => m.arena_code === arena)
      .reduce((max, m) => Math.max(max, m.match_number), 300);
    const result = processCutoffAndGenerateFinals(classPrelimMatches, settings, maxNum);
    const taggedMatches = result.advancedMatches.map((fm) => ({
      ...fm,
      group_name: cls.className.slice(0, 120),
    }));
    dbService.addMatches(taggedMatches);
    setAlertMessage(
      `Cut-Off kelas "${cls.className}" selesai! ${taggedMatches.length} atlet lolos ke babak Final Lapangan ${arena}.`
    );
  };

  // Run official random drawing (Urutan Tampil) for a single Prestasi class
  const handleDrawPrestasiClass = async (cls: PrestasiBracketClass) => {
    if (cls.athletes.length === 0) return;
    setDrawingClassKey(cls.key);
    await new Promise((resolve) => setTimeout(resolve, 480));
    try {
      const drawnAthletes = runPrestasiClassDrawing(
        cls.athletes,
        cls.isDrawn ? cls.athletes.map((a) => a.id) : undefined
      );
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin';
      await dbService.saveBracketDrawing({
        id: cls.drawId,
        class_key: cls.key,
        class_name: cls.className,
        gender: cls.gender,
        age_group: cls.ageGroup,
        ordered_athlete_ids: drawnAthletes.map((a) => a.id),
        drawn_at: new Date().toISOString(),
        drawn_by: drawnBy,
        draw_count: (cls.drawCount || 0) + 1,
      });
      setAlertMessage(
        `Drawing kelas "${cls.className}" selesai! Urutan Tampil resmi (#1 s/d #${drawnAthletes.length}) telah disimpan.`
      );
    } finally {
      setDrawingClassKey(null);
    }
  };

  // Run official random drawing for all currently filtered Prestasi classes
  const handleDrawAllPrestasiClasses = async (classesToDraw: PrestasiBracketClass[]) => {
    const nonEmpty = classesToDraw.filter((c) => c.athletes.length > 0);
    if (nonEmpty.length === 0) {
      setAlertMessage('Tidak ada kelas Bagan Prestasi yang dapat di-drawing.');
      return;
    }
    setIsDrawingAll(true);
    await new Promise((resolve) => setTimeout(resolve, 550));
    try {
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin';
      const nowIso = new Date().toISOString();
      const drawings: BracketDrawing[] = nonEmpty.map((cls) => {
        const drawnAthletes = runPrestasiClassDrawing(
          cls.athletes,
          cls.isDrawn ? cls.athletes.map((a) => a.id) : undefined
        );
        return {
          id: cls.drawId,
          class_key: cls.key,
          class_name: cls.className,
          gender: cls.gender,
          age_group: cls.ageGroup,
          ordered_athlete_ids: drawnAthletes.map((a) => a.id),
          drawn_at: nowIso,
          drawn_by: drawnBy,
          draw_count: (cls.drawCount || 0) + 1,
        };
      });
      await dbService.saveMultipleBracketDrawings(drawings);
      setAlertMessage(
        `Drawing selesai untuk ${drawings.length} kelas Bagan Prestasi! Seluruh Urutan Tampil resmi telah tersimpan.`
      );
    } finally {
      setIsDrawingAll(false);
    }
  };

  const handleConfirmResetDrawing = async () => {
    if (!resetDrawingTarget) return;
    setIsResettingDrawing(true);
    try {
      if (resetDrawingTarget.mode === 'single') {
        const { cls } = resetDrawingTarget;
        await dbService.resetBracketDrawing(cls.drawId);
        setAlertMessage(
          `Drawing kelas "${cls.className}" berhasil dibatalkan dan dikembalikan ke urutan abjad.`
        );
      } else {
        const drawnIds = resetDrawingTarget.classes.map((c) => c.drawId);
        await dbService.resetMultipleBracketDrawings(drawnIds);
        setAlertMessage(
          `Drawing untuk ${drawnIds.length} kelas Bagan Prestasi berhasil dibatalkan dan dikembalikan ke urutan abjad.`
        );
      }
      setResetDrawingTarget(null);
    } finally {
      setIsResettingDrawing(false);
    }
  };

  // Schedule a single Prestasi Bracket Class into an Arena (strictly honoring Urutan Tampil)
  const handleSchedulePrestasiClass = (cls: PrestasiBracketClass, targetArena: ArenaCode) => {
    const existingAthleteIds = new Set(
      matches
        .filter((m) => m.level === 'prestasi' && m.round === cls.initialRound && m.group_name === cls.className.slice(0, 120))
        .map((m) => m.athlete_id)
    );
    const toSchedule = cls.athletes
      .map((ath, orderIdx) => ({ ath, orderNum: orderIdx + 1 }))
      .filter(({ ath }) => !existingAthleteIds.has(ath.id));
    if (toSchedule.length === 0) {
      setAlertMessage(`Seluruh atlet pada kelas "${cls.className}" sudah terjadwal di babak ${cls.initialRound.toUpperCase()}.`);
      return;
    }

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();

    const newMatches: Match[] = toSchedule.map(({ ath, orderNum }, idx) => {
      currentNum++;
      const notePrefix = cls.isDrawn ? `Urutan Tampil #${orderNum} • ` : '';
      const formsCount: 1 | 2 = getRequiredFormsCount({ ...ath, level: 'prestasi', category_type: 'prestasi' });
      const resolvedPoomsae = resolveAthletePoomsaeNames(
        { ...ath, level: 'prestasi', category_type: 'prestasi' },
        formsCount
      );
      return {
        id: `match-prestasi-${Date.now()}-${idx}-${ath.id}`,
        match_number: currentNum,
        arena_code: targetArena,
        athlete_id: ath.id,
        athlete: ath,
        category_name: (ath.category_name || cls.className).slice(0, 160),
        category_type: 'prestasi',
        level: 'prestasi',
        participation_type: ath.participation_type || cls.participationType,
        round: cls.initialRound,
        group_name: cls.className.slice(0, 120),
        forms_count: formsCount,
        poomsae_1: resolvedPoomsae.poomsae_1,
        poomsae_2: resolvedPoomsae.poomsae_2,
        active_form: 1,
        status: 'menunggu',
        is_current: false,
        operator_notes: `${notePrefix}Bagan Prestasi: ${cls.className}`.slice(0, 300),
        final_score: null,
        scores: { form1_scores: {}, form2_scores: {} },
        started_at: null,
        completed_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} atlet kelas "${cls.className}" (${cls.isDirectFinal ? 'Final' : 'Penyisihan'}${cls.isDrawn ? ' sesuai hasil drawing' : ''}) ke Lapangan ${targetArena}!`
    );
  };

  // Schedule all currently filtered Prestasi Bracket Classes into an Arena (strictly honoring Urutan Tampil)
  const handleScheduleAllPrestasiClasses = (
    classesToSchedule: PrestasiBracketClass[],
    targetArena: ArenaCode
  ) => {
    if (classesToSchedule.length === 0) {
      setAlertMessage('Tidak ada kelas Bagan Prestasi yang dapat dijadwalkan.');
      return;
    }

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();
    const newMatches: Match[] = [];

    classesToSchedule.forEach((cls) => {
      const classLabel = cls.className.slice(0, 120);
      const existingIds = new Set(
        matches
          .filter((m) => m.level === 'prestasi' && m.round === cls.initialRound && m.group_name === classLabel)
          .map((m) => m.athlete_id)
      );
      cls.athletes.forEach((ath, orderIdx) => {
        if (existingIds.has(ath.id)) return;
        currentNum++;
        const notePrefix = cls.isDrawn ? `Urutan Tampil #${orderIdx + 1} • ` : '';
        const formsCount: 1 | 2 = getRequiredFormsCount({ ...ath, level: 'prestasi', category_type: 'prestasi' });
        const resolvedPoomsae = resolveAthletePoomsaeNames(
          { ...ath, level: 'prestasi', category_type: 'prestasi' },
          formsCount
        );
        newMatches.push({
          id: `match-prestasi-${Date.now()}-${newMatches.length}-${ath.id}`,
          match_number: currentNum,
          arena_code: targetArena,
          athlete_id: ath.id,
          athlete: ath,
          category_name: (ath.category_name || cls.className).slice(0, 160),
          category_type: 'prestasi',
          level: 'prestasi',
          participation_type: ath.participation_type || cls.participationType,
          round: cls.initialRound,
          group_name: classLabel,
          forms_count: formsCount,
          poomsae_1: resolvedPoomsae.poomsae_1,
          poomsae_2: resolvedPoomsae.poomsae_2,
          active_form: 1,
          status: 'menunggu',
          is_current: false,
          operator_notes: `${notePrefix}Bagan Prestasi: ${cls.className}`.slice(0, 300),
          final_score: null,
          scores: { form1_scores: {}, form2_scores: {} },
          started_at: null,
          completed_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
      });
    });

    if (newMatches.length === 0) {
      setAlertMessage('Seluruh kelas Bagan Prestasi yang tampil sudah terjadwal sebelumnya.');
      return;
    }

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} partai dari ${classesToSchedule.length} kelas Bagan Prestasi ke Lapangan ${targetArena} sesuai Urutan Tampil!`
    );
  };

  // Run official random drawing for a single Pemula class (shuffles athletes & regenerates pools)
  const handleDrawPemulaClass = async (cls: PemulaBracketClass) => {
    if (cls.athletes.length === 0) return;
    setDrawingPemulaClassKey(cls.key);
    await new Promise((resolve) => setTimeout(resolve, 420));
    try {
      const drawnAthletes = runPrestasiClassDrawing(
        cls.athletes,
        cls.isDrawn ? cls.athletes.map((a) => a.id) : undefined
      );
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin';
      await dbService.saveBracketDrawing({
        id: cls.drawId,
        class_key: cls.key,
        class_name: `Pemula • ${cls.className}`,
        gender: cls.gender,
        age_group: cls.ageGroup,
        ordered_athlete_ids: drawnAthletes.map((a) => a.id),
        pool_assignments: null,
        is_manual_plot: false,
        drawn_at: new Date().toISOString(),
        drawn_by: drawnBy,
        draw_count: (cls.drawCount || 0) + 1,
      });
      setAlertMessage(
        `Drawing Bagan Pemula "${cls.className}" selesai! Urutan pool resmi (${cls.pools.length} pool, ${drawnAthletes.length} atlet) telah disimpan.`
      );
    } finally {
      setDrawingPemulaClassKey(null);
    }
  };

  // Run official random drawing for all currently filtered Pemula classes
  const handleDrawAllPemulaClasses = async (classesToDraw: PemulaBracketClass[]) => {
    const nonEmpty = classesToDraw.filter((c) => c.athletes.length > 0);
    if (nonEmpty.length === 0) {
      setAlertMessage('Tidak ada kelas Bagan Pemula yang dapat di-drawing.');
      return;
    }
    setIsDrawingAllPemula(true);
    await new Promise((resolve) => setTimeout(resolve, 550));
    try {
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin';
      const nowIso = new Date().toISOString();
      const drawings: BracketDrawing[] = nonEmpty.map((cls) => {
        const drawnAthletes = runPrestasiClassDrawing(
          cls.athletes,
          cls.isDrawn ? cls.athletes.map((a) => a.id) : undefined
        );
        return {
          id: cls.drawId,
          class_key: cls.key,
          class_name: `Pemula • ${cls.className}`,
          gender: cls.gender,
          age_group: cls.ageGroup,
          ordered_athlete_ids: drawnAthletes.map((a) => a.id),
          pool_assignments: null,
          is_manual_plot: false,
          drawn_at: nowIso,
          drawn_by: drawnBy,
          draw_count: (cls.drawCount || 0) + 1,
        };
      });
      await dbService.saveMultipleBracketDrawings(drawings);
      setAlertMessage(
        `Drawing selesai untuk ${drawings.length} kelas Bagan Pemula! Seluruh komposisi Pool & Urutan Tampil resmi telah tersimpan.`
      );
    } finally {
      setIsDrawingAllPemula(false);
    }
  };

  // Confirm reset (cancel) drawing for single or multiple Pemula classes
  const handleConfirmResetPemulaDrawing = async () => {
    if (!resetPemulaDrawingTarget) return;
    setIsResettingPemulaDrawing(true);
    try {
      if (resetPemulaDrawingTarget.mode === 'single') {
        const { cls } = resetPemulaDrawingTarget;
        await dbService.resetBracketDrawing(cls.drawId);
        setAlertMessage(
          `Drawing Bagan Pemula "${cls.className}" berhasil dibatalkan dan dikembalikan ke urutan abjad.`
        );
      } else {
        const drawnIds = resetPemulaDrawingTarget.classes.map((c) => c.drawId);
        await dbService.resetMultipleBracketDrawings(drawnIds);
        setAlertMessage(
          `Drawing untuk ${drawnIds.length} kelas Bagan Pemula berhasil dibatalkan dan dikembalikan ke urutan abjad.`
        );
      }
      setResetPemulaDrawingTarget(null);
    } finally {
      setIsResettingPemulaDrawing(false);
    }
  };

  // Open Ploting Manual editor modal for a Pemula class
  const handleOpenManualPlotPemula = (cls: PemulaBracketClass) => {
    const initialPools: ManualPoolDraftItem[] =
      cls.pools.length > 0
        ? cls.pools.map((p) => ({
            poolCode: p.poolCode,
            athleteIds: p.athletes.map((a) => a.id),
          }))
        : [{ poolCode: 'Pool A', athleteIds: cls.athletes.map((a) => a.id) }];
    setManualPlotDraftPools(initialPools);
    setManualPlotTargetClass(cls);
  };

  const handleManualPlotMoveOrder = (poolIdx: number, athleteIdx: number, direction: -1 | 1) => {
    setManualPlotDraftPools((prev) =>
      prev.map((pool, idx) => {
        if (idx !== poolIdx) return pool;
        const targetIdx = athleteIdx + direction;
        if (targetIdx < 0 || targetIdx >= pool.athleteIds.length) return pool;
        const nextIds = [...pool.athleteIds];
        const [moved] = nextIds.splice(athleteIdx, 1);
        nextIds.splice(targetIdx, 0, moved);
        return { ...pool, athleteIds: nextIds };
      })
    );
  };

  const handleManualPlotMovePool = (fromPoolIdx: number, athleteId: string, toPoolCode: string) => {
    setManualPlotDraftPools((prev) =>
      prev.map((pool, idx) => {
        if (idx === fromPoolIdx && pool.poolCode === toPoolCode) return pool;
        if (idx === fromPoolIdx) {
          return { ...pool, athleteIds: pool.athleteIds.filter((id) => id !== athleteId) };
        }
        if (pool.poolCode === toPoolCode) {
          return {
            ...pool,
            athleteIds: pool.athleteIds.includes(athleteId)
              ? pool.athleteIds
              : [...pool.athleteIds, athleteId],
          };
        }
        return pool;
      })
    );
  };

  const handleManualPlotAddPool = () => {
    setManualPlotDraftPools((prev) => {
      const usedCodes = new Set(prev.map((p) => p.poolCode.trim().toLowerCase()));
      const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
      let nextCode = '';
      for (let i = 0; i < letters.length; i++) {
        const candidate = `Pool ${letters[i]}`;
        if (!usedCodes.has(candidate.toLowerCase())) {
          nextCode = candidate;
          break;
        }
      }
      if (!nextCode) {
        let num = prev.length + 1;
        while (usedCodes.has(`pool ${num}`)) num += 1;
        nextCode = `Pool ${num}`;
      }
      return [...prev, { poolCode: nextCode, athleteIds: [] }];
    });
  };

  const handleManualPlotRemovePool = (poolIdx: number) => {
    setManualPlotDraftPools((prev) => {
      if (prev.length <= 1) return prev;
      const target = prev[poolIdx];
      if (!target || target.athleteIds.length > 0) return prev;
      return prev.filter((_, idx) => idx !== poolIdx);
    });
  };

  const handleManualPlotQuickSplit = (mode: 3 | 4 | 'AZ') => {
    if (!manualPlotTargetClass) return;
    const byId = new Map(manualPlotTargetClass.athletes.map((a) => [a.id, a]));
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let orderedIds: string[];
    const chunkSize = mode === 'AZ' ? pemulaPoolSize : mode;

    if (mode === 'AZ') {
      orderedIds = [...manualPlotTargetClass.athletes]
        .sort((a, b) => a.name.localeCompare(b.name, 'id', { sensitivity: 'base' }))
        .map((a) => a.id);
    } else {
      const flattened = manualPlotDraftPools.flatMap((p) => p.athleteIds);
      const seen = new Set(flattened);
      const missing = manualPlotTargetClass.athletes
        .filter((a) => !seen.has(a.id))
        .map((a) => a.id);
      orderedIds = [...flattened.filter((id) => byId.has(id)), ...missing];
    }

    const nextPools: ManualPoolDraftItem[] = [];
    for (let i = 0; i < orderedIds.length; i += chunkSize) {
      const chunk = orderedIds.slice(i, i + chunkSize);
      if (chunk.length === 1 && nextPools.length > 0) {
        nextPools[nextPools.length - 1].athleteIds.push(...chunk);
      } else {
        const idx = nextPools.length;
        const suffix = idx < letters.length ? letters[idx] : String(idx + 1);
        nextPools.push({
          poolCode: `Pool ${suffix}`,
          athleteIds: chunk,
        });
      }
    }
    if (nextPools.length === 0) {
      nextPools.push({ poolCode: 'Pool A', athleteIds: [] });
    }
    setManualPlotDraftPools(nextPools);
  };

  const handleSaveManualPemulaPlot = async () => {
    if (!manualPlotTargetClass) return;
    setIsSavingManualPlot(true);
    try {
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin (Ploting Manual)';
      const payload = buildManualPemulaDrawingPayload({
        cls: manualPlotTargetClass,
        pools: manualPlotDraftPools.filter((p) => p.athleteIds.length > 0),
        drawnBy,
      });
      if (!payload) {
        setAlertMessage('Tidak ada atlet yang dapat disimpan pada ploting manual.');
        return;
      }
      await dbService.saveBracketDrawing(payload);
      const activePoolsCount = manualPlotDraftPools.filter((p) => p.athleteIds.length > 0).length;
      setAlertMessage(
        `Ploting manual Bagan Pemula "${manualPlotTargetClass.className}" (${activePoolsCount} pool, ${payload.ordered_athlete_ids.length} atlet) berhasil disimpan.`
      );
      setManualPlotTargetClass(null);
    } finally {
      setIsSavingManualPlot(false);
    }
  };

  // Schedule a single Pemula pool into an Arena
  const handleScheduleSinglePemulaPool = (
    cls: PemulaBracketClass,
    pool: PemulaPoolGroup,
    targetArena: ArenaCode
  ) => {
    const existingPemulaAthleteIds = new Set(
      matches
        .filter((m) => (m.level === 'pemula' || m.category_type === 'festival') && m.category_type !== 'speed_kick')
        .map((m) => m.athlete_id)
    );
    const toSchedule = pool.athletes
      .map((ath, idx) => ({ ath, orderNum: idx + 1 }))
      .filter(({ ath }) => !existingPemulaAthleteIds.has(ath.id));

    if (toSchedule.length === 0) {
      setAlertMessage(`Seluruh atlet pada ${pool.groupName} sudah terjadwal di lapangan.`);
      return;
    }

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();

    const newMatches: Match[] = toSchedule.map(({ ath, orderNum }, idx) => {
      currentNum++;
      const formsCount: 1 | 2 = getRequiredFormsCount({ ...ath, level: 'pemula', category_type: 'festival' });
      const resolvedPoomsae = resolveAthletePoomsaeNames(
        { ...ath, level: 'pemula', category_type: 'festival' },
        formsCount
      );
      return {
        id: `match-pemula-${Date.now()}-${idx}-${ath.id}`,
        match_number: currentNum,
        arena_code: targetArena,
        athlete_id: ath.id,
        athlete: ath,
        category_name: (ath.category_name || `Poomsae Pemula • ${cls.className}`).slice(0, 160),
        category_type: 'festival',
        level: 'pemula',
        participation_type: ath.participation_type || cls.participationType,
        round: 'final',
        group_name: pool.groupName.slice(0, 120),
        forms_count: formsCount,
        poomsae_1: resolvedPoomsae.poomsae_1,
        poomsae_2: resolvedPoomsae.poomsae_2,
        active_form: 1,
        status: 'menunggu',
        is_current: false,
        operator_notes: `${pool.groupName} • Urutan #${orderNum} • Perebutan Medali`.slice(0, 300),
        final_score: null,
        scores: { form1_scores: {}, form2_scores: {} },
        started_at: null,
        completed_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} atlet dari ${pool.groupName} ke Lapangan ${targetArena}!`
    );
  };

  // Schedule all pools of a single Pemula class into an Arena
  const handleSchedulePemulaClass = (cls: PemulaBracketClass, targetArena: ArenaCode) => {
    const existingPemulaAthleteIds = new Set(
      matches
        .filter((m) => (m.level === 'pemula' || m.category_type === 'festival') && m.category_type !== 'speed_kick')
        .map((m) => m.athlete_id)
    );

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();
    const newMatches: Match[] = [];

    cls.pools.forEach((pool) => {
      pool.athletes.forEach((ath, orderIdx) => {
        if (existingPemulaAthleteIds.has(ath.id)) return;
        currentNum++;
        const formsCount: 1 | 2 = getRequiredFormsCount({ ...ath, level: 'pemula', category_type: 'festival' });
        const resolvedPoomsae = resolveAthletePoomsaeNames(
          { ...ath, level: 'pemula', category_type: 'festival' },
          formsCount
        );
        newMatches.push({
          id: `match-pemula-${Date.now()}-${newMatches.length}-${ath.id}`,
          match_number: currentNum,
          arena_code: targetArena,
          athlete_id: ath.id,
          athlete: ath,
          category_name: (ath.category_name || `Poomsae Pemula • ${cls.className}`).slice(0, 160),
          category_type: 'festival',
          level: 'pemula',
          participation_type: ath.participation_type || cls.participationType,
          round: 'final',
          group_name: pool.groupName.slice(0, 120),
          forms_count: formsCount,
          poomsae_1: resolvedPoomsae.poomsae_1,
          poomsae_2: resolvedPoomsae.poomsae_2,
          active_form: 1,
          status: 'menunggu',
          is_current: false,
          operator_notes: `${pool.groupName} • Urutan #${orderIdx + 1} • Perebutan Medali`.slice(0, 300),
          final_score: null,
          scores: { form1_scores: {}, form2_scores: {} },
          started_at: null,
          completed_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
      });
    });

    if (newMatches.length === 0) {
      setAlertMessage(`Seluruh atlet pada kelas Pemula "${cls.className}" sudah terjadwal sebelumnya.`);
      return;
    }

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} atlet (${cls.pools.length} pool) kelas Pemula "${cls.className}" ke Lapangan ${targetArena}!`
    );
  };

  // Schedule all currently filtered Pemula classes & pools into an Arena
  const handleScheduleAllPemulaClasses = (
    classesToSchedule: PemulaBracketClass[],
    targetArena: ArenaCode
  ) => {
    if (classesToSchedule.length === 0) {
      setAlertMessage('Tidak ada kelas Bagan Pemula yang dapat dijadwalkan.');
      return;
    }

    const existingPemulaAthleteIds = new Set(
      matches
        .filter((m) => (m.level === 'pemula' || m.category_type === 'festival') && m.category_type !== 'speed_kick')
        .map((m) => m.athlete_id)
    );

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();
    const newMatches: Match[] = [];

    classesToSchedule.forEach((cls) => {
      cls.pools.forEach((pool) => {
        pool.athletes.forEach((ath, orderIdx) => {
          if (existingPemulaAthleteIds.has(ath.id)) return;
          existingPemulaAthleteIds.add(ath.id);
          currentNum++;
          const formsCount: 1 | 2 = getRequiredFormsCount({ ...ath, level: 'pemula', category_type: 'festival' });
          const resolvedPoomsae = resolveAthletePoomsaeNames(
            { ...ath, level: 'pemula', category_type: 'festival' },
            formsCount
          );
          newMatches.push({
            id: `match-pemula-${Date.now()}-${newMatches.length}-${ath.id}`,
            match_number: currentNum,
            arena_code: targetArena,
            athlete_id: ath.id,
            athlete: ath,
            category_name: (ath.category_name || `Poomsae Pemula • ${cls.className}`).slice(0, 160),
            category_type: 'festival',
            level: 'pemula',
            participation_type: ath.participation_type || cls.participationType,
            round: 'final',
            group_name: pool.groupName.slice(0, 120),
            forms_count: formsCount,
            poomsae_1: resolvedPoomsae.poomsae_1,
            poomsae_2: resolvedPoomsae.poomsae_2,
            active_form: 1,
            status: 'menunggu',
            is_current: false,
            operator_notes: `${pool.groupName} • Urutan #${orderIdx + 1} • Perebutan Medali`.slice(0, 300),
            final_score: null,
            scores: { form1_scores: {}, form2_scores: {} },
            started_at: null,
            completed_at: null,
            created_at: nowIso,
            updated_at: nowIso,
          });
        });
      });
    });

    if (newMatches.length === 0) {
      setAlertMessage('Seluruh atlet Bagan Pemula yang tampil sudah terjadwal sebelumnya.');
      return;
    }

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} partai dari ${classesToSchedule.length} kelas Bagan Pemula ke Lapangan ${targetArena}!`
    );
  };

  // Run official random drawing for a single Speed Kicking class (same concept as Pemula)
  const handleDrawSpeedKickClass = async (cls: SpeedKickBracketClass) => {
    if (cls.athletes.length === 0) return;
    setDrawingSpeedKickClassKey(cls.key);
    await new Promise((resolve) => setTimeout(resolve, 420));
    try {
      const drawnAthletes = runPrestasiClassDrawing(
        cls.athletes,
        cls.isDrawn ? cls.athletes.map((a) => a.id) : undefined
      );
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin';
      await dbService.saveBracketDrawing({
        id: cls.drawId,
        class_key: cls.key,
        class_name: `Speed Kicking • ${cls.className}`,
        gender: cls.gender,
        age_group: cls.ageGroup,
        ordered_athlete_ids: drawnAthletes.map((a) => a.id),
        drawn_at: new Date().toISOString(),
        drawn_by: drawnBy,
        draw_count: (cls.drawCount || 0) + 1,
      });
      setAlertMessage(
        `Drawing Bagan Speed Kicking "${cls.className}" selesai! Urutan pool resmi (${cls.pools.length} pool, ${drawnAthletes.length} atlet) telah disimpan.`
      );
    } finally {
      setDrawingSpeedKickClassKey(null);
    }
  };

  // Run official random drawing for all currently filtered Speed Kicking classes
  const handleDrawAllSpeedKickClasses = async (classesToDraw: SpeedKickBracketClass[]) => {
    const nonEmpty = classesToDraw.filter((c) => c.athletes.length > 0);
    if (nonEmpty.length === 0) {
      setAlertMessage('Tidak ada kelas Bagan Speed Kicking yang dapat di-drawing.');
      return;
    }
    setIsDrawingAllSpeedKick(true);
    await new Promise((resolve) => setTimeout(resolve, 550));
    try {
      const drawnBy =
        staffSession?.name || firebaseUser?.displayName || firebaseUser?.email || 'Admin';
      const nowIso = new Date().toISOString();
      const drawings: BracketDrawing[] = nonEmpty.map((cls) => {
        const drawnAthletes = runPrestasiClassDrawing(
          cls.athletes,
          cls.isDrawn ? cls.athletes.map((a) => a.id) : undefined
        );
        return {
          id: cls.drawId,
          class_key: cls.key,
          class_name: `Speed Kicking • ${cls.className}`,
          gender: cls.gender,
          age_group: cls.ageGroup,
          ordered_athlete_ids: drawnAthletes.map((a) => a.id),
          drawn_at: nowIso,
          drawn_by: drawnBy,
          draw_count: (cls.drawCount || 0) + 1,
        };
      });
      await dbService.saveMultipleBracketDrawings(drawings);
      setAlertMessage(
        `Drawing selesai untuk ${drawings.length} kelas Bagan Speed Kicking! Seluruh komposisi Pool & Urutan Tampil resmi telah tersimpan.`
      );
    } finally {
      setIsDrawingAllSpeedKick(false);
    }
  };

  // Confirm reset (cancel) drawing for single or multiple Speed Kicking classes
  const handleConfirmResetSpeedKickDrawing = async () => {
    if (!resetSpeedKickDrawingTarget) return;
    setIsResettingSpeedKickDrawing(true);
    try {
      if (resetSpeedKickDrawingTarget.mode === 'single') {
        const { cls } = resetSpeedKickDrawingTarget;
        await dbService.resetBracketDrawing(cls.drawId);
        setAlertMessage(
          `Drawing Bagan Speed Kicking "${cls.className}" berhasil dibatalkan dan dikembalikan ke urutan abjad.`
        );
      } else {
        const drawnIds = resetSpeedKickDrawingTarget.classes.map((c) => c.drawId);
        await dbService.resetMultipleBracketDrawings(drawnIds);
        setAlertMessage(
          `Drawing untuk ${drawnIds.length} kelas Bagan Speed Kicking berhasil dibatalkan dan dikembalikan ke urutan abjad.`
        );
      }
      setResetSpeedKickDrawingTarget(null);
    } finally {
      setIsResettingSpeedKickDrawing(false);
    }
  };

  // Schedule a single Speed Kicking pool into an Arena
  const handleScheduleSingleSpeedKickPool = (
    cls: SpeedKickBracketClass,
    pool: SpeedKickPoolGroup,
    targetArena: ArenaCode
  ) => {
    const existingSpeedKickIds = new Set(
      matches
        .filter((m) => m.category_type === 'speed_kick' && m.status !== 'dibatalkan')
        .map((m) => m.athlete_id)
    );
    const toSchedule = pool.athletes
      .map((ath, idx) => ({ ath, orderNum: idx + 1 }))
      .filter(({ ath }) => !existingSpeedKickIds.has(ath.id));

    if (toSchedule.length === 0) {
      setAlertMessage(`Seluruh atlet pada ${pool.groupName} sudah terjadwal di lapangan.`);
      return;
    }

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();

    const newMatches: Match[] = toSchedule.map(({ ath, orderNum }, idx) => {
      currentNum++;
      return {
        id: `match-sk-${Date.now()}-${idx}-${ath.id}`,
        match_number: currentNum,
        arena_code: targetArena,
        athlete_id: ath.id,
        athlete: ath,
        category_name: (ath.category_name || `Speed Kicking • ${cls.className}`).slice(0, 160),
        category_type: 'speed_kick',
        level: ath.level ?? null,
        participation_type: 'individu',
        round: 'final',
        group_name: pool.groupName.slice(0, 120),
        forms_count: 1,
        poomsae_1: 'Speed Kicking 60 Detik',
        poomsae_2: undefined,
        active_form: 1,
        status: 'menunggu',
        is_current: false,
        operator_notes: `${pool.groupName} • Urutan #${orderNum} • Perebutan Medali`.slice(0, 300),
        final_score: null,
        scores: { form1_scores: {}, form2_scores: {}, speed_kick_scores: {} },
        started_at: null,
        completed_at: null,
        created_at: nowIso,
        updated_at: nowIso,
      };
    });

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} atlet dari ${pool.groupName} ke Lapangan ${targetArena}!`
    );
  };

  // Schedule all pools of a single Speed Kicking class into an Arena
  const handleScheduleSpeedKickClass = (cls: SpeedKickBracketClass, targetArena: ArenaCode) => {
    const existingSpeedKickIds = new Set(
      matches
        .filter((m) => m.category_type === 'speed_kick' && m.status !== 'dibatalkan')
        .map((m) => m.athlete_id)
    );

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();
    const newMatches: Match[] = [];

    cls.pools.forEach((pool) => {
      pool.athletes.forEach((ath, orderIdx) => {
        if (existingSpeedKickIds.has(ath.id)) return;
        existingSpeedKickIds.add(ath.id);
        currentNum++;
        newMatches.push({
          id: `match-sk-${Date.now()}-${newMatches.length}-${ath.id}`,
          match_number: currentNum,
          arena_code: targetArena,
          athlete_id: ath.id,
          athlete: ath,
          category_name: (ath.category_name || `Speed Kicking • ${cls.className}`).slice(0, 160),
          category_type: 'speed_kick',
          level: ath.level ?? null,
          participation_type: 'individu',
          round: 'final',
          group_name: pool.groupName.slice(0, 120),
          forms_count: 1,
          poomsae_1: 'Speed Kicking 60 Detik',
          poomsae_2: undefined,
          active_form: 1,
          status: 'menunggu',
          is_current: false,
          operator_notes: `${pool.groupName} • Urutan #${orderIdx + 1} • Perebutan Medali`.slice(0, 300),
          final_score: null,
          scores: { form1_scores: {}, form2_scores: {}, speed_kick_scores: {} },
          started_at: null,
          completed_at: null,
          created_at: nowIso,
          updated_at: nowIso,
        });
      });
    });

    if (newMatches.length === 0) {
      setAlertMessage(`Seluruh atlet pada kelas Speed Kicking "${cls.className}" sudah terjadwal sebelumnya.`);
      return;
    }

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} atlet (${cls.pools.length} pool) kelas Speed Kicking "${cls.className}" ke Lapangan ${targetArena}!`
    );
  };

  // Schedule all currently filtered Speed Kicking classes & pools into an Arena
  const handleScheduleAllSpeedKickClasses = (
    classesToSchedule: SpeedKickBracketClass[],
    targetArena: ArenaCode
  ) => {
    if (classesToSchedule.length === 0) {
      setAlertMessage('Tidak ada kelas Bagan Speed Kicking yang dapat dijadwalkan.');
      return;
    }

    const existingSpeedKickIds = new Set(
      matches
        .filter((m) => m.category_type === 'speed_kick' && m.status !== 'dibatalkan')
        .map((m) => m.athlete_id)
    );

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();
    const newMatches: Match[] = [];

    classesToSchedule.forEach((cls) => {
      cls.pools.forEach((pool) => {
        pool.athletes.forEach((ath, orderIdx) => {
          if (existingSpeedKickIds.has(ath.id)) return;
          existingSpeedKickIds.add(ath.id);
          currentNum++;
          newMatches.push({
            id: `match-sk-${Date.now()}-${newMatches.length}-${ath.id}`,
            match_number: currentNum,
            arena_code: targetArena,
            athlete_id: ath.id,
            athlete: ath,
            category_name: (ath.category_name || `Speed Kicking • ${cls.className}`).slice(0, 160),
            category_type: 'speed_kick',
            level: ath.level ?? null,
            participation_type: 'individu',
            round: 'final',
            group_name: pool.groupName.slice(0, 120),
            forms_count: 1,
            poomsae_1: 'Speed Kicking 60 Detik',
            poomsae_2: undefined,
            active_form: 1,
            status: 'menunggu',
            is_current: false,
            operator_notes: `${pool.groupName} • Urutan #${orderIdx + 1} • Perebutan Medali`.slice(0, 300),
            final_score: null,
            scores: { form1_scores: {}, form2_scores: {}, speed_kick_scores: {} },
            started_at: null,
            completed_at: null,
            created_at: nowIso,
            updated_at: nowIso,
          });
        });
      });
    });

    if (newMatches.length === 0) {
      setAlertMessage('Seluruh atlet Bagan Speed Kicking yang tampil sudah terjadwal sebelumnya.');
      return;
    }

    dbService.addMatches(newMatches);
    setAlertMessage(
      `Berhasil menjadwalkan ${newMatches.length} partai dari ${classesToSchedule.length} kelas Bagan Speed Kicking ke Lapangan ${targetArena}!`
    );
  };

  // Filtered queries (Single Source of Truth via isSpeedKickEntry)
  const poomsaeAthleteCount = athletes.filter((a) => !isSpeedKickEntry(a)).length;
  const speedKickAthleteCount = athletes.filter((a) => isSpeedKickEntry(a)).length;

  const normalizeText = (val?: string | null): string =>
    (val || '').replace(/\s+/g, ' ').trim();

  const normalizeVerifikasiAgeGroup = (val?: string | null): string => {
    const raw = normalizeText(val);
    if (!raw) return '';
    const lower = raw.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
    if (lower === 'super pra cadet' || lower === 'super pracadet') return 'Super Pra-Cadet';
    if (lower === 'pra cadet a' || lower === 'pracadet a') return 'Pra-Cadet A';
    if (lower === 'pra cadet b' || lower === 'pracadet b') return 'Pra-Cadet B';
    if (lower === 'pra cadet c' || lower === 'pracadet c') return 'Pra-Cadet C';
    if (lower === 'pra cadet' || lower === 'pracadet') return 'Pra-Cadet';
    if (lower === 'cadet') return 'Cadet';
    if (lower === 'junior') return 'Junior';
    if (lower === 'senior') return 'Senior';
    if (lower === 'under 30' || lower === 'u 30' || lower === 'u30') return 'Under 30';
    if (lower === 'under 40' || lower === 'u 40' || lower === 'u40') return 'Under 40';
    if (lower === 'under 50' || lower === 'u 50' || lower === 'u50') return 'Under 50';
    if (lower === 'over 50' || lower === 'o 50' || lower === 'o50') return 'Over 50';
    return raw;
  };

  const normalizeVerifikasiGender = (val?: string | null): string => {
    const raw = normalizeText(val);
    const lower = raw.toLowerCase();
    if (!lower) return '';
    if (lower === 'putra' || lower === 'l' || lower === 'laki-laki' || lower === 'male') return 'Putra';
    if (lower === 'putri' || lower === 'p' || lower === 'perempuan' || lower === 'female') return 'Putri';
    if (lower === 'campuran' || lower === 'mix' || lower === 'mixed' || lower === 'pair') return 'Campuran';
    return raw;
  };

  // Cabang & Kelas independent of Kelompok Umur, Gender, and Tingkatan so all 5 filters compose cleanly
  const getAthleteCategoryFilterValue = (a: Athlete): string => {
    if (isSpeedKickEntry(a)) {
      return 'Speed Kicking';
    }
    const catLower = normalizeText(a.category_name).toLowerCase();
    const style = catLower.includes('freestyle') ? 'Freestyle' : 'Recognized';
    const isPair =
      a.participation_type === 'pair' ||
      catLower.includes('pair') ||
      Boolean(normalizeText(a.athlete2_name));
    return `Poomsae ${style} (${isPair ? 'Pair' : 'Individu'})`;
  };

  const getAthleteLevelFilterValue = (a: Athlete): string => {
    if (isSpeedKickEntry(a)) {
      const explicitLevel = normalizeText(a.level).toLowerCase();
      return explicitLevel || 'umum';
    }
    return normalizeText(a.level || (a.category_type === 'festival' ? 'pemula' : 'prestasi')).toLowerCase();
  };

  const formatVerifikasiLevelLabel = (lvl: string): string => {
    if (lvl === 'prestasi') return 'Prestasi';
    if (lvl === 'pemula') return 'Pemula';
    if (lvl === 'umum') return 'Umum (Speed Kicking)';
    return lvl.charAt(0).toUpperCase() + lvl.slice(1);
  };

  const getAthleteContingentKey = (a: Athlete): string =>
    normalizeText(a.contingent).toLowerCase();

  const branchScopedAthletes = athletes.filter((a) => {
    const isSpeedKick = isSpeedKickEntry(a);
    if (athleteBranchFilter === 'poomsae' && isSpeedKick) return false;
    if (athleteBranchFilter === 'speed_kick' && !isSpeedKick) return false;
    return true;
  });

  // Build option lists with live counts from branchScopedAthletes
  const categoryCountMap = new Map<string, number>();
  const levelCountMap = new Map<string, number>();
  const contingentMap = new Map<string, { key: string; label: string; count: number }>();
  const ageGroupCountMap = new Map<string, number>();
  const genderCountMap = new Map<string, number>();

  branchScopedAthletes.forEach((a) => {
    const cat = getAthleteCategoryFilterValue(a);
    if (cat) categoryCountMap.set(cat, (categoryCountMap.get(cat) || 0) + 1);

    const lvl = getAthleteLevelFilterValue(a);
    if (lvl) levelCountMap.set(lvl, (levelCountMap.get(lvl) || 0) + 1);

    const contLabel = normalizeText(a.contingent);
    const contKey = contLabel.toLowerCase();
    if (contKey) {
      const existing = contingentMap.get(contKey);
      if (existing) {
        existing.count += 1;
      } else {
        contingentMap.set(contKey, { key: contKey, label: contLabel, count: 1 });
      }
    }

    const age = normalizeVerifikasiAgeGroup(a.age_group);
    if (age) ageGroupCountMap.set(age, (ageGroupCountMap.get(age) || 0) + 1);

    const gender = normalizeVerifikasiGender(a.gender);
    if (gender) genderCountMap.set(gender, (genderCountMap.get(gender) || 0) + 1);
  });

  const verifikasiCategoryOptions = Array.from(categoryCountMap.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => a.label.localeCompare(b.label, 'id', { sensitivity: 'base' }));

  const levelOrder = ['prestasi', 'pemula', 'umum'];
  const verifikasiLevelOptions = Array.from(levelCountMap.entries())
    .map(([value, count]) => ({ value, label: formatVerifikasiLevelLabel(value), count }))
    .sort((a, b) => {
      const idxA = levelOrder.indexOf(a.value);
      const idxB = levelOrder.indexOf(b.value);
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });
    });

  const verifikasiContingentOptions = Array.from(contingentMap.values()).sort((a, b) =>
    a.label.localeCompare(b.label, 'id', { sensitivity: 'base' })
  );

  const ageGroupOrder = [
    'super pra-cadet',
    'pra-cadet a',
    'pra-cadet b',
    'pra-cadet c',
    'pra-cadet',
    'cadet',
    'junior',
    'senior',
    'under 30',
    'under 40',
    'under 50',
    'senior u-50',
    'over 50',
  ];
  const verifikasiAgeGroupOptions = Array.from(ageGroupCountMap.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => {
      const idxA = ageGroupOrder.indexOf(a.value.toLowerCase());
      const idxB = ageGroupOrder.indexOf(b.value.toLowerCase());
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });
    });

  const genderOrder = ['putra', 'putri', 'campuran'];
  const verifikasiGenderOptions = Array.from(genderCountMap.entries())
    .map(([value, count]) => ({ value, label: value, count }))
    .sort((a, b) => {
      const idxA = genderOrder.indexOf(a.value.toLowerCase());
      const idxB = genderOrder.indexOf(b.value.toLowerCase());
      if (idxA !== -1 && idxB !== -1) return idxA - idxB;
      if (idxA !== -1) return -1;
      if (idxB !== -1) return 1;
      return a.label.localeCompare(b.label, 'id', { sensitivity: 'base' });
    });

  // Safe effective filter values so select UI and table filtering never drift out of sync
  const effectiveCategoryFilter =
    verifikasiCategoryFilter !== 'ALL' && categoryCountMap.has(verifikasiCategoryFilter)
      ? verifikasiCategoryFilter
      : 'ALL';
  const effectiveLevelFilter =
    verifikasiLevelFilter !== 'ALL' && levelCountMap.has(verifikasiLevelFilter)
      ? verifikasiLevelFilter
      : 'ALL';
  const effectiveContingentFilter =
    verifikasiContingentFilter !== 'ALL' && contingentMap.has(verifikasiContingentFilter)
      ? verifikasiContingentFilter
      : 'ALL';
  const effectiveAgeGroupFilter =
    verifikasiAgeGroupFilter !== 'ALL' && ageGroupCountMap.has(verifikasiAgeGroupFilter)
      ? verifikasiAgeGroupFilter
      : 'ALL';
  const effectiveGenderFilter =
    verifikasiGenderFilter !== 'ALL' && genderCountMap.has(verifikasiGenderFilter)
      ? verifikasiGenderFilter
      : 'ALL';

  const hasActiveVerifikasiFilters =
    searchAthlete.trim().length > 0 ||
    effectiveCategoryFilter !== 'ALL' ||
    effectiveLevelFilter !== 'ALL' ||
    effectiveContingentFilter !== 'ALL' ||
    effectiveAgeGroupFilter !== 'ALL' ||
    effectiveGenderFilter !== 'ALL';

  const filteredAthletes = branchScopedAthletes
    .filter((a) => {
      if (
        effectiveCategoryFilter !== 'ALL' &&
        getAthleteCategoryFilterValue(a) !== effectiveCategoryFilter
      ) {
        return false;
      }
      if (
        effectiveLevelFilter !== 'ALL' &&
        getAthleteLevelFilterValue(a) !== effectiveLevelFilter
      ) {
        return false;
      }
      if (
        effectiveContingentFilter !== 'ALL' &&
        getAthleteContingentKey(a) !== effectiveContingentFilter
      ) {
        return false;
      }
      if (
        effectiveAgeGroupFilter !== 'ALL' &&
        normalizeVerifikasiAgeGroup(a.age_group) !== effectiveAgeGroupFilter
      ) {
        return false;
      }
      if (
        effectiveGenderFilter !== 'ALL' &&
        normalizeVerifikasiGender(a.gender) !== effectiveGenderFilter
      ) {
        return false;
      }

      const q = searchAthlete.trim().toLowerCase();
      if (!q) return true;
      return (
        (a.name || '').toLowerCase().includes(q) ||
        (a.contingent || '').toLowerCase().includes(q) ||
        (a.province || '').toLowerCase().includes(q) ||
        (a.age_group || '').toLowerCase().includes(q) ||
        normalizeVerifikasiAgeGroup(a.age_group).toLowerCase().includes(q) ||
        (a.gender || '').toLowerCase().includes(q) ||
        (a.dan_level || '').toLowerCase().includes(q) ||
        (a.category_name || '').toLowerCase().includes(q) ||
        (a.athlete2_name || '').toLowerCase().includes(q)
      );
    })
    .sort((a, b) => {
      const nameCompare = (a.name || '').trim().localeCompare((b.name || '').trim(), 'id', {
        sensitivity: 'base',
      });
      if (nameCompare !== 0) return nameCompare;
      const branchA = isSpeedKickEntry(a) ? 1 : 0;
      const branchB = isSpeedKickEntry(b) ? 1 : 0;
      if (branchA !== branchB) return branchA - branchB;
      return (a.contingent || '').trim().localeCompare((b.contingent || '').trim(), 'id', {
        sensitivity: 'base',
      });
    });

  const filteredJudges = judges.filter(j =>
    j.name.toLowerCase().includes(searchJudge.toLowerCase()) ||
    j.judge_code.toLowerCase().includes(searchJudge.toLowerCase())
  );

  // Prestasi Poomsae Brackets grouped by Gender & Kelompok Umur (with saved Drawing Urutan Tampil)
  const prestasiClasses = groupPrestasiAthletes(athletes, bracketDrawings);
  const availablePrestasiAges = Array.from(new Set(prestasiClasses.map((c) => c.ageGroup)));
  const filteredPrestasiClasses = prestasiClasses.filter((cls) => {
    if (prestasiGenderFilter !== 'ALL' && cls.gender !== prestasiGenderFilter) return false;
    if (prestasiAgeFilter !== 'ALL' && cls.ageGroup !== prestasiAgeFilter) return false;
    if (prestasiDrawFilter === 'DRAWN' && !cls.isDrawn) return false;
    if (prestasiDrawFilter === 'UNDRAWN' && cls.isDrawn) return false;
    return true;
  });
  const totalFilteredPrestasiAthletes = filteredPrestasiClasses.reduce(
    (sum, cls) => sum + cls.athletes.length,
    0
  );
  const drawnPrestasiClassCount = filteredPrestasiClasses.filter((c) => c.isDrawn).length;
  const prestasiClassesByGender = (['Putra', 'Putri', 'Campuran'] as const)
    .map((gender) => ({
      gender,
      classes: filteredPrestasiClasses.filter((c) => c.gender === gender),
    }))
    .filter((section) => section.classes.length > 0);

  // Pemula / Festival Poomsae Brackets grouped by Gender & Kelompok Umur -> Pools of 3 or 4
  const pemulaClasses = groupPemulaByClass(athletes, bracketDrawings, pemulaPoolSize);
  const availablePemulaAges = Array.from(new Set(pemulaClasses.map((c) => c.ageGroup)));
  const effectivePemulaAgeFilter =
    pemulaAgeFilter !== 'ALL' && availablePemulaAges.includes(pemulaAgeFilter)
      ? pemulaAgeFilter
      : 'ALL';
  const filteredPemulaClasses = pemulaClasses.filter((cls) => {
    if (pemulaGenderFilter !== 'ALL' && cls.gender !== pemulaGenderFilter) return false;
    if (effectivePemulaAgeFilter !== 'ALL' && cls.ageGroup !== effectivePemulaAgeFilter) return false;
    if (pemulaDrawFilter === 'DRAWN' && !cls.isDrawn) return false;
    if (pemulaDrawFilter === 'UNDRAWN' && cls.isDrawn) return false;
    return true;
  });
  const totalFilteredPemulaAthletes = filteredPemulaClasses.reduce(
    (sum, cls) => sum + cls.athletes.length,
    0
  );
  const totalFilteredPemulaPools = filteredPemulaClasses.reduce(
    (sum, cls) => sum + cls.pools.length,
    0
  );
  const drawnPemulaClassCount = filteredPemulaClasses.filter((c) => c.isDrawn).length;
  const pemulaClassesByGender = (['Putra', 'Putri', 'Campuran'] as const)
    .map((gender) => ({
      gender,
      classes: filteredPemulaClasses.filter((c) => c.gender === gender),
    }))
    .filter((section) => section.classes.length > 0);

  // Speed Kicking Brackets grouped by Gender & Kelompok Umur -> Pools of 3 or 4 (same concept as Pemula)
  const speedKickClasses = groupSpeedKickAthletes(athletes, bracketDrawings, speedKickPoolSize);
  const availableSpeedKickAges = Array.from(new Set(speedKickClasses.map((c) => c.ageGroup)));
  const effectiveSpeedKickAgeFilter =
    speedKickAgeFilter !== 'ALL' && availableSpeedKickAges.includes(speedKickAgeFilter)
      ? speedKickAgeFilter
      : 'ALL';
  const filteredSpeedKickClasses = speedKickClasses.filter((cls) => {
    if (speedKickGenderFilter !== 'ALL' && cls.gender !== speedKickGenderFilter) return false;
    if (effectiveSpeedKickAgeFilter !== 'ALL' && cls.ageGroup !== effectiveSpeedKickAgeFilter) return false;
    if (speedKickDrawFilter === 'DRAWN' && !cls.isDrawn) return false;
    if (speedKickDrawFilter === 'UNDRAWN' && cls.isDrawn) return false;
    return true;
  });
  const totalFilteredSpeedKickAthletes = filteredSpeedKickClasses.reduce(
    (sum, cls) => sum + cls.athletes.length,
    0
  );
  const totalFilteredSpeedKickPools = filteredSpeedKickClasses.reduce(
    (sum, cls) => sum + cls.pools.length,
    0
  );
  const drawnSpeedKickClassCount = filteredSpeedKickClasses.filter((c) => c.isDrawn).length;
  const speedKickClassesByGender = (['Putra', 'Putri', 'Campuran'] as const)
    .map((gender) => ({
      gender,
      classes: filteredSpeedKickClasses.filter((c) => c.gender === gender),
    }))
    .filter((section) => section.classes.length > 0);

  // Active match for Match Console
  const currentArenaMatch = matches.find(m => m.arena_code === selectedArenaConsole && m.is_current) ||
                            matches.find(m => m.arena_code === selectedArenaConsole);

  return (
    <AdminLayout role="admin">
      <datalist id="poomsae-taegeuk-suggestions">
        {POOMSAE_TAEGEUK_SUGGESTIONS.map((name) => (
          <option key={name} value={name} />
        ))}
      </datalist>
      <div className="space-y-6">
        {/* Global Notification */}
        {alertMessage && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center justify-between text-xs font-semibold">
            <div className="flex items-center gap-2">
              <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{alertMessage}</span>
            </div>
            <button onClick={() => setAlertMessage('')} className="text-emerald-700 hover:text-emerald-900 font-bold">Tutup</button>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 1: MATCH CONSOLE */}
        {/* ============================================================ */}
        {activeTab === 'console' && (
          <div className="space-y-6">
            {/* Arena Selector */}
            <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                <span className="text-xs font-bold text-gray-500 uppercase">Pilih Arena Pemantauan:</span>
                {activeArenas.map(code => (
                  <button
                    key={code}
                    onClick={() => setSelectedArenaConsole(code)}
                    className={`px-4 py-2 rounded-xl font-black text-xs transition-all cursor-pointer ${
                      selectedArenaConsole === code ? 'bg-[#C8102E] text-white shadow-md' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    Lapangan {code}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {isStaffCloudSynced ? (
                  <Button
                    variant="outline"
                    size="sm"
                    loading={seedingCloud}
                    onClick={async () => {
                      setSeedingCloud(true);
                      try {
                        const count = await dbService.seedStarterDataToFirestore();
                        setAlertMessage(`Berhasil menyinkronkan ${count} dokumen awal ke Firebase Firestore!`);
                      } catch (err) {
                        setAlertMessage(`Gagal sinkronisasi Firestore: ${(err as Error).message}`);
                      } finally {
                        setSeedingCloud(false);
                      }
                    }}
                    className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-700 hover:bg-emerald-50"
                  >
                    <Database className="w-4 h-4 text-emerald-600" />
                    {staffSession ? `Sync Cloud (${staffSession.identifier})` : 'Sinkronkan Data ke Firestore'}
                  </Button>
                ) : (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void signInWithGoogle()}
                    className="text-xs font-bold gap-1.5 border-amber-300 text-amber-800 hover:bg-amber-50"
                  >
                    <Database className="w-4 h-4 text-amber-600" /> Login Google untuk Sync Firestore
                  </Button>
                )}
                
                       <Button
                         onClick={() => setIsRecapOpen(true)}
                  className="text-xs font-bold gap-1.5"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Buka Rekap Skor
                </Button>
                <Link href={`/media?arena=${selectedArenaConsole}`} target="_blank">
                  <Button variant="default" size="sm" className="text-xs font-bold gap-1.5 bg-[#C8102E] hover:bg-[#9B0C23]">
                    <Monitor className="w-4 h-4" /> Buka Layar Media Lap. {selectedArenaConsole}
                  </Button>
                </Link>
              </div>
            </div>

            {/* Active Match Card */}
            {currentArenaMatch ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <Card className="lg:col-span-2 border-t-4 border-t-[#C8102E]">
                  <CardHeader className="flex flex-row items-center justify-between pb-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-600 animate-pulse" />
                        <CardTitle className="text-base">Partai Aktif: Lapangan {selectedArenaConsole}</CardTitle>
                      </div>
                      <CardDescription className="text-xs">Partai #{currentArenaMatch.match_number} • {currentArenaMatch.category_name}</CardDescription>
                    </div>
                    <Badge variant={currentArenaMatch.status === 'aktif' ? 'default' : 'secondary'} className="text-xs">
                      STATUS: {currentArenaMatch.status.toUpperCase()}
                    </Badge>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    <div className="bg-gray-50 p-4 rounded-xl border border-gray-200 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <h4 className="text-xl font-black text-gray-900">{currentArenaMatch.athlete?.name}</h4>
                        {currentArenaMatch.athlete?.athlete2_name && (
                          <p className="text-sm font-bold text-rose-700">& {currentArenaMatch.athlete.athlete2_name} (Pair)</p>
                        )}
                        <p className="text-xs text-gray-500 font-semibold mt-0.5">
                          {currentArenaMatch.athlete?.contingent} • {currentArenaMatch.round.toUpperCase()}
                          {currentArenaMatch.level ? ` (${currentArenaMatch.level.toUpperCase()})` : ''}
                        </p>
                      </div>

                      <div className="text-right">
                        <span className="text-[10px] text-gray-400 font-bold uppercase">Skor Saat Ini</span>
                        <div className="text-3xl font-mono font-black text-[#C8102E]">
                          {currentArenaMatch.final_score !== null && currentArenaMatch.final_score !== undefined
                            ? currentArenaMatch.final_score.toFixed(2)
                            : (currentArenaMatch.speed_kick_total_points ? `${currentArenaMatch.speed_kick_total_points} Pts` : '-')}
                        </div>
                      </div>
                    </div>

                    {/* YouTube Video Preview */}
                    {(() => {
                      const liveAth =
                        athletes.find((a) => a.id === currentArenaMatch.athlete_id) ||
                        currentArenaMatch.athlete;
                      const isSpeedKick = currentArenaMatch.category_type === 'speed_kick';
                      const formsCount: 1 | 2 = isSpeedKick
                        ? 1
                        : getRequiredFormsCount(currentArenaMatch, liveAth);
                      const activeForm: 1 | 2 =
                        !isSpeedKick && currentArenaMatch.active_form === 2 ? 2 : 1;
                      const videoCfg = resolveJudgeVideoConfig(
                        currentArenaMatch.id,
                        liveAth,
                        activeForm,
                        formsCount,
                        isSpeedKick ? 'speed_kick' : 'poomsae'
                      );
                      const startLabel = formatMinSecLabel(videoCfg.startSeconds);
                      return (
                        <div>
                          <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5 mb-1.5">
                            <Video className="w-3.5 h-3.5 text-red-600" /> Video Rekaman YouTube
                            {formsCount === 2 && (
                              <Badge variant="outline" className="text-[10px] ml-1">
                                Gerakan {activeForm}
                                {videoCfg.isSingleVideoTwoForms ? ' · 1 Video' : ''}
                                {startLabel ? ` · Mulai ${startLabel}` : ''}
                              </Badge>
                            )}
                          </span>
                          <div className="w-full h-56 bg-black rounded-xl overflow-hidden flex items-center justify-center">
                            {videoCfg.videoUrl ? (
                              <iframe
                                key={videoCfg.iframeKey}
                                className="w-full h-full"
                                src={getYouTubeEmbedUrl(videoCfg.videoUrl, videoCfg.startSeconds) || ''}
                                title="Video Atlet"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            ) : (
                              <span className="text-gray-400 text-xs">
                                {activeForm === 2 && !videoCfg.isSingleVideoTwoForms
                                  ? 'Link YouTube Video 2 belum tersedia'
                                  : 'Link YouTube belum tersedia'}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </CardContent>
                </Card>

                {/* Arena Match Queue */}
                <Card>
                  <CardHeader className="pb-3">
                    <CardTitle className="text-sm">Antrean Lapangan {selectedArenaConsole}</CardTitle>
                    <CardDescription className="text-xs">Klik untuk mengaktifkan partai</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-2 max-h-[380px] overflow-y-auto">
                    {matches.filter(m => m.arena_code === selectedArenaConsole).map(m => (
                      <div
                        key={m.id}
                        onClick={() => dbService.setActiveMatch(m.id, selectedArenaConsole)}
                        className={`p-3 rounded-xl border text-xs transition-all cursor-pointer ${
                          m.is_current 
                            ? 'bg-red-50/80 border-[#C8102E] shadow-xs' 
                            : 'bg-white border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex justify-between items-center mb-1">
                          <span className="font-bold bg-gray-100 px-1.5 py-0.5 rounded text-[10px]">#{m.match_number}</span>
                          <Badge variant={m.status === 'selesai' ? 'success' : m.status === 'aktif' ? 'default' : 'secondary'} className="text-[9px]">
                            {m.status}
                          </Badge>
                        </div>
                        <p className="font-black text-gray-900">{m.athlete?.name}</p>
                        <p className="text-[10px] text-gray-500">{m.category_name}</p>
                      </div>
                    ))}
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="p-12 text-center text-gray-400 text-xs">
                Tidak ada data partai di Lapangan {selectedArenaConsole}.
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 2: PENGATURAN SISTEM (SETTINGS) */}
        {/* ============================================================ */}
        {activeTab === 'settings' && (
          <Card className="border-t-4 border-t-[#C8102E]">
            <CardHeader>
              <CardTitle className="text-base flex items-center gap-2">
                <Settings className="w-5 h-5 text-[#C8102E]" />
                Pengaturan Konfigurasi Kejuaraan & Aturan Pertandingan
              </CardTitle>
              <CardDescription className="text-xs">
                Ubah parameter turnamen, konfigurasi juri 3+1 atau 5+1, jumlah gerakan, nama lapangan, dan poin speed kick.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSaveSettings} className="space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Nama Resmi Kejuaraan</label>
                    <Input 
                      value={settingsForm.name} 
                      onChange={e => setSettingsForm({ ...settingsForm, name: e.target.value })} 
                      required 
                      className="text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Lokasi Pertandingan / Venue</label>
                    <Input 
                      value={settingsForm.location || ''} 
                      onChange={e => setSettingsForm({ ...settingsForm, location: e.target.value })} 
                      className="text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 p-4 bg-gray-50 rounded-2xl border border-gray-200">
                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Konfigurasi Juri Per Sesi</label>
                    <select
                      value={settingsForm.judges_per_session}
                      onChange={e => setSettingsForm({ ...settingsForm, judges_per_session: parseInt(e.target.value) })}
                      className="w-full h-10 rounded-lg border border-gray-200 px-3 bg-white text-xs font-bold"
                    >
                      <option value={3}>3 Juri (+1 Cadangan) [Default Standar]</option>
                      <option value={5}>5 Juri (+1 Cadangan) [Cut-Off High/Low]</option>
                    </select>
                    <p className="text-[11px] text-gray-500 mt-1">Default resmi WT: 3+1 juri.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Jumlah Gerakan Poomsae</label>
                    <select
                      value={settingsForm.forms_count}
                      onChange={e => setSettingsForm({ ...settingsForm, forms_count: parseInt(e.target.value) })}
                      className="w-full h-10 rounded-lg border border-gray-200 px-3 bg-white text-xs font-bold"
                    >
                      <option value={1}>1 Gerakan (Nilai Tunggal)</option>
                      <option value={2}>2 Gerakan (Rata-rata 2 Form) [Default]</option>
                    </select>
                    <p className="text-[11px] text-gray-500 mt-1">Penilaian babak resmi.</p>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-gray-700 mb-1">Jumlah Lapangan Aktif</label>
                    <select
                      value={settingsForm.arena_count}
                      onChange={e => {
                        const count = parseInt(e.target.value, 10);
                        setSettingsForm({
                          ...settingsForm,
                          arena_count: count,
                          arena_names: buildArenaNames(count),
                        });
                      }}
                      className="w-full h-10 rounded-lg border border-gray-200 px-3 bg-white text-xs font-bold"
                    >
                      <option value={1}>1 Lapangan (A)</option>
                      <option value={2}>2 Lapangan (A, B)</option>
                      <option value={3}>3 Lapangan (A, B, C) [Default]</option>
                      <option value={4}>4 Lapangan (A, B, C, D)</option>
                    </select>
                    <p className="text-[11px] text-gray-500 mt-1">Jumlah arena tatami.</p>
                  </div>
                </div>

                {/* Speed Kick Parameters */}
                <div className="p-4 bg-amber-50/50 rounded-2xl border border-amber-200 space-y-3">
                  <h4 className="text-xs font-black text-amber-900 uppercase">Parameter Poin Speed Kicking On Target:</h4>
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Pukulan (Punch)</label>
                      <Input 
                        type="number" 
                        step="0.5"
                        min="0"
                        max="20"
                        value={settingsForm.speed_kick_punch_point ?? 1} 
                        onChange={e => {
                          const val = parseFloat(e.target.value);
                          setSettingsForm({ ...settingsForm, speed_kick_punch_point: Number.isFinite(val) ? val : 0 });
                        }} 
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Tendangan Badan (Momtong)</label>
                      <Input 
                        type="number" 
                        step="0.5"
                        min="0"
                        max="20"
                        value={settingsForm.speed_kick_body_point} 
                        onChange={e => {
                          const val = parseFloat(e.target.value);
                          setSettingsForm({ ...settingsForm, speed_kick_body_point: Number.isFinite(val) ? val : 0 });
                        }} 
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Tendangan Kepala (Eolgul)</label>
                      <Input 
                        type="number" 
                        step="0.5"
                        min="0"
                        max="20"
                        value={settingsForm.speed_kick_head_point} 
                        onChange={e => {
                          const val = parseFloat(e.target.value);
                          setSettingsForm({ ...settingsForm, speed_kick_head_point: Number.isFinite(val) ? val : 0 });
                        }} 
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Kepala Putar (Dwi Chagi)</label>
                      <Input 
                        type="number" 
                        step="0.5"
                        min="0"
                        max="20"
                        value={settingsForm.speed_kick_spin_head_point} 
                        onChange={e => {
                          const val = parseFloat(e.target.value);
                          setSettingsForm({ ...settingsForm, speed_kick_spin_head_point: Number.isFinite(val) ? val : 0 });
                        }} 
                        className="text-xs"
                      />
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-2">
                  <Button type="submit" className="text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23]">
                    <Save className="w-4 h-4 mr-1.5" /> Simpan Perubahan Pengaturan
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        )}

        {/* ============================================================ */}
        {/* TAB 2B: PENDAFTARAN ATLET BARU (TERPISAH DARI VERIFIKASI) */}
        {/* ============================================================ */}
        {activeTab === 'pendaftaran' && (
          <div className="space-y-6">
            {/* Registration Summary & Quick Actions Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-200">
              <div className="flex flex-wrap items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-red-50 border border-red-100 flex items-center justify-center shrink-0">
                  <UserPlus className="w-4 h-4 text-[#C8102E]" />
                </div>
                <div>
                  <h2 className="text-sm font-black text-gray-900">Pendaftaran Atlet Baru</h2>
                  <p className="text-[11px] text-gray-500">
                    Total terdaftar: <strong>{athletes.length}</strong> atlet (Poomsae: <strong>{poomsaeAthleteCount}</strong> • Speed Kicking: <strong>{speedKickAthleteCount}</strong>)
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setIsImportOpen(true)}
                  className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Import Peserta dari Excel (.xlsx)
                </Button>
                <Link
                  href="/admin?tab=verifikasi"
                  className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-gray-200 bg-gray-50 hover:bg-gray-100 text-xs font-bold text-gray-700 transition-colors"
                >
                  <Shield className="w-3.5 h-3.5 text-[#C8102E]" /> Buka Verifikasi Atlet
                </Link>
              </div>
            </div>

            {/* Athlete Registration Form */}
            <Card className="border-t-4 border-t-[#C8102E]">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm">Formulir Pendaftaran Atlet Baru — Cabang Poomsae &amp; Speed Kicking</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      {activeFormBranch === 'speed_kick'
                        ? 'Mode Speed Kicking aktif (khusus Individu, tanpa Tingkatan, mendukung Pra-Cadet A & B).'
                        : 'Pilih cabang lomba yang diikuti atlet (Poomsae mendukung Individu/Pair & Tingkatan Pemula/Prestasi).'}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => handleSelectFormBranch('poomsae')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        activeFormBranch === 'poomsae'
                          ? 'bg-[#C8102E] text-white shadow-xs'
                          : 'text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      Cabang Poomsae
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectFormBranch('speed_kick')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-black transition-all cursor-pointer ${
                        activeFormBranch === 'speed_kick'
                          ? 'bg-amber-600 text-white shadow-xs'
                          : 'text-gray-700 hover:bg-gray-200'
                      }`}
                    >
                      Cabang Speed Kicking
                    </button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateAthlete} className="grid grid-cols-1 sm:grid-cols-3 md:grid-cols-4 gap-3 text-xs">
                  <div className="sm:col-span-2">
                    <label className="block font-bold text-gray-700 mb-1">
                      {activeFormBranch === 'poomsae' && newAthlete.participation_type === 'pair'
                        ? 'Nama Atlet 1'
                        : 'Nama Lengkap Atlet'}
                    </label>
                    <Input 
                      placeholder="Contoh: Ahmad Zaki Kurniawan" 
                      value={newAthlete.name} 
                      onChange={e => setNewAthlete({ ...newAthlete, name: e.target.value })} 
                      required 
                      className="text-xs h-9"
                    />
                  </div>

                  {activeFormBranch === 'poomsae' && (
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Tingkatan</label>
                      <select
                        value={newAthlete.level}
                        onChange={e => {
                          const nextLevel = e.target.value as AthleteLevel;
                          setNewAthlete({
                            ...newAthlete,
                            level: nextLevel,
                            dan_level: nextLevel === 'pemula' ? 'Geup 4' : 'Dan I',
                            poomsae_2: nextLevel === 'pemula' ? '' : newAthlete.poomsae_2,
                          });
                        }}
                        className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                      >
                        <option value="prestasi">Prestasi</option>
                        <option value="pemula">Pemula / Festival</option>
                      </select>
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Format Partisipasi</label>
                    {activeFormBranch === 'speed_kick' ? (
                      <div className="w-full h-9 rounded-lg border border-amber-200 bg-amber-50 px-2.5 flex items-center text-xs font-bold text-amber-800">
                        Individu (Speed Kicking)
                      </div>
                    ) : (
                      <select
                        value={newAthlete.participation_type}
                        onChange={e => {
                          const nextPart = e.target.value as ParticipationType;
                          setNewAthlete({
                            ...newAthlete,
                            participation_type: nextPart,
                            athlete2_name: nextPart === 'pair' ? newAthlete.athlete2_name : '',
                            gender: nextPart === 'individu' && newAthlete.gender === 'Campuran' ? 'Putra' : newAthlete.gender,
                          });
                        }}
                        className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                      >
                        <option value="individu">Individu (1 Orang)</option>
                        <option value="pair">Pair (Berpasangan 2 Orang)</option>
                      </select>
                    )}
                  </div>

                  {activeFormBranch === 'poomsae' && (
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Tipe Poomsae</label>
                      <select
                        value={newAthlete.poomsae_style}
                        onChange={e =>
                          setNewAthlete({ ...newAthlete, poomsae_style: e.target.value as PoomsaeStyle })
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                      >
                        <option value="Recognized">Recognized Poomsae</option>
                        <option value="Freestyle">Freestyle Poomsae</option>
                      </select>
                    </div>
                  )}

                  {activeFormBranch === 'poomsae' && newAthlete.participation_type === 'pair' && (
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-rose-700 mb-1">Nama Atlet 2 (Partner Pair Poomsae)</label>
                      <Input 
                        placeholder="Contoh: Siti Aisyah" 
                        value={newAthlete.athlete2_name} 
                        onChange={e => setNewAthlete({ ...newAthlete, athlete2_name: e.target.value })} 
                        required 
                        className="text-xs h-9 border-rose-200 bg-rose-50/30"
                      />
                    </div>
                  )}

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Kelompok Usia</label>
                    <select
                      value={newAthlete.age_group}
                      onChange={e => setNewAthlete({ ...newAthlete, age_group: e.target.value })}
                      className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                    >
                      {activeFormBranch === 'speed_kick' ? (
                        <>
                          <option value="Pra-Cadet A">Pra-Cadet A</option>
                          <option value="Pra-Cadet B">Pra-Cadet B</option>
                        </>
                      ) : (
                        <option value="Pra-Cadet">Pra-Cadet</option>
                      )}
                      <option value="Cadet">Cadet</option>
                      <option value="Junior">Junior</option>
                      <option value="Senior">Senior</option>
                      <option value="Master">Master</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Kategori Gender</label>
                    <select
                      value={newAthlete.gender}
                      onChange={e => setNewAthlete({ ...newAthlete, gender: e.target.value as 'Putra' | 'Putri' | 'Campuran' })}
                      className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                    >
                      <option value="Putra">Putra</option>
                      <option value="Putri">Putri</option>
                      {activeFormBranch === 'poomsae' && newAthlete.participation_type === 'pair' && (
                        <option value="Campuran">Campuran (Pair)</option>
                      )}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Tingkatan Sabuk</label>
                    <Input 
                      placeholder="Contoh: Dan I / Geup 4" 
                      value={newAthlete.dan_level} 
                      onChange={e => setNewAthlete({ ...newAthlete, dan_level: e.target.value })} 
                      className="text-xs h-9"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Kontingen / Dojang</label>
                    <Input 
                      placeholder="Pengprov DKI / Dojang Garuda" 
                      value={newAthlete.contingent} 
                      onChange={e => setNewAthlete({ ...newAthlete, contingent: e.target.value })} 
                      className="text-xs h-9"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">Provinsi</label>
                    <Input 
                      placeholder="DKI Jakarta" 
                      value={newAthlete.province} 
                      onChange={e => setNewAthlete({ ...newAthlete, province: e.target.value })} 
                      className="text-xs h-9"
                    />
                  </div>

                  <div>
                    <label className="block font-bold text-gray-700 mb-1">ID Bagan / Kategori (File Sumber)</label>
                    <Input 
                      placeholder="ID Bagan" 
                      value={newAthlete.idbagan} 
                      onChange={e => setNewAthlete({ ...newAthlete, idbagan: e.target.value })} 
                      className="text-xs h-9 font-mono"
                    />
                  </div>

                  {activeFormBranch === 'poomsae' && newAthlete.level === 'pemula' && (
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-[#C8102E] mb-1">
                        Nama Taegeuk / Gerakan (Pemula — 1 Gerakan)
                      </label>
                      {newAthlete.poomsae_style === 'Recognized' ? (
                        <select
                          value={newAthlete.poomsae_1}
                          onChange={(e) => setNewAthlete({ ...newAthlete, poomsae_1: e.target.value })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          <option value="">-- Pilih Standar WT Recognized --</option>
                          {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                            <option key={opt} value={opt}>{opt}</option>
                          ))}
                        </select>
                      ) : (
                        <Input
                          list="poomsae-taegeuk-suggestions"
                          placeholder="Contoh: Freestyle Poomsae Routine A"
                          value={newAthlete.poomsae_1}
                          onChange={(e) => setNewAthlete({ ...newAthlete, poomsae_1: e.target.value })}
                          className="text-xs h-9"
                        />
                      )}
                    </div>
                  )}

                  {activeFormBranch === 'poomsae' && newAthlete.level === 'prestasi' && (
                    <>
                      <div>
                        <label className="block font-bold text-[#C8102E] mb-1">
                          Nama Taegeuk / Gerakan 1 (Prestasi)
                        </label>
                        {newAthlete.poomsae_style === 'Recognized' ? (
                          <select
                            value={newAthlete.poomsae_1}
                            onChange={(e) => setNewAthlete({ ...newAthlete, poomsae_1: e.target.value })}
                            className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                          >
                            <option value="">-- Pilih Poomsae 1 --</option>
                            {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <Input
                            list="poomsae-taegeuk-suggestions"
                            placeholder="Contoh: Freestyle Poomsae 1"
                            value={newAthlete.poomsae_1}
                            onChange={(e) => setNewAthlete({ ...newAthlete, poomsae_1: e.target.value })}
                            className="text-xs h-9"
                          />
                        )}
                      </div>
                      <div>
                        <label className="block font-bold text-[#C8102E] mb-1">
                          Nama Taegeuk / Gerakan 2 (Prestasi)
                        </label>
                        {newAthlete.poomsae_style === 'Recognized' ? (
                          <select
                            value={newAthlete.poomsae_2}
                            onChange={(e) => setNewAthlete({ ...newAthlete, poomsae_2: e.target.value })}
                            className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold border-red-200 bg-red-50/20"
                          >
                            <option value="">-- Pilih Poomsae 2 --</option>
                            {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <Input
                            list="poomsae-taegeuk-suggestions"
                            placeholder="Contoh: Freestyle Poomsae 2"
                            value={newAthlete.poomsae_2}
                            onChange={(e) => setNewAthlete({ ...newAthlete, poomsae_2: e.target.value })}
                            className="text-xs h-9 border-red-200 bg-red-50/20"
                          />
                        )}
                      </div>
                    </>
                  )}

                  <div className="sm:col-span-2">
                    <label className="block font-bold text-gray-700 mb-1">
                      {activeFormBranch === 'poomsae' && newAthlete.level === 'prestasi'
                        ? 'Tautan Video YouTube 1 (Poomsae Form 1)'
                        : `Tautan Video YouTube (${activeFormBranch === 'speed_kick' ? 'Speed Kicking' : 'Poomsae'})`}
                    </label>
                    <Input 
                      placeholder="https://youtube.com/watch?v=..." 
                      value={newAthlete.youtube_url} 
                      onChange={e => setNewAthlete({ ...newAthlete, youtube_url: e.target.value })} 
                      className="text-xs h-9"
                    />
                  </div>

                  {activeFormBranch === 'poomsae' && newAthlete.level === 'prestasi' && (
                    <>
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-[#C8102E] mb-1">
                          Tautan Video YouTube 2 (Poomsae Form 2 — Opsional jika 1 Video)
                        </label>
                        <Input
                          placeholder="https://youtube.com/watch?v=... (Kosongkan jika 1 video)"
                          value={newAthlete.youtube_url_2}
                          onChange={e => setNewAthlete({ ...newAthlete, youtube_url_2: e.target.value })}
                          className="text-xs h-9 border-red-200 bg-red-50/20"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-gray-700 mb-1">
                          Mulai Gerakan 2 di 1 Video (Menit : Detik — Opsional)
                        </label>
                        <div className="flex items-center gap-2">
                          <Input
                            type="number"
                            min={0}
                            max={120}
                            placeholder="Menit"
                            value={newAthlete.form2_start_min}
                            onChange={(e) =>
                              setNewAthlete({ ...newAthlete, form2_start_min: e.target.value })
                            }
                            className="text-xs h-9 w-24 font-mono"
                          />
                          <span className="font-black text-gray-500">:</span>
                          <Input
                            type="number"
                            min={0}
                            max={59}
                            placeholder="Detik"
                            value={newAthlete.form2_start_sec}
                            onChange={(e) =>
                              setNewAthlete({ ...newAthlete, form2_start_sec: e.target.value })
                            }
                            className="text-xs h-9 w-24 font-mono"
                          />
                          <span className="text-[11px] text-gray-500">
                            Otomatis lompat ke detik ini saat Gerakan 2 aktif.
                          </span>
                        </div>
                      </div>
                    </>
                  )}

                  <div className="flex items-end">
                    <Button
                      type="submit"
                      size="sm"
                      className={`w-full h-9 text-xs font-bold text-white ${
                        activeFormBranch === 'speed_kick'
                          ? 'bg-amber-600 hover:bg-amber-700'
                          : 'bg-[#C8102E] hover:bg-[#9B0C23]'
                      }`}
                    >
                      <Plus className="w-4 h-4 mr-1" /> Daftarkan {activeFormBranch === 'speed_kick' ? 'Speed Kicking' : 'Poomsae'}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 3: DATA & VERIFIKASI ATLET */}
        {/* ============================================================ */}
        {activeTab === 'verifikasi' && (
          <div className="space-y-6">
            {/* Header Toolbar + Cabang Lomba Filter */}
            <div className="bg-white p-4 rounded-2xl border border-gray-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[220px] max-w-sm">
                    <Input
                      icon={<Search className="w-4 h-4 text-gray-400" />}
                      placeholder="Cari atlet, kelas, kontingen..."
                      value={searchAthlete}
                      onChange={e => setSearchAthlete(e.target.value)}
                      className="text-xs h-9"
                    />
                  </div>
                  <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => handleSelectVerifikasiBranch('all')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        athleteBranchFilter === 'all' ? 'bg-gray-900 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      Semua ({athletes.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectVerifikasiBranch('poomsae')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        athleteBranchFilter === 'poomsae' ? 'bg-[#C8102E] text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      Poomsae ({poomsaeAthleteCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectVerifikasiBranch('speed_kick')}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                        athleteBranchFilter === 'speed_kick' ? 'bg-amber-600 text-white shadow-xs' : 'text-gray-600 hover:text-gray-900'
                      }`}
                    >
                      Speed Kicking ({speedKickAthleteCount})
                    </button>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/admin?tab=pendaftaran"
                    className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#C8102E] hover:bg-[#9B0C23] text-white text-xs font-bold transition-colors shadow-xs"
                  >
                    <UserPlus className="w-3.5 h-3.5" /> Pendaftaran Atlet Baru
                  </Link>
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={() => setIsImportOpen(true)}
                    className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                  >
                    <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Import Peserta dari Excel (.xlsx)
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={filteredAthletes.length === 0}
                    onClick={handleExportVerifikasiExcel}
                   >
                     <Download className="w-4 h-4 text-emerald-600" /> Export Excel ({filteredAthletes.length})
                   </Button>
                   <Button
                     type="button"
                     variant="outline"
                     size="sm"
                     disabled={filteredAthletes.length === 0}
                     onClick={handleVerifyAllAthletes}
                    className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50 disabled:opacity-45"
                  >
                    <CheckCircle className="w-4 h-4 text-emerald-600" /> Verifikasi Semua ({filteredAthletes.length})
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={athletes.length === 0 || isClearingAthletes}
                    onClick={() => setClearAthletesOpen(true)}
                    className="text-xs font-bold gap-1.5 border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800 disabled:opacity-45"
                  >
                    <Trash2 className="w-4 h-4 text-rose-600" /> Kosongkan Seluruh Data Atlet
                  </Button>
                </div>
              </div>

              {/* Filter Lanjutan: Cabang Kelas, Tingkatan, Kontingen, Kelompok Umur, Gender */}
              <div className="pt-3 border-t border-gray-100 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-gray-600 uppercase tracking-wide">
                    <Filter className="w-3.5 h-3.5 text-[#C8102E]" />
                    <span>Filter Data Atlet</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="text-[11px] text-gray-500 font-medium">
                      Menampilkan <strong className="text-gray-900">{filteredAthletes.length}</strong> dari{' '}
                      <strong className="text-gray-900">{branchScopedAthletes.length}</strong> atlet
                    </span>
                    {hasActiveVerifikasiFilters && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleResetVerifikasiFilters}
                        className="h-7 px-2.5 text-[11px] font-bold text-gray-700 border-gray-300 hover:bg-gray-100 gap-1"
                      >
                        <RotateCcw className="w-3 h-3" /> Reset Filter
                      </Button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
                  <div className="space-y-1">
                    <label htmlFor="verif-filter-category" className="block text-[10px] font-bold uppercase text-gray-500">
                      Cabang &amp; Kelas
                    </label>
                    <select
                      id="verif-filter-category"
                      value={effectiveCategoryFilter}
                      onChange={(e) => setVerifikasiCategoryFilter(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
                    >
                      <option value="ALL">Semua Cabang &amp; Kelas ({branchScopedAthletes.length})</option>
                      {verifikasiCategoryOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="verif-filter-level" className="block text-[10px] font-bold uppercase text-gray-500">
                      Tingkatan
                    </label>
                    <select
                      id="verif-filter-level"
                      value={effectiveLevelFilter}
                      onChange={(e) => setVerifikasiLevelFilter(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
                    >
                      <option value="ALL">Semua Tingkatan ({branchScopedAthletes.length})</option>
                      {verifikasiLevelOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="verif-filter-contingent" className="block text-[10px] font-bold uppercase text-gray-500">
                      Kontingen
                    </label>
                    <select
                      id="verif-filter-contingent"
                      value={effectiveContingentFilter}
                      onChange={(e) => setVerifikasiContingentFilter(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
                    >
                      <option value="ALL">Semua Kontingen ({verifikasiContingentOptions.length})</option>
                      {verifikasiContingentOptions.map((opt) => (
                        <option key={opt.key} value={opt.key}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="verif-filter-age" className="block text-[10px] font-bold uppercase text-gray-500">
                      Kelompok Umur
                    </label>
                    <select
                      id="verif-filter-age"
                      value={effectiveAgeGroupFilter}
                      onChange={(e) => setVerifikasiAgeGroupFilter(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
                    >
                      <option value="ALL">Semua Kelompok Umur ({verifikasiAgeGroupOptions.length})</option>
                      {verifikasiAgeGroupOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="verif-filter-gender" className="block text-[10px] font-bold uppercase text-gray-500">
                      Gender
                    </label>
                    <select
                      id="verif-filter-gender"
                      value={effectiveGenderFilter}
                      onChange={(e) => setVerifikasiGenderFilter(e.target.value)}
                      className="w-full h-8 px-2.5 rounded-lg border border-gray-300 bg-white text-xs text-gray-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#C8102E]/20 focus:border-[#C8102E]"
                    >
                      <option value="ALL">Semua Gender ({verifikasiGenderOptions.length})</option>
                      {verifikasiGenderOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label} ({opt.count})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {hasActiveVerifikasiFilters && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="text-[10px] font-bold uppercase text-gray-400">Aktif:</span>
                    {effectiveCategoryFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setVerifikasiCategoryFilter('ALL')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-red-50 border border-red-200 text-[11px] font-semibold text-[#C8102E] hover:bg-red-100 cursor-pointer"
                      >
                        <span>Kelas: {effectiveCategoryFilter}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                    {effectiveLevelFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setVerifikasiLevelFilter('ALL')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 border border-gray-300 text-[11px] font-semibold text-gray-800 hover:bg-gray-200 cursor-pointer"
                      >
                        <span>Tingkatan: {formatVerifikasiLevelLabel(effectiveLevelFilter)}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                    {effectiveContingentFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setVerifikasiContingentFilter('ALL')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-blue-50 border border-blue-200 text-[11px] font-semibold text-blue-800 hover:bg-blue-100 cursor-pointer"
                      >
                        <span>
                          Kontingen: {contingentMap.get(effectiveContingentFilter)?.label || effectiveContingentFilter}
                        </span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                    {effectiveAgeGroupFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setVerifikasiAgeGroupFilter('ALL')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-50 border border-amber-200 text-[11px] font-semibold text-amber-800 hover:bg-amber-100 cursor-pointer"
                      >
                        <span>Umur: {effectiveAgeGroupFilter}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                    {effectiveGenderFilter !== 'ALL' && (
                      <button
                        type="button"
                        onClick={() => setVerifikasiGenderFilter('ALL')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
                      >
                        <span>Gender: {effectiveGenderFilter}</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                    {searchAthlete.trim().length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSearchAthlete('')}
                        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 border border-gray-300 text-[11px] font-semibold text-gray-800 hover:bg-gray-200 cursor-pointer"
                      >
                        <span>Cari: &ldquo;{searchAthlete.trim()}&rdquo;</span>
                        <span aria-hidden="true">×</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>

            {/* Athletes Table (Kolom & data otomatis menyesuaikan cabang aktif) */}
            <Card className="overflow-hidden border border-gray-300 rounded-xl shadow-xs bg-white">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-gray-200/80 text-gray-800 font-bold uppercase text-[10px] tracking-wide border-b-2 border-gray-300">
                      <th className="py-3 px-2.5 text-center w-11 border-r border-gray-300 whitespace-nowrap">#</th>
                      <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap">ID Bagan</th>
                      <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap min-w-[180px]">Nama Atlet</th>
                      {athleteBranchFilter === 'speed_kick' ? (
                        <>
                          <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap">Kelompok Usia</th>
                          <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap text-center">Gender</th>
                          <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap">Sabuk</th>
                        </>
                      ) : (
                        <>
                          <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap">
                            {athleteBranchFilter === 'poomsae' ? 'Tipe Poomsae & Kelas' : 'Cabang & Kelas'}
                          </th>
                          <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap">
                            {athleteBranchFilter === 'poomsae' ? 'Tingkatan & Partisipasi' : 'Tingkatan'}
                          </th>
                          <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap min-w-[190px]">
                            Nama Taegeuk / Gerakan
                          </th>
                        </>
                      )}
                      <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap min-w-[150px]">Kontingen</th>
                      <th className="py-3 px-3 border-r border-gray-300 whitespace-nowrap">Tautan YouTube</th>
                      <th className="py-3 px-3 text-center border-r border-gray-300 whitespace-nowrap">Status</th>
                      <th className="py-3 px-3 text-center whitespace-nowrap">Aksi Verifikasi</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAthletes.map((a, idx) => {
                      const isSpeedKick = isSpeedKickEntry(a);
                      const isPoomsaePrestasi =
                        !isSpeedKick && (a.level === 'prestasi' || a.category_type === 'prestasi');
                      const rowBgClass = idx % 2 === 0 ? 'bg-white' : 'bg-gray-100';
                      return (
                      <tr
                        key={a.id}
                        className={`${rowBgClass} border-b border-gray-200 last:border-b-0 hover:bg-gray-200/60 transition-colors`}
                      >
                        <td className="py-2.5 px-2.5 text-center align-middle font-bold text-gray-600 tabular-nums border-r border-gray-200">
                          {idx + 1}
                        </td>
                        <td className="py-2.5 px-3 align-middle border-r border-gray-200 whitespace-nowrap">
                          {a.idbagan ? (
                            <span className="inline-flex items-center px-2 py-0.5 rounded bg-indigo-50 border border-indigo-200 text-indigo-800 font-mono text-[11px] font-bold">
                              {a.idbagan}
                            </span>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-middle border-r border-gray-200">
                          <div className="font-bold text-gray-900 leading-snug">{a.name}</div>
                          {!isSpeedKick && a.athlete2_name && (
                            <div className="text-[11px] font-semibold text-rose-600 mt-0.5">
                              & {a.athlete2_name} <span className="text-[9px] bg-rose-50 border border-rose-200 px-1 rounded">(Pair)</span>
                            </div>
                          )}
                          {athleteBranchFilter !== 'speed_kick' && (
                            <div className="text-[10px] text-gray-500 mt-0.5">
                              {[a.age_group, a.gender].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </td>
                        {athleteBranchFilter === 'speed_kick' ? (
                          <>
                            <td className="py-2.5 px-3 align-middle font-semibold text-gray-800 border-r border-gray-200 whitespace-nowrap">
                              {a.age_group || '-'}
                            </td>
                            <td className="py-2.5 px-3 align-middle text-center text-gray-700 border-r border-gray-200 whitespace-nowrap">
                              {a.gender || '-'}
                            </td>
                            <td className="py-2.5 px-3 align-middle text-gray-700 border-r border-gray-200 whitespace-nowrap">
                              {a.dan_level || '-'}
                            </td>
                          </>
                        ) : (
                          <>
                            <td className="py-2.5 px-3 align-middle border-r border-gray-200">
                              <div className="flex flex-col items-start gap-1">
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-black uppercase ${
                                    isSpeedKick
                                      ? 'border-amber-300 bg-amber-50 text-amber-800'
                                      : 'border-red-200 bg-red-50 text-[#C8102E]'
                                  }`}
                                >
                                  {isSpeedKick ? 'Speed Kicking' : 'Poomsae'}
                                </Badge>
                                {a.category_name && (
                                  <span className="text-[10px] text-gray-600 font-medium leading-snug">
                                    {isSpeedKick
                                      ? formatSpeedKickCategoryName(a.age_group, a.gender)
                                      : a.category_name}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-2.5 px-3 align-middle border-r border-gray-200">
                              {isSpeedKick ? (
                                <span className="text-gray-400">—</span>
                              ) : (
                                <div className="flex flex-col items-start gap-1">
                                  <Badge variant="secondary" className="text-[10px] uppercase bg-white border border-gray-200 text-gray-700">
                                    {a.level || (a.category_type === 'festival' ? 'pemula' : 'prestasi')}
                                  </Badge>
                                  <span className="text-[10px] text-gray-500 uppercase font-medium">{a.participation_type}</span>
                                </div>
                              )}
                            </td>
                            <td className="py-2.5 px-3 align-middle border-r border-gray-200">
                              {isSpeedKick ? (
                                <span className="text-gray-400">—</span>
                              ) : isPoomsaePrestasi ? (
                                <div className="space-y-1.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-black text-gray-600 w-5 shrink-0">
                                      G1
                                    </span>
                                    {!a.category_name?.toLowerCase().includes('freestyle') ? (
                                      <select
                                        key={`${a.id}-p1-${a.poomsae_1 || ''}`}
                                        aria-label={`Nama Taegeuk 1 ${a.name}`}
                                        defaultValue={a.poomsae_1 || ''}
                                        onChange={(e) => {
                                          if (e.target.value !== (a.poomsae_1 || '')) {
                                            handleUpdatePoomsaeName(a.id, 1, e.target.value);
                                          }
                                        }}
                                        className="text-[11px] h-7 w-40 rounded border border-gray-300 bg-white px-1.5 font-medium"
                                      >
                                        <option value="">-- Poomsae 1 --</option>
                                        {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                                          <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                      </select>
                                    ) : (
                                      <Input
                                        key={`${a.id}-p1-${a.poomsae_1 || ''}`}
                                        list="poomsae-taegeuk-suggestions"
                                        aria-label={`Nama Taegeuk 1 ${a.name}`}
                                        defaultValue={a.poomsae_1 || ''}
                                        onBlur={(e) => {
                                          if (e.target.value.trim() !== (a.poomsae_1 || '')) {
                                            handleUpdatePoomsaeName(a.id, 1, e.target.value);
                                          }
                                        }}
                                        placeholder="Taegeuk 1 (Koryo...)"
                                        className="text-[11px] h-7 w-40 bg-white border-gray-300"
                                      />
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-[10px] font-black text-[#C8102E] w-5 shrink-0">
                                      G2
                                    </span>
                                    {!a.category_name?.toLowerCase().includes('freestyle') ? (
                                      <select
                                        key={`${a.id}-p2-${a.poomsae_2 || ''}`}
                                        aria-label={`Nama Taegeuk 2 ${a.name}`}
                                        defaultValue={a.poomsae_2 || ''}
                                        onChange={(e) => {
                                          if (e.target.value !== (a.poomsae_2 || '')) {
                                            handleUpdatePoomsaeName(a.id, 2, e.target.value);
                                          }
                                        }}
                                        className="text-[11px] h-7 w-40 rounded border border-red-200 bg-white px-1.5 font-medium"
                                      >
                                        <option value="">-- Poomsae 2 --</option>
                                        {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                                          <option key={opt} value={opt}>{opt}</option>
                                        ))}
                                      </select>
                                    ) : (
                                      <Input
                                        key={`${a.id}-p2-${a.poomsae_2 || ''}`}
                                        list="poomsae-taegeuk-suggestions"
                                        aria-label={`Nama Taegeuk 2 ${a.name}`}
                                        defaultValue={a.poomsae_2 || ''}
                                        onBlur={(e) => {
                                          if (e.target.value.trim() !== (a.poomsae_2 || '')) {
                                            handleUpdatePoomsaeName(a.id, 2, e.target.value);
                                          }
                                        }}
                                        placeholder="Taegeuk 2 (Taegeuk 8...)"
                                        className="text-[11px] h-7 w-40 border-red-200 bg-white"
                                      />
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="flex items-center gap-1.5">
                                  {!a.category_name?.toLowerCase().includes('freestyle') ? (
                                    <select
                                      key={`${a.id}-p1-${a.poomsae_1 || ''}`}
                                      aria-label={`Nama Taegeuk ${a.name}`}
                                      defaultValue={a.poomsae_1 || ''}
                                      onChange={(e) => {
                                        if (e.target.value !== (a.poomsae_1 || '')) {
                                          handleUpdatePoomsaeName(a.id, 1, e.target.value);
                                        }
                                      }}
                                      className="text-[11px] h-7 w-44 rounded border border-gray-300 bg-white px-1.5 font-medium"
                                    >
                                      <option value="">-- Pilih Poomsae --</option>
                                      {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                                        <option key={opt} value={opt}>{opt}</option>
                                      ))}
                                    </select>
                                  ) : (
                                    <Input
                                      key={`${a.id}-p1-${a.poomsae_1 || ''}`}
                                      list="poomsae-taegeuk-suggestions"
                                      aria-label={`Nama Taegeuk ${a.name}`}
                                      defaultValue={a.poomsae_1 || ''}
                                      onBlur={(e) => {
                                        if (e.target.value.trim() !== (a.poomsae_1 || '')) {
                                          handleUpdatePoomsaeName(a.id, 1, e.target.value);
                                        }
                                      }}
                                      placeholder="Taegeuk 1 Jang..."
                                      className="text-[11px] h-7 w-44 bg-white border-gray-300"
                                    />
                                  )}
                                </div>
                              )}
                            </td>
                          </>
                        )}
                        <td className="py-2.5 px-3 align-middle text-gray-700 border-r border-gray-200">
                          <div className="font-medium text-gray-800 leading-snug">{a.contingent}</div>
                          {a.province && (
                            <div className="text-[10px] text-gray-500 mt-0.5">{a.province}</div>
                          )}
                        </td>
                        <td className="py-2.5 px-3 align-middle border-r border-gray-200">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              {isPoomsaePrestasi && (
                                <span className="text-[10px] font-black text-gray-600 w-5 shrink-0">
                                  F1
                                </span>
                              )}
                              <Input
                                key={`${a.id}-yt1-${a.youtube_url || ''}`}
                                defaultValue={a.youtube_url || ''}
                                onBlur={e => {
                                  if (e.target.value.trim() !== (a.youtube_url || '')) {
                                    handleUpdateYouTubeUrl(a.id, e.target.value, 1);
                                  }
                                }}
                                placeholder={isPoomsaePrestasi ? 'Link YouTube Form 1...' : 'Tempel link YouTube...'}
                                className="text-[11px] h-7 w-48 font-mono bg-white border-gray-300"
                              />
                              {a.youtube_url && (
                                <a
                                  href={a.youtube_url}
                                  target="_blank"
                                  rel="noreferrer"
                                  title={isPoomsaePrestasi ? 'Buka Video Form 1' : 'Buka Video YouTube'}
                                  className="text-red-600 hover:text-red-800 shrink-0"
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                              )}
                            </div>
                            {isPoomsaePrestasi && (
                              <>
                                <div className="flex items-center gap-1.5">
                                  <span className="text-[10px] font-black text-[#C8102E] w-5 shrink-0">
                                    F2
                                  </span>
                                  <Input
                                    key={`${a.id}-yt2-${a.youtube_url_2 || ''}`}
                                    defaultValue={a.youtube_url_2 || ''}
                                    onBlur={e => {
                                      if (e.target.value.trim() !== (a.youtube_url_2 || '')) {
                                        handleUpdateYouTubeUrl(a.id, e.target.value, 2);
                                      }
                                    }}
                                    placeholder="Link YouTube Form 2 (opsional jika 1 video)..."
                                    className="text-[11px] h-7 w-48 font-mono border-red-200 bg-white"
                                  />
                                  {a.youtube_url_2 && (
                                    <a
                                      href={a.youtube_url_2}
                                      target="_blank"
                                      rel="noreferrer"
                                      title="Buka Video Form 2"
                                      className="text-red-600 hover:text-red-800 shrink-0"
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  )}
                                </div>
                                {(() => {
                                  const hasSavedStart =
                                    typeof a.form2_start_seconds === 'number' &&
                                    a.form2_start_seconds > 0;
                                  const split = splitSecondsToMinSec(a.form2_start_seconds);
                                  return (
                                    <div
                                      key={`${a.id}-g2t-${a.form2_start_seconds ?? 'none'}`}
                                      className="flex items-center gap-1 text-[10px]"
                                    >
                                      <span className="text-[10px] font-bold text-slate-600 whitespace-nowrap">
                                        Mulai G2:
                                      </span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={120}
                                        aria-label={`Menit mulai Gerakan 2 ${a.name}`}
                                        placeholder="MM"
                                        defaultValue={hasSavedStart ? String(split.minutes) : ''}
                                        onBlur={(e) => {
                                          const parent = e.currentTarget.parentElement;
                                          const secInput = parent?.querySelector(
                                            '[data-g2-sec="true"]'
                                          ) as HTMLInputElement | null;
                                          const nextSecs = combineMinSecToSeconds(
                                            e.currentTarget.value,
                                            secInput?.value || ''
                                          );
                                          handleUpdateForm2StartSeconds(a.id, nextSecs);
                                        }}
                                        className="w-10 h-6 rounded border border-gray-300 bg-white px-1 text-center font-mono text-[11px]"
                                      />
                                      <span className="font-black text-gray-500">:</span>
                                      <input
                                        type="number"
                                        min={0}
                                        max={59}
                                        data-g2-sec="true"
                                        aria-label={`Detik mulai Gerakan 2 ${a.name}`}
                                        placeholder="DD"
                                        defaultValue={
                                          hasSavedStart
                                            ? String(split.seconds).padStart(2, '0')
                                            : ''
                                        }
                                        onBlur={(e) => {
                                          const parent = e.currentTarget.parentElement;
                                          const minInput = parent?.querySelector(
                                            'input[type="number"]:not([data-g2-sec])'
                                          ) as HTMLInputElement | null;
                                          const nextSecs = combineMinSecToSeconds(
                                            minInput?.value || '',
                                            e.currentTarget.value
                                          );
                                          handleUpdateForm2StartSeconds(a.id, nextSecs);
                                        }}
                                        className="w-10 h-6 rounded border border-gray-300 bg-white px-1 text-center font-mono text-[11px]"
                                      />
                                      {hasSavedStart && (
                                        <span className="text-[10px] font-mono font-bold text-emerald-700">
                                          ({formatMinSecLabel(a.form2_start_seconds)})
                                        </span>
                                      )}
                                    </div>
                                  );
                                })()}
                              </>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 align-middle text-center border-r border-gray-200 whitespace-nowrap">
                          <Badge variant={a.verification_status === 'terverifikasi' ? 'success' : a.verification_status === 'ditolak' ? 'destructive' : 'warning'} className="text-[10px]">
                            {a.verification_status}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 align-middle text-center">
                          <div className="flex items-center justify-center gap-1 flex-wrap">
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => handleVerifyAthlete(a.id, 'terverifikasi')}
                              className="h-7 text-[10px] bg-white text-emerald-700 hover:bg-emerald-50 border-emerald-300"
                            >
                              Setujui
                            </Button>
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => handleVerifyAthlete(a.id, 'ditolak')}
                              className="h-7 text-[10px] bg-white text-amber-700 hover:bg-amber-50 border-amber-300"
                            >
                              Tolak
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditAthlete(a)}
                              title={`Edit data atlet ${a.name}`}
                              className="h-7 px-2 text-[10px] bg-white text-blue-700 hover:bg-blue-50 border-blue-300 gap-1"
                            >
                              <Edit className="w-3 h-3" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setAthleteToDelete(a)}
                              title={`Hapus data atlet ${a.name}`}
                              className="h-7 px-2 text-[10px] bg-white text-rose-700 hover:bg-rose-50 border-rose-300 gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </Button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                    {filteredAthletes.length === 0 && (
                      <tr className="bg-white">
                        <td colSpan={9} className="py-8 text-center text-gray-500 text-xs">
                          Belum ada atlet terdaftar pada filter cabang/pencarian ini.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Dialog Konfirmasi Hapus 1 Atlet */}
            <Dialog open={Boolean(athleteToDelete)} onOpenChange={(open) => { if (!open && !isDeletingAthlete) setAthleteToDelete(null); }}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-rose-700">
                    <Trash2 className="w-5 h-5" />
                    <span>Hapus Data Atlet</span>
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Data atlet yang dihapus akan dihilangkan dari daftar verifikasi dan database secara permanen.
                  </DialogDescription>
                </DialogHeader>
                {athleteToDelete && (
                  <div className="rounded-xl border border-rose-200 bg-rose-50/60 p-3.5 text-xs space-y-1">
                    <div className="font-bold text-gray-900">
                      {athleteToDelete.name}
                      {athleteToDelete.athlete2_name ? ` & ${athleteToDelete.athlete2_name}` : ''}
                    </div>
                    <div className="text-gray-600">
                      {athleteToDelete.category_name || athleteToDelete.category_type}
                    </div>
                    <div className="text-gray-500">
                      Kontingen: {athleteToDelete.contingent || '-'} ({athleteToDelete.province || '-'})
                    </div>
                  </div>
                )}
                <DialogFooter className="gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isDeletingAthlete}
                    onClick={() => setAthleteToDelete(null)}
                  >
                    Batal
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    disabled={isDeletingAthlete}
                    onClick={() => void handleConfirmDeleteAthlete()}
                    className="bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {isDeletingAthlete ? 'Menghapus...' : 'Ya, Hapus Data'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Dialog Edit Data Atlet Peserta */}
            <Dialog
              open={Boolean(editingAthlete)}
              onOpenChange={(open) => {
                if (!open && !isSavingAthlete) setEditingAthlete(null);
              }}
            >
              <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-blue-700">
                    <Edit className="w-5 h-5" />
                    <span>Edit Data Atlet Peserta</span>
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Perbarui identitas, kategori cabang, kontingen, tautan video, atau status verifikasi atlet peserta.
                  </DialogDescription>
                </DialogHeader>
                {editingAthlete && (
                  <form onSubmit={(e) => void handleSaveEditAthlete(e)} className="space-y-4 text-xs">
                    {/* Pilihan Cabang */}
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2.5">
                      <span className="font-bold text-gray-700">Cabang Pertandingan</span>
                      <div className="inline-flex rounded-lg border border-gray-200 bg-white p-1 gap-1">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAthleteBranch('poomsae');
                            setEditingAthlete({
                              ...editingAthlete,
                              level: editingAthlete.level || 'prestasi',
                            });
                          }}
                          className={`px-3 py-1 rounded-md text-xs font-bold transition-colors ${
                            editingAthleteBranch === 'poomsae'
                              ? 'bg-[#C8102E] text-white'
                              : 'text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          Poomsae
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingAthleteBranch('speed_kick');
                            setEditingAthlete({
                              ...editingAthlete,
                              level: null,
                              participation_type: 'individu',
                              athlete2_name: null,
                              gender: editingAthlete.gender === 'Campuran' ? 'Putra' : editingAthlete.gender,
                            });
                          }}
                          className={`px-3 py-1 rounded-md text-xs font-bold transition-colors ${
                            editingAthleteBranch === 'speed_kick'
                              ? 'bg-amber-600 text-white'
                              : 'text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          Speed Kicking
                        </button>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block font-bold text-gray-700 mb-1">
                          {editingAthleteBranch === 'poomsae' && editingAthlete.participation_type === 'pair'
                            ? 'Nama Atlet 1'
                            : 'Nama Lengkap Atlet'}
                        </label>
                        <Input
                          value={editingAthlete.name}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, name: e.target.value })}
                          placeholder="Nama lengkap atlet"
                          required
                          className="text-xs h-9"
                        />
                      </div>

                      {editingAthleteBranch === 'poomsae' && editingAthlete.participation_type === 'pair' && (
                        <div className="sm:col-span-2">
                          <label className="block font-bold text-rose-700 mb-1">Nama Atlet 2 (Partner Pair)</label>
                          <Input
                            value={editingAthlete.athlete2_name || ''}
                            onChange={(e) => setEditingAthlete({ ...editingAthlete, athlete2_name: e.target.value })}
                            placeholder="Nama lengkap partner pair"
                            required
                            className="text-xs h-9 border-rose-200 bg-rose-50/30"
                          />
                        </div>
                      )}

                      {editingAthleteBranch === 'poomsae' && (
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">Tingkatan</label>
                          <select
                            value={editingAthlete.level || 'prestasi'}
                            onChange={(e) => {
                              const nextLevel = e.target.value as AthleteLevel;
                              setEditingAthlete({ ...editingAthlete, level: nextLevel });
                            }}
                            className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                          >
                            <option value="prestasi">Prestasi</option>
                            <option value="pemula">Pemula / Festival</option>
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Format Partisipasi</label>
                        {editingAthleteBranch === 'speed_kick' ? (
                          <div className="w-full h-9 rounded-lg border border-amber-200 bg-amber-50 px-2.5 flex items-center text-xs font-bold text-amber-800">
                            Individu (Speed Kicking)
                          </div>
                        ) : (
                          <select
                            value={editingAthlete.participation_type}
                            onChange={(e) => {
                              const nextPart = e.target.value as ParticipationType;
                              setEditingAthlete({
                                ...editingAthlete,
                                participation_type: nextPart,
                                athlete2_name: nextPart === 'pair' ? editingAthlete.athlete2_name || '' : null,
                                gender:
                                  nextPart === 'individu' && editingAthlete.gender === 'Campuran'
                                    ? 'Putra'
                                    : editingAthlete.gender,
                              });
                            }}
                            className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                          >
                            <option value="individu">Individu (1 Orang)</option>
                            <option value="pair">Pair (Berpasangan 2 Orang)</option>
                          </select>
                        )}
                      </div>

                      {editingAthleteBranch === 'poomsae' && (
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">Tipe Poomsae</label>
                          <select
                            value={editingPoomsaeStyle}
                            onChange={(e) => setEditingPoomsaeStyle(e.target.value as PoomsaeStyle)}
                            className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                          >
                            <option value="Recognized">Recognized Poomsae</option>
                            <option value="Freestyle">Freestyle Poomsae</option>
                          </select>
                        </div>
                      )}

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Kelompok Usia</label>
                        <select
                          value={editingAthlete.age_group || 'Senior'}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, age_group: e.target.value })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          {(() => {
                            const baseAgeOptions =
                              editingAthleteBranch === 'speed_kick'
                                ? ['Pra-Cadet A', 'Pra-Cadet B', 'Cadet', 'Junior', 'Senior', 'Master']
                                : ['Pra-Cadet', 'Cadet', 'Junior', 'Senior', 'Master'];
                            const currentAge = (editingAthlete.age_group || '').trim();
                            const options =
                              currentAge && !baseAgeOptions.includes(currentAge)
                                ? [currentAge, ...baseAgeOptions]
                                : baseAgeOptions;
                            return options.map((opt) => (
                              <option key={opt} value={opt}>
                                {opt}
                              </option>
                            ));
                          })()}
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Kategori Gender</label>
                        <select
                          value={editingAthlete.gender || 'Putra'}
                          onChange={(e) =>
                            setEditingAthlete({
                              ...editingAthlete,
                              gender: e.target.value as 'Putra' | 'Putri' | 'Campuran',
                            })
                          }
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          <option value="Putra">Putra</option>
                          <option value="Putri">Putri</option>
                          {editingAthleteBranch === 'poomsae' && editingAthlete.participation_type === 'pair' && (
                            <option value="Campuran">Campuran (Pair)</option>
                          )}
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Tingkatan Sabuk</label>
                        <Input
                          value={editingAthlete.dan_level || ''}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, dan_level: e.target.value })}
                          placeholder="Contoh: Dan I / Geup 4"
                          className="text-xs h-9"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Kontingen / Dojang</label>
                        <Input
                          value={editingAthlete.contingent || ''}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, contingent: e.target.value })}
                          placeholder="Pengprov DKI / Dojang Garuda"
                          className="text-xs h-9"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Provinsi</label>
                        <Input
                          value={editingAthlete.province || ''}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, province: e.target.value })}
                          placeholder="DKI Jakarta"
                          className="text-xs h-9"
                        />
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">ID Bagan / Kategori (File Sumber)</label>
                        <Input
                          value={editingAthlete.idbagan || ''}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, idbagan: e.target.value })}
                          placeholder="ID Bagan"
                          className="text-xs h-9 font-mono"
                        />
                      </div>

                      {editingAthleteBranch === 'poomsae' && editingAthlete.level === 'pemula' && (
                        <div className="sm:col-span-2">
                          <label className="block font-bold text-[#C8102E] mb-1">
                            Nama Taegeuk / Gerakan (Pemula — 1 Gerakan)
                          </label>
                          {editingPoomsaeStyle === 'Recognized' ? (
                            <select
                              value={editingAthlete.poomsae_1 || ''}
                              onChange={(e) => setEditingAthlete({ ...editingAthlete, poomsae_1: e.target.value })}
                              className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                            >
                              <option value="">-- Pilih Standar WT Recognized --</option>
                              {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                                <option key={opt} value={opt}>{opt}</option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              list="poomsae-taegeuk-suggestions"
                              value={editingAthlete.poomsae_1 || ''}
                              onChange={(e) => setEditingAthlete({ ...editingAthlete, poomsae_1: e.target.value })}
                              placeholder="Contoh: Freestyle Poomsae Routine"
                              className="text-xs h-9"
                            />
                          )}
                        </div>
                      )}

                      {editingAthleteBranch === 'poomsae' && editingAthlete.level !== 'pemula' && (
                        <>
                          <div>
                            <label className="block font-bold text-[#C8102E] mb-1">
                              Nama Taegeuk / Gerakan 1 (Prestasi)
                            </label>
                            {editingPoomsaeStyle === 'Recognized' ? (
                              <select
                                value={editingAthlete.poomsae_1 || ''}
                                onChange={(e) => setEditingAthlete({ ...editingAthlete, poomsae_1: e.target.value })}
                                className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                              >
                                <option value="">-- Pilih Poomsae 1 --</option>
                                {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                list="poomsae-taegeuk-suggestions"
                                value={editingAthlete.poomsae_1 || ''}
                                onChange={(e) => setEditingAthlete({ ...editingAthlete, poomsae_1: e.target.value })}
                                placeholder="Contoh: Freestyle 1"
                                className="text-xs h-9"
                              />
                            )}
                          </div>
                          <div>
                            <label className="block font-bold text-[#C8102E] mb-1">
                              Nama Taegeuk / Gerakan 2 (Prestasi)
                            </label>
                            {editingPoomsaeStyle === 'Recognized' ? (
                              <select
                                value={editingAthlete.poomsae_2 || ''}
                                onChange={(e) => setEditingAthlete({ ...editingAthlete, poomsae_2: e.target.value })}
                                className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold border-red-200 bg-red-50/20"
                              >
                                <option value="">-- Pilih Poomsae 2 --</option>
                                {POOMSAE_TAEGEUK_SUGGESTIONS.filter(item => item !== 'Freestyle Poomsae').map((opt) => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                              </select>
                            ) : (
                              <Input
                                list="poomsae-taegeuk-suggestions"
                                value={editingAthlete.poomsae_2 || ''}
                                onChange={(e) => setEditingAthlete({ ...editingAthlete, poomsae_2: e.target.value })}
                                placeholder="Contoh: Freestyle 2"
                                className="text-xs h-9 border-red-200 bg-red-50/20"
                              />
                            )}
                          </div>
                        </>
                      )}

                      <div className="sm:col-span-2">
                        <label className="block font-bold text-gray-700 mb-1">
                          {editingAthleteBranch === 'poomsae' && editingAthlete.level === 'prestasi'
                            ? 'Tautan Video YouTube 1 (Poomsae Form 1)'
                            : `Tautan Video YouTube (${editingAthleteBranch === 'speed_kick' ? 'Speed Kicking' : 'Poomsae'})`}
                        </label>
                        <Input
                          value={editingAthlete.youtube_url || ''}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, youtube_url: e.target.value })}
                          placeholder="https://www.youtube.com/watch?v=..."
                          className="text-xs h-9 font-mono"
                        />
                      </div>

                      {editingAthleteBranch === 'poomsae' && editingAthlete.level === 'prestasi' && (
                        <>
                          <div className="sm:col-span-2">
                            <label className="block font-bold text-gray-700 mb-1">
                              Tautan Video YouTube 2 (Poomsae Form 2 — Opsional jika 1 Video)
                            </label>
                            <Input
                              value={editingAthlete.youtube_url_2 || ''}
                              onChange={(e) => setEditingAthlete({ ...editingAthlete, youtube_url_2: e.target.value })}
                              placeholder="https://www.youtube.com/watch?v=... (Kosongkan jika 1 video)"
                              className="text-xs h-9 font-mono"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block font-bold text-gray-700 mb-1">
                              Mulai Gerakan 2 di 1 Video (Menit : Detik — Opsional)
                            </label>
                            <div className="flex items-center gap-2">
                              <Input
                                type="number"
                                min={0}
                                max={120}
                                placeholder="Menit"
                                value={editingForm2Min}
                                onChange={(e) => setEditingForm2Min(e.target.value)}
                                className="text-xs h-9 w-24 font-mono"
                              />
                              <span className="font-black text-gray-500">:</span>
                              <Input
                                type="number"
                                min={0}
                                max={59}
                                placeholder="Detik"
                                value={editingForm2Sec}
                                onChange={(e) => setEditingForm2Sec(e.target.value)}
                                className="text-xs h-9 w-24 font-mono"
                              />
                              <span className="text-[11px] text-gray-500">
                                Kosongkan jika video berlanjut otomatis tanpa loncat waktu.
                              </span>
                            </div>
                          </div>
                        </>
                      )}

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Status Verifikasi</label>
                        <select
                          value={editingAthlete.verification_status}
                          onChange={(e) =>
                            setEditingAthlete({
                              ...editingAthlete,
                              verification_status: e.target.value as Athlete['verification_status'],
                            })
                          }
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          <option value="menunggu">Menunggu</option>
                          <option value="terverifikasi">Terverifikasi</option>
                          <option value="ditolak">Ditolak</option>
                        </select>
                      </div>

                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Catatan Verifikasi</label>
                        <Input
                          value={editingAthlete.verification_notes || ''}
                          onChange={(e) => setEditingAthlete({ ...editingAthlete, verification_notes: e.target.value })}
                          placeholder="Catatan opsional"
                          className="text-xs h-9"
                        />
                      </div>
                    </div>

                    <DialogFooter className="gap-2 pt-2">
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        disabled={isSavingAthlete}
                        onClick={() => setEditingAthlete(null)}
                      >
                        Batal
                      </Button>
                      <Button
                        type="submit"
                        size="sm"
                        disabled={isSavingAthlete}
                        className="bg-blue-600 hover:bg-blue-700 text-white gap-1.5"
                      >
                        <Save className="w-3.5 h-3.5" />
                        <span>{isSavingAthlete ? 'Menyimpan...' : 'Simpan Perubahan'}</span>
                      </Button>
                    </DialogFooter>
                  </form>
                )}
              </DialogContent>
            </Dialog>

            {/* Dialog Konfirmasi Kosongkan Seluruh Data Atlet */}
            <Dialog open={clearAthletesOpen} onOpenChange={(open) => { if (!open && !isClearingAthletes) setClearAthletesOpen(false); }}>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-rose-700">
                    <AlertTriangle className="w-5 h-5" />
                    <span>Kosongkan Seluruh Data Atlet?</span>
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    Tindakan ini akan menghapus seluruh {athletes.length} data atlet yang terdaftar saat ini (baik Poomsae maupun Speed Kicking) secara permanen dan tidak dapat dibatalkan.
                  </DialogDescription>
                </DialogHeader>
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  Pastikan Anda sudah mencadangkan data atau siap mengimpor daftar peserta baru sebelum melanjutkan.
                </div>
                <DialogFooter className="gap-2">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={isClearingAthletes}
                    onClick={() => setClearAthletesOpen(false)}
                  >
                    Batal
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    disabled={isClearingAthletes}
                    onClick={() => void handleConfirmClearAllAthletes()}
                    className="bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    {isClearingAthletes ? 'Mengosongkan...' : 'Ya, Kosongkan Semua'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 4: MASTER WASIT & USER */}
        {/* ============================================================ */}
        {activeTab === 'wasit' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Add Judge Form */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Tambah Master Juri Baru</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateJudge} className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Nama Lengkap Juri</label>
                      <Input 
                        placeholder="Contoh: Sabeum Eko Prasetyo" 
                        value={newJudge.name} 
                        onChange={e => setNewJudge({ ...newJudge, name: e.target.value })} 
                        required 
                        className="text-xs h-9"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Kode Juri</label>
                        <Input 
                          placeholder="J-2025-007" 
                          value={newJudge.judge_code} 
                          onChange={e => setNewJudge({ ...newJudge, judge_code: e.target.value })} 
                          required 
                          className="text-xs h-9 font-mono"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">PIN 6 Digit</label>
                        <Input 
                          type="password"
                          maxLength={6}
                          placeholder="123456" 
                          value={newJudge.pin} 
                          onChange={e => setNewJudge({ ...newJudge, pin: e.target.value })} 
                          required 
                          className="text-xs h-9 font-mono"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Penugasan Arena</label>
                        <select
                          value={activeArenas.includes(newJudge.assigned_arena as ArenaCode) ? newJudge.assigned_arena : activeArenas[0]}
                          onChange={e => setNewJudge({ ...newJudge, assigned_arena: e.target.value })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          {activeArenas.map((ar) => (
                            <option key={ar} value={ar}>Lapangan {ar}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Posisi Meja</label>
                        <select
                          value={newJudge.position}
                          onChange={e => setNewJudge({ ...newJudge, position: e.target.value as Judge['position'] })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          <option value="J1">Juri 1 (J1)</option>
                          <option value="J2">Juri 2 (J2)</option>
                          <option value="J3">Juri 3 (J3)</option>
                          <option value="J4">Juri 4 (J4)</option>
                          <option value="J5">Juri 5 (J5)</option>
                          <option value="cadangan">Technical Delegate</option>
                        </select>
                      </div>
                    </div>
                    <Button type="submit" size="sm" className="w-full h-9 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23]">
                      <Plus className="w-4 h-4 mr-1" /> Simpan Juri
                    </Button>
                  </form>
                </CardContent>
              </Card>

              {/* Add Master User Form */}
              <Card>
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm">Tambah Master Petugas / User</CardTitle>
                </CardHeader>
                <CardContent>
                  <form onSubmit={handleCreateUser} className="space-y-3 text-xs">
                    <div>
                      <label className="block font-bold text-gray-700 mb-1">Nama Petugas</label>
                      <Input 
                        placeholder="Contoh: Operator Arena B" 
                        value={newUser.name} 
                        onChange={e => setNewUser({ ...newUser, name: e.target.value })} 
                        required 
                        className="text-xs h-9"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Username</label>
                        <Input 
                          placeholder="operator_b" 
                          value={newUser.username} 
                          onChange={e => setNewUser({ ...newUser, username: e.target.value })} 
                          required 
                          className="text-xs h-9"
                        />
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">PIN / Password</label>
                        <Input 
                          type="password"
                          placeholder="op1234" 
                          value={newUser.pin} 
                          onChange={e => setNewUser({ ...newUser, pin: e.target.value })} 
                          required 
                          className="text-xs h-9"
                        />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Hak Akses (Role)</label>
                        <select
                          value={newUser.role}
                          onChange={e => setNewUser({ ...newUser, role: e.target.value as User['role'] })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          <option value="operator">Operator Lapangan</option>
                          <option value="admin">Admin Kejuaraan</option>
                          <option value="media">Display Media / Proyektor</option>
                        </select>
                      </div>
                      <div>
                        <label className="block font-bold text-gray-700 mb-1">Arena Penugasan</label>
                        <select
                          value={activeArenas.includes(newUser.assigned_arena as ArenaCode) ? newUser.assigned_arena : activeArenas[0]}
                          onChange={e => setNewUser({ ...newUser, assigned_arena: e.target.value })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          {activeArenas.map((ar) => (
                            <option key={ar} value={ar}>Lapangan {ar}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                    <Button type="submit" size="sm" className="w-full h-9 text-xs font-bold bg-gray-900 hover:bg-black">
                      <Plus className="w-4 h-4 mr-1" /> Simpan User
                    </Button>
                  </form>
                </CardContent>
              </Card>
            </div>

            {/* Judges List Table */}
            <Card>
              <CardHeader className="pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Daftar Wasit &amp; Juri Terdaftar</CardTitle>
                  <CardDescription className="text-[11px] mt-0.5">
                    Juri login menggunakan Kode Juri &amp; PIN tanpa perlu akun Google.
                  </CardDescription>
                </div>
                {isAdminUser && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={syncingJudgeCreds}
                    onClick={async () => {
                      setSyncingJudgeCreds(true);
                      try {
                        const count = await dbService.syncAllJudgeCredentialsToFirestore(true);
                        setAlertMessage(
                          `${count} Kode Juri & PIN berhasil disinkronkan ke cloud. Juri dapat langsung login menggunakan Kode & PIN.`
                        );
                      } catch (err) {
                        setAlertMessage(`Gagal menyinkronkan PIN juri: ${(err as Error).message}`);
                      } finally {
                        setSyncingJudgeCreds(false);
                      }
                    }}
                    className="h-8 text-[11px] font-bold border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1" /> Sync Kode &amp; PIN Juri ke Cloud
                  </Button>
                )}
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3">Kode</th>
                      <th className="py-2.5 px-3">Nama Wasit</th>
                      <th className="py-2.5 px-3">Sertifikasi &amp; Lembaga</th>
                      <th className="py-2.5 px-3">Arena</th>
                      <th className="py-2.5 px-3">Posisi</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">Aksi</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredJudges.map(j => (
                      <tr key={j.id} className="hover:bg-gray-50">
                        <td className="py-2.5 px-3 font-mono font-bold text-gray-900">{j.judge_code}</td>
                        <td className="py-2.5 px-3 font-bold text-gray-900">{j.name}</td>
                        <td className="py-2.5 px-3 text-gray-600">{j.rank || '-'} • {j.organization || '-'}</td>
                        <td className="py-2.5 px-3">Lapangan {j.assigned_arena}</td>
                        <td className="py-2.5 px-3">
                          <Badge variant={j.is_backup ? 'warning' : 'default'} className="text-[10px]">
                            {j.position === 'cadangan' ? 'Technical Delegate' : j.position}
                          </Badge>
                        </td>
                        <td className="py-2.5 px-3 text-center">
                          {j.status === 'inactive' ? (
                            <span className="inline-flex items-center gap-1 text-[10px] text-gray-500 font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-gray-400" /> NONAKTIF
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[10px] text-emerald-600 font-bold">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" /> AKTIF
                            </span>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingJudge({ ...j })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-gray-200 bg-white text-gray-700 hover:bg-gray-100 hover:text-gray-900 text-[11px] font-bold transition-colors cursor-pointer"
                              title="Edit data wasit"
                            >
                              <Edit className="w-3.5 h-3.5" />
                              <span>Edit</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setJudgeToDelete(j)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700 text-[11px] font-bold transition-colors cursor-pointer"
                              title="Hapus data wasit"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Hapus</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {filteredJudges.length === 0 && (
                      <tr>
                        <td colSpan={7} className="py-6 text-center text-gray-400 italic">
                          Belum ada data wasit / juri terdaftar.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Master Admin & Operator Users Table (Multi-Device Firebase Auto-Connect) */}
            <Card className="border-t-4 border-t-[#C8102E]">
              <CardHeader className="pb-2 flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="text-sm">Daftar Akun Admin &amp; Operator (Auto-Connect Firebase)</CardTitle>
                  <CardDescription className="text-[11px] mt-0.5">
                    Semua perangkat yang login dengan Username/Email &amp; PIN akun aktif di bawah ini otomatis terhubung ke Firebase tanpa login Google.
                  </CardDescription>
                </div>
                {isAdminUser && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={syncingStaffCreds}
                    onClick={async () => {
                      setSyncingStaffCreds(true);
                      try {
                        const count = await dbService.syncAllStaffCredentialsToFirestore(true);
                        setAlertMessage(
                          `${count} akun Admin & Operator berhasil disinkronkan ke Firebase. Semua perangkat sekarang bisa login dengan Username & PIN dan otomatis terhubung ke cloud.`
                        );
                      } catch (err) {
                        setAlertMessage(`Gagal menyinkronkan akun Admin & Operator: ${(err as Error).message}`);
                      } finally {
                        setSyncingStaffCreds(false);
                      }
                    }}
                    className="h-8 text-[11px] font-bold border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1" /> Sync Login Admin &amp; Operator ke Cloud
                  </Button>
                )}
              </CardHeader>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 font-bold uppercase text-[10px]">
                      <th className="py-2.5 px-3">Nama Petugas</th>
                      <th className="py-2.5 px-3">Username / Email</th>
                      <th className="py-2.5 px-3">Role</th>
                      <th className="py-2.5 px-3">Arena</th>
                      <th className="py-2.5 px-3 text-center">Status</th>
                      <th className="py-2.5 px-3 text-right">Aksi PIN &amp; Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {users.map((u) => {
                      const isEditingPin = editingUserPinId === u.id;
                      const isActive = u.status !== 'inactive';
                      return (
                        <tr key={u.id} className="hover:bg-gray-50">
                          <td className="py-2.5 px-3 font-bold text-gray-900">{u.name}</td>
                          <td className="py-2.5 px-3">
                            <div className="font-mono font-bold text-gray-900">{u.username || '-'}</div>
                            {u.email && <div className="text-[10px] text-gray-500 font-mono">{u.email}</div>}
                          </td>
                          <td className="py-2.5 px-3">
                            <Badge
                              variant={u.role === 'admin' ? 'destructive' : u.role === 'operator' ? 'default' : 'secondary'}
                              className="text-[10px] uppercase"
                            >
                              {u.role}
                            </Badge>
                          </td>
                          <td className="py-2.5 px-3 text-gray-600">
                            {u.assigned_arena ? `Lapangan ${u.assigned_arena}` : 'Semua Arena'}
                          </td>
                          <td className="py-2.5 px-3 text-center">
                            <span
                              className={`inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                isActive
                                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                  : 'bg-gray-100 text-gray-500 border border-gray-200'
                              }`}
                            >
                              {isActive ? 'AKTIF' : 'NONAKTIF'}
                            </span>
                          </td>
                          <td className="py-2.5 px-3 text-right">
                            {isEditingPin ? (
                              <div className="inline-flex items-center gap-1.5">
                                <Input
                                  type="password"
                                  value={editingUserPinValue}
                                  onChange={(e) => setEditingUserPinValue(e.target.value)}
                                  placeholder="PIN baru (min 4)"
                                  className="h-7 w-32 text-xs font-mono"
                                />
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => {
                                    const nextPin = editingUserPinValue.trim();
                                    if (nextPin.length < 4) {
                                      setAlertMessage('PIN / kata sandi minimal 4 karakter.');
                                      return;
                                    }
                                    dbService.updateUser({ ...u, pin: nextPin });
                                    setEditingUserPinId(null);
                                    setEditingUserPinValue('');
                                    setAlertMessage(
                                      `PIN akun "${u.username || u.name}" berhasil diperbarui. Sesi lama yang memakai PIN sebelumnya otomatis dicabut.`
                                    );
                                  }}
                                  className="h-7 px-2.5 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  Simpan
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingUserPinId(null);
                                    setEditingUserPinValue('');
                                  }}
                                  className="h-7 px-2 text-[10px]"
                                >
                                  Batal
                                </Button>
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    setEditingUserPinId(u.id);
                                    setEditingUserPinValue('');
                                  }}
                                  className="h-7 px-2.5 text-[10px] font-bold"
                                >
                                  Ubah PIN
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    const nextStatus = isActive ? 'inactive' : 'active';
                                    dbService.updateUser({ ...u, status: nextStatus });
                                    setAlertMessage(
                                      `Status akun "${u.username || u.name}" diubah menjadi ${nextStatus === 'active' ? 'AKTIF' : 'NONAKTIF'}.`
                                    );
                                  }}
                                  className={`h-7 px-2.5 text-[10px] font-bold ${
                                    isActive
                                      ? 'border-rose-200 text-rose-700 hover:bg-rose-50'
                                      : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                                  }`}
                                >
                                  {isActive ? 'Nonaktifkan' : 'Aktifkan'}
                                </Button>
                              </div>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </Card>

            {/* Google Staff Accounts & Firebase Role Management */}
            {isAdminUser && (
              <Card className="border-t-4 border-t-emerald-600">
                <CardHeader className="pb-3 flex flex-row items-center justify-between gap-4">
                  <div>
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Shield className="w-4 h-4 text-emerald-600" />
                      Daftar Akun Google Terdaftar (Akses Firebase)
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Digunakan untuk akses Admin &amp; Operator via Google. Khusus Juri kini cukup login menggunakan Kode Juri &amp; PIN tanpa akun Google.
                    </CardDescription>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    loading={loadingStaff}
                    onClick={() => void loadFirebaseStaff()}
                    className="text-xs font-bold shrink-0"
                  >
                    <RefreshCw className="w-3.5 h-3.5 mr-1" /> Muat Ulang
                  </Button>
                </CardHeader>
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 font-bold uppercase text-[10px]">
                        <th className="py-2.5 px-3">Nama Akun</th>
                        <th className="py-2.5 px-3">Email Google</th>
                        <th className="py-2.5 px-3">Peran Firebase</th>
                        <th className="py-2.5 px-3">Arena</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {staffProfiles.length === 0 ? (
                        <tr>
                          <td colSpan={4} className="py-5 px-3 text-center text-gray-500">
                            {loadingStaff
                              ? 'Memuat daftar akun Google dari Firestore...'
                              : 'Belum ada akun Google lain yang login ke aplikasi ini.'}
                          </td>
                        </tr>
                      ) : (
                        staffProfiles.map((sp) => (
                          <tr key={sp.uid} className="hover:bg-gray-50">
                            <td className="py-2.5 px-3 font-bold text-gray-900">{sp.displayName}</td>
                            <td className="py-2.5 px-3 font-mono text-gray-700">{sp.email}</td>
                            <td className="py-2.5 px-3">
                              <select
                                value={sp.role}
                                disabled={savingStaffUid === sp.uid}
                                onChange={(e) =>
                                  void handleUpdateStaffRole(
                                    sp,
                                    e.target.value as FirebaseStaffProfile['role'],
                                    sp.assigned_arena
                                  )
                                }
                                className="h-8 rounded-lg border border-gray-200 px-2 bg-white text-xs font-bold"
                              >
                                <option value="viewer">Viewer (Baca & Tulis Operasional)</option>
                                <option value="media">Media / Layar</option>
                                <option value="juri">Juri</option>
                                <option value="operator">Operator</option>
                                <option value="admin">Admin Penuh</option>
                              </select>
                            </td>
                            <td className="py-2.5 px-3">
                              <select
                                value={sp.assigned_arena || ''}
                                disabled={savingStaffUid === sp.uid}
                                onChange={(e) =>
                                  void handleUpdateStaffRole(
                                    sp,
                                    sp.role,
                                    e.target.value || null
                                  )
                                }
                                className="h-8 rounded-lg border border-gray-200 px-2 bg-white text-xs font-bold"
                              >
                                <option value="">Semua Arena</option>
                                {activeArenas.map((ar) => (
                                  <option key={ar} value={ar}>Lapangan {ar}</option>
                                ))}
                              </select>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 5: BAGAN, CUT-OFF & JADWAL */}
        {/* ============================================================ */}
        {activeTab === 'bracket' && (
          <div className="space-y-6">
            {/* Bagan Prestasi Dikelompokkan: Gender • Kelompok Umur + Proses Drawing Urutan Tampil */}
            <Card className="border-t-4 border-t-[#C8102E]">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-[#C8102E]" />
                      Bagan Prestasi Poomsae
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Atlet Poomsae Prestasi dikelompokkan berdasarkan <strong>Jenis Kelamin (Gender)</strong> dan <strong>Kelompok Umur</strong>. Jalankan <strong>Proses Drawing</strong> untuk mengacak &amp; mengunci <strong>Urutan Tampil (#1, #2, #3...)</strong> resmi per kelas sebelum menjadwalkan ke lapangan.
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="bg-red-50 border-red-200 text-[#C8102E] text-xs font-black px-2.5 py-1">
                      {filteredPrestasiClasses.length} Kelas • {totalFilteredPrestasiAthletes} Atlet • {drawnPrestasiClassCount} Sudah Drawing
                    </Badge>
                    {filteredPrestasiClasses.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isDrawingAll || drawingClassKey !== null || isResettingDrawing}
                        onClick={() => void handleDrawAllPrestasiClasses(filteredPrestasiClasses)}
                        className="h-8 px-3 text-xs font-black bg-slate-900 hover:bg-slate-800 text-white"
                      >
                        <Shuffle className={`w-3.5 h-3.5 mr-1.5 ${isDrawingAll ? 'animate-spin' : ''}`} />
                        {isDrawingAll ? 'Mengacak Urutan...' : 'Proses Drawing Semua'}
                      </Button>
                    )}
                    {drawnPrestasiClassCount > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isDrawingAll || drawingClassKey !== null || isResettingDrawing}
                        onClick={() =>
                          setResetDrawingTarget({
                            mode: 'all',
                            classes: filteredPrestasiClasses.filter((c) => c.isDrawn),
                          })
                        }
                        className="h-8 px-3 text-xs font-black bg-white border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Reset Drawing Semua ({drawnPrestasiClassCount})
                      </Button>
                    )}
                    {filteredPrestasiClasses.length > 0 && (
                      <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl">
                        <span className="text-[11px] font-bold text-gray-600 px-1.5">Jadwalkan Semua:</span>
                        {activeArenas.map((ar) => (
                          <Button
                            key={ar}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleScheduleAllPrestasiClasses(filteredPrestasiClasses, ar)}
                            className="h-7 px-2.5 text-[11px] font-black bg-white hover:bg-red-50 hover:text-[#C8102E] border-gray-200"
                          >
                            Lap {ar}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-4">
                {/* Filter Bar: Jenis Kelamin (Gender), Kelompok Umur, Status Drawing */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-gray-50 p-3 rounded-2xl border border-gray-200 text-xs">
                  <div>
                    <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                      1. Jenis Kelamin (Gender)
                    </label>
                    <select
                      value={prestasiGenderFilter}
                      onChange={(e) =>
                        setPrestasiGenderFilter(e.target.value as 'ALL' | 'Putra' | 'Putri' | 'Campuran')
                      }
                      className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                    >
                      <option value="ALL">Semua Gender</option>
                      <option value="Putra">Putra</option>
                      <option value="Putri">Putri</option>
                      <option value="Campuran">Campuran</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                      2. Kelompok Umur
                    </label>
                    <select
                      value={prestasiAgeFilter}
                      onChange={(e) => setPrestasiAgeFilter(e.target.value)}
                      className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                    >
                      <option value="ALL">Semua Kelompok Umur ({availablePrestasiAges.length})</option>
                      {availablePrestasiAges.map((age) => (
                        <option key={age} value={age}>
                          {age}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                      3. Status Drawing
                    </label>
                    <select
                      value={prestasiDrawFilter}
                      onChange={(e) =>
                        setPrestasiDrawFilter(e.target.value as 'ALL' | 'DRAWN' | 'UNDRAWN')
                      }
                      className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                    >
                      <option value="ALL">Semua Status Drawing</option>
                      <option value="DRAWN">Sudah Drawing</option>
                      <option value="UNDRAWN">Belum Drawing</option>
                    </select>
                  </div>

                  <div className="flex items-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        setPrestasiAgeFilter('ALL');
                        setPrestasiGenderFilter('ALL');
                        setPrestasiDrawFilter('ALL');
                      }}
                      className="w-full h-9 text-xs font-bold bg-white"
                    >
                      <Filter className="w-3.5 h-3.5 mr-1.5" /> Reset Filter Bagan
                    </Button>
                  </div>
                </div>

                {/* Grouped Prestasi Bracket Cards by Gender -> Kelompok Umur */}
                {filteredPrestasiClasses.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50/70 space-y-2">
                    <p className="text-sm font-bold text-gray-700">
                      Belum ada atlet Poomsae Prestasi yang sesuai dengan filter bagan ini.
                    </p>
                    <p className="text-xs text-gray-500">
                      Tambahkan atau impor peserta Poomsae berlevel Prestasi melalui menu Pendaftaran Atlet atau Verifikasi Atlet.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-6">
                    {prestasiClassesByGender.map((section) => {
                      const sectionTheme =
                        section.gender === 'Putra'
                          ? {
                              wrapper: 'border-blue-300 bg-blue-50/30',
                              header: 'bg-blue-100/70 border-blue-200',
                              badge: 'bg-blue-700 text-white',
                              cardTop: 'border-t-blue-600',
                              metaText: 'text-blue-900',
                            }
                          : section.gender === 'Putri'
                            ? {
                                wrapper: 'border-pink-300 bg-pink-50/30',
                                header: 'bg-pink-100/70 border-pink-200',
                                badge: 'bg-pink-700 text-white',
                                cardTop: 'border-t-pink-600',
                                metaText: 'text-pink-900',
                              }
                            : {
                                wrapper: 'border-purple-300 bg-purple-50/30',
                                header: 'bg-purple-100/70 border-purple-200',
                                badge: 'bg-purple-700 text-white',
                                cardTop: 'border-t-purple-600',
                                metaText: 'text-purple-900',
                              };
                      const sectionTotalAthletes = section.classes.reduce(
                        (sum, c) => sum + c.athletes.length,
                        0
                      );

                      return (
                      <div
                        key={section.gender}
                        className={`rounded-2xl border-2 ${sectionTheme.wrapper} overflow-hidden shadow-xs`}
                      >
                        <div className={`flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-b-2 ${sectionTheme.header}`}>
                          <div className="flex items-center gap-2.5">
                            <Badge className={`text-xs font-black uppercase px-3 py-1 ${sectionTheme.badge}`}>
                              Cluster {section.gender}
                            </Badge>
                            <span className={`text-xs font-extrabold ${sectionTheme.metaText}`}>
                              {section.classes.length} Kelompok Umur • {sectionTotalAthletes} Atlet
                            </span>
                          </div>
                          <span className="text-[11px] font-bold text-gray-600 bg-white/80 border border-gray-200 px-2.5 py-0.5 rounded-lg">
                            {section.classes.filter((c) => c.isDrawn).length}/{section.classes.length} Sudah Drawing
                          </span>
                        </div>

                        <div className="p-4 grid grid-cols-1 lg:grid-cols-2 gap-4">
                          {section.classes.map((cls) => {
                            const chosenArena = selectedPrestasiArena[cls.key] || 'A';
                            const classLabel = cls.className.slice(0, 120);
                            const classAthleteIds = new Set(cls.athletes.map((a) => a.id));
                            const isShufflingThis = isDrawingAll || drawingClassKey === cls.key;
                            const scheduledCount = matches.filter(
                              (m) =>
                                m.level === 'prestasi' &&
                                m.round === cls.initialRound &&
                                m.group_name === classLabel &&
                                classAthleteIds.has(m.athlete_id)
                            ).length;
                            const completedPrelimCount = matches.filter(
                              (m) =>
                                classAthleteIds.has(m.athlete_id) &&
                                m.level === 'prestasi' &&
                                m.round === 'penyisihan' &&
                                m.status === 'selesai' &&
                                (m.final_score ?? 0) > 0
                            ).length;
                            const classProgress = evaluatePrestasiClassProgress(cls, matches, settings);
                            const drawnTimeLabel = cls.drawnAt
                              ? new Date(cls.drawnAt).toLocaleTimeString('id-ID', {
                                  hour: '2-digit',
                                  minute: '2-digit',
                                  second: '2-digit',
                                })
                              : null;

                            return (
                              <div
                                key={cls.key}
                                className={`rounded-xl border-2 border-t-4 bg-white overflow-hidden flex flex-col transition-all ${
                                  classProgress.isClassCompleted
                                    ? 'border-emerald-500 border-t-emerald-600 ring-2 ring-emerald-200/90 shadow-md'
                                    : `border-slate-300 ${sectionTheme.cardTop} shadow-sm`
                                }`}
                              >
                                {/* Class Header */}
                                <div
                                  className={`p-3.5 border-b-2 space-y-2 ${
                                    classProgress.isClassCompleted
                                      ? 'bg-emerald-100/90 border-emerald-300'
                                      : 'bg-slate-100/90 border-slate-200'
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <Badge
                                        variant="outline"
                                        className={`text-[10px] font-black uppercase ${
                                          cls.gender === 'Putra'
                                            ? 'border-blue-300 bg-blue-50 text-blue-800'
                                            : cls.gender === 'Putri'
                                              ? 'border-pink-300 bg-pink-50 text-pink-800'
                                              : 'border-purple-300 bg-purple-50 text-purple-800'
                                        }`}
                                      >
                                        {cls.gender}
                                      </Badge>
                                      <Badge className="bg-slate-900 text-white text-[10px] font-black uppercase">
                                        {cls.ageGroup}
                                      </Badge>
                                      <Badge
                                        variant="outline"
                                        className={`text-[10px] font-black ${
                                          cls.isDrawn
                                            ? 'border-emerald-400 bg-emerald-50 text-emerald-800'
                                            : 'border-amber-400 bg-amber-50 text-amber-800'
                                        }`}
                                      >
                                        {cls.isDrawn
                                          ? `Sudah Drawing (#${cls.drawCount})`
                                          : 'Belum Drawing'}
                                      </Badge>
                                      {classProgress.isClassCompleted && (
                                        <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase shadow-xs">
                                          ✓ Selesai Dinilai ({classProgress.completedCount}/{classProgress.totalCount})
                                        </Badge>
                                      )}
                                    </div>

                                    <Badge
                                      variant="outline"
                                      className={`text-[10px] font-black ${
                                        cls.isDirectFinal
                                          ? 'border-emerald-400 bg-white text-emerald-800'
                                          : 'border-amber-400 bg-white text-amber-900'
                                      }`}
                                    >
                                      {cls.isDirectFinal
                                        ? `Final (${cls.athletes.length} Atlet)`
                                        : `Penyisihan → Top 8 (${cls.athletes.length} Atlet)`}
                                    </Badge>
                                  </div>

                                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-600">
                                    <span className="font-extrabold text-gray-900">
                                      {cls.className}
                                      {cls.isDrawn && drawnTimeLabel && (
                                        <span className="ml-2 text-[10px] font-semibold text-emerald-700">
                                          • Drawing ({drawnTimeLabel})
                                        </span>
                                      )}
                                    </span>
                                    <div className="flex items-center gap-1.5">
                                      {classProgress.completedCount > 0 && !classProgress.isClassCompleted && (
                                        <span className="font-black text-emerald-800 bg-emerald-50 border border-emerald-300 px-2 py-0.5 rounded-md">
                                          Dinilai: {classProgress.completedCount}/{classProgress.totalCount}
                                        </span>
                                      )}
                                      <span className="font-bold text-slate-700 bg-white border border-slate-300 px-2 py-0.5 rounded-md">
                                        Terjadwal: {scheduledCount}/{cls.athletes.length}
                                      </span>
                                    </div>
                                  </div>

                                  {cls.hasUndrawnAthletes && (
                                    <div className="text-[10px] font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-2.5 py-1.5">
                                      Ada peserta baru masuk setelah drawing terakhir. Klik &quot;Drawing Ulang&quot; agar ikut teracak.
                                    </div>
                                  )}
                                </div>

                                {/* Athlete Roster / Urutan Tampil */}
                                <div className="p-3 bg-white flex-1">
                                  <div
                                    className={`rounded-lg border overflow-hidden ${
                                      classProgress.isClassCompleted
                                        ? 'border-emerald-300'
                                        : 'border-slate-300'
                                    }`}
                                  >
                                    <div
                                      className={`flex items-center justify-between px-3 py-1.5 border-b text-[10px] font-black uppercase tracking-wide ${
                                        classProgress.isClassCompleted
                                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                          : 'bg-slate-200/80 border-slate-300 text-slate-700'
                                      }`}
                                    >
                                      <span>
                                        {cls.isDrawn
                                          ? 'Hasil Drawing'
                                          : 'Daftar Peserta (Urutan Abjad — Belum Di-Drawing)'}
                                      </span>
                                      <span>Status / Skor</span>
                                    </div>
                                    <div className="max-h-60 overflow-y-auto divide-y divide-slate-200">
                                      {cls.athletes.map((ath, idx) => {
                                        const athProgress = classProgress.byAthleteId[ath.id];
                                        return (
                                          <div
                                            key={ath.id}
                                            className={`flex items-center justify-between gap-2 px-3 py-2 text-xs transition-colors ${
                                              isShufflingThis
                                                ? 'bg-amber-50 animate-pulse'
                                                : athProgress?.isScored
                                                  ? 'bg-emerald-50/95 border-l-4 border-l-emerald-500'
                                                  : athProgress?.isInProgress
                                                    ? 'bg-amber-50/90 border-l-4 border-l-amber-400'
                                                    : idx % 2 === 0
                                                      ? 'bg-white'
                                                      : 'bg-gray-100/90'
                                            }`}
                                          >
                                            <div className="flex items-center gap-2.5 min-w-0">
                                              {athProgress?.isScored ? (
                                                <span className="px-2 h-6 rounded-md bg-emerald-600 text-white text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                                  {cls.isDrawn ? `✓ #${idx + 1}` : `✓ ${idx + 1}`}
                                                </span>
                                              ) : cls.isDrawn ? (
                                                <span className="px-2 h-6 rounded-md bg-[#C8102E] text-white text-[10px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                                  Tampil #{idx + 1}
                                                </span>
                                              ) : (
                                                <span className="w-6 h-6 rounded-md bg-white border border-slate-300 text-[10px] font-black text-slate-700 flex items-center justify-center shrink-0 tabular-nums">
                                                  {idx + 1}
                                                </span>
                                              )}
                                              <div className="min-w-0">
                                                <div className="font-bold text-gray-900 truncate">
                                                  {ath.name}
                                                  {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                                </div>
                                                <div className="text-[10px] text-gray-600 truncate">
                                                  {ath.contingent || '-'} • {ath.dan_level || '-'}
                                                </div>
                                              </div>
                                            </div>
                                            {athProgress?.isScored ? (
                                              <div className="flex items-center gap-1 shrink-0">
                                                {athProgress.score !== null && (
                                                  <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white text-emerald-900 border border-emerald-300 tabular-nums">
                                                    {formatScore(athProgress.score)}
                                                  </span>
                                                )}
                                                <Badge className="bg-emerald-600 text-white text-[9px] font-black uppercase">
                                                  ✓ Selesai Dinilai
                                                </Badge>
                                              </div>
                                            ) : athProgress?.isInProgress ? (
                                              <Badge variant="outline" className="text-[9px] shrink-0 uppercase font-black border-amber-400 bg-amber-100 text-amber-900">
                                                Sedang Dinilai
                                              </Badge>
                                            ) : null}
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>
                                </div>

                                {/* Class Drawing, Schedule & Cut-Off Footer */}
                                <div className="px-3.5 py-2.5 bg-slate-100 border-t-2 border-slate-200 flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant={cls.isDrawn ? 'outline' : 'default'}
                                      disabled={isShufflingThis}
                                      onClick={() => void handleDrawPrestasiClass(cls)}
                                      className={`h-8 text-xs font-bold ${
                                        cls.isDrawn
                                          ? 'bg-white border-slate-300 text-slate-800 hover:bg-slate-200/70'
                                          : 'bg-slate-900 hover:bg-slate-800 text-white'
                                      }`}
                                    >
                                      <Shuffle className={`w-3.5 h-3.5 mr-1 ${isShufflingThis ? 'animate-spin' : ''}`} />
                                      {isShufflingThis
                                        ? 'Mengacak...'
                                        : cls.isDrawn
                                          ? 'Drawing Ulang'
                                          : 'Proses Drawing'}
                                    </Button>

                                    {cls.isDrawn && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={isShufflingThis || isResettingDrawing}
                                        onClick={() =>
                                          setResetDrawingTarget({
                                            mode: 'single',
                                            cls,
                                            scheduledCount,
                                          })
                                        }
                                        title="Batalkan hasil drawing dan kembalikan ke urutan abjad"
                                        className="h-8 px-2.5 text-xs font-bold bg-white border-rose-300 text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                                      >
                                        <RotateCcw className="w-3.5 h-3.5 mr-1" /> Reset Drawing
                                      </Button>
                                    )}
                                  </div>

                                  <div className="flex flex-wrap items-center gap-1.5">
                                    <select
                                      value={chosenArena}
                                      onChange={(e) =>
                                        setSelectedPrestasiArena((prev) => ({
                                          ...prev,
                                          [cls.key]: e.target.value as ArenaCode,
                                        }))
                                      }
                                      className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-gray-800"
                                    >
                                      {activeArenas.map((ar) => (
                                        <option key={ar} value={ar}>Lapangan {ar}</option>
                                      ))}
                                    </select>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() =>
                                        handleSchedulePrestasiClass(
                                          cls,
                                          activeArenas.includes(chosenArena) ? chosenArena : activeArenas[0]
                                        )
                                      }
                                      className="h-8 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white"
                                    >
                                      <Calendar className="w-3.5 h-3.5 mr-1" /> Jadwalkan {cls.isDirectFinal ? 'Final' : 'Penyisihan'}
                                    </Button>

                                    {completedPrelimCount > 0 && (
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleRunCutoffForClass(cls)}
                                        className="h-8 text-xs font-bold border-amber-400 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                      >
                                        <Award className="w-3.5 h-3.5 mr-1" /> Cut-Off Top 8 ({completedPrelimCount})
                                      </Button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Dialog Konfirmasi Reset / Batalkan Drawing */}
            <Dialog
              open={Boolean(resetDrawingTarget)}
              onOpenChange={(open) => {
                if (!open && !isResettingDrawing) setResetDrawingTarget(null);
              }}
            >
              <DialogContent>
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-rose-700">
                    <RotateCcw className="w-5 h-5" />
                    <span>
                      {resetDrawingTarget?.mode === 'all'
                        ? 'Batalkan Semua Hasil Drawing?'
                        : 'Batalkan Hasil Drawing Kelas?'}
                    </span>
                  </DialogTitle>
                  <DialogDescription className="text-xs">
                    {resetDrawingTarget?.mode === 'all'
                      ? `Urutan Tampil resmi untuk ${resetDrawingTarget.classes.length} kelas yang sudah di-drawing akan dibatalkan dan dikembalikan ke urutan abjad (Belum Drawing).`
                      : `Urutan Tampil resmi kelas "${resetDrawingTarget?.cls.className}" akan dibatalkan dan daftar peserta akan dikembalikan ke urutan abjad (Belum Drawing).`}
                  </DialogDescription>
                </DialogHeader>
                {resetDrawingTarget?.mode === 'single' && resetDrawingTarget.scheduledCount > 0 && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900">
                    Catatan: Kelas ini sudah memiliki <strong>{resetDrawingTarget.scheduledCount} partai terjadwal</strong>. Reset drawing hanya membatalkan urutan tampil pada bagan dan tidak menghapus jadwal partai yang sudah dibuat.
                  </div>
                )}
                <DialogFooter className="gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isResettingDrawing}
                    onClick={() => setResetDrawingTarget(null)}
                    className="text-xs font-bold"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    disabled={isResettingDrawing}
                    onClick={() => void handleConfirmResetDrawing()}
                    className="text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 mr-1.5 ${isResettingDrawing ? 'animate-spin' : ''}`} />
                    {isResettingDrawing ? 'Mereset Drawing...' : 'Ya, Batalkan Drawing'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <Card className="border-t-4 border-t-amber-500">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <GitBranch className="w-5 h-5 text-amber-500" />
                  Otomatisasi Cut-Off Final (Prestasi)
                </CardTitle>
                <CardDescription className="text-xs">
                  Sesuai spesifikasi WT: Cut-Off diproses terpisah untuk setiap kelas Prestasi (Gender • Kelompok Umur) agar tidak tercampur, lalu Top 8 diurutkan dari nilai terkecil ke terbesar.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="p-4 bg-amber-50 rounded-2xl border border-amber-200 flex flex-wrap items-center justify-between gap-4">
                  <div>
                    <h4 className="font-black text-sm text-amber-950">Jalankan Otomatisasi Cut-Off Babak Final (Per Kelas Prestasi)</h4>
                    <p className="text-xs text-amber-800 mt-0.5">
                      Sistem akan mengambil Top 8 dari masing-masing kelas Prestasi di Lapangan {selectedArenaConsole}, lalu membentuk partai final yang diurutkan dari nilai terkecil ke terbesar.
                    </p>
                  </div>
                  <Button
                    onClick={handleRunCutoff}
                    className="text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
                  >
                    <Award className="w-4 h-4 mr-1.5" /> Proses 8 Besar Final Lapangan {selectedArenaConsole}
                  </Button>
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 5B: BAGAN PEMULA / FESTIVAL */}
        {/* ============================================================ */}
        {activeTab === 'pemula' && (
          <div className="space-y-6">
            <Card className="border-t-4 border-t-emerald-600">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Users className="w-5 h-5 text-emerald-600" />
                      Bagan Pemula / Festival
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Atlet Poomsae Pemula dikelompokkan berdasarkan <strong>Jenis Kelamin (Gender)</strong> dan <strong>Kelompok Umur</strong>, lalu dibagi ke dalam <strong>Pool ({pemulaPoolSize} atlet per pool)</strong> secara otomatis atau melalui <strong>Ploting Manual</strong> / import Excel (kolom <code>Pool</code> &amp; <code>Urutan</code>).
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="bg-emerald-50 border-emerald-200 text-emerald-800 text-xs font-black px-2.5 py-1">
                      {filteredPemulaClasses.length} Kelas • {totalFilteredPemulaPools} Pool • {totalFilteredPemulaAthletes} Atlet • {drawnPemulaClassCount} Sudah Drawing
                    </Badge>

                    {/* Ukuran Pool Selector */}
                    <div className="flex items-center gap-1 bg-slate-100 border border-slate-300 rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => setPemulaPoolSize(3)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-colors cursor-pointer ${
                          pemulaPoolSize === 3
                            ? 'bg-emerald-700 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        3 Atlet / Pool
                      </button>
                      <button
                        type="button"
                        onClick={() => setPemulaPoolSize(4)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-colors cursor-pointer ${
                          pemulaPoolSize === 4
                            ? 'bg-emerald-700 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        4 Atlet / Pool
                      </button>
                    </div>

                    {filteredPemulaClasses.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isDrawingAllPemula || drawingPemulaClassKey !== null || isResettingPemulaDrawing}
                        onClick={() => void handleDrawAllPemulaClasses(filteredPemulaClasses)}
                        className="h-8 px-3 text-xs font-black bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        <Shuffle className={`w-3.5 h-3.5 mr-1.5 ${isDrawingAllPemula ? 'animate-spin' : ''}`} />
                        {isDrawingAllPemula ? 'Mengundi Semua...' : 'Proses Drawing Semua'}
                      </Button>
                    )}

                    {drawnPemulaClassCount > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isDrawingAllPemula || drawingPemulaClassKey !== null || isResettingPemulaDrawing}
                        onClick={() =>
                          setResetPemulaDrawingTarget({
                            mode: 'all',
                            classes: filteredPemulaClasses.filter((c) => c.isDrawn),
                          })
                        }
                        className="h-8 px-3 text-xs font-bold border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Reset Drawing Semua ({drawnPemulaClassCount})
                      </Button>
                    )}

                    {filteredPemulaClasses.length > 0 && (
                      <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1">
                        <span className="text-[11px] font-bold text-gray-600">Jadwalkan Semua ke:</span>
                        {activeArenas.map((ar) => (
                          <Button
                            key={ar}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleScheduleAllPemulaClasses(filteredPemulaClasses, ar)}
                            className="h-7 px-2 text-[11px] font-bold bg-white border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                          >
                            Lap {ar}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Filter Bar: Gender, Kelompok Umur, Status Drawing */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
                  <div>
                    <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                      1. Jenis Kelamin (Gender)
                    </label>
                    <select
                      value={pemulaGenderFilter}
                      onChange={(e) => setPemulaGenderFilter(e.target.value as 'ALL' | 'Putra' | 'Putri' | 'Campuran')}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Semua Gender</option>
                      <option value="Putra">Putra</option>
                      <option value="Putri">Putri</option>
                      <option value="Campuran">Campuran</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                      2. Kelompok Umur
                    </label>
                    <select
                      value={effectivePemulaAgeFilter}
                      onChange={(e) => setPemulaAgeFilter(e.target.value)}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Semua Kelompok Umur ({availablePemulaAges.length})</option>
                      {availablePemulaAges.map((age) => (
                        <option key={age} value={age}>
                          {age}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                      3. Status Drawing
                    </label>
                    <select
                      value={pemulaDrawFilter}
                      onChange={(e) => setPemulaDrawFilter(e.target.value as 'ALL' | 'DRAWN' | 'UNDRAWN')}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Semua Status Drawing</option>
                      <option value="DRAWN">Sudah Drawing</option>
                      <option value="UNDRAWN">Belum Drawing</option>
                    </select>
                  </div>
                </div>

                {(pemulaGenderFilter !== 'ALL' || effectivePemulaAgeFilter !== 'ALL' || pemulaDrawFilter !== 'ALL') && (
                  <div className="flex items-center justify-between text-xs bg-emerald-50 border border-emerald-200 text-emerald-900 px-3 py-2 rounded-xl">
                    <span>
                      Menampilkan <strong>{filteredPemulaClasses.length}</strong> kelas ({totalFilteredPemulaPools} pool • {totalFilteredPemulaAthletes} atlet) sesuai filter aktif.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setPemulaGenderFilter('ALL');
                        setPemulaAgeFilter('ALL');
                        setPemulaDrawFilter('ALL');
                      }}
                      className="font-bold text-emerald-700 hover:underline cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  </div>
                )}

                {/* Grouped Pemula Bracket Cards by Gender -> Kelompok Umur -> Pool Boxes */}
                {pemulaClasses.length === 0 ? (
                  <div className="p-10 text-center rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 space-y-3">
                    <Users className="w-10 h-10 text-emerald-400 mx-auto" />
                    <div>
                      <div className="text-sm font-black text-gray-800">
                        Belum Ada Atlet Poomsae Pemula / Festival
                      </div>
                      <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                        Tambahkan atlet Poomsae dengan tingkatan <strong>Pemula / Festival</strong> pada menu Pendaftaran Atlet atau import Excel di Verifikasi Atlet agar otomatis dikelompokkan menjadi Pool di sini.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <Link href="/admin?tab=pendaftaran">
                        <Button type="button" size="sm" className="text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white">
                          <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Buka Pendaftaran Atlet
                        </Button>
                      </Link>
                      <Link href="/admin?tab=verifikasi">
                        <Button type="button" size="sm" variant="outline" className="text-xs font-bold bg-white">
                          <Shield className="w-3.5 h-3.5 mr-1.5" /> Buka Verifikasi Atlet
                        </Button>
                      </Link>
                    </div>
                  </div>
                ) : filteredPemulaClasses.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                    Tidak ada kelas Bagan Pemula yang sesuai dengan kombinasi filter Gender / Kelompok Umur / Status Drawing.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {pemulaClassesByGender.map((section) => {
                      const sectionTotalAthletes = section.classes.reduce((sum, c) => sum + c.athletes.length, 0);
                      const sectionTotalPools = section.classes.reduce((sum, c) => sum + c.pools.length, 0);
                      const sectionDrawnCount = section.classes.filter((c) => c.isDrawn).length;
                      const genderWrapper =
                        section.gender === 'Putra'
                          ? 'border-blue-300 bg-blue-50/40'
                          : section.gender === 'Putri'
                            ? 'border-pink-300 bg-pink-50/40'
                            : 'border-violet-300 bg-violet-50/40';
                      const genderHeaderBg =
                        section.gender === 'Putra'
                          ? 'bg-blue-100/90 border-blue-200 text-blue-950'
                          : section.gender === 'Putri'
                            ? 'bg-pink-100/90 border-pink-200 text-pink-950'
                            : 'bg-violet-100/90 border-violet-200 text-violet-950';
                      const genderAccent =
                        section.gender === 'Putra'
                          ? 'bg-blue-600 text-white'
                          : section.gender === 'Putri'
                            ? 'bg-pink-600 text-white'
                            : 'bg-violet-600 text-white';

                      return (
                        <section
                          key={section.gender}
                          className={`rounded-2xl border-2 ${genderWrapper} shadow-sm overflow-hidden`}
                        >
                          {/* Gender Cluster Header */}
                          <div className={`px-4 py-3 border-b-2 ${genderHeaderBg} flex flex-wrap items-center justify-between gap-2`}>
                            <div className="flex items-center gap-2.5">
                              <span className={`px-3 py-1 rounded-lg text-xs font-black tracking-wide uppercase shadow-xs ${genderAccent}`}>
                                Cluster {section.gender}
                              </span>
                              <span className="text-xs font-extrabold">
                                {section.classes.length} Kelompok Umur • {sectionTotalPools} Pool • {sectionTotalAthletes} Atlet Pemula
                              </span>
                            </div>
                            <span className="text-[11px] font-bold bg-white/90 border border-gray-300 text-gray-800 px-2.5 py-1 rounded-lg">
                              {sectionDrawnCount} / {section.classes.length} Kelas Sudah Drawing
                            </span>
                          </div>

                          {/* Kelompok Umur Class Cards inside Gender Cluster */}
                          <div className="p-4 space-y-5">
                            {section.classes.map((cls) => {
                              const arenaChoice = selectedPemulaArena[cls.key] || activeArenas[0] || 'A';
                              const classPemulaMatches = matches.filter(
                                (m) =>
                                  (m.level === 'pemula' || m.category_type === 'festival') &&
                                  m.category_type !== 'speed_kick' &&
                                  cls.athletes.some((a) => a.id === m.athlete_id)
                              );
                              const scheduledByAthlete = new Map(
                                classPemulaMatches.map((m) => [m.athlete_id, m])
                              );
                              const scheduledCount = scheduledByAthlete.size;
                              const isDrawingThis = drawingPemulaClassKey === cls.key;
                              const poolStandings = cls.pools.map((pool) =>
                                evaluatePemulaPoolStandings(pool, matches, settings)
                              );
                              const classScoredCount = poolStandings.reduce(
                                (sum, s) => sum + s.completedCount,
                                0
                              );
                              const isPemulaClassCompleted =
                                cls.pools.length > 0 && poolStandings.every((s) => s.isPoolCompleted);

                              return (
                                <div
                                  key={cls.key}
                                  className={`rounded-xl border-2 bg-white overflow-hidden flex flex-col border-t-4 transition-all ${
                                    isPemulaClassCompleted
                                      ? 'border-emerald-500 border-t-emerald-600 ring-2 ring-emerald-200/90 shadow-md'
                                      : cls.isDrawn
                                        ? 'border-emerald-300 border-t-emerald-600 shadow-sm'
                                        : 'border-slate-300 border-t-amber-500 shadow-sm'
                                  }`}
                                >
                                  {/* Class Header */}
                                  <div
                                    className={`px-4 py-3 border-b-2 flex flex-wrap items-center justify-between gap-3 ${
                                      isPemulaClassCompleted
                                        ? 'bg-emerald-100/90 border-emerald-300'
                                        : 'bg-slate-100/90 border-slate-200'
                                    }`}
                                  >
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-black text-sm text-slate-900">
                                          {cls.ageGroup}
                                        </span>
                                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">
                                          {cls.gender} • Pemula
                                        </span>
                                        <Badge variant="outline" className="text-[10px] font-black bg-white border-slate-300 text-slate-800">
                                          {cls.pools.length} Pool • {cls.athletes.length} Atlet
                                        </Badge>
                                        {cls.isManualPlot ? (
                                          <Badge variant="outline" className="text-[10px] font-black bg-indigo-50 text-indigo-800 border-indigo-300">
                                            ✓ Ploting Manual (#{cls.drawCount})
                                          </Badge>
                                        ) : cls.isDrawn ? (
                                          <Badge variant="outline" className="text-[10px] font-black bg-emerald-50 text-emerald-800 border-emerald-300">
                                            ✓ Sudah Drawing (#{cls.drawCount})
                                          </Badge>
                                        ) : (
                                          <Badge variant="outline" className="text-[10px] font-black bg-amber-50 text-amber-800 border-amber-300">
                                            Belum Drawing (Urutan Abjad)
                                          </Badge>
                                        )}
                                        {isPemulaClassCompleted ? (
                                          <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase shadow-xs">
                                            ✓ Selesai Dinilai ({classScoredCount}/{cls.athletes.length})
                                          </Badge>
                                        ) : classScoredCount > 0 ? (
                                          <Badge variant="outline" className="text-[10px] font-black bg-emerald-50 text-emerald-800 border-emerald-300">
                                            Dinilai {classScoredCount}/{cls.athletes.length}
                                          </Badge>
                                        ) : null}
                                        {scheduledCount > 0 && (
                                          <Badge variant="outline" className="text-[10px] font-black bg-blue-50 text-blue-800 border-blue-300">
                                            {scheduledCount}/{cls.athletes.length} Terjadwal
                                          </Badge>
                                        )}
                                      </div>
                                      {cls.isDrawn && cls.drawnAt && (
                                        <div className="text-[10px] text-slate-600 font-medium">
                                          {cls.isManualPlot ? 'Diplot manual' : 'Diundi'} pada {new Date(cls.drawnAt).toLocaleString('id-ID')}
                                          {cls.drawnBy ? ` oleh ${cls.drawnBy}` : ''}
                                          {cls.hasUndrawnAthletes ? ' • Ada atlet baru belum masuk undian/ploting!' : ''}
                                        </div>
                                      )}
                                    </div>

                                    {/* Per-Class Controls */}
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        variant="outline"
                                        disabled={isDrawingThis || isDrawingAllPemula || isResettingPemulaDrawing}
                                        onClick={() => handleOpenManualPlotPemula(cls)}
                                        className="h-8 px-3 text-xs font-black border-indigo-300 text-indigo-800 bg-indigo-50 hover:bg-indigo-100"
                                      >
                                        <SlidersHorizontal className="w-3.5 h-3.5 mr-1.5" />
                                        {cls.isManualPlot ? 'Edit Ploting' : 'Ploting Manual'}
                                      </Button>

                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={isDrawingThis || isDrawingAllPemula || isResettingPemulaDrawing}
                                        onClick={() => void handleDrawPemulaClass(cls)}
                                        className={`h-8 px-3 text-xs font-black ${
                                          cls.isDrawn
                                            ? 'bg-slate-800 hover:bg-slate-900 text-white'
                                            : 'bg-emerald-700 hover:bg-emerald-800 text-white'
                                        }`}
                                      >
                                        <Shuffle className={`w-3.5 h-3.5 mr-1.5 ${isDrawingThis ? 'animate-spin' : ''}`} />
                                        {isDrawingThis
                                          ? 'Mengundi...'
                                          : cls.isDrawn
                                            ? 'Drawing Ulang'
                                            : 'Proses Drawing'}
                                      </Button>

                                      {cls.isDrawn && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={isDrawingThis || isDrawingAllPemula || isResettingPemulaDrawing}
                                          onClick={() =>
                                            setResetPemulaDrawingTarget({
                                              mode: 'single',
                                              cls,
                                              scheduledCount,
                                            })
                                          }
                                          className="h-8 px-2.5 text-xs font-bold border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
                                        >
                                          <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                          Reset Drawing
                                        </Button>
                                      )}

                                      <div className="flex items-center gap-1.5 pl-1 border-l border-slate-300">
                                        <select
                                          value={arenaChoice}
                                          onChange={(e) =>
                                            setSelectedPemulaArena((prev) => ({
                                              ...prev,
                                              [cls.key]: e.target.value as ArenaCode,
                                            }))
                                          }
                                          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800"
                                        >
                                          {activeArenas.map((ar) => (
                                            <option key={ar} value={ar}>
                                              Lap {ar}
                                            </option>
                                          ))}
                                        </select>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleSchedulePemulaClass(cls, arenaChoice)}
                                          className="h-8 px-3 text-xs font-black bg-white border-emerald-400 text-emerald-800 hover:bg-emerald-50"
                                        >
                                          <Calendar className="w-3.5 h-3.5 mr-1" />
                                          Jadwalkan Kelas
                                        </Button>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Pool Grid inside Class Card */}
                                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-50/50">
                                    {cls.pools.map((pool, poolIdx) => {
                                      const poolScheduledCount = pool.athletes.filter((a) =>
                                        scheduledByAthlete.has(a.id)
                                      ).length;
                                      const poolStanding = poolStandings[poolIdx];
                                      return (
                                        <div
                                          key={pool.groupName}
                                          className={`bg-white rounded-xl border-2 overflow-hidden flex flex-col transition-all ${
                                            poolStanding.isPoolCompleted
                                              ? 'border-emerald-500 ring-2 ring-emerald-200/90 shadow-md'
                                              : 'border-emerald-400 shadow-xs'
                                          }`}
                                        >
                                          <div
                                            className={`px-3.5 py-2.5 border-b-2 flex items-center justify-between gap-2 ${
                                              poolStanding.isPoolCompleted
                                                ? 'bg-emerald-600 text-white border-emerald-700'
                                                : 'bg-emerald-100/80 border-emerald-200'
                                            }`}
                                          >
                                            <div className="min-w-0">
                                              <div
                                                className={`font-black text-xs truncate ${
                                                  poolStanding.isPoolCompleted ? 'text-white' : 'text-emerald-950'
                                                }`}
                                              >
                                                {pool.poolCode} • {cls.ageGroup}
                                              </div>
                                              <div
                                                className={`text-[10px] font-semibold ${
                                                  poolStanding.isPoolCompleted ? 'text-emerald-50' : 'text-emerald-800'
                                                }`}
                                              >
                                                {poolStanding.isPoolCompleted ? (
                                                  <span className="font-black">
                                                    ✓ Selesai Dinilai ({poolStanding.completedCount}/{poolStanding.totalCount})
                                                  </span>
                                                ) : (
                                                  <span>
                                                    {cls.gender} • Dinilai {poolStanding.completedCount}/{poolStanding.totalCount}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              {poolStanding.isPoolCompleted ? (
                                                <Badge className="text-[10px] font-black bg-white text-emerald-800 border-0 shadow-xs">
                                                  ✓ Hasil Juara
                                                </Badge>
                                              ) : poolScheduledCount === pool.athletes.length ? (
                                                <Badge variant="outline" className="text-[10px] font-black bg-white text-emerald-800 border-emerald-300">
                                                  ✓ Terjadwal
                                                </Badge>
                                              ) : (
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  variant="outline"
                                                  onClick={() =>
                                                    handleScheduleSinglePemulaPool(cls, pool, arenaChoice)
                                                  }
                                                  className="h-6 px-2 text-[10px] font-black bg-white text-emerald-800 border-emerald-300 hover:bg-emerald-50"
                                                >
                                                  + Lap {arenaChoice}
                                                </Button>
                                              )}
                                            </div>
                                          </div>

                                          <div className="divide-y divide-gray-200 text-xs flex-1">
                                            {pool.athletes.map((ath, aIdx) => {
                                              const standing = poolStanding.byAthleteId[ath.id];
                                              const scheduledMatch = scheduledByAthlete.get(ath.id);
                                              return (
                                                <div
                                                  key={ath.id}
                                                  className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                                                    standing?.isScored
                                                      ? 'bg-emerald-50/95 border-l-4 border-l-emerald-500'
                                                      : standing?.isInProgress
                                                        ? 'bg-amber-50/90 border-l-4 border-l-amber-400'
                                                        : aIdx % 2 === 0
                                                          ? 'bg-white'
                                                          : 'bg-gray-100/90'
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2 min-w-0 pr-1">
                                                    <span
                                                      className={`w-6 h-6 rounded-md border text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                                                        standing?.isScored
                                                          ? 'bg-emerald-600 text-white border-emerald-700'
                                                          : cls.isManualPlot
                                                            ? 'bg-indigo-700 text-white border-indigo-800'
                                                            : cls.isDrawn
                                                              ? 'bg-slate-800 text-white border-slate-900'
                                                              : 'bg-white text-gray-700 border-gray-300'
                                                      }`}
                                                    >
                                                      {standing?.isScored ? '✓' : aIdx + 1}
                                                    </span>
                                                    <div className="min-w-0">
                                                      <div className="font-bold text-gray-900 truncate">
                                                        {ath.name}
                                                        {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                                      </div>
                                                      <div className="text-[10px] text-gray-600 truncate">
                                                        {ath.contingent}
                                                        {ath.dan_level ? ` • ${ath.dan_level}` : ''}
                                                      </div>
                                                    </div>
                                                  </div>

                                                  <div className="flex items-center gap-1 shrink-0">
                                                    {poolStanding.isPoolCompleted && standing?.medalInfo && standing.juaraLabel ? (
                                                      <>
                                                        {standing.score !== null && (
                                                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white text-emerald-900 border border-emerald-300 tabular-nums">
                                                            {formatScore(standing.score)}
                                                          </span>
                                                        )}
                                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded border whitespace-nowrap ${standing.medalInfo.color}`}>
                                                          {standing.juaraLabel} • {standing.medalInfo.medal}
                                                        </span>
                                                      </>
                                                    ) : standing?.isScored && standing.score !== null ? (
                                                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-emerald-600 text-white tabular-nums">
                                                        ✓ {formatScore(standing.score)}
                                                      </span>
                                                    ) : standing?.isInProgress ? (
                                                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                                        Sedang Dinilai
                                                      </span>
                                                    ) : scheduledMatch ? (
                                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                                        Lap {scheduledMatch.arena_code}
                                                      </span>
                                                    ) : (
                                                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-500 border border-gray-200">
                                                        Menunggu
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Confirmation Dialog: Reset / Batalkan Drawing Pemula */}
            <Dialog
              open={resetPemulaDrawingTarget !== null}
              onOpenChange={(open) => {
                if (!open && !isResettingPemulaDrawing) setResetPemulaDrawingTarget(null);
              }}
            >
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-rose-700">
                    <RotateCcw className="w-5 h-5" />
                    Batalkan Drawing Bagan Pemula?
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-600 pt-1">
                    {resetPemulaDrawingTarget?.mode === 'single' ? (
                      <>
                        Hasil drawing &amp; susunan pool pada kelas Pemula{' '}
                        <strong className="text-gray-900">{resetPemulaDrawingTarget.cls.className}</strong> akan
                        dihapus. Urutan atlet akan dikembalikan ke urutan abjad (<em>Belum Drawing</em>).
                      </>
                    ) : resetPemulaDrawingTarget?.mode === 'all' ? (
                      <>
                        Hasil drawing untuk{' '}
                        <strong className="text-gray-900">
                          {resetPemulaDrawingTarget.classes.length} kelas Bagan Pemula
                        </strong>{' '}
                        yang sedang tampil akan dihapus sekaligus dan dikembalikan ke urutan abjad (
                        <em>Belum Drawing</em>).
                      </>
                    ) : null}
                  </DialogDescription>
                </DialogHeader>

                {resetPemulaDrawingTarget?.mode === 'single' &&
                  resetPemulaDrawingTarget.scheduledCount > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Saat ini sudah ada <strong>{resetPemulaDrawingTarget.scheduledCount} partai</strong> terjadwal
                        pada kelas ini. Membatalkan drawing hanya mereset susunan pool &amp; urutan tampil (partai yang
                        sudah masuk jadwal lapangan tidak ikut terhapus).
                      </span>
                    </div>
                  )}

                <DialogFooter className="gap-2 sm:gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isResettingPemulaDrawing}
                    onClick={() => setResetPemulaDrawingTarget(null)}
                    className="text-xs font-bold"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    disabled={isResettingPemulaDrawing}
                    onClick={() => void handleConfirmResetPemulaDrawing()}
                    className="text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 mr-1.5 ${isResettingPemulaDrawing ? 'animate-spin' : ''}`} />
                    {isResettingPemulaDrawing ? 'Mereset Drawing...' : 'Ya, Batalkan Drawing'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            {/* Modal Editor Ploting Manual Bagan Pemula */}
            <Dialog
              open={manualPlotTargetClass !== null}
              onOpenChange={(open) => {
                if (!open && !isSavingManualPlot) setManualPlotTargetClass(null);
              }}
            >
              <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-indigo-900">
                    <SlidersHorizontal className="w-5 h-5 text-indigo-600" />
                    Ploting Manual Bagan Pemula • {manualPlotTargetClass?.className}
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-600 pt-1">
                    Atur pemindahan atlet antar Pool dan urutan tampil di setiap Pool sesuai susunan Excel atau keputusan Technical Meeting. Susunan manual ini langsung berlaku pada jadwal dan tampilan Bagan Pemula.
                  </DialogDescription>
                </DialogHeader>

                {manualPlotTargetClass && (() => {
                  const athleteById = new Map(manualPlotTargetClass.athletes.map((a) => [a.id, a]));
                  const nonEmptyPoolCount = manualPlotDraftPools.filter((p) => p.athleteIds.length > 0).length;
                  const poolOptions = manualPlotDraftPools.map((p) => p.poolCode);

                  return (
                    <div className="space-y-4">
                      {/* Quick Actions & Template Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-indigo-50/70 border border-indigo-200">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="text-[11px] font-black text-indigo-950 mr-1">
                            Template Cepat:
                          </span>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleManualPlotQuickSplit(3)}
                            className="h-7 px-2.5 text-[11px] font-bold bg-white border-indigo-300 text-indigo-800 hover:bg-indigo-100"
                          >
                            Bagi 3 / Pool
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleManualPlotQuickSplit(4)}
                            className="h-7 px-2.5 text-[11px] font-bold bg-white border-indigo-300 text-indigo-800 hover:bg-indigo-100"
                          >
                            Bagi 4 / Pool
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleManualPlotQuickSplit('AZ')}
                            className="h-7 px-2.5 text-[11px] font-bold bg-white border-slate-300 text-slate-700 hover:bg-slate-100"
                          >
                            <ListOrdered className="w-3 h-3 mr-1" />
                            Urutkan A–Z
                          </Button>
                        </div>

                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className="text-[11px] font-black bg-white border-indigo-300 text-indigo-800">
                            {nonEmptyPoolCount} Pool Aktif • {manualPlotTargetClass.athletes.length} Atlet
                          </Badge>
                          <Button
                            type="button"
                            size="sm"
                            onClick={handleManualPlotAddPool}
                            className="h-7 px-2.5 text-[11px] font-black bg-indigo-700 hover:bg-indigo-800 text-white"
                          >
                            <Plus className="w-3.5 h-3.5 mr-1" />
                            Tambah Pool
                          </Button>
                        </div>
                      </div>

                      {/* Pool Editor Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {manualPlotDraftPools.map((pool, poolIdx) => (
                          <div
                            key={`${pool.poolCode}-${poolIdx}`}
                            className="rounded-xl border-2 border-indigo-200 bg-white overflow-hidden flex flex-col shadow-xs"
                          >
                            <div className="px-3 py-2 bg-indigo-100/80 border-b border-indigo-200 flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2">
                                <span className="font-black text-xs text-indigo-950">
                                  {pool.poolCode}
                                </span>
                                <Badge variant="outline" className="text-[10px] font-black bg-white border-indigo-300 text-indigo-800">
                                  {pool.athleteIds.length} Atlet
                                </Badge>
                              </div>
                              {pool.athleteIds.length === 0 && manualPlotDraftPools.length > 1 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleManualPlotRemovePool(poolIdx)}
                                  className="h-6 px-2 text-[10px] font-bold border-rose-300 text-rose-700 bg-white hover:bg-rose-50"
                                >
                                  <Trash2 className="w-3 h-3 mr-1" />
                                  Hapus Pool
                                </Button>
                              )}
                            </div>

                            {pool.athleteIds.length === 0 ? (
                              <div className="p-5 text-center text-[11px] text-gray-400 italic">
                                Pool masih kosong — pindahkan atlet dari pool lain melalui dropdown di kanan nama atlet.
                              </div>
                            ) : (
                              <div className="divide-y divide-gray-200">
                                {pool.athleteIds.map((athId, aIdx) => {
                                  const ath = athleteById.get(athId);
                                  if (!ath) return null;
                                  return (
                                    <div
                                      key={ath.id}
                                      className="px-3 py-2 flex items-center justify-between gap-2 bg-white hover:bg-indigo-50/30"
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="w-6 h-6 rounded-md bg-indigo-700 text-white text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums">
                                          {aIdx + 1}
                                        </span>
                                        <div className="min-w-0">
                                          <div className="text-xs font-bold text-gray-900 truncate">
                                            {ath.name}
                                            {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                          </div>
                                          <div className="text-[10px] text-gray-500 truncate">
                                            {ath.contingent}
                                            {ath.dan_level ? ` • ${ath.dan_level}` : ''}
                                          </div>
                                        </div>
                                      </div>

                                      <div className="flex items-center gap-1 shrink-0">
                                        <select
                                          aria-label={`Pindahkan ${ath.name} ke pool`}
                                          value={pool.poolCode}
                                          onChange={(e) =>
                                            handleManualPlotMovePool(poolIdx, ath.id, e.target.value)
                                          }
                                          className="h-7 rounded-md border border-indigo-300 bg-indigo-50/70 px-1.5 text-[11px] font-bold text-indigo-950"
                                        >
                                          {poolOptions.map((code) => (
                                            <option key={code} value={code}>
                                              {code}
                                            </option>
                                          ))}
                                        </select>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={aIdx === 0}
                                          onClick={() => handleManualPlotMoveOrder(poolIdx, aIdx, -1)}
                                          className="h-7 w-7 p-0 border-gray-300"
                                          title="Naikkan urutan"
                                        >
                                          <ArrowUp className="w-3.5 h-3.5" />
                                        </Button>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={aIdx === pool.athleteIds.length - 1}
                                          onClick={() => handleManualPlotMoveOrder(poolIdx, aIdx, 1)}
                                          className="h-7 w-7 p-0 border-gray-300"
                                          title="Turunkan urutan"
                                        >
                                          <ArrowDown className="w-3.5 h-3.5" />
                                        </Button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {manualPlotDraftPools.some((p) => p.athleteIds.length === 0) && (
                        <p className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                          Pool yang kosong otomatis diabaikan saat disimpan.
                        </p>
                      )}
                    </div>
                  );
                })()}

                <DialogFooter className="gap-2 sm:gap-2 pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isSavingManualPlot}
                    onClick={() => setManualPlotTargetClass(null)}
                    className="text-xs font-bold"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    disabled={isSavingManualPlot || !manualPlotTargetClass}
                    onClick={() => void handleSaveManualPemulaPlot()}
                    className="text-xs font-black bg-indigo-700 hover:bg-indigo-800 text-white"
                  >
                    <Save className="w-3.5 h-3.5 mr-1.5" />
                    {isSavingManualPlot ? 'Menyimpan Ploting...' : 'Simpan Ploting Manual'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 5C: BAGAN SPEED KICKING (KONSEP POOL SEPERTI PEMULA) */}
        {/* ============================================================ */}
        {activeTab === 'speedkick' && (
          <div className="space-y-6">
            <Card className="border-t-4 border-t-amber-500">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Zap className="w-5 h-5 text-amber-600" />
                      Bagan Speed Kicking
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Atlet Speed Kicking dikelompokkan berdasarkan <strong>Jenis Kelamin (Gender)</strong> dan <strong>Kelompok Umur</strong>, lalu dibagi otomatis ke dalam <strong>Pool ({speedKickPoolSize} atlet per pool)</strong> seperti konsep Poomsae Pemula. Informasi juara muncul otomatis setelah penilaian seluruh atlet dalam 1 pool selesai.
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="bg-amber-50 border-amber-300 text-amber-900 text-xs font-black px-2.5 py-1">
                      {filteredSpeedKickClasses.length} Kelas • {totalFilteredSpeedKickPools} Pool • {totalFilteredSpeedKickAthletes} Atlet • {drawnSpeedKickClassCount} Sudah Drawing
                    </Badge>

                    {/* Ukuran Pool Selector */}
                    <div className="flex items-center gap-1 bg-slate-100 border border-slate-300 rounded-lg p-0.5">
                      <button
                        type="button"
                        onClick={() => setSpeedKickPoolSize(3)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-colors cursor-pointer ${
                          speedKickPoolSize === 3
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        3 Atlet / Pool
                      </button>
                      <button
                        type="button"
                        onClick={() => setSpeedKickPoolSize(4)}
                        className={`px-2.5 py-1 rounded-md text-[11px] font-black transition-colors cursor-pointer ${
                          speedKickPoolSize === 4
                            ? 'bg-amber-600 text-white shadow-xs'
                            : 'text-slate-700 hover:bg-white'
                        }`}
                      >
                        4 Atlet / Pool
                      </button>
                    </div>

                    {filteredSpeedKickClasses.length > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={isDrawingAllSpeedKick || drawingSpeedKickClassKey !== null || isResettingSpeedKickDrawing}
                        onClick={() => void handleDrawAllSpeedKickClasses(filteredSpeedKickClasses)}
                        className="h-8 px-3 text-xs font-black bg-amber-600 hover:bg-amber-700 text-white"
                      >
                        <Shuffle className={`w-3.5 h-3.5 mr-1.5 ${isDrawingAllSpeedKick ? 'animate-spin' : ''}`} />
                        {isDrawingAllSpeedKick ? 'Mengundi Semua...' : 'Proses Drawing Semua'}
                      </Button>
                    )}

                    {drawnSpeedKickClassCount > 0 && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={isDrawingAllSpeedKick || drawingSpeedKickClassKey !== null || isResettingSpeedKickDrawing}
                        onClick={() =>
                          setResetSpeedKickDrawingTarget({
                            mode: 'all',
                            classes: filteredSpeedKickClasses.filter((c) => c.isDrawn),
                          })
                        }
                        className="h-8 px-3 text-xs font-bold border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
                      >
                        <RotateCcw className="w-3.5 h-3.5 mr-1.5" />
                        Reset Drawing Semua ({drawnSpeedKickClassCount})
                      </Button>
                    )}

                    {filteredSpeedKickClasses.length > 0 && (
                      <div className="flex items-center gap-1.5 bg-gray-50 border border-gray-200 rounded-xl px-2.5 py-1">
                        <span className="text-[11px] font-bold text-gray-600">Jadwalkan Semua ke:</span>
                        {activeArenas.map((ar) => (
                          <Button
                            key={ar}
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => handleScheduleAllSpeedKickClasses(filteredSpeedKickClasses, ar)}
                            className="h-7 px-2 text-[11px] font-bold bg-white border-amber-300 text-amber-900 hover:bg-amber-50"
                          >
                            Lap {ar}
                          </Button>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-5">
                {/* Filter Bar: Gender, Kelompok Umur, Status Drawing */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3.5 rounded-2xl bg-gray-50 border border-gray-200">
                  <div>
                    <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                      1. Jenis Kelamin (Gender)
                    </label>
                    <select
                      value={speedKickGenderFilter}
                      onChange={(e) => setSpeedKickGenderFilter(e.target.value as 'ALL' | 'Putra' | 'Putri' | 'Campuran')}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Semua Gender</option>
                      <option value="Putra">Putra</option>
                      <option value="Putri">Putri</option>
                      <option value="Campuran">Campuran</option>
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                      2. Kelompok Umur
                    </label>
                    <select
                      value={effectiveSpeedKickAgeFilter}
                      onChange={(e) => setSpeedKickAgeFilter(e.target.value)}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Semua Kelompok Umur ({availableSpeedKickAges.length})</option>
                      {availableSpeedKickAges.map((age) => (
                        <option key={age} value={age}>
                          {age}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="text-[11px] font-bold text-gray-600 uppercase tracking-wider block mb-1">
                      3. Status Drawing
                    </label>
                    <select
                      value={speedKickDrawFilter}
                      onChange={(e) => setSpeedKickDrawFilter(e.target.value as 'ALL' | 'DRAWN' | 'UNDRAWN')}
                      className="w-full h-9 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold"
                    >
                      <option value="ALL">Semua Status Drawing</option>
                      <option value="DRAWN">Sudah Drawing</option>
                      <option value="UNDRAWN">Belum Drawing</option>
                    </select>
                  </div>
                </div>

                {(speedKickGenderFilter !== 'ALL' || effectiveSpeedKickAgeFilter !== 'ALL' || speedKickDrawFilter !== 'ALL') && (
                  <div className="flex items-center justify-between text-xs bg-amber-50 border border-amber-200 text-amber-900 px-3 py-2 rounded-xl">
                    <span>
                      Menampilkan <strong>{filteredSpeedKickClasses.length}</strong> kelas ({totalFilteredSpeedKickPools} pool • {totalFilteredSpeedKickAthletes} atlet) sesuai filter aktif.
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setSpeedKickGenderFilter('ALL');
                        setSpeedKickAgeFilter('ALL');
                        setSpeedKickDrawFilter('ALL');
                      }}
                      className="font-bold text-amber-700 hover:underline cursor-pointer"
                    >
                      Reset Filter
                    </button>
                  </div>
                )}

                {/* Grouped Speed Kicking Bracket Cards by Gender -> Kelompok Umur -> Pool Boxes */}
                {speedKickClasses.length === 0 ? (
                  <div className="p-10 text-center rounded-2xl border-2 border-dashed border-gray-300 bg-gray-50 space-y-3">
                    <Zap className="w-10 h-10 text-amber-500 mx-auto" />
                    <div>
                      <div className="text-sm font-black text-gray-800">
                        Belum Ada Atlet Speed Kicking
                      </div>
                      <p className="text-xs text-gray-500 mt-1 max-w-md mx-auto">
                        Tambahkan atlet cabang <strong>Speed Kicking</strong> pada menu Pendaftaran Atlet atau import Excel di Verifikasi Atlet agar otomatis dikelompokkan menjadi Pool di sini.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                      <Link href="/admin?tab=pendaftaran">
                        <Button type="button" size="sm" className="text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white">
                          <UserPlus className="w-3.5 h-3.5 mr-1.5" /> Buka Pendaftaran Atlet
                        </Button>
                      </Link>
                      <Link href="/admin?tab=verifikasi">
                        <Button type="button" size="sm" variant="outline" className="text-xs font-bold bg-white">
                          <Shield className="w-3.5 h-3.5 mr-1.5" /> Buka Verifikasi Atlet
                        </Button>
                      </Link>
                    </div>
                  </div>
                ) : filteredSpeedKickClasses.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                    Tidak ada kelas Bagan Speed Kicking yang sesuai dengan kombinasi filter Gender / Kelompok Umur / Status Drawing.
                  </div>
                ) : (
                  <div className="space-y-6">
                    {speedKickClassesByGender.map((section) => {
                      const sectionTotalAthletes = section.classes.reduce((sum, c) => sum + c.athletes.length, 0);
                      const sectionTotalPools = section.classes.reduce((sum, c) => sum + c.pools.length, 0);
                      const sectionDrawnCount = section.classes.filter((c) => c.isDrawn).length;
                      const genderWrapper =
                        section.gender === 'Putra'
                          ? 'border-blue-300 bg-blue-50/40'
                          : section.gender === 'Putri'
                            ? 'border-pink-300 bg-pink-50/40'
                            : 'border-violet-300 bg-violet-50/40';
                      const genderHeaderBg =
                        section.gender === 'Putra'
                          ? 'bg-blue-100/90 border-blue-200 text-blue-950'
                          : section.gender === 'Putri'
                            ? 'bg-pink-100/90 border-pink-200 text-pink-950'
                            : 'bg-violet-100/90 border-violet-200 text-violet-950';
                      const genderAccent =
                        section.gender === 'Putra'
                          ? 'bg-blue-600 text-white'
                          : section.gender === 'Putri'
                            ? 'bg-pink-600 text-white'
                            : 'bg-violet-600 text-white';

                      return (
                        <section
                          key={section.gender}
                          className={`rounded-2xl border-2 ${genderWrapper} shadow-sm overflow-hidden`}
                        >
                          {/* Gender Cluster Header */}
                          <div className={`px-4 py-3 border-b-2 ${genderHeaderBg} flex flex-wrap items-center justify-between gap-2`}>
                            <div className="flex items-center gap-2.5">
                              <span className={`px-3 py-1 rounded-lg text-xs font-black tracking-wide uppercase shadow-xs ${genderAccent}`}>
                                Cluster {section.gender}
                              </span>
                              <span className="text-xs font-extrabold">
                                {section.classes.length} Kelompok Umur • {sectionTotalPools} Pool • {sectionTotalAthletes} Atlet Speed Kicking
                              </span>
                            </div>
                            <span className="text-[11px] font-bold bg-white/90 border border-gray-300 text-gray-800 px-2.5 py-1 rounded-lg">
                              {sectionDrawnCount} / {section.classes.length} Kelas Sudah Drawing
                            </span>
                          </div>

                          {/* Kelompok Umur Class Cards inside Gender Cluster */}
                          <div className="p-4 space-y-5">
                            {section.classes.map((cls) => {
                              const arenaChoice = selectedSpeedKickArena[cls.key] || activeArenas[0] || 'A';
                              const classSpeedKickMatches = matches.filter(
                                (m) =>
                                  m.category_type === 'speed_kick' &&
                                  m.status !== 'dibatalkan' &&
                                  cls.athletes.some((a) => a.id === m.athlete_id)
                              );
                              const scheduledByAthlete = new Map(
                                classSpeedKickMatches.map((m) => [m.athlete_id, m])
                              );
                              const scheduledCount = scheduledByAthlete.size;
                              const isDrawingThis = drawingSpeedKickClassKey === cls.key;
                              const poolStandings = cls.pools.map((pool) =>
                                evaluateSpeedKickPoolStandings(pool, matches, settings)
                              );
                              const classScoredCount = poolStandings.reduce(
                                (sum, s) => sum + s.completedCount,
                                0
                              );
                              const isSpeedKickClassCompleted =
                                cls.pools.length > 0 && poolStandings.every((s) => s.isPoolCompleted);

                              return (
                                <div
                                  key={cls.key}
                                  className={`rounded-xl border-2 bg-white overflow-hidden flex flex-col border-t-4 transition-all ${
                                    isSpeedKickClassCompleted
                                      ? 'border-emerald-500 border-t-emerald-600 ring-2 ring-emerald-200/90 shadow-md'
                                      : cls.isDrawn
                                        ? 'border-amber-400 border-t-amber-600 shadow-sm'
                                        : 'border-slate-300 border-t-amber-500 shadow-sm'
                                  }`}
                                >
                                  {/* Class Header */}
                                  <div
                                    className={`px-4 py-3 border-b-2 flex flex-wrap items-center justify-between gap-3 ${
                                      isSpeedKickClassCompleted
                                        ? 'bg-emerald-100/90 border-emerald-300'
                                        : 'bg-slate-100/90 border-slate-200'
                                    }`}
                                  >
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-black text-sm text-slate-900">
                                          {cls.ageGroup}
                                        </span>
                                        <span className="text-[10px] font-extrabold uppercase px-2 py-0.5 rounded bg-amber-100 text-amber-950 border border-amber-300">
                                          {cls.gender} • Speed Kicking
                                        </span>
                                        <Badge variant="outline" className="text-[10px] font-black bg-white border-slate-300 text-slate-800">
                                          {cls.pools.length} Pool • {cls.athletes.length} Atlet
                                        </Badge>
                                        {cls.isDrawn ? (
                                          <Badge variant="outline" className="text-[10px] font-black bg-emerald-50 text-emerald-800 border-emerald-300">
                                            ✓ Sudah Drawing (#{cls.drawCount})
                                          </Badge>
                                        ) : (
                                          <Badge variant="outline" className="text-[10px] font-black bg-amber-50 text-amber-800 border-amber-300">
                                            Belum Drawing (Urutan Abjad)
                                          </Badge>
                                        )}
                                        {isSpeedKickClassCompleted ? (
                                          <Badge className="bg-emerald-600 text-white text-[10px] font-black uppercase shadow-xs">
                                            ✓ Selesai Dinilai ({classScoredCount}/{cls.athletes.length})
                                          </Badge>
                                        ) : classScoredCount > 0 ? (
                                          <Badge variant="outline" className="text-[10px] font-black bg-emerald-50 text-emerald-800 border-emerald-300">
                                            Dinilai {classScoredCount}/{cls.athletes.length}
                                          </Badge>
                                        ) : null}
                                        {scheduledCount > 0 && (
                                          <Badge variant="outline" className="text-[10px] font-black bg-blue-50 text-blue-800 border-blue-300">
                                            {scheduledCount}/{cls.athletes.length} Terjadwal
                                          </Badge>
                                        )}
                                      </div>
                                      {cls.isDrawn && cls.drawnAt && (
                                        <div className="text-[10px] text-slate-600 font-medium">
                                          Diundi pada {new Date(cls.drawnAt).toLocaleString('id-ID')}
                                          {cls.drawnBy ? ` oleh ${cls.drawnBy}` : ''}
                                          {cls.hasUndrawnAthletes ? ' • Ada atlet baru belum masuk undian!' : ''}
                                        </div>
                                      )}
                                    </div>

                                    {/* Per-Class Controls */}
                                    <div className="flex flex-wrap items-center gap-2">
                                      <Button
                                        type="button"
                                        size="sm"
                                        disabled={isDrawingThis || isDrawingAllSpeedKick || isResettingSpeedKickDrawing}
                                        onClick={() => void handleDrawSpeedKickClass(cls)}
                                        className={`h-8 px-3 text-xs font-black ${
                                          cls.isDrawn
                                            ? 'bg-slate-800 hover:bg-slate-900 text-white'
                                            : 'bg-amber-600 hover:bg-amber-700 text-white'
                                        }`}
                                      >
                                        <Shuffle className={`w-3.5 h-3.5 mr-1.5 ${isDrawingThis ? 'animate-spin' : ''}`} />
                                        {isDrawingThis
                                          ? 'Mengundi...'
                                          : cls.isDrawn
                                            ? 'Drawing Ulang'
                                            : 'Proses Drawing'}
                                      </Button>

                                      {cls.isDrawn && (
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          disabled={isDrawingThis || isDrawingAllSpeedKick || isResettingSpeedKickDrawing}
                                          onClick={() =>
                                            setResetSpeedKickDrawingTarget({
                                              mode: 'single',
                                              cls,
                                              scheduledCount,
                                            })
                                          }
                                          className="h-8 px-2.5 text-xs font-bold border-rose-300 text-rose-700 bg-rose-50 hover:bg-rose-100"
                                        >
                                          <RotateCcw className="w-3.5 h-3.5 mr-1" />
                                          Reset Drawing
                                        </Button>
                                      )}

                                      <div className="flex items-center gap-1.5 pl-1 border-l border-slate-300">
                                        <select
                                          value={arenaChoice}
                                          onChange={(e) =>
                                            setSelectedSpeedKickArena((prev) => ({
                                              ...prev,
                                              [cls.key]: e.target.value as ArenaCode,
                                            }))
                                          }
                                          className="h-8 rounded-lg border border-slate-300 bg-white px-2 text-xs font-bold text-slate-800"
                                        >
                                          {activeArenas.map((ar) => (
                                            <option key={ar} value={ar}>
                                              Lap {ar}
                                            </option>
                                          ))}
                                        </select>
                                        <Button
                                          type="button"
                                          size="sm"
                                          variant="outline"
                                          onClick={() => handleScheduleSpeedKickClass(cls, arenaChoice)}
                                          className="h-8 px-3 text-xs font-black bg-white border-amber-400 text-amber-900 hover:bg-amber-50"
                                        >
                                          <Calendar className="w-3.5 h-3.5 mr-1" />
                                          Jadwalkan Kelas
                                        </Button>
                                      </div>
                                    </div>
                                  </div>

                                  {/* Pool Grid inside Class Card */}
                                  <div className="p-4 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 bg-slate-50/50">
                                    {cls.pools.map((pool, poolIdx) => {
                                      const poolScheduledCount = pool.athletes.filter((a) =>
                                        scheduledByAthlete.has(a.id)
                                      ).length;
                                      const poolStanding = poolStandings[poolIdx];
                                      return (
                                        <div
                                          key={pool.groupName}
                                          className={`bg-white rounded-xl border-2 overflow-hidden flex flex-col transition-all ${
                                            poolStanding.isPoolCompleted
                                              ? 'border-emerald-500 ring-2 ring-emerald-200/90 shadow-md'
                                              : 'border-amber-400 shadow-xs'
                                          }`}
                                        >
                                          <div
                                            className={`px-3.5 py-2.5 border-b-2 flex items-center justify-between gap-2 ${
                                              poolStanding.isPoolCompleted
                                                ? 'bg-emerald-600 text-white border-emerald-700'
                                                : 'bg-amber-100/80 border-amber-200'
                                            }`}
                                          >
                                            <div className="min-w-0">
                                              <div
                                                className={`font-black text-xs truncate ${
                                                  poolStanding.isPoolCompleted ? 'text-white' : 'text-amber-950'
                                                }`}
                                              >
                                                {pool.poolCode} • {cls.ageGroup}
                                              </div>
                                              <div
                                                className={`text-[10px] font-semibold ${
                                                  poolStanding.isPoolCompleted ? 'text-emerald-50' : 'text-amber-900'
                                                }`}
                                              >
                                                {poolStanding.isPoolCompleted ? (
                                                  <span className="font-black">
                                                    ✓ Selesai Dinilai ({poolStanding.completedCount}/{poolStanding.totalCount})
                                                  </span>
                                                ) : (
                                                  <span>
                                                    {cls.gender} • Dinilai {poolStanding.completedCount}/{poolStanding.totalCount}
                                                  </span>
                                                )}
                                              </div>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                              {poolStanding.isPoolCompleted ? (
                                                <Badge className="text-[10px] font-black bg-white text-emerald-800 border-0 shadow-xs">
                                                  ✓ Hasil Juara
                                                </Badge>
                                              ) : poolScheduledCount === pool.athletes.length ? (
                                                <Badge variant="outline" className="text-[10px] font-black bg-white text-amber-900 border-amber-300">
                                                  ✓ Terjadwal
                                                </Badge>
                                              ) : (
                                                <Button
                                                  type="button"
                                                  size="sm"
                                                  variant="outline"
                                                  onClick={() =>
                                                    handleScheduleSingleSpeedKickPool(cls, pool, arenaChoice)
                                                  }
                                                  className="h-6 px-2 text-[10px] font-black bg-white text-amber-900 border-amber-300 hover:bg-amber-50"
                                                >
                                                  + Lap {arenaChoice}
                                                </Button>
                                              )}
                                            </div>
                                          </div>

                                          <div className="divide-y divide-gray-200 text-xs flex-1">
                                            {pool.athletes.map((ath, aIdx) => {
                                              const standing = poolStanding.byAthleteId[ath.id];
                                              const scheduledMatch = scheduledByAthlete.get(ath.id);
                                              return (
                                                <div
                                                  key={ath.id}
                                                  className={`flex items-center justify-between gap-2 px-3 py-2 transition-colors ${
                                                    standing?.isScored
                                                      ? 'bg-emerald-50/95 border-l-4 border-l-emerald-500'
                                                      : standing?.isInProgress
                                                        ? 'bg-amber-50/90 border-l-4 border-l-amber-400'
                                                        : aIdx % 2 === 0
                                                          ? 'bg-white'
                                                          : 'bg-gray-100/90'
                                                  }`}
                                                >
                                                  <div className="flex items-center gap-2 min-w-0 pr-1">
                                                    <span
                                                      className={`w-6 h-6 rounded-md border text-[11px] font-black flex items-center justify-center shrink-0 tabular-nums ${
                                                        standing?.isScored
                                                          ? 'bg-emerald-600 text-white border-emerald-700'
                                                          : cls.isDrawn
                                                            ? 'bg-slate-800 text-white border-slate-900'
                                                            : 'bg-white text-gray-700 border-gray-300'
                                                      }`}
                                                    >
                                                      {standing?.isScored ? '✓' : aIdx + 1}
                                                    </span>
                                                    <div className="min-w-0">
                                                      <div className="font-bold text-gray-900 truncate">
                                                        {ath.name}
                                                      </div>
                                                      <div className="text-[10px] text-gray-600 truncate">
                                                        {ath.contingent}
                                                        {ath.dan_level ? ` • ${ath.dan_level}` : ''}
                                                      </div>
                                                    </div>
                                                  </div>

                                                  <div className="flex items-center gap-1 shrink-0">
                                                    {poolStanding.isPoolCompleted && standing?.medalInfo && standing.juaraLabel ? (
                                                      <>
                                                        {standing.score !== null && (
                                                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded bg-white text-emerald-900 border border-emerald-300 tabular-nums">
                                                            {standing.score.toFixed(1)} pts
                                                          </span>
                                                        )}
                                                        <span className={`text-[10px] font-black px-2 py-0.5 rounded border whitespace-nowrap ${standing.medalInfo.color}`}>
                                                          {standing.juaraLabel} • {standing.medalInfo.medal}
                                                        </span>
                                                      </>
                                                    ) : standing?.isScored && standing.score !== null ? (
                                                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-emerald-600 text-white tabular-nums">
                                                        ✓ {standing.score.toFixed(1)} pts
                                                      </span>
                                                    ) : standing?.isInProgress ? (
                                                      <span className="text-[10px] font-black px-2 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                                                        Sedang Dinilai
                                                      </span>
                                                    ) : scheduledMatch ? (
                                                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                                                        Lap {scheduledMatch.arena_code}
                                                      </span>
                                                    ) : (
                                                      <span className="text-[10px] font-semibold px-2 py-0.5 rounded bg-gray-100 text-gray-500 border border-gray-200">
                                                        Menunggu
                                                      </span>
                                                    )}
                                                  </div>
                                                </div>
                                              );
                                            })}
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </section>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Confirmation Dialog: Reset / Batalkan Drawing Speed Kicking */}
            <Dialog
              open={resetSpeedKickDrawingTarget !== null}
              onOpenChange={(open) => {
                if (!open && !isResettingSpeedKickDrawing) setResetSpeedKickDrawingTarget(null);
              }}
            >
              <DialogContent className="max-w-md">
                <DialogHeader>
                  <DialogTitle className="flex items-center gap-2 text-rose-700">
                    <RotateCcw className="w-5 h-5" />
                    Batalkan Drawing Bagan Speed Kicking?
                  </DialogTitle>
                  <DialogDescription className="text-xs text-gray-600 pt-1">
                    {resetSpeedKickDrawingTarget?.mode === 'single' ? (
                      <>
                        Hasil drawing &amp; susunan pool pada kelas Speed Kicking{' '}
                        <strong className="text-gray-900">{resetSpeedKickDrawingTarget.cls.className}</strong> akan
                        dihapus. Urutan atlet akan dikembalikan ke urutan abjad (<em>Belum Drawing</em>).
                      </>
                    ) : resetSpeedKickDrawingTarget?.mode === 'all' ? (
                      <>
                        Hasil drawing untuk{' '}
                        <strong className="text-gray-900">
                          {resetSpeedKickDrawingTarget.classes.length} kelas Bagan Speed Kicking
                        </strong>{' '}
                        yang sedang tampil akan dihapus sekaligus dan dikembalikan ke urutan abjad (
                        <em>Belum Drawing</em>).
                      </>
                    ) : null}
                  </DialogDescription>
                </DialogHeader>

                {resetSpeedKickDrawingTarget?.mode === 'single' &&
                  resetSpeedKickDrawingTarget.scheduledCount > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        Saat ini sudah ada <strong>{resetSpeedKickDrawingTarget.scheduledCount} partai</strong> terjadwal
                        pada kelas ini. Membatalkan drawing hanya mereset susunan pool &amp; urutan tampil (partai yang
                        sudah masuk jadwal lapangan tidak ikut terhapus).
                      </span>
                    </div>
                  )}

                <DialogFooter className="gap-2 sm:gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isResettingSpeedKickDrawing}
                    onClick={() => setResetSpeedKickDrawingTarget(null)}
                    className="text-xs font-bold"
                  >
                    Batal
                  </Button>
                  <Button
                    type="button"
                    disabled={isResettingSpeedKickDrawing}
                    onClick={() => void handleConfirmResetSpeedKickDrawing()}
                    className="text-xs font-bold bg-rose-600 hover:bg-rose-700 text-white"
                  >
                    <RotateCcw className={`w-3.5 h-3.5 mr-1.5 ${isResettingSpeedKickDrawing ? 'animate-spin' : ''}`} />
                    {isResettingSpeedKickDrawing ? 'Mereset Drawing...' : 'Ya, Batalkan Drawing'}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 6: KLASEMEN & REKAPITULASI */}
        {/* ============================================================ */}
        {activeTab === 'rekap' && (() => {
          const scoredMatches = [...matches]
            .map((m) => {
              const breakdown = getMatchJudgeScoreBreakdown(m, settings);
              const isMatchSpeed = m.category_type === 'speed_kick';
              const positions = breakdown.positions;
              const allDone = isMatchSpeed
                ? positions.length > 0 && positions.every((pos) => Boolean(m.scores?.speed_kick_scores?.[pos]))
                : positions.length > 0 && positions.every((pos) => Boolean(m.scores?.form1_scores?.[pos]));
              return { match: m, breakdown, allDone };
            })
            .filter(({ match, breakdown, allDone }) => (allDone || match.status === 'selesai' || match.final_score !== null || match.speed_kick_total_points !== null) && (breakdown.overallAverage ?? 0) > 0)
            .map(item => item.match)
            .sort((a, b) => {
              const bAvg = getMatchJudgeScoreBreakdown(b, settings).overallAverage ?? 0;
              const aAvg = getMatchJudgeScoreBreakdown(a, settings).overallAverage ?? 0;
              return bAvg - aAvg;
            });

          const maxJudgeCount = Math.max(
            settings.judges_per_session === 5 ? 5 : 3,
            ...scoredMatches.map((m) => getMatchJudgeScoreBreakdown(m, settings).positions.length)
          );
          const judgeCols = Array.from({ length: maxJudgeCount }, (_, i) => `J${i + 1}`);

          return (
            <div className="space-y-6">
              <Card className="border-t-4 border-t-emerald-600">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <BarChart3 className="w-5 h-5 text-emerald-600" />
                        Klasemen Live & Rekapitulasi Kejuaraan
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Peringkat atlet terkini beserta rincian skor tiap juri dan rata-rata total semua juri.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        disabled={scoredMatches.length === 0 && matches.length === 0}
                        onClick={() => setClearScoresOpen(true)}
                        className="text-xs font-bold border-red-200 text-red-700 hover:bg-red-50 hover:text-red-800 gap-2 px-3.5 h-9 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" /> Hapus Hasil Penilaian
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => exportMatchesToCSV(scoredMatches.length > 0 ? scoredMatches : matches, settings.name, 'Rekap_Penilaian_Admin', settings)}
                        className="text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100 gap-1.5 px-3 h-9 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Ekspor CSV
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => printRecapSheet(scoredMatches.length > 0 ? scoredMatches : matches, settings)}
                        className="text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100 gap-1.5 px-3 h-9 cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-[#C8102E]" /> Cetak Lembar Rekap
                      </Button>
                      <Button
                        onClick={() => setIsRecapOpen(true)}
                        className="text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] gap-2 px-4 h-9 text-white cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4" /> Buka Modal Rekap & Ekspor
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 font-bold uppercase text-[10px]">
                          <th className="py-2.5 px-3">Rank</th>
                          <th className="py-2.5 px-3">Partai</th>
                          <th className="py-2.5 px-3">Nama Atlet</th>
                          <th className="py-2.5 px-3">Kategori</th>
                          {judgeCols.map((pos) => (
                            <th key={pos} className="py-2.5 px-2 text-center">{pos}</th>
                          ))}
                          <th className="py-2.5 px-3 text-center">Form 1</th>
                          <th className="py-2.5 px-3 text-center">Form 2</th>
                          <th className="py-2.5 px-3 text-center">Rata-rata</th>
                          <th className="py-2.5 px-3 text-center">Medali</th>
                          <th className="py-2.5 px-3 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {scoredMatches.map((m, idx) => {
                          const breakdown = getMatchJudgeScoreBreakdown(m, settings);
                          return (
                            <tr key={m.id} className="hover:bg-gray-50">
                              <td className="py-3 px-3 font-black text-sm">
                                {idx === 0 && <span className="text-amber-500">🥇 1</span>}
                                {idx === 1 && <span className="text-slate-400">🥈 2</span>}
                                {idx === 2 && <span className="text-amber-700">🥉 3</span>}
                                {idx > 2 && idx + 1}
                              </td>
                              <td className="py-3 px-3 font-bold">#{m.match_number} (Lap {m.arena_code})</td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-gray-900">{m.athlete?.name}</div>
                                {m.athlete?.athlete2_name && (
                                  <div className="text-[11px] font-semibold text-rose-600">& {m.athlete.athlete2_name} (Pair)</div>
                                )}
                                <div className="text-[10px] text-gray-500">{m.athlete?.contingent}</div>
                              </td>
                              <td className="py-3 px-3 font-semibold text-gray-700">{m.category_name}</td>
                              {judgeCols.map((pos) => {
                                const j = breakdown.perJudge.find((item) => item.position === pos);
                                if (!j || !j.hasScore) {
                                  return (
                                    <td key={pos} className="py-3 px-2 text-center font-mono text-gray-300">-</td>
                                  );
                                }
                                return (
                                  <td
                                    key={pos}
                                    className="py-3 px-2 text-center font-mono"
                                    title={j.judgeName ? `${pos}: ${j.judgeName}` : pos}
                                  >
                                    <div className="font-bold text-gray-800">
                                      {breakdown.isSpeedKick
                                        ? `${(j.speedKickPoints ?? 0).toFixed(1)}`
                                        : (j.combinedScore ?? 0).toFixed(3)}
                                    </div>
                                    {j.judgeName && (
                                      <div className="text-[9px] text-gray-400 truncate max-w-[70px] mx-auto font-sans">
                                        {j.judgeName}
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                              <td className="py-3 px-3 text-center font-mono">
                                {breakdown.form1Average !== null ? breakdown.form1Average.toFixed(3) : '-'}
                              </td>
                              <td className="py-3 px-3 text-center font-mono">
                                {breakdown.form2Average !== null ? breakdown.form2Average.toFixed(3) : '-'}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-black text-sm text-[#C8102E]">
                                {breakdown.overallAverage !== null
                                  ? breakdown.isSpeedKick
                                    ? `${breakdown.overallAverage.toFixed(2)} pts`
                                    : breakdown.overallAverage.toFixed(3)
                                  : '-'}
                              </td>
                              <td className="py-3 px-3 text-center">
                                {idx === 0 && <Badge variant="default" className="bg-amber-400 text-amber-950 font-bold text-[10px]">EMAS</Badge>}
                                {idx === 1 && <Badge variant="secondary" className="font-bold text-[10px]">PERAK</Badge>}
                                {idx === 2 && <Badge variant="outline" className="border-amber-700 text-amber-800 font-bold text-[10px]">PERUNGGU</Badge>}
                                {idx > 2 && <span className="text-gray-400 text-[10px]">-</span>}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <button
                                  type="button"
                                  onClick={() => setScoreToClear(m)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700 text-[11px] font-bold transition-colors cursor-pointer"
                                  title="Hapus hasil penilaian partai ini"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Hapus</span>
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                        {scoredMatches.length === 0 && (
                          <tr>
                            <td colSpan={9 + judgeCols.length} className="py-8 text-center text-gray-400 italic">
                              Belum ada skor pertandingan yang masuk.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          );
        })()}

        {/* ============================================================ */}
        {/* TAB 7: MONITOR & INSPEKSI JURI (TD STYLE) */}
        {/* ============================================================ */}
        {activeTab === 'monitor' && (() => {
          // eslint-disable-next-line react-hooks/rules-of-hooks
          const [adminArenaFilter, setAdminArenaFilter] = useState<string>('ALL');
          // eslint-disable-next-line react-hooks/rules-of-hooks
          const [adminStatusFilter, setAdminStatusFilter] = useState<string>('ALL');
          // eslint-disable-next-line react-hooks/rules-of-hooks
          const [adminCatFilter, setAdminCatFilter] = useState<string>('ALL');
          // eslint-disable-next-line react-hooks/rules-of-hooks
          const [adminSearch, setAdminSearch] = useState<string>('');

          const filteredMonitorMatches = matches.filter((m) => {
            if (adminArenaFilter !== 'ALL' && m.arena_code !== adminArenaFilter) return false;
            if (adminCatFilter === 'speed_kick' && m.category_type !== 'speed_kick') return false;
            if (adminCatFilter === 'poomsae' && m.category_type === 'speed_kick') return false;
            
            const isCompleted = m.status === 'selesai' || m.final_score !== null;
            const isOngoing = m.is_current || m.status === 'aktif';
            if (adminStatusFilter === 'completed' && !isCompleted) return false;
            if (adminStatusFilter === 'ongoing' && !isOngoing) return false;
            if (adminStatusFilter === 'pending' && (isCompleted || isOngoing)) return false;

            if (adminSearch.trim()) {
              const q = adminSearch.toLowerCase();
              const num = String(m.match_number || '');
              const athName = (m.athlete?.name || '').toLowerCase();
              const athCont = (m.athlete?.contingent || '').toLowerCase();
              const catName = (m.category_name || '').toLowerCase();
              if (!num.includes(q) && !athName.includes(q) && !athCont.includes(q) && !catName.includes(q)) {
                return false;
              }
            }
            return true;
          }).sort((a, b) => (a.match_number || 0) - (b.match_number || 0));

          const maxJCount = Math.max(
            settings.judges_per_session === 5 ? 5 : 3,
            ...filteredMonitorMatches.map((m) => getMatchJudgeScoreBreakdown(m, settings).positions.length)
          );
          const jCols = Array.from({ length: maxJCount }, (_, i) => `J${i + 1}`);

          return (
            <div className="space-y-6">
              <Card className="border-t-4 border-t-[#C8102E]">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <CardTitle className="text-base flex items-center gap-2">
                        <Radio className="w-5 h-5 text-[#C8102E] animate-pulse" />
                        Monitor &amp; Inspeksi Penilaian Arena (TD Style)
                      </CardTitle>
                      <CardDescription className="text-xs">
                        Pantau jalannya pertandingan di semua lapangan, periksa rincian skor tiap juri, dan lakukan reset penilaian per partai jika diperlukan.
                      </CardDescription>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => exportMatchesToCSV(filteredMonitorMatches.length > 0 ? filteredMonitorMatches : matches, settings.name, 'Monitor_Penilaian_Admin', settings)}
                        className="text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100 gap-1.5 px-3 h-9 cursor-pointer"
                      >
                        <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Ekspor CSV
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => printRecapSheet(filteredMonitorMatches.length > 0 ? filteredMonitorMatches : matches, settings)}
                        className="text-xs font-bold border-gray-300 text-gray-700 hover:bg-gray-100 gap-1.5 px-3 h-9 cursor-pointer"
                      >
                        <Printer className="w-4 h-4 text-[#C8102E]" /> Cetak Lembar Rekap
                      </Button>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  {/* Filters Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-gray-50 p-3 rounded-xl border border-gray-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center bg-white p-0.5 rounded-lg border border-gray-300">
                        <button
                          type="button"
                          onClick={() => setAdminArenaFilter('ALL')}
                          className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                            adminArenaFilter === 'ALL' ? 'bg-[#C8102E] text-white shadow-xs' : 'text-gray-700 hover:bg-gray-100'
                          }`}
                        >
                          Semua Lapangan
                        </button>
                        {activeArenas.map((ar) => (
                          <button
                            key={ar}
                            type="button"
                            onClick={() => setAdminArenaFilter(ar)}
                            className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer ${
                              adminArenaFilter === ar ? 'bg-[#C8102E] text-white shadow-xs' : 'text-gray-700 hover:bg-gray-100'
                            }`}
                          >
                            Lap {ar}
                          </button>
                        ))}
                      </div>

                      <select
                        className="h-8 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold text-gray-700"
                        value={adminStatusFilter}
                        onChange={(e) => setAdminStatusFilter(e.target.value)}
                      >
                        <option value="ALL">Semua Status</option>
                        <option value="completed">Selesai Dinilai</option>
                        <option value="ongoing">Sedang Berlangsung (Live)</option>
                        <option value="pending">Menunggu Giliran</option>
                      </select>

                      <select
                        className="h-8 rounded-lg border border-gray-300 bg-white px-2.5 text-xs font-semibold text-gray-700"
                        value={adminCatFilter}
                        onChange={(e) => setAdminCatFilter(e.target.value)}
                      >
                        <option value="ALL">Semua Kategori</option>
                        <option value="poomsae">Poomsae</option>
                        <option value="speed_kick">Speed Kicking</option>
                      </select>
                    </div>

                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-gray-400" />
                      <Input
                        type="text"
                        placeholder="Cari partai, atlet, kontingen..."
                        value={adminSearch}
                        onChange={(e) => setAdminSearch(e.target.value)}
                        className="h-8 pl-8 pr-3 text-xs w-60 bg-white border-gray-300"
                      />
                    </div>
                  </div>

                  {/* Table */}
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs border-collapse">
                      <thead>
                        <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 font-bold uppercase text-[10px]">
                          <th className="py-2.5 px-3">Partai</th>
                          <th className="py-2.5 px-2 text-center">Lap</th>
                          <th className="py-2.5 px-3">Nama Atlet</th>
                          <th className="py-2.5 px-3">Kategori</th>
                          <th className="py-2.5 px-2 text-center">Status</th>
                          {jCols.map((pos) => (
                            <th key={pos} className="py-2.5 px-2 text-center">{pos}</th>
                          ))}
                          <th className="py-2.5 px-3 text-center">Form 1</th>
                          <th className="py-2.5 px-3 text-center">Form 2</th>
                          <th className="py-2.5 px-3 text-center">Nilai Akhir</th>
                          <th className="py-2.5 px-3 text-center">Aksi / Reset Partai</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredMonitorMatches.map((m) => {
                          const breakdown = getMatchJudgeScoreBreakdown(m, settings);
                          const isCompleted = m.status === 'selesai' || m.final_score !== null;
                          const isOngoing = m.is_current || m.status === 'aktif';

                          return (
                            <tr key={m.id} className="hover:bg-gray-50">
                              <td className="py-3 px-3 font-black text-sm text-[#C8102E]">
                                #{m.match_number}
                              </td>
                              <td className="py-3 px-2 text-center font-bold">
                                {m.arena_code}
                              </td>
                              <td className="py-3 px-3">
                                <div className="font-bold text-gray-900">{m.athlete?.name || '-'}</div>
                                {m.athlete?.athlete2_name && (
                                  <div className="text-[11px] font-semibold text-rose-600">& {m.athlete.athlete2_name} (Pair)</div>
                                )}
                                <div className="text-[10px] text-gray-500">{m.athlete?.contingent || '-'}</div>
                              </td>
                              <td className="py-3 px-3 font-semibold text-gray-700">{m.category_name}</td>
                              <td className="py-3 px-2 text-center">
                                {isCompleted ? (
                                  <Badge className="bg-emerald-600 text-white text-[10px]">Selesai</Badge>
                                ) : isOngoing ? (
                                  <Badge className="bg-amber-500 text-white text-[10px] animate-pulse">Live</Badge>
                                ) : (
                                  <Badge variant="secondary" className="text-[10px]">Menunggu</Badge>
                                )}
                              </td>
                              {jCols.map((pos) => {
                                const j = breakdown.perJudge.find((item) => item.position === pos);
                                if (!j || !j.hasScore) {
                                  return (
                                    <td key={pos} className="py-3 px-2 text-center font-mono text-gray-300">-</td>
                                  );
                                }
                                return (
                                  <td key={pos} className="py-3 px-2 text-center font-mono font-bold text-gray-800">
                                    {breakdown.isSpeedKick
                                      ? (j.speedKickPoints ?? 0).toFixed(1)
                                      : (j.combinedScore ?? 0).toFixed(3)}
                                  </td>
                                );
                              })}
                              <td className="py-3 px-3 text-center font-mono">
                                {breakdown.form1Average !== null ? breakdown.form1Average.toFixed(3) : '-'}
                              </td>
                              <td className="py-3 px-3 text-center font-mono">
                                {breakdown.form2Average !== null ? breakdown.form2Average.toFixed(3) : '-'}
                              </td>
                              <td className="py-3 px-3 text-center font-mono font-black text-sm text-[#C8102E]">
                                {breakdown.overallAverage !== null
                                  ? breakdown.isSpeedKick
                                    ? `${breakdown.overallAverage.toFixed(2)} pts`
                                    : breakdown.overallAverage.toFixed(3)
                                  : '-'}
                              </td>
                              <td className="py-3 px-3 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <button
                                    type="button"
                                    onClick={() => setScoreToClear(m)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 hover:text-red-700 text-[11px] font-bold transition-colors cursor-pointer"
                                    title="Hapus / reset nilai partai ini"
                                  >
                                    <RotateCcw className="w-3.5 h-3.5" />
                                    <span>Reset Nilai</span>
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                        {filteredMonitorMatches.length === 0 && (
                          <tr>
                            <td colSpan={7 + jCols.length} className="py-8 text-center text-gray-400 italic">
                              Tidak ada pertandingan yang ditemukan.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            </div>
          );
        })()}

        {/* ============================================================ */}
        {/* TAB 8: RESET TURNAMEN */}
        {/* ============================================================ */}
        {activeTab === 'reset' && (
          <div className="space-y-6">
            <Card className="border-amber-300">
              <CardHeader className="bg-amber-50/60 rounded-t-xl">
                <CardTitle className="text-base text-amber-950 flex items-center gap-2">
                  <Trash2 className="h-5 w-5 text-amber-700" />
                  Hapus Data Hasil Penilaian
                </CardTitle>
                <CardDescription className="text-xs text-amber-800">
                  Bersihkan nilai juri dan skor pertandingan di database cloud (cocok setelah selesai uji coba penjurian). Data atlet, wasit, user, dan pengaturan tetap aman.
                </CardDescription>
              </CardHeader>
              <CardContent className="pt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/30 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-black text-gray-900">1. Hapus Skor Saja (Pertahankan Jadwal Partai)</p>
                    <p className="text-[11px] text-gray-600">
                      Menghapus seluruh nilai juri, skor Form 1/2, dan skor akhir menjadi kosong serta mengembalikan status partai ke <span className="font-bold">Menunggu</span> agar bisa dinilai ulang.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={matches.length === 0 || isClearingScores}
                    onClick={() => setClearScoresOpen(true)}
                    className="w-full text-xs font-bold border-amber-400 text-amber-900 hover:bg-amber-100 gap-2 cursor-pointer"
                  >
                    <RotateCcw className="w-4 h-4" /> Hapus Semua Skor Penilaian ({matches.length} Partai)
                  </Button>
                </div>

                <div className="p-4 rounded-xl border border-red-200 bg-red-50/30 flex flex-col justify-between gap-3">
                  <div className="space-y-1">
                    <p className="text-xs font-black text-red-900">2. Hapus Semua Data Penilaian & Antrean Partai</p>
                    <p className="text-[11px] text-red-700">
                      Menghapus seluruh catatan partai beserta seluruh hasil penilaiannya secara permanen dari Firebase. Data master atlet, wasit, dan user tidak terhapus.
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="destructive"
                    disabled={matches.length === 0 || isClearingMatches}
                    onClick={() => setClearMatchesOpen(true)}
                    className="w-full text-xs font-bold gap-2 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" /> Hapus Semua Partai & Hasil Penilaian
                  </Button>
                </div>
              </CardContent>
            </Card>

            <Card className="border-red-300">
              <CardHeader className="bg-red-50/50 rounded-t-xl">
                <CardTitle className="text-base text-red-900 flex items-center gap-2">
                  <AlertTriangle className="h-5 w-5 text-red-600" />
                  Zona Berbahaya: Reset Seluruh Skor Turnamen
                </CardTitle>
                <CardDescription className="text-xs text-red-700">
                  Tindakan ini akan mengosongkan seluruh skor penilaian di database Firebase dan membersihkan cache lokal browser.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 pt-4">
                <div className="p-4 bg-red-50 border border-red-200 rounded-xl text-xs text-red-800 space-y-2">
                  <p className="font-bold">Ketik teks konfirmasi berikut untuk mereset seluruh skor:</p>
                  <p className="font-mono bg-white p-2 rounded border border-red-300 font-black">RESET TURNAMEN SEKARANG</p>
                  <Input
                    value={resetInput}
                    onChange={(e) => setResetInput(e.target.value)}
                    placeholder="Ketik teks konfirmasi di sini..."
                    className="bg-white text-xs"
                  />
                </div>

                <Button
                  variant="destructive"
                  loading={isClearingScores}
                  disabled={resetInput !== 'RESET TURNAMEN SEKARANG' || isClearingScores}
                  onClick={async () => {
                    setIsClearingScores(true);
                    const result = await dbService.clearAllScores();
                    setIsClearingScores(false);
                    setResetInput('');
                    if (result.error) {
                      setAlertMessage(`Skor lokal dibersihkan, tetapi gagal sinkron ke cloud: ${result.error}`);
                    } else {
                      setAlertMessage(
                        `Berhasil mereset hasil penilaian pada ${result.clearedCount} partai${result.syncedToCloud ? ' di database Firebase' : ''}.`
                      );
                    }
                  }}
                  className="w-full text-xs font-bold cursor-pointer"
                >
                  Reset Seluruh Skor Turnamen
                </Button>
              </CardContent>
            </Card>
          </div>
        )}
      </div>

      {/* Dialog Konfirmasi Hapus Nilai 1 Partai */}
      <Dialog open={Boolean(scoreToClear)} onOpenChange={(open) => { if (!open && !isClearingSingleScore) setScoreToClear(null); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base text-red-800 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-red-600" />
              Hapus Hasil Penilaian Partai #{scoreToClear?.match_number}
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-600 pt-1">
              Atlet: <span className="font-bold text-gray-900">{scoreToClear?.athlete?.name || '-'}</span> ({scoreToClear?.category_name}) • Skor saat ini:{' '}
              <span className="font-mono font-bold text-[#C8102E]">
                {scoreToClear?.final_score !== null && scoreToClear?.final_score !== undefined
                  ? scoreToClear.final_score.toFixed(2)
                  : '-'}
              </span>
            </DialogDescription>
          </DialogHeader>
          <p className="text-xs text-gray-600">
            Pilih apakah hanya ingin menghapus skor (agar bisa dinilai ulang) atau menghapus catatan partai ini sepenuhnya dari daftar pertandingan.
          </p>
          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isClearingSingleScore}
              onClick={() => setScoreToClear(null)}
              className="text-xs font-bold cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="outline"
              loading={isClearingSingleScore}
              disabled={isClearingSingleScore}
              onClick={async () => {
                if (!scoreToClear) return;
                setIsClearingSingleScore(true);
                const target = scoreToClear;
                const result = await dbService.clearMatchScore(target.id);
                setIsClearingSingleScore(false);
                setScoreToClear(null);
                setAlertMessage(
                  result.error
                    ? `Nilai lokal dihapus, tetapi gagal sinkron ke cloud: ${result.error}`
                    : `Hasil penilaian Partai #${target.match_number} (${target.athlete?.name || ''}) berhasil dihapus dan siap dinilai ulang.`
                );
              }}
              className="text-xs font-bold border-amber-400 text-amber-900 hover:bg-amber-50 cursor-pointer"
            >
              Reset Skor Saja
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={isClearingSingleScore}
              disabled={isClearingSingleScore}
              onClick={async () => {
                if (!scoreToClear) return;
                setIsClearingSingleScore(true);
                const target = scoreToClear;
                const result = await dbService.deleteMatch(target.id);
                setIsClearingSingleScore(false);
                setScoreToClear(null);
                setAlertMessage(
                  result.error
                    ? `Partai lokal dihapus, tetapi gagal sinkron ke cloud: ${result.error}`
                    : `Data Partai #${target.match_number} (${target.athlete?.name || ''}) beserta nilainya berhasil dihapus.`
                );
              }}
              className="text-xs font-bold cursor-pointer"
            >
              Hapus Partai & Nilai
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Hapus Semua Hasil Penilaian (Reset Skor) */}
      <Dialog open={clearScoresOpen} onOpenChange={(open) => { if (!open && !isClearingScores) setClearScoresOpen(false); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base text-red-800 flex items-center gap-2">
              <AlertTriangle className="w-5 h-5 text-red-600" />
              Hapus Semua Data Hasil Penilaian?
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-600 pt-1">
              Semua nilai juri, skor Form 1 &amp; Form 2, dan skor akhir pada seluruh partai ({matches.length} partai) akan dihapus secara permanen dari Firebase. Data atlet, wasit, user, dan jadwal partai tetap dipertahankan.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="flex-col sm:flex-row gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isClearingScores}
              onClick={() => setClearScoresOpen(false)}
              className="text-xs font-bold cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="outline"
              disabled={isClearingScores}
              onClick={() => {
                setClearScoresOpen(false);
                setClearMatchesOpen(true);
              }}
              className="text-xs font-bold border-red-300 text-red-700 hover:bg-red-50 cursor-pointer"
            >
              Hapus Partai Sekalian
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={isClearingScores}
              disabled={isClearingScores}
              onClick={async () => {
                setIsClearingScores(true);
                const result = await dbService.clearAllScores();
                setIsClearingScores(false);
                setClearScoresOpen(false);
                setAlertMessage(
                  result.error
                    ? `Skor lokal dihapus, tetapi gagal sinkron ke cloud: ${result.error}`
                    : `Berhasil menghapus seluruh data hasil penilaian (${result.clearedCount} partai)${result.syncedToCloud ? ' dari database Firebase' : ''}.`
                );
              }}
              className="text-xs font-bold cursor-pointer"
            >
              Ya, Hapus Semua Skor
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Hapus Semua Partai & Hasil Penilaian */}
      <Dialog open={clearMatchesOpen} onOpenChange={(open) => { if (!open && !isClearingMatches) setClearMatchesOpen(false); }}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base text-red-800 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-red-600" />
              Hapus Semua Partai &amp; Hasil Penilaian?
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-600 pt-1">
              Tindakan ini akan menghapus seluruh {matches.length} data partai beserta semua nilai juri dari database Firebase. Daftar atlet, wasit, user, dan pengaturan turnamen tetap aman.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isClearingMatches}
              onClick={() => setClearMatchesOpen(false)}
              className="text-xs font-bold cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={isClearingMatches}
              disabled={isClearingMatches}
              onClick={async () => {
                setIsClearingMatches(true);
                const result = await dbService.clearAllMatches();
                setIsClearingMatches(false);
                setClearMatchesOpen(false);
                setAlertMessage(
                  result.error
                    ? `Data partai lokal dihapus, tetapi gagal sinkron ke cloud: ${result.error}`
                    : `Berhasil menghapus ${result.deletedCount} data partai dan seluruh hasil penilaiannya${result.syncedToCloud ? ' dari database Firebase' : ''}.`
                );
              }}
              className="text-xs font-bold cursor-pointer"
            >
              Ya, Hapus Semua Permanen
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog Edit Data Wasit / Juri */}
      <Dialog
        open={Boolean(editingJudge)}
        onOpenChange={(open) => {
          if (!open && !isSavingJudge) setEditingJudge(null);
        }}
      >
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="text-base text-gray-900 flex items-center gap-2">
              <Edit className="w-4 h-4 text-[#C8102E]" />
              Edit Data Wasit &amp; Juri
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-600">
              Perubahan Kode Juri, PIN, arena, posisi, atau status akan otomatis disinkronkan ke login juri di Firebase.
            </DialogDescription>
          </DialogHeader>
          {editingJudge && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!editingJudge.name.trim() || !editingJudge.judge_code.trim()) return;
                if (!editingJudge.pin || editingJudge.pin.trim().length < 4) {
                  setAlertMessage('PIN juri minimal harus terdiri dari 4 karakter (disarankan 6 digit).');
                  return;
                }
                setIsSavingJudge(true);
                const updated: Judge = {
                  ...editingJudge,
                  name: editingJudge.name.trim(),
                  judge_code: editingJudge.judge_code.trim(),
                  pin: editingJudge.pin.trim(),
                  rank: (editingJudge.rank || '').trim(),
                  organization: (editingJudge.organization || '').trim(),
                  is_backup: editingJudge.position === 'cadangan',
                };
                const result = await dbService.updateJudge(updated);
                setIsSavingJudge(false);
                setEditingJudge(null);
                setAlertMessage(
                  result.error
                    ? `Data wasit diperbarui secara lokal, tetapi gagal sinkron ke cloud: ${result.error}`
                    : `Data wasit ${updated.name} (${updated.judge_code}) berhasil diperbarui${result.syncedToCloud ? ' & disinkronkan ke Firebase' : ''}.`
                );
              }}
              className="space-y-3 text-xs pt-1"
            >
              <div>
                <label className="block font-bold text-gray-700 mb-1">Nama Lengkap Wasit / Juri</label>
                <Input
                  required
                  value={editingJudge.name}
                  onChange={(e) => setEditingJudge({ ...editingJudge, name: e.target.value })}
                  className="text-xs h-9"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Kode Juri</label>
                  <Input
                    required
                    value={editingJudge.judge_code}
                    onChange={(e) => setEditingJudge({ ...editingJudge, judge_code: e.target.value })}
                    className="text-xs h-9 font-mono"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">PIN 6 Digit</label>
                  <Input
                    required
                    minLength={4}
                    maxLength={6}
                    value={editingJudge.pin}
                    onChange={(e) => setEditingJudge({ ...editingJudge, pin: e.target.value })}
                    className="text-xs h-9 font-mono"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Sertifikasi / Tingkatan</label>
                  <Input
                    value={editingJudge.rank || ''}
                    onChange={(e) => setEditingJudge({ ...editingJudge, rank: e.target.value })}
                    placeholder="Contoh: Nasional PBTI"
                    className="text-xs h-9"
                  />
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Lembaga / Pengprov</label>
                  <Input
                    value={editingJudge.organization || ''}
                    onChange={(e) => setEditingJudge({ ...editingJudge, organization: e.target.value })}
                    placeholder="Contoh: Pengprov DKI"
                    className="text-xs h-9"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Arena</label>
                  <select
                    value={activeArenas.includes(editingJudge.assigned_arena as ArenaCode) ? editingJudge.assigned_arena : activeArenas[0]}
                    onChange={(e) => setEditingJudge({ ...editingJudge, assigned_arena: e.target.value })}
                    className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                  >
                    {activeArenas.map((ar) => (
                      <option key={ar} value={ar}>Lapangan {ar}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Posisi Meja</label>
                  <select
                    value={editingJudge.position}
                    onChange={(e) =>
                      setEditingJudge({
                        ...editingJudge,
                        position: e.target.value as Judge['position'],
                        is_backup: e.target.value === 'cadangan',
                      })
                    }
                    className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                  >
                    <option value="J1">Juri 1 (J1)</option>
                    <option value="J2">Juri 2 (J2)</option>
                    <option value="J3">Juri 3 (J3)</option>
                    <option value="J4">Juri 4 (J4)</option>
                    <option value="J5">Juri 5 (J5)</option>
                    <option value="cadangan">Technical Delegate</option>
                  </select>
                </div>
                <div>
                  <label className="block font-bold text-gray-700 mb-1">Status Akun</label>
                  <select
                    value={editingJudge.status}
                    onChange={(e) =>
                      setEditingJudge({
                        ...editingJudge,
                        status: e.target.value as 'active' | 'inactive',
                      })
                    }
                    className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                  >
                    <option value="active">Aktif</option>
                    <option value="inactive">Nonaktif</option>
                  </select>
                </div>
              </div>

              <DialogFooter className="gap-2 pt-3">
                <Button
                  type="button"
                  variant="outline"
                  disabled={isSavingJudge}
                  onClick={() => setEditingJudge(null)}
                  className="text-xs font-bold cursor-pointer"
                >
                  Batal
                </Button>
                <Button
                  type="submit"
                  loading={isSavingJudge}
                  disabled={isSavingJudge}
                  className="text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] cursor-pointer"
                >
                  <Save className="w-4 h-4 mr-1" /> Simpan Perubahan
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* Dialog Konfirmasi Hapus Wasit / Juri */}
      <Dialog
        open={Boolean(judgeToDelete)}
        onOpenChange={(open) => {
          if (!open && !isDeletingJudge) setJudgeToDelete(null);
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-base text-red-800 flex items-center gap-2">
              <Trash2 className="w-5 h-5 text-red-600" />
              Hapus Data Wasit / Juri?
            </DialogTitle>
            <DialogDescription className="text-xs text-gray-600 pt-1">
              Anda yakin ingin menghapus <span className="font-bold text-gray-900">{judgeToDelete?.name}</span> ({judgeToDelete?.judge_code} • Lapangan {judgeToDelete?.assigned_arena} • {judgeToDelete?.position})? Akses login Kode &amp; PIN juri ini akan ikut dicabut dari Firebase.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="gap-2 pt-2">
            <Button
              type="button"
              variant="outline"
              disabled={isDeletingJudge}
              onClick={() => setJudgeToDelete(null)}
              className="text-xs font-bold cursor-pointer"
            >
              Batal
            </Button>
            <Button
              type="button"
              variant="destructive"
              loading={isDeletingJudge}
              disabled={isDeletingJudge}
              onClick={async () => {
                if (!judgeToDelete) return;
                setIsDeletingJudge(true);
                const target = judgeToDelete;
                const result = await dbService.deleteJudge(target.id);
                setIsDeletingJudge(false);
                setJudgeToDelete(null);
                setAlertMessage(
                  result.error
                    ? `Data wasit dihapus secara lokal, tetapi gagal sinkron ke cloud: ${result.error}`
                    : `Data wasit ${target.name} (${target.judge_code}) berhasil dihapus${result.syncedToCloud ? ' dari database Firebase' : ''}.`
                );
              }}
              className="text-xs font-bold cursor-pointer"
            >
              Ya, Hapus Wasit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recap Modal */}
      <RecapModal 
        isOpen={isRecapOpen} 
        onClose={() => setIsRecapOpen(false)} 
        matches={matches} 
        settings={settings} 
      />

      {/* Import Athletes Modal */}
      <ImportAthletesModal
        isOpen={isImportOpen}
        onClose={() => setIsImportOpen(false)}
        existingAthletes={athletes}
        onSuccess={(count, skippedCount) =>
          setAlertMessage(
            skippedCount && skippedCount > 0
              ? `Berhasil mengimpor ${count} atlet baru ke database (${skippedCount} data sudah ada/duplikat otomatis dilewati).`
              : `Berhasil mengimpor ${count} atlet baru ke database!`
          )
        }
      />
    </AdminLayout>
  );
}

export default function AdminPage() {
  return (
    <Suspense fallback={<div className="p-6 text-xs text-gray-500">Memuat Pusat Kendali Admin...</div>}>
      <AdminContent />
    </Suspense>
  );
}
