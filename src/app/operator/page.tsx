'use client';

import React, { useState, useEffect } from 'react';
import {
  Play,
  CheckCircle,
  SkipForward,
  Shield,
  Award,
  Users,
  Database,
  Trophy,
  Search,
  Filter,
  Calendar,
  Zap,
  UserCheck,
  ListChecks,
  Radio,
} from 'lucide-react';
import { AdminLayout } from '@/components/shared/admin-layout';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Athlete, Match, TournamentSettings } from '@/types/database';
import { dbService } from '@/lib/db-service';
import { getRoleSession } from '@/lib/session';
import {
  processCutoffAndGenerateFinals,
  processCutoffByPrestasiClass,
  groupPrestasiAthletes,
  groupPemulaAthletes,
  groupSpeedKickAthletes,
  getPoomsaeStyle,
  determinePemulaMedal,
  type PrestasiBracketClass,
  type SpeedKickBracketClass,
  type PoomsaeTypeLabel,
} from '@/lib/bracket-logic';
import { useFirebaseAuth } from '@/components/shared/firebase-provider';
import { getActiveArenaCodes, type ArenaCode } from '@/lib/utils';

type BracketSubTab = 'prestasi' | 'pemula' | 'speed_kick' | 'atlet';

function cleanIdPart(raw: string): string {
  return raw.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40) || 'item';
}

function createOperatorMatch(
  ath: Athlete,
  arena: ArenaCode,
  matchNumber: number,
  defaultFormsCount: number,
  options: {
    round: 'penyisihan' | 'final' | 'grup';
    groupName?: string;
    notes?: string;
    indexOffset?: number;
  }
): Match {
  const nowIso = new Date().toISOString();
  const isSpeedKick = ath.category_type === 'speed_kick';
  const isFreestyle = !isSpeedKick && getPoomsaeStyle(ath.category_name) === 'Freestyle';
  const formsCount: 1 | 2 = isSpeedKick || isFreestyle ? 1 : defaultFormsCount === 2 ? 2 : 1;
  const poomsae1 = isSpeedKick
    ? 'Speed Kicking 60 Detik'
    : isFreestyle
      ? 'Freestyle Poomsae'
      : ath.level === 'pemula'
        ? 'Taegeuk 1 Jang'
        : 'Koryo';
  const poomsae2 =
    formsCount === 2 ? (ath.level === 'pemula' ? 'Taegeuk 2 Jang' : 'Taegeuk 8 Jang') : undefined;

  return {
    id: `match-op-${Date.now()}-${options.indexOffset ?? 0}-${cleanIdPart(ath.id)}`,
    match_number: matchNumber,
    arena_code: arena,
    athlete_id: ath.id,
    athlete: ath,
    category_name: (ath.category_name || options.groupName || ath.name).slice(0, 160),
    category_type: ath.category_type,
    level: ath.level,
    participation_type: ath.participation_type,
    round: options.round,
    group_name: options.groupName ? options.groupName.slice(0, 120) : undefined,
    forms_count: formsCount,
    poomsae_1: poomsae1.slice(0, 120),
    poomsae_2: poomsae2 ? poomsae2.slice(0, 120) : undefined,
    active_form: 1,
    status: 'menunggu',
    is_current: false,
    operator_notes: (options.notes || `Eksekusi Operator Lapangan ${arena}`).slice(0, 300),
    final_score: null,
    scores: { form1_scores: {}, form2_scores: {} },
    started_at: null,
    completed_at: null,
    created_at: nowIso,
    updated_at: nowIso,
  };
}

