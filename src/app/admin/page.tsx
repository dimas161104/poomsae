'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { 
  Trophy, Users, Calendar, Shield, Settings, 
  Database, PlaySquare, CheckCircle, XCircle, AlertTriangle, 
  RotateCcw, Download, Plus, Trash2, Edit, Save, RefreshCw,
  Video, Eye, Filter, ArrowRight, UserCheck, UserX, Award, Activity,
  GitBranch, Monitor, BarChart3, Search, Play, Pause, Clock, ExternalLink,
  Upload, FileSpreadsheet, Printer
} from 'lucide-react';
import { AdminLayout } from '@/components/shared/admin-layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter, DialogTrigger } from '@/components/ui/dialog';
import { TournamentSettings, Athlete, Judge, Category, User, Match, CategoryType, AthleteLevel, ParticipationType, SportBranch, BranchFilter } from '@/types/database';
import {
  formatScore,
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
  groupPemulaAthletes,
  determinePemulaMedal,
  type PrestasiBracketClass,
  type PoomsaeStyle,
  type PoomsaeTypeLabel,
} from '@/lib/bracket-logic';
import { RecapModal } from '@/components/shared/recap-modal';
import { ImportAthletesModal } from '@/components/shared/import-athletes';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';

function AdminContent() {
  const searchParams = useSearchParams();
  const { user: firebaseUser, isAdminUser, staffSession, isStaffCloudSynced, signInWithGoogle } = useFirebaseAuth();
  const [seedingCloud, setSeedingCloud] = useState(false);
  const [staffProfiles, setStaffProfiles] = useState<FirebaseStaffProfile[]>([]);
  const [loadingStaff, setLoadingStaff] = useState(false);
  const [savingStaffUid, setSavingStaffUid] = useState<string | null>(null);
  const tabParam = searchParams.get('tab');

  const [activeTab, setActiveTab] = useState<'console' | 'settings' | 'verifikasi' | 'wasit' | 'bracket' | 'rekap' | 'reset'>(
    tabParam === 'klasemen' ? 'rekap' : (tabParam as any) || 'settings'
  );

  useEffect(() => {
    setActiveTab(tabParam === 'klasemen' ? 'rekap' : (tabParam as any) || 'settings');
  }, [tabParam]);

  const [pemulaGroups, setPemulaGroups] = useState<{ groupName: string; athletes: Athlete[] }[]>([]);
  const [selectedQueueArena, setSelectedQueueArena] = useState<Record<string, ArenaCode>>({});
  const [prestasiAgeFilter, setPrestasiAgeFilter] = useState<string>('ALL');
  const [prestasiGenderFilter, setPrestasiGenderFilter] = useState<'ALL' | 'Putra' | 'Putri' | 'Campuran'>('ALL');
  const [prestasiTypeFilter, setPrestasiTypeFilter] = useState<'ALL' | PoomsaeTypeLabel>('ALL');
  const [selectedPrestasiArena, setSelectedPrestasiArena] = useState<Record<string, ArenaCode>>({});

  const [alertMessage, setAlertMessage] = useState('');
  const [isRecapOpen, setIsRecapOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [editingAthlete, setEditingAthlete] = useState<Athlete | null>(null);
  const [editingAthleteBranch, setEditingAthleteBranch] = useState<'poomsae' | 'speed_kick'>('poomsae');
  const [editingPoomsaeStyle, setEditingPoomsaeStyle] = useState<PoomsaeStyle>('Recognized');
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
  const [lastFormBranch, setLastFormBranch] = useState<SportBranch>('poomsae');
  const [searchJudge, setSearchJudge] = useState('');
  const [syncingJudgeCreds, setSyncingJudgeCreds] = useState(false);
  const [syncingStaffCreds, setSyncingStaffCreds] = useState(false);
  const [editingUserPinId, setEditingUserPinId] = useState<string | null>(null);
  const [editingUserPinValue, setEditingUserPinValue] = useState('');
  const [selectedArenaConsole, setSelectedArenaConsole] = useState<ArenaCode>('A');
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

  // Derived active form branch: always synced when a specific branch tab is active
  const activeFormBranch: SportBranch =
    athleteBranchFilter === 'speed_kick'
      ? 'speed_kick'
      : athleteBranchFilter === 'poomsae'
        ? 'poomsae'
        : lastFormBranch;

  // New Athlete state (Cabang aktif berasal dari single source of truth di atas)
  const [newAthlete, setNewAthlete] = useState({
    name: '',
    athlete2_name: '',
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
  });

  const handleSelectVerifikasiBranch = (nextBranch: BranchFilter) => {
    setAthleteBranchFilter(nextBranch);
    if (typeof window !== 'undefined') {
      window.sessionStorage.setItem(VERIFIKASI_BRANCH_STORAGE_KEY, nextBranch);
    }
    if (nextBranch === 'poomsae' || nextBranch === 'speed_kick') {
      setLastFormBranch(nextBranch);
    }
    if (nextBranch === 'speed_kick') {
      setNewAthlete((prev) => ({
        ...prev,
        participation_type: 'individu',
        athlete2_name: '',
        gender: prev.gender === 'Campuran' ? 'Putra' : prev.gender,
        age_group: prev.age_group === 'Pra-Cadet' ? 'Pra-Cadet A' : prev.age_group,
      }));
    } else if (nextBranch === 'poomsae') {
      setNewAthlete((prev) => ({
        ...prev,
        age_group:
          prev.age_group === 'Pra-Cadet A' || prev.age_group === 'Pra-Cadet B'
            ? 'Pra-Cadet'
            : prev.age_group,
      }));
    }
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

  const handleOpenEditAthlete = (ath: Athlete) => {
    const isSpeedKick = isSpeedKickEntry(ath);
    const detectedStyle: PoomsaeStyle =
      ath.category_name?.toLowerCase().includes('freestyle') ? 'Freestyle' : 'Recognized';
    setEditingAthleteBranch(isSpeedKick ? 'speed_kick' : 'poomsae');
    setEditingPoomsaeStyle(detectedStyle);
    setEditingAthlete({
      ...ath,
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
      youtube_url_2: !isSpeedKick && resolvedLevel === 'prestasi' && trimmedUrl2 ? trimmedUrl2 : null,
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
        !isSpeedKick && resolvedLevel === 'prestasi' && newAthlete.youtube_url_2.trim()
          ? newAthlete.youtube_url_2.trim()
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

  // Schedule a single Prestasi Bracket Class into an Arena
  const handleSchedulePrestasiClass = (cls: PrestasiBracketClass, targetArena: ArenaCode) => {
    const existingAthleteIds = new Set(
      matches
        .filter((m) => m.level === 'prestasi' && m.round === cls.initialRound && m.group_name === cls.className.slice(0, 120))
        .map((m) => m.athlete_id)
    );
    const toSchedule = cls.athletes.filter((a) => !existingAthleteIds.has(a.id));
    if (toSchedule.length === 0) {
      setAlertMessage(`Seluruh atlet pada kelas "${cls.className}" sudah terjadwal di babak ${cls.initialRound.toUpperCase()}.`);
      return;
    }

    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter((m) => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const nowIso = new Date().toISOString();
    const isFreestyle = cls.poomsaeStyle === 'Freestyle';

    const newMatches: Match[] = toSchedule.map((ath, idx) => {
      currentNum++;
      return {
        id: `match-prestasi-${Date.now()}-${idx}-${ath.id}`,
        match_number: currentNum,
        arena_code: targetArena,
        athlete_id: ath.id,
        athlete: ath,
        category_name: (ath.category_name || cls.className).slice(0, 160),
        category_type: 'prestasi',
        level: 'prestasi',
        participation_type: cls.participationType,
        round: cls.initialRound,
        group_name: cls.className.slice(0, 120),
        forms_count: isFreestyle ? 1 : settings.forms_count,
        poomsae_1: isFreestyle ? 'Freestyle Poomsae' : 'Koryo',
        poomsae_2: isFreestyle || settings.forms_count === 1 ? undefined : 'Taegeuk 8 Jang',
        active_form: 1,
        status: 'menunggu',
        is_current: false,
        operator_notes: `Bagan Prestasi: ${cls.className}`.slice(0, 300),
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
      `Berhasil menjadwalkan ${newMatches.length} atlet kelas "${cls.className}" (${cls.isDirectFinal ? 'Langsung Final' : 'Penyisihan'}) ke Lapangan ${targetArena}!`
    );
  };

  // Schedule all currently filtered Prestasi Bracket Classes into an Arena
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
      const isFreestyle = cls.poomsaeStyle === 'Freestyle';

      cls.athletes.forEach((ath) => {
        if (existingIds.has(ath.id)) return;
        currentNum++;
        newMatches.push({
          id: `match-prestasi-${Date.now()}-${newMatches.length}-${ath.id}`,
          match_number: currentNum,
          arena_code: targetArena,
          athlete_id: ath.id,
          athlete: ath,
          category_name: (ath.category_name || cls.className).slice(0, 160),
          category_type: 'prestasi',
          level: 'prestasi',
          participation_type: cls.participationType,
          round: cls.initialRound,
          group_name: classLabel,
          forms_count: isFreestyle ? 1 : settings.forms_count,
          poomsae_1: isFreestyle ? 'Freestyle Poomsae' : 'Koryo',
          poomsae_2: isFreestyle || settings.forms_count === 1 ? undefined : 'Taegeuk 8 Jang',
          active_form: 1,
          status: 'menunggu',
          is_current: false,
          operator_notes: `Bagan Prestasi: ${cls.className}`.slice(0, 300),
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
      `Berhasil menjadwalkan ${newMatches.length} partai dari ${classesToSchedule.length} kelas Bagan Prestasi ke Lapangan ${targetArena}!`
    );
  };

  // Queue Athlete to Arena Match
  const handleQueueAthlete = (athlete: Athlete, arena: ArenaCode) => {
    const arenaMatches = matches.filter(m => m.arena_code === arena);
    const baseNumber = arena === 'A' ? 100 : arena === 'B' ? 200 : arena === 'C' ? 300 : 400;
    const maxMatchNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
    const newMatchNum = maxMatchNum + 1;

    const newMatch: Match = {
      id: `match-${Date.now()}-${athlete.id}`,
      match_number: newMatchNum,
      arena_code: arena,
      athlete_id: athlete.id,
      athlete,
      category_name: athlete.category_name || '',
      category_type: athlete.category_type,
      level: athlete.level,
      participation_type: athlete.participation_type,
      round: athlete.level === 'pemula' ? 'final' : 'penyisihan',
      forms_count: athlete.category_type === 'speed_kick' ? 1 : settings.forms_count,
      poomsae_1: athlete.category_type === 'speed_kick' ? 'Speed Kicking 60 Detik' : 'Taegeuk 1 Jang',
      poomsae_2: (athlete.category_type === 'speed_kick' || settings.forms_count === 1) ? undefined : 'Taegeuk 2 Jang',
      active_form: 1,
      status: 'menunggu',
      is_current: false,
      operator_notes: `Dijadwalkan oleh Admin`,
      final_score: null,
      scores: { form1_scores: {}, form2_scores: {} },
      started_at: null,
      completed_at: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    dbService.addMatches([newMatch]);
    setAlertMessage(`Atlet "${athlete.name}" berhasil dimasukkan ke antrean Partai #${newMatchNum} Lapangan ${arena}!`);
  };

  // Group Pemula / Festival Athletes into Pools of 3
  const handleGeneratePemulaPools = () => {
    const pemulaAthletes = athletes.filter(a => a.level === 'pemula' || a.category_type === 'festival');
    if (pemulaAthletes.length === 0) {
      setAlertMessage('Tidak ditemukan atlet berkategori Festival atau tingkatan Pemula.');
      return;
    }
    const groups = groupPemulaAthletes(pemulaAthletes);
    setPemulaGroups(groups);
    setAlertMessage(`Berhasil membentuk ${groups.length} pool grup untuk ${pemulaAthletes.length} atlet Pemula/Festival!`);
  };

  // Schedule all Pemula groups into Arena matches
  const handleSchedulePemulaPools = (targetArena: ArenaCode) => {
    if (pemulaGroups.length === 0) return;
    const baseNumber = targetArena === 'A' ? 100 : targetArena === 'B' ? 200 : targetArena === 'C' ? 300 : 400;
    const arenaMatches = matches.filter(m => m.arena_code === targetArena);
    let currentNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), baseNumber);

    const newMatches: Match[] = [];
    pemulaGroups.forEach(grp => {
      grp.athletes.forEach(ath => {
        currentNum++;
        newMatches.push({
          id: `match-pemula-${grp.groupName}-${ath.id}-${Date.now()}`,
          match_number: currentNum,
          arena_code: targetArena,
          athlete_id: ath.id,
          athlete: ath,
          category_name: ath.category_name || '',
          category_type: ath.category_type,
          level: ath.level,
          participation_type: ath.participation_type,
          round: 'final',
          forms_count: ath.category_type === 'speed_kick' ? 1 : settings.forms_count,
          poomsae_1: ath.category_type === 'speed_kick' ? 'Speed Kicking 60 Detik' : 'Taegeuk 1 Jang',
          poomsae_2: undefined,
          active_form: 1,
          status: 'menunggu',
          is_current: false,
          operator_notes: `${grp.groupName} - Perebutan Medali`,
          final_score: null,
          scores: { form1_scores: {}, form2_scores: {} },
          started_at: null,
          completed_at: null,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      });
    });

    dbService.addMatches(newMatches);
    setAlertMessage(`Berhasil menjadwalkan ${newMatches.length} partai untuk seluruh grup Pemula ke Lapangan ${targetArena}!`);
  };

  // Filtered queries (Single Source of Truth via isSpeedKickEntry)
  const poomsaeAthleteCount = athletes.filter((a) => !isSpeedKickEntry(a)).length;
  const speedKickAthleteCount = athletes.filter((a) => isSpeedKickEntry(a)).length;

  const filteredAthletes = athletes
    .filter((a) => {
      const isSpeedKick = isSpeedKickEntry(a);
      if (athleteBranchFilter === 'poomsae' && isSpeedKick) return false;
      if (athleteBranchFilter === 'speed_kick' && !isSpeedKick) return false;
      const q = searchAthlete.trim().toLowerCase();
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        (a.contingent && a.contingent.toLowerCase().includes(q)) ||
        (a.province && a.province.toLowerCase().includes(q)) ||
        (a.age_group && a.age_group.toLowerCase().includes(q)) ||
        (a.gender && a.gender.toLowerCase().includes(q)) ||
        (a.dan_level && a.dan_level.toLowerCase().includes(q)) ||
        (a.category_name && a.category_name.toLowerCase().includes(q)) ||
        (a.athlete2_name && a.athlete2_name.toLowerCase().includes(q))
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

  // Prestasi Poomsae Brackets grouped by Kelompok Usia, Jenis Kelamin, & Tipe Poomsae
  const prestasiClasses = groupPrestasiAthletes(athletes);
  const availablePrestasiAges = Array.from(new Set(prestasiClasses.map((c) => c.ageGroup)));
  const availablePrestasiTypes = Array.from(new Set(prestasiClasses.map((c) => c.poomsaeType)));
  const filteredPrestasiClasses = prestasiClasses.filter((cls) => {
    if (prestasiAgeFilter !== 'ALL' && cls.ageGroup !== prestasiAgeFilter) return false;
    if (prestasiGenderFilter !== 'ALL' && cls.gender !== prestasiGenderFilter) return false;
    if (prestasiTypeFilter !== 'ALL' && cls.poomsaeType !== prestasiTypeFilter) return false;
    return true;
  });
  const totalFilteredPrestasiAthletes = filteredPrestasiClasses.reduce(
    (sum, cls) => sum + cls.athletes.length,
    0
  );

  // Active match for Match Console
  const currentArenaMatch = matches.find(m => m.arena_code === selectedArenaConsole && m.is_current) ||
                            matches.find(m => m.arena_code === selectedArenaConsole);

  return (
    <AdminLayout role="admin" title="Pusat Kendali Turnamen: PBTI Poomsae & Speed Kicking">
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
                  variant="outline" 
                  size="sm" 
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
                            ? currentArenaMatch.final_score.toFixed(3)
                            : (currentArenaMatch.speed_kick_total_points ? `${currentArenaMatch.speed_kick_total_points} Pts` : '-')}
                        </div>
                      </div>
                    </div>

                    {/* YouTube Video Preview */}
                    {(() => {
                      const liveAth =
                        athletes.find((a) => a.id === currentArenaMatch.athlete_id) ||
                        currentArenaMatch.athlete;
                      const isForm2Active =
                        currentArenaMatch.category_type !== 'speed_kick' &&
                        currentArenaMatch.active_form === 2;
                      const previewUrl = isForm2Active
                        ? liveAth?.youtube_url_2 || liveAth?.youtube_url || null
                        : liveAth?.youtube_url || null;
                      return (
                        <div>
                          <span className="text-xs font-bold text-gray-700 flex items-center gap-1.5 mb-1.5">
                            <Video className="w-3.5 h-3.5 text-red-600" /> Video Rekaman YouTube
                            {currentArenaMatch.category_type !== 'speed_kick' &&
                              currentArenaMatch.forms_count === 2 && (
                                <Badge variant="outline" className="text-[10px] ml-1">
                                  Form {currentArenaMatch.active_form === 2 ? 2 : 1}
                                </Badge>
                              )}
                          </span>
                          <div className="w-full h-56 bg-black rounded-xl overflow-hidden flex items-center justify-center">
                            {previewUrl ? (
                              <iframe
                                key={`${currentArenaMatch.id}-f${currentArenaMatch.active_form}-${previewUrl}`}
                                className="w-full h-full"
                                src={getYouTubeEmbedUrl(previewUrl) || ''}
                                title="Video Atlet"
                                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                                allowFullScreen
                              />
                            ) : (
                              <span className="text-gray-400 text-xs">Link YouTube belum tersedia</span>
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
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Tendangan Badan (Momtong)</label>
                      <Input 
                        type="number" 
                        step="0.5" 
                        value={settingsForm.speed_kick_body_point} 
                        onChange={e => setSettingsForm({ ...settingsForm, speed_kick_body_point: parseFloat(e.target.value) })} 
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Tendangan Kepala (Eolgul)</label>
                      <Input 
                        type="number" 
                        step="0.5" 
                        value={settingsForm.speed_kick_head_point} 
                        onChange={e => setSettingsForm({ ...settingsForm, speed_kick_head_point: parseFloat(e.target.value) })} 
                        className="text-xs"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-gray-700 mb-1">Poin Kepala Putar (Dwi Chagi)</label>
                      <Input 
                        type="number" 
                        step="0.5" 
                        value={settingsForm.speed_kick_spin_head_point} 
                        onChange={e => setSettingsForm({ ...settingsForm, speed_kick_spin_head_point: parseFloat(e.target.value) })} 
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
        {/* TAB 3: DATA & VERIFIKASI ATLET */}
        {/* ============================================================ */}
        {activeTab === 'verifikasi' && (
          <div className="space-y-6">
            {/* Header Toolbar + Cabang Lomba Filter */}
            <div className="flex flex-wrap items-center justify-between gap-3 bg-white p-4 rounded-2xl border border-gray-200">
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
                <Button 
                  variant="outline" 
                  size="sm" 
                  onClick={() => setIsImportOpen(true)}
                  className="text-xs font-bold gap-1.5 border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                >
                  <FileSpreadsheet className="w-4 h-4 text-emerald-600" /> Import Peserta dari Excel (.xlsx)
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

            {/* Athlete Registration Form */}
            <Card>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <CardTitle className="text-sm">Pendaftaran Atlet Baru — Cabang Poomsae & Speed Kicking</CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      {activeFormBranch === 'speed_kick'
                        ? 'Mode Speed Kicking aktif (khusus Individu, tanpa Tingkatan) — daftar atlet di bawah otomatis tersaring ke cabang Speed Kicking.'
                        : 'Pilih cabang lomba yang diikuti atlet (Poomsae mendukung Individu/Pair & Tingkatan Pemula/Prestasi; daftar atlet otomatis tersinkronisasi).'}
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1.5 bg-gray-100 p-1 rounded-xl">
                    <button
                      type="button"
                      onClick={() => handleSelectVerifikasiBranch('poomsae')}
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
                      onClick={() => handleSelectVerifikasiBranch('speed_kick')}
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
                    <div className="sm:col-span-2">
                      <label className="block font-bold text-[#C8102E] mb-1">
                        Tautan Video YouTube 2 (Poomsae Form 2 — Prestasi)
                      </label>
                      <Input
                        placeholder="https://youtube.com/watch?v=... (Gerakan ke-2)"
                        value={newAthlete.youtube_url_2}
                        onChange={e => setNewAthlete({ ...newAthlete, youtube_url_2: e.target.value })}
                        className="text-xs h-9 border-red-200 bg-red-50/20"
                      />
                    </div>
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

            {/* Athletes Table (Kolom & data otomatis menyesuaikan cabang aktif) */}
            <Card>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-gray-200 bg-gray-50 text-gray-600 font-bold uppercase text-[10px]">
                      <th className="py-3 px-3">#</th>
                      <th className="py-3 px-3">Nama Atlet</th>
                      {athleteBranchFilter === 'speed_kick' ? (
                        <>
                          <th className="py-3 px-3">Kelompok Usia</th>
                          <th className="py-3 px-3">Gender</th>
                          <th className="py-3 px-3">Sabuk</th>
                        </>
                      ) : (
                        <>
                          <th className="py-3 px-3">
                            {athleteBranchFilter === 'poomsae' ? 'Tipe Poomsae & Kelas' : 'Cabang & Kelas'}
                          </th>
                          <th className="py-3 px-3">
                            {athleteBranchFilter === 'poomsae' ? 'Tingkatan & Partisipasi' : 'Tingkatan'}
                          </th>
                        </>
                      )}
                      <th className="py-3 px-3">Kontingen</th>
                      <th className="py-3 px-3">Tautan YouTube</th>
                      <th className="py-3 px-3 text-center">Status</th>
                      <th className="py-3 px-3 text-center">Aksi Verifikasi</th>
                      <th className="py-3 px-3 text-center">Antrean Lapangan</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {filteredAthletes.map((a, idx) => {
                      const isSpeedKick = isSpeedKickEntry(a);
                      const isPoomsaePrestasi =
                        !isSpeedKick && (a.level === 'prestasi' || a.category_type === 'prestasi');
                      return (
                      <tr key={a.id} className="hover:bg-gray-50/70">
                        <td className="py-3 px-3 font-semibold text-gray-500">{idx + 1}</td>
                        <td className="py-3 px-3">
                          <div className="font-bold text-gray-900">{a.name}</div>
                          {!isSpeedKick && a.athlete2_name && (
                            <div className="text-[11px] font-semibold text-rose-600">
                              & {a.athlete2_name} <span className="text-[9px] bg-rose-50 px-1 rounded">(Pair)</span>
                            </div>
                          )}
                          {athleteBranchFilter !== 'speed_kick' && (
                            <div className="text-[10px] text-gray-500 mt-0.5">
                              {[a.age_group, a.gender, a.dan_level].filter(Boolean).join(' • ')}
                            </div>
                          )}
                        </td>
                        {athleteBranchFilter === 'speed_kick' ? (
                          <>
                            <td className="py-3 px-3 font-semibold text-gray-800">{a.age_group || '-'}</td>
                            <td className="py-3 px-3 text-gray-700">{a.gender || '-'}</td>
                            <td className="py-3 px-3 text-gray-700">{a.dan_level || '-'}</td>
                          </>
                        ) : (
                          <>
                            <td className="py-3 px-3">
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
                                  <span className="text-[10px] text-gray-600 font-medium">
                                    {isSpeedKick
                                      ? formatSpeedKickCategoryName(a.age_group, a.gender)
                                      : a.category_name}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              {isSpeedKick ? (
                                <span className="text-gray-400">—</span>
                              ) : (
                                <div className="flex flex-col items-start gap-1">
                                  <Badge variant="secondary" className="text-[10px] uppercase">
                                    {a.level || (a.category_type === 'festival' ? 'pemula' : 'prestasi')}
                                  </Badge>
                                  <span className="text-[10px] text-gray-500 uppercase">{a.participation_type}</span>
                                </div>
                              )}
                            </td>
                          </>
                        )}
                        <td className="py-3 px-3 text-gray-600">{a.contingent} ({a.province})</td>
                        <td className="py-3 px-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center gap-1.5">
                              {isPoomsaePrestasi && (
                                <span className="text-[10px] font-black text-gray-500 w-5 shrink-0">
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
                                className="text-[11px] h-7 w-48 font-mono"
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
                                  placeholder="Link YouTube Form 2..."
                                  className="text-[11px] h-7 w-48 font-mono border-red-200 bg-red-50/20"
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
                            )}
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <Badge variant={a.verification_status === 'terverifikasi' ? 'success' : a.verification_status === 'ditolak' ? 'destructive' : 'warning'} className="text-[10px]">
                            {a.verification_status}
                          </Badge>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1 flex-wrap">
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => handleVerifyAthlete(a.id, 'terverifikasi')}
                              className="h-7 text-[10px] text-emerald-700 hover:bg-emerald-50 border-emerald-300"
                            >
                              Setujui
                            </Button>
                            <Button 
                              size="sm" 
                              variant="outline" 
                              onClick={() => handleVerifyAthlete(a.id, 'ditolak')}
                              className="h-7 text-[10px] text-amber-700 hover:bg-amber-50 border-amber-300"
                            >
                              Tolak
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => handleOpenEditAthlete(a)}
                              title={`Edit data atlet ${a.name}`}
                              className="h-7 px-2 text-[10px] text-blue-700 hover:bg-blue-50 border-blue-300 gap-1"
                            >
                              <Edit className="w-3 h-3" />
                              <span>Edit</span>
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => setAthleteToDelete(a)}
                              title={`Hapus data atlet ${a.name}`}
                              className="h-7 px-2 text-[10px] text-rose-700 hover:bg-rose-50 border-rose-300 gap-1"
                            >
                              <Trash2 className="w-3 h-3" />
                              <span>Hapus</span>
                            </Button>
                          </div>
                        </td>
                        <td className="py-3 px-3 text-center">
                          <div className="flex items-center justify-center gap-1.5">
                            <select
                              value={
                                selectedQueueArena[a.id] && activeArenas.includes(selectedQueueArena[a.id])
                                  ? selectedQueueArena[a.id]
                                  : isSpeedKick && activeArenas.includes('C')
                                    ? 'C'
                                    : activeArenas[0]
                              }
                              onChange={(e) => setSelectedQueueArena({ ...selectedQueueArena, [a.id]: e.target.value as ArenaCode })}
                              className="h-7 text-[11px] font-bold rounded border border-gray-200 px-1 bg-white"
                            >
                              {activeArenas.map((ar) => (
                                <option key={ar} value={ar}>Lap {ar}</option>
                              ))}
                            </select>
                            <Button
                              size="sm"
                              disabled={a.verification_status === 'ditolak'}
                              onClick={() => {
                                const targetArena =
                                  selectedQueueArena[a.id] && activeArenas.includes(selectedQueueArena[a.id])
                                    ? selectedQueueArena[a.id]
                                    : isSpeedKick && activeArenas.includes('C')
                                      ? 'C'
                                      : activeArenas[0];
                                handleQueueAthlete(a, targetArena);
                              }}
                              className="h-7 text-[10px] font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white"
                            >
                              + Antrekan
                            </Button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                    {filteredAthletes.length === 0 && (
                      <tr>
                        <td colSpan={athleteBranchFilter === 'speed_kick' ? 10 : 9} className="py-8 text-center text-gray-500 text-xs">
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
                        <div className="sm:col-span-2">
                          <label className="block font-bold text-gray-700 mb-1">
                            Tautan Video YouTube 2 (Poomsae Form 2 — Opsional)
                          </label>
                          <Input
                            value={editingAthlete.youtube_url_2 || ''}
                            onChange={(e) => setEditingAthlete({ ...editingAthlete, youtube_url_2: e.target.value })}
                            placeholder="https://www.youtube.com/watch?v=..."
                            className="text-xs h-9 font-mono"
                          />
                        </div>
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
                          onChange={e => setNewJudge({ ...newJudge, position: e.target.value as any })}
                          className="w-full h-9 rounded-lg border border-gray-200 px-2.5 bg-white text-xs font-bold"
                        >
                          <option value="J1">Juri 1 (J1)</option>
                          <option value="J2">Juri 2 (J2)</option>
                          <option value="J3">Juri 3 (J3)</option>
                          <option value="J4">Juri 4 (J4)</option>
                          <option value="J5">Juri 5 (J5)</option>
                          <option value="cadangan">Juri Cadangan</option>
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
                          onChange={e => setNewUser({ ...newUser, role: e.target.value as any })}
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
                            {j.position}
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
            {/* Bagan Prestasi Dikelompokkan: Kelompok Usia • Jenis Kelamin • Tipe Poomsae */}
            <Card className="border-t-4 border-t-[#C8102E]">
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <CardTitle className="text-base flex items-center gap-2">
                      <Trophy className="w-5 h-5 text-[#C8102E]" />
                      Bagan Prestasi Poomsae (Kelompok Usia • Jenis Kelamin • Tipe Poomsae)
                    </CardTitle>
                    <CardDescription className="text-xs mt-0.5">
                      Atlet Poomsae Prestasi otomatis dikelompokkan per kelas berdasarkan Kelompok Usia, Jenis Kelamin, dan Tipe Poomsae (Recognized/Freestyle • Individu/Pair). Kelas ≤8 atlet langsung Final; &gt;8 atlet melalui Penyisihan → Top 8 Final.
                    </CardDescription>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="outline" className="bg-red-50 border-red-200 text-[#C8102E] text-xs font-black px-2.5 py-1">
                      {filteredPrestasiClasses.length} Kelas • {totalFilteredPrestasiAthletes} Atlet
                    </Badge>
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
                {/* Filter Bar: Kelompok Usia, Jenis Kelamin, Tipe Poomsae */}
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 bg-gray-50 p-3 rounded-2xl border border-gray-200 text-xs">
                  <div>
                    <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                      1. Kelompok Usia
                    </label>
                    <select
                      value={prestasiAgeFilter}
                      onChange={(e) => setPrestasiAgeFilter(e.target.value)}
                      className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                    >
                      <option value="ALL">Semua Kelompok Usia ({availablePrestasiAges.length})</option>
                      {availablePrestasiAges.map((age) => (
                        <option key={age} value={age}>
                          {age}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                      2. Jenis Kelamin
                    </label>
                    <select
                      value={prestasiGenderFilter}
                      onChange={(e) =>
                        setPrestasiGenderFilter(e.target.value as 'ALL' | 'Putra' | 'Putri' | 'Campuran')
                      }
                      className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                    >
                      <option value="ALL">Semua Jenis Kelamin</option>
                      <option value="Putra">Putra</option>
                      <option value="Putri">Putri</option>
                      <option value="Campuran">Campuran (Pair)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                      3. Tipe Poomsae
                    </label>
                    <select
                      value={prestasiTypeFilter}
                      onChange={(e) =>
                        setPrestasiTypeFilter(e.target.value as 'ALL' | PoomsaeTypeLabel)
                      }
                      className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                    >
                      <option value="ALL">Semua Tipe Poomsae ({availablePrestasiTypes.length})</option>
                      <option value="Recognized Individu">Recognized Individu</option>
                      <option value="Recognized Pair">Recognized Pair</option>
                      <option value="Freestyle Individu">Freestyle Individu</option>
                      <option value="Freestyle Pair">Freestyle Pair</option>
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
                        setPrestasiTypeFilter('ALL');
                      }}
                      className="w-full h-9 text-xs font-bold bg-white"
                    >
                      <Filter className="w-3.5 h-3.5 mr-1.5" /> Reset Filter Bagan
                    </Button>
                  </div>
                </div>

                {/* Grouped Prestasi Bracket Cards */}
                {filteredPrestasiClasses.length === 0 ? (
                  <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50/70 space-y-2">
                    <p className="text-sm font-bold text-gray-700">
                      Belum ada atlet Poomsae Prestasi yang sesuai dengan filter bagan ini.
                    </p>
                    <p className="text-xs text-gray-500">
                      Tambahkan atau impor peserta Poomsae berlevel Prestasi melalui Tab 3 (Data &amp; Verifikasi Atlet).
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                    {filteredPrestasiClasses.map((cls) => {
                      const chosenArena = selectedPrestasiArena[cls.key] || 'A';
                      const classLabel = cls.className.slice(0, 120);
                      const classAthleteIds = new Set(cls.athletes.map((a) => a.id));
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

                      return (
                        <div
                          key={cls.key}
                          className="rounded-2xl border border-gray-200 bg-white shadow-xs overflow-hidden flex flex-col"
                        >
                          {/* Class Header */}
                          <div className="p-3.5 bg-gradient-to-r from-gray-50 to-white border-b border-gray-100 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Badge className="bg-slate-900 text-white text-[10px] font-black uppercase">
                                  {cls.ageGroup}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-black uppercase ${
                                    cls.gender === 'Putra'
                                      ? 'border-blue-200 bg-blue-50 text-blue-800'
                                      : cls.gender === 'Putri'
                                        ? 'border-pink-200 bg-pink-50 text-pink-800'
                                        : 'border-purple-200 bg-purple-50 text-purple-800'
                                  }`}
                                >
                                  {cls.gender}
                                </Badge>
                                <Badge
                                  variant="outline"
                                  className={`text-[10px] font-black uppercase ${
                                    cls.poomsaeStyle === 'Freestyle'
                                      ? 'border-amber-300 bg-amber-50 text-amber-900'
                                      : 'border-red-200 bg-red-50 text-[#C8102E]'
                                  }`}
                                >
                                  {cls.poomsaeType}
                                </Badge>
                              </div>

                              <Badge
                                variant="outline"
                                className={`text-[10px] font-black ${
                                  cls.isDirectFinal
                                    ? 'border-emerald-300 bg-emerald-50 text-emerald-800'
                                    : 'border-amber-300 bg-amber-50 text-amber-900'
                                }`}
                              >
                                {cls.isDirectFinal
                                  ? `Langsung Final (${cls.athletes.length} Atlet)`
                                  : `Penyisihan → Top 8 (${cls.athletes.length} Atlet)`}
                              </Badge>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-500">
                              <span className="font-bold text-gray-800">{cls.className}</span>
                              <span className="font-semibold">
                                Terjadwal: {scheduledCount}/{cls.athletes.length}
                              </span>
                            </div>
                          </div>

                          {/* Athlete Roster */}
                          <div className="p-3 space-y-1.5 max-h-56 overflow-y-auto flex-1">
                            {cls.athletes.map((ath, idx) => (
                              <div
                                key={ath.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-gray-50 border border-gray-100 text-xs"
                              >
                                <div className="flex items-center gap-2.5 min-w-0">
                                  <span className="w-5 h-5 rounded-md bg-white border border-gray-200 text-[10px] font-black text-gray-700 flex items-center justify-center shrink-0">
                                    {idx + 1}
                                  </span>
                                  <div className="min-w-0">
                                    <div className="font-bold text-gray-900 truncate">
                                      {ath.name}
                                      {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                    </div>
                                    <div className="text-[10px] text-gray-500 truncate">
                                      {ath.contingent} • {ath.dan_level}
                                    </div>
                                  </div>
                                </div>
                                <Badge
                                  variant="outline"
                                  className={`text-[9px] shrink-0 uppercase ${
                                    ath.verification_status === 'terverifikasi'
                                      ? 'border-emerald-200 bg-emerald-50 text-emerald-700'
                                      : 'border-amber-200 bg-amber-50 text-amber-700'
                                  }`}
                                >
                                  {ath.verification_status}
                                </Badge>
                              </div>
                            ))}
                          </div>

                          {/* Class Schedule & Cut-Off Footer */}
                          <div className="p-3 bg-gray-50 border-t border-gray-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-1.5">
                              <select
                                value={chosenArena}
                                onChange={(e) =>
                                  setSelectedPrestasiArena((prev) => ({
                                    ...prev,
                                    [cls.key]: e.target.value as ArenaCode,
                                  }))
                                }
                                className="h-8 rounded-lg border border-gray-200 bg-white px-2 text-xs font-bold text-gray-800"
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
                            </div>

                            {completedPrelimCount > 0 && (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => handleRunCutoffForClass(cls)}
                                className="h-8 text-xs font-bold border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                              >
                                <Award className="w-3.5 h-3.5 mr-1" /> Cut-Off Top 8 ({completedPrelimCount})
                              </Button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </CardContent>
            </Card>

            <Card className="border-t-4 border-t-amber-500">
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2">
                  <GitBranch className="w-5 h-5 text-amber-500" />
                  Otomatisasi Cut-Off Final & Pengelompokan Pemula
                </CardTitle>
                <CardDescription className="text-xs">
                  Sesuai spesifikasi WT: Cut-Off diproses terpisah untuk setiap kelas Prestasi (Usia • Gender • Tipe Poomsae) agar tidak tercampur, lalu Top 8 diurutkan dari nilai terkecil ke terbesar.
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

                {/* Pemula Grouping Section */}
                <div className="p-4 bg-emerald-50 rounded-2xl border border-emerald-200 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h4 className="font-black text-sm text-emerald-950">Pengelompokan Otomatis Kategori Pemula (Pool 3 Orang)</h4>
                      <p className="text-xs text-emerald-800 mt-0.5">
                        Sesuai spesifikasi, atlet Festival/Pemula dikelompokkan per 3 orang. Semua atlet dalam grup berhak memperoleh medali (Emas, Perak, Perunggu).
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        onClick={handleGeneratePemulaPools}
                        className="text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white"
                      >
                        <Users className="w-4 h-4 mr-1.5" /> Bentuk Pool Pemula
                      </Button>
                    </div>
                  </div>

                  {pemulaGroups.length > 0 && (
                    <div className="space-y-4 pt-2 border-t border-emerald-200">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-emerald-900">
                          Terbentuk {pemulaGroups.length} Pool Grup:
                        </span>
                        <div className="flex items-center gap-2">
                          <span className="text-xs text-emerald-800 font-medium">Jadwalkan ke:</span>
                          {activeArenas.map(ar => (
                            <Button
                              key={ar}
                              size="sm"
                              variant="outline"
                              onClick={() => handleSchedulePemulaPools(ar)}
                              className="h-7 text-xs font-bold bg-white text-emerald-900 border-emerald-300 hover:bg-emerald-100"
                            >
                              Lap {ar}
                            </Button>
                          ))}
                        </div>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {pemulaGroups.map((grp, gIdx) => (
                          <div key={gIdx} className="bg-white rounded-xl p-3 border border-emerald-100 shadow-xs space-y-2">
                            <div className="font-black text-xs text-emerald-900 pb-1 border-b border-gray-100 flex items-center justify-between">
                              <span>{grp.groupName}</span>
                              <Badge variant="outline" className="text-[9px] bg-emerald-50 text-emerald-700 border-emerald-200">
                                {grp.athletes.length} Atlet
                              </Badge>
                            </div>
                            <div className="space-y-1.5 text-xs">
                              {grp.athletes.map((ath, aIdx) => {
                                const medalInfo = determinePemulaMedal(aIdx + 1);
                                return (
                                  <div key={ath.id} className="flex items-center justify-between bg-gray-50 p-1.5 rounded-lg">
                                    <div className="min-w-0 pr-2">
                                      <div className="font-bold text-gray-900 truncate">{ath.name}</div>
                                      <div className="text-[10px] text-gray-500 truncate">{ath.contingent}</div>
                                    </div>
                                    <span className={`text-[10px] font-black px-2 py-0.5 rounded border shrink-0 ${medalInfo.color}`}>
                                      {medalInfo.medal}
                                    </span>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* ============================================================ */}
        {/* TAB 6: KLASEMEN & REKAPITULASI */}
        {/* ============================================================ */}
        {activeTab === 'rekap' && (() => {
          const scoredMatches = [...matches]
            .filter(m => (m.final_score ?? 0) > 0 || (m.speed_kick_total_points ?? 0) > 0 || m.status === 'selesai')
            .sort((a, b) => (b.final_score ?? 0) - (a.final_score ?? 0));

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
                        Peringkat atlet terkini, cetak lembar nilai resmi bertanda tangan, dan ekspor CSV/Excel.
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
                          <th className="py-2.5 px-3 text-center">Form 1</th>
                          <th className="py-2.5 px-3 text-center">Form 2</th>
                          <th className="py-2.5 px-3 text-center">Skor Akhir</th>
                          <th className="py-2.5 px-3 text-center">Medali</th>
                          <th className="py-2.5 px-3 text-center">Aksi</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {scoredMatches.map((m, idx) => (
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
                            <td className="py-3 px-3 text-center font-mono">
                              {m.form1_final_score !== null && m.form1_final_score !== undefined ? m.form1_final_score.toFixed(3) : '-'}
                            </td>
                            <td className="py-3 px-3 text-center font-mono">
                              {m.form2_final_score !== null && m.form2_final_score !== undefined ? m.form2_final_score.toFixed(3) : '-'}
                            </td>
                            <td className="py-3 px-3 text-center font-mono font-black text-sm text-[#C8102E]">
                              {m.final_score !== null && m.final_score !== undefined ? m.final_score.toFixed(3) : '-'}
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
                        ))}
                        {scoredMatches.length === 0 && (
                          <tr>
                            <td colSpan={9} className="py-8 text-center text-gray-400 italic">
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
                  ? scoreToClear.final_score.toFixed(3)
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
                    <option value="cadangan">Juri Cadangan</option>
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