export default function OperatorPage() {
  const { isStaffCloudSynced, authLoading, signInWithGoogle } = useFirebaseAuth();
  const [selectedArena, setSelectedArena] = useState<ArenaCode>('A');
  const [bracketSubTab, setBracketSubTab] = useState<BracketSubTab>('prestasi');

  const [allMatches, setAllMatches] = useState<Match[]>([]);
  const [athletes, setAthletes] = useState<Athlete[]>([]);
  const [settings, setSettings] = useState<TournamentSettings>(dbService.getSettings());
  const [alertMsg, setAlertMsg] = useState<string>('');

  // Queue filters
  const [queueSearch, setQueueSearch] = useState('');
  const [queueStatusFilter, setQueueStatusFilter] = useState<'all' | 'pending' | 'selesai'>('all');

  // Prestasi bracket filters
  const [prestasiAgeFilter, setPrestasiAgeFilter] = useState<string>('ALL');
  const [prestasiGenderFilter, setPrestasiGenderFilter] = useState<'ALL' | 'Putra' | 'Putri' | 'Campuran'>('ALL');
  const [prestasiTypeFilter, setPrestasiTypeFilter] = useState<'ALL' | PoomsaeTypeLabel>('ALL');

  // Direct athlete picker filters
  const [athleteSearch, setAthleteSearch] = useState('');
  const [athleteBranchFilter, setAthleteBranchFilter] = useState<'all' | 'poomsae' | 'speed_kick'>('all');

  // Sync with operator session on mount
  useEffect(() => {
    const sess = getRoleSession('operator');
    if (sess?.arena && (sess.arena === 'A' || sess.arena === 'B' || sess.arena === 'C' || sess.arena === 'D')) {
      const target = sess.arena;
      queueMicrotask(() => setSelectedArena(target));
    }
  }, []);

  // Subscribe to real-time updates from dbService (synced with Firestore)
  useEffect(() => {
    const updateLocalState = () => {
      const latestSettings = dbService.getSettings();
      setAllMatches(dbService.getMatches('ALL'));
      setAthletes(dbService.getAthletes());
      setSettings(latestSettings);
      const validArenas = getActiveArenaCodes(latestSettings.arena_count);
      setSelectedArena((prev) => (validArenas.includes(prev) ? prev : validArenas[0]));
    };

    updateLocalState();
    const unsubscribe = dbService.subscribe(updateLocalState);
    return () => unsubscribe();
  }, []);

  const activeArenas = getActiveArenaCodes(settings.arena_count);
  const matches = allMatches.filter((m) => m.arena_code === selectedArena);
  const currentMatch =
    matches
      .filter((m) => m.is_current)
      .sort((a, b) => (b.updated_at || '').localeCompare(a.updated_at || ''))[0] ||
    matches.find((m) => m.status === 'aktif');

  const currentMatchId = currentMatch?.id;
  useEffect(() => {
    if (!currentMatchId) return;
    const unsubDoc = dbService.watchMatchRealtime(currentMatchId);
    return () => unsubDoc();
  }, [currentMatchId]);

  const getNextMatchNumber = (arena: ArenaCode): number => {
    const baseNumber = arena === 'A' ? 100 : arena === 'B' ? 200 : arena === 'C' ? 300 : 400;
    const arenaList = allMatches.filter((m) => m.arena_code === arena);
    return arenaList.reduce((max, m) => Math.max(max, m.match_number), baseNumber);
  };

  const buildMatchForAthlete = (
    ath: Athlete,
    arena: ArenaCode,
    matchNumber: number,
    options: {
      round: 'penyisihan' | 'final' | 'grup';
      groupName?: string;
      notes?: string;
      indexOffset?: number;
    }
  ): Match => createOperatorMatch(ath, arena, matchNumber, settings.forms_count, options);

  // Send existing queued match to Judge Console (stays on Operator page)
  const handleSelectMatchForJudging = (id: string) => {
    dbService.setActiveMatch(id, selectedArena);
    const picked = matches.find((m) => m.id === id);
    setAlertMsg(
      `Atlet "${picked?.athlete?.name || 'Terpilih'}" (Partai #${picked?.match_number || '-'}) otomatis tampil & siap dinilai di Console Wasit Lapangan ${selectedArena}!`
    );
  };

  // Send any athlete (from bracket or direct list) directly to Judge Console (stays on Operator page)
  const handleSendAthleteToJudges = (
    ath: Athlete,
    context?: {
      round?: 'penyisihan' | 'final' | 'grup';
      groupName?: string;
    }
  ) => {
    const targetRound: 'penyisihan' | 'final' | 'grup' =
      context?.round || (ath.level === 'pemula' || ath.category_type === 'speed_kick' ? 'final' : 'penyisihan');

    const existingMatch = matches.find(
      (m) =>
        m.athlete_id === ath.id &&
        m.status !== 'selesai' &&
        m.status !== 'dibatalkan' &&
        (!context?.groupName || m.group_name === context.groupName.slice(0, 120))
    );

    if (existingMatch) {
      dbService.setActiveMatch(existingMatch.id, selectedArena);
      setAlertMsg(
        `Atlet "${ath.name}" (Partai #${existingMatch.match_number}) otomatis tampil & dinilai di Console Wasit Lapangan ${selectedArena}.`
      );
      return;
    }

    const nextNum = getNextMatchNumber(selectedArena) + 1;
    const newMatch = buildMatchForAthlete(ath, selectedArena, nextNum, {
      round: targetRound,
      groupName: context?.groupName,
      notes: context?.groupName
        ? `Dipilih Operator (${context.groupName})`
        : `Dipilih Langsung oleh Operator Lapangan ${selectedArena}`,
    });

    dbService.addMatches([newMatch]);
    dbService.setActiveMatch(newMatch.id, selectedArena);
    setAlertMsg(
      `Atlet "${ath.name}" (Partai #${nextNum}) otomatis tampil beserta videonya di Console Penilaian Wasit Lapangan ${selectedArena}.`
    );
  };

  // Add a single athlete to selectedArena queue without changing current active match
  const handleQueueSingleAthlete = (ath: Athlete) => {
    const existingPending = matches.find(
      (m) => m.athlete_id === ath.id && m.status !== 'selesai' && m.status !== 'dibatalkan'
    );
    if (existingPending) {
      setAlertMsg(
        `Atlet "${ath.name}" sudah ada di antrean Partai #${existingPending.match_number} Lapangan ${selectedArena}.`
      );
      return;
    }
    const nextNum = getNextMatchNumber(selectedArena) + 1;
    const round: 'penyisihan' | 'final' =
      ath.level === 'pemula' || ath.category_type === 'speed_kick' ? 'final' : 'penyisihan';
    const newMatch = buildMatchForAthlete(ath, selectedArena, nextNum, {
      round,
      notes: `Dimasukkan ke Antrean Lapangan ${selectedArena}`,
    });
    dbService.addMatches([newMatch]);
    setAlertMsg(`Atlet "${ath.name}" ditambahkan ke antrean Partai #${nextNum} Lapangan ${selectedArena}.`);
  };

  // Execute a Prestasi Bracket Class onto selectedArena
  const handleExecutePrestasiClass = (cls: PrestasiBracketClass, activateFirst: boolean) => {
    const classLabel = cls.className.slice(0, 120);
    const existingByAthlete = new Map<string, Match>();
    matches
      .filter((m) => m.level === 'prestasi' && m.round === cls.initialRound && m.group_name === classLabel)
      .forEach((m) => existingByAthlete.set(m.athlete_id, m));

    let nextNum = getNextMatchNumber(selectedArena);
    const newMatches: Match[] = [];

    cls.athletes.forEach((ath, idx) => {
      if (existingByAthlete.has(ath.id)) return;
      nextNum++;
      newMatches.push(
        buildMatchForAthlete(ath, selectedArena, nextNum, {
          round: cls.initialRound,
          groupName: classLabel,
          notes: `Bagan Prestasi: ${cls.className}`,
          indexOffset: idx,
        })
      );
    });

    if (newMatches.length > 0) {
      dbService.addMatches(newMatches);
    }

    const firstTarget =
      newMatches[0] ||
      cls.athletes
        .map((a) => existingByAthlete.get(a.id))
        .find((m) => m && m.status !== 'selesai' && m.status !== 'dibatalkan');

    if (activateFirst && firstTarget) {
      dbService.setActiveMatch(firstTarget.id, selectedArena);
      setAlertMsg(
        `Bagan "${cls.className}" dieksekusi di Lapangan ${selectedArena}. Atlet pertama "${firstTarget.athlete?.name}" otomatis tampil di Console Wasit!`
      );
    } else if (newMatches.length > 0) {
      setAlertMsg(
        `Bagan "${cls.className}" (${newMatches.length} atlet) berhasil dimasukkan ke antrean Lapangan ${selectedArena}.`
      );
    } else {
      setAlertMsg(`Seluruh atlet pada bagan "${cls.className}" sudah terjadwal di Lapangan ${selectedArena}.`);
    }
  };

  // Execute a Pemula Pool of 3 onto selectedArena
  const handleExecutePemulaPool = (
    pool: { groupName: string; athletes: Athlete[] },
    activateFirst: boolean
  ) => {
    const groupLabel = pool.groupName.slice(0, 120);
    const existingByAthlete = new Map<string, Match>();
    matches
      .filter((m) => m.group_name === groupLabel)
      .forEach((m) => existingByAthlete.set(m.athlete_id, m));

    let nextNum = getNextMatchNumber(selectedArena);
    const newMatches: Match[] = [];

    pool.athletes.forEach((ath, idx) => {
      if (existingByAthlete.has(ath.id)) return;
      nextNum++;
      newMatches.push(
        buildMatchForAthlete(ath, selectedArena, nextNum, {
          round: 'final',
          groupName: groupLabel,
          notes: `${pool.groupName} - Perebutan Medali`,
          indexOffset: idx,
        })
      );
    });

    if (newMatches.length > 0) {
      dbService.addMatches(newMatches);
    }

    const firstTarget =
      newMatches[0] ||
      pool.athletes
        .map((a) => existingByAthlete.get(a.id))
        .find((m) => m && m.status !== 'selesai' && m.status !== 'dibatalkan');

    if (activateFirst && firstTarget) {
      dbService.setActiveMatch(firstTarget.id, selectedArena);
      setAlertMsg(
        `Pool "${pool.groupName}" dieksekusi di Lapangan ${selectedArena}. Atlet "${firstTarget.athlete?.name}" otomatis tampil di Console Wasit!`
      );
    } else if (newMatches.length > 0) {
      setAlertMsg(`Pool "${pool.groupName}" (${newMatches.length} atlet) ditambahkan ke Lapangan ${selectedArena}.`);
    } else {
      setAlertMsg(`Seluruh atlet pada "${pool.groupName}" sudah ada di Lapangan ${selectedArena}.`);
    }
  };

  // Execute a Speed Kicking Bracket Class onto selectedArena
  const handleExecuteSpeedKickClass = (cls: SpeedKickBracketClass, activateFirst: boolean) => {
    const classLabel = cls.className.slice(0, 120);
    const existingByAthlete = new Map<string, Match>();
    matches
      .filter((m) => m.category_type === 'speed_kick' && m.group_name === classLabel)
      .forEach((m) => existingByAthlete.set(m.athlete_id, m));

    let nextNum = getNextMatchNumber(selectedArena);
    const newMatches: Match[] = [];

    cls.athletes.forEach((ath, idx) => {
      if (existingByAthlete.has(ath.id)) return;
      nextNum++;
      newMatches.push(
        buildMatchForAthlete(ath, selectedArena, nextNum, {
          round: 'final',
          groupName: classLabel,
          notes: `Bagan ${cls.className}`,
          indexOffset: idx,
        })
      );
    });

    if (newMatches.length > 0) {
      dbService.addMatches(newMatches);
    }

    const firstTarget =
      newMatches[0] ||
      cls.athletes
        .map((a) => existingByAthlete.get(a.id))
        .find((m) => m && m.status !== 'selesai' && m.status !== 'dibatalkan');

    if (activateFirst && firstTarget) {
      dbService.setActiveMatch(firstTarget.id, selectedArena);
      setAlertMsg(
        `Bagan "${cls.className}" dieksekusi di Lapangan ${selectedArena}. Atlet "${firstTarget.athlete?.name}" otomatis tampil di Console Wasit!`
      );
    } else if (newMatches.length > 0) {
      setAlertMsg(`Bagan "${cls.className}" (${newMatches.length} atlet) ditambahkan ke Lapangan ${selectedArena}.`);
    } else {
      setAlertMsg(`Seluruh atlet pada "${cls.className}" sudah ada di Lapangan ${selectedArena}.`);
    }
  };

  // Mark current match finished and advance to next waiting match
  const handleFinishAndNext = () => {
    if (!currentMatch) return;
    dbService.updateMatchStatus(currentMatch.id, 'selesai');

    const currentIndex = matches.findIndex((m) => m.id === currentMatch.id);
    const nextWaiting =
      matches.slice(currentIndex + 1).find((m) => m.status !== 'selesai' && m.status !== 'dibatalkan') ||
      matches.find((m) => m.id !== currentMatch.id && m.status !== 'selesai' && m.status !== 'dibatalkan');

    if (nextWaiting) {
      dbService.setActiveMatch(nextWaiting.id, selectedArena);
      setAlertMsg(
        `Partai #${currentMatch.match_number} selesai! Otomatis menampilkan Partai #${nextWaiting.match_number} (${nextWaiting.athlete?.name}) di Console Wasit Lapangan ${selectedArena}.`
      );
    } else {
      setAlertMsg(
        `Partai #${currentMatch.match_number} selesai! Semua antrean partai di Lapangan ${selectedArena} telah tuntas.`
      );
    }
  };

  // Trigger 8 besar final bracket generation per Prestasi class in selectedArena
  const handleGenerateFinalBracket = () => {
    const arenaMatches = dbService.getMatches(selectedArena);
    const maxNum = arenaMatches.reduce((max, m) => Math.max(max, m.match_number), 200);
    const result = processCutoffByPrestasiClass(arenaMatches, settings, maxNum);

    if (result.advancedMatches.length === 0) {
      setAlertMsg('Belum ada partai penyisihan Prestasi dengan skor selesai di lapangan ini untuk menghasilkan 8 besar.');
      return;
    }

    dbService.addMatches(result.advancedMatches);
    setAlertMsg(
      `Cut-Off Selesai (${result.processedClasses.length} kelas bagan)! Berhasil menetapkan ${result.advancedMatches.length} atlet ke Babak Final Lapangan ${selectedArena} dengan urutan nilai terkecil ke terbesar.`
    );
  };

  // Trigger 8 besar Cut-Off for a specific Prestasi class
  const handleRunCutoffForClass = (cls: PrestasiBracketClass) => {
    const classAthleteIds = new Set(cls.athletes.map((a) => a.id));
    const classPrelimMatches = allMatches.filter(
      (m) =>
        classAthleteIds.has(m.athlete_id) &&
        m.level === 'prestasi' &&
        m.round === 'penyisihan' &&
        m.status === 'selesai' &&
        (m.final_score ?? 0) > 0
    );
    if (classPrelimMatches.length === 0) {
      setAlertMsg(`Belum ada partai penyisihan selesai untuk kelas "${cls.className}".`);
      return;
    }
    const maxNum = getNextMatchNumber(selectedArena);
    const result = processCutoffAndGenerateFinals(classPrelimMatches, settings, maxNum);
    const tagged = result.advancedMatches.map((fm) => ({
      ...fm,
      arena_code: selectedArena,
      group_name: cls.className.slice(0, 120),
    }));
    dbService.addMatches(tagged);
    setAlertMsg(
      `Cut-Off kelas "${cls.className}" selesai! ${tagged.length} atlet masuk Final di Lapangan ${selectedArena}.`
    );
  };

  // Bracket groupings
  const prestasiClasses = groupPrestasiAthletes(athletes);
  const availablePrestasiAges = Array.from(new Set(prestasiClasses.map((c) => c.ageGroup)));
  const filteredPrestasiClasses = prestasiClasses.filter((cls) => {
    if (prestasiAgeFilter !== 'ALL' && cls.ageGroup !== prestasiAgeFilter) return false;
    if (prestasiGenderFilter !== 'ALL' && cls.gender !== prestasiGenderFilter) return false;
    if (prestasiTypeFilter !== 'ALL' && cls.poomsaeType !== prestasiTypeFilter) return false;
    return true;
  });

  const pemulaPoomsaeAthletes = athletes.filter(
    (a) =>
      a.category_type !== 'speed_kick' &&
      (a.level === 'pemula' || a.category_type === 'festival') &&
      a.verification_status !== 'ditolak'
  );
  const pemulaPools = groupPemulaAthletes(pemulaPoomsaeAthletes);
  const speedKickClasses = groupSpeedKickAthletes(athletes);

  const filteredDirectAthletes = athletes.filter((a) => {
    if (a.verification_status === 'ditolak') return false;
    const isSK = a.category_type === 'speed_kick';
    if (athleteBranchFilter === 'poomsae' && isSK) return false;
    if (athleteBranchFilter === 'speed_kick' && !isSK) return false;
    const q = athleteSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      a.name.toLowerCase().includes(q) ||
      (a.athlete2_name && a.athlete2_name.toLowerCase().includes(q)) ||
      (a.contingent && a.contingent.toLowerCase().includes(q)) ||
      (a.category_name && a.category_name.toLowerCase().includes(q)) ||
      (a.age_group && a.age_group.toLowerCase().includes(q))
    );
  });

  // Filtered arena queue
  const filteredQueueMatches = matches.filter((m) => {
    if (queueStatusFilter === 'pending' && (m.status === 'selesai' || m.status === 'dibatalkan')) return false;
    if (queueStatusFilter === 'selesai' && m.status !== 'selesai') return false;
    const q = queueSearch.trim().toLowerCase();
    if (!q) return true;
    return (
      (m.athlete?.name || '').toLowerCase().includes(q) ||
      (m.athlete?.athlete2_name || '').toLowerCase().includes(q) ||
      (m.athlete?.contingent || '').toLowerCase().includes(q) ||
      (m.category_name || '').toLowerCase().includes(q) ||
      (m.group_name || '').toLowerCase().includes(q) ||
      String(m.match_number).includes(q)
    );
  });

  // Compact judge progress count for active match
  const requiredJudgeCount = settings.judges_per_session || 3;
  const judgesPositions = Array.from({ length: requiredJudgeCount }, (_, i) => `J${i + 1}`);
  const isCurrentSpeedKick = currentMatch?.category_type === 'speed_kick';
  const currentActiveForm = currentMatch?.active_form === 2 ? 2 : 1;
  const submittedJudgesCount = currentMatch
    ? judgesPositions.filter((pos) =>
        isCurrentSpeedKick
          ? Boolean(currentMatch.scores?.speed_kick_scores?.[pos])
          : currentActiveForm === 2
            ? Boolean(currentMatch.scores?.form2_scores?.[pos])
            : Boolean(currentMatch.scores?.form1_scores?.[pos])
      ).length
    : 0;

  return (
    <AdminLayout role="operator" title={`Operator Lapangan ${selectedArena} • Eksekusi Bagan & Pilih Atlet`}>
      <div className="space-y-5">
        {/* Firebase Multi-Device Cloud Sync Notice */}
        {!isStaffCloudSynced && (
          <div className="bg-amber-50 border border-amber-200 px-4 py-3 rounded-2xl flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs text-amber-900 font-semibold">
              <Database className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Perangkat ini belum terhubung ke Firebase Cloud. Login melalui halaman Masuk memakai Username &amp; PIN Operator/Admin (atau Google) agar seluruh perangkat tersinkron otomatis.
              </span>
            </div>
            <Button
              type="button"
              size="sm"
              disabled={authLoading}
              onClick={() => void signInWithGoogle()}
              className="h-8 text-xs font-bold bg-gray-900 hover:bg-black text-white shrink-0"
            >
              Login Google (Sync Firebase)
            </Button>
          </div>
        )}

        {/* Top Bar: Arena Selector + Compact Active Dispatch Status */}
        <div className="bg-white p-4 rounded-2xl border border-gray-200 shadow-xs space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-gray-500 uppercase mr-1">Lapangan Penilaian:</span>
              {activeArenas.map((code) => {
                const arenaPending = allMatches.filter(
                  (m) => m.arena_code === code && m.status !== 'selesai' && m.status !== 'dibatalkan'
                ).length;
                const arenaTotal = allMatches.filter((m) => m.arena_code === code).length;
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => setSelectedArena(code)}
                    className={`px-3.5 py-2 rounded-xl font-black text-xs transition-all cursor-pointer flex items-center gap-2 ${
                      selectedArena === code
                        ? 'bg-[#C8102E] text-white shadow-md'
                        : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                    }`}
                  >
                    <span>Lapangan {code}</span>
                    <span
                      className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
                        selectedArena === code ? 'bg-white/20 text-white' : 'bg-white text-gray-600'
                      }`}
                    >
                      {arenaPending}/{arenaTotal}
                    </span>
                  </button>
                );
              })}
            </div>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleGenerateFinalBracket}
              className="text-xs font-bold border-amber-300 text-amber-800 hover:bg-amber-50"
            >
              <Award className="h-4 w-4 text-amber-600 mr-1" /> Cut-Off 8 Besar Lapangan {selectedArena}
            </Button>
          </div>

          {/* Compact Active Athlete Broadcast Bar (Sent to Judge Console) */}
          <div className="pt-3 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3">
            {currentMatch ? (
              <>
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-black">
                    <Radio className="w-3.5 h-3.5 text-emerald-600 animate-pulse" />
                    Tampil di Console Wasit Lap {selectedArena}
                  </span>
                  <span className="font-black text-gray-900 text-sm">
                    #{currentMatch.match_number} {currentMatch.athlete?.name}
                    {currentMatch.athlete?.athlete2_name ? ` & ${currentMatch.athlete.athlete2_name}` : ''}
                  </span>
                  <Badge variant="outline" className="text-[10px] font-bold">
                    {currentMatch.group_name || currentMatch.category_name}
                  </Badge>
                  <Badge variant="secondary" className="text-[10px] font-bold">
                    Nilai Wasit: {submittedJudgesCount}/{requiredJudgeCount}
                  </Badge>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {!isCurrentSpeedKick && currentMatch.forms_count === 2 && (
                    <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg">
                      {([1, 2] as const).map((fNum) => (
                        <button
                          key={fNum}
                          type="button"
                          onClick={() => {
                            dbService.setActiveForm(currentMatch.id, fNum);
                            setAlertMsg(
                              `Console Wasit Lapangan ${selectedArena} dialihkan ke Form ${fNum} untuk ${currentMatch.athlete?.name}.`
                            );
                          }}
                          className={`px-2.5 py-1 rounded-md text-[11px] font-black cursor-pointer transition-all ${
                            currentActiveForm === fNum
                              ? 'bg-gray-900 text-white'
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          Form {fNum}
                        </button>
                      ))}
                    </div>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    onClick={handleFinishAndNext}
                    className="h-8 text-xs font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white"
                  >
                    <CheckCircle className="w-3.5 h-3.5 mr-1" /> Selesai &amp; Lanjut Berikutnya
                    <SkipForward className="w-3.5 h-3.5 ml-1" />
                  </Button>
                </div>
              </>
            ) : (
              <div className="flex items-center gap-2 text-xs text-gray-500">
                <Radio className="w-4 h-4 text-gray-400" />
                <span>
                  Belum ada atlet aktif di Console Wasit Lapangan {selectedArena}. Pilih bagan atau atlet di bawah untuk menampilkan ke Wasit.
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Global Alert Notification */}
        {alertMsg && (
          <div className="bg-emerald-50 border border-emerald-200 text-emerald-800 px-4 py-3 rounded-xl flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs font-semibold">
              <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
              <span>{alertMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setAlertMsg('')}
              className="text-emerald-700 hover:text-emerald-900 font-bold text-xs cursor-pointer shrink-0"
            >
              Tutup
            </button>
          </div>
        )}

        {/* Main 2-Column Layout: Left = Bracket Execution & Athlete Picker | Right = Arena Queue & Judge Submission Status */}
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* LEFT / MAIN (2 cols): EKSEKUSI BAGAN & PILIH ATLET */}
          <div className="xl:col-span-2 space-y-4">
            {/* Sub-tab Switcher */}
            <div className="bg-white p-3 rounded-2xl border border-gray-200 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setBracketSubTab('prestasi')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                    bracketSubTab === 'prestasi'
                      ? 'bg-[#C8102E] text-white shadow-xs'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  <Trophy className="w-3.5 h-3.5" /> Bagan Prestasi ({prestasiClasses.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBracketSubTab('pemula')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                    bracketSubTab === 'pemula'
                      ? 'bg-emerald-700 text-white shadow-xs'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" /> Pool Pemula ({pemulaPools.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBracketSubTab('speed_kick')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                    bracketSubTab === 'speed_kick'
                      ? 'bg-amber-600 text-white shadow-xs'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  <Zap className="w-3.5 h-3.5" /> Speed Kicking ({speedKickClasses.length})
                </button>
                <button
                  type="button"
                  onClick={() => setBracketSubTab('atlet')}
                  className={`px-3.5 py-2 rounded-xl text-xs font-black flex items-center gap-1.5 transition-all cursor-pointer ${
                    bracketSubTab === 'atlet'
                      ? 'bg-gray-900 text-white shadow-xs'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  <UserCheck className="w-3.5 h-3.5" /> Pilih Atlet Langsung ({athletes.length})
                </button>
              </div>
            </div>

            {/* SUB-TAB A: BAGAN PRESTASI POOMSAE */}
            {bracketSubTab === 'prestasi' && (
              <Card className="border-t-4 border-t-[#C8102E]">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Trophy className="w-5 h-5 text-[#C8102E]" />
                    Bagan Prestasi Poomsae — Lapangan {selectedArena}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Klik <strong>Tampilkan ke Wasit</strong> pada atlet untuk langsung mengirim nama atlet &amp; videonya ke Console Penilaian Wasit Lapangan {selectedArena}.
                  </CardDescription>
                </CardHeader>

                <CardContent className="space-y-4">
                  {/* Filters */}
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-gray-50 p-3 rounded-2xl border border-gray-200 text-xs">
                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Kelompok Usia
                      </label>
                      <select
                        value={prestasiAgeFilter}
                        onChange={(e) => setPrestasiAgeFilter(e.target.value)}
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Usia ({availablePrestasiAges.length})</option>
                        {availablePrestasiAges.map((age) => (
                          <option key={age} value={age}>
                            {age}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Jenis Kelamin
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
                        <option value="Campuran">Campuran (Pair)</option>
                      </select>
                    </div>

                    <div>
                      <label className="block font-bold text-gray-600 text-[10px] uppercase mb-1">
                        Tipe Poomsae
                      </label>
                      <select
                        value={prestasiTypeFilter}
                        onChange={(e) =>
                          setPrestasiTypeFilter(e.target.value as 'ALL' | PoomsaeTypeLabel)
                        }
                        className="w-full h-9 rounded-lg border border-gray-200 bg-white px-2.5 text-xs font-bold text-gray-800"
                      >
                        <option value="ALL">Semua Tipe</option>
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
                        <Filter className="w-3.5 h-3.5 mr-1.5" /> Reset
                      </Button>
                    </div>
                  </div>

                  {filteredPrestasiClasses.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                      Tidak ada kelas Bagan Prestasi Poomsae yang sesuai dengan filter.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {filteredPrestasiClasses.map((cls) => {
                        const classLabel = cls.className.slice(0, 120);
                        const classAthleteIds = new Set(cls.athletes.map((a) => a.id));
                        const scheduledInArena = matches.filter(
                          (m) =>
                            m.level === 'prestasi' &&
                            m.round === cls.initialRound &&
                            m.group_name === classLabel &&
                            classAthleteIds.has(m.athlete_id)
                        ).length;
                        const completedPrelims = allMatches.filter(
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
                            <div className="p-3 bg-gray-50 border-b border-gray-100 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                <div className="flex flex-wrap items-center gap-1">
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
                                    ? `Langsung Final (${cls.athletes.length})`
                                    : `Penyisihan (${cls.athletes.length})`}
                                </Badge>
                              </div>
                              <div className="flex items-center justify-between text-[11px] text-gray-500">
                                <span className="font-bold text-gray-800 truncate">{cls.className}</span>
                                <span className="shrink-0 ml-2">
                                  Lap {selectedArena}: {scheduledInArena}/{cls.athletes.length}
                                </span>
                              </div>
                            </div>

                            <div className="p-2.5 space-y-1.5 max-h-60 overflow-y-auto flex-1">
                              {cls.athletes.map((ath, idx) => {
                                const activeHere = currentMatch?.athlete_id === ath.id;
                                const finishedMatch = matches.find(
                                  (m) => m.athlete_id === ath.id && m.status === 'selesai'
                                );
                                return (
                                  <div
                                    key={ath.id}
                                    className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                                      activeHere
                                        ? 'bg-emerald-50 border-emerald-400'
                                        : 'bg-gray-50 border-gray-100'
                                    }`}
                                  >
                                    <div className="flex items-center gap-2 min-w-0">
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
                                          {finishedMatch?.final_score
                                            ? ` • Skor: ${finishedMatch.final_score.toFixed(3)}`
                                            : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() =>
                                        handleSendAthleteToJudges(ath, {
                                          round: cls.initialRound,
                                          groupName: classLabel,
                                        })
                                      }
                                      className={`h-7 px-2.5 text-[10px] font-black shrink-0 ${
                                        activeHere
                                          ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
                                          : 'bg-gray-900 hover:bg-[#C8102E] text-white'
                                      }`}
                                    >
                                      <Play className="w-3 h-3 mr-1" />
                                      {activeHere ? 'Aktif di Wasit' : 'Tampilkan'}
                                    </Button>
                                  </div>
                                );
                              })}
                            </div>

                            <div className="p-2.5 bg-gray-50 border-t border-gray-100 flex flex-wrap items-center justify-between gap-1.5">
                              <div className="flex flex-wrap items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="sm"
                                  onClick={() => handleExecutePrestasiClass(cls, true)}
                                  className="h-8 text-[11px] font-bold bg-[#C8102E] hover:bg-[#9B0C23] text-white"
                                >
                                  <Play className="w-3.5 h-3.5 mr-1" /> Eksekusi &amp; Tampilkan
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleExecutePrestasiClass(cls, false)}
                                  className="h-8 text-[11px] font-bold bg-white"
                                >
                                  <Calendar className="w-3.5 h-3.5 mr-1" /> Antrekan
                                </Button>
                              </div>

                              {completedPrelims > 0 && (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  onClick={() => handleRunCutoffForClass(cls)}
                                  className="h-8 text-[11px] font-bold border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100"
                                >
                                  <Award className="w-3.5 h-3.5 mr-1" /> Cut-Off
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
            )}

            {/* SUB-TAB B: POOL PEMULA / FESTIVAL */}
            {bracketSubTab === 'pemula' && (
              <Card className="border-t-4 border-t-emerald-600">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Users className="w-5 h-5 text-emerald-600" />
                    Pool Pemula / Festival — Lapangan {selectedArena}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Eksekusi pool atau pilih atlet untuk otomatis tampil beserta videonya di Console Penilaian Wasit Lapangan {selectedArena}.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {pemulaPools.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                      Belum ada atlet Poomsae kategori Pemula / Festival yang terdaftar.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {pemulaPools.map((pool) => (
                        <div
                          key={pool.groupName}
                          className="rounded-2xl border border-emerald-200 bg-white shadow-xs overflow-hidden flex flex-col"
                        >
                          <div className="p-3 bg-emerald-50 border-b border-emerald-100 flex items-center justify-between">
                            <span className="font-black text-xs text-emerald-950">{pool.groupName}</span>
                            <Badge variant="outline" className="text-[10px] bg-white text-emerald-800 border-emerald-200">
                              {pool.athletes.length} Atlet
                            </Badge>
                          </div>
                          <div className="p-3 space-y-2 flex-1">
                            {pool.athletes.map((ath, idx) => {
                              const medal = determinePemulaMedal(idx + 1);
                              const activeHere = currentMatch?.athlete_id === ath.id;
                              return (
                                <div
                                  key={ath.id}
                                  className={`flex items-center justify-between gap-2 p-2 rounded-xl border text-xs ${
                                    activeHere
                                      ? 'bg-emerald-50 border-emerald-400'
                                      : 'bg-gray-50 border-gray-100'
                                  }`}
                                >
                                  <div className="min-w-0">
                                    <div className="font-bold text-gray-900 truncate">
                                      {ath.name}
                                      {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                    </div>
                                    <div className="text-[10px] text-gray-500 truncate">
                                      {ath.contingent} •{' '}
                                      <span className="font-semibold text-emerald-700">{medal.medal}</span>
                                    </div>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() =>
                                      handleSendAthleteToJudges(ath, {
                                        round: 'final',
                                        groupName: pool.groupName,
                                      })
                                    }
                                    className="h-7 px-2.5 text-[10px] font-black bg-emerald-700 hover:bg-emerald-800 text-white shrink-0"
                                  >
                                    <Play className="w-3 h-3 mr-1" /> {activeHere ? 'Aktif' : 'Tampilkan'}
                                  </Button>
                                </div>
                              );
                            })}
                          </div>
                          <div className="p-3 bg-gray-50 border-t border-gray-100 flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleExecutePemulaPool(pool, true)}
                              className="flex-1 h-8 text-xs font-bold bg-emerald-700 hover:bg-emerald-800 text-white"
                            >
                              <Play className="w-3.5 h-3.5 mr-1" /> Eksekusi &amp; Tampilkan
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleExecutePemulaPool(pool, false)}
                              className="h-8 text-xs font-bold bg-white"
                            >
                              Antrekan
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* SUB-TAB C: BAGAN SPEED KICKING */}
            {bracketSubTab === 'speed_kick' && (
              <Card className="border-t-4 border-t-amber-500">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <Zap className="w-5 h-5 text-amber-600" />
                    Bagan Speed Kicking — Lapangan {selectedArena}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Eksekusi kelas Speed Kicking atau pilih atlet langsung untuk tampil di Console Penilaian Wasit Lapangan {selectedArena}.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  {speedKickClasses.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl border border-dashed border-gray-300 bg-gray-50 text-xs text-gray-500">
                      Belum ada atlet Speed Kicking yang terdaftar.
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {speedKickClasses.map((cls) => (
                        <div
                          key={cls.key}
                          className="rounded-2xl border border-amber-200 bg-white shadow-xs overflow-hidden flex flex-col"
                        >
                          <div className="p-3.5 bg-amber-50 border-b border-amber-100 flex flex-wrap items-center justify-between gap-2">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <Badge className="bg-amber-600 text-white text-[10px] font-black uppercase">
                                {cls.ageGroup}
                              </Badge>
                              <Badge variant="outline" className="bg-white border-amber-300 text-amber-900 text-[10px] font-black uppercase">
                                {cls.gender}
                              </Badge>
                              <Badge variant="outline" className="bg-white border-amber-300 text-amber-900 text-[10px] font-black uppercase">
                                {cls.level}
                              </Badge>
                            </div>
                            <span className="text-xs font-black text-amber-950">{cls.athletes.length} Atlet</span>
                          </div>

                          <div className="p-3 space-y-1.5 max-h-56 overflow-y-auto flex-1">
                            {cls.athletes.map((ath, idx) => {
                              const activeHere = currentMatch?.athlete_id === ath.id;
                              return (
                                <div
                                  key={ath.id}
                                  className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border text-xs ${
                                    activeHere
                                      ? 'bg-emerald-50 border-emerald-400'
                                      : 'bg-gray-50 border-gray-100'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="w-5 h-5 rounded-md bg-white border border-gray-200 text-[10px] font-black text-gray-700 flex items-center justify-center shrink-0">
                                      {idx + 1}
                                    </span>
                                    <div className="min-w-0">
                                      <div className="font-bold text-gray-900 truncate">{ath.name}</div>
                                      <div className="text-[10px] text-gray-500 truncate">
                                        {ath.contingent} • {ath.dan_level}
                                      </div>
                                    </div>
                                  </div>
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() =>
                                      handleSendAthleteToJudges(ath, {
                                        round: 'final',
                                        groupName: cls.className,
                                      })
                                    }
                                    className="h-7 px-2.5 text-[10px] font-black bg-amber-600 hover:bg-amber-700 text-white shrink-0"
                                  >
                                    <Play className="w-3 h-3 mr-1" /> {activeHere ? 'Aktif' : 'Tampilkan'}
                                  </Button>
                                </div>
                              );
                            })}
                          </div>

                          <div className="p-3 bg-gray-50 border-t border-gray-100 flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => handleExecuteSpeedKickClass(cls, true)}
                              className="h-8 text-xs font-bold bg-amber-600 hover:bg-amber-700 text-white"
                            >
                              <Play className="w-3.5 h-3.5 mr-1" /> Eksekusi &amp; Tampilkan
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleExecuteSpeedKickClass(cls, false)}
                              className="h-8 text-xs font-bold bg-white"
                            >
                              Antrekan
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            )}

            {/* SUB-TAB D: PILIH ATLET LANGSUNG */}
            {bracketSubTab === 'atlet' && (
              <Card className="border-t-4 border-t-gray-900">
                <CardHeader className="pb-3">
                  <CardTitle className="text-base flex items-center gap-2">
                    <UserCheck className="w-5 h-5 text-gray-900" />
                    Pilih Atlet Langsung untuk Console Wasit — Lapangan {selectedArena}
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Cari atlet dan klik <strong>Tampilkan ke Wasit</strong> agar nama atlet beserta videonya otomatis muncul di halaman penilaian Wasit.
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex flex-wrap items-center gap-3">
                    <div className="flex-1 min-w-[200px]">
                      <Input
                        icon={<Search className="w-4 h-4 text-gray-400" />}
                        placeholder="Cari nama atlet, partner, kontingen, kelas..."
                        value={athleteSearch}
                        onChange={(e) => setAthleteSearch(e.target.value)}
                        className="h-9 text-xs"
                      />
                    </div>
                    <div className="flex items-center gap-1 bg-gray-100 p-1 rounded-xl text-xs">
                      {(
                        [
                          { id: 'all', label: 'Semua' },
                          { id: 'poomsae', label: 'Poomsae' },
                          { id: 'speed_kick', label: 'Speed Kicking' },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setAthleteBranchFilter(opt.id)}
                          className={`px-3 py-1.5 rounded-lg font-bold transition-all cursor-pointer ${
                            athleteBranchFilter === opt.id
                              ? 'bg-gray-900 text-white shadow-xs'
                              : 'text-gray-600 hover:text-gray-900'
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="border border-gray-200 rounded-2xl overflow-hidden max-h-[420px] overflow-y-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 text-[10px] font-bold uppercase text-gray-600 sticky top-0">
                        <tr>
                          <th className="py-2.5 px-3">Atlet</th>
                          <th className="py-2.5 px-3">Cabang &amp; Kelas</th>
                          <th className="py-2.5 px-3 text-right">Aksi (Lap {selectedArena})</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {filteredDirectAthletes.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="py-8 text-center text-gray-400">
                              Tidak ditemukan atlet sesuai pencarian.
                            </td>
                          </tr>
                        ) : (
                          filteredDirectAthletes.map((ath) => {
                            const isSK = ath.category_type === 'speed_kick';
                            const activeHere = currentMatch?.athlete_id === ath.id;
                            return (
                              <tr key={ath.id} className={activeHere ? 'bg-emerald-50/70' : 'hover:bg-gray-50'}>
                                <td className="py-2.5 px-3">
                                  <div className="font-bold text-gray-900">
                                    {ath.name}
                                    {ath.athlete2_name ? ` & ${ath.athlete2_name}` : ''}
                                  </div>
                                  <div className="text-[10px] text-gray-500">
                                    {[ath.contingent, ath.age_group, ath.gender].filter(Boolean).join(' • ')}
                                  </div>
                                </td>
                                <td className="py-2.5 px-3">
                                  <Badge
                                    variant="outline"
                                    className={`text-[10px] font-black uppercase ${
                                      isSK
                                        ? 'border-amber-300 bg-amber-50 text-amber-800'
                                        : 'border-red-200 bg-red-50 text-[#C8102E]'
                                    }`}
                                  >
                                    {isSK ? 'Speed Kicking' : 'Poomsae'}
                                  </Badge>
                                  <div className="text-[10px] text-gray-500 mt-0.5">{ath.category_name}</div>
                                </td>
                                <td className="py-2.5 px-3 text-right">
                                  <div className="inline-flex items-center gap-1.5">
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="outline"
                                      onClick={() => handleQueueSingleAthlete(ath)}
                                      className="h-7 px-2 text-[11px] font-bold"
                                    >
                                      <ListChecks className="w-3 h-3 mr-1" /> Antrean
                                    </Button>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => handleSendAthleteToJudges(ath)}
                                      className={`h-7 px-2.5 text-[11px] font-black text-white ${
                                        activeHere
                                          ? 'bg-emerald-600 hover:bg-emerald-700'
                                          : 'bg-[#C8102E] hover:bg-[#9B0C23]'
                                      }`}
                                    >
                                      <Play className="w-3 h-3 mr-1" />
                                      {activeHere ? 'Aktif di Wasit' : 'Tampilkan'}
                                    </Button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </div>
                </CardContent>
              </Card>
            )}
          </div>

          {/* RIGHT COLUMN (1 col): ARENA QUEUE + COMPACT JUDGE INPUT MONITOR */}
          <div className="space-y-4">
            <Card>
              <CardHeader className="pb-3 space-y-2.5">
                <div>
                  <CardTitle className="text-sm">Antrean Lapangan {selectedArena}</CardTitle>
                  <CardDescription className="text-xs">
                    Klik atlet di antrean untuk langsung tampil di Console Penilaian Wasit
                  </CardDescription>
                </div>

                <div className="space-y-2">
                  <Input
                    icon={<Search className="w-3.5 h-3.5 text-gray-400" />}
                    placeholder="Cari partai, atlet, kelas..."
                    value={queueSearch}
                    onChange={(e) => setQueueSearch(e.target.value)}
                    className="h-8 text-xs"
                  />
                  <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg text-[11px]">
                    {(
                      [
                        { id: 'all', label: `Semua (${matches.length})` },
                        {
                          id: 'pending',
                          label: `Belum (${matches.filter((m) => m.status !== 'selesai').length})`,
                        },
                        {
                          id: 'selesai',
                          label: `Selesai (${matches.filter((m) => m.status === 'selesai').length})`,
                        },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setQueueStatusFilter(opt.id)}
                        className={`flex-1 py-1 rounded-md font-bold transition-all cursor-pointer ${
                          queueStatusFilter === opt.id
                            ? 'bg-white text-gray-900 shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              </CardHeader>

              <CardContent className="space-y-2 max-h-[420px] overflow-y-auto">
                {filteredQueueMatches.length === 0 ? (
                  <div className="text-xs text-gray-400 py-8 text-center">
                    Belum ada antrean partai di Lapangan {selectedArena}. Eksekusi bagan di sebelah kiri untuk mengisi antrean.
                  </div>
                ) : (
                  filteredQueueMatches.map((m) => {
                    const isMatchSpeed = m.category_type === 'speed_kick';
                    const skCount = isMatchSpeed
                      ? judgesPositions.filter((pos) => Boolean(m.scores?.speed_kick_scores?.[pos])).length
                      : 0;
                    const f1Count = !isMatchSpeed
                      ? judgesPositions.filter((pos) => Boolean(m.scores?.form1_scores?.[pos])).length
                      : 0;
                    const f2Count =
                      !isMatchSpeed && m.forms_count === 2
                        ? judgesPositions.filter((pos) => Boolean(m.scores?.form2_scores?.[pos])).length
                        : 0;
                    const activeCount = isMatchSpeed
                      ? skCount
                      : m.active_form === 2 && m.forms_count === 2
                        ? f2Count
                        : f1Count;
                    const allJudgesScored = isMatchSpeed
                      ? skCount >= requiredJudgeCount
                      : m.forms_count === 2
                        ? f1Count >= requiredJudgeCount && f2Count >= requiredJudgeCount
                        : f1Count >= requiredJudgeCount;
                    const someJudgesScored = isMatchSpeed ? skCount > 0 : f1Count > 0 || f2Count > 0;

                    return (
                      <div
                        key={m.id}
                        onClick={() => handleSelectMatchForJudging(m.id)}
                        className={`p-3 rounded-xl border transition-all cursor-pointer ${
                          m.is_current
                            ? 'bg-emerald-50 border-emerald-400 shadow-xs'
                            : 'bg-white border-gray-200 hover:bg-gray-50'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-1">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-[11px] bg-gray-100 px-2 py-0.5 rounded text-gray-700">
                              #{m.match_number}
                            </span>
                            <span className="text-[10px] font-bold uppercase text-gray-500">{m.round}</span>
                          </div>
                          <Badge
                            variant={
                              m.is_current ? 'success' : m.status === 'selesai' ? 'secondary' : 'outline'
                            }
                            className="text-[10px]"
                          >
                            {m.is_current ? 'DI WASIT' : m.status.toUpperCase()}
                          </Badge>
                        </div>
                        <h5 className="font-black text-xs text-gray-900">
                          {m.athlete?.name}
                          {m.athlete?.athlete2_name && (
                            <span className="text-rose-600 block text-[11px] font-normal">
                              &amp; {m.athlete.athlete2_name}
                            </span>
                          )}
                        </h5>
                        <p className="text-[10px] text-gray-600 font-semibold mt-0.5 truncate">
                          {m.group_name || m.category_name}
                        </p>
                        <div className="flex items-center justify-between gap-2 mt-1.5">
                          <span
                            className={`text-[10px] font-bold ${
                              allJudgesScored
                                ? 'text-emerald-700'
                                : someJudgesScored
                                  ? 'text-amber-700'
                                  : 'text-gray-400'
                            }`}
                          >
                            {isMatchSpeed
                              ? `Wasit: ${skCount}/${requiredJudgeCount}`
                              : m.forms_count === 2
                                ? `F1: ${f1Count}/${requiredJudgeCount} · F2: ${f2Count}/${requiredJudgeCount}`
                                : `Wasit: ${activeCount}/${requiredJudgeCount}`}
                          </span>
                          {m.final_score !== null && m.final_score !== undefined && (
                            <span className="text-[11px] font-mono font-bold text-[#C8102E]">
                              Skor:{' '}
                              {m.category_type === 'speed_kick'
                                ? `${m.final_score.toFixed(1)} pts`
                                : m.final_score.toFixed(3)}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </CardContent>
            </Card>

            {/* Compact Live Judge Status Monitor (so Operator knows when judges finish) */}
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-bold flex items-center gap-2">
                  <Shield className="h-4 w-4 text-[#C8102E]" />
                  Status Nilai Masuk Wasit (Partai #{currentMatch?.match_number || '-'})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-1.5">
                {judgesPositions.map((pos) => {
                  const speedScore = isCurrentSpeedKick
                    ? currentMatch?.scores?.speed_kick_scores?.[pos]
                    : undefined;
                  const poomsaeScore = !isCurrentSpeedKick
                    ? currentActiveForm === 2
                      ? currentMatch?.scores?.form2_scores?.[pos]
                      : currentMatch?.scores?.form1_scores?.[pos]
                    : undefined;
                  const hasSubmitted = Boolean(speedScore || poomsaeScore);
                  const judgeLabel = speedScore?.judge_name || poomsaeScore?.judge_name;

                  return (
                    <div
                      key={pos}
                      className="flex items-center justify-between text-xs py-1.5 border-b border-gray-100 last:border-b-0"
                    >
                      <span className="font-semibold text-gray-700">
                        Meja {pos} {judgeLabel ? `(${judgeLabel})` : ''}
                      </span>
                      <div className="flex items-center gap-2">
                        {speedScore && (
                          <span className="font-mono font-bold text-amber-700 text-xs">
                            {speedScore.total_points.toFixed(1)} pts
                          </span>
                        )}
                        {poomsaeScore && (
                          <span className="font-mono font-bold text-[#C8102E] text-xs">
                            {poomsaeScore.total_score.toFixed(3)}
                          </span>
                        )}
                        <Badge variant={hasSubmitted ? 'success' : 'warning'} className="text-[10px]">
                          {hasSubmitted ? 'Masuk' : 'Menunggu'}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      </div>
    </AdminLayout>
  );
}
